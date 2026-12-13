import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { IServerStoreRepository } from '../repositories/storeRepository.ts';

export interface AuthService {
  getAdminStatus(): { configured: boolean; envManaged: boolean };
  bootstrapAdminPassword(passcode: string): { ok: true; token: string } | { ok: false; error: string };
  loginAdmin(
    passcode: string,
    clientKey: string
  ): { ok: true; token: string } | { ok: false; error: string; status: number };
  verifyToken(token: string): boolean;
  requireAdminAuth(req: Request, res: Response, next: NextFunction): void;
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

export function createAuthService(repo: IServerStoreRepository): AuthService {
  const failedAttempts = new Map<string, { count: number; lockUntil: number }>();

  const issueToken = (): string => {
    const payload = Buffer.from(
      JSON.stringify({
        role: 'owner',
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

  const verifyToken = (token: string): boolean => {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', RUNTIME_SIGNING_SECRET)
      .update(payload)
      .digest('base64url');

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        role?: string;
        exp?: number;
      };
      return decoded.role === 'owner' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
    } catch {
      return false;
    }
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
      return { ok: false as const, error: 'Owner passcode is already configured via environment.' };
    }
    const state = repo.read();
    if (state.adminPasswordHash) {
      return { ok: false as const, error: 'Owner passcode has already been claimed.' };
    }
    const next = { ...state, adminPasswordHash: hashPasscode(passcode) };
    repo.write(next);
    return { ok: true as const, token: issueToken() };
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
      const nextCount = (record?.count ?? 0) + 1;
      failedAttempts.set(clientKey, {
        count: nextCount >= 5 ? 0 : nextCount,
        lockUntil: nextCount >= 5 ? now + 30_000 : 0,
      });
      return {
        ok: false as const,
        status: 401,
        error:
          nextCount >= 5
            ? 'Security lock: 30s cooldown after 5 incorrect attempts.'
            : 'Incorrect owner passcode.',
      };
    }

    failedAttempts.delete(clientKey);
    return { ok: true as const, token: issueToken() };
  };

  const requireAdminAuth = (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Bearer token required.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!verifyToken(token)) {
      res.status(401).json({ error: 'Unauthorized: Session expired or invalid token.' });
      return;
    }
    next();
  };

  return {
    getAdminStatus,
    bootstrapAdminPassword,
    loginAdmin,
    verifyToken,
    requireAdminAuth,
  };
}
