import { keepShadows } from './lib-shadows.js';
import { grow, FORM } from './trumpets-gen.js';
import { takeGrown } from '../../../fast/cpu/atelier.js';
import { GROUPS } from '../../focus/foliage/j7/atelier-flowers/groups.js';

const C0 = 0.978148,
  S0 = -0.207912;
const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const lum = (c, i) => 0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function spec() {
  const G = GROUPS.find((g) => g.name === 'perch-trumpets');
  return { sp: G.sp, pal: G.pal, ...G.plants[0] };
}

function fit(P, F, map) {
  let n = 0,
    ax = 0,
    ay = 0,
    az = 0,
    bx = 0,
    by = 0,
    bz = 0;
  for (let i = 0; i < map.length; i++) {
    const j = map[i];
    if (j < 0) continue;
    n++;
    ax += P[i * 3];
    ay += P[i * 3 + 1];
    az += P[i * 3 + 2];
    bx += F[j * 3];
    by += F[j * 3 + 1];
    bz += F[j * 3 + 2];
  }
  if (n < 50) return null;
  ax /= n;
  ay /= n;
  az /= n;
  bx /= n;
  by /= n;
  bz /= n;
  let sc = 0,
    ss = 0;
  for (let i = 0; i < map.length; i++) {
    const j = map[i];
    if (j < 0) continue;
    const x = P[i * 3] - ax,
      z = P[i * 3 + 2] - az,
      u = F[j * 3] - bx,
      v = F[j * 3 + 2] - bz;
    sc += x * u + z * v;
    ss += z * u - x * v;
  }
  const l = Math.hypot(sc, ss) || 1,
    c = sc / l,
    s = ss / l;
  const T = { c, s, o: [bx - (c * ax + s * az), by - ay, bz - (-s * ax + c * az)], n, err: 0, far: 0 };
  for (let i = 0; i < map.length; i++) {
    const j = map[i];
    if (j < 0) continue;
    const x = P[i * 3],
      z = P[i * 3 + 2],
      d = Math.hypot(
        F[j * 3] - T.o[0] - c * x - s * z,
        F[j * 3 + 1] - T.o[1] - P[i * 3 + 1],
        F[j * 3 + 2] - T.o[2] + s * x - c * z,
      );
    T.err += d / n;
    if (d > 0.004) T.far++;
  }
  return T;
}

function match(P, F, root) {
  const n = P.position.length / 3,
    m = F.position.length / 3;
  const same = (i, j) =>
    Math.abs(P.uv[i * 2] - F.uv[j * 2]) < 3e-3 &&
    Math.abs(P.uv[i * 2 + 1] - F.uv[j * 2 + 1]) < 3e-3 &&
    Math.abs(P.extra[i * 4 + 1] - F.extra[j * 4 + 1]) < 0.02 &&
    Math.abs(P.extra[i * 4 + 2] - F.extra[j * 4 + 2]) < 4e-3;
  const good = (map, T) => (T && T.n > n * 0.6 && T.far < T.n * 0.03 && T.err < 0.0015 ? { map, T } : null);
  if (P.index.length === F.index.length) {
    const map = new Int32Array(n).fill(-1);
    let ok = true;
    for (let k = 0; k < P.index.length; k++) {
      const i = P.index[k],
        j = F.index[k];
      if (map[i] < 0) {
        if (!same(i, j)) {
          ok = false;
          break;
        }
        map[i] = j;
      } else if (map[i] !== j) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const r = good(map, fit(P.position, F.position, map));
      if (r) return r;
    }
  }
  const key = (g, i) =>
    (Math.round(g.extra[i * 4 + 2] * 256) % 4096) * 2 ** 32 +
    (Math.round(g.extra[i * 4 + 1] * 20) % 4096) * 2 ** 20 +
    Math.round(g.uv[i * 2] * 400) * 1024 +
    Math.round(g.uv[i * 2 + 1] * 400);
  const H = new Map();
  for (let j = 0; j < m; j++) {
    const k = key(F, j),
      l = H.get(k);
    if (l) l.push(j);
    else H.set(k, [j]);
  }
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = key(P, i);
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  const map = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const k = key(P, i),
      l = H.get(k);
    if (l?.length === 1 && seen.get(k) === 1) map[i] = l[0];
  }
  let T = fit(P.position, F.position, map);
  if (!T || T.err > 0.003) {
    if (!root) return null;
    T = { c: C0, s: S0, o: root };
  }
  const cell = 0.004,
    ck = (x, y, z) => (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096),
    G = new Map(),
    Q = F.position;
  for (let j = 0; j < m; j++) {
    const k = ck(Math.floor(Q[j * 3] / cell), Math.floor(Q[j * 3 + 1] / cell), Math.floor(Q[j * 3 + 2] / cell)),
      l = G.get(k);
    if (l) l.push(j);
    else G.set(k, [j]);
  }
  const A = P.position;
  for (let i = 0; i < n; i++) {
    const x = T.o[0] + T.c * A[i * 3] + T.s * A[i * 3 + 2],
      y = T.o[1] + A[i * 3 + 1],
      z = T.o[2] - T.s * A[i * 3] + T.c * A[i * 3 + 2];
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    let best = -1,
      bd = cell;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const l = G.get(ck(cx + a, cy + b, cz + c));
          if (!l) continue;
          for (const j of l) {
            let d = Math.hypot(Q[j * 3] - x, Q[j * 3 + 1] - y, Q[j * 3 + 2] - z);
            if (!same(i, j)) d += 0.0025;
            if (d < bd) {
              bd = d;
              best = j;
            }
          }
        }
    map[i] = best;
  }
  return good(map, fit(A, Q, map));
}

