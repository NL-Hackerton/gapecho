import { useEffect, useRef, useState } from 'react';
import { canListen, listen, type Listening } from '../io/speech.ts';
import { MicIcon } from './icons.tsx';
import { LANGUAGES } from './languages.ts';
import { ModelProgress } from './ModelStatus.tsx';
import type { ModelKey } from '../ai/models.ts';

interface Props {
  title: string;
  /** In gaps-only mode: the cue questions for the ideas to explain again. */
  cues: string[] | null;
  speechLang: string;
  model: ModelKey;
  busy: boolean;
  onCheck: (explanation: string) => void;
  onCancel: () => void;
}

export function Explain({ title, cues, speechLang, model, busy, onCheck, onCancel }: Props) {
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState<Listening | null>(null);
  const baseRef = useRef('');
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => listening?.stop(), [listening]);
  useEffect(() => areaRef.current?.focus(), []);

  function toggleMic() {
    if (listening) {
      listening.stop();
      setListening(null);
      setInterim('');
      return;
    }
    setError(null);
    baseRef.current = text ? `${text.trim()} ` : '';
    const l = listen(
      speechLang,
      (finalText, interimText) => {
        setText(baseRef.current + finalText);
        setInterim(interimText);
      },
      (msg) => {
        setError(msg);
        setListening(null);
      },
    );
    setListening(l);
  }

  const combined = `${text} ${interim}`.trim();
  const words = combined ? combined.split(/\s+/).length : 0;
  const language = LANGUAGES.find((l) => l.tag === speechLang)?.name ?? speechLang;

  return (
    <>
      <h1>{cues ? 'Explain the gaps again' : `Explain: ${title}`}</h1>
      <p className="lead">
        {cues
          ? 'Only the ideas you missed or half-explained. Use the questions as cues.'
          : 'Your notes are hidden. Explain everything you remember, as if you were teaching a friend.'}
      </p>

      {cues && (
        <ul className="card" aria-label="Cue questions">
          {cues.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          {canListen && (
            <button className={`mic${listening ? ' on' : ''}`} onClick={toggleMic} aria-pressed={Boolean(listening)} aria-label={listening ? 'Stop dictation' : `Start dictation in ${language}`}>
              <MicIcon />
              {listening ? 'Stop' : 'Talk'}
            </button>
          )}
          <div style={{ flex: 1, minWidth: 240 }}>
            <label className="field" htmlFor="explanation">
              Your explanation ({language})
            </label>
            <textarea
              id="explanation"
              ref={areaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={canListen ? 'Press Talk and speak, or type here…' : 'Type your explanation here…'}
              aria-describedby="explain-hint"
            />
            {interim && (
              <p className="transcript-interim" aria-live="off">
                {interim}
              </p>
            )}
            <p id="explain-hint" className="hint">
              {words} words.{' '}
              {canListen ? 'Dictation uses your browser’s speech service; you can edit the text before checking.' : 'Voice input is not available in this browser.'}
            </p>
            {error && (
              <p className="notice warn" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
        <ModelProgress model={model} />
        <div className="row spread" style={{ marginTop: 12 }}>
          <button onClick={onCancel}>Back</button>
          <button
            className="primary big"
            disabled={words < 5 || busy}
            onClick={() => {
              listening?.stop();
              setListening(null);
              onCheck(combined);
            }}
          >
            {busy ? 'Checking on your device…' : 'Check my explanation'}
          </button>
        </div>
      </div>
    </>
  );
}
