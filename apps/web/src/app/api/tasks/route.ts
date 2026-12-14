import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createTask, deleteTask, listTasks, logActivity, updateTask } from '@/lib/db';

export const dynamic = 'force-dynamic';

const CreateTaskSchema = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(2000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const PatchTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(300).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.string().nullable().optional(),
});

export async function GET() {
  const tasks = await listTasks();
  return NextResponse.json({ tasks });
}

export async function POST(req: Request) {
  const parsed = CreateTaskSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid task payload' }, { status: 400 });
  }
  const task = await createTask(parsed.data);
  await logActivity({
    agent: 'TaskAgent',
    action: `Created task: ${task.title}`,
    status: 'success',
  });
  return NextResponse.json({ task }, { status: 201 });
}

export async function PATCH(req: Request) {
  const parsed = PatchTaskSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid task update' }, { status: 400 });
  }
  const { id, ...patch } = parsed.data;
  const task = await updateTask(id, patch);
  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }
  return NextResponse.json({ task });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Task id required' }, { status: 400 });
  }
  await deleteTask(id);
  return NextResponse.json({ ok: true });
}
