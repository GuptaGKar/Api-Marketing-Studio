import crypto from 'node:crypto';
import type { MetaIntegrationState, PlatformId } from './types.ts';

const GRAPH_VERSION = 'v21.0';

// Server-side token vault (never leaked to browser bundles)
interface MetaTokenVault {
  userAccessToken?: string;
  pageAccessToken?: string;
}

const vault: MetaTokenVault = {};

export function getMetaOAuthConfig(): { configured: boolean; appId?: string; redirectUri: string } {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    configured: Boolean(appId && appSecret),
    appId,
    redirectUri: `${baseUrl}/auth/meta/callback`,
  };
}

export function buildMetaAuthUrl(): { ok: boolean; url?: string; error?: string; redirectUri: string } {
  const cfg = getMetaOAuthConfig();
  if (!cfg.configured || !cfg.appId) {
    return {
      ok: false,
      redirectUri: cfg.redirectUri,
      error: 'META_APP_ID and META_APP_SECRET are not configured on the server.',
    };
  }
  const state = crypto.randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    state,
    response_type: 'code',
    scope: 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish',
  });
  return {
    ok: true,
    redirectUri: cfg.redirectUri,
    url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`,
  };
}

export async function exchangeMetaCodeForTokens(
  code: string
): Promise<{ ok: boolean; metaState?: MetaIntegrationState; error?: string }> {
  const cfg = getMetaOAuthConfig();
  const appSecret = process.env.META_APP_SECRET;
  if (!cfg.configured || !cfg.appId || !appSecret) {
    return { ok: false, error: 'Meta App credentials are not configured.' };
  }

  try {
    const tokenRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?` +
        new URLSearchParams({
          client_id: cfg.appId,
          redirect_uri: cfg.redirectUri,
          client_secret: appSecret,
          code,
        })
    );
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message: string };
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return { ok: false, error: tokenJson.error?.message || 'Meta token exchange failed.' };
    }

    vault.userAccessToken = tokenJson.access_token;

    // Fetch user's managed Facebook Pages and linked Instagram Professional accounts
    const pagesRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(
        tokenJson.access_token
      )}`
    );
    const pagesJson = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token?: string;
        instagram_business_account?: { id: string; username?: string };
      }>;
      error?: { message: string };
    };

    if (!pagesRes.ok) {
      return { ok: false, error: pagesJson.error?.message || 'Failed to load Facebook Pages.' };
    }

    const firstPage = pagesJson.data?.[0];
    if (firstPage?.access_token) {
      vault.pageAccessToken = firstPage.access_token;
    }

    const expiresAt = tokenJson.expires_in
      ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
      : undefined;

    return {
      ok: true,
      metaState: {
        connected: true,
        accountName: firstPage?.name || 'Meta Business Account',
        pageId: firstPage?.id,
        pageName: firstPage?.name,
        instagramAccountId: firstPage?.instagram_business_account?.id,
        instagramUsername: firstPage?.instagram_business_account?.username,
        instagramAccountType: firstPage?.instagram_business_account ? 'BUSINESS' : 'PERSONAL_UNSUPPORTED',
        tokenExpiresAt: expiresAt,
        scopes: ['pages_show_list', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'],
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Meta OAuth network failure.' };
  }
}

export async function publishToMetaPlatform(params: {
  platform: PlatformId;
  metaState: MetaIntegrationState;
  caption: string;
  publicImageUrl?: string;
  linkUrl?: string;
}): Promise<{
  ok: boolean;
  platformPostId?: string;
  permalink?: string;
  error?: string;
  errorCategory?: 'TRANSIENT' | 'PERMANENT' | 'NOT_CONNECTED';
}> {
  const { platform, metaState, caption, publicImageUrl, linkUrl } = params;

  if (!metaState.connected || !vault.pageAccessToken) {
    return {
      ok: false,
      errorCategory: 'NOT_CONNECTED',
      error: 'Meta Graph API account is not connected. Connect Facebook Page & Instagram Professional account or use Manual Export.',
    };
  }

  if (platform === 'facebook') {
    if (!metaState.pageId) {
      return { ok: false, errorCategory: 'PERMANENT', error: 'No Facebook Page selected.' };
    }
    try {
      const endpoint = publicImageUrl
        ? `https://graph.facebook.com/${GRAPH_VERSION}/${metaState.pageId}/photos`
        : `https://graph.facebook.com/${GRAPH_VERSION}/${metaState.pageId}/feed`;

      const body: Record<string, string> = {
        access_token: vault.pageAccessToken,
      };
      if (publicImageUrl) {
        body.url = publicImageUrl;
        body.caption = linkUrl ? `${caption}\n\nOrder here: ${linkUrl}` : caption;
      } else {
        body.message = caption;
        if (linkUrl) body.link = linkUrl;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { id?: string; post_id?: string; error?: { message: string; is_transient?: boolean } };
      if (!res.ok || (!data.id && !data.post_id)) {
        return {
          ok: false,
          errorCategory: data.error?.is_transient ? 'TRANSIENT' : 'PERMANENT',
          error: data.error?.message || 'Facebook Graph API rejected the post.',
        };
      }
      const postId = data.post_id || data.id!;
      return {
        ok: true,
        platformPostId: postId,
        permalink: `https://www.facebook.com/${postId}`,
      };
    } catch (err) {
      return {
        ok: false,
        errorCategory: 'TRANSIENT',
        error: err instanceof Error ? err.message : 'Network error calling Facebook Graph API.',
      };
    }
  }

  if (platform === 'instagram') {
    if (!metaState.instagramAccountId || metaState.instagramAccountType === 'PERSONAL_UNSUPPORTED') {
      return {
        ok: false,
        errorCategory: 'PERMANENT',
        error: 'Instagram API publishing requires a linked Instagram Business or Creator Professional account.',
      };
    }
    if (!publicImageUrl) {
      return {
        ok: false,
        errorCategory: 'PERMANENT',
        error: 'Instagram Graph API requires a publicly accessible HTTPS image URL (upload creative to marketing-published Supabase bucket).',
      };
    }
    try {
      // Step 1: Create media container
      const createRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${metaState.instagramAccountId}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_url: publicImageUrl,
            caption,
            access_token: vault.pageAccessToken,
          }),
        }
      );
      const createData = (await createRes.json()) as { id?: string; error?: { message: string; is_transient?: boolean } };
      if (!createRes.ok || !createData.id) {
        return {
          ok: false,
          errorCategory: createData.error?.is_transient ? 'TRANSIENT' : 'PERMANENT',
          error: createData.error?.message || 'Failed to create Instagram media container.',
        };
      }

      // Step 2: Publish container
      const pubRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${metaState.instagramAccountId}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creation_id: createData.id,
            access_token: vault.pageAccessToken,
          }),
        }
      );
      const pubData = (await pubRes.json()) as { id?: string; error?: { message: string; is_transient?: boolean } };
      if (!pubRes.ok || !pubData.id) {
        return {
          ok: false,
          errorCategory: pubData.error?.is_transient ? 'TRANSIENT' : 'PERMANENT',
          error: pubData.error?.message || 'Failed to publish Instagram media container.',
        };
      }

      return {
        ok: true,
        platformPostId: pubData.id,
      };
    } catch (err) {
      return {
        ok: false,
        errorCategory: 'TRANSIENT',
        error: err instanceof Error ? err.message : 'Network error calling Instagram Graph API.',
      };
    }
  }

  return {
    ok: false,
    errorCategory: 'NOT_CONNECTED',
    error: `Direct API publishing is not supported for "${platform}". Use manual download & share.`,
  };
}

export function disconnectMetaVault(): void {
  vault.userAccessToken = undefined;
  vault.pageAccessToken = undefined;
}
