import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';
import { getSessionSecret } from './secrets.ts';

export type StudioRole = 'owner' | 'admin' | 'reviewer' | 'editor';

export interface StudioSession {
  userId: string;
  email: string;
  name: string;
  role: StudioRole;
  authProvider: 'local_studio' | 'supabase_auth';
  issuedAt: number;
  expiresAt: number;
}

const SESSION_COOKIE = 'balaji_studio_session';
function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url');
}

export function createSessionToken(session: StudioSession): string {
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf-8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): StudioSession | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expected = signPayload(payloadB64);
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as StudioSession;
    if (decoded.expiresAt < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function isHttps(req: Request): boolean {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

/** SameSite=None needs HTTPS (embedded previews); plain-HTTP local use gets a Lax cookie. */
function cookieOptions(req: Request) {
  const https = isHttps(req);
  return { httpOnly: true, secure: https, sameSite: https ? ('none' as const) : ('lax' as const), path: '/' };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge: 7 * 24 * 60 * 60 * 1000 });
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

/** True only for a browser on this machine talking to the server directly (no tunnel or proxy). */
export function isDirectLocalRequest(req: Request): boolean {
  const addr = req.socket.remoteAddress || '';
  const loopback = addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  const proxied = Boolean(
    req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers.forwarded
  );
  return loopback && !proxied;
}

/** Cookies are sent by other sites too, so a cross-site request may not change anything with one. */
function isCrossSiteWrite(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}

export async function verifySupabaseUserJwt(
  accessToken: string,
  supabaseUrl: string,
  anonKey: string
): Promise<StudioSession | null> {
  try {
    if (!supabaseUrl || !anonKey) return null;
    const client = createClient(supabaseUrl, anonKey);
    const { data, error } = await client.auth.getUser(accessToken);
    if (error || !data.user) return null;
    // The store's customers may live in the same Supabase project, so a role must be set explicitly.
    const rawRole = String(data.user.app_metadata?.role || '');
    const role = (rawRole === 'marketing_manager' ? 'admin' : rawRole) as StudioRole;
    if (!['owner', 'admin', 'reviewer', 'editor'].includes(role)) return null;
    return {
      userId: data.user.id,
      email: data.user.email || 'owner@balajiprovision.in',
      name: (data.user.user_metadata?.full_name as string) || data.user.email || 'Store Owner',
      role,
      authProvider: 'supabase_auth',
      issuedAt: Date.now(),
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  studioSession?: StudioSession;
}

export function extractSessionFromRequest(req: Request): StudioSession | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE] && !isCrossSiteWrite(req)) {
    return verifySessionToken(cookies[SESSION_COOKIE]);
  }
  return null;
}

export function requireStudioAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = extractSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in to Balaji Marketing Studio.' });
    return;
  }
  req.studioSession = session;
  next();
}

export function requireRole(allowedRoles: StudioRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.studioSession) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.studioSession.role)) {
      res.status(403).json({ error: `Role "${req.studioSession.role}" is not authorized for this action.` });
      return;
    }
    next();
  };
}

// Lightweight in-memory rate limiter for AI & Auth endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment before retrying.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
