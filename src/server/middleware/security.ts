import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const ADMIN_SESSION_COOKIE = 'jc_admin_session';
export const CUSTOMER_SESSION_COOKIE = 'jc_customer_session';
export const CSRF_COOKIE_NAME = 'jc_csrf';

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.toLowerCase().includes('https')) {
    return true;
  }
  if (Array.isArray(proto) && proto.some((p) => p.toLowerCase().includes('https'))) {
    return true;
  }
  if (process.env.NODE_ENV === 'production' && process.env.APP_URL?.startsWith('https://')) {
    return true;
  }
  return false;
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header || typeof header !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function buildCookieHeader(
  req: Request,
  name: string,
  value: string,
  maxAgeSeconds: number,
  httpOnly: boolean
): string {
  const secure = isHttpsRequest(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (httpOnly) {
    parts.push('HttpOnly');
  }
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  res.append('Set-Cookie', buildCookieHeader(req, name, value, maxAgeSeconds, true));
}

export function clearSessionCookie(req: Request, res: Response, name: string): void {
  res.append('Set-Cookie', buildCookieHeader(req, name, '', 0, true));
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const cookies = parseCookies(req);
  const existing = cookies[CSRF_COOKIE_NAME];
  if (existing && /^[a-f0-9]{64}$/i.test(existing)) {
    return existing;
  }
  const token = crypto.randomBytes(32).toString('hex');
  res.append(
    'Set-Cookie',
    buildCookieHeader(req, CSRF_COOKIE_NAME, token, 60 * 60 * 24 * 14, false)
  );
  return token;
}

export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' https: data: blob:",
      "connect-src 'self' https: wss:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function containsDangerousKey(value: unknown, depth = 0): boolean {
  if (depth > 25 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (containsDangerousKey(item, depth + 1)) return true;
    }
    return false;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key) || key.startsWith('$')) {
      return true;
    }
    if (containsDangerousKey(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export function rejectDangerousKeysMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (containsDangerousKey(req.body) || containsDangerousKey(req.query)) {
    res.status(400).json({
      error: 'Rejected unsafe property key in request payload.',
    });
    return;
  }
  next();
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message: string;
  keyFn?: (req: Request) => string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const rawKey = options.keyFn ? options.keyFn(req) : req.ip || 'unknown';
    const key = rawKey.trim() || 'unknown';

    if (buckets.size > 2500) {
      for (const [k, stamps] of buckets.entries()) {
        if (stamps.every((ts) => ts <= windowStart)) {
          buckets.delete(k);
        }
      }
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => ts > windowStart);
    res.setHeader('X-RateLimit-Limit', String(options.max));

    if (recent.length >= options.max) {
      const oldest = recent[0] ?? now;
      const retryAfterSecs = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSecs));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: retryAfterSecs,
      });
      return;
    }

    recent.push(now);
    buckets.set(key, recent);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - recent.length)));
    next();
  };
}

function normalizeHostEquivalence(host: string): string {
  const lower = host.trim().toLowerCase();
  return lower.replace(/^127\.0\.0\.1(?=:|$)/, 'localhost');
}

function isOriginAllowedForRequest(req: Request, originHeader: string): boolean {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }
  const originHost = normalizeHostEquivalence(parsedOrigin.host);
  const candidates = new Set<string>();
  const forwardedHost = req.headers['x-forwarded-host'];
  if (typeof forwardedHost === 'string' && forwardedHost.trim()) {
    candidates.add(normalizeHostEquivalence(forwardedHost.split(',')[0]));
  }
  const directHost = req.get('host');
  if (directHost) {
    candidates.add(normalizeHostEquivalence(directHost));
  }
  if (process.env.APP_URL) {
    try {
      candidates.add(normalizeHostEquivalence(new URL(process.env.APP_URL).host));
    } catch {
      // Ignore malformed env APP_URL
    }
  }
  return candidates.has(originHost);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isPaymentWebhookOrCallback(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    /^\/payments\/(sslcommerz|bkash|nagad)\/(ipn|callback)$/.test(lower)
  );
}

export function csrfProtectionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (isPaymentWebhookOrCallback(req.path)) {
    next();
    return;
  }

  const originHeader =
    typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (originHeader && !isOriginAllowedForRequest(req, originHeader)) {
    res.status(403).json({
      error: 'Forbidden: Cross-origin state-changing request rejected.',
    });
    return;
  }

  const cookies = parseCookies(req);
  const hasSessionCookie = Boolean(
    cookies[ADMIN_SESSION_COOKIE] || cookies[CUSTOMER_SESSION_COOKIE]
  );
  const hasCsrfCookie = Boolean(cookies[CSRF_COOKIE_NAME]);
  const hasBearer = Boolean(
    req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
  );

  // Enforce double-submit CSRF token when using cookie sessions (or when a browser carries jc_csrf)
  if ((hasSessionCookie && !hasBearer) || hasCsrfCookie) {
    const cookieToken = cookies[CSRF_COOKIE_NAME] ?? '';
    const headerToken =
      typeof req.headers['x-csrf-token'] === 'string'
        ? req.headers['x-csrf-token'].trim()
        : '';
    if (!cookieToken || !headerToken || !timingSafeStringEqual(cookieToken, headerToken)) {
      res.status(403).json({
        error: 'Forbidden: Invalid or missing CSRF token.',
      });
      return;
    }
  }

  next();
}
