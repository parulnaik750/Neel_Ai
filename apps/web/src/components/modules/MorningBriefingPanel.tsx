'use client';

import React, { useState } from 'react';
import { RefreshCw, Sun, Volume2 } from 'lucide-react';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';

interface BriefingPayload {
  narrative: string;
  data: {
    generatedAt: string;
    openTasksCount: number;
    youtubePipelineCount: number;
    marketQuotes: Array<{
      symbol: string;
      price: number;
      currency: string;
      changePercent: number;
    }>;
  };
}

export function MorningBriefingPanel() {
  const [briefing, setBriefing] = useState<BriefingPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const language = useNovaStore((s) => s.voiceSettings.language);

  const generate = async (speakAfter = false) => {
    setLoading(true);
    try {
      const res = await fetch('/api/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchlist: ['NVDA', 'AAPL'], language }),
      });
      const data = (await res.json()) as BriefingPayload;
      setBriefing(data);
      if (speakAfter && data.narrative) {
        void voiceEngine.speak(data.narrative);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            DAILY MORNING BRIEFING
          </h2>
          <p className="text-xs text-zinc-400">
            Synthesizes open tasks, reminders, meetings, YouTube pipeline &amp; live market quotes
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => void generate(false)}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Generate Briefing
          </button>
          <button
            onClick={() => void generate(true)}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Brief Me Aloud
          </button>
        </div>
      </div>

      {!briefing ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-800 p-8 text-center">
          <Sun className="h-8 w-8 text-amber-400" />
          <div className="text-xs text-zinc-300">
            Click &ldquo;Brief Me Aloud&rdquo; to have Neel compile and speak your daily intelligence brief.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-800 bg-black/60 p-3">
              <div className="font-mono text-[10px] text-zinc-400">OPEN TASKS</div>
              <div className="mt-1 font-mono text-xl font-bold text-cyan-300">
                {briefing.data.openTasksCount}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-black/60 p-3">
              <div className="font-mono text-[10px] text-zinc-400">YOUTUBE PIPELINE</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-300">
                {briefing.data.youtubePipelineCount}
              </div>
            </div>
            <div className="col-span-2 rounded-xl border border-zinc-800 bg-black/60 p-3 sm:col-span-1">
              <div className="font-mono text-[10px] text-zinc-400">WATCHLIST</div>
              <div className="mt-1 space-y-0.5 font-mono text-xs">
                {briefing.data.marketQuotes.map((q) => (
                  <div key={q.symbol} className="flex justify-between">
                    <span className="text-zinc-300">{q.symbol}</span>
                    <span className={q.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                      {q.price} ({q.changePercent}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/25 bg-zinc-950/90 p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-cyan-300">
                EXECUTIVE SPOKEN BRIEFING
              </span>
              <button
                onClick={() => void voiceEngine.speak(briefing.narrative)}
                className="flex items-center gap-1 rounded bg-cyan-500/15 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/25"
              >
                <Volume2 className="h-3 w-3" /> Replay
              </button>
            </div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
              {briefing.narrative}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
