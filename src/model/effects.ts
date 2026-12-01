export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;
export const DEFAULT_START_YEAR = 2026;
export const GLOBE_RADIUS = 1;
export const SHELL_RADIUS = 1.6;
export const MAX_SCENARIOS = 50;
export const MAX_TRAVEL_YEARS = 12;
export const MIN_IMPACT_STRENGTH = 0.2;
const SHELL_DELTA = SHELL_RADIUS - GLOBE_RADIUS;

export type EffectType = 'nuclear' | 'artillery' | 'zombie' | 'debris';
export type ScenarioMode = 'surface' | 'space';
export type SurfaceType = 'land' | 'water' | 'ice';

export const SURFACE_LABELS: Record<SurfaceType, string> = {
  land: 'Land',
  water: 'Ocean',
  ice: 'Polar ice',
};

export function isSurfaceType(value: unknown): value is SurfaceType {
  return value === 'land' || value === 'water' || value === 'ice';
}

export interface NuclearPreset {
  id: string;
  name: string;
  year: number;
  yieldKt: number;
  note: string;
}

export const NUCLEAR_PRESETS: NuclearPreset[] = [
  { id: 'davy-crockett', name: 'Davy Crockett', year: 1961, yieldKt: 0.02, note: 'Tactical recoilless gun warhead' },
  { id: 'b61-low', name: 'B61-12 Tactical', year: 2020, yieldKt: 0.3, note: 'Low-yield dial-a-yield mode' },
  { id: 'little-boy', name: 'Little Boy — Hiroshima', year: 1945, yieldKt: 15, note: 'First nuclear weapon used in war' },
  { id: 'trinity', name: 'Gadget — Trinity', year: 1945, yieldKt: 20, note: 'First nuclear detonation' },
  { id: 'fat-man', name: 'Fat Man — Nagasaki', year: 1945, yieldKt: 21, note: 'Implosion plutonium bomb' },
  { id: 'w76', name: 'W76 Trident II', year: 1978, yieldKt: 100, note: 'Submarine-launched ballistic warhead' },
  { id: 'w87', name: 'W87 Minuteman III', year: 1986, yieldKt: 300, note: 'ICBM thermonuclear warhead' },
  { id: 'w88', name: 'W88 Trident II', year: 1989, yieldKt: 475, note: 'High-yield SLBM warhead' },
  { id: 'b83', name: 'B83 Strategic', year: 1983, yieldKt: 1200, note: 'Largest active US gravity bomb' },
  { id: 'ivy-mike', name: 'Ivy Mike', year: 1952, yieldKt: 10400, note: 'First staged thermonuclear test' },
  { id: 'castle-bravo', name: 'Castle Bravo', year: 1954, yieldKt: 15000, note: 'Largest US nuclear test' },
  { id: 'b41', name: 'B41', year: 1961, yieldKt: 25000, note: 'Highest-yield US thermonuclear bomb' },
  { id: 'tsar-bomba', name: 'Tsar Bomba — Test', year: 1961, yieldKt: 50000, note: 'Largest nuclear weapon ever detonated' },
  { id: 'tsar-bomba-full', name: 'Tsar Bomba — Full Design', year: 1961, yieldKt: 100000, note: 'Theoretical 100 Mt configuration' },
];

export const DEFAULT_NUCLEAR_PRESET_ID = 'little-boy';
export const MIN_NUCLEAR_MULTIPLIER = 1;
export const MAX_NUCLEAR_MULTIPLIER = 100;

export function getNuclearPreset(id: string | undefined): NuclearPreset {
  return NUCLEAR_PRESETS.find((preset) => preset.id === id) ?? NUCLEAR_PRESETS[2];
}

export function clampNuclearMultiplier(multiplier: number): number {
  if (!Number.isFinite(multiplier)) return MIN_NUCLEAR_MULTIPLIER;
  return clamp(Math.round(multiplier), MIN_NUCLEAR_MULTIPLIER, MAX_NUCLEAR_MULTIPLIER);
}

