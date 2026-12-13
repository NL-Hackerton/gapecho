import { useEffect, useState } from 'react';
import { reviveCards, type CardStore } from '../core/review.ts';
import type { Coverage } from '../core/match.ts';
import type { ModelKey } from '../ai/models.ts';

/** Everything is stored in this browser's localStorage; nothing is sent anywhere. */

export interface Attempt {
  at: string;
  score: number;
  counts: Record<Coverage, number>;
  gapsOnly: boolean;
  /** Ideas the student expected to explain (full rounds only). */
  predicted: number | null;
}

export interface Deck {
  id: string;
  title: string;
  notes: string;
  createdAt: string;
  attempts: Attempt[];
}

export interface Settings {
  font: 'hyperlegible' | 'dyslexic' | 'system';
  textScale: number;
  contrast: 'normal' | 'high';
  reduceMotion: boolean;
  model: ModelKey;
  /** BCP-47 tag used for dictation and read-aloud of the student's explanation. */
  speechLang: string;
}

export const DEFAULT_SETTINGS: Settings = {
  font: 'hyperlegible',
  textScale: 1,
  contrast: 'normal',
  reduceMotion: false,
  model: 'en',
  speechLang: 'en-US',
};

const KEY = { decks: 'gapecho.decks.v1', cards: 'gapecho.cards.v1', settings: 'gapecho.settings.v1' };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function usePersistent<T>(key: string, initial: () => T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}

export const useDecks = () => usePersistent<Deck[]>(KEY.decks, () => read(KEY.decks, []));
export const useCards = () => usePersistent<CardStore>(KEY.cards, () => reviveCards(read(KEY.cards, {})));
export const useSettings = () =>
  usePersistent<Settings>(KEY.settings, () => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(KEY.settings, {}) }));

/** Download of all local data, so students can keep or move their history. */
export function exportData(): string {
  return JSON.stringify(
    { app: 'gapecho', version: 1, decks: read(KEY.decks, []), cards: read(KEY.cards, {}), settings: read(KEY.settings, {}) },
    null,
    2,
  );
}

export function importData(json: string) {
  const data = JSON.parse(json) as { app?: string; decks?: unknown; cards?: unknown; settings?: unknown };
  if (data.app !== 'gapecho') throw new Error('This file was not exported from this app.');
  localStorage.setItem(KEY.decks, JSON.stringify(data.decks ?? []));
  localStorage.setItem(KEY.cards, JSON.stringify(data.cards ?? {}));
  localStorage.setItem(KEY.settings, JSON.stringify(data.settings ?? {}));
}

export function clearData() {
  for (const k of Object.values(KEY)) localStorage.removeItem(k);
}
