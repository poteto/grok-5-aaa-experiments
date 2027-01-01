import { VS, clamp, smooth, mix, rnd, n1, l1, members, cut, refine, shape } from './mesh.js';

function profile(P, A, B, C, a0, a1, step) {
  const n = Math.max(4, Math.ceil((a1 - a0) / step)),
    st = (a1 - a0) / n,
    R = new Float32Array((n + 1) * 4);
  for (let i = 0; i <= n; i++) {
    R[i * 4] = R[i * 4 + 2] = 1e9;
    R[i * 4 + 1] = R[i * 4 + 3] = -1e9;
  }
  const V = P.V,
    T = P.T;
  const put = (i, b, c) => {
    const o = i * 4;
    if (b < R[o]) R[o] = b;
    if (b > R[o + 1]) R[o + 1] = b;
    if (c < R[o + 2]) R[o + 2] = c;
    if (c > R[o + 3]) R[o + 3] = c;
  };
  for (let t = 0; t < T.length; t += 3)
    for (let k = 0; k < 3; k++) {
      let p = T[t + k] * VS,
        q = T[t + ((k + 1) % 3)] * VS;
      if (V[p + A] > V[q + A]) [p, q] = [q, p];
      const x0 = (V[p + A] - a0) / st,
        x1 = (V[q + A] - a0) / st;
      put(clamp(Math.round(x0), 0, n), V[p + B], V[p + C]);
      put(clamp(Math.round(x1), 0, n), V[q + B], V[q + C]);
      if (x1 - x0 < 1e-6) continue;
      for (let i = Math.max(0, Math.ceil(x0)); i <= Math.min(n, Math.floor(x1)); i++) {
        const f = (i - x0) / (x1 - x0);
        put(i, mix(V[p + B], V[q + B], f), mix(V[p + C], V[q + C], f));
      }
    }
  for (let i = 1; i <= n; i++) if (R[i * 4] > 1e8) R.copyWithin(i * 4, i * 4 - 4, i * 4);
  for (let i = n - 1; i >= 0; i--) if (R[i * 4] > 1e8) R.copyWithin(i * 4, i * 4 + 4, i * 4 + 8);
  const S = R.slice();
  for (let i = 0; i <= n; i++)
    for (let k = 0; k < 4; k += 2) {
      let lo = 1e9,
        hi = -1e9;
      for (let j = Math.max(0, i - 2); j <= Math.min(n, i + 2); j++) {
        lo = Math.min(lo, S[j * 4 + k]);
        hi = Math.max(hi, S[j * 4 + k + 1]);
      }
      if (S[i * 4 + k + 1] - S[i * 4 + k] < 0.5 * (hi - lo)) {
        R[i * 4 + k] = lo;
        R[i * 4 + k + 1] = hi;
      }
    }
  return { n, st, R, a0 };
}
const at = (F, a, out) => {
  const u = clamp((a - F.a0) / F.st, 0, F.n - 1e-6),
    i = u | 0,
    f = u - i;
  for (let k = 0; k < 4; k++) out[k] = mix(F.R[i * 4 + k], F.R[i * 4 + 4 + k], f);
  return out;
};

const bite = (x, c, w, skew = 0) => {
  const u = (x - c) / w;
  const v = u < 0 ? -u / (1 - skew) : u / (1 + skew);
  return v >= 1 ? 0 : 1 - v;
};

function bites(x, pitch, w, dens, s) {
  const c = Math.floor(x / pitch);
  let o = 0;
  for (let i = c - 1; i <= c + 1; i++) {
    if (rnd(i, s) > dens) continue;
    o = Math.max(
      o,
      bite(x, (i + 0.2 + 0.6 * rnd(i, s + 1)) * pitch, w * (0.6 + 0.9 * rnd(i, s + 2)), (rnd(i, s + 3) - 0.5) * 1.0) *
        (0.5 + 0.5 * rnd(i, s + 4)),
    );
  }
  return o;
}

