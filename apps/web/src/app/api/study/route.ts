import { NextResponse } from 'next/server';
import { z } from 'zod';
import { generateAIResponse } from '@/lib/ai/providers';
import { logActivity } from '@/lib/db';

const StudySchema = z.object({
  mode: z.enum(['explain', 'notes', 'mcq', 'interview', 'revision_plan']),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  topic: z.string().min(1).max(4000),
  provider: z.enum(['gemini', 'openai', 'anthropic', 'openrouter']).optional(),
});

export async function POST(req: Request) {
  const parsed = StudySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid study request.' }, { status: 400 });
  }

  try {
    const aiRes = await generateAIResponse({
      provider: parsed.data.provider ?? 'gemini',
      systemPrompt: `You are NOVA StudyAgent, a warm, crystal-clear personal study companion.
Mode: ${parsed.data.mode}.
Difficulty Level: ${parsed.data.level}.
Adapt explanations accurately to ${parsed.data.level} depth. For 'mcq', include 5 numbered questions with an Answer Key at the bottom.`,
      messages: [{ role: 'user', content: parsed.data.topic }],
      temperature: 0.5,
    });

    await logActivity({
      agent: 'StudyAgent',
      action: `${parsed.data.mode} [${parsed.data.level}]`,
      status: 'success',
    });

    return NextResponse.json({ output: aiRes.text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'StudyAgent error' },
      { status: 500 }
    );
  }
}
