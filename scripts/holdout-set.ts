import type { CalibrationItem } from './calibration-set.ts';
import type { Coverage } from '../src/core/match.ts';

const C: Coverage = 'covered';
const P: Coverage = 'partial';
const M: Coverage = 'missed';

/**
 * Held-out explanations, written and labelled after the thresholds in
 * src/ai/models.ts were fixed. They are never used to choose thresholds;
 * `npm run calibrate -- <model> holdout` only reports accuracy on them.
 */
export const HOLDOUT: CalibrationItem[] = [
  {
    sample: 'photosynthesis',
    name: 'calvin-focused',
    lang: 'en',
    explanation: `Photosynthesis lets plants store the energy of sunlight as sugar.
The second stage is the Calvin cycle, which happens in the stroma of the chloroplast and doesn't use light itself.
An enzyme called RuBisCO grabs CO2 and attaches it to a sugar with five carbons.
How fast photosynthesis goes depends on light, carbon dioxide and how warm it is.`,
    labels: [C, M, M, M, M, M, C, C, M, C],
  },
  {
    sample: 'supply-demand',
    name: 'elasticity-and-shifts',
    lang: 'en',
    explanation: `Demand goes down when prices go up.
The equilibrium price is where supply and demand meet.
New technology or cheaper materials move the supply curve.
Elasticity tells you how sensitive buyers are to a price change.
If there are lots of substitutes, demand is more elastic.`,
    labels: [C, M, C, M, C, M, C, C],
  },
  {
    sample: 'tcp',
    name: 'reliability',
    lang: 'en',
    explanation: `TCP gives programs a reliable stream of bytes that arrive in order.
Each byte is numbered and the receiver acknowledges what it received.
When no acknowledgement comes back in time, the sender sends the segment again.
The receiver advertises a window so it is not flooded by a faster sender.
When the network is congested TCP slows down, starting with slow start.`,
    labels: [C, M, M, C, C, C, C],
  },
  {
    sample: 'supply-demand',
    name: 'korean',
    lang: 'ko',
    explanation: `가격이 오르면 수요량이 줄어든다.
가격이 오르면 생산자는 더 많이 공급하려고 한다.
가격이 균형보다 높으면 초과 공급이 생기고 낮으면 부족이 생긴다.`,
    labels: [C, C, M, M, M, C, M, M],
  },
];
