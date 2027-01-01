const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const SITES = 12;
export const FREQ = 36;

function hsh(x, y, z) {
  let h = (Math.imul(x + 4096, 73856093) ^ Math.imul(y + 4096, 19349663) ^ Math.imul(z + 4096, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h & 0xffff) / 65535;
}
function vn(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let a = x - i,
    b = y - j,
    c = z - k;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  c = c * c * (3 - 2 * c);
  const l = (p, q, t) => p + (q - p) * t;
  return l(
    l(l(hsh(i, j, k), hsh(i + 1, j, k), a), l(hsh(i, j + 1, k), hsh(i + 1, j + 1, k), a), b),
    l(l(hsh(i, j, k + 1), hsh(i + 1, j, k + 1), a), l(hsh(i, j + 1, k + 1), hsh(i + 1, j + 1, k + 1), a), b),
    c,
  );
}

export function field(p, o, sc, leg) {
  const f = (FREQ / sc) * (leg ? 1.6 : 1);
  const x = p[0] * (leg ? 1.15 : 0.8) * f + o[0],
    y = p[1] * (leg ? 0.7 : 1.0) * f + o[1],
    z = p[2] * (leg ? 1.15 : 1.0) * f + o[2];
  const wx = vn(x * 0.8 + 17.3, y * 0.8 + 5.1, z * 0.8 + 9.7) - 0.5,
    wy = vn(x * 0.8 + 3.9, y * 0.8 + 41.2, z * 0.8 + 23.5) - 0.5;
  const qx = x + 1.5 * wx,
    qy = y + 1.5 * wy,
    qz = z + 1.5 * (wx - wy) * 0.7;
  const a = vn(qx, qy, qz);
  const b = vn((0.8 * qx - 0.6 * qz) * 2.3 + 11, (qy + 0.3 * qx) * 2.3 + 7, (0.6 * qx + 0.8 * qz) * 2.3 + 3);
  const c = vn((0.6 * qx + 0.8 * qy) * 5.3 + 29, (qy - 0.8 * qx) * 5.3 + 13, qz * 5.3 + 19);
  return 0.5 * a + 0.32 * b + 0.18 * c;
}

function hashU(x) {
  let v = x >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  v = Math.imul(v, 0x7feb352d) >>> 0;
  v = (v ^ (v >>> 15)) >>> 0;
  v = Math.imul(v, 0x846ca68b) >>> 0;
  return (v ^ (v >>> 16)) >>> 0;
}
function crumb(x, y, z) {
  const bx = Math.floor(x - 0.5),
    by = Math.floor(y - 0.5),
    bz = Math.floor(z - 0.5);
  let best = 9,
    rr = 0;
  for (let i = 0; i < 8; i++) {
    const cx = bx + (i & 1),
      cy = by + ((i >> 1) & 1),
      cz = bz + (i >> 2);
    const h = hashU(
      (Math.imul(cx + 4096, 73856093) ^ Math.imul(cy + 4096, 19349663) ^ Math.imul(cz + 4096, 83492791)) >>> 0,
    );
    const r0 = (h & 255) / 255,
      r1 = ((h >>> 8) & 255) / 255,
      r2 = ((h >>> 16) & 255) / 255,
      r3 = (h >>> 24) / 255;
    const dx = x - (cx + 0.5 + (r0 - 0.5) * 0.8),
      dy = y - (cy + 0.5 + (r1 - 0.5) * 0.8),
      dz = z - (cz + 0.5 + (r2 - 0.5) * 0.8);
    let ax = r1 - 0.5,
      ay = r2 - 0.5,
      az = r0 - 0.47;
    const al = Math.hypot(ax, ay, az),
      dn = (dx * ax + dy * ay + dz * az) / al;
    const e = (1.35 * (dx * dx + dy * dy + dz * dz) - 0.85 * dn * dn) / (0.5 + r3);
    if (e < best) {
      best = e;
      rr = (r3 * 13.7 + r0 * 3.1) % 1;
    }
  }
  return [Math.sqrt(best), rr];
}

const sig = (x) => 1 / (1 + Math.exp(-cl(x, -12, 12)));
export const CUT = 2.6;
export function grainR(x, r, R) {
  const thr = (r - 0.5) * R.core;
  const g = cl((x - thr) * 1.6);
  const q = (r * 7.31) % 1;
  return R.gran * (0.7 + 0.55 * q + R.merge * q * q * q * q) * Math.sqrt(g);
}

export function grainA(rad, e, r, R, h) {
  if (rad <= 0) return 0;
  const o = 0.8 + 0.2 * ((r * 3.17) % 1);
  return o * sig(R.sg * (rad - e + 0.07 * R.hair * h));
}
export function resp(x, R, g) {
  if (x < -CUT) return 0;
  const xx = x + R.rag * g[2];
  const rad = grainR(xx, g[1], R);
  const grain = grainA(rad, g[0], g[1], R, g[3]);
  const dust = R.sk * sig(1.6 * (xx + 0.3 + 0.3 * R.hair * g[3]));
  return R.cap * cl((x + CUT) * 1.6) * (grain * (R.fill + (1 - R.fill) * 0.5) + (1 - grain) * dust);
}
let GS = null;
function grainSamples() {
  if (GS) return GS;
  let r = 4242;
  const rnd = () => {
    r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
    return r / 4294967296;
  };
  const gs = () => {
    const v = cl(rnd(), 0.004, 0.996);
    return Math.log(v / (1 - v)) / 1.702;
  };
  GS = [];
  for (let i = 0; i < 512; i++) {
    const [e, c] = crumb(rnd() * 40, rnd() * 40, rnd() * 40);
    GS.push([e, c, gs(), gs()]);
  }
  return GS;
}

export function tableOn(zs, R, out, at, N = 64) {
  const G = grainSamples(),
    n = Math.min(zs.length, 240),
    step = zs.length / n;
  const Z = new Float32Array(n),
    S = [];
  const zk = R.zk ?? 1;
  for (let i = 0; i < n; i++) {
    Z[i] = zk * zs[Math.floor(i * step)];
    S.push(G[(i * 37) % 512]);
  }
  const mean = (th) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += resp(Z[i] - th, R, S[i]);
    return s / n;
  };
  const top = mean(-8);
  let hi = 8;
  for (let k = 0; k < N; k++) {
    const m = Math.min(top * 0.97, Math.max(0.0005, (k / (N - 1)) ** 2 * 0.9));
    let lo = -8,
      h = hi;
    for (let i = 0; i < 14; i++) {
      const md = (lo + h) / 2;
      if (mean(md) > m) lo = md;
      else h = md;
    }
    out[at + k] = (lo + h) / 2;
    hi = Math.min(8, out[at + k] + 0.3);
  }
}

