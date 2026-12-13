import { useEffect, useMemo, useState } from 'react';
import { embedder } from './ai/embedder.ts';
import { runAnalysis } from './ai/run.ts';
import { followUp, mergeAnalysis, pickUnits, type Analysis, type UnitResult } from './core/match.ts';
import { parseNotes } from './core/notes.ts';
import { nextDue, recordAttempt } from './core/review.ts';
import { useCards, useDecks, useSettings } from './state/store.ts';
import { Explain } from './ui/Explain.tsx';
import { Home } from './ui/Home.tsx';
import { GearIcon, Logo } from './ui/icons.tsx';
import { Prepare } from './ui/Prepare.tsx';
import { Results } from './ui/Results.tsx';
import { SettingsDialog } from './ui/SettingsDialog.tsx';

type View =
  | { name: 'home' }
  | { name: 'prepare'; deckId: string }
  | { name: 'explain'; deckId: string; gapIds: number[] | null; cues: string[] | null }
  | { name: 'results'; deckId: string };

interface Session {
  deckId: string;
  predicted: number | null;
  /** Analysis of the last full round, the base for gaps-only rounds. */
  full: Analysis | null;
  shown: Analysis | null;
  previousScore: number | null;
  method: 'semantic' | 'keywords';
}

const STEPS = ['Notes', 'Explain', 'Results'] as const;