function adze(x, y, len, s) {
  const u = x / len + l1(x * 2.5, s) * 1.5 + y * (n1(x * 2, s + 1) - 0.5) * 0.8;
  const i = Math.floor(u),
    f = u - i,
    r = rnd(i, s + 2);
  const dish = clamp(f / 0.3) * (1 - clamp((f - 0.3) / 0.7));
  return dish * (0.4 + 0.6 * r) * clamp(1.2 - 0.8 * Math.abs(y - (rnd(i, s + 3) - 0.5)));
}

function along(a0, a1, step, K, fill) {
  const n = Math.max(2, Math.ceil((a1 - a0) / step)),
    T = new Float32Array((n + 1) * K),
    row = new Float64Array(K),
    inv = n / (a1 - a0);
  for (let i = 0; i <= n; i++) {
    row.fill(0);
    fill(a0 + i / inv, row);
    T.set(row, i * K);
  }
  const out = new Float64Array(K);
  return (a) => {
    const u = clamp((a - a0) * inv, 0, n - 1e-6),
      i = u | 0,
      f = u - i,
      o = i * K;
    for (let k = 0; k < K; k++) out[k] = T[o + k] + (T[o + K + k] - T[o + k]) * f;
    return out;
  };
}
const P3 = [0, 0, 0];

