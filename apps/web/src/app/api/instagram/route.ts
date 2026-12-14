import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createInstagramReel,
  deleteInstagramReel,
  listInstagramReels,
  logActivity,
  updateInstagramReelStatus,
} from '@/lib/db';
import {
  fetchInstagramAccountOverview,
  publishInstagramReelViaMetaApi,
} from '@/lib/services/instagram';
import { generateAIResponse } from '@/lib/ai/providers';
import type { InstagramSubtitleCue } from '@nova/shared';

export const dynamic = 'force-dynamic';

const PrepareReelSchema = z.object({
  mode: z.literal('prepare_daily'),
  theme: z.string().max(400).optional(),
  language: z.enum(['en-US', 'hi-IN']).optional(),
});

const PublishReelSchema = z.object({
  mode: z.literal('publish'),
  id: z.string().min(1),
  approved: z.boolean(),
  publicVideoUrl: z.string().url().optional(),
  scheduledFor: z.string().optional(),
});

const CommentTriageSchema = z.object({
  mode: z.literal('comment_triage'),
  commentsText: z.string().min(3).max(6000),
});

export async function GET() {
  const [reels, accountOverview] = await Promise.all([
    listInstagramReels(),
    fetchInstagramAccountOverview(),
  ]);
  return NextResponse.json({ reels, accountOverview });
}

