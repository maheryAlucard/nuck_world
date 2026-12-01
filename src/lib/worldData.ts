import * as THREE from 'three';
import { ASSETS } from './assets';
import { latLngToVector3, type Vector3 } from './geo';
import { GLOBE_RADIUS, type SurfaceType } from '../model/effects';

export interface CityRecord {
  name: string;
  country: string;
  lat: number;
  lng: number;
  pop: number;
  pos: Vector3;
}

export interface CountryPolygon {
  bbox: [number, number, number, number];
  rings: number[][][];
}

export interface WorldData {
  borderGeometry: THREE.BufferGeometry;
  cityGeometry: THREE.BufferGeometry;
  cities: CityRecord[];
  polygons: CountryPolygon[];
}

interface GeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

interface GeoJsonFeature {
  geometry: GeoJsonGeometry | null;
  properties: Record<string, unknown> | null;
}

interface GeoJsonCollection {
  features: GeoJsonFeature[];
}

const BORDER_RADIUS = GLOBE_RADIUS * 1.0018;
const CITY_RADIUS = GLOBE_RADIUS * 1.0025;
const MAX_STEP_DEG = 4;

function appendRingSegments(ring: number[][], positions: number[]): void {
  if (ring.length < 2) return;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[i + 1];
    if (
      typeof lng1 !== 'number' ||
      typeof lat1 !== 'number' ||
      typeof lng2 !== 'number' ||
      typeof lat2 !== 'number'
    ) {
      continue;
    }
    const dLng = lng2 - lng1;
    // Skip artificial antimeridian wrap edges
    if (Math.abs(dLng) > 180) continue;
    const dLat = lat2 - lat1;
    const spanDeg = Math.hypot(dLat, dLng);
    const steps = Math.max(1, Math.ceil(spanDeg / MAX_STEP_DEG));
    let prev = latLngToVector3(lat1, lng1, BORDER_RADIUS);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const next = latLngToVector3(lat1 + dLat * t, lng1 + dLng * t, BORDER_RADIUS);
      positions.push(prev[0], prev[1], prev[2], next[0], next[1], next[2]);
      prev = next;
    }
  }
}

function computeRingBbox(ring: number[][]): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const pt of ring) {
    const lng = pt[0];
    const lat = pt[1];
    if (typeof lng !== 'number' || typeof lat !== 'number') continue;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

function buildCountryData(collection: GeoJsonCollection): {
  borderGeometry: THREE.BufferGeometry;
  polygons: CountryPolygon[];
} {
  const positions: number[] = [];
  const polygons: CountryPolygon[] = [];
  for (const feature of collection.features ?? []) {
    const geom = feature.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon') {
      const rings = geom.coordinates as number[][][];
      for (const ring of rings) appendRingSegments(ring, positions);
      if (rings.length > 0 && rings[0].length >= 3) {
        polygons.push({ bbox: computeRingBbox(rings[0]), rings });
      }
    } else if (geom.type === 'MultiPolygon') {
      const multi = geom.coordinates as number[][][][];
      for (const poly of multi) {
        for (const ring of poly) appendRingSegments(ring, positions);
        if (poly.length > 0 && poly[0].length >= 3) {
          polygons.push({ bbox: computeRingBbox(poly[0]), rings: poly });
        }
      }
    }
  }
  const borderGeometry = new THREE.BufferGeometry();
  borderGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return { borderGeometry, polygons };
}

