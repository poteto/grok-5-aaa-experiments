import {
  Out,
  CHANNELS,
  rng,
  seedOf,
  stalk,
  blade,
  oval,
  tint,
  UP,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  clamp,
  mix,
  ss,
} from './forms.js';
import { cameraAt, SHOTS } from '../../../camera.js';
import { SITES } from '../../../physics/sites.js';
import { groundH, blocked, POT_SOCKETS } from '../../../layout.js';

export const SPREAD = {
  fill: 1.25,
  tris: { clearing: 0, doorway: 230000, corridor: 30000 },
  min: 0.065,
  clear: 1.7,
  gain: 0.98,
};
const GOLD = 2.39996;
const NAME = /^under-i-s_(begonia|calathea)_(\d+)_(\d+)(?:_(\d+))?_leaf$/;

const ASPECT = [0.29, 0.26, 0.18, 0.31];

const LOD = [
  [8, 12, 4, 3],
  [6, 10, 3, 3],
  [4, 8, 3, 3],
];

class Fast extends Out {
  constructor() {
    super();
    this.cap = 8192;
    this.A = CHANNELS.map(([, n]) => new Float32Array(this.cap * n));
    this.Ix = new Uint32Array(this.cap * 6);
    this.ni = 0;
    this.w0 = [0, 0, 0, 0];
    this.w1 = this.w0;
  }
  v(p, n, u, w, c, ao, f = 0) {
    if (this.n === this.cap) {
      this.cap *= 2;
      this.A = this.A.map((a) => {
        const b = new Float32Array(a.length * 2);
        b.set(a);
        return b;
      });
    }
    const [P, N, U, C, W, E] = this.A,
      i = this.n++,
      a = i * 3,
      b = i * 4,
      e = this.ex,
      w0 = this.w0,
      w1 = this.w1;
    P[a] = p[0];
    P[a + 1] = p[1];
    P[a + 2] = p[2];
    N[a] = n[0];
    N[a + 1] = n[1];
    N[a + 2] = n[2];
    U[i * 2] = u;
    U[i * 2 + 1] = w;
    C[b] = c[0];
    C[b + 1] = c[1];
    C[b + 2] = c[2];
    C[b + 3] = clamp(ao, 0.05, 1);
    W[b] = w0[0] + (w1[0] - w0[0]) * f;
    W[b + 1] = w1[1];
    W[b + 2] = w0[2] + (w1[2] - w0[2]) * f;
    W[b + 3] = w0[3] + (w1[3] - w0[3]) * f;
    E[b] = e[0];
    E[b + 1] = e[1];
    E[b + 2] = e[2];
    E[b + 3] = e[3];
    return i;
  }
  grid(nu, nv, fn, hint, wrap = false) {
    const W = nu + 1,
      cnt = W * (nv + 1),
      G = new Array(cnt),
      Q = new Float64Array(cnt * 3),
      base = this.n;
    for (let j = 0, k = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++, k++) {
        const g = (G[k] = fn(i, j));
        Q[k * 3] = g[0][0];
        Q[k * 3 + 1] = g[0][1];
        Q[k * 3 + 2] = g[0][2];
      }
    const nrm = (k, o) => {
      const i = k % W,
        j = (k / W) | 0;
      const l = (j * W + (i > 0 ? i - 1 : wrap ? nu - 1 : 0)) * 3,
        r = (j * W + (i < nu ? i + 1 : wrap ? 1 : nu)) * 3,
        d = (j > 0 ? k - W : k) * 3,
        t = (j < nv ? k + W : k) * 3;
      const ax = Q[r] - Q[l],
        ay = Q[r + 1] - Q[l + 1],
        az = Q[r + 2] - Q[l + 2],
        bx = Q[t] - Q[d],
        by = Q[t + 1] - Q[d + 1],
        bz = Q[t + 2] - Q[d + 2];
      o[0] = ay * bz - az * by;
      o[1] = az * bx - ax * bz;
      o[2] = ax * by - ay * bx;
      return o;
    };
    const mid = (nv >> 1) * W + (nu >> 1),
      h = typeof hint === 'function' ? hint(G[mid][0]) : hint,
      o = [0, 0, 0],
      flip = dot(nrm(mid, o), h) < 0;
    for (let k = 0; k < cnt; k++) {
      const g = G[k];
      nrm(k, o);
      const l = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]);
      if (l < 1e-12) this.v(g[0], h, g[1], g[2], g[3], g[4], g[5]);
      else {
        const s = (flip ? -1 : 1) / l;
        o[0] *= s;
        o[1] *= s;
        o[2] *= s;
        this.v(g[0], o, g[1], g[2], g[3], g[4], g[5]);
      }
    }
    if (this.ni + nu * nv * 6 > this.Ix.length) {
      const b = new Uint32Array(this.Ix.length * 2);
      b.set(this.Ix);
      this.Ix = b;
    }
    const I = this.Ix;
    let q = this.ni;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i,
          c = a + W;
        I[q++] = a;
        I[q++] = flip ? c + 1 : a + 1;
        I[q++] = flip ? a + 1 : c + 1;
        I[q++] = a;
        I[q++] = flip ? c : c + 1;
        I[q++] = flip ? c + 1 : c;
      }
    this.ni = q;
    return base;
  }
  build() {
    const g = { index: this.Ix.slice(0, this.ni) };
    CHANNELS.forEach(([k, n], i) => {
      g[k] = this.A[i].slice(0, this.n * n);
    });
    return g;
  }
}

