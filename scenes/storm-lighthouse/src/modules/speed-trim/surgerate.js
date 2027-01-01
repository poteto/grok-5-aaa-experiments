import { trimOff, findMod, steadiness, knob, duty, between } from './hub.js';

const KEY = 'speedSurgeRate',
  EVERY = 3;
const SKIP = [0, 1 / 3, 2 / 3, 4 / 5, 7 / 8];

export function surgeRate(Cls) {
  const P = Cls?.prototype,
    prep = P?.prepare;
  if (typeof prep !== 'function') return;
  P.prepare = function (enc, fr, ...a) {
    const E = this.ctx?.engine,
      S = E?.speedTrim?.[KEY];
    if (
      !S ||
      !this.ready ||
      !this.enabled ||
      !fr ||
      fr !== E.currentFrame ||
      !this.share?.run ||
      !this.kit?.computePass
    )
      return prep.call(this, enc, fr, ...a);
    const st = (S.st ||= steadiness(E, { maxMove: Infinity, settle: 2 }));
    const L = this.look,
      sig = [this.pSt, this.gSt, this.gSm, this.share];
    for (const k in L) sig.push(L[k]);
    const calm = st.step(fr, sig);
    if (!calm || trimOff(E, KEY) || !duty(st.n - 1, between(SKIP, S.level ?? 2))) return prep.call(this, enc, fr, ...a);
    S.kept = (S.kept || 0) + 1;
    const kit = this.kit,
      make = kit.computePass,
      run = this.share.run,
      share = this.share;
    let left = 2;
    kit.computePass = function (e) {
      const p = make.call(this, e),
        go = p.dispatchWorkgroups;
      p.dispatchWorkgroups = function (x, y, z) {
        if (left > 0) {
          left--;
          return;
        }
        return go.call(this, x, y, z);
      };
      return p;
    };
    share.run = () => {
      left = 0;
    };
    try {
      return prep.call(this, enc, fr, ...a);
    } finally {
      kit.computePass = make;
      share.run = run;
    }
  };
}
export function ready(E, S) {
  const m = findMod(E, 'surge');
  if (!m?.ready || !m.pSt || !m.pSm || !m.share?.run) {
    S.note = 'surge not loaded';
    return;
  }
  knob(E, S, {
    name: 'trimSurge',
    saving: KEY,
    weight: 0.8,
    steps: ['every frame', 'two frames in three', 'every 3rd frame', 'every 5th frame', 'every 8th frame'],
  });
  S.on = true;
  S.note = `grid refreshed every ${EVERY} frames in steady playback`;
}
