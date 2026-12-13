/**
 * Turns free-form study notes into "idea units": the smallest statements a
 * student should be able to explain back. Headings become context for the
 * units below them; bullets and sentences become units.
 */
import nlp from 'compromise';

export interface IdeaUnit {
  id: number;
  /** Text shown to the student (original wording). */
  text: string;
  /** Nearest heading above the unit, if any. */
  section: string | null;
  /** Salient terms used for keyword evidence and follow-up prompts. */
  terms: string[];
}

const BULLET = /^\s*(?:[-*•‣◦·]|\d+[.)]|[a-zA-Z][.)])\s+/;
const HEADING_MD = /^\s*#{1,6}\s+/;
const MIN_UNIT_CHARS = 18;
const MAX_UNIT_CHARS = 320;

const STOPWORDS = new Set(
  (
    'a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just like made make makes many may me might more most much must my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up upon us use used uses using very was we were what when where which while who whom why will with within without would you your yours yourself yourselves one two three first second called known via e.g i.e etc each per its it’s thus therefore however'
  )
    .concat(
      ' says say said take takes took taken happen happens happened place places mostly usually often always got get gets every need needs close whole side picks pick related strongly falls willing basically really thing things something way ways part parts good lot kind',
    )
    .split(/\s+/),
);

function isHeading(line: string): boolean {
  const t = line.trim();
  if (HEADING_MD.test(t)) return true;
  // Short line without terminal punctuation followed by content, e.g. "Light reactions:"
  if (t.length > 0 && t.length <= 60 && /:$/.test(t)) return true;
  return false;
}

const segmenterCache = new Map<string, Intl.Segmenter>();

export function splitSentences(text: string, locale = 'en'): string[] {
  let seg = segmenterCache.get(locale);
  if (!seg) {
    seg = new Intl.Segmenter(locale, { granularity: 'sentence' });
    segmenterCache.set(locale, seg);
  }
  const out: string[] = [];
  for (const s of seg.segment(text)) {
    const t = s.segment.replace(/\s+/g, ' ').trim();
    if (t) out.push(t);
  }
  return out;
}

/** Splits an overly long sentence at clause boundaries so each unit stays checkable. */
function splitLong(sentence: string): string[] {
  if (sentence.length <= MAX_UNIT_CHARS) return [sentence];
  const parts = sentence.split(/(?<=[;:])\s+|,\s+(?=(?:which|while|whereas|but|and then)\b)/i);
  const out: string[] = [];
  let buf = '';
  for (const p of parts) {
    if ((buf + ' ' + p).trim().length > MAX_UNIT_CHARS && buf) {
      out.push(buf.trim());
      buf = p;
    } else {
      buf = (buf + ' ' + p).trim();
    }
  }
  if (buf) out.push(buf.trim());
  return out;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).map((w) =>
    w.replace(/['’]s$/, ''),
  );
}

/** Light English stemmer: enough to match "absorbs"/"absorbed"/"absorption" stems loosely. */
export function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length <= 3) return w;
  for (const suf of ['ational', 'ization', 'ations', 'ation', 'ments', 'ment', 'ness', 'ings', 'ing', 'edly', 'ed', 'ies', 'es', 's', 'ly']) {
    if (w.length - suf.length >= 3 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      if (suf === 'ies') w += 'y';
      break;
    }
  }
  return w;
}

export function contentWords(text: string): string[] {
  return tokenize(text).filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

/** Lower-cased words that compromise tags as nouns (pronouns excluded). English only. */
function nouns(text: string): Set<string> {
  const out = new Set<string>();
  for (const t of nlp(text).terms().json() as { terms: { normal: string; tags: string[] }[] }[]) {
    const term = t.terms[0];
    if (term.tags.includes('Noun') && !term.tags.includes('Pronoun')) out.add(term.normal);
  }
  return out;
}

/**
 * Picks up to `max` salient terms per unit with TF-IDF across units, preferring
 * nouns (they make answerable follow-up questions) and capitalised or
 * technical-looking words.
 */
function extractTerms(units: string[], locale: string, max = 4): string[][] {
  const docs = units.map((u) => contentWords(u));
  const df = new Map<string, number>();
  for (const words of docs) for (const w of new Set(words.map(stem))) df.set(w, (df.get(w) ?? 0) + 1);
  const n = units.length;
  const english = locale.startsWith('en');
  return docs.map((words, i) => {
    const original = units[i];
    const nounSet = english ? nouns(original) : null;
    const scores = new Map<string, { score: number; surface: string }>();
    for (const w of words) {
      const pos = nounSet ? (nounSet.has(w) ? 1.6 : 0.4) : 1;
      const s = stem(w);
      const idf = Math.log(1 + n / (df.get(s) ?? 1));
      // Surface form as written in the notes keeps acronyms and names readable (ATP, RuBisCO).
      const surface = original.match(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu'))?.[0] ?? w;
      const caps = surface !== w ? 1.3 : 1;
      const len = w.length >= 7 ? 1.2 : 1;
      const prev = scores.get(s);
      const score = (prev?.score ?? 0) + idf * caps * len * pos;
      scores.set(s, { score, surface: prev?.surface ?? surface });
    }
    return [...scores.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .map((x) => x.surface);
  });
}

export function parseNotes(raw: string, locale = 'en'): IdeaUnit[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const pending: { text: string; section: string | null }[] = [];
  let section: string | null = null;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    for (const s of splitSentences(paragraph.join(' '), locale)) for (const piece of splitLong(s)) pending.push({ text: piece, section });
    paragraph = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      flushParagraph();
      continue;
    }
    if (isHeading(t)) {
      flushParagraph();
      section = t.replace(HEADING_MD, '').replace(/:$/, '').trim() || section;
      continue;
    }
    if (BULLET.test(line)) {
      flushParagraph();
      const body = t.replace(BULLET, '').trim();
      for (const s of splitSentences(body, locale)) for (const piece of splitLong(s)) pending.push({ text: piece, section });
      continue;
    }
    paragraph.push(t);
  }
  flushParagraph();

  // Merge fragments that are too short to stand alone into the previous unit.
  const merged: { text: string; section: string | null }[] = [];
  for (const u of pending) {
    const last = merged[merged.length - 1];
    if (u.text.length < MIN_UNIT_CHARS && last && last.section === u.section) last.text = `${last.text} ${u.text}`;
    else if (u.text.length >= MIN_UNIT_CHARS || contentWords(u.text).length >= 2) merged.push({ ...u });
  }

  const terms = extractTerms(merged.map((u) => u.text), locale);
  return merged.map((u, i) => ({ id: i, text: u.text, section: u.section, terms: terms[i] }));
}
