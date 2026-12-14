import { NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteOAuthConnection, logActivity } from '@/lib/db';

const DisconnectSchema = z.object({
  provider: z.enum(['google', 'instagram']),
});

export async function POST(req: Request) {
  const parsed = DisconnectSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid provider.' }, { status: 400 });
  }

  await deleteOAuthConnection(parsed.data.provider);
  await logActivity({
    agent: 'AuthAgent',
    action: `Disconnected ${parsed.data.provider} OAuth credentials`,
    status: 'success',
  });

  return NextResponse.json({ ok: true, provider: parsed.data.provider });
}
