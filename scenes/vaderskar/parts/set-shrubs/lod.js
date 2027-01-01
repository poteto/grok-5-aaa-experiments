import { windOnce, FORMS } from './wind.js';
import { MATS, MAT, NEEDLE, WOOD, TWIG, BUD } from './mats.js';
import { ST, KIND } from './store.js';
import { cvBits } from './render.js';
import { CODE, u8, q12, oct } from './render.js';
import { hash, norm, cross, dot, sub, mad, add, mul, len } from './util.js';

export const LOD = true;
export const PICK = ['meadow', 'shore'];

const CH = 32,
  KB = 16384;

export const ERR = [0, 0.0013, 0.0028, 0.009];
const BAND = 0.25;
const FMIN = 0.125;
const BUDGET = 1.3e6;

const AX = [6, 4, 4];
const SRC = AX.reduce((s, n) => s + n * 3, 0);

const L1 = AX.map((n) => n / 2);
const N1 = L1.reduce((s, n) => s + n * 3, 0);
const N2 = 5;

const T = [];
const tpl = (name, v, i) => {
  T.push({ name, v, i, id: T.length });
  return T.length - 1;
};
const rep = (n, v, i, off = 0) => {
  const o = [];
  for (let k = 0; k < n; k++) for (const j of i) o.push(off + k * v + j);
  return o;
};
const tube = (sides, rings, off = 0) => {
  const o = [];
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < sides; s++) {
      const a = off + r * (sides + 1) + s,
        b = a + 1,
        c = a + sides + 1,
        d = c + 1;
      o.push(a, b, c, b, d, c);
    }
  return o;
};
const QUAD = [0, 1, 2, 1, 3, 2];

const KITE = [0, 1, 2];
const AXV = 6;
const AXI = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4];
const T_N0 = tpl('n0', SRC * 3 + AXV + 6, [
  ...rep(SRC, 3, KITE),
  ...AXI.map((j) => j + SRC * 3),
  ...rep(2, 3, [0, 1, 2], SRC * 3 + AXV),
]);
const T_N1 = tpl('n1', N1 * 3, rep(N1, 3, [0, 1, 2]));
const T_N2 = tpl('n2', N2 * 3, rep(N2, 3, [0, 1, 2]));
const BS = 20,
  BR = 6,
  STRIPS = 2;
const BV = (BS + 1) * (BR + 1);
const T_W0 = tpl('w0', BV + STRIPS * 8, [
  ...tube(BS, BR),
  ...rep(STRIPS, 8, [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6], BV),
]);
const T_W1 = tpl('w1', 9 * 3, tube(8, 2));
const T_W2 = tpl('w2', 6 * 2, tube(5, 1));
const T_T0 = tpl('t0', 7 * 2, tube(6, 1));
const T_T1 = tpl('t1', 4, QUAD);
const T_B0 = tpl('b0', 9 * 6, tube(8, 5));
const T_B1 = tpl('b1', 6, [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]);

const CLS = {
  needle: [T_N0, T_N1, T_N2],
  wood: [T_W0, T_W1, T_W2],
  twig: [T_T0, T_T1, T_T1],
  fine: [T_T1, -1, -1],
  bud: [T_B0, T_B1, T_B1],
};
const tris = (t) => (t < 0 ? 0 : T[t].i.length / 3);

const CELL = 0.6;

const bias = (ao, k) => 1 + k * (1 - sstep(0.03, 0.14, ao));

function cellsOf(pos, count, cs) {
  const cells = new Map();
  for (let i = 0; i < count; i++) {
    const key =
      ((Math.floor(pos[i * 3] / cs) + 8192) * 16384 + Math.floor(pos[i * 3 + 1] / cs) + 8192) * 16384 +
      Math.floor(pos[i * 3 + 2] / cs) +
      8192;
    let l = cells.get(key);
    if (!l) cells.set(key, (l = []));
    l.push(i);
  }
  return cells.values();
}

function fineTwigs(S, ox, oy, oz) {
  const d = S.d,
    rec = S.rec || [],
    out = new Float64Array(rec.length * 36),
    pos = new Float64Array(rec.length * 9),
    c = S.rx,
    s = S.rz;
  let n = 0;
  const W = (p, o, A) => {
    A[o] = c * p[0] + s * p[2] + ox;
    A[o + 1] = p[1] + oy;
    A[o + 2] = s * p[0] - c * p[2] + oz;
  };
  const A = new Float64Array(6),
    tmp = [0, 0, 0];
  for (const [b, dir, L, nod, fl, ph, at, from] of rec) {
    const q = Math.max(0, at - 1) * ST,
      ao = d[q + 16];
    if (at > S.n || KIND[d[q + 11]] !== NEEDLE || Math.abs(d[q + 15] - ph) > 1e-6) continue;
    const P = (t, o) => {
      tmp[0] = b[0] + dir[0] * L * t;
      tmp[1] = b[1] + (dir[1] * t - nod * t * t) * L;
      tmp[2] = b[2] + dir[2] * L * t;
      W(tmp, o, A);
    };
    const link = (w, k) => {
      const x = A[3] - A[0],
        y = A[4] - A[1],
        z = A[5] - A[2],
        l = Math.hypot(x, y, z);
      if (l < 1e-3 || l > 0.25) return;
      const o = n * 12,
        il = 1 / l;
      out[o] = pos[n * 3] = A[0];
      out[o + 1] = pos[n * 3 + 1] = A[1];
      out[o + 2] = pos[n * 3 + 2] = A[2];
      out[o + 3] = x * il;
      out[o + 4] = y * il;
      out[o + 5] = z * il;
      out[o + 6] = l;
      out[o + 7] = w;
      out[o + 8] = fl;
      out[o + 9] = ph;
      out[o + 10] = ao;
      out[o + 11] = at * 4 + k;
      n++;
    };
    P(0, 0);
    P(0.5, 3);
    link(0.002, 0);
    A[0] = A[3];
    A[1] = A[4];
    A[2] = A[5];
    P(0.92, 3);
    link(0.0014, 1);
    if (from) {
      W(from, 0, A);
      P(0.05, 3);
      link(0.0024, 2);
    }
  }
  return { out, pos, n };
}

