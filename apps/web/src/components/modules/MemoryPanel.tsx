'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Brain, Check, Pencil, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import type { MemoryItem } from '@nova/shared';

export function MemoryPanel() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [key, setKey] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('preference');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    const res = await fetch(`/api/memory?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
    const data = (await res.json()) as { memories?: MemoryItem[] };
    setMemories(data.memories ?? []);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load('');
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!key.trim() || !content.trim()) return;
    setError(null);
    const res = await fetch('/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, content, category, importance: 'medium' }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? 'Failed to save memory');
      return;
    }
    setKey('');
    setContent('');
    await load(query);
  };

  const handleUpdate = async (id: string) => {
    if (!editContent.trim()) return;
    setError(null);
    const res = await fetch('/api/memory', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, content: editContent }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? 'Failed to update memory');
      return;
    }
    setEditingId(null);
    setEditContent('');
    await load(query);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/memory?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load(query);
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            LONG-TERM USER MEMORY
          </h2>
          <p className="text-xs text-zinc-400">
            Persistent preferences, projects &amp; workflows injected into NOVA&apos;s reasoning context
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Search className="h-3.5 w-3.5 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              void load(e.target.value);
            }}
            placeholder="Search memories..."
            className="w-44 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-950/15 px-3 py-2 text-[11px] text-emerald-300">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        Security Guard Active: API keys, passwords, and bearer tokens are automatically blocked from
        memory storage.
      </div>

      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 gap-2 rounded-xl border border-zinc-800 bg-black/50 p-3 sm:grid-cols-12"
      >
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-xs text-zinc-200 sm:col-span-2"
        >
          <option value="preference">Preference</option>
          <option value="project">Project</option>
          <option value="workflow">Workflow</option>
          <option value="learning">Learning</option>
          <option value="fact">Fact</option>
        </select>
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Memory key (e.g. coding_style)"
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-3"
        />
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="What should NOVA remember?"
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-5"
        />
        <button
          type="submit"
          className="flex items-center justify-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 sm:col-span-2"
        >
          <Plus className="h-3.5 w-3.5" /> Save
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-950/20 p-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="space-y-2">
        {memories.map((m) => (
          <div
            key={m.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3"
          >
            <div className="flex flex-1 items-start gap-2.5">
              <Brain className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-zinc-100">{m.key}</span>
                  <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                    {m.category}
                  </span>
                </div>
                {editingId === m.id ? (
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="flex-1 rounded border border-cyan-500/40 bg-black px-2 py-1 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleUpdate(m.id)}
                      className="rounded p-1 text-emerald-400 hover:bg-emerald-500/15"
                      title="Save edit"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-800"
                      title="Cancel"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-zinc-300">{m.content}</div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setEditingId(m.id);
                  setEditContent(m.content);
                }}
                className="rounded p-1 text-zinc-500 hover:text-cyan-300"
                title="Edit memory"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(m.id)}
                className="rounded p-1 text-zinc-500 hover:text-red-400"
                title="Delete memory"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
