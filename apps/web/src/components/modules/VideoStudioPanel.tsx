'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Player } from '@remotion/player';
import {
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  Edit3,
  Film,
  Image as ImageIcon,
  Instagram,
  Layers,
  Mic,
  Music,
  Save,
  Sparkles,
  Trash2,
  Youtube,
} from 'lucide-react';
import type { VideoProject } from '@nova/shared';
import { AstitvaReelComposition } from '@/remotion/AstitvaReelComposition';
import { useNovaStore } from '@/store/nova-store';

interface Capabilities {
  gemini: boolean;
  elevenlabs: boolean;
  ffmpeg: boolean;
  whisper: boolean;
  pexels: boolean;
  pixabay: boolean;
  wikimedia: boolean;
  youtubeOAuth: boolean;
  instagramMeta: boolean;
}

export function VideoStudioPanel() {
  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<'en-US' | 'hi-IN'>('en-US');
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishMessage, setPublishMessage] = useState<string | null>(null);

  // Editable draft fields
  const [editMode, setEditMode] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftHook, setDraftHook] = useState('');
  const [draftVoiceover, setDraftVoiceover] = useState('');
  const [draftCaption, setDraftCaption] = useState('');

  const voiceId = useNovaStore((s) => s.voiceSettings.voiceId);
  const pushNotification = useNovaStore((s) => s.pushNotification);

  const syncDraftFields = useCallback((p: VideoProject) => {
    setDraftTitle(p.title);
    setDraftHook(p.hook);
    setDraftVoiceover(p.voiceoverScript);
    setDraftCaption(p.caption);
  }, []);

  const load = useCallback(
    async (selectId?: string) => {
      const res = await fetch('/api/video-studio', { cache: 'no-store' });
      const data = (await res.json()) as {
        projects?: VideoProject[];
        capabilities?: Capabilities;
      };
      const list = data.projects ?? [];
      setProjects(list);
      setCapabilities(data.capabilities ?? null);
      setSelectedId((prev) => {
        const targetId = selectId ?? prev ?? list[0]?.id ?? null;
        if (targetId) {
          const found = list.find((p) => p.id === targetId);
          if (found) syncDraftFields(found);
        }
        return targetId;
      });
    },
    [syncDraftFields]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const current = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const runStage = async (
    stage:
      | 'script'
      | 'storyboard'
      | 'voiceover'
      | 'visuals'
      | 'subtitles_music'
      | 'render'
      | 'approve',
    overrideId?: string
  ): Promise<VideoProject | null> => {
    setBusyStage(stage);
    setError(null);
    setPublishMessage(null);
    try {
      const res = await fetch('/api/video-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage,
          projectId: overrideId ?? current?.id,
          topic: topic || undefined,
          language,
          voiceId,
        }),
      });
      const data = (await res.json()) as { project?: VideoProject; error?: string };
      if (!res.ok || !data.project) {
        throw new Error(data.error ?? `Stage ${stage} failed`);
      }
      await load(data.project.id);
      syncDraftFields(data.project);
      return data.project;
    } catch (err) {
      setError(err instanceof Error ? err.message : `Stage ${stage} failed`);
      return null;
    } finally {
      setBusyStage(null);
    }
  };

  const runFullPipeline = async () => {
    const p1 = await runStage('script');
    if (!p1) return;
    const p2 = await runStage('storyboard', p1.id);
    if (!p2) return;
    const p3 = await runStage('voiceover', p2.id);
    if (!p3) return;
    const p4 = await runStage('visuals', p3.id);
    if (!p4) return;
    const p5 = await runStage('subtitles_music', p4.id);
    if (!p5) return;
    const p6 = await runStage('render', p5.id);
    if (p6) {
      pushNotification({
        title: '9:16 Video Rendered',
        message: `"${p6.title}" is ready for your preview & approval.`,
        severity: 'success',
      });
    }
  };

  const handleSaveEdits = async () => {
    if (!current) return;
    setBusyStage('edit');
    setError(null);
    try {
      const res = await fetch('/api/video-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: 'edit',
          projectId: current.id,
          edits: {
            title: draftTitle,
            hook: draftHook,
            voiceoverScript: draftVoiceover,
            caption: draftCaption,
          },
        }),
      });
      const data = (await res.json()) as { project?: VideoProject; error?: string };
      if (!res.ok || !data.project) throw new Error(data.error ?? 'Failed to save edits');
      setEditMode(false);
      await load(data.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusyStage(null);
    }
  };

  const handlePublish = async (platform: 'publish_youtube' | 'publish_instagram') => {
    if (!current) return;
    setBusyStage(platform);
    setPublishMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/video-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: platform, projectId: current.id }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        youtubeVideoId?: string;
        instagramMediaId?: string;
      };
      if (!res.ok) {
        setPublishMessage(data.error ?? 'Publishing requires OAuth/API configuration.');
        return;
      }
      setPublishMessage(
        platform === 'publish_youtube'
          ? `Uploaded to YouTube (Video ID: ${data.youtubeVideoId})`
          : `Published to Instagram (Media ID: ${data.instagramMediaId})`
      );
      await load(current.id);
    } finally {
      setBusyStage(null);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/video-studio?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    setSelectedId(null);
    await load();
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            ASTITVA AI VIDEO PRODUCTION ENGINE (9:16)
          </h2>
          <p className="text-xs text-zinc-400">
            Gemini Script &amp; Storyboard • ElevenLabs Voiceover • Copyright-Safe Visuals •
            Whisper Subtitles • Remotion + FFmpeg MP4 Render
          </p>
        </div>

        {/* Real Tool Readiness Badges */}
        {capabilities && (
          <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
            {(
              [
                ['Gemini', capabilities.gemini],
                ['ElevenLabs', capabilities.elevenlabs],
                ['FFmpeg', capabilities.ffmpeg],
                ['Whisper', capabilities.whisper],
                ['Wikimedia CC', capabilities.wikimedia],
              ] as const
            ).map(([label, ok]) => (
              <span
                key={label}
                className={`rounded-full px-2 py-0.5 ${
                  ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                }`}
              >
                {label}: {ok ? 'OK' : 'MISSING'}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Create / Run Controls */}
      <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-black/60 p-3">
        <div className="flex flex-wrap gap-2">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Psychology topic (e.g. Why Our Brain Sabotages Consistency)..."
            className="min-w-[210px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en-US' | 'hi-IN')}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200"
          >
            <option value="en-US">English (Male Voice)</option>
            <option value="hi-IN">Hindi / Hinglish (Male Voice)</option>
          </select>
          <button
            onClick={() => void runStage('script')}
            disabled={Boolean(busyStage)}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            1. New Script
          </button>
          <button
            onClick={() => void runFullPipeline()}
            disabled={Boolean(busyStage)}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
          >
            <Clapperboard className="h-3.5 w-3.5" />
            {busyStage ? `Running: ${busyStage}...` : 'Run Full 6-Stage Render'}
          </button>
        </div>

        {/* Project Selector Pills */}
        {projects.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {projects.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                  current?.id === p.id
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                <button
                  onClick={() => {
                    setSelectedId(p.id);
                    syncDraftFields(p);
                  }}
                >
                  {p.title || p.topic} ({p.stage})
                </button>
                <button
                  onClick={() => void handleDelete(p.id)}
                  className="text-zinc-500 hover:text-red-400"
                  title="Delete project"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/25 p-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {current && (
        <>
          {/* Staged Pipeline Stepper */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
            <button
              onClick={() => void runStage('script')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-[11px] text-zinc-200 hover:border-cyan-500/40"
            >
              <Sparkles className="h-3 w-3 text-cyan-400" /> 1. Script
            </button>
            <button
              onClick={() => void runStage('storyboard')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-[11px] text-zinc-200 hover:border-cyan-500/40"
            >
              <Layers className="h-3 w-3 text-cyan-400" /> 2. Storyboard
            </button>
            <button
              onClick={() => void runStage('voiceover')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-[11px] text-zinc-200 hover:border-cyan-500/40"
            >
              <Mic className="h-3 w-3 text-emerald-400" /> 3. Voiceover
            </button>
            <button
              onClick={() => void runStage('visuals')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-[11px] text-zinc-200 hover:border-cyan-500/40"
            >
              <ImageIcon className="h-3 w-3 text-cyan-400" /> 4. Visuals
            </button>
            <button
              onClick={() => void runStage('subtitles_music')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-[11px] text-zinc-200 hover:border-cyan-500/40"
            >
              <Music className="h-3 w-3 text-emerald-400" /> 5. Whisper+BGM
            </button>
            <button
              onClick={() => void runStage('render')}
              disabled={Boolean(busyStage)}
              className="flex items-center justify-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2 py-2 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
            >
              <Film className="h-3 w-3" /> 6. Render MP4
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LEFT: Stage 7 Video Preview (Rendered MP4 OR Live Remotion Player) */}
            <div className="flex flex-col items-center gap-2 lg:col-span-5">
              {current.renderedVideoUrl ? (
                <div className="space-y-2 text-center">
                  <div className="font-mono text-[10px] text-emerald-300">
                    RENDERED 9:16 MP4 ({current.renderedWidth}×{current.renderedHeight} •{' '}
                    {current.renderedVideoDurationSec}s)
                  </div>
                  <video
                    key={current.renderedVideoUrl}
                    src={current.renderedVideoUrl}
                    controls
                    className="aspect-[9/16] w-60 rounded-2xl border border-emerald-500/40 bg-black"
                  />
                  <div className="flex flex-wrap justify-center gap-1.5">
                    <a
                      href={current.renderedVideoUrl}
                      download={`astitva-${current.id.slice(0, 6)}.mp4`}
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] text-emerald-200"
                    >
                      <Download className="h-3 w-3" /> MP4
                    </a>
                    {current.srtPublicUrl && (
                      <a
                        href={current.srtPublicUrl}
                        download={`astitva-${current.id.slice(0, 6)}.srt`}
                        className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200"
                      >
                        <Download className="h-3 w-3" /> .SRT
                      </a>
                    )}
                    {current.voiceoverPublicUrl && (
                      <a
                        href={current.voiceoverPublicUrl}
                        download={`astitva-vo-${current.id.slice(0, 6)}.mp3`}
                        className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200"
                      >
                        <Download className="h-3 w-3" /> VO .MP3
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-center">
                  <div className="font-mono text-[10px] text-cyan-300">
                    LIVE REMOTION COMPOSER PREVIEW (9:16)
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-cyan-500/30 bg-black">
                    <Player
                      component={AstitvaReelComposition}
                      inputProps={{
                        title: current.title,
                        hook: current.hook,
                        brand: 'Astitva // Psychology',
                        storyboard:
                          current.storyboard.length > 0
                            ? current.storyboard
                            : [
                                {
                                  id: 'preview-1',
                                  index: 0,
                                  startSec: 0,
                                  endSec: 6,
                                  narration: current.hook,
                                  overlayText: current.hook || current.title,
                                  visualQuery: '',
                                  motionStyle: 'zoom-in' as const,
                                  accentColor: '#00f0ff',
                                  assetType: 'procedural' as const,
                                },
                              ],
                        subtitles: current.subtitles,
                        voiceoverUrl: current.voiceoverPublicUrl ?? null,
                        musicUrl: current.musicPublicUrl ?? null,
                        durationSec: current.voiceoverDurationSec ?? 12,
                      }}
                      durationInFrames={Math.max(
                        120,
                        Math.ceil((current.voiceoverDurationSec ?? 12) * 30)
                      )}
                      compositionWidth={1080}
                      compositionHeight={1920}
                      fps={30}
                      controls
                      style={{ width: 240, height: 426 }}
                    />
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Run Stages 2–6 to assemble voiceover, visuals, Whisper subtitles &amp; final MP4.
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: Stage Details, Editing, Approval & Publishing */}
            <div className="space-y-3 text-xs lg:col-span-7">
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black/50 p-3">
                <div>
                  <div className="font-mono text-[10px] text-cyan-300">
                    STAGE: {current.stage.toUpperCase()}
                  </div>
                  <div className="text-sm font-semibold text-white">{current.title}</div>
                </div>
                <button
                  onClick={() => setEditMode(!editMode)}
                  className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:border-cyan-400"
                >
                  <Edit3 className="h-3 w-3" /> {editMode ? 'Cancel Edit' : 'Edit Script'}
                </button>
              </div>

              {editMode ? (
                <div className="space-y-2 rounded-xl border border-cyan-500/30 bg-black/60 p-3">
                  <input
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Title"
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    value={draftHook}
                    onChange={(e) => setDraftHook(e.target.value)}
                    placeholder="Hook"
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <textarea
                    rows={4}
                    value={draftVoiceover}
                    onChange={(e) => setDraftVoiceover(e.target.value)}
                    placeholder="Voiceover narration script..."
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <textarea
                    rows={2}
                    value={draftCaption}
                    onChange={(e) => setDraftCaption(e.target.value)}
                    placeholder="Social caption..."
                    className="w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    onClick={() => void handleSaveEdits()}
                    className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Edits (Requires Re-Render &amp; Approval)
                  </button>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-1.5">
                    <div className="font-mono text-[10px] text-emerald-300">VOICEOVER SCRIPT</div>
                    <div className="text-[11px] text-zinc-200">{current.voiceoverScript}</div>
                    {current.voiceoverDurationSec && (
                      <div className="font-mono text-[10px] text-cyan-300">
                        ElevenLabs Audio Duration: {current.voiceoverDurationSec}s
                      </div>
                    )}
                  </div>

                  {current.storyboard.length > 0 && (
                    <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-2">
                      <div className="font-mono text-[10px] text-cyan-300">
                        STORYBOARD &amp; COPYRIGHT-SAFE VISUALS ({current.storyboard.length} SCENES)
                      </div>
                      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                        {current.storyboard.map((s) => (
                          <div
                            key={s.id}
                            className="rounded border border-zinc-800/80 bg-zinc-950 p-2 text-[11px]"
                          >
                            <div className="flex justify-between font-mono text-[10px] text-cyan-300">
                              <span>
                                #{s.index + 1} [{s.startSec}s – {s.endSec}s] • {s.overlayText}
                              </span>
                              <span className="text-emerald-300">
                                {s.assetSource ?? s.assetType}
                              </span>
                            </div>
                            {s.assetLicense && (
                              <div className="text-[10px] text-zinc-500">
                                License: {s.assetLicense}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {current.subtitles.length > 0 && (
                    <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-1">
                      <div className="font-mono text-[10px] text-emerald-300">
                        WHISPER SUBTITLES ({current.whisperEngine}) • {current.subtitles.length} CUES
                      </div>
                      <div className="max-h-24 overflow-y-auto text-[11px] text-zinc-300">
                        {current.subtitles.map((c, idx) => (
                          <span key={idx} className="mr-2 inline-block">
                            <span className="font-mono text-[10px] text-cyan-400">
                              [{c.startSec}s]
                            </span>{' '}
                            {c.text}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Stage 8: Approval & Publishing Controls */}
              <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-amber-300">
                    STAGE 8: APPROVAL &amp; PUBLISHING
                  </span>
                  <button
                    onClick={() =>
                      void navigator.clipboard.writeText(
                        `${current.caption}\n\n${current.hashtags.join(' ')}`
                      )
                    }
                    className="flex items-center gap-1 text-[10px] text-cyan-300 hover:underline"
                  >
                    <Copy className="h-3 w-3" /> Copy Caption &amp; Hashtags
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => void runStage('approve')}
                    disabled={!current.renderedVideoUrl || Boolean(busyStage)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      current.approved
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-cyan-500/40 bg-cyan-500/20 text-cyan-200 disabled:opacity-40'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {current.approved ? 'Final Video Approved' : 'Approve Final Video'}
                  </button>

                  <button
                    onClick={() => void handlePublish('publish_youtube')}
                    disabled={!current.approved || Boolean(busyStage)}
                    className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 disabled:opacity-40"
                  >
                    <Youtube className="h-3.5 w-3.5" /> Publish YouTube Shorts
                  </button>

                  <button
                    onClick={() => void handlePublish('publish_instagram')}
                    disabled={!current.approved || Boolean(busyStage)}
                    className="flex items-center gap-1.5 rounded-lg border border-pink-500/40 bg-pink-500/15 px-3 py-1.5 text-xs font-semibold text-pink-200 disabled:opacity-40"
                  >
                    <Instagram className="h-3.5 w-3.5" /> Publish Instagram Reel
                  </button>
                </div>

                {publishMessage && (
                  <div className="rounded bg-black/60 p-2 text-[11px] text-amber-200">
                    {publishMessage}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
