import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Server-only secrets that must survive a restart: session key, owner password
 * hash and connected-account tokens. Kept out of the main database so nothing
 * here can reach the browser through /api/studio/state. File mode is 0600.
 */
const SECRETS_FILE = path.resolve(process.cwd(), '.studio-data/secrets.json');

export interface MetaPageSecret {
  id: string;
  name: string;
  accessToken: string;
  instagramAccountId?: string;
  instagramUsername?: string;
}

interface StudioSecrets {
  sessionSecret?: string;
  ownerPassword?: { salt: string; hash: string };
  meta?: { userAccessToken?: string; selectedPageId?: string; pages: MetaPageSecret[] };
  /** Provider keys typed into the studio. Same names as the .env file. */
  keys?: Record<string, string>;
}

let cache: StudioSecrets | null = null;

export function readSecrets(): StudioSecrets {
  if (cache) return cache;
  if (!fs.existsSync(SECRETS_FILE)) {
    cache = {};
    return cache;
  }
  // A damaged file must stop startup: silently starting empty would drop the owner password.
  cache = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf-8')) as StudioSecrets;
  return cache;
}

export function updateSecrets(patch: Partial<StudioSecrets>): void {
  const next = { ...readSecrets(), ...patch };
  fs.mkdirSync(path.dirname(SECRETS_FILE), { recursive: true });
  const tmp = `${SECRETS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmp, SECRETS_FILE);
  cache = next;
}

export function getSessionSecret(): string {
  if (process.env.STUDIO_SESSION_SECRET) return process.env.STUDIO_SESSION_SECRET;
  const existing = readSecrets().sessionSecret;
  if (existing) return existing;
  const sessionSecret = crypto.randomBytes(48).toString('base64url');
  updateSecrets({ sessionSecret });
  return sessionSecret;
}

export const MIN_PASSWORD_LENGTH = 10;

export function isOwnerPasswordSet(): boolean {
  return Boolean(process.env.STUDIO_OWNER_PASSWORD || readSecrets().ownerPassword);
}

export function setOwnerPassword(password: string): void {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  updateSecrets({ ownerPassword: { salt, hash } });
}

export function checkOwnerPassword(password: string): boolean {
  const fromEnv = process.env.STUDIO_OWNER_PASSWORD;
  if (fromEnv) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(fromEnv).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const stored = readSecrets().ownerPassword;
  if (!stored) return false;
  const actual = crypto.scryptSync(password, stored.salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(stored.hash, 'hex'));
}

/** Printed in the server log; needed to set the first password from another machine. */
export const setupCode = crypto.randomBytes(5).toString('hex');

/** Keys the owner can enter in the studio instead of editing the .env file. */
export const STUDIO_KEYS = [
  'OPENROUTER_API_KEY',
  'VAAYA_API_KEY',
  'GEMINI_API_KEY',
  'ANTHROPIC_API_KEY',
  'DASHSCOPE_API_KEY',
  'META_APP_ID',
  'META_APP_SECRET',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_TEMPLATE_NAME',
  'WHATSAPP_TEMPLATE_LANGUAGE',
  'SUPABASE_SERVICE_ROLE_KEY',
  'APP_URL',
] as const;
export type StudioKey = (typeof STUDIO_KEYS)[number];

const isPlaceholder = (v: string | undefined) => !v || /^MY_/.test(v);

/** Values from the real environment win; keys saved in the studio fill the gaps. */
export function loadStoredKeys(): void {
  const stored = readSecrets().keys || {};
  for (const name of STUDIO_KEYS) {
    if (!isPlaceholder(process.env[name])) continue;
    if (stored[name]) process.env[name] = stored[name];
    else delete process.env[name];
  }
}

export function saveStudioKey(name: StudioKey, value: string): void {
  const keys = { ...readSecrets().keys };
  if (value) {
    keys[name] = value;
    process.env[name] = value;
  } else {
    delete keys[name];
    delete process.env[name];
  }
  updateSecrets({ keys });
}

/** Says which keys exist, never what they are. */
export function describeStudioKeys(): Record<StudioKey, { set: boolean; hint: string }> {
  const plain = new Set<string>(['META_APP_ID', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_NAME', 'WHATSAPP_TEMPLATE_LANGUAGE', 'APP_URL']);
  return Object.fromEntries(
    STUDIO_KEYS.map((name) => {
      const v = process.env[name] || '';
      return [name, { set: Boolean(v), hint: plain.has(name) ? v : v ? `ends in ${v.slice(-4)}` : '' }];
    })
  ) as Record<StudioKey, { set: boolean; hint: string }>;
}
