import { useEffect, useState } from 'react';
import { followUp, type Analysis, type Coverage, type UnitResult } from '../core/match.ts';
import { canSpeak, speak } from '../io/speech.ts';
import { SpeakerIcon, VerdictIcon } from './icons.tsx';

interface Props {
  title: string;
  analysis: Analysis;
  /** 'keywords' when the on-device model was unavailable and the fallback ran. */
  method: 'semantic' | 'keywords';
  /** The student's prediction before explaining, as a number of ideas. */
  predicted: number | null;
  /** Score before this gaps-only round, when there was one. */
  previousScore: number | null;
  nextReview: Date | null;
  onRetryGaps: (cues: string[], unitIds: number[]) => void;
  onDone: () => void;
}

const LABEL: Record<Coverage, string> = { covered: 'Explained', partial: 'Partly explained', missed: 'Not explained yet' };

function Ring({ value, total }: { value: number; total: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const frac = total ? value / total : 0;
  return (
    <svg className="ring" viewBox="0 0 132 132" role="img" aria-label={`${value} of ${total} ideas explained`}>
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="14" />
      <circle
        cx="66"
        cy="66"
        r={r}
        fill="none"
        stroke="var(--ok)"
        strokeWidth="14"
        strokeDasharray={`${c * frac} ${c}`}
        strokeLinecap="round"
        transform="rotate(-90 66 66)"
      />
      <text x="66" y="64" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--ink)">
        {value}/{total}
      </text>
      <text x="66" y="88" textAnchor="middle" fontSize="13" fill="var(--muted)">
        ideas
      </text>
    </svg>
  );
}

