import { Out, frond, FORMS, LODS, rng, outline } from '../../focus/foliage/fern/grow.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const K = 12;

const EXTRA = {
  far: { pairs: 11, pinn: 7, shape: 0, cost: 900 },
  mid: { pairs: 13, pinn: 9, shape: 0, cost: 1600 },
  long: { pairs: 24, pinn: 15, shape: 1, cost: 5500 },
  lace: { pairs: 24, pinn: 16, shape: 1, cost: 6000 },
};
function grow(M, specs, guard, spans, tape) {
  const n0 = LODS.length,
    ix = {};
  for (const k in EXTRA) {
    ix[k] = LODS.length;
    LODS.push(EXTRA[k]);
  }
  let kept = 0;
  try {
    for (const s of specs) {
      if (typeof s.lod === 'string') s.lod = ix[s.lod];
      const v0 = M.n,
        i0 = M.ni,
        a0 = M.area,
        o0 = M.aov,
        s0 = M.sum.slice();
      frond(M, s);
      if (guard || tape) {
        let hit = false;
        if (!tape?.play && guard)
          for (let i = v0; i < M.n; i += 3)
            if (guard(M.d[i * 20], M.d[i * 20 + 1], M.d[i * 20 + 2])) {
              hit = true;
              break;
            }
        if (tape) hit = tape.ask(hit);
        if (hit) {
          M.n = v0;
          M.ni = i0;
          M.area = a0;
          M.aov = o0;
          M.sum = s0;
          continue;
        }
      }
      if (spans) spans.push(v0, M.n);
      kept++;
    }
  } finally {
    LODS.length = n0;
  }
  return kept;
}

function faceRoll(R, to, k = 0.7, lim = 0.7) {
  const a = R.o[0],
    b = R.o[K],
    m = R.o[K >> 1];
  let tx = b[0] - a[0],
    tz = b[2] - a[2];
  const l = Math.hypot(tx, tz) || 1;
  tx /= l;
  tz /= l;
  const sx = tz,
    sz = -tx;
  const vx = to[0] - m[0],
    vy = to[1] - m[1],
    vz = to[2] - m[2],
    vl = Math.hypot(vx, vy, vz) || 1;
  const side = (vx * sx + vz * sz) / vl;
  return clamp(-Math.atan2(side, Math.max(0.25, vy / vl)) * k, -lim, lim);
}

const HABIT = {
  athyrium: [1.0, 1.0, 0.2],
  dryopteris: [0.95, 1.05, 0.18],
  thelypteris: [1.05, 0.95, 0.22],
  davallia: [1.12, 0.88, 0.24],
};
const TONE = {
  athyrium: [1.03, 1.03, 0.98],
  dryopteris: [0.88, 0.93, 1.0],
  thelypteris: [1.08, 1.05, 0.95],
  davallia: [0.97, 1.0, 1.0],
};

const LOOK = {
  col: [0.042, 0.069, 0.022],
  stem: [0.045, 0.05, 0.022],
  ao: 0.92,
  tr: 0.56,
  age: 0.25,
  wmax: 0.6,
  fl: 0.4,
};
export const look = () => LOOK;

const fr = (x) => x - Math.floor(x),
  tri = (x) => Math.abs(fr(x) - 0.5) * 4 - 1,
  sm = (x) => x * (1.5 - 0.5 * x * x);
function hueAt(id, x, y, z) {
  const pr = fr(id * 0.0313725 + 0.137),
    po = pr * 9,
    px = fr(pr * 5.731 + 0.13) - 0.5,
    py = fr(pr * 11.37 + 0.57) - 0.5;
  const g1 = sm(tri((x * 0.93 + y * 0.61 + z * 0.77) * 0.6 + po)),
    g2 = sm(tri((-x * 0.67 + y * 0.83 + z * 0.97) * 0.6 + 0.3 * g1 + po * 1.7));
  const g3 = sm(tri((x * 0.41 - y * 0.37 + z * 1.21) * 0.6 - 0.3 * g2 + po * 2.3)),
    g4 = sm(tri((-x * 0.81 + y * 0.37 - z * 0.62) * 0.6 + 0.35 * g2 - po));
  return [(py + sm(clamp((g4 + g3 * 0.8 - g1 * 0.4) * 1.2, -1, 1)) * 1.2) * 0.85, px];
}

