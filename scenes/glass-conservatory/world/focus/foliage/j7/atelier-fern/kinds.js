import {
  sub,
  add,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp3,
  clamp,
  mix,
  ss,
  rng,
  Out,
  RAD,
  resample,
  spline,
  curve,
} from './lib.js';
import { growFrond, FORMS, heading, grownTag } from './frond.js';

const K = 12;

export const KINDS = {
  chain: {
    name: 'chain fern',
    form: 'woodwardia',
    len: 1.25,
    n: 10,
    young: [68, 15],
    old: [42, -55],
    bend: [1.8, 1.1],
    col: [0.036, 0.07, 0.024],
    stem: [0.035, 0.04, 0.018],
    tr: 0.62,
    stalk: 0.0055,
    root: 0.05,
  },
  sword: {
    name: 'sword fern',
    form: 'nephrolepis',
    len: 0.8,
    n: 26,
    young: [84, 35],
    old: [55, -60],
    bend: [2.0, 1.0],
    col: [0.034, 0.068, 0.022],
    stem: [0.06, 0.045, 0.025],
    tr: 0.62,
    stalk: 0.004,
    root: 0.08,
  },
  blechnum: {
    name: 'blechnum',
    form: 'blechnum',
    len: 0.8,
    n: 20,
    young: [80, 50],
    old: [55, -20],
    bend: [2.0, 1.3],
    col: [0.03, 0.06, 0.024],
    stem: [0.035, 0.03, 0.018],
    tr: 0.52,
    stalk: 0.005,
    root: 0.05,
    trunk: 0.12,
  },
  holly: {
    name: 'holly fern',
    form: 'cyrtomium',
    len: 0.75,
    n: 12,
    young: [72, 25],
    old: [50, -40],
    bend: [1.8, 1.2],
    col: [0.026, 0.054, 0.022],
    stem: [0.05, 0.045, 0.025],
    tr: 0.48,
    stalk: 0.006,
    root: 0.05,
  },
  lace: {
    name: 'lacy fern',
    form: 'athyrium',
    len: 0.9,
    n: 12,
    young: [78, 30],
    old: [55, -40],
    bend: [1.8, 1.1],
    col: [0.035, 0.066, 0.024],
    stem: [0.05, 0.058, 0.028],
    tr: 0.62,
    stalk: 0.0058,
    root: 0.04,
  },
};

export function posture(base, dir, L, e0, e1, bend = 1.4, sway = 0, floor = -1e9) {
  const s = [-dir[2], 0, dir[0]],
    out = [base.slice()],
    N = 24,
    fn = typeof floor === 'function';
  let o = 0,
    y = 0;
  for (let i = 1; i <= N; i++) {
    const u = (i - 0.5) / N,
      e = mix(e0, e1, Math.pow(u, bend)) * RAD,
      d = L / N;
    o += Math.cos(e) * d;
    y += Math.sin(e) * d;
    const w = sway * L * (i / N) ** 2,
      x = base[0] + dir[0] * o + s[0] * w,
      z = base[2] + dir[2] * o + s[2] * w;
    if (fn) {
      const f = floor(x, z, i / N) - base[1];
      if (y < f) y = f;
      out.push([x, base[1] + y, z]);
    } else out.push([x, Math.max(floor, base[1] + y), z]);
  }
  return resample(out, K).o;
}
export const spineThrough = (P) => resample(spline(P, 32), K);

export function rollTo(o, to) {
  const d = heading(o, len(sub(o[K], o[0]))),
    s0 = [-d[2], 0, d[0]],
    tm = norm(sub(o[9], o[4])),
    sm = norm(madd(s0, tm, -dot(s0, tm))),
    nm = cross(sm, tm);
  return Math.atan2(dot(to, sm), dot(to, nm));
}

export function byAge(kd, age, tone = 1, glow = 1, hue = 0) {
  const a = clamp(age),
    y = a < 0.4 ? (0.4 - a) / 0.4 : 0,
    o = a > 0.4 ? (a - 0.4) / 0.6 : 0,
    c = kd.col;
  const k = [1 + 0.3 * y - 0.18 * o, 1 + 0.25 * y - 0.18 * o, 1 + 0.05 * y - 0.1 * o];
  return {
    col: [c[0] * k[0] * tone * (1 + 0.2 * hue), c[1] * k[1] * tone, c[2] * k[2] * tone * (1 - 0.25 * hue)],
    tr: clamp(kd.tr * (1 + 0.4 * y - 0.3 * o) * glow, 0.3, 1.2),
    age0: mix(0.12, 0.5, a),
  };
}

