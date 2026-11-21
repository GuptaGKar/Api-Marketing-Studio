import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';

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
const SESSION_SECRET =
  process.env.STUDIO_SESSION_SECRET ||
  crypto.createHash('sha256').update(process.env.GEMINI_API_KEY || 'balaji-local-studio-key').digest('hex');

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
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

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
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
    const metaRole = (data.user.app_metadata?.role as StudioRole) || 'owner';
    return {
      userId: data.user.id,
      email: data.user.email || 'owner@balajiprovision.in',
      name: (data.user.user_metadata?.full_name as string) || data.user.email || 'Store Owner',
      role: ['owner', 'admin', 'reviewer', 'editor'].includes(metaRole) ? metaRole : 'owner',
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
  if (cookies[SESSION_COOKIE]) {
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
