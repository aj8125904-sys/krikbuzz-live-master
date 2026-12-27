import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { UserProfile } from '../shared/types.ts';

const TOKEN_SECRET =
  process.env['SESSION_SECRET']?.trim() || crypto.randomBytes(32).toString('hex');

const ADMIN_OWNER_EMAIL = 'hemantjha295@gmail.com';
const ADMIN_CLAIM_SETTING_KEY = 'admin_claim_hash';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

interface TokenPayload {
  sub: number;
  email: string;
  role: 'fan' | 'admin';
  exp: number;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    const expected = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, expected.length, (err, derived) => {
      if (err) return resolve(false);
      if (derived.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf8');
}

export function signToken(user: { id: number; email: string; role: 'fan' | 'admin' }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7, // 7 days
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

export function verifyLocalToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sigB64] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', TOKEN_SECRET).update(`${header}.${body}`).digest(),
    );
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!payload.sub || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function toUserProfile(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'fan',
    avatarUrl: row.avatarUrl,
    authProvider: row.authProvider,
  };
}

export async function resolveUserFromToken(token: string): Promise<UserProfile | null> {
  const local = verifyLocalToken(token);
  if (local) {
    try {
      const [row] = await db.select().from(users).where(eq(users.id, local.sub)).limit(1);
      if (!row) return null;
      return toUserProfile(row);
    } catch (error) {
      console.error('Failed to look up authenticated user:', error);
      return null;
    }
  }

  // Fallback: verify as Firebase Google ID Token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').toLowerCase().trim();
    if (!email) return null;
    const displayName = decoded.name?.trim() || email.split('@')[0] || 'Cricket Fan';
    const isVerifiedOwner = Boolean(decoded.email_verified && email === ADMIN_OWNER_EMAIL);
    const uid = decoded.uid;

    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      const nextRole = isVerifiedOwner ? 'admin' : existing.role;
      if (existing.role !== nextRole || existing.avatarUrl !== (decoded.picture ?? existing.avatarUrl)) {
        const [updated] = await db
          .update(users)
          .set({
            role: nextRole,
            avatarUrl: decoded.picture ?? existing.avatarUrl,
            authProvider: 'google',
          })
          .where(eq(users.id, existing.id))
          .returning();
        return toUserProfile(updated);
      }
      return toUserProfile(existing);
    }

    const [inserted] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: displayName,
        role: isVerifiedOwner ? 'admin' : 'fan',
        avatarUrl: decoded.picture ?? null,
        authProvider: 'google',
      })
      .onConflictDoUpdate({
        target: users.email,
        set: {
          name: displayName,
          avatarUrl: decoded.picture ?? null,
          authProvider: 'google',
        },
      })
      .returning();
    return toUserProfile(inserted);
  } catch {
    return null;
  }
}

export const AUTH_COOKIE_NAME = 'krikbuzz_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = req.headers['x-forwarded-proto'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim() === 'https';
  }
  return req.secure;
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const secure = isHttpsRequest(req);
  const maxAge = 60 * 60 * 24 * 7; // 7 days
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${AUTH_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function extractRequestToken(req: Request): { token: string | null; fromCookie: boolean } {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[AUTH_COOKIE_NAME]?.trim();
  if (cookieToken) return { token: cookieToken, fromCookie: true };
  return { token: null, fromCookie: false };
}

function isSafeCookieMutationOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with']) return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : undefined) ??
      req.headers.host ??
      ''
    ).toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const { token, fromCookie } = extractRequestToken(req);
  if (token && (!fromCookie || isSafeCookieMutationOrigin(req))) {
    req.user = (await resolveUserFromToken(token)) ?? undefined;
  }
  next();
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { token, fromCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (fromCookie && !isSafeCookieMutationOrigin(req)) {
    res.status(403).json({ error: 'Cross-site request rejected.' });
    return;
  }
  const user = await resolveUserFromToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.user = user;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin privileges required for this action.' });
    return;
  }
  next();
}

export async function isAdminClaimAvailable(): Promise<{
  envPasscodeConfigured: boolean;
  claimedHashExists: boolean;
}> {
  const envPasscode = process.env['ADMIN_PASSCODE']?.trim() || '';
  if (envPasscode) {
    return { envPasscodeConfigured: true, claimedHashExists: false };
  }
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, ADMIN_CLAIM_SETTING_KEY))
      .limit(1);
    return { envPasscodeConfigured: false, claimedHashExists: Boolean(row) };
  } catch {
    return { envPasscodeConfigured: false, claimedHashExists: false };
  }
}

export async function verifyOrClaimAdminPasscode(passcode: string): Promise<{
  ok: boolean;
  mode: 'env' | 'claimed' | 'verified';
  error?: string;
}> {
  const trimmed = passcode.trim();
  if (trimmed.length < 6) {
    return { ok: false, mode: 'env', error: 'Passcode must be at least 6 characters.' };
  }

  const envPasscode = process.env['ADMIN_PASSCODE']?.trim() || '';
  if (envPasscode) {
    const a = crypto.createHash('sha256').update(trimmed).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    if (crypto.timingSafeEqual(a, b)) {
      return { ok: true, mode: 'env' };
    }
    return { ok: false, mode: 'env', error: 'Incorrect admin passcode.' };
  }

  const [existing] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, ADMIN_CLAIM_SETTING_KEY))
    .limit(1);

  if (!existing) {
    const hash = await hashPassword(trimmed);
    const inserted = await db
      .insert(appSettings)
      .values({ key: ADMIN_CLAIM_SETTING_KEY, valueJson: { hash } })
      .onConflictDoNothing()
      .returning();
    if (inserted.length > 0) {
      return { ok: true, mode: 'claimed' };
    }
    // Race condition: re-read stored hash
    const [raced] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, ADMIN_CLAIM_SETTING_KEY))
      .limit(1);
    const racedHash = (raced?.valueJson as { hash?: string } | undefined)?.hash;
    if (racedHash && (await verifyPassword(trimmed, racedHash))) {
      return { ok: true, mode: 'verified' };
    }
    return { ok: false, mode: 'verified', error: 'Admin passcode already claimed.' };
  }

  const storedHash = (existing.valueJson as { hash?: string } | undefined)?.hash;
  if (!storedHash) {
    return { ok: false, mode: 'verified', error: 'Admin credential store unavailable.' };
  }
  const ok = await verifyPassword(trimmed, storedHash);
  return ok
    ? { ok: true, mode: 'verified' }
    : { ok: false, mode: 'verified', error: 'Incorrect admin passcode.' };
}
