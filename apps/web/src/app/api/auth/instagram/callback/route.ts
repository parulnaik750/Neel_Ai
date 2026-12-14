import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { logActivity } from '@/lib/db';
import { exchangeInstagramCode } from '@/lib/services/oauth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error_reason') ?? url.searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent(`Instagram OAuth declined: ${oauthError}`)}`
    );
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get('nova_ig_oauth_state')?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent('Invalid or expired Instagram OAuth state.')}`
    );
  }

  try {
    const result = await exchangeInstagramCode({ code, origin });
    await logActivity({
      agent: 'AuthAgent',
      action: `Connected Instagram OAuth (${result.username ? `@${result.username}` : result.accountId})`,
      status: 'success',
    });
    const res = NextResponse.redirect(`${origin}/?module=apps&oauth=instagram_connected`);
    res.cookies.delete('nova_ig_oauth_state');
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Instagram OAuth token exchange failed';
    await logActivity({
      agent: 'AuthAgent',
      action: 'Instagram OAuth failed',
      status: 'error',
      detail: msg,
    });
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent(msg)}`
    );
  }
}