export function muzzle(u, ny, k) {
  const front = 1 - ss(0.5, 2.0, u);
  const up = 0.5 + 0.5 * ss(-0.7, 0.5, ny);
  const w = (0.55 + 2.0 * front) * up;
  return Math.max(0.05, 1 + (w - 1) * k);
}

export const PATCH_WGSL = /* wgsl */ `
fn ctH(c: vec3i) -> f32 {
  let q = vec3u(c + vec3i(4096));
  var h = (q.x * 73856093u) ^ (q.y * 19349663u) ^ (q.z * 83492791u);
  h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x846ca68bu; h ^= h >> 16u;
  return f32(h & 0xffffu) / 65535.0;
}
fn ctV(x: vec3f) -> f32 {
  let fl = floor(x); let i = vec3i(fl); let f = x - fl; let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ctH(i), ctH(i + vec3i(1, 0, 0)), w.x), mix(ctH(i + vec3i(0, 1, 0)), ctH(i + vec3i(1, 1, 0)), w.x), w.y),
             mix(mix(ctH(i + vec3i(0, 0, 1)), ctH(i + vec3i(1, 0, 1)), w.x), mix(ctH(i + vec3i(0, 1, 1)), ctH(i + vec3i(1, 1, 1)), w.x), w.y), w.z);
}
fn ctWarp(p: vec3f, o: vec3f, sc: f32, leg: bool) -> vec3f {
  let f = ${FREQ}.0 / sc * select(1.0, 1.6, leg);
  let x = p * select(vec3f(0.8, 1.0, 1.0), vec3f(1.15, 0.7, 1.15), leg) * f + o;
  let wx = ctV(x * 0.8 + vec3f(17.3, 5.1, 9.7)) - 0.5; let wy = ctV(x * 0.8 + vec3f(3.9, 41.2, 23.5)) - 0.5;
  return x + 1.5 * vec3f(wx, wy, (wx - wy) * 0.7);
}
fn ctBroad(q: vec3f) -> f32 {
  let b = ctV(vec3f((0.8 * q.x - 0.6 * q.z) * 2.3 + 11.0, (q.y + 0.3 * q.x) * 2.3 + 7.0, (0.6 * q.x + 0.8 * q.z) * 2.3 + 3.0));
  return 0.5 * ctV(q) + 0.32 * b;
}
fn ctFine(q: vec3f) -> f32 { return 0.18 * ctV(vec3f((0.6 * q.x + 0.8 * q.y) * 5.3 + 29.0, (q.y - 0.8 * q.x) * 5.3 + 13.0, q.z * 5.3 + 19.0)); }
// Crumbs of snow: one rounded crumb per cell, of uneven size. Offset from its centre, distance scaled by its size, and a random value.
struct CtC { d: vec3f, e: f32, r: f32, s: f32 };
fn ctCrumb(q: vec3f) -> CtC {
  let b = floor(q - 0.5); let bi = vec3i(b);
  var best = 9.0; var rr = 0.0; var bd = vec3f(0.0); var bs = 1.0;
  for (var i = 0u; i < 8u; i++) {
    let o = vec3i(i32(i & 1u), i32((i >> 1u) & 1u), i32(i >> 2u));
    let c = vec3u(bi + o + vec3i(4096));
    let h = hashU((c.x * 73856093u) ^ (c.y * 19349663u) ^ (c.z * 83492791u));
    let r = vec4f(vec4u(h, h >> 8u, h >> 16u, h >> 24u) & vec4u(255u)) / 255.0;
    let d = q - (b + vec3f(o) + 0.5 + (r.xyz - 0.5) * 0.8);
    let ax = normalize(r.yzx - vec3f(0.5, 0.5, 0.47)); let dn = dot(d, ax);
    let e = (1.35 * dot(d, d) - 0.85 * dn * dn) / (0.5 + r.w);
    if (e < best) { best = e; rr = fract(r.w * 13.7 + r.x * 3.1); bd = d; bs = 0.5 + r.w; }
  }
  return CtC(bd, sqrt(best), rr, sqrt(bs));
}
fn ctGrainR(x: f32, r: f32, rmax: f32, spread: f32, big: f32) -> f32 {
  let g = saturate((x - (r - 0.5) * spread) * 1.6);
  let q = fract(r * 7.31); let q2 = q * q;
  return rmax * (0.7 + 0.55 * q + big * q2 * q2) * sqrt(g);
}
`;

