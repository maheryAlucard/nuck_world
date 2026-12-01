import { useRef, type ChangeEvent } from 'react';
import {
  EFFECT_DEFS,
  EFFECT_TYPES,
  MAX_NUCLEAR_MULTIPLIER,
  MAX_SCENARIOS,
  MAX_YEAR,
  MIN_NUCLEAR_MULTIPLIER,
  MIN_YEAR,
  NUCLEAR_PRESETS,
  SURFACE_LABELS,
  formatYield,
  getImpact,
  getNuclearPreset,
} from '../model/effects';
import { useScenarioStore, selectTypeAndArm } from '../store/scenarios';
import { serializeExport, validateImport } from '../lib/persistence';
import { impactSurfacePoint } from '../lib/geo';

export default function Panel() {
  const scenarios = useScenarioStore((s) => s.scenarios);
  const selectedType = useScenarioStore((s) => s.selectedType);
  const armed = useScenarioStore((s) => s.armed);
  const power = useScenarioStore((s) => s.power);
  const nuclearPresetId = useScenarioStore((s) => s.nuclearPresetId);
  const nuclearMultiplier = useScenarioStore((s) => s.nuclearMultiplier);
  const placementStartYear = useScenarioStore((s) => s.placementStartYear);
  const selectedScenarioId = useScenarioStore((s) => s.selectedScenarioId);
  const sliderYear = useScenarioStore((s) => s.sliderYear);
  const setSelectedType = useScenarioStore((s) => s.setSelectedType);
  const setArmed = useScenarioStore((s) => s.setArmed);
  const setPower = useScenarioStore((s) => s.setPower);
  const setNuclearPresetId = useScenarioStore((s) => s.setNuclearPresetId);
  const setNuclearMultiplier = useScenarioStore((s) => s.setNuclearMultiplier);
  const setPlacementStartYear = useScenarioStore((s) => s.setPlacementStartYear);
  const removeScenario = useScenarioStore((s) => s.removeScenario);
  const toggleScenario = useScenarioStore((s) => s.toggleScenario);
  const setScenarios = useScenarioStore((s) => s.setScenarios);
  const clearAll = useScenarioStore((s) => s.clearAll);
  const setToast = useScenarioStore((s) => s.setToast);
  const setFocusTarget = useScenarioStore((s) => s.setFocusTarget);
  const setSelectedScenarioId = useScenarioStore((s) => s.setSelectedScenarioId);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = () => {
    const json = serializeExport(scenarios, sliderYear);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'nuck-worlds-export.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setToast({ text: 'Exported scenarios JSON', kind: 'info' });
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = validateImport(parsed);
      if (!result.ok) {
        setToast({ text: `Import failed: ${result.error}`, kind: 'error' });
        return;
      }
      setScenarios(result.scenarios);
      if (result.sliderYear !== undefined) {
        useScenarioStore.getState().setYear(result.sliderYear);
      }
      setToast({ text: `Imported ${result.scenarios.length} scenario${result.scenarios.length === 1 ? '' : 's'}`, kind: 'info' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      setToast({ text: `Import failed: ${message}`, kind: 'error' });
    }
  };

  const handleClearAll = () => {
    if (scenarios.length === 0) return;
    if (!window.confirm(`Delete all ${scenarios.length} scenario${scenarios.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    clearAll();
    setToast({ text: 'All scenarios cleared', kind: 'info' });
  };

  const focusScenario = (id: string) => {
    const scenario = scenarios.find((s) => s.id === id);
    if (!scenario) return;
    setFocusTarget(impactSurfacePoint(scenario));
    setSelectedScenarioId(id);
  };

  return (
    <div className="panel">
      <header className="panel-header">
        <h1 className="panel-title">World Explosion Playground</h1>
        <p className="panel-subtitle">Place disasters on the globe — or in space — and scrub the year.</p>
      </header>

      <section className="panel-section">
        <h2 className="panel-section-title">1 · Effect library</h2>
        <div className="effect-cards">
          {EFFECT_TYPES.map((type) => {
            const def = EFFECT_DEFS[type];
            const isSelected = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                className={`effect-card${isSelected ? ' selected' : ''}`}
                onClick={() => {
                  if (isSelected) {
                    setArmed(!armed);
                  } else {
                    selectTypeAndArm(type);
                  }
                }}
              >
                <span className="effect-dot" style={{ background: def.color }} />
                <span className="effect-card-body">
                  <span className="effect-name">{def.name}</span>
                  <span className="effect-desc">{def.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel-section">
        <h2 className="panel-section-title">2 · Placement</h2>
        <button
          type="button"
          className={`arm-button${armed ? ' armed' : ''}`}
          onClick={() => {
            const next = !armed;
            setArmed(next);
            if (next) {
              if (!selectedType) setSelectedType('nuclear');
              setPlacementStartYear(sliderYear);
            }
          }}
        >
          {armed ? 'Stop placing…' : 'Arm placement'}
        </button>
        {selectedType === 'nuclear' ? (
          <>
            <label className="field">
              <span>
                Bomb type <strong>{getNuclearPreset(nuclearPresetId).year}</strong>
              </span>
              <select
                value={nuclearPresetId}
                onChange={(event) => setNuclearPresetId(event.target.value)}
              >
                {NUCLEAR_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} ({formatYield(preset.yieldKt)})
                  </option>
                ))}
              </select>
            </label>
            <p className="preset-note">{getNuclearPreset(nuclearPresetId).note}</p>
            <label className="field">
              <span>
                Multiplier <strong>&times;{nuclearMultiplier}</strong>
              </span>
              <input
                type="range"
                min={MIN_NUCLEAR_MULTIPLIER}
                max={MAX_NUCLEAR_MULTIPLIER}
                step={1}
                value={nuclearMultiplier}
                onChange={(event) => setNuclearMultiplier(Number(event.target.value))}
              />
            </label>
            <div className="yield-readout">
              <span>Total yield</span>
              <strong>
                {formatYield(getNuclearPreset(nuclearPresetId).yieldKt * nuclearMultiplier)}
              </strong>
            </div>
          </>
        ) : (
          <label className="field">
            <span>Power <strong>{Math.round(power * 100)}%</strong></span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={power}
              onChange={(event) => setPower(Number(event.target.value))}
            />
          </label>
        )}
        <label className="field">
          <span>Start year</span>
          <input
            type="number"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={placementStartYear}
            onChange={(event) => setPlacementStartYear(Number(event.target.value))}
          />
        </label>
      </section>

      <section className="panel-section scenarios-section">
        <h2 className="panel-section-title">
          3 · Placed scenarios <span className="count-badge">{scenarios.length}/{MAX_SCENARIOS}</span>
        </h2>
        {scenarios.length === 0 ? (
          <p className="empty-note">No scenarios yet. Arm placement and click the globe.</p>
        ) : (
          <div className="scenario-list">
            {scenarios.map((scenario) => {
              const def = EFFECT_DEFS[scenario.type];
              const impact = getImpact(scenario, sliderYear);
              const nuclearYield =
                scenario.type === 'nuclear' && scenario.nuclearPresetId
                  ? formatYield(
                      getNuclearPreset(scenario.nuclearPresetId).yieldKt *
                        (scenario.nuclearMultiplier ?? 1),
                    )
                  : null;
              const surfaceLabel = scenario.surface ? SURFACE_LABELS[scenario.surface] : null;
              return (
                <div
                  key={scenario.id}
                  className={`scenario-row${scenario.enabled ? '' : ' disabled'}${scenario.id === selectedScenarioId ? ' selected' : ''}`}
                  onClick={() => focusScenario(scenario.id)}
                >
                  <span className="scenario-dot" style={{ background: def.color }} />
                  <span className="scenario-body">
                    <span className="scenario-name">{scenario.name}</span>
                    <span className="scenario-meta">
                      {nuclearYield ?? def.short}
                      {surfaceLabel ? ` · ${surfaceLabel}` : ''} · start {scenario.startYear}
                      {scenario.mode === 'space' ? ` · impact ${impact.impactYear}` : ''}
                    </span>
                  </span>
                  <label className="switch" title={scenario.enabled ? 'Disable' : 'Enable'}>
                    <input
                      type="checkbox"
                      checked={scenario.enabled}
                      onChange={() => toggleScenario(scenario.id)}
                      onClick={(event) => event.stopPropagation()}
                    />
                    <span className="switch-track" />
                  </label>
                  <button
                    type="button"
                    className="scenario-remove"
                    title="Delete scenario"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeScenario(scenario.id);
                    }}
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel-section actions-section">
        <h2 className="panel-section-title">Actions</h2>
        <div className="action-buttons">
          <button type="button" onClick={handleExport}>Export JSON</button>
          <button type="button" onClick={() => fileInputRef.current?.click()}>Import JSON</button>
          <button type="button" className="danger" onClick={handleClearAll}>Clear all</button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden-file"
          onChange={handleImportFile}
        />
      </section>
    </div>
  );
}
