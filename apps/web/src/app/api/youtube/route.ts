import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createYouTubeChannelItem,
  deleteYouTubeChannelItem,
  listYouTubeChannelItems,
  listYouTubeVideoNotes,
  logActivity,
  saveYouTubeVideoNote,
  updateYouTubeChannelStatus,
} from '@/lib/db';
import {
  fetchAstitvaChannelOverview,
  fetchYouTubeVideoMetadata,
} from '@/lib/services/youtube';
import { generateAIResponse } from '@/lib/ai/providers';

export const dynamic = 'force-dynamic';

const ChannelPostSchema = z.object({
  mode: z.literal('channel'),
  title: z.string().min(1).max(300),
  status: z.enum(['idea', 'scripting', 'filming', 'editing', 'scheduled', 'published']).optional(),
  targetDate: z.string().nullable().optional(),
  scriptOutline: z.string().max(8000).optional(),
  tags: z.array(z.string()).optional(),
  viewsTarget: z.number().int().positive().optional(),
  generateOutlineWithAI: z.boolean().optional(),
});

const AnalyzePostSchema = z.object({
  mode: z.literal('analyze'),
  urlOrId: z.string().min(4).max(300),
  question: z.string().max(1000).optional(),
});

const PrepareNextSchema = z.object({
  mode: z.literal('prepare_next'),
  theme: z.string().max(400).optional(),
  format: z.enum(['long_form', 'shorts']).optional(),
});

const CommentReplySchema = z.object({
  mode: z.literal('comment_triage'),
  commentsText: z.string().min(3).max(6000),
});

export async function GET() {
  const [channelItems, videoNotes, astitvaOverview] = await Promise.all([
    listYouTubeChannelItems(),
    listYouTubeVideoNotes(),
    fetchAstitvaChannelOverview(),
  ]);
  return NextResponse.json({
    channelItems,
    videoNotes,
    astitvaOverview,
    youtubeApiConfigured: astitvaOverview.apiKeyConfigured,
  });
}