function plank(m, P, kind, ctx, s) {
  const size = [0, 1, 2].map((k) => m.hi[k] - m.lo[k]);
  const A = size[0] > size[2] ? 0 : 2,
    H = A === 0 ? 2 : 0;
  const flat = size[1] < size[H];
  const B = flat ? H : 1,
    C = flat ? 1 : H;
  const a0 = m.lo[A],
    a1 = m.hi[A],
    L = a1 - a0;
  const F = profile(P, A, B, C, a0, a1, 0.1),
    r = [0, 0, 0, 0];
  const side = !flat || kind === 'shelf' ? 1 : (m.lo[B] + m.hi[B]) / 2 > (B === 0 ? 0 : -2.5) ? -1 : 1;
  const both = kind === 'cap',
    seat = kind === 'seat',
    back = kind === 'back',
    wall = back && !ctx.pew;
  const sup = [
    [a0 - 1, a0 + 0.02],
    [a1 - 0.02, a1 + 1],
  ];
  if (flat)
    for (const g of ctx.all) {
      if (
        g === m ||
        g.hi[A] - g.lo[A] > 0.5 ||
        g.lo[1] > m.lo[1] - 0.02 ||
        g.hi[1] < m.lo[1] - 0.03 ||
        g.hi[1] > m.hi[1] + 0.4
      )
        continue;
      if (g.lo[H] > m.hi[H] - 0.01 || g.hi[H] < m.lo[H] + 0.01 || g.hi[A] < a0 || g.lo[A] > a1) continue;
      sup.push([g.lo[A] - 0.03, g.hi[A] + 0.03]);
    }
  if (
    both &&
    ctx.all.some(
      (g) =>
        g !== m &&
        g.hi[A] - g.lo[A] > 0.5 &&
        Math.abs(g.hi[1] - m.lo[1]) < 0.03 &&
        g.lo[H] < m.hi[H] &&
        g.hi[H] > m.lo[H] &&
        g.lo[A] < a1 &&
        g.hi[A] > a0,
    )
  )
    sup.push([a0, a1]);
  sup.sort((x, y) => x[0] - y[0]);
  const spans = [];
  let edgeAt = sup[0][1];
  for (let i = 1; i < sup.length; i++) {
    const l = edgeAt,
      h = sup[i][0];
    edgeAt = Math.max(edgeAt, sup[i][1]);
    if (h - l > 0.3) spans.push([l, h, (0.0015 + 0.001 * rnd(i, s + 7)) * Math.min(1, (h - l) / 1.1)]);
  }
  const on = flat
    ? ctx.props.filter(
        (g) =>
          g.lo[1] > m.lo[1] &&
          g.lo[1] < m.hi[1] + 0.03 &&
          g.hi[1] > m.hi[1] &&
          g.lo[0] < m.hi[0] &&
          g.hi[0] > m.lo[0] &&
          g.lo[2] < m.hi[2] &&
          g.hi[2] > m.lo[2],
      )
    : [];
  const free = (a) => {
    let k = 1;
    for (const g of on) k = Math.min(k, smooth(0.02, 0.15, Math.max(g.lo[A] - a, a - g.hi[A])));
    return k;
  };
  const beside = flat
    ? []
    : ctx.props.filter((g) => [0, 1, 2].every((k) => g.lo[k] < m.hi[k] + 0.05 && g.hi[k] > m.lo[k] - 0.05));
  const bow = !back || wall || m.lo[2] > 2 ? 0 : (rnd(3, s) < 0.5 ? -1 : 1) * (0.0015 + 0.0012 * rnd(5, s));
  const across = (v) => (seat ? 1.1 - 0.5 * v : both ? 1.2 - 1.1 * v : 1.2 - 1.0 * v);
  const bend = (a) => {
    for (const [l, h, d] of spans)
      if (a >= l && a <= h) return (0.5 - 0.5 * Math.cos((2 * Math.PI * (a - l)) / (h - l))) * d;
    return 0;
  };
  const sagAt = (a, v) => bend(a) * across(v);
  const worn = seat || (back && !wall);
  const lean = ctx.pew ? -1 : 1;
  const chips = [];
  for (let x = a0 + 0.2 + 0.4 * rnd(0, s + 60), i = 0; x < a1 - 0.2; i++) {
    chips.push([x, 0.02 + 0.015 * rnd(i, s + 61), (rnd(i, s + 62) < 0.5 ? -1 : 1) * 0.4, 0.6 + 0.4 * rnd(i, s + 63)]);
    x += 0.5 + 0.7 * rnd(i, s + 64);
  }
  const chip = (a) => {
    let o = 0;
    for (const [c, w, sk, k] of chips) o = Math.max(o, bite(a, c, w, sk) * k);
    return o;
  };
  const T = along(a0, a1, 0.004, 8, (a, o) => {
    const ends = smooth(0, 0.15, Math.min(a - a0, a1 - a)),
      fr = free(a);
    o[1] = wall ? 0 : chip(a) * ends * fr * (worn ? 1 : 0.6);
    o[3] = (0.4 + 0.6 * ends) * (0.3 + 0.7 * fr);
    o[5] = flat ? bend(a) : Math.sin(Math.PI * clamp((a - a0) / L));
    for (const g of beside) o[5] *= smooth(0.12, 0.45, Math.max(g.lo[A] - a, a - g.hi[A]));
  });
  const hang = kind === 'shelf' ? ctx.hangOn(m, A, H) : null;
  const field = (x, y, z, o) => {
    P3[0] = x;
    P3[1] = y;
    P3[2] = z;
    const a = P3[A];
    at(F, a, r);
    const q = T(a);
    const w = Math.max(r[1] - r[0], 0.02),
      t = clamp(r[3] - r[2], 0.01, 0.1);
    const c = clamp((P3[C] - r[2]) / t) * 2 - 1;
    const d = side > 0 ? r[1] - P3[B] : P3[B] - r[0];
    const reach = Math.min(0.05, w * 0.4),
      k = 1 - clamp(d / reach),
      v = clamp(d / w);
    const face = flat ? c : c * lean;
    const knock = -side * q[1] * 0.003 * (0.7 + 0.3 * face) * k;
    let db = knock,
      cav = q[1] * k * 0.15;
    const rad = Math.max(0.004, Math.min(worn ? 0.014 : 0.01, w * 0.2) * q[3]);
    const e = 1 - clamp(d / rad),
      e2 = 1 - clamp(d / (rad * 0.6));
    const roll = face > 0 ? -face * e * (0.4 + 0.6 * e) * t * (worn ? 0.2 : 0.14) : -face * e2 * e2 * t * 0.1;
    let dc = flat ? roll : roll * lean;
    o[7 + C] = dc * (worn ? 0.3 : 1);
    o[4 + B] = knock;
    if (seat) {
      dc -= q[5] * across(v);
      cav += 0.5 * smooth(0.7, 1, v) * clamp(c);
    } else if (back) dc += bow * q[5] * lean1(v);
    else dc -= q[5] * across(v);
    if (hang) db += hang(a);
    if (flat) cav += 0.6 * (1 - smooth(-0.7, 0.6, c)) * (1 - smooth(0.015, 0.035, Math.min(d, w - d)));
    o[B] = db;
    o[C] = dc;
    o[3] = cav;
  };
  const bowAt = (a0x, y) => {
    const a = clamp(a0x, a0, a1);
    at(F, a, r);
    const w = Math.max(r[1] - r[0], 0.02);
    return bow * T(a)[5] * lean1(clamp((r[1] - y) / w));
  };
  const o9 = new Float64Array(10);
  for (const g of on) {
    const c = [0, 1, 2].map((k) => (g.lo[k] + g.hi[k]) / 2);
    at(F, c[A], r);
    const vAt = (b) => clamp((side > 0 ? r[1] - b : b - r[0]) / Math.max(r[1] - r[0], 0.02));
    const top = r[3];
    g.tilt = [0, 0, 0];
    g.c = c;
    g.tilt[A] = (sagAt(c[A] + 0.05, vAt(c[B])) - sagAt(c[A] - 0.05, vAt(c[B]))) / 0.1;
    g.tilt[B] = (sagAt(c[A], vAt(c[B] + 0.05)) - sagAt(c[A], vAt(c[B] - 0.05))) / 0.1;
    let drop = 1e9;
    const q3 = [0, top, 0];
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++) {
        q3[A] = clamp(mix(g.lo[A], g.hi[A], i / 8), a0, a1);
        at(F, q3[A], r);
        q3[B] = clamp(mix(g.lo[B], g.hi[B], j / 8), r[0], r[1]);
        q3[1] = r[3];
        o9.fill(0);
        field(q3[0], q3[1], q3[2], o9);
        drop = Math.min(drop, -o9[1] - g.tilt[0] * (q3[0] - c[0]) - g.tilt[2] * (q3[2] - c[2]));
      }
    g.drop = drop;
    g.shift = [0, 0, 0];
    if (hang)
      for (let i = 0; i <= 8; i++) {
        const d = hang(mix(g.lo[A], g.hi[A], i / 8));
        if (i === 0 || d > g.shift[H]) g.shift[H] = d;
      }
  }
  const edge = side > 0 ? m.hi[B] : m.lo[B];
  const measure = (q) => (V, i, j) => {
    const bi = V[i + B],
      bj = V[j + B];
    const near = !wall && Math.min(Math.abs(bi - edge), Math.abs(bj - edge)) < 0.03;
    const f = near ? (worn ? 1 : 1.6) : 1;
    const da = (V[i + A] - V[j + A]) / (near ? 0.018 * f * q : 0.14 * q),
      db = (bi - bj) / (near ? 0.01 * f * q : 0.08 * q),
      dc = (V[i + C] - V[j + C]) / ((near ? 0.02 * f : 0.05) * q);
    return Math.sqrt(da * da + db * db + dc * dc);
  };
  return { field, measure, bowAt, A, H };
}

