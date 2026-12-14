import { getValidGoogleAccessToken } from './oauth.ts';

export interface YouTubeMetadata {
  videoId: string;
  title: string;
  authorName: string;
  thumbnailUrl: string;
  url: string;
  transcriptAvailable: boolean;
  transcriptExcerpt: string;
}

export interface AstitvaChannelMetrics {
  channelName: string;
  channelId: string | null;
  connected: boolean;
  oauthConnected: boolean;
  oauthConfigured: boolean;
  apiKeyConfigured: boolean;
  channelIdConfigured: boolean;
  accountLabel: string | null;
  verifiedStats: {
    subscribers: string | null;
    totalViews: string | null;
    videoCount: string | null;
    estimatedMinutesWatched?: number | null;
    averageViewDurationSec?: number | null;
  } | null;
  recentVideos: Array<{
    videoId: string;
    title: string;
    publishedAt: string;
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  }>;
  unavailableMetricsNotice: string;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace('/', '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const last = parts[parts.length - 1];
      if (last && /^[a-zA-Z0-9_-]{11}$/.test(last)) return last;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Fetches verified YouTube Data API v3 (+ YouTube Analytics API when OAuth connected) stats
 * for "Astitva – Psychology & Human Behaviour". Never fabricates metrics.
 */
export async function fetchAstitvaChannelOverview(): Promise<AstitvaChannelMetrics> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  const envChannelId = process.env.YOUTUBE_CHANNEL_ID?.trim();
  const oauthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const oauth = await getValidGoogleAccessToken();

  const base: AstitvaChannelMetrics = {
    channelName: 'Astitva – Psychology & Human Behaviour',
    channelId: oauth.channelId ?? envChannelId ?? null,
    connected: false,
    oauthConnected: Boolean(oauth.token),
    oauthConfigured,
    apiKeyConfigured: Boolean(apiKey),
    channelIdConfigured: Boolean(oauth.channelId || envChannelId),
    accountLabel: oauth.accountLabel,
    verifiedStats: null,
    recentVideos: [],
    unavailableMetricsNotice:
      'Live subscriber count, watch time, audience retention, and comment feeds require YouTube Data API v3 + Google OAuth credentials. No analytics are fabricated.',
  };

  if (!oauth.token && (!apiKey || !envChannelId)) {
    return base;
  }

  try {
    let chanUrl = '';
    const headers: Record<string, string> = {};

    if (oauth.token) {
      chanUrl = envChannelId
        ? `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(
            envChannelId
          )}`
        : 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true';
      headers.Authorization = `Bearer ${oauth.token}`;
    } else if (apiKey && envChannelId) {
      chanUrl = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(
        envChannelId
      )}&key=${encodeURIComponent(apiKey)}`;
    }

    const chanRes = await fetch(chanUrl, { headers, cache: 'no-store' });
    if (!chanRes.ok) {
      return {
        ...base,
        unavailableMetricsNotice: `YouTube Data API returned HTTP ${chanRes.status}. Verify Google OAuth or YOUTUBE_API_KEY / YOUTUBE_CHANNEL_ID.`,
      };
    }

    const chanData = (await chanRes.json()) as {
      items?: Array<{
        id?: string;
        snippet?: { title?: string };
        statistics?: {
          subscriberCount?: string;
          viewCount?: string;
          videoCount?: string;
        };
      }>;
    };

    const chan = chanData.items?.[0];
    if (!chan || !chan.id) {
      return {
        ...base,
        unavailableMetricsNotice: 'No authenticated or configured YouTube channel was found.',
      };
    }

    const resolvedChannelId = chan.id;
    const searchUrl = oauth.token
      ? `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(
          resolvedChannelId
        )}&maxResults=6&order=date&type=video`
      : `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(
          resolvedChannelId
        )}&maxResults=6&order=date&type=video&key=${encodeURIComponent(apiKey!)}`;

    const searchRes = await fetch(searchUrl, { headers, cache: 'no-store' });

    const recentVideos: AstitvaChannelMetrics['recentVideos'] = [];
    if (searchRes.ok) {
      const searchData = (await searchRes.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: { title?: string; publishedAt?: string };
        }>;
      };
      const videoIds = (searchData.items ?? [])
        .map((i) => i.id?.videoId)
        .filter((v): v is string => Boolean(v));

      const statsMap = new Map<
        string,
        { viewCount?: string; likeCount?: string; commentCount?: string }
      >();
      if (videoIds.length > 0) {
        const statsUrl = oauth.token
          ? `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(
              videoIds.join(',')
            )}`
          : `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(
              videoIds.join(',')
            )}&key=${encodeURIComponent(apiKey!)}`;
        const statsRes = await fetch(statsUrl, { headers, cache: 'no-store' });
        if (statsRes.ok) {
          const statsData = (await statsRes.json()) as {
            items?: Array<{
              id: string;
              statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
            }>;
          };
          for (const v of statsData.items ?? []) {
            if (v.statistics) statsMap.set(v.id, v.statistics);
          }
        }
      }

      for (const item of searchData.items ?? []) {
        const vid = item.id?.videoId;
        if (vid) {
          const st = statsMap.get(vid);
          recentVideos.push({
            videoId: vid,
            title: item.snippet?.title ?? 'Untitled',
            publishedAt: item.snippet?.publishedAt ?? '',
            viewCount: st?.viewCount,
            likeCount: st?.likeCount,
            commentCount: st?.commentCount,
          });
        }
      }
    }

    // Attempt real YouTube Analytics API query if OAuth is connected
    let estimatedMinutesWatched: number | null = null;
    let averageViewDurationSec: number | null = null;
    if (oauth.token) {
      try {
        const endDate = new Date().toISOString().slice(0, 10);
        const startDate = new Date(Date.now() - 28 * 86400_000).toISOString().slice(0, 10);
        const analyticsUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=${startDate}&endDate=${endDate}&metrics=estimatedMinutesWatched,averageViewDuration`;
        const aRes = await fetch(analyticsUrl, {
          headers: { Authorization: `Bearer ${oauth.token}` },
          cache: 'no-store',
        });
        if (aRes.ok) {
          const aJson = (await aRes.json()) as { rows?: Array<[number, number]> };
          const row = aJson.rows?.[0];
          if (row) {
            estimatedMinutesWatched = Number(row[0] ?? 0);
            averageViewDurationSec = Number(row[1] ?? 0);
          }
        }
      } catch {
        // Analytics scope optional; leave null when unavailable
      }
    }

    return {
      ...base,
      channelName: chan.snippet?.title ?? base.channelName,
      channelId: resolvedChannelId,
      connected: true,
      verifiedStats: {
        subscribers: chan.statistics?.subscriberCount ?? null,
        totalViews: chan.statistics?.viewCount ?? null,
        videoCount: chan.statistics?.videoCount ?? null,
        estimatedMinutesWatched,
        averageViewDurationSec,
      },
      recentVideos,
      unavailableMetricsNotice: oauth.token
        ? 'Connected via verified Google OAuth 2.0.'
        : 'Public stats verified via YouTube Data API v3. Private YouTube Analytics (watch time, retention, uploads, comment replies) require Google OAuth.',
    };
  } catch (err) {
    return {
      ...base,
      unavailableMetricsNotice:
        err instanceof Error ? err.message : 'Unable to reach YouTube Data API v3.',
    };
  }
}

