import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type {
  AdminPermissionKey,
  AdminRole,
  AdminUserPublic,
} from '../../types/store.ts';
import {
  hasAdminPermission,
  resolveRolePermissionsMap,
  resolveUserPermissions,
} from '../../utils/rbacHelpers.ts';
import type {
  AdminServerUser,
  IServerStoreRepository,
} from '../repositories/storeRepository.ts';
import { appendAuditLogInState } from './auditService.ts';

export interface AdminActor {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  permissions: AdminPermissionKey[];
}

export interface AdminAuthenticatedRequest extends Request {
  adminActor?: AdminActor;
}

export interface AuthService {
  getAdminStatus(): { configured: boolean; envManaged: boolean };
  bootstrapAdminPassword(
    passcode: string
  ):
    | { ok: true; token: string; user: AdminUserPublic; permissions: AdminPermissionKey[] }
    | { ok: false; error: string };
  loginAdmin(
    passcode: string,
    clientKey: string
  ):
    | { ok: true; token: string; user: AdminUserPublic; permissions: AdminPermissionKey[] }
    | { ok: false; error: string; status: number };
  loginAdminWithEmail(
    email: string,
    password: string,
    clientKey: string
  ):
    | { ok: true; token: string; user: AdminUserPublic; permissions: AdminPermissionKey[] }
    | { ok: false; error: string; status: number };
  verifyToken(token: string): boolean;
  resolveAdminFromToken(token: string): AdminActor | null;
  requireAdminAuth(req: Request, res: Response, next: NextFunction): void;
  requirePermission(
    permission: AdminPermissionKey
  ): (req: Request, res: Response, next: NextFunction) => void;
  getActor(req: Request): AdminActor;
  listAdminUsers(): {
    users: AdminUserPublic[];
    rolePermissions: Record<AdminRole, AdminPermissionKey[]>;
  };
  upsertAdminUser(
    input: {
      id?: string;
      name: string;
      email: string;
      role: AdminRole;
      active: boolean;
      password?: string;
      customPermissions?: AdminPermissionKey[];
    },
    actor: AdminActor
  ): { ok: true; user: AdminUserPublic } | { ok: false; status: number; error: string };
  deleteAdminUser(
    userId: string,
    actor: AdminActor
  ): { ok: true } | { ok: false; status: number; error: string };
  updateRolePermissions(
    rolePermissions: Partial<Record<AdminRole, AdminPermissionKey[]>>,
    actor: AdminActor
  ): { ok: true; rolePermissions: Record<AdminRole, AdminPermissionKey[]> };
  issueCustomerToken(customerId: string): string;
  verifyCustomerToken(token: string): { customerId: string } | null;
}

