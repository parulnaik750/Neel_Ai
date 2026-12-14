import fs from 'node:fs';
import path from 'node:path';
import type { VideoProject, VideoStoryboardScene } from '@nova/shared';
import { generateAIResponse } from '@/lib/ai/providers';
import { getVideoProject, logActivity, saveVideoProject } from '@/lib/db';
import {
  formatSrt,
  generateAmbientMusicBed,
  muxVideoWithAudio,
  probeMedia,
  runWhisperTranscription,
} from './media-tools';
import { sourceVisualForScene } from './visuals';

function getProjectDir(projectId: string): string {
  const dir = path.resolve(process.cwd(), 'public', 'renders', projectId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// STAGE 1: Generate original psychology script using Gemini
export async function stage1GenerateScript(params: {
  topic?: string;
  language: 'en-US' | 'hi-IN';
  projectId?: string;
}): Promise<VideoProject> {
  const existing = params.projectId ? await getVideoProject(params.projectId) : null;
  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();

  const langGuide =
    params.language === 'hi-IN'
      ? 'Write the hook, script, and voiceoverScript in natural conversational Hindi/Hinglish (easy to speak smoothly by a male voice).'
      : 'Write crisp, emotionally resonant conversational English suitable for a male narrator.';

  const aiRes = await generateAIResponse({
    provider: 'gemini',
    systemPrompt: `You are NOVA, Creative Director for "Astitva – Psychology & Human Behaviour".
Generate an ORIGINAL 35–45 second vertical video script grounded in authentic human psychology (never copy other creators, avoid false medical claims).
${langGuide}
Return STRICT JSON:
{
  "topic": string,
  "title": string,
  "hook": string,
  "script": string,
  "voiceoverScript": string,
  "caption": string,
  "hashtags": string[]
}`,
    messages: [
      {
        role: 'user',
        content: `Generate an original psychology short-form video script. Topic focus: ${
          params.topic?.trim() || 'Choose an insightful everyday human behaviour pattern or cognitive bias'
        }.`,
      },
    ],
    jsonMode: true,
    temperature: 0.7,
  });

  const data = JSON.parse(aiRes.text) as {
    topic: string;
    title: string;
    hook: string;
    script: string;
    voiceoverScript: string;
    caption: string;
    hashtags: string[];
  };

  const project: VideoProject = {
    id,
    brand: 'Astitva – Psychology & Human Behaviour',
    topic: data.topic,
    language: params.language,
    title: data.title,
    hook: data.hook,
    script: data.script,
    voiceoverScript: data.voiceoverScript,
    caption: data.caption,
    hashtags: Array.isArray(data.hashtags) ? data.hashtags : ['#Astitva', '#Psychology'],
    storyboard: existing?.storyboard ?? [],
    voiceoverPublicUrl: existing?.voiceoverPublicUrl ?? null,
    voiceoverDurationSec: existing?.voiceoverDurationSec ?? null,
    musicPublicUrl: existing?.musicPublicUrl ?? null,
    musicTrackName: existing?.musicTrackName ?? null,
    subtitles: existing?.subtitles ?? [],
    srtPublicUrl: existing?.srtPublicUrl ?? null,
    whisperEngine: existing?.whisperEngine ?? null,
    renderedVideoUrl: existing?.renderedVideoUrl ?? null,
    renderedVideoDurationSec: existing?.renderedVideoDurationSec ?? null,
    renderedWidth: existing?.renderedWidth ?? null,
    renderedHeight: existing?.renderedHeight ?? null,
    stage: 'script_ready',
    approved: false,
    youtubeVideoId: existing?.youtubeVideoId ?? null,
    instagramMediaId: existing?.instagramMediaId ?? null,
    lastError: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await saveVideoProject(project);
  await logActivity({
    agent: 'VideoEngine.Stage1',
    action: `Generated script: ${project.title}`,
    status: 'success',
  });
  return project;
}

// STAGE 2: Convert script into scene-by-scene storyboard
export async function stage2BuildStoryboard(projectId: string): Promise<VideoProject> {
  const project = await getVideoProject(projectId);
  if (!project) throw new Error('Video project not found.');

  const aiRes = await generateAIResponse({
    provider: 'gemini',
    systemPrompt: `You are NOVA Storyboard Architect for Astitva 9:16 vertical videos.
Break the voiceover script into 4 to 6 visual scenes totaling ~35 seconds.
For each scene, provide a concise visualQuery (English nouns suitable for Wikimedia Commons/Pexels stock search, e.g. "human brain silhouette dark", "person thinking window rain"), a punchy 2-6 word overlayText, narration slice, motionStyle ("zoom-in" | "pan-up" | "pulse" | "split"), and accentColor (#00f0ff, #00ff9d, #38bdf8, #a78bfa).
Return STRICT JSON:
{
  "scenes": [
    {
      "startSec": number,
      "endSec": number,
      "narration": string,
      "overlayText": string,
      "visualQuery": string,
      "motionStyle": "zoom-in" | "pan-up" | "pulse" | "split",
      "accentColor": string
    }
  ]
}`,
    messages: [
      {
        role: 'user',
        content: `Title: ${project.title}\nHook: ${project.hook}\nVoiceover Script:\n${project.voiceoverScript}`,
      },
    ],
    jsonMode: true,
    temperature: 0.5,
  });

  const parsed = JSON.parse(aiRes.text) as {
    scenes: Array<{
      startSec: number;
      endSec: number;
      narration: string;
      overlayText: string;
      visualQuery: string;
      motionStyle: VideoStoryboardScene['motionStyle'];
      accentColor: string;
    }>;
  };

  const storyboard: VideoStoryboardScene[] = (parsed.scenes ?? []).map((s, idx) => ({
    id: `scene-${idx + 1}`,
    index: idx,
    startSec: Number(s.startSec ?? idx * 6),
    endSec: Number(s.endSec ?? (idx + 1) * 6),
    narration: s.narration,
    overlayText: s.overlayText,
    visualQuery: s.visualQuery,
    motionStyle: s.motionStyle ?? 'zoom-in',
    accentColor: s.accentColor ?? '#00f0ff',
    assetType: 'procedural',
    assetUrl: null,
    localAssetPath: null,
    assetSource: null,
    assetLicense: null,
    assetAttribution: null,
  }));

  const updated = await saveVideoProject({
    ...project,
    storyboard,
    stage: 'storyboard_ready',
    approved: false,
    lastError: null,
  });
  await logActivity({
    agent: 'VideoEngine.Stage2',
    action: `Built ${storyboard.length}-scene storyboard`,
    status: 'success',
  });
  return updated;
}

// STAGE 3: Generate ElevenLabs voiceover & measure exact duration via ffprobe
export async function stage3GenerateVoiceover(
  projectId: string,
  voiceIdOverride?: string
): Promise<VideoProject> {
  const project = await getVideoProject(projectId);
  if (!project) throw new Error('Video project not found.');

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY is not configured on the server.');
  }
  const voiceId =
    voiceIdOverride?.trim() ||
    process.env.ELEVENLABS_VOICE_ID?.trim() ||
    'Zh845mZcOk2fUoLpOzfD';

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: project.voiceoverScript,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.48,
          similarity_boost: 0.78,
          style: 0.32,
          use_speaker_boost: true,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const projectDir = getProjectDir(project.id);
  const voicePath = path.join(projectDir, 'voiceover.mp3');
  fs.writeFileSync(voicePath, buf);

  const probe = await probeMedia(voicePath);
  const realDuration = Math.max(4, Number(probe.durationSec.toFixed(2)));

  // Proportionally scale storyboard timings to fit exact voiceover duration
  let scaledStoryboard = project.storyboard;
  if (scaledStoryboard.length > 0) {
    const oldEnd = Math.max(1, scaledStoryboard[scaledStoryboard.length - 1].endSec);
    const scale = realDuration / oldEnd;
    scaledStoryboard = scaledStoryboard.map((s, idx) => {
      const startSec = Number((s.startSec * scale).toFixed(2));
      const endSec =
        idx === scaledStoryboard.length - 1
          ? realDuration
          : Number((s.endSec * scale).toFixed(2));
      return { ...s, startSec, endSec };
    });
  }

  const updated = await saveVideoProject({
    ...project,
    storyboard: scaledStoryboard,
    voiceoverPublicUrl: `/renders/${project.id}/voiceover.mp3`,
    voiceoverDurationSec: realDuration,
    stage: 'voiceover_ready',
    approved: false,
    lastError: null,
  });

  await logActivity({
    agent: 'VideoEngine.Stage3',
    action: `Synthesized ElevenLabs voiceover (${realDuration}s)`,
    status: 'success',
  });
  return updated;
}

// STAGE 4: Source copyright-compliant visuals per scene
export async function stage4SourceVisuals(projectId: string): Promise<VideoProject> {
  const project = await getVideoProject(projectId);
  if (!project) throw new Error('Video project not found.');

  const projectDir = getProjectDir(project.id);
  const assetsDir = path.join(projectDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const updatedScenes: VideoStoryboardScene[] = [];
  for (const scene of project.storyboard) {
    const res = await sourceVisualForScene(project.id, scene, assetsDir);
    updatedScenes.push({
      ...scene,
      assetType: res.assetType,
      assetUrl: res.assetUrl,
      localAssetPath: res.localAssetPath,
      assetSource: res.assetSource,
      assetLicense: res.assetLicense,
      assetAttribution: res.assetAttribution,
    });
  }

  const updated = await saveVideoProject({
    ...project,
    storyboard: updatedScenes,
    stage: 'visuals_ready',
    approved: false,
    lastError: null,
  });
  await logActivity({
    agent: 'VideoEngine.Stage4',
    action: `Sourced copyright-compliant visuals for ${updatedScenes.length} scenes`,
    status: 'success',
  });
  return updated;
}

// STAGE 5: Generate Whisper subtitles (.srt) + FFmpeg royalty-free background music
export async function stage5SubtitlesAndMusic(projectId: string): Promise<VideoProject> {
  const project = await getVideoProject(projectId);
  if (!project) throw new Error('Video project not found.');

  const projectDir = getProjectDir(project.id);
  const voicePath = path.join(projectDir, 'voiceover.mp3');
  if (!fs.existsSync(voicePath)) {
    throw new Error('Voiceover audio missing. Run Stage 3 (Voiceover) first.');
  }

  const whisperRes = await runWhisperTranscription(voicePath, project.language);
  const srtText = formatSrt(whisperRes.segments);
  const srtPath = path.join(projectDir, 'subtitles.srt');
  fs.writeFileSync(srtPath, srtText, 'utf-8');

  const musicPath = path.join(projectDir, 'music.mp3');
  const duration = project.voiceoverDurationSec ?? 25;
  await generateAmbientMusicBed(musicPath, duration);

  const updated = await saveVideoProject({
    ...project,
    subtitles: whisperRes.segments,
    srtPublicUrl: `/renders/${project.id}/subtitles.srt`,
    whisperEngine: whisperRes.engine,
    musicPublicUrl: `/renders/${project.id}/music.mp3`,
    musicTrackName: 'FFmpeg Procedural Minor-9th Ambient Pad (CC0)',
    stage: 'subtitles_music_ready',
    approved: false,
    lastError: null,
  });

  await logActivity({
    agent: 'VideoEngine.Stage5',
    action: `Whisper (${whisperRes.engine}) generated ${whisperRes.segments.length} subtitle cues + ambient music`,
    status: 'success',
  });
  return updated;
}

let cachedBundleDir: string | null = null;

// STAGE 6: Render 9:16 1080x1920 video with Remotion + mix audio with FFmpeg
export async function stage6RenderVideo(projectId: string): Promise<VideoProject> {
  const project = await getVideoProject(projectId);
  if (!project) throw new Error('Video project not found.');

  const projectDir = getProjectDir(project.id);
  const voicePath = path.join(projectDir, 'voiceover.mp3');
  const musicPath = path.join(projectDir, 'music.mp3');
  if (!fs.existsSync(voicePath) || !fs.existsSync(musicPath)) {
    throw new Error('Voiceover or background music missing. Complete Stages 3 and 5 first.');
  }

  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');

  const entryPoint = path.resolve(process.cwd(), 'src/remotion/index.ts');
  if (!cachedBundleDir || !fs.existsSync(cachedBundleDir)) {
    cachedBundleDir = await bundle({
      entryPoint,
      publicDir: path.resolve(process.cwd(), 'public'),
    });
  }

  const durationSec = project.voiceoverDurationSec ?? 20;
  // Convert local asset URLs to data URIs or file URLs for offline-safe Remotion headless render
  const renderStoryboard = project.storyboard.map((scene) => {
    if (scene.localAssetPath && fs.existsSync(scene.localAssetPath)) {
      const b64 = fs.readFileSync(scene.localAssetPath).toString('base64');
      return {
        ...scene,
        assetUrl: `data:image/jpeg;base64,${b64}`,
      };
    }
    return { ...scene, assetUrl: null };
  });

  const inputProps = {
    title: project.title,
    hook: project.hook,
    brand: 'Astitva // Psychology',
    storyboard: renderStoryboard,
    subtitles: project.subtitles,
    voiceoverUrl: null,
    musicUrl: null,
    durationSec,
  };

  const composition = await selectComposition({
    serveUrl: cachedBundleDir,
    id: 'AstitvaReel',
    inputProps,
  });

  const silentPath = path.join(projectDir, 'remotion_silent.mp4');
  await renderMedia({
    composition,
    serveUrl: cachedBundleDir,
    codec: 'h264',
    outputLocation: silentPath,
    inputProps,
    muted: true,
  });

  const finalPath = path.join(projectDir, 'final.mp4');
  const probe = await muxVideoWithAudio({
    silentVideoPath: silentPath,
    voiceoverPath: voicePath,
    musicPath,
    outPath: finalPath,
  });

  if (!probe.hasVideo || !probe.hasAudio || probe.durationSec <= 0) {
    throw new Error('Rendered MP4 verification via ffprobe failed.');
  }

  const updated = await saveVideoProject({
    ...project,
    renderedVideoUrl: `/renders/${project.id}/final.mp4`,
    renderedVideoDurationSec: Number(probe.durationSec.toFixed(2)),
    renderedWidth: probe.width ?? 1080,
    renderedHeight: probe.height ?? 1920,
    stage: 'rendered',
    approved: false,
    lastError: null,
  });

  await logActivity({
    agent: 'VideoEngine.Stage6',
    action: `Rendered ${probe.width}x${probe.height} MP4 (${probe.durationSec.toFixed(1)}s)`,
    status: 'success',
  });
  return updated;
}
