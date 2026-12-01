import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Billboard, Html, useTexture } from '@react-three/drei';
import {
  EFFECT_DEFS,
  MAX_YEAR,
  SURFACE_LABELS,
  formatYield,
  getImpact,
  getNuclearPreset,
  scenarioVisible,
  type Scenario,
  type ImpactDetails,
  type SurfaceType,
} from '../model/effects';
import { impactLatLng, impactSurfacePoint, shellPoint, type Vector3 } from '../lib/geo';
import { ASSETS } from '../lib/assets';
import { classifySurface, findNearestCity } from '../lib/worldData';
import { useScenarioStore } from '../store/scenarios';
import {
  FlipbookBillboard,
  NO_RAYCAST,
  SpaceBodyModel,
  SphericalCapDecal,
} from './VfxPrimitives';

interface VfxTextures {
  explosionAtlas: THREE.Texture;
  smokeAtlas: THREE.Texture;
  scorch: THREE.Texture;
  shockwave: THREE.Texture;
  smokePuff: THREE.Texture;
  flare: THREE.Texture;
  spark: THREE.Texture;
  spore: THREE.Texture;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quaternionForPoint(point: Vector3): THREE.Quaternion {
  const normal = new THREE.Vector3(point[0], point[1], point[2]).normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
}

interface EffectProps {
  scenario: Scenario;
  impact: ImpactDetails;
  quaternion: THREE.Quaternion;
  point: Vector3;
  surface: SurfaceType;
  vfx: VfxTextures;
}

function NuclearEffect({ scenario, impact, quaternion, point, surface, vfx }: EffectProps) {
  const elapsed = impact.yearsSinceImpact;
  const strength = impact.strength;
  const power = scenario.power;
  const isWater = surface === 'water';
  const isIce = surface === 'ice';
  const smokePhase = useMemo(() => (hashString(scenario.id) % 160) / 10, [scenario.id]);

  const detPhase = Math.min(1, elapsed / 1.2);
  const blastScale = (0.38 + power * 0.62) * (0.55 + strength * 0.45);
  const craterRadius = (0.06 + power * 0.09) * (isIce ? 1.15 : 1);
  const falloutRadius =
    Math.min(0.16 + Math.max(0, elapsed - 0.8) * (isWater ? 0.095 : 0.075), 0.95) *
    (0.45 + 0.55 * power) *
    (0.6 + 0.4 * strength);
  const falloutDecay = isWater ? 10 : isIce ? 14 : 18;
  const falloutOpacity = Math.max(0, 1 - Math.max(0, elapsed - 1) / falloutDecay) * 0.62 * strength;
  const plumeFade = elapsed < 1 ? 1 : Math.max(0, 1 - (elapsed - 1) / (isWater ? 8 : 12));

  const falloutPositions = useMemo(() => {
    const random = mulberry32(hashString(scenario.id) ^ 0x51a7);
    const count = 24;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const r = 0.04 + random() * 0.14;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = Math.sin(a) * r;
      arr[i * 3 + 2] = 0.02 + random() * 0.12;
    }
    return arr;
  }, [scenario.id]);

  const mushroomHeight = 0.03 + detPhase * (0.12 + power * 0.13);
  const mushroomCapSize = (0.1 + detPhase * 0.14) * blastScale;

  const shockwaveDuration = isWater ? 4.5 : isIce ? 1.5 : 1.2;
  const shockwaveColor = isWater ? '#8be9ff' : isIce ? '#d6f4ff' : '#ffb066';
  const stemTint = isWater ? '#dff4ff' : isIce ? '#e2f5ff' : '#a6693f';
  const capTint = isWater ? '#b8e2ff' : isIce ? '#cbe7f5' : '#e0894a';
  const plumeTint = isWater ? '#cfe8f5' : isIce ? '#d6eef8' : '#52463d';
  const particleTint = isWater ? '#a8d8f0' : isIce ? '#cfeaf8' : '#b3784a';

