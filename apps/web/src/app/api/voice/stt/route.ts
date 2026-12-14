import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { checkRateLimit } from '@/lib/security/sanitize';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rate = checkRateLimit('api:stt', 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'STT rate limit exceeded.' }, { status: 429 });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: 'GEMINI_API_KEY not configured.' }, { status: 503 });
  }

  try {
    const form = await req.formData();
    const audioFile = form.get('audio');
    const language = String(form.get('language') ?? 'hi-IN');

    if (!(audioFile instanceof Blob) || audioFile.size < 400) {
      return NextResponse.json({ transcript: '' });
    }
    if (audioFile.size > 8 * 1024 * 1024) {
      return NextResponse.json({ error: 'Audio clip too large.' }, { status: 400 });
    }

    const arrayBuf = await audioBuf(audioFile);
    const base64 = Buffer.from(arrayBuf).toString('base64');
    const rawMime = (audioFile.type || 'audio/webm').split(';')[0].trim();
    const mimeType = rawMime.startsWith('audio/') ? rawMime : 'audio/webm';

    const ai = new GoogleGenAI({ apiKey });
    const configuredModel = process.env.GEMINI_MODEL?.trim();
    const model =
      configuredModel && configuredModel !== 'gemini-2.5-flash'
        ? configuredModel
        : 'gemini-3.5-flash-lite';

    const prompt =
      language === 'hi-IN'
        ? 'Transcribe the exact spoken Hindi, Hinglish, or English user command from this audio. Write Hindi words in clean Devanagari script and English tech words normally. Output ONLY the transcribed words. If there is no clear human speech (only silence or background noise), output exactly: [SILENCE]'
        : 'Transcribe the exact spoken English or Hindi user command from this audio. Output ONLY the transcribed words. If there is no clear human speech (only silence or background noise), output exactly: [SILENCE]';

    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64 } },
          ],
        },
      ],
      config: { temperature: 0.1 },
    });

    const text = (response.text ?? '').trim();
    if (!text || text === '[SILENCE]' || /^\[?silence\]?$/i.test(text)) {
      return NextResponse.json({ transcript: '' });
    }

    return NextResponse.json({ transcript: text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'STT transcription failed' },
      { status: 500 }
    );
  }
}

async function audioBuf(blob: Blob): Promise<ArrayBuffer> {
  return blob.arrayBuffer();
}
