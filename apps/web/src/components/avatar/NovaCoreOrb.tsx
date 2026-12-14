'use client';

import React, { useEffect, useRef } from 'react';
import type { AvatarSettings, AvatarState } from '@nova/shared';

interface NovaCoreOrbProps {
  state: AvatarState;
  mouthOpenness: number;
  audioEnergy: number;
  settings: AvatarSettings;
}

interface Palette {
  coreHot: string;
  coreMid: string;
  coreOuter: string;
  ringPrimary: string;
  ringSecondary: string;
  glowRgba: string;
}

function getPalette(state: AvatarState): Palette {
  if (state === 'listening') {
    return {
      coreHot: '#eafff8',
      coreMid: '#00ff9d',
      coreOuter: 'rgba(0, 240, 255, 0.0)',
      ringPrimary: '#00ff9d',
      ringSecondary: '#00d8ff',
      glowRgba: '0, 255, 157',
    };
  }
  if (state === 'thinking' || state === 'acting') {
    return {
      coreHot: '#fff3e6',
      coreMid: '#ff7a29',
      coreOuter: 'rgba(255, 42, 75, 0.0)',
      ringPrimary: '#ff6a2b',
      ringSecondary: '#ff2a4b',
      glowRgba: '255, 106, 43',
    };
  }
  if (state === 'speaking') {
    return {
      coreHot: '#ffffff',
      coreMid: '#38bdf8',
      coreOuter: 'rgba(0, 216, 255, 0.0)',
      ringPrimary: '#00f0ff',
      ringSecondary: '#60a5fa',
      glowRgba: '0, 240, 255',
    };
  }
  return {
    coreHot: '#e0f7ff',
    coreMid: '#0ea5e9',
    coreOuter: 'rgba(0, 140, 255, 0.0)',
    ringPrimary: '#00d8ff',
    ringSecondary: '#2563eb',
    glowRgba: '0, 216, 255',
  };
}

interface Particle {
  angle: number;
  dist: number;
  speed: number;
  size: number;
  alpha: number;
}

/**
 * Blurry glowing concentric HUD core orb inspired by futuristic holographic AI cores.
 * No humanoid or cartoon geometry — pure soft plasma blur + rotating segmented HUD rings.
 */
