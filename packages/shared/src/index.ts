export type NovaModuleId =
  | 'dashboard'
  | 'chat'
  | 'voice'
  | 'files'
  | 'browser'
  | 'email'
  | 'youtube'
  | 'instagram'
  | 'video-studio'
  | 'calendar'
  | 'tasks'
  | 'reminders'
  | 'stocks'
  | 'briefing'
  | 'coding'
  | 'study'
  | 'memory'
  | 'apps'
  | 'settings';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'acting';
export type AvatarGesture = 'neutral' | 'greeting' | 'explaining' | 'thinking' | 'confirming';
export type AvatarExpression = 'calm' | 'friendly' | 'focused' | 'confident' | 'empathetic';

export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter';

export interface VoiceSettings {
  provider: 'elevenlabs' | 'browser';
  voiceId: string;
  language: 'en-US' | 'hi-IN';
  accent: string;
  speed: number; // 0.7 to 1.4
  volume: number; // 0 to 1
  personality: 'professional' | 'friendly' | 'concise' | 'mentor';
  muted: boolean;
  autoListen: boolean;
}

export interface AvatarSettings {
  quality: 'high' | 'balanced' | 'low';
  reducedMotion: boolean;
  showHands: boolean;
  cameraPreset: 'portrait' | 'desk' | 'closeup';
  skinTone: string;
  suitColor: string;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  remindAt: string;
  category: 'general' | 'meeting' | 'task' | 'health' | 'finance';
  completed: boolean;
  notified: boolean;
  createdAt: string;
}

export interface MeetingNote {
  id: string;
  title: string;
  meetingDate: string;
  participants: string[];
  rawNotes: string;
  summary: string;
  actionItems: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MemoryItem {
  id: string;
  category: 'preference' | 'project' | 'workflow' | 'learning' | 'fact';
  key: string;
  content: string;
  importance: 'low' | 'medium' | 'high';
  createdAt: string;
  updatedAt: string;
}

export interface YouTubeChannelItem {
  id: string;
  title: string;
  status: 'idea' | 'scripting' | 'filming' | 'editing' | 'scheduled' | 'published';
  targetDate?: string | null;
  scriptOutline: string;
  tags: string[];
  viewsTarget?: number;
  createdAt: string;
}

export interface YouTubeVideoNote {
  id: string;
  videoId: string;
  title: string;
  url: string;
  summary: string;
  timestamps: string[];
  studyNotes: string;
  createdAt: string;
}

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  currency: string;
  marketState: string;
  dayHigh?: number;
  dayLow?: number;
  volume?: number;
  history: Array<{ date: string; close: number }>;
  source: 'yahoo' | 'alphavantage' | 'unavailable';
}

export interface ActivityLogItem {
  id: string;
  agent: string;
  action: string;
  status: 'running' | 'success' | 'warning' | 'error' | 'blocked';
  detail?: string;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
}

export interface ConnectedAppStatus {
  id: string;
  name: string;
  category: 'ai' | 'voice' | 'desktop' | 'google' | 'finance' | 'storage';
  connected: boolean;
  configured: boolean;
  statusLabel: string;
  permissions: string[];
  setupHint: string;
  lastCheckedAt: string;
  accountLabel?: string;
  redirectUri?: string;
  oauthSupported?: boolean;
  errorMessage?: string;
}

export type OAuthProviderId = 'google' | 'instagram';

export interface OAuthConnectionPublic {
  provider: OAuthProviderId;
  connected: boolean;
  accountLabel: string | null;
  accountId: string | null;
  scopes: string[];
  expiresAt: string | null;
  updatedAt: string;
}

export interface EmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  unread: boolean;
  category?: 'primary' | 'important' | 'work' | 'creator' | 'updates';
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agent?: string;
  gesture?: AvatarGesture;
  expression?: AvatarExpression;
  toolActions?: Array<{
    tool: string;
    status: 'completed' | 'needs_approval' | 'failed';
    summary: string;
  }>;
  createdAt: string;
}

export interface PendingConfirmation {
  id: string;
  actionType: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface InstagramSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface InstagramReelItem {
  id: string;
  topic: string;
  hook: string;
  script: string;
  voiceoverScript: string;
  subtitles: InstagramSubtitleCue[];
  visualDirections: string;
  musicSuggestion: string;
  caption: string;
  hashtags: string[];
  coverConcept: string;
  status:
    | 'draft'
    | 'ready_for_approval'
    | 'approved'
    | 'scheduled'
    | 'published'
    | 'manual_required';
  scheduledFor?: string | null;
  publishedAt?: string | null;
  publishNote?: string | null;
  createdAt: string;
}

export interface VideoStoryboardScene {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  narration: string;
  overlayText: string;
  visualQuery: string;
  motionStyle: 'zoom-in' | 'pan-up' | 'pulse' | 'split';
  accentColor: string;
  assetType: 'image' | 'video' | 'procedural';
  assetUrl?: string | null;
  localAssetPath?: string | null;
  assetSource?: string | null;
  assetLicense?: string | null;
  assetAttribution?: string | null;
}

export type VideoStageStatus =
  | 'draft'
  | 'script_ready'
  | 'storyboard_ready'
  | 'voiceover_ready'
  | 'visuals_ready'
  | 'subtitles_music_ready'
  | 'rendered'
  | 'approved'
  | 'published';

export interface VideoProject {
  id: string;
  brand: string;
  topic: string;
  language: 'en-US' | 'hi-IN';
  title: string;
  hook: string;
  script: string;
  voiceoverScript: string;
  caption: string;
  hashtags: string[];
  storyboard: VideoStoryboardScene[];
  voiceoverPublicUrl?: string | null;
  voiceoverDurationSec?: number | null;
  musicPublicUrl?: string | null;
  musicTrackName?: string | null;
  subtitles: InstagramSubtitleCue[];
  srtPublicUrl?: string | null;
  whisperEngine?: string | null;
  renderedVideoUrl?: string | null;
  renderedVideoDurationSec?: number | null;
  renderedWidth?: number | null;
  renderedHeight?: number | null;
  stage: VideoStageStatus;
  approved: boolean;
  youtubeVideoId?: string | null;
  instagramMediaId?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}
