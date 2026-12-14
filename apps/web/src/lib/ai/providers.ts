import { GoogleGenAI } from '@google/genai';
import type { AIProviderId } from '@nova/shared';

export interface ProviderMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ProviderRequest {
  provider?: AIProviderId;
  model?: string;
  systemPrompt: string;
  messages: ProviderMessage[];
  temperature?: number;
  jsonMode?: boolean;
}

export interface ProviderResponse {
  text: string;
  provider: AIProviderId;
  model: string;
}

export function getProviderAvailability(): Record<AIProviderId, boolean> {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
  };
}

export async function generateAIResponse(req: ProviderRequest): Promise<ProviderResponse> {
  const provider: AIProviderId = req.provider ?? 'gemini';

  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    const configuredModel = process.env.GEMINI_MODEL?.trim();
    const primaryModel =
      req.model ??
      (configuredModel && configuredModel !== 'gemini-2.5-flash'
        ? configuredModel
        : 'gemini-3.5-flash-lite');
    const ai = new GoogleGenAI({ apiKey });

    const contents = req.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const runGemini = async (modelName: string) =>
      ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction: req.systemPrompt,
          temperature: req.temperature ?? 0.6,
          ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      });

    const attemptSequence = [
      primaryModel,
      'gemini-3.5-flash-lite',
      'gemini-3-flash-preview',
      primaryModel,
    ];

    let activeModel = primaryModel;
    let response;
    let lastErr: unknown = null;

    for (let i = 0; i < attemptSequence.length; i += 1) {
      const candidate = attemptSequence[i];
      try {
        activeModel = candidate;
        response = await runGemini(candidate);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const retryable =
          msg.includes('NOT_FOUND') ||
          msg.includes('404') ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('429') ||
          msg.includes('no longer available');
        if (!retryable) {
          throw err;
        }
        if (i < attemptSequence.length - 1) {
          await new Promise((r) => setTimeout(r, 450 * (i + 1)));
        }
      }
    }

    if (lastErr || !response) {
      throw lastErr instanceof Error ? lastErr : new Error('Gemini provider unavailable.');
    }

    const text = response.text?.trim() ?? '';
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }
    return { text, provider: 'gemini', model: activeModel };
  }

  if (provider === 'openai' || provider === 'openrouter') {
    const isOpenRouter = provider === 'openrouter';
    const apiKey = isOpenRouter
      ? process.env.OPENROUTER_API_KEY?.trim()
      : process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(`${provider.toUpperCase()} API key is not configured on the server.`);
    }
    const endpoint = isOpenRouter
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : 'https://api.openai.com/v1/chat/completions';
    const model =
      req.model ?? (isOpenRouter ? 'google/gemini-2.5-flash' : 'gpt-4o-mini');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: req.temperature ?? 0.6,
        messages: [
          { role: 'system', content: req.systemPrompt },
          ...req.messages.filter((m) => m.role !== 'system'),
        ],
        ...(req.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`${provider} error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    return { text, provider, model };
  }

  // Anthropic Claude
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured on the server.');
  }
  const model = req.model ?? 'claude-3-5-sonnet-latest';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      system: req.systemPrompt,
      messages: req.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role, content: m.content })),
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === 'text')?.text?.trim() ?? '';
  return { text, provider: 'anthropic', model };
}
