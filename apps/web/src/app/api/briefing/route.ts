import { NextResponse } from 'next/server';
import {
  listMeetingNotes,
  listMemories,
  listReminders,
  listTasks,
  listYouTubeChannelItems,
  logActivity,
} from '@/lib/db';
import { fetchStockQuote } from '@/lib/services/stocks';
import { generateAIResponse } from '@/lib/ai/providers';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    watchlist?: string[];
    language?: 'en-US' | 'hi-IN';
  };
  const watchlist = Array.isArray(body.watchlist) && body.watchlist.length > 0
    ? body.watchlist.slice(0, 4)
    : ['NVDA', 'AAPL'];

  const [tasks, reminders, meetings, memories, ytItems] = await Promise.all([
    listTasks(),
    listReminders(),
    listMeetingNotes(),
    listMemories(),
    listYouTubeChannelItems(),
  ]);

  const openTasks = tasks.filter((t) => t.status !== 'done');
  const activeReminders = reminders.filter((r) => !r.completed);

  const quotes = await Promise.all(
    watchlist.map(async (sym) => {
      try {
        return await fetchStockQuote(sym);
      } catch {
        return null;
      }
    })
  );
  const validQuotes = quotes.filter((q): q is NonNullable<typeof q> => q !== null);

  const briefingData = {
    generatedAt: new Date().toISOString(),
    openTasksCount: openTasks.length,
    highPriorityTasks: openTasks.filter((t) => t.priority === 'high' || t.priority === 'urgent'),
    upcomingReminders: activeReminders.slice(0, 5),
    recentMeetings: meetings.slice(0, 3),
    youtubePipelineCount: ytItems.filter((y) => y.status !== 'published').length,
    marketQuotes: validQuotes,
  };

  let narrative = `Good morning. You have ${openTasks.length} active tasks and ${activeReminders.length} upcoming reminders.`;

  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      const aiRes = await generateAIResponse({
        provider: 'gemini',
        systemPrompt:
          body.language === 'hi-IN'
            ? 'You are Neel (NOVA). Deliver a crisp, energetic Daily Morning Briefing in conversational Hindi/Hinglish ready to be spoken aloud.'
            : 'You are Neel (NOVA). Deliver a crisp, energetic executive Daily Morning Briefing ready to be spoken aloud on a video call. Cover priorities, reminders, meetings, YouTube pipeline, and market snapshot concisely.',
        messages: [
          {
            role: 'user',
            content: JSON.stringify({
              ...briefingData,
              memories: memories.slice(0, 6),
            }),
          },
        ],
        temperature: 0.5,
      });
      narrative = aiRes.text;
    } catch {
      // Keep fallback narrative
    }
  }

  await logActivity({
    agent: 'BriefingAgent',
    action: 'Compiled daily morning briefing',
    status: 'success',
  });

  return NextResponse.json({
    narrative,
    data: briefingData,
  });
}
