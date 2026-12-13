import { contentWords, stem, type IdeaUnit } from './notes.ts';

export type Coverage = 'covered' | 'partial' | 'missed';

export interface UnitResult {
  unit: IdeaUnit;
  coverage: Coverage;
  /** Best semantic similarity between the unit and any explanation sentence (0..1). */
  similarity: number;
  /** Index of the explanation sentence that matched best, or -1. */
  bestSentence: number;
  /** Text of that sentence, kept so results stay correct after merging rounds. */
  evidence: string | null;
  /** Key terms of the unit the student used (stem match). */
  termsHit: string[];
  /** Key terms of the unit the student did not use. */
  termsMissed: string[];
}

export interface SentenceResult {
  text: string;
  /** Best similarity to any idea unit. */
  similarity: number;
  /** Unit id it supports, or -1 when it supports none (possible tangent or misconception). */
  unitId: number;
}

export interface Analysis {
  units: UnitResult[];
  sentences: SentenceResult[];
  /** Weighted coverage 0..100: covered = 1, partial = 0.5. */
  score: number;
  counts: Record<Coverage, number>;
}

export interface Thresholds {
  covered: number;
  partial: number;
}

/** Per-model cut-offs, fixed by `scripts/calibrate.ts` on the labelled set in `scripts/calibration-set.ts`. */
export const DEFAULT_THRESHOLDS: Thresholds = { covered: 0.66, partial: 0.5 };

/**
 * How strongly a sentence that clearly belongs to another idea is discounted.
 * Without it, one sentence like "energy is stored in ATP and NADPH" also
 * "covers" every other unit that mentions ATP.
 */
export const COMPETITION = 0.7;

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Counts and weighted coverage score (explained = 1, partly = 0.5) over all units. */
function tally(units: UnitResult[]): Pick<Analysis, 'counts' | 'score'> {
  const counts: Record<Coverage, number> = { covered: 0, partial: 0, missed: 0 };
  for (const r of units) counts[r.coverage]++;
  const score = units.length ? Math.round(((counts.covered + counts.partial * 0.5) / units.length) * 100) : 0;
  return { counts, score };
}

/**
 * Applies a gaps-only round on top of the analysis it followed: only the ideas
 * in `ids` take the new verdict; every other idea keeps its earlier verdict.
 */
export function mergeAnalysis(base: Analysis, update: Analysis, ids: ReadonlySet<number>): Analysis {
  const byId = new Map(update.units.map((u) => [u.unit.id, u]));
  const units = base.units.map((u) => (ids.has(u.unit.id) ? (byId.get(u.unit.id) ?? u) : u));
  return { units, sentences: update.sentences, ...tally(units) };
}

/** Restricts an analysis to some ideas (a review of due ideas only). */
export function pickUnits(analysis: Analysis, ids: ReadonlySet<number>): Analysis {
  const units = analysis.units.filter((u) => ids.has(u.unit.id));
  return { units, sentences: analysis.sentences, ...tally(units) };
}

/**
 * Offline fallback when the embedding model cannot load: bag-of-stems vectors.
 * Same-language only and much stricter, but the app keeps working.
 */
export function keywordVectors(texts: string[]): number[][] {
  const bags = texts.map((t) => contentWords(t).map(stem));
  const vocab = new Map<string, number>();
  for (const bag of bags) for (const w of bag) if (!vocab.has(w)) vocab.set(w, vocab.size);
  return bags.map((bag) => {
    const v = new Array<number>(vocab.size).fill(0);
    for (const w of bag) v[vocab.get(w)!] += 1;
    let sq = 0;
    for (const x of v) sq += x * x;
    const norm = Math.sqrt(sq) || 1;
    return v.map((x) => x / norm);
  });
}

export const KEYWORD_THRESHOLDS: Thresholds = { covered: 0.4, partial: 0.22 };

function termEvidence(unit: IdeaUnit, explanationStems: Set<string>) {
  const termsHit: string[] = [];
  const termsMissed: string[] = [];
  // A phrase counts as used when every content word of it was used (in any order).
  for (const t of unit.terms) (contentWords(t).every((w) => explanationStems.has(stem(w))) ? termsHit : termsMissed).push(t);
  return { termsHit, termsMissed };
}

/**
 * Combines semantic similarity with key-term evidence. Embeddings carry the
 * decision (they work across languages and paraphrases); exact key-term use
 * nudges borderline cases up by at most 0.06. Each sentence mainly supports
 * the idea it matches best (see COMPETITION).
 */
export function analyze(
  units: IdeaUnit[],
  unitVectors: ArrayLike<number>[],
  sentences: string[],
  sentenceVectors: ArrayLike<number>[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): Analysis {
  const explanationStems = new Set(sentences.flatMap((s) => contentWords(s).map(stem)));
  const sim = unitVectors.map((u) => sentenceVectors.map((s) => dot(u, s)));
  const sentenceBest = sentenceVectors.map((_, j) => {
    let m = 0;
    for (const row of sim) if (row[j] > m) m = row[j];
    return m;
  });

  const unitResults: UnitResult[] = units.map((unit, i) => {
    let best = 0;
    let bestSentence = -1;
    sim[i].forEach((s, j) => {
      const effective = s - COMPETITION * (sentenceBest[j] - s);
      if (effective > best) {
        best = effective;
        bestSentence = j;
      }
    });
    const { termsHit, termsMissed } = termEvidence(unit, explanationStems);
    const termRatio = unit.terms.length ? termsHit.length / unit.terms.length : 0;
    const similarity = Math.min(1, best + 0.06 * termRatio);
    const coverage: Coverage =
      similarity >= thresholds.covered ? 'covered' : similarity >= thresholds.partial ? 'partial' : 'missed';
    return { unit, coverage, similarity, bestSentence, evidence: bestSentence >= 0 ? sentences[bestSentence] : null, termsHit, termsMissed };
  });

  const sentenceResults: SentenceResult[] = sentences.map((text, j) => {
    const i = sim.findIndex((row) => row[j] === sentenceBest[j]);
    const similarity = sentenceBest[j];
    return { text, similarity, unitId: i >= 0 && similarity >= thresholds.partial ? units[i].id : -1 };
  });

  return { units: unitResults, sentences: sentenceResults, ...tally(unitResults) };
}

/**
 * Builds a Socratic follow-up for a gap: it names what to explain without
 * giving the answer away, so the next attempt is still retrieval practice.
 */
export function followUp(result: UnitResult, all: UnitResult[]): string {
  const { unit, coverage, termsMissed, termsHit } = result;
  const missing = termsMissed.length ? termsMissed : unit.terms;
  const focus = missing[0];
  const pair = missing.length > 1 ? `${missing[0]} and ${missing[1]}` : focus;
  const neighbour = all.find((r) => r.unit.id !== unit.id && r.unit.section === unit.section && r.coverage === 'covered');
  const anchor = neighbour?.unit.terms[0];
  const topic = unit.section ? `"${unit.section}"` : 'this topic';
  if (coverage === 'partial') {
    if (focus && termsHit.length) return `You mentioned ${termsHit[0]}. What exactly does ${focus} have to do with it?`;
    return focus ? `You're close. Explain ${focus} again in your own words, with one concrete detail.` : `You're close. Add one concrete detail to this idea.`;
  }
  if (focus && anchor && anchor !== focus) return `You explained ${anchor}. How ${missing.length > 1 ? 'do' : 'does'} ${pair} fit into ${topic}?`;
  if (focus) return `What do you remember about ${pair} in ${topic}?`;
  return `There is an idea in ${topic} you skipped. What else belongs here?`;
}
