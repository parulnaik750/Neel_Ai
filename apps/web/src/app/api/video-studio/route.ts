import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteVideoProject,
  getVideoProject,
  listVideoProjects,
  logActivity,
  saveVideoProject,
} from '@/lib/db';
import {
  stage1GenerateScript,
  stage2BuildStoryboard,
  stage3GenerateVoiceover,
  stage4SourceVisuals,
  stage5SubtitlesAndMusic,
  stage6RenderVideo,
} from '@/lib/video/pipeline';
import { getFfmpegPath } from '@/lib/video/media-tools';
import { publishInstagramReelViaMetaApi } from '@/lib/services/instagram';
import { getValidGoogleAccessToken, getValidInstagramCredentials } from '@/lib/services/oauth';

export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);

const PostSchema = z.object({
  stage: z.enum([
    'script',
    'storyboard',
    'voiceover',
    'visuals',
    'subtitles_music',
    'render',
    'approve',
    'edit',
    'publish_youtube',
    'publish_instagram',
  ]),
  projectId: z.string().optional(),
  topic: z.string().max(400).optional(),
  language: z.enum(['en-US', 'hi-IN']).optional(),
  voiceId: z.string().max(80).optional(),
  publicVideoUrl: z.string().url().optional(),
  edits: z
    .object({
      title: z.string().optional(),
      hook: z.string().optional(),
      script: z.string().optional(),
      voiceoverScript: z.string().optional(),
      caption: z.string().optional(),
      hashtags: z.array(z.string()).optional(),
      storyboard: z.array(z.any()).optional(),
      subtitles: z.array(z.any()).optional(),
    })
    .optional(),
});

async function checkToolCapabilities() {
  let whisperAvailable = false;
  try {
    await execFileAsync('python', ['-c', 'import faster_whisper; print("ok")'], {
      timeout: 5000,
    });
    whisperAvailable = true;
  } catch {
    whisperAvailable = false;
  }

  const [googleAuth, igCreds] = await Promise.all([
    getValidGoogleAccessToken(),
    getValidInstagramCredentials(),
  ]);

  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    ffmpeg: fs.existsSync(getFfmpegPath()) || getFfmpegPath() === 'ffmpeg',
    whisper: whisperAvailable,
    pexels: Boolean(process.env.PEXELS_API_KEY?.trim()),
    pixabay: Boolean(process.env.PIXABAY_API_KEY?.trim()),
    wikimedia: true,
    youtubeOAuth: Boolean(googleAuth.token),
    instagramMeta: Boolean(igCreds.accessToken && igCreds.accountId),
  };
}

