import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { buildGoogleAuthUrl } from '@/lib/services/oauth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const origin = new URL(req.url).origin;
    const state = crypto.randomBytes(24).toString('base64url');
    const authUrl = buildGoogleAuthUrl({ origin, state });
    const res = NextResponse.redirect(authUrl);
    res.cookies.set('nova_google_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google OAuth configuration missing';
    const origin = new URL(req.url).origin;
    return NextResponse.redirect(
      `${origin}/?module=apps&oauth_error=${encodeURIComponent(msg)}`
    );
  }
}