const lean1 = (v) => 1.1 * (1 - smooth(0.52, 0.76, v));

function upright(m, P, s) {
  const size = [0, 1, 2].map((k) => m.hi[k] - m.lo[k]);
  const B = size[0] > size[2] ? 0 : 2,
    C = B === 0 ? 2 : 0;
  const a0 = m.lo[1],
    a1 = m.hi[1],
    L = a1 - a0;
  const F = profile(P, 1, B, C, a0, a1, 0.02),
    r = [0, 0, 0, 0];
  const G = profile(P, B, 1, C, m.lo[B], m.hi[B], 0.02),
    g = [0, 0, 0, 0];
  const front = B === 2 ? -1 : m.lo[0] > 0 ? -1 : 1;
  const lean = B === 2 ? (m.lo[0] > 0 ? -1 : 1) : 1,
    n1y = a1 - 0.12 - 0.15 * rnd(1, s),
    n2y = a0 + L * (0.18 + 0.12 * rnd(2, s)),
    R = 0.012;
  const field = (x, y, z, o) => {
    P3[0] = x;
    P3[1] = y;
    P3[2] = z;
    at(F, y, r);
    at(G, P3[B], g);
    const w = Math.max(r[1] - r[0], 0.03),
      t = Math.max(r[3] - r[2], 0.01);
    const c = clamp((P3[C] - r[2]) / t) * 2 - 1;
    const d = front > 0 ? r[1] - P3[B] : P3[B] - r[0],
      d2 = w - d,
      dt = g[1] - y;
    const nb = Math.max(bite(y, n1y, 0.025, 0.4), bite(y, n2y, 0.02, -0.4) * 0.7) * (0.7 + 0.3 * c * lean);
    const k = 1 - clamp(d / Math.min(0.04, w * 0.4));
    const cf = clamp(1 - d / R) * clamp(1 - dt / R),
      cb = B === 2 ? 0 : clamp(1 - d2 / R) * clamp(1 - dt / R);
    const db = -front * (nb * 0.003 * k + cf * R * 0.25) + front * cb * R * 0.25;
    const da = -(cf + cb) * R * 0.25;
    const e = 1 - clamp(Math.min(d, d2, dt) / 0.012);
    o[1] = da;
    o[B] = db;
    o[C] = o[7 + C] = -c * e * e * t * 0.15;
    o[3] = nb * k * 0.15;
    o[5] = da;
    o[4 + B] = db;
  };
  const measure = (q) => (V, i, j) => {
    const near =
      Math.max(V[i + 1], V[j + 1]) > a1 - 0.03 ||
      Math.min(V[i + B], V[j + B]) < m.lo[B] + 0.025 ||
      Math.max(V[i + B], V[j + B]) > m.hi[B] - 0.025;
    const sp = (near ? 0.012 : 0.12) * q,
      da = (V[i + 1] - V[j + 1]) / sp,
      db = (V[i + B] - V[j + B]) / sp,
      dc = (V[i + C] - V[j + C]) / (0.03 * q);
    return Math.sqrt(da * da + db * db + dc * dc);
  };
  return { field, measure };
}