export function layoutCrown(kd, base, o = {}) {
  const r = rng((o.seed || 1) * 131 + 17),
    n = o.n ?? kd.n,
    L0 = o.len ?? kd.len,
    [a0, a1] = o.ages || [0.1, 0.9],
    out = [],
    ph = r() * 360;
  const [c0, c1] = o.arc || [0, 360],
    full = c1 - c0 >= 359;
  for (let i = 0; i < n; i++) {
    const q = n > 1 ? i / (n - 1) : 0.5,
      age = clamp(mix(a0, a1, q) + r.s(0.05));
    const az = (full ? ph + i * 137.5 + r.s(10) : mix(c0, c1, (i * 0.618 + 0.3) % 1) + r.s(6)) * RAD,
      dir = [Math.cos(az), 0, Math.sin(az)];
    let L = L0 * mix(0.72, 1.08, ss(0, 0.6, q)) * (1 + r.s(0.1));
    const t = clamp((age - 0.1) / 0.8);
    let e0 = mix(kd.young[0], kd.old[0], t) + (o.lift || 0) + r.s(4),
      e1 = mix(kd.young[1], kd.old[1], t) + (o.lift || 0) + r.s(8),
      bend = mix(kd.bend[0], kd.bend[1], t);
    if (o.spill) {
      const w = ss(0.1, 0.9, Math.cos(az - o.spill[0] * RAD)) * (o.spill[1] ?? 1) * ss(0.15, 0.6, age);
      L *= 1 + 0.25 * w;
      e0 -= 14 * w;
      e1 = mix(e1, -75, 0.8 * w);
      bend = mix(bend, 1.5, w);
    }
    const rr = kd.root * L0 * (0.4 + q),
      b = [base[0] + dir[0] * rr, base[1] + (kd.trunk || 0) * L0 * (1 - 0.5 * q), base[2] + dir[2] * rr];
    out.push({
      pts: posture(b, dir, L, e0, e1, bend, r.s(0.07), o.floor ?? base[1] + 0.03),
      L,
      age,
      dir,
      seed: (r() * 1e6) | 0,
      twist: r.s(0.25),
      roll: r.s(0.2),
      vary: r.s(0.06),
    });
  }
  return out;
}

export function growOne(M, kd, f, plant = 0) {
  const F = FORMS[f.form || kd.form],
    A = byAge(kd, f.age, (f.tone ?? 1) * (1 + (f.vary || 0)), f.glow ?? 1, (f.hue || 0) + F.hue),
    g = f.gain ?? 0;
  return growFrond(M, {
    r: rng(f.seed || 1),
    stem: kd.stem,
    age0: A.age0,
    plant,
    stalk: kd.stalk,
    detail: 1,
    gainAt: f.fall
      ? (p, u) => g + Math.log(Math.max(0.3, curve(f.fall, clamp((u - 0.12) / 0.85)))) * 0.8
      : (p, u) => g + (u - 0.5) * (f.ramp ?? 0.25),
    vary: 0.08,
    loose: 1.0,
    spec: true,
    shingle: 0.2,
    ...f,
    form: F,
    col: f.col || A.col,
    tr: A.tr,
    droop: (f.droop ?? 1) * mix(0.8, 1.2, f.age),
  });
}

export function crownFoot(M, kd, base, L0, gain = 0) {
  const st = M.st,
    R = kd.root * L0 * 1.1,
    H = (kd.trunk || 0) * L0 + R * 0.6,
    n = 8;
  st.set([
    0.045,
    0.032,
    0.02,
    gain - 0.3,
    0,
    0,
    0,
    0.3,
    3,
    0.8 + 128 + 2 * (grownTag(0.8, 0, true, false, true) + 128),
    256.5,
    0.1,
  ]);
  let prev = -1;
  for (let j = 0; j <= 3; j++) {
    const h = j / 3,
      rr = R * [1.1, 1, 0.85, 0.2][j],
      b = M.n;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832,
        c = Math.cos(a),
        s = Math.sin(a),
        k = (i + j) & 1 ? 1.15 : 0.9;
      M.v(
        base[0] + c * rr * k,
        base[1] - 0.03 + h * (H + 0.03),
        base[2] + s * rr * k,
        c,
        0.5,
        s,
        0.5,
        0.4,
        (i + j) & 1 ? 1.3 : 0.8,
      );
    }
    if (prev >= 0) for (let i = 0; i < n; i++) M.q(prev + i, prev + ((i + 1) % n), b + ((i + 1) % n), b + i);
    prev = b;
  }
}

