import { h3, vn, groupOf } from './zones.js';
import { holdOf } from './hold.js';

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function ln(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  return mix(mix(h3(i, j, s), h3(i + 1, j, s), u), mix(h3(i, j + 1, s), h3(i + 1, j + 1, s), u), v);
}
function rng(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 7;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  return f;
}

export const DELTA = 0.25;

export const TUNE = {
  edge: 0.05,
  gain: 1,
  boss: 0.06,
  joint: 0.045,
  proud: 0.07,
  tilt: 0.025,
  tiltK: 2.2,
  chip: 1,
  cav: 1,
  lift: 0,
  slope: 1.2,
  occ: 0.55,
  bev: 0.35,
  tone: 0.12,
  cut: 0.25,
  nrm: 1.2,
  flat: 1.6,
  maxOut: 0.12,
  maxIn: 0.03,
};

class Out {
  constructor(nv, ni) {
    this.nv = 0;
    this.ni = 0;
    this.alloc(nv);
    this.I = new Uint32Array(ni);
  }
  alloc(cap) {
    const a = new ArrayBuffer(cap * 32),
      m = new ArrayBuffer(cap * 16);
    if (this.a) {
      new Uint8Array(a).set(this.b.subarray(0, this.nv * 32));
      new Uint8Array(m).set(this.mb.subarray(0, this.nv * 16));
    }
    this.a = a;
    this.m = m;
    this.cap = cap;
    this.b = new Uint8Array(a);
    this.f = new Float32Array(a);
    this.s = new Int8Array(a);
    this.u = new Uint32Array(a);
    this.mb = new Uint8Array(m);
    this.ms = new Int8Array(m);
    this.m16 = new Int16Array(m);
    this.mu = new Uint32Array(m);
  }
  need(n) {
    if (this.nv + n > this.cap) this.alloc(Math.max(this.cap * 2, this.nv + n + 1024));
  }
  needI(n) {
    if (this.ni + n > this.I.length) {
      const I = new Uint32Array(Math.max(this.I.length * 2, this.ni + n + 3072));
      I.set(this.I.subarray(0, this.ni));
      this.I = I;
    }
  }
}

export function splitBlocks(g, idx, ni, byTint = true) {
  const { b, f, u } = g,
    out = [];
  let t = 0;
  while (t < ni) {
    const v0 = idx[t],
      k0 = u[v0 * 8 + 6] & 0xffff,
      c0 = u[v0 * 8 + 7] & 0xffffff,
      mt = k0 & 31;
    const x0 = f[v0 * 8],
      y0 = f[v0 * 8 + 1],
      z0 = f[v0 * 8 + 2];
    let e = t + 3;
    if (mt === 1 || mt === 2) {
      while (e < ni && e - t < 3600) {
        const v = idx[e];
        if ((u[v * 8 + 6] & 0xffff) !== k0 || (byTint && (u[v * 8 + 7] & 0xffffff) !== c0)) break;
        if (Math.abs(f[v * 8] - x0) + Math.abs(f[v * 8 + 1] - y0) + Math.abs(f[v * 8 + 2] - z0) > 8) break;
        e += 3;
      }
    } else
      while (e < ni) {
        const m = b[idx[e] * 32 + 24] & 31;
        if (m === 1 || m === 2) break;
        e += 3;
      }
    out.push(t / 3, e / 3);
    t = e;
  }
  return out;
}

let cap = 0,
  P,
  N0,
  A,
  W,
  G,
  GW,
  GD;
let tcap = 0,
  T;
function grow(n) {
  if (n <= cap) return;
  const c = Math.max(n, cap * 2, 4096),
    g = (a, s, C = Float32Array) => {
      const r = new C(c * s);
      if (a) r.set(a);
      return r;
    };
  P = g(P, 3);
  N0 = g(N0, 3);
  A = g(A, 8);
  W = g(W, 1, Int32Array);
  G = g(G, 3);
  GD = g(GD, 3);
  GW = g(GW, 1);
  cap = c;
}
function growT(n) {
  if (n <= tcap) return;
  tcap = Math.max(n, tcap * 2, 8192);
  const r = new Int32Array(tcap * 3);
  if (T) r.set(T);
  T = r;
}

class HMap {
  constructor() {
    this.init(4096);
  }
  init(c) {
    this.k = new Float64Array(c).fill(-1);
    this.v = new Int32Array(c);
    this.m = c - 1;
    this.n = 0;
  }
  clear(n) {
    let c = 1024;
    while (c < n * 2) c *= 2;
    if (c > this.k.length) this.init(c);
    else {
      this.k.fill(-1);
      this.n = 0;
    }
  }
  slot(k) {
    let h = Math.imul((k % 4294967296) | 0, 0x9e3779b1) ^ Math.imul(Math.floor(k / 4294967296) | 0, 0x85ebca6b);
    h = (h ^ (h >>> 15)) & this.m;
    while (this.k[h] !== -1 && this.k[h] !== k) h = (h + 1) & this.m;
    return h;
  }
}
const EM = new HMap(),
  CM = new HMap(),
  WM = new HMap();
const KEY = 1048576;

function analyse(nt, nv, style) {
  const TN = new Float32Array(nt * 4);
  let flip = 0;
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    if (l < 1e-10) continue;
    x /= l;
    y /= l;
    z /= l;
    const d =
      x * (N0[a] + N0[b] + N0[c]) + y * (N0[a + 1] + N0[b + 1] + N0[c + 1]) + z * (N0[a + 2] + N0[b + 2] + N0[c + 2]);
    flip += d < 0 ? -l : l;
    if (d < 0) {
      x = -x;
      y = -y;
      z = -z;
    }
    TN[t * 4] = x;
    TN[t * 4 + 1] = y;
    TN[t * 4 + 2] = z;
    TN[t * 4 + 3] = l / 2;
  }
  const order = Array.from({ length: nt }, (_, i) => i).sort((i, j) => TN[j * 4 + 3] - TN[i * 4 + 3]);
  const C = [];
  let total = 0;
  for (const t of order) {
    const ar = TN[t * 4 + 3];
    if (!ar) break;
    total += ar;
    const x = TN[t * 4],
      y = TN[t * 4 + 1],
      z = TN[t * 4 + 2];
    let hit = null,
      bd = 0.86;
    for (const c of C) {
      const d = c.x * x + c.y * y + c.z * z;
      if (d > bd) {
        bd = d;
        hit = c;
      }
    }
    if (!hit) {
      if (C.length >= 12) continue;
      C.push((hit = { x, y, z, sx: 0, sy: 0, sz: 0, a: 0 }));
    }
    hit.sx += x * ar;
    hit.sy += y * ar;
    hit.sz += z * ar;
    hit.a += ar;
    const l = Math.hypot(hit.sx, hit.sy, hit.sz);
    hit.x = hit.sx / l;
    hit.y = hit.sy / l;
    hit.z = hit.sz / l;
  }
  if (!C.length) return null;
  C.sort((p, q) => q.a - p.a);
  return { TN, C, total, flip: flip < 0 };
}

function extent(c, nw) {
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < nw; i++) {
    const d = G[i * 3] * c.x + G[i * 3 + 1] * c.y + G[i * 3 + 2] * c.z;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return hi - lo;
}

