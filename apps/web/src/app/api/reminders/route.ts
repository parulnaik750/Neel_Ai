import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createReminder,
  deleteReminder,
  listReminders,
  logActivity,
  toggleReminder,
} from '@/lib/db';

export const dynamic = 'force-dynamic';

const CreateReminderSchema = z.object({
  title: z.string().min(1).max(300),
  remindAt: z.string().min(4),
  category: z.enum(['general', 'meeting', 'task', 'health', 'finance']).optional(),
});

export async function GET() {
  const reminders = await listReminders();
  return NextResponse.json({ reminders });
}

export async function POST(req: Request) {
  const parsed = CreateReminderSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reminder payload' }, { status: 400 });
  }
  const reminder = await createReminder(parsed.data);
  await logActivity({
    agent: 'ReminderAgent',
    action: `Scheduled reminder: ${reminder.title}`,
    status: 'success',
  });
  return NextResponse.json({ reminder }, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as { id?: string; completed?: boolean };
  if (!body.id || typeof body.completed !== 'boolean') {
    return NextResponse.json({ error: 'Invalid reminder toggle' }, { status: 400 });
  }
  await toggleReminder(body.id, body.completed);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Reminder id required' }, { status: 400 });
  }
  await deleteReminder(id);
  return NextResponse.json({ ok: true });
}
