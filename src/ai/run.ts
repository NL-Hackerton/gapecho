import { analyze, keywordVectors, KEYWORD_THRESHOLDS, type Analysis } from '../core/match.ts';
import { splitSentences, type IdeaUnit } from '../core/notes.ts';
import { embedder } from './embedder.ts';
import { MODELS, type ModelKey } from './models.ts';

export interface RunResult {
  analysis: Analysis;
  /** 'semantic' when the embedding model ran, 'keywords' when it fell back. */
  method: 'semantic' | 'keywords';
}

/** Matches an explanation against idea units on this device. */
export async function runAnalysis(units: IdeaUnit[], explanation: string, model: ModelKey, speechLang: string): Promise<RunResult> {
  const sentences = splitSentences(explanation, speechLang.split('-')[0]);
  try {
    const [uv, sv] = await Promise.all([embedder.embed(model, units.map((u) => u.text)), embedder.embed(model, sentences)]);
    return { analysis: analyze(units, uv, sentences, sv, MODELS[model].thresholds), method: 'semantic' };
  } catch {
    // Shared vocabulary: units and sentences must be vectorised together.
    const all = keywordVectors([...units.map((u) => u.text), ...sentences]);
    return {
      analysis: analyze(units, all.slice(0, units.length), sentences, all.slice(units.length), KEYWORD_THRESHOLDS),
      method: 'keywords',
    };
  }
}
