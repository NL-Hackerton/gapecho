/**
 * Threshold calibration for the idea-unit matcher.
 * Run: node scripts/calibrate.ts [modelId] [lang-filter | holdout]
 * With `holdout`, only the held-out set is scored (English-only for the English model).
 * Prints the score per idea unit against the hand label, the accuracy of the
 * current thresholds, and the best thresholds on this set.
 */
import { pipeline } from '@huggingface/transformers';
import { parseNotes, splitSentences } from '../src/core/notes.ts';
import { analyze, type Coverage } from '../src/core/match.ts';
import { MODELS } from '../src/ai/models.ts';
import { SAMPLES } from '../src/core/samples.ts';
import { CALIBRATION } from './calibration-set.ts';
import { HOLDOUT } from './holdout-set.ts';

const modelId = process.argv[2] ?? 'Xenova/all-MiniLM-L6-v2';
const holdout = process.argv[3] === 'holdout';
const langFilter = holdout ? (modelId.includes('multilingual') ? undefined : 'en') : process.argv[3];
const extractor = await pipeline('feature-extraction', modelId, { dtype: 'q8' });
const embed = async (texts: string[]) => (await extractor(texts, { pooling: 'mean', normalize: true })).tolist() as number[][];

let correct = 0;
const confusion: Record<string, number> = {};
const pairs: { score: number; expected: Coverage }[] = [];
for (const item of (holdout ? HOLDOUT : CALIBRATION).filter((c) => !langFilter || c.lang === langFilter)) {
  const sample = SAMPLES.find((s) => s.id === item.sample)!;
  const units = parseNotes(sample.notes);
  const sentences = splitSentences(item.explanation, item.lang);
  const thresholds = Object.values(MODELS).find((m) => m.id === modelId)?.thresholds;
  const result = analyze(units, await embed(units.map((u) => u.text)), sentences, await embed(sentences), thresholds);
  console.log(`\n## ${item.sample} / ${item.name} (${item.lang})`);
  result.units.forEach((r, i) => {
    const expected: Coverage = item.labels[i] ?? 'missed';
    const ok = expected === r.coverage;
    if (ok) correct++;
    confusion[`${expected}->${r.coverage}`] = (confusion[`${expected}->${r.coverage}`] ?? 0) + 1;
    pairs.push({ score: r.similarity, expected });
    console.log(`${ok ? ' ' : 'X'} ${r.similarity.toFixed(3)} exp=${expected.padEnd(7)} got=${r.coverage.padEnd(7)} ${r.unit.text.slice(0, 70)}`);
  });
}
console.log(`\nmodel ${modelId}: accuracy ${correct}/${pairs.length} = ${((correct / pairs.length) * 100).toFixed(1)}%`);
console.log(confusion);

let best = { acc: 0, covered: 0, partial: 0 };
for (let c = 0.4; c <= 0.85; c += 0.01)
  for (let p = 0.2; p < c - 0.05; p += 0.01) {
    const acc = pairs.filter(({ score, expected }) => (score >= c ? 'covered' : score >= p ? 'partial' : 'missed') === expected).length;
    if (acc > best.acc) best = { acc, covered: +c.toFixed(2), partial: +p.toFixed(2) };
  }
console.log(`best thresholds on this set: covered ${best.covered}, partial ${best.partial} -> ${best.acc}/${pairs.length}`);