export async function POST(req: Request) {
  const body = await req.json();

  if (body?.mode === 'prepare_daily') {
    const parsed = PrepareReelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid Reel request.' }, { status: 400 });
    }
    if (!process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is required to generate daily Instagram Reels.' },
        { status: 503 }
      );
    }

    const aiRes = await generateAIResponse({
      provider: 'gemini',
      systemPrompt: `You are NOVA, Instagram Creator & Reels Manager for "Astitva – Psychology & Human Behaviour".
Generate an ORIGINAL, scientifically grounded 35-50 second vertical Reel package. Never copy other creators or make misleading medical claims.
${
  parsed.data.language === 'hi-IN'
    ? 'Write the voiceoverScript, hook, and subtitles in conversational Hindi/Hinglish suitable for an Indian psychology audience.'
    : 'Write crisp, emotionally resonant English.'
}
Return STRICT JSON matching this exact schema:
{
  "topic": string,
  "hook": string,
  "script": string,
  "voiceoverScript": string,
  "subtitles": [{ "startSec": number, "endSec": number, "text": string }],
  "visualDirections": string,
  "musicSuggestion": string,
  "caption": string,
  "hashtags": string[],
  "coverConcept": string
}`,
      messages: [
        {
          role: 'user',
          content: `Create today's Instagram Reel for Astitva – Psychology & Human Behaviour. Optional theme: ${
            parsed.data.theme?.trim() ||
            'Choose a high-retention human behaviour or cognitive psychology insight.'
          }`,
        },
      ],
      jsonMode: true,
      temperature: 0.7,
    });

    const data = JSON.parse(aiRes.text) as {
      topic: string;
      hook: string;
      script: string;
      voiceoverScript: string;
      subtitles: InstagramSubtitleCue[];
      visualDirections: string;
      musicSuggestion: string;
      caption: string;
      hashtags: string[];
      coverConcept: string;
    };

    const reel = await createInstagramReel({
      topic: data.topic,
      hook: data.hook,
      script: data.script,
      voiceoverScript: data.voiceoverScript,
      subtitles: Array.isArray(data.subtitles) ? data.subtitles : [],
      visualDirections: data.visualDirections,
      musicSuggestion:
        data.musicSuggestion || 'Royalty-Free Ambient Minimal Piano (CC0 / Instagram Audio Library)',
      caption: data.caption,
      hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
      coverConcept: data.coverConcept,
      status: 'ready_for_approval',
      scheduledFor: null,
      publishedAt: null,
      publishNote: 'Generated & awaiting user approval before scheduling or publishing.',
    });

    await logActivity({
      agent: 'InstagramAgent',
      action: `Prepared Astitva Reel: ${reel.topic}`,
      status: 'success',
    });

    return NextResponse.json({ reel }, { status: 201 });
  }

  if (body?.mode === 'publish') {
    const parsed = PublishReelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid publish request.' }, { status: 400 });
    }
    if (!parsed.data.approved) {
      return NextResponse.json(
        { error: 'Explicit user approval is required before publishing or scheduling.' },
        { status: 403 }
      );
    }

    const reels = await listInstagramReels();
    const target = reels.find((r) => r.id === parsed.data.id);
    if (!target) {
      return NextResponse.json({ error: 'Reel draft not found.' }, { status: 404 });
    }

    if (parsed.data.scheduledFor) {
      await updateInstagramReelStatus(target.id, {
        status: 'scheduled',
        scheduledFor: parsed.data.scheduledFor,
        publishNote: `Approved & scheduled for ${parsed.data.scheduledFor}. Note: requires Meta API credentials & hosted MP4 URL for unattended auto-publish.`,
      });
      await logActivity({
        agent: 'InstagramAgent',
        action: `Scheduled Reel "${target.topic}"`,
        status: 'success',
      });
      return NextResponse.json({ ok: true, status: 'scheduled' });
    }

    if (!parsed.data.publicVideoUrl) {
      await updateInstagramReelStatus(target.id, {
        status: 'manual_required',
        publishNote:
          'Approved by user. Exported locally — Meta Graph API requires a publicly hosted MP4 URL or manual upload via Instagram App.',
      });
      return NextResponse.json({
        ok: false,
        manualRequired: true,
        message:
          'Reel approved! Because Meta Graph API requires a publicly reachable video URL and connected OAuth Business credentials, please export the rendered 9:16 video + SRT/caption using the Manual Publishing Workflow.',
      });
    }

    const fullCaption = `${target.caption}\n\n${target.hashtags.join(' ')}`.trim();
    const pubRes = await publishInstagramReelViaMetaApi({
      publicVideoUrl: parsed.data.publicVideoUrl,
      caption: fullCaption,
    });

    if (!pubRes.ok) {
      await updateInstagramReelStatus(target.id, {
        status: 'manual_required',
        publishNote: pubRes.error ?? 'Meta publishing unavailable.',
      });
      return NextResponse.json(
        { ok: false, manualRequired: true, message: pubRes.error },
        { status: 422 }
      );
    }

    await updateInstagramReelStatus(target.id, {
      status: 'published',
      publishedAt: new Date().toISOString(),
      publishNote: `Published to Instagram (Media ID: ${pubRes.mediaId}).`,
    });
    await logActivity({
      agent: 'InstagramAgent',
      action: `Published Reel "${target.topic}"`,
      status: 'success',
    });

    return NextResponse.json({ ok: true, mediaId: pubRes.mediaId });
  }

  if (body?.mode === 'comment_triage') {
    const parsed = CommentTriageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid comments input.' }, { status: 400 });
    }
    const aiRes = await generateAIResponse({
      provider: 'gemini',
      systemPrompt:
        'You are Instagram Comment Manager for "Astitva – Psychology & Human Behaviour". Categorize comments, extract audience questions, and draft empathetic reply suggestions. Never auto-publish without approval.',
      messages: [{ role: 'user', content: parsed.data.commentsText }],
      temperature: 0.5,
    });
    return NextResponse.json({ triage: aiRes.text });
  }

  return NextResponse.json({ error: 'Unsupported mode.' }, { status: 400 });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    id?: string;
    status?:
      | 'draft'
      | 'ready_for_approval'
      | 'approved'
      | 'scheduled'
      | 'published'
      | 'manual_required';
  };
  if (!body.id || !body.status) {
    return NextResponse.json({ error: 'id and status required' }, { status: 400 });
  }
  await updateInstagramReelStatus(body.id, { status: body.status });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id required' }, { status: 400 });
  }
  await deleteInstagramReel(id);
  return NextResponse.json({ ok: true });
}
