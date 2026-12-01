import {
  MIN_YEAR,
  MAX_YEAR,
  MAX_SCENARIOS,
  clamp,
  clampNuclearMultiplier,
  clampYear,
  clampPower,
  isEffectType,
  isSurfaceType,
  type Scenario,
} from '../model/effects';

const STORAGE_KEY = 'nuck_worlds.v1';
const EXPORT_VERSION = 1;

export interface PersistedShape {
  scenarios: Scenario[];
  sliderYear: number;
}

interface RawScenario {
  id?: unknown;
  name?: unknown;
  type?: unknown;
  mode?: unknown;
  position?: unknown;
  power?: unknown;
  startYear?: unknown;
  enabled?: unknown;
  nuclearPresetId?: unknown;
  nuclearMultiplier?: unknown;
  surface?: unknown;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateScenario(raw: RawScenario, index: number): Scenario | { error: string } {
  const label = `scenario ${index + 1}`;
  if (typeof raw !== 'object' || raw === null) {
    return { error: `${label}: expected an object` };
  }
  if (!isEffectType(raw.type)) {
    return { error: `${label}: unknown effect type "${String(raw.type)}"` };
  }
  if (raw.mode !== 'surface' && raw.mode !== 'space') {
    return { error: `${label}: invalid mode "${String(raw.mode)}"` };
  }
  if (!isFiniteNumber(raw.power)) {
    return { error: `${label}: invalid power` };
  }
  if (!isFiniteNumber(raw.startYear) || raw.startYear < MIN_YEAR || raw.startYear > MAX_YEAR) {
    return { error: `${label}: startYear must be a number in ${MIN_YEAR}–${MAX_YEAR}` };
  }
  if (typeof raw.enabled !== 'boolean') {
    return { error: `${label}: enabled must be a boolean` };
  }
  const position = raw.position;
  if (typeof position !== 'object' || position === null) {
    return { error: `${label}: missing position` };
  }
  const pos = position as Record<string, unknown>;
  const scenario: Scenario = {
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `restored-${index}`,
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : `Scenario ${index + 1}`,
    type: raw.type,
    mode: raw.mode,
    position: {},
    power: clampPower(raw.power),
    startYear: clampYear(raw.startYear),
    enabled: raw.enabled,
  };
  if (typeof raw.nuclearPresetId === 'string' && raw.nuclearPresetId.length > 0) {
    scenario.nuclearPresetId = raw.nuclearPresetId;
  }
  if (isFiniteNumber(raw.nuclearMultiplier)) {
    scenario.nuclearMultiplier = clampNuclearMultiplier(raw.nuclearMultiplier);
  }
  if (isSurfaceType(raw.surface)) {
    scenario.surface = raw.surface;
  }
  if (raw.mode === 'surface') {
    if (!isFiniteNumber(pos.lat) || !isFiniteNumber(pos.lng)) {
      return { error: `${label}: surface mode requires lat and lng` };
    }
    if (pos.lat < -90 || pos.lat > 90 || pos.lng < -180 || pos.lng > 180) {
      return { error: `${label}: lat/lng out of range` };
    }
    scenario.position = { lat: pos.lat, lng: pos.lng };
  } else {
    const space = pos.space;
    if (!Array.isArray(space) || space.length !== 3 || !space.every(isFiniteNumber)) {
      return { error: `${label}: space mode requires a [x, y, z] position` };
    }
    scenario.position = { space: [space[0], space[1], space[2]] };
  }
  return scenario;
}

export function validateImport(
  data: unknown,
): { ok: true; scenarios: Scenario[]; sliderYear?: number } | { ok: false; error: string } {
  if (typeof data !== 'object' || data === null) {
    return { ok: false, error: 'File does not contain a JSON object' };
  }
  const root = data as Record<string, unknown>;
  if (root.version !== EXPORT_VERSION) {
    return { ok: false, error: `Unsupported schema version (expected ${EXPORT_VERSION})` };
  }
  if (!Array.isArray(root.scenarios)) {
    return { ok: false, error: 'Missing scenarios array' };
  }
  if (root.scenarios.length > MAX_SCENARIOS) {
    return { ok: false, error: `Too many scenarios ("${root.scenarios.length}", max ${MAX_SCENARIOS})` };
  }
  const scenarios: Scenario[] = [];
  for (let i = 0; i < root.scenarios.length; i++) {
    const result = validateScenario(root.scenarios[i] as RawScenario, i);
    if ('error' in result) {
      return { ok: false, error: result.error };
    }
    scenarios.push(result);
  }
  let sliderYear: number | undefined;
  if (root.sliderYear !== undefined) {
    if (isFiniteNumber(root.sliderYear) && root.sliderYear >= MIN_YEAR && root.sliderYear <= MAX_YEAR) {
      sliderYear = clamp(root.sliderYear, MIN_YEAR, MAX_YEAR);
    } else {
      return { ok: false, error: `Invalid sliderYear (expected a number in ${MIN_YEAR}–${MAX_YEAR})` };
    }
  }
  return { ok: true, scenarios, sliderYear };
}

export function serializeExport(scenarios: Scenario[], sliderYear: number): string {
  const payload = {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    sliderYear: clamp(sliderYear, MIN_YEAR, MAX_YEAR),
    scenarios,
  };
  return JSON.stringify(payload, null, 2);
}

function loadPersistedUnsafe(): PersistedShape | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const result = validateImport(parsed);
    if (!result.ok) {
      console.warn('[nuck_worlds] discarding corrupt saved state:', result.error);
      return null;
    }
    return {
      scenarios: result.scenarios,
      sliderYear: result.sliderYear ?? 2026,
    };
  } catch (error) {
    console.warn('[nuck_worlds] failed to load saved state:', error);
    return null;
  }
}

export function loadPersisted(): PersistedShape | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  return loadPersistedUnsafe();
}

export function persistState(shape: PersistedShape): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: EXPORT_VERSION, scenarios: shape.scenarios, sliderYear: shape.sliderYear }),
    );
  } catch (error) {
    console.warn('[nuck_worlds] failed to persist state:', error);
  }
}
