'use client';

import React from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Brain,
  Calendar,
  CheckSquare,
  Code2,
  Globe,
  Laptop,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Plug,
  Settings,
  X,
} from 'lucide-react';
import type { NovaModuleId } from '@nova/shared';
import { useNovaStore } from '@/store/nova-store';

interface NavItem {
  id: NovaModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'AI Core', icon: LayoutDashboard },
  { id: 'voice', label: 'Voice Setup', icon: Mic },
  { id: 'chat', label: 'Voice & Chat Log', icon: MessageSquare },
  { id: 'files', label: 'Laptop Control', icon: Laptop },
  { id: 'browser', label: 'Browser Control', icon: Globe },
  { id: 'coding', label: 'Coding Assistant', icon: Code2 },
  { id: 'study', label: 'Study Assistant', icon: BookOpen },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'calendar', label: 'Calendar & Notes', icon: Calendar },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'apps', label: 'Connected Apps', icon: Plug },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function LeftSidebar() {
  const activeModule = useNovaStore((s) => s.activeModule);
  const setActiveModule = useNovaStore((s) => s.setActiveModule);
  const mobileNavOpen = useNovaStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useNovaStore((s) => s.setMobileNavOpen);

  const navContent = (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-cyan-500/20 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/50 bg-cyan-500/10 text-cyan-300 shadow-[0_0_15px_rgba(0,240,255,0.2)]">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <div className="font-mono text-sm font-bold tracking-[0.22em] text-cyan-300">
              NOVA AI
            </div>
            <div className="text-[10px] tracking-wider text-emerald-400/80">
              VOICE // LAPTOP CORE
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileNavOpen(false)}
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveModule(item.id)}
              className={`group flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-all ${
                active
                  ? 'border border-cyan-400/40 bg-cyan-500/15 text-cyan-200 shadow-[0_0_16px_rgba(0,240,255,0.12)]'
                  : 'border border-transparent text-zinc-400 hover:border-zinc-800 hover:bg-zinc-900/70 hover:text-zinc-100'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-cyan-300' : 'text-zinc-500 group-hover:text-emerald-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
              {active && (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#00ff9d]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Identity */}
      <div className="border-t border-cyan-500/15 px-4 py-2.5 text-[10px] text-zinc-500">
        <div className="font-mono text-emerald-400/90">VOICE LAPTOP OS</div>
        <div className="truncate">Speak to Control Your PC.</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="nova-panel hidden h-full w-56 shrink-0 flex-col rounded-xl lg:flex">
        {navContent}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="nova-panel relative z-10 flex h-full w-64 flex-col">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
