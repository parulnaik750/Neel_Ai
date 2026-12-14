import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateAIResponse } from '@/lib/ai/providers';
import { logActivity } from '@/lib/db';
import { detectPromptInjection, validateUploadFile } from '@/lib/security/sanitize';

export const dynamic = 'force-dynamic';

const DocAnalyzeSchema = z.object({
  filename: z.string().min(1).max(200),
  content: z.string().min(1).max(80_000),
  mode: z.enum(['summarize', 'study_notes', 'extract_tables', 'explain_code']),
  provider: z.enum(['gemini', 'openai', 'anthropic', 'openrouter']).optional(),
});

export async function POST(req: Request) {
  const parsed = DocAnalyzeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid document analysis payload.' }, { status: 400 });
  }

  const fileCheck = validateUploadFile(
    parsed.data.filename,
    Buffer.byteLength(parsed.data.content, 'utf8')
  );
  if (!fileCheck.valid) {
    return NextResponse.json({ error: fileCheck.reason ?? 'Invalid file' }, { status: 400 });
  }

  if (detectPromptInjection(parsed.data.content)) {
    await logActivity({
      agent: 'DocumentAgent',
      action: `Flagged prompt-injection pattern in ${parsed.data.filename}`,
      status: 'blocked',
    });
    return NextResponse.json(
      { error: 'Document contains blocked prompt-injection instructions.' },
      { status: 400 }
    );
  }

  try {
    const aiRes = await generateAIResponse({
      provider: parsed.data.provider ?? 'gemini',
      systemPrompt: `You are NOVA DocumentAgent. Mode: ${parsed.data.mode}.
Analyze the provided uploaded document ("${parsed.data.filename}") accurately. Never fabricate missing figures or sections.`,
      messages: [
        {
          role: 'user',
          content: `Filename: ${parsed.data.filename}\n\nContent:\n${parsed.data.content.slice(0, 30_000)}`,
        },
      ],
      temperature: 0.3,
    });

    await logActivity({
      agent: 'DocumentAgent',
      action: `${parsed.data.mode} on ${parsed.data.filename}`,
      status: 'success',
    });

    return NextResponse.json({ output: aiRes.text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'DocumentAgent failed' },
      { status: 500 }
    );
  }
}
