'use client';

import React, { useEffect, useRef } from 'react';
import { Bot, Trash2, User, Volume2, Wrench } from 'lucide-react';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';

export function ChatPanel({
  onQuickPrompt,
}: {
  onQuickPrompt: (text: string) => Promise<void>;
}) {
  const messages = useNovaStore((s) => s.messages);
  const setMessages = useNovaStore((s) => s.setMessages);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleClear = async () => {
    await fetch('/api/ai/chat', { method: 'DELETE' });
    setMessages([]);
  };

  const quickPrompts = [
    'Chrome khol do aur Google pe AI news search karo',
    'Laptop ki battery, CPU aur RAM check karo',
    'Desktop pe kaunsi files hain dikhao',
    'Mera VS Code khol do',
  ];

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            CONVERSATIONAL INTELLIGENCE
          </h2>
          <p className="text-xs text-zinc-400">
            Multi-agent Gemini orchestration with persistent memory &amp; voice synthesis
          </p>
        </div>
        <button
          onClick={handleClear}
          className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      {messages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <div className="rounded-full border border-cyan-500/30 bg-cyan-500/10 p-4 text-cyan-300">
            <Bot className="h-7 w-7" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Speak or type a command for NOVA Core
            </h3>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              Speak naturally in Hindi, Hinglish, or English to open apps, adjust volume, control
              media, manage files, browse the web, and automate your Windows laptop.
            </p>
          </div>
          <div className="grid max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
            {quickPrompts.map((p) => (
              <button
                key={p}
                onClick={() => void onQuickPrompt(p)}
                className="rounded-lg border border-zinc-800 bg-black/60 px-3 py-2 text-left text-xs text-zinc-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
              >
                &ldquo;{p}&rdquo;
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl border p-3 ${
                m.role === 'user'
                  ? 'ml-6 border-emerald-500/25 bg-emerald-950/15'
                  : 'mr-6 border-cyan-500/25 bg-zinc-950/90'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  {m.role === 'user' ? (
                    <User className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Bot className="h-3.5 w-3.5 text-cyan-400" />
                  )}
                  <span className="font-mono font-semibold text-zinc-200">
                    {m.role === 'user' ? 'YOU' : `NEEL // ${m.agent ?? 'NOVA'}`}
                  </span>
                </div>
                {m.role === 'assistant' && (
                  <button
                    onClick={() => void voiceEngine.speak(m.content)}
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-cyan-300 hover:bg-cyan-500/15"
                    title="Speak response"
                  >
                    <Volume2 className="h-3 w-3" /> Speak
                  </button>
                )}
              </div>

              <div className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
                {m.content}
              </div>

              {m.toolActions && m.toolActions.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-zinc-800/80 pt-2">
                  {m.toolActions.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 font-mono text-[10px] text-zinc-400"
                    >
                      <Wrench className="h-3 w-3 text-emerald-400" />
                      <span className="text-cyan-300">{t.tool}</span>
                      <span>→ {t.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}
    </div>
  );
}
