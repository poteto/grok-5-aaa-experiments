import { crownSprays, TONE } from '../gen/sprays.js';
import { growCrown, crownShade } from './crown-grow.js';
import { tell } from './crown-count.js';

export const on = true;
export const wants = (info) => /^(birch|veteran|young|clump)$/.test(info.kind);

const FILL = [0.04, 0.058, 0.058, 0.076, 0.058, 0.07, 0.076, 0.019];
export const OPTS = {
  budget: 16000,
  fill: 0.75,
  width: 0.0052,
  over: 1.3,
  gap: 1.0,
  gapSize: 2.6,
  tol: 1.2,
  len: 1.2,
  kids: 0.7,
  fall: 0.55,
  droop: 1.3,
  down: 0.4,
  spread: 0.9,
  reach: 1.15,
  loose: 0.5,
  minL: 0.2,
};

export function source(g, info, extra) {
  const SP = g.sprays,
    T = info.skeleton;
  if (!SP || !SP.length || !T?.twigs) return null;
  const t0 = Date.now(),
    S = info.scale || 1;
  const all = crownSprays(T),
    key = (x, y, z) => Math.round(x * 50) + ',' + Math.round(y * 50) + ',' + Math.round(z * 50);
  const byMid = new Map();
  for (const s of all)
    byMid.set(
      key(s.a[0] + (s.b[0] - s.a[0]) * 0.55, s.a[1] + (s.b[1] - s.a[1]) * 0.55, s.a[2] + (s.b[2] - s.a[2]) * 0.55),
      s,
    );
  const guides = [];
  let oldAo = 0,
    oldSun = 0,
    wsum = 0;
  for (let i = 0; i < SP.length; i += 16) {
    const a = [SP[i], SP[i + 1], SP[i + 2]],
      b = [SP[i + 4], SP[i + 5], SP[i + 6]],
      hw = SP[i + 3],
      tpl = SP[i + 14] | 0;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (L < 0.05) continue;
    const area = L * 2 * hw * (FILL[tpl] ?? 0.06) * SP[i + 7] * 0.93;
    const s = byMid.get(key(a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55, a[2] + (b[2] - a[2]) * 0.55));
    let at = null,
      root = a;
    if (s?.root) {
      const t = s.root,
        P = t.p,
        n = t.n;
      root = s.a;
      let j = 0,
        bd = 1e9;
      for (let q = 0; q < n; q++) {
        const d = Math.hypot(P[q * 3] - root[0], P[q * 3 + 1] - root[1], P[q * 3 + 2] - root[2]);
        if (d < bd) {
          bd = d;
          j = q;
        }
      }
      at = (u) => {
        const f = Math.min(
            n - 1.001,
            Math.max(Math.min(0.6, (n - 1) * 0.3), j + u * 1.6 - (j === n - 1 ? 0.8 * Math.abs(u) : 0)),
          ),
          q = f | 0,
          w = f - q,
          o = q * 3;
        const dx = P[o + 3] - P[o],
          dy = P[o + 4] - P[o + 1],
          dz = P[o + 5] - P[o + 2],
          l = Math.hypot(dx, dy, dz) || 1;
        return {
          p: u === 0 ? root : [P[o] + dx * w, P[o + 1] + dy * w, P[o + 2] + dz * w],
          d: [dx / l, dy / l, dz / l],
        };
      };
    }
    guides.push({
      a: root,
      b,
      hw,
      area,
      hang: tpl < 5 ? 1 : tpl < 7 ? 0.15 : 0.3,
      dead: tpl === 7,
      col: [SP[i + 8], SP[i + 9], SP[i + 10]],
      sway: SP[i + 12],
      at,
      ao: SP[i + 11],
      sun: SP[i + 13],
    });
    oldAo += SP[i + 11] * area;
    oldSun += SP[i + 13] * area;
    wsum += area;
  }
  oldAo /= wsum;
  oldSun /= wsum;
  const views = info.views || [];
  const foot0 =
    views.length && info.kit ? info.kit.footprint(views, { margin: 0.6, off: 2.5 }) : () => info.mpp || 0.008;
  const foot = (x, y, z) => Math.min(0.03 / S, Math.max(0.002 / S, foot0(x, y, z)));
  const cut = info.opts?.cut ? (p, n) => info.opts.cut({ p, n }) : null;
  const G = growCrown(guides, {
    ...OPTS,
    ...(extra || {}),
    seed: (g.seed || 1) * 31 + (info.kind === 'clump' ? 7 : 3),
    scale: S,
    foot,
    cut,
    floor: 1.2 / S,
  });
  if (!G.shoots.length) return null;
  const limbs = [];
  for (const A of T.axes)
    for (let i = 1; i < A.P.length; i++) {
      const l = A.S[i] - A.S[i - 1],
        n = Math.max(1, Math.ceil(l / 0.3));
      for (let q = 0; q < n; q++) {
        const u = (q + 0.5) / n;
        limbs.push(
          A.P[i - 1][0] + (A.P[i][0] - A.P[i - 1][0]) * u,
          A.P[i - 1][1] + (A.P[i][1] - A.P[i - 1][1]) * u,
          A.P[i - 1][2] + (A.P[i][2] - A.P[i - 1][2]) * u,
          (l / n) * A.ri[i] * 3,
        );
      }
    }
  const shade = crownShade(G, info.sun || [0.8, 0.12, -0.5], limbs, { cs: 0.3 / S });
  let ma = 0,
    ms = 0,
    mw = 0;
  for (const s of G.shoots) {
    const e = ((s.n / 2) | 0) * 3,
      v = shade(s.p[e], s.p[e + 1], s.p[e + 2]);
    s.ao = v[0];
    s.sun = v[1];
    ma += v[0] * s.area;
    ms += v[1] * s.area;
    mw += s.area;
  }
  ma /= mw;
  ms /= mw;
  const ka = Math.pow(Math.max(oldAo, 0.05), 1),
    ea = Math.log(Math.min(0.98, ka)) / Math.log(Math.min(0.98, Math.max(0.02, ma))),
    es = Math.log(Math.min(0.98, Math.max(0.05, oldSun))) / Math.log(Math.min(0.98, Math.max(0.02, ms)));
  const W0 = g.twigs,
    n0 = W0.length / 16,
    n1 = G.stats.segs;
  const twigs = new Float32Array((n0 + n1) * 16),
    sunVis = new Float32Array(n0 + n1),
    load1 = new Float32Array(n0 + n1);
  twigs.set(W0);
  if (g.sunVis) sunVis.set(g.sunVis);
  else sunVis.fill(1, 0, n0);
  for (let i = 0; i < n0; i++) load1[i] = g.load1 ? g.load1[i] : W0[i * 16 + 15];
  let o = n0;
  for (const s of G.shoots) {
    const P = s.p,
      gd = s.g,
      ao = Math.pow(s.ao, ea),
      sv = Math.pow(s.sun, es);
    const lk = s.par ? s.par.luck * 0.5 + s.luck * 0.5 : s.luck;
    s.luck = lk;
    const own = s.kind
      ? s.par.own
      : (s.own = Math.min(1, Math.max(0, sv + (lk - 0.5) * 1.1 * (1 - Math.abs(sv * 2 - 1) * 0.5))));
    let c = gd.col,
      tn = s.tone;
    if (s.kind === 1) c = [0.17, 0.13, 0.075];
    else if (s.kind === 2) c = [0.13, 0.085, 0.07];
    else if (s.lvl === 0 && !gd.dead) {
      c = [mix(c[0], TONE.limb[0], 0.5), mix(c[1], TONE.limb[1], 0.5), mix(c[2], TONE.limb[2], 0.5)];
      tn *= 0.9;
    }
    const sw0 = s.par ? s.par.sw1 * 0.5 + s.par.sw0 * 0.5 : gd.sway * 0.6;
    s.sw0 = sw0;
    s.sw1 = Math.min(1, sw0 + (s.kind ? 0 : 0.12 + s.len * S * 0.25));
    const q = s.lvl === 0 ? 0 : 1 + Math.round(s.q * 254);
    for (let k = 1; k < s.idx.length; k++, o++) {
      const i = s.idx[k - 1],
        j = s.idx[k],
        f0 = i / (s.n - 1),
        f1 = j / (s.n - 1),
        b = o * 16;
      const r0 = (s.r0 + (s.r1 - s.r0) * f0) * s.w,
        r1 = (s.r0 + (s.r1 - s.r0) * f1) * s.w;
      const tt = tn * (0.92 + 0.16 * f1);
      twigs[b] = P[i * 3];
      twigs[b + 1] = P[i * 3 + 1];
      twigs[b + 2] = P[i * 3 + 2];
      twigs[b + 3] = -r0;
      twigs[b + 4] = P[j * 3];
      twigs[b + 5] = P[j * 3 + 1];
      twigs[b + 6] = P[j * 3 + 2];
      twigs[b + 7] = r1;
      twigs[b + 8] = c[0] * tt;
      twigs[b + 9] = c[1] * tt;
      twigs[b + 10] = c[2] * tt;
      twigs[b + 11] = ao;
      twigs[b + 12] = sw0 + (s.sw1 - sw0) * f0;
      twigs[b + 13] = sw0 + (s.sw1 - sw0) * f1;
      twigs[b + 14] = 1 + (q / 255) * 15;
      twigs[b + 15] = own;
      sunVis[o] = sv;
      load1[o] = s.kind === 1 ? 1 : s.kind === 2 ? 0.6 : s.lvl === 0 ? 0 : 0.3;
    }
  }
  LAST[info.kind] = { ...G.stats, base: (n0 + SP.length / 16) * 2, ms: Date.now() - t0 };
  tell(info.kind + info.form + info.seed + ':' + (info.job?.seat?.x ?? 0), LAST[info.kind]);
  return { twigs, sunVis, load1, sprays: null, err: 0.25 };
}
const mix = (a, b, t) => a + (b - a) * t;
export const LAST = {};