function view(t) {
  const c = cameraAt(t),
    F = norm(sub(c.target, c.position)),
    R = norm(cross(F, UP));
  return { p: c.position, F, R, U: cross(R, F), k: Math.tan(c.fovY / 2) };
}
function seen(c, p, rad) {
  const d = sub(p, c.p),
    z = dot(d, c.F);
  if (z < 0.3) return 0;
  const s = rad / z / c.k,
    x = (Math.abs(dot(d, c.R) / z / c.k) * 9) / 16,
    y = Math.abs(dot(d, c.U) / z / c.k);
  const inside = clamp(0.5 + (1 - x) / ((s * 9) / 8)) * clamp(0.5 + (1 - y) / (s * 2));
  return s * inside;
}

function place(proto, xf) {
  const X = (p) => [0, 4, 8].map((o) => xf[o] * p[0] + xf[o + 1] * p[1] + xf[o + 2] * p[2] + xf[o + 3]);
  const kh = Math.hypot(xf[0], xf[1], xf[2]),
    kv = xf[5],
    ka = (kh * (kh + 2 * kv)) / 3,
    root = [xf[3], xf[7], xf[11]];
  const leaves = proto.leaves.map((L) => ({ ...L, c: X(L.c), area: L.area * ka }));
  let rad = 0;
  for (const L of leaves) rad = Math.max(rad, Math.hypot(L.c[0] - root[0], L.c[2] - root[2]));
  return {
    ...proto,
    root,
    leaves,
    rad,
    cen: X(proto.cen),
    area: proto.area * ka,
    h: proto.top * kv,
    top: root[1] + proto.top * kv,
  };
}

function meanColour(g) {
  const P = g.position,
    C = g.color,
    E = g.extra,
    I = g.index,
    s = [0, 0, 0];
  let A = 0;
  for (let t = 0; t < I.length; t += 3) {
    if (E[I[t] * 4] >= 2.99) continue;
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    A += w * 3;
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) s[q] += w * C[I[t + k] * 4 + q];
  }
  return scale(s, 1 / A);
}