function parseCities(collection: GeoJsonCollection): {
  cities: CityRecord[];
  cityGeometry: THREE.BufferGeometry;
} {
  const cities: CityRecord[] = [];
  const positions: number[] = [];
  for (const feature of collection.features ?? []) {
    const geom = feature.geometry;
    const props = feature.properties;
    if (!geom || geom.type !== 'Point' || !props) continue;
    const coords = geom.coordinates as number[];
    const lng = typeof props.longitude === 'number' ? props.longitude : coords[0];
    const lat = typeof props.latitude === 'number' ? props.latitude : coords[1];
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    const name = typeof props.name === 'string' ? props.name : '';
    if (!name) continue;
    const country = typeof props.adm0name === 'string' ? props.adm0name : '';
    const pop = typeof props.pop_max === 'number' ? props.pop_max : 0;
    const pos = latLngToVector3(lat, lng, CITY_RADIUS);
    cities.push({ name, country, lat, lng, pop, pos });
    positions.push(pos[0], pos[1], pos[2]);
  }
  const cityGeometry = new THREE.BufferGeometry();
  cityGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return { cities, cityGeometry };
}

function emptyWorldData(): WorldData {
  return {
    borderGeometry: new THREE.BufferGeometry(),
    cityGeometry: new THREE.BufferGeometry(),
    cities: [],
    polygons: [],
  };
}

let cachedWorldData: WorldData | null = null;
let pendingPromise: Promise<WorldData> | null = null;

export function getCachedWorldData(): WorldData | null {
  return cachedWorldData;
}

export async function loadWorldData(): Promise<WorldData> {
  if (cachedWorldData) return cachedWorldData;
  if (pendingPromise) return pendingPromise;

  pendingPromise = (async () => {
    try {
      const [countriesRes, citiesRes] = await Promise.all([
        fetch(ASSETS.maps.countries),
        fetch(ASSETS.maps.cities),
      ]);
      const countriesJson = countriesRes.ok
        ? ((await countriesRes.json()) as GeoJsonCollection)
        : { features: [] };
      const citiesJson = citiesRes.ok
        ? ((await citiesRes.json()) as GeoJsonCollection)
        : { features: [] };

      const { borderGeometry, polygons } = buildCountryData(countriesJson);
      const { cities, cityGeometry } = parseCities(citiesJson);
      cachedWorldData = { borderGeometry, cityGeometry, cities, polygons };
      return cachedWorldData;
    } catch {
      return emptyWorldData();
    }
  })();

  return pendingPromise;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (
      typeof xi !== 'number' ||
      typeof yi !== 'number' ||
      typeof xj !== 'number' ||
      typeof yj !== 'number'
    ) {
      continue;
    }
    const intersects =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lng: number, lat: number, poly: CountryPolygon): boolean {
  const [minLng, minLat, maxLng, maxLat] = poly.bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) return false;
  if (!pointInRing(lng, lat, poly.rings[0])) return false;
  for (let h = 1; h < poly.rings.length; h++) {
    if (pointInRing(lng, lat, poly.rings[h])) return false;
  }
  return true;
}

export function classifySurface(lat: number, lng: number): SurfaceType {
  if (lat <= -60 || lat >= 72) return 'ice';
  if (!cachedWorldData || cachedWorldData.polygons.length === 0) return 'land';
  for (const poly of cachedWorldData.polygons) {
    if (pointInPolygon(lng, lat, poly)) return 'land';
  }
  return 'water';
}

export function findNearestCity(
  lat: number,
  lng: number,
  maxDeg: number = 10,
): CityRecord | null {
  if (!cachedWorldData || cachedWorldData.cities.length === 0) return null;
  const lat1 = (lat * Math.PI) / 180;
  const lng1 = (lng * Math.PI) / 180;
  let best: CityRecord | null = null;
  let bestDeg = maxDeg;

  for (const city of cachedWorldData.cities) {
    const lat2 = (city.lat * Math.PI) / 180;
    const lng2 = (city.lng * Math.PI) / 180;
    const cosAngle = Math.max(
      -1,
      Math.min(
        1,
        Math.sin(lat1) * Math.sin(lat2) +
          Math.cos(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1),
      ),
    );
    const deg = (Math.acos(cosAngle) * 180) / Math.PI;
    if (deg <= bestDeg) {
      bestDeg = deg;
      best = city;
    }
  }
  return best;
}
