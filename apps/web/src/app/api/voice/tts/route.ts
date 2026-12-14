import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/security/sanitize';

const DEFAULT_PREMADE_ELEVENLABS_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb'; // George (Premade Multilingual)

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

export async function POST(req: Request) {
  const rate = checkRateLimit('api:tts', 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'TTS rate limit exceeded.' }, { status: 429 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'ELEVENLABS_API_KEY is not configured on the server.' },
      { status: 503 }
    );
  }

  try {
    const json = await req.json();
    const parsed = TtsSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid TTS input.' }, { status: 400 });
    }

    const requestedVoiceId =
      parsed.data.voiceId?.trim() ||
      process.env.ELEVENLABS_VOICE_ID?.trim() ||
      DEFAULT_PREMADE_ELEVENLABS_VOICE_ID;

    let elevenRes = await synthesizeWithElevenLabs(apiKey, requestedVoiceId, parsed.data.text);
    let fallbackNote = '';

    // Free-tier ElevenLabs keys return 402 for Voice Library voices; automatically fall back to premade voice
    if (elevenRes.status === 402 && requestedVoiceId !== DEFAULT_PREMADE_ELEVENLABS_VOICE_ID) {
      elevenRes = await synthesizeWithElevenLabs(
        apiKey,
        DEFAULT_PREMADE_ELEVENLABS_VOICE_ID,
        parsed.data.text
      );
      if (elevenRes.ok) {
        fallbackNote =
          'Configured library Voice ID requires a paid ElevenLabs plan (HTTP 402); playing premade ElevenLabs voice instead.';
      }
    }

    if (!elevenRes.ok) {
      const errText = await elevenRes.text();
      return NextResponse.json(
        { error: `ElevenLabs error (${elevenRes.status}): ${errText.slice(0, 220)}` },
        { status: elevenRes.status }
      );
    }

    const audioBuffer = await elevenRes.arrayBuffer();
    const headers: Record<string, string> = {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'no-store',
    };
    if (fallbackNote) {
      headers['X-Nova-Voice-Fallback'] = DEFAULT_PREMADE_ELEVENLABS_VOICE_ID;
      headers['X-Nova-Voice-Warning'] = fallbackNote;
    }

    return new NextResponse(audioBuffer, {
      status: 200,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'TTS request failed' },
      { status: 500 }
    );
  }
}
