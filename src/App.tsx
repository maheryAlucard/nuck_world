import { useEffect } from 'react';
import GlobeCanvas from './components/GlobeCanvas';
import Panel from './components/Panel';
import TimelineBar from './components/TimelineBar';
import { useScenarioStore } from './store/scenarios';
import { persistState } from './lib/persistence';

export default function App() {
  const sliderYear = useScenarioStore((s) => s.sliderYear);
  const toast = useScenarioStore((s) => s.toast);
  const setToast = useScenarioStore((s) => s.setToast);

  useEffect(() => {
    let timeout: number | undefined;
    const unsubscribe = useScenarioStore.subscribe((state) => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        persistState({ scenarios: state.scenarios, sliderYear: state.sliderYear });
      }, 300);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(id);
  }, [toast, setToast]);

  return (
    <div className="app">
      <div className="viewport">
        <GlobeCanvas sliderYear={sliderYear} />
      </div>
      <aside className="panel-column">
        <Panel />
      </aside>
      <footer className="timeline-column">
        <TimelineBar />
      </footer>
      {toast && <div className={`toast toast-${toast.kind}`} role="status">{toast.text}</div>}
    </div>
  );
}