export async function GET() {
  const [projects, capabilities] = await Promise.all([
    listVideoProjects(),
    checkToolCapabilities(),
  ]);
  return NextResponse.json({ projects, capabilities });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = PostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid video studio request.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { stage, projectId, topic, language, voiceId, edits, publicVideoUrl } = parsed.data;

    if (stage === 'script') {
      const project = await stage1GenerateScript({
        topic,
        language: language ?? 'en-US',
        projectId,
      });
      return NextResponse.json({ project }, { status: 201 });
    }

    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required for this stage.' }, { status: 400 });
    }

    if (stage === 'storyboard') {
      const project = await stage2BuildStoryboard(projectId);
      return NextResponse.json({ project });
    }

    if (stage === 'voiceover') {
      const project = await stage3GenerateVoiceover(projectId, voiceId);
      return NextResponse.json({ project });
    }

    if (stage === 'visuals') {
      const project = await stage4SourceVisuals(projectId);
      return NextResponse.json({ project });
    }

    if (stage === 'subtitles_music') {
      const project = await stage5SubtitlesAndMusic(projectId);
      return NextResponse.json({ project });
    }

    if (stage === 'render') {
      const project = await stage6RenderVideo(projectId);
      return NextResponse.json({ project });
    }

    const existing = await getVideoProject(projectId);
    if (!existing) {
      return NextResponse.json({ error: 'Video project not found.' }, { status: 404 });
    }

    if (stage === 'edit' && edits) {
      const updated = await saveVideoProject({
        ...existing,
        title: edits.title ?? existing.title,
        hook: edits.hook ?? existing.hook,
        script: edits.script ?? existing.script,
        voiceoverScript: edits.voiceoverScript ?? existing.voiceoverScript,
        caption: edits.caption ?? existing.caption,
        hashtags: edits.hashtags ?? existing.hashtags,
        storyboard: edits.storyboard ?? existing.storyboard,
        subtitles: edits.subtitles ?? existing.subtitles,
        approved: false,
      });
      return NextResponse.json({ project: updated });
    }

    if (stage === 'approve') {
      if (!existing.renderedVideoUrl) {
        return NextResponse.json(
          { error: 'Render the final 9:16 MP4 video before approving.' },
          { status: 400 }
        );
      }
      const updated = await saveVideoProject({
        ...existing,
        approved: true,
        stage: 'approved',
      });
      await logActivity({
        agent: 'VideoEngine.Approval',
        action: `Approved final 9:16 video: ${updated.title}`,
        status: 'success',
      });
      return NextResponse.json({ project: updated });
    }

    if (stage === 'publish_youtube') {
      if (!existing.approved || !existing.renderedVideoUrl) {
        return NextResponse.json(
          { error: 'Video must be rendered and explicitly approved before YouTube publishing.' },
          { status: 403 }
        );
      }
      const googleAuth = await getValidGoogleAccessToken();
      const oauthToken = googleAuth.token;
      if (!oauthToken) {
        return NextResponse.json(
          {
            ok: false,
            manualRequired: true,
            error:
              'YouTube upload requires a verified Google OAuth connection with youtube.upload scope. Connect YouTube in Connected Apps or download final.mp4 + subtitles.srt to upload manually.',
          },
          { status: 422 }
        );
      }

      const filePath = path.resolve(process.cwd(), 'public', existing.renderedVideoUrl.replace(/^\/+/, ''));
      if (!fs.existsSync(filePath)) {
        return NextResponse.json({ error: 'Rendered MP4 file missing on disk.' }, { status: 404 });
      }
      const videoBytes = fs.readFileSync(filePath);
      const initRes = await fetch(
        'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${oauthToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Length': String(videoBytes.byteLength),
            'X-Upload-Content-Type': 'video/mp4',
          },
          body: JSON.stringify({
            snippet: {
              title: existing.title.slice(0, 100),
              description: `${existing.caption}\n\n${existing.hashtags.join(' ')}`,
              tags: existing.hashtags.map((h) => h.replace(/^#/, '')),
              categoryId: '27', // Education
            },
            status: { privacyStatus: 'private' },
          }),
        }
      );

      if (!initRes.ok) {
        const txt = await initRes.text();
        return NextResponse.json(
          { ok: false, error: `YouTube upload init failed (${initRes.status}): ${txt.slice(0, 200)}` },
          { status: 422 }
        );
      }

      const uploadUrl = initRes.headers.get('location');
      if (!uploadUrl) {
        return NextResponse.json({ error: 'YouTube did not return upload location.' }, { status: 502 });
      }
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4' },
        body: videoBytes,
      });
      const putJson = (await putRes.json()) as { id?: string; error?: { message?: string } };
      if (!putRes.ok || !putJson.id) {
        return NextResponse.json(
          { ok: false, error: putJson.error?.message ?? 'YouTube upload failed' },
          { status: 422 }
        );
      }

      const updated = await saveVideoProject({
        ...existing,
        youtubeVideoId: putJson.id,
        stage: 'published',
      });
      return NextResponse.json({ ok: true, project: updated, youtubeVideoId: putJson.id });
    }

    if (stage === 'publish_instagram') {
      if (!existing.approved || !existing.renderedVideoUrl) {
        return NextResponse.json(
          { error: 'Video must be rendered and explicitly approved before Instagram publishing.' },
          { status: 403 }
        );
      }
      const basePublicUrl = process.env.PUBLIC_APP_URL?.trim()?.replace(/\/+$/, '');
      const resolvedUrl =
        publicVideoUrl || (basePublicUrl ? `${basePublicUrl}${existing.renderedVideoUrl}` : null);

      if (!resolvedUrl) {
        return NextResponse.json(
          {
            ok: false,
            manualRequired: true,
            error:
              'Meta Instagram Graph API requires a publicly reachable HTTPS MP4 URL (set PUBLIC_APP_URL or provide a public video URL). Use the Download MP4 + Copy Caption buttons for manual Reel upload.',
          },
          { status: 422 }
        );
      }

      const res = await publishInstagramReelViaMetaApi({
        publicVideoUrl: resolvedUrl,
        caption: `${existing.caption}\n\n${existing.hashtags.join(' ')}`.trim(),
      });
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, manualRequired: true, error: res.error },
          { status: 422 }
        );
      }

      const updated = await saveVideoProject({
        ...existing,
        instagramMediaId: res.mediaId ?? null,
        stage: 'published',
      });
      return NextResponse.json({ ok: true, project: updated, instagramMediaId: res.mediaId });
    }

    return NextResponse.json({ error: 'Unsupported stage.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Video Studio pipeline error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  await deleteVideoProject(id);
  const dir = path.resolve(process.cwd(), 'public', 'renders', id);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return NextResponse.json({ ok: true });
}
