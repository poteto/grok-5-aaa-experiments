import * as __onpath from '../../../core/eng/onpath.js';
import { rng, gauss, clamp, sat, ih, vn, fbm, ss, mix } from '../noise.js';
import { meadow } from '../meadow.js';
import { WEAR } from '../../../lib/wear/switch.js';
import { WAKE } from '../../../lib/motion/foliage/wake.js';
import * as GP from '../verge-plants.js';
//
let Mesh_, carpet_, dome_;
const EL = new Map(),
  TAU = 6.2832,
  Z3 = [0, 0, 0],
  QV = Object.assign(new Array(12).fill(0), { root: [0, 0] });
function elastica(t0, soft) {
  const a = Math.round(clamp(t0, 0, 1.6) * 10),
    b = Math.round(clamp(soft, 0, 4) * 4),
    key = a * 32 + b;
  let th = EL.get(key);
  if (th) return th;
  const n = 8,
    B = 4.5 * (b / 4) ** 1.6,
    x = new Float32Array(9),
    nt = new Float32Array(9);
  th = new Float32Array(9).fill(a / 10);
  for (let it = 0; it < 24; it++) {
    for (let i = 0; i < n; i++) x[i + 1] = x[i] + Math.sin((th[i] + th[i + 1]) / 2);
    nt[0] = a / 10;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i; j < n; j++) m += ((x[j] + x[j + 1]) / 2 - x[i]) * (1 - (0.6 * j) / n);
      nt[i + 1] = Math.min(2.9, nt[i] + (B * m) / 512 / (1.15 - (0.8 * i) / n));
    }
    for (let i = 1; i <= n; i++) th[i] += (nt[i] - th[i]) * 0.3;
  }
  EL.set(key, th);
  return th;
}
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dir = (az, t) => [Math.sin(t) * Math.cos(az), Math.cos(t), Math.sin(t) * Math.sin(az)];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
class G {
  constructor(Mesh, seed, lod) {
    this.m = new Mesh();
    this.R = rng(seed * 17 + 3);
    this.Q = rng(seed * 29 + 11);
    this.lod = lod;
    this.wk = [1.1, 1.6, 2.4][lod];
    this.ctr = [0, -0.2, 0];
    this.top = 0.5;
    this.fl = [0.08, 0.14, 0.3][lod];
    this.flex = 0.7;
    this.v = seed % 4;
  }
  graft(src, fn, keep = 1, drop = null) {
    const m = this.m,
      V = src.v,
      I = src.i,
      map = new Int32Array(src.n).fill(-1),
      rug = src.rug || 0;
    let comp = 0,
      end = -1,
      on = true;
    for (let t = 0; t < I.length; t += 3) {
      const lo = Math.min(I[t], I[t + 1], I[t + 2]);
      if (lo > end) {
        comp++;
        on = t < rug || ((keep >= 1 || ih(comp, 3, 77) < keep) && !(drop && drop(V, lo * 12)));
      }
      end = Math.max(end, I[t], I[t + 1], I[t + 2]);
      if (!on) continue;
      for (let e = 0; e < 3; e++) {
        const i = I[t + e];
        if (map[i] < 0) {
          const o = i * 12,
            q = QV;
          for (let j = 0; j < 11; j++) q[j] = V[o + j];
          q.part = V[o + 11] | 0;
          q.rnd = V[o + 11] - q.part;
          q.comp = comp;
          q.root[0] = src.r[i * 3];
          q.root[1] = src.r[i * 3 + 1];
          fn(q);
          map[i] = m.n++;
          m.v.push(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q.part + 0.99 * sat(q.rnd));
          m.r.push(src.r[i * 3], src.r[i * 3 + 1], src.r[i * 3 + 2]);
        }
        m.i.push(map[i]);
      }
      if (t + 3 === rug) m.rug = m.i.length;
    }
  }
  n(a, b, c) {
    return [a, b, c][this.lod];
  }
  ao(p, t) {
    return clamp(this.fl + (1 - this.fl) * Math.pow(sat(p[1] / this.top), 1.1) * (0.6 + 0.4 * t), 0, 1);
  }
  nm(p, d) {
    const c = this.ctr;
    return nrm([p[0] - c[0] + d[0] * 0.15, (p[1] - c[1]) * 0.8 + 0.08, p[2] - c[2] + d[2] * 0.15]);
  }
  stem(p, az, t0, soft, len, w, part, rnd, o = {}) {
    const th = elastica(t0, soft),
      sg = o.sg || this.n(3, 2, soft > 1.1 ? 2 : 1),
      m = this.m,
      pts = [p],
      j = this.R(),
      tw = az + 1.57 + (j - 0.5) * 2.4,
      tip = o.tip || 0;
    const curl = o.curl ?? (((j * 7.3) % 1) - 0.5) * 1.2,
      fx = (o.fx ?? 1) * this.flex,
      f0 = o.f0 || 0.05;
    let prev = -1,
      a = az,
      q = p;
    for (let k = 0; k <= sg; k++) {
      const t = k / sg,
        d = dir(a, th[Math.min(8, Math.round(t * 8))]),
        n = this.nm(q, d),
        A = o.ao ? o.ao(t) : this.ao(q, t),
        f = f0 + fx * t;
      if (k === sg && !tip) {
        const i = m.vert(q, Z3, n, f, A, part, rnd);
        m.i.push(prev, prev + 1, i);
        break;
      }
      const hw = w * this.wk * (tip + (1 - tip) * (1 - 0.6 * t)),
        sx = Math.cos(tw + t) * hw,
        sz = Math.sin(tw + t) * hw;
      const i = m.vert(q, [-sx, -hw * 0.2, -sz], n, f, A, part, rnd);
      m.vert(q, [sx, hw * 0.2, sz], n, f, A, part, rnd);
      if (k) m.i.push(prev, prev + 1, i + 1, prev, i + 1, i);
      prev = i;
      if (k < sg) {
        const sub = sg < 3 ? 3 : 1,
          ds = len / sg / sub;
        let x = q[0],
          y = q[1],
          z = q[2];
        for (let u = 0; u < sub; u++) {
          const tt = (k + (u + 0.5) / sub) / sg,
            ang = Math.min(2.9, th[Math.min(8, (tt * 8) | 0)] + (o.kink && tt > 0.4 ? o.kink : 0)),
            sn = Math.sin(ang) * ds;
          x += sn * Math.cos(a);
          y += Math.cos(ang) * ds;
          z += sn * Math.sin(a);
          a += curl / sg / sub;
        }
        q = [x, y < 0.015 ? 0.015 + 0.03 * j : y, z];
        pts.push(q);
      }
    }
    return pts;
  }
  at(P, t) {
    const f = sat(t) * (P.length - 1),
      i = Math.min(P.length - 2, f | 0);
    return lerp(P[i], P[i + 1], f - i);
  }
  leaf(p, d, len, w, part, rnd, f = 0.4, A, roll = 0) {
    const m = this.m,
      k = this.n(1, 1.2, 1.4);
    len *= k;
    w *= k;
    d = nrm(d);
    let s = nrm([d[2] + roll * 0.3, roll, -d[0]]);
    const c = add(p, d, len * 0.45),
      n = this.nm(c, d);
    A ??= this.ao(c, 0.8);
    const o = (v, q) => [v[0] * q, v[1] * q, v[2] * q],
      i = m.n;
    m.vert(c, o(d, -len * 0.45), n, f, A * 0.8, part, rnd);
    m.vert(c, o(s, w), n, f, A, part, rnd);
    m.vert(c, o(d, len * 0.6), n, f, Math.min(1, A * 1.1), part, rnd);
    m.i.push(i, i + 1, i + 2);
    if (this.lod < 2 || w > 0.02) {
      m.vert(c, o(s, -w), n, f, A, part, rnd);
      m.i.push(i, i + 2, i + 3);
    }
  }
  head(P, len, w, rnd, part = 3, open = 0) {
    const a = this.at(P, 1 - len),
      b = P[P.length - 1],
      d = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
      L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const f = 0.05 + this.flex,
      N = open ? this.n(7, 3, 1) : this.n(2, 1, 1);
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + rnd * 6,
        u = open ? i / N : 0,
        p = lerp(a, b, u * 0.8);
      const e = open && N > 1 ? add(d, [Math.cos(az) * open, -0.3 * open, Math.sin(az) * open]) : d;
      const m = this.m,
        k = this.n(0.8, 1.0, 1.3) * (open && N === 1 ? 1.5 : 1),
        l = open && N > 1 ? L * 0.5 : L,
        c = add(p, e, l * 0.5),
        s = [Math.cos(az) * w * k, 0, Math.sin(az) * w * k],
        n = this.nm(c, e),
        j = m.n;
      m.vert(c, [(-e[0] * l) / 2, (-e[1] * l) / 2, (-e[2] * l) / 2], n, f, 0.8, part, rnd);
      m.vert(c, s, n, f, 1, part, rnd);
      m.vert(c, [(e[0] * l) / 2, (e[1] * l) / 2, (e[2] * l) / 2], n, f, 1, part, rnd);
      m.vert(c, [-s[0], 0, -s[2]], n, f, 1, part, rnd);
      m.i.push(j, j + 1, j + 2, j, j + 2, j + 3);
    }
  }
  spots(N, rad = 0.85, gap = 0.3, lo = 0.55) {
    const R = this.Q,
      C = [];
    for (let i = 0; i < 300 && C.length < N; i++) {
      const a = R() * TAU,
        r = C.length ? rad * Math.sqrt(0.1 + 0.9 * R()) : 0.2 * R(),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        s = C.length ? lo + (1.05 - lo) * R() : 1.15;
      if (C.every((c) => Math.hypot(c[0] - x, c[1] - z) > gap * (c[2] + s))) C.push([x, z, s, R()]);
    }
    return C;
  }
  set(x, z, top, tone) {
    this.ctr = [x, -0.1, z];
    this.top = top;
    this.m.stem = [x, z, tone];
  }
  tuft(x, z, H, n, o = {}) {
    const R = this.R,
      { spread, soft, tone, lean, la } = o,
      r = 0.08,
      locks = 7;
    const L = Array.from({ length: locks }, (_, i) => {
      const a = ((i + 1.5 * R()) / locks) * TAU,
        e = 0.2 + 0.8 * R();
      return [
        Math.cos(a) * e + Math.cos(la) * lean,
        Math.sin(a) * e + Math.sin(la) * lean,
        0.75 + 0.4 * R(),
        R() < 0.35 ? 0.7 : 0.1,
        R() * 0.35,
        0.75 + 0.5 * R(),
      ];
    });
    for (let i = 0; i < n; i++) {
      const [lx, lz, ll, al, lt, ls] = L[i % locks],
        q = R(),
        q2 = R(),
        bx = x + lx * r + (q - 0.5) * r * 0.6,
        bz = z + lz * r + (q2 - 0.5) * r * 0.6;
      this.m.stem = [bx, bz, tone + lt];
      this.stem(
        [bx, -0.04, bz],
        Math.atan2(lz, lx) + (q - 0.5) * 1.3,
        0.08 + spread * Math.hypot(lx, lz) * (0.6 + 0.8 * q2),
        soft * ls * (0.75 + 0.5 * R()),
        H * ll * (0.7 + 0.55 * R()),
        0.005 * (0.7 + 0.6 * q),
        R() < al ? 1 : 0,
        sat(tone * 0.8 + lt + 0.2 * R()),
        { kink: R() < 0.15 ? 0.7 + R() : 0 },
      );
    }
  }
  skirt(x, z, H, n) {
    const R = this.R;
    for (let i = 0; i < n; i++) {
      const a = R() * TAU;
      this.m.stem = [x, z, a];
      this.stem([x, 0.02, z], a, 1.0 + 0.4 * R(), 1.6, H * (0.5 + 0.4 * R()), 0.006, 1, R() * 0.5, {
        sg: this.n(2, 2, 1),
        fx: 0.3,
        ao: (t) => 0.25 + 0.3 * t,
      });
    }
  }
}
const MEMO = new Map(),
  memo = (key, f) => {
    let m = MEMO.get(key);
    if (!m) MEMO.set(key, (m = f()));
    return m;
  };
const MDW = (s, l) => memo('m' + (s % 4) + l, () => meadow(Mesh_, 40 + (s % 4), l, carpet_, dome_)),
  SWD = (s, l) => memo('s' + (s % 3) + l, () => GP.sward(Mesh_, 5 + (s % 3), l, carpet_));
