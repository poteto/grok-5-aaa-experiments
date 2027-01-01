import {
  UP,
  GOLD,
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
  anyPerp,
  clamp,
} from '../../../gen/plants-flora.js';
import { cameraAt, SHOTS } from '../../../camera.js';
import { SITES } from '../../../physics/sites.js';
import { groundH, pathSD } from '../../../layout.js';

export const TUNE = { reach: 5.6, leaf: 0.027, fill: 2.6, col: [0.032, 0.066, 0.024] };
const mix = (a, b, t) => a + (b - a) * t;
const WIRE = [0.018, 0.014, 0.012];

function rng(seed) {
  let h = seed >>> 0;
  const r = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.r = (a, b) => a + (b - a) * r();
  r.g = (s = 1) => (r() + r() + r() - 1.5) * 2 * s;
  return r;
}

class Out {
  constructor() {
    this.P = [];
    this.N = [];
    this.U = [];
    this.C = [];
    this.W = [];
    this.E = [];
    this.I = [];
    this.n = 0;
  }
  v(p, n, u, w, c, ao, f = 0) {
    this.P.push(p[0], p[1], p[2]);
    this.N.push(n[0], n[1], n[2]);
    this.U.push(u, w);
    this.C.push(c[0], c[1], c[2], ao);
    const a = this.w0,
      b = this.w1;
    this.W.push(mix(a[0], b[0], f), b[1], mix(a[2], b[2], f), mix(a[3], b[3], f));
    this.E.push(this.ex[0], this.ex[1], this.ex[2], this.ex[3]);
    return this.n++;
  }
  build() {
    return {
      position: Float32Array.from(this.P),
      normal: Float32Array.from(this.N),
      uv: Float32Array.from(this.U),
      color: Float32Array.from(this.C),
      wind: Float32Array.from(this.W),
      extra: Float32Array.from(this.E),
      index: Uint32Array.from(this.I),
    };
  }
}

function read(g) {
  const { position: P, color: C, extra: E, wind: W, index: I } = g,
    pts = [];
  let area = 0,
    top = null,
    low = null;
  for (let i = 0; i < P.length / 3; i++) {
    const w = [W[i * 4], W[i * 4 + 1], W[i * 4 + 2], W[i * 4 + 3]];
    if (w[0] > 0 && (!low || w[0] < low[0])) low = w;
    if (E[i * 4 + 3] <= 0.39) continue;
    if (!top || w[0] > top[0]) top = w;
    if (i % 3 === 0) pts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  }
  for (let t = 0; t < I.length; t += 3) {
    if (E[I[t] * 4 + 3] <= 0.39) continue;
    const q = (k) => [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]],
      a = q(0);
    area += 0.5 * len(cross(sub(q(1), a), sub(q(2), a)));
  }
  return top && low && area > 0 ? { pts, area, top, low } : null;
}

