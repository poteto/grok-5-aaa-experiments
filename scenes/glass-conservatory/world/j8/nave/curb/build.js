import { clamp, mix, ss } from './noise.js';
import { carve } from './carve.js';
import { shell, fieldNormals, normals, coreFor } from './shell.js';
import { snapCreases, splitFaces } from './crease.js';
import { oldStones, pathOf, oldChannels } from './site.js';
import { planFor, specOf } from './plan.js';
import { buildLods } from '../../../../engine/perf/simplify.js';

export const SUN = [Math.cos((42 * Math.PI) / 180), Math.sin((42 * Math.PI) / 180), 0];

export function shadeShell(S, C, N, sun, other = null, step = 2) {
  const { P, nv, nx, nz, ny, nr, vid } = S,
    cav = new Float32Array(nv),
    sh = new Float32Array(nv),
    f = other ? (x, y, z) => Math.min(C.sdf(x, y, z), other(x, y, z)) : C.sdf;
  const g = (x, y, z) => Math.min(f(x, y, z), y + 0.004);
  const hs = [0.006, 0.015, 0.035],
    wt = [0.25, 0.4, 0.35];
  const K4 = [0.8, 0, -0.8, 0, 0, 0.8, 0, -0.8];
  const one = (i) => {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    if (y < -0.012) {
      cav[i] = 0.6;
      sh[i] = 1;
      return;
    }
    let tx = -nz,
      ty = 0,
      tz = nx;
    if (Math.abs(ny) > 0.9) {
      tx = 1;
      tz = 0;
    }
    const d0 = tx * nx + tz * nz;
    tx -= nx * d0;
    ty = -ny * d0;
    tz -= nz * d0;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx;
    let o = 0,
      cv = 0;
    for (let k = 0; k < 3; k++) {
      const h = hs[k],
        e0 = 0.6 * h;
      for (let q = 0; q < 8; q += 2) {
        const A = K4[q] * h,
          B = K4[q + 1] * h;
        const e =
          (e0 - g(x + tx * A + bx * B + nx * e0, y + ty * A + by * B + ny * e0, z + tz * A + bz * B + nz * e0)) / e0;
        if (e > 0) o += wt[k] * 0.25 * Math.min(1, e);
        else if (e < -0.15) cv += wt[k] * 0.25 * Math.min(1, -e - 0.15);
      }
    }
    cav[i] = clamp(o * 1.4 - cv, -1, 1);
    const nl = nx * sun[0] + ny * sun[1] + nz * sun[2];
    if (nl <= 0) {
      sh[i] = 1;
      return;
    }
    let t = 0.002,
      vis = 1;
    const ox = x + nx * 0.001,
      oy = y + ny * 0.001,
      oz = z + nz * 0.001;
    for (let k = 0; k < 24 && t < 0.1; k++) {
      const py = oy + sun[1] * t;
      if (py > C.tmax + 0.02) break;
      const d = f(ox + sun[0] * t, py, oz + sun[2] * t);
      vis = Math.min(vis, clamp(d / (t * 0.12 + 0.0004) + 0.3, 0, 1));
      if (vis <= 0.01) break;
      t += clamp(d, 0.0015, 0.012);
    }
    sh[i] = 1 - vis;
  };
  const grid = (n0, n1, id) => {
    for (let j = 0; j <= n1; j += step) for (let i = 0; i <= n0; i += step) one(id(i, j));
    if (step === 1) return;
    for (let j = 0; j <= n1; j++)
      for (let i = 0; i <= n0; i++) {
        const a = i - (i % step),
          b = j - (j % step);
        if (a === i && b === j) continue;
        const u = (i - a) / step,
          v = (j - b) / step,
          a1 = Math.min(n0, a + step),
          b1 = Math.min(n1, b + step);
        const p = id(a, b),
          q = id(a1, b),
          r = id(a, b1),
          w = id(a1, b1),
          k = id(i, j);
        cav[k] = mix(mix(cav[p], cav[q], u), mix(cav[r], cav[w], u), v);
        sh[k] = mix(mix(sh[p], sh[q], u), mix(sh[r], sh[w], u), v);
      }
  };
  grid(nx - 1, nz - 1, (i, j) => j * nx + i);
  grid(nr, ny, vid);
  return { cav, sh };
}