export async function POST(req: Request) {
  const body = await req.json();

  if (body?.mode === 'prepare_next') {
    const parsed = PrepareNextSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid prepare_next payload.' }, { status: 400 });
    }
    if (!process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is required to prepare the next Astitva video package.' },
        { status: 503 }
      );
    }

    const aiRes = await generateAIResponse({
      provider: 'gemini',
      systemPrompt: `You are NOVA, personal YouTube Channel Manager for "Astitva – Psychology & Human Behaviour".
Execute the complete "prepare my next YouTube video" workflow.
Return STRICT JSON:
{
  "topic": string,
  "title": string,
  "thumbnailConcept": string,
  "hook": string,
  "fullScript": string,
  "shortsScript": string,
  "description": string,
  "tags": string[],
  "hashtags": string[],
  "publishingPlan": string,
  "approvalPrompt": string
}`,
      messages: [
        {
          role: 'user',
          content: `Prepare the next original ${parsed.data.format ?? 'long_form'} psychology & human behaviour video for "Astitva – Psychology & Human Behaviour". Optional focus theme: ${
            parsed.data.theme?.trim() || 'Pick a high-retention, deeply relatable human psychology topic'
          }.`,
        },
      ],
      jsonMode: true,
      temperature: 0.7,
    });

    const pkg = JSON.parse(aiRes.text) as {
      topic: string;
      title: string;
      thumbnailConcept: string;
      hook: string;
      fullScript: string;
      shortsScript: string;
      description: string;
      tags: string[];
      hashtags: string[];
      publishingPlan: string;
      approvalPrompt: string;
    };

    const compiledOutline = [
      `TOPIC: ${pkg.topic}`,
      `THUMBNAIL CONCEPT: ${pkg.thumbnailConcept}`,
      `HOOK:\n${pkg.hook}`,
      `FULL SCRIPT:\n${pkg.fullScript}`,
      `SHORTS VERSION:\n${pkg.shortsScript}`,
      `DESCRIPTION:\n${pkg.description}`,
      `HASHTAGS: ${(pkg.hashtags ?? []).join(' ')}`,
      `PUBLISHING PLAN:\n${pkg.publishingPlan}`,
      `APPROVAL STATUS: Draft saved — awaiting your explicit approval before upload/scheduling.`,
    ].join('\n\n');

    const savedItem = await createYouTubeChannelItem({
      title: pkg.title,
      status: 'scripting',
      scriptOutline: compiledOutline,
      tags: pkg.tags ?? [],
    });

    await logActivity({
      agent: 'YouTubeAgent',
      action: `Prepared Astitva video package: ${pkg.title}`,
      status: 'success',
    });

    return NextResponse.json({ package: pkg, item: savedItem }, { status: 201 });
  }

  if (body?.mode === 'comment_triage') {
    const parsed = CommentReplySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid comments payload.' }, { status: 400 });
    }
    const aiRes = await generateAIResponse({
      provider: 'gemini',
      systemPrompt:
        'You are YouTube Comment Manager for "Astitva – Psychology & Human Behaviour". Categorize each viewer comment (Question, Appreciation, Feedback, Debate), highlight viewer questions, and draft warm, thoughtful reply suggestions. Remind the user that NO reply will be published without approval.',
      messages: [{ role: 'user', content: parsed.data.commentsText }],
      temperature: 0.5,
    });

    await logActivity({
      agent: 'YouTubeAgent',
      action: 'Categorized comments & drafted reply suggestions (awaiting approval)',
      status: 'success',
    });

    return NextResponse.json({ triage: aiRes.text });
  }

  if (body?.mode === 'analyze') {
    const parsed = AnalyzePostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid YouTube video URL/ID.' }, { status: 400 });
    }
    try {
      const meta = await fetchYouTubeVideoMetadata(parsed.data.urlOrId);
      let summary = `Video "${meta.title}" by ${meta.authorName}.`;
      let timestamps: string[] = [];
      let studyNotes = meta.transcriptAvailable
        ? meta.transcriptExcerpt.slice(0, 600)
        : 'Public captions were not exposed for this video; study notes generated from video metadata.';

      if (process.env.GEMINI_API_KEY?.trim()) {
        const prompt = meta.transcriptAvailable
          ? `Title: ${meta.title}\nCreator: ${meta.authorName}\nTranscript excerpt:\n${meta.transcriptExcerpt}\nUser focus: ${parsed.data.question ?? 'Create clear summary, key takeaways, and study notes.'}`
          : `Title: ${meta.title}\nCreator: ${meta.authorName}\nURL: ${meta.url}\nNote: Transcript captions were not publicly available. Provide helpful study context based strictly on the title/topic and answer: ${parsed.data.question ?? 'Summarize what to learn from this topic.'}`;

        const aiRes = await generateAIResponse({
          provider: 'gemini',
          systemPrompt:
            'You are NOVA YouTubeAgent. Return strict JSON: {"summary": string, "timestamps": string[], "studyNotes": string}. Only include real timestamps if present in transcript, otherwise return topic checkpoints.',
          messages: [{ role: 'user', content: prompt }],
          jsonMode: true,
          temperature: 0.4,
        });
        const parsedAi = JSON.parse(aiRes.text) as {
          summary?: string;
          timestamps?: string[];
          studyNotes?: string;
        };
        summary = parsedAi.summary ?? summary;
        timestamps = Array.isArray(parsedAi.timestamps) ? parsedAi.timestamps.map(String) : [];
        studyNotes = parsedAi.studyNotes ?? studyNotes;
      }

      const saved = await saveYouTubeVideoNote({
        videoId: meta.videoId,
        title: meta.title,
        url: meta.url,
        summary,
        timestamps,
        studyNotes,
      });

      await logActivity({
        agent: 'YouTubeAgent',
        action: `Analyzed video: ${meta.title}`,
        status: 'success',
      });

      return NextResponse.json({ note: saved, metadata: meta }, { status: 201 });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'YouTube analysis failed' },
        { status: 400 }
      );
    }
  }

  const parsed = ChannelPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid YouTube channel item.' }, { status: 400 });
  }

  let scriptOutline = parsed.data.scriptOutline ?? '';
  if (parsed.data.generateOutlineWithAI && !scriptOutline && process.env.GEMINI_API_KEY?.trim()) {
    try {
      const aiRes = await generateAIResponse({
        provider: 'gemini',
        systemPrompt:
          'You are NOVA YouTube Strategist for "Astitva – Psychology & Human Behaviour". Write an engaging YouTube script outline with a psychological Hook, 3 Core Insights, Thumbnail Concept, Hashtags, and Call-to-Action.',
        messages: [{ role: 'user', content: `Video title: ${parsed.data.title}` }],
        temperature: 0.6,
      });
      scriptOutline = aiRes.text;
    } catch {
      // ignore optional generation failure
    }
  }

  const item = await createYouTubeChannelItem({
    title: parsed.data.title,
    status: parsed.data.status,
    targetDate: parsed.data.targetDate ?? null,
    scriptOutline,
    tags: parsed.data.tags,
    viewsTarget: parsed.data.viewsTarget,
  });

  await logActivity({
    agent: 'YouTubeAgent',
    action: `Added Astitva channel item: ${item.title}`,
    status: 'success',
  });

  return NextResponse.json({ item }, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    id?: string;
    status?: 'idea' | 'scripting' | 'filming' | 'editing' | 'scheduled' | 'published';
  };
  if (!body.id || !body.status) {
    return NextResponse.json({ error: 'id and status required' }, { status: 400 });
  }
  await updateYouTubeChannelStatus(body.id, body.status);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id required' }, { status: 400 });
  }
  await deleteYouTubeChannelItem(id);
  return NextResponse.json({ ok: true });
}
