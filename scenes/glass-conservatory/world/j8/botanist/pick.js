import { cameraAt, SHOTS as FILM } from '../../camera.js';
import { PICK, CLOSE, SHOTS } from './config.js';

export const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);

const H = 1080;

export function choose(errs, mpp, tau) {
  let k = 0;
  for (let i = 1; i < errs.length; i++)
    if (errs[i] / mpp <= tau) k = i;
    else break;
  return k;
}

export function samples(geos, n = 96) {
  let total = 0;
  for (const g of geos) total += g.index.length / 3;
  const out = [],
    step = Math.max(1, Math.floor(total / n));
  let c = 0;
  for (const g of geos) {
    const I = g.index,
      P = g.position;
    for (let t = 0; t < I.length; t += 3, c++)
      if (c % step === 0) {
        const v = I[t] * 3;
        out.push(P[v], P[v + 1], P[v + 2]);
      }
  }
  return Float32Array.from(out);
}
export function basis(c) {
  const e = c.position,
    d = [c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]],
    l = Math.hypot(...d) || 1,
    f = d.map((v) => v / l);
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rl, 0, r[2] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
    tv = Math.tan(c.fovY / 2);
  return { e, f, r, u, tv, th: (tv * 16) / 9 };
}

export function mppOf(S, B, margin = 0.15) {
  let best = Infinity;
  const { e, f, r, u } = B,
    mx = B.th * (1 + margin),
    my = B.tv * (1 + margin);
  for (let i = 0; i < S.length; i += 3) {
    const a = S[i] - e[0],
      b = S[i + 1] - e[1],
      c = S[i + 2] - e[2],
      q = a * f[0] + b * f[1] + c * f[2];
    if (q < 0.02 || q >= best) continue;
    if (
      Math.abs(a * r[0] + b * r[1] + c * r[2]) > q * mx + 0.1 ||
      Math.abs(a * u[0] + b * u[1] + c * u[2]) > q * my + 0.1
    )
      continue;
    best = q;
  }
  return (best * 2 * B.tv) / H;
}
export const shotViews = () =>
  FILM.map((s) => ({
    name: s.name,
    t0: s.t0,
    t1: s.t1,
    B: Array.from({ length: 9 }, (_, i) => basis(cameraAt(s.t0 + 0.02 + ((s.t1 - s.t0 - 0.04) * i) / 8))),
  }));
export const overShot = (S, v) => {
  let m = Infinity;
  for (const B of v.B) m = Math.min(m, mppOf(S, B, 0.1));
  return m;
};

let MAIN = null,
  NEAR = null;
const nearViews = () =>
  (NEAR ||= CLOSE.map((c) => basis({ position: c.slice(0, 3), target: c.slice(3, 6), fovY: c[6] })));

const count = (l) => l.parts.reduce((s, p) => s + p.geometry.index.length / 3, 0);
function ladder(levels) {
  const L = PICK.ladder,
    n = levels.length;
  return levels.map((l, i) => (!i ? 0 : L[Math.min(L.length - 1, n >= 4 ? i : Math.round((i * 3) / (n - 1)))] / 1000));
}

function filmLevel(job, m0, tune) {
  const n = job.levels.length,
    fix = (v) => Math.max(0, Math.min(n - 1, Math.round(v)));
  const forced = num(tune[`b8_${job.slot}_film`], -1);
  if (forced >= 0) return fix(forced);
  const given = job.o.film ?? job.film;
  if (given != null) return fix(given);
  const rule = PICK.film?.[job.name] ?? PICK.film?.[job.slot];
  if (typeof rule === 'number') return fix(rule);
  if (rule === 'stated')
    return choose(
      job.levels.map((l) => l.err),
      m0,
      PICK.tau,
    );
  let k = choose(ladder(job.levels), m0, PICK.tau);
  const was = job.from.reduce((s, p) => s + (p.tris || 0), 0);
  while (k > 0 && count(job.levels[k]) < was * 0.9) k--;
  return k;
}

export function plan(job, tune) {
  const L = job.levels,
    n = L.length,
    tris = L.map(count),
    S = samples(L[n - 1].parts.map((p) => p.geometry));
  MAIN ||= shotViews();
  const home = job.from[0]?.shot || (job.box[2] < -9 ? 'drop' : 'perch'),
    per = MAIN.map((v) => overShot(S, v));
  let hi = MAIN.findIndex((v) => v.name === home);
  if (hi < 0 && SHOTS[home]) hi = MAIN.findIndex((v) => SHOTS[home].t >= v.t0 && SHOTS[home].t < v.t1);
  let m0 = hi >= 0 ? per[hi] : Infinity;
  if (m0 === Infinity) m0 = Math.min(...per);
  const tau = num(tune.b8_tau, PICK.tau),
    k = num(tune[`b8_${job.slot}_lodk`] ?? tune.b8_lodk, PICK.errk?.[job.slot] ?? 1);
  let F, errs;
  if (m0 === Infinity || !num(tune.b8_anchor, 1)) {
    errs = ladder(L).map((e) => e * k);
    F = m0 === Infinity ? n - 1 : choose(errs, m0, tau);
  } else {
    F = filmLevel(job, m0, tune);
    const e0 = PICK.tau * m0,
      [up, ...down] = PICK.steps;
    errs = L.map((l, i) => {
      if (!i) return 0;
      const d = i - F;
      return (
        k *
        e0 *
        (d <= 0 ? up / 2 ** -d : d <= down.length ? down[d - 1] : down[down.length - 1] * 2 ** (d - down.length))
      );
    });
  }
  const V = nearViews();
  let near = Math.min(...per);
  if (V.length) for (const B of V) near = Math.min(near, mppOf(S, B, 0.15));
  else near /= PICK.zoom || 2.5;
  const finest = near === Infinity ? n - 1 : choose(errs, near, tau);
  let keep = L.map((l, i) => i);
  if (num(tune.b8_prune, PICK.prune ?? 1) && n > 1) {
    keep = keep.filter((i) => i >= Math.min(finest, F));
    const cap = num(tune.b8_keep, PICK.keep ?? 3);
    while (keep.length > Math.max(2, cap)) {
      const spare = keep.filter((i, j) => j > 0 && j < keep.length - 1 && i !== F);
      if (!spare.length) break;
      const drop = spare[spare.length - 1];
      keep = keep.filter((i) => i !== drop);
    }
  }
  const force = num(tune[`b8_${job.slot}_level`] ?? tune.b8_level, -1);
  const level =
    force >= 0
      ? Math.min(n - 1, force)
      : num(tune.b8_close, PICK.close)
        ? finest
        : m0 === Infinity
          ? n - 1
          : choose(errs, m0, tau);
  return { S, errs, tris, F, finest, keep, level, m0, home };
}