export const pack = {
  w: (seed, wear) => 4 + Math.round(clamp(seed) * 15) * 2 + clamp(wear, 0, 0.999),
  y: (wet, sh) => Math.round(clamp(wet) * 15) * 2 + clamp(sh, 0, 0.999),
};

export function buildStone(C7, s, plan, K = 1) {
  const P = pathOf(s),
    old = oldChannels(C7, s);
  const B = plan.blocks.map((b, i) => {
    const spec = specOf(s, P, plan, b, i, K);
    return { b, spec, C: carve(spec) };
  });
  const out = [];
  for (const me of B) {
    const { b, spec, C } = me;
    const S = shell(C, plan.cell, coreFor(C));
    if (C.cuts.length) snapCreases(C, S, S.indices(1));
    let N = fieldNormals(C, S, Math.max(0.0004, plan.cell * 0.35));
    const I0 = S.indices(1),
      Ng = normals(S.P, I0);
    for (let i = 0; i < S.nv * 3; i += 3) {
      const d = N[i] * Ng[i] + N[i + 1] * Ng[i + 1] + N[i + 2] * Ng[i + 2];
      if (d < 0.3) {
        N[i] = Ng[i];
        N[i + 1] = Ng[i + 1];
        N[i + 2] = Ng[i + 2];
      }
    }
    const o = P.at((b.u0 + b.u1) / 2, 0),
      sg = plan.flip ? -1 : 1;
    const lu = Math.hypot(o[2], o[3]),
      lv = Math.hypot(o[4], o[5]);
    const sun = [(sg * (SUN[0] * o[2] + SUN[2] * o[3])) / lu, SUN[1], (sg * (SUN[0] * o[4] + SUN[2] * o[5])) / lv];
    const nb = B.filter((q) => q !== me).map((q) => ({ q, dx: (q.b.u0 - b.u0) * sg }));
    const other = nb.length
      ? (x, y, z) => {
          let d = 1;
          for (const { q, dx } of nb) {
            const X = x - dx;
            const bx = Math.max(-X, X - q.C.L, -z, z - q.C.W, y - q.C.tmax);
            d = Math.min(d, bx > 0.01 ? bx : q.C.sdf(X, y, z));
          }
          return d;
        }
      : null;
    const { cav, sh } = shadeShell(S, C, N, sun, other, plan.cell < 0.003 ? 2 : 1);
    const X = splitFaces(C, S, N, I0);
    N = X.N;
    const nv = X.src.length,
      pos = new Float32Array(nv * 3),
      nor = new Float32Array(nv * 3),
      uv = new Float32Array(nv * 2),
      col = new Float32Array(nv * 4),
      wind = new Float32Array(nv * 4),
      ex = new Float32Array(nv * 4);
    const tone = b.tone ?? 1;
    for (let i = 0; i < nv; i++) {
      const q = X.src[i],
        x = S.P[q * 3],
        y = S.P[q * 3 + 1],
        z = S.P[q * 3 + 2];
      const [u, v] = spec.map(x, z),
        m = P.at(u, v);
      pos[i * 3] = m[0];
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = m[1];
      const nx = N[i * 3] * sg,
        nz = N[i * 3 + 2] * sg;
      nor[i * 3] = nx * m[2] + nz * m[4];
      nor[i * 3 + 1] = N[i * 3 + 1];
      nor[i * 3 + 2] = nx * m[3] + nz * m[5];
      const ox = S.O[q * 3],
        oz = S.O[q * 3 + 2],
        dn = Math.max(0, C.top0(ox, oz) - S.O[q * 3 + 1]);
      let [uu, vv] = spec.map(ox, oz);
      const onEnd = ox <= 1e-6 || ox >= C.L - 1e-6,
        onSide = oz <= 1e-6 || oz >= C.W - 1e-6;
      if (onSide) vv += (oz < C.W / 2 ? -dn : dn) * sg;
      else if (onEnd) uu += (ox < C.L / 2 ? -dn : dn) * sg;
      const ch = old(uu, vv);
      uv[i * 2] = uu + s.seed * 10 + (tone - 1) * 3;
      uv[i * 2 + 1] = vv + s.seed * 7;
      const fresh = X.face[i] ? C.faces[X.face[i]][3].fresh : 0;
      const up = ss(0.5, 0.9, N[i * 3 + 1]);
      const wear = C.TW.at(x, z) * mix(0.25, 1, ss(-0.02, -0.004, y - C.top0(x, z))) * (1 - fresh);
      const [bd] = C.bedAt(x, y, z),
        band = 1 + 0.05 * bd.tone * (1 - up) * (b.bed ?? 0.5);
      col[i * 4] = s.col[0] * tone * band;
      col[i * 4 + 1] = s.col[1] * tone * band;
      col[i * 4 + 2] = s.col[2] * tone * band;
      col[i * 4 + 3] = clamp(mix(0.55, 1, ss(-0.01, 0.06, y)) - (onEnd && !onSide && !fresh ? 0.25 : 0), 0.2, 1);
      const edgeD = Math.min(x, C.L - x, z, C.W - z),
        edge = clamp(1 - edgeD / 0.03) * (1 - ss(0, 0.03, C.top0(x, z) - y)) * (1 - clamp(v / s.W) * 0.6);
      const gk = (b.gain ?? 1) * (b.fade ? 1 - 0.7 * ss(b.fade * 0.6, b.fade * 1.4, x) : 1);
      wind[i * 4] = fresh ? -1 : 0;
      wind[i * 4 + 1] = pack.y(s.wet, sh[q] * gk);
      wind[i * 4 + 2] = -edge;
      wind[i * 4 + 3] = cav[q] * gk;
      const hollow = clamp(cav[q] * 2);
      ex[i * 4] = 0;
      ex[i * 4 + 1] = clamp(ch[0] * (1 - 0.6 * fresh) * (1 - 0.3 * wear));
      ex[i * 4 + 2] = ch[1] * (1 - 0.5 * fresh) + 0.5 * hollow * (b.dirt ?? 0.6);
      ex[i * 4 + 3] = pack.w(s.seed, wear);
    }
    const W_ = (I) => (P.flip ? flipW(I) : I);
    const levels = [{ index: W_(X.index), error: 0, tris: I0.length / 3 }];
    const guide = new Float32Array(nv * 4);
    for (let i = 0; i < nv; i++) {
      const q = X.src[i];
      guide[i * 4] = 0.3 + 0.7 * sh[q];
      guide[i * 4 + 1] = cav[q] * 0.5 + 0.5;
      guide[i * 4 + 2] = 0.5;
      guide[i * 4 + 3] = col[i * 4 + 3];
    }
    const G0 = { position: pos, normal: nor, uv, color: guide, index: levels[0].index };
    const k = plan.cell / 0.0018,
      add = (l) => {
        const p = levels[levels.length - 1];
        if (l.error > p.error && l.index.length < p.index.length * 0.75)
          levels.push({ index: l.index, error: l.error, tris: l.index.length / 3 });
      };
    for (const l of buildLods(G0, {
      errors: [0.00006, 0.00012, 0.0002, 0.00035, 0.0006].map((e) => e * k),
      hard: true,
    }))
      add(l);
    const last = levels[levels.length - 1];
    for (const l of buildLods(G0, { errors: [0.0007, 0.0012, 0.0025].map((e) => e * k), hard: false }))
      if (l.index.length < last.index.length * 0.7)
        add({ index: l.index, error: Math.max(l.error * 1.5, last.error * 1.5) });
    out.push({
      s,
      b,
      spec,
      C,
      S,
      P,
      cav: Float32Array.from(X.src, (q) => cav[q]),
      sh,
      geometry: { position: pos, normal: nor, uv, color: col, wind, extra: ex, index: levels[0].index },
      levels,
    });
  }
  return out;
}
function flipW(I) {
  const J = I.slice();
  for (let t = 0; t < J.length; t += 3) {
    J[t + 1] = I[t + 2];
    J[t + 2] = I[t + 1];
  }
  return J;
}

export function buildAll(o = {}) {
  const C7 = oldStones(),
    blocks = [],
    taken = new Set();
  let before = 0;
  for (const s of C7.stones) {
    if (s.bed) continue;
    const P = pathOf(s),
      plan = planFor(s, P, o);
    if (!plan) continue;
    taken.add(s.id);
    before += s.tris;
    blocks.push(...buildStone(C7, s, plan, o.K ?? 1));
  }
  return { C7, blocks, taken, before };
}
