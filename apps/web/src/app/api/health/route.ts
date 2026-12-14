import { NextResponse } from 'next/server';
import { getDatabaseBackendInfo, listActivityLogs } from '@/lib/db';
import { getProviderAvailability } from '@/lib/ai/providers';
import { pingDesktopAgent } from '@/lib/services/desktop-bridge';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const desktopUrl = url.searchParams.get('desktopUrl') ?? undefined;

  const [desktop, logs] = await Promise.all([
    pingDesktopAgent(desktopUrl),
    listActivityLogs(20),
  ]);

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    database: getDatabaseBackendInfo(),
    providers: getProviderAvailability(),
    voice: {
      elevenlabsConfigured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      defaultVoiceIdConfigured: Boolean(process.env.ELEVENLABS_VOICE_ID?.trim()),
    },
    desktop,
    activityLogs: logs,
  });
}
