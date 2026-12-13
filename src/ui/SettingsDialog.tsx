import { useEffect, useRef } from 'react';
import { clearData, exportData, importData, type Settings } from '../state/store.ts';

interface Props {
  open: boolean;
  settings: Settings;
  onChange: (s: Settings) => void;
  onClose: () => void;
}

function Choice<T extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="options">
        {options.map(([v, label]) => (
          <label key={v}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsDialog({ open, settings, onChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });

  function download() {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gapecho-data.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="settings-title">
      <h2 id="settings-title" style={{ marginTop: 0 }}>
        Reading and display
      </h2>
      <Choice
        legend="Font"
        name="font"
        value={settings.font}
        options={[
          ['hyperlegible', 'Atkinson Hyperlegible'],
          ['dyslexic', 'OpenDyslexic'],
          ['system', 'System'],
        ]}
        onChange={(v) => set('font', v)}
      />
      <fieldset>
        <legend>Text size</legend>
        <input
          type="range"
          min={0.85}
          max={1.5}
          step={0.05}
          value={settings.textScale}
          onChange={(e) => set('textScale', Number(e.target.value))}
          aria-label="Text size"
          aria-valuetext={`${Math.round(settings.textScale * 100)} percent`}
          style={{ width: '100%' }}
        />
      </fieldset>
      <Choice
        legend="Contrast"
        name="contrast"
        value={settings.contrast}
        options={[
          ['normal', 'Soft'],
          ['high', 'High contrast'],
        ]}
        onChange={(v) => set('contrast', v)}
      />
      <fieldset>
        <legend>Motion</legend>
        <div className="options">
          <label>
            <input type="checkbox" checked={settings.reduceMotion} onChange={(e) => set('reduceMotion', e.target.checked)} />
            <span>Reduce motion</span>
          </label>
        </div>
      </fieldset>

      <h2>Your data</h2>
      <p className="hint">Notes, results and review dates are stored only in this browser.</p>
      <div className="row">
        <button onClick={download}>Export</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          aria-label="Import data file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              importData(await f.text());
              location.reload();
            } catch (err) {
              alert(err instanceof Error ? err.message : String(err));
            }
          }}
        />
        <button onClick={() => fileRef.current?.click()}>Import</button>
        <button
          className="ghost"
          onClick={() => {
            if (confirm('Delete all notes, results and review dates from this browser?')) {
              clearData();
              location.reload();
            }
          }}
        >
          Delete everything
        </button>
      </div>
      <div className="row spread" style={{ marginTop: 20 }}>
        <span />
        <button className="primary" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </dialog>
  );
}
