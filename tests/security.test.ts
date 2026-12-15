import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server/app.ts';
import { MemoryStoreRepository } from '../src/server/repositories/storeRepository.ts';

interface RunningServer {
  baseUrl: string;
  repo: MemoryStoreRepository;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<RunningServer> {
  const repo = new MemoryStoreRepository();
  const app = createApiApp(repo);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    repo,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function getSetCookies(res: Response): string[] {
  const headersObj = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headersObj.getSetCookie === 'function') {
    return headersObj.getSetCookie();
  }
  const combined = res.headers.get('set-cookie');
  return combined ? [combined] : [];
}

function extractCookiePair(setCookies: string[], name: string): { value: string; raw: string } | null {
  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = firstPart.slice(0, eqIdx).trim();
    if (key === name) {
      return {
        value: decodeURIComponent(firstPart.slice(eqIdx + 1).trim()),
        raw,
      };
    }
  }
  return null;
}

describe('Juniha Care Security Hardening Verification', () => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('emits hardened security headers without X-Powered-By or iframe-blocking X-Frame-Options', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const res = await fetch(`${srv.baseUrl}/api/v1/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-frame-options')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('permissions-policy')).toContain('camera=()');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('frame-ancestors');
  });

  it('hashes passwords with scrypt$16384$8$1$, issues HttpOnly cookies, and revokes sessions on logout', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'SuperSecretPass123!' }),
    });
    expect(bootRes.status).toBe(201);
    const bootData = (await bootRes.json()) as { token: string };
    const bootCookies = getSetCookies(bootRes);
    const adminCookie = extractCookiePair(bootCookies, 'jc_admin_session');
    const csrfCookie = extractCookiePair(bootCookies, 'jc_csrf');
    expect(adminCookie).not.toBeNull();
    expect(adminCookie?.raw).toContain('HttpOnly');
    expect(adminCookie?.raw).toContain('SameSite=Lax');
    expect(csrfCookie).not.toBeNull();

    const storedState = srv.repo.read();
    expect(storedState.adminPasswordHash?.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(storedState.adminUsers?.[0]?.passwordHash?.startsWith('scrypt$16384$8$1$')).toBe(true);

    // Cookie session authenticates /admin/me without Authorization header
    const meCookieRes = await fetch(`${srv.baseUrl}/api/v1/admin/me`, {
      headers: { Cookie: `jc_admin_session=${encodeURIComponent(adminCookie!.value)}` },
    });
    expect(meCookieRes.status).toBe(200);

    // Logout clears cookie and revokes token
    const logoutRes = await fetch(`${srv.baseUrl}/api/v1/admin/logout`, {
      method: 'POST',
      headers: {
        Cookie: `jc_admin_session=${encodeURIComponent(adminCookie!.value)}; jc_csrf=${encodeURIComponent(
          csrfCookie!.value
        )}`,
        'X-CSRF-Token': csrfCookie!.value,
      },
    });
    expect(logoutRes.status).toBe(200);
    const clearedCookie = extractCookiePair(getSetCookies(logoutRes), 'jc_admin_session');
    expect(clearedCookie?.raw).toContain('Max-Age=0');

    // Replaying revoked bearer token or cookie must fail with 401
    const replayRes = await fetch(`${srv.baseUrl}/api/v1/admin/me`, {
      headers: { Authorization: `Bearer ${bootData.token}` },
    });
    expect(replayRes.status).toBe(401);
  });

  it('enforces CSRF double-submit token and same-origin validation on cookie-authenticated mutations', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'CsrfTestPass123!' }),
    });
    expect(bootRes.status).toBe(201);
    const cookies = getSetCookies(bootRes);
    const adminCookie = extractCookiePair(cookies, 'jc_admin_session')!;
    const csrfCookie = extractCookiePair(cookies, 'jc_csrf')!;

    // 1. Missing X-CSRF-Token on cookie-authenticated mutation -> 403
    const missingCsrfRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `jc_admin_session=${encodeURIComponent(adminCookie.value)}; jc_csrf=${encodeURIComponent(
          csrfCookie.value
        )}`,
      },
      body: JSON.stringify({
        name: 'Order Staff',
        email: 'orders@junihacare.com',
        role: 'Order Manager',
        active: true,
        password: 'StaffPassword99!',
      }),
    });
    expect(missingCsrfRes.status).toBe(403);

    // 2. Cross-origin Origin header -> 403 even with CSRF token
    const badOriginRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example',
        Cookie: `jc_admin_session=${encodeURIComponent(adminCookie.value)}; jc_csrf=${encodeURIComponent(
          csrfCookie.value
        )}`,
        'X-CSRF-Token': csrfCookie.value,
      },
      body: JSON.stringify({
        name: 'Order Staff',
        email: 'orders@junihacare.com',
        role: 'Order Manager',
        active: true,
        password: 'StaffPassword99!',
      }),
    });
    expect(badOriginRes.status).toBe(403);

    // 3. Same-origin + matching X-CSRF-Token -> 200
    const validCsrfRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.baseUrl,
        Cookie: `jc_admin_session=${encodeURIComponent(adminCookie.value)}; jc_csrf=${encodeURIComponent(
          csrfCookie.value
        )}`,
        'X-CSRF-Token': csrfCookie.value,
      },
      body: JSON.stringify({
        name: 'Order Staff',
        email: 'orders@junihacare.com',
        role: 'Order Manager',
        active: true,
        password: 'StaffPassword99!',
      }),
    });
    expect(validCsrfRes.status).toBe(200);
  });

  it('rate limits repeated login attempts with HTTP 429 and Retry-After', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    let got429 = false;
    let retryAfterHeader: string | null = null;
    for (let i = 0; i < 30; i += 1) {
      const res = await fetch(`${srv.baseUrl}/api/v1/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'wrong-passcode' }),
      });
      if (res.status === 429) {
        got429 = true;
        retryAfterHeader = res.headers.get('retry-after');
        break;
      }
    }
    expect(got429).toBe(true);
    expect(Number(retryAfterHeader)).toBeGreaterThanOrEqual(1);
  });

  it('rejects prototype pollution and query operator keys in request body and query parameters', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    // Send raw JSON with literal "__proto__" key
    const protoRes = await fetch(`${srv.baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"fullName":"Test","phoneOrEmail":"01711000000","topic":"General","message":"Hello","__proto__":{"polluted":true}}',
    });
    expect(protoRes.status).toBe(400);

    // Dollar-prefixed operator in JSON body
    const dollarBodyRes = await fetch(`${srv.baseUrl}/api/v1/customers/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: { $ne: '' } }),
    });
    expect(dollarBodyRes.status).toBe(400);

    // Dollar-prefixed operator in query string
    const dollarQueryRes = await fetch(`${srv.baseUrl}/api/v1/catalog?$where=1`);
    expect(dollarQueryRes.status).toBe(400);
  });

  it('blocks spoofed data-URI image headers, SVG uploads, and mismatched upload extensions', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'UploadGuard123!' }),
    });
    const { token } = (await bootRes.json()) as { token: string };

    // 1. Spoofed PNG data URI containing HTML/script bytes
    const fakePngBase64 = Buffer.from('<script>alert(1)</script>', 'utf8').toString('base64');
    const makeProductPayload = (id: string, imgUrl: string) => ({
      id,
      slug: id,
      name: `Test Serum ${id}`,
      brand: 'Juniha',
      originCountry: 'South Korea',
      category: 'Serums',
      skinTypes: ['All Skin Types'],
      concerns: ['Hydration'],
      shortSummary: 'Hydrating serum for daily barrier care.',
      description: 'Hydrating serum for daily barrier care with gentle active ingredients.',
      keyIngredients: ['Hyaluronic Acid'],
      howToUse: 'Apply 2-3 drops to damp skin.',
      images: [
        {
          id: `${id}-img-1`,
          url: imgUrl,
          isMain: true,
          sortOrder: 0,
        },
      ],
      variants: [
        {
          id: `${id}-v1`,
          label: '30ml',
          priceBdt: 500,
          stock: 5,
          sku: `SKU-${id}`,
        },
      ],
      featured: false,
      active: true,
    });

    const badProductRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        makeProductPayload('prod-spoof-img', `data:image/png;base64,${fakePngBase64}`)
      ),
    });
    expect(badProductRes.status).toBe(400);
    const badProductJson = (await badProductRes.json()) as { error?: string };
    expect(badProductJson.error).toContain('JPEG/PNG/WebP');

    // 2. Mismatched extension for presigned media upload
    const badPresignRes = await fetch(`${srv.baseUrl}/api/v1/admin/media/presign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fileName: 'exploit.svg',
        contentType: 'image/png',
        sizeBytes: 2048,
        folder: 'products',
      }),
    });
    expect(badPresignRes.status).toBe(400);

    // 3. Valid PNG magic bytes pass validation
    const realPngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]).toString('base64');
    const okProductRes = await fetch(`${srv.baseUrl}/api/v1/admin/products`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        makeProductPayload('prod-valid-img', `data:image/png;base64,${realPngHeader}`)
      ),
    });
    expect(okProductRes.status).toBe(200);
  });

  it('prevents RBAC privilege escalation by non-Super-Admin users and locks Super Admin permissions', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const bootRes = await fetch(`${srv.baseUrl}/api/v1/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'OwnerPass123!' }),
    });
    const { token: superToken } = (await bootRes.json()) as { token: string };

    // Create an Admin user with rbac.manage custom permission (not Super Admin)
    const createAdminRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superToken}`,
      },
      body: JSON.stringify({
        name: 'Delegated Admin',
        email: 'admin2@junihacare.com',
        role: 'Admin',
        active: true,
        password: 'AdminUserPass123!',
        customPermissions: ['dashboard.view', 'rbac.manage'],
      }),
    });
    expect(createAdminRes.status).toBe(200);

    // Super Admin cannot have Super Admin role permissions stripped via PATCH
    const baseUsersRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const baseUsersData = (await baseUsersRes.json()) as {
      rolePermissions: Record<string, string[]>;
    };

    const mutateSuperPermRes = await fetch(`${srv.baseUrl}/api/v1/admin/roles/permissions`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superToken}`,
      },
      body: JSON.stringify({
        rolePermissions: {
          ...baseUsersData.rolePermissions,
          'Super Admin': ['dashboard.view'],
        },
      }),
    });
    expect(mutateSuperPermRes.status).toBe(200);
    const mutateSuperPermJson = (await mutateSuperPermRes.json()) as {
      rolePermissions: Record<string, string[]>;
    };
    expect(mutateSuperPermJson.rolePermissions['Super Admin']).toContain('rbac.manage');
    expect(mutateSuperPermJson.rolePermissions['Super Admin'].length).toBeGreaterThan(5);

    // Log in as Delegated Admin
    const admin2LoginRes = await fetch(`${srv.baseUrl}/api/v1/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin2@junihacare.com', password: 'AdminUserPass123!' }),
    });
    expect(admin2LoginRes.status).toBe(200);
    const { token: admin2Token } = (await admin2LoginRes.json()) as { token: string };

    // Non-Super Admin attempting to create a Super Admin must get 403
    const escalateRes = await fetch(`${srv.baseUrl}/api/v1/admin/users`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin2Token}`,
      },
      body: JSON.stringify({
        name: 'Rogue Super',
        email: 'rogue@junihacare.com',
        role: 'Super Admin',
        active: true,
        password: 'RoguePass123!',
      }),
    });
    expect(escalateRes.status).toBe(403);

    // Non-Super Admin attempting to modify role permissions must get 403
    const patchPermRes = await fetch(`${srv.baseUrl}/api/v1/admin/roles/permissions`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${admin2Token}`,
      },
      body: JSON.stringify({
        rolePermissions: {
          ...baseUsersData.rolePermissions,
          'Order Manager': ['dashboard.view', 'rbac.manage'],
        },
      }),
    });
    expect(patchPermRes.status).toBe(403);
  });

  it('enforces customer ownership on profiles, addresses, and server carts for passworded accounts', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const regA = await fetch(`${srv.baseUrl}/api/v1/customers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Alice Care',
        phone: '01711111111',
        password: 'AliceSecret123!',
        savedZone: 'Inside Dhaka',
        savedArea: 'Dhanmondi',
        savedAddress: 'Road 7A, Dhaka',
      }),
    });
    expect(regA.status).toBe(201);
    const aliceData = (await regA.json()) as { customer: { id: string; phone: string }; token: string };
    expect(srv.repo.read().customers.find((c) => c.id === aliceData.customer.id)?.passwordHash?.startsWith('scrypt$16384$8$1$')).toBe(true);

    const regB = await fetch(`${srv.baseUrl}/api/v1/customers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Bob Care',
        phone: '01722222222',
        password: 'BobSecret123!',
        savedZone: 'Inside Dhaka',
        savedArea: 'Banani',
        savedAddress: 'Road 11, Dhaka',
      }),
    });
    const bobData = (await regB.json()) as { customer: { id: string }; token: string };

    // 1. Unauthenticated access to Alice's password-protected profile (even knowing phone) -> 401
    const unauthPatch = await fetch(`${srv.baseUrl}/api/v1/customers/${aliceData.customer.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerPhone: aliceData.customer.phone,
        fullName: 'Hijacked Name',
      }),
    });
    expect(unauthPatch.status).toBe(401);

    // 2. Bob attempting to edit Alice's address or read Alice's cart -> 403
    const idorAddress = await fetch(
      `${srv.baseUrl}/api/v1/customers/${aliceData.customer.id}/addresses`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bobData.token}`,
        },
        body: JSON.stringify({
          customerPhone: aliceData.customer.phone,
          address: {
            label: 'Evil',
            fullName: 'Bob',
            phone: '01722222222',
            deliveryZone: 'Inside Dhaka',
            district: 'Dhaka',
            areaOrUpazila: 'Banani',
            streetAddress: 'Street 1, Block C',
          },
        }),
      }
    );
    expect(idorAddress.status).toBe(403);

    const idorCart = await fetch(
      `${srv.baseUrl}/api/v1/cart?customerId=${encodeURIComponent(aliceData.customer.id)}`,
      {
        headers: { Authorization: `Bearer ${bobData.token}` },
      }
    );
    expect(idorCart.status).toBe(403);

    // 3. Alice's own bearer token succeeds
    const alicePatch = await fetch(`${srv.baseUrl}/api/v1/customers/${aliceData.customer.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aliceData.token}`,
      },
      body: JSON.stringify({
        fullName: 'Alice Updated',
      }),
    });
    expect(alicePatch.status).toBe(200);
  });

  it('hardens password reset with attempt lockout, session invalidation, and production preview omission', async () => {
    const srv = await startTestServer();
    cleanups.push(srv.close);

    const regRes = await fetch(`${srv.baseUrl}/api/v1/customers/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Reset User',
        phone: '01733333333',
        password: 'OldPassword123!',
        savedZone: 'Inside Dhaka',
        savedArea: 'Uttara',
        savedAddress: 'Sector 10',
      }),
    });
    const { token: oldToken } = (await regRes.json()) as { token: string };

    // Request reset code (dev mode returns resetCodePreview)
    const reqResetRes = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01733333333' }),
    });
    expect(reqResetRes.status).toBe(200);
    const reqResetData = (await reqResetRes.json()) as { resetCodePreview?: string };
    expect(reqResetData.resetCodePreview).toBeTruthy();

    // 5 wrong attempts invalidate the code and return 429 on 5th attempt
    for (let i = 1; i <= 4; i += 1) {
      const badTry = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '01733333333',
          code: '000000',
          newPassword: 'NewPassword123!',
        }),
      });
      expect(badTry.status).toBe(401);
    }
    const fifthTry = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01733333333',
        code: '000000',
        newPassword: 'NewPassword123!',
      }),
    });
    expect(fifthTry.status).toBe(429);

    // Even the previously valid code is now invalidated
    const replayValidCode = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01733333333',
        code: reqResetData.resetCodePreview,
        newPassword: 'NewPassword123!',
      }),
    });
    expect(replayValidCode.status).toBe(400);

    // Request a fresh code, wait >=1s so new iat > passwordChangedAt (since JWT iat is 1s granularity if integer, or ms)
    const reqResetRes2 = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '01733333333' }),
    });
    const reqResetData2 = (await reqResetRes2.json()) as { resetCodePreview?: string };
    await new Promise((r) => setTimeout(r, 20));

    const confirmOk = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: '01733333333',
        code: reqResetData2.resetCodePreview,
        newPassword: 'NewPassword123!',
      }),
    });
    expect(confirmOk.status).toBe(200);
    const confirmData = (await confirmOk.json()) as { token: string };

    // Old token minted before passwordChangedAt is now rejected
    const oldMeRes = await fetch(`${srv.baseUrl}/api/v1/customers/me`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    expect(oldMeRes.status).toBe(401);

    // New token works
    const newMeRes = await fetch(`${srv.baseUrl}/api/v1/customers/me`, {
      headers: { Authorization: `Bearer ${confirmData.token}` },
    });
    expect(newMeRes.status).toBe(200);

    // Production mode must never expose resetCodePreview
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodResetRes = await fetch(`${srv.baseUrl}/api/v1/customers/password-reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '01733333333' }),
      });
      expect(prodResetRes.status).toBe(200);
      const prodData = (await prodResetRes.json()) as { resetCodePreview?: string };
      expect(prodData.resetCodePreview).toBeUndefined();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