export default function App() {
  const [decks, setDecks] = useDecks();
  const [cards, setCards] = useCards();
  const [settings, setSettings] = useSettings();
  const [view, setView] = useState<View>({ name: 'home' });
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.font = settings.font;
    root.dataset.contrast = settings.contrast;
    root.dataset.motion = settings.reduceMotion ? 'reduce' : 'full';
    root.style.setProperty('--scale', String(settings.textScale));
  }, [settings]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    // Child views may already have focused their main control (Explain focuses the textarea).
    const main = document.getElementById('main');
    if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
  }, [view.name]);

  const deck = 'deckId' in view ? decks.find((d) => d.id === view.deckId) : undefined;
  const units = useMemo(() => (deck ? parseNotes(deck.notes) : []), [deck]);

  function startPrepare(deckId: string) {
    embedder.load(settings.model);
    setSession({ deckId, predicted: null, full: null, shown: null, previousScore: null, method: 'semantic' });
    setView({ name: 'prepare', deckId });
  }

  function create(title: string, notes: string) {
    const id = crypto.randomUUID();
    setDecks((ds) => [{ id, title, notes, createdAt: new Date().toISOString(), attempts: [] }, ...ds]);
    startPrepare(id);
  }

  function review(deckId: string, unitTexts: string[]) {
    const d = decks.find((x) => x.id === deckId);
    if (!d) return;
    const all = parseNotes(d.notes);
    const due = all.filter((u) => unitTexts.includes(u.text));
    // Without a fresh analysis, treat due ideas as gaps to build cue questions.
    const asGaps: UnitResult[] = due.map((unit) => ({ unit, coverage: 'missed', similarity: 0, bestSentence: -1, evidence: null, termsHit: [], termsMissed: unit.terms }));
    embedder.load(settings.model);
    setSession({ deckId, predicted: null, full: null, shown: null, previousScore: null, method: 'semantic' });
    setView({ name: 'explain', deckId, gapIds: due.map((u) => u.id), cues: asGaps.map((g) => followUp(g, asGaps)) });
  }

  function setLanguage(tag: string) {
    const model = tag.startsWith('en') ? 'en' : 'multi';
    setSettings((s) => ({ ...s, speechLang: tag, model }));
    embedder.load(model);
  }

  async function check(explanation: string) {
    if (view.name !== 'explain' || !deck || !session) return;
    const startedFrom = view;
    setBusy(true);
    try {
      // Always match against every idea, so a repeated idea is not reported as "not in your notes".
      const { analysis, method } = await runAnalysis(units, explanation, settings.model, settings.speechLang);
      const now = new Date();
      const gapIds = startedFrom.gapIds ? new Set(startedFrom.gapIds) : null;
      const tested = gapIds ? analysis.units.filter((u) => gapIds.has(u.unit.id)) : analysis.units;
      const shown = !gapIds ? analysis : session.full ? mergeAnalysis(session.full, analysis, gapIds) : pickUnits(analysis, gapIds);
      setCards((c) => recordAttempt(c, deck.id, tested, now));
      setDecks((ds) =>
        ds.map((d) =>
          d.id === deck.id
            ? {
                ...d,
                attempts: [
                  ...d.attempts,
                  { at: now.toISOString(), score: shown.score, counts: shown.counts, gapsOnly: Boolean(gapIds), predicted: gapIds ? null : session.predicted },
                ],
              }
            : d,
        ),
      );
      setSession({
        ...session,
        full: gapIds ? (session.full ? shown : null) : analysis,
        shown,
        previousScore: gapIds && session.full ? session.full.score : null,
        predicted: gapIds ? null : session.predicted,
        method,
      });
      // Only jump to results if the student is still waiting on this check.
      setView((v) => (v === startedFrom ? { name: 'results', deckId: deck.id } : v));
    } finally {
      setBusy(false);
    }
  }

  const stepIndex = view.name === 'prepare' ? 0 : view.name === 'explain' ? 1 : view.name === 'results' ? 2 : -1;

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="app">
        <header className="top">
          <button className="brand" onClick={() => setView({ name: 'home' })} aria-label="Gapecho home">
            <Logo />
            Gapecho
          </button>
          {stepIndex >= 0 && (
            <ol className="steps" aria-label="Progress">
              {STEPS.map((s, i) => (
                <li key={s} aria-current={i === stepIndex ? 'step' : undefined}>
                  {i + 1}. {s}
                </li>
              ))}
            </ol>
          )}
          {!online && (
            <span className="badge calm" role="status">
              Offline: checking still works
            </span>
          )}
          <button onClick={() => setSettingsOpen(true)} aria-haspopup="dialog" aria-label="Reading and display settings">
            <GearIcon /> <span className="settings-label">Reading &amp; display</span>
          </button>
        </header>

        <main id="main" tabIndex={-1}>
          {view.name === 'home' && (
            <Home
              decks={decks}
              cards={cards}
              onCreate={create}
              onOpen={startPrepare}
              onReview={review}
              onDelete={(id) => {
                const d = decks.find((x) => x.id === id);
                if (!d || !confirm(`Delete "${d.title}" and its review history from this browser?`)) return;
                setDecks((ds) => ds.filter((x) => x.id !== id));
                setCards((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v.deckId !== id)));
              }}
            />
          )}
          {view.name === 'prepare' && deck && (
            <Prepare
              key={deck.id}
              title={deck.title}
              units={units}
              settings={settings}
              onLanguage={setLanguage}
              onBack={() => setView({ name: 'home' })}
              onStart={(predicted) => {
                setSession((s) => (s ? { ...s, predicted } : s));
                setView({ name: 'explain', deckId: deck.id, gapIds: null, cues: null });
              }}
            />
          )}
          {view.name === 'explain' && deck && (
            <Explain
              key={`${deck.id}-${view.gapIds?.join(',') ?? 'all'}`}
              title={deck.title}
              cues={view.cues}
              speechLang={settings.speechLang}
              model={settings.model}
              busy={busy}
              onCheck={check}
              onCancel={() => setView(session?.shown ? { name: 'results', deckId: deck.id } : { name: 'prepare', deckId: deck.id })}
            />
          )}
          {view.name === 'results' && deck && session?.shown && (
            <Results
              title={deck.title}
              analysis={session.shown}
              method={session.method}
              predicted={session.predicted}
              previousScore={session.previousScore}
              nextReview={nextDue(cards, deck.id)}
              onRetryGaps={(cues, ids) => setView({ name: 'explain', deckId: deck.id, gapIds: ids, cues })}
              onDone={() => setView({ name: 'home' })}
            />
          )}
        </main>

        <footer className="foot">
          <p>
            Gapecho checks your explanation with an AI model that runs inside your browser. Notes and typed text are never uploaded. Voice dictation uses your
            browser’s speech service. Built for Ryze Hacks 2026.{' '}
            <a href="https://github.com/NL-Hackerton/gapecho" target="_blank" rel="noreferrer">
              Source code
            </a>
          </p>
        </footer>
      </div>
      <SettingsDialog open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />
    </>
  );
}