function underFor(m, boards, own) {
  const over = boards.filter(
    (b) =>
      b !== m &&
      b.lo[1] > m.lo[1] + 0.03 &&
      b.lo[1] < m.hi[1] + 0.4 &&
      [0, 2].every((k) => b.lo[k] < m.hi[k] + 0.08 && b.hi[k] > m.lo[k] - 0.08),
  );
  const out = (v, lo, hi) => Math.max(lo - v, v - hi, 0);
  return (x, y, z, nx, ny, nz) => {
    let occ = 0.6 * smooth(0.2, 0.9, -ny);
    const th = m.hi[1] - m.lo[1];
    if (own && th < 0.1 && ny < 0.6) occ += 0.5 * (1 - smooth(0.15, 0.7, (y - m.lo[1]) / th));
    let cast = 0;
    for (const b of over) {
      const dy = b.lo[1] - y;
      if (dy < -0.02 || dy > 0.42) continue;
      const px = x + nx * 0.04,
        pz = z + nz * 0.04,
        side = Math.hypot(out(px, b.lo[0], b.hi[0]), out(pz, b.lo[2], b.hi[2]));
      const cover = 1 - smooth(0, 0.03 + Math.max(dy, 0) * 0.2, side);
      cast = Math.max(cast, cover * (1 - smooth(0.05, 0.42, dy)) * (ny > 0.5 ? 0.8 : 1));
    }
    return occ + cast * 0.85 - 0.14;
  };
}
const plain = {
  field: () => {},
  measure: (q) => (V, i, j) => Math.hypot(V[i] - V[j], V[i + 1] - V[j + 1], V[i + 2] - V[j + 2]) / (0.16 * q),
};

