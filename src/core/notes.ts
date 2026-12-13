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

/** Common verbs the tagger often mislabels as nouns in note-style text ("when the price rises"). */
const VERBS = new Set(
  'rise fall equal react turn split build change increase decrease cause lead show form create produce move send give become keep allow need take release retransmit say store use reach drop grow'
    .split(' ')
    .flatMap((b) => [b, `${b}s`, `${b}es`, `${b}ed`, `${b}d`, `${b}ing`, b.endsWith('e') ? `${b.slice(0, -1)}ing` : b]),
);

interface TaggedTerm {
  text: string;
  normal: string;
  tags: string[];
  pre: string;
  post: string;
}

/**
 * Noun phrases as runs of adjectives/nouns ending in a noun ("light intensity",
 * "carbon dioxide concentration", "ATP"), at most three words, split at
 * punctuation. English only; uses compromise's part-of-speech tags.
 */
function nounPhrases(text: string): string[] {
  const out: string[] = [];
  let run: TaggedTerm[] = [];
  const flush = () => {
    while (run.length && !run[run.length - 1].tags.includes('Noun')) run.pop();
    const words = run.slice(-3).filter((t) => !STOPWORDS.has(t.normal) && !VERBS.has(t.normal));
    if (words.length) out.push(words.map((t) => t.text).join(' '));
    run = [];
  };
  for (const sentence of nlp(text).json() as { terms: TaggedTerm[] }[]) {
    for (const t of sentence.terms) {
      const usable =
        (t.tags.includes('Noun') || t.tags.includes('Adjective')) && !['Pronoun', 'Determiner', 'Verb', 'PresentTense', 'PastTense', 'Infinitive'].some((tag) => t.tags.includes(tag));
      // Halves of hyphenated words ("by-product", "five-carbon") are not phrases on their own.
      const hyphenated = t.pre.includes('-') || t.post.includes('-');
      if (usable && !hyphenated) run.push(t);
      else flush();
      if (/[,.;:()]/.test(t.post)) flush();
    }
    flush();
  }
  return out;
}

/**
 * Picks up to `max` salient terms per unit with TF-IDF across units. In English
 * the candidates are noun phrases, so follow-up questions name things a student
 * can explain ("light intensity", not "directly"); other languages use words.
 */
function extractTerms(units: string[], locale: string, max = 4): string[][] {
  const docs = units.map((u) => contentWords(u));
  const df = new Map<string, number>();
  for (const words of docs) for (const w of new Set(words.map(stem))) df.set(w, (df.get(w) ?? 0) + 1);
  const n = units.length;
  const idf = (w: string) => Math.log(1 + n / (df.get(stem(w)) ?? 1));
  const english = locale.startsWith('en');
  return docs.map((words, i) => {
    const original = units[i];
    const phrases = english ? nounPhrases(original) : [];
    const candidates = new Map<string, { score: number; surface: string }>();
    const add = (raw: string) => {
      // The tagger splits hyphenated words: "five-carbon sugar" arrives as "carbon sugar",
      // "by-product" as "product". Drop the dangling half.
      const surface = original.includes(`-${raw}`) ? raw.split(' ').slice(1).join(' ') : raw;
      const parts = contentWords(surface);
      if (!parts.length) return;
      const key = parts.map(stem).join(' ');
      // Capitalised or acronym forms (ATP, RuBisCO) and longer technical words rank higher.
      const caps = /\p{Lu}/u.test(surface.replace(/^\p{Lu}(?=\p{Ll})/u, '')) ? 1.3 : 1;
      const score = (parts.reduce((s, w) => s + idf(w) * (w.length >= 7 ? 1.2 : 1), 0) / Math.sqrt(parts.length)) * caps;
      if (!candidates.has(key) || candidates.get(key)!.score < score) candidates.set(key, { score, surface });
    };
    if (phrases.length) for (const p of phrases) add(p);
    else
      for (const w of words) add(original.match(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu'))?.[0] ?? w);
    return [...candidates.values()]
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