const isDome = (V, o) => V[o + 3] === 0 || (V[o + 3] === 0.3 && V[o + 1] > 0.05);
const isLeaf = (V, o) => V[o + 3] === 0.3 && V[o + 1] > 0.05;
let BD = 0;
const near = (C, q) => {
  let b = C[0];
  BD = 9;
  for (const c of C) {
    const d = Math.hypot(q.root[0] - c[0], q.root[1] - c[1]);
    if (d < BD) {
      BD = d;
      b = c;
    }
  }
  return b;
};
const lean = (q, n, t) => {
  for (let i = 0; i < 3; i++) q[8 + i] += (n[i] - q[8 + i]) * t;
};
const thin = (q, k) => {
  q[4] *= k;
  q[5] *= k;
  q[6] *= k;
};
function mixIn(g, src, keep, rot, fn) {
  const c = Math.cos(rot),
    s = Math.sin(rot),
    rug = g.m.rug;
  g.graft(
    { v: src.v, r: src.r, n: src.n, i: src.i.slice(src.rug || 0), rug: 0 },
    (q) => {
      const x = q[0],
        z = q[2],
        ox = q[4],
        oz = q[6],
        nx = q[8],
        nz = q[10];
      q[0] = x * c - z * s;
      q[2] = x * s + z * c;
      q[4] = ox * c - oz * s;
      q[6] = ox * s + oz * c;
      q[8] = nx * c - nz * s;
      q[10] = nx * s + nz * c;
      fn(q);
    },
    keep,
    isDome,
  );
  g.m.rug = rug;
}
const bedq = (q, lod) => {
  q[7] *= lod === 2 ? 0.75 : 0.85;
  q.rnd = 0.3 + 0.4 * q.rnd;
};
const under = (g, seed, sy, keep, rug = false) => {
  const f = (q) => {
    if (q.part === 7) {
      q[1] *= 0.7;
      bedq(q, g.lod);
      return;
    }
    q[1] *= sy;
    q[5] *= sy;
    q.part = q.part === 1 && ih(q.comp, 4, 9) < 0.4 ? 0 : 1;
  };
  if (rug) g.graft(SWD(seed, g.lod), f, keep);
  else mixIn(g, SWD(seed, g.lod), keep, seed, f);
};
function wire(g, x, z, az, tilt, len, w, part, rnd, n, a0, a1, arch = 0.3) {
  const m = g.m,
    cx = Math.cos(az),
    cz = Math.sin(az),
    out = Math.sin(tilt) * len,
    up = Math.cos(tilt) * len,
    tw = az + 1.57 + (rnd - 0.5) * 2.5,
    sx = Math.cos(tw) * w,
    sz = Math.sin(tw) * w;
  m.stem = [x, z, rnd];
  const i = m.vert([x, -0.04, z], [-sx, 0, -sz], n, 0.05, a0, part, rnd);
  m.vert([x, -0.04, z], [sx, 0, sz], n, 0.05, a0, part, rnd);
  if (arch > 0.5) {
    const p = [x + cx * out * 0.4, up * 0.72, z + cz * out * 0.4],
      am = (a0 + a1 * 2) / 3;
    m.vert(p, [-sx * 0.75, 0, -sz * 0.75], n, 0.35, am, part, rnd);
    m.vert(p, [sx * 0.75, 0, sz * 0.75], n, 0.35, am, part, rnd);
    m.vert([x + cx * out * 1.25, up * 0.82, z + cz * out * 1.25], Z3, n, 0.6, a1, part, rnd);
    m.i.push(i, i + 1, i + 3, i, i + 3, i + 2, i + 2, i + 3, i + 4);
    return;
  }
  m.vert([x + cx * out, up, z + cz * out], Z3, n, 0.55, a1, part, rnd);
  m.i.push(i, i + 1, i + 2);
}
const HABIT = [
  [7, 0.9, 0.05, 0.25, 0.45],
  [9, 0.8, 0.2, 0.3, 0.6],
  [6, 1.0, 0.12, 0.3, 0.5],
  [10, 0.7, 0, 0.4, 0.7],
];
function bunch(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    v = g.v,
    [nc, ga, ar, fs, hd] = HABIT[v],
    C = g.spots(nc, 0.82, 0.27, 0.6);
  for (const c of C) {
    const a = g.Q() * TAU,
      l = 0.3 * g.Q();
    c.push(Math.cos(a) * l, Math.sin(a) * l);
  }
  g.graft(
    MDW(v, lod),
    (q) => {
      if (q.part === 7) {
        bedq(q, lod);
        return;
      }
      const b = near(C, q),
        bd = BD;
      const w = sat(1.3 - bd * 1.8),
        k = 1 + ga * (0.62 + 0.48 * w * b[2] - 1),
        pull = 0.32 * w * ga,
        y = Math.max(0, q[1]);
      const dx = q[0] - q.root[0],
        dz = q[2] - q.root[1];
      q[0] += (b[0] - q.root[0]) * pull + y * b[4] + dx * ar;
      q[2] += (b[1] - q.root[1]) * pull + y * b[5] + dz * ar;
      q[1] *= k * (1 - 0.3 * ar);
      const n = nrm([q[0] - b[0], (q[1] - 0.05) * 0.8 + 0.08, q[2] - b[1]]);
      lean(q, n, 0.7 * ga * w);
      q.rnd = q.rnd * 0.55 + b[3] * 0.45;
      q[7] = sat(q[7] * (1 + ga * (0.4 * w - 0.3)) + 0.03);
      if (q.part === 3 && b[3] < hd) q.part = 0;
      if (q.part === 0 && b[3] > 0.7 && ih(q.comp, 1, 5) < 0.55) q.part = 1;
      thin(q, lod === 2 ? 0.8 : 0.85);
    },
    1 - fs * 0.6,
    isDome,
  );
  mixIn(g, SWD(v, lod), fs, v * 1.7, (q) => {
    q[1] *= 0.75;
    q[5] *= 0.75;
    if (q.part === 3) q.part = 0;
    thin(q, 0.85);
  });
  for (let i = 0; i < 4; i++) {
    const [x, z, s, t] = C[i];
    if (t < hd - 0.2) continue;
    g.set(x, z, 0.6, t);
    for (let j = 0; j < g.n(3, 3, 2); j++) {
      const a = g.R() * TAU;
      g.m.stem = [x, z, t + j * 0.1];
      g.head(
        g.stem([x, -0.03, z], a, 0.15 + 0.35 * g.R(), 1.0, 0.62 * s + 0.15 * g.R(), 0.003, 1, t, {
          tip: 0.5,
          sg: g.n(2, 2, 1),
        }),
        0.16,
        0.007,
        g.R(),
        3,
        0.3,
      );
    }
  }
  return g.m;
}
function turf(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod);
  g.graft(
    SWD(g.v + 1, lod),
    (q) => {
      if (q.part === 7) {
        q[1] *= 0.5;
        bedq(q, lod);
        return;
      }
      q[1] *= 0.7;
      q[5] *= 0.8;
      if (q.part === 3) q.part = 1;
      q[7] = 0.08 + 0.88 * q[7];
      thin(q, 0.9);
    },
    0.8,
  );
  mixIn(g, MDW(g.v + 1, lod), lod === 2 ? 0.5 : 0.35, 1.3 + g.v, (q) => {
    q[1] *= 0.66;
    q[5] *= 0.8;
    if (q.part === 3) q.part = 1;
    thin(q, 0.85);
  });
  return g.m;
}
function field(Mesh, seed, lod, low) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    C = g.spots(low ? 13 : 10, 0.88, 0.22, 0.55),
    N = g.n(300, 160, 72),
    wsum = C.reduce((a, c) => a + c[2] * c[2], 0);
  mixIn(g, MDW(g.v + (low ? 2 : 0), lod), lod === 2 ? 0.72 : 0.8, 1 + g.v * 2, (q) => {
    const b = near(C, q),
      bd = BD;
    const w = sat(1.25 - bd * 2.2);
    q[1] *= (low ? 0.78 : 1) * (0.8 + 0.35 * w * b[2]);
    const n = nrm([q[0] - b[0], q[1] * 0.8 + 0.15, q[2] - b[1]]);
    lean(q, n, 0.5);
    q.rnd = q.rnd * 0.5 + b[3] * 0.5;
    q[7] = sat(q[7] * (0.7 + 0.45 * w));
    if (q.part === 3) q.part = 0;
    thin(q, lod === 2 ? 0.74 : 0.8);
  });
  for (const [x, z, s, t] of C) {
    const H = (low ? 0.44 : 0.58) * (0.6 + 0.55 * s),
      n = Math.round((N * s * s) / wsum),
      la = R() * TAU,
      lean = 0.5 * R(),
      alt = t > 0.7 ? 0.6 : 0.12,
      r = 0.14 * s + 0.06;
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        rr = Math.sqrt(R()),
        q = R(),
        q2 = R(),
        bx = x + Math.cos(a) * r * rr,
        bz = z + Math.sin(a) * r * rr;
      const dx = Math.cos(a) * (0.5 + rr) + Math.cos(la) * lean + (q - 0.5) * 1.4,
        dz = Math.sin(a) * (0.5 + rr) + Math.sin(la) * lean + (q2 - 0.5) * 1.4;
      const nn = nrm([dx * 0.6 + x * 0.3, 0.7 + 0.3 * q, dz * 0.6 + z * 0.3]);
      wire(
        g,
        bx,
        bz,
        Math.atan2(dz, dx),
        0.3 + 0.8 * rr * (0.5 + 0.8 * q),
        H * (0.7 + 0.6 * R()),
        g.n(0.006, 0.0088, 0.0125) * (0.75 + 0.5 * q2),
        R() < alt ? 1 : 0,
        sat(t * 0.6 + q * 0.4),
        nn,
        0.25 + 0.1 * q2,
        0.65 + 0.3 * q * (0.6 + 0.4 * s),
        R() < 0.75 ? 1 : 0.3,
      );
    }
  }
  return g.m;
}
function bunch3(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    C = g.spots([5, 4, 6, 5][g.v], 0.75, 0.36, 0.6);
  g.graft(
    MDW(g.v, lod),
    (q) => {
      if (q.part === 7) return;
      const b = near(C, q),
        bd = BD;
      const w = sat(1.3 - bd * 1.6),
        k = 0.6 + 0.5 * w * b[2],
        pull = 0.3 * w;
      q[0] += (b[0] - q.root[0]) * pull;
      q[2] += (b[1] - q.root[1]) * pull;
      q[1] *= k;
      const n = nrm([q[0] - b[0], (q[1] - 0.05) * 0.8 + 0.05, q[2] - b[1]]);
      lean(q, n, 0.7 * w);
      q.rnd = q.rnd * 0.5 + b[3] * 0.5;
      q[7] = sat(q[7] * (0.7 + 0.4 * w));
      if (q.part === 3 && b[3] < 0.6) q.part = 0;
      if (q.part === 0 && b[3] > 0.7 && ih(q.comp, 1, 5) < 0.6) q.part = 1;
      thin(q, 0.95);
    },
    0.9,
    isLeaf,
  );
  return g.m;
}
function turf3(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod);
  g.graft(
    MDW(3, lod),
    (q) => {
      if (q.part === 7) return;
      q[1] *= 0.68;
      q[5] *= 0.8;
      q[4] *= 1.1;
      q[6] *= 1.1;
      if (q.part === 3) q.part = 1;
    },
    0.9,
    isLeaf,
  );
  return g.m;
}
function reed(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    C = g.spots(10, 0.88, 0.2, 0.55);
  g.flex = 0.8;
  under(g, seed, 0.68, 0.5, lod === 2);
  for (const [x, z, s, t] of C) {
    const H = 0.78 * (0.6 + 0.5 * s),
      la = R() * TAU;
    g.set(x, z, H * 0.85, t);
    g.ctr = [x, H * 0.05, z];
    const nc = Math.round(g.n(16, 11, 7) * (0.55 + 0.55 * s));
    for (let i = 0; i < nc; i++) {
      const a = R() * TAU,
        q = R(),
        lx = Math.cos(a) + Math.cos(la) * 0.4,
        lz = Math.sin(a) + Math.sin(la) * 0.4,
        bx = x + Math.cos(a) * 0.14 * q,
        bz = z + Math.sin(a) * 0.14 * q;
      g.m.stem = [bx, bz, t + q * 0.3];
      const P = g.stem(
        [bx, -0.04, bz],
        Math.atan2(lz, lx) + (q - 0.5) * 0.7,
        0.1 + 0.4 * R(),
        0.8 + 0.75 * R(),
        H * (0.65 + 0.5 * R()),
        0.0052,
        R() < (t > 0.7 ? 0.55 : 0.18) ? 1 : 0,
        sat(t * 0.55 + q * 0.45),
        { tip: 0.3, kink: R() < 0.1 ? 1.1 : 0, ao: (u) => 0.1 + 0.85 * u },
      );
      if (i % 5 === 0) g.head(P, 0.12, 0.007, q);
      if (lod === 2 && i % 2 === 1)
        g.stem([bx, -0.04, bz], a + 1, 0.4 + 0.3 * q, 1.6, H * 0.7, 0.006, t > 0.75 ? 1 : 0, sat(t * 0.6 + q * 0.3), {
          sg: 1,
          ao: (u) => 0.1 + 0.6 * u,
        });
      if (lod < 2 && i % 4 === 1)
        g.stem(g.at(P, 0.35 + 0.2 * q), a + 2, 0.6, 1.8, 0.25, 0.005, 0, q, { sg: 1, f0: 0.35, fx: 0.5 });
    }
  }
  return g.m;
}
function oats(Mesh, seed, lod, open) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    C = g.spots(open ? 6 : 9, 0.85, 0.24, 0.6);
  g.flex = 0.9;
  if (!open) under(g, seed, 0.8, 0.55, lod === 2);
  for (const [x, z, s, t] of C) {
    const H = 0.85 * (0.6 + 0.5 * s),
      la = R() * TAU;
    g.set(x, z, 0.6, t);
    for (let i = 0; i < g.n(9, 7, 5) * (open ? 0.8 : 0.5 + 0.7 * t); i++) {
      const a = R() * TAU,
        q = R(),
        lx = Math.cos(a) + Math.cos(la) * 0.6,
        lz = Math.sin(a) + Math.sin(la) * 0.6,
        bx = x + Math.cos(a) * 0.16 * q,
        bz = z + Math.sin(a) * 0.16 * q;
      g.m.stem = [bx, bz, q];
      const P = g.stem(
        [bx, -0.04, bz],
        Math.atan2(lz, lx),
        0.1 + 0.3 * R(),
        0.7 + 0.7 * R(),
        H * (0.75 + 0.35 * q),
        0.0033,
        0,
        sat(t * 0.5 + q * 0.5),
        { tip: 0.5, sg: g.n(3, 2, 1), kink: R() < 0.08 ? 1.3 : 0, ao: (u) => 0.2 + 0.7 * u },
      );
      g.head(P, 0.2, 0.0075, sat(t * 0.5 + q * 0.5), q < 0.4 ? 0 : 3, t < 0.5 ? 0.25 : 0.45);
    }
  }
  return g.m;
}
function forbs(Mesh, seed, lod, o) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    C = g.spots(o.groups || 5, 0.75, 0.3);
  g.flex = 0.7;
  if (!o.open) under(g, seed, 0.72, 0.7);
  for (const [x, z, s, t] of C) {
    g.set(x, z, 0.45, t);
    for (let i = 0; i < Math.round(o.n * s * g.n(1, 0.75, o.open ? 0.7 : 0.5) * (o.open ? 1.2 : 1)); i++) {
      const a = R() * TAU,
        q = R(),
        H = o.h * (0.6 + 0.5 * s) * (0.75 + 0.35 * q),
        tone = sat(t * 0.6 + q * 0.4);
      g.top = H;
      g.m.stem = [x, z, tone];
      const P = g.stem(
        [x + Math.cos(a) * 0.18 * q, -0.04, z + Math.sin(a) * 0.18 * q],
        a,
        0.05 + 0.3 * R(),
        0.5,
        H,
        0.005,
        2,
        tone,
        { tip: 0.5, sg: g.n(3, 2, 1), kink: R() < 0.07 ? 1.1 : 0 },
      );
      const nl = g.n(o.nl, o.nl >> 1, 3);
      for (let j = 0; j < nl; j++) {
        const u = j / nl,
          tt = 0.25 + (o.to - 0.25) * u;
        g.leaf(
          g.at(P, tt),
          dir(j * 2.4 + a, 0.8 + 0.6 * R()),
          o.ll * (1.1 - 0.5 * u),
          o.lw * 0.9,
          R() < 0.15 ? 1 : 0,
          sat(tone + (R() - 0.5) * 0.3),
          0.05 + 0.7 * tt,
          undefined,
          R() - 0.5,
        );
      }
      o.top(g, P, H, a, tone);
    }
  }
  return g.m;
}
const fireweed = (M, s, l) =>
  forbs(M, s, l, {
    n: 5,
    h: 0.95,
    nl: 14,
    ll: 0.12,
    lw: 0.018,
    to: 0.75,
    top(g, P, H, a, t) {
      const N = g.n(9, 5, 3);
      for (let j = 0; j < N; j++) {
        const u = j / N,
          p = g.at(P, 0.74 + 0.26 * u),
          d = dir(j * 2.4 + a, 0.7);
        g.leaf(p, d, 0.1 * (1.1 - 0.5 * u), 0.008, 0, t, 0.7, 0.9);
        if (g.R() < 0.6) g.leaf(add(p, d, 0.05), add(d, [0, 0.8, 0]), 0.045, 0.014, 3, g.R(), 0.7, 1, 0.8);
      }
    },
  });
const goldenrod = (M, s, l, open) =>
  forbs(M, s, l, {
    open,
    groups: 4,
    n: 4,
    h: 0.7,
    nl: 12,
    ll: 0.1,
    lw: 0.018,
    to: 0.8,
    top(g, P, H, a, t) {
      const N = g.n(8, 6, 4);
      for (let j = 0; j < N; j++) {
        const u = j / N;
        g.leaf(
          g.at(P, 0.76 + 0.24 * u),
          dir(j * 2.4 + a, 1.0 - 0.7 * u),
          0.11 * (1 - 0.6 * u),
          0.02,
          3,
          sat(t + (g.R() - 0.5) * 0.4),
          0.7,
          0.7 + 0.3 * u,
          0.5,
        );
      }
    },
  });
const aster = (M, s, l) =>
  forbs(M, s, l, {
    open: 1,
    n: 4,
    h: 0.55,
    nl: 8,
    ll: 0.09,
    lw: 0.018,
    to: 0.7,
    top(g, P, H, a, t) {
      for (let j = 0; j < g.n(5, 4, 3); j++) {
        const p = add(g.at(P, 0.8 + 0.2 * g.R()), [gauss(g.R) * 0.07, 0.03 * g.R(), gauss(g.R) * 0.07]);
        g.leaf(p, dir(j * 2.4, 1.0), g.n(0.036, 0.042, 0.048), g.n(0.016, 0.02, 0.022), 3, g.R(), 0.7, 1, 0.5);
      }
    },
  });