  return (
    <>
      {elapsed < shockwaveDuration && (
        <SphericalCapDecal
          quaternion={quaternion}
          texture={vfx.shockwave}
          angularRadius={
            isWater
              ? 0.08 + elapsed * (0.24 + power * 0.12)
              : 0.07 + elapsed * (0.38 + power * 0.08)
          }
          altitudeOffset={0.008}
          color={shockwaveColor}
          opacity={
            isWater
              ? Math.max(0, 0.85 - (elapsed / shockwaveDuration) * 0.85) * (0.55 + strength * 0.45)
              : Math.max(0, 0.92 - (elapsed / shockwaveDuration) * 0.92)
          }
          blending={THREE.AdditiveBlending}
        />
      )}

      {isWater ? (
        elapsed >= 0.3 &&
        elapsed < 2.8 && (
          <SphericalCapDecal
            quaternion={quaternion}
            texture={vfx.scorch}
            angularRadius={craterRadius * (1 + elapsed * 0.25)}
            altitudeOffset={0.004}
            color="#7ee8ff"
            opacity={Math.max(0, 1 - (elapsed - 0.3) / 2.5) * 0.72}
            blending={THREE.AdditiveBlending}
          />
        )
      ) : (
        elapsed >= 0.4 && (
          <SphericalCapDecal
            quaternion={quaternion}
            texture={vfx.scorch}
            angularRadius={craterRadius}
            altitudeOffset={0.004}
            color={isIce ? '#3a7ca5' : '#1d140c'}
            opacity={isIce ? 0.85 : 0.94}
          />
        )
      )}

      {elapsed >= 1 && falloutOpacity > 0.01 && (
        <>
          <SphericalCapDecal
            quaternion={quaternion}
            texture={vfx.shockwave}
            angularRadius={falloutRadius}
            altitudeOffset={0.007}
            color={isWater ? '#6fd4ff' : isIce ? '#9be0ff' : '#ff8a3d'}
            opacity={falloutOpacity * (isWater ? 0.72 : 1)}
            blending={THREE.AdditiveBlending}
          />
          <SphericalCapDecal
            quaternion={quaternion}
            texture={vfx.scorch}
            angularRadius={falloutRadius * 0.65}
            altitudeOffset={0.005}
            color={isWater ? '#3b82b6' : isIce ? '#5a9bc4' : '#8a441f'}
            opacity={falloutOpacity * (isWater ? 0.28 : 0.42)}
          />
        </>
      )}

      <group position={point} quaternion={quaternion}>
        {elapsed < 1.2 && (
          <>
            <pointLight
              position={[0, 0, 0.14]}
              color={isWater ? '#a8e6ff' : '#ffae52'}
              intensity={(1 - detPhase) * (1.6 + power * 2.2) * strength}
              distance={1.15}
              decay={2}
            />
            <Billboard position={[0, 0, 0.04]}>
              <mesh scale={(0.24 + power * 0.24) * (1 - detPhase * 0.55)} raycast={NO_RAYCAST}>
                <planeGeometry args={[1, 1]} />
                <meshBasicMaterial
                  map={vfx.flare}
                  color={isWater || isIce ? '#e6f7ff' : '#ffe4a6'}
                  transparent
                  opacity={Math.max(0, 1 - detPhase * 0.95)}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </Billboard>
            <FlipbookBillboard
              texture={vfx.explosionAtlas}
              cols={3}
              rows={3}
              frame={Math.min(8, (elapsed / 1.1) * 8)}
              size={(0.2 + power * 0.22) * blastScale}
              position={[0, 0, 0.045]}
              opacity={Math.max(0, 1 - elapsed / 1.25)}
              tint={isWater ? '#cbeeff' : '#ffd599'}
              blending={THREE.AdditiveBlending}
            />
            <FlipbookBillboard
              texture={vfx.smokeAtlas}
              cols={4}
              rows={4}
              frame={detPhase * 10}
              size={mushroomCapSize * 0.7}
              position={[0, 0, mushroomHeight * 0.48]}
              opacity={0.78}
              tint={stemTint}
            />
            <FlipbookBillboard
              texture={vfx.smokeAtlas}
              cols={4}
              rows={4}
              frame={2 + detPhase * 11}
              size={mushroomCapSize}
              position={[0, 0, mushroomHeight]}
              opacity={0.86}
              tint={capTint}
            />
          </>
        )}

        {elapsed >= 1 && plumeFade > 0.02 && (
          <>
            <FlipbookBillboard
              texture={vfx.smokeAtlas}
              cols={4}
              rows={4}
              frame={smokePhase}
              loopFps={4.5}
              size={(0.12 + power * 0.14) * blastScale}
              position={[0, 0, 0.08 + power * 0.06]}
              opacity={plumeFade * 0.65}
              tint={plumeTint}
            />
            <points scale={1 + Math.min(2.4, (elapsed - 1) * 0.16)} raycast={NO_RAYCAST}>
              <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[falloutPositions, 3]} />
              </bufferGeometry>
              <pointsMaterial
                map={vfx.smokePuff}
                size={0.045}
                color={particleTint}
                transparent
                opacity={plumeFade * 0.45}
                sizeAttenuation
                depthWrite={false}
              />
            </points>
          </>
        )}
      </group>
    </>
  );
}