export function formatYield(yieldKt: number): string {
  if (yieldKt < 1) {
    const tons = Math.round(yieldKt * 1000);
    return `${tons} t`;
  }
  if (yieldKt < 1000) {
    const val = yieldKt >= 100 ? Math.round(yieldKt) : Number(yieldKt.toFixed(1));
    return `${val.toLocaleString()} kt`;
  }
  if (yieldKt < 1_000_000) {
    const mt = yieldKt / 1000;
    const val = mt >= 100 ? Math.round(mt) : Number(mt.toFixed(2));
    return `${val.toLocaleString()} Mt`;
  }
  const gt = yieldKt / 1_000_000;
  const val = gt >= 100 ? Math.round(gt) : Number(gt.toFixed(2));
  return `${val.toLocaleString()} Gt`;
}

export function yieldKtToPower(yieldKt: number): number {
  const logY = Math.log10(Math.max(0.01, yieldKt));
  const minLog = -1.7;
  const maxLog = 6.0;
  const normalized = 0.12 + ((logY - minLog) / (maxLog - minLog)) * (1.0 - 0.12);
  return clamp(normalized, 0.12, 1.35);
}

export interface Scenario {
  id: string;
  name: string;
  type: EffectType;
  mode: ScenarioMode;
  position: { lat?: number; lng?: number; space?: [number, number, number] };
  power: number;
  startYear: number;
  enabled: boolean;
  nuclearPresetId?: string;
  nuclearMultiplier?: number;
  surface?: SurfaceType;
}

export interface EffectDefinition {
  type: EffectType;
  name: string;
  short: string;
  description: string;
  color: string;
}

export const EFFECT_DEFS: Record<EffectType, EffectDefinition> = {
  nuclear: {
    type: 'nuclear',
    name: 'Nuclear blast',
    short: 'Nuclear',
    description: 'Fireball, then crater + growing fallout ring',
    color: '#ff8a3d',
  },
  artillery: {
    type: 'artillery',
    name: 'Conventional artillery',
    short: 'Artillery',
    description: 'Small short-lived flash, no fallout',
    color: '#ffc857',
  },
  zombie: {
    type: 'zombie',
    name: 'Zombie outbreak',
    short: 'Zombie',
    description: 'Spreading ring, grows each year',
    color: '#7ae84b',
  },
  debris: {
    type: 'debris',
    name: 'Debris cloud',
    short: 'Debris',
    description: 'Particle cloud decaying over ~5 years',
    color: '#c98f4e',
  },
};

export const EFFECT_TYPES: EffectType[] = ['nuclear', 'artillery', 'zombie', 'debris'];

export function isEffectType(value: unknown): value is EffectType {
  return value === 'nuclear' || value === 'artillery' || value === 'zombie' || value === 'debris';
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampYear(year: number): number {
  return clamp(Math.round(year), MIN_YEAR, MAX_YEAR);
}

export const TIME_SPEED_RATES = { realtime: 1, slowed: 0.25 } as const;
export type TimeSpeed = keyof typeof TIME_SPEED_RATES;
export const DEFAULT_TIME_SPEED: TimeSpeed = 'realtime';

export function clampPower(power: number): number {
  return clamp(power, 0, 1.35);
}

export function spaceDistance(position: Scenario['position']): number {
  const space = position.space;
  if (!space) return SHELL_RADIUS;
  return Math.hypot(space[0], space[1], space[2]);
}

export interface ImpactDetails {
  impactYear: number;
  travelYears: number;
  strength: number;
  distance: number;
  yearsSinceImpact: number;
}

export function getImpact(scenario: Scenario, sliderYear: number): ImpactDetails {
  const start = clampYear(scenario.startYear);
  if (scenario.mode === 'surface') {
    return {
      impactYear: start,
      travelYears: 0,
      strength: 1,
      distance: 0,
      yearsSinceImpact: Math.max(0, sliderYear - start),
    };
  }
  const distance = clamp(spaceDistance(scenario.position), GLOBE_RADIUS, SHELL_RADIUS);
  const travelYears = Math.round(((distance - GLOBE_RADIUS) / SHELL_DELTA) * MAX_TRAVEL_YEARS);
  const impactYear = Math.min(start + travelYears, MAX_YEAR);
  const strength = clamp(1 - (distance - GLOBE_RADIUS) / SHELL_DELTA, MIN_IMPACT_STRENGTH, 1);
  return {
    impactYear,
    travelYears,
    strength,
    distance,
    yearsSinceImpact: Math.max(0, sliderYear - impactYear),
  };
}

export function scenarioVisible(scenario: Scenario, sliderYear: number): boolean {
  if (!scenario.enabled) return false;
  if (sliderYear < scenario.startYear) return false;
  return true;
}