function makeForm(F, R, o) {
  const K = o.K,
    w = F.w,
    h = F.h,
    mn = Math.min(w, h),
    sc = clamp(mn / 0.75, 0.65, 1.35);
  const [cx, cy, cz] = F.c;
  const kc = o.key || F.c,
    hl = Math.hypot(F.n[0], F.n[2]) || 1;
  const Gp = groupOf(kc[0], kc[1], kc[2], o.seed || 0, o.site, kc[3] || h, F.n[0] / hl, F.n[2] / hl);
  const zone = clamp(Gp.zone * (K.zone ?? 1) + (o.wear ?? 0));
  const top = F.n[1] > 0.6,
    dressed = F.mat === 2,
    worn = top || (dressed && h < 0.5 && w > 2.4 * h) || !!o.worn;
  const g = K.gain * (o.gain ?? 1);
  const S = (R() * 1e5) | 0;
  const single = !o.solid;
  const r0 = R(),
    r1 = R(),
    rough = (o.rock ?? 0.3) * (0.03 + 0.8 * zone);
  let kind;
  if (worn) kind = 3;
  else if (!single) kind = dressed ? 0 : 2;
  else if (r0 < rough) kind = 1;
  else if (r1 < 0.05 + 0.45 * zone) kind = 2;
  else kind = 0;
  if (mn < 0.3 && kind === 1) kind = 2;
  const jk = o.jw ?? 1,
    jr = R(),
    jr2 = R();
  const open = clamp(0.3 + 0.55 * zone + (jr - 0.5) * 0.6 + Gp.lift * 0.15 + (Gp.proud < 0 ? 0.2 : 0));
  const jw = single ? (worn ? 0.045 : mix(0.03, 0.05, open) * jk * clamp(sc, 0.9, 1.15)) : 0.02;
  const jd = single ? K.joint * mix(0.5, 1.3, open) * (0.75 + 0.5 * jr2) * g * (worn ? 0.6 : 1) * jk : 0;
  const perp = 0.55 + 0.4 * R();
  const round = kind === 2;
  let off = 0,
    tu = 0,
    tv = 0;
  if (single && !worn) {
    off = (Gp.proud > 0 ? K.proud * Gp.proud : Gp.proud < 0 ? K.proud * 0.6 * Gp.proud : (R() - 0.5) * 0.006) * g;
    const strong = R() < 0.2 + 0.5 * zone + (Gp.proud ? 0.3 : 0);
    const tk = K.tilt * (strong ? 1.1 : 0.6) * g;
    tu = ((R() * 2 - 1) * tk) / Math.max(0.5, w / 2);
    tv = ((R() * 2 - 1) * tk) / Math.max(0.35, h / 2);
  } else if (single) {
    tu = ((R() - 0.5) * 0.008) / Math.max(0.5, w / 2);
    tv = ((R() - 0.5) * 0.006) / Math.max(0.3, h / 2);
  }
  const lift = single ? jd * 0.6 : 0;
  const margin = kind === 1 ? clamp(0.08 * sc * (0.85 + 0.3 * R()), 0.06, 0.11) : 0;
  const boss =
    (kind === 1
      ? K.boss * (0.75 + 0.4 * R()) * (dressed ? 0.85 : 1)
      : kind === 2
        ? K.boss * (0.25 + 0.12 * R())
        : K.boss * 0.14) *
    clamp(sc, 0.75, 1.2) *
    g;
  const planes = [];
  const k0 = jw + margin,
    iw = Math.max(0.1, w - 2 * k0),
    ih = Math.max(0.1, h - 2 * k0);
  if (kind === 1) {
    const ru = k0 + iw * (0.35 + 0.3 * R()),
      rv = k0 + ih * (0.4 + 0.25 * R());
    const side = (pu, pv, du, dv, span) => {
      const run = Math.min(span, (0.07 + 0.1 * R()) * sc + span * 0.15),
        sl = (boss * (1.0 + 0.3 * R())) / run,
        sk = (R() - 0.5) * 0.3;
      planes.push([pu, pv, (du - dv * sk) * sl, (dv + du * sk) * sl, boss * (0.15 + 0.15 * R())]);
    };
    side(k0, h / 2, 1, 0, ru - k0);
    side(w - k0, h / 2, -1, 0, w - k0 - ru);
    side(w / 2, k0, 0, 1, rv - k0);
    side(w / 2, h - k0, 0, -1, h - k0 - rv);
    const n = 2 + ((R() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + R() * 1.3,
        sl = (0.1 + 0.14 * R()) * (boss / 0.08),
        ca = Math.cos(a),
        sa = Math.sin(a);
      planes.push([
        ru + ca * iw * 0.15 * R(),
        rv + sa * ih * 0.1 * R(),
        -ca * sl * Math.min(1, (ih / iw) * 1.4),
        -sa * sl,
        boss * (0.95 + 0.25 * R()),
      ]);
    }
  }
  const cell = (kind === 1 ? 0.3 : 0.4) * clamp(sc, 0.85, 1.2) * (K.cell ?? 1);
  const fa = (R() - 0.5) * 0.5,
    fc = Math.cos(fa),
    fs = Math.sin(fa);
  const shoulder = (0.04 + 0.04 * R()) * sc;
  const chips = [];
  const dmg = clamp(zone * 0.9 + (F.wear - 0.5) * 0.2 + (worn ? 0.2 : 0) + (Gp.proud > 0 ? 0.1 : 0)) * K.chip;
  if (R() < 0.13 + 0.6 * dmg) {
    const n = 1 + Math.floor(R() * (1 + 1.5 * dmg));
    const side0 = R() < 0.55 ? 3 : (R() * 4) | 0,
      q0 = 0.2 + 0.6 * R();
    for (let i = 0; i < n; i++) {
      const corner = (i === 0 && R() < 0.7 + 0.2 * dmg) || R() < 0.2;
      const s = (corner ? 0.22 + 0.16 * R() : 0.11 + 0.09 * R()) * sc * (0.9 + 0.3 * clamp(dmg));
      let cu, cv, dx, dy, al, inn;
      if (corner) {
        const a = R() < 0.5 ? 0 : 1,
          b = R() < 0.6 ? 1 : 0;
        cu = a * w;
        cv = b * h;
        const an = 0.45 + R() * 0.6;
        dx = (a ? -1 : 1) * Math.cos(an);
        dy = (b ? -1 : 1) * Math.sin(an);
        al = s * 1.6;
        inn = s * 0.8;
      } else {
        const side = R() < 0.75 ? side0 : (R() * 4) | 0,
          q = clamp(q0 + (R() - 0.5) * 0.5, 0.1, 0.9);
        if (side < 2) {
          cu = side * w;
          cv = q * h;
          dx = side ? -1 : 1;
          dy = 0;
        } else {
          cu = q * w;
          cv = (side - 2) * h;
          dx = 0;
          dy = side === 3 ? -1 : 1;
        }
        al = s * (1.3 + R());
        inn = s * 0.8;
      }
      inn = Math.min(inn, mn * 0.35);
      al = Math.min(al, Math.max(w, h) * 0.4);
      chips.push([cu, cv, dx, dy, al, inn, Math.min(0.07, s * (0.3 + 0.15 * R())) * g, (R() - 0.5) * 0.7]);
    }
  }
  let spall = null;
  if (!worn && single && mn > 0.4 && R() < 0.12 * zone * zone * K.chip) {
    const a = R() * 6.283;
    spall = [
      w * (0.3 + 0.4 * R()),
      h * (0.35 + 0.3 * R()),
      Math.min(w * 0.3, (0.22 + 0.22 * R()) * sc),
      Math.min(h * 0.3, (0.13 + 0.13 * R()) * sc),
      Math.cos(a),
      Math.sin(a),
      0.025 * g,
    ];
  }
  const dish = worn ? (0.01 + 0.01 * R()) * g : 0,
    dishU = w * (0.35 + 0.3 * R());
  const toolA = 0.9 + R() * 0.9,
    tc = Math.cos(toolA),
    ts = Math.sin(toolA);
  const wa = (R() - 0.5) * 2,
    wb = (R() - 0.5) * 2;
  const along = cx * 0.8 + cz * 0.6 + cy * 0.37,
    wander = 0.15 + 0.3 * zone;
  const out = { h: 0, cut: 0, rim: 0, face: 0 };
  Object.assign(F, {
    kind,
    zone,
    tu,
    tv,
    jw,
    margin,
    jd,
    off,
    G: Gp,
    open,
    bev: 0.55 + 0.9 * R(),
    run: along,
    chipped: chips.length > 0 || !!spall,
  });
  F.form = (u, v, de, d0, d1, d2, d3) => {
    const base = off + lift + tu * (u - w / 2) + tv * (v - h / 2);
    let z = base,
      cut = 0,
      rim = 0,
      face = 0;
    if (single) {
      const nz = ln((u + along) * 1.6, (v + cy) * 1.6, 17);
      const ww = jw * (1 + (nz - 0.5) * 2 * wander);
      const t = clamp(
        Math.min(Math.min(d0, d1) / (ww * (worn ? 1 : perp + 0.3)), Math.min(d2, d3) / ww, de / (ww * 1.3)),
      );
      rim = (1 - t) * (0.5 + 0.8 * nz) * (0.6 + 0.6 * open);
      z -= jd * (0.7 + 0.6 * nz) * (round || worn ? (1 - t) * (1 - t) * 1.1 : 1 - t);
    }
    const inner = de - jw;
    if (kind === 1) {
      const m = inner - margin - (ln(u * 3, v * 3, S + 5) - 0.3) * 0.03;
      if (m > 0) {
        let b = Math.min(boss * 1.15, m * 1.1);
        for (let i = 0; i < planes.length; i++) {
          const p = planes[i],
            q = p[4] + (u - p[0]) * p[2] + (v - p[1]) * p[3];
          if (q < b) b = q;
        }
        const x = (u * fc - v * fs) / (cell * 1.8),
          y = (u * fs + v * fc) / cell;
        b += facet(x, y, S) * boss * (K.facet ?? 0.16) * clamp(m / 0.1);
        face = clamp(m / 0.05);
        if (b > 0) z += b;
      }
    } else if (kind === 2) {
      const e = 1 - clamp(inner / shoulder),
        e2 = 1 - e * e;
      const x = (u * fc - v * fs) / (cell * 1.6),
        y = (u * fs + v * fc) / cell;
      z += boss * e2 + facet(x, y, S) * boss * 0.45 * e2;
      face = e2;
    } else if (kind === 0) {
      const e = clamp(inner / 0.04);
      const a = u * tc + v * ts,
        c = -u * ts + v * tc,
        pu = (u / w) * 2 - 1,
        pv = (v / h) * 2 - 1;
      z +=
        e *
        boss *
        ((ln(a * 7, c * 1.5, S) - 0.5) * 0.7 +
          (ln(u * 1.7, v * 1.7, S + 1) - 0.5) * 1.6 +
          (wa * (pu * pu - 0.33) + wb * (pv * pv - 0.33)) * 0.8);
    } else {
      const e = ss(0, Math.min(0.35, mn * 0.5), inner),
        q = (u - dishU) / (w * 0.45);
      z -= dish * e * Math.max(0.25, 1 - q * q);
      z += e * 0.005 * g * (ln(u * 3, v * 3, S) - 0.5);
    }
    if (spall) {
      const x = (u - spall[0]) / spall[2],
        y = (v - spall[1]) / spall[3];
      const d =
        Math.max(Math.hypot(x, y) * 0.9, Math.abs(x * spall[4] + y * spall[5]) * 1.05) +
        (ln(u * 6, v * 6, S + 9) - 0.5) * 0.35;
      if (d < 1) {
        const al = x * spall[4] + y * spall[5];
        const k = clamp((1 - d) * 5) * clamp(0.55 + al * 0.7);
        const zc = Math.min(z, base + boss * 0.2) - spall[6] * k;
        z = mix(z, zc, clamp((1 - d) * 6));
        cut = Math.max(cut, k * 0.8);
      }
    }
    for (let i = 0; i < chips.length; i++) {
      const c = chips[i],
        x = u - c[0],
        y = v - c[1];
      const into = (x * c[2] + y * c[3]) / c[5],
        al = (-x * c[3] + y * c[2]) / c[4];
      if (into > 1.3 || al > 1.3 || al < -1.3) continue;
      const d =
        Math.max(into + Math.abs(al + c[7] * into) * 0.75, into * 0.6 + Math.abs(al) * 0.95) +
        (ln(u * 8, v * 8, S + i) - 0.5) * 0.12;
      if (d < 1) {
        const k = clamp(1 - d);
        const zc = single
          ? base - c[6] * (0.25 + 0.75 * Math.min(1, k * 1.6)) + (1 - Math.min(1, k * 5)) * 0.03
          : z - c[6] * 0.6 * Math.min(1, k * 2);
        if (zc < z) {
          z = zc;
          cut = Math.max(cut, clamp(k * 6));
        }
      }
    }
    if (!single) z *= ss(0, 0.06, de);
    out.h = z;
    out.cut = cut;
    out.rim = rim;
    out.face = face;
    return out;
  };
  return F;
}

function facet(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9,
    val = 0,
    val2 = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = i + a,
        cj = j + b,
        r1 = h3(ci, cj, s),
        r2 = h3(ci, cj, s + 7),
        r3 = h3(ci, cj, s + 13);
      const dx = x - (ci + 0.15 + 0.7 * r1),
        dy = y - (cj + 0.15 + 0.7 * r2),
        d = dx * dx + dy * dy;
      const q = (r3 - 0.5) * 0.8 + (dx * (r2 - 0.5) + dy * (r1 - 0.5)) * 2.2;
      if (d < d1) {
        d2 = d1;
        val2 = val;
        d1 = d;
        val = q;
      } else if (d < d2) {
        d2 = d;
        val2 = q;
      }
    }
  const e = Math.sqrt(d2) - Math.sqrt(d1);
  return e < 0.06 ? mix((val + val2) / 2, val, e / 0.06) : val;
}

