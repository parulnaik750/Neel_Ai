import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { logActivity } from '@/lib/db';
import { exchangeGoogleCode } from '@/lib/services/oauth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const oauthError = url.searchParams.get('error');

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent(`Google OAuth declined: ${oauthError}`)}`
    );
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get('nova_google_oauth_state')?.value;
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent('Invalid or expired Google OAuth state.')}`
    );
  }

  try {
    const result = await exchangeGoogleCode({ code, origin });
    await logActivity({
      agent: 'AuthAgent',
      action: `Connected Google OAuth (${result.email ?? result.channelTitle ?? 'Verified'})`,
      status: 'success',
    });
    const res = NextResponse.redirect(`${origin}/?module=apps&oauth=google_connected`);
    res.cookies.delete('nova_google_oauth_state');
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google OAuth token exchange failed';
    await logActivity({
      agent: 'AuthAgent',
      action: 'Google OAuth failed',
      status: 'error',
      detail: msg,
    });
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent(msg)}`
    );
  }
}