export function makePatches(tufts, B, ref, eye, flow, R) {
  const n = tufts.length;
  const region = new Uint8Array(n);
  let nx = -1e9;
  for (const q of tufts) if (/^(head|jaw)/.test(q.bone)) nx = Math.max(nx, q.root[0]);
  let ny = 0,
    c = 0;
  for (const q of tufts)
    if (/^(head|jaw)/.test(q.bone) && q.root[0] > nx - 0.02) {
      ny += q.root[1];
      c++;
    }
  const nose = [nx, c ? ny / c : 0.34, 0];
  const E = eye || [nx - 0.062, nose[1] + 0.035, 0.024];
  const span = cl(nx - E[0], 0.03, 0.12);
  tufts.forEach((q, i) => {
    const g = B.NB.grp[i];
    region[i] = g < 0 ? 0 : /^(head|jaw)/.test(q.bone) ? 1 : g >= 1 && g <= 4 ? 3 : 2;
  });
  const head = [],
    rest = [];
  for (let i = 0; i < n; i++)
    if (region[i] === 1) head.push(i);
    else if (region[i] > 1 && ref[i] > 0.01) rest.push(i);
  const U = Float32Array.from(tufts, (q) => (nx - q.root[0]) / span);
  const at = (i) => {
    const q = tufts[i];
    return [0, 1, 2].map((k) => q.root[k] + 0.5 * (q.tip[k] - q.root[k]));
  };
  const P = tufts.map((_, i) => at(i));
  const red = new Float32Array(n).fill(-1);
  if (R && R.length >= 20) {
    const cell = 0.015,
      grid = new Map(),
      key = (x, y, z) =>
        ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
    for (let o = 0; o < R.length; o += 20) {
      if (R[o] < nx - 0.35) continue;
      const r = R[o + 16],
        g = R[o + 17],
        b = R[o + 18],
        mx = Math.max(r, g, b, 1e-4),
        sat = (mx - Math.min(r, g, b)) / mx,
        l = 0.21 * r + 0.72 * g + 0.07 * b;
      const k = key(R[o], R[o + 1], R[o + 2]);
      let c = grid.get(k);
      if (!c) grid.set(k, (c = [0, 0]));
      c[0] += ss(0.35, 0.65, sat) * ss(0.04, 0.1, l);
      c[1]++;
    }
    for (let i = 0; i < n; i++) {
      const p = tufts[i].root;
      if (p[0] < nx - 0.33 || !region[i]) continue;
      let a = 0,
        c = 0;
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++)
          for (let w = -1; w <= 1; w++) {
            const g = grid.get(key(p[0] + u * cell, p[1] + v * cell, p[2] + w * cell));
            if (g) {
              const k = u || v || w ? 0.4 : 2;
              a += g[0] * k;
              c += g[1] * k;
            }
          }
      if (c > 0) red[i] = a / c;
    }
  }
  return { region, nose, eye: E, span, U, head, rest, P, tufts, B, ref, flow, red, key: '' };
}

