'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  AvatarExpression,
  AvatarGesture,
  AvatarSettings,
  AvatarState,
} from '@nova/shared';

export interface AvatarEngineProps {
  state: AvatarState;
  gesture: AvatarGesture;
  expression: AvatarExpression;
  mouthOpenness: number;
  audioEnergy: number;
  settings: AvatarSettings;
}

/**
 * Modular 3D Humanoid Avatar (Neel — NOVA Virtual Human).
 * Driven by real-time audio amplitude, state machine, and procedural blend/bone lerps.
 * Designed with clean prop boundaries so an external VRM/GLTF avatar engine can swap in seamlessly.
 */
export function NeelAvatar3D({
  state,
  gesture,
  expression,
  mouthOpenness,
  audioEnergy,
  settings,
}: AvatarEngineProps) {
  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const jawGroupRef = useRef<THREE.Group>(null);
  const upperLipRef = useRef<THREE.Mesh>(null);
  const leftEyelidRef = useRef<THREE.Mesh>(null);
  const rightEyelidRef = useRef<THREE.Mesh>(null);
  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const leftPupilRef = useRef<THREE.Group>(null);
  const rightPupilRef = useRef<THREE.Group>(null);

  const leftArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);

  const blinkRef = useRef({ nextBlinkAt: 2.4, blinkProgress: 0, isBlinking: false });
  const smoothedMouth = useRef(0);

  const materials = useMemo(() => {
    const skin = new THREE.MeshStandardMaterial({
      color: settings.skinTone || '#d49e7a',
      roughness: 0.56,
      metalness: 0.04,
    });
    const skinShadow = new THREE.MeshStandardMaterial({
      color: '#b87f5d',
      roughness: 0.62,
      metalness: 0.03,
    });
    const hair = new THREE.MeshStandardMaterial({
      color: '#17191f',
      roughness: 0.72,
      metalness: 0.12,
    });
    const suit = new THREE.MeshStandardMaterial({
      color: settings.suitColor || '#121822',
      roughness: 0.68,
      metalness: 0.18,
    });
    const shirt = new THREE.MeshStandardMaterial({
      color: '#0b0f16',
      roughness: 0.52,
      metalness: 0.08,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: '#00f0ff',
      emissive: '#00d8ff',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const sclera = new THREE.MeshStandardMaterial({
      color: '#f2f5f8',
      roughness: 0.2,
    });
    const iris = new THREE.MeshStandardMaterial({
      color: '#2c1e16',
      roughness: 0.18,
      metalness: 0.1,
    });
    const pupil = new THREE.MeshBasicMaterial({ color: '#050507' });
    const lips = new THREE.MeshStandardMaterial({
      color: '#9e5d52',
      roughness: 0.48,
    });
    const innerMouth = new THREE.MeshBasicMaterial({ color: '#240b0e' });
    const teeth = new THREE.MeshStandardMaterial({ color: '#e9ecf0', roughness: 0.25 });

    return {
      skin,
      skinShadow,
      hair,
      suit,
      shirt,
      accent,
      sclera,
      iris,
      pupil,
      lips,
      innerMouth,
      teeth,
    };
  }, [settings.skinTone, settings.suitColor]);

  useFrame((frameState, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = frameState.clock.elapsedTime;
    const motionScale = settings.reducedMotion ? 0.2 : 1.0;

    // 1. Natural randomized blinking
    const blink = blinkRef.current;
    if (!blink.isBlinking && t >= blink.nextBlinkAt) {
      blink.isBlinking = true;
      blink.blinkProgress = 0;
    }
    let eyelidScaleY = 0.08;
    if (blink.isBlinking) {
      blink.blinkProgress += delta * 9.5;
      if (blink.blinkProgress >= Math.PI) {
        blink.isBlinking = false;
        blink.nextBlinkAt = t + 2.6 + Math.random() * 2.8;
      } else {
        eyelidScaleY = 0.08 + Math.sin(blink.blinkProgress) * 0.98;
      }
    }
    if (leftEyelidRef.current) leftEyelidRef.current.scale.y = eyelidScaleY;
    if (rightEyelidRef.current) rightEyelidRef.current.scale.y = eyelidScaleY;

    // 2. Smooth audio-driven lip sync
    const targetMouth = state === 'speaking' ? Math.min(1, Math.max(0.04, mouthOpenness)) : 0.02;
    smoothedMouth.current = THREE.MathUtils.lerp(smoothedMouth.current, targetMouth, delta * 18);
    if (jawGroupRef.current) {
      jawGroupRef.current.rotation.x = smoothedMouth.current * 0.24;
      jawGroupRef.current.position.y = -0.145 - smoothedMouth.current * 0.028;
    }
    if (upperLipRef.current) {
      upperLipRef.current.position.y = -0.118 + smoothedMouth.current * 0.008;
    }

    // 3. Breathing + subtle torso poise
    if (torsoRef.current) {
      const breath = Math.sin(t * 1.55) * 0.012 * motionScale;
      torsoRef.current.position.y = breath;
      const leanZ =
        state === 'listening'
          ? 0.06
          : state === 'thinking'
            ? -0.02
            : Math.sin(t * 0.65) * 0.015 * motionScale;
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(
        torsoRef.current.rotation.x,
        leanZ,
        delta * 4
      );
    }

    // 4. Head movement & attentive eye gaze
    if (headGroupRef.current) {
      let targetHeadX = Math.sin(t * 0.8) * 0.025 * motionScale;
      let targetHeadY = Math.sin(t * 0.55) * 0.045 * motionScale;
      let targetHeadZ = 0;

      if (state === 'listening') {
        targetHeadX = 0.05 + Math.sin(t * 2.2) * 0.025 * motionScale;
        targetHeadZ = 0.05;
      } else if (state === 'thinking') {
        targetHeadX = -0.07;
        targetHeadY = 0.14;
        targetHeadZ = -0.04;
      } else if (state === 'speaking') {
        const energyBoost = 0.4 + audioEnergy * 0.8;
        targetHeadX = Math.sin(t * 3.1) * 0.04 * energyBoost * motionScale;
        targetHeadY = Math.sin(t * 1.6) * 0.075 * energyBoost * motionScale;
        targetHeadZ = Math.cos(t * 1.9) * 0.03 * motionScale;
      }

      if (gesture === 'confirming') {
        targetHeadX += Math.sin(t * 5.2) * 0.06 * motionScale;
      }

      headGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.x,
        targetHeadX,
        delta * 5
      );
      headGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.y,
        targetHeadY,
        delta * 5
      );
      headGroupRef.current.rotation.z = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.z,
        targetHeadZ,
        delta * 5
      );
    }

    // Eye saccades
    const gazeX = state === 'thinking' ? 0.015 : Math.sin(t * 0.7) * 0.006;
    const gazeY = state === 'thinking' ? 0.012 : Math.cos(t * 0.5) * 0.003;
    if (leftPupilRef.current) {
      leftPupilRef.current.position.x = THREE.MathUtils.lerp(leftPupilRef.current.position.x, gazeX, delta * 8);
      leftPupilRef.current.position.y = THREE.MathUtils.lerp(leftPupilRef.current.position.y, gazeY, delta * 8);
    }
    if (rightPupilRef.current) {
      rightPupilRef.current.position.x = THREE.MathUtils.lerp(rightPupilRef.current.position.x, gazeX, delta * 8);
      rightPupilRef.current.position.y = THREE.MathUtils.lerp(rightPupilRef.current.position.y, gazeY, delta * 8);
    }

    // 5. Eyebrow expressions
    let browLift = 0;
    let browTilt = 0;
    if (expression === 'friendly' || state === 'speaking') {
      browLift = 0.014;
      browTilt = 0.06;
    } else if (expression === 'focused' || state === 'thinking') {
      browLift = -0.008;
      browTilt = -0.12;
    } else if (expression === 'confident') {
      browLift = 0.008;
      browTilt = 0.03;
    }
    if (leftBrowRef.current) {
      leftBrowRef.current.position.y = THREE.MathUtils.lerp(
        leftBrowRef.current.position.y,
        0.135 + browLift,
        delta * 6
      );
      leftBrowRef.current.rotation.z = THREE.MathUtils.lerp(
        leftBrowRef.current.rotation.z,
        browTilt,
        delta * 6
      );
    }
    if (rightBrowRef.current) {
      rightBrowRef.current.position.y = THREE.MathUtils.lerp(
        rightBrowRef.current.position.y,
        0.135 + browLift,
        delta * 6
      );
      rightBrowRef.current.rotation.z = THREE.MathUtils.lerp(
        rightBrowRef.current.rotation.z,
        -browTilt,
        delta * 6
      );
    }

    // 6. Articulated Hands & Arms Gestures (both hands visible in frame)
    let lArmX = -0.32;
    let lArmZ = 0.16;
    let lForeX = -0.82;
    let lForeY = 0.28;

    let rArmX = -0.32;
    let rArmZ = -0.16;
    let rForeX = -0.82;
    let rForeY = -0.28;

    if (state === 'thinking' || gesture === 'thinking') {
      // Right hand raised thoughtfully near chin
      rArmX = -0.68;
      rArmZ = -0.1;
      rForeX = -1.42;
      rForeY = -0.45;
      lArmX = -0.25;
      lForeX = -0.75;
    } else if (gesture === 'greeting') {
      rArmX = -0.78;
      rArmZ = -0.42;
      rForeX = -1.15;
      rForeY = Math.sin(t * 5.2) * 0.25 * motionScale;
      lArmX = -0.35;
      lForeX = -0.9;
    } else if (state === 'speaking' || gesture === 'explaining') {
      const wave = Math.sin(t * 2.8) * (0.14 + audioEnergy * 0.16) * motionScale;
      const waveOpp = Math.cos(t * 2.3) * (0.12 + audioEnergy * 0.14) * motionScale;
      lArmX = -0.46 + wave * 0.4;
      lArmZ = 0.22 + wave * 0.2;
      lForeX = -1.04 + wave;
      lForeY = 0.34;

      rArmX = -0.48 - waveOpp * 0.4;
      rArmZ = -0.22 - waveOpp * 0.2;
      rForeX = -1.06 + waveOpp;
      rForeY = -0.34;
    } else if (gesture === 'confirming') {
      lArmX = -0.42;
      lForeX = -1.0;
      rArmX = -0.42;
      rForeX = -1.0;
    } else {
      // Natural idle breathing sway on hands resting at command desk height
      const sway = Math.sin(t * 1.2) * 0.03 * motionScale;
      lForeX = -0.88 + sway;
      rForeX = -0.88 - sway;
    }

    if (leftArmRef.current && leftForearmRef.current) {
      leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, lArmX, delta * 5);
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(leftArmRef.current.rotation.z, lArmZ, delta * 5);
      leftForearmRef.current.rotation.x = THREE.MathUtils.lerp(leftForearmRef.current.rotation.x, lForeX, delta * 5);
      leftForearmRef.current.rotation.y = THREE.MathUtils.lerp(leftForearmRef.current.rotation.y, lForeY, delta * 5);
    }

    if (rightArmRef.current && rightForearmRef.current) {
      rightArmRef.current.rotation.x = THREE.MathUtils.lerp(rightArmRef.current.rotation.x, rArmX, delta * 5);
      rightArmRef.current.rotation.z = THREE.MathUtils.lerp(rightArmRef.current.rotation.z, rArmZ, delta * 5);
      rightForearmRef.current.rotation.x = THREE.MathUtils.lerp(rightForearmRef.current.rotation.x, rForeX, delta * 5);
      rightForearmRef.current.rotation.y = THREE.MathUtils.lerp(rightForearmRef.current.rotation.y, rForeY, delta * 5);
    }

    if (leftHandRef.current) {
      leftHandRef.current.rotation.z = state === 'speaking' ? Math.sin(t * 3.1) * 0.14 : 0.05;
    }
    if (rightHandRef.current) {
      rightHandRef.current.rotation.z = state === 'speaking' ? -Math.cos(t * 2.9) * 0.14 : -0.05;
    }
  });

  const renderHand = (side: 'left' | 'right', ref: React.RefObject<THREE.Group | null>) => {
    const dir = side === 'left' ? 1 : -1;
    return (
      <group ref={ref} position={[0, -0.34, 0]}>
        {/* Palm */}
        <mesh material={materials.skin} castShadow>
          <boxGeometry args={[0.078, 0.095, 0.032]} />
        </mesh>
        {/* Thumb */}
        <mesh
          material={materials.skin}
          position={[dir * -0.044, 0.01, 0.015]}
          rotation={[0.2, 0, dir * 0.5]}
        >
          <capsuleGeometry args={[0.011, 0.038, 6, 10]} />
        </mesh>
        {/* 4 Fingers */}
        {[-0.027, -0.009, 0.009, 0.027].map((offsetX, idx) => (
          <mesh
            key={idx}
            material={materials.skin}
            position={[offsetX, -0.068, 0.006]}
            rotation={[0.18, 0, 0]}
          >
            <capsuleGeometry args={[0.0085, 0.046 - (idx === 3 ? 0.008 : 0), 6, 10]} />
          </mesh>
        ))}
      </group>
    );
  };

  return (
    <group ref={rootRef} position={[0, -0.62, 0]}>
      <group ref={torsoRef}>
        {/* Torso / Tailored Blazer */}
        <mesh material={materials.suit} position={[0, 0.24, 0]} castShadow receiveShadow>
          <capsuleGeometry args={[0.23, 0.34, 12, 24]} />
        </mesh>
        {/* Chest V-Shirt */}
        <mesh material={materials.shirt} position={[0, 0.34, 0.14]} rotation={[0.1, 0, 0]}>
          <boxGeometry args={[0.14, 0.24, 0.12]} />
        </mesh>
        {/* Holographic Lapel Accents */}
        <mesh material={materials.accent} position={[-0.088, 0.35, 0.2]} rotation={[0, 0, -0.22]}>
          <boxGeometry args={[0.012, 0.21, 0.012]} />
        </mesh>
        <mesh material={materials.accent} position={[0.088, 0.35, 0.2]} rotation={[0, 0, 0.22]}>
          <boxGeometry args={[0.012, 0.21, 0.012]} />
        </mesh>
        {/* Shoulders */}
        <mesh material={materials.suit} position={[-0.27, 0.42, 0]} scale={[1.1, 0.85, 0.9]}>
          <sphereGeometry args={[0.11, 16, 16]} />
        </mesh>
        <mesh material={materials.suit} position={[0.27, 0.42, 0]} scale={[1.1, 0.85, 0.9]}>
          <sphereGeometry args={[0.11, 16, 16]} />
        </mesh>

        {/* Neck */}
        <mesh material={materials.skinShadow} position={[0, 0.56, 0.01]}>
          <cylinderGeometry args={[0.068, 0.082, 0.16, 20]} />
        </mesh>

        {/* HEAD GROUP */}
        <group ref={headGroupRef} position={[0, 0.78, 0.02]}>
          {/* Cranium */}
          <mesh material={materials.skin} scale={[0.92, 1.12, 0.98]} castShadow>
            <sphereGeometry args={[0.185, 32, 32]} />
          </mesh>
          {/* Upper Cheek & Jaw structure */}
          <mesh material={materials.skin} position={[0, -0.085, 0.025]} scale={[0.88, 0.78, 0.9]}>
            <sphereGeometry args={[0.148, 24, 24]} />
          </mesh>
          {/* Ears */}
          <mesh material={materials.skinShadow} position={[-0.172, -0.01, -0.01]} scale={[0.45, 0.85, 0.6]}>
            <sphereGeometry args={[0.042, 14, 14]} />
          </mesh>
          <mesh material={materials.skinShadow} position={[0.172, -0.01, -0.01]} scale={[0.45, 0.85, 0.6]}>
            <sphereGeometry args={[0.042, 14, 14]} />
          </mesh>

          {/* Hair (Modern styled male cut) */}
          <mesh material={materials.hair} position={[0, 0.075, -0.015]} scale={[0.98, 0.85, 1.02]}>
            <sphereGeometry args={[0.188, 28, 24, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          </mesh>
          <mesh material={materials.hair} position={[0, 0.165, 0.055]} rotation={[0.35, 0.15, -0.08]} scale={[1.15, 0.45, 0.78]}>
            <sphereGeometry args={[0.125, 20, 16]} />
          </mesh>

          {/* Nose */}
          <mesh material={materials.skinShadow} position={[0, -0.02, 0.178]} rotation={[-0.2, 0, 0]}>
            <capsuleGeometry args={[0.018, 0.052, 8, 12]} />
          </mesh>
          <mesh material={materials.skin} position={[0, -0.052, 0.192]} scale={[1.2, 0.8, 0.9]}>
            <sphereGeometry args={[0.02, 12, 12]} />
          </mesh>

          {/* Left Eye */}
          <group position={[-0.064, 0.032, 0.156]}>
            <mesh material={materials.sclera} scale={[1.1, 0.72, 0.6]}>
              <sphereGeometry args={[0.026, 16, 16]} />
            </mesh>
            <group ref={leftPupilRef}>
              <mesh material={materials.iris} position={[0, 0, 0.013]}>
                <sphereGeometry args={[0.0135, 16, 16]} />
              </mesh>
              <mesh material={materials.pupil} position={[0, 0, 0.022]}>
                <sphereGeometry args={[0.007, 12, 12]} />
              </mesh>
            </group>
            <mesh ref={leftEyelidRef} material={materials.skinShadow} position={[0, 0.012, 0.006]} scale={[1.16, 0.08, 0.72]}>
              <sphereGeometry args={[0.027, 14, 14]} />
            </mesh>
          </group>

          {/* Right Eye */}
          <group position={[0.064, 0.032, 0.156]}>
            <mesh material={materials.sclera} scale={[1.1, 0.72, 0.6]}>
              <sphereGeometry args={[0.026, 16, 16]} />
            </mesh>
            <group ref={rightPupilRef}>
              <mesh material={materials.iris} position={[0, 0, 0.013]}>
                <sphereGeometry args={[0.0135, 16, 16]} />
              </mesh>
              <mesh material={materials.pupil} position={[0, 0, 0.022]}>
                <sphereGeometry args={[0.007, 12, 12]} />
              </mesh>
            </group>
            <mesh ref={rightEyelidRef} material={materials.skinShadow} position={[0, 0.012, 0.006]} scale={[1.16, 0.08, 0.72]}>
              <sphereGeometry args={[0.027, 14, 14]} />
            </mesh>
          </group>

          {/* Eyebrows */}
          <mesh ref={leftBrowRef} material={materials.hair} position={[-0.064, 0.135, 0.148]} scale={[1.4, 0.35, 0.5]}>
            <capsuleGeometry args={[0.012, 0.038, 6, 10]} />
          </mesh>
          <mesh ref={rightBrowRef} material={materials.hair} position={[0.064, 0.135, 0.148]} scale={[1.4, 0.35, 0.5]}>
            <capsuleGeometry args={[0.012, 0.038, 6, 10]} />
          </mesh>

          {/* Mouth & Articulated Jaw */}
          <mesh material={materials.innerMouth} position={[0, -0.132, 0.146]} scale={[1.5, 0.7, 0.4]}>
            <sphereGeometry args={[0.028, 12, 12]} />
          </mesh>
          <mesh material={materials.teeth} position={[0, -0.122, 0.153]}>
            <boxGeometry args={[0.056, 0.011, 0.012]} />
          </mesh>
          <mesh ref={upperLipRef} material={materials.lips} position={[0, -0.118, 0.165]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.0085, 0.048, 8, 12]} />
          </mesh>
          <group ref={jawGroupRef} position={[0, -0.145, 0.04]}>
            {/* Lower Lip */}
            <mesh material={materials.lips} position={[0, 0.01, 0.122]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.009, 0.042, 8, 12]} />
            </mesh>
            {/* Chin */}
            <mesh material={materials.skin} position={[0, -0.024, 0.095]} scale={[0.95, 0.7, 0.85]}>
              <sphereGeometry args={[0.055, 16, 16]} />
            </mesh>
          </group>
        </group>

        {/* ARMS & BOTH HANDS */}
        {settings.showHands && (
          <>
            {/* Left Arm */}
            <group ref={leftArmRef} position={[-0.29, 0.38, 0.02]}>
              <mesh material={materials.suit} position={[0, -0.16, 0]} castShadow>
                <capsuleGeometry args={[0.072, 0.25, 10, 16]} />
              </mesh>
              <group ref={leftForearmRef} position={[0, -0.32, 0]}>
                <mesh material={materials.suit} position={[0, -0.15, 0]} castShadow>
                  <capsuleGeometry args={[0.056, 0.23, 10, 16]} />
                </mesh>
                {renderHand('left', leftHandRef)}
              </group>
            </group>

            {/* Right Arm */}
            <group ref={rightArmRef} position={[0.29, 0.38, 0.02]}>
              <mesh material={materials.suit} position={[0, -0.16, 0]} castShadow>
                <capsuleGeometry args={[0.072, 0.25, 10, 16]} />
              </mesh>
              <group ref={rightForearmRef} position={[0, -0.32, 0]}>
                <mesh material={materials.suit} position={[0, -0.15, 0]} castShadow>
                  <capsuleGeometry args={[0.056, 0.23, 10, 16]} />
                </mesh>
                {renderHand('right', rightHandRef)}
              </group>
            </group>
          </>
        )}
      </group>
    </group>
  );
}
