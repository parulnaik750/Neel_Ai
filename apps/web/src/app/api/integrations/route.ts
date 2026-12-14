import { NextResponse } from 'next/server';
import type { ConnectedAppStatus } from '@nova/shared';
import { getProviderAvailability } from '@/lib/ai/providers';
import { getDatabaseBackendInfo } from '@/lib/db';
import { pingDesktopAgent } from '@/lib/services/desktop-bridge';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const reqUrl = new URL(req.url);
  const desktopUrl = reqUrl.searchParams.get('desktopUrl') ?? undefined;

  const [providers, desktop] = await Promise.all([
    Promise.resolve(getProviderAvailability()),
    pingDesktopAgent(desktopUrl),
  ]);

  const dbInfo = getDatabaseBackendInfo();
  const now = new Date().toISOString();

  const apps: ConnectedAppStatus[] = [
    {
      id: 'desktop-agent',
      name: 'Windows Laptop Control Bridge',
      category: 'desktop',
      connected: desktop.reachable,
      configured: Boolean(process.env.NOVA_AGENT_SHARED_SECRET?.trim()),
      statusLabel: desktop.reachable
        ? `Connected (${desktop.hostname ?? 'Windows'})`
        : 'Offline — Run `npm run agent`',
      permissions: [
        'Voice App Launch',
        'Volume & Media Keys',
        'Window Focus',
        'Files & Screenshots',
        'CPU/RAM/Battery',
      ],
      setupHint:
        'Start the zero-install local Windows bridge with `npm run agent` (127.0.0.1:8765) so NOVA can control your entire laptop by voice.',
      lastCheckedAt: now,
    },
    {
      id: 'browser',
      name: 'Browser Control & Web Search',
      category: 'desktop',
      connected: desktop.reachable,
      configured: true,
      statusLabel: desktop.reachable
        ? 'Ready via Windows Laptop Bridge'
        : 'Requires Local Laptop Bridge',
      permissions: ['Open Any URL', 'Google & Web Search', 'Page Extraction'],
      setupHint: 'Connected automatically when the Windows Laptop Bridge is running.',
      lastCheckedAt: now,
    },
    {
      id: 'gemini',
      name: 'Google Gemini AI Brain',
      category: 'ai',
      connected: providers.gemini,
      configured: providers.gemini,
      statusLabel: providers.gemini ? 'Connected (Server Key)' : 'Not Configured',
      permissions: ['Hindi/Hinglish/English Intent', 'Laptop Tool Calling', 'Reasoning'],
      setupHint: 'Set GEMINI_API_KEY in apps/web/.env.local.',
      lastCheckedAt: now,
    },
    {
      id: 'elevenlabs',
      name: 'ElevenLabs Human Voice',
      category: 'voice',
      connected: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      configured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      statusLabel: process.env.ELEVENLABS_API_KEY?.trim()
        ? 'Connected (Multilingual v2)'
        : 'Not Configured (Using Browser Voice)',
      permissions: ['Streaming TTS', 'Hindi & English Synthesis'],
      setupHint: 'Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID on the server.',
      lastCheckedAt: now,
    },
    {
      id: 'database',
      name: dbInfo.driver === 'postgresql' ? 'Neon PostgreSQL' : 'Local SQLite Memory Store',
      category: 'storage',
      connected: true,
      configured: true,
      statusLabel:
        dbInfo.driver === 'postgresql'
          ? 'Connected (PostgreSQL)'
          : 'Active (Local SQLite)',
      permissions: ['Tasks', 'Reminders', 'Notes', 'Long-Term Memory'],
      setupHint: 'Set DATABASE_URL for Neon PostgreSQL in production deployments.',
      lastCheckedAt: now,
    },
    {
      id: 'openai',
      name: 'OpenAI / Anthropic / OpenRouter',
      category: 'ai',
      connected: providers.openai || providers.anthropic || providers.openrouter,
      configured: providers.openai || providers.anthropic || providers.openrouter,
      statusLabel:
        providers.openai || providers.anthropic || providers.openrouter
          ? 'Configured'
          : 'Optional (Using Gemini)',
      permissions: ['Optional Multi-Model Routing'],
      setupHint: 'Optional: set OPENAI_API_KEY, ANTHROPIC_API_KEY, or OPENROUTER_API_KEY.',
      lastCheckedAt: now,
    },
  ];

  return NextResponse.json({ integrations: apps });
}