export function hueId(P, want) {
  const n = Math.max(1, P.length);
  let best = 0,
    bs = 1e9;
  for (let id = 0; id < 32; id++) {
    let s = 0,
      s2 = 0,
      px = 0;
    for (const p of P) {
      const h = hueAt(id, p[0], p[1], p[2]);
      s += h[0];
      s2 += h[0] * h[0];
      px = h[1];
    }
    s /= n;
    const e = Math.abs(s - want) + 0.5 * Math.sqrt(Math.max(0, s2 / n - s * s)) + Math.abs(px) * 0.15;
    if (e < bs) {
      bs = e;
      best = id;
    }
  }
  return best;
}

function toneAt(id, x, y, z, age) {
  const pr = fr(id * 0.0313725 + 0.137),
    po = pr * 9,
    px = fr(pr * 5.731 + 0.13) - 0.5,
    py = fr(pr * 11.37 + 0.57) - 0.5,
    pz = fr(pr * 23.17 + 0.81) - 0.5;
  const g1 = sm(tri((x * 0.93 + y * 0.61 + z * 0.77) * 0.6 + po)),
    g2 = sm(tri((-x * 0.67 + y * 0.83 + z * 0.97) * 0.6 + 0.3 * g1 + po * 1.7));
  const g3 = sm(tri((x * 0.41 - y * 0.37 + z * 1.21) * 0.6 - 0.3 * g2 + po * 2.3)),
    g4 = sm(tri((-x * 0.81 + y * 0.37 - z * 0.62) * 0.6 + 0.35 * g2 - po));
  const grp = sm(clamp(g1 + g2 + g3 * 0.6, -1, 1)),
    mat = sm(clamp((g4 + g3 * 0.8 - g1 * 0.4) * 1.2 - py * 0.3, -1, 1));
  const dA = px * 0.4 + (grp * 0.6 - mat * 0.8) * 0.45;
  const occ = clamp(-grp * 0.3 - g3 * 0.2, -0.6, 0.3);
  const spray = sm(
    clamp(
      (tri(x * 1.9 + y * 1.3 + z * 1.5 + po * 3.1 + g2 * 0.4) * 0.6 + tri(-x * 1.4 + y * 1.7 + z * 1.8 - po) * 0.6) *
        1.3,
      -1,
      1,
    ),
  );
  const shoot = sm(
    clamp(
      tri((x * 0.83 + y * 0.52 - z * 0.71) * 1.1 + po * 5.3) * 0.8 +
        tri((-x * 0.45 + y * 0.91 + z * 0.66) * 1.3 - po * 2.1) * 0.7,
      -1,
      1,
    ),
  );
  const fresh = sm(clamp(pz * 1.1 + px * 0.7 + shoot * 0.75 - (age - 0.4) * 0.8, -1, 1));
  const l = -1.07 * dA + Math.log2(1 + occ) + 0.9 * 0.55 * 0.5 * spray + 0.8 * 0.34 * (fresh > 0 ? fresh * 0.7 : fresh);
  return [l, (py + mat * 1.2) * 0.85];
}

export function toneId(P, want, hue = 0.4, age = 0.3) {
  const n = Math.max(1, P.length);
  let best = 0,
    bs = 1e9;
  for (let id = 0; id < 32; id++) {
    let l = 0,
      l2 = 0,
      h = 0;
    for (const p of P) {
      const t = toneAt(id, p[0], p[1], p[2], age);
      l += t[0];
      l2 += t[0] * t[0];
      h += t[1];
    }
    l /= n;
    h /= n;
    const e = Math.abs(l - want) + 0.6 * Math.sqrt(Math.max(0, l2 / n - l * l)) + 0.25 * Math.abs(h - hue);
    if (e < bs) {
      bs = e;
      best = id;
    }
  }
  return best;
}