function buildFace(c, nt, nw, nv, an, single, R, o) {
  let nx = c.x,
    ny = c.y,
    nz = c.z;
  let ux, uy, uz;
  if (Math.abs(ny) < 0.8) {
    ux = nz;
    uy = 0;
    uz = -nx;
  } else {
    let best = 0;
    ux = 1;
    uy = 0;
    uz = 0;
    let bt = -1;
    for (let t = 0; t < nt; t++) {
      const q = t * 4;
      if (an.TN[q] * nx + an.TN[q + 1] * ny + an.TN[q + 2] * nz > 0.9 && an.TN[q + 3] > best) {
        best = an.TN[q + 3];
        bt = t;
      }
    }
    if (bt >= 0) {
      let bl = 0;
      for (let k = 0; k < 3; k++) {
        const a = T[bt * 3 + k] * 3,
          b = T[bt * 3 + ((k + 1) % 3)] * 3;
        const dx = P[b] - P[a],
          dy = P[b + 1] - P[a + 1],
          dz = P[b + 2] - P[a + 2],
          l = dx * dx + dy * dy + dz * dz;
        if (l > bl) {
          bl = l;
          ux = dx;
          uy = dy;
          uz = dz;
        }
      }
    }
  }
  let d = ux * nx + uy * ny + uz * nz;
  ux -= nx * d;
  uy -= ny * d;
  uz -= nz * d;
  let l = Math.hypot(ux, uy, uz) || 1;
  ux /= l;
  uy /= l;
  uz /= l;
  let vx = ny * uz - nz * uy,
    vy = nz * ux - nx * uz,
    vz = nx * uy - ny * ux;
  if (!o.tower || Math.abs(ny) >= 0.7 || o.align) {
    const pts = [];
    for (let t = 0; t < nt; t++) {
      const q = t * 4;
      if (an.TN[q] * nx + an.TN[q + 1] * ny + an.TN[q + 2] * nz < 0.8) continue;
      for (let k = 0; k < 3; k++) {
        const p = T[t * 3 + k] * 3;
        pts.push(P[p] * ux + P[p + 1] * uy + P[p + 2] * uz, P[p] * vx + P[p + 1] * vy + P[p + 2] * vz);
      }
    }
    const stride = Math.max(1, Math.floor(pts.length / 6 / 150)) * 6;
    const boxA = (c, s) => {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9;
      for (let i = 0; i < pts.length; i += 2) {
        const a = pts[i] * c + pts[i + 1] * s,
          b = pts[i + 1] * c - pts[i] * s;
        if (a < a0) a0 = a;
        if (a > a1) a1 = a;
        if (b < b0) b0 = b;
        if (b > b1) b1 = b;
      }
      return (a1 - a0) * (b1 - b0);
    };
    if (pts.length && pts.length < 6000) {
      let best = boxA(1, 0) * 0.9,
        bc = 1,
        bs = 0,
        tried = 0;
      const edges = [];
      for (let i = 0; i < pts.length; i += stride)
        for (let k = 0; k < 3; k++) {
          const a = i + k * 2,
            b = i + ((k + 1) % 3) * 2,
            dx = pts[b] - pts[a],
            dy = pts[b + 1] - pts[a + 1];
          edges.push([dx * dx + dy * dy, dx, dy]);
        }
      edges.sort((p, q) => q[0] - p[0]);
      for (const [l2, dx, dy] of edges) {
        if (tried++ > 6) break;
        let an2 = Math.atan2(dy, dx);
        an2 -= Math.round(an2 / (Math.PI / 2)) * (Math.PI / 2);
        if (Math.abs(an2) < 0.03) continue;
        const c = Math.cos(an2),
          s = Math.sin(an2),
          ar = boxA(c, s);
        if (ar < best) {
          best = ar;
          bc = c;
          bs = s;
        }
      }
      if (bs) {
        const a = [ux * bc + vx * bs, uy * bc + vy * bs, uz * bc + vz * bs];
        [ux, uy, uz] = a;
        vx = ny * uz - nz * uy;
        vy = nz * ux - nx * uz;
        vz = nx * uy - ny * ux;
      }
    }
  }
  let cyl = null;
  if (o.tower && Math.abs(ny) < 0.7) {
    const [tx, tz] = o.tower;
    let mx = 0,
      mz = 0;
    for (let i = 0; i < nw; i++) {
      mx += G[i * 3];
      mz += G[i * 3 + 2];
    }
    mx = mx / nw - tx;
    mz = mz / nw - tz;
    const rr = Math.hypot(mx, mz),
      hl = Math.hypot(nx, nz) || 1;
    if (rr < 14 && rr > 3 && (mx * nx + mz * nz) / (rr * hl) > 0.9)
      cyl = { tx, tz, a0: Math.atan2(mz, mx), r: rr, tilt: ny / hl };
  }
  const proj = (x, y, z, out) => {
    if (cyl) {
      const dx = x - cyl.tx,
        dz = z - cyl.tz;
      let a = Math.atan2(dz, dx) - cyl.a0;
      if (a > Math.PI) a -= 2 * Math.PI;
      else if (a < -Math.PI) a += 2 * Math.PI;
      out[0] = -a * cyl.r;
      out[1] = y;
      out[2] = Math.hypot(dx, dz) + y * cyl.tilt;
      return out;
    }
    out[0] = x * ux + y * uy + z * uz;
    out[1] = x * vx + y * vy + z * vz;
    out[2] = x * nx + y * ny + z * nz;
    return out;
  };
  const Q = new Float32Array(nw * 3),
    tmp = [0, 0, 0];
  for (let i = 0; i < nw; i++) {
    proj(G[i * 3], G[i * 3 + 1], G[i * 3 + 2], tmp);
    Q[i * 3] = tmp[0];
    Q[i * 3 + 1] = tmp[1];
    Q[i * 3 + 2] = tmp[2];
  }
  let front = -1e9,
    back = 1e9,
    fsum = 0,
    fa = 0;
  const thr = single ? 0.12 : 0.8;
  for (let t = 0; t < nt; t++) {
    const q = t * 4,
      dt = an.TN[q] * nx + an.TN[q + 1] * ny + an.TN[q + 2] * nz;
    if (dt > 0.9) {
      const hh = (Q[W[T[t * 3]] * 3 + 2] + Q[W[T[t * 3 + 1]] * 3 + 2] + Q[W[T[t * 3 + 2]] * 3 + 2]) / 3;
      fsum += hh * an.TN[q + 3];
      fa += an.TN[q + 3];
      if (hh > front) front = hh;
    }
  }
  if (fa <= 0) return null;
  const fmid = fsum / fa;
  for (let i = 0; i < nw; i++) if (Q[i * 3 + 2] < back) back = Q[i * 3 + 2];
  const depth = fmid - back;
  const lim = fmid - (single ? Math.max(0.12, depth + 0.01) : 0.06);
  const on = new Uint8Array(nt);
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9,
    area = 0,
    wear = 0,
    cx = 0,
    cy = 0,
    cz = 0;
  for (let t = 0; t < nt; t++) {
    const q = t * 4,
      dt = an.TN[q] * nx + an.TN[q + 1] * ny + an.TN[q + 2] * nz;
    if (dt < thr) continue;
    const a = W[T[t * 3]] * 3,
      b = W[T[t * 3 + 1]] * 3,
      e = W[T[t * 3 + 2]] * 3;
    if ((Q[a + 2] + Q[b + 2] + Q[e + 2]) / 3 < lim) continue;
    on[t] = 1;
    const ar = an.TN[q + 3] * dt;
    area += ar;
    wear += A[T[t * 3] * 8 + 2] * ar;
    const p = T[t * 3] * 3;
    cx += P[p] * ar;
    cy += P[p + 1] * ar;
    cz += P[p + 2] * ar;
    for (const k of [a, b, e]) {
      if (Q[k] < u0) u0 = Q[k];
      if (Q[k] > u1) u1 = Q[k];
      if (Q[k + 1] < v0) v0 = Q[k + 1];
      if (Q[k + 1] > v1) v1 = Q[k + 1];
    }
  }
  const w = u1 - u0,
    h = v1 - v0;
  if (
    area < 0.04 ||
    w < 0.16 ||
    h < 0.14 ||
    w > 7 ||
    h > 7 ||
    area < 0.45 * w * h ||
    area > (o.maxArea ?? 12) ||
    (!single && area > (o.maxSolid ?? 6))
  )
    return null;
  const F = {
    n: [nx, ny, nz],
    U: [ux, uy, uz],
    V: [vx, vy, vz],
    cyl,
    proj,
    u0,
    v0,
    w,
    h,
    area,
    front: fmid,
    depth,
    mat: o.mat,
    wear: wear / area / 255,
    c: [cx / area, cy / area, cz / area],
    on,
    single,
  };
  EM.clear(nt * 3);
  for (let t = 0; t < nt; t++)
    if (on[t])
      for (let k = 0; k < 3; k++) {
        const a = W[T[t * 3 + k]],
          b = W[T[t * 3 + ((k + 1) % 3)]];
        if (a === b) continue;
        const key = a < b ? a * KEY + b : b * KEY + a,
          s = EM.slot(key);
        if (EM.k[s] === -1) {
          EM.k[s] = key;
          EM.v[s] = 1;
        } else EM.v[s]++;
      }
  const seg = [];
  for (let s = 0; s < EM.k.length; s++)
    if (EM.k[s] !== -1 && EM.v[s] === 1) {
      const a = Math.floor(EM.k[s] / KEY) * 3,
        b = (EM.k[s] % KEY) * 3;
      seg.push(Q[a] - u0, Q[a + 1] - v0, Q[b] - u0, Q[b + 1] - v0);
    }
  const cell = clamp(o.K.edge * 0.5, 0.015, 0.04),
    gw = Math.max(4, Math.min(160, Math.ceil(w / cell))),
    gh = Math.max(4, Math.min(160, Math.ceil(h / cell)));
  const sx = w / gw,
    sy = h / gh,
    GW1 = gw + 1,
    GH1 = gh + 1,
    n = GW1 * GH1;
  const M = new Uint8Array(gw * gh);
  for (let t = 0; t < nt; t++) {
    if (!on[t]) continue;
    const a = W[T[t * 3]] * 3,
      b = W[T[t * 3 + 1]] * 3,
      e = W[T[t * 3 + 2]] * 3;
    const ax = (Q[a] - u0) / sx - 0.5,
      ay = (Q[a + 1] - v0) / sy - 0.5,
      bx = (Q[b] - u0) / sx - 0.5,
      by = (Q[b + 1] - v0) / sy - 0.5,
      ex = (Q[e] - u0) / sx - 0.5,
      ey = (Q[e + 1] - v0) / sy - 0.5;
    const det = (bx - ax) * (ey - ay) - (ex - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, ex))),
      i1 = Math.min(gw - 1, Math.ceil(Math.max(ax, bx, ex))),
      j0 = Math.max(0, Math.floor(Math.min(ay, by, ey))),
      j1 = Math.min(gh - 1, Math.ceil(Math.max(ay, by, ey)));
    const eps = -0.6 / Math.sqrt(Math.abs(det));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const l1 = ((i - ax) * (ey - ay) - (ex - ax) * (j - ay)) / det,
          l2 = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det;
        if (l1 >= eps && l2 >= eps && 1 - l1 - l2 >= eps) M[j * gw + i] = 1;
      }
  }
  const rl = new Float32Array(gh).fill(1e9),
    rh = new Float32Array(gh).fill(-1e9),
    cl = new Float32Array(gw).fill(1e9),
    ch = new Float32Array(gw).fill(-1e9);
  for (let s = 0; s < seg.length; s += 4) {
    const ax = seg[s],
      ay = seg[s + 1],
      bx = seg[s + 2],
      by = seg[s + 3];
    if (ay !== by) {
      const j0 = Math.max(0, Math.ceil(Math.min(ay, by) / sy - 0.5)),
        j1 = Math.min(gh - 1, Math.floor(Math.max(ay, by) / sy - 0.5));
      for (let j = j0; j <= j1; j++) {
        const x = ax + ((bx - ax) * ((j + 0.5) * sy - ay)) / (by - ay);
        if (x < rl[j]) rl[j] = x;
        if (x > rh[j]) rh[j] = x;
      }
    }
    if (ax !== bx) {
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx) / sx - 0.5)),
        i1 = Math.min(gw - 1, Math.floor(Math.max(ax, bx) / sx - 0.5));
      for (let i = i0; i <= i1; i++) {
        const y = ay + ((by - ay) * ((i + 0.5) * sx - ax)) / (bx - ax);
        if (y < cl[i]) cl[i] = y;
        if (y > ch[i]) ch[i] = y;
      }
    }
  }
  const fix = (lo, hi, len, cnt, st, stride, step) => {
    for (let i = 0; i < cnt; i++)
      if (lo[i] > hi[i]) {
        let a = -1,
          b = -1;
        for (let k = 0; k < len; k++)
          if (M[st(i) + k * stride]) {
            if (a < 0) a = k;
            b = k;
          }
        if (a < 0) {
          lo[i] = 0;
          hi[i] = len * step;
        } else {
          lo[i] = a * step;
          hi[i] = (b + 1) * step;
        }
      }
  };
  fix(rl, rh, gw, gh, (j) => j * gw, 1, sx);
  fix(cl, ch, gh, gw, (i) => i, gw, sy);
  let holes = 0;
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const x = (i + 0.5) * sx,
        y = (j + 0.5) * sy;
      if (!M[j * gw + i] && x > rl[j] + sx && x < rh[j] - sx && y > cl[i] + sy && y < ch[i] - sy) holes++;
    }
  let HD = null;
  if (holes > gw * gh * 0.03) {
    HD = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) HD[i] = M[i] ? 1e3 : 0;
    const dg = Math.hypot(sx, sy);
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        const k = j * gw + i;
        let q = HD[k];
        if (i) q = Math.min(q, HD[k - 1] + sx);
        if (j) {
          q = Math.min(q, HD[k - gw] + sy);
          if (i) q = Math.min(q, HD[k - gw - 1] + dg);
          if (i < gw - 1) q = Math.min(q, HD[k - gw + 1] + dg);
        }
        HD[k] = q;
      }
    for (let j = gh - 1; j >= 0; j--)
      for (let i = gw - 1; i >= 0; i--) {
        const k = j * gw + i;
        let q = HD[k];
        if (i < gw - 1) q = Math.min(q, HD[k + 1] + sx);
        if (j < gh - 1) {
          q = Math.min(q, HD[k + gw] + sy);
          if (i < gw - 1) q = Math.min(q, HD[k + gw + 1] + dg);
          if (i) q = Math.min(q, HD[k + gw - 1] + dg);
        }
        HD[k] = q;
      }
  }
  makeForm(F, R, { ...o, solid: !single });
  F.seg = seg;
  F.Q = Q;
  F.flip = an.flip;
  F.unproj = (x, y, z, out) => {
    if (cyl) {
      const a = cyl.a0 - x / cyl.r,
        r = z - y * cyl.tilt,
        c = Math.cos(a),
        s = Math.sin(a),
        hl = Math.hypot(nx, nz);
      out[0] = cyl.tx + c * r;
      out[1] = y;
      out[2] = cyl.tz + s * r;
      out[3] = c * hl;
      out[4] = ny;
      out[5] = s * hl;
      return out;
    }
    out[0] = ux * x + vx * y + nx * z;
    out[1] = uy * x + vy * y + ny * z;
    out[2] = uz * x + vz * y + nz * z;
    out[3] = nx;
    out[4] = ny;
    out[5] = nz;
    return out;
  };
  if (single && !HD && area > 0.6 * w * h && o.grid !== false && seg.length && ny < 0.6) {
    F.grid = true;
    return F;
  }
  const H = new Float32Array(n),
    CUT = new Float32Array(n),
    RIM = new Float32Array(n);
  const maxOut = o.maxOut ?? o.K.maxOut,
    maxIn = single ? Math.min(o.K.maxIn, Math.max(0.012, depth * 0.3)) : 0.02;
  for (let j = 0; j < GH1; j++) {
    const y = j * sy,
      ja = clamp(j - 1, 0, gh - 1),
      jb = clamp(j, 0, gh - 1);
    const L = Math.max(rl[ja], rl[jb]) === Math.min(rl[ja], rl[jb]) ? rl[ja] : (rl[ja] + rl[jb]) / 2,
      Rr = (rh[ja] + rh[jb]) / 2;
    for (let i = 0; i < GW1; i++) {
      const x = i * sx,
        ia = clamp(i - 1, 0, gw - 1),
        ib = clamp(i, 0, gw - 1);
      const B = (cl[ia] + cl[ib]) / 2,
        Tp = (ch[ia] + ch[ib]) / 2;
      const d0 = Math.max(0, x - L),
        d1 = Math.max(0, Rr - x),
        d2 = Math.max(0, y - B),
        d3 = Math.max(0, Tp - y);
      let de = Math.min(d0, d1, d2, d3);
      if (HD) de = Math.min(de, Math.min(HD[ja * gw + ia], HD[jb * gw + ib], HD[ja * gw + ib], HD[jb * gw + ia]));
      const r = F.form(x, y, de, d0, d1, d2, d3),
        k = j * GW1 + i;
      let z = r.h;
      if (z > maxOut * 0.7) z = maxOut * 0.7 + maxOut * 0.3 * Math.tanh((z - maxOut * 0.7) / (maxOut * 0.3));
      if (z < -maxIn) z = -maxIn;
      H[k] = z;
      CUT[k] = r.cut;
      RIM[k] = r.rim;
    }
  }
  const GX = new Float32Array(n),
    GY = new Float32Array(n),
    CV = new Float32Array(n);
  const at = (i, j) => H[clamp(j, 0, gh) * GW1 + clamp(i, 0, gw)];
  const r1 = Math.max(1, Math.round(0.05 / sx)),
    r2 = Math.max(2, Math.round(0.14 / sx)),
    q1 = Math.max(1, Math.round(0.05 / sy)),
    q2 = Math.max(2, Math.round(0.14 / sy));
  let mean = 0;
  for (let j = 0; j < GH1; j++)
    for (let i = 0; i < GW1; i++) {
      const k = j * GW1 + i,
        z = H[k];
      const ia = Math.max(0, i - 1),
        ib = Math.min(gw, i + 1),
        ja = Math.max(0, j - 1),
        jb = Math.min(gh, j + 1);
      GX[k] = (H[j * GW1 + ib] - H[j * GW1 + ia]) / ((ib - ia) * sx);
      GY[k] = (H[jb * GW1 + i] - H[ja * GW1 + i]) / ((jb - ja) * sy);
      let occ = 0;
      for (let s = 0; s < 2; s++) {
        const a = s ? r2 : r1,
          b = s ? q2 : q1;
        for (let dd = 0; dd < 8; dd++) {
          const di = DX[dd] * a,
            dj = DY[dd] * b,
            ii = i + di,
            jj = j + dj;
          let zz;
          if (single && (ii < 0 || jj < 0 || ii > gw || jj > gh)) zz = Math.max(at(ii, jj), 0.02);
          else zz = at(ii, jj);
          const dist = Math.hypot(di * sx, dj * sy),
            sl = (zz - z) / dist;
          if (sl > 0) occ += sl / Math.sqrt(1 + sl * sl);
        }
      }
      CV[k] = occ / 16;
      mean += CV[k];
    }
  F.meanCav = mean / n;
  Object.assign(F, { H, CUT, RIM, GX, GY, CV, gw, gh, sx, sy });
  return F;
}

