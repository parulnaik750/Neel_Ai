import { NextResponse } from 'next/server';
import { z } from 'zod';
import { executeDesktopAgentCommand, pingDesktopAgent } from '@/lib/services/desktop-bridge';
import { logActivity } from '@/lib/db';

export const dynamic = 'force-dynamic';

const DesktopCommandSchema = z.object({
  action: z.string().min(1).max(80),
  params: z.record(z.unknown()).default({}),
  approved: z.boolean().default(false),
  desktopUrl: z.string().url().optional(),
});

const REQUIRES_APPROVAL = new Set([
  'delete_file',
  'overwrite_file',
  'run_command',
  'close_app',
  'lock_screen',
]);

export async function GET(req: Request) {
  const desktopUrl = new URL(req.url).searchParams.get('desktopUrl') ?? undefined;
  const status = await pingDesktopAgent(desktopUrl);
  return NextResponse.json({ status });
}

export async function POST(req: Request) {
  const parsed = DesktopCommandSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid desktop command payload.' }, { status: 400 });
  }

  const { action, params, approved, desktopUrl } = parsed.data;
  if (REQUIRES_APPROVAL.has(action) && !approved) {
    await logActivity({
      agent: 'DesktopAgent',
      action: `Blocked unapproved action: ${action}`,
      status: 'blocked',
    });
    return NextResponse.json(
      { error: `Action "${action}" requires explicit user approval.`, requiresApproval: true },
      { status: 403 }
    );
  }

  const res = await executeDesktopAgentCommand(action, params, desktopUrl);
  await logActivity({
    agent: 'DesktopAgent',
    action: `${action}`,
    status: res.ok ? 'success' : 'error',
    detail: res.error,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, result: res.result });
}
