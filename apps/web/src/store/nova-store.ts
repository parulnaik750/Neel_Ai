'use client';

import { create } from 'zustand';
import type {
  AIProviderId,
  ActivityLogItem,
  AvatarExpression,
  AvatarGesture,
  AvatarSettings,
  AvatarState,
  ChatMessage,
  ConnectedAppStatus,
  NotificationItem,
  NovaModuleId,
  PendingConfirmation,
  VoiceSettings,
} from '@nova/shared';

interface NovaStoreState {
  activeModule: NovaModuleId;
  setActiveModule: (m: NovaModuleId) => void;

  // Avatar live animation state
  avatarState: AvatarState;
  setAvatarState: (s: AvatarState) => void;
  avatarGesture: AvatarGesture;
  setAvatarGesture: (g: AvatarGesture) => void;
  avatarExpression: AvatarExpression;
  setAvatarExpression: (e: AvatarExpression) => void;
  mouthOpenness: number; // 0..1 driven by Web Audio AnalyserNode
  setMouthOpenness: (v: number) => void;
  audioEnergy: number; // 0..1 spectral energy for gesture cadence
  setAudioEnergy: (v: number) => void;

  // Voice & Speech state
  isListening: boolean;
  setIsListening: (v: boolean) => void;
  isSpeaking: boolean;
  setIsSpeaking: (v: boolean) => void;
  liveTranscript: string;
  setLiveTranscript: (t: string) => void;
  emergencyStopped: boolean;
  setEmergencyStopped: (v: boolean) => void;

  // Settings
  aiProvider: AIProviderId;
  setAiProvider: (p: AIProviderId) => void;
  voiceSettings: VoiceSettings;
  updateVoiceSettings: (patch: Partial<VoiceSettings>) => void;
  avatarSettings: AvatarSettings;
  updateAvatarSettings: (patch: Partial<AvatarSettings>) => void;
  desktopAgentUrl: string;
  setDesktopAgentUrl: (url: string) => void;

  // Live Conversation & Activity
  messages: ChatMessage[];
  setMessages: (msgs: ChatMessage[]) => void;
  addMessage: (msg: ChatMessage) => void;
  currentTaskLabel: string;
  setCurrentTaskLabel: (label: string) => void;
  activityLogs: ActivityLogItem[];
  setActivityLogs: (logs: ActivityLogItem[]) => void;
  notifications: NotificationItem[];
  pushNotification: (n: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => void;
  markNotificationsRead: () => void;
  connectedApps: ConnectedAppStatus[];
  setConnectedApps: (apps: ConnectedAppStatus[]) => void;
  pendingConfirmations: PendingConfirmation[];
  addPendingConfirmation: (c: PendingConfirmation) => void;
  removePendingConfirmation: (id: string) => void;

  // Mobile drawers
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean) => void;
  mobileActivityOpen: boolean;
  setMobileActivityOpen: (v: boolean) => void;
}

export const useNovaStore = create<NovaStoreState>((set) => ({
  activeModule: 'dashboard',
  setActiveModule: (activeModule) => set({ activeModule, mobileNavOpen: false }),

  avatarState: 'idle',
  setAvatarState: (avatarState) => set({ avatarState }),
  avatarGesture: 'neutral',
  setAvatarGesture: (avatarGesture) => set({ avatarGesture }),
  avatarExpression: 'friendly',
  setAvatarExpression: (avatarExpression) => set({ avatarExpression }),
  mouthOpenness: 0,
  setMouthOpenness: (mouthOpenness) => set({ mouthOpenness }),
  audioEnergy: 0,
  setAudioEnergy: (audioEnergy) => set({ audioEnergy }),

  isListening: false,
  setIsListening: (isListening) => set({ isListening }),
  isSpeaking: false,
  setIsSpeaking: (isSpeaking) => set({ isSpeaking }),
  liveTranscript: '',
  setLiveTranscript: (liveTranscript) => set({ liveTranscript }),
  emergencyStopped: false,
  setEmergencyStopped: (emergencyStopped) => set({ emergencyStopped }),

  aiProvider: 'gemini',
  setAiProvider: (aiProvider) => set({ aiProvider }),
  voiceSettings: {
    provider: 'elevenlabs',
    voiceId: '',
    language: 'hi-IN',
    accent: 'Indian Hindi / English',
    speed: 1.0,
    volume: 0.9,
    personality: 'friendly',
    muted: false,
    autoListen: true,
  },
  updateVoiceSettings: (patch) =>
    set((s) => ({ voiceSettings: { ...s.voiceSettings, ...patch } })),
  avatarSettings: {
    quality: 'high',
    reducedMotion: false,
    showHands: true,
    cameraPreset: 'portrait',
    skinTone: '#d49e7a',
    suitColor: '#121822',
  },
  updateAvatarSettings: (patch) =>
    set((s) => ({ avatarSettings: { ...s.avatarSettings, ...patch } })),
  desktopAgentUrl: 'http://127.0.0.1:8765',
  setDesktopAgentUrl: (desktopAgentUrl) => set({ desktopAgentUrl }),

  messages: [],
  setMessages: (messages) => set({ messages }),
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  currentTaskLabel: 'Standby — Ready for voice or text command',
  setCurrentTaskLabel: (currentTaskLabel) => set({ currentTaskLabel }),
  activityLogs: [],
  setActivityLogs: (activityLogs) => set({ activityLogs }),
  notifications: [
    {
      id: 'welcome-1',
      title: 'NOVA Online',
      message: 'Neel AI Command Center initialized. Voice & Gemini engines ready.',
      severity: 'info',
      read: false,
      createdAt: new Date().toISOString(),
    },
  ],
  pushNotification: (n) =>
    set((s) => ({
      notifications: [
        {
          id: crypto.randomUUID(),
          ...n,
          read: false,
          createdAt: new Date().toISOString(),
        },
        ...s.notifications,
      ].slice(0, 25),
    })),
  markNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),
  connectedApps: [],
  setConnectedApps: (connectedApps) => set({ connectedApps }),
  pendingConfirmations: [],
  addPendingConfirmation: (c) =>
    set((s) => ({ pendingConfirmations: [...s.pendingConfirmations, c] })),
  removePendingConfirmation: (id) =>
    set((s) => ({
      pendingConfirmations: s.pendingConfirmations.filter((p) => p.id !== id),
    })),

  mobileNavOpen: false,
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  mobileActivityOpen: false,
  setMobileActivityOpen: (mobileActivityOpen) => set({ mobileActivityOpen }),
}));
