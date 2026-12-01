import { create } from 'zustand';
import {
  DEFAULT_NUCLEAR_PRESET_ID,
  DEFAULT_START_YEAR,
  DEFAULT_TIME_SPEED,
  EFFECT_DEFS,
  MAX_SCENARIOS,
  MAX_YEAR,
  MIN_YEAR,
  clamp,
  clampNuclearMultiplier,
  clampPower,
  clampYear,
  getNuclearPreset,
  isEffectType,
  yieldKtToPower,
  type EffectType,
  type Scenario,
  type TimeSpeed,
} from '../model/effects';
import { impactLatLng } from '../lib/geo';
import { classifySurface } from '../lib/worldData';
import { loadPersisted } from '../lib/persistence';

function genId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fall through to legacy id
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface Toast {
  text: string;
  kind: 'info' | 'error';
}

export interface FocusTarget {
  point: [number, number, number];
  nonce: number;
}

interface ScenarioStore {
  scenarios: Scenario[];
  sliderYear: number;
  playing: boolean;
  speed: TimeSpeed;
  selectedType: EffectType | null;
  armed: boolean;
  power: number;
  nuclearPresetId: string;
  nuclearMultiplier: number;
  placementStartYear: number;
  toast: Toast | null;
  focusTarget: FocusTarget | null;
  selectedScenarioId: string | null;
  addScenario: (type: EffectType, mode: Scenario['mode'], position: Scenario['position']) => void;
  removeScenario: (id: string) => void;
  toggleScenario: (id: string) => void;
  clearAll: () => void;
  setScenarios: (scenarios: Scenario[]) => void;
  setYear: (year: number) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: TimeSpeed) => void;
  setSelectedType: (type: EffectType | null) => void;
  setArmed: (armed: boolean) => void;
  setPower: (power: number) => void;
  setNuclearPresetId: (id: string) => void;
  setNuclearMultiplier: (multiplier: number) => void;
  setPlacementStartYear: (year: number) => void;
  setToast: (toast: Toast | null) => void;
  setFocusTarget: (point: [number, number, number] | null) => void;
  setSelectedScenarioId: (id: string | null) => void;
}

const persisted = loadPersisted();

export const useScenarioStore = create<ScenarioStore>((set, get) => ({
  scenarios: persisted?.scenarios ?? [],
  sliderYear: persisted?.sliderYear ?? DEFAULT_START_YEAR,
  playing: false,
  speed: DEFAULT_TIME_SPEED,
  selectedType: 'nuclear',
  armed: false,
  power: 0.6,
  nuclearPresetId: DEFAULT_NUCLEAR_PRESET_ID,
  nuclearMultiplier: 1,
  placementStartYear: DEFAULT_START_YEAR,
  toast: null,
  focusTarget: null,
  selectedScenarioId: null,

  addScenario: (type, mode, position) => {
    const state = get();
    if (!isEffectType(type)) return;
    if (state.scenarios.length >= MAX_SCENARIOS) {
      set({ toast: { text: `Scenario limit reached (max ${MAX_SCENARIOS})`, kind: 'error' } });
      return;
    }
    const def = EFFECT_DEFS[type];
    const count = state.scenarios.filter((s) => s.type === type).length + 1;
    const { lat, lng } = impactLatLng({ mode, position } as Scenario);
    const surface = classifySurface(lat, lng);

    let power = clampPower(state.power);
    let name = `${def.short} ${count}`;
    let nuclearPresetId: string | undefined;
    let nuclearMultiplier: number | undefined;

    if (type === 'nuclear') {
      const preset = getNuclearPreset(state.nuclearPresetId);
      const mult = clampNuclearMultiplier(state.nuclearMultiplier);
      const effectiveYieldKt = preset.yieldKt * mult;
      power = yieldKtToPower(effectiveYieldKt);
      nuclearPresetId = preset.id;
      nuclearMultiplier = mult;
      name = `${preset.name}${mult > 1 ? ` ×${mult}` : ''}`;
    }

    const scenario: Scenario = {
      id: genId(),
      name,
      type,
      mode,
      position,
      power,
      startYear: clampYear(state.placementStartYear),
      enabled: true,
      surface,
      ...(nuclearPresetId !== undefined ? { nuclearPresetId } : {}),
      ...(nuclearMultiplier !== undefined ? { nuclearMultiplier } : {}),
    };
    set({ scenarios: [...state.scenarios, scenario] });
  },

  removeScenario: (id) => set({ scenarios: get().scenarios.filter((s) => s.id !== id) }),

  toggleScenario: (id) =>
    set({
      scenarios: get().scenarios.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    }),

  clearAll: () => set({ scenarios: [], selectedScenarioId: null, focusTarget: null }),

  setScenarios: (scenarios) => set({ scenarios, selectedScenarioId: null }),

  setYear: (year) => set({ sliderYear: clamp(year, MIN_YEAR, MAX_YEAR) }),

  setPlaying: (playing) => set({ playing }),

  setSpeed: (speed) => set({ speed }),

  setSelectedType: (type) => set({ selectedType: type }),

  setArmed: (armed) => set({ armed }),

  setPower: (power) => set({ power: clampPower(power) }),

  setNuclearPresetId: (nuclearPresetId) => set({ nuclearPresetId }),

  setNuclearMultiplier: (multiplier) => set({ nuclearMultiplier: clampNuclearMultiplier(multiplier) }),

  setPlacementStartYear: (year) => set({ placementStartYear: clampYear(year) }),

  setToast: (toast) => set({ toast }),

  setFocusTarget: (point) => set({ focusTarget: point ? { point, nonce: Date.now() } : null }),

  setSelectedScenarioId: (id) => set({ selectedScenarioId: id }),
}));

export function selectTypeAndArm(type: EffectType): void {
  const state = useScenarioStore.getState();
  state.setSelectedType(type);
  state.setArmed(true);
  state.setPlacementStartYear(state.sliderYear);
}
