import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { promisify } from 'node:util';
import type { InstagramSubtitleCue } from '@nova/shared';

const execFileAsync = promisify(execFile);

export interface MediaProbeInfo {
  durationSec: number;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
}

function resolveBinary(pkgName: 'ffmpeg-static' | 'ffprobe-static'): string {
  const req = createRequire(import.meta.url);
  if (pkgName === 'ffmpeg-static') {
    const p = req('ffmpeg-static') as string | null;
    if (p && fs.existsSync(p)) return p;
    const fallback = path.resolve(process.cwd(), '../../node_modules/ffmpeg-static/ffmpeg.exe');
    if (fs.existsSync(fallback)) return fallback;
    return 'ffmpeg';
  }
  const mod = req('ffprobe-static') as { path?: string };
  if (mod?.path && fs.existsSync(mod.path)) return mod.path;
  const fallback = path.resolve(
    process.cwd(),
    '../../node_modules/ffprobe-static/bin/win32/x64/ffprobe.exe'
  );
  if (fs.existsSync(fallback)) return fallback;
  return 'ffprobe';
}

export function getFfmpegPath(): string {
  return resolveBinary('ffmpeg-static');
}

export function getFfprobePath(): string {
  return resolveBinary('ffprobe-static');
}

export async function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  const ffprobe = getFfprobePath();
  const { stdout } = await execFileAsync(ffprobe, [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
    }>;
  };
  const streams = parsed.streams ?? [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');
  return {
    durationSec: Number(parsed.format?.duration ?? 0),
    width: vStream?.width ?? null,
    height: vStream?.height ?? null,
    hasVideo: Boolean(vStream),
    hasAudio: Boolean(aStream),
  };
}

/**
 * Generates a 100% copyright-free warm ambient minor-ninth pad using FFmpeg synthesis.
 */
export async function generateAmbientMusicBed(
  outPath: string,
  durationSec: number
): Promise<void> {
  const ffmpeg = getFfmpegPath();
  const dur = Math.max(4, Math.ceil(durationSec) + 1);
  const fadeOutStart = Math.max(1, dur - 1.8);

  const expr =
    '0.18*sin(2*PI*146.83*t)*(0.7+0.3*sin(2*PI*0.18*t))+' +
    '0.14*sin(2*PI*220.00*t)*(0.7+0.3*cos(2*PI*0.13*t))+' +
    '0.12*sin(2*PI*261.63*t)+' +
    '0.10*sin(2*PI*329.63*t)+' +
    '0.08*sin(2*PI*392.00*t)';

  await execFileAsync(ffmpeg, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='${expr}':s=44100:d=${dur}`,
    '-af',
    `lowpass=f=950,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=1.5`,
    '-c:a',
    'libmp3lame',
    '-b:a',
    '128k',
    outPath,
  ]);
}

/**
 * Runs local Python faster-whisper transcription on the voiceover file.
 */
export async function runWhisperTranscription(
  audioPath: string,
  language: 'en-US' | 'hi-IN'
): Promise<{ engine: string; segments: InstagramSubtitleCue[] }> {
  const scriptPath = path.resolve(process.cwd(), 'scripts/whisper_transcribe.py');
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Whisper script missing at ${scriptPath}`);
  }

  const { stdout } = await execFileAsync('python', [scriptPath, audioPath, language], {
    timeout: 180_000,
    maxBuffer: 4 * 1024 * 1024,
  });

  const parsed = JSON.parse(stdout) as {
    engine?: string;
    segments?: InstagramSubtitleCue[];
    error?: string;
  };
  if (parsed.error) {
    throw new Error(parsed.error);
  }
  return {
    engine: parsed.engine ?? 'faster-whisper',
    segments: Array.isArray(parsed.segments) ? parsed.segments : [],
  };
}

export function formatSrt(cues: InstagramSubtitleCue[]): string {
  const toTs = (sec: number) => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const secs = Math.floor(sec % 60);
    const ms = Math.floor((sec - Math.floor(sec)) * 1000);
    const pad = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
  };
  return cues
    .map((c, idx) => `${idx + 1}\n${toTs(c.startSec)} --> ${toTs(c.endSec)}\n${c.text}\n`)
    .join('\n');
}

/**
 * Mixes Remotion-rendered 1080x1920 video with ElevenLabs voiceover and ducked background music.
 */
export async function muxVideoWithAudio(params: {
  silentVideoPath: string;
  voiceoverPath: string;
  musicPath: string;
  outPath: string;
}): Promise<MediaProbeInfo> {
  const ffmpeg = getFfmpegPath();
  await execFileAsync(
    ffmpeg,
    [
      '-y',
      '-i',
      params.silentVideoPath,
      '-i',
      params.voiceoverPath,
      '-i',
      params.musicPath,
      '-filter_complex',
      '[1:a]volume=1.05[vo];[2:a]volume=0.16[bg];[vo][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]',
      '-map',
      '0:v:0',
      '-map',
      '[aout]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      '-shortest',
      params.outPath,
    ],
    { timeout: 120_000 }
  );

  return probeMedia(params.outPath);
}
