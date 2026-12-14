import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateAIResponse } from '@/lib/ai/providers';
import { logActivity } from '@/lib/db';

const CodingSchema = z.object({
  mode: z.enum(['generate', 'debug', 'explain', 'refactor', 'readme', 'tests']),
  language: z.string().min(1).max(40),
  prompt: z.string().min(1).max(12000),
  code: z.string().max(25000).optional(),
  provider: z.enum(['gemini', 'openai', 'anthropic', 'openrouter']).optional(),
});

export async function POST(req: Request) {
  const parsed = CodingSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid coding request.' }, { status: 400 });
  }

  try {
    const aiRes = await generateAIResponse({
      provider: parsed.data.provider ?? 'gemini',
      systemPrompt: `You are NOVA CodingAgent, a senior software engineer supporting Python, JavaScript, TypeScript, HTML, CSS, C, C++, and SQL.
Mode: ${parsed.data.mode}. Language: ${parsed.data.language}.
Provide clean, production-grade code and concise explanation. Never emit unsafe destructive shell instructions without warning.`,
      messages: [
        {
          role: 'user',
          content: parsed.data.code
            ? `Task: ${parsed.data.prompt}\n\nCode:\n\`\`\`${parsed.data.language}\n${parsed.data.code}\n\`\`\``
            : parsed.data.prompt,
        },
      ],
      temperature: 0.3,
    });

    await logActivity({
      agent: 'CodingAgent',
      action: `${parsed.data.mode} (${parsed.data.language})`,
      status: 'success',
    });

    return NextResponse.json({ output: aiRes.text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'CodingAgent error' },
      { status: 500 }
    );
  }
}