function axis(L, marks, step, maxN) {
  const a = [0];
  for (const m of marks)
    if (m > a[a.length - 1] + Math.max(0.008, Math.min(0.02, step * 0.3)) && m < L * 0.4) a.push(m);
  const s0 = a[a.length - 1],
    inner = L - 2 * s0,
    n = clamp(Math.round(inner / step), 1, maxN);
  const out = a.slice();
  for (let i = 1; i < n; i++) out.push(s0 + (inner * i) / n);
  for (let i = a.length - 1; i >= 0; i--) out.push(L - a[i]);
  return out;
}
function spanAt(seg, ax, y, o) {
  let lo = 1e9,
    hi = -1e9;
  const p = ax,
    q = 1 - ax;
  for (let s = 0; s < seg.length; s += 4) {
    const a = seg[s + q],
      b = seg[s + 2 + q];
    if ((a - y) * (b - y) > 0 || a === b) continue;
    const x = seg[s + p] + ((seg[s + 2 + p] - seg[s + p]) * (y - a)) / (b - a);
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  o[0] = lo;
  o[1] = hi;
  return hi > lo;
}

function gridFace(F, O, em, o) {
  const K = o.K,
    { seg, Q, w, h, u0, v0 } = F;
  const sp = [0, 0];
  const slope = (ax) => {
    const L = ax ? w : h;
    spanAt(seg, ax, L * 0.2, sp);
    const a = sp[0],
      b = sp[1];
    spanAt(seg, ax, L * 0.8, sp);
    return Math.abs(sp[0] - a) + Math.abs(sp[1] - b);
  };
  const ax = slope(1) > slope(0) + 0.05 ? 1 : 0;
  const LA = ax ? h : w,
    LB = ax ? w : h;
  const step = Math.min(
    F.chipped ? 0.07 * Math.min(1.6, o.lod || 1) : 9,
    (o.edge ?? K.edge) * (F.kind === 0 ? (F.chipped ? 0.9 : K.flat) : [1, 1, 1.1, 1.8][F.kind]),
  );
  const marks =
    F.kind === 1
      ? [F.jw, F.jw + F.margin, F.jw + F.margin + 0.04]
      : F.kind === 2
        ? [F.jw * 0.5, F.jw * 1.1, F.jw + 0.05, F.jw + 0.1]
        : F.kind === 3
          ? [F.jw * 0.45, F.jw * 1.2]
          : [F.jw, F.jw + 0.035, F.jw + 0.07];
  if (F.off < -0.01 && F.kind !== 3) marks.push(Math.max(0.17, marks[marks.length - 1] + 0.04));
  const maxN = Math.max(4, Math.floor(Math.sqrt((o.maxPer ?? 5000) / 2)));
  let b0 = 0,
    b1 = LB;
  const probe = Math.min(0.004, LB * 0.02);
  const wide = (b) => spanAt(seg, ax, clamp(b, probe, LB - probe), sp) && sp[1] - sp[0] > LA * 0.3;
  while (b0 < LB * 0.2 && !wide(b0)) b0 += LB * 0.02;
  while (b1 > LB * 0.8 && !wide(b1)) b1 -= LB * 0.02;
  if (b0 > 0.06 || LB - b1 > 0.06) return false;
  let rows = axis(b1 - b0, marks, step, maxN).map((x) => x + b0);
  const cols = axis(LA, marks, step, maxN);
  {
    const extra = [],
      q = 1 - ax;
    for (let s = 0; s < seg.length && extra.length < 8; s += 4) {
      const da = Math.abs(seg[s + 2 + ax] - seg[s + ax]),
        db = Math.abs(seg[s + 2 + q] - seg[s + q]);
      if (da < 0.04 || db > 0.25 || db > da * 2.5) continue;
      const m = (seg[s + q] + seg[s + 2 + q]) / 2;
      if (m < LB * 0.15 || m > LB * 0.85) continue;
      for (const y of [Math.min(seg[s + q], seg[s + 2 + q]) - 0.006, Math.max(seg[s + q], seg[s + 2 + q]) + 0.006])
        if (!extra.some((e) => Math.abs(e - y) < 0.012)) extra.push(y);
    }
    if (extra.length) {
      const g0 = Math.min(2, (rows.length - 1) >> 1);
      const lo = rows[g0],
        hi = rows[rows.length - 1 - g0],
        ex = extra.filter((e) => e > lo + 0.01 && e < hi - 0.01);
      rows = rows
        .filter((y) => y <= lo || y >= hi || !ex.some((e) => Math.abs(e - y) < Math.min(0.04, step * 0.5)))
        .concat(ex)
        .sort((a, b) => a - b);
    }
  }
  const nr = rows.length,
    nc = cols.length,
    n = nr * nc;
  const tris = [];
  for (let t = 0; t < F.on.length; t++) if (F.on[t]) tris.push(t);
  const BK = 8,
    bucket = Array.from({ length: BK * BK }, () => []);
  const TT = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => {
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (let k = 0; k < 3; k++) {
      const q = W[T[t * 3 + k]] * 3,
        x = Q[q] - u0,
        y = Q[q + 1] - v0;
      TT[i * 9 + k * 3] = x;
      TT[i * 9 + k * 3 + 1] = y;
      TT[i * 9 + k * 3 + 2] = Q[q + 2];
      a0 = Math.min(a0, x);
      a1 = Math.max(a1, x);
      b0 = Math.min(b0, y);
      b1 = Math.max(b1, y);
    }
    for (let j = clamp(Math.floor((b0 / h) * BK), 0, BK - 1); j <= clamp(Math.floor((b1 / h) * BK), 0, BK - 1); j++)
      for (let k = clamp(Math.floor((a0 / w) * BK), 0, BK - 1); k <= clamp(Math.floor((a1 / w) * BK), 0, BK - 1); k++)
        bucket[j * BK + k].push(i);
  });
  const hit = { i: -1, a: 0, b: 0, c: 0, z: 0 };
  const look = (x, y) => {
    const L = bucket[clamp(Math.floor((y / h) * BK), 0, BK - 1) * BK + clamp(Math.floor((x / w) * BK), 0, BK - 1)];
    let best = -1e9,
      near = 1e9,
      found = false;
    for (let q = 0; q < L.length; q++) {
      const i = L[q],
        s = i * 9,
        ax0 = TT[s],
        ay0 = TT[s + 1],
        e1x = TT[s + 3] - ax0,
        e1y = TT[s + 4] - ay0,
        e2x = TT[s + 6] - ax0,
        e2y = TT[s + 7] - ay0;
      const det = e1x * e2y - e2x * e1y;
      if (Math.abs(det) < 1e-10) continue;
      let l1 = ((x - ax0) * e2y - e2x * (y - ay0)) / det,
        l2 = (e1x * (y - ay0) - (x - ax0) * e1y) / det,
        l0 = 1 - l1 - l2;
      const out = Math.max(0, -l0, -l1, -l2);
      if (out > 1e-4) {
        if (found || out >= near) continue;
        near = out;
        l0 = Math.max(0, l0);
        l1 = Math.max(0, l1);
        l2 = Math.max(0, l2);
        const sm = l0 + l1 + l2;
        l0 /= sm;
        l1 /= sm;
        l2 /= sm;
        hit.i = i;
        hit.a = l0;
        hit.b = l1;
        hit.c = l2;
        hit.z = TT[s + 2] * l0 + TT[s + 5] * l1 + TT[s + 8] * l2;
        continue;
      }
      const z = TT[s + 2] * l0 + TT[s + 5] * l1 + TT[s + 8] * l2;
      if (!found || z > best) {
        found = true;
        best = z;
        hit.i = i;
        hit.a = l0;
        hit.b = l1;
        hit.c = l2;
        hit.z = z;
      }
    }
    return found || near < 1e9;
  };
  const X = new Float32Array(n),
    Y = new Float32Array(n),
    Z0 = new Float32Array(n),
    Z = new Float32Array(n),
    ZS = new Float32Array(n),
    CUT = new Float32Array(n),
    RIM = new Float32Array(n),
    SRC = new Float32Array(n * 11);
  const NS = 48,
    cl = new Float32Array(NS + 1),
    chh = new Float32Array(NS + 1);
  for (let i = 0; i <= NS; i++) {
    if (!spanAt(seg, 1 - ax, clamp((i / NS) * LA, LA * 0.01, LA * 0.99), sp)) {
      sp[0] = 0;
      sp[1] = LB;
    }
    cl[i] = sp[0];
    chh[i] = sp[1];
  }
  for (let i = 0; i <= NS; i++) {
    const ref = clamp(i, Math.round(NS * 0.15), Math.round(NS * 0.85));
    if (ref === i) continue;
    if (cl[i] - cl[ref] > 0.12 && cl[i] - cl[ref] > 0) cl[i] = Math.min(cl[i], cl[ref] + 0.02);
    if (chh[ref] - chh[i] > 0.12) chh[i] = Math.max(chh[i], chh[ref] - 0.02);
  }
  const maxOut = o.maxOut ?? K.maxOut,
    maxIn = Math.min(K.maxIn, Math.max(0.012, F.depth * 0.3));
  const eps = Math.min(0.004, LB * 0.02);
  for (let j = 0; j < nr; j++) {
    const b = rows[j];
    if (!spanAt(seg, ax, clamp(b, eps, LB - eps), sp)) return false;
    const lo = sp[0],
      hi = sp[1],
      L = hi - lo;
    if (L < LA * 0.2) return false;
    for (let i = 0; i < nc; i++) {
      const c = cols[i],
        half = LA / 2;
      let a = L >= LA * 0.98 ? (c / LA) * L : c < half ? Math.min(c, (c / LA) * L * 1.0 + 0) : L - (LA - c);
      if (L < LA * 0.98) {
        const e = Math.min(marks[marks.length - 1], L * 0.3);
        a =
          c <= LA / 2
            ? c <= e
              ? c
              : e + ((c - e) / (LA - 2 * e)) * (L - 2 * e)
            : LA - c <= e
              ? L - (LA - c)
              : e + ((c - e) / (LA - 2 * e)) * (L - 2 * e);
      }
      a = clamp(a, 0, L) + lo;
      const k = j * nc + i,
        x = ax ? b : a,
        y = ax ? a : b;
      X[k] = x;
      Y[k] = y;
      if (!look(x, y)) return false;
      Z0[k] = hit.z;
      const t = tris[hit.i] * 3,
        i0 = T[t],
        i1 = T[t + 1],
        i2 = T[t + 2];
      for (let q = 0; q < 3; q++)
        SRC[k * 11 + q] = N0[i0 * 3 + q] * hit.a + N0[i1 * 3 + q] * hit.b + N0[i2 * 3 + q] * hit.c;
      for (let q = 0; q < 8; q++)
        SRC[k * 11 + 3 + q] = A[i0 * 8 + q] * hit.a + A[i1 * 8 + q] * hit.b + A[i2 * 8 + q] * hit.c;
      const f = clamp((a / LA) * NS, 0, NS - 1e-3),
        fi = f | 0,
        ft = f - fi;
      const e0 = a - lo,
        e1 = hi - a,
        e2 = j === 0 ? 0 : Math.max(0, b - mix(cl[fi], cl[fi + 1], ft)),
        e3 = j === nr - 1 ? 0 : Math.max(0, mix(chh[fi], chh[fi + 1], ft) - b);
      const de = Math.min(e0, e1, e2, e3);
      const r = ax ? F.form(x, y, de, e2, e3, e0, e1) : F.form(x, y, de, e0, e1, e2, e3);
      let z = r.h;
      ZS[k] = z;
      if (z > maxOut * 0.75) z = maxOut * 0.75 + maxOut * 0.25 * Math.tanh((z - maxOut * 0.75) / (maxOut * 0.25));
      if (z < -maxIn) z = -maxIn;
      if (z < 0 && F.depth > 0.03 && (i === 0 || j === 0 || i === nc - 1 || j === nr - 1)) z = 0;
      Z[k] = z;
      CUT[k] = r.cut;
      RIM[k] = r.rim;
    }
  }
  const WP = new Float32Array(n * 3),
    WD = new Float32Array(n * 3),
    tmp = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < n; k++) {
    F.unproj(X[k] + u0, Y[k] + v0, Z0[k], tmp);
    WP[k * 3] = tmp[0];
    WP[k * 3 + 1] = tmp[1];
    WP[k * 3 + 2] = tmp[2];
    WD[k * 3] = tmp[3];
    WD[k * 3 + 1] = tmp[4];
    WD[k * 3 + 2] = tmp[5];
  }
  const CV = new Float32Array(n);
  const top = F.n[1] > 0.6,
    gmax = 1.2;
  const r1 = Math.max(1, Math.round(0.05 / step)),
    r2 = Math.max(2, Math.round(0.12 / step));
  const nb0 = F.jd * 0.6;
  const ok = K.occ * (o.occ ?? 1) * (F.kind === 0 ? 0.7 + 0.5 * F.open : 0.85 + 0.3 * F.open);
  const inner0 = F.kind === 0 ? 0.6 : 1;
  const yb = F.c[1] - h / 2,
    yt = F.c[1] + h / 2,
    runK = (x, y) => 0.45 + 1.15 * ss(0.25, 0.75, vn((x + F.run) / 1.7, y * 2.3, 4.1));
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nc; i++) {
      const k = j * nc + i,
        z = ZS[k];
      let occ = 0;
      for (let s = 0; s < 2; s++) {
        const rr = s ? r2 : r1;
        for (let d = 0; d < 8; d++) {
          const ii = i + DX[d] * rr,
            jj = j + DY[d] * rr,
            outside = ii < 0 || jj < 0 || ii >= nc || jj >= nr;
          const q = clamp(jj, 0, nr - 1) * nc + clamp(ii, 0, nc - 1);
          let dist = Math.hypot(X[q] - X[k], Y[q] - Y[k]),
            zo = ZS[q];
          if (outside) {
            dist = Math.max(dist, 0.03) + 0.03;
            zo = Math.max(zo, nb0);
          }
          const sl = (zo - z) / Math.max(dist, 0.015);
          if (sl > 0) occ += sl / Math.sqrt(1 + sl * sl);
        }
      }
      const rk = top ? 1 : Y[k] > h / 2 ? runK(X[k], yt) : runK(X[k], yb);
      CV[k] = clamp(ok * (clamp((occ / 16) * 2.6 * K.cav) * inner0 + 0.6 * RIM[k] * RIM[k]) * rk, 0, 0.75);
      const s = k * 11,
        l = Math.hypot(SRC[s], SRC[s + 1], SRC[s + 2]) || 1;
      SRC[s] /= l;
      SRC[s + 1] /= l;
      SRC[s + 2] /= l;
    }
  const nq = (nr - 1) * (nc - 1),
    QS = new Float32Array(nq * 2);
  const bv = top || F.kind === 3 ? 0 : K.bev * F.bev * (0.7 + 0.5 * F.open) * (o.bev ?? 1),
    bw = 0.035 + F.jw * 0.5;
  let tsum = 0,
    gwt = 0;
  for (let j = 0; j < nr - 1; j++)
    for (let i = 0; i < nc - 1; i++) {
      const a = j * nc + i,
        b = a + 1,
        c = a + nc + 1,
        d = a + nc,
        q = j * (nc - 1) + i;
      const e1x = X[c] - X[a],
        e1y = Y[c] - Y[a],
        e1z = ZS[c] - ZS[a],
        e2x = X[d] - X[b],
        e2y = Y[d] - Y[b],
        e2z = ZS[d] - ZS[b];
      const det = e1x * e2y - e1y * e2x;
      let gx = 0,
        gy = 0;
      if (Math.abs(det) > 1e-9) {
        gx = ((e1z * e2y - e2z * e1y) / det) * K.nrm;
        gy = ((e2z * e1x - e1z * e2x) / det) * K.nrm;
      }
      if (F.kind === 0 && i > 0 && j > 0 && i < nc - 2 && j < nr - 2 && !(CUT[a] + CUT[b] + CUT[c] + CUT[d])) {
        gx *= 0.6;
        gy *= 0.6;
      }
      if (bv > 0) {
        const y = (Y[a] + Y[c]) / 2,
          x = (X[a] + X[c]) / 2,
          hd = 1 - clamp((h - y - F.jw) / bw),
          bd = 1 - clamp((y - F.jw) / bw);
        if (hd > 0) gy -= bv * hd * runK(x, yt);
        else if (bd > 0) gy += bv * bd * runK(x, yb);
      }
      gx += F.tu * K.tiltK;
      gy += F.tv * K.tiltK;
      const gl = Math.hypot(gx, gy);
      if (gl > gmax) {
        gx *= gmax / gl;
        gy *= gmax / gl;
      }
      QS[q * 2] = gx;
      QS[q * 2 + 1] = gy;
      const ar = Math.abs(det);
      tsum += ((CV[a] + CV[b] + CV[c] + CV[d]) / 4) * ar;
      gwt += ar;
    }
  const tmean = gwt ? tsum / gwt : 0;
  const own = F.G.tone * K.tone * (top ? 0.3 : 1);
  const bias = -Math.log2(1 - tmean * 0.85) + K.lift + (o.lift ?? 0) + own;
  const crease = K.crease ?? (F.kind === 1 ? 0.5 : F.chipped ? 0.25 : 9);
  const nb = 2 * (nr + nc - 2);
  O.need(n * 2 + nb * 2);
  O.needI(nq * 6 + nb * 6);
  const ring = (i, j) => (F.kind !== 3 && (i === 0 || j === 0 || i === nc - 2 || j === nr - 2) ? 1 : 0);
  const fr = [0, 0, 0, 0, 0, 0];
  const corner = (i, j, q0) => {
    const k = j * nc + i,
      s = k * 11;
    let gx = 0,
      gy = 0,
      cnt = 0;
    const x0 = QS[q0 * 2],
      y0 = QS[q0 * 2 + 1],
      r0 = ring(q0 % (nc - 1), (q0 / (nc - 1)) | 0);
    for (let dj = -1; dj <= 0; dj++)
      for (let di = -1; di <= 0; di++) {
        const ii = i + di,
          jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nc - 1 || jj >= nr - 1) continue;
        const q = jj * (nc - 1) + ii,
          x = QS[q * 2],
          y = QS[q * 2 + 1];
        if (ring(ii, jj) !== r0 || Math.abs(x - x0) + Math.abs(y - y0) > crease) continue;
        gx += x;
        gy += y;
        cnt++;
      }
    gx /= cnt;
    gy /= cnt;
    const nx = SRC[s],
      ny = SRC[s + 1],
      nz = SRC[s + 2];
    let Ux = F.U[0],
      Uy = F.U[1],
      Uz = F.U[2],
      Vx = F.V[0],
      Vy = F.V[1],
      Vz = F.V[2];
    if (F.cyl) {
      const ex = WP[k * 3] - F.cyl.tx,
        ez = WP[k * 3 + 2] - F.cyl.tz,
        l = Math.hypot(ex, ez) || 1;
      Ux = ez / l;
      Uy = 0;
      Uz = -ex / l;
      Vx = 0;
      Vy = 1;
      Vz = 0;
    }
    const tx = -(Ux * gx + Vx * gy),
      ty = -(Uy * gx + Vy * gy),
      tz = -(Uz * gx + Vz * gy);
    frameOf(nx, ny, nz, fr);
    const m = O.nv;
    emit(
      O,
      em,
      WP[k * 3],
      WP[k * 3 + 1],
      WP[k * 3 + 2],
      WD[k * 3] * Z[k],
      WD[k * 3 + 1] * Z[k],
      WD[k * 3 + 2] * Z[k],
      nx,
      ny,
      nz,
      SRC,
      s + 3,
      CV[k],
      bias + K.cut * CUT[k],
      (tx * fr[0] + ty * fr[1] + tz * fr[2]) * K.slope,
      (tx * fr[3] + ty * fr[4] + tz * fr[5]) * K.slope,
    );
    return m;
  };
  const SH = new Int32Array(n * 2).fill(-1),
    SQ = new Int32Array(n * 2);
  const vert = (i, j, q) => {
    const k = (j * nc + i) * 2;
    for (let e = k; e < k + 2; e++) {
      if (SH[e] < 0) {
        SQ[e] = q;
        return (SH[e] = corner(i, j, q));
      }
      const p = SQ[e];
      if (
        ring(p % (nc - 1), (p / (nc - 1)) | 0) === ring(q % (nc - 1), (q / (nc - 1)) | 0) &&
        Math.abs(QS[p * 2] - QS[q * 2]) + Math.abs(QS[p * 2 + 1] - QS[q * 2 + 1]) <= crease
      )
        return SH[e];
    }
    return SH[k + 1];
  };
  const ccw = (ax === 0) !== !!F.flip;
  const I = O.I;
  const tri = (a, b, c) => {
    I[O.ni++] = a;
    if (ccw) {
      I[O.ni++] = b;
      I[O.ni++] = c;
    } else {
      I[O.ni++] = c;
      I[O.ni++] = b;
    }
  };
  for (let j = 0; j < nr - 1; j++)
    for (let i = 0; i < nc - 1; i++) {
      const a = j * nc + i,
        b = a + 1,
        c = a + nc + 1,
        d = a + nc,
        q = j * (nc - 1) + i;
      const A1 = vert(i, j, q),
        B1 = vert(i + 1, j, q),
        C1 = vert(i + 1, j + 1, q),
        D1 = vert(i, j + 1, q);
      if (Math.abs(Z[a] - Z[c]) <= Math.abs(Z[b] - Z[d])) {
        tri(A1, B1, C1);
        tri(A1, C1, D1);
      } else {
        tri(A1, B1, D1);
        tri(B1, C1, D1);
      }
    }
  const hasBack = F.depth > 0.03,
    back = F.front - Math.max(F.depth, 0.08);
  const loop = [];
  for (let i = 0; i < nc - 1; i++) loop.push(i);
  for (let j = 0; j < nr - 1; j++) loop.push(j * nc + nc - 1);
  for (let i = nc - 1; i > 0; i--) loop.push((nr - 1) * nc + i);
  for (let j = nr - 1; j > 0; j--) loop.push(j * nc);
  const sb = O.nv,
    ctr = [0, 0, 0],
    at = new Float32Array(8);
  {
    const k = ((nr >> 1) * nc + (nc >> 1)) * 3;
    ctr[0] = WP[k];
    ctr[1] = WP[k + 1];
    ctr[2] = WP[k + 2];
  }
  for (let q = 0; q < nb; q++) {
    const k = loop[q],
      s = k * 11,
      p = k * 3;
    const dx = WD[p],
      dy = WD[p + 1],
      dz = WD[p + 2];
    let ox = WP[p] - ctr[0],
      oy = WP[p + 1] - ctr[1],
      oz = WP[p + 2] - ctr[2];
    const dd = ox * dx + oy * dy + oz * dz;
    ox -= dx * dd;
    oy -= dy * dd;
    oz -= dz * dd;
    const l = Math.hypot(ox, oy, oz) || 1;
    ox /= l;
    oy /= l;
    oz /= l;
    const drop = hasBack ? 0 : Math.max(0.03, Z0[k] - back);
    for (let e = 0; e < 8; e++) at[e] = SRC[s + 3 + e];
    const nx = SRC[s],
      ny = SRC[s + 1],
      nz = SRC[s + 2];
    frameOf(nx, ny, nz, fr);
    const t1 = (ox * fr[0] + oy * fr[1] + oz * fr[2]) * 1.2,
      t2 = (ox * fr[3] + oy * fr[4] + oz * fr[5]) * 1.2;
    const deep = clamp((0.25 + 0.4 * F.open) * (o.occ ?? 1) * K.occ * 1.4, 0, 0.75);
    emit(
      O,
      em,
      WP[p],
      WP[p + 1],
      WP[p + 2],
      dx * Z[k],
      dy * Z[k],
      dz * Z[k],
      nx,
      ny,
      nz,
      at,
      0,
      deep * 0.4,
      bias,
      t1,
      t2,
    );
    emit(
      O,
      em,
      WP[p] - dx * drop,
      WP[p + 1] - dy * drop,
      WP[p + 2] - dz * drop,
      0,
      0,
      0,
      nx,
      ny,
      nz,
      at,
      0,
      deep,
      bias,
      t1,
      t2,
    );
  }
  for (let q = 0; q < nb; q++) {
    const a = sb + q * 2,
      b = sb + ((q + 1) % nb) * 2;
    tri(a, a + 1, b + 1);
    tri(a, b + 1, b);
  }
  return (nr - 1) * (nc - 1) * 2 + nb * 2;
}

