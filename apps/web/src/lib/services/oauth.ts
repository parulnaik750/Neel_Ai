import {
  getOAuthConnectionTokens,
  saveOAuthConnection,
} from '../db/index.ts';

export const GOOGLE_OAUTH_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.readonly',
];

export const INSTAGRAM_OAUTH_SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_comments',
  'instagram_business_manage_insights',
  'instagram_business_content_publish',
];

export function resolveAppBaseUrl(reqOrigin?: string): string {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (reqOrigin) {
    return reqOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getGoogleRedirectUri(reqOrigin?: string): string {
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${resolveAppBaseUrl(reqOrigin)}/api/auth/google/callback`;
}

export function getInstagramRedirectUri(reqOrigin?: string): string {
  const explicit = process.env.META_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${resolveAppBaseUrl(reqOrigin)}/api/auth/instagram/callback`;
}

export function buildGoogleAuthUrl(params: { origin?: string; state: string }): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured on the server.');
  }
  const redirectUri = getGoogleRedirectUri(params.origin);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_OAUTH_SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('prompt', 'select_account consent');
  url.searchParams.set('state', params.state);
  return url.toString();
}

export async function exchangeGoogleCode(params: {
  code: string;
  origin?: string;
}): Promise<{
  email: string | null;
  channelId: string | null;
  channelTitle: string | null;
  scopes: string[];
}> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured.');
  }

  const redirectUri = getGoogleRedirectUri(params.origin);
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || `Google token exchange failed (${tokenRes.status})`
    );
  }

  const accessToken = tokenData.access_token;
  const expiresAt = tokenData.expires_in
    ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
    : null;
  const scopes = tokenData.scope ? tokenData.scope.split(/\s+/).filter(Boolean) : GOOGLE_OAUTH_SCOPES;

  // Verify authenticated Google user & YouTube channel
  let email: string | null = null;
  let channelId: string | null = null;
  let channelTitle: string | null = null;

  try {
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    if (userRes.ok) {
      const userJson = (await userRes.json()) as { email?: string };
      email = userJson.email ?? null;
    }
  } catch {
    // non-fatal
  }

  try {
    const ytRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      }
    );
    if (ytRes.ok) {
      const ytJson = (await ytRes.json()) as {
        items?: Array<{ id?: string; snippet?: { title?: string } }>;
      };
      const ch = ytJson.items?.[0];
      if (ch?.id) {
        channelId = ch.id;
        channelTitle = ch.snippet?.title ?? null;
      }
    }
  } catch {
    // non-fatal
  }

  await saveOAuthConnection({
    provider: 'google',
    accountLabel: email ?? channelTitle ?? 'Google Account',
    accountId: channelId ?? email,
    scopes,
    accessToken,
    refreshToken: tokenData.refresh_token ?? null,
    expiresAt,
    metadata: { email, channelId, channelTitle },
  });

  return { email, channelId, channelTitle, scopes };
}

/**
 * Returns a live Google OAuth access token (refreshing automatically if expired).
 * Falls back to GOOGLE_OAUTH_ACCESS_TOKEN if explicitly set in env.
 */
export async function getValidGoogleAccessToken(): Promise<{
  token: string | null;
  scopes: string[];
  accountLabel: string | null;
  channelId: string | null;
  channelTitle: string | null;
}> {
  const stored = await getOAuthConnectionTokens('google');
  if (stored) {
    const expiresMs = stored.expiresAt ? Date.parse(stored.expiresAt) : 0;
    const needsRefresh = Boolean(expiresMs && expiresMs - Date.now() < 60_000);

    if (!needsRefresh) {
      return {
        token: stored.accessToken,
        scopes: stored.scopes,
        accountLabel: stored.accountLabel,
        channelId: typeof stored.metadata.channelId === 'string' ? stored.metadata.channelId : null,
        channelTitle:
          typeof stored.metadata.channelTitle === 'string' ? stored.metadata.channelTitle : null,
      };
    }

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (stored.refreshToken && clientId && clientSecret) {
      try {
        const refRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: stored.refreshToken,
            grant_type: 'refresh_token',
          }),
        });
        const refJson = (await refRes.json()) as {
          access_token?: string;
          expires_in?: number;
          scope?: string;
        };
        if (refRes.ok && refJson.access_token) {
          const nextExpires = refJson.expires_in
            ? new Date(Date.now() + refJson.expires_in * 1000).toISOString()
            : null;
          const nextScopes = refJson.scope
            ? refJson.scope.split(/\s+/).filter(Boolean)
            : stored.scopes;
          await saveOAuthConnection({
            provider: 'google',
            accountLabel: stored.accountLabel,
            accountId: stored.accountId,
            scopes: nextScopes,
            accessToken: refJson.access_token,
            refreshToken: stored.refreshToken,
            expiresAt: nextExpires,
            metadata: stored.metadata,
          });
          return {
            token: refJson.access_token,
            scopes: nextScopes,
            accountLabel: stored.accountLabel,
            channelId:
              typeof stored.metadata.channelId === 'string' ? stored.metadata.channelId : null,
            channelTitle:
              typeof stored.metadata.channelTitle === 'string' ? stored.metadata.channelTitle : null,
          };
        }
      } catch {
        // Fall through to check env or return null
      }
    }
  }

  const envToken = process.env.GOOGLE_OAUTH_ACCESS_TOKEN?.trim() || null;
  return {
    token: envToken,
    scopes: envToken ? GOOGLE_OAUTH_SCOPES : [],
    accountLabel: envToken ? 'Configured Server Token' : null,
    channelId: process.env.YOUTUBE_CHANNEL_ID?.trim() || null,
    channelTitle: null,
  };
}