function grow(M, K, id, stats) {
  const r = rng(Math.imul(Math.round(K.root[0] * 997), 73856093) ^ Math.imul(Math.round(K.root[2] * 983), 83492791));
  const H = clamp(K.top - K.root[1], 0.16, 0.5),
    R = clamp(K.rad, 0.12, 0.4),
    fine = K.dist < 4.2;
  const tag = 320 + ((id * 5 + 3) & 31),
    ph = (3300 + id * 29) / 4096,
    coded = K.top_[1] < 0;
  const band = coded ? ((-K.top_[1] - 1) >> 8) & 3 : 0,
    plant = coded ? ((-K.top_[1] - 1) >> 10) & 63 : 0;
  const leafPh = () => (coded ? -(1 + ((r() * 256) | 0) + 256 * band + 1024 * plant + 65536 * 64) : ph);
  const sway = (f) => mix(0, K.top_[0], f * f * 0.6 + f * 0.4),
    cls = (f) => mix(K.low[3], K.top_[3], f);
  const flut = K.top_[2];
  const L0 = TUNE.leaf * (fine ? 1 : 1.2),
    unit = 0.75 * L0 * L0;
  const nF = clamp(Math.round((K.area * TUNE.fill) / (unit * 55)), 7, 16);
  const perF = clamp(Math.round((K.area * TUNE.fill) / unit / nF), 30, 80);
  const lean = [K.cen[0] - K.root[0], 0, K.cen[2] - K.root[2]],
    a0 = r() * 6.28;
  const ok = (p) => pathSD(p[0], p[2]) > -0.02 && p[1] > Math.max(groundH(p[0], p[2]), K.root[1] - 0.12) + 0.03;
  const wire = (pts, r0, r1, f0, f1, sides) => {
    M.ex = [3, 0.4, tag + 0.5, 0.3];
    const base = M.n,
      n = pts.length - 1;
    let A = anyPerp(norm(sub(pts[1], pts[0])));
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        f = mix(f0, f1, t),
        T = norm(sub(pts[Math.min(n, j + 1)], pts[Math.max(0, j - 1)]));
      A = norm(madd(A, T, -dot(A, T)));
      const B = cross(T, A);
      M.w0 = M.w1 = [sway(f), ph, 0, cls(f)];
      for (let i = 0; i < sides; i++) {
        const an = (i / sides) * 6.2832,
          N = add(scale(A, Math.cos(an)), scale(B, Math.sin(an)));
        M.v(madd(pts[j], N, mix(r0, r1, t)), N, 0.45 + (0.1 * i) / sides, 0.4, WIRE, 0.85);
      }
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < sides; i++) {
        const a = base + j * sides + i,
          b = base + j * sides + ((i + 1) % sides);
        M.I.push(a, b, b + sides, a, b + sides, a + sides);
      }
  };
  const leaflet = (o, dir, size, f, col, ao, age, own, worn) => {
    const T = norm(madd(dir, UP, -r.r(0.1, 0.5)));
    let S = norm(cross(UP, T));
    S = rotateAxis(S, T, r.g(0.35));
    const N = cross(T, S);
    const at = madd(o, T, size * 0.18);
    if (fine) {
      M.ex = [3, 0.4, tag + 0.5, 0.3];
      M.w0 = M.w1 = [sway(f), ph, 0, cls(f)];
      const a = M.v(madd(o, S, -0.0006), N, 0.45, 0.4, WIRE, 0.8),
        b = M.v(madd(o, S, 0.0006), N, 0.55, 0.4, WIRE, 0.8),
        c = M.v(at, N, 0.5, 0.4, WIRE, 0.8);
      M.I.push(a, b, c);
    }
    M.ex = [3 + (worn ? 0.28 : 0), age, tag + clamp(own + r() * 0.25, 0, 0.99), 0.6];
    const p2 = leafPh();
    M.w0 = [sway(f), p2, coded ? 1 / 256 : flut * 0.3, cls(f)];
    M.w1 = [sway(f), p2, flut * 0.8, cls(f)];
    const cup = r.r(0.04, 0.2),
      droop = r.r(0.08, 0.3),
      skew = r.g(0.15),
      sp = r.r(0.72, 0.95),
      K2 = fine ? 8 : 5,
      cleft = 2 + ((r() * (K2 - 3)) | 0);
    const cc = scale(col, r.r(0.95, 1.05));
    const pt = (u, th, k) => {
      const x = Math.cos(th) * u,
        y = Math.sin(th) * u * 1.05 + skew * u,
        h = cup * y * y - droop * x * x;
      return M.v(
        madd(madd(madd(at, T, x * size), S, y * size), N, h * size),
        norm(madd(madd(N, T, 2 * droop * x), S, -2 * cup * y)),
        clamp(0.5 + y * 0.45, 0.02, 0.98),
        clamp(x),
        scale(cc, k),
        ao,
        u,
      );
    };
    const base = pt(0, 0, 0.9),
      mid = pt(0.55, 0, 1),
      rim = [];
    for (let q = 0; q <= K2; q++)
      rim.push(pt((q === cleft ? 0.8 : q === 0 || q === K2 ? 0.8 : 1) * r.r(0.96, 1.04), mix(-sp, sp, q / K2), 1.05));
    M.I.push(base, rim[0], mid);
    for (let q = 0; q < K2; q++) M.I.push(mid, rim[q], rim[q + 1]);
    M.I.push(base, mid, rim[K2]);
    stats.leaflets++;
  };
  for (let i = 0; i < nF; i++) {
    const old = clamp(1 - i / (nF - 1) + r.g(0.08));
    let best = null;
    for (let k = 0; k < 8 && !best; k++) {
      const az = a0 + i * GOLD + r.g(0.2 + 0.3 * k),
        d = [Math.cos(az), 0, Math.sin(az)],
        sh = 1 - 0.07 * k;
      const h = H * mix(0.9, 0.3, old) * r.r(0.9, 1.08),
        out = R * mix(0.7, 1.15, old) * r.r(0.85, 1.1) * sh;
      const o = madd(madd(K.root, d, 0.03 + 0.05 * old), UP, -0.02);
      const tip = madd(madd(madd(o, d, out), lean, 0.6 * (1 - k / 8)), UP, h * mix(0.8, 0.55, old));
      const c1 = madd(madd(o, d, out * 0.2), UP, h * 0.9),
        c2 = madd(madd(madd(o, d, out * 0.55), lean, 0.4), UP, h * 1.3);
      const at = (t) => {
        const s = 1 - t;
        return [0, 1, 2].map(
          (j) => s * s * s * o[j] + 3 * s * s * t * c1[j] + 3 * s * t * t * c2[j] + t * t * t * tip[j],
        );
      };
      const mid = at(0.7);
      if (!ok(tip) || !ok(mid) || !ok(at(0.85))) continue;
      if (k < 6 && K.placed.some((q) => len(sub(q, mid)) < 0.05)) continue;
      K.placed.push(mid);
      best = { at, d };
    }
    if (!best) continue;
    const { at, d } = best,
      pts = [];
    for (let j = 0; j <= 10; j++) pts.push(at(j / 10));
    wire(pts, 0.0012, 0.0005, 0, 1, fine ? 3 : 3);
    const g = r.r(0.94, 1.06) * mix(1.08, 0.92, old),
      y = (0.5 - old) * 0.12 + r.g(0.03);
    const col = [TUNE.col[0] * g * (1 + y), TUNE.col[1] * g, TUNE.col[2] * g * (1 - y)];
    const ao = mix(1.0, 0.72, old),
      age = mix(0.12, 0.32, old),
      own = r() * 0.7,
      worn = old > 0.7 && r() < 0.3;
    const np = clamp(Math.round(perF / 9), 6, 10),
      S0 = norm([-d[2], 0, d[0]]),
      roll = r.g(0.35);
    for (let j = 0; j < np; j++) {
      const u = j / np,
        t = mix(mix(0.4, 0.3, old), 0.94, u) + r.g(0.01),
        sg = j % 2 ? 1 : -1,
        o = at(t);
      const T = norm(sub(at(t + 0.02), at(t - 0.02)));
      let S = rotateAxis(norm(madd(S0, T, -dot(S0, T))), T, roll);
      const ang = mix(1.05, 0.7, u) + r.g(0.12),
        D = norm(add(add(scale(T, Math.cos(ang)), scale(S, sg * Math.sin(ang))), [0, -r.r(0.05, 0.3), 0]));
      const cnt = Math.max(2, Math.round((perF / np) * mix(1.5, 0.5, u) * r.r(0.85, 1.15))),
        ln = Math.max(L0, cnt * L0 * 0.45);
      const end = madd(madd(o, D, ln), UP, -ln * r.r(0.1, 0.3)),
        ctl = madd(madd(o, D, ln * 0.5), UP, ln * 0.05);
      if (!ok(end)) continue;
      const pa = (v) => mix3(mix3(o, ctl, v), mix3(ctl, end, v), v);
      wire([o, pa(0.5), end], 0.001, 0.0005, t, t, 3);
      for (let q = 0; q < cnt; q++) {
        if (r() < 0.06) continue;
        const last = q === cnt - 1,
          v = (q + 1) / cnt,
          p = pa(v),
          Dq = norm(sub(pa(Math.min(1, v + 0.1)), pa(v - 0.1)));
        const dir = rotateAxis(Dq, UP, last ? 0 : (q % 2 ? 1 : -1) * r.r(0.7, 1.15));
        leaflet(
          p,
          dir,
          L0 * mix(1.1, 0.8, v * 0.6 + u * 0.4) * r.r(0.88, 1.12),
          t,
          col,
          ao * mix(0.9, 1.02, v),
          age,
          own,
          worn && r() < 0.15,
        );
      }
    }
    leaflet(pts[10], norm(sub(pts[10], pts[9])), L0 * 0.85, 1, col, ao, age, own, false);
    stats.fronds++;
  }
}