function frameOf(nx, ny, nz, o) {
  let tx, ty, tz;
  if (Math.abs(ny) < 0.9) {
    const l = Math.hypot(nx, nz) || 1;
    tx = nz / l;
    ty = 0;
    tz = -nx / l;
  } else {
    tx = 1;
    ty = 0;
    tz = 0;
  }
  o[0] = tx;
  o[1] = ty;
  o[2] = tz;
  o[3] = ny * tz - nz * ty;
  o[4] = nz * tx - nx * tz;
  o[5] = nx * ty - ny * tx;
}
export const TILT = 2;

function light(O, m, cav, tone, t1, t2) {
  O.m16[m * 8 + 3] = clamp(tone, -1, 1) * 32767;
  O.mu[m * 4 + 2] = 0;
  O.mb[m * 16 + 8] = clamp(cav) * 255 + 0.5;
  O.mb[m * 16 + 9] = 255;
  O.ms[m * 16 + 12] = Math.round(clamp(t1 / TILT, -1, 1) * 127);
  O.ms[m * 16 + 13] = Math.round(clamp(t2 / TILT, -1, 1) * 127);
}
function emit(O, em, x, y, z, dx, dy, dz, nx, ny, nz, at, s, cav, tone, t1, t2) {
  const m = O.nv++,
    o8 = m * 8,
    o32 = m * 32;
  O.f[o8] = x + dx;
  O.f[o8 + 1] = y + dy;
  O.f[o8 + 2] = z + dz;
  O.f[o8 + 4] = at[s];
  O.f[o8 + 5] = at[s + 1];
  O.u[o8 + 3] = em.sway;
  O.s[o32 + 12] = Math.round(nx * 127);
  O.s[o32 + 13] = Math.round(ny * 127);
  O.s[o32 + 14] = Math.round(nz * 127);
  O.u[o8 + 6] = em.id;
  O.b[o32 + 26] = at[s + 2] + 0.5;
  O.b[o32 + 27] = at[s + 3] + 0.5;
  O.b[o32 + 28] = at[s + 4] + 0.5;
  O.b[o32 + 29] = at[s + 5] + 0.5;
  O.b[o32 + 30] = at[s + 6] + 0.5;
  O.b[o32 + 31] = at[s + 7] + 0.5;
  const k16 = 32767 / DELTA;
  O.m16[o8] = clamp(dx * k16, -32767, 32767);
  O.m16[o8 + 1] = clamp(dy * k16, -32767, 32767);
  O.m16[o8 + 2] = clamp(dz * k16, -32767, 32767);
  O.mu[m * 4 + 3] = 0;
  light(O, m, cav, tone, t1, t2);
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1],
  DY = [0, 0, 1, -1, 1, -1, 1, -1];