function grow(M, pl, lod, id, placed, stats) {
  const r = rng(seedOf(pl.root) + 17),
    tag = (pl.tag & ~31) + ((pl.tag + id * 7) & 31),
    [nu, nv, sn, ss4] = LOD[lod];
  let src = pl.leaves[0],
    code = 0;
  const pick = (p) => {
    let b = pl.leaves[0],
      d = 1e9;
    for (const L of pl.leaves) {
      const x = L.c[0] - p[0],
        y = L.c[1] - p[1],
        z = L.c[2] - p[2],
        e = x * x + y * y + z * z;
      if (e < d) {
        d = e;
        b = L;
      }
    }
    return b;
  };
  const own = (300 + ((id * 37) % 2400)) / 4096;
  const phase = (y) =>
    y < 0 ? -(1 + (code & 255) + 256 * (((-y - 1) >> 8) & 3) + 1024 * (((-y - 1) >> 10) & 63) + 65536 * 64) : own;
  const leafWind = () => {
    const a = src.w0,
      b = src.w1;
    M.w0 = [a[0], 0, b[1] < 0 ? 1 / 256 : a[2], a[3]];
    M.w1 = [b[0], phase(b[1]), b[2], b[3]];
  };
  const stemEx = () => {
    const a = src.w0;
    M.ex = [3, 0.4, tag + r() * 0.99, 0.3];
    M.w0 = [0, own, 0, a[3]];
    M.w1 = [a[0], own, 0, a[3]];
  };
  const G = new Map(),
    B = new Map();
  const floor = (x, z) => {
    const i = Math.round(x * 8),
      j = Math.round(z * 8),
      k = i * 4096 + j;
    let v = G.get(k);
    if (v === undefined) G.set(k, (v = groundH(i / 8, j / 8)));
    return v;
  };
  const hit = (p) => {
    const i = Math.round(p[0] * 8),
      j = Math.round(p[1] * 8),
      l = Math.round(p[2] * 8),
      k = (i * 1024 + j) * 4096 + l;
    let v = B.get(k);
    if (v === undefined) B.set(k, (v = blocked(i / 8, j / 8, l / 8, 0.03)));
    return v;
  };
  const near = placed.filter((q) => Math.hypot(q[0][0] - pl.root[0], q[0][2] - pl.root[2]) < 1.4);
  const tryAt = (make, tries = 7) => {
    for (let k = 0; k < tries; k++) {
      const c = make(k);
      const mid = madd(madd(c.o, c.T, c.L * 0.6), UP, -c.L * 0.09),
        tip = madd(madd(c.o, c.T, c.L * 0.95), UP, -c.L * 0.22);
      if (tip[1] < floor(tip[0], tip[2]) + 0.04 || hit(tip) || hit(mid)) continue;
      if (
        k < tries - 2 &&
        near.some((q) => {
          const x = q[0][0] - mid[0],
            y = q[0][1] - mid[1],
            z = q[0][2] - mid[2],
            d = (q[1] + c.L) * 0.2;
          return x * x + y * y + z * z < d * d;
        })
      )
        continue;
      const q = [mid, c.L];
      near.push(q);
      placed.push(q);
      return c;
    }
    return null;
  };
  const frame = (az, el, roll) => {
    const T = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)],
      S = norm(cross(UP, T));
    return { T, N: rotateAxis(cross(T, S), T, roll) };
  };
  const root = madd(pl.root, UP, -0.03),
    H = clamp(pl.h, 0.3, 1.15),
    rad = clamp(pl.rad, 0.18, 0.65);
  const beg = pl.cls === 21,
    form = pl.form;
  const sh0 = beg ? oval(r.r(0.4, 0.5), r.r(0.75, 0.9)) : oval(r.r(0.55, 0.65), r.r(0.62, 0.75)),
    tab = Float32Array.from({ length: 257 }, (_, i) => sh0(i / 256));
  const shape = (t) => tab[(t * 256 + 0.5) | 0];
  const wid = (beg ? 0.32 : (ASPECT[form] ?? 0.29)) * r.r(0.95, 1.05);
  let fillK = 0;
  for (let i = 0; i < 20; i++) fillK += shape((i + 0.5) / 20) / 10;
  const L0 = clamp(Math.sqrt(pl.area / pl.leaves.length / (fillK * wid * 0.97)), 0.1, 0.4);
  const n = clamp(Math.round(pl.leaves.length * SPREAD.fill), 10, 70),
    a0 = r() * 6.28;
  const marked = pl.pale[1] > pl.dark[1] * 1.25;
  const pat = beg
    ? (a, t) => clamp(0.35 + 0.65 * ss(0, 0.3, Math.min(a, 0.2 + t)) * (0.75 + 0.25 * Math.cos(t * 30 - a * 6)))
    : (a, t, j) =>
        Math.max(1 - ss(0, 0.25, a), (lod ? j % 2 : j % 4 < 2) ? 1 - ss(0.5, 0.8, a) : 0) * ss(0.02, 0.15, t);
  let dk0 = pl.dark,
    pl0 = beg ? pl.pale : scale(pl.pale, 1.15);
  if (marked) {
    let m = 0,
      w = 0;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu / 2; i++) {
        const t = (j + 0.5) / nv,
          a = (i * 2) / nu,
          b = a + 2 / nu,
          s = shape(t);
        m += s * 0.25 * (pat(a, t, j) + pat(b, t, j) + pat(a, t, j + 1) + pat(b, t, j + 1));
        w += s;
      }
    const mean = mix3(dk0, pl0, m / w),
      k = [0, 1, 2].map((i) => clamp(pl.col[i] / Math.max(mean[i], 1e-4), 0.6, 1.6));
    dk0 = dk0.slice(0, 3).map((v, i) => v * k[i]);
    pl0 = pl0.slice(0, 3).map((v, i) => v * k[i]);
  }
  const stemC = [pl.stem[0] * 0.6, pl.stem[1] * 0.75, pl.stem[2] * 0.6];
  const canes = [];
  if (beg) {
    const nc = clamp(Math.round(n / 7), 3, 6);
    for (let i = 0; i < nc; i++) {
      const az = a0 + i * GOLD + r.g(0.3),
        h = H * r.r(0.6, 0.95),
        out = rad * r.r(0.25, 0.6);
      const d = [Math.cos(az), 0, Math.sin(az)],
        a = madd(root, d, 0.03),
        b = madd(madd(root, d, out), UP, h),
        c = madd(madd(root, d, out * 0.2), UP, h * 0.65);
      src = pick(b);
      stemEx();
      canes.push({ P: stalk(M, a, c, b, 0.007, 0.004, pl.stem, 0.75, 8, lod ? 3 : 4, 0, 1), az });
    }
  }
  let grown = 0;
  for (let i = 0; i < n; i++) {
    const old = clamp(1 - i / (n - 1) + r.g(0.12));
    const L = L0 * mix(0.7, 1.22, old) * r.r(0.88, 1.12);
    let from, az;
    if (beg) {
      const C = canes[i % canes.length],
        u = mix(0.95, 0.4, old);
      from = C.P[clamp(Math.round(u * 8), 2, 8)];
      az = C.az + (i % 2 ? 1 : -1) * r.r(0.3, 1.5);
    } else {
      az = a0 + i * GOLD + r.g(0.25);
      const o2 = (0.04 + 0.14 * old) * clamp(rad / 0.4, 0.6, 1.3);
      from = [root[0] + Math.cos(az) * o2, root[1] - 0.02, root[2] + Math.sin(az) * o2];
    }
    const c = tryAt((k) => {
      const a = az + (k ? r.g(0.5) : 0),
        d = [Math.cos(a), 0, Math.sin(a)],
        sh = 1 - 0.08 * k;
      const o = beg
        ? madd(madd(from, d, L * r.r(0.3, 0.5)), UP, L * r.r(0.0, 0.25))
        : madd(
            madd(root, d, rad * mix(0.25, 1.0, old) * r.r(0.8, 1.15) * sh),
            UP,
            H * mix(0.88, 0.3, old) * r.r(0.88, 1.06),
          );
      return { o, L, ...frame(a + r.g(0.35), mix(beg ? 0.3 : 0.55, beg ? -0.3 : 0.1, old) + r.g(0.25), r.g(0.35)) };
    });
    if (!c) continue;
    src = pick(madd(c.o, c.T, L * 0.5));
    stemEx();
    const ctl = beg
      ? madd(mix3(from, c.o, 0.5), UP, L * 0.12)
      : madd(mix3(from, c.o, 0.25), UP, (c.o[1] - from[1]) * 0.6);
    stalk(
      M,
      from,
      ctl,
      madd(c.o, c.T, 0.01),
      beg ? 0.0035 : 0.0045,
      0.003,
      stemC,
      0.65,
      beg ? 2 : sn,
      ss4,
      beg ? 0.8 : 0,
      1,
    );
    const worn = old > 0.65 && r() < 0.16;
    code = (r() * 256) | 0;
    M.ex = [
      1 + (worn ? r.r(0.3, 0.4) : 0),
      clamp(pl.age + (old - 0.5) * 0.3),
      tag + r() * 0.99,
      clamp(pl.tr * r.r(0.9, 1.1)),
    ];
    leafWind();
    const cup = mix(0.35, 0.05, old) + r.g(0.12),
      gain = SPREAD.gain * r.r(0.91, 1.09) * mix(1.1, 0.9, old),
      hue = (0.5 - old) * 0.12 + (worn ? 0.1 : 0);
    const dk = tint(dk0, gain, hue),
      pl2 = tint(pl0, gain, hue);
    blade(M, c.o, c.T, c.N, {
      L,
      W: wid * r.r(0.93, 1.07),
      shape,
      asym: beg ? r.s() * r.r(0.18, 0.3) : r.g(0.05),
      lobe: beg ? r.r(0.1, 0.16) : 0,
      arch: mix(0.35, 0.75, old) * r.r(0.7, 1.3),
      cup,
      cup2: cup + r.g(0.12),
      twist: r.g(0.35),
      bend: r.g(beg ? 0.25 : 0.12),
      wave: lod < 2 ? r.r(0.006, 0.016) : 0,
      wf: r.r(8, 13),
      ph: r() * 6,
      col: tint(pl.col, gain, hue),
      paint: marked ? (a, t, j) => mix3(dk, pl2, pat(a, t, j)) : null,
      ao: Math.min(pl.ao, 0.88) * mix(1.05, 0.82, old),
      nu,
      nv,
      notch: worn && lod === 0 && r() < 0.6 ? [r.s(), r.r(0.4, 0.7), 0.22] : null,
    });
    grown++;
  }
  stats.leaves += grown;
  return grown / n;
}

