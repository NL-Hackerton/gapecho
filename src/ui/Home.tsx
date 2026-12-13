import { useRef, useState } from 'react';
import { SAMPLES } from '../core/samples.ts';
import { dueUnits, nextDue, type CardStore } from '../core/review.ts';
import { pdfToText } from '../io/pdf.ts';
import type { Deck } from '../state/store.ts';

interface Props {
  decks: Deck[];
  cards: CardStore;
  onCreate: (title: string, notes: string) => void;
  onOpen: (deckId: string) => void;
  onReview: (deckId: string, unitTexts: string[]) => void;
  onDelete: (deckId: string) => void;
}

/** Keeps one check under a few seconds on a laptop and inside localStorage limits. */
const MAX_NOTES = 20_000;

function guessTitle(notes: string): string {
  const first = notes.split('\n').find((l) => l.trim()) ?? 'My notes';
  return first.replace(/^#+\s*/, '').trim().slice(0, 60) || 'My notes';
}

function dueLabel(date: Date | null, now: Date): string {
  if (!date) return '';
  const days = Math.ceil((date.getTime() - now.getTime()) / 86_400_000);
  return days <= 1 ? 'next review tomorrow' : `next review in ${days} days`;
}

export function Home({ decks, cards, onCreate, onOpen, onReview, onDelete }: Props) {
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const now = new Date();

  async function onFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const text = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') ? await pdfToText(file) : await file.text();
      if (text.length > MAX_NOTES) setError(`Only the first ${MAX_NOTES.toLocaleString('en-US')} characters were kept. Split long material into several sets of notes.`);
      setNotes(text.slice(0, MAX_NOTES));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const tooShort = notes.trim().length < 60;

  return (
    <>
      <h1>Feeling like you know it is not the same as knowing it.</h1>
      <p className="lead">
        Re-reading makes notes feel familiar; explaining them from memory shows what is really there. Paste your notes, guess how much you know, then hide them
        and explain the topic out loud or in writing, in any language. Gapecho marks every idea you explained, half-explained or skipped, right on your notes,
        and asks you about the gaps. The AI runs inside your browser: no account, and your notes never leave your device.
      </p>

      <div className="how" aria-label="How it works">
        <div className="card">
          <b>1. Paste and guess</b>Your notes become a list of key ideas. How many could you explain?
        </div>
        <div className="card">
          <b>2. Explain</b>Notes hidden. Talk or type in your own words, in your own language.
        </div>
        <div className="card">
          <b>3. Feel vs. know</b>See your guess next to what you explained, with the evidence. Close the gaps; Gapecho brings them back later.
        </div>
      </div>

      <div className="row" aria-label="Samples">
        <span className="hint">Try it in one click:</span>
        {SAMPLES.map((s) => (
          <button key={s.id} className="chip" onClick={() => onCreate(s.title, s.notes)}>
            {s.subject}: {s.title}
          </button>
        ))}
      </div>

      {decks.length > 0 && (
        <section aria-labelledby="your-notes">
          <h2 id="your-notes">Your notes</h2>
          <ul className="decks">
            {decks.map((d) => {
              const due = dueUnits(cards, d.id, now);
              const last = d.attempts.filter((a) => !a.gapsOnly).at(-1);
              const guesses = d.attempts.filter((a) => a.predicted !== null).slice(-4);
              return (
                <li key={d.id} className="card deck">
                  <div>
                    <h3>{d.title}</h3>
                    <span className="hint">
                      {last ? `Last explained: ${last.score}% of ideas` : 'Not explained yet'}
                      {due.length === 0 && last ? ` · ${dueLabel(nextDue(cards, d.id), now)}` : ''}
                    </span>
                    {guesses.length > 0 && (
                      <span className="hint" style={{ display: 'block' }}>
                        Feel vs. know (guessed → explained): {guesses.map((a) => `${a.predicted} → ${a.counts.covered}`).join(' · ')}
                      </span>
                    )}
                  </div>
                  <div className="row">
                    {due.length > 0 && (
                      <>
                        <span className="badge">{due.length} ideas due</span>
                        <button className="primary" onClick={() => onReview(d.id, due)}>
                          Review the gaps
                        </button>
                      </>
                    )}
                    <button onClick={() => onOpen(d.id)}>Explain all</button>
                    <button className="ghost" onClick={() => onDelete(d.id)} aria-label={`Delete ${d.title}`}>
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="new-notes">
        <h2 id="new-notes">Start with your notes</h2>
        <div className="card">
          <label className="field" htmlFor="notes">
            Paste lecture notes, a textbook section or a summary
          </label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, MAX_NOTES))}
            maxLength={MAX_NOTES}
            placeholder={'# Topic\nOne idea per line or bullet works best.\n- First key idea…\n- Second key idea…'}
            aria-describedby="notes-hint"
          />
          <p id="notes-hint" className="hint">
            Headings and bullet points help Gapecho split your notes into ideas. Text files and PDFs with selectable text also work.
          </p>
          {error && (
            <p className="notice err" role="alert">
              {error}
            </p>
          )}
          <div className="row spread">
            <div className="row">
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                id="file"
                onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
              />
              <button onClick={() => fileRef.current?.click()} disabled={busy}>
                {busy ? 'Reading file…' : 'Open a file'}
              </button>
            </div>
            <button className="primary big" disabled={tooShort} onClick={() => onCreate(guessTitle(notes), notes)}>
              Continue
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
