'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Activity, Menu, Sparkles } from 'lucide-react';
import type { ChatMessage, ConnectedAppStatus, PendingConfirmation } from '@nova/shared';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';
import { LeftSidebar } from './layout/LeftSidebar';
import { RightSidebar } from './layout/RightSidebar';
import { BottomControlBar } from './layout/BottomControlBar';
import { ChatPanel } from './modules/ChatPanel';
import { RemindersPanel, TasksPanel } from './modules/TasksRemindersPanel';
import { CalendarMeetingsPanel } from './modules/CalendarMeetingsPanel';
import { StocksPanel } from './modules/StocksPanel';
import { YouTubePanel } from './modules/YouTubePanel';
import { InstagramPanel } from './modules/InstagramPanel';
import { VideoStudioPanel } from './modules/VideoStudioPanel';
import { MorningBriefingPanel } from './modules/MorningBriefingPanel';
import { MemoryPanel } from './modules/MemoryPanel';
import { CodingPanel, StudyPanel } from './modules/CodingStudyPanel';
import {
  ConnectedAppsPanel,
  DesktopActionPanel,
  EmailManagerPanel,
  SettingsAndVoicePanel,
} from './modules/DesktopIntegrationsSettingsPanel';

const AvatarViewport = dynamic(
  () => import('./avatar/AvatarViewport').then((m) => m.AvatarViewport),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center rounded-xl border border-cyan-500/20 bg-black font-mono text-xs text-cyan-300">
        INITIALIZING NEEL 3D ENGINE...
      </div>
    ),
  }
);