export function spread(parts, readPlant, inBed, stats, was) {
  const cams = [];
  for (const s of SHOTS)
    if (/clearing|doorway|corridor/.test(s.name || ''))
      for (let i = 0; i < 5; i++) cams.push({ ...view(mix(s.t0 + 0.1, s.t1 - 0.1, i / 4)), shot: s.name });
  const events = SITES.filter((s) => s.kind === 'perch' || s.act === 'drop' || s.owned);
  const evCams = SHOTS.filter((s) => /perch|drop/.test(s.name || '') || s.staged).flatMap((s) => [
    view(s.t0 + 0.1),
    view(s.t1 - 0.1),
  ]);
  const other = new Set(
    parts.filter((p) => /^under-i-s_/.test(p.name || '') && p.mat !== 'leaf').map((p) => p.name.replace(/_[^_]+$/, '')),
  );
  const cands = [];
  for (const p of parts) {
    const name = p.name || '';
    if (name.startsWith('under-bloom2')) continue;
    const m = NAME.exec(name),
      g = p.geometry,
      I = p.instances;
    if (
      !m ||
      p.gen !== 'understory' ||
      p.mat !== 'leaf' ||
      p.rig ||
      p.skin ||
      p.material ||
      p.far ||
      !(I instanceof Float32Array) ||
      !g?.index ||
      !CHANNELS.every(([k]) => g[k])
    )
      continue;
    if (other.has(name.replace(/_leaf$/, ''))) continue;
    const E = g.extra;
    let flowers = false;
    for (let i = 0; i < E.length; i += 4)
      if (E[i] >= 3.99) {
        flowers = true;
        break;
      }
    if (flowers) continue;
    const proto = readPlant(
      g,
      Array.from({ length: g.position.length / 3 }, (_, k) => k),
      null,
      [0, 0, 0],
    );
    if (!proto || (proto.cls !== 14 && proto.cls !== 21)) continue;
    proto.col = meanColour(g);
    proto.form = m[4] !== undefined ? +m[4] : -1;
    for (let i = 0; i < I.length; i += 16) {
      const x = I[i + 3],
        y = I[i + 7],
        z = I[i + 11];
      if (inBed(x, z) || Math.abs(y - groundH(x, z)) > 0.3) continue;
      if (POT_SOCKETS.some((s) => Math.hypot(s.pos[0] - x, s.pos[2] - z) < s.r + 0.3)) continue;
      if (events.some((s) => [s.center, s.from, s.to].some((c) => c && Math.hypot(c[0] - x, c[2] - z) < SPREAD.clear)))
        continue;
      const h = proto.top * I[i + 5],
        c = [x, y + h * 0.6, z];
      if (evCams.some((v) => len(sub(c, v.p)) < 6 && seen(v, c, h * 0.6) > 0)) continue;
      let best = 0,
        sum = 0,
        shot;
      for (const v of cams) {
        const s = seen(v, c, h * 0.5);
        sum += s;
        if (s > best) {
          best = s;
          shot = v.shot;
        }
      }
      if (best < SPREAD.min) continue;
      cands.push({ p, i, proto, best, shot, merit: best + sum / 5 });
    }
  }
  cands.sort((a, b) => b.merit - a.merit);
  const meshes = new Map(),
    gone = new Map(),
    placed = [];
  let id = 0;
  const tris = {};
  stats.picked = [];
  for (const c of cands) {
    const lod = c.best > 0.14 ? 0 : c.best > 0.1 ? 1 : 2,
      [nu, nv, sn] = LOD[lod];
    const cost = c.proto.leaves.length * SPREAD.fill * (2 * nu * nv + 6 * sn),
      used = tris[c.shot] || 0;
    if (used + cost > SPREAD.tris[c.shot]) continue;
    const I = c.p.instances,
      pl = place(c.proto, I.subarray(c.i, c.i + 16));
    const key = Math.floor(pl.root[0] / 4) + '_' + Math.floor(pl.root[2] / 4);
    let M = meshes.get(key);
    if (!M) meshes.set(key, (M = new Fast()));
    const n0 = M.n,
      i0 = M.ni,
      l0 = stats.leaves,
      q0 = placed.length;
    if (grow(M, pl, lod, ++id, placed, stats) < 0.6) {
      M.n = n0;
      M.ni = i0;
      stats.leaves = l0;
      placed.length = q0;
      continue;
    }
    tris[c.shot] = used + (M.ni - i0) / 3;
    stats.tris += (M.ni - i0) / 3;
    stats.plants++;
    stats.removed += c.p.geometry.index.length / 3;
    stats.picked.push([+pl.root[0].toFixed(2), +pl.root[2].toFixed(2), lod, c.p.name]);
    (gone.get(c.p) || gone.set(c.p, new Set()).get(c.p)).add(c.i);
  }
  if (!gone.size) return parts;
  const out = [];
  for (const p of parts) {
    const d = gone.get(p);
    if (!d) {
      out.push(p);
      continue;
    }
    const I = p.instances,
      J = new Float32Array(I.length - d.size * 16);
    let o = 0;
    for (let i = 0; i < I.length; i += 16)
      if (!d.has(i)) {
        J.set(I.subarray(i, i + 16), o);
        o += 16;
      }
    if (J.length) {
      was.set(J, p);
      out.push({ ...p, instances: J });
    } else was.lost.push(p);
  }
  for (const [k, M] of meshes)
    if (M.n) {
      const q = {
        name: 'under-spread-' + k + '-leaf',
        mat: 'leaf',
        geometry: M.build(),
        doubleSided: true,
        gen: 'understory',
      };
      was.set(q.geometry, null);
      out.push(q);
    }
  return out;
}
