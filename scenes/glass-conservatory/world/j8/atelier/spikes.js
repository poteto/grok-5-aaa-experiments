import { keepShadows } from './lib-shadows.js';
import { takeGrown } from '../../../fast/cpu/atelier.js';
import { GROUPS } from '../../focus/foliage/j7/atelier-flowers/groups.js';
import { grow } from './spikes-grow.js';

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

function fit(A, B, pairs) {
  let ax = 0,
    ay = 0,
    az = 0,
    bx = 0,
    by = 0,
    bz = 0;
  const n = pairs.length / 2;
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i] * 3,
      b = pairs[i + 1] * 3;
    ax += A[a];
    ay += A[a + 1];
    az += A[a + 2];
    bx += B[b];
    by += B[b + 1];
    bz += B[b + 2];
  }
  ax /= n;
  ay /= n;
  az /= n;
  bx /= n;
  by /= n;
  bz /= n;
  let c = 0,
    s = 0;
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i] * 3,
      b = pairs[i + 1] * 3,
      x = A[a] - ax,
      z = A[a + 2] - az,
      u = B[b] - bx,
      v = B[b + 2] - bz;
    c += x * u + z * v;
    s += x * v - z * u;
  }
  const l = Math.hypot(c, s) || 1;
  c /= l;
  s /= l;
  const T = { c, s, x: bx - (c * ax - s * az), y: by - ay, z: bz - (s * ax + c * az), err: 0 };
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i] * 3,
      b = pairs[i + 1] * 3;
    T.err = Math.max(
      T.err,
      Math.hypot(
        T.x + c * A[a] - s * A[a + 2] - B[b],
        T.y + A[a + 1] - B[b + 1],
        T.z + s * A[a] + c * A[a + 2] - B[b + 2],
      ),
    );
  }
  return T;
}

const leafClass = (E, i) => {
  const o = i * 4,
    e = E[o],
    m = Math.floor(e + 0.005),
    c = Math.min(31, Math.floor(Math.max(E[o + 2] + 0.0001, 0)) >> 5);
  return (m === 1 ||
    m === 2 ||
    (m === 0 && !(c >= 4 && c < 8 && E[o + 3] < 0.47)) ||
    (m === 3 && (c === 8 || c === 21) && E[o + 3] > 0.39)) &&
    e - m <= 0.94
    ? 1
    : 0;
};

