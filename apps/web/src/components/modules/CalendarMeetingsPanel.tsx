'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, ExternalLink, FileText, Sparkles, Trash2 } from 'lucide-react';
import type { CalendarEventItem, MeetingNote } from '@nova/shared';

export function CalendarMeetingsPanel() {
  const [meetings, setMeetings] = useState<MeetingNote[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [calendarNotice, setCalendarNotice] = useState('');
  const [title, setTitle] = useState('');
  const [participants, setParticipants] = useState('');
  const [rawNotes, setRawNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/meetings', { cache: 'no-store' });
    const data = (await res.json()) as {
      meetings?: MeetingNote[];
      googleCalendar?: {
        connected: boolean;
        events: CalendarEventItem[];
        statusMessage: string;
      };
    };
    setMeetings(data.meetings ?? []);
    if (data.googleCalendar) {
      setCalendarEvents(data.googleCalendar.events ?? []);
      setCalendarNotice(data.googleCalendar.statusMessage ?? '');
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rawNotes.trim()) return;
    setSaving(true);
    try {
      await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          participants: participants
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean),
          rawNotes,
          summarizeWithAI: true,
        }),
      });
      setTitle('');
      setParticipants('');
      setRawNotes('');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/meetings?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            CALENDAR &amp; MEETING NOTES INTELLIGENCE
          </h2>
          <p className="text-xs text-zinc-400">
            Google Calendar sync + AI-summarized meeting notes &amp; action items
          </p>
        </div>
      </div>

      {/* Google Calendar Upcoming Events */}
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] font-semibold text-emerald-300">
            GOOGLE CALENDAR UPCOMING EVENTS
          </span>
          <span className="text-[10px] text-zinc-400">{calendarNotice}</span>
        </div>
        {calendarEvents.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {calendarEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/85 p-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-zinc-100">{ev.summary}</div>
                  <div className="font-mono text-[10px] text-cyan-300">
                    {new Date(ev.start).toLocaleString()}
                  </div>
                  {ev.location && <div className="text-[10px] text-zinc-400">{ev.location}</div>}
                </div>
                {ev.htmlLink && (
                  <a
                    href={ev.htmlLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-zinc-400 hover:text-cyan-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-2 rounded-xl border border-zinc-800 bg-black/50 p-3"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Meeting title (e.g. Astitva Content Sync)"
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
          <input
            value={participants}
            onChange={(e) => setParticipants(e.target.value)}
            placeholder="Participants (comma-separated)"
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
          />
        </div>
        <textarea
          rows={3}
          value={rawNotes}
          onChange={(e) => setRawNotes(e.target.value)}
          placeholder="Paste raw meeting transcript or notes here..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {saving ? 'Summarizing with AI...' : 'Save & Extract Action Items'}
        </button>
      </form>

      <div className="space-y-3">
        {meetings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            No meeting notes yet.
          </div>
        ) : (
          meetings.map((m) => (
            <div
              key={m.id}
              className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                    <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                    {m.title}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-zinc-400">
                    {new Date(m.meetingDate).toLocaleString()}
                    {m.participants.length > 0 ? ` • ${m.participants.join(', ')}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => void handleDelete(m.id)}
                  className="rounded p-1 text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="rounded-lg border border-cyan-500/15 bg-black/50 p-2.5 text-xs text-zinc-300">
                <div className="mb-1 flex items-center gap-1 font-mono text-[10px] text-cyan-300">
                  <FileText className="h-3 w-3" /> EXECUTIVE SUMMARY
                </div>
                {m.summary}
              </div>

              {m.actionItems.length > 0 && (
                <div className="space-y-1">
                  <div className="font-mono text-[10px] text-emerald-300">ACTION ITEMS</div>
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-zinc-300">
                    {m.actionItems.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
