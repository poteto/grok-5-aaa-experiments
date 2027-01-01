import { Out, frond, FORMS, rng, add, sub, mul, madd, dot, cross, len, norm, lerp3, clamp } from './grow.js';

export const AIRY = { gain: 1.08, tr: 1.1, gap: 0.42, keep: 0.8, wide: 1.05, ao: 1.04, mass: 0.72 };

const K = 12;
const fract = (x) => x - Math.floor(x);

export function growAiry(M, c, eye, H, taken) {
  const r = rng((Math.round(c.root[0] * 1000) * 73856093) ^ (Math.round(c.root[2] * 1000) * 19349663));
  const centre = mul(
    c.list.reduce((a, it) => add(a, it.S[0]), [0, 0, 0]),
    1 / c.list.length,
  );
  let peak = 0;
  for (const it of c.list) peak += (it.F.peak * it.area) / c.area;
  const form = FORMS[c.taxon] || (peak < 0.4 ? FORMS.davallia : peak < 0.5 ? FORMS.thelypteris : FORMS.athyrium);
  const plan = c.list.map((it) => {
    let S = it.S;
    const { L } = H.resample(S, 4);
    if (it.F.over > 0) {
      const e = S[S.length - 1],
        t = norm(sub(e, S[S.length - 2]));
      S = [...S, madd(e, t, (it.F.over / it.F.L) * L)];
    }
    const R = H.resample(S, K);
    return { it, o: R.o, L: R.L };
  });
  const Lmean = plan.reduce((a, q) => a + q.L, 0) / plan.length;
  const flat = (p) => {
    const d = sub(p, eye),
      z = len(d);
    return [Math.atan2(d[0], d[2]), d[1] / z];
  };
  for (const q of plan) {
    q.f = [5, 7, 9, 11].map((k) => flat(q.o[k]));
    q.rad = (q.L * Math.min(q.it.F.wide, 0.32)) / len(sub(q.o[7], eye));
  }
  const cover = (a, b) => {
    let s = 0;
    for (const p of a.f) {
      let m = 9;
      for (const q of b.f)
        m = Math.min(m, Math.hypot(Math.atan2(Math.sin(p[0] - q[0]), Math.cos(p[0] - q[0])), p[1] - q[1]));
      s += clamp(1 - m / (a.rad + b.rad));
    }
    return s / 4;
  };
  const want = Math.max(3, Math.round(plan.length * AIRY.keep));
  const left = plan.slice(),
    kept = [];
  while (kept.length < want && left.length) {
    let bi = 0,
      bs = -1e9;
    left.forEach((q, i) => {
      let ov = 0;
      for (const k of kept) ov = Math.max(ov, cover(q, k));
      for (const k of taken) ov = Math.max(ov, 0.7 * cover(q, k));
      const s = (Math.sqrt(q.it.area) / Lmean) * 2 + q.it.sc * 0.3 - ov * 1.6;
      if (s > bs) {
        bs = s;
        bi = i;
      }
    });
    kept.push(left.splice(bi, 1)[0]);
  }
  taken.push(...kept);
  const specs = [];
  const n0 = M.n;
  M.area = 0;
  M.sum = [0, 0, 0];
  M.aov = 0;
  const mean = [0, 0, 0];
  let area = 0,
    ao = 0;
  for (const q of kept) {
    const { it, o, L } = q,
      F = it.F,
      b = o[0],
      ch = sub(o[K], b);
    const f1 = (u) => 4 * u * (1 - u),
      f2 = (u) => 10 * u * (1 - u) * (1 - 2 * u);
    let b1 = [0, 0, 0],
      b2 = [0, 0, 0],
      w1 = 0,
      w2 = 0;
    for (let k = 1; k < K; k++) {
      const u = k / K,
        d = sub(o[k], madd(b, ch, u));
      b1 = madd(b1, d, f1(u));
      b2 = madd(b2, d, f2(u));
      w1 += f1(u) ** 2;
      w2 += f2(u) ** 2;
    }
    b1 = mul(b1, 1 / w1);
    b2 = mul(b2, 1 / w2);
    const pts = [];
    for (let k = 0; k <= K; k++) {
      const u = k / K;
      pts.push(madd(madd(madd(b, ch, u), b1, f1(u)), b2, f2(u)));
    }
    const R = H.resample(pts, K);
    const tm = norm(sub(R.o[8], R.o[4])),
      s0 = norm(cross([0, 1, 0], sub(R.o[K], R.o[0]))),
      sm = norm(madd(s0, tm, -dot(s0, tm))),
      nm = cross(tm, sm),
      on = norm(it.nrm);
    const lean = clamp(Math.atan2(-dot(on, sm), dot(on, nm)), -0.8, 0.8);
    const ww = F.w4 * 16,
      wcls = Math.floor(ww),
      wal = clamp((ww - wcls - 0.04) / 0.92);
    for (let k = 0; k < 3; k++) mean[k] += F.col[k] * it.area;
    ao += F.ao * it.area;
    area += it.area;
    specs.push({
      pts: R.o,
      L: R.L,
      form,
      r: rng((r() * 4294967295) >>> 0),
      col: F.col,
      stem: lerp3(F.stem, F.col, 0.35).map((x) => x * 1.15),
      ao: F.ao,
      age: F.age,
      tr: Math.min(1.1, F.tr * AIRY.tr),
      code: F.code,
      tag: H.tagFor(F.tag, it.ip[1]),
      ph: it.ip[0] ? fract(F.ph + it.ip[0] * 0.618) : F.ph,
      wmax: F.wmax * 0.9,
      wcls,
      wal,
      fl: Math.min(F.fl, 0.45) * 0.6,
      lod: 4,
      pk: clamp(0.8 + L * 0.25, 0.85, 1.1),
      fill: 1,
      dense: 1.12,
      open: AIRY.gap,
      tilt: 0.1,
      wk: clamp((F.wide * AIRY.wide) / form.w, 0.8, 1.5),
      roll: lean,
      vee: r.s(0.04),
      droop: r.r(0.85, 1.05),
      hang: 0.2,
    });
  }
  const probe = specs[0],
    P0 = new Out();
  frond(P0, { ...probe, r: rng(1) });
  const ratio =
    (c.area * AIRY.mass) / (P0.area * specs.reduce((a, s) => a + ((s.L * s.wk) / (probe.L * probe.wk)) ** 2, 0));
  for (const s of specs) {
    s.fill = clamp(ratio, 0.8, 1.15);
    s.dense = clamp(1.05 * Math.sqrt(ratio), 0.95, 1.2);
    frond(M, s);
  }
  const g = [0, 1, 2].map((k) => ((mean[k] / area) * AIRY.gain * M.area) / Math.max(1e-9, M.sum[k])),
    ga = clamp(((ao / area) * AIRY.ao * M.area) / Math.max(1e-9, M.aov), 0.8, 1.25);
  for (let i = n0; i < M.n; i++) {
    const o = i * 20;
    if (M.d[o + 16] < 2) {
      for (let k = 0; k < 3; k++) M.d[o + 8 + k] *= g[k];
      M.d[o + 11] = Math.min(1, M.d[o + 11] * ga);
    }
  }
  return {
    at: centre.map((x) => +x.toFixed(2)),
    n: kept.length,
    of: plan.length,
    taxon: c.taxon || '?',
    L: +Lmean.toFixed(2),
    merit: +c.merit.toFixed(3),
    area: +(M.area / c.area).toFixed(2),
  };
}