export function rebuild(src, K = {}, resp = null, grown = null) {
  const G = GROUPS.find((g) => g.name === 'perch-spikes');
  if (!G) return { why: 'no group' };
  const S = src.geometry,
    n = S.position.length / 3;
  if (!S.extra || !S.color || !S.wind || !S.uv) return { why: 'channels' };
  const plants = grown || G.plants.map((p) => grow({ sp: G.sp, pal: G.pal, ...p }, K));
  let total = 0;
  for (const p of plants) {
    p.off = total;
    p.nv = p.ref.position.length / 3;
    total += p.nv;
  }
  let at = new Int32Array(total).fill(-1),
    how = 'order';
  let o = 0,
    ok = true;
  const home = src.pieces?.[0]?.part;
  for (const c of src.pieces || []) {
    if (!c.map || c.part !== home) {
      ok = false;
      break;
    }
    for (let i = 0; i < c.count; i++) {
      const v = c.map[i];
      if (v >= total) {
        ok = false;
        break;
      }
      at[v] = o + i;
    }
    o += c.count;
  }
  const same = (p, v, w) =>
    Math.abs(p.ref.extra[v * 4 + 2] - S.extra[w * 4 + 2]) < 1e-3 &&
    Math.abs(p.ref.uv[v * 2 + 1] - S.uv[w * 2 + 1]) < 2e-3;
  const solve = () => {
    for (const p of plants) {
      const pairs = [];
      const st = Math.max(1, (p.nv / 600) | 0);
      for (let v = 0; v < p.nv; v += st) {
        const w = at[p.off + v];
        if (w < 0) continue;
        if (!same(p, v, w)) return false;
        pairs.push(v, w);
      }
      p.T = pairs.length > 20 ? fit(p.ref.position, S.position, pairs) : null;
      if (p.T && p.T.err > 0.004) return false;
    }
    return plants.some((p) => p.T);
  };
  if (!ok || !solve()) {
    how = 'first use';
    at = new Int32Array(total).fill(-1);
    let c = 0;
    for (const p of plants) {
      const I = p.ref.index;
      for (let t = 0; t < I.length; t++) if (at[p.off + I[t]] < 0) at[p.off + I[t]] = c++;
    }
    if (c !== n || !solve()) return { why: 'no match' };
  }
  const coded = !!src.parts?.[0]?.occlCoded;
  let nv = 0,
    ni = 0,
    lost = 0,
    found = 0;
  for (const p of plants) {
    p.keep = new Uint8Array(p.g.position.length / 3);
    p.own = new Int32Array(p.keep.length);
    p.organs.forEach((q, i) => {
      let any = -1;
      for (let v = q.a; v < q.a + q.n; v++)
        if (at[p.off + v] >= 0) {
          any = at[p.off + v];
          break;
        }
      q.any = any;
      if (any < 0 || !p.T) {
        lost++;
        return;
      }
      found++;
      nv += q.m;
      for (let v = q.b; v < q.b + q.m; v++) {
        p.keep[v] = 1;
        p.own[v] = i;
      }
    });
    ni += p.g.index.length;
  }
  if (found < lost * 4) return { why: `matched ${found} of ${found + lost}` };
  const g = { index: new Uint32Array(ni), pieces: new Int32Array(nv), src: new Int32Array(nv) },
    cls = resp?.cls;
  for (const c in CH) g[c] = new Float32Array(nv * CH[c]);
  let w0 = 0,
    i0 = 0,
    pc = 0,
    err = 0;
  const ratio = [0, 0, 0, 0, 0, 0];
  for (const p of plants) {
    if (!p.T) continue;
    const { c, s, x, y, z } = p.T,
      R = p.ref,
      D = p.g,
      M = p.map;
    err = Math.max(err, p.T.err);
    const to = new Int32Array(p.keep.length).fill(-1);
    for (const q of p.organs) {
      if (q.any < 0) continue;
      const k = [0, 0, 0],
        r = [0, 0, 0];
      for (let v = q.a; v < q.a + q.n; v += 3) {
        const w = at[p.off + v];
        if (w < 0) continue;
        for (let j = 0; j < 3; j++) {
          k[j] += S.color[w * 4 + j];
          r[j] += R.color[v * 4 + j];
        }
      }
      q.k = k.map((v, j) => (r[j] > 1e-6 ? v / r[j] : 1));
      for (let j = 0; j < 3; j++) {
        ratio[j] += k[j];
        ratio[j + 3] += r[j];
      }
    }
    for (let v = 0; v < p.keep.length; v++) {
      if (!p.keep[v]) continue;
      const w = w0++,
        q = p.organs[p.own[v]];
      to[v] = w;
      let a = at[p.off + M[v * 4]],
        b = at[p.off + M[v * 4 + 1]];
      const f = M[v * 4 + 2],
        sh = M[v * 4 + 3];
      if (a < 0) a = b >= 0 ? b : q.any;
      if (b < 0) b = a;
      const P = D.position,
        N = D.normal,
        u = v * 3,
        t = w * 3;
      g.position[t] = x + c * P[u] - s * P[u + 2];
      g.position[t + 1] = y + P[u + 1];
      g.position[t + 2] = z + s * P[u] + c * P[u + 2];
      g.normal[t] = c * N[u] - s * N[u + 2];
      g.normal[t + 1] = N[u + 1];
      g.normal[t + 2] = s * N[u] + c * N[u + 2];
      g.uv[w * 2] = D.uv[v * 2];
      g.uv[w * 2 + 1] = D.uv[v * 2 + 1];
      for (let j = 0; j < 3; j++) g.color[w * 4 + j] = Math.min(1, D.color[v * 4 + j] * q.k[j]);
      let ao = S.color[a * 4 + 3] + (S.color[b * 4 + 3] - S.color[a * 4 + 3]) * f;
      if (sh !== 1) {
        if (!coded) ao = Math.min(1, ao * sh);
        else {
          const u = (ao - 0.5) * 5,
            dl = Math.log(sh),
            R1 = cls && cls[leafClass(S.extra, a)];
          ao = Math.min(1, Math.max(0, (R1 ? R1.toU(R1.fromU(u) + dl) : u + dl) / 5 + 0.5));
        }
      }
      g.color[w * 4 + 3] = ao;
      const m = f < 0.5 ? a : b;
      for (let j = 0; j < 4; j++) {
        g.wind[w * 4 + j] = S.wind[m * 4 + j];
        g.extra[w * 4 + j] = S.extra[a * 4 + j];
      }
      g.pieces[w] = pc + p.own[v];
      g.src[w] = m;
    }
    for (let i = 0; i < D.index.length; i += 3) {
      const a = to[D.index[i]];
      if (a < 0) continue;
      g.index[i0++] = a;
      g.index[i0++] = to[D.index[i + 1]];
      g.index[i0++] = to[D.index[i + 2]];
    }
    pc += p.organs.length;
    p.ref = p.g = p.map = p.organs = p.keep = p.own = null;
  }
  if (i0 < ni) g.index = g.index.slice(0, i0);
  return {
    geometry: g,
    info: { how, err: +(err * 1000).toFixed(2), organs: found, lost, grade: +(ratio[0] / ratio[3]).toFixed(3) },
  };
}

const LIVE = { match: 'flower-1151', kind: 'petal', ao: 0.15, strength: 0.8 };

function swap(K, src, grown) {
  const t0 = performance.now(),
    R = rebuild(src, {}, K.engine?.occl?.resp?.get?.('leaf')?.R || null, grown);
  if (!R.geometry) {
    K.stats.spikes = { why: String(R.why) };
    return null;
  }
  K.stats.spikes = { ...R.info, tris: R.geometry.index.length / 3, ms: Math.round(performance.now() - t0) };
  (K.engine.j8shade ||= []).push({ ...LIVE });
  return [{ ...src.parts[0], geometry: R.geometry }];
}

export default {
  dlod: { kind: 'petal' },
  grown: 'spikes',
  async run(K) {
    const grown = await takeGrown('spikes');
    await K.replace('flower-1151', (plant, src) => swap(K, src, grown));
    keepShadows(K);
  },
};
