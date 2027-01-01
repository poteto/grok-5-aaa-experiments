//
//
//
import { clamp, lerp } from './kit.js';
import { plane } from './span-kit.js';
import { LOAD } from './span-load-data.js';

const dig = (s, k) => (s && s.length ? parseInt(s[Math.min(k, s.length - 1)], 36) : 0);

/*                                                                                */
export function noteRaker(K, G, x0, y0, x1, y1, w, d, from) {
  if (!G.seen || K.D.span9 === 0) return;
  (K.rakers ||= []).push({ G, x0, y0, x1, y1, w, d, parts: K.W.parts.slice(from), lot: K.lot, env: K.env });
}

//
function loadAlong(K, r) {
  const run = K.runs.find((q) => q.tag === r.lot[2]);
  const LD = run && LOAD.runs[run.tag]?.n === run.list.length - 1 ? LOAD.runs[run.tag] : null;
  if (!LD) return 0.5;
  let sum = 0,
    n = 0;
  for (let t = 0.1; t < 1; t += 0.2) {
    const s = lerp(r.x0, r.x1, t),
      y = lerp(r.y0, r.y1, t);
    let i = 0;
    while (i < LD.n - 1 && run.list[i + 1].s < s) i++;
    const k = Math.max(0, Math.floor((K.line(0) - y) / K.PITCH));
    sum += ((dig(LD.sec[i], k) >> 2) & 3) / 3;
    n++;
  }
  return sum / n;
}

//
const PLAN = {
  //
  w: {
    n: 10,
    struts: [
      [4, 4, 7, 1, 1],
      [5, 6, 8, 3, 0.95],
      [7, 7, 10, 4, 1.05],
      [8, 10, 10, 7, 1.05],
      [7, 4, 10, 1, 0.95],
    ],
  },
  //
  m: {
    n: 8,
    struts: [
      [0, 6, 4, 1, 1.12],
      [8, 6, 4, 1, 1.12],
      [4, 6, 1, 1, 0.72],
      [4, 6, 7, 1, 0.72],
      [0, 11, 4, 6, 1.1],
      [8, 11, 4, 6, 1.1],
      [4, 11, 1, 6, 0.72],
      [4, 11, 7, 6, 0.72],
    ],
  },
  e: {
    n: 15,
    struts: [
      [3, 4, 0, 0, 1],
      [6, 4, 3, 0, 1],
      [9, 4, 6, 0, 0.95],
      [12, 3, 9, 0, 0.9],
      [3, 8, 0, 4, 1.08],
      [6, 8, 3, 4, 1.05],
    ],
  },
};

export function braceRuns(K) {
  const { D, C } = K;
  //
  (K.rakers || []).forEach((r, z) => {
    if (r.lot[0] === 's') return;
    const { G } = r;
    K.at('nr' + z, G.sOf((r.x0 + r.x1) / 2));
    K.env = r.env;
    K.detail = 0;
    const F = plane(K, (x, y, d) => G.P(d)(x, y), G.N, G.sOf, { seen: 1, fine: G.fine, fineTo: -20 });
    const lead = r.d > -0.1,
      w = clamp(r.w * 1.25, 0.75, 1.0);
    const dx = r.x1 - r.x0,
      dy = r.y1 - r.y0,
      e0 = 0.25 / dy,
      e1 = 0.2 / dy;
    F.strut(
      [r.x0 - dx * e0, r.y0 - dy * e0],
      [r.x1 + dx * e1, r.y1 + dy * e1],
      w,
      lead ? 0.42 : 0.36,
      G.out + r.d - 0.12,
      { n: 2, gain: lead ? 1 : 0.94, chock: lead ? 3 : 0 },
    );
  });
  for (const run of K.runs) {
    const { list, tag } = run,
      n = list.length - 1,
      plan = PLAN[tag];
    if (!plan || plan.n !== n) continue;
    const Q = K.bays.filter((q) => q.A.run === run);
    const dep = Q.map((q) => {
      let k = 0;
      while (q.P[k] && q.P[k].yT - q.P[k].yB > K.PITCH * 0.6) k++;
      return k;
    });
    const S = (i) => list[i].s,
      Y = (k) => K.line(k);
    const Pf = (s, y, d) => C(s, K.ubAt(s, y) + d, y);
    plan.struts.forEach(([i0, ka, i1, kb, wt], z) => {
      const lead = wt >= 0.9,
        sg = S(i1) > S(i0) ? 1 : -1;
      let a = [S(i0) + sg * 0.8, Y(ka) + 0.3];
      const b = [S(i1) - sg * 0.8, Y(kb) - (kb ? 0.3 : 0.5)];
      const lv = loadAlong(K, { lot: 'st' + tag, x0: a[0], y0: a[1], x1: b[0], y1: b[1] });
      const w = lerp(0.88, 1.0, clamp((ka + kb) / 24)) * wt * lerp(0.95, 1.08, lv) * (D.rw ?? 1);
      const at = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      const inside = ([x, y]) => {
        let i = 0;
        while (i < n - 1 && S(i + 1) < x) i++;
        return y > Y(dep[i]) - 0.2;
      };
      let t0 = 0;
      while (t0 < 0.7 && !inside(at(t0 + 0.02))) t0 += 0.04;
      if (t0 >= 0.7) return;
      a = at(t0);
      const sm = (a[0] + b[0]) / 2;
      K.at('ns' + tag + z, sm);
      K.env = { hw: (y) => K.ubAt(sm, y), top: K.CAP_BOT };
      K.detail = 0;
      const F = plane(K, Pf, K.nrmF(1, sm), (x) => x, { seen: 1, fine: tag === 'w', fineTo: -20 });
      F.strut(a, b, w, lead ? 0.55 : 0.36, lead ? 0.62 : 0.4, {
        n: 2,
        gain: lead ? 1 : 0.86,
        chock: lead ? (t0 ? 2 : 3) : 0,
      });
    });
  }
  K.env = null;
}
