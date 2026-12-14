import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clearChatMessages, listChatMessages } from '@/lib/db';
import { runNovaOrchestrator } from '@/lib/ai/orchestrator';
import { checkRateLimit } from '@/lib/security/sanitize';

export const dynamic = 'force-dynamic';

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(8000),
  provider: z.enum(['gemini', 'openai', 'anthropic', 'openrouter']).optional(),
  language: z.enum(['en-US', 'hi-IN']).optional(),
  personality: z.enum(['professional', 'friendly', 'concise', 'mentor']).optional(),
  desktopAgentUrl: z.string().url().optional(),
});

export async function GET() {
  const messages = await listChatMessages(50);
  return NextResponse.json({ messages });
}

export async function POST(req: Request) {
  const rate = checkRateLimit('api:chat', 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait a moment.' },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await runNovaOrchestrator({
      userMessage: parsed.data.message,
      provider: parsed.data.provider,
      language: parsed.data.language,
      personality: parsed.data.personality,
      desktopAgentUrl: parsed.data.desktopAgentUrl,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Orchestrator failure' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  await clearChatMessages();
  return NextResponse.json({ ok: true });
}