function ArtilleryEffect({ scenario, impact, quaternion, point, surface, vfx }: EffectProps) {
  const elapsed = impact.yearsSinceImpact;
  const strength = impact.strength;
  const power = scenario.power;
  const isWater = surface === 'water';
  const isIce = surface === 'ice';
  const sparkRef = useRef<THREE.Points>(null);
  const craterAngular = (0.045 + power * 0.05) * (isIce ? 0.85 : 1);

  const sparkBase = useMemo(() => {
    const random = mulberry32(hashString(scenario.id) ^ 0x33a1);
    const count = 20;
    const dirs = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const spd = 0.04 + random() * 0.13;
      dirs[i * 3] = Math.cos(a) * spd;
      dirs[i * 3 + 1] = Math.sin(a) * spd;
      dirs[i * 3 + 2] = 0.03 + random() * 0.1;
    }
    return dirs;
  }, [scenario.id]);

  const sparkPositions = useMemo(() => new Float32Array(sparkBase.length), [sparkBase]);

  useFrame(({ clock }) => {
    const pts = sparkRef.current;
    if (!pts || elapsed >= 1) return;
    const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const burst = 0.35 + ((clock.elapsedTime * 0.8 + elapsed) % 1) * 0.9;
    for (let i = 0; i < arr.length; i++) {
      arr[i] = sparkBase[i] * burst;
    }
    posAttr.needsUpdate = true;
  });

  if (elapsed >= 1) {
    if (isWater) {
      if (elapsed >= 1.5) return null;
      const rippleFade = Math.max(0, 1 - (elapsed - 1) / 0.5);
      return (
        <SphericalCapDecal
          quaternion={quaternion}
          texture={vfx.shockwave}
          angularRadius={0.08 + elapsed * 0.28}
          altitudeOffset={0.006}
          color="#8be9ff"
          opacity={rippleFade * 0.45}
          blending={THREE.AdditiveBlending}
        />
      );
    }
    const wispOpacity = Math.max(0, 1 - (elapsed - 1) / 6) * 0.45;
    return (
      <>
        <SphericalCapDecal
          quaternion={quaternion}
          texture={vfx.scorch}
          angularRadius={craterAngular}
          altitudeOffset={0.004}
          color={isIce ? '#3a7ca5' : '#1a120a'}
          opacity={isIce ? 0.72 : 0.92}
        />
        {wispOpacity > 0.02 && (
          <group position={point} quaternion={quaternion}>
            <Billboard position={[0, 0, 0.04]}>
              <mesh scale={0.06 + power * 0.05} raycast={NO_RAYCAST}>
                <planeGeometry args={[1, 1]} />
                <meshBasicMaterial
                  map={vfx.smokePuff}
                  color={isIce ? '#c8e8f8' : '#6b635b'}
                  transparent
                  opacity={wispOpacity}
                  depthWrite={false}
                />
              </mesh>
            </Billboard>
          </group>
        )}
      </>
    );
  }

  return (
    <>
      <SphericalCapDecal
        quaternion={quaternion}
        texture={vfx.shockwave}
        angularRadius={0.06 + elapsed * (isWater ? 0.44 : 0.36)}
        altitudeOffset={0.007}
        color={isWater ? '#8be9ff' : isIce ? '#c4ecff' : '#ffc857'}
        opacity={Math.max(0, 0.88 - elapsed * 0.95) * (0.5 + strength * 0.5)}
        blending={THREE.AdditiveBlending}
      />
      <group position={point} quaternion={quaternion}>
        <Billboard position={[0, 0, 0.03]}>
          <mesh scale={0.14 + power * 0.12} raycast={NO_RAYCAST}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={vfx.flare}
              color={isWater ? '#d4f5ff' : isIce ? '#dff6ff' : '#ffe090'}
              transparent
              opacity={Math.max(0, 0.95 - elapsed * 1.1)}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </Billboard>
        <FlipbookBillboard
          texture={vfx.explosionAtlas}
          cols={3}
          rows={3}
          frame={Math.min(8, elapsed * 8)}
          size={(0.12 + power * 0.12) * (0.6 + strength * 0.4)}
          position={[0, 0, 0.035]}
          opacity={Math.max(0, 1 - elapsed * 1.05)}
          tint={isWater ? '#aee8ff' : isIce ? '#cdeeff' : '#ffd27a'}
          blending={THREE.AdditiveBlending}
        />
        <points ref={sparkRef} raycast={NO_RAYCAST}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[sparkPositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={vfx.spark}
            size={0.035}
            color={isWater ? '#b8f0ff' : isIce ? '#d6f4ff' : '#ffcf70'}
            transparent
            opacity={Math.max(0, 1 - elapsed * 0.9)}
            sizeAttenuation
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>
    </>
  );
}

