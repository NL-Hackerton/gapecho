import type { Coverage } from '../src/core/match.ts';

export interface CalibrationItem {
  sample: string;
  name: string;
  lang: string;
  explanation: string;
  /** Expected coverage per idea unit, in unit order. */
  labels: Coverage[];
  thresholds?: { covered: number; partial: number };
}

const C: Coverage = 'covered';
const P: Coverage = 'partial';
const M: Coverage = 'missed';

/** Hand-labelled explanations written the way students actually talk. */
export const CALIBRATION: CalibrationItem[] = [
  {
    sample: 'photosynthesis',
    name: 'good-but-skips-calvin',
    lang: 'en',
    explanation: `So photosynthesis is basically plants using sunlight to make food, the light energy becomes chemical energy in glucose.
They take in CO2 and water and give off oxygen.
The first part happens in the thylakoids inside the chloroplast.
Chlorophyll soaks up red and blue light, that's why leaves look green.
Water gets split and that is where the oxygen comes from.
The energy gets stored in ATP and NADPH.`,
    labels: [C, C, C, C, C, C, M, M, M, M],
  },
  {
    sample: 'photosynthesis',
    name: 'vague',
    lang: 'en',
    explanation: `Plants need light to grow and they make sugar somehow.
There is a cycle with some enzyme that does something with carbon.
Temperature matters too I think.`,
    labels: [P, M, M, M, M, M, M, P, M, P],
  },
  {
    sample: 'supply-demand',
    name: 'mostly-complete',
    lang: 'en',
    explanation: `If something gets more expensive people buy less of it, that's the law of demand.
Sellers want to sell more when the price goes up.
Equilibrium is where the amount people want to buy matches the amount being sold.
If people get richer or their tastes change, the demand curve moves.
If the price is too high you get extra stock left over, a surplus, and too low gives a shortage.`,
    labels: [C, C, C, C, M, C, M, M],
  },
  {
    sample: 'tcp',
    name: 'handshake-only',
    lang: 'en',
    explanation: `TCP makes sure data arrives reliably and in order.
To connect, the client sends SYN, the server answers SYN-ACK and the client sends ACK.
If data gets lost it is sent again.`,
    labels: [C, C, M, P, C, M, M],
  },
  {
    sample: 'photosynthesis',
    name: 'spanish',
    lang: 'es',
    explanation: `La fotosíntesis convierte la energía de la luz en energía química guardada en la glucosa.
La clorofila absorbe sobre todo la luz roja y azul.
El ciclo de Calvin ocurre en el estroma.
La enzima RuBisCO fija el dióxido de carbono.`,
    labels: [C, M, M, C, M, M, C, C, P, M],
  },
];
