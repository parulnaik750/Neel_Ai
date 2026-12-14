export interface DesktopAgentStatus {
  reachable: boolean;
  url: string;
  hostname?: string;
  os?: string;
  cpuPercent?: number;
  ramPercent?: number;
  uptimeSeconds?: number;
  capabilities?: string[];
  error?: string;
}

export function getDesktopAgentConfig(customUrl?: string): { url: string; secret: string } {
  const url = (customUrl ?? process.env.NOVA_AGENT_DEFAULT_URL ?? 'http://127.0.0.1:8765').replace(
    /\/+$/,
    ''
  );
  const secret = process.env.NOVA_AGENT_SHARED_SECRET ?? '';
  return { url, secret };
}

export async function pingDesktopAgent(customUrl?: string): Promise<DesktopAgentStatus> {
  const { url, secret } = getDesktopAgentConfig(customUrl);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${url}/health`, {
      headers: secret ? { 'x-nova-token': secret } : undefined,
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        reachable: false,
        url,
        error: `Desktop agent responded with HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      hostname?: string;
      os?: string;
      cpu_percent?: number;
      ram_percent?: number;
      uptime_seconds?: number;
      capabilities?: string[];
    };

    return {
      reachable: true,
      url,
      hostname: data.hostname,
      os: data.os,
      cpuPercent: data.cpu_percent,
      ramPercent: data.ram_percent,
      uptimeSeconds: data.uptime_seconds,
      capabilities: data.capabilities ?? [],
    };
  } catch (err) {
    return {
      reachable: false,
      url,
      error:
        err instanceof Error
          ? err.name === 'AbortError'
            ? 'Desktop agent timed out (not running locally).'
            : err.message
          : 'Desktop agent unreachable.',
    };
  }
}

export async function executeDesktopAgentCommand(
  action: string,
  params: Record<string, unknown>,
  customUrl?: string
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const { url, secret } = getDesktopAgentConfig(customUrl);
  if (!secret) {
    return {
      ok: false,
      error: 'NOVA_AGENT_SHARED_SECRET is not configured on the server.',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${url}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-nova-token': secret,
      },
      body: JSON.stringify({ action, params }),
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    const data = (await res.json()) as { ok?: boolean; result?: unknown; detail?: string };
    if (!res.ok) {
      return { ok: false, error: data.detail ?? `Agent error HTTP ${res.status}` };
    }
    return { ok: Boolean(data.ok ?? true), result: data.result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to contact Windows Desktop Agent.',
    };
  }
}
