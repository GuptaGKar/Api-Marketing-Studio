import crypto from 'node:crypto';
import { readSecrets, updateSecrets, type MetaPageSecret } from './secrets.ts';
import type { MetaIntegrationState } from './types.ts';

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v27.0';
export const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];

/** The address this studio is reached at. Set APP_URL when it is not this computer. */
export function getBaseUrl(): string {
  const configured = process.env.APP_URL && !/^MY_/.test(process.env.APP_URL) ? process.env.APP_URL : '';
  return (configured || `http://localhost:${Number(process.env.PORT) || 3000}`).replace(/\/$/, '');
}

export function getMetaOAuthConfig(): { configured: boolean; appId?: string; redirectUri: string } {
  const appId = process.env.META_APP_ID;
  return {
    configured: Boolean(appId && process.env.META_APP_SECRET),
    appId,
    redirectUri: `${getBaseUrl()}/auth/meta/callback`,
  };
}

const pendingStates = new Map<string, number>();

/** Each sign-in link works once, for 15 minutes, and only if this server issued it. */
export function consumeMetaAuthState(state: string): boolean {
  const expiresAt = pendingStates.get(state);
  pendingStates.delete(state);
  return Boolean(expiresAt && expiresAt > Date.now());
}

export function buildMetaAuthUrl(): { ok: boolean; url?: string; error?: string; redirectUri: string } {
  const cfg = getMetaOAuthConfig();
  if (!cfg.configured || !cfg.appId) {
    return { ok: false, redirectUri: cfg.redirectUri, error: 'Enter your Meta App ID and App Secret first.' };
  }
  const state = crypto.randomBytes(16).toString('hex');
  pendingStates.set(state, Date.now() + 15 * 60_000);
  const params = new URLSearchParams({
    client_id: cfg.appId, redirect_uri: cfg.redirectUri, state, response_type: 'code', scope: SCOPES.join(','),
  });
  return { ok: true, redirectUri: cfg.redirectUri, url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params}` };
}

export interface GraphError extends Error {
  /** Meta says the same request may work if sent again. */
  transient: boolean;
  /** No answer came back, so the request may or may not have worked. */
  noAnswer: boolean;
}

function graphError(text: string, transient = false, noAnswer = false): GraphError {
  return Object.assign(new Error(text), { transient, noAnswer });
}

export async function graph<T>(url: string, init: RequestInit = {}, timeoutMs = 60_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw graphError(`Meta could not be reached: ${err instanceof Error ? err.message : 'network error'}`, true, true);
  }
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; error_user_msg?: string; is_transient?: boolean; code?: number };
  };
  if (!res.ok || json.error) {
    const e = json.error;
    const expired = e?.code === 190 ? ' Your Facebook sign-in has expired. Connect it again in Connections.' : '';
    throw graphError(`${e?.error_user_msg || e?.message || `Meta answered with an error (HTTP ${res.status}).`}${expired}`, Boolean(e?.is_transient) || res.status >= 500);
  }
  return json as T;
}

export const postJson = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

function toState(pages: MetaPageSecret[], selected: MetaPageSecret | undefined): MetaIntegrationState {
  return {
    connected: Boolean(selected),
    accountName: selected?.name,
    pageId: selected?.id,
    pageName: selected?.name,
    instagramAccountId: selected?.instagramAccountId,
    instagramUsername: selected?.instagramUsername,
    instagramAccountType: selected?.instagramAccountId ? 'BUSINESS' : undefined,
    scopes: SCOPES,
    availablePages: pages.map((p) => ({ id: p.id, name: p.name, instagramUsername: p.instagramUsername })),
  };
}

export async function exchangeMetaCodeForTokens(code: string): Promise<{ ok: boolean; metaState?: MetaIntegrationState; error?: string }> {
  const cfg = getMetaOAuthConfig();
  const secret = process.env.META_APP_SECRET;
  if (!cfg.appId || !secret) return { ok: false, error: 'Meta App ID and App Secret are not set.' };
  try {
    const short = await graph<{ access_token: string }>(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: cfg.appId, client_secret: secret, redirect_uri: cfg.redirectUri, code })}`
    );
    // Page tokens taken from a long-lived user token keep working for scheduled posts.
    const long = await graph<{ access_token: string }>(
      `${GRAPH}/oauth/access_token?${new URLSearchParams({
        grant_type: 'fb_exchange_token', client_id: cfg.appId, client_secret: secret, fb_exchange_token: short.access_token,
      })}`
    );
    const res = await graph<{
      data?: Array<{ id: string; name: string; access_token?: string; instagram_business_account?: { id: string; username?: string } }>;
    }>(`${GRAPH}/me/accounts?${new URLSearchParams({ fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100', access_token: long.access_token })}`);
    const pages: MetaPageSecret[] = (res.data || [])
      .filter((p) => p.access_token)
      .map((p) => ({
        id: p.id, name: p.name, accessToken: p.access_token!,
        instagramAccountId: p.instagram_business_account?.id, instagramUsername: p.instagram_business_account?.username,
      }));
    if (!pages.length) {
      return { ok: false, error: 'No Facebook Page was shared with the studio. Connect again and tick your Page and Instagram account.' };
    }
    const selected = pages.find((p) => p.instagramAccountId) || pages[0];
    updateSecrets({ meta: { userAccessToken: long.access_token, selectedPageId: selected.id, pages } });
    return { ok: true, metaState: toState(pages, selected) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Connecting to Meta failed.' };
  }
}

export function getSelectedPage(): MetaPageSecret | undefined {
  const meta = readSecrets().meta;
  return meta?.pages.find((p) => p.id === meta.selectedPageId);
}

export function selectMetaPage(pageId: string): MetaIntegrationState {
  const meta = readSecrets().meta;
  const page = meta?.pages.find((p) => p.id === pageId);
  if (!meta || !page) throw new Error('That Page is not connected.');
  updateSecrets({ meta: { ...meta, selectedPageId: pageId } });
  return toState(meta.pages, page);
}

/** What is really connected, read from the stored tokens rather than from an old label in the database. */
export function currentMetaState(): MetaIntegrationState {
  const meta = readSecrets().meta;
  return toState(meta?.pages || [], getSelectedPage());
}

export function disconnectMetaVault(): void {
  updateSecrets({ meta: undefined });
}
