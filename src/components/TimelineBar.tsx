import { useEffect } from 'react';
import { MAX_YEAR, MIN_YEAR, TIME_SPEED_RATES, type TimeSpeed } from '../model/effects';
import { useScenarioStore } from '../store/scenarios';

const SPEEDS: Array<{ value: TimeSpeed; label: string; help: string }> = [
  { value: 'realtime', label: 'Realtime', help: '1 year per second' },
  { value: 'slowed', label: 'Slowed', help: '0.25 year per second' },
];

export default function TimelineBar() {
  const sliderYear = useScenarioStore((s) => s.sliderYear);
  const playing = useScenarioStore((s) => s.playing);
  const speed = useScenarioStore((s) => s.speed);
  const setYear = useScenarioStore((s) => s.setYear);
  const setPlaying = useScenarioStore((s) => s.setPlaying);
  const setSpeed = useScenarioStore((s) => s.setSpeed);
  const scenarioCount = useScenarioStore((s) => s.scenarios.length);
  const enabledCount = useScenarioStore((s) => s.scenarios.filter((sc) => sc.enabled).length);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      const state = useScenarioStore.getState();
      const next = state.sliderYear + delta * TIME_SPEED_RATES[state.speed];
      if (next >= MAX_YEAR) {
        state.setYear(MAX_YEAR);
        state.setPlaying(false);
        return;
      }
      state.setYear(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <div className="timeline-bar">
      <button
        type="button"
        className="timeline-play"
        onClick={() => {
          if (!playing && sliderYear >= MAX_YEAR) {
            setYear(MIN_YEAR);
            setPlaying(true);
            return;
          }
          setPlaying(!playing);
        }}
        aria-label={playing ? 'Pause timeline' : 'Play timeline'}
      >
        {playing ? 'Pause' : 'Play'}
      </button>
      <div className="speed-toggle" role="group" aria-label="Simulation speed">
        {SPEEDS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            className={`speed-button${speed === entry.value ? ' active' : ''}`}
            aria-pressed={speed === entry.value}
            title={entry.help}
            onClick={() => setSpeed(entry.value)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <input
        type="range"
        min={MIN_YEAR}
        max={MAX_YEAR}
        step={0.05}
        value={sliderYear}
        onChange={(event) => {
          setPlaying(false);
          setYear(Number(event.target.value));
        }}
        aria-label="View year"
      />
      <div className="timeline-year" aria-live="off">{sliderYear.toFixed(1)}</div>
      <div className="timeline-meta">
        {scenarioCount} scenario{scenarioCount === 1 ? '' : 's'} · {enabledCount} enabled
      </div>
    </div>
  );
}
