import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createMeetingNote,
  deleteMeetingNote,
  listMeetingNotes,
  logActivity,
} from '@/lib/db';
import { generateAIResponse } from '@/lib/ai/providers';
import { fetchGoogleCalendarEvents } from '@/lib/services/google-workspace';

export const dynamic = 'force-dynamic';

const CreateMeetingSchema = z.object({
  title: z.string().min(1).max(300),
  meetingDate: z.string().optional(),
  participants: z.array(z.string()).optional(),
  rawNotes: z.string().min(1).max(15000),
  summarizeWithAI: z.boolean().optional(),
});

export async function GET() {
  const [meetings, googleCalendar] = await Promise.all([
    listMeetingNotes(),
    fetchGoogleCalendarEvents(10),
  ]);
  return NextResponse.json({ meetings, googleCalendar });
}

export async function POST(req: Request) {
  const parsed = CreateMeetingSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid meeting note payload' }, { status: 400 });
  }

  let summary = parsed.data.rawNotes.slice(0, 280);
  let actionItems: string[] = [];

  if (parsed.data.summarizeWithAI !== false && process.env.GEMINI_API_KEY?.trim()) {
    try {
      const aiRes = await generateAIResponse({
        provider: 'gemini',
        systemPrompt:
          'Summarize the meeting notes concisely and extract actionable bullet points. Output strict JSON: {"summary": string, "actionItems": string[]}.',
        messages: [{ role: 'user', content: parsed.data.rawNotes }],
        jsonMode: true,
        temperature: 0.3,
      });
      const data = JSON.parse(aiRes.text) as { summary?: string; actionItems?: string[] };
      if (data.summary) summary = data.summary;
      if (Array.isArray(data.actionItems)) actionItems = data.actionItems.map(String);
    } catch {
      // Fallback to raw excerpt if AI extraction fails
    }
  }

  const note = await createMeetingNote({
    title: parsed.data.title,
    meetingDate: parsed.data.meetingDate ?? new Date().toISOString(),
    participants: parsed.data.participants ?? [],
    rawNotes: parsed.data.rawNotes,
    summary,
    actionItems,
  });

  await logActivity({
    agent: 'MeetingAgent',
    action: `Saved meeting notes: ${note.title}`,
    status: 'success',
  });

  return NextResponse.json({ meeting: note }, { status: 201 });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Meeting note id required' }, { status: 400 });
  }
  await deleteMeetingNote(id);
  return NextResponse.json({ ok: true });
}
