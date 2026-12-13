/**
 * Thin wrappers over the Web Speech API. Recognition is optional (typing is
 * always available); synthesis reads one sentence at a time because long
 * utterances are cut off in some browsers.
 */

interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionCtor = new () => Recognition;

const Ctor: RecognitionCtor | undefined =
  (globalThis as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
  (globalThis as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;

export const canListen = Boolean(Ctor);
export const canSpeak = typeof speechSynthesis !== 'undefined';

export interface Listening {
  stop(): void;
}

/**
 * Starts dictation. `onText` receives (finalText, interimText) every time the
 * transcript changes. Browsers stop listening after silence, so it restarts
 * itself until `stop()` is called.
 */
export function listen(lang: string, onText: (finalText: string, interim: string) => void, onError: (message: string) => void): Listening | null {
  if (!Ctor) return null;
  let stopped = false;
  let finalText = '';
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += `${r[0].transcript.trim()}. `;
      else interim += r[0].transcript;
    }
    onText(finalText.replace(/\.\s*\./g, '.'), interim);
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech') return;
    stopped = true;
    if (e.error === 'aborted') return;
    onError(e.error === 'not-allowed' ? 'Microphone permission was denied. You can type instead.' : `Speech recognition stopped (${e.error}). You can type instead.`);
  };
  // Browsers end recognition after silence; restart a bounded number of times.
  let restarts = 0;
  rec.onend = () => {
    if (stopped) return;
    if (++restarts > 30) {
      onError('Dictation stopped after a long pause. Press Talk to continue, or type.');
      return;
    }
    setTimeout(() => {
      if (stopped) return;
      try {
        rec.start();
      } catch {
        stopped = true;
        onError('Dictation could not restart. Press Talk to continue, or type.');
      }
    }, 250);
  };
  rec.start();
  return {
    stop() {
      stopped = true;
      rec.stop();
    },
  };
}

/** Reads sentences aloud one by one; `onSentence` reports the index being read (-1 when done). */
export function speak(sentences: string[], lang: string, onSentence: (index: number) => void): () => void {
  if (!canSpeak) return () => {};
  speechSynthesis.cancel();
  let cancelled = false;
  const sayNext = (i: number) => {
    if (cancelled || i >= sentences.length) {
      onSentence(-1);
      return;
    }
    const u = new SpeechSynthesisUtterance(sentences[i]);
    u.lang = lang;
    u.rate = 0.95;
    u.onstart = () => onSentence(i);
    u.onend = () => sayNext(i + 1);
    u.onerror = () => onSentence(-1);
    speechSynthesis.speak(u);
  };
  sayNext(0);
  return () => {
    cancelled = true;
    speechSynthesis.cancel();
    onSentence(-1);
  };
}
