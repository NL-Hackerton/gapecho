import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs';
import type { Coverage, UnitResult } from './match.ts';

/**
 * Spaced review of idea units. After every explain-back attempt each unit is
 * graded by how well the student explained it, and FSRS decides when that
 * idea should be explained again. Missed ideas come back soon; explained
 * ideas drift further out.
 */

// Explain-back sessions are short, so intra-day learning steps are replaced by
// the in-session "gaps only" retry; FSRS schedules whole days.
const scheduler = fsrs({ enable_fuzz: false, enable_short_term: false, learning_steps: [], relearning_steps: [] });

export const GRADE_FOR: Record<Coverage, Grade> = {
  missed: Rating.Again,
  partial: Rating.Hard,
  covered: Rating.Good,
};

/** Stored form: unit text is the key so edited notes do not inherit stale schedules. */
export interface ReviewCard {
  deckId: string;
  unitText: string;
  card: Card;
}

export type CardStore = Record<string, ReviewCard>;

export const cardKey = (deckId: string, unitText: string) => `${deckId}::${unitText}`;

export function recordAttempt(store: CardStore, deckId: string, results: UnitResult[], now: Date): CardStore {
  const next: CardStore = { ...store };
  for (const r of results) {
    const key = cardKey(deckId, r.unit.text);
    const current = store[key]?.card ?? createEmptyCard(now);
    next[key] = { deckId, unitText: r.unit.text, card: scheduler.next(current, now, GRADE_FOR[r.coverage]).card };
  }
  return next;
}

/** Unit texts of a deck that are due at `now`, most overdue first. */
export function dueUnits(store: CardStore, deckId: string, now: Date): string[] {
  return Object.values(store)
    .filter((c) => c.deckId === deckId && c.card.due.getTime() <= now.getTime())
    .sort((a, b) => a.card.due.getTime() - b.card.due.getTime())
    .map((c) => c.unitText);
}

/** Earliest upcoming review for a deck, or null when it has no cards yet. */
export function nextDue(store: CardStore, deckId: string): Date | null {
  let best: Date | null = null;
  for (const c of Object.values(store)) if (c.deckId === deckId && (!best || c.card.due < best)) best = c.card.due;
  return best;
}

/** JSON revives dates as strings; turn them back into Date objects. */
export function reviveCards(raw: unknown): CardStore {
  if (!raw || typeof raw !== 'object') return {};
  const out: CardStore = {};
  for (const [key, value] of Object.entries(raw as Record<string, ReviewCard>)) {
    const card = value?.card;
    // Skip damaged entries instead of failing the whole app on start.
    if (!card || typeof value.deckId !== 'string' || Number.isNaN(new Date(card.due).getTime())) continue;
    out[key] = {
      ...value,
      card: { ...card, due: new Date(card.due), last_review: card.last_review ? new Date(card.last_review) : undefined },
    };
  }
  return out;
}