const stat = (a) => {
  let m = 0,
    s = 0;
  for (const v of a) m += v;
  m /= Math.max(1, a.length);
  for (const v of a) s += (v - m) ** 2;
  return [m, Math.sqrt(s / Math.max(1, a.length)) || 0.1];
};

export function place(F, sc, seed = 0) {
  const key = sc + '|' + seed;
  if (F.key === key) return F;
  F.key = key;
  const { tufts, head, P, U } = F;
  const face = head.filter((i) => tufts[i].normal[1] > -0.4 && U[i] < 2.2);
  let best = null;
  for (let s = 0; s < 16; s++) {
    const o = [3.1 + 7.3 * (s + 31 * seed), 1.7 + 5.9 * ((s * 7 + seed) % 13), 2.3 + 6.1 * ((s * 5 + 3 * seed) % 17)];
    const v = face.map((i) => field(P[i], o, sc, 0)),
      [m, sd] = stat(v);
    const avg = (f) => {
      let a = 0,
        c = 0;
      face.forEach((i, j) => {
        if (f(tufts[i], U[i])) {
          a += (v[j] - m) / sd;
          c++;
        }
      });
      return c ? a / c : 0;
    };
    const L = avg((q) => q.root[2] < -0.008),
      R = avg((q) => q.root[2] > 0.008),
      br = avg((q, u) => u < 0.9 && q.normal[1] > 0.3);
    const brow = avg((q, u) => u > 1.1 && u < 2 && q.normal[1] > 0.4);
    const cost =
      Math.max(0, Math.abs(L - R) - 0.4) * 2 +
      Math.max(0, 0.15 - br) * 2 +
      Math.max(0, br - 0.7) +
      Math.max(0, Math.abs(brow) - 0.6) +
      Math.max(0, 0.11 - sd) * 20;
    if (!best || cost < best.cost) best = { cost, o, m, sd };
    if (cost < 0.05) break;
  }
  F.o = best.o;
  F.sc = sc;
  const sample = (list, leg, per) => {
    const out = [];
    let r = 12345;
    const rnd = () => {
      r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
      return r / 4294967296 - 0.5;
    };
    const step = Math.max(1, Math.floor((list.length * per) / 500));
    for (let j = 0; j < list.length; j += step) {
      const i = list[j],
        q = tufts[i];
      for (let k = 0; k < per; k++)
        out.push(
          field(
            [0, 1, 2].map((a) => P[i][a] + rnd() * 0.012 * (1 - Math.abs(q.normal[a]))),
            F.o,
            sc,
            leg,
          ),
        );
    }
    return out;
  };
  const hs = sample(head, 0, 3),
    [hm, hsd] = stat(hs);
  F.hm = hm;
  F.hsd = hsd;
  F.hz = hs.map((v) => (v - hm) / hsd);
  const bs = sample(
      F.rest.filter((i) => F.region[i] === 2),
      0,
      2,
    ),
    ls = sample(
      F.rest.filter((i) => F.region[i] === 3),
      1,
      2,
    );
  const [bm, bsd] = stat(bs.length > 20 ? bs : hs),
    [lm, lsd] = stat(ls.length > 20 ? ls : hs);
  F.bm = bm;
  F.bsd = bsd;
  F.lm = lm;
  F.lsd = lsd;
  F.rz = [...bs.map((v) => (v - bm) / bsd), ...ls.map((v) => (v - lm) / lsd)];
  if (F.rz.length < 20) F.rz = F.hz;
  F.z = new Float32Array(tufts.length);
  for (let i = 0; i < tufts.length; i++) {
    const r = F.region[i];
    if (!r || (r > 1 && F.ref[i] <= 0.002 && !/^(neck|chest)/.test(tufts[i].bone))) continue;
    F.z[i] =
      r === 1
        ? (field(P[i], F.o, sc, 0) - hm) / hsd
        : r === 2
          ? (field(P[i], F.o, sc, 0) - bm) / bsd
          : (field(P[i], F.o, sc, 1) - lm) / lsd;
  }
  F.sites = pickSites(F);
  return F;
}

