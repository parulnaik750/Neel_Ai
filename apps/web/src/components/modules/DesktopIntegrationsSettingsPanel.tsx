'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  Link2,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ConnectedAppStatus, EmailMessageSummary } from '@nova/shared';
import { useNovaStore } from '@/store/nova-store';
import { voiceEngine } from '@/lib/voice/voice-engine';

export function DesktopActionPanel({ mode }: { mode: 'files' | 'browser' }) {
  const desktopAgentUrl = useNovaStore((s) => s.desktopAgentUrl);
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const [target, setTarget] = useState(
    mode === 'browser' ? 'https://news.ycombinator.com' : 'C:\\Users'
  );
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Uploaded / Cloud document reader state (distinct from local Windows agent)
  const [docFilename, setDocFilename] = useState('');
  const [docContent, setDocContent] = useState('');
  const [docMode, setDocMode] = useState<'summarize' | 'study_notes' | 'extract_tables' | 'explain_code'>('summarize');
  const [docOutput, setDocOutput] = useState('');
  const [docLoading, setDocLoading] = useState(false);

  const runAction = async (action: string, params: Record<string, unknown>) => {
    setLoading(true);
    setError(null);
    setResult('');
    try {
      const res = await fetch('/api/desktop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, params, approved: true, desktopUrl: desktopAgentUrl }),
      });
      const data = (await res.json()) as { result?: unknown; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Desktop agent unavailable');
      setResult(JSON.stringify(data.result, null, 2));
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. Start apps/desktop-agent locally on Windows to enable live control.`
          : 'Desktop bridge failed'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocFilename(file.name);
    setError(null);
    try {
      const text = await file.text();
      setDocContent(text.slice(0, 80_000));
    } catch {
      setError('Could not read file text in browser. Use text/code/CSV/JSON/MD files here or local Desktop Agent for binary Office/PDF files.');
    }
  };

  const analyzeDocument = async () => {
    if (!docFilename.trim() || !docContent.trim()) return;
    setDocLoading(true);
    setDocOutput('');
    setError(null);
    try {
      const res = await fetch('/api/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: docFilename,
          content: docContent,
          mode: docMode,
          provider: aiProvider,
        }),
      });
      const data = (await res.json()) as { output?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Document analysis failed');
      setDocOutput(data.output ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed');
    } finally {
      setDocLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          {mode === 'browser' ? 'PLAYWRIGHT BROWSER CONTROL' : 'MY FILES & DOCUMENT INTELLIGENCE'}
        </h2>
        <p className="text-xs text-zinc-400">
          {mode === 'browser'
            ? `Authorized Playwright automation via local Windows Desktop Agent (${desktopAgentUrl})`
            : `Local Windows Files via Desktop Agent (${desktopAgentUrl}) + Cloud/Browser Document Analyzer`}
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
        <div className="font-mono text-[10px] text-cyan-300">
          {mode === 'browser' ? 'LOCAL BROWSER AUTOMATION' : 'LOCAL WINDOWS LAPTOP & FILES CONTROL'}
        </div>
        <input
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder={mode === 'browser' ? 'URL or search query...' : 'Windows folder, file path, or app name...'}
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-400"
        />

        <div className="flex flex-wrap gap-2">
          {mode === 'browser' ? (
            <>
              <button
                onClick={() => void runAction('open_url', { url: target })}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs text-cyan-200"
              >
                <Globe className="h-3.5 w-3.5" /> Open URL in Browser
              </button>
              <button
                onClick={() => void runAction('search_web', { query: target })}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200"
              >
                Search Google
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => void runAction('list_files', { path: target })}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs text-cyan-200"
              >
                <FolderOpen className="h-3.5 w-3.5" /> List Folder
              </button>
              <button
                onClick={() => void runAction('open_vscode', { path: target })}
                disabled={loading}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200"
              >
                <Terminal className="h-3.5 w-3.5" /> Open in VS Code
              </button>
              <button
                onClick={() => void runAction('system_stats', {})}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
              >
                CPU / RAM / Battery
              </button>
              <button
                onClick={() => void runAction('list_windows', {})}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
              >
                Open Windows
              </button>
              <button
                onClick={() => void runAction('take_screenshot', {})}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
              >
                Take Screenshot
              </button>
              <button
                onClick={() => void runAction('volume_up', { steps: 5 })}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
              >
                Vol +
              </button>
              <button
                onClick={() => void runAction('volume_down', { steps: 5 })}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
              >
                Vol -
              </button>
              <button
                onClick={() => void runAction('media_play_pause', {})}
                disabled={loading}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
              >
                Play / Pause
              </button>
            </>
          )}
        </div>
      </div>

      {mode === 'files' && (
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-[10px] text-emerald-300">
              CLOUD / UPLOADED DOCUMENT ANALYZER (TXT, CSV, MD, JSON, CODE)
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/25">
              <Upload className="h-3 w-3" /> Load File
              <input
                type="file"
                accept=".txt,.md,.csv,.json,.py,.ts,.tsx,.js,.jsx,.html,.css,.sql,.c,.cpp"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              value={docFilename}
              onChange={(e) => setDocFilename(e.target.value)}
              placeholder="Filename (e.g. notes.md)"
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-white sm:col-span-2"
            />
            <select
              value={docMode}
              onChange={(e) => setDocMode(e.target.value as typeof docMode)}
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="summarize">Summarize</option>
              <option value="study_notes">Study Notes</option>
              <option value="extract_tables">Extract Tables / CSV</option>
              <option value="explain_code">Explain Code</option>
            </select>
          </div>
          <textarea
            rows={3}
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder="Loaded file text or paste document contents here..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            onClick={() => void analyzeDocument()}
            disabled={docLoading || !docFilename.trim() || !docContent.trim()}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5" />
            {docLoading ? 'Analyzing Document...' : 'Analyze Document'}
          </button>
          {docOutput && (
            <div className="whitespace-pre-wrap rounded-xl border border-cyan-500/20 bg-zinc-950 p-3 text-xs text-zinc-200">
              {docOutput}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {result && (
        <pre className="whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-emerald-200">
          {result}
        </pre>
      )}
    </div>
  );
}

export function EmailManagerPanel() {
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const setActiveModule = useNovaStore((s) => s.setActiveModule);
  const [connected, setConnected] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Checking Gmail OAuth status...');
  const [messages, setMessages] = useState<EmailMessageSummary[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState('');

  // Draft reply composer (approval-gated: saves draft only, never sends)
  const [draftTo, setDraftTo] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftContext, setDraftContext] = useState('');
  const [draftOutput, setDraftOutput] = useState('');
  const [draftStatus, setDraftStatus] = useState('');

  const loadInbox = useCallback(async (searchQuery = '') => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/email${searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : ''}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        connected?: boolean;
        accountEmail?: string | null;
        messages?: EmailMessageSummary[];
        statusMessage?: string;
      };
      setConnected(Boolean(data.connected));
      setAccountEmail(data.accountEmail ?? null);
      setMessages(data.messages ?? []);
      setStatusMessage(data.statusMessage ?? '');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadInbox();
    }, 0);
    return () => clearTimeout(t);
  }, [loadInbox]);

  const handleSummarizeInbox = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'summarize', provider: aiProvider }),
      });
      const data = (await res.json()) as { summary?: string; error?: string };
      setSummary(data.summary ?? data.error ?? '');
    } finally {
      setLoading(false);
    }
  };

  const handleDraftReply = async (saveToGmail: boolean) => {
    if (!draftTo.trim() || !draftSubject.trim() || !draftContext.trim()) return;
    setLoading(true);
    setDraftStatus('');
    try {
      const res = await fetch('/api/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'draft_reply',
          to: draftTo.trim(),
          subject: draftSubject.trim(),
          context: draftContext.trim(),
          saveToGmail,
          provider: aiProvider,
        }),
      });
      const data = (await res.json()) as {
        draftBody?: string;
        gmailDraftId?: string;
        draftError?: string;
        error?: string;
      };
      if (!res.ok) {
        setDraftStatus(data.error ?? 'Draft generation failed.');
        return;
      }
      setDraftOutput(data.draftBody ?? '');
      setDraftStatus(
        data.gmailDraftId
          ? `Saved to Gmail Drafts (ID: ${data.gmailDraftId}). Nothing was sent.`
          : data.draftError
            ? `Draft generated locally (${data.draftError}).`
            : 'Draft generated locally for review. NOVA never sends emails without explicit approval.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            EMAIL &amp; COMMUNICATIONS MANAGER
          </h2>
          <p className="text-xs text-zinc-400">
            Official Google OAuth Gmail integration — reads, summarizes &amp; drafts only (never sends without approval)
          </p>
        </div>
        {connected ? (
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] text-emerald-300">
            {accountEmail ?? 'Gmail Connected'}
          </span>
        ) : (
          <a
            href="/api/auth/google/start"
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
          >
            <Link2 className="h-3.5 w-3.5" /> Connect Gmail via Google OAuth
          </a>
        )}
      </div>

      {!connected ? (
        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/90 p-4 text-xs text-zinc-300">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <Mail className="h-4 w-4" /> {statusMessage || 'Gmail OAuth Not Connected'}
          </div>
          <p className="text-zinc-400">
            NOVA never displays fake inbox data. Configure{' '}
            <code className="text-cyan-300">GOOGLE_CLIENT_ID</code> and{' '}
            <code className="text-cyan-300">GOOGLE_CLIENT_SECRET</code>, register the exact
            redirect URI shown in{' '}
            <button
              type="button"
              onClick={() => setActiveModule('apps')}
              className="text-cyan-300 underline"
            >
              Connected Apps
            </button>
            , and connect your Google account.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5">
              <Search className="h-3.5 w-3.5 text-zinc-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadInbox(query)}
                placeholder="Search Gmail (e.g. from:youtube OR is:unread)..."
                className="w-full bg-transparent text-xs text-white outline-none"
              />
            </div>
            <button
              onClick={() => void loadInbox(query)}
              disabled={loading}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
            >
              Search
            </button>
            <button
              onClick={() => void handleSummarizeInbox()}
              disabled={loading}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200"
            >
              <Sparkles className="h-3.5 w-3.5" /> Summarize Inbox
            </button>
          </div>

          {summary && (
            <div className="whitespace-pre-wrap rounded-xl border border-cyan-500/25 bg-black/60 p-3 text-xs text-zinc-200">
              {summary}
            </div>
          )}

          <div className="space-y-2">
            {messages.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-zinc-800 bg-zinc-950/85 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-100">{m.subject}</span>
                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] uppercase text-cyan-300">
                    {m.category ?? 'primary'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-zinc-400">
                  {m.from} • {m.date}
                </div>
                <div className="mt-1 text-zinc-300">{m.snippet}</div>
                <button
                  type="button"
                  onClick={() => {
                    const emailMatch = m.from.match(/<([^>]+)>/);
                    setDraftTo(emailMatch ? emailMatch[1] : m.from);
                    setDraftSubject(m.subject);
                  }}
                  className="mt-2 font-mono text-[10px] text-emerald-300 hover:underline"
                >
                  Prepare Draft Reply →
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Draft Composer (never sends without explicit approval) */}
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3 text-xs">
        <div className="font-mono text-[10px] text-cyan-300">
          AI DRAFT REPLY COMPOSER (SAVES TO DRAFTS ONLY)
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            value={draftTo}
            onChange={(e) => setDraftTo(e.target.value)}
            placeholder="Recipient email"
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
          />
          <input
            value={draftSubject}
            onChange={(e) => setDraftSubject(e.target.value)}
            placeholder="Subject"
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
          />
        </div>
        <textarea
          rows={2}
          value={draftContext}
          onChange={(e) => setDraftContext(e.target.value)}
          placeholder="Describe what you want Neel to draft in reply..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDraftReply(false)}
            disabled={loading}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-200"
          >
            Generate Draft Preview
          </button>
          {connected && (
            <button
              type="button"
              onClick={() => void handleDraftReply(true)}
              disabled={loading}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200"
            >
              Generate &amp; Save to Gmail Drafts
            </button>
          )}
        </div>
        {draftStatus && <div className="text-[11px] text-emerald-300">{draftStatus}</div>}
        {draftOutput && (
          <pre className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-200">
            {draftOutput}
          </pre>
        )}
      </div>
    </div>
  );
}

export function ConnectedAppsPanel() {
  const connectedApps = useNovaStore((s) => s.connectedApps);
  const setConnectedApps = useNovaStore((s) => s.setConnectedApps);
  const desktopAgentUrl = useNovaStore((s) => s.desktopAgentUrl);
  const pushNotification = useNovaStore((s) => s.pushNotification);
  const [refreshing, setRefreshing] = useState(false);
  const [redirectUris, setRedirectUris] = useState<{ google: string; instagram: string } | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const testConnections = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/integrations?desktopUrl=${encodeURIComponent(desktopAgentUrl)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        integrations?: ConnectedAppStatus[];
        oauthRedirectUris?: { google: string; instagram: string };
      };
      if (data.integrations) setConnectedApps(data.integrations);
      if (data.oauthRedirectUris) setRedirectUris(data.oauthRedirectUris);
    } finally {
      setRefreshing(false);
    }
  }, [desktopAgentUrl, setConnectedApps]);

  useEffect(() => {
    const t = setTimeout(() => {
      void testConnections();
    }, 0);
    return () => clearTimeout(t);
  }, [testConnections]);

  const handleDisconnect = async (provider: 'google' | 'instagram') => {
    await fetch('/api/auth/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider }),
    });
    pushNotification({
      title: 'Disconnected',
      message: `${provider === 'google' ? 'Google OAuth (YouTube/Gmail/Calendar)' : 'Instagram OAuth'} disconnected.`,
      severity: 'info',
    });
    await testConnections();
  };

  const copyUri = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const getOAuthAction = (app: ConnectedAppStatus) => {
    if (app.id === 'youtube' || app.id === 'gmail' || app.id === 'calendar') {
      return {
        provider: 'google' as const,
        startHref: '/api/auth/google/start',
      };
    }
    if (app.id === 'instagram') {
      return {
        provider: 'instagram' as const,
        startHref: '/api/auth/instagram/start',
      };
    }
    return null;
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            CONNECTED APPS &amp; INTEGRATIONS
          </h2>
          <p className="text-xs text-zinc-400">
            Official OAuth 2.0 connections, exact callback URIs &amp; live credential verification
          </p>
        </div>
        <button
          onClick={() => void testConnections()}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Test Connections
        </button>
      </div>

      {/* Exact OAuth Redirect URIs for Developer Consoles */}
      {redirectUris && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-cyan-500/20 bg-black/60 p-3 text-[11px] md:grid-cols-2">
          <div>
            <div className="font-mono text-[10px] text-cyan-300">
              GOOGLE CLOUD CONSOLE REDIRECT URI
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200">
              <span className="truncate">{redirectUris.google}</span>
              <button
                type="button"
                onClick={() => copyUri('google', redirectUris.google)}
                className="shrink-0 text-cyan-300 hover:text-white"
              >
                {copiedKey === 'google' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] text-emerald-300">
              META DEVELOPER INSTAGRAM CALLBACK URI
            </div>
            <div className="mt-1 flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200">
              <span className="truncate">{redirectUris.instagram}</span>
              <button
                type="button"
                onClick={() => copyUri('instagram', redirectUris.instagram)}
                className="shrink-0 text-emerald-300 hover:text-white"
              >
                {copiedKey === 'instagram' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {connectedApps.map((app) => {
          const oauth = getOAuthAction(app);
          return (
            <div
              key={app.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100">{app.name}</span>
                  {app.connected ? (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                      <XCircle className="h-3 w-3" /> {app.statusLabel}
                    </span>
                  )}
                </div>
                {app.accountLabel && (
                  <div className="mt-0.5 font-mono text-[10px] text-cyan-300">
                    Account: {app.accountLabel}
                  </div>
                )}
                <div className="mt-1 text-[11px] text-zinc-400">{app.setupHint}</div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {app.permissions.map((p) => (
                    <span
                      key={p}
                      className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300"
                    >
                      {p}
                    </span>
                  ))}
                </div>

                {oauth && (
                  <div className="flex items-center gap-1.5">
                    <a
                      href={oauth.startHref}
                      className="flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 font-mono text-[10px] text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Link2 className="h-3 w-3" /> {app.connected ? 'Reconnect' : 'Connect'}
                    </a>
                    {app.connected && (
                      <button
                        type="button"
                        onClick={() => void handleDisconnect(oauth.provider)}
                        className="flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2 py-1 font-mono text-[10px] text-red-300 hover:bg-red-500/20"
                      >
                        <LogOut className="h-3 w-3" /> Disconnect
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsAndVoicePanel({ section }: { section: 'voice' | 'settings' }) {
  const aiProvider = useNovaStore((s) => s.aiProvider);
  const setAiProvider = useNovaStore((s) => s.setAiProvider);
  const voiceSettings = useNovaStore((s) => s.voiceSettings);
  const updateVoiceSettings = useNovaStore((s) => s.updateVoiceSettings);
  const avatarSettings = useNovaStore((s) => s.avatarSettings);
  const updateAvatarSettings = useNovaStore((s) => s.updateAvatarSettings);
  const desktopAgentUrl = useNovaStore((s) => s.desktopAgentUrl);
  const setDesktopAgentUrl = useNovaStore((s) => s.setDesktopAgentUrl);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          {section === 'voice' ? 'VOICE & CONVERSATION ENGINE' : 'NOVA SYSTEM & AVATAR SETTINGS'}
        </h2>
        <p className="text-xs text-zinc-400">
          Configure ElevenLabs voice synthesis, bilingual EN/HI mode, AI providers &amp; 3D quality
        </p>
      </div>

      {/* Voice Configuration */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-black/50 p-4 text-xs">
        <div className="font-mono text-[11px] font-semibold text-emerald-300">
          VOICE &amp; LANGUAGE
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-zinc-400">TTS Provider</span>
            <select
              value={voiceSettings.provider}
              onChange={(e) =>
                updateVoiceSettings({ provider: e.target.value as 'elevenlabs' | 'browser' })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="elevenlabs">ElevenLabs Human Voice (Server Key)</option>
              <option value="browser">Browser Speech Synthesis (Offline)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Primary Language</span>
            <select
              value={voiceSettings.language}
              onChange={(e) =>
                updateVoiceSettings({ language: e.target.value as 'en-US' | 'hi-IN' })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="en-US">English / Indian English (en-US)</option>
              <option value="hi-IN">Hindi / Hinglish (hi-IN)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">ElevenLabs Voice ID (blank = server .env)</span>
            <input
              value={voiceSettings.voiceId}
              placeholder="Server default (or JBFqnCBsd6RMkjVDRZzb)"
              onChange={(e) => updateVoiceSettings({ voiceId: e.target.value })}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 font-mono text-zinc-100"
            />
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Personality Mode</span>
            <select
              value={voiceSettings.personality}
              onChange={(e) =>
                updateVoiceSettings({
                  personality: e.target.value as typeof voiceSettings.personality,
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="friendly">Friendly Companion</option>
              <option value="professional">Executive Professional</option>
              <option value="concise">Ultra Concise</option>
              <option value="mentor">Patient Mentor</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Speaking Speed ({voiceSettings.speed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.75"
              max="1.25"
              step="0.05"
              value={voiceSettings.speed}
              onChange={(e) => updateVoiceSettings({ speed: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Volume ({Math.round(voiceSettings.volume * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={voiceSettings.volume}
              onChange={(e) => updateVoiceSettings({ volume: Number(e.target.value) })}
              className="w-full accent-emerald-400"
            />
          </label>
        </div>

        <button
          onClick={() =>
            void voiceEngine.speak(
              voiceSettings.language === 'hi-IN'
                ? 'Namaste! Main NOVA hoon, aapka voice laptop assistant. Boliye, main laptop par aapki kya madad karoon?'
                : 'Hello! I am NOVA, your voice laptop assistant. Speak any command to control your apps, files, and browser.'
            )
          }
          className="rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/30"
        >
          Test NOVA Voice &amp; Core Pulse
        </button>
      </div>

      {/* AI & Avatar Settings */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-black/50 p-4 text-xs">
        <div className="font-mono text-[11px] font-semibold text-cyan-300">
          INTELLIGENCE, AVATAR &amp; DESKTOP BRIDGE
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-zinc-400">AI Provider</span>
            <select
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value as typeof aiProvider)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="gemini">Google Gemini (Primary)</option>
              <option value="openai">OpenAI (If configured)</option>
              <option value="anthropic">Anthropic Claude (If configured)</option>
              <option value="openrouter">OpenRouter (If configured)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">3D Rendering Quality</span>
            <select
              value={avatarSettings.quality}
              onChange={(e) =>
                updateAvatarSettings({ quality: e.target.value as typeof avatarSettings.quality })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="high">High (HDR + Shadows)</option>
              <option value="balanced">Balanced</option>
              <option value="low">Low Resource Mode</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Camera Framing</span>
            <select
              value={avatarSettings.cameraPreset}
              onChange={(e) =>
                updateAvatarSettings({
                  cameraPreset: e.target.value as typeof avatarSettings.cameraPreset,
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
            >
              <option value="portrait">Video Call Portrait (Head + Hands)</option>
              <option value="closeup">Face Close-up</option>
              <option value="desk">Wide Command Desk</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-zinc-400">Windows Desktop Agent URL</span>
            <input
              value={desktopAgentUrl}
              onChange={(e) => setDesktopAgentUrl(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 font-mono text-zinc-100"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-4 pt-1">
          <label className="flex items-center gap-2 text-zinc-300">
            <input
              type="checkbox"
              checked={avatarSettings.reducedMotion}
              onChange={(e) => updateAvatarSettings({ reducedMotion: e.target.checked })}
            />
            Reduced Motion Mode
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            <input
              type="checkbox"
              checked={avatarSettings.showHands}
              onChange={(e) => updateAvatarSettings({ showHands: e.target.checked })}
            />
            Show Articulated Hands
          </label>
        </div>
      </div>
    </div>
  );
}
