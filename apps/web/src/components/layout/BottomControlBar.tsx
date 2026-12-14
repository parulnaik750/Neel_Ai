'use client';

import React, { useState } from 'react';
import {
  Hand,
  Mic,
  MicOff,
  OctagonAlert,
  Send,
  Settings2,
  Square,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';

interface BottomControlBarProps {
  onSendMessage: (text: string) => Promise<void>;
  isBusy: boolean;
  onStopTask: () => void;
}

export function BottomControlBar({
  onSendMessage,
  isBusy,
  onStopTask,
}: BottomControlBarProps) {
  const [input, setInput] = useState('');
  const isListening = useNovaStore((s) => s.isListening);
  const isSpeaking = useNovaStore((s) => s.isSpeaking);
  const voiceSettings = useNovaStore((s) => s.voiceSettings);
  const updateVoiceSettings = useNovaStore((s) => s.updateVoiceSettings);
  const setActiveModule = useNovaStore((s) => s.setActiveModule);
  const setEmergencyStopped = useNovaStore((s) => s.setEmergencyStopped);
  const emergencyStopped = useNovaStore((s) => s.emergencyStopped);
  const pushNotification = useNovaStore((s) => s.pushNotification);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    setInput('');
    if (emergencyStopped) setEmergencyStopped(false);
    await onSendMessage(trimmed);
  };

  const toggleMic = () => {
    if (isListening) {
      updateVoiceSettings({ autoListen: false });
      voiceEngine.stopListening();
      return;
    }
    if (emergencyStopped) setEmergencyStopped(false);
    updateVoiceSettings({ autoListen: true });
    const res = voiceEngine.startListening((spokenText) => {
      void onSendMessage(spokenText);
    });
    if (!res.supported && res.error) {
      pushNotification({
        title: 'Microphone Unavailable',
        message: res.error,
        severity: 'warning',
      });
    }
  };

  const handleInterrupt = () => {
    voiceEngine.stopSpeaking();
    pushNotification({
      title: 'Interrupted',
      message: 'NOVA speech paused at your command.',
      severity: 'info',
    });
  };

  const handleEmergencyStop = () => {
    setEmergencyStopped(true);
    voiceEngine.stopSpeaking();
    voiceEngine.stopListening();
    onStopTask();
    useNovaStore.getState().setAvatarState('idle');
    useNovaStore.getState().setCurrentTaskLabel('EMERGENCY STOP ENGAGED');
    pushNotification({
      title: 'Emergency Stop Activated',
      message: 'All active speech, voice capture, and queued tasks halted.',
      severity: 'error',
    });
  };

  return (
    <footer className="nova-panel rounded-xl px-3 py-2.5">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        {/* Mic Button */}
        <button
          type="button"
          onClick={toggleMic}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-all ${
            isListening
              ? 'animate-pulse border-emerald-400 bg-emerald-500/25 text-emerald-300 shadow-[0_0_16px_rgba(0,255,157,0.35)]'
              : 'border-cyan-500/30 bg-zinc-900 text-cyan-300 hover:border-cyan-400 hover:bg-cyan-500/15'
          }`}
          title={isListening ? 'Stop Microphone' : 'Talk to NOVA (Voice Input)'}
        >
          {isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>

        {/* Text Input */}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            isListening
              ? 'Listening... speak naturally in Hindi or English...'
              : 'Speak or type a laptop command (e.g., "Chrome khol do", "Awaz tez karo", "Desktop files dikhao")...'
          }
          className="h-10 min-w-[180px] flex-1 rounded-lg border border-zinc-800 bg-black/75 px-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition-colors focus:border-cyan-400/60"
        />

        {/* Send Button */}
        <button
          type="submit"
          disabled={!input.trim() || isBusy}
          className="flex h-10 items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-4 text-xs font-semibold text-cyan-200 transition-all hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Send</span>
        </button>

        {/* Controls cluster */}
        <div className="flex items-center gap-1.5">
          {/* Language Quick Toggle (HI / EN) */}
          <button
            type="button"
            onClick={() => {
              const nextLang = voiceSettings.language === 'hi-IN' ? 'en-US' : 'hi-IN';
              updateVoiceSettings({ language: nextLang });
              if (useNovaStore.getState().isListening) {
                voiceEngine.stopListening();
                setTimeout(() => {
                  voiceEngine.startListening((spokenText) => {
                    void onSendMessage(spokenText);
                  });
                }, 150);
              }
            }}
            title="Switch Voice Language (Hindi / English)"
            className="flex h-10 items-center rounded-lg border border-cyan-500/35 bg-zinc-900/90 px-2.5 font-mono text-[11px] font-semibold text-cyan-300 hover:border-cyan-400"
          >
            {voiceSettings.language === 'hi-IN' ? 'HI' : 'EN'}
          </button>

          {/* Hands-Free Auto-Listen Toggle */}
          <button
            type="button"
            onClick={() => {
              const next = !voiceSettings.autoListen;
              updateVoiceSettings({ autoListen: next });
              if (next) {
                if (emergencyStopped) setEmergencyStopped(false);
                voiceEngine.startListening((spokenText) => {
                  void onSendMessage(spokenText);
                });
              } else {
                voiceEngine.stopListening();
              }
            }}
            title="Always-On Mic: automatically keep listening whenever you speak"
            className={`flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs ${
              voiceSettings.autoListen
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-cyan-500/40'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${voiceSettings.autoListen ? 'animate-pulse bg-emerald-400' : 'bg-zinc-600'}`} />
            <span className="hidden lg:inline">Always-On</span>
          </button>

          {/* Interrupt NOVA */}
          <button
            type="button"
            onClick={handleInterrupt}
            disabled={!isSpeaking}
            title="Interrupt NOVA Speaking"
            className="flex h-10 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs text-zinc-300 hover:border-amber-400/50 hover:text-amber-300 disabled:opacity-35"
          >
            <Hand className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Interrupt</span>
          </button>

          {/* Mute / Unmute */}
          <button
            type="button"
            onClick={() => {
              const nextMuted = !voiceSettings.muted;
              if (nextMuted) voiceEngine.stopSpeaking();
              updateVoiceSettings({ muted: nextMuted });
            }}
            title={voiceSettings.muted ? 'Unmute NOVA' : 'Mute NOVA'}
            className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
              voiceSettings.muted
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-cyan-500/40'
            }`}
          >
            {voiceSettings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {/* Voice Settings Shortcut */}
          <button
            type="button"
            onClick={() => setActiveModule('voice')}
            title="Voice Settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-300"
          >
            <Settings2 className="h-4 w-4" />
          </button>

          {/* Avatar Settings Shortcut */}
          <button
            type="button"
            onClick={() => setActiveModule('settings')}
            title="Avatar & System Settings"
            className="hidden h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-300 sm:flex"
          >
            <UserCheck className="h-4 w-4" />
          </button>

          {/* Stop Current Task */}
          <button
            type="button"
            onClick={onStopTask}
            disabled={!isBusy}
            title="Stop Current Task"
            className="flex h-10 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/90 px-2.5 text-xs text-zinc-300 hover:border-orange-400/50 hover:text-orange-300 disabled:opacity-35"
          >
            <Square className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Stop Task</span>
          </button>

          {/* Global Emergency Stop */}
          <button
            type="button"
            onClick={handleEmergencyStop}
            title="Emergency Stop"
            className="flex h-10 items-center gap-1 rounded-lg border border-red-500/50 bg-red-600/20 px-2.5 text-xs font-semibold text-red-300 transition-all hover:bg-red-600/35"
          >
            <OctagonAlert className="h-4 w-4" />
            <span className="hidden md:inline">E-STOP</span>
          </button>
        </div>
      </form>
    </footer>
  );
}