function samp(F, arr, x, y) {
  const fx = clamp(x / F.sx, 0, F.gw - 1e-4),
    fy = clamp(y / F.sy, 0, F.gh - 1e-4),
    i = fx | 0,
    j = fy | 0,
    a = fx - i,
    b = fy - j,
    k = j * (F.gw + 1) + i,
    k2 = k + F.gw + 1;
  return (arr[k] * (1 - a) + arr[k + 1] * a) * (1 - b) + (arr[k2] * (1 - a) + arr[k2 + 1] * a) * b;
}

let nvB = 0,
  nwB = 0,
  ntB = 0;
function midV(a, b) {
  const key = a < b ? a * KEY + b : b * KEY + a,
    s = CM.slot(key);
  if (CM.k[s] !== -1) return CM.v[s];
  if (a > b) {
    const t = a;
    a = b;
    b = t;
  }
  grow(nvB + 1);
  const m = nvB++;
  CM.k[s] = key;
  CM.v[s] = m;
  CM.n++;
  const wa = W[a],
    wb = W[b],
    wk = wa < wb ? wa * KEY + wb : wb * KEY + wa,
    e = EM.slot(wk);
  let g = EM.v[e];
  if (g < 0) {
    g = nwB++;
    EM.v[e] = g;
    for (let k = 0; k < 3; k++) G[g * 3 + k] = (G[wa * 3 + k] + G[wb * 3 + k]) / 2;
    GW[g] = (GW[wa] + GW[wb]) / 2;
  }
  W[m] = g;
  for (let k = 0; k < 3; k++) {
    P[m * 3 + k] = G[g * 3 + k];
    N0[m * 3 + k] = (N0[a * 3 + k] + N0[b * 3 + k]) / 2;
  }
  const l = Math.hypot(N0[m * 3], N0[m * 3 + 1], N0[m * 3 + 2]) || 1;
  N0[m * 3] /= l;
  N0[m * 3 + 1] /= l;
  N0[m * 3 + 2] /= l;
  for (let k = 0; k < 8; k++) A[m * 8 + k] = (A[a * 8 + k] + A[b * 8 + k]) / 2;
  return m;
}
let T2 = new Int32Array(3 * 8192);
function subdivide(lenOf, target, maxT) {
  for (let pass = 0; pass < 8; pass++) {
    EM.clear(ntB * 3 + 64);
    CM.clear(ntB * 3 + 64);
    let marked = 0;
    for (let t = 0; t < ntB; t++)
      for (let k = 0; k < 3; k++) {
        const a = W[T[t * 3 + k]],
          b = W[T[t * 3 + ((k + 1) % 3)]];
        const key = a < b ? a * KEY + b : b * KEY + a,
          s = EM.slot(key);
        if (EM.k[s] !== -1) continue;
        EM.k[s] = key;
        if (a !== b && lenOf(a, b) > target) {
          EM.v[s] = -1;
          marked++;
        } else EM.v[s] = -2;
      }
    if (!marked || ntB + marked * 2 > maxT) break;
    if (T2.length < (ntB + marked * 2) * 3) T2 = new Int32Array((ntB + marked * 2) * 6);
    let n = 0;
    const tri = (a, b, c) => {
      T2[n++] = a;
      T2[n++] = b;
      T2[n++] = c;
    };
    const mk = (a, b) => {
      a = W[a];
      b = W[b];
      return EM.v[EM.slot(a < b ? a * KEY + b : b * KEY + a)] !== -2;
    };
    for (let t = 0; t < ntB; t++) {
      let a = T[t * 3],
        b = T[t * 3 + 1],
        c = T[t * 3 + 2];
      const m0 = mk(a, b),
        m1 = mk(b, c),
        m2 = mk(c, a),
        s = m0 + m1 + m2;
      if (!s) {
        tri(a, b, c);
        continue;
      }
      if (s === 3) {
        const ab = midV(a, b),
          bc = midV(b, c),
          ca = midV(c, a);
        tri(a, ab, ca);
        tri(ab, b, bc);
        tri(ca, bc, c);
        tri(ab, bc, ca);
        continue;
      }
      let turn = s === 1 ? (m1 ? 1 : m2 ? 2 : 0) : !m2 ? 2 : !m1 ? 1 : 0;
      while (turn--) {
        const q = a;
        a = b;
        b = c;
        c = q;
      }
      if (s === 1) {
        const ab = midV(a, b);
        tri(a, ab, c);
        tri(ab, b, c);
        continue;
      }
      const bc = midV(b, c),
        ca = midV(c, a);
      if (lenOf(W[a], W[bc]) <= lenOf(W[b], W[ca])) {
        tri(a, b, bc);
        tri(a, bc, ca);
      } else {
        tri(a, b, ca);
        tri(b, bc, ca);
      }
      tri(ca, bc, c);
    }
    const old = T;
    T = T2;
    T2 = old;
    tcap = T.length / 3;
    ntB = n / 3;
  }
}

