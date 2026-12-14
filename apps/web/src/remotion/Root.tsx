import React from 'react';
import { Composition } from 'remotion';
import { AstitvaReelComposition, type AstitvaReelProps } from './AstitvaReelComposition';

const DEFAULT_PROPS: AstitvaReelProps = {
  title: 'Astitva Psychology',
  hook: 'Why your brain sabotages consistency',
  brand: 'Astitva // Psychology',
  storyboard: [
    {
      id: 'scene-1',
      index: 0,
      startSec: 0,
      endSec: 5,
      narration: 'Your brain prefers familiar discomfort over unfamiliar growth.',
      overlayText: 'Why Your Brain Resists Change',
      visualQuery: 'mind psychology dark',
      motionStyle: 'zoom-in',
      accentColor: '#00f0ff',
      assetType: 'procedural',
    },
  ],
  subtitles: [{ startSec: 0, endSec: 4.5, text: 'Your brain prefers familiar discomfort.' }],
  voiceoverUrl: null,
  musicUrl: null,
  durationSec: 5,
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="AstitvaReel"
      component={AstitvaReelComposition as unknown as React.ComponentType<Record<string, unknown>>}
      durationInFrames={150}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={DEFAULT_PROPS as unknown as Record<string, unknown>}
      calculateMetadata={({ props }) => {
        const dur = Math.max(4, Number((props as AstitvaReelProps).durationSec || 5));
        return {
          durationInFrames: Math.ceil(dur * 30),
          fps: 30,
          width: 1080,
          height: 1920,
        };
      }}
    />
  );
};
