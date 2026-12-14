import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
import type {
  ActivityLogItem,
  ChatMessage,
  InstagramReelItem,
  InstagramSubtitleCue,
  MeetingNote,
  MemoryItem,
  OAuthConnectionPublic,
  OAuthProviderId,
  ReminderItem,
  TaskItem,
  VideoProject,
  VideoStageStatus,
  VideoStoryboardScene,
  YouTubeChannelItem,
  YouTubeVideoNote,
} from '@nova/shared';
import {
  containsSensitiveSecret,
  decryptSecret,
  encryptSecret,
} from '../security/sanitize.ts';

interface SqliteStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  remind_at TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  completed INTEGER NOT NULL DEFAULT 0,
  notified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  participants TEXT NOT NULL DEFAULT '[]',
  raw_notes TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  action_items TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'fact',
  mem_key TEXT NOT NULL,
  content TEXT NOT NULL,
  importance TEXT NOT NULL DEFAULT 'medium',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_channel_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idea',
  target_date TEXT,
  script_outline TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  views_target INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_video_notes (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  timestamps TEXT NOT NULL DEFAULT '[]',
  study_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  agent TEXT,
  gesture TEXT,
  expression TEXT,
  tool_actions TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  timestamp TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_preferences (
  pref_key TEXT PRIMARY KEY,
  pref_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS instagram_reels (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  hook TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  voiceover_script TEXT NOT NULL DEFAULT '',
  subtitles TEXT NOT NULL DEFAULT '[]',
  visual_directions TEXT NOT NULL DEFAULT '',
  music_suggestion TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '[]',
  cover_concept TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ready_for_approval',
  scheduled_for TEXT,
  published_at TEXT,
  publish_note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS video_projects (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  topic TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en-US',
  title TEXT NOT NULL DEFAULT '',
  hook TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  voiceover_script TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '[]',
  storyboard TEXT NOT NULL DEFAULT '[]',
  voiceover_public_url TEXT,
  voiceover_duration_sec REAL,
  music_public_url TEXT,
  music_track_name TEXT,
  subtitles TEXT NOT NULL DEFAULT '[]',
  srt_public_url TEXT,
  whisper_engine TEXT,
  rendered_video_url TEXT,
  rendered_video_duration_sec REAL,
  rendered_width INTEGER,
  rendered_height INTEGER,
  stage TEXT NOT NULL DEFAULT 'draft',
  approved INTEGER NOT NULL DEFAULT 0,
  youtube_video_id TEXT,
  instagram_media_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_connections (
  provider TEXT PRIMARY KEY,
  account_label TEXT,
  account_id TEXT,
  scopes TEXT NOT NULL DEFAULT '[]',
  encrypted_access_token TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  expires_at TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
`;

const PG_SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  remind_at TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  notified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS meeting_notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  participants JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_notes TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'fact',
  mem_key TEXT NOT NULL,
  content TEXT NOT NULL,
  importance TEXT NOT NULL DEFAULT 'medium',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS youtube_channel_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idea',
  target_date TEXT,
  script_outline TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  views_target INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS youtube_video_notes (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  timestamps JSONB NOT NULL DEFAULT '[]'::jsonb,
  study_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  agent TEXT,
  gesture TEXT,
  expression TEXT,
  tool_actions JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_preferences (
  pref_key TEXT PRIMARY KEY,
  pref_value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS instagram_reels (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  hook TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  voiceover_script TEXT NOT NULL DEFAULT '',
  subtitles JSONB NOT NULL DEFAULT '[]'::jsonb,
  visual_directions TEXT NOT NULL DEFAULT '',
  music_suggestion TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  cover_concept TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ready_for_approval',
  scheduled_for TEXT,
  published_at TEXT,
  publish_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS video_projects (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  topic TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en-US',
  title TEXT NOT NULL DEFAULT '',
  hook TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  voiceover_script TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  storyboard JSONB NOT NULL DEFAULT '[]'::jsonb,
  voiceover_public_url TEXT,
  voiceover_duration_sec DOUBLE PRECISION,
  music_public_url TEXT,
  music_track_name TEXT,
  subtitles JSONB NOT NULL DEFAULT '[]'::jsonb,
  srt_public_url TEXT,
  whisper_engine TEXT,
  rendered_video_url TEXT,
  rendered_video_duration_sec DOUBLE PRECISION,
  rendered_width INTEGER,
  rendered_height INTEGER,
  stage TEXT NOT NULL DEFAULT 'draft',
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  youtube_video_id TEXT,
  instagram_media_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS oauth_connections (
  provider TEXT PRIMARY KEY,
  account_label TEXT,
  account_id TEXT,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  encrypted_access_token TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  expires_at TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

let pgPool: Pool | null = null;
let pgInitialized = false;
let sqliteDb: SqliteDatabase | null = null;

function isPostgresEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

async function getPgPool(): Promise<Pool> {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('localhost')
        ? undefined
        : { rejectUnauthorized: false },
    });
  }
  if (!pgInitialized) {
    await pgPool.query(PG_SCHEMA);
    pgInitialized = true;
  }
  return pgPool;
}

function resolveSqlitePath(): string {
  const custom = process.env.NOVA_SQLITE_PATH;
  if (custom) return custom;

  const projectDataDir = path.join(process.cwd(), 'data');
  try {
    fs.mkdirSync(projectDataDir, { recursive: true });
    return path.join(projectDataDir, 'nova.sqlite');
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'nova-data');
    fs.mkdirSync(fallbackDir, { recursive: true });
    return path.join(fallbackDir, 'nova.sqlite');
  }
}

function getSqlite(): SqliteDatabase {
  if (!sqliteDb) {
    const req = createRequire(import.meta.url);
    const { DatabaseSync } = req('node:sqlite') as {
      DatabaseSync: new (filePath: string) => SqliteDatabase;
    };
    const dbPath = resolveSqlitePath();
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec(SQLITE_SCHEMA);
    seedDefaultsIfEmpty(sqliteDb);
  }
  return sqliteDb;
}

function seedDefaultsIfEmpty(db: SqliteDatabase): void {
  const memCount = db.prepare('SELECT COUNT(*) as c FROM memories').get();
  if (Number(memCount?.c ?? 0) === 0) {
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO memories (id, category, mem_key, content, importance, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      'mem-default-1',
      'preference',
      'preferred_persona',
      'User prefers Neel (NOVA) to act as a sharp, proactive futuristic AI companion with concise actionable answers.',
      'high',
      now,
      now
    );
    db.prepare(
      'INSERT INTO memories (id, category, mem_key, content, importance, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      'mem-default-2',
      'preference',
      'supported_languages',
      'Primary languages: English and Hindi.',
      'medium',
      now,
      now
    );
  }
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export function getDatabaseBackendInfo(): { driver: 'postgresql' | 'sqlite'; persistent: boolean } {
  return isPostgresEnabled()
    ? { driver: 'postgresql', persistent: true }
    : { driver: 'sqlite', persistent: true };
}

// ---------- TASKS ----------
export async function listTasks(): Promise<TaskItem[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM tasks ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      status: r.status,
      priority: r.priority,
      dueDate: r.due_date,
      tags: parseJsonField<string[]>(r.tags, []),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    description: String(r.description ?? ''),
    status: (r.status as TaskItem['status']) ?? 'todo',
    priority: (r.priority as TaskItem['priority']) ?? 'medium',
    dueDate: r.due_date ? String(r.due_date) : null,
    tags: parseJsonField<string[]>(r.tags, []),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function createTask(input: {
  title: string;
  description?: string;
  priority?: TaskItem['priority'];
  dueDate?: string | null;
  tags?: string[];
}): Promise<TaskItem> {
  const now = new Date().toISOString();
  const item: TaskItem = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    description: (input.description ?? '').trim(),
    status: 'todo',
    priority: input.priority ?? 'medium',
    dueDate: input.dueDate ?? null,
    tags: input.tags ?? [],
    createdAt: now,
    updatedAt: now,
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO tasks (id, title, description, status, priority, due_date, tags, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        item.id,
        item.title,
        item.description,
        item.status,
        item.priority,
        item.dueDate,
        JSON.stringify(item.tags),
        item.createdAt,
        item.updatedAt,
      ]
    );
    return item;
  }

  const db = getSqlite();
  db.prepare(
    'INSERT INTO tasks (id, title, description, status, priority, due_date, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    item.id,
    item.title,
    item.description,
    item.status,
    item.priority,
    item.dueDate,
    JSON.stringify(item.tags),
    item.createdAt,
    item.updatedAt
  );
  return item;
}

export async function updateTask(
  id: string,
  patch: Partial<Pick<TaskItem, 'title' | 'description' | 'status' | 'priority' | 'dueDate' | 'tags'>>
): Promise<TaskItem | null> {
  const existing = (await listTasks()).find((t) => t.id === id);
  if (!existing) return null;

  const updated: TaskItem = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'UPDATE tasks SET title=$2, description=$3, status=$4, priority=$5, due_date=$6, tags=$7, updated_at=$8 WHERE id=$1',
      [
        id,
        updated.title,
        updated.description,
        updated.status,
        updated.priority,
        updated.dueDate ?? null,
        JSON.stringify(updated.tags),
        updated.updatedAt,
      ]
    );
    return updated;
  }

  const db = getSqlite();
  db.prepare(
    'UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=?, tags=?, updated_at=? WHERE id=?'
  ).run(
    updated.title,
    updated.description,
    updated.status,
    updated.priority,
    updated.dueDate ?? null,
    JSON.stringify(updated.tags),
    updated.updatedAt,
    id
  );
  return updated;
}

export async function deleteTask(id: string): Promise<boolean> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const res = await pool.query('DELETE FROM tasks WHERE id=$1', [id]);
    return (res.rowCount ?? 0) > 0;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM tasks WHERE id=?').run(id);
  return true;
}

// ---------- REMINDERS ----------
export async function listReminders(): Promise<ReminderItem[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM reminders ORDER BY remind_at ASC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      remindAt: r.remind_at,
      category: r.category,
      completed: Boolean(r.completed),
      notified: Boolean(r.notified),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM reminders ORDER BY remind_at ASC').all();
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    remindAt: String(r.remind_at),
    category: (r.category as ReminderItem['category']) ?? 'general',
    completed: Boolean(r.completed),
    notified: Boolean(r.notified),
    createdAt: String(r.created_at),
  }));
}

export async function createReminder(input: {
  title: string;
  remindAt: string;
  category?: ReminderItem['category'];
}): Promise<ReminderItem> {
  const item: ReminderItem = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    remindAt: input.remindAt,
    category: input.category ?? 'general',
    completed: false,
    notified: false,
    createdAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO reminders (id, title, remind_at, category, completed, notified, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [item.id, item.title, item.remindAt, item.category, false, false, item.createdAt]
    );
    return item;
  }
  const db = getSqlite();
  db.prepare(
    'INSERT INTO reminders (id, title, remind_at, category, completed, notified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(item.id, item.title, item.remindAt, item.category, 0, 0, item.createdAt);
  return item;
}

export async function toggleReminder(id: string, completed: boolean): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('UPDATE reminders SET completed=$2 WHERE id=$1', [id, completed]);
    return;
  }
  const db = getSqlite();
  db.prepare('UPDATE reminders SET completed=? WHERE id=?').run(completed ? 1 : 0, id);
}

export async function deleteReminder(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM reminders WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM reminders WHERE id=?').run(id);
}

// ---------- MEETING NOTES ----------
export async function listMeetingNotes(): Promise<MeetingNote[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM meeting_notes ORDER BY meeting_date DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      meetingDate: r.meeting_date,
      participants: parseJsonField<string[]>(r.participants, []),
      rawNotes: r.raw_notes,
      summary: r.summary,
      actionItems: parseJsonField<string[]>(r.action_items, []),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM meeting_notes ORDER BY meeting_date DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    meetingDate: String(r.meeting_date),
    participants: parseJsonField<string[]>(r.participants, []),
    rawNotes: String(r.raw_notes ?? ''),
    summary: String(r.summary ?? ''),
    actionItems: parseJsonField<string[]>(r.action_items, []),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function createMeetingNote(input: {
  title: string;
  meetingDate: string;
  participants: string[];
  rawNotes: string;
  summary?: string;
  actionItems?: string[];
}): Promise<MeetingNote> {
  const now = new Date().toISOString();
  const note: MeetingNote = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    meetingDate: input.meetingDate,
    participants: input.participants,
    rawNotes: input.rawNotes,
    summary: input.summary ?? '',
    actionItems: input.actionItems ?? [],
    createdAt: now,
    updatedAt: now,
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO meeting_notes (id, title, meeting_date, participants, raw_notes, summary, action_items, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        note.id,
        note.title,
        note.meetingDate,
        JSON.stringify(note.participants),
        note.rawNotes,
        note.summary,
        JSON.stringify(note.actionItems),
        note.createdAt,
        note.updatedAt,
      ]
    );
    return note;
  }
  const db = getSqlite();
  db.prepare(
    'INSERT INTO meeting_notes (id, title, meeting_date, participants, raw_notes, summary, action_items, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    note.id,
    note.title,
    note.meetingDate,
    JSON.stringify(note.participants),
    note.rawNotes,
    note.summary,
    JSON.stringify(note.actionItems),
    note.createdAt,
    note.updatedAt
  );
  return note;
}

export async function deleteMeetingNote(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM meeting_notes WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM meeting_notes WHERE id=?').run(id);
}

// ---------- LONG-TERM MEMORIES ----------
export async function listMemories(query?: string): Promise<MemoryItem[]> {
  let items: MemoryItem[];
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM memories ORDER BY updated_at DESC');
    items = rows.map((r) => ({
      id: r.id,
      category: r.category,
      key: r.mem_key,
      content: r.content,
      importance: r.importance,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  } else {
    const db = getSqlite();
    const rows = db.prepare('SELECT * FROM memories ORDER BY updated_at DESC').all();
    items = rows.map((r) => ({
      id: String(r.id),
      category: (r.category as MemoryItem['category']) ?? 'fact',
      key: String(r.mem_key),
      content: String(r.content),
      importance: (r.importance as MemoryItem['importance']) ?? 'medium',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  if (query && query.trim()) {
    const q = query.trim().toLowerCase();
    return items.filter(
      (m) =>
        m.key.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }
  return items;
}

export async function saveMemory(input: {
  category?: MemoryItem['category'];
  key: string;
  content: string;
  importance?: MemoryItem['importance'];
}): Promise<MemoryItem> {
  if (containsSensitiveSecret(input.content) || containsSensitiveSecret(input.key)) {
    throw new Error('Refused to store sensitive credentials, passwords, or API keys in memory.');
  }
  const now = new Date().toISOString();
  const item: MemoryItem = {
    id: crypto.randomUUID(),
    category: input.category ?? 'fact',
    key: input.key.trim(),
    content: input.content.trim(),
    importance: input.importance ?? 'medium',
    createdAt: now,
    updatedAt: now,
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO memories (id, category, mem_key, content, importance, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [item.id, item.category, item.key, item.content, item.importance, item.createdAt, item.updatedAt]
    );
    return item;
  }

  const db = getSqlite();
  db.prepare(
    'INSERT INTO memories (id, category, mem_key, content, importance, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(item.id, item.category, item.key, item.content, item.importance, item.createdAt, item.updatedAt);
  return item;
}

export async function updateMemory(
  id: string,
  patch: Partial<Pick<MemoryItem, 'category' | 'key' | 'content' | 'importance'>>
): Promise<MemoryItem | null> {
  if (patch.content && containsSensitiveSecret(patch.content)) {
    throw new Error('Refused to store sensitive credentials in memory.');
  }
  const existing = (await listMemories()).find((m) => m.id === id);
  if (!existing) return null;

  const updated: MemoryItem = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'UPDATE memories SET category=$2, mem_key=$3, content=$4, importance=$5, updated_at=$6 WHERE id=$1',
      [id, updated.category, updated.key, updated.content, updated.importance, updated.updatedAt]
    );
    return updated;
  }
  const db = getSqlite();
  db.prepare(
    'UPDATE memories SET category=?, mem_key=?, content=?, importance=?, updated_at=? WHERE id=?'
  ).run(updated.category, updated.key, updated.content, updated.importance, updated.updatedAt, id);
  return updated;
}

export async function deleteMemory(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM memories WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM memories WHERE id=?').run(id);
}

// ---------- YOUTUBE CHANNEL & STUDY NOTES ----------
export async function listYouTubeChannelItems(): Promise<YouTubeChannelItem[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM youtube_channel_items ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      targetDate: r.target_date,
      scriptOutline: r.script_outline,
      tags: parseJsonField<string[]>(r.tags, []),
      viewsTarget: r.views_target ?? undefined,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM youtube_channel_items ORDER BY created_at DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    status: (r.status as YouTubeChannelItem['status']) ?? 'idea',
    targetDate: r.target_date ? String(r.target_date) : null,
    scriptOutline: String(r.script_outline ?? ''),
    tags: parseJsonField<string[]>(r.tags, []),
    viewsTarget: typeof r.views_target === 'number' ? r.views_target : undefined,
    createdAt: String(r.created_at),
  }));
}

export async function createYouTubeChannelItem(input: {
  title: string;
  status?: YouTubeChannelItem['status'];
  targetDate?: string | null;
  scriptOutline?: string;
  tags?: string[];
  viewsTarget?: number;
}): Promise<YouTubeChannelItem> {
  const item: YouTubeChannelItem = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    status: input.status ?? 'idea',
    targetDate: input.targetDate ?? null,
    scriptOutline: input.scriptOutline ?? '',
    tags: input.tags ?? [],
    viewsTarget: input.viewsTarget,
    createdAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO youtube_channel_items (id, title, status, target_date, script_outline, tags, views_target, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        item.id,
        item.title,
        item.status,
        item.targetDate,
        item.scriptOutline,
        JSON.stringify(item.tags),
        item.viewsTarget ?? null,
        item.createdAt,
      ]
    );
    return item;
  }
  const db = getSqlite();
  db.prepare(
    'INSERT INTO youtube_channel_items (id, title, status, target_date, script_outline, tags, views_target, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    item.id,
    item.title,
    item.status,
    item.targetDate,
    item.scriptOutline,
    JSON.stringify(item.tags),
    item.viewsTarget ?? null,
    item.createdAt
  );
  return item;
}

export async function updateYouTubeChannelStatus(
  id: string,
  status: YouTubeChannelItem['status']
): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('UPDATE youtube_channel_items SET status=$2 WHERE id=$1', [id, status]);
    return;
  }
  const db = getSqlite();
  db.prepare('UPDATE youtube_channel_items SET status=? WHERE id=?').run(status, id);
}

export async function deleteYouTubeChannelItem(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM youtube_channel_items WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM youtube_channel_items WHERE id=?').run(id);
}

export async function listYouTubeVideoNotes(): Promise<YouTubeVideoNote[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM youtube_video_notes ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      videoId: r.video_id,
      title: r.title,
      url: r.url,
      summary: r.summary,
      timestamps: parseJsonField<string[]>(r.timestamps, []),
      studyNotes: r.study_notes,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM youtube_video_notes ORDER BY created_at DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    videoId: String(r.video_id),
    title: String(r.title),
    url: String(r.url),
    summary: String(r.summary ?? ''),
    timestamps: parseJsonField<string[]>(r.timestamps, []),
    studyNotes: String(r.study_notes ?? ''),
    createdAt: String(r.created_at),
  }));
}

export async function saveYouTubeVideoNote(input: {
  videoId: string;
  title: string;
  url: string;
  summary: string;
  timestamps: string[];
  studyNotes: string;
}): Promise<YouTubeVideoNote> {
  const note: YouTubeVideoNote = {
    id: crypto.randomUUID(),
    videoId: input.videoId,
    title: input.title,
    url: input.url,
    summary: input.summary,
    timestamps: input.timestamps,
    studyNotes: input.studyNotes,
    createdAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO youtube_video_notes (id, video_id, title, url, summary, timestamps, study_notes, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        note.id,
        note.videoId,
        note.title,
        note.url,
        note.summary,
        JSON.stringify(note.timestamps),
        note.studyNotes,
        note.createdAt,
      ]
    );
    return note;
  }

  const db = getSqlite();
  db.prepare(
    'INSERT INTO youtube_video_notes (id, video_id, title, url, summary, timestamps, study_notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    note.id,
    note.videoId,
    note.title,
    note.url,
    note.summary,
    JSON.stringify(note.timestamps),
    note.studyNotes,
    note.createdAt
  );
  return note;
}

// ---------- CHAT HISTORY ----------
export async function listChatMessages(limit = 40): Promise<ChatMessage[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query(
      'SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    return rows.reverse().map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      agent: r.agent ?? undefined,
      gesture: r.gesture ?? undefined,
      expression: r.expression ?? undefined,
      toolActions: parseJsonField(r.tool_actions, undefined),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db
    .prepare('SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT ?')
    .all(limit)
    .reverse();
  return rows.map((r) => ({
    id: String(r.id),
    role: r.role as ChatMessage['role'],
    content: String(r.content),
    agent: r.agent ? String(r.agent) : undefined,
    gesture: (r.gesture as ChatMessage['gesture']) ?? undefined,
    expression: (r.expression as ChatMessage['expression']) ?? undefined,
    toolActions: parseJsonField(r.tool_actions, undefined),
    createdAt: String(r.created_at),
  }));
}

export async function appendChatMessage(msg: ChatMessage): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO chat_messages (id, role, content, agent, gesture, expression, tool_actions, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        msg.id,
        msg.role,
        msg.content,
        msg.agent ?? null,
        msg.gesture ?? null,
        msg.expression ?? null,
        msg.toolActions ? JSON.stringify(msg.toolActions) : null,
        msg.createdAt,
      ]
    );
    return;
  }
  const db = getSqlite();
  db.prepare(
    'INSERT INTO chat_messages (id, role, content, agent, gesture, expression, tool_actions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    msg.id,
    msg.role,
    msg.content,
    msg.agent ?? null,
    msg.gesture ?? null,
    msg.expression ?? null,
    msg.toolActions ? JSON.stringify(msg.toolActions) : null,
    msg.createdAt
  );
}

export async function clearChatMessages(): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM chat_messages');
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM chat_messages').run();
}

// ---------- ACTIVITY LOGS ----------
export async function listActivityLogs(limit = 30): Promise<ActivityLogItem[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query(
      'SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT $1',
      [limit]
    );
    return rows.map((r) => ({
      id: r.id,
      agent: r.agent,
      action: r.action,
      status: r.status,
      detail: r.detail ?? undefined,
      timestamp: new Date(r.timestamp).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ?').all(limit);
  return rows.map((r) => ({
    id: String(r.id),
    agent: String(r.agent),
    action: String(r.action),
    status: r.status as ActivityLogItem['status'],
    detail: r.detail ? String(r.detail) : undefined,
    timestamp: String(r.timestamp),
  }));
}

export async function logActivity(entry: Omit<ActivityLogItem, 'id' | 'timestamp'>): Promise<ActivityLogItem> {
  const full: ActivityLogItem = {
    id: crypto.randomUUID(),
    agent: entry.agent,
    action: entry.action,
    status: entry.status,
    detail: entry.detail,
    timestamp: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO activity_logs (id, agent, action, status, detail, timestamp) VALUES ($1,$2,$3,$4,$5,$6)',
      [full.id, full.agent, full.action, full.status, full.detail ?? null, full.timestamp]
    );
    return full;
  }
  const db = getSqlite();
  db.prepare(
    'INSERT INTO activity_logs (id, agent, action, status, detail, timestamp) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(full.id, full.agent, full.action, full.status, full.detail ?? null, full.timestamp);
  return full;
}

// ---------- INSTAGRAM REELS ----------
export async function listInstagramReels(): Promise<InstagramReelItem[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM instagram_reels ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      hook: r.hook,
      script: r.script,
      voiceoverScript: r.voiceover_script,
      subtitles: parseJsonField<InstagramSubtitleCue[]>(r.subtitles, []),
      visualDirections: r.visual_directions,
      musicSuggestion: r.music_suggestion,
      caption: r.caption,
      hashtags: parseJsonField<string[]>(r.hashtags, []),
      coverConcept: r.cover_concept,
      status: r.status,
      scheduledFor: r.scheduled_for,
      publishedAt: r.published_at,
      publishNote: r.publish_note,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM instagram_reels ORDER BY created_at DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    topic: String(r.topic),
    hook: String(r.hook ?? ''),
    script: String(r.script ?? ''),
    voiceoverScript: String(r.voiceover_script ?? ''),
    subtitles: parseJsonField<InstagramSubtitleCue[]>(r.subtitles, []),
    visualDirections: String(r.visual_directions ?? ''),
    musicSuggestion: String(r.music_suggestion ?? ''),
    caption: String(r.caption ?? ''),
    hashtags: parseJsonField<string[]>(r.hashtags, []),
    coverConcept: String(r.cover_concept ?? ''),
    status: (r.status as InstagramReelItem['status']) ?? 'ready_for_approval',
    scheduledFor: r.scheduled_for ? String(r.scheduled_for) : null,
    publishedAt: r.published_at ? String(r.published_at) : null,
    publishNote: r.publish_note ? String(r.publish_note) : null,
    createdAt: String(r.created_at),
  }));
}

export async function createInstagramReel(
  input: Omit<InstagramReelItem, 'id' | 'createdAt'>
): Promise<InstagramReelItem> {
  const item: InstagramReelItem = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'INSERT INTO instagram_reels (id, topic, hook, script, voiceover_script, subtitles, visual_directions, music_suggestion, caption, hashtags, cover_concept, status, scheduled_for, published_at, publish_note, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',
      [
        item.id,
        item.topic,
        item.hook,
        item.script,
        item.voiceoverScript,
        JSON.stringify(item.subtitles),
        item.visualDirections,
        item.musicSuggestion,
        item.caption,
        JSON.stringify(item.hashtags),
        item.coverConcept,
        item.status,
        item.scheduledFor ?? null,
        item.publishedAt ?? null,
        item.publishNote ?? null,
        item.createdAt,
      ]
    );
    return item;
  }

  const db = getSqlite();
  db.prepare(
    'INSERT INTO instagram_reels (id, topic, hook, script, voiceover_script, subtitles, visual_directions, music_suggestion, caption, hashtags, cover_concept, status, scheduled_for, published_at, publish_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    item.id,
    item.topic,
    item.hook,
    item.script,
    item.voiceoverScript,
    JSON.stringify(item.subtitles),
    item.visualDirections,
    item.musicSuggestion,
    item.caption,
    JSON.stringify(item.hashtags),
    item.coverConcept,
    item.status,
    item.scheduledFor ?? null,
    item.publishedAt ?? null,
    item.publishNote ?? null,
    item.createdAt
  );
  return item;
}

export async function updateInstagramReelStatus(
  id: string,
  patch: Partial<
    Pick<InstagramReelItem, 'status' | 'scheduledFor' | 'publishedAt' | 'publishNote'>
  >
): Promise<void> {
  const existing = (await listInstagramReels()).find((r) => r.id === id);
  if (!existing) return;
  const next = { ...existing, ...patch };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      'UPDATE instagram_reels SET status=$2, scheduled_for=$3, published_at=$4, publish_note=$5 WHERE id=$1',
      [id, next.status, next.scheduledFor ?? null, next.publishedAt ?? null, next.publishNote ?? null]
    );
    return;
  }
  const db = getSqlite();
  db.prepare(
    'UPDATE instagram_reels SET status=?, scheduled_for=?, published_at=?, publish_note=? WHERE id=?'
  ).run(
    next.status,
    next.scheduledFor ?? null,
    next.publishedAt ?? null,
    next.publishNote ?? null,
    id
  );
}

export async function deleteInstagramReel(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM instagram_reels WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM instagram_reels WHERE id=?').run(id);
}

// ---------- VIDEO STUDIO PROJECTS ----------
export async function listVideoProjects(): Promise<VideoProject[]> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const { rows } = await pool.query('SELECT * FROM video_projects ORDER BY updated_at DESC');
    return rows.map((r) => ({
      id: r.id,
      brand: r.brand,
      topic: r.topic,
      language: r.language,
      title: r.title,
      hook: r.hook,
      script: r.script,
      voiceoverScript: r.voiceover_script,
      caption: r.caption,
      hashtags: parseJsonField<string[]>(r.hashtags, []),
      storyboard: parseJsonField<VideoStoryboardScene[]>(r.storyboard, []),
      voiceoverPublicUrl: r.voiceover_public_url,
      voiceoverDurationSec: r.voiceover_duration_sec,
      musicPublicUrl: r.music_public_url,
      musicTrackName: r.music_track_name,
      subtitles: parseJsonField<InstagramSubtitleCue[]>(r.subtitles, []),
      srtPublicUrl: r.srt_public_url,
      whisperEngine: r.whisper_engine,
      renderedVideoUrl: r.rendered_video_url,
      renderedVideoDurationSec: r.rendered_video_duration_sec,
      renderedWidth: r.rendered_width,
      renderedHeight: r.rendered_height,
      stage: r.stage as VideoStageStatus,
      approved: Boolean(r.approved),
      youtubeVideoId: r.youtube_video_id,
      instagramMediaId: r.instagram_media_id,
      lastError: r.last_error,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  const db = getSqlite();
  const rows = db.prepare('SELECT * FROM video_projects ORDER BY updated_at DESC').all();
  return rows.map((r) => ({
    id: String(r.id),
    brand: String(r.brand),
    topic: String(r.topic),
    language: (r.language as 'en-US' | 'hi-IN') ?? 'en-US',
    title: String(r.title ?? ''),
    hook: String(r.hook ?? ''),
    script: String(r.script ?? ''),
    voiceoverScript: String(r.voiceover_script ?? ''),
    caption: String(r.caption ?? ''),
    hashtags: parseJsonField<string[]>(r.hashtags, []),
    storyboard: parseJsonField<VideoStoryboardScene[]>(r.storyboard, []),
    voiceoverPublicUrl: r.voiceover_public_url ? String(r.voiceover_public_url) : null,
    voiceoverDurationSec:
      typeof r.voiceover_duration_sec === 'number' ? r.voiceover_duration_sec : null,
    musicPublicUrl: r.music_public_url ? String(r.music_public_url) : null,
    musicTrackName: r.music_track_name ? String(r.music_track_name) : null,
    subtitles: parseJsonField<InstagramSubtitleCue[]>(r.subtitles, []),
    srtPublicUrl: r.srt_public_url ? String(r.srt_public_url) : null,
    whisperEngine: r.whisper_engine ? String(r.whisper_engine) : null,
    renderedVideoUrl: r.rendered_video_url ? String(r.rendered_video_url) : null,
    renderedVideoDurationSec:
      typeof r.rendered_video_duration_sec === 'number' ? r.rendered_video_duration_sec : null,
    renderedWidth: typeof r.rendered_width === 'number' ? r.rendered_width : null,
    renderedHeight: typeof r.rendered_height === 'number' ? r.rendered_height : null,
    stage: (r.stage as VideoStageStatus) ?? 'draft',
    approved: Boolean(r.approved),
    youtubeVideoId: r.youtube_video_id ? String(r.youtube_video_id) : null,
    instagramMediaId: r.instagram_media_id ? String(r.instagram_media_id) : null,
    lastError: r.last_error ? String(r.last_error) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function getVideoProject(id: string): Promise<VideoProject | null> {
  const all = await listVideoProjects();
  return all.find((p) => p.id === id) ?? null;
}

export async function saveVideoProject(project: VideoProject): Promise<VideoProject> {
  const now = new Date().toISOString();
  const next: VideoProject = { ...project, updatedAt: now };

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO video_projects (
        id, brand, topic, language, title, hook, script, voiceover_script, caption,
        hashtags, storyboard, voiceover_public_url, voiceover_duration_sec, music_public_url,
        music_track_name, subtitles, srt_public_url, whisper_engine, rendered_video_url,
        rendered_video_duration_sec, rendered_width, rendered_height, stage, approved,
        youtube_video_id, instagram_media_id, last_error, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
      ON CONFLICT (id) DO UPDATE SET
        topic=EXCLUDED.topic, language=EXCLUDED.language, title=EXCLUDED.title, hook=EXCLUDED.hook,
        script=EXCLUDED.script, voiceover_script=EXCLUDED.voiceover_script, caption=EXCLUDED.caption,
        hashtags=EXCLUDED.hashtags, storyboard=EXCLUDED.storyboard,
        voiceover_public_url=EXCLUDED.voiceover_public_url,
        voiceover_duration_sec=EXCLUDED.voiceover_duration_sec,
        music_public_url=EXCLUDED.music_public_url, music_track_name=EXCLUDED.music_track_name,
        subtitles=EXCLUDED.subtitles, srt_public_url=EXCLUDED.srt_public_url,
        whisper_engine=EXCLUDED.whisper_engine, rendered_video_url=EXCLUDED.rendered_video_url,
        rendered_video_duration_sec=EXCLUDED.rendered_video_duration_sec,
        rendered_width=EXCLUDED.rendered_width, rendered_height=EXCLUDED.rendered_height,
        stage=EXCLUDED.stage, approved=EXCLUDED.approved,
        youtube_video_id=EXCLUDED.youtube_video_id, instagram_media_id=EXCLUDED.instagram_media_id,
        last_error=EXCLUDED.last_error, updated_at=EXCLUDED.updated_at`,
      [
        next.id,
        next.brand,
        next.topic,
        next.language,
        next.title,
        next.hook,
        next.script,
        next.voiceoverScript,
        next.caption,
        JSON.stringify(next.hashtags),
        JSON.stringify(next.storyboard),
        next.voiceoverPublicUrl ?? null,
        next.voiceoverDurationSec ?? null,
        next.musicPublicUrl ?? null,
        next.musicTrackName ?? null,
        JSON.stringify(next.subtitles),
        next.srtPublicUrl ?? null,
        next.whisperEngine ?? null,
        next.renderedVideoUrl ?? null,
        next.renderedVideoDurationSec ?? null,
        next.renderedWidth ?? null,
        next.renderedHeight ?? null,
        next.stage,
        next.approved,
        next.youtubeVideoId ?? null,
        next.instagramMediaId ?? null,
        next.lastError ?? null,
        next.createdAt,
        next.updatedAt,
      ]
    );
    return next;
  }

  const db = getSqlite();
  db.prepare(
    `INSERT INTO video_projects (
      id, brand, topic, language, title, hook, script, voiceover_script, caption,
      hashtags, storyboard, voiceover_public_url, voiceover_duration_sec, music_public_url,
      music_track_name, subtitles, srt_public_url, whisper_engine, rendered_video_url,
      rendered_video_duration_sec, rendered_width, rendered_height, stage, approved,
      youtube_video_id, instagram_media_id, last_error, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      topic=excluded.topic, language=excluded.language, title=excluded.title, hook=excluded.hook,
      script=excluded.script, voiceover_script=excluded.voiceover_script, caption=excluded.caption,
      hashtags=excluded.hashtags, storyboard=excluded.storyboard,
      voiceover_public_url=excluded.voiceover_public_url,
      voiceover_duration_sec=excluded.voiceover_duration_sec,
      music_public_url=excluded.music_public_url, music_track_name=excluded.music_track_name,
      subtitles=excluded.subtitles, srt_public_url=excluded.srt_public_url,
      whisper_engine=excluded.whisper_engine, rendered_video_url=excluded.rendered_video_url,
      rendered_video_duration_sec=excluded.rendered_video_duration_sec,
      rendered_width=excluded.rendered_width, rendered_height=excluded.rendered_height,
      stage=excluded.stage, approved=excluded.approved,
      youtube_video_id=excluded.youtube_video_id, instagram_media_id=excluded.instagram_media_id,
      last_error=excluded.last_error, updated_at=excluded.updated_at`
  ).run(
    next.id,
    next.brand,
    next.topic,
    next.language,
    next.title,
    next.hook,
    next.script,
    next.voiceoverScript,
    next.caption,
    JSON.stringify(next.hashtags),
    JSON.stringify(next.storyboard),
    next.voiceoverPublicUrl ?? null,
    next.voiceoverDurationSec ?? null,
    next.musicPublicUrl ?? null,
    next.musicTrackName ?? null,
    JSON.stringify(next.subtitles),
    next.srtPublicUrl ?? null,
    next.whisperEngine ?? null,
    next.renderedVideoUrl ?? null,
    next.renderedVideoDurationSec ?? null,
    next.renderedWidth ?? null,
    next.renderedHeight ?? null,
    next.stage,
    next.approved ? 1 : 0,
    next.youtubeVideoId ?? null,
    next.instagramMediaId ?? null,
    next.lastError ?? null,
    next.createdAt,
    next.updatedAt
  );
  return next;
}

export async function deleteVideoProject(id: string): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM video_projects WHERE id=$1', [id]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM video_projects WHERE id=?').run(id);
}