function pickTag(M, n0, n1, want, seen) {
  const P = [],
    st = Math.max(1, Math.floor((n1 - n0) / 80));
  for (let i = n0; i < n1; i += st) {
    const q = i * 20;
    if (M.d[q + 16] < 2 && (!seen || seen(M.d[q], M.d[q + 1], M.d[q + 2]))) P.push([M.d[q], M.d[q + 1], M.d[q + 2]]);
  }
  if (P.length < 4) for (let i = n0; i < n1; i += st) P.push([M.d[i * 20], M.d[i * 20 + 1], M.d[i * 20 + 2]]);
  const n = Math.max(1, P.length);
  let best = 0,
    bs = 1e9;
  for (let id = 0; id < 32; id++) {
    let s = 0,
      s2 = 0,
      px = 0;
    for (const p of P) {
      const h = hueAt(id, p[0], p[1], p[2]);
      s += h[0];
      s2 += h[0] * h[0];
      px = h[1];
    }
    s /= n;
    const e = Math.abs(s - want) + 0.5 * Math.sqrt(Math.max(0, s2 / n - s * s)) + Math.abs(px) * 0.15;
    if (e < bs) {
      bs = e;
      best = id;
    }
  }
  for (let i = n0; i < n1; i++) M.d[i * 20 + 18] += best;
  return best;
}

function resample(S) {
  const acc = [0];
  for (let i = 1; i < S.length; i++)
    acc.push(acc[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2]));
  const L = acc[acc.length - 1],
    o = [];
  let i = 0;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    const t = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1));
    o.push([0, 1, 2].map((j) => S[i][j] + (S[i + 1][j] - S[i][j]) * t));
  }
  return { o, L };
}

function arc(b, tip, bow, side, floor, lift = 0.03) {
  const dx = tip[0] - b[0],
    dy = tip[1] - b[1],
    dz = tip[2] - b[2],
    d = Math.hypot(dx, dz) || 1e-3,
    cx = dx / d,
    cz = dz / d,
    pts = [];
  for (let j = 0; j <= K; j++) {
    const u = j / K,
      w = 4 * u * (1 - u),
      a = d * Math.pow(u, 1.35);
    const p = [b[0] + cx * a - cz * side * u * u, b[1] + dy * u + bow * w, b[2] + cz * a + cx * side * u * u];
    if (floor && j > 1) {
      const g = floor(p[0], p[2]) + lift;
      if (p[1] < g) p[1] = g;
    }
    pts.push(p);
  }
  if (floor)
    for (let s = 0; s < 2; s++)
      for (let j = 1; j < K; j++)
        pts[j][1] = Math.max(pts[j][1] - 0.01, (pts[j - 1][1] + 2 * pts[j][1] + pts[j + 1][1]) / 4);
  return resample(pts);
}