function UnitCard({ r, all }: { r: UnitResult; all: UnitResult[] }) {
  const evidence = r.coverage !== 'missed' ? r.evidence : null;
  return (
    <li className={`unit ${r.coverage}`}>
      <div className="row spread">
        <span className="verdict">
          <VerdictIcon kind={r.coverage} /> {LABEL[r.coverage]}
        </span>
        {r.unit.section && <span className="section">{r.unit.section}</span>}
      </div>
      <div>{r.unit.text}</div>
      {evidence && (
        <div className="evidence">
          <span className="sr-only">Matched to your words: </span>“{evidence}”
        </div>
      )}
      {r.coverage !== 'covered' && <div className="question">{followUp(r, all)}</div>}
      {r.unit.terms.length > 0 && (
        <div className="terms" aria-label="Key terms">
          {r.unit.terms.map((t) => (
            <span key={t} className={`term ${r.termsHit.includes(t) ? 'hit' : 'miss'}`}>
              {r.termsHit.includes(t) ? '✓ ' : ''}
              {t}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

export function Results({ title, analysis, method, predicted, previousScore, nextReview, onRetryGaps, onDone }: Props) {
  const [reading, setReading] = useState(false);
  const [stop, setStop] = useState<(() => void) | null>(null);
  useEffect(() => () => stop?.(), [stop]);
  const total = analysis.units.length;
  const explained = analysis.counts.covered;
  const gaps = analysis.units.filter((r) => r.coverage !== 'covered');
  const tangents = analysis.sentences.filter((s) => s.unitId === -1 && s.text.split(/\s+/).length >= 4);
  const order: Coverage[] = ['missed', 'partial', 'covered'];
  const sorted = [...analysis.units].sort((a, b) => order.indexOf(a.coverage) - order.indexOf(b.coverage) || a.unit.id - b.unit.id);

  function readGaps() {
    if (reading) {
      stop?.();
      setReading(false);
      return;
    }
    setReading(true);
    setStop(() =>
      speak(
        gaps.map((g) => g.unit.text),
        'en-US',
        (i) => {
          if (i < 0) {
            setReading(false);
            setStop(null);
          }
        },
      ),
    );
  }

  return (
    <>
      <h1>What you explained: {title}</h1>

      <section className="card score" aria-labelledby="summary">
        <Ring value={explained} total={total} />
        <div className="legend">
          <h2 id="summary" style={{ margin: 0 }}>
            {explained === total ? 'Every idea explained. Nice work.' : `${gaps.length} ${gaps.length === 1 ? 'idea' : 'ideas'} to look at again`}
          </h2>
          <span>
            <VerdictIcon kind="covered" /> {analysis.counts.covered} explained
          </span>
          <span>
            <VerdictIcon kind="partial" /> {analysis.counts.partial} partly explained
          </span>
          <span>
            <VerdictIcon kind="missed" /> {analysis.counts.missed} not explained yet
          </span>
          {previousScore !== null && (
            <span className="hint">
              Coverage before this round: {previousScore}% → now {analysis.score}%
            </span>
          )}
        </div>
        {predicted !== null && (
          <div className="card" style={{ flex: '1 1 220px' }} aria-labelledby="feel-know">
            <h3 id="feel-know">Feel vs. know</h3>
            <p style={{ margin: 0 }}>
              Before explaining you felt you could explain <strong>{predicted}</strong> of {total} ideas. You explained <strong>{explained}</strong>
              {analysis.counts.partial ? ` (and partly ${analysis.counts.partial})` : ''}.
            </p>
            <p className="hint" style={{ marginBottom: 0 }}>
              {predicted > explained + analysis.counts.partial
                ? 'Re-reading makes notes feel familiar. Explaining from memory shows what is really there.'
                : predicted < explained
                  ? 'You know more than you thought. Trust yourself a little more.'
                  : 'Your sense of what you know is well calibrated.'}
            </p>
          </div>
        )}
      </section>

      {method === 'keywords' && (
        <p className="notice warn" role="note">
          The AI model was not available, so this check used key-word matching only. Paraphrases and other languages may show as “not explained”.
        </p>
      )}

      <div className="row spread" style={{ marginTop: 16 }}>
        <div className="row">
          {gaps.length > 0 && (
            <button
              className="primary big"
              onClick={() =>
                onRetryGaps(
                  gaps.map((g) => followUp(g, analysis.units)),
                  gaps.map((g) => g.unit.id),
                )
              }
            >
              Explain the gaps again
            </button>
          )}
          {canSpeak && gaps.length > 0 && (
            <button onClick={readGaps} aria-pressed={reading}>
              <SpeakerIcon /> {reading ? 'Stop' : 'Read the gaps aloud'}
            </button>
          )}
        </div>
        <button onClick={onDone}>{gaps.length ? 'Save and review later' : 'Done'}</button>
      </div>
      {nextReview && (
        <p className="hint">
          Saved. Next spaced review: {nextReview.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          {gaps.length ? ', starting with the gaps.' : '.'}
        </p>
      )}

      <h2>Your notes, idea by idea</h2>
      <p className="hint">
        “Explained” means your words matched this idea closely; it does not prove you understood it. The quote under each idea shows what it was matched to.
      </p>
      <ol className="units">
        {sorted
          .filter((r) => r.coverage !== 'covered')
          .map((r) => (
            <UnitCard key={r.unit.id} r={r} all={analysis.units} />
          ))}
      </ol>
      {explained > 0 && (
        <details className="explained" open={gaps.length === 0}>
          <summary>
            Show the {explained} {explained === 1 ? 'idea' : 'ideas'} you explained, with the words they matched
          </summary>
          <ol className="units">
            {sorted
              .filter((r) => r.coverage === 'covered')
              .map((r) => (
                <UnitCard key={r.unit.id} r={r} all={analysis.units} />
              ))}
          </ol>
        </details>
      )}

      {tangents.length > 0 && (
        <section aria-labelledby="tangents">
          <h2 id="tangents">Not in your notes: double-check these</h2>
          <p className="hint">These sentences did not match any idea in your notes. They may be extra knowledge, or a mix-up worth checking.</p>
          <ul className="tangents">
            {tangents.map((s) => (
              <li key={s.text}>“{s.text}”</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
