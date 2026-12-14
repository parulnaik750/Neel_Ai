'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Film,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  Youtube,
} from 'lucide-react';
import type { YouTubeChannelItem, YouTubeVideoNote } from '@nova/shared';
import type { AstitvaChannelMetrics } from '@/lib/services/youtube';

export function YouTubePanel() {
  const [tab, setTab] = useState<'channel' | 'comments' | 'study'>('channel');
  const [channelItems, setChannelItems] = useState<YouTubeChannelItem[]>([]);
  const [videoNotes, setVideoNotes] = useState<YouTubeVideoNote[]>([]);
  const [overview, setOverview] = useState<AstitvaChannelMetrics | null>(null);

  // Channel form & automation
  const [ideaTitle, setIdeaTitle] = useState('');
  const [generateOutline, setGenerateOutline] = useState(true);
  const [savingIdea, setSavingIdea] = useState(false);
  const [prepTheme, setPrepTheme] = useState('');
  const [preparingNext, setPreparingNext] = useState(false);

  // Comments triage
  const [commentsInput, setCommentsInput] = useState('');
  const [triageResult, setTriageResult] = useState('');
  const [triaging, setTriaging] = useState(false);

  // Video Analyzer form
  const [videoUrl, setVideoUrl] = useState('');
  const [question, setQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/youtube', { cache: 'no-store' });
    const data = (await res.json()) as {
      channelItems?: YouTubeChannelItem[];
      videoNotes?: YouTubeVideoNote[];
      astitvaOverview?: AstitvaChannelMetrics;
    };
    setChannelItems(data.channelItems ?? []);
    setVideoNotes(data.videoNotes ?? []);
    setOverview(data.astitvaOverview ?? null);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const handlePrepareNextVideo = async () => {
    setPreparingNext(true);
    setError(null);
    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'prepare_next',
          theme: prepTheme || undefined,
          format: 'long_form',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Failed to prepare video package');
      setPrepTheme('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automation failed');
    } finally {
      setPreparingNext(false);
    }
  };

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaTitle.trim()) return;
    setSavingIdea(true);
    try {
      await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'channel',
          title: ideaTitle,
          generateOutlineWithAI: generateOutline,
        }),
      });
      setIdeaTitle('');
      await load();
    } finally {
      setSavingIdea(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: YouTubeChannelItem['status']) => {
    await fetch('/api/youtube', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    await load();
  };

  const handleDeleteChannel = async (id: string) => {
    await fetch(`/api/youtube?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load();
  };

  const handleCommentTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsInput.trim()) return;
    setTriaging(true);
    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'comment_triage', commentsText: commentsInput }),
      });
      const data = (await res.json()) as { triage?: string; error?: string };
      setTriageResult(data.triage ?? data.error ?? '');
    } finally {
      setTriaging(false);
    }
  };

  const handleAnalyzeVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl.trim()) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'analyze',
          urlOrId: videoUrl,
          question: question || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Failed to analyze video');
      setVideoUrl('');
      setQuestion('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            ASTITVA – PSYCHOLOGY &amp; HUMAN BEHAVIOUR
          </h2>
          <p className="text-xs text-zinc-400">
            NOVA YouTube Creator Studio, Channel Analytics, Script Automation &amp; Video Research
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-black p-1 text-xs">
          <button
            onClick={() => setTab('channel')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'channel' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            Channel Studio
          </button>
          <button
            onClick={() => setTab('comments')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'comments' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            Comments
          </button>
          <button
            onClick={() => setTab('study')}
            className={`rounded-md px-2.5 py-1 ${
              tab === 'study' ? 'bg-cyan-500/20 text-cyan-200' : 'text-zinc-400'
            }`}
          >
            Video Research
          </button>
        </div>
      </div>

      {/* Verified Channel Analytics Banner */}
      <div className="rounded-xl border border-zinc-800 bg-black/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-200">
            <BarChart3 className="h-4 w-4 text-cyan-400" />
            <span>{overview?.channelName ?? 'Astitva – Psychology & Human Behaviour'}</span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
              overview?.connected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {overview?.connected ? 'YOUTUBE DATA API VERIFIED' : 'OAUTH / API NOT CONNECTED'}
          </span>
        </div>

        {overview?.verifiedStats ? (
          <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="rounded-lg bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">SUBSCRIBERS</div>
              <div className="text-emerald-300">{overview.verifiedStats.subscribers ?? 'Hidden'}</div>
            </div>
            <div className="rounded-lg bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">TOTAL VIEWS</div>
              <div className="text-cyan-300">{overview.verifiedStats.totalViews ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg bg-zinc-950 p-2">
              <div className="text-[10px] text-zinc-500">VIDEOS</div>
              <div className="text-zinc-200">{overview.verifiedStats.videoCount ?? 'N/A'}</div>
            </div>
          </div>
        ) : (
          <div className="mt-1.5 text-[11px] text-zinc-400">
            {overview?.unavailableMetricsNotice ??
              'Add YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID, and Google OAuth credentials to display verified subscriber, view, and retention metrics.'}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-950/20 p-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {tab === 'channel' && (
        <div className="space-y-3">
          {/* 1-Click Automation: Prepare My Next YouTube Video */}
          <div className="space-y-2 rounded-xl border border-cyan-500/30 bg-cyan-950/15 p-3">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-cyan-300">
              <Wand2 className="h-3.5 w-3.5" />
              AUTOMATION: &ldquo;NOVA, PREPARE MY NEXT YOUTUBE VIDEO&rdquo;
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={prepTheme}
                onChange={(e) => setPrepTheme(e.target.value)}
                placeholder="Optional psychology theme (e.g. Overthinking, Dopamine Detox, Dark Psychology)..."
                className="min-w-[200px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => void handlePrepareNextVideo()}
                disabled={preparingNext}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {preparingNext ? 'Researching & Scripting...' : 'Prepare Next Video Package'}
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAddIdea}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-black/50 p-3"
          >
            <input
              value={ideaTitle}
              onChange={(e) => setIdeaTitle(e.target.value)}
              placeholder="Add custom Astitva video idea..."
              className="min-w-[200px] flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />
            <label className="flex items-center gap-1.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={generateOutline}
                onChange={(e) => setGenerateOutline(e.target.checked)}
              />
              AI Outline
            </label>
            <button
              type="submit"
              disabled={savingIdea}
              className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              <Plus className="h-3.5 w-3.5" />
              {savingIdea ? 'Drafting...' : 'Add Draft'}
            </button>
          </form>

          <div className="space-y-2.5">
            {channelItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                No drafts in Astitva&apos;s pipeline yet. Click &ldquo;Prepare Next Video Package&rdquo;
                above to generate your next script, title, thumbnail concept, and publishing plan.
              </div>
            ) : (
              channelItems.map((item) => (
                <div
                  key={item.id}
                  className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                      <Film className="h-4 w-4 text-red-400" />
                      {item.title}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          void handleUpdateStatus(
                            item.id,
                            e.target.value as YouTubeChannelItem['status']
                          )
                        }
                        className="rounded border border-zinc-700 bg-black px-2 py-1 font-mono text-[10px] text-cyan-300"
                      >
                        <option value="idea">Idea</option>
                        <option value="scripting">Scripting (Draft)</option>
                        <option value="filming">Filming</option>
                        <option value="editing">Editing</option>
                        <option value="scheduled">Scheduled (Approved)</option>
                        <option value="published">Published</option>
                      </select>
                      <button
                        onClick={() => void handleDeleteChannel(item.id)}
                        className="rounded p-1 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {item.scriptOutline && (
                    <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-800/80 bg-black/50 p-2.5 text-[11px] text-zinc-300">
                      {item.scriptOutline}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'comments' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/15 px-3 py-2 text-[11px] text-amber-200">
            Approval Gate Active: NOVA categorizes comments and drafts reply suggestions, but NEVER
            publishes replies without your explicit approval.
          </div>
          <form onSubmit={handleCommentTriage} className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
            <textarea
              rows={4}
              value={commentsInput}
              onChange={(e) => setCommentsInput(e.target.value)}
              placeholder="Paste viewer comments from Astitva videos to categorize questions and draft replies..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={triaging}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              {triaging ? 'Analyzing Comments...' : 'Categorize & Draft Replies'}
            </button>
          </form>
          {triageResult && (
            <div className="whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs text-zinc-200">
              {triageResult}
            </div>
          )}
        </div>
      )}

      {tab === 'study' && (
        <div className="space-y-3">
          <form
            onSubmit={handleAnalyzeVideo}
            className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3"
          >
            <input
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="Paste any YouTube URL or 11-char video ID to research..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Optional question or focus area..."
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={analyzing}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {analyzing ? 'Extracting & Summarizing...' : 'Summarize Video'}
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {videoNotes.map((v) => (
              <div
                key={v.id}
                className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5"
              >
                <a
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-xs font-semibold text-cyan-300 hover:underline"
                >
                  <Youtube className="h-4 w-4 text-red-400" />
                  {v.title}
                </a>
                <div className="text-xs text-zinc-200">{v.summary}</div>
                {v.timestamps.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {v.timestamps.map((t, i) => (
                      <span
                        key={i}
                        className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {v.studyNotes && (
                  <div className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-black/50 p-2.5 text-[11px] text-zinc-300">
                    {v.studyNotes}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