const BEARINGS = [
  [0, 0.78, 0.014],
  [0.78, 1.58, 0.008],
  [1.58, 2.65, 0.012],
  [2.65, 3.68, 0.01],
];
const beamSag = (x) => {
  const ax = Math.abs(x);
  for (const [a, b, d] of BEARINGS)
    if (ax <= b) {
      const l = a ? a + 0.16 : -0.62,
        h = b - 0.16;
      return 0.25 * d * (0.5 - 0.5 * Math.cos(2 * Math.PI * clamp((ax - l) / (h - l))));
    }
  return 0;
};
function timber(m, P, s, struts = []) {
  const beam = m.hi[0] - m.lo[0] > 3,
    A = beam ? 0 : 1,
    B = beam ? 1 : 0,
    C = 2;
  const a0 = m.lo[A],
    a1 = m.hi[A];
  const F = profile(P, A, B, C, a0, a1, beam ? 0.25 : 0.15),
    r = [0, 0, 0, 0];
  const post = !beam && a0 < 0.5;
  const amp = beam ? [1.1, 0.4, 0.2, 0] : post ? [1, 1, 1, 1] : [0.7, 0.7, 0.3, 0.1];
  const len = beam ? 0.32 : 0.2,
    NA = 5;
  const K = 4 * NA + 11;
  const T = along(a0, a1, 0.006, K, (a, o) => {
    for (let f = 0; f < 4; f++) {
      if (!amp[f]) continue;
      const run = 0.6 + 0.4 * smooth(0.25, 0.7, n1(a * 1.8, s + 60 + f)),
        broad = 0.002 * (l1(a * 1.8, s + 400 + f) - 0.2);
      for (let i = 0; i < NA; i++) {
        const y = (i / (NA - 1)) * 2 - 1;
        o[f * NA + i] =
          (broad + 0.003 * (1 - 0.6 * y * y) * adze(a, y, f < 2 ? len : len * 1.1, s + 70 + f * 9) * run) * amp[f];
      }
    }
    for (let c = 0; c < 4; c++) {
      const knock = bites(a, beam ? 0.7 : 0.5, 0.04, 0.4, s + 110 + c * 7) * 0.004;
      o[20 + c] = (0.003 + 0.001 * l1(a * 2.2, s + 100 + c) + knock) * (post ? 1 : beam && c & 1 ? 0.5 : 0.8);
      o[24 + c] = knock * 3;
    }
    let ends = smooth(0, beam ? 0.3 : 0.1, Math.min(a - a0, a1 - a));
    if (beam) {
      ends *= smooth(0.08, 0.2, Math.abs(Math.abs(a) - 0.78));
    }
    o[30] = ends;
  });
  const depth = (q, f, y) => {
    const u = clamp((y + 1) * 0.5) * (NA - 1 - 1e-6),
      i = u | 0;
    return mix(q[f * NA + i], q[f * NA + i + 1], u - i);
  };
  const field = (x, y, z, o) => {
    P3[0] = x;
    P3[1] = y;
    P3[2] = z;
    const a = P3[A];
    at(F, a, r);
    const q = T(a);
    const hb = Math.max((r[1] - r[0]) / 2, 0.02),
      hc = Math.max((r[3] - r[2]) / 2, 0.02);
    const u = (P3[B] - (r[0] + r[1]) / 2) / hb,
      v = (P3[C] - (r[2] + r[3]) / 2) / hc;
    const su = u < 0 ? -1 : 1,
      sv = v < 0 ? -1 : 1;
    let db = -su * depth(q, u < 0 ? 0 : 1, v) * clamp(Math.abs(u)),
      dc = -sv * depth(q, v < 0 ? 2 : 3, u) * clamp(Math.abs(v));
    const ci = (u > 0 ? 1 : 0) + (v > 0 ? 2 : 0),
      corner = clamp((Math.abs(u) + Math.abs(v) - 1.35) / 0.65),
      ck = q[20 + ci] * corner;
    db -= su * ck * 0.8;
    dc -= sv * ck * (post ? 0.8 : 0.4);
    let hew = q[30];
    if (beam && u > 0)
      for (const g of struts) hew = Math.min(hew, q[30] * smooth(0.06, 0.2, Math.max(g.lo[0] - x, x - g.hi[0])));
    const lb = beam ? -beamSag(x) : q[28] * q[30];
    o[B] = db * hew + lb;
    o[C] = dc * hew + q[29] * q[30];
    o[7 + B] = lb;
    o[7 + C] = q[29] * q[30];
    o[3] = q[24 + ci] * corner * 10 * hew;
  };
  const measure = (q) => {
    const sa = (beam ? 0.05 : 0.02) * q,
      sb = (beam ? 0.025 : 0.012) * q;
    return (V, i, j) => {
      if (beam && V[i + 2] > -0.15 && V[j + 2] > -0.15 && V[i + 1] > 1.95 && V[j + 1] > 1.95) return 0;
      const da = (V[i + A] - V[j + A]) / sa,
        db = (V[i + B] - V[j + B]) / sb,
        dc = (V[i + C] - V[j + C]) / sb;
      return Math.sqrt(da * da + db * db + dc * dc);
    };
  };
  return { field, measure };
}

