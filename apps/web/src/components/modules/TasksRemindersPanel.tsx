'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import type { ReminderItem, TaskItem } from '@nova/shared';
import { useNovaStore } from '@/store/nova-store';

export function TasksPanel() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskItem['priority']>('medium');
  const [dueDate, setDueDate] = useState('');
  const [loading, setLoading] = useState(true);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/tasks', { cache: 'no-store' });
      const data = (await res.json()) as { tasks?: TaskItem[] };
      setTasks(data.tasks ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadTasks();
    }, 0);
    return () => clearTimeout(t);
  }, [loadTasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description,
        priority,
        dueDate: dueDate || null,
      }),
    });
    setTitle('');
    setDescription('');
    setDueDate('');
    await loadTasks();
  };

  const cycleStatus = async (task: TaskItem) => {
    const next: TaskItem['status'] =
      task.status === 'todo' ? 'in_progress' : task.status === 'in_progress' ? 'done' : 'todo';
    await fetch('/api/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, status: next }),
    });
    await loadTasks();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadTasks();
  };

  const priorityColors: Record<TaskItem['priority'], string> = {
    low: 'bg-zinc-800 text-zinc-300',
    medium: 'bg-cyan-500/20 text-cyan-300',
    high: 'bg-amber-500/20 text-amber-300',
    urgent: 'bg-red-500/20 text-red-300',
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          TASK MANAGEMENT SYSTEM
        </h2>
        <p className="text-xs text-zinc-400">
          Persistent tasks synchronized with NOVA&apos;s TaskAgent &amp; Morning Briefing
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-2 rounded-xl border border-zinc-800 bg-black/50 p-3 sm:grid-cols-12"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Task title..."
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-5"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Notes / context..."
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-3"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskItem['priority'])}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-xs text-zinc-200 outline-none sm:col-span-2"
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>
        <button
          type="submit"
          className="flex items-center justify-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 sm:col-span-2"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </form>

      {loading ? (
        <div className="text-xs text-zinc-400">Loading tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
          No tasks yet. Add one above or ask NOVA via voice.
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3.5 py-2.5"
            >
              <button
                onClick={() => void cycleStatus(task)}
                className="flex flex-1 items-start gap-2.5 text-left"
              >
                {task.status === 'done' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Circle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      task.status === 'in_progress' ? 'text-cyan-400' : 'text-zinc-500'
                    }`}
                  />
                )}
                <div>
                  <div
                    className={`text-xs font-medium ${
                      task.status === 'done' ? 'text-zinc-500 line-through' : 'text-zinc-100'
                    }`}
                  >
                    {task.title}
                  </div>
                  {task.description && (
                    <div className="text-[11px] text-zinc-400">{task.description}</div>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-2">
                <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                  {task.status}
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] uppercase ${priorityColors[task.priority]}`}
                >
                  {task.priority}
                </span>
                <button
                  onClick={() => void handleDelete(task.id)}
                  className="rounded p-1 text-zinc-500 hover:text-red-400"
                  aria-label="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function RemindersPanel() {
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [title, setTitle] = useState('');
  const [remindAt, setRemindAt] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [category, setCategory] = useState<ReminderItem['category']>('general');
  const pushNotification = useNovaStore((s) => s.pushNotification);

  const load = useCallback(async () => {
    const res = await fetch('/api/reminders', { cache: 'no-store' });
    const data = (await res.json()) as { reminders?: ReminderItem[] };
    setReminders(data.reminders ?? []);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await fetch('/api/reminders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        remindAt: new Date(remindAt).toISOString(),
        category,
      }),
    });
    pushNotification({
      title: 'Reminder Scheduled',
      message: `${title} at ${new Date(remindAt).toLocaleString()}`,
      severity: 'success',
    });
    setTitle('');
    await load();
  };

  const toggle = async (r: ReminderItem) => {
    await fetch('/api/reminders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: r.id, completed: !r.completed }),
    });
    await load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/reminders?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div>
        <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
          REMINDERS &amp; ALERTS
        </h2>
        <p className="text-xs text-zinc-400">
          Time-bound reminders tracked in persistent storage and surfaced in your morning briefing
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-2 rounded-xl border border-zinc-800 bg-black/50 p-3 sm:grid-cols-12"
      >
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Remind me to..."
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400 sm:col-span-5"
        />
        <input
          type="datetime-local"
          value={remindAt}
          onChange={(e) => setRemindAt(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200 outline-none sm:col-span-3"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ReminderItem['category'])}
          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-2 text-xs text-zinc-200 outline-none sm:col-span-2"
        >
          <option value="general">General</option>
          <option value="meeting">Meeting</option>
          <option value="task">Task</option>
          <option value="health">Health</option>
          <option value="finance">Finance</option>
        </select>
        <button
          type="submit"
          className="flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 sm:col-span-2"
        >
          <Bell className="h-3.5 w-3.5" /> Set
        </button>
      </form>

      <div className="space-y-2">
        {reminders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            No reminders scheduled yet.
          </div>
        ) : (
          reminders.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/75 px-3.5 py-2.5"
            >
              <button
                onClick={() => void toggle(r)}
                className="flex items-center gap-2.5 text-left"
              >
                {r.completed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Bell className="h-4 w-4 text-cyan-400" />
                )}
                <div>
                  <div
                    className={`text-xs font-medium ${
                      r.completed ? 'text-zinc-500 line-through' : 'text-zinc-100'
                    }`}
                  >
                    {r.title}
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400">
                    {new Date(r.remindAt).toLocaleString()} • {r.category}
                  </div>
                </div>
              </button>
              <button
                onClick={() => void remove(r.id)}
                className="rounded p-1 text-zinc-500 hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
