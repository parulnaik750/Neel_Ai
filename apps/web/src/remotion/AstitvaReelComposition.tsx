import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { InstagramSubtitleCue, VideoStoryboardScene } from '@nova/shared';

export type AstitvaReelProps = {
  title: string;
  hook: string;
  brand: string;
  storyboard: VideoStoryboardScene[];
  subtitles: InstagramSubtitleCue[];
  voiceoverUrl?: string | null;
  musicUrl?: string | null;
  durationSec: number;
};

const SceneVisualLayer: React.FC<{
  scene: VideoStoryboardScene;
  durationInFrames: number;
}> = ({ scene, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const scale =
    scene.motionStyle === 'zoom-in'
      ? interpolate(frame, [0, durationInFrames], [1.0, 1.16])
      : scene.motionStyle === 'pulse'
        ? 1.05 + Math.sin(frame / 12) * 0.03
        : 1.08;

  const translateY =
    scene.motionStyle === 'pan-up'
      ? interpolate(frame, [0, durationInFrames], [24, -24])
      : 0;

  const opacity = interpolate(
    frame,
    [0, 10, Math.max(12, durationInFrames - 10), durationInFrames],
    [0, 1, 1, 0.25],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const accent = scene.accentColor || '#00f0ff';

  return (
    <AbsoluteFill style={{ opacity, backgroundColor: '#05070c' }}>
      {/* Background Visual Asset or Procedural Psychology Canvas */}
      {scene.assetUrl ? (
        <AbsoluteFill
          style={{
            transform: `scale(${scale}) translateY(${translateY}px)`,
            filter: 'brightness(0.42) contrast(1.18) saturate(0.85)',
          }}
        >
          <Img
            src={scene.assetUrl}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% ${40 + Math.sin(frame / 20) * 8}%, ${accent}22 0%, #05070c 68%)`,
          }}
        />
      )}

      {/* Subtle Sci-Fi Neural Grid & Dark Vignette */}
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(0, 240, 255, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 255, 157, 0.04) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(5,5,8,0.72) 0%, rgba(5,5,8,0.18) 38%, rgba(5,5,8,0.88) 100%)',
        }}
      />

      {/* Animated Center Ring */}
      <div
        style={{
          position: 'absolute',
          top: 380,
          left: '50%',
          width: 440,
          height: 440,
          marginLeft: -220,
          borderRadius: '50%',
          border: `2px solid ${accent}44`,
          boxShadow: `0 0 60px ${accent}22`,
          transform: `scale(${0.92 + enter * 0.08}) rotate(${frame * 0.4}deg)`,
        }}
      />

      {/* Scene Kinetic Headline Card */}
      <div
        style={{
          position: 'absolute',
          top: 470,
          left: 72,
          right: 72,
          textAlign: 'center',
          transform: `translateY(${interpolate(enter, [0, 1], [32, 0])}px)`,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '8px 20px',
            borderRadius: 999,
            border: `1px solid ${accent}66`,
            backgroundColor: 'rgba(5, 10, 18, 0.75)',
            color: accent,
            fontFamily: 'monospace',
            fontSize: 22,
            letterSpacing: 3,
            marginBottom: 24,
          }}
        >
          SCENE 0{scene.index + 1}
        </div>
        <div
          style={{
            color: '#f4f8fb',
            fontFamily: 'sans-serif',
            fontWeight: 800,
            fontSize: 54,
            lineHeight: 1.2,
            textShadow: '0 6px 28px rgba(0,0,0,0.9)',
          }}
        >
          {scene.overlayText}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const AstitvaReelComposition: React.FC<AstitvaReelProps> = ({
  title,
  brand,
  storyboard,
  subtitles,
  voiceoverUrl,
  musicUrl,
  durationSec,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentSec = frame / fps;

  const activeCue = subtitles.find(
    (c) => currentSec >= c.startSec && currentSec <= c.endSec + 0.12
  );

  const progressPct = Math.min(100, Math.max(0, (frame / Math.max(1, durationInFrames)) * 100));

  return (
    <AbsoluteFill style={{ backgroundColor: '#050505' }}>
      {storyboard.map((scene, idx) => {
        const startFrame = Math.max(0, Math.floor(scene.startSec * fps));
        const endFrame = Math.max(
          startFrame + 15,
          Math.floor((scene.endSec || durationSec) * fps)
        );
        const dur = endFrame - startFrame;
        return (
          <Sequence key={scene.id || idx} from={startFrame} durationInFrames={dur}>
            <SceneVisualLayer scene={scene} durationInFrames={dur} />
          </Sequence>
        );
      })}

      {/* Persistent Brand Header */}
      <div
        style={{
          position: 'absolute',
          top: 90,
          left: 60,
          right: 60,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            fontFamily: 'monospace',
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 3,
            color: '#00f0ff',
            backgroundColor: 'rgba(5, 8, 14, 0.78)',
            padding: '10px 22px',
            borderRadius: 999,
            border: '1px solid rgba(0, 240, 255, 0.35)',
          }}
        >
          {brand.toUpperCase()}
        </div>
        <div
          style={{
            fontFamily: 'monospace',
            fontSize: 20,
            color: '#00ff9d',
          }}
        >
          {title.slice(0, 22)}
        </div>
      </div>

      {/* Synchronized Whisper Subtitles */}
      {activeCue && (
        <div
          style={{
            position: 'absolute',
            bottom: 240,
            left: 56,
            right: 56,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              backgroundColor: 'rgba(4, 7, 12, 0.86)',
              border: '2px solid rgba(0, 240, 255, 0.5)',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.8)',
              borderRadius: 20,
              padding: '18px 30px',
              color: '#ffffff',
              fontFamily: 'sans-serif',
              fontWeight: 800,
              fontSize: 44,
              lineHeight: 1.25,
              textAlign: 'center',
            }}
          >
            {activeCue.text}
          </div>
        </div>
      )}

      {/* Progress Bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 70,
          left: 60,
          right: 60,
          height: 8,
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.14)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #00f0ff, #00ff9d)',
          }}
        />
      </div>

      {voiceoverUrl && <Audio src={voiceoverUrl} volume={1} />}
      {musicUrl && <Audio src={musicUrl} volume={0.14} />}
    </AbsoluteFill>
  );
};