export function sculpt(V, I, key, base, props) {
  const { list, W } = members(V, I),
    taken = new Uint8Array(I.length / 3),
    chunks = [];
  const isTimber = /^paint:beam_paint/.test(key),
    isPew = /pews/.test(key);
  const dims = (m) => [0, 1, 2].map((k) => m.hi[k] - m.lo[k]);
  const ctx = { props, pew: isPew, all: list };
  const boards = isTimber
    ? []
    : list.filter((m) => {
        const d = dims(m);
        return m.lo[1] > 0.1 && d[1] < 0.1 && Math.max(d[0], d[2]) > 0.6 && Math.min(d[0], d[2]) > 0.08;
      });
  const kindOf = (m) => {
    const d = dims(m),
      L = Math.max(d[0], d[2]),
      c = [0, 1, 2].map((k) => (m.lo[k] + m.hi[k]) / 2);
    if (V[I[m.tris[0]] * VS + 16] < 0) return null;
    let kind = null;
    if (isTimber) kind = 'timber';
    else if (L > 0.6 && d[1] < 0.6 && Math.min(d[0], d[1], d[2]) < 0.1 && c[1] >= 0.3) {
      if (isPew) kind = d[1] > 0.3 ? 'back' : d[1] > Math.min(d[0], d[2]) ? 'plain' : c[1] < 0.55 ? 'seat' : 'shelf';
      else kind = d[1] > 0.12 ? 'back' : c[1] < 0.6 ? 'seat' : 'cap';
    } else if (d[1] > 0.6 && L > 0.12 && Math.min(d[0], d[2]) < 0.1) kind = 'end';
    else if (c[1] < 0.9 && Math.max(L, d[1]) > 0.1) kind = 'plain';
    return kind;
  };
  const seedOf = (m, idx) => 1000 + idx * 977 + ((m.lo[0] + m.hi[0]) / 2 > 0 ? 17 : 0) + (isPew ? 0 : 50000);
  const backs = [];
  ctx.hangOn = (m, A, H) => {
    const b = backs.find(
      ({ m: g, S }) =>
        S.A === A &&
        g.lo[A] < (m.lo[A] + m.hi[A]) / 2 &&
        g.hi[A] > (m.lo[A] + m.hi[A]) / 2 &&
        Math.abs(g.hi[H] - m.lo[H]) < 0.04 &&
        m.lo[A] > g.lo[A] - 0.1 &&
        m.hi[A] < g.hi[A] + 0.1 &&
        m.lo[1] > g.lo[1] + 0.15 &&
        m.lo[1] < g.hi[1],
    );
    if (!b) return null;
    const y = (m.lo[1] + m.hi[1]) / 2;
    return (a) => b.S.bowAt(a, y);
  };
  if (isPew)
    list.forEach((m, idx) => {
      if (kindOf(m) === 'back') {
        const P0 = cut(V, I, W, m.tris, base);
        backs.push({ m, P0, S: plank(m, P0, 'back', ctx, seedOf(m, idx)) });
      }
    });
  list.forEach((m, idx) => {
    const d = dims(m),
      c = [0, 1, 2].map((k) => (m.lo[k] + m.hi[k]) / 2),
      s = seedOf(m, idx),
      kind = kindOf(m);
    const far = isPew
      ? c[2] > 2.0
        ? 4
        : (c[2] > 1.0 ? 2.2 : c[2] > 0 ? 1.4 : 1.1) * (c[0] < 0 ? 1.4 : 1)
      : isTimber
        ? c[1] > 2.3
          ? 2.5
          : 1
        : c[0] < 0
          ? 2.2
          : 1.2;
    if (!kind) return;
    const made = backs.find((b) => b.m === m),
      P0 = made ? made.P0 : cut(V, I, W, m.tris, base);
    let S = made
      ? made.S
      : kind === 'timber'
        ? timber(
            m,
            P0,
            s,
            list.filter((g) => g.lo[1] > 1.5),
          )
        : kind === 'end'
          ? upright(m, P0, s)
          : kind === 'plain'
            ? plain
            : plank(m, P0, kind, ctx, s);
    if (kind === 'plain' && isPew && m.lo[1] > 0.5 && d[0] < 0.1) {
      const hang = ctx.hangOn(m, 0, 2);
      if (hang) {
        const k = hang(c[0]);
        S = {
          ...plain,
          field: (x, y, z, o) => {
            o[2] = k;
          },
        };
      }
    }
    const levels = [
      shape(
        refine(P0, S.measure(far)),
        S.field,
        isTimber ? 1.5 : 1.8,
        0.006,
        isTimber ? null : underFor(m, boards, kind === 'plain'),
      ),
    ];
    for (const t of m.tris) taken[t / 3] = 1;
    chunks.push({ kind, c, rad: Math.hypot(...d) / 2, levels, was: m.tris.length, lo: m.lo, hi: m.hi });
  });
  return { chunks, taken };
}

