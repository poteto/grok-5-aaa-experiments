import { add, sub, mul, mad, norm, clamp, reject, qaxis, qmul, qrot, qslerp, qfromto, D2R } from '../math.js';
import { DIM, ik2, boneQ, wristAngles, handFrom } from '../rig.js';

const CURVES = {
  A: [
    {
      s: 1,
      sw: -26,
      k: [
        [1.8, 0],
        [3, 0.12],
        [3.8, 0.3],
        [4.6, 0.55],
        [5.2, 0.67],
        [6, 0.76],
        [6.6, 0.82],
        [7, 0.83],
      ],
    },
    {
      s: 0,
      sw: 10,
      off: [0.05, 0, 0],
      keep: 1,
      k: [
        [0, 0.85],
        [0.5, 0.92],
        [0.95, 1.04],
        [1.3, 0.85],
        [1.7, 0.42],
        [2.2, 0],
      ],
    },
  ],
  B: [
    {
      s: 0,
      off: [0.048, 0, 0],
      keep: 0.5,
      k: [
        [3.6, 0],
        [3.95, 0.4],
        [4.3, 0.85],
        [4.6, 1.05],
        [5, 0.9],
        [5.4, 0.5],
        [5.8, 0.12],
        [6, 0],
      ],
    },
    {
      s: 0,
      off: [0, -0.012, 0.047],
      keep: 0.5,
      k: [
        [3.95, 0],
        [4.2, 0.35],
        [4.45, 0.8],
        [4.7, 1.05],
        [5, 0.95],
        [5.4, 0.5],
        [5.8, 0.12],
        [6, 0],
      ],
    },
  ],
};
const ease = (a, b, t) => {
  if (b <= a) return t >= a ? 1 : 0;
  const u = clamp((t - a) / (b - a));
  return u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
};
/*                                                                                                      */
export function weight(c, t) {
  const K = c.k;
  if (!K) return ease(c.t[0], c.t[1], t) * (1 - ease(c.t[2], c.t[3], t));
  const n = K.length;
  if (t <= K[0][0]) return K[0][1];
  if (t >= K[n - 1][0]) return K[n - 1][1];
  let i = 0;
  while (K[i + 1][0] < t) i++;
  const sl = (j) => (j <= 0 || j >= n - 1 ? 0 : (K[j + 1][1] - K[j - 1][1]) / (K[j + 1][0] - K[j - 1][0]));
  const h = K[i + 1][0] - K[i][0],
    u = (t - K[i][0]) / h,
    u2 = u * u,
    u3 = u2 * u;
  return Math.max(
    0,
    (2 * u3 - 3 * u2 + 1) * K[i][1] +
      (u3 - 2 * u2 + u) * h * sl(i) +
      (3 * u2 - 2 * u3) * K[i + 1][1] +
      (u3 - u2) * h * sl(i + 1),
  );
}
/*                                                                                          */
export function rearm(P, s, sw, off, keep = 0) {
  const A = P.arm[s],
    N = s ? 'R' : 'L',
    sg = s ? -1 : 1;
  const w = off ? add(A.wr, off) : A.wr;
  const pole = qrot(qaxis(norm(sub(w, A.sh)), sw * D2R), reject(sub(A.el, A.sh), norm(sub(A.wr, A.sh))));
  const k = ik2(A.sh, w, DIM.upper, DIM.fore, pole, 0.12);
  const end = off ? k.end : A.wr;
  const d1 = norm(sub(k.mid, A.sh)),
    d2 = norm(sub(end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  let hq = A.hq;
  if (keep > 0 && A.wrist) hq = qslerp(hq, handFrom(q2, s, A.wrist.flex, A.wrist.dev, A.wrist.pron), keep);
  const wa = wristAngles(q2, hq, s),
    tw = clamp(-sg * (wa.pron - 60) * D2R, -2.2, 2.2),
    qf = qmul(q2, qaxis([0, 1, 0], tw * 0.7));
  const B = {
    ...P.B,
    ['scye' + N]: { q: qaxis(norm([sg, -0.25, 0.1]), -sg * Math.atan2(d1[2], -d1[1]) * 0.8), p: A.sh },
    ['uarm' + N]: { q: q1, p: A.sh },
    ['farm' + N]: { q: q2, p: k.mid },
    ['cuff' + N]: { q: qf, p: k.mid },
    ['hand' + N]: off || keep > 0 ? { q: hq, p: end } : P.B['hand' + N],
  };
  const arm = P.arm.slice();
  arm[s] = { ...A, el: k.mid, wr: end, bend: k.bend, twist: tw, q1, q2, qf, hq, over: k.over, wrist: wa };
  return { ...P, B, arm };
}
export function apply(P, list, t) {
  for (let s = 0; s < 2; s++) {
    let sw = 0,
      off = null,
      keep = 0;
    const free = !P.arm[s].hold?.held;
    for (const c of list) {
      if (c.s !== s) continue;
      const e = weight(c, t);
      if (e <= 1e-5) continue;
      sw += (c.sw || 0) * e;
      if (free) {
        if (c.off) off = mad(off || [0, 0, 0], c.off, e);
        if (c.keep) keep = Math.max(keep, Math.min(1, c.keep * e));
      }
    }
    if (sw || off || keep) P = rearm(P, s, sw, off, keep);
  }
  return P;
}

const RAW = { on: false, v: 0, rings: [] };
function watchRaw() {
  if (RAW.on) return;
  RAW.on = true;
  const d = Object.getOwnPropertyDescriptor(globalThis, '__x13clipRaw');
  if (d && !d.configurable) return;
  RAW.v = globalThis.__x13clipRaw || 0;
  const get = d?.get ? () => d.get.call(globalThis) : () => RAW.v,
    set = d?.set
      ? (v) => d.set.call(globalThis, v)
      : (v) => {
          RAW.v = v;
        };
  Object.defineProperty(globalThis, '__x13clipRaw', {
    configurable: true,
    enumerable: true,
    get,
    set(v) {
      const was = !!get();
      set(v);
      if (was !== !!get()) for (const r of RAW.rings) r.t = NaN;
    },
  });
}
function watchBody(b) {
  if (typeof b?.state !== 'function') return;
  for (let i = 0; i < 3; i++) {
    const r = b.state(0.00123 + i);
    if (r && 't' in r && !RAW.rings.includes(r)) RAW.rings.push(r);
  }
}
/*                                                          */
export function clearArms(perf, shot, who, E = 1, on = true, lay) {
  const G = globalThis.__cfg || {};
  if (shot !== 'work-2' || !perf?.sample || !on || !(E >= 0.99) || G.armClear === false) return perf;
  const list = CURVES[who];
  if (!list?.length) return perf;
  watchRaw();
  const later = lay?.mods?.astro?.gearLater;
  if (later?.on)
    later.jobs.push((r) => {
      watchBody(r?.crew?.[who]);
    });
  const base = perf.sample,
    cache = new Map();
  perf.sample = (t) => {
    const r = base(t);
    if (globalThis.__x13clipRaw) return r;
    const hit = cache.get(t);
    if (hit && hit.r === r) return hit.out;
    const P = apply(r.P, list, t),
      out = P === r.P ? r : { ...r, P };
    if (cache.size > 256) cache.clear();
    cache.set(t, { r, out });
    return out;
  };
  return perf;
}
