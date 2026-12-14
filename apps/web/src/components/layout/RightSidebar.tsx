'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Check,
  Cpu,
  History,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useNovaStore } from '@/store/nova-store';

export function RightSidebar() {
  const avatarState = useNovaStore((s) => s.avatarState);
  const currentTaskLabel = useNovaStore((s) => s.currentTaskLabel);
  const activityLogs = useNovaStore((s) => s.activityLogs);
  const notifications = useNovaStore((s) => s.notifications);
  const markNotificationsRead = useNovaStore((s) => s.markNotificationsRead);
  const connectedApps = useNovaStore((s) => s.connectedApps);
  const pendingConfirmations = useNovaStore((s) => s.pendingConfirmations);
  const removePendingConfirmation = useNovaStore((s) => s.removePendingConfirmation);
  const pushNotification = useNovaStore((s) => s.pushNotification);
  const desktopAgentUrl = useNovaStore((s) => s.desktopAgentUrl);
  const mobileActivityOpen = useNovaStore((s) => s.mobileActivityOpen);
  const setMobileActivityOpen = useNovaStore((s) => s.setMobileActivityOpen);

  const [now, setNow] = useState<Date>(() => new Date());
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [desktopMetrics, setDesktopMetrics] = useState<{
    reachable: boolean;
    cpu?: number;
    ram?: number;
  }>({ reachable: false });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/health?desktopUrl=${encodeURIComponent(desktopAgentUrl)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          desktop?: { reachable: boolean; cpuPercent?: number; ramPercent?: number };
          activityLogs?: typeof activityLogs;
        };
        if (data.desktop) {
          setDesktopMetrics({
            reachable: data.desktop.reachable,
            cpu: data.desktop.cpuPercent,
            ram: data.desktop.ramPercent,
          });
        }
        if (Array.isArray(data.activityLogs)) {
          useNovaStore.getState().setActivityLogs(data.activityLogs);
        }
      } catch {
        // silent poll failure
      }
    };
    void poll();
    const id = setInterval(poll, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [desktopAgentUrl]);

  const handleConfirm = async (id: string, approved: boolean) => {
    const item = pendingConfirmations.find((p) => p.id === id);
    removePendingConfirmation(id);
    if (!item || !approved) {
      pushNotification({
        title: 'Action Cancelled',
        message: item ? `Declined: ${item.title}` : 'Action cancelled.',
        severity: 'info',
      });
      return;
    }

    try {
      const res = await fetch('/api/desktop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: item.payload.action,
          params: item.payload.params ?? {},
          approved: true,
          desktopUrl: desktopAgentUrl,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      pushNotification({
        title: res.ok ? 'Action Executed' : 'Action Failed',
        message: res.ok ? `${item.actionType} completed.` : data.error ?? 'Failed',
        severity: res.ok ? 'success' : 'error',
      });
    } catch (err) {
      pushNotification({
        title: 'Desktop Bridge Error',
        message: err instanceof Error ? err.message : 'Request failed',
        severity: 'error',
      });
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const content = (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5 text-xs">
      <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-cyan-300">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          LIVE AI TELEMETRY
        </div>
        <button
          onClick={() => setMobileActivityOpen(false)}
          className="rounded p-1 text-zinc-400 hover:text-white xl:hidden"
          aria-label="Close telemetry"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Clock & Network */}
      <div className="rounded-lg border border-zinc-800/90 bg-black/50 p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-base font-bold text-zinc-100">
            {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
          <span
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] ${
              online
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-red-500/15 text-red-300'
            }`}
          >
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>
        <div className="mt-0.5 text-[11px] text-zinc-400">
          {now.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </div>
      </div>

      {/* Avatar / Task State */}
      <div className="rounded-lg border border-cyan-500/20 bg-cyan-950/15 p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">
            Cognitive State
          </span>
          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] uppercase text-cyan-300">
            {avatarState}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-200">{currentTaskLabel}</p>
      </div>

      {/* System CPU & RAM */}
      <div className="rounded-lg border border-zinc-800/90 bg-black/50 p-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          <Cpu className="h-3.5 w-3.5 text-cyan-400" />
          System Telemetry
        </div>
        {desktopMetrics.reachable ? (
          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="rounded bg-zinc-900/90 p-1.5">
              <div className="text-[10px] text-zinc-500">WIN CPU</div>
              <div className="text-emerald-300">{desktopMetrics.cpu ?? 0}%</div>
            </div>
            <div className="rounded bg-zinc-900/90 p-1.5">
              <div className="text-[10px] text-zinc-500">WIN RAM</div>
              <div className="text-cyan-300">{desktopMetrics.ram ?? 0}%</div>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-zinc-500">
            Windows Agent offline — browser threads active (
            {typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? '?' : '?'} cores).
          </div>
        )}
      </div>

      {/* Pending Approvals */}
      {pendingConfirmations.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/20 p-2.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Permission Required
          </div>
          {pendingConfirmations.map((c) => (
            <div key={c.id} className="space-y-1.5 rounded border border-amber-500/20 bg-black/60 p-2">
              <div className="font-medium text-amber-100">{c.title}</div>
              <div className="text-[11px] text-zinc-400">{c.description}</div>
              <div className="flex gap-1.5 pt-1">
                <button
                  onClick={() => handleConfirm(c.id, true)}
                  className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-500/20 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/30"
                >
                  <Check className="h-3 w-3" /> Approve
                </button>
                <button
                  onClick={() => handleConfirm(c.id, false)}
                  className="flex flex-1 items-center justify-center gap-1 rounded bg-red-500/20 py-1 text-[11px] text-red-300 hover:bg-red-500/30"
                >
                  <X className="h-3 w-3" /> Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Connected Apps Quick Status */}
      <div className="rounded-lg border border-zinc-800/90 bg-black/50 p-2.5">
        <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          Connected Modules
        </div>
        <div className="space-y-1.5">
          {connectedApps.slice(0, 5).map((app) => (
            <div key={app.id} className="flex items-center justify-between text-[11px]">
              <span className="truncate text-zinc-300">{app.name}</span>
              <span
                className={`ml-2 shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] ${
                  app.connected
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {app.connected ? 'ON' : 'OFF'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Task Execution History */}
      <div className="rounded-lg border border-zinc-800/90 bg-black/50 p-2.5">
        <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          <History className="h-3.5 w-3.5 text-emerald-400" />
          Execution Log
        </div>
        <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
          {activityLogs.length === 0 ? (
            <div className="text-[11px] text-zinc-500">No agent events yet.</div>
          ) : (
            activityLogs.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="rounded border border-zinc-800/70 bg-zinc-950/80 px-2 py-1 text-[11px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-cyan-300">{log.agent}</span>
                  <span
                    className={`font-mono text-[9px] ${
                      log.status === 'error' || log.status === 'blocked'
                        ? 'text-red-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
                <div className="truncate text-zinc-300">{log.action}</div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Notifications */}
      <div className="rounded-lg border border-zinc-800/90 bg-black/50 p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            <Bell className="h-3.5 w-3.5 text-cyan-400" />
            Alerts ({unreadCount})
          </span>
          {unreadCount > 0 && (
            <button
              onClick={markNotificationsRead}
              className="text-[10px] text-cyan-400 hover:underline"
            >
              Mark read
            </button>
          )}
        </div>
        <div className="max-h-32 space-y-1.5 overflow-y-auto">
          {notifications.slice(0, 5).map((n) => (
            <div
              key={n.id}
              className={`rounded border px-2 py-1 text-[11px] ${
                n.read ? 'border-zinc-800/50 bg-zinc-950/50 text-zinc-400' : 'border-cyan-500/30 bg-cyan-950/20 text-zinc-200'
              }`}
            >
              <div className="font-medium">{n.title}</div>
              <div className="text-[10px] text-zinc-400">{n.message}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="nova-panel hidden h-full w-72 shrink-0 flex-col rounded-xl xl:flex">
        {content}
      </aside>
      {mobileActivityOpen && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileActivityOpen(false)}
          />
          <aside className="nova-panel relative z-10 flex h-full w-80 max-w-full flex-col">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