const RUNTIME_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function timingSafeComparePlain(input: string, secret: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeAdminUser(user: AdminServerUser): AdminUserPublic {
  const { passwordHash: _omit, ...safe } = user;
  return safe;
}

const DEFAULT_OWNER_ID = 'admin-owner';
const DEFAULT_OWNER_EMAIL = 'owner@junihacare.com';

export function createAuthService(repo: IServerStoreRepository): AuthService {
  const failedAttempts = new Map<string, { count: number; lockUntil: number }>();

  const buildOwnerPublic = (
    lastLoginAt?: string,
    createdAt?: string
  ): AdminUserPublic => ({
    id: DEFAULT_OWNER_ID,
    name: 'Store Owner',
    email: DEFAULT_OWNER_EMAIL,
    role: 'Super Admin',
    active: true,
    lastLoginAt,
    createdAt: createdAt ?? new Date().toISOString(),
  });

  const issueToken = (actor: {
    id: string;
    role: AdminRole;
    email: string;
  }): string => {
    const payload = Buffer.from(
      JSON.stringify({
        kind: 'admin',
        sub: actor.id,
        role: actor.role,
        email: actor.email,
        exp: Date.now() + 1000 * 60 * 60 * 12,
        nonce: crypto.randomBytes(8).toString('hex'),
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', RUNTIME_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  };

  const decodeSignedToken = (
    token: string
  ): {
    kind?: string;
    sub?: string;
    role?: string;
    email?: string;
    exp?: number;
  } | null => {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', RUNTIME_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      ) as {
        kind?: string;
        sub?: string;
        role?: string;
        email?: string;
        exp?: number;
      };
      if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) {
        return null;
      }
      return decoded;
    } catch {
      return null;
    }
  };

  const resolveAdminFromToken = (token: string): AdminActor | null => {
    const decoded = decodeSignedToken(token);
    if (!decoded) return null;

    // Customer tokens cannot pass admin verification
    if (decoded.kind === 'customer') return null;

    const state = repo.read();
    const roleMap = resolveRolePermissionsMap(state.rolePermissions);

    // Support legacy owner token shape ({ role: 'owner' }) & root owner id
    if (decoded.role === 'owner' || decoded.sub === DEFAULT_OWNER_ID) {
      const ownerRecord = (state.adminUsers ?? []).find(
        (u) => u.id === DEFAULT_OWNER_ID
      );
      if (ownerRecord && !ownerRecord.active) return null;
      const role: AdminRole = ownerRecord?.role ?? 'Super Admin';
      return {
        id: ownerRecord?.id ?? DEFAULT_OWNER_ID,
        name: ownerRecord?.name ?? 'Store Owner',
        email: ownerRecord?.email ?? DEFAULT_OWNER_EMAIL,
        role,
        permissions: resolveUserPermissions(
          role,
          roleMap,
          ownerRecord?.customPermissions
        ),
      };
    }

    if (decoded.sub) {
      const staff = (state.adminUsers ?? []).find((u) => u.id === decoded.sub);
      if (!staff || !staff.active) return null;
      return {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        permissions: resolveUserPermissions(
          staff.role,
          roleMap,
          staff.customPermissions
        ),
      };
    }

    return null;
  };

  const verifyToken = (token: string): boolean => {
    return resolveAdminFromToken(token) !== null;
  };

  const getAdminStatus = () => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      return { configured: true, envManaged: true };
    }
    const state = repo.read();
    return {
      configured: Boolean(state.adminPasswordHash),
      envManaged: false,
    };
  };

  const bootstrapAdminPassword = (passcode: string) => {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      return {
        ok: false as const,
        error: 'Owner passcode is already configured via environment.',
      };
    }
    const state = repo.read();
    if (state.adminPasswordHash) {
      return {
        ok: false as const,
        error: 'Owner passcode has already been claimed.',
      };
    }
    const now = new Date().toISOString();
    const hashed = hashPasscode(passcode);
    const existingUsers = state.adminUsers ?? [];
    const ownerExists = existingUsers.some((u) => u.id === DEFAULT_OWNER_ID);
    const ownerUser: AdminServerUser = {
      id: DEFAULT_OWNER_ID,
      name: 'Store Owner',
      email: DEFAULT_OWNER_EMAIL,
      role: 'Super Admin',
      active: true,
      passwordHash: hashed,
      lastLoginAt: now,
      createdAt: now,
    };
    const nextUsers = ownerExists
      ? existingUsers.map((u) => (u.id === DEFAULT_OWNER_ID ? ownerUser : u))
      : [ownerUser, ...existingUsers];

    const nextState = {
      ...state,
      adminPasswordHash: hashed,
      adminUsers: nextUsers,
      rolePermissions: resolveRolePermissionsMap(state.rolePermissions),
    };
    appendAuditLogInState(nextState, {
      actorId: ownerUser.id,
      actorName: ownerUser.name,
      actorEmail: ownerUser.email,
      actorRole: ownerUser.role,
      category: 'auth',
      action: 'OWNER_PASSCODE_BOOTSTRAPPED',
      entityType: 'admin_user',
      entityId: ownerUser.id,
      summary: 'Configured initial Super Admin owner passcode and workspace access.',
    });
    repo.write(nextState);

    const permissions = resolveUserPermissions(
      'Super Admin',
      nextState.rolePermissions
    );
    return {
      ok: true as const,
      token: issueToken({
        id: ownerUser.id,
        role: ownerUser.role,
        email: ownerUser.email,
      }),
      user: sanitizeAdminUser(ownerUser),
      permissions,
    };
  };

  const recordFailedAttempt = (
    clientKey: string,
    emailAttempt: string | undefined,
    reason: string
  ) => {
    const now = Date.now();
    const record = failedAttempts.get(clientKey);
    const nextCount = (record?.count ?? 0) + 1;
    failedAttempts.set(clientKey, {
      count: nextCount >= 5 ? 0 : nextCount,
      lockUntil: nextCount >= 5 ? now + 30_000 : 0,
    });
    const state = repo.read();
    const nextState = { ...state };
    appendAuditLogInState(nextState, {
      actorName: emailAttempt ? emailAttempt : 'Unknown Staff',
      actorEmail: emailAttempt,
      actorRole: 'Unauthenticated',
      category: 'auth',
      action: 'ADMIN_LOGIN_FAILED',
      entityType: 'session',
      summary: reason,
    });
    repo.write(nextState);
    return {
      ok: false as const,
      status: 401,
      error:
        nextCount >= 5
          ? 'Security lock: 30s cooldown after 5 incorrect attempts.'
          : reason,
    };
  };

  const loginAdmin = (passcode: string, clientKey: string) => {
    const now = Date.now();
    const record = failedAttempts.get(clientKey);
    if (record && record.lockUntil > now) {
      const waitSecs = Math.ceil((record.lockUntil - now) / 1000);
      return {
        ok: false as const,
        status: 429,
        error: `Too many failed attempts. Please wait ${waitSecs} seconds.`,
      };
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim();
    const state = repo.read();
    let valid = false;

    if (envPass) {
      valid = timingSafeComparePlain(passcode, envPass);
    } else if (state.adminPasswordHash) {
      valid = verifyPasscodeHash(passcode, state.adminPasswordHash);
    } else {
      return {
        ok: false as const,
        status: 400,
        error: 'No owner passcode is configured yet. Complete first-run setup first.',
      };
    }

    if (!valid) {
      return recordFailedAttempt(clientKey, undefined, 'Incorrect owner passcode.');
    }

    failedAttempts.delete(clientKey);
    const nowIso = new Date().toISOString();
    const existingOwner = (state.adminUsers ?? []).find(
      (u) => u.id === DEFAULT_OWNER_ID
    );
    const ownerPublic: AdminUserPublic = existingOwner
      ? { ...sanitizeAdminUser(existingOwner), lastLoginAt: nowIso }
      : buildOwnerPublic(nowIso, nowIso);
    const roleMap = resolveRolePermissionsMap(state.rolePermissions);
    const permissions = resolveUserPermissions(
      ownerPublic.role,
      roleMap,
      ownerPublic.customPermissions
    );

    const nextUsers = existingOwner
      ? (state.adminUsers ?? []).map((u) =>
          u.id === DEFAULT_OWNER_ID ? { ...u, lastLoginAt: nowIso } : u
        )
      : [
          {
            ...ownerPublic,
            passwordHash: state.adminPasswordHash ?? '',
          },
          ...(state.adminUsers ?? []),
        ];

    const nextState = {
      ...state,
      adminUsers: nextUsers,
      rolePermissions: roleMap,
    };
    appendAuditLogInState(nextState, {
      actorId: ownerPublic.id,
      actorName: ownerPublic.name,
      actorEmail: ownerPublic.email,
      actorRole: ownerPublic.role,
      category: 'auth',
      action: 'ADMIN_LOGIN',
      entityType: 'session',
      entityId: ownerPublic.id,
      summary: `${ownerPublic.name} signed in via owner passcode.`,
    });
    repo.write(nextState);

    return {
      ok: true as const,
      token: issueToken({
        id: ownerPublic.id,
        role: ownerPublic.role,
        email: ownerPublic.email,
      }),
      user: ownerPublic,
      permissions,
    };
  };

  const loginAdminWithEmail = (
    email: string,
    password: string,
    clientKey: string
  ) => {
    const now = Date.now();
    const record = failedAttempts.get(clientKey);
    if (record && record.lockUntil > now) {
      const waitSecs = Math.ceil((record.lockUntil - now) / 1000);
      return {
        ok: false as const,
        status: 429,
        error: `Too many failed attempts. Please wait ${waitSecs} seconds.`,
      };
    }

    const cleanEmail = email.trim().toLowerCase();
    const state = repo.read();
    const staff = (state.adminUsers ?? []).find(
      (u) => u.email.trim().toLowerCase() === cleanEmail
    );

    // Also allow owner@junihacare.com to log in with env/bootstrap owner passcode if not yet in adminUsers
    if (
      !staff &&
      cleanEmail === DEFAULT_OWNER_EMAIL &&
      (process.env.ADMIN_PASSCODE?.trim() || state.adminPasswordHash)
    ) {
      return loginAdmin(password, clientKey);
    }

    if (!staff) {
      return recordFailedAttempt(
        clientKey,
        cleanEmail,
        'Invalid staff email or password.'
      );
    }

    if (!staff.active) {
      return {
        ok: false as const,
        status: 403,
        error: 'This staff account has been deactivated. Contact a Super Admin.',
      };
    }

    let valid = false;
    if (staff.id === DEFAULT_OWNER_ID && process.env.ADMIN_PASSCODE?.trim()) {
      valid = timingSafeComparePlain(password, process.env.ADMIN_PASSCODE.trim());
    } else if (staff.passwordHash) {
      valid = verifyPasscodeHash(password, staff.passwordHash);
    } else if (staff.id === DEFAULT_OWNER_ID && state.adminPasswordHash) {
      valid = verifyPasscodeHash(password, state.adminPasswordHash);
    }

    if (!valid) {
      return recordFailedAttempt(
        clientKey,
        cleanEmail,
        'Invalid staff email or password.'
      );
    }

    failedAttempts.delete(clientKey);
    const nowIso = new Date().toISOString();
    const roleMap = resolveRolePermissionsMap(state.rolePermissions);
    const permissions = resolveUserPermissions(
      staff.role,
      roleMap,
      staff.customPermissions
    );

    const nextUsers = (state.adminUsers ?? []).map((u) =>
      u.id === staff.id ? { ...u, lastLoginAt: nowIso } : u
    );
    const nextState = { ...state, adminUsers: nextUsers, rolePermissions: roleMap };
    appendAuditLogInState(nextState, {
      actorId: staff.id,
      actorName: staff.name,
      actorEmail: staff.email,
      actorRole: staff.role,
      category: 'auth',
      action: 'STAFF_LOGIN',
      entityType: 'admin_user',
      entityId: staff.id,
      summary: `${staff.name} (${staff.role}) signed in to staff dashboard.`,
    });
    repo.write(nextState);

    return {
      ok: true as const,
      token: issueToken({ id: staff.id, role: staff.role, email: staff.email }),
      user: { ...sanitizeAdminUser(staff), lastLoginAt: nowIso },
      permissions,
    };
  };

  const requireAdminAuth = (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Bearer token required.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const actor = resolveAdminFromToken(token);
    if (!actor) {
      res
        .status(401)
        .json({ error: 'Unauthorized: Session expired or invalid token.' });
      return;
    }
    (req as AdminAuthenticatedRequest).adminActor = actor;
    res.locals.adminActor = actor;
    next();
  };

  const requirePermission = (permission: AdminPermissionKey) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const actor =
        (req as AdminAuthenticatedRequest).adminActor ||
        (res.locals.adminActor as AdminActor | undefined);
      if (!actor) {
        res.status(401).json({ error: 'Unauthorized: Staff session required.' });
        return;
      }
      if (!hasAdminPermission(actor.permissions, permission)) {
        res.status(403).json({
          error: `Forbidden: Your role (${actor.role}) lacks "${permission}" permission.`,
        });
        return;
      }
      next();
    };
  };

  const getActor = (req: Request): AdminActor => {
    const actor = (req as AdminAuthenticatedRequest).adminActor;
    if (actor) return actor;
    return {
      id: DEFAULT_OWNER_ID,
      name: 'Store Owner',
      email: DEFAULT_OWNER_EMAIL,
      role: 'Super Admin',
      permissions: resolveUserPermissions('Super Admin'),
    };
  };

  const listAdminUsers = () => {
    const state = repo.read();
    const rolePermissions = resolveRolePermissionsMap(state.rolePermissions);
    const rawUsers = state.adminUsers ?? [];
    const hasOwner = rawUsers.some((u) => u.id === DEFAULT_OWNER_ID);
    const sanitized = rawUsers.map(sanitizeAdminUser);
    const users =
      hasOwner || !state.adminPasswordHash
        ? sanitized
        : [buildOwnerPublic(undefined, new Date().toISOString()), ...sanitized];
    return { users, rolePermissions };
  };

  const upsertAdminUser = (
    input: {
      id?: string;
      name: string;
      email: string;
      role: AdminRole;
      active: boolean;
      password?: string;
      customPermissions?: AdminPermissionKey[];
    },
    actor: AdminActor
  ): { ok: true; user: AdminUserPublic } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const cleanEmail = input.email.trim().toLowerCase();
    const existingList = state.adminUsers ?? [];
    const targetId = input.id?.trim();
    const existing = targetId
      ? existingList.find((u) => u.id === targetId)
      : undefined;

    const emailConflict = existingList.find(
      (u) => u.email.trim().toLowerCase() === cleanEmail && u.id !== targetId
    );
    if (emailConflict) {
      return {
        ok: false,
        status: 409,
        error: `Email ${cleanEmail} is already assigned to ${emailConflict.name}.`,
      };
    }

    if (!existing && (!input.password || input.password.length < 6)) {
      return {
        ok: false,
        status: 400,
        error: 'A password of at least 6 characters is required for new staff users.',
      };
    }

    // Protect last active Super Admin
    if (existing && existing.role === 'Super Admin') {
      const otherActiveSuperAdmins = existingList.filter(
        (u) => u.id !== existing.id && u.role === 'Super Admin' && u.active
      );
      if (
        otherActiveSuperAdmins.length === 0 &&
        (input.role !== 'Super Admin' || !input.active)
      ) {
        return {
          ok: false,
          status: 409,
          error: 'At least one active Super Admin account must remain enabled.',
        };
      }
    }

    const now = new Date().toISOString();
    const nextUser: AdminServerUser = {
      id: existing?.id ?? `adm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim(),
      email: cleanEmail,
      role: input.role,
      active: input.active,
      customPermissions:
        input.role === 'Super Admin' ? undefined : input.customPermissions,
      passwordHash:
        input.password && input.password.trim()
          ? hashPasscode(input.password)
          : existing?.passwordHash ?? '',
      lastLoginAt: existing?.lastLoginAt,
      createdAt: existing?.createdAt ?? now,
    };

    const nextUsers = existing
      ? existingList.map((u) => (u.id === nextUser.id ? nextUser : u))
      : [...existingList, nextUser];

    const nextState = {
      ...state,
      adminUsers: nextUsers,
      adminPasswordHash:
        nextUser.id === DEFAULT_OWNER_ID && input.password
          ? nextUser.passwordHash
          : state.adminPasswordHash,
    };

    appendAuditLogInState(nextState, {
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      category: 'rbac',
      action: existing ? 'STAFF_USER_UPDATED' : 'STAFF_USER_CREATED',
      entityType: 'admin_user',
      entityId: nextUser.id,
      summary: `${existing ? 'Updated' : 'Created'} staff user ${nextUser.name} (${nextUser.email}) as ${nextUser.role} (${nextUser.active ? 'active' : 'inactive'}).`,
    });
    repo.write(nextState);

    return { ok: true, user: sanitizeAdminUser(nextUser) };
  };

  const deleteAdminUser = (
    userId: string,
    actor: AdminActor
  ): { ok: true } | { ok: false; status: number; error: string } => {
    if (userId === DEFAULT_OWNER_ID) {
      return {
        ok: false,
        status: 409,
        error: 'The primary Store Owner Super Admin account cannot be deleted.',
      };
    }
    const state = repo.read();
    const existingList = state.adminUsers ?? [];
    const target = existingList.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, status: 404, error: 'Staff user not found.' };
    }
    if (target.id === actor.id) {
      return {
        ok: false,
        status: 409,
        error: 'You cannot delete your own active admin account.',
      };
    }
    if (target.role === 'Super Admin' && target.active) {
      const otherSuper = existingList.filter(
        (u) => u.id !== target.id && u.role === 'Super Admin' && u.active
      );
      if (otherSuper.length === 0) {
        return {
          ok: false,
          status: 409,
          error: 'Cannot remove the last active Super Admin account.',
        };
      }
    }

    const nextState = {
      ...state,
      adminUsers: existingList.filter((u) => u.id !== userId),
    };
    appendAuditLogInState(nextState, {
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      category: 'rbac',
      action: 'STAFF_USER_DELETED',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Removed staff account ${target.name} (${target.email}).`,
    });
    repo.write(nextState);
    return { ok: true };
  };

  const updateRolePermissions = (
    incoming: Partial<Record<AdminRole, AdminPermissionKey[]>>,
    actor: AdminActor
  ) => {
    const state = repo.read();
    const nextMap = resolveRolePermissionsMap(incoming);
    const nextState = {
      ...state,
      rolePermissions: nextMap,
    };
    appendAuditLogInState(nextState, {
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      category: 'rbac',
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'role_permissions',
      summary: 'Updated staff role permission matrix.',
    });
    repo.write(nextState);
    return { ok: true as const, rolePermissions: nextMap };
  };

  const issueCustomerToken = (customerId: string): string => {
    const payload = Buffer.from(
      JSON.stringify({
        kind: 'customer',
        sub: customerId,
        exp: Date.now() + 1000 * 60 * 60 * 24 * 14,
        nonce: crypto.randomBytes(8).toString('hex'),
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', RUNTIME_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  };

  const verifyCustomerToken = (token: string): { customerId: string } | null => {
    const decoded = decodeSignedToken(token);
    if (!decoded || decoded.kind !== 'customer' || !decoded.sub) {
      return null;
    }
    return { customerId: decoded.sub };
  };

  return {
    getAdminStatus,
    bootstrapAdminPassword,
    loginAdmin,
    loginAdminWithEmail,
    verifyToken,
    resolveAdminFromToken,
    requireAdminAuth,
    requirePermission,
    getActor,
    listAdminUsers,
    upsertAdminUser,
    deleteAdminUser,
    updateRolePermissions,
    issueCustomerToken,
    verifyCustomerToken,
  };
}
