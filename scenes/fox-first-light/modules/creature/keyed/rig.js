import { playTake, xp, xd } from './track.js';
import { loadTake } from './body.js';
import { evalW } from './forms.js';
import { BI, BONES } from './canon.js';
import { boneScale } from './bonescale.js';
import { CFG } from './cfg.js';
import { makeDetail } from './detail.js';
import * as FH from '../../force/hooks.js';

export async function createRetarget(spec, src) {
  const T = globalThis.__keyedTake || (globalThis.__keyedTake = await loadTake()),
    P = playTake(T),
    K = spec.marks;
  let BS = null;
  try {
    if (CFG.boneScale !== false) BS = boneScale(T, P, BONES, CFG.boneScale || {});
  } catch (e) {
    console.warn('[bone scale] off', e);
  }
  let DT = null;
  try {
    if (CFG.detail !== false && T.meta?.detail)
      DT = makeDetail(T, P, BONES, { gain: 1, ...T.meta.detail, ...(CFG.detail || {}) });
  } catch (e) {
    console.warn('[detail] off', e);
  }
  if (DT?.fur && !FH.PARTS.some((p) => p.name === 'detail')) {
    const f = new Float32Array(3 * BONES.length);
    FH.PARTS.push({
      name: 'detail',
      inertia(t, inert, api) {
        f.fill(0);
        DT.fur(t, f);
        const g = api.params.inertia ?? 1;
        for (const b of DT.furBones || BONES.keys()) for (let k = 0; k < 3; k++) inert[12 * b + k] = f[3 * b + k] * g;
      },
    });
  }
  const c = (t, k) => Math.min(1, Math.max(0, P.chan(t, k))),
    cache = new Map();
  const M = (t) => {
    let m = cache.get(t);
    if (!m) {
      if (cache.size > 32) cache.clear();
      m = P.matrices(t);
      if (BS) BS.apply(t, m);
      if (DT?.apply) DT.apply(t, m);
      cache.set(t, m);
    }
    return m;
  };
  const com = (t) => [P.chan(t, 'com.x'), P.chan(t, 'com.y'), P.chan(t, 'com.z')];
  return {
    duration: src.duration ?? 20,
    joints(t) {
      const m = P.matrices(t);
      return (spec.bones || BONES).flatMap((b, i) => xp(m, i, b.head));
    },
    matrices(t, out) {
      const m = M(t);
      out = out || new Float32Array(m.length);
      out.set(m);
      return out;
    },
    state(t) {
      const m = M(t),
        e = src.evaluate(t);
      return {
        com: com(t),
        head: xp(m, BI.head, K.head),
        nose: xp(m, BI.head, K.nose),
        mouth: xp(m, BI.head, K.mouth),
        fwd: e.fwd,
        headFwd: xd(m, BI.head, K.headFwd),
        velocity: e.velocity,
        root: e.root,
        breath: e.breath,
        blinkL: c(t, 'blinkL'),
        blinkR: c(t, 'blinkR'),
        pupil: 1.2 + 0.8 * Math.min(0.5, Math.max(0, P.chan(t, 'pupil') - 0.45)),
        inhale: c(t, 'inhale'),
        phase: e.phase,
        snowOnHead: c(t, 'snow'),
        shake: c(t, 'shake'),
      };
    },
  };
}

export function poseWeights(driver, bones, mats, t) {
  return driver.w.map((s) => evalW(s, t));
}