export function NovaCommandCenter() {
  const activeModule = useNovaStore((s) => s.activeModule);
  const setActiveModule = useNovaStore((s) => s.setActiveModule);
  const setMessages = useNovaStore((s) => s.setMessages);
  const addMessage = useNovaStore((s) => s.addMessage);
  const setConnectedApps = useNovaStore((s) => s.setConnectedApps);
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const voiceSettings = useNovaStore((s) => s.voiceSettings);
  const desktopAgentUrl = useNovaStore((s) => s.desktopAgentUrl);
  const messages = useNovaStore((s) => s.messages);
  const setMobileNavOpen = useNovaStore((s) => s.setMobileNavOpen);
  const setMobileActivityOpen = useNovaStore((s) => s.setMobileActivityOpen);

  const [isBusy, setIsBusy] = useState(false);
  const requestAbortRef = useRef<AbortController | null>(null);
  const isBusyRef = useRef(false);
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {});

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const moduleParam = params.get('module');
      const oauthOk = params.get('oauth');
      const oauthErr = params.get('oauth_error');
      if (moduleParam === 'apps') {
        setActiveModule('apps');
      }
      if (oauthOk) {
        useNovaStore.getState().pushNotification({
          title: 'OAuth Connected',
          message:
            oauthOk === 'google_connected'
              ? 'Google OAuth (YouTube, Gmail, Calendar) verified and connected.'
              : 'Meta Instagram OAuth verified and connected.',
          severity: 'success',
        });
      }
      if (oauthErr) {
        useNovaStore.getState().pushNotification({
          title: 'OAuth Connection Error',
          message: oauthErr,
          severity: 'error',
        });
      }
      if (moduleParam || oauthOk || oauthErr) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    const boot = async () => {
      try {
        const [chatRes, intRes] = await Promise.all([
          fetch('/api/ai/chat', { cache: 'no-store' }),
          fetch(`/api/integrations?desktopUrl=${encodeURIComponent(desktopAgentUrl)}`, {
            cache: 'no-store',
          }),
        ]);
        if (chatRes.ok) {
          const data = (await chatRes.json()) as { messages?: ChatMessage[] };
          if (data.messages) setMessages(data.messages);
        }
        if (intRes.ok) {
          const data = (await intRes.json()) as { integrations?: ConnectedAppStatus[] };
          if (data.integrations) setConnectedApps(data.integrations);
        }
      } catch {
        // non-fatal startup error
      }
    };
    void boot();
  }, [desktopAgentUrl, setActiveModule, setConnectedApps, setMessages]);

  const stopActiveTask = () => {
    if (requestAbortRef.current) {
      requestAbortRef.current.abort();
      requestAbortRef.current = null;
    }
    setIsBusy(false);
    useNovaStore.getState().setAvatarState('idle');
    useNovaStore.getState().setCurrentTaskLabel('Task cancelled by user');
  };

  const handleSendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusyRef.current) return;
    isBusyRef.current = true;
    const store = useNovaStore.getState();
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    addMessage(userMsg);
    setIsBusy(true);
    store.setAvatarState('thinking');
    store.setAvatarGesture('thinking');
    store.setCurrentTaskLabel(`Processing: "${trimmed.slice(0, 45)}..."`);

    const controller = new AbortController();
    requestAbortRef.current = controller;

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          provider: aiProvider,
          language: voiceSettings.language,
          personality: voiceSettings.personality,
          desktopAgentUrl,
        }),
        signal: controller.signal,
      });

      const data = (await res.json()) as {
        assistantMessage?: ChatMessage;
        pendingConfirmations?: PendingConfirmation[];
        suggestedModule?: string;
        error?: string;
      };

      if (!res.ok || !data.assistantMessage) {
        throw new Error(data.error ?? 'NOVA Orchestrator returned an error.');
      }

      addMessage(data.assistantMessage);
      store.setAvatarGesture(data.assistantMessage.gesture ?? 'explaining');
      store.setAvatarExpression(data.assistantMessage.expression ?? 'friendly');
      store.setCurrentTaskLabel(
        `${data.assistantMessage.agent ?? 'NOVA'} completed response`
      );

      for (const conf of data.pendingConfirmations ?? []) {
        store.addPendingConfirmation(conf);
      }

      // Release busy lock immediately so UI never stalls while audio plays
      isBusyRef.current = false;
      setIsBusy(false);
      requestAbortRef.current = null;

      // Speak naturally via ElevenLabs (voiceEngine pauses & resumes always-on mic automatically)
      void voiceEngine.speak(data.assistantMessage.content);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const errText = err instanceof Error ? err.message : 'Request failed';
      addMessage({
        id: crypto.randomUUID(),
        role: 'assistant',
        content: `System notice: ${errText}`,
        agent: 'Orchestrator',
        createdAt: new Date().toISOString(),
      });
      store.setAvatarState('idle');
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
      requestAbortRef.current = null;
    }
  };

  useEffect(() => {
    sendRef.current = handleSendMessage;
  });

  useEffect(() => {
    voiceEngine.setTranscriptHandler((spokenText) => {
      void sendRef.current(spokenText);
    });

    const tryAutoStartMic = () => {
      const st = useNovaStore.getState();
      if (!st.voiceSettings.autoListen || st.emergencyStopped || st.isListening || st.isSpeaking) {
        return;
      }
      voiceEngine.startListening((spokenText) => {
        void sendRef.current(spokenText);
      });
    };

    // Attempt immediate always-on mic start; also bind one-time interaction unlock for browser autoplay/mic rules
    const initialAttempt = setTimeout(tryAutoStartMic, 350);
    const unlockOnce = () => {
      voiceEngine.unlockAudio();
      tryAutoStartMic();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    return () => {
      clearTimeout(initialAttempt);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const renderSecondaryModule = () => {
    switch (activeModule) {
      case 'chat':
        return <ChatPanel onQuickPrompt={handleSendMessage} />;
      case 'tasks':
        return <TasksPanel />;
      case 'reminders':
        return <RemindersPanel />;
      case 'calendar':
        return <CalendarMeetingsPanel />;
      case 'stocks':
        return <StocksPanel />;
      case 'youtube':
        return <YouTubePanel />;
      case 'instagram':
        return <InstagramPanel />;
      case 'video-studio':
        return <VideoStudioPanel />;
      case 'briefing':
        return <MorningBriefingPanel />;
      case 'memory':
        return <MemoryPanel />;
      case 'coding':
        return <CodingPanel />;
      case 'study':
        return <StudyPanel />;
      case 'files':
        return <DesktopActionPanel mode="files" />;
      case 'browser':
        return <DesktopActionPanel mode="browser" />;
      case 'email':
        return <EmailManagerPanel />;
      case 'apps':
        return <ConnectedAppsPanel />;
      case 'voice':
      case 'settings':
        return <SettingsAndVoicePanel section={activeModule} />;
      default:
        return null;
    }
  };

  const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="nova-grid-bg flex h-screen w-screen flex-col gap-2.5 overflow-hidden bg-[#050505] p-2.5 sm:p-3">
      {/* Mobile / Tablet Top Header */}
      <header className="nova-panel flex items-center justify-between rounded-xl px-3 py-2 lg:hidden">
        <button
          onClick={() => setMobileNavOpen(true)}
          className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-cyan-300"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="font-mono text-xs font-bold tracking-[0.25em] text-cyan-300">
          NOVA // CORE
        </div>
        <button
          onClick={() => setMobileActivityOpen(true)}
          className="rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-emerald-300"
          aria-label="Open telemetry"
        >
          <Activity className="h-4 w-4" />
        </button>
      </header>

      {/* Main 3-Column Command Center */}
      <div className="flex min-h-0 flex-1 gap-2.5">
        <LeftSidebar />

        {/* CENTER STAGE */}
        <main className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-hidden">
          {activeModule === 'dashboard' ? (
            <>
              {/* Hero Video-Call Avatar Viewport */}
              <div className="min-h-[300px] flex-[3]">
                <AvatarViewport />
              </div>

              {/* Live Spoken Subtitles & Quick Actions Strip */}
              <div className="nova-panel flex flex-[1.25] flex-col justify-between gap-2 overflow-y-auto rounded-xl p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                    NOVA VOICE CORE STREAM
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['Chrome khol do', 'Open Chrome'],
                        ['VS Code khol do', 'Open VS Code'],
                        ['Laptop ki battery aur RAM check karo', 'System Stats'],
                        ['Desktop pe kaunsi files hain dikhao', 'Desktop Files'],
                        ['Ek screenshot le lo', 'Screenshot'],
                      ] as const
                    ).map(([prompt, label]) => (
                      <button
                        key={label}
                        onClick={() => void handleSendMessage(prompt)}
                        disabled={isBusy}
                        className="rounded-md border border-zinc-800 bg-black/60 px-2 py-1 text-[11px] text-zinc-300 hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-zinc-800/80 bg-black/55 p-2.5 text-xs leading-relaxed text-zinc-200">
                  {isBusy ? (
                    <span className="font-mono text-cyan-300">
                      NOVA Core is processing your voice command...
                    </span>
                  ) : latestAssistant ? (
                    latestAssistant.content
                  ) : (
                    'नमस्ते! मैं NOVA हूँ — आपका वॉइस लैपटॉप असिस्टेंट। बस बोलिए, मैं आपके लैपटॉप के ऐप्स, वॉल्यूम, मीडिया, फाइल्स और ब्राउज़र कंट्रोल कर सकता हूँ।'
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12">
              {/* Compact Persistent Blurry Core Call Feed */}
              <div className="h-56 lg:col-span-4 lg:h-full">
                <AvatarViewport />
              </div>
              {/* Active Module Workspace */}
              <div className="nova-panel min-h-0 overflow-hidden rounded-xl p-4 lg:col-span-8">
                {renderSecondaryModule()}
              </div>
            </div>
          )}
        </main>

        <RightSidebar />
      </div>

      {/* Bottom Control Bar */}
      <BottomControlBar
        onSendMessage={handleSendMessage}
        isBusy={isBusy}
        onStopTask={stopActiveTask}
      />
    </div>
  );
}