export function buildLod(groups) {
  let cap = 0;
  for (const { g } of groups) cap += g.store.n + (g.store.rec?.length || 0) * 3;
  cap = Math.ceil(cap * 1.6) + 4096;
  const buf = new ArrayBuffer(cap * 48),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  let n = 0;
  const clusters = [],
    total = [0, 0, 0];
  for (const { g, gi } of groups) {
    const S = g.store,
      d = S.d,
      [ox, oy, oz] = g.origin;
    const lists = { needle: [], wood: [], twig: [], fine: [], bud: [] };
    const needles = new Int32Array(S.n),
      npos = new Float64Array(S.n * 3),
      nrank = new Float64Array(S.n);
    let nn = 0;
    let prevEnd = null,
      side = null,
      arc = 0,
      chain = 0;
    for (let i = 0; i < S.n; i++) {
      const q = i * ST,
        k = KIND[d[q + 11]];
      if (k === NEEDLE) {
        needles[nn] = i;
        npos[nn * 3] = d[q] + ox;
        npos[nn * 3 + 1] = d[q + 1] + oy;
        npos[nn * 3 + 2] = d[q + 2] + oz;
        nrank[nn++] = hash(i, gi, 3);
        continue;
      }
      if (k !== BUD && k !== TWIG && k !== WOOD) continue;
      const e = {
        p: [d[q] + ox, d[q + 1] + oy, d[q + 2] + oz],
        a: [d[q + 3], d[q + 4], d[q + 5]],
        L: d[q + 6],
        n: [d[q + 7], d[q + 8], d[q + 9]],
        w: d[q + 10],
        m: d[q + 11],
        tone: d[q + 12],
        hue: d[q + 13],
        fl: d[q + 14],
        ph: d[q + 15],
        ao: d[q + 16],
        aux: d[q + 17],
        x: [0, 0, 0, 0],
        id: i,
      };
      if (k === BUD) lists.bud.push(e);
      else if (k === TWIG) {
        if (S.links?.has(i) && e.L > 0.12) e.x[0] = 1;
        lists.twig.push(e);
      } else if (k === WOOD) {
        const joined = prevEnd && len(sub(prevEnd, e.p)) < 1e-3;
        if (!joined) {
          side = norm(cross(e.a, Math.abs(e.a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
          arc = 0;
          chain = hash(i, gi, 7);
        }
        side = norm(mad(side, e.a, -dot(side, e.a)));
        e.n = side;
        e.x = [arc, chain, 0, 0];
        e.prev = joined ? lists.wood[lists.wood.length - 1] : null;
        if (e.prev) e.prev.next = e;
        arc += e.L;
        prevEnd = mad(e.p, e.a, e.L);
        lists.wood.push(e);
      }
    }
    for (const e of lists.wood) {
      e.j0 = e.prev ? norm(add(e.prev.a, e.a)) : e.a;
      e.j1 = e.next ? norm(add(e.next.a, e.a)) : e.a;
      e.x[2] = oct(...e.j0) | (oct(...e.j1) << 16);
    }
    const fine = fineTwigs(S, ox, oy, oz),
      frank = new Float64Array(fine.n);
    for (let i = 0; i < fine.n; i++) frank[i] = hash(fine.out[i * 12 + 11], gi, 3);
    const up = oct(0, 1, 0) << 16,
      kb = g.name === 'shore' ? 0.3 : 1.0;
    for (const cls in lists) {
      if (cls === 'needle' || cls === 'fine') {
        const isN = cls === 'needle',
          pos = isN ? npos : fine.pos,
          rank = isN ? nrank : frank;
        for (const cell of cellsOf(pos, isN ? nn : fine.n, CELL)) {
          const l = cell.sort((a, b) => rank[a] - rank[b]),
            first = n / CH,
            mn = [0, 0, 0],
            cnt = l.length;
          let x0 = 1e9,
            y0 = 1e9,
            z0 = 1e9,
            x1 = -1e9,
            y1 = -1e9,
            z1 = -1e9,
            bmin = 9,
            bmax = 0;
          for (let j = 0; j < cnt; j++) {
            const e = l[j],
              o = n * 12,
              px = pos[e * 3],
              py = pos[e * 3 + 1],
              pz = pos[e * 3 + 2];
            F[o] = px;
            F[o + 1] = py;
            F[o + 2] = pz;
            let id;
            if (isN) {
              id = needles[e];
              const q = id * ST;
              U[o + 3] = (oct(d[q + 3], d[q + 4], d[q + 5]) | (oct(d[q + 7], d[q + 8], d[q + 9]) << 16)) >>> 0;
              U[o + 4] = (q12(d[q + 6]) | (q12(d[q + 10]) << 12) | (d[q + 11] << 24)) >>> 0;
              U[o + 5] = (u8(d[q + 12]) | (u8(d[q + 13]) << 8) | (u8(d[q + 16]) << 16) | (u8(d[q + 17]) << 24)) >>> 0;
              U[o + 6] = (u8(d[q + 14]) | (u8(d[q + 15]) << 8) | cvBits(S, id, gi)) >>> 0;
              const bs = bias(d[q + 16], kb);
              bmax = Math.max(bmax, bs);
              bmin = Math.min(bmin, bs);
              mn[0] += d[q + 7] / cnt;
              mn[1] += d[q + 8] / cnt;
              mn[2] += d[q + 9] / cnt;
              F[o + 8] = bs;
            } else {
              const T2 = fine.out,
                q = e * 12;
              id = T2[q + 11];
              U[o + 3] = (oct(T2[q + 3], T2[q + 4], T2[q + 5]) | up) >>> 0;
              U[o + 4] = (q12(T2[q + 6]) | (q12(T2[q + 7]) << 12) | (MAT.twig << 24)) >>> 0;
              U[o + 5] = (u8(0.3) | (u8(0.5) << 8) | (u8(T2[q + 10]) << 16) | (u8(0.7) << 24)) >>> 0;
              U[o + 6] =
                (u8(T2[q + 8]) | (u8(T2[q + 9]) << 8) | cvBits(S, Math.max(0, Math.floor(id / 4) - 1), gi)) >>> 0;
              F[o + 8] = 0;
            }
            U[o + 7] = (1 + Math.floor(((j + 0.5) / cnt) * 65534)) | (u8(hash(id, gi, 9)) << 16) | (1 << 24);
            F[o + 9] = 0;
            U[o + 10] = 0;
            U[o + 11] = (id * 2654435761) >>> 0;
            n++;
            x0 = Math.min(x0, px);
            x1 = Math.max(x1, px);
            y0 = Math.min(y0, py);
            y1 = Math.max(y1, py);
            z0 = Math.min(z0, pz);
            z1 = Math.max(z1, pz);
          }
          while (n % CH) n++;
          const cc = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
            r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.15;
          clusters.push({
            cls,
            T: CLS[cls],
            c: cc,
            r,
            first,
            chunks: n / CH - first,
            cnt,
            g,
            bmin: isN ? bmin : 1,
            bmax: isN ? bmax : 1,
            n: mn,
          });
          for (let k = 0; k < 3; k++) total[k] += tris(CLS[cls][k]) * cnt;
        }
        continue;
      }
      const cells = new Map();
      for (const e of lists[cls]) {
        const key = `${Math.floor(e.p[0])},${Math.floor(e.p[1])},${Math.floor(e.p[2])}`;
        let l = cells.get(key);
        if (!l) cells.set(key, (l = []));
        l.push(e);
      }
      for (const l of cells.values()) {
        for (const e of l) e.r = hash(e.id, gi, 3);
        l.sort((a, b) => a.r - b.r);
        const first = n / CH,
          lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9];
        l.forEach((e, j) => {
          const o = n * 12;
          F[o] = e.p[0];
          F[o + 1] = e.p[1];
          F[o + 2] = e.p[2];
          U[o + 3] = (oct(...e.a) | (oct(...e.n) << 16)) >>> 0;
          U[o + 4] = (q12(e.L) | (q12(e.w) << 12) | (e.m << 24)) >>> 0;
          U[o + 5] = (u8(e.tone) | (u8(e.hue) << 8) | (u8(e.ao) << 16) | (u8(e.aux) << 24)) >>> 0;
          U[o + 6] = (u8(e.fl) | (u8(e.ph) << 8) | cvBits(S, e.src ?? e.id, gi)) >>> 0;
          U[o + 7] = (1 + Math.floor(((j + 0.5) / l.length) * 65534)) | (u8(hash(e.id, gi, 9)) << 16) | (1 << 24);
          F[o + 8] = e.x[0];
          F[o + 9] = e.x[1];
          U[o + 10] = e.x[2] >>> 0;
          U[o + 11] = (e.id * 2654435761) >>> 0;
          n++;
          for (let a = 0; a < 3; a++) {
            lo[a] = Math.min(lo[a], e.p[a]);
            hi[a] = Math.max(hi[a], e.p[a]);
          }
        });
        while (n % CH) n++;
        const cc = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
        const r = len(sub(hi, lo)) / 2 + (cls === 'wood' ? 0.4 : 0.15);
        clusters.push({
          cls,
          T: CLS[cls],
          c: cc,
          r,
          first,
          chunks: n / CH - first,
          cnt: l.length,
          g,
          bmin: cls === 'wood' ? 0.6 : 1,
          bmax: cls === 'wood' ? 0.6 : 1,
          n: [0, 0, 0],
        });
        for (let k = 0; k < 3; k++) total[k] += tris(CLS[cls][k]) * l.length;
      }
    }
  }
  return { data: new Uint32Array(buf, 0, n * 12), clusters, total, n };
}

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const shared =
  CODE.slice(0, CODE.indexOf('struct SV')) +
  CODE.slice(CODE.indexOf('fn sPerp'), CODE.indexOf('fn sGeo')) +
  CODE.slice(CODE.indexOf('fn sAlbedo'), CODE.indexOf('@vertex fn vs'));

const LCODE =
  shared.replace(
    'struct SElem { p: vec3f, a: u32, b: vec4u };',
    'struct SElem { p: vec3f, a: u32, b: vec4u, x: vec4u };',
  ) +
  /* wgsl */ `
@group(1) @binding(4) var<uniform> sL: array<vec4f, 4>;

const E1 = ${f(ERR[1])}; const E2 = ${f(ERR[2])}; const E3 = ${f(ERR[3])}; const BAND = ${f(BAND)}; const FMIN = ${f(FMIN)};

struct LV {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) pp: vec3f,
  @location(2) n: vec3f,
  @location(3) c: vec4f,
  @location(4) uv: vec4f,
  @location(5) @interpolate(flat) m: u32,
  @location(6) @interpolate(flat) gn: vec2u,
  @location(7) @interpolate(flat) ex: vec4f,
};
struct LG { p: vec3f, n: vec3f, uv: vec2f, tone: f32, ao: f32, part: u32, ok: bool, ex: vec4f };

fn lLevel(a: f32) -> f32 {
  return smoothstep(E1 * (1.0 - BAND), E1 * (1.0 + BAND), a) + smoothstep(E2 * (1.0 - BAND), E2 * (1.0 + BAND), a);
}
fn lKeep(a: f32) -> f32 { let r = E3 / max(a, 1e-6); return clamp(r * r, FMIN, 1.0); }

struct Shoot { B: vec3f, A: vec3f, u: vec3f, w: vec3f, L: f32, W: f32, id: u32, bend: vec3f };
struct Axis { o: vec3f, d: vec3f, l: f32, ph: f32, u: vec3f, w: vec3f, nw: u32 };

fn lMain(S: Shoot, t: f32) -> vec3f { return S.B + S.A * (S.L * t) + S.bend * (S.L * t * t); }
fn lAxis(S: Shoot, ax: u32) -> Axis {
  var X: Axis; X.ph = sH(S.id * 3u + ax) * 6.2832;
  if (ax == 0u) { X.o = S.B; X.d = S.A; X.l = S.L * 0.86; X.nw = ${AX[0]}u; }
  else {
    let an = sH(S.id * 5u) * 6.2832 + f32(ax) * 2.6;
    let rad = S.u * cos(an) + S.w * sin(an);
    let t0 = select(0.42, 0.2, ax == 1u) + 0.1 * sH(S.id + ax * 17u);
    X.o = lMain(S, t0); X.d = normalize(S.A + rad * (0.75 + 0.3 * sH(S.id + ax * 29u)));
    X.l = S.L * select(0.5, 0.6, ax == 1u); X.nw = ${AX[1]}u;
  }
  X.u = normalize(cross(X.d, S.u + S.w * 0.37)); X.w = cross(X.d, X.u);
  return X;
}
fn lOn(S: Shoot, X: Axis, ax: u32, t: f32) -> vec3f {
  if (ax == 0u) { return lMain(S, t * 0.86); }
  return X.o + X.d * (X.l * t) + S.A * (X.l * 0.18 * t * t);
}
struct Nd { b: vec3f, d: vec3f, r: vec3f, l: f32, t: f32, h: f32 };
fn lNeedle(S: Shoot, X: Axis, ax: u32, side: u32, w0: f32, w1: f32) -> Nd {
  var o: Nd;
  let wm = (w0 + w1) * 0.5;
  let key = S.id * 131u + ax * 37u + side * 11u + u32(w0 * 2.0);
  o.h = sH(key);
  let t = 0.12 + 0.86 * ((wm + 0.5) / f32(X.nw));
  o.t = select(0.3 + t * 0.6, t, ax == 0u);
  let alt = select(0.0, 0.7, (u32(w0) & 1u) == 1u && w1 == w0);
  let an = X.ph + f32(side) * 2.0944 + alt + (o.h - 0.5) * 0.35;
  o.r = X.u * cos(an) + X.w * sin(an);
  let spread = mix(1.25, 0.55, t * t) * (0.85 + 0.3 * sH(key + 7u));
  o.d = normalize(X.d + o.r * spread);
  o.b = lOn(S, X, ax, t);
  o.l = S.W * 1.9 * mix(1.0, 0.75, t) * (0.85 + 0.3 * sH(key + 3u));
  return o;
}

fn lShoot(lv: u32, c: u32, S: Shoot, N: vec3f, V: vec3f, px: f32, grow: f32) -> LG {
  var g: LG; g.ok = true; g.part = 0u; g.ex = vec4f(0.0); g.tone = 0.0; g.ao = 1.0; g.uv = vec2f(0.0); g.n = N;
  g.p = S.B;
  var ax = 0u; var side = 0u; var w0 = 0.0; var w1 = 0.0; var k = 0u; var cnt = 1.0;
  let hw0 = S.W * 0.18 * sL[2].x;
  if (lv == 0u) {
    if (c >= ${SRC * 3}u) {
      let cc = c - ${SRC * 3}u; var t = 0.0; var sg = 0.0;
      if (cc < ${AXV}u) { t = f32(cc / 2u) * 0.5; sg = select(-1.0, 1.0, (cc & 1u) == 1u); }
      else {
        let c2 = cc - ${AXV}u; ax = 1u + c2 / 3u; k = c2 % 3u; t = select(0.0, 1.0, k == 2u);
        sg = select(select(-1.0, 1.0, k == 1u), 0.0, k == 2u);
      }
      let X = lAxis(S, ax);
      let sd = normalize(cross(X.d, V) + X.u * 1e-3);
      let hw = max(S.W * select(0.12, 0.14, ax == 0u) * (1.0 - 0.6 * t), px * 0.35);
      g.p = lOn(S, X, ax, t) + sd * sg * hw; g.n = normalize(sd * sg * 0.7 + V * 0.7); g.uv = vec2f(sg, t);
      g.part = 1u; g.ao = 0.8; g.tone = t; return g;
    }
    var i = c / 3u; k = c % 3u;
    if (i >= ${(AX[0] + AX[1]) * 3}u) { ax = 2u; i -= ${(AX[0] + AX[1]) * 3}u; } else if (i >= ${AX[0] * 3}u) { ax = 1u; i -= ${AX[0] * 3}u; }
    side = i % 3u; w0 = f32(i / 3u); w1 = w0;
  } else if (lv == 1u) {
    var i = c / 3u; k = c % 3u;
    if (i >= ${(L1[0] + L1[1]) * 3}u) { ax = 2u; i -= ${(L1[0] + L1[1]) * 3}u; }
    else if (i >= ${L1[0] * 3}u) { ax = 1u; i -= ${L1[0] * 3}u; }
    w0 = f32((i / 3u) * 2u); w1 = w0 + 1.0;
    side = i % 3u; cnt = 2.0;
  } else {
    let i = c / 3u; k = c % 3u;
    if (i < 3u) { side = i; w0 = 0.0; w1 = 5.0; cnt = 6.0; }
    else { ax = i - 2u; side = 0u; w0 = 0.0; w1 = 3.0; cnt = 12.0; }
  }
  let X = lAxis(S, ax);
  var nd = lNeedle(S, X, ax, side, w0, w1);
  var hw = hw0; var len = nd.l; var b = nd.b; var d = nd.d;
  if (lv == 1u) {
    b = lOn(S, X, ax, 0.12 + 0.86 * ((w0 + 0.8) / f32(X.nw)));
    len = nd.l * 1.15;
    hw = hw0 * cnt / 1.15 * sL[2].y;
  } else if (lv == 2u) {
    if (ax == 0u) {
      b = lOn(S, X, 0u, 0.1 + 0.22 * f32(side));
      d = normalize(X.d + nd.r * (0.6 - 0.2 * f32(side)));
      len = S.L * 0.62; nd.t = 0.3 + 0.3 * f32(side);
    } else { b = X.o; d = normalize(X.d + S.A * 0.2); len = X.l + nd.l * 0.6; nd.t = 0.6; }
    hw = hw0 * cnt * nd.l / len * sL[2].z * grow;
    len *= mix(1.0, grow, 0.5);
  }
  var sd = normalize(cross(d, nd.r + X.u * 0.2) + vec3f(1e-5));
  if (lv > 0u) {
    let face = cross(d, V); let fl = length(face);
    if (fl > 1e-3) {
      var f2 = face / fl; if (dot(f2, sd) < 0.0) { f2 = -f2; }
      sd = normalize(mix(sd, f2, select(0.75, 0.55, lv == 1u)));
    }
  }
  let up = normalize(cross(sd, d));
  let upf = select(-up, up, dot(up, X.d) > 0.0);
  var own = normalize(nd.r * 0.8 + S.A * 0.5 + V * 0.35);
  if (lv == 0u) {
    let face = cross(d, V); let fl = length(face);
    if (fl > 1e-3) { var f2 = face / fl; if (dot(f2, sd) < 0.0) { f2 = -f2; } sd = normalize(mix(sd, f2, 0.5)); }
    hw = max(hw, px * 0.4);
    let fn0 = select(-upf, upf, dot(upf, V) > 0.0);
    if (k == 0u) { g.p = b + d * len + upf * len * 0.06; g.uv = vec2f(0.0, 1.0); }
    else { let sg = select(-1.0, 1.0, k == 1u); g.p = b + sd * (sg * hw) + d * (len * 0.06); g.uv = vec2f(sg, 0.0); }
    own = normalize(own + fn0 * 0.8);
    g.n = normalize(mix(own, N, sL[2].w));
    g.ex = vec4f(sd * select(0.6, 1.0, dot(upf, V) > -0.2), nd.h);
  } else if (lv == 1u) {
    hw = max(hw, px * 0.45);
    if (k == 0u) { g.p = b + d * len; g.uv = vec2f(0.0, 1.0); }
    else { let sg = select(-1.0, 1.0, k == 1u); g.p = b + sd * (sg * hw) + d * (len * 0.1); g.uv = vec2f(sg, 0.1); }
    own = normalize(own + select(-upf, upf, dot(upf, V) > 0.0) * 0.6);
    g.n = normalize(mix(own, N, mix(sL[2].w, sK[2].x, 0.3)));
  } else {
    hw = max(hw, px * 0.45);
    if (k == 0u) { g.p = b + d * len; g.uv = vec2f(0.0, 1.0); }
    else { let sg = select(-1.0, 1.0, k == 1u); g.p = b + sd * (sg * hw) + d * (len * 0.08); g.uv = vec2f(sg, 0.0); }
    g.n = normalize(mix(own, N, sK[2].x));
  }
  g.tone = (nd.t - 0.4) * 0.3 + (nd.h - 0.5) * 0.15 + g.uv.y * 0.16;
  g.ao = mix(0.72, 1.08, nd.t) * mix(0.9, 1.08, g.uv.y);
  if (lv == 2u) {
    g.tone = (nd.h - 0.5) * 0.1;
    g.ao = 1.0;
    g.ex = vec4f(select(0.3, max(0.1, nd.t - 0.3), ax == 0u), select(0.9, min(1.0, nd.t + 0.3), ax == 0u), nd.h, 0.0);
  }
  return g;
}

fn lRidge(an: f32, s: f32, seed: f32) -> f32 {
  let a = an + s * 1.2 + seed * 6.28;
  return sin(a * 5.0 + sin(s * 4.0 + seed * 9.0) * 0.7) * 0.6 + sin(a * 3.0 - s * 3.0 + seed * 3.0) * 0.4;
}
fn lWood(lv: u32, c: u32, E: SElem, A: vec3f, R0: vec3f, L: f32, W: f32, taper: f32) -> LG {
  var g: LG; g.ok = true; g.part = 2u; g.tone = 0.0; g.ao = 1.0; g.ex = vec4f(0.0); g.p = E.p; g.n = R0;
  g.uv = vec2f(0.0);
  let arc = bitcast<f32>(E.x.x); let seed = bitcast<f32>(E.x.y);
  let j0 = sOct(E.x.z & 0xffffu); let j1 = sOct(E.x.z >> 16u);
  var sides = ${BS}u; var rings = ${BR}u;
  if (lv == 1u) { sides = 8u; rings = 2u; } else if (lv == 2u) { sides = 5u; rings = 1u; }
  let R1 = cross(A, R0);
  if (lv == 0u && c >= ${BV}u) {
    let cc = c - ${BV}u; let i = cc / 8u; let k = cc % 8u;
    let h = sH(E.x.w + i * 13u); let h2 = sH(E.x.w * 3u + i);
    if (W < 0.02 || h2 > 0.5) { g.ok = false; return g; }
    let t = f32(k / 2u) / 3.0; let sg = select(-1.0, 1.0, (k & 1u) == 1u);
    let t0 = 0.1 + 0.4 * h2; let tt = t0 + t * 0.5;
    let an = h * 6.2832 - (arc + tt * L) * 1.2;
    let rad = R0 * cos(an) + R1 * sin(an); let tg = cross(A, rad);
    let rr = W * mix(1.0, taper, tt);
    let lift = rr * (0.04 + 0.16 * t * t);
    g.p = E.p + A * (L * tt) + rad * (rr + lift) + tg * sg * rr * 0.1 * (1.0 - 0.8 * t * t);
    g.n = rad; g.uv = vec2f(an, arc + tt * L); g.ex = vec4f(0.6, seed, rr, 1.0); g.ao = 0.95;
    return g;
  }
  let si = c % (sides + 1u); let ri = c / (sides + 1u);
  let t = f32(ri) / f32(rings); var an = f32(si) / f32(sides) * 6.2832;
  if (lv == 0u) { an -= (arc + t * L) * 1.2; }
  let ax = normalize(mix(mix(j0, A, saturate(t * 2.0)), j1, saturate(t * 2.0 - 1.0)));
  var rad = R0 * cos(an) + R1 * sin(an);
  rad = normalize(rad - ax * dot(rad, ax));
  let s = arc + t * L;
  let rr = W * mix(1.0, taper, t);
  var rg = 0.0; var amp = 0.0;
  if (lv < 2u) { rg = lRidge(an, s, seed); amp = select(0.05, 0.12, lv == 0u); }
  let ext = select(0.0, select(-0.15, 0.15, t > 0.5), (ri == 0u || ri == rings) && lv > 0u);
  g.p = E.p + A * (L * t + ext * rr) + rad * rr * (1.0 + rg * amp);
  let tg = cross(ax, rad);
  var slope = 0.0;
  if (lv < 2u) { slope = (lRidge(an + 0.12, s, seed) - rg) / 0.12 * amp; }
  g.n = normalize(rad - tg * slope);
  g.uv = vec2f(an, s); g.ex = vec4f(0.0, seed, rr, 0.0);
  return g;
}

fn lTwig(lv: u32, c: u32, B: vec3f, A: vec3f, L: f32, W: f32, taper: f32, V: vec3f, px: f32, id: u32, shadow: bool) -> LG {
  var g: LG; g.ok = true; g.part = 3u; g.tone = 0.0; g.ao = 1.0; g.ex = vec4f(0.0);
  if (lv == 0u) {
    let u = sPerp(A); let w = cross(A, u);
    let an = f32(c % 7u) * 1.0472; let top = c >= 7u;
    let r = u * cos(an) + w * sin(an);
    let rr = max(select(W, W * taper, top), px * 0.4);
    g.p = B + A * select(-rr * 0.5, L + rr * 0.5, top) + r * rr; g.n = r; g.uv = vec2f(an, select(0.0, L, top));
    return g;
  }
  var S = cross(A, V); let l = length(S); S = select(frame.camRight, S / max(l, 1e-5), l > 1e-3);
  let top = c >= 2u; let sg = select(-1.0, 1.0, (c & 1u) == 1u);
  var hw = select(W, W * taper, top);
  let minw = px * select(0.4, 0.5, shadow);
  if (W < minw) { if (sH(id * 3u) > W / minw) { g.ok = false; } hw = max(hw, minw); }
  g.p = B + A * select(-hw * 0.5, L + hw * 0.5, top) + S * (sg * hw);
  g.n = normalize(S * sg * 0.8 + V * 0.6); g.uv = vec2f(sg, select(0.0, 1.0, top));
  return g;
}

fn lBud(lv: u32, c: u32, B: vec3f, W: f32, px: f32) -> LG {
  var g: LG; g.ok = true; g.part = 5u; g.tone = 0.0; g.ao = 1.0; g.ex = vec4f(0.0); g.uv = vec2f(0.0);
  if (lv == 0u) {
    let an = f32(c % 9u) / 8.0 * 6.2832; let el = (f32(c / 9u) / 5.0 - 0.5) * 3.14159;
    let n = vec3f(cos(el) * cos(an), sin(el), cos(el) * sin(an));
    g.p = B + n * W * 1.05 * (1.0 + 0.05 * cos(an * 3.0)); g.n = n; g.uv = vec2f(an, el);
    return g;
  }
  var tab = array<vec3f, 6>(vec3f(1.0, 0.0, 0.0), vec3f(-1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, -1.0), vec3f(0.0, 1.2, 0.0), vec3f(0.0, -1.2, 0.0));
  g.p = B + tab[c] * max(W, px * 0.5) * 1.2; g.n = normalize(tab[c]);
  return g;
}

fn lClass(t: u32) -> vec2u {
  if (t < 3u) { return vec2u(0u, t); }
  if (t < 6u) { return vec2u(1u, t - 3u); }
  if (t < 8u) { return vec2u(2u, t - 6u); }
  return vec2u(3u, t - 8u);
}

struct Pick { ok: bool, grow: f32, lv: u32 };
fn lPick(E: SElem, cl: vec2u, mode: u32, shadow: bool) -> Pick {
  var o: Pick; o.ok = true; o.grow = 1.0; o.lv = cl.y;
  let rank = f32(E.b.w & 0xffffu) / 65535.0; let jit = f32((E.b.w >> 16u) & 255u) / 255.0;
  var a = distance(E.p, frame.camPos) * frame.pixelAngle * sL[0].x;
  var keep = lKeep(a);
  if (shadow || cl.x != 0u) { if (cl.x != 0u && (mode & 1u) == 1u) { o.lv = 2u; } return o; }
  a *= bitcast<f32>(E.x.x) * (1.0 + f32(mode & 12u) * 0.125);
  var x = lLevel(a);
  if (sL[0].y >= 0.0) { x = min(sL[0].y, 2.0); keep = select(1.0, 0.35, sL[0].y > 2.5); }
  let lv = u32(clamp(floor(x + jit * 0.999), 0.0, 2.0));
  {
    o.ok = lv == cl.y;
    if (cl.y == 2u && keep < 1.0) {
      let edge = 0.25 * keep + 0.02;
      let vis = saturate((keep * (1.0 + 0.25) + 0.02 - rank) / edge);
      let eff = min(1.0, keep * 1.125 + 0.01);
      o.grow = inverseSqrt(eff) * vis;
      if (vis <= 0.02) { o.ok = false; }
    }
    o.lv = lv;
  }
  return o;
}

fn lGeo(E: SElem, cl: vec2u, c: u32, P: Pick, shadow: bool) -> LG {
  let A = sOct(E.a & 0xffffu); let N = sOct(E.a >> 16u);
  let L = sLen(E.b.x); let W = sLen(E.b.x >> 12u);
  let aux = unpack4x8unorm(E.b.y).w;
  let V = select(normalize(frame.camPos - E.p), -frame.camFwd, shadow);
  let px = pixelSize(E.p);
  var g: LG; g.p = E.p;
  if (cl.x == 0u) {
    var S: Shoot; S.B = E.p; S.A = A; S.u = sPerp(A); S.w = cross(A, S.u); S.L = L; S.W = W; S.id = E.x.w;
    let an = sH(S.id + 91u) * 6.2832; S.bend = (S.u * cos(an) + S.w * sin(an)) * 0.12;
    g = lShoot(cl.y, c, S, N, V, px, min(P.grow, 3.0));
  } else if (cl.x == 1u) { g = lWood(cl.y, c, E, A, N, L, W, aux); }
  else if (cl.x == 2u) {
    g = lTwig(cl.y, c, E.p, A, L, W, aux, V, px, E.x.w, shadow);
    if (P.lv < 2u && bitcast<f32>(E.x.x) > 0.5) { g.ok = false; }
  } else { g = lBud(cl.y, c, E.p, W, px); }
  return g;
}

fn lNv(t: u32) -> u32 {
  switch t {
    case 0u: { return ${T[0].v}u; }
    case 1u: { return ${T[1].v}u; }
    case 2u: { return ${T[2].v}u; }
    case 3u: { return ${T[3].v}u; }
    case 4u: { return ${T[4].v}u; }
    case 5u: { return ${T[5].v}u; }
    case 6u: { return ${T[6].v}u; }
    case 7u: { return ${T[7].v}u; }
    case 8u: { return ${T[8].v}u; }
    default: { return ${T[9].v}u; }
  }
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LV {
  var o: LV; o.clip = vec4f(2.0, 2.0, 0.0, 1.0);
  let code = vi / ${KB}u; let r = vi % ${KB}u; let t = code & 15u; let mode = code >> 4u;
  let nv = lNv(t); let id = ii * ${CH}u + r / nv; let c = r % nv;
  let E = sE[id]; if (E.b.w == 0u) { return o; }
  let cl = lClass(t);
  o.clip = toClip(E.p);
  let P = lPick(E, cl, mode, false); if (!P.ok) { return o; }
  let g = lGeo(E, cl, c, P, false); if (!g.ok) { return o; }
  let mi = E.b.x >> 24u; let M = sM[mi];
  let q = unpack4x8unorm(E.b.y); let q2 = unpack4x8unorm(E.b.z);
  let G = sG[(E.b.z >> 16u) & 31u];
  let flex = q2.x * M.k.z;
  let m0 = sWind(G, E.p, flex, q2.y, frame.time); let m1 = sWind(G, E.p, flex, q2.y, frame.prevTime);
  o.p = g.p + m0; o.pp = g.p + m1; o.clip = toClip(o.p); o.n = g.n;
  var alb: vec3f;
  if (g.part == 0u) {
    let lg = select(select(sL[1].x, sL[1].y, cl.y == 1u), sL[1].z, cl.y == 2u);
    alb = sAlbedo(M, q.x + g.tone * sK[3].w, q.y) * sK[0].x * sK[3].x * (0.7 + 0.6 * q.w) * sK[1].rgb * G.t.rgb * lg * (1.0 + 0.08 * saturate(P.grow - 1.0));
  } else if (g.part == 1u) {
    alb = mix(vec3f(0.11, 0.065, 0.045), sAlbedo(M, q.x, q.y) * 0.8, smoothstep(0.3, 1.0, g.tone)) * sK[0].x;
  } else {
    alb = sAlbedo(M, q.x, q.y) * sK[0].x * select(sK[3].y, 1.0, g.part == 5u);
  }
  if (sL[0].z > 0.5) {
    alb = select(select(vec3f(0.5, 0.05, 0.05), vec3f(0.5, 0.4, 0.05), cl.y == 1u), vec3f(0.05, 0.2, 0.5), cl.y == 2u) * (0.6 + 0.4 * g.uv.y);
  }
  o.c = vec4f(alb, q.z * g.ao);
  o.uv = vec4f(g.uv, q.w, q2.w); o.m = mi | (g.part << 8u) | (cl.y << 12u); o.gn = vec2u(E.a >> 16u, E.b.z >> 16u);
  o.ex = g.ex;
  return o;
}

@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let code = vi / ${KB}u; let r = vi % ${KB}u; let t = code & 15u; let mode = code >> 4u;
  let nv = lNv(t); let id = ii * ${CH}u + r / nv; let c = r % nv;
  let E = sE[id]; if (E.b.w == 0u) { return vec4f(2.0, 2.0, 0.0, 1.0); }
  let cl = lClass(t);
  let P = lPick(E, cl, mode, true); if (!P.ok) { return toClip(E.p); }
  let g = lGeo(E, cl, c, P, true); if (!g.ok) { return toClip(E.p); }
  return toClip(g.p);
}

@fragment fn fs(i: LV) -> SurfaceOut {
  let M = sM[i.m & 255u]; let part = (i.m >> 8u) & 15u; let lv = i.m >> 12u;
  let V = viewDir(i.p); let gn0 = sOct(i.gn.x);
  var n = normalize(i.n);
  var s = makeSurface(i.p, n);
  s.prevPos = i.pp;
  var alb = i.c.rgb;
  var ao = saturate(1.0 - (1.0 - saturate(i.c.a)) * sK[0].z);
  s.roughness = M.R.w; s.specular = M.Y.w * sK[2].y; s.wrap = M.T.w * sK[2].z;
  s.transmission = M.T.rgb * sK[0].y * sK[0].x;
  s.shadowOffset = sK[1].w;
  if (part == 0u) {
    s.geoNormal = normalize(gn0 + frame.sunDir * 0.5);
    s.normalVariance = 0.08;
    s.transmission *= 0.6 + 0.8 * i.uv.y;
    if (lv == 0u) {
      let top = length(i.ex.xyz); let across = i.uv.x / max(1.0 - i.uv.y, 0.05);
      n = normalize(n + i.ex.xyz / max(top, 1e-3) * across * 0.7); s.normal = n;
      let band = (1.0 - smoothstep(0.2, 0.5, abs(across))) * smoothstep(0.05, 0.25, i.uv.y) * (1.0 - smoothstep(0.6, 0.9, i.uv.y)) * step(0.8, top);
      alb = mix(alb * (1.0 - 0.12 * abs(across)), alb * vec3f(1.35, 1.4, 1.6), band * sL[3].x);
      alb *= vec3f(1.0, 1.0, sL[3].z);
      s.roughness = 0.68;
      s.shadowOffset = sL[3].y;
      s.normalVariance = 0.03;
    } else if (lv == 1u) { s.shadowOffset = mix(sL[3].y, sK[1].w, 0.25); alb *= vec3f(1.0, 1.0, sL[3].z); }
    else {
      let t = mix(i.ex.x, i.ex.y, i.uv.y);
      let across = i.uv.x / max(1.0 - i.uv.y, 0.05);
      let comb = 0.5 + 0.5 * sin(i.uv.y * 22.0 - abs(across) * 5.0 + i.ex.z * 40.0);
      let fine = 1.0 - saturate((pixelSize(i.p) - 0.003) / 0.006);
      let k = mix(0.72, 1.08, t) * mix(0.9, 1.08, i.uv.y) * mix(1.0, 0.85 + 0.3 * comb, fine);
      ao = saturate(1.0 - (1.0 - saturate(i.c.a * k)) * sK[0].z);
      alb *= (1.0 + ((t - 0.4) * 0.3 + i.uv.y * 0.16) * 1.1) * vec3f(1.0, 1.0, 0.96);
    }
  } else if (part == 1u) {
    s.transmission = vec3f(0.0); s.wrap = 0.1; s.roughness = 0.8; s.shadowOffset = sL[3].y;
  } else if (part == 2u) {
    let an = i.uv.x; let sl = i.uv.y; let seed = i.ex.y;
    {
      let a = (an + sl * 1.2) / 6.2832;
      let around = max(1.0, round(i.ex.z * 60.0));
      let lod = clamp(log2(max(pixelSize(i.p), 1e-5) / 0.0004), 0.0, 6.0);
      let f1 = noiseTex(vec2f(a * around * 2.0 + seed, sl * 0.8), lod);
      let f2 = noiseTex(vec2f(a * around * 5.0 + seed * 3.0, sl * 2.0), lod);
      let f3 = noiseTex(vec2f(a * around * 9.0, sl * 6.0), lod).b;
      let fib = 0.5 + 0.5 * sin(a * 6.2832 * 14.0 * around + f1.r * 9.0 + f2.g * 3.0);
      let rg = select(lRidge(an, sl, seed), 0.6, i.ex.w > 0.5);
      let ridge = saturate(0.5 + rg * 0.3 + (f1.g - 0.5) * 1.2 + (f2.r - 0.5) * 0.9 + (fib - 0.5) * 0.35 * (1.0 - saturate(lod / 3.0)));
      let crack = smoothstep(0.22, 0.5, ridge);
      let inner = alb * vec3f(1.0, 0.76, 0.62);
      alb = mix(inner, alb * 1.08, smoothstep(0.35, 0.7, ridge)) * (0.55 + 0.6 * crack) * (0.85 + 0.3 * f3);
      if (i.ex.w > 0.5) { alb *= 1.1; }
      s.cavity = 0.35 + 0.65 * crack;
      ao *= saturate(0.92 + rg * 0.2 + 0.1);
      let bump = (f2.gb - 0.5) * 0.6 * (1.0 - saturate(lod / 4.0));
      n = normalize(n + vec3f(bump.x, bump.y * 0.4, -bump.x));
      s.normal = n;
    }
    s.shadowOffset = 0.02; s.geoNormal = normalize(i.n);
  } else if (part == 3u) {
    s.shadowOffset = 0.02;
    if (lv == 0u) { alb *= 0.6 + 0.5 * noiseTex(vec2f(i.uv.x * 0.15 + i.uv.w, i.uv.y * 3.0 + i.uv.w), 0.0).g; }
  } else if (part == 5u && lv == 0u) {
    let fr = 1.0 - saturate(dot(n, V));
    alb = mix(alb, alb * 1.3 + vec3f(0.03, 0.035, 0.045), fr * 0.6);
    s.roughness = 0.45;
  }
  s.albedo = alb; s.ao = ao;
  return shade(sLight(s, i.gn.y));
}
`;

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const level = (a) =>
  sstep(ERR[1] * (1 - BAND), ERR[1] * (1 + BAND), a) + sstep(ERR[2] * (1 - BAND), ERR[2] * (1 + BAND), a);
const keepAt = (a) => {
  const r = ERR[3] / Math.max(a, 1e-6);
  return Math.min(1, Math.max(FMIN, r * r));
};

export const TUNE = {
  gain: [1.3, 1.13, 0.96],
  width: [1.3, 1.0, 1.15],
  mix: 0.45,
  band: 0.5,
  blue: 0.9,
  shadowOff: 0.04,
  shadowK: 2,
};

export async function createLod(ctx, src, base, o = {}) {
  const dev = ctx.device;
  const state = { on: true, err: 1, force: -1, show: 0, thr: 1, tris: 0, per: [0, 0, 0], draws: 0, ready: false, ...o };
  const eb = ctx.buffer(src.data),
    bytes = src.data.byteLength;
  src.data = null;
  const Mf = new Float32Array(MATS.length * 20);
  MATS.forEach((m, i) =>
    Mf.set([...m.R, m.rough, ...m.Y, m.spec, ...m.T, m.wrap, ...m.Rb, 0, m.kind, m.vary, m.sway, m.sheen], i * 20),
  );
  const mb = ctx.buffer(Mf);
  const Uf = new Float32Array(16),
    ub = ctx.buffer(64, 'uniform');
  const write = () => {
    Uf.set([
      state.thr,
      state.force,
      state.show,
      TUNE.shadowK,
      ...TUNE.gain,
      0,
      ...TUNE.width,
      TUNE.mix,
      TUNE.band,
      TUNE.shadowOff,
      TUNE.blue,
      0,
    ]);
    dev.queue.writeBuffer(ub, 0, Uf);
  };
  write();
  const idx = [],
    first = [];
  const CODES = [
    ...T.map((t) => t.id),
    ...[0, 1, 2].flatMap((t) => [4, 8, 12].map((m) => t | (m << 4))),
    ...[5, 7, 9].map((t) => t | 16),
  ];
  for (const code of CODES) {
    const t = T[code & 15];
    first[code] = idx.length;
    for (let e = 0; e < CH; e++) for (const i of t.i) idx.push(code * KB + e * t.v + i);
  }
  const ib = ctx.buffer(Uint32Array.from(idx), 'index');
  const bg = ctx.bindGroup([eb, mb, base.gb, { uniform: base.kb }, { uniform: ub }]);
  const inside = (pl, C) => {
    if (!pl) return true;
    for (const p of pl) if (p[0] * C.c[0] + p[1] * C.c[1] + p[2] * C.c[2] + p[3] < -C.r) return false;
    return true;
  };
  const takes = (v, f) => {
    if (!state.on || !state.ready || v.bake || v.fixed) return false;
    if (v.kind === 'main') return true;
    return v.kind === 'shadow' && (v.mapTexel ?? v.texel ?? 1) < 0.012;
  };
  const runs = [];
  const emit = (code, s, n) => {
    const l = runs[runs.length - 1];
    if (l && l[0] === code && l[1] + l[2] === s) l[2] += n;
    else runs.push([code, s, n]);
  };
  const buckets = new Map();
  const seen = [];
  const draw = (p, v, fr) => {
    if (!takes(v, fr)) return;
    const shadow = v.kind === 'shadow';
    for (const b of buckets.values()) b.length = 0;
    seen.length = 0;
    const eye = v.camPos,
      pa = v.pixelAngle || 0.0005;
    for (const C of src.clusters) {
      if (C.g.lodSkip?.(v, fr)) continue;
      if (!inside(v.planes, C)) continue;
      C.d = shadow ? 0 : Math.hypot(C.c[0] - eye[0], C.c[1] - eye[1], C.c[2] - eye[2]);
      C.back = 0;
      if (!shadow && C.cls === 'needle') {
        const f =
          ((C.c[0] - eye[0]) * C.n[0] + (C.c[1] - eye[1]) * C.n[1] + (C.c[2] - eye[2]) * C.n[2]) / Math.max(C.d, 1e-3);
        C.back = C.g.name === 'shore' ? 0 : Math.round(2 * sstep(0.1, 0.6, f));
      }
      seen.push(C);
    }
    let thr = state.err;
    if (!shadow) {
      if (state.force < 0)
        for (let it = 0; it < 10; it++) {
          let sum = 0;
          for (const C of seen) {
            const a = C.d * pa * thr,
              l = Math.min(2, Math.round(level(a * (C.bmin + C.bmax) * 0.5 * (1 + C.back * 0.5))));
            sum += tris(C.T[l]) * C.cnt * (C.cls === 'needle' ? keepAt(a) : 1);
          }
          if (sum <= BUDGET) break;
          thr *= 1.2;
        }
      if (thr !== state.thr || state.dirty) {
        state.thr = thr;
        state.dirty = false;
        write();
      }
      state.tris = 0;
      state.per = [0, 0, 0];
    }
    if (!shadow) seen.sort((a, b) => a.d - b.d);
    for (const C of seen) {
      let x0, x1, keep;
      if (shadow) {
        const a = (v.mapTexel ?? v.texel) * TUNE.shadowK;
        x0 = x1 = Math.max(1, Math.round(level(a)));
        keep = 1;
      } else if (state.force >= 0) {
        x0 = x1 = Math.min(2, state.force);
        keep = state.force > 2.5 ? 0.35 : 1;
      } else {
        const a0 = Math.max(0, C.d - C.r) * pa * thr,
          a1 = (C.d + C.r) * pa * thr,
          kb = 1 + C.back * 0.5;
        x0 = level(a0 * C.bmin * kb);
        x1 = level(a1 * C.bmax * kb);
        keep = keepAt(a0);
      }
      const l0 = Math.min(2, Math.floor(x0)),
        l1 = Math.min(2, Math.floor(x1 + 0.999));
      const mode = C.back << 2;
      if (C.cls !== 'needle') {
        const l = Math.round((x0 + x1) / 2),
          t = C.T[l];
        if (t < 0) continue;
        const code = t | ((l === 2 ? 1 : 0) << 4);
        let b = buckets.get(code);
        if (!b) buckets.set(code, (b = []));
        b.push(C.first, C.chunks);
        if (!shadow) {
          const n = tris(t) * C.cnt;
          state.tris += n;
          state.per[l] += n;
        }
        continue;
      }
      for (let l = l0; l <= l1; l++) {
        const t = C.T[l];
        let ch = C.chunks,
          share = 1;
        if (C.cls === 'needle' && l === 2 && keep < 1) {
          share = Math.min(1, keep * 1.25 + 0.02);
          ch = Math.min(ch, Math.ceil((share * C.cnt) / CH));
        }
        const code = t | (mode << 4);
        let b = buckets.get(code);
        if (!b) buckets.set(code, (b = []));
        b.push(C.first, ch);
        if (!shadow) {
          const w = l1 > l0 ? 1 / (l1 - l0 + 1) : 1;
          const n = tris(t) * C.cnt * share * w;
          state.tris += n;
          state.per[l] += n;
        }
      }
    }
    runs.length = 0;
    for (const [code, b] of buckets) for (let i = 0; i < b.length; i += 2) emit(code, b[i], b[i + 1]);
    if (!runs.length) return;
    p.setIndexBuffer(ib, 'uint32');
    for (const [code, s, n] of runs) {
      const t = code & 15;
      p.drawIndexed(T[t].i.length * CH, n, first[code], 0, s);
    }
    if (!shadow) state.draws = runs.length;
  };
  const desc = {
    label: 'juniper-shrubs-lod',
    code: LCODE,
    layouts: [bg.layout],
    bindGroups: [bg.group],
    cull: 'none',
    shadow: 'static',
    reflect: false,
    contactClass: 'shrub',
    draw,
  };
  const d = ctx.addDraw(desc);
  try {
    await d.ready;
    state.ready = true;
  } catch (e) {
    d.remove();
    throw e;
  }
  const wind = windOnce(ctx, d, desc, {
    label: 'shrub-wind-lod',
    form: FORMS.lod,
    head: LCODE.slice(0, LCODE.indexOf('@group(1) @binding(4)')),
    list: [eb, mb, base.gb, { uniform: base.kb }, { uniform: ub }],
    count: bytes / 48,
    ch: CH,
  });
  ctx.invalidateShadows?.();
  return {
    draw: d,
    state,
    takes,
    TUNE,
    wind,
    set(k, v) {
      state[k] = v;
      state.dirty = true;
      write();
      if (k === 'on') ctx.invalidateShadows?.();
    },
    stats: () => ({
      on: state.on,
      tris: Math.round(state.tris),
      per: state.per.map(Math.round),
      err: +state.thr.toFixed(2),
      draws: state.draws,
      source: src.total,
      clusters: src.clusters.length,
      bytes,
    }),
    dispose() {
      state.ready = false;
      d.remove();
      wind?.dispose();
      for (const b of [eb, mb, ub, ib]) b.destroy();
    },
  };
}
