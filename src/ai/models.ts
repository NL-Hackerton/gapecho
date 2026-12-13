import type { Thresholds } from '../core/match.ts';

export type ModelKey = 'en' | 'multi';

export interface ModelInfo {
  key: ModelKey;
  id: string;
  label: string;
  downloadMb: number;
  /** Cut-offs from `scripts/calibrate.ts` (accuracy on the labelled set is noted next to each). */
  thresholds: Thresholds;
  /** Served from this site (true) or from the Hugging Face Hub. */
  selfHosted: boolean;
}

export const MODELS: Record<ModelKey, ModelInfo> = {
  // Fitting set: 31/35 idea units correct; held-out set (scripts/holdout-set.ts): 20/25.
  en: {
    key: 'en',
    id: 'Xenova/all-MiniLM-L6-v2',
    label: 'English (fast, 23 MB)',
    downloadMb: 23,
    thresholds: { covered: 0.64, partial: 0.53 },
    selfHosted: true,
  },
  // Fitting set: 37/45 idea units correct (incl. Spanish explanations of English notes); held-out set: 32/33.
  multi: {
    key: 'multi',
    id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
    label: 'Any of 50+ languages (135 MB)',
    downloadMb: 135,
    thresholds: { covered: 0.65, partial: 0.59 },
    selfHosted: false,
  },
};
