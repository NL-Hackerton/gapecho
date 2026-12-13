# Gapecho

**Feeling like you know it is not the same as knowing it.** Gapecho is an explain-back coach for students. Paste your notes, guess how many ideas you could explain, then hide the notes and explain the topic out loud or in writing, in any of 50+ languages. Gapecho compares your explanation with your notes using an AI model that runs inside your browser, marks every idea as *explained*, *partly explained* or *not explained yet* with the sentence it matched, asks a follow-up question for each gap, and schedules the gaps for spaced review.

- Live demo: https://gapecho.vercel.app
- Demo video (1:36): https://youtu.be/Yj30GpFB46Y
- Built for [Ryze Hacks 2026](https://ryzehacks.devpost.com/) (tracks: AI in Education, Accessible Education)

## Why

Most students study by re-reading, which makes material feel familiar without testing whether it can be recalled. In one survey of 177 college students, 84% re-read their notes and 11% practised retrieval (Karpicke, Butler and Roediger, 2009). Practice testing and self-explanation are among the most effective study techniques (Dunlosky et al., 2013), but they need someone, or something, to check what you said against what you were supposed to know. Gapecho does that check without a tutor, an account or a server.

## How it works

```mermaid
flowchart LR
  N[Notes: text or PDF] --> P[Idea units + key terms<br/>Intl.Segmenter, compromise]
  E[Explanation: voice or typing<br/>Web Speech API] --> S[Sentences]
  P --> W[Embedding worker<br/>transformers.js, MiniLM, WASM]
  S --> W
  W --> M[Similarity matrix<br/>+ sentence competition<br/>+ key-term evidence]
  M --> R[Explained / partly / not yet<br/>with matched sentence]
  R --> Q[Follow-up questions]
  R --> F[FSRS review schedule<br/>ts-fsrs]
```

1. **Notes to idea units.** Headings become sections; bullets and sentences become idea units (`src/core/notes.ts`). Key terms are chosen with TF-IDF across units, weighted towards nouns.
2. **On-device embeddings.** A Web Worker runs `Xenova/all-MiniLM-L6-v2` (23 MB, served from this site) or, when you explain in another language, `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (135 MB, downloaded once from Hugging Face) with ONNX Runtime WebAssembly (`src/ai`).
3. **Matching.** For each idea, Gapecho takes the best cosine similarity with any explanation sentence, discounted when that sentence clearly belongs to another idea, plus a small bonus for using the idea's key terms (`src/core/match.ts`). Thresholds per model were fitted on a hand-labelled set of explanations (`scripts/calibration-set.ts`, `npm run calibrate`; on that fitting set 31/35 idea units are labelled correctly with the English model and 37/45 with the multilingual model). They were then checked on a separate held-out set written after the thresholds were fixed (`scripts/holdout-set.ts`, `npm run calibrate -- <model> holdout`): 40/50 (80%) with the English model and 61/65 (94%) with the multilingual model, including Korean and German explanations of English notes. Most English-model errors are near misses ("partly" instead of "explained" or "not yet"); a fluent but wrong statement can still be credited, because similarity measures topic, not truth. Both sets are small, so treat the labels as hints: "explained" means your words matched the idea closely, not that you understood it.
4. **Feedback.** Gaps get a Socratic follow-up that names what to explain without giving the answer away. "Explain the gaps again" repeats retrieval only for those ideas. Sentences that match nothing are listed as "not in your notes: double-check these".
5. **Feel vs. know.** Your guess before explaining is shown next to what you explained, and the history is kept per set of notes.
6. **Spaced review.** Each idea is graded (missed = Again, partly = Hard, explained = Good) and scheduled with FSRS.
7. **If the model cannot load**, Gapecho falls back to key-word matching and says so.

## Privacy

Notes, explanations, results and review dates stay in your browser (`localStorage`). There is no backend. The only network requests are the app files and the model files. Voice dictation uses the browser's speech recognition service, which in Chrome and Edge sends audio to the browser vendor; typing is always available instead.

## Accessibility

Atkinson Hyperlegible or OpenDyslexic font, text size, high-contrast theme, reduced motion, read-aloud of notes and gaps, voice input, full keyboard use, and verdicts shown with icon and text as well as colour.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for parsing, matching and scheduling
npm run calibrate  # re-measure thresholds (downloads models in Node)
```

Requires Node 24 or later.

## Open-source libraries, models and fonts

- Vite 8 (MIT), React 19 (MIT), TypeScript 7 (Apache-2.0)
- Transformers.js `@huggingface/transformers` 4.3.2 with ONNX Runtime Web (Apache-2.0)
- Models: `Xenova/all-MiniLM-L6-v2` and `Xenova/paraphrase-multilingual-MiniLM-L12-v2`, int8 ONNX (Apache-2.0, based on sentence-transformers)
- compromise 14.21.0 (MIT), key-term part-of-speech tags
- PDF.js `pdfjs-dist` 6.5.438 (Apache-2.0), PDF text extraction
- ts-fsrs 6.0.1 (MIT), spaced repetition scheduling
- Atkinson Hyperlegible Next and OpenDyslexic via Fontsource (SIL OFL 1.1)
- Browser APIs: Web Speech API, Intl.Segmenter, Web Workers, Cache API

## How AI was used

- **In the product:** sentence-embedding models run in the browser to compare explanations with notes. No generative model is used; follow-up questions come from templates filled with the idea's key terms.
- **In development:** the code and documentation were written with AI coding assistants (Anthropic Claude) directed and reviewed by the author. The calibration labels were written by hand.

## License

MIT