export function rebuild(F, root, coded = true, grown = null) {
  const S = spec(),
    A = grown ? grown[0] : grow(S, false),
    M = match(A.g, F, root);
  if (!M) return { why: `finished mesh (${F.index.length / 3} tris) does not match j7's generator` };
  const { map, T } = M,
    { c: tc, s: ts, o: off } = T;
  const B = grown ? grown[1] : grow(S, true),
    g = B.g,
    n = g.position.length / 3;
  if (B.org.length !== A.org.length) return { why: 'organ lists differ' };
  const sums = new Map(),
    area = (G2, q) => {
      let s = 0,
        w = 0;
      const I = G2.index,
        P = G2.position;
      for (let t = q.i0; t < q.i1; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3,
          ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[c] - P[a],
          vy = P[c + 1] - P[a + 1],
          vz = P[c + 2] - P[a + 2];
        const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        w += ar;
        s += ar * (lum(G2.color, I[t] * 4) + lum(G2.color, I[t + 1] * 4) + lum(G2.color, I[t + 2] * 4));
      }
      return [s, w];
    };
  B.org.forEach((q, i) => {
    if (q.bloom == null) return;
    const e = sums.get(q.bloom) || [0, 0, 0, 0],
      a = area(A.g, A.org[i]),
      b = area(g, q);
    e[0] += a[0];
    e[1] += a[1];
    e[2] += b[0];
    e[3] += b[1];
    sums.set(q.bloom, e);
  });
  const out = { index: g.index, src: new Int32Array(n), pieces: new Int32Array(n) };
  for (const c in CH) out[c] = new Float32Array(n * CH[c]);
  out.uv.set(g.uv);
  const UA = A.g.uv,
    CA = A.g.color,
    CF = F.color,
    drop = [];
  const V = new Int32Array(4),
    W = new Float64Array(4);
  B.org.forEach((q, oi) => {
    const p = A.org[oi],
      e = sums.get(q.bloom),
      k = e ? (e[0] / e[1] / (e[2] / e[3])) * FORM.gain : 1;
    let any = -1,
      have = 0;
    for (let v = p.v0; v < p.v1; v++)
      if (map[v] >= 0) {
        have++;
        if (any < 0) any = map[v];
      }
    if (have < (p.v1 - p.v0) * 0.5) {
      drop.push(q);
      any = Math.max(0, any);
    }
    const grid = p.kind !== 'tube',
      st = grid ? p.nu + 1 : p.nu;
    for (let v = q.v0; v < q.v1; v++) {
      const u = g.uv[v * 2],
        t = g.uv[v * 2 + 1];
      let r = 0;
      while (r < p.nv - 1 && UA[(p.v0 + (r + 1) * st) * 2 + 1] < t) r++;
      const t0 = UA[(p.v0 + r * st) * 2 + 1],
        t1 = UA[(p.v0 + (r + 1) * st) * 2 + 1],
        ft = clamp01((t - t0) / (t1 - t0 || 1));
      let c0 = 0,
        fu = 0;
      if (grid) {
        const x = Math.min(p.nu, Math.max(0, u * p.nu));
        c0 = Math.min(p.nu - 1, x | 0);
        fu = x - c0;
      }
      const a = p.v0 + r * st + c0,
        b = grid ? a + 1 : a;
      V[0] = a;
      V[1] = b;
      V[2] = a + st;
      V[3] = b + st;
      W[0] = (1 - ft) * (1 - fu);
      W[1] = (1 - ft) * fu;
      W[2] = ft * (1 - fu);
      W[3] = ft * fu;
      let jn = any,
        bw = -1,
        ws = 0,
        ao = 0,
        f0 = 0,
        f1 = 0,
        f2 = 0,
        o0 = 0,
        o1 = 0,
        o2 = 0;
      for (let z = 0; z < 4; z++) {
        const s = V[z],
          j = map[s],
          wt = W[z];
        if (j < 0) continue;
        if (wt > bw) {
          bw = wt;
          jn = j;
        }
        if (wt <= 0) continue;
        ws += wt;
        ao += wt * CF[j * 4 + 3];
        f0 += wt * CF[j * 4];
        f1 += wt * CF[j * 4 + 1];
        f2 += wt * CF[j * 4 + 2];
        o0 += wt * CA[s * 4];
        o1 += wt * CA[s * 4 + 1];
        o2 += wt * CA[s * 4 + 2];
      }
      if (ws <= 1e-9) {
        ao = CF[jn * 4 + 3];
        ws = 1;
        f0 = o0 = f1 = o1 = f2 = o2 = 1;
      }
      const r0 = o0 > 1e-7 ? f0 / o0 : 1,
        r1 = o1 > 1e-7 ? f1 / o1 : 1,
        r2 = o2 > 1e-7 ? f2 / o2 : 1;
      out.color[v * 4] = Math.min(1, g.color[v * 4] * k * r0);
      out.color[v * 4 + 1] = Math.min(1, g.color[v * 4 + 1] * k * r1);
      out.color[v * 4 + 2] = Math.min(1, g.color[v * 4 + 2] * k * r2);
      const sh = e ? B.shade[v] * FORM.lift : B.shade[v];
      ao /= ws;
      out.color[v * 4 + 3] = sh === 1 ? ao : clamp01(coded ? ao + Math.log(sh) / 5 : ao * sh);
      out.src[v] = jn;
      out.pieces[v] = oi;
      for (let z = 0; z < 4; z++) {
        out.wind[v * 4 + z] = F.wind[jn * 4 + z];
        out.extra[v * 4 + z] = F.extra[jn * 4 + z];
      }
      const x = g.position[v * 3],
        y = g.position[v * 3 + 1],
        z = g.position[v * 3 + 2],
        nx = g.normal[v * 3],
        nz = g.normal[v * 3 + 2];
      out.position[v * 3] = off[0] + tc * x + ts * z;
      out.position[v * 3 + 1] = off[1] + y;
      out.position[v * 3 + 2] = off[2] - ts * x + tc * z;
      out.normal[v * 3] = tc * nx + ts * nz;
      out.normal[v * 3 + 1] = g.normal[v * 3 + 1];
      out.normal[v * 3 + 2] = -ts * nx + tc * nz;
    }
  });
  if (drop.length) {
    let cut = 0;
    for (const q of drop) cut += q.i1 - q.i0;
    const I = new Uint32Array(g.index.length - cut);
    let w = 0,
      f = 0;
    for (const q of drop) {
      I.set(g.index.subarray(f, q.i0), w);
      w += q.i0 - f;
      f = q.i1;
    }
    I.set(g.index.subarray(f), w);
    out.index = I;
  }
  for (const c in CH) {
    const D = out[c];
    for (let i = 0; i < D.length; i++) if (!Number.isFinite(D[i])) return { why: `invalid ${c}` };
  }
  return { g: out, err: T.err, hit: T.n, dropped: drop.length };
}

function swap(K, plant, src, grown) {
  const t0 = performance.now(),
    q = src.parts[0];
  if (src.parts.length !== 1 || q.j8sprays || !q.geometry?.extra) {
    K.stats.skip = `${src.parts.length} parts`;
    return null;
  }
  const R = rebuild(q.geometry, plant.root, !!q.occlCoded, grown);
  if (!R.g) {
    K.stats.skip = R.why;
    return null;
  }
  K.stats.buildMs = Math.round(performance.now() - t0);
  K.stats.fitMm = +(R.err * 1000).toFixed(2);
  K.stats.coded = q.occlCoded ? 1 : 0;
  if (R.dropped) K.stats.dropped = R.dropped;
  return [{ ...q, geometry: R.g }];
}

export default {
  dlod: { kind: 'petal', vertexShade: true },
  grown: 'trumpets',
  async run(K) {
    const grown = await takeGrown('trumpets');
    const done = await K.replace('flower-1152', (plant, src) => swap(K, plant, src, grown));
    if (done) keepShadows(K);
    if (done && K.engine)
      (K.engine.j8shade ||= []).push({ match: 'flower-1152', kind: 'petal', ao: 0.15, strength: 0.8 });
  },
};
