'use client';

import React from 'react';
import { useNovaStore } from '@/store/nova-store';
import { NovaCoreOrb } from './NovaCoreOrb';

export function AvatarViewport() {
  const avatarState = useNovaStore((s) => s.avatarState);
  const mouthOpenness = useNovaStore((s) => s.mouthOpenness);
  const audioEnergy = useNovaStore((s) => s.audioEnergy);
  const avatarSettings = useNovaStore((s) => s.avatarSettings);
  const liveTranscript = useNovaStore((s) => s.liveTranscript);
  const isListening = useNovaStore((s) => s.isListening);
  const isSpeaking = useNovaStore((s) => s.isSpeaking);

  const statusBadge =
    avatarState === 'speaking'
      ? { label: 'SPEAKING • VOICE CORE ACTIVE', dot: 'bg-cyan-400', ring: 'border-cyan-500/50 text-cyan-300' }
      : avatarState === 'listening'
        ? { label: 'LISTENING • SPEAK COMMAND', dot: 'bg-emerald-400', ring: 'border-emerald-500/50 text-emerald-300' }
        : avatarState === 'thinking' || avatarState === 'acting'
          ? { label: 'EXECUTING • LAPTOP CORE', dot: 'bg-orange-400', ring: 'border-orange-500/50 text-orange-300' }
          : { label: 'ONLINE • VOICE READY', dot: 'bg-cyan-400/80', ring: 'border-zinc-700 text-zinc-300' };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-cyan-500/20 bg-[#050507]">
      {/* Subtle holographic HUD grid & blurred ambient aura */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(0,216,255,0.16), transparent 64%), linear-gradient(rgba(0,255,157,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(0,240,255,0.04) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 38px 38px, 38px 38px',
        }}
      />

      {/* Top HUD Overlay */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 rounded-full border border-cyan-500/30 bg-black/70 px-3 py-1 backdrop-blur-md">
          <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" />
          <span className="font-mono text-[11px] tracking-wider text-cyan-300">
            NOVA // VOICE LAPTOP CORE
          </span>
        </div>

        <div
          className={`flex items-center gap-2 rounded-full border bg-black/70 px-3 py-1 backdrop-blur-md ${statusBadge.ring}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${statusBadge.dot} ${
              isSpeaking || isListening ? 'animate-ping' : ''
            }`}
          />
          <span className="font-mono text-[10px] tracking-widest">{statusBadge.label}</span>
        </div>
      </div>

      {/* Blurry Glowing Concentric HUD Core Canvas */}
      <div className="h-full w-full">
        <NovaCoreOrb
          state={avatarState}
          mouthOpenness={mouthOpenness}
          audioEnergy={audioEnergy}
          settings={avatarSettings}
        />
      </div>

      {/* Bottom Live Speech / Audio Waveform Overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-col items-center gap-2">
        {liveTranscript && (
          <div className="max-w-xl rounded-lg border border-emerald-400/40 bg-black/80 px-4 py-1.5 text-center font-mono text-xs text-emerald-200 backdrop-blur-md">
            &ldquo;{liveTranscript}&rdquo;
          </div>
        )}

        {/* Voice cadence bar */}
        <div className="flex h-5 items-end gap-1 rounded-full border border-cyan-500/20 bg-black/75 px-3 py-1 backdrop-blur-md">
          {Array.from({ length: 16 }).map((_, i) => {
            const factor = Math.sin((i + 1) * 0.65) * 0.5 + 0.5;
            const heightPct = isSpeaking
              ? Math.max(20, Math.min(100, (mouthOpenness * 110 + audioEnergy * 40) * factor))
              : isListening
                ? 30 + factor * 45
                : 18 + factor * 12;
            return (
              <span
                key={i}
                className={`w-1 rounded-full transition-all duration-75 ${
                  isSpeaking
                    ? 'bg-cyan-400'
                    : isListening
                      ? 'bg-emerald-400'
                      : avatarState === 'thinking'
                        ? 'bg-orange-400/80'
                        : 'bg-cyan-500/40'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
