import { Suspense, useCallback, useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Stars, useTexture } from '@react-three/drei';
import Globe from './Globe';
import ScenarioLayer from './ScenarioLayer';
import { GLOBE_RADIUS, SHELL_RADIUS } from '../model/effects';
import { vectorToLatLng, clampToShell, type Vector3 } from '../lib/geo';
import { ASSETS, SUN_DIRECTION } from '../lib/assets';
import { useScenarioStore } from '../store/scenarios';

interface ControlsLike {
  target: THREE.Vector3;
  update: () => void;
}

const NO_RAYCAST = () => null;

function SpaceSkybox() {
  const starmap = useTexture(ASSETS.textures.starmap, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
  });

  return (
    <mesh raycast={NO_RAYCAST}>
      <sphereGeometry args={[85, 48, 32]} />
      <meshBasicMaterial
        map={starmap}
        side={THREE.BackSide}
        depthWrite={false}
        toneMapped={false}
        color="#b8c7e0"
      />
    </mesh>
  );
}

function GlobeFallback({ onPlaceSurface }: { onPlaceSurface: (event: ThreeEvent<MouseEvent>) => void }) {
  return (
    <mesh
      onClick={(event) => {
        event.stopPropagation();
        onPlaceSurface(event);
      }}
    >
      <sphereGeometry args={[GLOBE_RADIUS, 48, 48]} />
      <meshStandardMaterial color="#0d2238" roughness={0.85} metalness={0.05} />
    </mesh>
  );
}

function CameraFocus({ controlsRef }: { controlsRef: RefObject<ControlsLike | null> }) {
  const focusTarget = useScenarioStore((s) => s.focusTarget);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    if (!focusTarget) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const target = new THREE.Vector3(focusTarget.point[0], focusTarget.point[1], focusTarget.point[2]).normalize().multiplyScalar(1);
    const endRadius = 2.7;

    const startSpherical = new THREE.Spherical().setFromVector3(camera.position.clone());
    const endDirection = target.clone().normalize();
    const endSpherical = new THREE.Spherical().setFromVector3(endDirection);
    let dTheta = endSpherical.theta - startSpherical.theta;
    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
    while (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const startRadius = camera.position.length();
    const targetStart = controls.target.clone();

    const startTime = performance.now();
    const duration = 750;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const theta = startSpherical.theta + dTheta * e;
      const phi = THREE.MathUtils.lerp(startSpherical.phi, endSpherical.phi, e);
      const radius = THREE.MathUtils.lerp(startRadius, endRadius, e);
      camera.position.setFromSpherical(new THREE.Spherical(radius, phi, theta));
      controls.target.lerpVectors(targetStart, target, e);
      controls.update();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [focusTarget, camera, controlsRef]);

  return null;
}

function CameraCapture({ setCamera }: { setCamera: (camera: THREE.Camera) => void }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => setCamera(camera), [camera, setCamera]);
  return null;
}

interface GlobeCanvasProps {
  sliderYear: number;
}

export default function GlobeCanvas({ sliderYear }: GlobeCanvasProps) {
  const armed = useScenarioStore((s) => s.armed);
  const selectedType = useScenarioStore((s) => s.selectedType);
  const addScenario = useScenarioStore((s) => s.addScenario);
  const wrapRef = useRef<HTMLDivElement>(null);
  const downPos = useRef<{ x: number; y: number } | null>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const controlsRef = useRef<ControlsLike | null>(null);

  const setCamera = useCallback((camera: THREE.Camera) => {
    cameraRef.current = camera;
  }, []);

  const guardClick = (event: { clientX: number; clientY: number }): boolean => {
    const down = downPos.current;
    if (!down) return true;
    return Math.hypot(event.clientX - down.x, event.clientY - down.y) < 6;
  };

  const placeSurface = (event: ThreeEvent<MouseEvent>) => {
    if (!armed || !selectedType) return;
    if (!guardClick(event.nativeEvent as MouseEvent)) return;
    const point = event.point;
    const { lat, lng } = vectorToLatLng([point.x, point.y, point.z]);
    addScenario(selectedType, 'surface', { lat, lng });
  };

  const placeSpace = (nativeEvent: MouseEvent) => {
    if (!armed || !selectedType) return;
    if (!guardClick(nativeEvent)) return;
    const wrap = wrapRef.current;
    const camera = cameraRef.current;
    if (!wrap || !camera) return;
    const rect = wrap.getBoundingClientRect();
    const ndcX = ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const ray = raycaster.ray;
    const origin = ray.origin;
    const dir = ray.direction;
    const b = origin.dot(dir);
    const c = origin.lengthSq() - SHELL_RADIUS * SHELL_RADIUS;
    const discriminant = b * b - c;
    if (discriminant < 0) return;
    const sqrtDisc = Math.sqrt(discriminant);
    let t = -b - sqrtDisc;
    if (t < 0) t = -b + sqrtDisc;
    if (t <= 0) return;
    const point = origin.clone().addScaledVector(dir, t);
    const [sx, sy, sz] = clampToShell([point.x, point.y, point.z]) as Vector3;
    addScenario(selectedType, 'space', { space: [sx, sy, sz] });
  };

  return (
    <div
      ref={wrapRef}
      className={`globe-wrap${armed ? ' armed' : ''}`}
      onPointerDown={(event) => {
        downPos.current = { x: event.clientX, y: event.clientY };
      }}
    >
      <Canvas
        camera={{ position: [0.8, 1.1, 3.1], fov: 42 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: false }}
        onPointerMissed={placeSpace}
      >
        <color attach="background" args={['#060a13']} />
        <Suspense fallback={null}>
          <SpaceSkybox />
        </Suspense>
        <Stars radius={90} depth={50} count={1800} factor={4} saturation={0} fade speed={0.4} />
        <ambientLight intensity={0.28} />
        <directionalLight position={SUN_DIRECTION} intensity={2.1} />
        <directionalLight position={[-5, -2, -4]} intensity={0.22} color="#6ea8ff" />
        <CameraCapture setCamera={setCamera} />
        <Suspense fallback={<GlobeFallback onPlaceSurface={placeSurface} />}>
          <Globe onPlaceSurface={placeSurface} />
          <ScenarioLayer sliderYear={sliderYear} />
        </Suspense>
        <CameraFocus controlsRef={controlsRef} />
        <OrbitControls
          ref={(controls: unknown) => { controlsRef.current = controls as ControlsLike | null; }}
          makeDefault
          enablePan={false}
          minDistance={1.6}
          maxDistance={6}
          rotateSpeed={0.6}
        />
      </Canvas>
      {armed && (
        <div className="placement-hint">
          Click the globe surface or empty space to place a{' '}
          <strong>{selectedType ?? 'scenario'}</strong>
        </div>
      )}
    </div>
  );
}
