import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { GLOBE_RADIUS } from '../model/effects';
import { ASSETS, SUN_DIRECTION } from '../lib/assets';
import { getCachedWorldData, loadWorldData, type WorldData } from '../lib/worldData';

const NO_RAYCAST = () => null;

function buildRoughnessFromSpecular(specularImage: unknown): THREE.CanvasTexture | null {
  if (!specularImage || typeof document === 'undefined') return null;
  const img = specularImage as CanvasImageSource & { width?: number; height?: number };
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height);
  const pixels = data.data;
  for (let i = 0; i < pixels.length; i += 4) {
    // Specular map is bright on oceans, dark on continents -> invert to PBR roughness
    const lum = pixels[i] / 255;
    const rough = Math.round((0.92 - lum * 0.68) * 255);
    pixels[i] = rough;
    pixels[i + 1] = rough;
    pixels[i + 2] = rough;
    pixels[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function useWorldData(): WorldData | null {
  const [data, setData] = useState<WorldData | null>(() => getCachedWorldData());
  useEffect(() => {
    let active = true;
    if (!data) {
      void loadWorldData().then((loaded) => {
        if (active) setData(loaded);
      });
    }
    return () => {
      active = false;
    };
  }, [data]);
  return data;
}

interface GlobeProps {
  onPlaceSurface: (event: ThreeEvent<MouseEvent>) => void;
}

export default function Globe({ onPlaceSurface }: GlobeProps) {
  const [dayMap, nightMap, normalMap, topoMap, specularMap, cloudsMap] = useTexture(
    [
      ASSETS.textures.earthDay,
      ASSETS.textures.earthNight,
      ASSETS.textures.earthNormal,
      ASSETS.textures.earthTopology,
      ASSETS.textures.earthSpecular,
      ASSETS.textures.earthClouds,
    ],
    ([day, night, , , , clouds]) => {
      day.colorSpace = THREE.SRGBColorSpace;
      day.anisotropy = 8;
      day.needsUpdate = true;

      night.colorSpace = THREE.SRGBColorSpace;
      night.anisotropy = 4;
      night.needsUpdate = true;

      clouds.colorSpace = THREE.SRGBColorSpace;
      clouds.anisotropy = 4;
      clouds.needsUpdate = true;
    },
  );

  const roughnessMap = useMemo(
    () => buildRoughnessFromSpecular(specularMap.image),
    [specularMap],
  );

  useEffect(() => {
    return () => {
      roughnessMap?.dispose();
    };
  }, [roughnessMap]);

  const sunDirVec = useMemo(
    () => new THREE.Vector3(SUN_DIRECTION[0], SUN_DIRECTION[1], SUN_DIRECTION[2]).normalize(),
    [],
  );
  const normalScale = useMemo(() => new THREE.Vector2(0.55, 0.55), []);

  const atmosphereMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uSunDirWorld: { value: sunDirVec },
          uColor: { value: new THREE.Color('#5bb3ff') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - worldPos.xyz);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uSunDirWorld;
          uniform vec3 uColor;
          varying vec3 vWorldNormal;
          varying vec3 vViewDir;
          void main() {
            vec3 n = normalize(vWorldNormal);
            vec3 v = normalize(vViewDir);
            float ndv = dot(n, v);
            float edgeFade = smoothstep(0.0, -0.44, ndv);
            float sunFactor = smoothstep(-0.35, 0.45, dot(n, normalize(uSunDirWorld)));
            float intensity = pow(edgeFade, 1.9) * (0.16 + 0.84 * sunFactor) * 0.72;
            gl_FragColor = vec4(uColor * intensity, intensity);
          }
        `,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [sunDirVec],
  );

  useEffect(() => {
    return () => {
      atmosphereMaterial.dispose();
    };
  }, [atmosphereMaterial]);

  const cloudRef = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (cloudRef.current) cloudRef.current.rotation.y += delta * 0.01;
  });

  const worldData = useWorldData();

  return (
    <group>
      <mesh
        onClick={(event) => {
          event.stopPropagation();
          onPlaceSurface(event);
        }}
      >
        <sphereGeometry args={[GLOBE_RADIUS, 96, 96]} />
        <meshStandardMaterial
          map={dayMap}
          normalMap={normalMap}
          normalScale={normalScale}
          bumpMap={topoMap}
          bumpScale={0.035}
          roughnessMap={roughnessMap ?? undefined}
          roughness={roughnessMap ? 1 : 0.8}
          metalness={0.06}
          customProgramCacheKey={() => 'earth-night-v1'}
          onBeforeCompile={(shader) => {
            shader.uniforms.uNightMap = { value: nightMap };
            shader.uniforms.uSunDirWorld = { value: sunDirVec };
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vEarthWorldNormal;\nvarying vec2 vEarthUv;',
              )
              .replace(
                '#include <project_vertex>',
                'vEarthWorldNormal = normalize(mat3(modelMatrix) * objectNormal);\nvEarthUv = uv;\n#include <project_vertex>',
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform sampler2D uNightMap;\nuniform vec3 uSunDirWorld;\nvarying vec3 vEarthWorldNormal;\nvarying vec2 vEarthUv;',
              )
              .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                float earthSunDot = dot(normalize(vEarthWorldNormal), normalize(uSunDirWorld));
                float earthNightMix = 1.0 - smoothstep(-0.16, 0.2, earthSunDot);
                vec3 earthNightLights = texture2D(uNightMap, vEarthUv).rgb;
                totalEmissiveRadiance += earthNightLights * vec3(1.0, 0.84, 0.54) * earthNightMix * 1.45;`,
              );
          }}
        />
      </mesh>

      {worldData && worldData.borderGeometry.attributes.position && (
        <lineSegments geometry={worldData.borderGeometry} raycast={NO_RAYCAST}>
          <lineBasicMaterial color="#8cc4ff" transparent opacity={0.22} depthWrite={false} />
        </lineSegments>
      )}

      {worldData && worldData.cityGeometry.attributes.position && (
        <points geometry={worldData.cityGeometry} raycast={NO_RAYCAST}>
          <pointsMaterial size={0.014} color="#ffe29a" transparent opacity={0.55} sizeAttenuation depthWrite={false} />
        </points>
      )}

      <mesh ref={cloudRef} scale={[1.012, 1.012, 1.012]} raycast={NO_RAYCAST}>
        <sphereGeometry args={[GLOBE_RADIUS, 64, 64]} />
        <meshStandardMaterial
          map={cloudsMap}
          transparent
          opacity={0.82}
          roughness={1}
          metalness={0}
          depthWrite={false}
        />
      </mesh>

      <mesh scale={[1.12, 1.12, 1.12]} material={atmosphereMaterial} raycast={NO_RAYCAST}>
        <sphereGeometry args={[GLOBE_RADIUS, 48, 48]} />
      </mesh>
    </group>
  );
}
