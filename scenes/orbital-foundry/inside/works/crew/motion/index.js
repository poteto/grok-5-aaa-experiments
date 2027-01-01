import { buildTake, T, FIXTURES } from './take.js';
export { FIXTURES };
import { buildWide } from './wide.js';
import { clearTake } from './x13clip-in-body-pose.js';
const cache = new Map();
function get(kind, energy) {
  const e = Math.round(Math.min(1.2, Math.max(0, energy ?? 1)) * 100) / 100,
    k = kind + e;
  let v = cache.get(k);
  if (!v) {
    v = kind === 'wide' ? buildWide(e, get('take', e)) : buildTake(e);
    if (cache.size > 8) cache.clear();
    cache.set(k, v);
  }
  return v;
}
export function perform(shot, t, o = {}) {
  const e = o?.energy ?? 1;
  if (shot === 'wide') return get('wide', e).sample(Math.min(4, Math.max(0, t)));
  const T0 = (shot === 'work2' ? 5 : 0) + t;
  return clearTake(get('take', e), T, o?.raw)(Math.min(10, Math.max(0, T0)));
}
/*                                                                */
export const plan = (energy = 1) => get('take', energy).info;
const P = plan(1);
const TAKE = [
  [0, P.tP0, 'a', 'A coils on the pad, holding the satellite'],
  [P.tP0, P.tF0, 'a', 'A pushes off the pad and the spin builds'],
  [P.tF0, P.tF1, 'a', 'A glides down the bay, guiding the satellite with one hand'],
  [0.6, P.tF1, 'b', 'B turns up toward A and reaches out with both hands'],
  [
    P.tF1,
    T.turn0,
    'both',
    'B takes the satellite in both hands and rocks back; A catches the hold and draws the legs in',
  ],
  [T.turn0, T.turn1, 'both', 'A and B turn the satellite square to the tilted seat'],
  [T.press0, T.seat, 'both', 'A and B press the satellite home, slowing as the cradle bolsters squash'],
  [P.tRel, T.lever0, 'b', 'B reaches from the wing to the lever'],
  [T.lever0, T.lever1 + 0.2, 'b', 'B throws the lever and the clamps close'],
  [T.free, 10, 'both', 'Hands leave the satellite; B eases back and A eases back on the hold'],
];
const r2 = (v) => Math.round(v * 100) / 100;
export const EVENTS = [
  { shot: 'wide', t0: 0, dur: 4, who: 'b', what: 'B works at the door beside the empty deployer' },
  { shot: 'wide', t0: 0, dur: 4, who: 'a', what: 'A waits on the pad further in, holding the satellite' },
];
for (const [a, b, who, what] of TAKE)
  for (const [shot, o] of [
    ['work', 0],
    ['work2', 5],
  ]) {
    const t0 = Math.max(a, o),
      t1 = Math.min(b, o + 5);
    if (t1 - t0 > 0.05) EVENTS.push({ shot, t0: r2(t0 - o), dur: r2(t1 - t0), who, what });
  }
