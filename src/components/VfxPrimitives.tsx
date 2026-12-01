import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Billboard, useGLTF } from '@react-three/drei';
import { GLOBE_RADIUS } from '../model/effects';
import { ASSETS } from '../lib/assets';

export const NO_RAYCAST = () => null;

export interface FlipbookBillboardProps {
  texture: THREE.Texture;
  cols: number;
  rows: number;
  frame: number;
  loopFps?: number;
  size: number;
  position?: [number, number, number];
  opacity?: number;
  tint?: string;
  blending?: THREE.Blending;
}

export function FlipbookBillboard({
  texture,
  cols,
  rows,
  frame,
  loopFps,
  size,
  position = [0, 0, 0],
  opacity = 1,
  tint = '#ffffff',
  blending = THREE.NormalBlending,
}: FlipbookBillboardProps) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const shaderArgs = useMemo(
    () => ({
      uniforms: {
        uMap: { value: texture },
        uCols: { value: cols },
        uRows: { value: rows },
        uFrame: { value: 0 },
        uOpacity: { value: 1 },
        uTint: { value: new THREE.Color('#ffffff') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uCols;
        uniform float uRows;
        uniform float uFrame;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec2 vUv;

        vec4 sampleCell(float idx) {
          float col = mod(idx, uCols);
          float row = floor(idx / uCols);
          vec2 cellUv = vec2(
            (col + vUv.x) / uCols,
            ((uRows - 1.0 - row) + vUv.y) / uRows
          );
          return texture2D(uMap, cellUv);
        }

        void main() {
          float total = uCols * uRows;
          float clamped = clamp(uFrame, 0.0, max(0.0, total - 1.0));
          float f0 = floor(clamped);
          float f1 = min(total - 1.0, f0 + 1.0);
          vec4 tex = mix(sampleCell(f0), sampleCell(f1), fract(clamped));
          float alpha = tex.a * uOpacity;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(tex.rgb * uTint, alpha);
        }
      `,
    }),
    [texture, cols, rows],
  );

  useEffect(() => {
    const mat = matRef.current;
    if (!mat) return;
    if (loopFps === undefined) {
      mat.uniforms.uFrame.value = frame;
    }
    mat.uniforms.uOpacity.value = opacity;
    (mat.uniforms.uTint.value as THREE.Color).set(tint);
  }, [frame, loopFps, opacity, tint, shaderArgs]);

  useFrame(({ clock }) => {
    const mat = matRef.current;
    if (mat && loopFps !== undefined) {
      const total = cols * rows;
      mat.uniforms.uFrame.value = (frame + clock.elapsedTime * loopFps) % total;
    }
  });

  return (
    <Billboard position={position}>
      <mesh scale={size} raycast={NO_RAYCAST}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={matRef}
          args={[shaderArgs]}
          transparent
          depthWrite={false}
          blending={blending}
        />
      </mesh>
    </Billboard>
  );
}

function buildSphericalCapGeometry(
  radius: number,
  angularRadius: number,
  rings: number = 10,
  segments: number = 36,
): THREE.BufferGeometry {
  const safeTheta = Math.max(0.008, Math.min(1.15, angularRadius));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const frac = r / rings;
    const theta = frac * safeTheta;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let s = 0; s <= segments; s++) {
      const phi = (s / segments) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      positions.push(radius * sinT * cosP, radius * sinT * sinP, radius * cosT);
      uvs.push(0.5 + 0.49 * frac * cosP, 0.5 + 0.49 * frac * sinP);
    }
  }

  const stride = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * stride + s;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export interface SphericalCapDecalProps {
  quaternion: THREE.Quaternion;
  texture: THREE.Texture;
  angularRadius: number;
  altitudeOffset?: number;
  color?: string;
  opacity?: number;
  blending?: THREE.Blending;
}

export function SphericalCapDecal({
  quaternion,
  texture,
  angularRadius,
  altitudeOffset = 0.005,
  color = '#ffffff',
  opacity = 1,
  blending = THREE.NormalBlending,
}: SphericalCapDecalProps) {
  const quantizedRadius = Math.round(angularRadius * 200) / 200;
  const geometry = useMemo(
    () => buildSphericalCapGeometry(GLOBE_RADIUS + altitudeOffset, quantizedRadius),
    [altitudeOffset, quantizedRadius],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh quaternion={quaternion} geometry={geometry} raycast={NO_RAYCAST}>
      <meshBasicMaterial
        map={texture}
        color={color}
        transparent
        opacity={opacity}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={blending}
      />
    </mesh>
  );
}

export interface SpaceBodyModelProps {
  variant: 0 | 1;
  scale: number;
}

export function SpaceBodyModel({ variant, scale }: SpaceBodyModelProps) {
  const modelUrl = variant === 0 ? ASSETS.models.asteroidBennu : ASSETS.models.asteroidItokawa;
  const gltf = useGLTF(modelUrl);
  const spinRef = useRef<THREE.Group>(null);

  const normalized = useMemo(() => {
    const clone = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxRadius = Math.max(0.0001, size.length() * 0.5);
    const unitScale = 1 / maxRadius;

    clone.position.set(-center.x * unitScale, -center.y * unitScale, -center.z * unitScale);
    clone.scale.setScalar(unitScale);

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.raycast = NO_RAYCAST;
        const mat = mesh.material;
        if (mat && !Array.isArray(mat) && mat instanceof THREE.MeshStandardMaterial) {
          mat.roughness = Math.max(mat.roughness, 0.85);
          mat.metalness = Math.min(mat.metalness, 0.12);
        }
      }
    });
    return clone;
  }, [gltf.scene]);

  useFrame((_, delta) => {
    if (spinRef.current) {
      spinRef.current.rotation.x += delta * 0.45;
      spinRef.current.rotation.y += delta * 0.7;
      spinRef.current.rotation.z += delta * 0.25;
    }
  });

  return (
    <group ref={spinRef} scale={scale}>
      <primitive object={normalized} />
    </group>
  );
}

useGLTF.preload(ASSETS.models.asteroidBennu);
useGLTF.preload(ASSETS.models.asteroidItokawa);