function pickSites(F) {
  const { tufts, B, ref, P, U, head, flow, nose, eye, red } = F;
  const sites = [];
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const pk = (i) => (B.ok ? cl(B.pack[i]) : 0.5);
  const shows = (i) => (red[i] < 0 ? 0.7 : red[i]);
  let rs = 977 + Math.round(F.o[0] * 10);
  const rnd = () => {
    rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
    return rs / 4294967296;
  };
  const take = (cand, merit, gap, rad, kind, side) => {
    let bi = -1,
      bs = -1e9;
    for (const i of cand) {
      if (sites.some((s) => (s.side === side || !s.side || !side) && d(s.c, P[i]) < gap)) continue;
      const v = merit(i) + 0.5 * rnd();
      if (v > bs) {
        bs = v;
        bi = i;
      }
    }
    if (bi < 0) return;
    const q = tufts[bi],
      n = q.normal;
    let a = [flow[3 * bi], flow[3 * bi + 1], flow[3 * bi + 2]];
    const dn = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    a = a.map((v, k) => v - dn * n[k]);
    const l = Math.hypot(...a) || 1;
    a = a.map((v) => v / l);
    const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]],
      tw = (rnd() - 0.5) * 1.2;
    a = a.map((v, k) => v * Math.cos(tw) + b[k] * Math.sin(tw));
    const c = [0, 1, 2].map((k) => q.root[k] + 0.8 * (q.tip[k] - q.root[k]));
    sites.push({
      i: bi,
      c,
      n: n.slice(),
      a,
      r: rad,
      s: 0.8 + 0.2 * rnd(),
      kind,
      side,
      seed: 40 * rnd(),
      stretch: 0.1 + 0.25 * rnd(),
    });
  };
  const eyeD = (i) => d([tufts[i].root[0], tufts[i].root[1], Math.abs(tufts[i].root[2])], eye);
  const sc = (i) => 0.4 * cl(F.z[i], -1.5, 1.5) + 0.8 * pk(i) + ref[i] + 2.5 * shows(i);
  const face = head.filter((i) => ref[i] > 0.02 && eyeD(i) > 0.024 && tufts[i].normal[1] > -0.25 && shows(i) > 0.35);
  const near =
    (u0, w = 4) =>
    (i) =>
      sc(i) - w * Math.abs(U[i] - u0);
  for (const sg of [1, -1]) {
    const side = face.filter(
      (i) => tufts[i].root[2] * sg > 0.004 && (tufts[i].normal[2] * sg > 0.25 || tufts[i].normal[1] > 0.6),
    );
    const j = sg > 0 ? 0 : 0.1;
    take(
      side.filter((i) => U[i] > 0.1 && U[i] < 0.5),
      near(0.28 + 0.5 * j, 8),
      0.024,
      sg > 0 ? 0.0046 : 0.0044,
      0,
      sg,
    );
    take(
      side.filter((i) => U[i] > 0.55 && U[i] < 1.1 && tufts[i].root[1] < eye[1] + 0.02),
      near(0.85 - j, 8),
      0.024,
      sg > 0 ? 0.004 : 0.0044,
      0,
      sg,
    );
    take(
      side.filter(
        (i) => U[i] > 1.0 && U[i] < 1.6 && tufts[i].root[1] > eye[1] + 0.008 && Math.abs(tufts[i].root[2]) < 0.03,
      ),
      near(1.3 + j),
      0.022,
      0.004,
      0,
      sg,
    );
  }
  const ch = [];
  for (let i = 0; i < tufts.length; i++) {
    const q = tufts[i];
    if (!/^(neck|chest|spine3)/.test(q.bone) && !/scap|_hum/.test(q.bone)) continue;
    const [x, y] = q.root,
      n = q.normal;
    if (
      x > nose[0] - 0.26 &&
      x < nose[0] - 0.18 &&
      y > nose[1] - 0.11 &&
      y < nose[1] - 0.03 &&
      n[0] > 0.2 &&
      n[1] < 0.35 &&
      n[1] > -0.6 &&
      shows(i) > 0.7
    )
      ch.push(i);
  }
  for (const sg of [1, -1]) {
    const side = ch.filter((i) => tufts[i].root[2] * sg > 0.03 && tufts[i].normal[2] * sg > 0.4);
    const csc = (y0) => (i) => {
      const q = tufts[i];
      return (
        0.3 * cl(F.z[i], -1.5, 1.5) +
        0.5 * pk(i) +
        2 * shows(i) +
        25 * (q.root[0] - nose[0] + 0.26) -
        30 * Math.abs(q.root[1] - (nose[1] - y0))
      );
    };
    take(side, csc(sg > 0 ? 0.06 : 0.07), 0.025, 0.0058, 1, sg);
    take(side, csc(sg > 0 ? 0.095 : 0.045), 0.025, 0.0045, 1, sg);
  }
  return sites.slice(0, SITES);
}
