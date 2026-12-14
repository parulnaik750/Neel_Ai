import { getValidInstagramCredentials } from '@/lib/services/oauth';

export interface InstagramAccountOverview {
  brandName: string;
  connected: boolean;
  oauthConfigured: boolean;
  verifiedStats: {
    username: string | null;
    followersCount: number | null;
    mediaCount: number | null;
  } | null;
  recentMedia: Array<{
    id: string;
    caption?: string;
    mediaType?: string;
    likeCount?: number;
    commentsCount?: number;
    timestamp?: string;
  }>;
  statusMessage: string;
}

export async function fetchInstagramAccountOverview(): Promise<InstagramAccountOverview> {
  const creds = await getValidInstagramCredentials();
  const oauthConfigured = Boolean(
    process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim()
  );

  const base: InstagramAccountOverview = {
    brandName: 'Astitva – Psychology & Human Behaviour',
    connected: false,
    oauthConfigured,
    verifiedStats: null,
    recentMedia: [],
    statusMessage:
      'Meta Instagram Platform API not connected. Analytics and auto-publishing are disabled until OAuth/Business credentials are configured; manual export & 9:16 Reel rendering remain fully active.',
  };

  if (!creds.accessToken || !creds.accountId) {
    return base;
  }

  try {
    const isIgLogin = creds.apiBase.includes('graph.instagram.com');
    const profileFields = isIgLogin
      ? 'id,username,followers_count,media_count'
      : 'username,followers_count,media_count';
    const profileUrl = isIgLogin
      ? `${creds.apiBase}/me?fields=${profileFields}&access_token=${encodeURIComponent(
          creds.accessToken
        )}`
      : `${creds.apiBase}/${encodeURIComponent(
          creds.accountId
        )}?fields=${profileFields}&access_token=${encodeURIComponent(creds.accessToken)}`;

    const profileRes = await fetch(profileUrl, { cache: 'no-store' });

    if (!profileRes.ok) {
      return {
        ...base,
        statusMessage: `Meta Instagram API returned HTTP ${profileRes.status}. Verify Meta OAuth or META_INSTAGRAM_ACCESS_TOKEN.`,
      };
    }

    const profile = (await profileRes.json()) as {
      username?: string;
      followers_count?: number;
      media_count?: number;
    };

    const mediaUrl = isIgLogin
      ? `${creds.apiBase}/me/media?fields=id,caption,media_type,like_count,comments_count,timestamp&limit=6&access_token=${encodeURIComponent(
          creds.accessToken
        )}`
      : `${creds.apiBase}/${encodeURIComponent(
          creds.accountId
        )}/media?fields=id,caption,media_type,like_count,comments_count,timestamp&limit=6&access_token=${encodeURIComponent(
          creds.accessToken
        )}`;

    const mediaRes = await fetch(mediaUrl, { cache: 'no-store' });

    let recentMedia: InstagramAccountOverview['recentMedia'] = [];
    if (mediaRes.ok) {
      const mData = (await mediaRes.json()) as {
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          like_count?: number;
          comments_count?: number;
          timestamp?: string;
        }>;
      };
      recentMedia = (mData.data ?? []).map((m) => ({
        id: m.id,
        caption: m.caption,
        mediaType: m.media_type,
        likeCount: m.like_count,
        commentsCount: m.comments_count,
        timestamp: m.timestamp,
      }));
    }

    return {
      ...base,
      connected: true,
      verifiedStats: {
        username: profile.username ?? creds.username ?? null,
        followersCount: profile.followers_count ?? null,
        mediaCount: profile.media_count ?? null,
      },
      recentMedia,
      statusMessage: isIgLogin
        ? 'Connected via Meta Instagram Login OAuth v21.0.'
        : 'Connected to Meta Instagram Graph API v21.0.',
    };
  } catch (err) {
    return {
      ...base,
      statusMessage:
        err instanceof Error ? err.message : 'Unable to reach Meta Instagram API.',
    };
  }
}

export async function publishInstagramReelViaMetaApi(params: {
  publicVideoUrl: string;
  caption: string;
}): Promise<{ ok: boolean; mediaId?: string; error?: string }> {
  const creds = await getValidInstagramCredentials();
  if (!creds.accessToken || !creds.accountId) {
    return {
      ok: false,
      error:
        'Meta Instagram Platform API credentials are not configured. Use the Manual Publishing Workflow to export your 9:16 Reel, SRT subtitles, and caption.',
    };
  }

  try {
    const createRes = await fetch(
      `${creds.apiBase}/${encodeURIComponent(creds.accountId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'REELS',
          video_url: params.publicVideoUrl,
          caption: params.caption,
          access_token: creds.accessToken,
        }),
      }
    );

    const createJson = (await createRes.json()) as { id?: string; error?: { message?: string } };
    if (!createRes.ok || !createJson.id) {
      return {
        ok: false,
        error: createJson.error?.message ?? `Media container creation failed (${createRes.status})`,
      };
    }

    const publishRes = await fetch(
      `${creds.apiBase}/${encodeURIComponent(creds.accountId)}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: createJson.id,
          access_token: creds.accessToken,
        }),
      }
    );

    const pubJson = (await publishRes.json()) as { id?: string; error?: { message?: string } };
    if (!publishRes.ok || !pubJson.id) {
      return {
        ok: false,
        error: pubJson.error?.message ?? `Media publish failed (${publishRes.status})`,
      };
    }

    return { ok: true, mediaId: pubJson.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Meta Graph API publish error',
    };
  }
}
