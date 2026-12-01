import { GLOBE_RADIUS, SHELL_RADIUS, type Scenario } from '../model/effects';

export type Vector3 = [number, number, number];

export function latLngToVector3(lat: number, lng: number, radius: number = GLOBE_RADIUS): Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return [
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  ];
}

export function vectorToLatLng(point: Vector3): { lat: number; lng: number } {
  const r = Math.hypot(point[0], point[1], point[2]);
  const safeR = r < 1e-9 ? 1e-9 : r;
  const lat = 90 - Math.acos(Math.max(-1, Math.min(1, point[1] / safeR))) * (180 / Math.PI);
  const sinPhi = Math.sqrt(Math.max(0, 1 - Math.pow(point[1] / safeR, 2)));
  if (sinPhi < 1e-9) {
    return { lat: lat >= 0 ? 90 : -90, lng: 0 };
  }
  const theta = Math.atan2(point[2], -point[0]);
  let lng = (theta * 180) / Math.PI - 180;
  while (lng > 180) lng -= 360;
  while (lng <= -180) lng += 360;
  return { lat, lng };
}

export function normalize(vector: Vector3): Vector3 {
  const r = Math.hypot(vector[0], vector[1], vector[2]);
  if (r < 1e-9) return [0, 1, 0];
  return [vector[0] / r, vector[1] / r, vector[2] / r];
}

export function scaleTo(vector: Vector3, radius: number): Vector3 {
  const n = normalize(vector);
  return [n[0] * radius, n[1] * radius, n[2] * radius];
}

export function clampToShell(vector: Vector3): Vector3 {
  const n = normalize(vector);
  return [n[0] * SHELL_RADIUS, n[1] * SHELL_RADIUS, n[2] * SHELL_RADIUS];
}

export function impactSurfacePoint(scenario: Scenario): Vector3 {
  if (scenario.mode === 'surface' && scenario.position.lat !== undefined && scenario.position.lng !== undefined) {
    return latLngToVector3(scenario.position.lat, scenario.position.lng);
  }
  const space = scenario.position.space;
  if (space) {
    return scaleTo(space, GLOBE_RADIUS);
  }
  return [0, GLOBE_RADIUS, 0];
}

export function impactLatLng(scenario: Scenario): { lat: number; lng: number } {
  return vectorToLatLng(impactSurfacePoint(scenario));
}

export function shellPoint(scenario: Scenario): Vector3 | null {
  const space = scenario.position.space;
  if (!space) return null;
  return clampToShell(space);
}