export function regrow(parts, ctx = {}) {
  if ((ctx.engine?.options?.tune?.fore ?? 1) === 0) return parts;
  const t0 = performance.now(),
    stats = { crowns: 0, fronds: 0, leaflets: 0, removed: 0, tris: 0 };
  try {
    const shot = SHOTS.find((s) => s.name === 'doorway');
    if (!shot) return parts;
    const cams = [0.2, 0.8].map((u) => {
      const c = cameraAt(mix(shot.t0, shot.t1, u)),
        F = norm(sub(c.target, c.position));
      return { p: c.position, F, R: norm(cross(F, UP)), k: (Math.tan(c.fovY / 2) * 16) / 9 };
    });
    const events = SITES.filter((s) => s.kind === 'perch' || s.act === 'drop' || s.owned);
    const crowns = [],
      take = new Map();
    for (const p of parts) {
      const I = p.instances,
        g = p.geometry;
      if (
        p.gen !== 'understory' ||
        !/^under-i-fernlace-ad\d+$/.test(p.name || '') ||
        p.mat !== 'leaf' ||
        p.rig ||
        p.skin ||
        p.material ||
        !(I instanceof Float32Array) ||
        !g?.index ||
        !g.wind ||
        !g.extra ||
        !g.color
      )
        continue;
      let F;
      for (let i = 0; i < I.length; i += 16) {
        const root = [I[i + 3], I[i + 7], I[i + 11]];
        let dist = 1e9;
        for (const c of cams) {
          const d = sub(root, c.p),
            z = dot(d, c.F);
          if (z > 0.5 && z < TUNE.reach && Math.abs(dot(d, c.R)) < z * c.k) dist = Math.min(dist, z);
        }
        if (dist > TUNE.reach || events.some((s) => Math.hypot(s.center[0] - root[0], s.center[2] - root[2]) < 1.2))
          continue;
        if (F === undefined) F = read(g);
        if (!F) break;
        let K = crowns.find((K) => Math.hypot(K.root[0] - root[0], K.root[2] - root[2]) < 0.15);
        if (!K) crowns.push((K = { root, dist, area: 0, pts: [], top_: F.top, low: F.low }));
        const s = Math.hypot(I[i], I[i + 1], I[i + 2]);
        K.area += F.area * s * s;
        if (F.top[0] > K.top_[0]) {
          K.top_ = F.top;
          K.low = F.low;
        }
        for (const v of F.pts)
          K.pts.push([0, 4, 8].map((o) => I[i + o] * v[0] + I[i + o + 1] * v[1] + I[i + o + 2] * v[2] + I[i + o + 3]));
        (take.get(p) || take.set(p, new Set()).get(p)).add(i);
        stats.removed += g.index.length / 3;
      }
    }
    if (!crowns.length) return parts;
    const M = new Out(),
      placed = [];
    crowns.forEach((K, id) => {
      const ys = K.pts.map((p) => p[1]).sort((a, b) => a - b),
        rs = K.pts.map((p) => Math.hypot(p[0] - K.root[0], p[2] - K.root[2])).sort((a, b) => a - b);
      K.top = ys[(ys.length * 0.97) | 0];
      K.rad = rs[(rs.length * 0.95) | 0];
      K.cen = scale(
        K.pts.reduce((a, p) => add(a, p), [0, 0, 0]),
        1 / K.pts.length,
      );
      K.placed = placed;
      grow(M, K, id, stats);
      stats.crowns++;
    });
    const out = [];
    for (const p of parts) {
      const d = take.get(p);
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
      if (J.length) out.push({ ...p, instances: J });
    }
    stats.tris = M.I.length / 3;
    out.push({ name: 'under-fore-leaf', mat: 'leaf', geometry: M.build(), doubleSided: true, gen: 'understory' });
    parts = out;
  } catch (e) {
    console.warn('fore: ' + (e.stack || e));
  }
  stats.ms = Math.round(performance.now() - t0);
  if (ctx.stats) Object.assign(ctx.stats, stats);
  return parts;
}
export default { prepare: regrow };