export function buildInstagramAuthUrl(params: { origin?: string; state: string }): string {
  const appId = process.env.META_APP_ID?.trim();
  if (!appId) {
    throw new Error('META_APP_ID is not configured on the server.');
  }
  const redirectUri = getInstagramRedirectUri(params.origin);
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.searchParams.set('enable_fb_login', '0');
  url.searchParams.set('force_authentication', '1');
  url.searchParams.set('client_id', appId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', INSTAGRAM_OAUTH_SCOPES.join(','));
  url.searchParams.set('state', params.state);
  return url.toString();
}

export async function exchangeInstagramCode(params: {
  code: string;
  origin?: string;
}): Promise<{ username: string | null; accountId: string; accountType: string | null }> {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    throw new Error('META_APP_ID and META_APP_SECRET must be configured.');
  }

  const redirectUri = getInstagramRedirectUri(params.origin);
  const shortRes = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code: params.code,
    }),
  });

  const shortData = (await shortRes.json()) as {
    access_token?: string;
    user_id?: string | number;
    error_message?: string;
  };

  if (!shortRes.ok || !shortData.access_token) {
    throw new Error(
      shortData.error_message || `Instagram token exchange failed (${shortRes.status})`
    );
  }

  let finalToken = shortData.access_token;
  let expiresAt: string | null = null;

  // Attempt exchange for a 60-day long-lived token
  try {
    const longUrl = new URL('https://graph.instagram.com/access_token');
    longUrl.searchParams.set('grant_type', 'ig_exchange_token');
    longUrl.searchParams.set('client_secret', appSecret);
    longUrl.searchParams.set('access_token', shortData.access_token);
    const longRes = await fetch(longUrl.toString(), { cache: 'no-store' });
    if (longRes.ok) {
      const longData = (await longRes.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (longData.access_token) {
        finalToken = longData.access_token;
        if (longData.expires_in) {
          expiresAt = new Date(Date.now() + longData.expires_in * 1000).toISOString();
        }
      }
    }
  } catch {
    // Keep short-lived token if long-lived exchange fails
  }

  // Verify authenticated Instagram account
  const meRes = await fetch(
    `https://graph.instagram.com/v21.0/me?fields=id,username,account_type&access_token=${encodeURIComponent(
      finalToken
    )}`,
    { cache: 'no-store' }
  );

  if (!meRes.ok) {
    throw new Error(`Instagram account verification failed (HTTP ${meRes.status}).`);
  }

  const me = (await meRes.json()) as {
    id?: string;
    username?: string;
    account_type?: string;
  };
  const accountId = me.id ?? String(shortData.user_id ?? '');
  if (!accountId) {
    throw new Error('Could not resolve authenticated Instagram account ID.');
  }

  await saveOAuthConnection({
    provider: 'instagram',
    accountLabel: me.username ? `@${me.username}` : accountId,
    accountId,
    scopes: INSTAGRAM_OAUTH_SCOPES,
    accessToken: finalToken,
    refreshToken: null,
    expiresAt,
    metadata: {
      username: me.username ?? null,
      accountType: me.account_type ?? null,
      apiBase: 'https://graph.instagram.com/v21.0',
    },
  });

  return {
    username: me.username ?? null,
    accountId,
    accountType: me.account_type ?? null,
  };
}

export async function getValidInstagramCredentials(): Promise<{
  accessToken: string | null;
  accountId: string | null;
  username: string | null;
  apiBase: string;
}> {
  const stored = await getOAuthConnectionTokens('instagram');
  if (stored?.accessToken && stored.accountId) {
    const expired = stored.expiresAt ? Date.parse(stored.expiresAt) <= Date.now() : false;
    if (!expired) {
      return {
        accessToken: stored.accessToken,
        accountId: stored.accountId,
        username: typeof stored.metadata.username === 'string' ? stored.metadata.username : null,
        apiBase:
          typeof stored.metadata.apiBase === 'string'
            ? stored.metadata.apiBase
            : 'https://graph.instagram.com/v21.0',
      };
    }
  }

  const envToken = process.env.META_INSTAGRAM_ACCESS_TOKEN?.trim() || null;
  const envId = process.env.META_INSTAGRAM_BUSINESS_ID?.trim() || null;
  return {
    accessToken: envToken,
    accountId: envId,
    username: null,
    apiBase: 'https://graph.facebook.com/v21.0',
  };
}
