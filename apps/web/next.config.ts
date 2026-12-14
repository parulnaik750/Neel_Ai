import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@nova/shared', 'three'],
  serverExternalPackages: [
    'pg',
    '@remotion/bundler',
    '@remotion/renderer',
    'esbuild',
    'ffmpeg-static',
    'ffprobe-static',
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
