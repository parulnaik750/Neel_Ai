import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/security/sanitize';

const DEFAULT_PREMADE_ELEVENLABS_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb';

const TtsSchema = z.object({
  text: z.string().min(1).max(3000),
  voiceId: z.string().max(80).optional(),
  speed: z.number().min(0.7).max(1.3).optional(),
  language: z.enum(['en-US', 'hi-IN']).optional(),
});

async function synthesizeWithElevenLabs(apiKey: string, voiceId: string, text: string) {
  return fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.78,
          style: 0.35,
          use_speaker_boost: true,
        },
      }),
    }
  );
}

function splitSpeechChunks(text: string, maxLen = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.split(/(?<=[।.!?])\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.filter(Boolean);
}

async function synthesizeFreeHindiEnglishMp3(
  text: string,
  language: 'en-US' | 'hi-IN'
): Promise<Buffer | null> {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const tl = hasDevanagari || language === 'hi-IN' ? 'hi' : 'en';
  const chunks = splitSpeechChunks(text, 180).slice(0, 10);
  const buffers: Buffer[] = [];

  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      chunk
    )}&tl=${tl}&client=tw-ob`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }

  return buffers.length > 0 ? Buffer.concat(buffers) : null;
}

export async function POST(req: Request) {
  const rate = checkRateLimit('api:tts', 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'TTS rate limit exceeded.' }, { status: 429 });
  }

  try {
    const json = await req.json();
    const parsed = TtsSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid TTS input.' }, { status: 400 });
    }

    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    const language = parsed.data.language ?? 'hi-IN';
    let fallbackWarning = '';

    if (apiKey) {
      const requestedVoiceId =
        parsed.data.voiceId?.trim() ||
        process.env.ELEVENLABS_VOICE_ID?.trim() ||
        DEFAULT_PREMADE_ELEVENLABS_VOICE_ID;

      let elevenRes = await synthesizeWithElevenLabs(apiKey, requestedVoiceId, parsed.data.text);

      if (elevenRes.status === 402 && requestedVoiceId !== DEFAULT_PREMADE_ELEVENLABS_VOICE_ID) {
        elevenRes = await synthesizeWithElevenLabs(
          apiKey,
          DEFAULT_PREMADE_ELEVENLABS_VOICE_ID,
          parsed.data.text
        );
        if (elevenRes.ok) {
          fallbackWarning =
            'Configured library Voice ID requires a paid ElevenLabs plan; using premade ElevenLabs voice.';
        }
      }

      if (elevenRes.ok) {
        const audioBuffer = await elevenRes.arrayBuffer();
        const headers: Record<string, string> = {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
        };
        if (fallbackWarning) {
          headers['X-Nova-Voice-Warning'] = fallbackWarning;
        }
        return new NextResponse(audioBuffer, { status: 200, headers });
      }

      const errText = await elevenRes.text().catch(() => '');
      fallbackWarning = errText.includes('quota_exceeded')
        ? 'ElevenLabs credits exhausted (0 remaining); switched automatically to free Hindi/English voice.'
        : `ElevenLabs unavailable (${elevenRes.status}); switched automatically to free Hindi/English voice.`;
    } else {
      fallbackWarning = 'ELEVENLABS_API_KEY not set; using free Hindi/English voice.';
    }

    // Free multilingual MP3 fallback so Hindi & English voice ALWAYS speaks even when ElevenLabs quota runs out
    const freeMp3 = await synthesizeFreeHindiEnglishMp3(parsed.data.text, language);
    if (freeMp3) {
      return new NextResponse(new Uint8Array(freeMp3), {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
          'X-Nova-Voice-Fallback': 'free-tts',
          'X-Nova-Voice-Warning': fallbackWarning,
        },
      });
    }

    return NextResponse.json({ error: fallbackWarning || 'TTS synthesis failed.' }, { status: 502 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'TTS request failed' },
      { status: 500 }
    );
  }
}