function bracken(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R;
  g.flex = 0.5;
  under(g, seed, 0.7, 0.5);
  for (const [x, z, s, t] of g.spots(6, 0.8, 0.26, 0.6)) {
    const H = 0.48 * (0.6 + 0.5 * s);
    g.set(x, z, H, t);
    g.ctr = [x, -0.05, z];
    for (let i = 0; i < g.n(5, 5, 4); i++) {
      const a = R() * TAU,
        h = H * (0.7 + 0.5 * R()),
        pt = R() < 0.15 ? 1 : 0;
      g.m.stem = [x, z, t];
      const P = g.stem(
          [x + Math.cos(a) * 0.08, -0.03, z + Math.sin(a) * 0.08],
          a,
          0.2 + 0.5 * R(),
          0.9,
          h,
          0.004,
          2,
          t,
          { tip: 0.5, sg: 1 },
        ),
        nl = g.n(10, 7, 5);
      for (let j = 0; j < nl; j++) {
        const u = (j + R()) / nl;
        g.leaf(
          g.at(P, 0.25 + 0.75 * u),
          dir(j * 2.4 + a, 0.7 + 0.8 * R()),
          0.085 * (1.1 - 0.4 * u),
          0.02,
          pt,
          sat(t * 0.7 + 0.3 * R()),
          0.1 + 0.4 * u,
          0.3 + 0.65 * u,
          R() - 0.5,
        );
      }
    }
  }
  return g.m;
}
function heath(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R;
  under(g, seed, 0.6, 0.5);
  g.flex = 0.3;
  for (const [x, z, s, t] of g.spots(4, 0.75, 0.36, 0.6)) {
    const r = 0.3 * s,
      h = 0.42 * s,
      part = t < 0.25 ? 1 : 0;
    g.set(x, z, h, t);
    g.ctr = [x, 0, z];
    const nt = g.n(14, 13, 9);
    for (let i = 0; i < nt; i++) {
      const a = i * 2.4 + R(),
        el = 0.1 + 1.3 * Math.sqrt((i + 0.5) / nt),
        d = dir(a, el),
        e = 0.8 + 0.35 * R(),
        c = [x + d[0] * r * e, h * (0.2 + 0.8 * d[1]) * e, z + d[2] * r * e],
        q = R();
      for (let j = 0; j < g.n(12, 8, 6); j++)
        g.leaf(
          add(c, [gauss(R), gauss(R) * 0.7, gauss(R)], 0.06 * s + 0.02),
          dir(R() * TAU, 0.4 + R() * 1.4),
          0.058,
          0.02,
          R() < 0.1 ? 1 - part : part,
          sat(t * 0.4 + q * 0.45 + R() * 0.15),
          0.3,
          clamp(0.3 + 0.55 * d[1] * e + 0.2 * (q - 0.5), 0.15, 0.9),
          R() - 0.5,
        );
    }
  }
  return g.m;
}
function sprig(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    C = g.spots(7, 0.9, 0.32, 0.55);
  C.forEach(([x, z, s, t], ci) => {
    const H = 0.38 * s;
    g.set(x, z, H, t);
    g.ctr = [x, -0.08, z];
    if (ci === 1 || ci === 3) {
      for (let i = 0; i < 3; i++) {
        const a = R() * TAU,
          h = H * (1.1 + 0.5 * R());
        g.m.stem = [x, z, R()];
        g.top = h;
        const P = g.stem([x, -0.03, z], a, 0.2 + 0.4 * R(), 0.8, h, 0.005, 2, t, { tip: 0.5, sg: g.n(3, 2, 1) }),
          nl = g.n(12, 9, 7);
        for (let j = 0; j < nl; j++) {
          const u = j / nl;
          g.leaf(
            g.at(P, 0.15 + 0.85 * u),
            dir(j * 2.4 + a, 0.9 + 0.4 * R()),
            0.1 * (1 - 0.5 * u),
            0.018,
            4,
            sat(t * 0.5 + R() * 0.5),
            0.1 + 0.6 * u,
            0.5 + 0.5 * u,
            0.4,
          );
        }
        if (t > 0.35)
          for (let j = 0; j < g.n(4, 3, 2); j++)
            g.leaf(P[P.length - 1], dir(j * 2, 0.9), 0.04, 0.017, 3, R(), 0.7, 1, 0.5);
      }
      return;
    }
    if (ci === 4) {
      for (let i = 0; i < g.n(10, 8, 6); i++)
        g.leaf([x, 0.03, z], dir(i * 2.4, 1.0 + 0.4 * R()), 0.11, 0.02, 4, R(), 0.1, 0.75, 0.2);
      return;
    }
    g.tuft(x, z, H, Math.round(g.n(80, 40, 17) * (0.4 + 0.7 * s)), {
      spread: 0.55 + 0.35 * t,
      soft: 1.2 + 0.7 * R(),
      tone: t * 0.6,
      lean: 0.4 * R(),
      la: R() * TAU,
    });
    g.skirt(x, z, H, g.n(8, 4, 2));
    for (let i = 0; i < g.n(3, 3, 2); i++) {
      g.m.stem = [x, z, R()];
      g.head(
        g.stem([x, -0.03, z], R() * TAU, 0.2 + 0.4 * R(), 0.9, H * 1.45, 0.003, 1, t, {
          tip: 0.5,
          kink: R() < 0.25 ? 1.4 : 0,
        }),
        0.14,
        0.006,
        R(),
      );
    }
  });
  return g.m;
}
function litter(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R;
  g.flex = 0.02;
  g.ctr = [0, -2, 0];
  g.top = 0.1;
  const la = R() * TAU;
  for (let i = 0; i < g.n(160, 80, 30); i++) {
    const a = R() * TAU,
      r = 0.9 * Math.sqrt(R()),
      q = R();
    g.stem(
      [Math.cos(a) * r, 0.01, Math.sin(a) * r],
      la + (R() - 0.5) * 2.5,
      1.45,
      1,
      0.12 + 0.25 * R(),
      0.006,
      q < 0.6 ? 0 : 1,
      R(),
      { sg: 1, tip: 0.5, ao: () => 0.6 + 0.4 * q },
    );
  }
  for (let i = 0; i < g.n(7, 4, 1); i++) {
    const a = R() * TAU,
      r = 0.7 * R(),
      b = R() * TAU,
      P = g.stem([Math.cos(a) * r, 0.02, Math.sin(a) * r], b, 1.5, 0.5, 0.3 + 0.4 * R(), 0.009, 2, R(), {
        sg: 2,
        tip: 0.5,
        curl: 1,
        ao: () => 0.9,
      });
    g.stem(P[1], b + 0.7, 1.4, 0.5, 0.18, 0.006, 2, R(), { sg: 1, tip: 0.4, ao: () => 0.9 });
  }
  for (let i = 0; i < g.n(24, 14, 6); i++) {
    const a = R() * TAU,
      r = 0.85 * Math.sqrt(R());
    g.leaf(
      [Math.cos(a) * r, 0.025, Math.sin(a) * r],
      dir(R() * TAU, 1.2 + 0.4 * R()),
      0.07,
      0.028,
      3,
      R(),
      0.02,
      0.6 + 0.4 * R(),
      0.3,
    );
  }
  return g.m;
}
function rocks(Mesh, seed, n, size = 1, cin = 0.3, ng = 3) {
  const m = new Mesh(),
    R = rng(seed * 7 + 3),
    grp = Array.from({ length: ng }, () => [gauss(R) * 0.4, gauss(R) * 0.4, R()]);
  for (let i = 0; i < n; i++) {
    const G_ = grp[i % ng],
      r = (0.06 + (ng > 3 ? 0.16 : 0.13) * R() ** 2.5) * size,
      c = [G_[0] + gauss(R) * 0.3, 0, G_[1] + gauss(R) * 0.3];
    const ph = R() * 6,
      sx = 0.8 + 0.7 * R(),
      ht = r * (0.7 + 0.6 * R()),
      tx = (R() - 0.5) * 0.8,
      tz = (R() - 0.5) * 0.8,
      rnd = R(),
      k3 = R(),
      pt = k3 < cin + (ng > 3 && G_[2] > 0.6 ? 0.5 : 0) ? 1 : k3 > 0.9 ? 3 : 0,
      ox = (R() - 0.5) * r * 0.6,
      oz = (R() - 0.5) * r * 0.6;
    const ring = (k, y, o) =>
      [0, 1, 2, 3].map((e) => {
        const a = ph + ((e + 0.6 * ih(e, i, seed)) / 4) * TAU,
          rr = r * k * (0.75 + 0.45 * ih(e, i, seed + 1)),
          x = Math.cos(a) * rr * sx,
          z = Math.sin(a) * rr;
        return [c[0] + x + ox * o, y > 0 ? y + x * tx + z * tz : y, c[2] + z + oz * o];
      });
    const lo = ring(1, -0.3 * r, 0),
      hi = ring(0.6, ht, 1);
    const quad = (A, B, C, D, a0) => {
      const u = add(C, A, -1),
        v = add(D, B, -1),
        w = add(add(A, C), c, -2);
      let nn = nrm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
      if (nn[0] * w[0] + nn[1] * (w[1] + 0.2 * r) + nn[2] * w[2] < 0) nn = nn.map((v) => -v);
      const j = m.n;
      [A, B, C, D].forEach((p, e) => m.vert(p, Z3, nn, 0, e < 2 ? a0 : 1, pt, rnd));
      m.i.push(j, j + 1, j + 2, j, j + 2, j + 3);
    };
    for (let e = 0; e < 4; e++) {
      const f = (e + 1) % 4;
      quad(lo[e], lo[f], hi[f], hi[e], 0.25);
    }
    quad(hi[0], hi[1], hi[2], hi[3], 1);
  }
  return m;
}
function tussock(Mesh, seed, lod) {
  const g = new G(Mesh, seed, lod),
    R = g.R,
    m = g.m,
    N = g.n(0, 220, 110),
    sg = g.n(0, 5, 3),
    wk = g.n(0, 0.013, 0.019),
    v = g.v % 2;
  for (const [x, z, s, t] of v
    ? [
        [0, 0, 1, 0.55],
        [0.3, -0.8, 0.85, 0.3],
        [0.9, 0.3, 0.6, 0.75],
      ]
    : [
        [0, 0, 1, 0.45],
        [0.75, 0.45, 0.78, 0.7],
        [-0.35, -0.7, 0.65, 0.3],
      ]) {
    for (let l = 0; l < 11; l++) {
      const a = ((l + 1.5 * R()) / 11) * TAU,
        lx = Math.cos(a) + 0.8 + 0.3 * v,
        lz = Math.sin(a),
        la = Math.atan2(lz, lx);
      const H = 2.0 * s * (0.75 + 0.45 * R()),
        lt = R(),
        alt = R() < 0.3 ? 1 : 0,
        reach = (0.8 + 0.1 * v) * (0.3 + 0.7 * Math.hypot(lx, lz)) * (0.6 + 0.8 * R());
      for (let i = 0; i < (N * s * s) / 22; i++) {
        const q = R(),
          q2 = R(),
          q3 = R(),
          az = la + (q - 0.5) * 1.4,
          h = H * (0.6 + 0.55 * q3),
          r = Math.min(1.5, h * reach * (0.5 + q2)),
          ca = Math.cos(az),
          sa = Math.sin(az),
          b = 0.16 * s * R();
        const p0 = [x + Math.cos(a) * b + (q2 - 0.5) * 0.12, -0.08, z + Math.sin(a) * b + (q - 0.5) * 0.12],
          dr = 0.42 * (0.4 + 1.1 * q2) * Math.min(1.3, reach * 1.4),
          tw = az + 1.57 + (q3 - 0.5) * 2;
        m.strip(
          p0,
          [p0[0] + ca * r * 0.3, h * 1.1, p0[2] + sa * r * 0.3],
          [p0[0] + ca * r, h * (1 - dr), p0[2] + sa * r],
          wk * (0.65 + 0.7 * q),
          sg,
          {
            side: [Math.cos(tw), 0.3, Math.sin(tw)],
            part: q3 < 0.8 ? alt : 1 - alt,
            rnd: sat(t * 0.45 + lt * 0.35 + 0.2 * q2),
            flex: (u) => 0.05 + 0.5 * u,
            ao: (u) => sat(0.08 + 0.95 * u * (0.6 + 0.5 * lt)),
            centre: [x, 0.25, z],
          },
        );
      }
    }
    g.set(x, z, 1.5 * s, t);
    for (let i = 0; i < g.n(0, 8, 4) * s; i++) {
      m.stem = [x, z, R()];
      g.head(
        g.stem([x, -0.03, z], (R() - 0.5) * 3, 0.15 + 0.35 * R(), 1.1, 2.0 * s * (0.95 + 0.2 * R()), 0.0045, 1, R(), {
          tip: 0.5,
          sg: 3,
        }),
        0.13,
        0.012,
        R(),
        3,
        0.35,
      );
    }
  }
  return m;
}
const ST = [0.1, 0.08, 0.06],
  FA = [0.13, 0.11, 0.068],
  FB = [0.092, 0.106, 0.048],
  RS = [0.1, 0.07, 0.05],
  NH = [0.18, 0.13, 0.09];