export function propsOf(list) {
  const out = [];
  for (const { V, I } of list)
    for (const m of members(V, I).list)
      if (
        m.lo[1] > 0.3 &&
        m.hi[1] < 1.1 &&
        Math.abs(m.hi[2]) < 4.46 &&
        Math.abs(m.lo[2]) < 4.46 &&
        Math.abs(m.lo[0]) < 3.65 &&
        Math.abs(m.hi[0]) < 3.65
      )
        out.push({ lo: m.lo, hi: m.hi });
  const merged = [];
  out.sort((p, q) => p.lo[1] - q.lo[1]);
  for (const b of out) {
    const hit = merged.find(
      (g) =>
        [0, 1, 2].every((k) => b.lo[k] < g.hi[k] + 0.01 && b.hi[k] > g.lo[k] - 0.01) &&
        [0, 2].every((k) => Math.max(b.hi[k], g.hi[k]) - Math.min(b.lo[k], g.lo[k]) < 0.45),
    );
    if (hit)
      for (let k = 0; k < 3; k++) {
        hit.lo[k] = Math.min(hit.lo[k], b.lo[k]);
        hit.hi[k] = Math.max(hit.hi[k], b.hi[k]);
      }
    else merged.push({ lo: [...b.lo], hi: [...b.hi] });
  }
  return merged;
}

export function ride(V, I, base, props) {
  const { list, W } = members(V, I),
    taken = new Uint8Array(I.length / 3),
    chunks = [];
  for (const g of props) {
    if (g.drop === undefined) continue;
    const tris = [];
    for (const m of list)
      if ([0, 1, 2].every((k) => m.lo[k] >= g.lo[k] - 1e-4 && m.hi[k] <= g.hi[k] + 1e-4))
        for (const t of m.tris) tris.push(t);
    if (!tris.length) continue;
    const P = cut(V, I, W, tris, base);
    for (let i = 0; i < P.n; i++) {
      const v = i * VS,
        d = g.drop + g.tilt[0] * (P.V[v] - g.c[0]) + g.tilt[2] * (P.V[v + 2] - g.c[2]);
      P.V[v + 1] -= d;
      P.D[i * 3 + 1] = -d;
      for (const k of [0, 2]) {
        P.V[v + k] += g.shift[k];
        P.D[i * 3 + k] = g.shift[k];
      }
    }
    for (const t of tris) taken[t / 3] = 1;
    chunks.push({
      kind: 'prop',
      c: [0, 1, 2].map((k) => (g.lo[k] + g.hi[k]) / 2),
      rad: 0.5,
      levels: [P],
      was: tris.length / 3,
      lo: g.lo,
      hi: g.hi,
    });
  }
  return { chunks, taken };
}