export function NovaCoreOrb({
  state,
  mouthOpenness,
  audioEnergy,
  settings,
}: NovaCoreOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ state, mouthOpenness, audioEnergy, settings });

  useEffect(() => {
    propsRef.current = { state, mouthOpenness, audioEnergy, settings };
  }, [state, mouthOpenness, audioEnergy, settings]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles: Particle[] = Array.from({ length: 34 }, (_, i) => ({
      angle: (i / 34) * Math.PI * 2,
      dist: 0.32 + ((i * 19) % 100) / 170,
      speed: 0.08 + ((i * 7) % 10) * 0.02,
      size: 1.4 + ((i * 3) % 4),
      alpha: 0.25 + ((i * 11) % 60) / 100,
    }));

    let rafId = 0;
    let lastTime = performance.now();
    let rot1 = 0;
    let rot2 = 0;
    let rot3 = 0;
    let rot4 = 0;
    let smoothEnergy = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, propsRef.current.settings.quality === 'low' ? 1 : 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w > 0 && h > 0) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    const drawSegmentedRing = (
      cx: number,
      cy: number,
      radius: number,
      segments: number,
      gapRatio: number,
      lineWidth: number,
      rotation: number,
      color: string,
      alpha: number,
      blurPx: number
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation);
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.shadowColor = color;
      ctx.shadowBlur = blurPx;

      const step = (Math.PI * 2) / segments;
      const arcLen = step * (1 - gapRatio);
      for (let i = 0; i < segments; i += 1) {
        const start = i * step;
        ctx.beginPath();
        ctx.arc(0, 0, radius, start, start + arcLen);
        ctx.stroke();
      }
      ctx.restore();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      const { state: st, mouthOpenness: mouth, audioEnergy: energy, settings: cfg } = propsRef.current;
      const palette = getPalette(st);
      const motion = cfg.reducedMotion ? 0.25 : 1.0;

      const targetEnergy =
        st === 'speaking'
          ? Math.max(0.22, mouth * 0.85 + energy * 0.5)
          : st === 'listening'
            ? 0.28 + Math.sin(t * 4.2) * 0.12
            : st === 'thinking' || st === 'acting'
              ? 0.35 + Math.sin(t * 6.0) * 0.15
              : 0.08 + Math.sin(t * 1.8) * 0.04;

      smoothEnergy += (targetEnergy - smoothEnergy) * Math.min(1, dt * 12);

      const speedBoost = (1 + smoothEnergy * 1.9) * motion;
      rot1 += dt * 0.55 * speedBoost;
      rot2 -= dt * 0.38 * speedBoost;
      rot3 += dt * 0.22 * speedBoost;
      rot4 -= dt * 0.14 * speedBoost;

      const parent = canvas.parentElement;
      const w = parent?.clientWidth || 600;
      const h = parent?.clientHeight || 400;
      const cx = w / 2;
      const cy = h * 0.48;
      const baseR = Math.min(w, h) * 0.29;

      ctx.clearRect(0, 0, w, h);

      // 1. Subtle perspective grid floor
      ctx.save();
      ctx.strokeStyle = `rgba(${palette.glowRgba}, 0.09)`;
      ctx.lineWidth = 1;
      const horizonY = h * 0.72;
      for (let i = -7; i <= 7; i += 1) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 28, horizonY);
        ctx.lineTo(cx + i * 115, h);
        ctx.stroke();
      }
      for (let r = 0; r < 6; r += 1) {
        const y = horizonY + Math.pow(r / 5, 1.55) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.restore();

      // 2. Soft blurry ambient outer halo (multi-stop radial bloom)
      const outerBloomR = baseR * (1.85 + smoothEnergy * 0.42);
      const outerGrad = ctx.createRadialGradient(cx, cy, baseR * 0.05, cx, cy, outerBloomR);
      outerGrad.addColorStop(0, `rgba(${palette.glowRgba}, ${0.52 + smoothEnergy * 0.32})`);
      outerGrad.addColorStop(0.28, `rgba(${palette.glowRgba}, ${0.24 + smoothEnergy * 0.18})`);
      outerGrad.addColorStop(0.62, `rgba(${palette.glowRgba}, 0.06)`);
      outerGrad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, outerBloomR, 0, Math.PI * 2);
      ctx.fill();

      // 3. Concentric Rotating HUD Circles (Blurry Glow + Clean Segmented Arcs)
      const pulseScale = 1 + smoothEnergy * 0.09;

      // Outer wide blurred segmented ring
      drawSegmentedRing(
        cx,
        cy,
        baseR * 1.18 * pulseScale,
        6,
        0.28,
        5.5,
        rot4,
        palette.ringSecondary,
        0.55 + smoothEnergy * 0.25,
        20
      );

      // Outer crisp-glow segmented arc ring
      drawSegmentedRing(
        cx,
        cy,
        baseR * 1.02 * pulseScale,
        12,
        0.34,
        3.2,
        rot3,
        palette.ringPrimary,
        0.78,
        14
      );

      // Fine dotted/tick calibration ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot2);
      ctx.strokeStyle = palette.ringPrimary;
      ctx.shadowColor = palette.ringPrimary;
      ctx.shadowBlur = 8;
      const tickCount = 56;
      for (let i = 0; i < tickCount; i += 1) {
        const a = (i / tickCount) * Math.PI * 2;
        const rIn = baseR * 0.84;
        const rOut = i % 4 === 0 ? baseR * 0.91 : baseR * 0.875;
        ctx.globalAlpha = i % 4 === 0 ? 0.72 : 0.34;
        ctx.lineWidth = i % 4 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        ctx.stroke();
      }
      ctx.restore();

      // Mid segmented counter-rotating ring
      drawSegmentedRing(
        cx,
        cy,
        baseR * 0.72 * (1 + smoothEnergy * 0.05),
        4,
        0.26,
        4.2,
        rot2 * 1.35,
        palette.ringPrimary,
        0.85,
        16
      );

      // Inner radial glowing energy dashes (like reference top-left core)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot1);
      const dashCount = 14;
      for (let i = 0; i < dashCount; i += 1) {
        const a = (i / dashCount) * Math.PI * 2;
        const wave = Math.sin(t * 5 + i * 0.9) * 0.5 + 0.5;
        const rStart = baseR * 0.39;
        const rEnd = baseR * (0.52 + smoothEnergy * 0.14 * wave);
        ctx.strokeStyle = palette.ringPrimary;
        ctx.shadowColor = palette.ringPrimary;
        ctx.shadowBlur = 16;
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.45 + smoothEnergy * 0.45 * wave;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rStart, Math.sin(a) * rStart);
        ctx.lineTo(Math.cos(a) * rEnd, Math.sin(a) * rEnd);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Blurry Central Plasma Orb (soft diffused core with heavy blur)
      ctx.save();
      ctx.filter = 'blur(10px)';
      const coreR = baseR * (0.34 + smoothEnergy * 0.12);
      const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
      coreGrad.addColorStop(0, palette.coreHot);
      coreGrad.addColorStop(0.45, palette.coreMid);
      coreGrad.addColorStop(1, palette.coreOuter);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Ultra-soft hot center point (still blurry, zero hard edge)
      ctx.save();
      ctx.filter = 'blur(4px)';
      const hotR = baseR * (0.17 + smoothEnergy * 0.06);
      const hotGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, hotR);
      hotGrad.addColorStop(0, '#ffffff');
      hotGrad.addColorStop(0.55, palette.coreHot);
      hotGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hotGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, hotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 5. Floating blurry ambient micro-particles
      ctx.save();
      for (const p of particles) {
        const angle = p.angle + t * p.speed * motion;
        const px = cx + Math.cos(angle) * baseR * p.dist * 1.9;
        const py = cy + Math.sin(angle) * baseR * p.dist * 1.9;
        ctx.fillStyle = `rgba(${palette.glowRgba}, ${p.alpha})`;
        ctx.shadowColor = palette.ringPrimary;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="NOVA Glowing Concentric AI Core"
      className="h-full w-full"
    />
  );
}