export const WPAL = {
  wbunch: [
    [0.22, 0.17, 0.1],
    [0.115, 0.128, 0.055],
    [0.152, 0.11, 0.07],
    [0.092, 0.106, 0.05],
    ST,
    [0.235, 0.2, 0.145],
  ],
  wreed: [
    [0.195, 0.107, 0.065],
    [0.178, 0.12, 0.07],
    [0.15, 0.125, 0.075],
    [0.1, 0.115, 0.052],
    RS,
    [0.23, 0.185, 0.14],
  ],
  woats: [
    [0.208, 0.16, 0.095],
    [0.165, 0.142, 0.078],
    [0.13, 0.12, 0.065],
    [0.09, 0.112, 0.048],
    ST,
    [0.218, 0.165, 0.1],
  ],
  wfire: [[0.16, 0.07, 0.048], [0.163, 0.097, 0.046], FA, FB, [0.13, 0.055, 0.042], [0.24, 0.22, 0.19]],
  wgold: [[0.105, 0.102, 0.046], [0.085, 0.102, 0.043], FA, FB, [0.11, 0.085, 0.05], [0.35, 0.245, 0.065]],
  waster: [[0.095, 0.098, 0.046], [0.08, 0.098, 0.043], FA, FB, RS, [0.29, 0.265, 0.33]],
  wbracken: [[0.14, 0.095, 0.052], [0.085, 0.104, 0.046], FA, FB, RS, NH],
  wheath: [
    [0.12, 0.072, 0.047],
    [0.078, 0.086, 0.044],
    [0.125, 0.1, 0.055],
    [0.095, 0.1, 0.048],
    [0.08, 0.06, 0.05],
    NH,
  ],
  wturf: [[0.116, 0.122, 0.057], [0.08, 0.108, 0.048], [0.173, 0.143, 0.087], [0.134, 0.126, 0.067], ST, NH],
  wsprig: [
    [0.17, 0.145, 0.088],
    [0.105, 0.12, 0.055],
    [0.2, 0.165, 0.11],
    [0.17, 0.15, 0.092],
    [0.13, 0.065, 0.048],
    [0.26, 0.24, 0.23],
  ],
  wdebris: [
    [0.13, 0.12, 0.11],
    [0.16, 0.148, 0.135],
    [0.035, 0.033, 0.032],
    [0.05, 0.045, 0.042],
    [0.07, 0.06, 0.05],
    [0.19, 0.18, 0.165],
  ],
  wlitter: [
    [0.2, 0.168, 0.115],
    [0.17, 0.148, 0.105],
    [0.12, 0.095, 0.07],
    [0.11, 0.095, 0.08],
    [0.1, 0.085, 0.07],
    [0.17, 0.11, 0.055],
  ],
};
WPAL.wbunch3 = [[0.2, 0.158, 0.1], ...WPAL.wbunch.slice(1)];
WPAL.wbunch4 = [[0.225, 0.18, 0.112], ...WPAL.wbunch.slice(1)];
WPAL.wrock = [
  [0.12, 0.11, 0.1],
  [0.165, 0.15, 0.132],
  [0.085, 0.075, 0.065],
  [0.11, 0.096, 0.082],
  ST,
  [0.19, 0.18, 0.165],
];
const SH = {
  wbunch: [0.65, 1, 1, 0.01, 0.55],
  wreed: [0.6, 1.0, 0.96, 0.006, 0.78],
  woats: [0.55, 0.98, 0.92, 0.008, 0.7],
  wfire: [0.55, 1.15, 1.04, 0.012, 0.9],
  wgold: [0.55, 1.1, 1.04, 0.015, 0.7],
  waster: [0.55, 1.1, 1.04, 0.015, 0.5],
  wbracken: [0.65, 1.1, 1.03, 0.01, 0.45],
  wheath: [0.75, 0.85, 1.05, 0.015, 0.4],
  wturf: [0.42, 1, 1.03, 0.018, 0.35],
  wsprig: [0.65, 1, 1, 0.012, 0.4],
  wlitter: [0, 0.6, 0.8, 0, 0.1],
  wbunch4: [0.75, 1, 1, 0.01, 0.55],
  wturf4: [0.65, 1, 1.03, 0.012, 0.4],
  wbunch3: [0.8, 1, 1, 0.012, 0.55],
  wturf3: [0.5, 1, 1.05, 0.025, 0.3],
};
function stands(m, seed, amt) {
  const V = m.v,
    R = m.r;
  for (let i = 0; i < m.n; i++) {
    const o = i * 12,
      x = R[i * 3] || V[o],
      z = R[i * 3 + 1] || V[o + 2],
      a = vn(x * 2.2 + 5, z * 2.2, seed),
      b = vn(x * 1.6, z * 1.6 + 7, seed + 1),
      p = V[o + 11] | 0;
    if (p === 7) continue;
    V[o + 7] = sat(V[o + 7] * (1 + amt * a) + 0.1 * amt * a);
    V[o + 11] = p + 0.99 * sat(((V[o + 11] - p) / 0.99) * 0.8 + 0.1 + 0.6 * amt * b);
  }
  return m;
}
const kind = (name, make, nv, flex, tall, lodD = [0, 19, 110]) => {
  const pal = name === 'wstalk' ? 'woats' : name.replace(/(?<=turf|gold|aster)\d/, ''),
    l0 = lodD[0] ? 0 : 1;
  return {
    name,
    nv,
    make: (s, l) =>
      memo(name + s + (l = Math.max(l, l0)), () =>
        /[34]$/.test(name) || name === 'wlitter' ? make(Mesh_, s, l) : stands(make(Mesh_, s, l), s, 0.45),
      ),
    lodD,
    flex,
    drape: 1,
    pal,
    mass: 1,
    tall,
    wear: 1,
    sh: SH[name] || SH[pal],
  };
};
export function wearKinds(Mesh, carpet, dome) {
  if (!WEAR.verge) return [];
  Mesh_ = Mesh;
  carpet_ = carpet;
  dome_ = dome;
  return [
    kind('wbunch', bunch, 2, 0.65, 0.5),
    kind('wreed', reed, 1, 0.8, 0.72),
    kind('woats', oats, 1, 0.9, 0.7),
    kind('wfire', fireweed, 1, 0.7, 0.8, [0, 12, 110]),
    kind('wgold', goldenrod, 1, 0.65, 0.6, [0, 14, 110]),
    kind('wbracken', bracken, 1, 0.6, 0.45, [0, 16, 110]),
    kind('wstalk', (M, s, l) => oats(M, s, l, 1), 1, 0.9, 0.3, [0, 14, 110]),
    kind('wgold2', (M, s, l) => goldenrod(M, s, l, 1), 1, 0.65, 0.3, [0, 14, 110]),
    kind('waster2', aster, 1, 0.7, 0.3, [0, 14, 110]),
    kind('wheath', heath, 1, 0.3, 0.4, [0, 18, 110]),
    kind('wturf', turf, 1, 0.6, 0.3),
    kind('wsprig', sprig, 1, 0.7, 0.3, [0, 26, 110]),
    kind('wlitter', litter, 1, 0.6, 0.05, [0, 12, 50]),
    kind('wbunch4', (M, s, l) => field(M, s, l, 0), 2, 0.65, 0.5, [6, 14, 110]),
    kind('wturf4', (M, s, l) => field(M, s, l, 1), 2, 0.6, 0.36, [6, 14, 110]),
    kind('wbunch3', bunch3, 1, 0.65, 0.5, [0, 28, 110]),
    kind('wturf3', turf3, 1, 0.6, 0.25, [0, 28, 110]),
    { ...kind('wtuft', tussock, 2, 0.6, 1.3, [0, 50, 120]), pal: 'wbunch', sh: [1.1, 1.2, 1.1, 0.01, 1.5] },
    {
      name: 'wpebbles',
      nv: 2,
      make: (s) => memo('p' + s, () => rocks(Mesh, s, 18)),
      lodD: [0, 16, 70],
      flex: 0,
      drape: 1,
      pal: 'wrock',
      grit: 1,
      wear: 1,
    },
    {
      name: 'wdebris',
      nv: 1,
      make: (s, l) => rocks(Mesh, 581, [50, 20, 8][l], [0.42, 0.5, 0.65][l], 0.15, 5),
      lodD: [7, 18, 55],
      flex: 0,
      drape: 1,
      pal: 'wdebris',
      grit: 1,
      wear: 1,
    },
  ];
}
//
const SWEEPS = [
  ['wreed', -134, 6, 9, 2.6, 0.8, 0.15],
  ['woats', -128, 9.5, 8, 2.8, 0.88, 0.3],
  ['wbunch', -115, 5.2, 3, 1.8, 0.5, 0.55],
  ['wturf', -141, 10.5, 4, 2.2, 0.45, 0.85],
  ['wreed', -160, 11, 8, 3.5, 0.85, 0.2],
  ['woats', -156, 6.5, 7, 2.3, 0.86, 0.55],
  ['wturf', -176, 8, 5, 2.5, 0.46, 0.8],
  ['woats', -190, 11, 9, 4, 0.9, 0.3],
  ['wreed', -206, 7, 9, 3.5, 0.85, 0.2],
  ['wreed', -103, 5.2, 2.2, 1.2, 0.6, 0.25],
  ['woats', -95, 4.8, 1.8, 1, 0.6, 0.3],
  ['wreed', -89.5, 4.6, 1.6, 1.0, 0.6, 0.3],
  ['wreed', -72, 10, 5, 3.8, 0.78, 0.2],
  ['wturf', -64, 8, 4, 3, 0.4, 0.95],
  ['woats', -61, 14, 3, 2.6, 0.75, 0.4],
  ['wbunch', -67, 14.5, 3, 2.5, 0.6, 0.15],
  ['wreed', -58, 9, 2.5, 2.5, 0.76, 0.2],
  ['wturf', -79, 7, 3, 2.5, 0.4, 0.85],
  ['woats', -80, 13, 4, 3, 0.8, 0.3],
  ['wbunch', -66, 18.5, 4, 2.5, 0.55, 0.6],
  ['wgold', -60, 11.5, 1.8, 1.4, 0.75, 0.5],
];
const BANK = [
  ['wreed', -129.8, 6.5, 0.105, -0.353, 0.094, 0.253, 0.82, 0.15, 0.5],
  ['wreed', -139.2, 5.1, 0.099, 0.246, -0.222, 0.765, 0.8, 0.25, 0.4],
  ['wreed', -124.0, 6.2, 0.36, -0.7, 0.07, 1.253, 0.76, 0.35, 0.5],
  ['woats', -119.0, 6.2, 0.21, -0.543, 0.21, 0.629, 0.88, 0.4, -0.6],
  ['woats', -123.2, 7.3, 0.246, -0.559, 0.204, 1.416, 0.84, 0.5, 0.5],
  ['wturf', -135.2, 8.8, 0.102, -0.485, 0.144, 0.318, 0.45, 0.85, 0.4],
  ['woats', -151.6, 6.0, 0.089, -0.309, 0.07, 0.386, 0.85, 0.75, 0.6],
  ['wturf', -129.6, 4.4, 0.244, -0.508, 0.008, 1.039, 0.45, 0.8, 0.4],
  ['wreed', -154.9, 10.0, 0.105, -0.369, 0.019, 0.272, 0.85, 0.18, -0.5],
  ['wreed', -147.2, 8.7, 0.114, -0.539, 0.181, 0.552, 0.8, 0.3, 0.6],
  ['wturf', -177.7, 8.4, 0.06, -0.224, 0.005, 0.504, 0.46, 0.8, 0.4],
  ['woats', -166.0, 13.2, 0.057, -0.387, 0.077, 0.276, 0.88, 0.45, 0.5],
  ['wreed', -202.3, 6.1, 0.033, -0.155, 0.037, 0.382, 0.85, 0.22, 0.6],
  ['woats', -172.7, 5.4, 0.095, -0.362, 0.073, 0.546, 0.88, 0.5, 0],
  ['wturf', -115.9, 5.6, 0.456, -0.633, 0.007, 1.315, 0.45, 0.8, 0],
  ['wreed', -120.4, 4.6, 0.368, -0.885, 0.349, 0.97, 0.74, 0.25, 0.5],
  ['woats', -139.1, 10.3, 0.16, -0.731, 0.204, 0.997, 0.84, 0.5, 0],
];
const COLONIES = [
  ['wgold2', -124, 6.3, 1.6, 5, 0.8],
  ['waster2', -129.5, 6.5, 1.5, 5, 0.7],
  ['wfire', -136, 9, 1.8, 4, 1.0],
  ['wgold2', -141, 7.5, 2, 6, 0.85],
  ['waster2', -149, 9.5, 2, 6, 0.75],
  ['wgold2', -156, 12, 2.5, 7, 0.9],
  ['wfire', -164, 9, 2.5, 5, 1.1],
  ['wgold2', -173, 10, 3, 7, 0.95],
  ['waster2', -183, 10, 3, 7, 0.8],
  ['wgold2', -193, 9, 3, 6, 0.95],
  ['wgold2', -72, 8, 1.5, 6, 0.85],
  ['waster2', -68, 8.5, 1.4, 4, 0.75],
  ['wgold2', -63.5, 11, 1.8, 7, 0.9],
  ['waster2', -66, 12, 1.4, 4, 0.8],
  ['wfire', -60, 9, 1.5, 3, 0.9],
  ['wgold2', -69, 14, 2, 6, 0.9],
  ['waster2', -77, 10, 1.6, 3, 0.7],
  ['wgold2', -81, 11, 2, 5, 0.8],
];
function sweepAt(s, a, x, z, r) {
  let best = null,
    bw = 0;
  const j = 0.45 * vn(x / 3.5, z / 3.5, 401) + 0.3 * vn(x / 1.3, z / 1.3, 405) + 0.7 * (r - 0.5);
  for (const W of SWEEPS) {
    const da = (a - W[2]) / W[4],
      ds = (s - W[1]) / W[3];
    if (ds > 1.6 || ds < -1.6 || da > 1.6 || da < -1.6) continue;
    const w = 1 - Math.sqrt(ds * ds + da * da) + j;
    if (w > bw) {
      bw = w;
      best = W;
    }
  }
  if (!best) return null;
  const mixd = (r * 7.31) % 1 < (best[1] < -110 ? 0.25 : best[1] < -85 ? 0.3 : 0.16);
  return {
    nm: mixd ? 'wbunch' : best[0],
    h: (mixd ? Math.min(best[5], 0.6) : best[5]) * (0.8 + 0.25 * sat(bw * 1.5)),
    tint: best[6],
    w: bw,
  };
}
function bankAt(s, a, x, z, r) {
  let best = null,
    bw = 0;
  const j = 0.6 * vn(x / 4, z / 4, 401) + 0.35 * vn(x / 1.6, z / 1.6, 405) + 0.8 * (r - 0.5) + 0.1,
    q = (r * 7.31) % 1;
  for (const W of BANK) {
    const ds = s - W[1],
      da = a - W[2],
      u = W[3] * ds + W[4] * da;
    if (u > 2.2 || u < -2.2) continue;
    const v = (W[5] * ds + W[6] * da) / Math.max(0.35, 1 - W[9] * u),
      w = 1 - Math.sqrt(u * u + v * v) + j;
    if (w > bw) {
      bw = w;
      best = W;
    }
  }
  if (!best) return null;
  const mixd = q < 0.14 + 0.36 * (1 - sat(bw * 2.5));
  return {
    nm: mixd ? (q < 0.08 ? 'wturf' : 'wbunch') : best[0],
    h: (mixd ? Math.min(best[7], 0.6) : best[7]) * (0.8 + 0.25 * sat(bw * 1.5)),
    tint: best[8],
  };
}
const swell = (s, a) => fbm(s / 6, a / 6, 2, 402);
function colonies(L, P, put) {
  const R = rng(977);
  for (const [nm, s, a, r, n, h] of COLONIES)
    for (let i = 0; i < n; i++) {
      const b = R() * 6.283,
        d = r * Math.sqrt(R()),
        ss_ = s + Math.cos(b) * d * 1.3,
        aa = a + Math.sin(b) * d,
        p = L.trackAt(ss_, aa, 0),
        e = P.at(p[0], p[2]);
      if (!e || e.occ > 0.3 || e.rock > 1 || e.dense < 0.1) continue;
      put(
        nm,
        p[0],
        e.y - 0.04,
        p[2],
        1.1 + 0.3 * R(),
        h * (s < -110 ? 1.15 : 1.05) * (1.1 - (0.3 * d) / r) * (0.85 + 0.3 * R()),
        e.gx,
        e.gz,
        R(),
        ss_,
        aa,
        0.6,
      );
    }
}
function canopyLight(out, m, S, KINDS, sun) {
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = (sun[1] / hl) * 1.15,
    C = 0.5;
  const U = (i) => out[i * S] * dx + out[i * S + 2] * dz,
    V = (i) => out[i * S + 2] * dx - out[i * S] * dz;
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (let i = 0; i < m; i++) {
    const u = U(i),
      v = V(i);
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  u0 -= 3;
  v0 -= 3;
  const nu = Math.ceil((u1 - u0 + 3) / C),
    nv = Math.ceil((v1 - v0 + 3) / C),
    n = nu * nv;
  const top = new Float32Array(n),
    hs = new Float32Array(n),
    hw = new Float32Array(n),
    H = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const o = i * S,
      k = KINDS[out[o + 7] >> 2];
    if (!k.tall || k.tall < 0.15) continue;
    H[i] = out[o + 5] * k.tall;
    if (k.tall <= 0.3 && k.name !== 'wturf' && k.name !== 'wturf3') continue;
    const h = H[i] * 0.8,
      rc = (out[o + 3] * 0.62) / C,
      cu = (U(i) - u0) / C,
      cv = (V(i) - v0) / C,
      R2 = 4;
    for (let b = Math.max(0, Math.floor(cv - R2)); b <= Math.min(nv - 1, cv + R2); b++)
      for (let a = Math.max(0, Math.floor(cu - R2)); a <= Math.min(nu - 1, cu + R2); a++) {
        const d2 = (a - cu) ** 2 + (b - cv) ** 2,
          d = d2 / (rc * rc),
          q = b * nu + a;
        if (d2 > 16) continue;
        const w = 1 - d2 / 16;
        hs[q] += w * h;
        hw[q] += w;
        if (d <= 1) {
          const t = h * (1 - 0.45 * d) * (0.85 + 0.3 * ih(a, b, 403));
          if (t > top[q]) top[q] = t;
        }
      }
  }
  const ceil = new Float32Array(n),
    fall = rise * C;
  for (let b = 0; b < nv; b++) {
    let c = 0;
    for (let a = nu - 1; a >= 0; a--) {
      const q = b * nu + a;
      c = Math.max(0, c - fall);
      ceil[q] = c;
      if (top[q] > c) c = top[q];
    }
  }
  const at = (a, b) => {
    const q = Math.min(nv - 1, Math.max(0, b)) * nu + Math.min(nu - 1, Math.max(0, a));
    return hw[q] > 0.05 ? hs[q] / hw[q] : 0.25;
  };
  const shade = new Float32Array(m),
    face = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.round((U(i) - u0) / C),
      b = Math.round((V(i) - v0) / C);
    const c = ceil[b * nu + Math.min(nu - 1, a + 1)];
    shade[i] = sat(c / Math.max(0.25, H[i]));
    face[i] = Math.max(-1, Math.min(1, (at(a - 4, b) - at(a + 4, b)) / 0.25));
  }
  return { shade, face };
}
//
const CELL = 3.0;
function standAt(s, a) {
  const u = s + 0.6 * a + 304.5,
    k0 = Math.floor(u / 9);
  let g = -9;
  if (s > -100)
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const r = ih(k, 1, 617),
        r2 = ih(k, 2, 618),
        r3 = ih(k, 3, 619),
        cs = k * 9 - 304.8;
      if (cs < -90 || cs > -58) continue;
      const a0 = (cs > -69 ? 7.5 : 4.5) + 2.5 * r2,
        len = 8 + 4 * r3,
        t = (a - a0) / len;
      if (t < -0.4 || t > 1.4) continue;
      const c =
        (k + 0.35 + 0.3 * r) * 9 +
        (r3 - 0.5) * 0.4 * (a - a0 - len / 2) +
        0.7 * vn(a / 4, 0.5, 612) +
        0.35 * vn(s / 1.6, a / 1.6, 613);
      const w = 1.2 * Math.sqrt(sat(1 - (2 * t - 1) ** 2)) * (0.8 + 0.4 * sat(0.5 + vn(a / 2.5, k * 3.1, 610)));
      g = Math.max(g, w - Math.abs(u - c) * 0.85 - Math.max(0, -t, t - 1) * len);
    }
  const ws = u + vn(s / 3, a / 3, 611),
    wa = a + 1.5 * vn(s / 3 + 9, a / 3, 614),
    ci = Math.floor(ws / 4.5),
    cj = Math.floor(wa / 7.2);
  let d1 = 99,
    d2 = 99,
    id = 0;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const q = Math.hypot(i + 0.15 + 0.7 * ih(i, j, 624) - ws / 4.5, j + 0.15 + 0.7 * ih(i, j, 625) - wa / 7.2);
      if (q < d1) {
        d2 = d1;
        d1 = q;
        id = (((i * 2 + j + 301) % 3) + ih(i, j, 626)) / 3;
      } else if (q < d2) d2 = q;
    }
  return [g, id, (d2 - d1) * 2.25];
}
function clumpAt(s, a, big = standAt(s, a)[0]) {
  const ws = s + 0.7 * vn(s / 1.8, a / 1.8, 602),
    wa = a + 0.7 * vn(s / 1.8 + 9, a / 1.8, 603),
    ci = Math.floor(ws / CELL),
    cj = Math.floor(wa / CELL);
  let d1 = 9,
    d2 = 9,
    o1 = 0,
    o2 = 0,
    id = 0;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const cs = (i + 0.15 + 0.7 * ih(i, j, 604)) * CELL,
        ca = (j + 0.15 + 0.7 * ih(i, j, 605)) * CELL,
        ds = cs - ws,
        da = ca - wa,
        d = Math.sqrt(ds * ds + da * da);
      if (d >= d2) continue;
      const run = j < 2 ? 4 : cs > -92 ? 8 : 6,
        ii = i + 300 + ((ih(j, 1, 607) * run) | 0);
      const o =
        cs > -164 &&
        (ca < 16 || cs > -92) &&
        ii % run === ((ih((ii / run) | 0, j, 608) * run) | 0) &&
        !(j < 2 && cs > -112 && cs < -84 && ih(i, j, 609) < 0.6) &&
        !(cs > -67 && cs < -58 && ca < 7.5)
          ? 1
          : 0;
      if (d < d1) {
        d2 = d1;
        o2 = o1;
        d1 = d;
        o1 = o;
        id = ih(i, j, 606);
      } else {
        d2 = d;
        o2 = o;
      }
    }
  const e = (d2 - d1) / 2;
  return [Math.max(big, (o1 === o2 ? (o1 ? 2 : -2) : o1 ? e : -e) - 0.35 * ss(4, 9, a)), id, e];
}
const gritAt = (s, a) => ss(-0.4, 0.4, vn(s / 5, a / 5, 309) + 0.6 * ss(6.5, 3.5, a) - 0.45);
const bareAt = (s, a) => ss(-0.3, 0.3, vn(s / 2.2, a / 2.2, 310));
const TH = { wbunch: 0.52, wturf: 0.35, wreed: 0.72, woats: 0.8, wheath: 0.42, wbracken: 0.5, wgold: 0.7, wfire: 0.95 };
const INTO = {
  wreed: ['wbunch', 'wturf', 'woats', 'wturf'],
  woats: ['wbunch', 'wturf', 'wreed', 'wturf'],
  wbunch: ['wturf', 'woats', 'wreed', 'wturf'],
  wturf: ['wbunch', 'woats', 'wbunch', 'wreed'],
};
const DRY = { wreed: 1, woats: 0.7, wbunch: 0.5, wturf: 0 };
const LEAD = [
  ['wturf', 'wturf', 'wbunch'],
  ['wbunch', 'wreed', 'wbunch'],
  ['wreed', 'woats', 'wreed'],
];
function breakUp(G, S, K, KINDS, crispAt, low, X) {
  const R = rng(606),
    Q = rng(707),
    out = [],
    where = [],
    m = G.where.length / 2,
    room = X.room;
  const emit = (nm, I, s, a, r = R) => {
    const k = K[nm];
    I[7] = k * 4 + ((r() * KINDS[k].nv) | 0);
    I[10] = sat(I[10]);
    I[11] = sat(I[11]);
    out.push(...I);
    where.push(s, a);
  };
  const TF = [];
  [
    [-118, 6.2, 0.95],
    [-123, 7.8, 1.1],
    [-128, 6.8, 1.1],
    [-133, 9.4, 1.2],
    [-139, 8, 1.15],
    [-145, 11, 1.2],
    [-153, 9.5, 1.2],
    [-163, 12, 1.25],
  ].forEach(([ts, ta, k], j) => {
    const p = (room || j % 2) && X.at(ts, ta);
    if (p) TF.push([ts, ta, p, k, j]);
  });
  for (let i = 0; i < m; i++) {
    const s = G.where[i * 2],
      a = G.where[i * 2 + 1],
      I = G.out.slice(i * S, i * S + S),
      q = R(),
      q2 = R(),
      q3 = R(),
      q4 = R(),
      q5 = Q();
    let nm = KINDS[I[7] >> 2].name;
    const [big, sid, se] = standAt(s, a);
    const base = nm.replace(/\d$/, ''),
      th = /gold2|aster2/.test(nm) ? 0 : TH[base],
      [g0, id, e] = clumpAt(s, a, big),
      g = g0 + 0.4 * (q - 0.5),
      cr = crispAt(s, a),
      suf = cr ? '3' : s > -90 ? '4' : '';
    const lane = big > -0.4 ? 1 : 0;
    if (!th || (!lane && /gold|fire/.test(nm) && g > -0.15 && q4 < 0.7)) {
      if (/gold2|aster2|stalk/.test(nm) && (lane ? q < 0.85 : g > 0.2 && q < 0.6)) continue;
      out.push(...I);
      where.push(s, a);
      continue;
    }
    const h0 = I[5] * th,
      held = cr || low(s, a);
    if (g > -0.15) {
      const gr = gritAt(s, a),
        bare = bareAt(s, a);
      I[11] = 0;
      I[10] = q3;
      if (q2 < 0.2 + 0.25 * gr) {
        I[1] += 0.06;
        I[3] = 1.2 + 0.3 * q;
        I[5] = 1.6;
        emit('wpebbles', I, s, a);
      } else if (q2 > 0.92 + (room ? 0.04 : 1) * lane && !held) {
        const r = 0.3 - 0.08 * lane + 0.2 * q;
        I[1] -= 0.25 * r;
        I[3] = r * 1.2;
        I[5] = r;
        emit('stone', I, s, a);
      } else if (q2 > 0.8 + 0.08 * lane && !held) {
        I[3] = 1.0 + 0.2 * q;
        I[5] = Math.min(1.2, Math.max(0.7, h0 / 0.5));
        I[10] = 0.4 + 0.6 * q3;
        emit('wbracken', I, s, a);
      } else if (q2 > 0.6 + 0.05 * lane) {
        I[3] = 0.55 + 0.15 * q;
        I[5] = Math.min(1.1 - 0.2 * lane, Math.max(0.6, h0 / 0.5));
        I[11] = 0.1;
        emit((q4 < 0.6 ? 'wbunch' : 'wturf') + suf, I, s, a);
      } else if (q2 > 0.45 && bare < 0.7) {
        I[3] = 1;
        I[5] = 0.4;
        I[10] = 0.15 * q3;
        I[11] = 0.15;
        emit('wbunch' + suf, I, s, a);
      }
      continue;
    }
    let h = h0,
      b2 = base;
    const into = INTO[base],
      amp = held ? 0 : s < -112 ? 0.3 : ss(-96, -88, s);
    const S1 = ss(0.2, 0.85, sid);
    if (into) {
      const own = id < 0.3,
        pick = own && q4 < 0.7 ? ((id * 40) % 4) | 0 : ((q4 * 97) % 4) | 0;
      if (q3 < (DRY[base] > 0.6 ? (own ? 0.6 : 0.22) : base === 'wturf' ? 0.12 : 0.18)) {
        const alt = into[pick];
        b2 = alt;
        h = mix(h, TH[alt], 0.3);
        I[10] = DRY[alt] < DRY[base] ? 0.75 + 0.25 * q2 : 0.25 * q2;
        if (TH[alt] > 0.6 && h < 0.36) b2 = 'wbunch';
      } else I[10] += 0.2 * (q2 - 0.5);
      if (q5 < 0.6 * amp) b2 = LEAD[(sid * 3) | 0][((sid * 9) % 3) | 0];
      I[10] = mix(I[10], 0.65 - 0.7 * S1 + 0.3 * q2, 0.4 * amp);
    }
    const rim = ss(-1.0, -0.15, g),
      dome = ss(0, 0.8, e),
      st = ss(0.15, 0.5, (id * 3.3) % 1);
    const brim = ss(-2.0, -0.15, big),
      sd = ss(0, 1.2, se);
    I[3] *= (0.9 + 0.1 * dome) * (1 - 0.3 * rim) * (1 - 0.15 * brim) * (1 - 0.1 * amp * (1 - sd));
    h *= (0.85 + 0.25 * dome) * (0.8 + 0.3 * st) * (1 - 0.3 * rim) * (1 - 0.12 * ss(6, 3.5, a));
    I[11] = I[11] * 0.6 + 0.25 * (1 - st) + 0.12 * (1 - dome);
    const tgt = mix(0.24, 1.1, S1) * (0.85 + 0.25 * dome) * (0.85 + 0.3 * st) * (0.8 + 0.2 * sd);
    h = mix(h, tgt, 0.85 * amp) * (1 - 0.35 * brim * (1 - 0.6 * S1));
    I[11] = I[11] * (1 - 0.4 * amp) + 0.5 * amp * (1 - S1) + 0.15 * amp * (1 - sd);
    for (const f of TF) {
      const w = ss(3, 1.5, Math.hypot(s - f[0], a - f[1]));
      h *= 1 - 0.3 * w;
      I[11] += 0.4 * w;
    }
    if (held || a < 5) h = Math.min(h, h0);
    if (held) {
      h = Math.max(h, h0 * 0.9);
      I[11] *= 0.5;
    } else if (h > h0) h = Math.min(h, Math.max(h0, X.lim(I)));
    if (into && amp > 0.5) {
      if (TH[b2] > 0.6 && h < 0.4) {
        b2 = q2 < 0.5 ? 'wturf' : 'wbunch';
        I[10] = b2 === 'wbunch' ? 0.4 * q : 0.5 + 0.4 * q;
      } else if (b2 === 'wturf' && h > 0.52) b2 = 'wbunch';
    }
    nm = /bunch|turf/.test(b2) ? b2 + suf : b2;
    I[5] = clamp(h / TH[b2], 0.4, 1.7);
    emit(nm, I, s, a);
    if (into && amp > 0.5 && (brim > 0.1 || S1 > 0.6) && Q() < 0.5 * room) {
      I[0] += Q() - 0.5;
      I[2] += Q() - 0.5;
      I[4] += 2;
      I[6] = Q();
      I[5] *= 0.85;
      I[11] += 0.15;
      emit(nm, I, s, a, Q);
    }
  }
  for (const [s, a, p, k, j] of TF) {
    const q = ih(j, 5, 622),
      sc = Math.min(k, X.lim(p) / 1.5);
    emit(
      'wtuft',
      [p[0], p[1] - 0.05, p[2], sc, X.yaw(s) + q - 0.9, sc, Q(), 0, p[3], p[4], 0.05 + 0.3 * ih(j, 4, 623), 0],
      s,
      a,
      Q,
    );
  }
  return { out, where };
}
//
const ZONE = { s0: -224, s1: -51, l0: 2, l1: 23 };
const COM = {
  wbunch: [0.45, 0.5, 0.3, 0.6, 2.6, 0.3, 0.52, 1.05],
  wreed: [0.35, 0.4, 0.25, 0.6, 2.4, 0.15, 0.72, 1.25],
  woats: [0.55, 0.45, 0.2, 0.6, 2.0, 0.09, 0.8, 1.3],
  wmat: [0.55, 0.5, 0.2, 0.6, 2.0, 0.1, 0.3, 0.85],
  wturf: [0.66, 0.45, 0.3, 0.6, 2.4, 0.18, 0.35, 1.0],
  wfire: [0.5, 0.5, 0.4, 0.6, 1.3, 0.025, 0.95, 1.45],
  wgold: [0.6, 0.5, 0.35, 0.6, 1.4, 0.045, 0.7, 1.25],
  waster: [0.6, 0.5, 0.4, 0.6, 1.2, 0.02, 0.52, 1.2],
  wbracken: [0.7, 0.45, 0.1, 0.6, 1.5, 0.06, 0.5, 1.0],
  wheath: [0.4, 0.45, 0.1, 0.6, 1.7, 0.06, 0.42, 1.1],
};
const OLD = {
  meadow: 0.5,
  sward: 0.5,
  heads: 0.8,
  weed: 0.65,
  bush: 0.95,
  bloom: 0.6,
  bloom2: 0.6,
  bloom3: 0.6,
  stones: 0,
  grit: 0,
};
const old_g = (nm) => nm === 'meadow' || nm === 'sward';
const TALL = { wstalk: 0.8, wgold2: 0.7, waster2: 0.52 },
  thOf = (nm) => (COM[nm] ? COM[nm][6] : TALL[nm] || 0.4);
