import { useEffect, useState } from 'react';
import type { IdeaUnit } from '../core/notes.ts';
import { canSpeak, speak } from '../io/speech.ts';
import type { Settings } from '../state/store.ts';
import { SpeakerIcon } from './icons.tsx';
import { LANGUAGES } from './languages.ts';
import { ModelProgress } from './ModelStatus.tsx';

interface Props {
  title: string;
  units: IdeaUnit[];
  settings: Settings;
  onLanguage: (tag: string) => void;
  onStart: (predicted: number) => void;
  onBack: () => void;
}

export function Prepare({ title, units, settings, onLanguage, onStart, onBack }: Props) {
  const [reading, setReading] = useState(-1);
  const [stopReading, setStopReading] = useState<(() => void) | null>(null);
  const [predicted, setPredicted] = useState(Math.round(units.length * 0.7));
  useEffect(() => () => stopReading?.(), [stopReading]);

  function toggleRead() {
    if (reading >= 0 && stopReading) {
      stopReading();
      setStopReading(null);
      return;
    }
    setStopReading(() =>
      speak(units.map((u) => u.text), 'en-US', (i) => {
        setReading(i);
        if (i < 0) setStopReading(null);
      }),
    );
  }

  return (
    <>
      <h1>{title}</h1>
      <p className="lead">
        Gapecho found <strong>{units.length} key ideas</strong> in your notes. Read them once, then hide them and explain the topic from memory.
      </p>

      <div className="grid2">
        <section className="card" aria-labelledby="ideas">
          <div className="row spread">
            <h2 id="ideas" style={{ margin: 0 }}>
              Key ideas
            </h2>
            {canSpeak && (
              <button onClick={toggleRead} aria-pressed={reading >= 0}>
                <SpeakerIcon /> {reading >= 0 ? 'Stop reading' : 'Read aloud'}
              </button>
            )}
          </div>
          <ol className="units" style={{ marginTop: 12 }}>
            {units.map((u, i) => (
              <li key={u.id} className={`unit${reading === i ? ' reading' : ''}`}>
                {u.section && <div className="section">{u.section}</div>}
                {u.text}
              </li>
            ))}
          </ol>
        </section>

        <section className="card" aria-labelledby="ready">
          <h2 id="ready" style={{ marginTop: 0 }}>
            When you are ready
          </h2>
          <ul>
            <li>Your notes will be hidden while you explain.</li>
            <li>Explain it like you are teaching a friend. Full sentences work best.</li>
            <li>No grades, no streaks. It is only about finding what to look at again.</li>
          </ul>
          <label className="field" htmlFor="predict">
            How many of these {units.length} ideas could you explain right now? <output htmlFor="predict">{predicted}</output>
          </label>
          <input
            id="predict"
            type="range"
            min={0}
            max={units.length}
            value={predicted}
            onChange={(e) => setPredicted(Number(e.target.value))}
            style={{ width: '100%' }}
            aria-describedby="predict-hint"
          />
          <p id="predict-hint" className="hint">
            A quick gut feeling. You will see how it compares with what you actually explain.
          </p>
          <label className="field" htmlFor="lang">
            I will explain in
          </label>
          <select id="lang" value={settings.speechLang} onChange={(e) => onLanguage(e.target.value)} aria-describedby="lang-hint">
            {LANGUAGES.map((l) => (
              <option key={l.tag} value={l.tag}>
                {l.name}
              </option>
            ))}
          </select>
          <p id="lang-hint" className="hint">
            Explaining in another language than your notes works too: Gapecho then uses a multilingual model (135 MB, downloaded once).
          </p>
          <ModelProgress model={settings.model} />
          <div className="row spread" style={{ marginTop: 16 }}>
            <button onClick={onBack}>Edit notes</button>
            <button className="primary big" onClick={() => onStart(predicted)}>
              Hide notes and explain
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