function ZombieEffect({ scenario, impact, quaternion, point, surface, vfx }: EffectProps) {
  const elapsed = impact.yearsSinceImpact;
  const power = scenario.power;
  const isWater = surface === 'water';
  const isIce = surface === 'ice';
  const spreadFactor = isWater ? 0.22 : isIce ? 0.45 : 1;
  const radius = Math.min((0.12 + elapsed * 0.055 * spreadFactor), 0.88) * (0.45 + 0.55 * power);
  const phase = useMemo(() => (hashString(scenario.id) % 1000) / 160, [scenario.id]);
  const flareMeshRef = useRef<THREE.Mesh>(null);
  const flareMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sporeMatRef = useRef<THREE.PointsMaterial>(null);
  const sporeRef = useRef<THREE.Points>(null);

  const sporeSeeds = useMemo(() => {
    const random = mulberry32(hashString(scenario.id) ^ 0x99e1);
    const count = 28;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const r = 0.03 + random() * 0.16;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = Math.sin(a) * r;
      arr[i * 3 + 2] = 0.015 + random() * 0.07;
    }
    return arr;
  }, [scenario.id]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.8 + phase);
    if (flareMeshRef.current) {
      flareMeshRef.current.scale.setScalar(0.11 + power * 0.08 + pulse * 0.025);
    }
    if (flareMatRef.current) {
      flareMatRef.current.opacity = 0.72 + pulse * 0.24;
    }
    if (sporeMatRef.current) {
      sporeMatRef.current.opacity = 0.4 + pulse * 0.2;
    }
    if (sporeRef.current) {
      sporeRef.current.rotation.z = t * 0.35 + phase;
    }
  });

  const baseColor = isWater ? '#1c5d63' : isIce ? '#2d6b56' : '#1d5416';
  const ringColor = isWater ? '#38b2ac' : isIce ? '#8ce8b8' : '#7ae84b';
  const flareColor = isWater ? '#5eead4' : isIce ? '#b8ffd6' : '#a4ff6e';

  return (
    <>
      <SphericalCapDecal
        quaternion={quaternion}
        texture={vfx.scorch}
        angularRadius={radius * 0.72}
        altitudeOffset={0.004}
        color={baseColor}
        opacity={isWater ? 0.36 : 0.48}
      />
      <SphericalCapDecal
        quaternion={quaternion}
        texture={vfx.shockwave}
        angularRadius={radius}
        altitudeOffset={0.007}
        color={ringColor}
        opacity={isWater ? 0.42 : 0.55}
        blending={THREE.AdditiveBlending}
      />
      <group position={point} quaternion={quaternion}>
        <Billboard position={[0, 0, 0.025]}>
          <mesh ref={flareMeshRef} scale={0.11 + power * 0.08} raycast={NO_RAYCAST}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              ref={flareMatRef}
              map={vfx.flare}
              color={flareColor}
              transparent
              opacity={0.82}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </Billboard>
        <points ref={sporeRef} scale={0.7 + radius * 1.4} raycast={NO_RAYCAST}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[sporeSeeds, 3]} />
          </bufferGeometry>
          <pointsMaterial
            ref={sporeMatRef}
            map={vfx.spore}
            size={0.048}
            color={ringColor}
            transparent
            opacity={0.5}
            sizeAttenuation
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>
    </>
  );
}