const crispAt = (s, a) => s > -110 + 2 * vn(a / 2, 1.5, 99) && s < -80 + 1.5 * vn(a / 2, 5.5, 99) && a < 7;
const SET = [
  ['wreed', -122, 6.5],
  ['wturf', -114, 5],
  ['wgold', -116, 9],
  ['woats', -128, 8],
  ['wmat', -137, 11],
  ['wfire', -124, 8.5],
  ['wheath', -146, 11],
  ['wbracken', -119, 8],
  ['wgold', -132, 6],
  ['woats', -140, 8],
  ['wreed', -148, 6],
  ['wturf', -136, 5],
  ['wheath', -154, 9],
  ['wfire', -144, 5.5],
  ['wbunch', -117, 7],
  ['wreed', -110, 5.5],
  ['wturf', -101, 4.5],
  ['wreed', -98, 5],
  ['wturf', -94.5, 4.5],
  ['wbunch', -92, 4.5],
  ['wturf', -89.5, 4.5],
  ['wbracken', -87.5, 5],
  ['wgold', -86, 4.5],
  ['wbunch', -84, 4.5],
  ['woats', -81, 5],
  ['wturf', -78, 4.5],
  ['wreed', -72, 12],
  ['wturf', -75, 7],
  ['wmat', -68, 14],
  ['wbracken', -66, 10],
  ['wgold', -69, 9],
  ['woats', -63, 12],
  ['wturf', -62, 15],
  ['wfire', -60, 9],
  ['wturf', -71, 7],
  ['wheath', -76, 12],
  ['wheath', -70, 11],
  ['wheath', -64, 14],
  ['wbracken', -67, 8],
  ['wturf', -65, 6],
];
const SPILL = [
  [-111, 2.5, 1.2],
  [-125, 3, 1.3],
  [-100, 2.5, 1.1],
  [-83.5, 2.5, 1.2],
  [-77, 2.5, 1.0],
  [-71, 4, 1.9],
  [-60, 3, 1.2],
];
const OVER = new Set(['heads', 'bloom', 'bloom2', 'bloom3']);
function grow(ctx, P, S, K, KINDS, slip, wake) {
  const L = ctx.layout,
    T = ctx.terrain,
    H = (x, z) => T.heightAt(x, z),
    sun = L.SUN_DIR || [0.6, 0.3, 0.6],
    hl = Math.hypot(sun[0], sun[2]) || 1;
  const names = Object.keys(COM),
    R = rng(2024);
  let out = [],
    where = [];
  const grids = [],
    toe = P.toe ?? 2.1,
    D = P.data;
  const hide = new Uint8Array(P.n),
    count = {};
  const side = (s0, s1, l1) => {
    const ns = s1 - s0,
      nl = l1 - ZONE.l0,
      n = ns * nl,
      F = () => new Float32Array(n);
    const X = F(),
      Y = F(),
      Z = F(),
      ok = F(),
      moist = F(),
      dist = F(),
      edge = F(),
      bare = F(),
      had = F(),
      lush = F(),
      ln = F();
    const at = (i, j) => clamp(i, 0, ns - 1) * nl + clamp(j, 0, nl - 1);
    const cell = (s, a) => at(Math.floor(s - s0), Math.floor(a - ZONE.l0));
    const bareAt = (s) => {
      let b =
        0.25 +
        0.4 * ss(-0.2, 0.7, fbm(s / 9, 3.3, 2, 71)) +
        0.25 * vn(s / 1.7, 1, 72) +
        0.4 * ss(0.6, 0.95, vn(s / 13, 5, 73));
      for (const [c, w, d] of SPILL) b += d * ss(w, w * 0.3, Math.abs(s - c));
      return b;
    };
    const sites = [];
    for (let i = P.sets.kept; i < P.sets.split; i++) {
      const s = P.where[i * 2],
        a = P.where[i * 2 + 1],
        nm = KINDS[D[i * S + 7] >> 2].name;
      if (a < 0 || a >= l1 || s < s0 || s >= s1 || OLD[nm] === undefined) continue;
      const x = D[i * S],
        z = D[i * S + 2];
      const f = ss(l1, l1 - (s > -90 ? 2.5 : 5), a + (s > -90 ? 1.2 : 2.5) * vn(x / 5, z / 5, 74)) * ss(s0, s0 + 16, s);
      if (f <= 0 || (f < 1 && D[i * S + 6] > f * 1.2)) continue;
      sites.push(i);
      hide[i] = 1;
      had[cell(s, a)] = 1;
      if (old_g(nm)) {
        lush[cell(s, a)] += D[i * S + 10];
        ln[cell(s, a)]++;
      }
    }
    for (let i = 0; i < ns; i++) {
      const s = s0 + i + 0.5,
        p = L.trackPos(s),
        t = L.trackTangent(s),
        tl = Math.hypot(t[0], t[2]),
        bw = bareAt(s);
      for (let j = 0; j < nl; j++) {
        const a = ZONE.l0 + j + 0.5,
          k = i * nl + j,
          x = p[0] - (t[2] / tl) * a,
          z = p[2] + (t[0] / tl) * a,
          e = P.at(x, z);
        X[k] = x;
        Z[k] = z;
        Y[k] = e ? e.y : H(x, z);
        edge[k] = a - toe - bw;
        bare[k] = bw;
        if (!e || e.dense < 0.1) continue;
        ok[k] = had[k] || (e.occ < 0.2 && e.can < 0.5 && e.rock < 1.1 && Math.abs(e.y - p[1]) < 13 ? 1 : 0);
        moist[k] = e.moist - (0.25 * -(e.gx * sun[0] + e.gz * sun[2])) / hl + 0.04 * clamp(p[1] - e.y - 2, -2, 4);
      }
    }
    for (let i = 0; i < ns; i++)
      for (let j = 0; j < nl; j++) {
        const k = i * nl + j,
          x = X[k],
          z = Z[k],
          r = 3,
          s = s0 + i,
          a = ZONE.l0 + j;
        const hol = (Y[at(i - r, j)] + Y[at(i + r, j)] + Y[at(i, j - r)] + Y[at(i, j + r)]) / 4 - Y[k];
        let lu = 0,
          lc = 0;
        for (let u = -2; u <= 2; u++)
          for (let v = -2; v <= 2; v++) {
            const q = at(i + u, j + v);
            lu += lush[q];
            lc += ln[q];
          }
        moist[k] =
          (moist[k] - 0.45) * 0.4 +
          (lc ? lu / lc - 0.5 : 0) * 0.5 +
          clamp(hol, -0.2, 0.25) +
          0.01 * (a - 8) +
          0.4 * fbm(s / 22, a / 6 + 9, 2, 75);
        dist[k] = 1 - ss(-0.4, 1.6, edge[k] + 0.4 * vn(x / 1.5, z / 1.5, 77));
      }
    let mu = 0,
      mv = 0,
      mc = 0;
    for (let k = 0; k < n; k++)
      if (had[k]) {
        mu += moist[k];
        mv += moist[k] ** 2;
        mc++;
      }
    mu /= mc || 1;
    mv = Math.sqrt(Math.max(1e-4, mv / (mc || 1) - mu * mu));
    for (let k = 0; k < n; k++) moist[k] = sat(0.52 + (0.17 * (moist[k] - mu)) / mv);
    const own = new Int8Array(n).fill(-1),
      fit = F(),
      age = F();
    const suit = (c, k) => {
      const Q = COM[names[c]],
        s = s0 + ((k / nl) | 0),
        a = ZONE.l0 + (k % nl);
      if (c === 9 && (a < 5 || (s > -135 && s < -80 && a < 8))) return -1;
      return Math.min(1 - Math.abs(moist[k] - Q[0]) / Q[1], 1.1 - Math.abs(dist[k] - Q[2])) * 0.45 + Q[3];
    };
    let front = [];
    const NB = Math.ceil(ns / 16),
      held = new Float32Array(NB * 16),
      room = new Float32Array(NB),
      band = (k) => (k / nl / 16) | 0;
    for (let k = 0; k < n; k++) if (ok[k]) room[band(k)]++;
    const take = (k, c, v, ag) => {
      const b = band(k) * 16;
      if (own[k] >= 0) held[b + own[k]]--;
      own[k] = c;
      held[b + c]++;
      fit[k] = v;
      age[k] = ag;
      front.push(k);
    };
    const full = (k, c) => held[band(k) * 16 + c] / (room[band(k)] * COM[names[c]][5] + 1);
    for (const [nm, s, a] of SET) take(cell(s, a), names.indexOf(nm), 1.4, 0);
    names.forEach((nm, c) => {
      const F_ = Math.max(1, Math.round((((n / 400) * COM[nm][5] * 6) / COM[nm][4]) * 1.5));
      for (let f = 0; f < F_; f++) {
        let b = -1,
          bv = 0;
        for (let tr = 0; tr < 6; tr++) {
          const k = at(Math.floor(((f + R()) / F_) * ns), (R() * nl) | 0),
            v = suit(c, k) + 0.2 * R();
          if (ok[k] > 0.5 && own[k] < 0 && v > bv) {
            bv = v;
            b = k;
          }
        }
        if (b >= 0 && full(b, c) < 0.5) take(b, c, bv + 0.3, 0);
      }
    });
    for (let season = 1; season <= 20; season++) {
      const cur = front;
      front = [];
      for (const k of cur) {
        const c = own[k],
          Q = COM[names[c]],
          i = (k / nl) | 0,
          j = k % nl;
        for (let q = 0; q < 4; q++) {
          const nr = j < 5 ? 0.7 : 1,
            k2 = at(i + Math.round(gauss(R) * Q[4] * 0.9 * nr), j + Math.round(gauss(R) * Q[4] * 0.45));
          if (ok[k2] < 0.15 || own[k2] === c) continue;
          const sN = s0 + i,
            fu = full(k2, c) * (c === 1 && sN > -105 && sN < -80 ? 1.8 : 1);
          if (fu > (c >= 5 && c <= 7 ? 1 : 1.3)) continue;
          const v =
            suit(c, k2) +
            0.2 * vn(X[k2] / 2, Z[k2] / 2, 80 + c) +
            (R() - 0.5) * 0.25 -
            0.3 * fu +
            (fit[k] > 1.3 ? 0.3 : 0);
          if (v > fit[k2] + 0.05) take(k2, c, v, season / 16);
        }
        if (season < 8 || R() < 0.5) front.push(k);
      }
    }
    const emit = (nm, x, y, z, sc, sy, gx, gz, tint, s, a, yaw = R() * 6.283, dk = 0) => {
      if (nm === 'waster') nm = 'waster2';
      const kd = K[nm];
      count[nm] = (count[nm] || 0) + 1;
      out.push(x, y, z, sc, yaw, sy, R(), kd * 4 + ((R() * KINDS[kd].nv) | 0), gx, gz, sat(tint), dk);
      where.push(s, a);
    };
    const cap = (s, a, x, y, z, h0) => {
      let lim = Math.max(
        0.15,
        Math.min(
          P.limit(x, y, z),
          s > -80 && a > 5
            ? Math.max(h0 * 1.5 + 0.12, 0.95)
            : s < -133 || a > 6.5
              ? Math.max(h0 * 1.5 + 0.12, 1.0)
              : h0 * 1.5 + 0.12,
        ),
        h0,
      );
      if (slip && s > slip.s0 - 4 && s < slip.s1 + 4 && a < 9)
        lim = Math.min(lim, Math.max(0.15, h0, s < -116 && a > 6 ? 0.9 : 0));
      if (wake) {
        const es = s - (wake.s + wake.eye[0]),
          ea = wake.eye[1] - a;
        if (ea > -1.5 && ea < 3.5 && es < 1.5 && es > -2 - 1.3 * Math.max(ea, 0))
          lim = Math.min(lim, Math.max(0.25, Math.min(h0 * 1.1, 0.32)));
      }
      if (a < 6.5 && s > -135 && s < -80) lim = Math.min(lim, h0 * 1.02 + 0.02 * (a - 2));
      else if (a < 6.5 && s >= -80) lim = Math.min(lim, Math.max(h0 * 1.2, 0.3 + 0.1 * (a - 2)));
      return lim;
    };
    const put = (nm, x, y, z, sc, h, gx, gz, tint, s, a, h0) => {
      if (nm === 'wmat') {
        nm = R() < 0.5 ? 'wbunch' : 'wturf';
        h = Math.max(h, 0.4);
      }
      const th = thOf(nm),
        cr = crispAt(s, a);
      h = Math.min(h, cap(s, a, x, y, z, h0));
      if (h < (cr ? 0.3 : 0.2) && nm === 'wbunch') nm = 'wturf';
      if (COM[nm] && h < th * (s > -86 ? 0.52 : 0.45) && th > 0.6)
        nm = nm === 'wfire' ? 'waster' : nm === 'wgold' ? nm : h < 0.28 ? 'wturf' : 'wbunch';
      const th2 = thOf(nm);
      if (cr) {
        emit(
          nm === 'wbunch' || nm === 'wturf' ? nm + '3' : nm,
          x,
          y,
          z,
          Math.min(sc, 1.45),
          clamp(h / th2, 0.35, nm === 'wreed' || nm === 'woats' ? 1.15 : 1.9),
          gx,
          gz,
          tint,
          s,
          a,
          R() * 6.283,
          0.4 * sat(0.5 + 1.2 * vn(x / 6, z / 6, 93)),
        );
        return;
      }
      const o4 = s > -82;
      if (o4) {
        tint = sat(tint + 0.3 * vn(x / 4, z / 4, 88));
        if (nm === 'wbunch' || nm === 'wturf') nm += '4';
      }
      emit(
        nm,
        x,
        y,
        z,
        Math.min(sc, o4 ? 1.4 : 1.55),
        clamp(h / th2, nm === 'wturf' ? 0.7 : 0.5, o4 ? 1.5 : 1.6),
        gx,
        gz,
        tint,
        s,
        a,
        R() * 6.283,
        o4
          ? 0.4 * sat(0.35 + 1.0 * vn(x / 2, z / 2, 93) + 0.5 * vn(x / 7, z / 7, 89))
          : 0.3 * sat(0.5 + 1.2 * vn(x / 6, z / 6, 93)),
      );
    };
    for (const i of sites) {
      const o = i * S,
        old = KINDS[D[o + 7] >> 2].name,
        x = D[o],
        y = D[o + 1],
        z = D[o + 2],
        sc0 = D[o + 3],
        gx = D[o + 8],
        gz = D[o + 9];
      const s = P.where[i * 2],
        a = P.where[i * 2 + 1],
        k = cell(s, a),
        h0 = D[o + 5] * OLD[old];
      const e = a - toe - bare[k] + 0.3 * vn(x * 1.1, z * 1.1, 78),
        d = 1 - ss(-0.5, 1.3, e),
        cr = crispAt(s, a);
      let nm = own[k] < 0 ? 'wbunch' : names[own[k]];
      const sw = sweepAt(s, a, x, z, ih(i, 7, 404));
      if (sw) nm = sw.nm;
      const Q = COM[nm];
      let tint = mix(
        ss(0.3, 0.75, moist[k] + 0.25 * vn(x / 5, z / 5, 90) + (R() - 0.5) * 0.25),
        D[o + 10] + (s > -82 ? 0.12 : 0.05),
        old_g(old) ? 0.45 : 0,
      );
      if (sw) tint = mix(tint, sw.tint + 0.35 * (ih(i, 8, 404) - 0.5), 0.8);
      const vig = cr
        ? (0.9 + 0.4 * vn(x / 3.5, z / 3.5, 91) + 0.25 * R()) * (1.1 - 0.2 * age[k])
        : s > -82
          ? (0.9 + 0.75 * vn(x / 2.2, z / 2.2, 91) + 0.2 * R()) * (1.08 - 0.15 * age[k])
          : (0.9 + 0.38 * vn(x / 3.5, z / 3.5, 91) + 0.22 * R()) * (1.08 - 0.15 * age[k]);
      if (old === 'stones' || old === 'grit') {
        emit('wdebris', x, y, z, 1.1, 1.1, gx, gz, R(), s, a);
        continue;
      }
      if (old === 'weed' && s > -80 && d > 0.4) continue;
      if (old === 'weed' && s > -80) {
        const pick = vn(x / 6, z / 6, 97);
        if (sw && sw.w > 0.2 && R() < 0.75) {
          put(nm, x, y, z, Math.max(0.9, sc0), sw.h, gx, gz, tint, s, a, Math.max(h0, 0.5));
          continue;
        }
        put(
          pick > -0.1 ? 'wheath' : 'wbracken',
          x,
          y,
          z,
          Math.min(sc0, 1.2),
          clamp(h0 * 0.9, 0.38, 0.6),
          gx,
          gz,
          sat(D[o + 10] * 0.8 + 0.2 * pick),
          s,
          a,
          h0,
        );
        continue;
      }
      if (old === 'weed' && (s > -110 || R() < 0.6)) {
        hide[i] = clumpAt(s, a)[0] > -0.8 ? 1 : 0;
        continue;
      }
      if (OVER.has(old)) {
        const near3 = s > -125 && s < -75 && a < 9;
        if (old !== 'heads' && (near3 || old === 'bloom3' || R() < 0.4)) {
          hide[i] = 0;
          continue;
        }
        if (old === 'heads' && near3) {
          hide[i] = 0;
          continue;
        }
        if (d < 0.6 && R() < 0.7 && (old !== 'heads' || vn(x / 8, z / 8, 94) > -0.1))
          put(
            old === 'heads' ? 'wstalk' : old === 'bloom2' ? 'wgold2' : 'waster2',
            x,
            y,
            z,
            sc0 * 0.9,
            Math.max(h0, 0.45),
            gx,
            gz,
            tint,
            s,
            a,
            h0,
          );
        continue;
      }
      if (old === 'bush') {
        hide[i] = clumpAt(s, a)[0] > -0.3 ? 1 : 0;
        continue;
      }
      const big = Math.max(1, sc0 / 1.2);
      if (d > (s > -135 && s < -78 ? 0.62 : s >= -80 ? 0.5 : 0.58)) {
        if (R() < 0.9) emit(R() < 0.25 ? 'wlitter' : 'wdebris', x, y + 0.04, z, big * 1.1, 1.4, gx, gz, R(), s, a);
        if (R() < 0.9)
          put(
            'wsprig',
            x,
            y,
            z,
            (1.0 + 0.3 * R()) * big,
            Math.max(0.3, h0 * 1.15),
            gx,
            gz,
            tint + 0.2,
            s,
            a,
            Math.max(h0 * 1.1, 0.3),
          );
        continue;
      }
      R();
      let h = cr
        ? mix(h0 * Q[7], Q[6] * big ** 0.5, 0.3) * vig
        : mix(h0 * (1 + (Q[7] - 1) * (s > -80 ? 0.6 : 0.85)), Q[6] * big ** 0.5, s > -80 ? 0.6 : 0.32) *
          vig *
          (s > -80 ? 1.05 : 1);
      if (sw) h = mix(h, sw.h * (0.8 + 0.4 * R()), 0.7);
      else if (!cr) h *= 1 + 0.4 * swell(s, a);
      if (
        s > -125 &&
        s < -78 &&
        a < 8 &&
        (nm === 'wbunch' || nm === 'wturf') &&
        vn(x / 5, z / 5, 95) > 0.4 &&
        R() < 0.6
      )
        put(
          vn(x / 11, z / 11, 96) > 0 ? 'waster2' : 'wgold2',
          x,
          y,
          z,
          sc0,
          Math.min(h + 0.1, 0.6),
          gx,
          gz,
          tint,
          s,
          a,
          h0 + 0.05,
        );
      if (
        s < -125 &&
        s > -175 &&
        a < 14 &&
        d < 0.3 &&
        (nm === 'wbunch' || nm === 'wturf' || nm === 'wreed') &&
        vn(x / 7, z / 7, 98) > 0.35 &&
        R() < 0.5
      )
        put(
          vn(x / 13, z / 13, 96) > 0.3 ? 'wgold2' : 'wstalk',
          x,
          y,
          z,
          sc0 * 0.9,
          Math.max(h + 0.2, 0.6),
          gx,
          gz,
          tint,
          s,
          a,
          h0 + 0.1,
        );
      const n0 = out.length;
      put(nm, x, y, z, Math.max(0.85, sc0) * (0.95 + 0.2 * R()) * (s > -82 ? 1.15 : 1), h, gx, gz, tint, s, a, h0);
      if (s < -112) {
        const r = ih(i, 7, 404),
          b = bankAt(s, a, x, z, r);
        if (b || sw) {
          let q = b ? b.nm : own[k] < 0 || own[k] === 3 || own[k] === 7 ? 'wbunch' : names[own[k]];
          const hh = Math.min(
            (b ? b.h : COM[q][6]) * (0.85 + 0.3 * out[n0 + 6]),
            cap(s + 3 * vn(x / 3, z / 3, 406), a + 1.2 * vn(x / 3, z / 3, 407), x, y, z, h0),
          );
          if (COM[q][6] > 0.6 && hh < COM[q][6] * 0.45) q = hh < 0.28 ? 'wturf' : 'wbunch';
          out[n0 + 5] = clamp(hh / COM[q][6], q === 'wturf' ? 0.7 : 0.5, 1.6);
          out[n0 + 7] = K[q] * 4 + (i % KINDS[K[q]].nv);
          out[n0 + 10] = sat(b ? mix(tint, b.tint + 0.35 * (ih(i, 8, 404) - 0.5), 0.8) : ss(0.3, 0.75, moist[k]));
        }
      }
      if (s > -80 && a > 3.5 && e > 1.2 && a < 21 && R() < (nm === 'wreed' || nm === 'woats' ? 0.2 : 0.28))
        put(
          nm === 'wbunch' ? nm : 'wturf',
          x + (R() - 0.5) * 1.3,
          y - 0.03,
          z + (R() - 0.5) * 1.3,
          1.1,
          Math.max(0.25, h * 0.8),
          gx,
          gz,
          tint,
          s,
          a,
          Math.max(h0, 0.3),
        );
    }
    for (let i = 0; i < ns; i++)
      for (let j = 2; j < nl - 2; j++) {
        const k = i * nl + j,
          s = s0 + i + R(),
          a = ZONE.l0 + j + R();
        if (
          had[k] ||
          !ok[k] ||
          s < -90 ||
          s > -54 ||
          dist[k] > 0.5 ||
          !(
            had[at(i - 1, j)] +
              had[at(i + 1, j)] +
              had[at(i, j - 1)] +
              had[at(i, j + 1)] +
              had[at(i + 1, j + 1)] +
              had[at(i - 1, j - 1)] >
            1.5
          )
        )
          continue;
        const p = L.trackAt(s, a, 0),
          e = P.at(p[0], p[2]);
        if (!e || e.occ > 0.2 || e.rock > 0.9 || e.can > 0.4) continue;
        const sw = sweepAt(s, a, p[0], p[2], R()),
          nm = sw ? sw.nm : own[k] < 0 ? 'wbunch' : names[own[k]];
        put(
          nm,
          p[0],
          e.y - 0.05,
          p[2],
          1.15,
          sw ? sw.h : COM[nm][6] * 0.85,
          e.gx,
          e.gz,
          sw ? sw.tint : ss(0.3, 0.75, moist[k]),
          s,
          a,
          0.45,
        );
      }
    for (let s = Math.max(s0 + 6, -170); s < s1 - 1; s += 1.5) {
      const ss_ = s + R(),
        a = toe + 0.55 + R() * (bareAt(ss_) + 0.3),
        p = L.trackAt(ss_, a, 0),
        e = P.at(p[0], p[2]);
      if (!e || e.dense < 0.1 || e.occ > 0.5 || Math.abs(e.y - p[1]) > 6) continue;
      const gx = (H(p[0] + 0.6, p[2]) - H(p[0] - 0.6, p[2])) / 1.2,
        gz = (H(p[0], p[2] + 0.6) - H(p[0], p[2] - 0.6)) / 1.2,
        y = e.y + 0.01;
      if (R() < 0.7) emit('wdebris', p[0], y, p[2], 1, 1.2, gx, gz, R(), ss_, a);
      if (R() < 0.45) emit('wlitter', p[0], y, p[2], 1, 1, gx, gz, R(), ss_, a + 0.3);
    }
    colonies(L, P, put);
    grids.push({ s0, ns, nl, ok, dist, edge, moist });
  };
  side(ZONE.s0, ZONE.s1, ZONE.l1);
  let m = where.length / 2;
  const low = (s, a) =>
    (slip && s > slip.s0 - 4 && s < slip.s1 + 4 && a < 9) ||
    (wake && Math.abs(s - wake.s - wake.eye[0] + 2) < 5 && a < wake.eye[1] + 1.5) ||
    (a < 6.5 && s > -135 && s < -80);
  const room = +(ctx.param?.('headroom', 1) ?? 1);
  const X = {
    room,
    lim: (I) => P.limit(I[0], I[1], I[2]),
    at: (s, a) => {
      const p = L.trackAt(s, a, 0),
        e = P.at(p[0], p[2]);
      return e && e.occ < 0.3 && e.rock < 1 && e.dense > 0.1 ? [p[0], e.y, p[2], e.gx, e.gz] : null;
    },
    yaw: (s) => {
      const t = L.trackTangent(s);
      return Math.atan2(-t[0], -t[2]);
    },
  };
  if (wake) {
    const Q = rng(707),
      g = grids[0],
      st = room ? 0.9 : 1.1;
    for (let i = 0; i < g.ns; i++)
      for (let j = 0; j < 6; j++) {
        const k = i * g.nl + j,
          w = ss(6, 3.5, Math.abs(g.s0 + i + 0.5 - wake.s + 0.5));
        if (!w) continue;
        g.edge[k] += 1.3 * w;
        g.dist[k] = 1 - ss(-0.4, 1.6, g.edge[k]);
      }
    for (let s = wake.s - 4; s < wake.s + 4; s += st)
      for (let a = 3.4; a < wake.eye[1] + 1.4; a += st) {
        const ss_ = s + Q() * st,
          aa = a + Q() * st + 0.5 * vn(ss_ / 2, 1, 708),
          p = X.at(ss_, aa),
          c = vn(ss_ / 2.5, aa / 2.5, 709);
        if (!p || c < -0.45) continue;
        const nm = c + 0.5 * (Q() - 0.5) < 0 ? 'wturf4' : 'wbunch4',
          h0w = (0.3 + 0.12 * Q() + 0.08 * c) * (0.8 + 0.3 * ss(3.3, 6, aa)),
          es = ss_ - (wake.s + wake.eye[0]),
          ea = wake.eye[1] - aa;
        //
        const h =
          h0w *
          (1 -
            0.5 *
              ss(-2.5, -1, ea) *
              ss(2.5, 1.2, es) *
              ss(-3.5 - 1.3 * Math.max(ea, 0), -2 - 1.3 * Math.max(ea, 0), es));
        out.push(
          p[0],
          p[1] - 0.04,
          p[2],
          st + 0.25 * Q(),
          Q() * 6.283,
          h / (nm === 'wturf4' ? 0.35 : 0.52),
          Q(),
          K[nm] * 4 + ((Q() * 2) | 0),
          p[3],
          p[4],
          sat(0.45 - 0.5 * c + 0.4 * (Q() - 0.5)),
          sat(0.15 - 0.4 * c),
        );
        where.push(ss_, aa);
      }
  }
  ({ out, where } = breakUp({ out, where }, S, K, KINDS, crispAt, low, X));
  m = where.length / 2;
  const light = canopyLight(out, m, S, KINDS, sun),
    shade = light.shade;
  const flag = new Uint8Array(m);
  for (let i = 0; i < m; i++) {
    const s = where[i * 2],
      a = where[i * 2 + 1];
    if (out[i * S + 7] >> 2 < K.wbunch) continue;
    if (crispAt(s, a)) {
      flag[i] = 4;
      continue;
    }
    if (s > -90 && a < 18) flag[i] |= 1;
    if (s > -84) flag[i] |= 2;
  }
  for (let i = 0; i < m; i++)
    if (flag[i] !== 4 && KINDS[out[i * S + 7] >> 2].tall > 0.35)
      out[i * S + 11] =
        flag[i] & 2
          ? sat(out[i * S + 11] * 0.8 + 0.15 - 0.5 * light.face[i])
          : sat(out[i * S + 11] * 0.5 + 0.22 - 0.32 * light.face[i]);
  for (let i = 0; i < m; i++)
    if (out[i * S + 7] >> 2 === K.wtuft) {
      shade[i] = 0;
      out[i * S + 11] = 0;
    }
  return { out, where, grids, hide, count, shade, flag };
}
//
const N = 512,
  M = N - 1,
  TILE = 4,
  VS = 16,
  Z13 = Array(13).fill(0);
