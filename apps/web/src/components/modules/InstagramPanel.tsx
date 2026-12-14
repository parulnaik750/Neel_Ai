'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Film,
  Instagram,
  MessageSquareText,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { InstagramReelItem } from '@nova/shared';
import type { InstagramAccountOverview } from '@/lib/services/instagram';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';

function toSrtTimestamp(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.floor((sec - Math.floor(sec)) * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

export function InstagramPanel() {
  const [tab, setTab] = useState<'studio' | 'preview' | 'comments'>('studio');
  const [reels, setReels] = useState<InstagramReelItem[]>([]);
  const [overview, setOverview] = useState<InstagramAccountOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [theme, setTheme] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
  const [publicMp4Url, setPublicMp4Url] = useState('');
  const [publishNotice, setPublishNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Comments triage
  const [commentsInput, setCommentsInput] = useState('');
  const [triageOutput, setTriageOutput] = useState('');
  const [triaging, setTriaging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const language = useNovaStore((s) => s.voiceSettings.language);
  const voiceId = useNovaStore((s) => s.voiceSettings.voiceId);
  const pushNotification = useNovaStore((s) => s.pushNotification);

  const load = useCallback(async () => {
    const res = await fetch('/api/instagram', { cache: 'no-store' });
    const data = (await res.json()) as {
      reels?: InstagramReelItem[];
      accountOverview?: InstagramAccountOverview;
    };
    const list = data.reels ?? [];
    setReels(list);
    setOverview(data.accountOverview ?? null);
    setSelectedId((prev) => prev ?? list[0]?.id ?? null);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const selectedReel = reels.find((r) => r.id === selectedId) ?? reels[0] ?? null;

  const handlePrepareDailyReel = async () => {
    setPreparing(true);
    setError(null);
    setPublishNotice(null);
    try {
      const res = await fetch('/api/instagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'prepare_daily',
          theme: theme || undefined,
          language,
        }),
      });
      const data = (await res.json()) as { reel?: InstagramReelItem; error?: string };
      if (!res.ok || !data.reel) throw new Error(data.error ?? 'Failed to prepare daily Reel');
      setTheme('');
      setSelectedId(data.reel.id);
      setTab('preview');
      await load();
      pushNotification({
        title: 'Astitva Reel Ready',
        message: `"${data.reel.topic}" prepared. Review & approve before publishing.`,
        severity: 'success',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preparation failed');
    } finally {
      setPreparing(false);
    }
  };

  const downloadSrt = (reel: InstagramReelItem) => {
    const srt = reel.subtitles
      .map(
        (c, i) =>
          `${i + 1}\n${toSrtTimestamp(c.startSec)} --> ${toSrtTimestamp(c.endSec)}\n${c.text}\n`
      )
      .join('\n');
    const blob = new Blob([srt || `1\n00:00:00,000 --> 00:00:05,000\n${reel.hook}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astitva-reel-${reel.id.slice(0, 6)}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadVoiceoverMp3 = async (reel: InstagramReelItem) => {
    try {
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: reel.voiceoverScript || reel.script,
          voiceId,
          language,
        }),
      });
      if (!res.ok) throw new Error(`TTS error (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `astitva-voiceover-${reel.id.slice(0, 6)}.mp3`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voiceover download failed');
    }
  };

  // Renders an actual 9:16 vertical animated video (.webm) in browser using Canvas + MediaRecorder
  const renderVerticalPreviewVideo = async (reel: InstagramReelItem) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    setRenderedVideoUrl(null);
    setError(null);

    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const cues =
        reel.subtitles.length > 0
          ? reel.subtitles
          : [{ startSec: 0, endSec: 6, text: reel.hook }];
      const totalSec = Math.min(18, Math.max(6, cues[cues.length - 1]?.endSec ?? 8));

      recorder.start();
      const startTs = performance.now();

      await new Promise<void>((resolve) => {
        const drawFrame = () => {
          const elapsed = (performance.now() - startTs) / 1000;
          if (elapsed >= totalSec) {
            recorder.stop();
            resolve();
            return;
          }

          // Background gradient + subtle animated neural wave
          const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
          grad.addColorStop(0, '#04070d');
          grad.addColorStop(0.5, '#07141f');
          grad.addColorStop(1, '#040508');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Glowing ring
          ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(
            canvas.width / 2,
            240,
            78 + Math.sin(elapsed * 3) * 8,
            0,
            Math.PI * 2
          );
          ctx.stroke();

          // Brand header
          ctx.fillStyle = '#00f0ff';
          ctx.font = 'bold 20px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('ASTITVA // PSYCHOLOGY', canvas.width / 2, 70);

          // Topic title
          ctx.fillStyle = '#a1a1aa';
          ctx.font = '16px sans-serif';
          ctx.fillText(reel.topic.slice(0, 40), canvas.width / 2, 105);

          // Active subtitle cue
          const activeCue =
            cues.find((c) => elapsed >= c.startSec && elapsed <= c.endSec) ?? cues[0];
          const words = activeCue.text.split(' ');
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 26px sans-serif';
          let line = '';
          let y = 440;
          for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (test.length > 24) {
              ctx.fillText(line, canvas.width / 2, y);
              line = w;
              y += 36;
            } else {
              line = test;
            }
          }
          if (line) ctx.fillText(line, canvas.width / 2, y);

          // Progress bar
          ctx.fillStyle = '#00ff9d';
          ctx.fillRect(40, canvas.height - 40, ((canvas.width - 80) * elapsed) / totalSec, 6);

          requestAnimationFrame(drawFrame);
        };
        requestAnimationFrame(drawFrame);
      });

      await new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: mimeType });
          setRenderedVideoUrl(URL.createObjectURL(blob));
          resolve();
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '9:16 Video rendering failed');
    } finally {
      setRendering(false);
    }
  };

  const handlePublish = async (reel: InstagramReelItem, scheduleOnly = false) => {
    setPublishNotice(null);
    const res = await fetch('/api/instagram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'publish',
        id: reel.id,
        approved: true,
        publicVideoUrl: publicMp4Url.trim() || undefined,
        scheduledFor: scheduleOnly
          ? new Date(Date.now() + 86400_000).toISOString()
          : undefined,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      manualRequired?: boolean;
    };
    setPublishNotice(
      data.message ??
        (data.ok ? 'Reel published/scheduled successfully!' : 'Manual publishing workflow required.')
    );
    await load();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/instagram?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (selectedId === id) setSelectedId(null);
    await load();
  };

  const handleCommentTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsInput.trim()) return;
    setTriaging(true);
    try {
      const res = await fetch('/api/instagram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'comment_triage', commentsText: commentsInput }),
      });
      const data = (await res.json()) as { triage?: string; error?: string };
      setTriageOutput(data.triage ?? data.error ?? '');
    } finally {
      setTriaging(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            INSTAGRAM REELS MANAGER — ASTITVA
          </h2>
          <p className="text-xs text-zinc-400">
            Daily Psychology Reels, ElevenLabs Voiceover, 9:16 Preview &amp; Meta Publishing Gate
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-black p-1 text-xs">
          <button
            onClick={() => setTab('studio')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'studio' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            Reels Calendar
          </button>
          <button
            onClick={() => setTab('preview')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'preview' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            9:16 Studio &amp; Publish
          </button>
          <button
            onClick={() => setTab('comments')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'comments' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            Comments
          </button>
        </div>
      </div>

      {/* Meta Instagram API Truthful Status */}
      <div className="rounded-xl border border-zinc-800 bg-black/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-200">
            <Instagram className="h-4 w-4 text-pink-400" />
            <span>{overview?.brandName ?? 'Astitva – Psychology & Human Behaviour'}</span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
              overview?.connected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {overview?.connected ? 'META PLATFORM API CONNECTED' : 'META OAUTH NOT CONNECTED'}
          </span>
        </div>

        {overview?.verifiedStats ? (
          <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="rounded bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">HANDLE</div>
              <div className="text-cyan-300">@{overview.verifiedStats.username}</div>
            </div>
            <div className="rounded bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">FOLLOWERS</div>
              <div className="text-emerald-300">{overview.verifiedStats.followersCount ?? 'N/A'}</div>
            </div>
            <div className="rounded bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">POSTS</div>
              <div className="text-zinc-200">{overview.verifiedStats.mediaCount ?? 'N/A'}</div>
            </div>
          </div>
        ) : (
          <div className="mt-1.5 text-[11px] text-zinc-400">
            {overview?.statusMessage}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-950/20 p-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {tab === 'studio' && (
        <div className="space-y-3">
          {/* Daily Automation Prompt */}
          <div className="space-y-2 rounded-xl border border-pink-500/25 bg-pink-950/10 p-3">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-pink-300">
              <Wand2 className="h-3.5 w-3.5" />
              AUTOMATION: &ldquo;NOVA, PREPARE TODAY&apos;S INSTAGRAM REEL&rdquo;
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                placeholder="Optional daily theme (e.g. Emotional Burnout, Subconscious Habits)..."
                className="min-w-[200px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                onClick={() => void handlePrepareDailyReel()}
                disabled={preparing}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {preparing ? 'Preparing Daily Reel...' : "Prepare Today's Reel"}
              </button>
            </div>
          </div>

          {/* Reels Library */}
          <div className="space-y-2">
            {reels.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                No Reels in your Astitva library yet. Click &ldquo;Prepare Today&apos;s Reel&rdquo;
                above to generate a complete 30–60s script, voiceover, subtitles, and 9:16 preview.
              </div>
            ) : (
              reels.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3"
                >
                  <button
                    onClick={() => {
                      setSelectedId(r.id);
                      setTab('preview');
                    }}
                    className="flex flex-1 items-center gap-2.5 text-left"
                  >
                    <Film className="h-4 w-4 shrink-0 text-pink-400" />
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">{r.topic}</div>
                      <div className="text-[11px] text-zinc-400">Hook: {r.hook}</div>
                    </div>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                      {r.status}
                    </span>
                    <button
                      onClick={() => void handleDelete(r.id)}
                      className="rounded p-1 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'preview' && (
        <div className="space-y-3">
          {!selectedReel ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              Select or generate a Reel first.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* 9:16 Vertical Preview Canvas */}
              <div className="flex flex-col items-center gap-2 md:col-span-5">
                <div className="overflow-hidden rounded-2xl border border-cyan-500/30 bg-black p-1.5">
                  {renderedVideoUrl ? (
                    <video
                      src={renderedVideoUrl}
                      controls
                      className="aspect-[9/16] w-56 rounded-xl bg-black"
                    />
                  ) : (
                    <canvas
                      ref={canvasRef}
                      width={360}
                      height={640}
                      className="aspect-[9/16] w-56 rounded-xl bg-[#05080f]"
                    />
                  )}
                </div>

                <div className="flex flex-wrap justify-center gap-1.5">
                  <button
                    onClick={() => void renderVerticalPreviewVideo(selectedReel)}
                    disabled={rendering}
                    className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200"
                  >
                    <Play className="h-3 w-3" />
                    {rendering ? 'Rendering 9:16...' : 'Render 9:16 Video'}
                  </button>
                  {renderedVideoUrl && (
                    <a
                      href={renderedVideoUrl}
                      download={`astitva-reel-${selectedReel.id.slice(0, 6)}.webm`}
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200"
                    >
                      <Download className="h-3 w-3" /> Export Video
                    </a>
                  )}
                </div>
              </div>

              {/* Script, Voiceover, Subtitles & Approval Gate */}
              <div className="space-y-2.5 text-xs md:col-span-7">
                <div className="rounded-xl border border-zinc-800 bg-black/50 p-3">
                  <div className="font-mono text-[10px] text-cyan-300">HOOK &amp; SCRIPT</div>
                  <div className="mt-1 font-semibold text-white">{selectedReel.hook}</div>
                  <div className="mt-1.5 whitespace-pre-wrap text-[11px] text-zinc-300">
                    {selectedReel.script}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-1.5">
                  <div className="font-mono text-[10px] text-emerald-300">
                    VISUALS, COVER &amp; ROYALTY-FREE MUSIC
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    <strong>Visuals:</strong> {selectedReel.visualDirections}
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    <strong>Cover:</strong> {selectedReel.coverConcept}
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    <strong>Safe Audio:</strong> {selectedReel.musicSuggestion}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-black/50 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-cyan-300">
                      CAPTION &amp; HASHTAGS
                    </span>
                    <button
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          `${selectedReel.caption}\n\n${selectedReel.hashtags.join(' ')}`
                        )
                      }
                      className="flex items-center gap-1 text-[10px] text-cyan-300 hover:underline"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <div className="text-[11px] text-zinc-200">{selectedReel.caption}</div>
                  <div className="text-[11px] text-emerald-300">
                    {selectedReel.hashtags.join(' ')}
                  </div>
                </div>

                {/* Production Exports */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      void voiceEngine.speak(selectedReel.voiceoverScript || selectedReel.script)
                    }
                    className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-[11px] text-cyan-200"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Preview ElevenLabs Voiceover
                  </button>
                  <button
                    onClick={() => void downloadVoiceoverMp3(selectedReel)}
                    className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" /> MP3 Voiceover
                  </button>
                  <button
                    onClick={() => downloadSrt(selectedReel)}
                    className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] text-zinc-200"
                  >
                    <Download className="h-3.5 w-3.5" /> .SRT Subtitles
                  </button>
                </div>

                {/* Approval & Publishing Gate */}
                <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-950/15 p-3">
                  <div className="font-mono text-[10px] font-semibold text-amber-300">
                    APPROVAL &amp; PUBLISHING WORKFLOW
                  </div>
                  <input
                    value={publicMp4Url}
                    onChange={(e) => setPublicMp4Url(e.target.value)}
                    placeholder="Optional: Hosted public MP4 URL for Meta Graph API auto-publish..."
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[11px] text-white outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => void handlePublish(selectedReel, false)}
                      className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-semibold text-emerald-200"
                    >
                      <Upload className="h-3.5 w-3.5" /> Approve &amp; Publish Now
                    </button>
                    <button
                      onClick={() => void handlePublish(selectedReel, true)}
                      className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-[11px] font-semibold text-cyan-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Schedule (+24h)
                    </button>
                  </div>
                  {publishNotice && (
                    <div className="text-[11px] text-amber-200">{publishNotice}</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'comments' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 px-3 py-2 text-[11px] text-amber-200">
            Approval Required: NOVA categorizes questions and drafts replies, never auto-replying
            without your explicit approval.
          </div>
          <form onSubmit={handleCommentTriage} className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
            <textarea
              rows={4}
              value={commentsInput}
              onChange={(e) => setCommentsInput(e.target.value)}
              placeholder="Paste Instagram comments on Astitva Reels..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={triaging}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              {triaging ? 'Drafting Replies...' : 'Categorize & Suggest Replies'}
            </button>
          </form>
          {triageOutput && (
            <div className="whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs text-zinc-200">
              {triageOutput}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