function DebrisEffect({ scenario, impact, quaternion, point, surface, vfx }: EffectProps) {
  const elapsed = impact.yearsSinceImpact;
  const strength = impact.strength;
  const power = scenario.power;
  const isWater = surface === 'water';
  const isIce = surface === 'ice';
  const chunkCount = isWater ? 6 + Math.round(power * 6) : 14 + Math.round(power * 16);
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const chunks = useMemo(() => {
    const random = mulberry32(hashString(scenario.id) ^ 0x42c2);
    return Array.from({ length: chunkCount }, () => {
      const a = random() * Math.PI * 2;
      const radial = 0.035 + random() * 0.15;
      const height = 0.015 + random() * 0.11;
      const size = 0.008 + random() * 0.014;
      const rx = random() * Math.PI * 2;
      const ry = random() * Math.PI * 2;
      const speed = 0.4 + random() * 1.2;
      return { a, radial, height, size, rx, ry, speed };
    });
  }, [chunkCount, scenario.id]);

  const smokePositions = useMemo(() => {
    const random = mulberry32(hashString(scenario.id));
    const count = 18;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 0.03 + random() * 0.14;
      const a = random() * Math.PI * 2;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = Math.sin(a) * r;
      arr[i * 3 + 2] = 0.015 + random() * 0.08;
    }
    return arr;
  }, [scenario.id]);

  useFrame(({ clock }) => {
    const mesh = instRef.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    const spread = 1 + elapsed * 0.22;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      dummy.position.set(
        Math.cos(c.a) * c.radial * spread,
        Math.sin(c.a) * c.radial * spread,
        c.height * Math.max(0.2, 1 - elapsed * 0.14),
      );
      dummy.rotation.set(c.rx + t * c.speed, c.ry + t * c.speed * 0.8, 0);
      dummy.scale.setScalar(c.size * Math.max(0.25, 1 - elapsed / 6));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (elapsed >= 5) return null;
  const opacity = Math.max(0, 1 - elapsed / 5) * (0.45 + 0.55 * strength);

  return (
    <>
      {!isWater && (
        <SphericalCapDecal
          quaternion={quaternion}
          texture={vfx.scorch}
          angularRadius={0.07 + power * 0.06}
          altitudeOffset={0.004}
          color={isIce ? '#3a7ca5' : '#3b2c1d'}
          opacity={opacity * 0.75}
        />
      )}
      {elapsed < (isWater ? 3.5 : 1) && (
        <SphericalCapDecal
          quaternion={quaternion}
          texture={vfx.shockwave}
          angularRadius={isWater ? 0.1 + elapsed * 0.28 : 0.09 + elapsed * 0.35}
          altitudeOffset={0.007}
          color={isWater ? '#7ee8ff' : isIce ? '#bfefff' : '#ffb266'}
          opacity={Math.max(0, (1 - elapsed / (isWater ? 3.5 : 1)) * 0.82 * strength)}
          blending={THREE.AdditiveBlending}
        />
      )}
      <group position={point} quaternion={quaternion}>
        <instancedMesh ref={instRef} args={[undefined, undefined, chunkCount]} raycast={NO_RAYCAST}>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={isWater ? '#6ba3be' : isIce ? '#b8e0f5' : '#8f7256'}
            roughness={0.92}
            metalness={0.08}
          />
        </instancedMesh>
        <points scale={1 + elapsed * 0.15} raycast={NO_RAYCAST}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[smokePositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={vfx.smokePuff}
            size={0.046}
            color={isWater ? '#d4f2ff' : isIce ? '#e0f5ff' : '#d9a55f'}
            transparent
            opacity={opacity * 0.75}
            sizeAttenuation
            depthWrite={false}
          />
        </points>
        <points scale={1 + elapsed * 0.1} raycast={NO_RAYCAST}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[smokePositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={vfx.spark}
            size={0.03}
            color={isWater ? '#9ae8ff' : isIce ? '#ccefff' : '#ffba66'}
            transparent
            opacity={opacity * 0.8}
            sizeAttenuation
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>
    </>
  );
}

function ApproachingObject({
  scenario,
  sliderYear,
  impact,
  vfx,
}: {
  scenario: Scenario;
  sliderYear: number;
  impact: ImpactDetails;
  vfx: VfxTextures;
}) {
  const end = useMemo(() => impactSurfacePoint(scenario), [scenario]);
  const start = shellPoint(scenario);

  const pos = useMemo(() => {
    if (!start) return null;
    const total = Math.max(1, impact.travelYears);
    const t = Math.min(1, Math.max(0, (sliderYear - scenario.startYear) / total));
    const startVec = new THREE.Vector3(start[0], start[1], start[2]);
    const endVec = new THREE.Vector3(end[0], end[1], end[2]);
    return startVec.lerp(endVec, t);
  }, [start, end, impact.travelYears, sliderYear, scenario.startYear]);

  const trajectoryGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    if (!pos) return geom;
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([pos.x, pos.y, pos.z, end[0], end[1], end[2]], 3),
    );
    return geom;
  }, [pos, end]);

  useEffect(() => {
    return () => {
      trajectoryGeometry.dispose();
    };
  }, [trajectoryGeometry]);

  const wakePositions = useMemo(() => {
    if (!start || !pos) return new Float32Array(0);
    const dir = new THREE.Vector3(end[0] - start[0], end[1] - start[1], end[2] - start[2]).normalize();
    const random = mulberry32(hashString(scenario.id) ^ 0x77b1);
    const count = 14;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const back = 0.03 + (i / count) * 0.16;
      const jitter = 0.014 * (i / count);
      arr[i * 3] = -dir.x * back + (random() - 0.5) * jitter;
      arr[i * 3 + 1] = -dir.y * back + (random() - 0.5) * jitter;
      arr[i * 3 + 2] = -dir.z * back + (random() - 0.5) * jitter;
    }
    return arr;
  }, [start, pos, end, scenario.id]);

  if (!start || !pos) return null;
  if (sliderYear < scenario.startYear || sliderYear >= impact.impactYear) return null;

  const def = EFFECT_DEFS[scenario.type];
  const power = scenario.power;
  const radius = 0.05 + power * 0.055;
  const variant = (hashString(scenario.id) % 2) as 0 | 1;

  return (
    <group>
      <lineSegments geometry={trajectoryGeometry} raycast={NO_RAYCAST}>
        <lineBasicMaterial color={def.color} transparent opacity={0.35} depthWrite={false} />
      </lineSegments>
      <group position={[pos.x, pos.y, pos.z]}>
        <SpaceBodyModel variant={variant} scale={radius} />
        <Billboard>
          <mesh scale={radius * 3.4} raycast={NO_RAYCAST}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={vfx.flare}
              color={def.color}
              transparent
              opacity={0.72}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </Billboard>
        <points raycast={NO_RAYCAST}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[wakePositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={vfx.spark}
            size={0.032}
            color={def.color}
            transparent
            opacity={0.65}
            sizeAttenuation
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      </group>
    </group>
  );
}