export function layoutSpecimen(s, at, env = {}) {
  const kd = KINDS[s.kind],
    L0 = s.len ?? kd.len,
    eye = s.eye || [at[0], at[1] + 1, at[2] + 3],
    list = [],
    floor = env.floor ?? at[1] + 0.03;
  (s.fronds || []).forEach((f, i) => {
    let pts, L;
    const rr = kd.root * L0 * 0.6,
      y0 = at[1] + (kd.trunk || 0) * L0;
    if (f.w) {
      const P = f.w.map((p) => add(at, p)),
        d = norm([P[0][0] - at[0], 0, P[0][2] - at[2]]);
      ({ o: pts, L } = spineThrough([[at[0] + d[0] * rr, y0, at[2] + d[2] * rr], ...P]));
    } else {
      const a = f.az * RAD,
        dir = [Math.cos(a), 0, Math.sin(a)];
      L = L0 * (f.len ?? 1);
      pts = posture(
        [at[0] + dir[0] * rr, y0, at[2] + dir[2] * rr],
        dir,
        L,
        f.e[0],
        f.e[1],
        f.bend ?? 1.4,
        f.sway || 0,
        floor,
      );
    }
    list.push({ ...f, pts, L, age: f.age ?? 0.35, seed: f.seed ?? 100 + i * 13 + (s.seed || 0), lead: true });
  });
  if (s.body) {
    const B = s.body;
    for (const f of layoutCrown(kd, at, {
      len: L0,
      seed: s.seed || 1,
      floor: env.floor && (B.spill || B.ground || s.pot) ? floor : undefined,
      ...B,
    })) {
      if (env.keep && !env.keep(f)) continue;
      list.push({ ...B.each, ...f });
    }
  }
  return list.map((f) => {
    let to = norm(add(norm(sub(eye, f.pts[7])), [0, f.up ?? s.up ?? 0.8, 0]));
    const lit = f.lit ?? (f.lead ? 0 : (s.body?.lit ?? 0));
    if (lit && env.sun) to = norm(madd(to, env.sun, lit));
    const face = f.face ?? (f.lead ? (s.face ?? 0.5) : (s.body?.face ?? 0.2));
    return {
      ...f,
      roll: clamp(rollTo(f.pts, to), -1.3, 1.3) * face + (f.roll || 0),
      tone: (s.tone ?? 1) * (f.tone ?? 1),
      glow: (s.glow ?? 1) * (f.glow ?? 1),
      hue: (s.hue || 0) + (f.hue || 0),
      detail: f.detail ?? (f.lead ? (s.detail ?? 0) : (s.body?.detail ?? s.detail ?? 2)),
      gain: (f.occ || 0) + mix(0.1, -0.15, f.age) * (s.depth ?? 1),
      wide: (s.wide ?? 1) * (f.wide ?? 1),
      vee: (s.vee || 0) + (f.vee || 0),
    };
  });
}

const R4 = [0, 0.12, 0.5, 0.85],
  R3 = [0, 0.4, 0.8],
  R2 = [0, 0.6];
export function levelFor(kd, f, lod, n) {
  const F = FORMS[f.form || kd.form],
    many = F.pairs > 20;
  if (lod <= 0) return { detail: f.detail ?? 1 };
  if (lod === 1) {
    if (F.once)
      return !many
        ? { detail: f.lead ? 2 : 4 }
        : f.lead
          ? { detail: 4, fill: 1.03 }
          : { detail: 4, flat: 1, rows: R4, pairs: F.pairs * (n > 24 ? 0.85 : 1), fill: 1.1 };
    return { detail: f.lead ? 2 : 4, pinn: (f.lead ? 0.9 : 0.8) * (F.pinn > 14 ? 0.85 : 1), dense: 1.06, fill: 1.05 };
  }
  if (F.once)
    return {
      detail: 5,
      flat: 1,
      rows: many ? R2 : R3,
      pairs: Math.max(F.minPairs, F.pairs * (many ? (n > 24 ? 0.4 : 0.5) : 0.8)),
      fill: 1.2,
      flutter: 0,
    };
  return { detail: 5, far: 2, flat: 1, rows: R4, fill: 1.1, flutter: 0 };
}

export function growLaid(M, s, at, list, { gain = 0, plant = 0, lod = 0 } = {}) {
  const kd = KINDS[s.kind],
    a0 = M.area;
  for (const f of list)
    growOne(M, kd, { ...f, ...(lod ? levelFor(kd, f, lod, list.length) : {}), gain: gain + f.gain }, plant);
  if (!s.pot && lod < 2) crownFoot(M, kd, at, s.len ?? kd.len, gain);
  return M.area - a0;
}

export function forKit(g, phase, mean = 0.88) {
  const C = g.color,
    n = C.length / 4;
  let m = 0;
  for (let i = 3; i < C.length; i += 4) m += C[i];
  m /= n || 1;
  for (let i = 0; i < C.length; i += 4) {
    C[i + 3] = clamp(mean + (C[i + 3] - m) * 0.45, 0.64, 1);
    g.wind[i + 1] = phase;
  }
  return g;
}