export function carve(src, o = {}) {
  const K = (o = { ...o, K: { ...TUNE, ...(o.K || {}) } }).K;
  if (o.lod > 1) {
    o.edge = (o.edge ?? K.edge) * o.lod;
    o.maxPer = Math.max(200, (o.maxPer ?? 5000) / (o.lod * o.lod));
  }
  const buf = src.buf,
    g = { b: new Uint8Array(buf), f: new Float32Array(buf), s: new Int8Array(buf), u: new Uint32Array(buf) };
  const { b, f, s, u } = g,
    idx = src.idx,
    ni = idx.length;
  const O = new Out(Math.max(1024, src.nv * 8), Math.max(3072, ni * 8));
  const map = new Int32Array(src.nv).fill(-1);
  const st = {
    blocks: 0,
    carved: 0,
    area: 0,
    srcTris: ni / 3,
    carvedSrc: 0,
    carvedTris: 0,
    edge: 0,
    kinds: [0, 0, 0, 0],
  };
  const copy = (t0, t1) => {
    O.need((t1 - t0) * 3);
    O.needI((t1 - t0) * 3);
    for (let i = t0 * 3; i < t1 * 3; i++) {
      const v = idx[i];
      let m = map[v];
      if (m < 0) {
        m = map[v] = O.nv++;
        for (let k = 0; k < 8; k++) O.u[m * 8 + k] = u[v * 8 + k];
      }
      O.I[O.ni++] = m;
    }
  };
  const runs = splitBlocks(g, idx, ni, o.byTint !== false);
  const loc = new Int32Array(src.nv).fill(-1),
    used = [];
  const q = [0, 0, 0];
  for (let r = 0; r < runs.length; r += 2) {
    const t0 = runs[r],
      t1 = runs[r + 1],
      v0 = idx[t0 * 3],
      raw = b[v0 * 32 + 24],
      mat = raw & 31;
    if ((mat !== 1 && mat !== 2) || t1 - t0 < (o.minTris ?? 4) || (o.skip && o.skip(raw, b, v0, f))) {
      copy(t0, t1);
      continue;
    }
    if (o.heldOnly && !(raw & 32) && b[v0 * 32 + 27] >= 120 && b[v0 * 32 + 26] <= 52) {
      copy(t0, t1);
      continue;
    }
    if (f[v0 * 8 + 1] < -1.5) {
      copy(t0, t1);
      continue;
    }
    st.blocks++;
    const nt = t1 - t0;
    grow(nt * 3 + 16);
    growT(nt + 16);
    nvB = 0;
    nwB = 0;
    ntB = nt;
    used.length = 0;
    WM.clear(nt * 3 + 16);
    for (let i = 0; i < nt * 3; i++) {
      const v = idx[t0 * 3 + i];
      let m = loc[v];
      if (m < 0) {
        m = loc[v] = nvB++;
        used.push(v);
        const x = f[v * 8],
          y = f[v * 8 + 1],
          z = f[v * 8 + 2];
        P[m * 3] = x;
        P[m * 3 + 1] = y;
        P[m * 3 + 2] = z;
        const nx = s[v * 32 + 12] / 127,
          ny = s[v * 32 + 13] / 127,
          nz = s[v * 32 + 14] / 127,
          l = Math.hypot(nx, ny, nz) || 1;
        N0[m * 3] = nx / l;
        N0[m * 3 + 1] = ny / l;
        N0[m * 3 + 2] = nz / l;
        A[m * 8] = f[v * 8 + 4];
        A[m * 8 + 1] = f[v * 8 + 5];
        A[m * 8 + 2] = b[v * 32 + 26];
        A[m * 8 + 3] = b[v * 32 + 27];
        A[m * 8 + 4] = b[v * 32 + 28];
        A[m * 8 + 5] = b[v * 32 + 29];
        A[m * 8 + 6] = b[v * 32 + 30];
        A[m * 8 + 7] = b[v * 32 + 31];
        const kk = hashKey(x, y, z),
          sl = WM.slot(kk);
        if (WM.k[sl] === -1) {
          WM.k[sl] = kk;
          WM.v[sl] = nwB;
          G[nwB * 3] = x;
          G[nwB * 3 + 1] = y;
          G[nwB * 3 + 2] = z;
          nwB++;
        }
        W[m] = WM.v[sl];
      }
      T[i] = m;
    }
    for (const v of used) loc[v] = -1;
    const an = analyse(nt, nvB);
    if (!an) {
      copy(t0, t1);
      continue;
    }
    const c0 = an.C[0];
    const R = rng(
      (Math.floor(G[0] * 37.1) * 73856093) ^
        (Math.floor(G[1] * 41.3) * 19349663) ^
        (Math.floor(G[2] * 39.7) * 83492791) ^
        (b[v0 * 32 + 25] * 7919),
    );
    const dep = extent(c0, nwB);
    let side = 0,
      opp = 0;
    for (let i = 1; i < an.C.length; i++) {
      const c = an.C[i],
        d = c.x * c0.x + c.y * c0.y + c.z * c0.z;
      if (d < -0.7) opp = Math.max(opp, c.a);
      else if (d < 0.5) side = Math.max(side, c.a);
    }
    const single = !o.solid && dep < 0.5 && side < c0.a * 0.6 && !(opp > c0.a * 0.5 && dep > 0.2 && side > c0.a * 0.25);
    const fo = { ...o, mat, seed: b[v0 * 32 + 25], key: keyOf(idx, t0 * 3, t1 * 3, f) };
    const faces = [];
    if (single) {
      const F = c0.y > -0.5 ? buildFace(c0, nt, nwB, nvB, an, true, R, fo) : null;
      if (F) faces.push(F);
    } else
      for (const c of an.C) {
        if (faces.length >= 4 || c.a < c0.a * 0.2 || c.a < 0.08) break;
        if (c.y < -0.5) continue;
        const F = buildFace(c, nt, nwB, nvB, an, false, R, fo);
        if (F) faces.push(F);
      }
    if (!faces.length) {
      copy(t0, t1);
      continue;
    }
    if (faces[0].grid) {
      const F = faces[0],
        em = { sway: u[v0 * 8 + 3] & 0xff000000, id: u[v0 * 8 + 6] & 0xffff };
      const made = gridFace(F, O, em, o);
      if (made) {
        for (let t = 0; t < nt; t++) {
          if (F.on[t]) continue;
          let e = t + 1;
          while (e < nt && !F.on[e]) e++;
          copy(t0 + t, t0 + e);
          t = e;
        }
        st.carved++;
        st.grid = (st.grid || 0) + 1;
        st.area += F.area;
        st.carvedSrc += nt;
        st.carvedTris += made;
        st.kinds[F.kind]++;
        continue;
      }
      const F2 = buildFace(c0, nt, nwB, nvB, an, true, R, { ...fo, grid: false });
      if (!F2) {
        copy(t0, t1);
        continue;
      }
      faces[0] = F2;
    }
    let area = 0;
    for (const F of faces) area += F.area;
    const F0 = faces[0];
    const weight = (F, i) => {
      F.proj(G[i * 3], G[i * 3 + 1], G[i * 3 + 2], q);
      if (F.single) {
        const d0 = Math.min(0.1, F.depth * 0.45),
          d1 = Math.max(d0 + 0.02, F.depth * 0.95);
        return F.depth < 0.03 ? 1 : 1 - ss(d0, d1, F.front - q[2]);
      }
      const x = q[0] - F.u0,
        y = q[1] - F.v0;
      return Math.abs(q[2] - F.front) < 0.07 && x > -0.01 && y > -0.01 && x < F.w + 0.01 && y < F.h + 0.01 ? 1 : 0;
    };
    for (let i = 0; i < nwB; i++) {
      let w = 0;
      for (const F of faces) w = Math.max(w, weight(F, i));
      GW[i] = w;
    }
    let target = (o.edge ?? K.edge) * 1.6;
    const want = Math.min(o.maxPer ?? 6000, Math.max(nt * 2, (area / (target * target * 0.5)) * 2.2 + nt));
    const lenOf = single
      ? (a, c) => {
          if (GW[a] <= 0 && GW[c] <= 0) return 0;
          const dx = G[c * 3] - G[a * 3],
            dy = G[c * 3 + 1] - G[a * 3 + 1],
            dz = G[c * 3 + 2] - G[a * 3 + 2],
            dn = dx * F0.n[0] + dy * F0.n[1] + dz * F0.n[2];
          return Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - dn * dn));
        }
      : (a, c) =>
          GW[a] > 0 && GW[c] > 0
            ? Math.hypot(G[c * 3] - G[a * 3], G[c * 3 + 1] - G[a * 3 + 1], G[c * 3 + 2] - G[a * 3 + 2])
            : 0;
    subdivide(lenOf, target, Math.max(want, nt * 1.5));
    for (let i = 0; i < nwB; i++) {
      let dx = 0,
        dy = 0,
        dz = 0;
      for (const F of faces) {
        const w = weight(F, i);
        if (w <= 0) continue;
        const z = samp(F, F.H, q[0] - F.u0, q[1] - F.v0) * w;
        if (F.cyl) {
          const ex = G[i * 3] - F.cyl.tx,
            ez = G[i * 3 + 2] - F.cyl.tz,
            l = Math.hypot(ex, ez) || 1,
            hl = Math.hypot(F.n[0], F.n[2]);
          dx += (ex / l) * hl * z;
          dy += F.n[1] * z;
          dz += (ez / l) * hl * z;
        } else {
          dx += F.n[0] * z;
          dy += F.n[1] * z;
          dz += F.n[2] * z;
        }
      }
      GD[i * 3] = dx;
      GD[i * 3 + 1] = dy;
      GD[i * 3 + 2] = dz;
    }
    O.need(nvB);
    O.needI(ntB * 3);
    const base = O.nv,
      em = { sway: u[v0 * 8 + 3] & 0xff000000, id: u[v0 * 8 + 6] & 0xffff },
      fr = [0, 0, 0, 0, 0, 0];
    for (let m = 0; m < nvB; m++) {
      const i = W[m],
        x = P[m * 3],
        y = P[m * 3 + 1],
        z = P[m * 3 + 2],
        nx = N0[m * 3],
        ny = N0[m * 3 + 1],
        nz = N0[m * 3 + 2];
      let tone = 0,
        cav = 0,
        s1 = 0,
        s2 = 0,
        F = null,
        bw = 0;
      for (const Fc of faces) {
        const d = nx * Fc.n[0] + ny * Fc.n[1] + nz * Fc.n[2];
        if (d > bw) {
          bw = d;
          F = Fc;
        }
      }
      if (F && bw > 0.45) {
        const w = weight(F, i) * ss(0.45, 0.75, bw);
        if (w > 0) {
          const fu = q[0] - F.u0,
            fv = q[1] - F.v0,
            top = F.n[1] > 0.6,
            kk = top ? 0.6 : 0.85;
          let gx = (samp(F, F.GX, fu, fv) * K.nrm + F.tu * K.tiltK) * w,
            gy = (samp(F, F.GY, fu, fv) * K.nrm + F.tv * K.tiltK) * w;
          const gl = Math.hypot(gx, gy);
          if (gl > 1) {
            gx /= gl;
            gy /= gl;
          }
          let Ux = F.U[0],
            Uy = F.U[1],
            Uz = F.U[2],
            Vx = F.V[0],
            Vy = F.V[1],
            Vz = F.V[2];
          if (F.cyl) {
            const ex = x - F.cyl.tx,
              ez = z - F.cyl.tz,
              l = Math.hypot(ex, ez) || 1;
            Ux = ez / l;
            Uy = 0;
            Uz = -ex / l;
            Vx = 0;
            Vy = 1;
            Vz = 0;
          }
          const tx = -(Ux * gx + Vx * gy),
            ty = -(Uy * gx + Vy * gy),
            tz = -(Uz * gx + Vz * gy);
          frameOf(nx, ny, nz, fr);
          s1 = (tx * fr[0] + ty * fr[1] + tz * fr[2]) * K.slope * kk;
          s2 = (tx * fr[3] + ty * fr[4] + tz * fr[5]) * K.slope * kk;
          const c = clamp(samp(F, F.CV, fu, fv) * 2.4 * K.cav),
            mc = clamp(F.meanCav * 2.4 * K.cav),
            cut = samp(F, F.CUT, fu, fv),
            ok = K.occ * kk * w;
          cav = clamp(c * ok, 0, 0.75);
          tone =
            -Math.log2(1 - mc * ok * 0.85) +
            w * (K.cut * 0.5 * cut + K.lift + (o.lift ?? 0) + (F.single && !top ? F.G.tone * K.tone : 0));
        }
      }
      emit(O, em, x, y, z, GD[i * 3], GD[i * 3 + 1], GD[i * 3 + 2], nx, ny, nz, A, m * 8, cav, tone, s1, s2);
    }
    for (let i = 0; i < ntB * 3; i++) O.I[O.ni++] = base + T[i];
    st.carved++;
    st.area += area;
    st.carvedSrc += nt;
    st.carvedTris += ntB;
    for (const F of faces) st.kinds[F.kind]++;
  }
  if (src.hold) {
    const keep = holdOf(src.hold),
      k16 = DELTA / 32767;
    for (let m = 0; m < O.nv; m++) {
      const o8 = m * 8,
        a = O.m16[o8],
        b2 = O.m16[o8 + 1],
        c = O.m16[o8 + 2];
      if (!(a || b2 || c)) continue;
      const dx = a * k16,
        dy = b2 * k16,
        dz = c * k16,
        x = O.f[o8] - dx,
        y = O.f[o8 + 1] - dy,
        z = O.f[o8 + 2] - dz,
        w = keep(x, y, z);
      if (w >= 1) continue;
      O.m16[o8] = Math.round(a * w);
      O.m16[o8 + 1] = Math.round(b2 * w);
      O.m16[o8 + 2] = Math.round(c * w);
      O.f[o8] = x + O.m16[o8] * k16;
      O.f[o8 + 1] = y + O.m16[o8 + 1] * k16;
      O.f[o8 + 2] = z + O.m16[o8 + 2] * k16;
    }
  }
  return { buf: O.a.slice(0, O.nv * 32), morph: O.m.slice(0, O.nv * 16), idx: O.I.slice(0, O.ni), nv: O.nv, st };
}
function keyOf(idx, a, e, f) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = a; i < e; i++) {
    const v = idx[i],
      p = v * 8,
      x = f[p],
      y = f[p + 1],
      z = f[p + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(0.3, y1 - y0)];
}
function hashKey(x, y, z) {
  const a = Math.round(x * 1000),
    b = Math.round(y * 1000),
    c = Math.round(z * 1000);
  const h1 = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0,
    h2 = (Math.imul(a ^ 0x5bd1e995, 0x85ebca6b) ^ Math.imul(b + 7, 0xc2b2ae35) ^ Math.imul(c + 3, 0x27d4eb2d)) >>> 12;
  return h1 * 1048576 + h2;
}