interface ScenarioLayerProps {
  sliderYear: number;
}

export default function ScenarioLayer({ sliderYear }: ScenarioLayerProps) {
  const scenarios = useScenarioStore((s) => s.scenarios);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const setFocusTarget = useScenarioStore((s) => s.setFocusTarget);
  const setSelectedScenarioId = useScenarioStore((s) => s.setSelectedScenarioId);

  const [explosionAtlas, smokeAtlas, scorch, shockwave, smokePuff, flare, spark, spore] =
    useTexture(
      [
        ASSETS.vfx.explosionAtlas,
        ASSETS.vfx.smokeAtlas,
        ASSETS.vfx.scorch,
        ASSETS.vfx.shockwave,
        ASSETS.vfx.smokePuff,
        ASSETS.vfx.flare,
        ASSETS.vfx.spark,
        ASSETS.vfx.spore,
      ],
      (textures) => {
        for (const tex of textures) {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.needsUpdate = true;
        }
      },
    );

  const vfx = useMemo<VfxTextures>(
    () => ({ explosionAtlas, smokeAtlas, scorch, shockwave, smokePuff, flare, spark, spore }),
    [explosionAtlas, smokeAtlas, scorch, shockwave, smokePuff, flare, spark, spore],
  );

  return (
    <group>
      {scenarios.map((scenario) => {
        if (!scenarioVisible(scenario, sliderYear)) return null;
        const impact = getImpact(scenario, sliderYear);
        const isSpace = scenario.mode === 'space';
        const shellPt = isSpace ? shellPoint(scenario) : null;
        const point = impactSurfacePoint(scenario);
        const quaternion = quaternionForPoint(point);
        const markerPoint = isSpace && sliderYear < impact.impactYear && shellPt ? shellPt : point;
        const def = EFFECT_DEFS[scenario.type];
        const { lat, lng } = impactLatLng(scenario);
        const surface = scenario.surface ?? classifySurface(lat, lng);
        const nearestCity = hoveredId === scenario.id ? findNearestCity(lat, lng, 10) : null;
        const nuclearYield =
          scenario.type === 'nuclear' && scenario.nuclearPresetId
            ? formatYield(
                getNuclearPreset(scenario.nuclearPresetId).yieldKt *
                  (scenario.nuclearMultiplier ?? 1),
              )
            : null;

        return (
          <group key={scenario.id}>
            {isSpace && sliderYear < impact.impactYear && (
              <ApproachingObject scenario={scenario} sliderYear={sliderYear} impact={impact} vfx={vfx} />
            )}
            {sliderYear >= impact.impactYear &&
              (scenario.type === 'nuclear' ? (
                <NuclearEffect
                  scenario={scenario}
                  impact={impact}
                  quaternion={quaternion}
                  point={point}
                  surface={surface}
                  vfx={vfx}
                />
              ) : scenario.type === 'artillery' ? (
                <ArtilleryEffect
                  scenario={scenario}
                  impact={impact}
                  quaternion={quaternion}
                  point={point}
                  surface={surface}
                  vfx={vfx}
                />
              ) : scenario.type === 'zombie' ? (
                <ZombieEffect
                  scenario={scenario}
                  impact={impact}
                  quaternion={quaternion}
                  point={point}
                  surface={surface}
                  vfx={vfx}
                />
              ) : (
                <DebrisEffect
                  scenario={scenario}
                  impact={impact}
                  quaternion={quaternion}
                  point={point}
                  surface={surface}
                  vfx={vfx}
                />
              ))}
            <mesh
              position={[markerPoint[0], markerPoint[1], markerPoint[2]]}
              onClick={(event: ThreeEvent<MouseEvent>) => {
                event.stopPropagation();
                setFocusTarget(point);
                setSelectedScenarioId(scenario.id);
              }}
              onPointerOver={(event: ThreeEvent<PointerEvent>) => {
                event.stopPropagation();
                setHoveredId(scenario.id);
              }}
              onPointerOut={() => setHoveredId((id) => (id === scenario.id ? null : id))}
            >
              <sphereGeometry args={[0.18, 8, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {hoveredId === scenario.id && (
              <Html
                position={[markerPoint[0], markerPoint[1] + 0.16, markerPoint[2]]}
                center
                className="scene-tooltip"
                zIndexRange={[10, 0]}
              >
                <div className="scene-tooltip-inner">
                  <span className="scene-tooltip-dot" style={{ background: def.color }} />
                  <span>{scenario.name}</span>
                  {nuclearYield && <span className="scene-tooltip-dim">{nuclearYield}</span>}
                  <span className="scene-tooltip-dim">{SURFACE_LABELS[surface]}</span>
                  {nearestCity && <span className="scene-tooltip-dim">near {nearestCity.name}</span>}
                  <span className="scene-tooltip-dim">start {scenario.startYear}</span>
                  {isSpace && (
                    <span className="scene-tooltip-dim">
                      impact {impact.impactYear}
                      {impact.impactYear >= MAX_YEAR ? ' (clamped)' : ''}
                    </span>
                  )}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