// ============================================================================
// ENCRYPTED OAUTH CONNECTIONS (Google: YouTube/Gmail/Calendar & Meta: Instagram)
// ============================================================================

export interface OAuthConnectionRecord {
  provider: OAuthProviderId;
  accountLabel: string | null;
  accountId: string | null;
  scopes: string[];
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  metadata: Record<string, unknown>;
  updatedAt: string;
}

export async function saveOAuthConnection(input: {
  provider: OAuthProviderId;
  accountLabel?: string | null;
  accountId?: string | null;
  scopes: string[];
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<OAuthConnectionPublic> {
  const now = new Date().toISOString();
  const encryptedAccess = encryptSecret(input.accessToken);
  const encryptedRefresh = input.refreshToken ? encryptSecret(input.refreshToken) : null;
  const metaJson = JSON.stringify(input.metadata ?? {});
  const scopesJson = JSON.stringify(input.scopes ?? []);

  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO oauth_connections (
        provider, account_label, account_id, scopes, encrypted_access_token,
        encrypted_refresh_token, expires_at, metadata, updated_at
      ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8::jsonb,$9)
      ON CONFLICT (provider) DO UPDATE SET
        account_label=COALESCE(EXCLUDED.account_label, oauth_connections.account_label),
        account_id=COALESCE(EXCLUDED.account_id, oauth_connections.account_id),
        scopes=EXCLUDED.scopes,
        encrypted_access_token=EXCLUDED.encrypted_access_token,
        encrypted_refresh_token=COALESCE(EXCLUDED.encrypted_refresh_token, oauth_connections.encrypted_refresh_token),
        expires_at=EXCLUDED.expires_at,
        metadata=EXCLUDED.metadata,
        updated_at=EXCLUDED.updated_at`,
      [
        input.provider,
        input.accountLabel ?? null,
        input.accountId ?? null,
        scopesJson,
        encryptedAccess,
        encryptedRefresh,
        input.expiresAt ?? null,
        metaJson,
        now,
      ]
    );
  } else {
    const db = getSqlite();
    db.prepare(
      `INSERT INTO oauth_connections (
        provider, account_label, account_id, scopes, encrypted_access_token,
        encrypted_refresh_token, expires_at, metadata, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(provider) DO UPDATE SET
        account_label=COALESCE(excluded.account_label, oauth_connections.account_label),
        account_id=COALESCE(excluded.account_id, oauth_connections.account_id),
        scopes=excluded.scopes,
        encrypted_access_token=excluded.encrypted_access_token,
        encrypted_refresh_token=COALESCE(excluded.encrypted_refresh_token, oauth_connections.encrypted_refresh_token),
        expires_at=excluded.expires_at,
        metadata=excluded.metadata,
        updated_at=excluded.updated_at`
    ).run(
      input.provider,
      input.accountLabel ?? null,
      input.accountId ?? null,
      scopesJson,
      encryptedAccess,
      encryptedRefresh,
      input.expiresAt ?? null,
      metaJson,
      now
    );
  }

  return {
    provider: input.provider,
    connected: true,
    accountLabel: input.accountLabel ?? null,
    accountId: input.accountId ?? null,
    scopes: input.scopes ?? [],
    expiresAt: input.expiresAt ?? null,
    updatedAt: now,
  };
}

export async function getOAuthConnectionTokens(
  provider: OAuthProviderId
): Promise<OAuthConnectionRecord | null> {
  let row: Record<string, unknown> | undefined;
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const res = await pool.query('SELECT * FROM oauth_connections WHERE provider=$1 LIMIT 1', [
      provider,
    ]);
    row = res.rows[0] as Record<string, unknown> | undefined;
  } else {
    const db = getSqlite();
    row = db.prepare('SELECT * FROM oauth_connections WHERE provider=? LIMIT 1').get(provider);
  }

  if (!row) return null;

  try {
    const accessToken = decryptSecret(String(row.encrypted_access_token));
    const refreshToken = row.encrypted_refresh_token
      ? decryptSecret(String(row.encrypted_refresh_token))
      : null;
    return {
      provider,
      accountLabel: row.account_label ? String(row.account_label) : null,
      accountId: row.account_id ? String(row.account_id) : null,
      scopes: parseJsonField<string[]>(row.scopes, []),
      accessToken,
      refreshToken,
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      metadata: parseJsonField<Record<string, unknown>>(row.metadata, {}),
      updatedAt: String(row.updated_at),
    };
  } catch {
    // Encryption secret rotated or corrupted row; treat as disconnected
    return null;
  }
}

export async function getOAuthConnectionPublic(
  provider: OAuthProviderId
): Promise<OAuthConnectionPublic | null> {
  let row: Record<string, unknown> | undefined;
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    const res = await pool.query(
      'SELECT provider, account_label, account_id, scopes, expires_at, updated_at FROM oauth_connections WHERE provider=$1 LIMIT 1',
      [provider]
    );
    row = res.rows[0] as Record<string, unknown> | undefined;
  } else {
    const db = getSqlite();
    row = db
      .prepare(
        'SELECT provider, account_label, account_id, scopes, expires_at, updated_at FROM oauth_connections WHERE provider=? LIMIT 1'
      )
      .get(provider);
  }
  if (!row) return null;
  return {
    provider,
    connected: true,
    accountLabel: row.account_label ? String(row.account_label) : null,
    accountId: row.account_id ? String(row.account_id) : null,
    scopes: parseJsonField<string[]>(row.scopes, []),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    updatedAt: String(row.updated_at),
  };
}

export async function deleteOAuthConnection(provider: OAuthProviderId): Promise<void> {
  if (isPostgresEnabled()) {
    const pool = await getPgPool();
    await pool.query('DELETE FROM oauth_connections WHERE provider=$1', [provider]);
    return;
  }
  const db = getSqlite();
  db.prepare('DELETE FROM oauth_connections WHERE provider=?').run(provider);
}