function stamp(sun) {
  const R = rng(913),
    hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    rise = (sun[1] / hl) * 1.8,
    tx = TILE / N;
  let sd = 12345;
  const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) | 0) >>> 8) / 16777216;
  const layer = (fill, ST, hk) => {
    const h = new Float32Array(N * N),
      tone = new Float32Array(N * N),
      kind = new Float32Array(N * N);
    fill(h, tone, kind);
    const OX = Int32Array.from(ST, (q) => Math.round(sx * q)),
      OY = Int32Array.from(ST, (q) => Math.round(sz * q)),
      OR = Float32Array.from(ST, (q) => q * tx * rise),
      nq = ST.length;
    const out = new Uint8Array(N * N * 4),
      lit = new Float32Array(N * N);
    let sum = 0,
      hs = 0;
    for (let y = 0; y < N; y++) {
      const r0 = y << 9,
        ru = ((y - 1) & M) << 9,
        rd = ((y + 1) & M) << 9,
        cu = ((y - 8) & M) << 9,
        cd = ((y + 8) & M) << 9;
      for (let x = 0; x < N; x++) {
        const k = r0 | x,
          c = h[k],
          gx = (h[r0 | ((x + 1) & M)] - h[r0 | ((x - 1) & M)]) / (2 * tx),
          gz = (h[rd | x] - h[ru | x]) / (2 * tx);
        let ndl = (-gx * sun[0] + sun[1] - gz * sun[2]) / Math.sqrt(gx * gx + 1 + gz * gz);
        if (ndl < 0) ndl = 0;
        let sh = 1;
        for (let q = 0; q < nq; q++) {
          const o = h[(((y + OY[q]) & M) << 9) | ((x + OX[q]) & M)] - c - OR[q];
          if (o > 0) {
            const v = 1 - o * 100;
            if (v < sh) {
              sh = v < 0 ? 0 : v;
              if (!sh) break;
            }
          }
        }
        const cav = (h[r0 | ((x + 8) & M)] + h[r0 | ((x - 8) & M)] + h[cu | x] + h[cd | x]) * 0.25 - c;
        const l = (0.3 + ndl * 1.6) * (0.35 + 0.65 * sh) * clamp(1 - cav * 20, 0.45, 1.25);
        lit[k] = l;
        sum += l;
        hs += c;
        out[k * 4] = 255 * Math.min(1, tone[k]);
        out[k * 4 + 3] = 255 * kind[k];
      }
    }
    sum /= N * N;
    hs /= N * N;
    for (let k = 0; k < N * N; k++) {
      out[k * 4 + 1] = 255 * sat((lit[k] / sum) * 0.4);
      out[k * 4 + 2] = 255 * sat(0.5 + (h[k] - hs) * hk);
    }
    return out;
  };
  const PX = new Float32Array(8),
    PY = new Float32Array(8);
  const stone = (h, tone, kind, cx, cy, r, ht, base, t, kd, round = 0) => {
    const S = 5 + ((R() * 3) | 0),
      ph = R() * 6.28,
      el = 0.6 + 0.4 * R(),
      ce = Math.cos(ph),
      se = Math.sin(ph),
      rr = Math.ceil(r * 1.15);
    for (let e = 0; e < S; e++) {
      const a = ((e + 0.5 * R()) / S) * 6.283,
        pd = 0.7 + 0.3 * R();
      PX[e] = Math.cos(a) / pd;
      PY[e] = Math.sin(a) / pd;
    }
    const fa = R() * 6.28,
      fx = Math.cos(fa) * 0.8,
      fy = Math.sin(fa) * 0.8,
      fb = R() * 6.28,
      gx = Math.cos(fb) * 0.7,
      gy = Math.sin(fb) * 0.7;
    const iu = 1 / r,
      iv = 1 / (r * el),
      lim = round ? 1 : 1.3,
      top = base + ht * 1.7;
    for (let j = -rr; j <= rr; j++) {
      const row = ((cy + j) & M) << 9;
      for (let i = -rr; i <= rr; i++) {
        const u = (i * ce + j * se) * iu,
          v = (j * ce - i * se) * iv;
        let d = u * u + v * v;
        if (d > lim) continue;
        const k = row | ((cx + i) & M);
        if (h[k] >= top) continue;
        let z;
        if (round) z = 1 - d;
        else {
          d = 0;
          for (let e = 0; e < S; e++) {
            const q = u * PX[e] + v * PY[e];
            if (q > d) d = q;
          }
          if (d > 1) continue;
          z = 1.6 * (1 - d) + 0.1;
          const z1 = 0.9 - fx * u - fy * v,
            z2 = 0.95 - gx * u - gy * v;
          if (z1 < z) z = z1;
          if (z2 < z) z = z2;
        }
        z = base + ht * (z > 0.05 ? z : 0.05);
        if (z > h[k]) {
          h[k] = z;
          tone[k] = t * (0.85 + 0.15 * (1 - d)) + 0.08 * (rnd() - 0.5);
          kind[k] = kd;
        }
      }
    }
  };
  const strand = (h, tone, kind, x, y, a, len, bend, z0, z1, t, kd, w = 1, arch = 0.004) => {
    x += N * 2;
    y += N * 2;
    let dx = Math.cos(a),
      dy = Math.sin(a);
    const cb = Math.cos(bend),
      sb = Math.sin(bend);
    for (let s = 0; s < len; s++) {
      const u = s / len,
        zz = z0 + (z1 - z0) * u + arch * 4 * u * (1 - u),
        tt = t * (0.7 + 0.4 * u),
        ww = u > 0.7 ? 1 : w;
      for (let e = 0; e < ww; e++) {
        const k = ((((y + dx * e) | 0) & M) << 9) | (((x - dy * e) | 0) & M);
        if (zz >= h[k]) {
          h[k] = zz;
          tone[k] = tt;
          kind[k] = kd;
        }
      }
      x += dx;
      y += dy;
      const nx = dx * cb - dy * sb;
      dy = dx * sb + dy * cb;
      dx = nx;
    }
  };
  const grit = (h, tone, kind, amp, t0, kd) => {
    for (let k = 0; k < N * N; k++) {
      h[k] = amp * rnd();
      tone[k] = t0 + 0.25 * rnd();
      kind[k] = kd;
    }
  };
  const gravel = layer(
    (h, tone, kind) => {
      grit(h, tone, kind, 0.004, 0.25, 0.3);
      const P = Array.from({ length: 14 }, () => [R() * N, R() * N, 30 + 50 * R(), R()]);
      for (let i = 0; i < 2000; i++) {
        const q = 0.15 + (0.85 * i) / 2000;
        let x = R() * N,
          y = R() * N,
          big = 0.5,
          cin = 0.18;
        if (R() < 0.3) {
          const p = P[(R() * 14) | 0];
          x = p[0] + gauss(R) * p[2] + N;
          y = p[1] + gauss(R) * p[2] + N;
          big = p[3];
          cin = p[3] < 0.3 ? 0.45 : 0.12;
        }
        const r = 2 + (2 + 10 * q * q) * (0.4 + 1.2 * R() ** 2) * (0.6 + 0.8 * big);
        stone(
          h,
          tone,
          kind,
          x | 0,
          y | 0,
          r,
          r * tx * 0.6,
          0.004 + 0.012 * q,
          0.2 + 0.8 * R() ** 1.2,
          R() < cin ? 1 : R() * 0.6,
        );
      }
    },
    [3, 8, 16],
    18,
  );
  const thatch = layer(
    (h, tone, kind) => {
      grit(h, tone, kind, 0.003, 0.3, 0);
      for (let i = 0; i < 450; i++) {
        const r = 4 + 10 * R() ** 2.2;
        stone(h, tone, kind, (R() * N) | 0, (R() * N) | 0, r, r * tx * 0.6, 0.002, 0.15 + 0.85 * R(), 0, i % 2);
      }
      for (let i = 0; i < 1100; i++)
        strand(
          h,
          tone,
          kind,
          R() * N,
          R() * N,
          R() * 6.28,
          8 + 22 * R(),
          (R() - 0.5) * 0.05,
          0.01 + 0.01 * R(),
          0.01 + 0.01 * R(),
          0.2 + 0.6 * R(),
          R() < 0.3 ? 1 : 0.5,
          2,
        );
      const G = Array.from({ length: 16 }, () => [R() * N, R() * N, R(), R() * 6.28]);
      for (let i = 0; i < 220; i++) {
        const g = G[i % 16],
          fr = i % 3 === 0,
          cx = (fr ? R() * N : g[0] + gauss(R) * 50) + N,
          cy = (fr ? R() * N : g[1] + gauss(R) * 50) + N,
          s = 0.5 + 0.9 * R() ** 1.5,
          top = 0.07 * s,
          live = sat(g[2] * 1.3 - 0.15 + (R() - 0.5) * 0.5),
          t0 = 0.25 + 0.5 * R();
        stone(h, tone, kind, cx | 0, cy | 0, 9 * s + 3, top * 0.7, 0.01, t0 * 0.6, live > 0.5 ? 1 : 0.5, 1);
        const n = 12 + 18 * s;
        for (let j = 0; j < n; j++) {
          const a = R() < 0.55 ? g[3] + gauss(R) * 0.8 : R() * 6.28,
            len = (8 + 22 * R()) * (0.6 + 0.6 * s),
            z = 0.015 + top * R();
          strand(
            h,
            tone,
            kind,
            cx + gauss(R) * 7 * s,
            cy + gauss(R) * 7 * s,
            a,
            len,
            (R() - 0.5) * 0.1,
            z,
            z * (0.3 + 0.8 * R()),
            t0 + 0.35 * R(),
            R() < live ? 1 : 0.5,
            R() < 0.6 ? 3 : 2,
            0.02,
          );
        }
      }
      for (let i = 0; i < 120; i++) {
        const g = G[i % 16];
        stone(
          h,
          tone,
          kind,
          (g[0] + gauss(R) * 60 + N) | 0,
          (g[1] + gauss(R) * 60 + N) | 0,
          2.5 + 2.5 * R(),
          0.004,
          0.03 + 0.04 * R(),
          0.3 + 0.7 * R(),
          0.25,
        );
      }
    },
    [4, 10, 20],
    12,
  );
  const earth = layer(
    (h, tone, kind) => {
      const SU = Float32Array.from({ length: N }, (_, i) => Math.sin((i / N) * 6.2832));
      for (let k = 0; k < N * N; k++) {
        const x = k & M,
          y = k >> 9,
          b =
            0.5 *
              SU[(2 * x + ((100 * SU[(3 * y) & M]) | 0) + N) & M] *
              SU[(3 * y + ((80 * SU[(2 * x) & M]) | 0) + N) & M] +
            0.3 * SU[(5 * x + 4 * y + ((160 * SU[(3 * y) & M]) | 0) + N) & M];
        h[k] = 0.02 + 0.015 * b + 0.004 * rnd();
        tone[k] = 0.25 + 0.2 * b + 0.2 * rnd();
      }
      const G = Array.from({ length: 18 }, () => [R() * N, R() * N, 25 + 45 * R(), R()]);
      for (let i = 0; i < 1300; i++) {
        const q = 0.15 + (0.85 * i) / 1300,
          g = G[i % 18],
          cl = R() < 0.5,
          x = ((cl ? g[0] + gauss(R) * g[2] : R() * N) + N) | 0,
          y = ((cl ? g[1] + gauss(R) * g[2] : R() * N) + N) | 0;
        const r = 2.5 + (3 + 13 * q * q) * (0.4 + 1.1 * R() ** 2) * (cl ? 0.6 + 0.8 * g[3] : 0.8),
          peb = R() < 0.2;
        stone(
          h,
          tone,
          kind,
          x,
          y,
          r,
          r * tx * (peb ? 0.7 : 0.55),
          h[(y & M) * N + (x & M)] - 0.005,
          0.35 + 0.65 * R(),
          peb ? 0.5 : 0,
          peb ? 0 : +(i % 3 === 0),
        );
      }
      for (let i = 0; i < 300; i++) {
        const g = G[i % 18],
          x = (g[0] + gauss(R) * 50) | 0,
          y = (g[1] + gauss(R) * 50) | 0,
          z = h[(y & M) * N + (x & M)] + 0.03;
        strand(
          h,
          tone,
          kind,
          x,
          y,
          g[3] * 6 + gauss(R) * 0.7,
          14 + 26 * R(),
          (R() - 0.5) * 0.04,
          z,
          z,
          0.3 + 0.7 * R(),
          1,
          3,
        );
      }
    },
    [3, 8, 16],
    14,
  );
  return [gravel, thatch, earth];
}
function texture(d, layers) {
  const levels = 10,
    tex = d.createTexture({ size: [N, N, layers.length], format: 'rgba8unorm', mipLevelCount: levels, usage: 6 });
  layers.forEach((cur, L) => {
    for (let l = 0, n = N; l < levels; l++, n >>= 1) {
      d.queue.writeTexture({ texture: tex, mipLevel: l, origin: [0, 0, L] }, cur, { bytesPerRow: n * 4 }, [n, n, 1]);
      if (n === 1) break;
      const h = n >> 1,
        nx = new Uint8Array(h * h * 4),
        w = n * 4;
      for (let y = 0; y < h; y++)
        for (let x = 0, o = y * 2 * w, q = y * h * 4; x < h; x++, o += 8, q += 4)
          for (let c = o, e = q; e < q + 4; c++, e++)
            nx[e] = (cur[c] + cur[c + 4] + cur[c + w] + cur[c + w + 4] + 2) >> 2;
      cur = nx;
    }
  });
  return tex;
}
function buildGround(ctx, P, G, KINDS, S, PAL) {
  //
  const L = ctx.layout,
    T = ctx.terrain,
    H = (x, z) => {
      const h = T.heightAt(x, z);
      return x > -100 && x < -40 && z > 12 && T.surfaceAt ? Math.min(h, T.surfaceAt(x, z)) : h;
    },
    sun = L.SUN_DIR || [0, 1, 0],
    hl = Math.hypot(sun[0], sun[2]) || 1,
    toe = P.toe ?? 2.1;
  const V = [],
    I = [],
    chunks = [],
    C = 0.5,
    REACH = 21;
  for (const g of G.grids) {
    const s0 = Math.max(g.s0 + 10, -170),
      s1 = g.s0 + g.ns - 1,
      l0 = toe + 0.3,
      ns = Math.floor((s1 - s0) / C),
      nl = Math.floor((REACH - l0) / C),
      W = nl + 1,
      n = (ns + 1) * W;
    const F = () => new Float32Array(n),
      occ = F(),
      shd = F(),
      cr = F(),
      cg = F(),
      cb = F(),
      cw = F(),
      cov = F(),
      Y = F();
    const splat = (s, a, r, fn) => {
      const m = Math.ceil((r * 1.2) / C),
        ci = Math.round((s - s0) / C),
        cj = Math.round((a - l0) / C);
      for (let i = Math.max(0, ci - m); i <= Math.min(ns, ci + m); i++)
        for (let j = Math.max(0, cj - m); j <= Math.min(nl, cj + m); j++) {
          const d = (((i - ci) ** 2 + (j - cj) ** 2) * C * C) / (r * r);
          if (d < 1.5) fn(i * W + j, Math.exp(-2 * d));
        }
    };
    for (let i = 0; i < G.where.length / 2; i++) {
      const o = i * S,
        k = KINDS[G.out[o + 7] >> 2],
        s = G.where[i * 2],
        a = G.where[i * 2 + 1];
      if (!k.tall || k.tall < 0.1 || a < 0 || s < s0 - 3 || a > REACH + 3) continue;
      const h = G.out[o + 5] * k.tall,
        r = G.out[o + 3] * 0.7,
        w = k.name === 'wsprig' ? 0.3 : k.tall === 0.3 && k.name !== 'wturf' ? 0.2 : 1;
      const pal = PAL[k.pal],
        t = G.out[o + 10],
        dk = 1 - 0.6 * G.out[o + 11],
        gs = s > -94 ? Math.max(0, G.out[o + 11] - 0.2) * 1.5 : 0,
        col = [0, 1, 2].map((c) => (pal[0][c] + (pal[1][c] - pal[0][c]) * t) * dk);
      splat(s, a, r, (q, f) => {
        occ[q] += w * f * (1 + gs);
        shd[q] += gs * f;
      });
      splat(s, a, r * 1.6, (q, f) => {
        f *= w;
        cr[q] += col[0] * f;
        cg[q] += col[1] * f;
        cb[q] += col[2] * f;
        cw[q] += f;
      });
      const tg = L.trackTangent(s),
        tl = Math.hypot(tg[0], tg[2]),
        us = (sun[0] * tg[0] + sun[2] * tg[2]) / tl / hl,
        ua = (-sun[0] * tg[2] + sun[2] * tg[0]) / tl / hl;
      const len = Math.min(2.0, ((h * hl) / Math.max(0.1, sun[1])) * 0.6);
      for (let u = 0.25; u <= 1; u += 0.375)
        splat(s - us * len * u, a - ua * len * u, r * 0.8, (q, f) => {
          shd[q] += 0.55 * w * f * (1.2 - 0.6 * u);
        });
    }
    const smp = (A, s, a) => {
      const fi = clamp(s - g.s0 - 0.5, 0, g.ns - 1.001),
        fj = clamp(a - 2 - 0.5, 0, g.nl - 1.001),
        i = fi | 0,
        j = fj | 0,
        u = fi - i,
        v = fj - j,
        k = i * g.nl + j;
      return (A[k] * (1 - v) + A[k + 1] * v) * (1 - u) + (A[k + g.nl] * (1 - v) + A[k + g.nl + 1] * v) * u;
    };
    const base = V.length / VS;
    for (let i = 0; i <= ns; i++) {
      const s = s0 + i * C,
        p = L.trackPos(s),
        t = L.trackTangent(s),
        tl = Math.hypot(t[0], t[2]);
      const near = ss(-94, -88, s),
        band = ss(-0.35, 0.25, vn(s / 3.1, 1.7, 304) + 0.5 * vn(s / 11, 4.1, 305)),
        bw = 0.25 + 0.3 * sat(0.5 + vn(s / 2.3, 8.2, 306));
      for (let j = 0; j <= nl; j++) {
        const a = l0 + j * C,
          x = p[0] - (t[2] / tl) * a,
          z = p[2] + (t[0] / tl) * a,
          q = i * W + j;
        const gp = ss(-1.1, -0.2, clumpAt(s, a)[0]);
        if (near <= 0 && a > 7 && (gp <= 0 || a > 18)) {
          V.push(x, p[1], z, ...Z13);
          continue;
        }
        const y = H(x, z),
          e = P.at(x, z);
        const gx = (H(x + 0.4, z) - H(x - 0.4, z)) / 0.8,
          gz = (H(x, z + 0.4) - H(x, z - 0.4)) / 0.8;
        const edge = smp(g.edge, s, a) - (a < 2.5 ? 2.5 - a : 0),
          dist = smp(g.dist, s, a);
        const oc = 1 - Math.exp(-occ[q]),
          sh = 1 - Math.exp(-shd[q]);
        const grav = Math.max(gp * gritAt(s, a), 1 - ss(-0.5, 0.7, edge + 0.5 * vn(x / 1.3, z / 1.3, 301)));
        const cind = Math.max(
          0.7 * band * ss(bw + 0.4, bw, Math.abs(a - l0 - 0.6 - 0.2 * vn(s / 4, 2, 307))),
          0.8 * ss(0.1, 0.6, fbm(s / 8, a / 3, 2, 302)),
        );
        let c =
          e && e.dense > 0.1
            ? (1 - sat(e.occ * 2) * ss(toe + 0.6, toe + 1.2, a)) *
              (1 - ss(0.6, 1.0, e.rock)) *
              (1 - ss(0.3, 0.6, e.can))
            : 0;
        c *=
          ss(l0, l0 + 0.5, a) *
          ss(REACH, REACH - 4, a + 1.5 * vn(s / 5, 3, 308)) *
          ss(s0, s0 + 10, s) *
          ss(s1, s1 - 3, s) *
          (1 - ss(1.0, 1.4, Math.hypot(gx, gz)));
        const soil = ss(0.35, 0.8, dist);
        const th = near * Math.max(ss(0.1, 0.6, cw[q]), 0.8 * smp(g.ok, s, a) * ss(0, 1.5, edge));
        cov[q] = c * Math.max(grav, soil, th, gp);
        Y[q] = y;
        const iw = cw[q] > 1e-3 ? 1 / cw[q] : 0;
        const mo = smp(g.moist, s, a),
          dflt = [0.17 - 0.06 * mo, 0.14 - 0.025 * mo, 0.09 - 0.035 * mo],
          bl = sat(cw[q] * 2);
        V.push(
          x,
          y,
          z,
          cov[q],
          gx,
          gz,
          grav,
          cind,
          oc,
          sh,
          ss(0.1, 0.7, dist),
          gp * bareAt(s, a),
          dflt[0] + (cr[q] * iw - dflt[0]) * bl,
          dflt[1] + (cg[q] * iw - dflt[1]) * bl,
          dflt[2] + (cb[q] * iw - dflt[2]) * bl,
          gp,
        );
      }
    }
    for (let i0 = 0; i0 < ns; i0 += 40) {
      const st = I.length,
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = i0; i < Math.min(ns, i0 + 40); i++)
        for (let j = 0; j < nl; j++) {
          const a = i * W + j,
            b = a + 1,
            c = a + W,
            d = c + 1;
          if (Math.max(cov[a], cov[b], cov[c], cov[d]) < 0.15) continue;
          if (Math.max(Y[a], Y[b], Y[c], Y[d]) - Math.min(Y[a], Y[b], Y[c], Y[d]) > 0.8) continue;
          I.push(base + a, base + c, base + b, base + b, base + c, base + d);
          for (const q of [a, d])
            for (let e = 0; e < 3; e++) {
              const v = V[(base + q) * VS + e];
              lo[e] = Math.min(lo[e], v - 1);
              hi[e] = Math.max(hi[e], v + 1);
            }
        }
      if (I.length > st) chunks.push({ st, n: I.length - st, lo, hi });
    }
  }
  return { V: new Float32Array(V), I: new Uint32Array(I), chunks, sun };
}
function drawGround(ctx, W, D) {
  if (!D.I.length) return null;
  const d = ctx.device,
    vb = ctx.buffer(D.V, 32),
    ib = ctx.buffer(D.I, 16),
    tex = texture(d, stamp(D.sun));
  const smp = d.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });
  const lay = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: 2, sampler: {} },
    ],
  });
  const grp = d.createBindGroup({
    layout: lay,
    entries: [
      { binding: 0, resource: tex.createView({ dimension: '2d-array' }) },
      { binding: 1, resource: smp },
    ],
  });
  const lite = ['terrainVisN', 'objShadow1', 'dynShadow1', 'sunAtt', 'steamShadow'].every((f) =>
    (ctx.commonWGSL || '').includes(`fn ${f}(`),
  );
  const code = /*wgsl*/ `
@group(1) @binding(0) var wgT: texture_2d_array<f32>;
@group(1) @binding(1) var wgS: sampler;
struct WV { @builtin(position) pos: vec4f, @location(0) w: vec4f, @location(1) g: vec4f, @location(2) m: vec4f, @location(3) c: vec4f, @location(4) l: vec4f };
@vertex fn vs(@location(0) p: vec4f, @location(1) g: vec4f, @location(2) m: vec4f, @location(3) c: vec4f) -> WV {
let d = distance(p.xyz, frame.camPos.xyz); let n = normalize(vec3f(-g.x, 1.0, -g.y));
let w = p.xyz + n * (0.02 + d * 0.0015);
let k = max(0.0, (d - (0.015 + d * 0.006)) / max(d, 0.01));
return WV(frame.viewProj * vec4f(frame.camPos.xyz + (w - frame.camPos.xyz) * k, 1.0), vec4f(w, p.w), g, m, c, vec4f(groundAmbient(w, n, n) * trainOcc(w, n), ${lite ? 'terrainVisN(w, n) * steamShadow(w) * sunAtt(w)' : 'groundSun(w, n)'}));
}
fn wgK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
@fragment fn fs(i: WV) -> GOut {
let q = i.w.xz / 4.0; let dx = dpdx(q) * 0.7; let dy = dpdy(q) * 0.7;
let sel = 0.5 + 0.5 * sin(q.x * 2.3 + sin(q.y * 1.7) * 1.5) * sin(q.y * 2.9 + q.x * 0.8);
let g0 = textureSampleGrad(wgT, wgS, q, 0, dx, dy); let g1 = textureSampleGrad(wgT, wgS, q + vec2f(0.37, 0.61), 0, dx, dy);
let s0 = textureSampleGrad(wgT, wgS, q, 1, dx, dy); let s1 = textureSampleGrad(wgT, wgS, q + vec2f(0.53, 0.29), 1, dx, dy);
let e0 = textureSampleGrad(wgT, wgS, q + vec2f(0.21, 0.77), 2, dx, dy);
let gr = select(g0, g1, g1.z - g0.z + (sel - 0.5) * 0.8 > 0.0);
let so = select(s0, s1, s1.z - s0.z + (0.5 - sel) * 0.8 > 0.0);
let fp = (length(dx) + length(dy)) * 5.7; let far = smoothstep(0.1, 0.3, fp);
let amp = mix(1.4, 3.5, far);
let isG = i.g.z + (gr.z - so.z) * amp + (sel - 0.5) * 0.3 > 0.5;
let isS = !isG && (i.m.w - 0.5) * 1.6 + (e0.z - so.z) * amp * 0.6 + (sel - 0.5) * 0.3 > 0.0;
let t = select(select(so, e0, isS), gr, isG);
if (i.w.w * 1.5 + (t.z - 0.5) * amp + (sel - 0.5) * 0.25 < 0.5) { discard; }
let gn = normalize(vec3f(-i.g.x, 1.0, -i.g.y)); let L = frame.sunDir.xyz; let V = normalize(frame.camPos.xyz - i.w.xyz);
let sp = i.w.xyz + gn * 0.15 + L * 0.2;
let E = frame.sunE.rgb * i.l.w${lite ? ' * objShadow1(sp) * dynShadow1(sp)' : ''} * (1.0 - (0.7 - 0.2 * i.c.w) * i.m.y);
let A = i.l.rgb * (0.6 + 0.7 * t.z) * (1.0 - 0.4 * i.m.x);
let lit = max(0.1, 1.0 + (t.y / 0.4 - 1.0) * (1.0 + 0.8 * smoothstep(0.02, 0.08, fp)));
let lam = mix(max(dot(gn, L), 0.05) * 1.3, 0.12 + 1.1 * max(dot(gn, L), 0.0), i.c.w);
var c: vec3f;
if (isG) {
let cind = step(0.8 - 0.6 * i.g.w, gr.w);
var alb = mix(vec3f(0.155, 0.134, 0.11) * (0.45 + 1.1 * gr.x), vec3f(0.05, 0.047, 0.044) * (0.6 + 0.8 * gr.x), cind * (1.0 - far));
alb = mix(alb, mix(vec3f(0.15, 0.136, 0.117), vec3f(0.065, 0.06, 0.056), 0.15 + 0.45 * i.g.w), far);
c = alb * (A + E * lam * lit);
} else if (isS) {
let alb = mix(mix(vec3f(0.17, 0.118, 0.07), vec3f(0.175, 0.158, 0.135), smoothstep(0.2, 0.4, e0.w)), vec3f(0.22, 0.175, 0.115), smoothstep(0.65, 0.85, e0.w)) * (0.4 + 1.3 * e0.x);
c = alb * (A + E * lam * lit);
} else {
let grow = saturate(0.85 + 0.4 * i.m.x - 1.1 * i.m.z - 0.4 * i.c.w);
let veg = smoothstep(0.12, 0.4, so.w + (grow - 0.6) * 0.5) ;
let live = saturate(so.w * 2.0 - 1.0) * (1.0 - 0.85 * i.c.w);
let tone = 0.45 + 1.1 * so.x;
let earth = vec3f(0.13, 0.104, 0.076) * tone;
let straw = mix(mix(vec3f(0.19, 0.155, 0.105), vec3f(0.22, 0.16, 0.09), i.c.w), i.c.rgb, 0.45 - 0.15 * i.c.w);
let green = mix(i.c.rgb, i.c.rgb * vec3f(0.8, 1.0, 0.9), 0.5);
let alb = mix(straw, green, live) * tone;
let cs = dot(V, L);
let can = max(wgK(cs) + 0.25 * wgK(-cs), 1.1 * lam * i.c.w) * 1.05 * mix(0.35, 1.25, smoothstep(0.3, 0.8, so.z));
let leafc = alb * (A * 1.1 + E * can * mix(1.0, lit, 0.7));
c = mix(earth * (A + E * lam * lit), leafc, veg);
}
return makeOut(c, i.w.xyz, i.w.xyz);
}`;
  ctx.addDrawable({
    label: 'cover-wground',
    code,
    bindGroupLayout: lay,
    bindGroup: grp,
    vertexBuffers: [
      {
        arrayStride: VS * 4,
        attributes: [0, 1, 2, 3].map((j) => ({ shaderLocation: j, offset: j * 16, format: 'float32x4' })),
      },
    ],
    draw(pass, v) {
      if (!W.on) return;
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (const c of D.chunks) {
        if (
          v.planes &&
          !v.planes.every(
            (p) =>
              p[0] * (p[0] > 0 ? c.hi[0] : c.lo[0]) +
                p[1] * (p[1] > 0 ? c.hi[1] : c.lo[1]) +
                p[2] * (p[2] > 0 ? c.hi[2] : c.lo[2]) +
                p[3] >
              0,
          )
        )
          continue;
        pass.drawIndexed(c.n, 1, c.st);
      }
    },
  });
  return () => {
    vb.destroy();
    ib.destroy();
    tex.destroy();
  };
}
//
function shadeWGSL(k0, stems = true) {
  return {
    alb: `let wfl = select(0u, u32(O.c.z / 2.0), k >= ${k0 * 7}u); let wsel = O.c.z - 2.0 * f32(wfl); let crisp = select(0.0, 1.0, (wfl & 4u) != 0u); let wide = select(0.0, 1.0, (wfl & 2u) != 0u);
if (k >= ${k0 * 7}u) {
let sw = fract(rnd * 7.13); let t2 = saturate(wsel + (sw - 0.5) * 0.45);
if (K.z != 0.0) { if (part < 2u) { alb = mix(cvK[k + part * 2u].rgb, cvK[k + part * 2u + 1u].rgb, wsel) * (0.62 + 0.76 * rnd) * (0.74 + 0.52 * tone) * (1.0 - 0.6 * fract(O.c.w)); } }
else {
let cure = (0.5 - saturate(v.p.w * 1.6)) * 0.2 * (1.0 - crisp);
if (part == 0u) { alb = mix(cvK[k].rgb, cvK[k + 1u].rgb, saturate(t2 + cure)); alb = mix(mix(cvK[k + 2u].rgb, cvK[k + 3u].rgb, t2) * 0.85, alb, select(smoothstep(0.05, 0.6, v.p.w + 0.2), 1.0, rug)); }
else if (part == 1u) { alb = mix(cvK[k + 2u].rgb, cvK[k + 3u].rgb, t2); }
else if (part == 4u) { alb = mix(vec3f(0.13, 0.102, 0.047), vec3f(0.082, 0.11, 0.046), t2); }
alb = mix(alb, alb * mix(vec3f(1.04, 0.99, 1.0), vec3f(0.92, 1.02, 1.0), t2), wide);
if (k == ${(k0 + 1) * 7}u && part == 0u) { alb = mix(alb, alb * vec3f(0.97, 1.05, 1.05), wide); }
alb *= mix(0.73 + 0.54 * rnd, 0.7 + 0.6 * rnd, max(wide, crisp)) * (0.9 + 0.2 * tone) * (1.0 - 0.6 * fract(O.c.w));
}
}`,
    lit: `} else if (k >= ${k0 * 7}u && leaf) {
let form = cvK[k + 1u].w * mix(1.0, 1.4, wide); let trk = cvK[k + 2u].w; let gain = cvK[k + 3u].w; let shk = cvK[k + 4u].w; let tall = cvK[k + 5u].w;
let head = part == 3u;
let tr = alb * select(mix(vec3f(0.67, 0.53, 0.28), vec3f(0.62, 0.52, 0.3), crisp) * trk, vec3f(1.0, 0.85, 0.6), head);
let ndl = dot(n, L); let cs = dot(V, L); let fl = saturate(ndl * 1.1 + 0.4);
let mass = alb * cvK_(cs) + tr * cvK_(-cs);
let body = alb * fl * fl * 1.5 + tr * 0.3 * saturate(-cs);
let deep = smoothstep(0.05, 0.95, v.o.w);
let up = saturate(v.p.y / tall);
let hard = max(wide, crisp);
let flank = max(0.1, mix(1.0, mix(mix(0.56, 0.5, hard), mix(1.26, 1.3, hard), saturate(0.5 + 0.9 * ndl)), form));
let cast_ = mix(mix(0.4, 0.28, wide), 1.0, smoothstep(nb - 0.2, nb + 0.12, up + 0.12));
let vis = mix(mix(0.13, 0.06, hard), mix(1.28, 1.38, hard), deep) * flank * cast_;
let tip = saturate(v.p.w * 1.6);
c = (alb + tr * 0.4) * Lt.rgb * mix(vec3f(0.92, 1.04, 1.12), vec3f(1.0), cast_) * mix(mix(0.3, 0.2, hard), 1.0, deep) * (0.7 + 0.3 * saturate(n.y)) * (1.0 - mix(0.15, 0.2, crisp) * nb);
c += E * mix(body, mass, saturate(mix(0.48, 0.45, crisp) - 0.15 * form)) * vis * mix(1.0, shn, tip) * gain * mix(mix(1.42, 1.36, wide), 1.42, crisp);
${stems ? 'c *= mix(1.0, 1.0 + (shn - 1.07) * 0.6, tip);' : ''}
if (v.p.w == 0.0) { let fr = smoothstep(0.015, 0.08, O.s1.w); g = vec4f(v.p.xyz * O.a.w * vec3f(2.5, 1.0, 2.5) + tone, 1.0 - 0.4 * fr);
if (rug) { g = vec4f(w.x, w.z, v.p.y * clamp(1.0 / max(h, 0.3), 0.8, 1.8) / mix(0.14, 0.2, saturate(O.s1.w / 0.04)) - select(0.0, 9.0, (wfl & 1u) != 0u), -1.0 - 0.99 * fr); } }
let back = pow(saturate(-cs), 3.0);
c += E * tr * back * select(0.3 * tip * up * deep, 0.35, head) * cast_;
let hv = normalize(L + V); c += E * pow(saturate(dot(normalize(n + vec3f(0.0, 0.5, 0.0)), hv)), 12.0) * shk * (0.4 + 0.6 * wsel) * vis * (0.5 + rnd);
`,
  };
}
//
const wearOn = (ctx) => !!WEAR.verge && !ctx.baking && ctx.quality !== 'ref' && !!(ctx.param?.('wverge', 1) ?? 1);
export async function prepareWear(ctx, P, C, K, KINDS, S, slip) {
  if (!wearOn(ctx) || !P.sets || !P.at || K.wbunch === undefined) return null;
  try {
    const t0 = performance.now();
    const G = grow(ctx, P, S, K, KINDS, slip, WAKE.on ? WAKE : null);
    const m = G.where.length / 2;
    if (!m) return null;
    const { kept, split } = P.sets,
      data = new Float32Array((P.n + m) * S),
      where = new Float32Array((P.n + m) * 2);
    let w = 0;
    const cp = (i) => {
      data.set(P.data.subarray(i * S, i * S + S), w * S);
      where[w * 2] = P.where[i * 2];
      where[w * 2 + 1] = P.where[i * 2 + 1];
      w++;
    };
    for (let i = 0; i < split; i++) if (!G.hide[i]) cp(i);
    const a = w;
    for (let i = kept; i < split; i++) if (G.hide[i]) cp(i);
    const b = w;
    data.set(G.out, w * S);
    where.set(G.where, w * 2);
    w += m;
    const c = w;
    for (let i = split; i < P.n; i++) cp(i);
    P.data = data;
    P.where = where;
    P.n = w;
    P.sets = { ...P.sets, split: c };
    const L = ctx.layout,
      W = {
        G,
        a,
        b,
        c,
        live: true,
        on: false,
        stats: { n: m, hidden: b - a, ms: Math.round(performance.now() - t0), count: G.count },
      };
    W.near = (p) => {
      const [s, l] = L.trackProject(p[0], p[2]);
      return s > ZONE.s0 - 40 && s < ZONE.s1 + 40 && Math.abs(l) < 58 && p[1] - L.trackPos(s)[1] < 30;
    };
    W.active = (fr) => {
      return W.live && W.near(fr.camPos);
    };
    {
      const at = W.active,
        held = __onpath.holdPerShot((p) => at({ camPos: p }));
      W.active = (fr) => !!W.live && held(fr.camPos);
    }
    W.skips = (Q, S_, NT) => {
      const u = [new Uint8Array(NT).fill(1), new Uint8Array(NT).fill(1)];
      for (let i = 0; i < Q.n; i++) {
        const t = Q.data[i * S_ + 7] * 3;
        for (let l = 0; l < 3; l++) {
          if (i < b || i >= c) u[0][t + l] = 0;
          if (i < a || i >= b) u[1][t + l] = 0;
        }
      }
      return u;
    };
    const above = P.sets.above;
    P.sets.above = (cam, c) => !W.near(cam) && above(cam, c);
    W.bind = (ctx2) => {
      const d = ctx2.device,
        buf = d.createBuffer({ label: 'cover-wear', size: 16, usage: 64 | 8 }),
        u = new Float32Array(4);
      return {
        binding: { binding: 12, layout: { visibility: 7, buffer: { type: 'uniform' } }, resource: { buffer: buf } },
        cull: `@group(1) @binding(12) var<uniform> wvU: vec4f;\n`,
        test: `\n  if (wvU.x > 0.5) { if (g.x >= ${a}u && g.x < ${b}u) { return; } } else if (g.x >= ${b}u && g.x < ${c}u) { return; }`,
        update(fr, U) {
          W.on = W.active(fr);
          u[0] = W.on ? 1 : 0;
          d.queue.writeBuffer(buf, 0, u);
        },
        shade: (stems) => shadeWGSL(K.wbunch, stems),
        dispose() {
          buf.destroy();
        },
      };
    };
    let un = null;
    if (ctx.param?.('wvground', 1) ?? 1)
      try {
        const t1 = performance.now(),
          D = buildGround(ctx, P, G, KINDS, S, WPAL);
        W.stats.groundMs = Math.round(performance.now() - t1);
        W.stats.groundTris = D.I.length / 3;
        const t2 = performance.now();
        un = drawGround(ctx, W, D);
        W.stats.texMs = Math.round(performance.now() - t2);
      } catch (e) {
        console.warn('cover wear ground:', e);
      }
    W.start = (c) => {
      const L = c.engine?.drawables;
      if (!un || !L) return;
      const i = L.findLastIndex((d) => d.label === 'cover-wground');
      if (i >= 0) L.push(L.splice(i, 1)[0]);
    };
    W.dispose = () => un?.();
    for (let i = 0; i < m; i++) data[(b + i) * S + 10] += 2 * (un ? G.flag[i] : G.flag[i] & 6);
    P.wear = W;
    return W;
  } catch (e) {
    console.warn('cover wear:', e);
    return null;
  }
}
