import type { CalendarEventItem, EmailMessageSummary } from '@nova/shared';
import { getValidGoogleAccessToken } from '@/lib/services/oauth';

function classifyEmail(from: string, subject: string, snippet: string): EmailMessageSummary['category'] {
  const combined = `${from} ${subject} ${snippet}`.toLowerCase();
  if (/youtube|instagram|astitva|creator|sponsor|collab/.test(combined)) return 'creator';
  if (/urgent|deadline|invoice|meeting|interview|offer/.test(combined)) return 'important';
  if (/github|vercel|pr|commit|deploy|project|code/.test(combined)) return 'work';
  if (/noreply|notification|alert|newsletter|digest/.test(combined)) return 'updates';
  return 'primary';
}

export async function fetchGmailMessages(params?: {
  query?: string;
  maxResults?: number;
}): Promise<{
  connected: boolean;
  accountEmail: string | null;
  messages: EmailMessageSummary[];
  statusMessage: string;
}> {
  const auth = await getValidGoogleAccessToken();
  if (!auth.token) {
    return {
      connected: false,
      accountEmail: null,
      messages: [],
      statusMessage:
        'Google OAuth is not connected. Connect your Google Account in Connected Apps to read, summarize, and draft Gmail replies.',
    };
  }

  const maxResults = Math.min(20, Math.max(1, params?.maxResults ?? 10));
  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  listUrl.searchParams.set('maxResults', String(maxResults));
  if (params?.query?.trim()) {
    listUrl.searchParams.set('q', params.query.trim());
  }

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${auth.token}` },
    cache: 'no-store',
  });

  if (!listRes.ok) {
    const errTxt = await listRes.text();
    return {
      connected: false,
      accountEmail: auth.accountLabel,
      messages: [],
      statusMessage: `Gmail API returned HTTP ${listRes.status}: ${errTxt.slice(0, 180)}`,
    };
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const refs = (listData.messages ?? []).slice(0, maxResults);
  const details = await Promise.all(
    refs.map(async (ref): Promise<EmailMessageSummary | null> => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        {
          headers: { Authorization: `Bearer ${auth.token!}` },
          cache: 'no-store',
        }
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const headers = msg.payload?.headers ?? [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
      const from = getHeader('From') || 'Unknown sender';
      const subject = getHeader('Subject') || '(No subject)';
      const date = getHeader('Date') || '';
      const snippet = msg.snippet ?? '';

      return {
        id: msg.id,
        threadId: msg.threadId,
        from,
        subject,
        snippet,
        date,
        unread: Boolean(msg.labelIds?.includes('UNREAD')),
        category: classifyEmail(from, subject, snippet),
      };
    })
  );

  return {
    connected: true,
    accountEmail: auth.accountLabel,
    messages: details.filter((item): item is EmailMessageSummary => Boolean(item)),
    statusMessage: `Connected to Gmail (${auth.accountLabel ?? 'Google OAuth'}).`,
  };
}

export async function createGmailDraft(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ ok: boolean; draftId?: string; error?: string }> {
  const auth = await getValidGoogleAccessToken();
  if (!auth.token) {
    return { ok: false, error: 'Google OAuth not connected.' };
  }

  const rawMime = [
    `To: ${params.to.replace(/[\r\n]/g, '')}`,
    `Subject: ${params.subject.replace(/[\r\n]/g, '')}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ].join('\r\n');

  const raw = Buffer.from(rawMime, 'utf8').toString('base64url');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { raw } }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { ok: false, error: `Gmail draft failed (${res.status}): ${err.slice(0, 180)}` };
  }

  const data = (await res.json()) as { id?: string };
  return { ok: true, draftId: data.id };
}

export async function fetchGoogleCalendarEvents(maxResults = 12): Promise<{
  connected: boolean;
  events: CalendarEventItem[];
  statusMessage: string;
}> {
  const auth = await getValidGoogleAccessToken();
  if (!auth.token) {
    return {
      connected: false,
      events: [],
      statusMessage: 'Connect Google OAuth in Connected Apps to sync live Google Calendar events.',
    };
  }

  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('maxResults', String(maxResults));
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', new Date().toISOString());

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${auth.token}` },
    cache: 'no-store',
  });

  if (!res.ok) {
    const err = await res.text();
    return {
      connected: false,
      events: [],
      statusMessage: `Google Calendar API returned HTTP ${res.status}: ${err.slice(0, 160)}`,
    };
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  const events: CalendarEventItem[] = (data.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary ?? '(Untitled event)',
    start: ev.start?.dateTime ?? ev.start?.date ?? '',
    end: ev.end?.dateTime ?? ev.end?.date ?? '',
    location: ev.location,
    htmlLink: ev.htmlLink,
  }));

  return {
    connected: true,
    events,
    statusMessage: `Synced ${events.length} upcoming events from Google Calendar.`,
  };
}