export class Crowns {
  constructor(look) {
    this.L = look;
    this.M = new Out();
    this.n = 0;
    this.tris = 0;
    this.crowns = 0;
    this.calm = [];
  }
  fits(R, form, wk, bad, tol = 0, roll = 0, solid = null) {
    if (!bad && !solid) return true;
    let hits = 0;
    const Lmax = R.L * form.w * wk,
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    for (let i = 2; i <= K; i++) {
      const p = R.o[i],
        q = R.o[i - 1];
      let tx = p[0] - q[0],
        tz = p[2] - q[2];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      if (solid && solid(p[0], p[1], p[2])) return false;
      if (bad && bad(p[0], p[1], p[2]) && ++hits > tol) return false;
      const u = i / K;
      if (u < form.stipe) continue;
      const w = Lmax * outline(form, (u - form.stipe) / (1 - form.stipe)) * 0.9;
      for (const s of [-1, 1]) {
        const x = p[0] + tz * w * s * cr,
          y = p[1] + w * s * sr - w * 0.12,
          z = p[2] - tx * w * s * cr;
        if (solid && solid(x, y, z)) return false;
        if (bad && bad(x, y, z) && ++hits > tol) return false;
      }
    }
    return true;
  }
  crown(at, o = {}) {
    const L = this.L,
      r = rng((o.seed ?? 1) * 977 + 13),
      taxon = o.taxon || 'athyrium',
      form = FORMS[taxon] || FORMS.athyrium,
      [reach0, rise, arch] = HABIT[taxon] || HABIT.athyrium;
    const H = o.h ?? 0.6,
      reach = o.reach ?? H * reach0,
      N = o.n ?? 11,
      wk = o.wk ?? 1,
      specs = [],
      tone = TONE[taxon] || [1, 1, 1];
    const tint = o.tint || [1, 1, 1],
      mean = L.col.map((v, k) => v * tone[k] * tint[k] * (o.tone ?? 1)),
      cv = { vee: r.s(0.05), droop: r.r(0.9, 1.15), hang: r.r(0.22, 0.34) };
    const ph = 0.05 + 0.9 * r(),
      tag = o.cls ?? 256,
      want = o.hue ?? r.r(0.0, 0.6),
      az0 = r() * 6.283,
      cr = Math.min(0.05, H * 0.08);
    const rollOf = (R, roll) =>
      roll ?? (o.face ? faceRoll(R, o.face, o.faceK ?? 0.6, o.rollMax) + r.s(0.12) : r.s(0.22));
    const add = (R, rank, roll) => {
      const v = mix(0.84, 1.1, rank) * (1 + r.s(0.05)),
        hue = r.s(0.04) + (0.5 - rank) * 0.04;
      specs.push({
        pts: R.o,
        L: R.L,
        form,
        rank,
        r: rng((r() * 4294967295) >>> 0),
        col: [mean[0] * v * (1 + hue), mean[1] * v, mean[2] * v * (1 - hue)],
        stem: L.stem.map((x, j) => mix(x, mean[j], 0.35) * 1.15),
        ao: clamp(L.ao * mix(0.84, 1.08, rank) * (o.ao ?? 1), 0.3, 1),
        age: clamp((o.age ?? L.age) + (0.5 - rank) * 0.12, 0.1, 0.75),
        tr: L.tr * (o.tr ?? 1),
        tag,
        ph,
        wmax: L.wmax * clamp(R.L / 0.7, 0.3, 1.4),
        wcls: 5,
        wal: 0.6,
        fl: Math.min(L.fl, 0.45) * 0.6,
        lod: o.lod === 2 && R.L > 1.05 ? 'long' : (o.lod ?? 1),
        pk: o.pk ?? clamp(0.75 + R.L * 0.35, 0.8, 1.1),
        fill: o.fill ?? 1.05,
        dense: o.dense ?? 1.05,
        open: o.open,
        tilt: 0.14,
        wk: wk * r.r(0.95, 1.05),
        roll,
        vee: cv.vee + r.s(0.04) + (rank - 0.5) * 0.1,
        droop: cv.droop * r.r(0.9, 1.1),
        hang: cv.hang,
      });
    };
    const base = (az, rank) => [at[0] + Math.cos(az) * cr, at[1] + cr * (0.6 + rank), at[2] + Math.sin(az) * cr];
    const T = o.tape,
      ask = (f, a, b, c) => (T ? T.ask(T.play ? 0 : f(a, b, c)) : f(a, b, c));
    const keep0 = (R) => !o.keep || o.keep(R.o[K]) || o.keep(R.o[K >> 1]),
      fit0 = (R, ro, bad) => this.fits(R, form, wk, bad, o.tol || 0, ro, o.solid);
    const keep = T ? (R) => ask(keep0, R) : keep0;
    for (const a of o.aims || []) {
      const tip0 = a.tip || a,
        az = Math.atan2(tip0[2] - at[2], tip0[0] - at[0]),
        b = base(az, 0.5),
        len = Math.hypot(tip0[0] - b[0], tip0[1] - b[1], tip0[2] - b[2]);
      for (const s of a.steps || [1, 0.9, 0.8, 0.7, 0.6]) {
        const tip = b.map((v, k) => v + (tip0[k] - v) * s),
          R = arc(b, tip, (a.bow ?? 0.16) * len * s, r.s(0.04) * len, o.floor);
        if (!keep(R)) break;
        const ro = rollOf(R, a.roll);
        if (ask(fit0, R, ro, a.bad || o.bad)) {
          add(R, a.rank ?? 0.6, ro);
          break;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const rank = N > 1 ? i / (N - 1) : 0.5;
      let az = az0 + i * 2.4 + r.s(0.2);
      if (o.dir != null) {
        const sp = o.spread ?? 1.6;
        az = o.dir + (((i * 0.618 + r() * 0.15) % 1) * 2 - 1) * sp;
      }
      const k = r.r(0.88, 1.08),
        side = r.s(0.08) * H;
      let d = reach * mix(1.0, 0.45, Math.pow(rank, 0.9)) * k,
        top = H * rise * mix(o.low ?? 0.4, 0.98, Math.pow(rank, 0.8)) * k;
      const bow = H * arch * mix(1.25, 0.6, rank) * (o.arch ?? 1);
      if (o.dir != null && o.lean) {
        const f = Math.cos(az - o.dir);
        d *= 1 + o.lean * f;
        top *= 1 - o.lean * 0.5 * f;
      }
      let done = false;
      for (let t = 0; t < 7 && !done; t++) {
        const s = t < 3 ? 1 : t < 5 ? 0.8 : 0.62,
          a2 = az + [0, 0.35, -0.35, 0, 0.6, -0.5, 0][t],
          b = base(a2, rank);
        const tip = [b[0] + Math.cos(a2) * d * s, b[1] + top * s * (o.flat ? 0.5 : 1), b[2] + Math.sin(a2) * d * s];
        const R = arc(b, tip, bow * s, side, o.floor);
        if (!keep(R)) break;
        const ro = rollOf(R);
        if (ask(fit0, R, ro, o.bad)) {
          add(R, rank, ro);
          done = true;
        }
      }
    }
    if (specs.length < (o.min ?? Math.min(4, N))) return 0;
    if (o.regrow) return o.regrow(at, specs, taxon, o);
    if (o.gone) return o.guard ? grow(new Out(), specs, o.guard, null) : specs.length;
    const M = this.M,
      n0 = M.n,
      i0 = M.ni;
    M.area = 0;
    M.sum = [0, 0, 0];
    M.aov = 0;
    const spans = o.hue != null ? [] : null,
      kept = grow(M, specs, o.guard, spans, T);
    if (!kept) return 0;
    if (spans)
      for (let i = 0; i < spans.length; i += 2)
        pickTag(M, spans[i], spans[i + 1], want + 0.15 * Math.sin(i * 1.7), o.seen);
    else pickTag(M, n0, M.n, want, o.seen);
    this.crowns++;
    if (o.sway != null && o.sway !== 1) this.calm.push([n0, M.n, o.sway]);
    const gn = [0, 1, 2].map((k) => (mean[k] * M.area) / Math.max(1e-9, M.sum[k])),
      ga = clamp((L.ao * (o.ao ?? 1) * M.area) / Math.max(1e-9, M.aov), 0.8, 1.25);
    for (let i = n0; i < M.n; i++) {
      const q = i * 20;
      M.d[q + 15] = 0.3;
      if (o.rest && M.d[q + 16] < 2) {
        const g = o.rest(M.d[q], M.d[q + 2]) + 0.012;
        if (M.d[q + 1] < g) M.d[q + 1] = g;
      }
      if (M.d[q + 16] < 2) {
        for (let k = 0; k < 3; k++) M.d[q + 8 + k] *= gn[k];
        M.d[q + 11] = Math.min(1, M.d[q + 11] * ga);
      }
    }
    this.n += kept;
    this.tris += (M.ni - i0) / 3;
    return kept;
  }
  build() {
    return this.M.ni ? this.M.build() : null;
  }
}
