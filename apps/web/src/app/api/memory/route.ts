import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteMemory,
  listMemories,
  logActivity,
  saveMemory,
  updateMemory,
} from '@/lib/db';

export const dynamic = 'force-dynamic';

const CreateMemorySchema = z.object({
  category: z.enum(['preference', 'project', 'workflow', 'learning', 'fact']).optional(),
  key: z.string().min(1).max(120),
  content: z.string().min(1).max(2000),
  importance: z.enum(['low', 'medium', 'high']).optional(),
});

const PatchMemorySchema = z.object({
  id: z.string().min(1),
  category: z.enum(['preference', 'project', 'workflow', 'learning', 'fact']).optional(),
  key: z.string().min(1).max(120).optional(),
  content: z.string().min(1).max(2000).optional(),
  importance: z.enum(['low', 'medium', 'high']).optional(),
});

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') ?? undefined;
  const memories = await listMemories(q);
  return NextResponse.json({ memories });
}

export async function POST(req: Request) {
  const parsed = CreateMemorySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid memory payload' }, { status: 400 });
  }
  try {
    const memory = await saveMemory(parsed.data);
    await logActivity({
      agent: 'MemoryAgent',
      action: `Stored memory: ${memory.key}`,
      status: 'success',
    });
    return NextResponse.json({ memory }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Memory rejected' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const parsed = PatchMemorySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid memory update' }, { status: 400 });
  }
  try {
    const { id, ...patch } = parsed.data;
    const memory = await updateMemory(id, patch);
    if (!memory) {
      return NextResponse.json({ error: 'Memory not found' }, { status: 404 });
    }
    return NextResponse.json({ memory });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Update failed' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Memory id required' }, { status: 400 });
  }
  await deleteMemory(id);
  return NextResponse.json({ ok: true });
}
