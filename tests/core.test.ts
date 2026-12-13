import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNotes, stem } from '../src/core/notes.ts';
import { analyze, followUp, keywordVectors, KEYWORD_THRESHOLDS, mergeAnalysis, pickUnits } from '../src/core/match.ts';
import { dueUnits, nextDue, recordAttempt, reviveCards } from '../src/core/review.ts';

const NOTES = `# Cells
Mitochondria release energy from glucose during respiration.

## Transport
- Diffusion moves particles from high to low concentration.
- Active transport needs energy from ATP.
ok
`;

test('parseNotes keeps headings as sections and bullets as units', () => {
  const units = parseNotes(NOTES);
  assert.deepEqual(
    units.map((u) => [u.section, u.text]),
    [
      ['Cells', 'Mitochondria release energy from glucose during respiration.'],
      ['Transport', 'Diffusion moves particles from high to low concentration.'],
      // the stray two-letter line is merged into the unit above, not kept as an idea
      ['Transport', 'Active transport needs energy from ATP. ok'],
    ],
  );
});

test('parseNotes picks salient terms in the original casing', () => {
  const [, , active] = parseNotes(NOTES);
  assert.ok(active.terms.includes('ATP'), `terms were ${active.terms.join(', ')}`);
  assert.ok(!active.terms.includes('needs'));
});

test('stem matches simple inflections', () => {
  assert.equal(stem('absorbs'), stem('absorb'));
  assert.equal(stem('releases'), stem('released'));
});

// Orthonormal toy vectors: unit i is axis i.
const axis = (i: number, n = 4) => Array.from({ length: n }, (_, k) => (k === i ? 1 : 0));
const mix = (a: number[], b: number[], wa: number) => {
  const v = a.map((x, k) => wa * x + (1 - wa) * b[k]);
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
};

test('analyze grades units by similarity and discounts sentences that belong to another idea', () => {
  const units = parseNotes(NOTES);
  const unitVecs = [axis(0), axis(1), axis(2)];
  // Sentence 0 restates unit 0 exactly; sentence 1 is mostly unit 1 with a little of unit 2.
  const sentences = ['Mitochondria make energy from glucose.', 'Particles diffuse down a gradient.'];
  const sentenceVecs = [axis(0), mix(axis(1), axis(2), 0.85)];
  const a = analyze(units, unitVecs, sentences, sentenceVecs, { covered: 0.62, partial: 0.51 });
  assert.deepEqual(
    a.units.map((u) => u.coverage),
    ['covered', 'covered', 'missed'],
  );
  assert.equal(a.units[1].bestSentence, 1);
  assert.equal(a.sentences[1].unitId, 1);
  assert.equal(a.score, 67);
  assert.deepEqual(a.counts, { covered: 2, partial: 0, missed: 1 });
});

test('analyze flags sentences that support no idea', () => {
  const units = parseNotes(NOTES);
  const a = analyze(units, [axis(0), axis(1), axis(2)], ['I like pizza.'], [axis(3)], { covered: 0.62, partial: 0.51 });
  assert.equal(a.sentences[0].unitId, -1);
  assert.equal(a.score, 0);
});

test('followUp names the missing term without giving the answer', () => {
  const units = parseNotes(NOTES);
  const a = analyze(units, [axis(0), axis(1), axis(2)], ['x'], [axis(1)], { covered: 0.62, partial: 0.51 });
  const missed = a.units[2];
  const q = followUp(missed, a.units);
  assert.match(q, /\?$/);
  assert.ok(!q.includes(missed.unit.text));
});

test('review schedule: missed ideas come back before explained ones', () => {
  const units = parseNotes(NOTES);
  const now = new Date('2026-12-14T10:00:00Z');
  const a = analyze(units, [axis(0), axis(1), axis(2)], ['x'], [axis(0)], { covered: 0.62, partial: 0.51 });
  const store = recordAttempt({}, 'deck', a.units, now);
  const tomorrow = new Date(now.getTime() + 26 * 60 * 60 * 1000);
  const due = dueUnits(store, 'deck', tomorrow);
  assert.ok(due.includes(units[2].text), 'missed unit is due by tomorrow');
  assert.ok(!due.includes(units[0].text), 'explained unit is scheduled later');
  assert.ok(store[`deck::${units[0].text}`].card.due > store[`deck::${units[2].text}`].card.due);
  const revived = reviveCards(JSON.parse(JSON.stringify(store)));
  assert.deepEqual(dueUnits(revived, 'deck', tomorrow), due);
});

test('a gaps-only round updates only the gap ideas and keeps earlier evidence', () => {
  const units = parseNotes(NOTES);
  const T = { covered: 0.62, partial: 0.51 };
  const vecs = [axis(0), axis(1), axis(2)];
  const first = analyze(units, vecs, ['Mitochondria release energy.'], [axis(0)], T);
  assert.deepEqual(first.units.map((u) => u.coverage), ['covered', 'missed', 'missed']);
  // Second round explains idea 2 and repeats idea 0; only ideas 1 and 2 were asked for.
  const second = analyze(units, vecs, ['Active transport uses ATP.', 'Mitochondria again.'], [axis(2), axis(0)], T);
  const merged = mergeAnalysis(first, second, new Set([1, 2]));
  assert.deepEqual(merged.units.map((u) => u.coverage), ['covered', 'missed', 'covered']);
  assert.equal(merged.units[0].evidence, 'Mitochondria release energy.', 'idea 0 keeps its first-round quote');
  assert.equal(merged.units[2].evidence, 'Active transport uses ATP.');
  assert.equal(merged.score, 67);
  // Repeating an already explained idea is not reported as outside the notes.
  assert.ok(merged.sentences.every((s) => s.unitId !== -1));

  const due = pickUnits(second, new Set([2]));
  assert.equal(due.units.length, 1);
  assert.equal(due.score, 100);
});

test('keyword fallback still separates a matching sentence from an unrelated one', () => {
  const units = parseNotes(NOTES);
  const sentences = ['Diffusion moves particles from high to low concentration.', 'I had pizza for lunch.'];
  const vecs = keywordVectors([...units.map((u) => u.text), ...sentences]);
  const a = analyze(units, vecs.slice(0, units.length), sentences, vecs.slice(units.length), KEYWORD_THRESHOLDS);
  assert.deepEqual(a.units.map((u) => u.coverage), ['missed', 'covered', 'missed']);
  assert.equal(a.sentences[1].unitId, -1);
});

test('reviveCards skips damaged entries instead of failing', () => {
  const store = reviveCards({
    good: { deckId: 'd', unitText: 'x', card: { due: '2026-12-15T00:00:00.000Z' } },
    noCard: { deckId: 'd', unitText: 'y' },
    badDate: { deckId: 'd', unitText: 'z', card: { due: 'not a date' } },
  });
  assert.deepEqual(Object.keys(store), ['good']);
  assert.ok(store.good.card.due instanceof Date);
});