/**
 * Fetches real public YouTube oEmbed metadata and attempts caption extraction from public watch page.
 */
export async function fetchYouTubeVideoMetadata(urlOrId: string): Promise<YouTubeMetadata> {
  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) {
    throw new Error('Could not parse a valid 11-character YouTube video ID or URL.');
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;

  let title = `YouTube Video (${videoId})`;
  let authorName = 'Unknown Creator';
  let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const oembedRes = await fetch(oembedUrl, { cache: 'no-store' });
  if (oembedRes.ok) {
    const data = (await oembedRes.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    title = data.title ?? title;
    authorName = data.author_name ?? authorName;
    thumbnailUrl = data.thumbnail_url ?? thumbnailUrl;
  }

  let transcriptAvailable = false;
  let transcriptExcerpt = '';

  try {
    const pageRes = await fetch(canonicalUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const captionMatch = html.match(/"captionTracks":\s*(\[[^\]]+\])/);
      if (captionMatch) {
        const tracks = JSON.parse(captionMatch[1]) as Array<{ baseUrl?: string }>;
        const trackUrl = tracks[0]?.baseUrl;
        if (trackUrl) {
          const capRes = await fetch(trackUrl, { cache: 'no-store' });
          if (capRes.ok) {
            const xml = await capRes.text();
            const textSegments = [...xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) =>
              m[1]
                .replace(/&amp;/g, '&')
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .trim()
            );
            const joined = textSegments.filter(Boolean).join(' ');
            if (joined.length > 0) {
              transcriptAvailable = true;
              transcriptExcerpt = joined.slice(0, 4000);
            }
          }
        }
      }
    }
  } catch {
    // Public caption extraction unavailable; proceed honestly with metadata.
  }

  return {
    videoId,
    title,
    authorName,
    thumbnailUrl,
    url: canonicalUrl,
    transcriptAvailable,
    transcriptExcerpt,
  };
}
