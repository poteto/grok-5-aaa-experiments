import { keepShadows } from './lib-shadows.js';
import { GROUPS } from '../../focus/foliage/j7/atelier-flowers/groups.js';
import { grow } from './cups-grow.js';
import { Out } from './cups-mesh.js';
import { corolla, calyx, leaf, FORM } from './cups-bloom.js';

const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

function same(g, at, m) {
  if (at + m.index.length > g.index.length) return false;
  const step = Math.max(1, (m.index.length / 400) | 0);
  for (let i = 0; i < m.index.length; i += step) {
    const a = g.index[at + i],
      b = m.index[i];
    if (
      Math.abs(g.uv[a * 2] - m.uv[b * 2]) > 2e-3 ||
      Math.abs(g.uv[a * 2 + 1] - m.uv[b * 2 + 1]) > 2e-3 ||
      Math.abs(g.extra[a * 4 + 2] - m.extra[b * 4 + 2]) > 2e-3
    )
      return false;
  }
  return true;
}

function fit(P, Q, n) {
  let px = 0,
    py = 0,
    pz = 0,
    qx = 0,
    qy = 0,
    qz = 0;
  for (let i = 0; i < n * 3; i += 3) {
    px += P[i];
    py += P[i + 1];
    pz += P[i + 2];
    qx += Q[i];
    qy += Q[i + 1];
    qz += Q[i + 2];
  }
  px /= n;
  py /= n;
  pz /= n;
  qx /= n;
  qy /= n;
  qz /= n;
  let sc = 0,
    ss = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const x = P[i] - px,
      z = P[i + 2] - pz,
      X = Q[i] - qx,
      Z = Q[i + 2] - qz;
    sc += x * X + z * Z;
    ss += x * Z - z * X;
  }
  const l = Math.hypot(sc, ss) || 1,
    c = sc / l,
    s = ss / l,
    tx = qx - (c * px - s * pz),
    ty = qy - py,
    tz = qz - (s * px + c * pz);
  let err = 0;
  for (let i = 0; i < n * 3; i += 3)
    err = Math.max(
      err,
      Math.hypot(
        c * P[i] - s * P[i + 2] + tx - Q[i],
        P[i + 1] + ty - Q[i + 1],
        s * P[i] + c * P[i + 2] + tz - Q[i + 2],
      ),
    );
  return { c, s, t: [tx, ty, tz], err };
}

export function rebuild(g, grown, coded, F = FORM, info = {}) {
  if (!g?.index || !g.uv || !g.color || !g.wind || !g.extra || !g.normal) return null;
  const runs = [];
  let at = 0;
  while (at < g.index.length) {
    const G = grown.find((G) => !runs.some((r) => r.G === G) && same(g, at, G.g));
    if (!G) return null;
    runs.push({ G, at });
    at += G.g.index.length;
  }
  const B = new Out(70000);
  for (const { G, at } of runs) {
    const m = G.g,
      n = m.position.length / 3,
      map = new Int32Array(n).fill(-1);
    for (let i = 0; i < m.index.length; i++) map[m.index[i]] = g.index[at + i];
    for (let i = 0; i < n; i++) if (map[i] < 0) map[i] = map[Math.max(0, i - 1)] < 0 ? g.index[at] : map[i - 1];
    const Q = new Float32Array(n * 3),
      K = new Float32Array(n * 4),
      W = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const v = map[i];
      for (let k = 0; k < 3; k++) Q[i * 3 + k] = g.position[v * 3 + k];
      for (let k = 0; k < 4; k++) {
        K[i * 4 + k] = g.color[v * 4 + k];
        W[i * 4 + k] = g.wind[v * 4 + k];
      }
    }
    const X0 = fit(m.position, Q, n);
    info.err = Math.max(info.err || 0, X0.err);
    if (X0.err > 0.004) return null;
    const v00 = B.n,
      fine = !G.S.lod;
    const X = {
      src: m,
      use(v) {
        const a = map[v] * 4;
        B.e = [g.extra[a], g.extra[a + 1], g.extra[a + 2], g.extra[a + 3]];
        B.w = [W[v * 4], W[v * 4 + 1], W[v * 4 + 2], W[v * 4 + 3]];
      },
      color: (v) => [K[v * 4], K[v * 4 + 1], K[v * 4 + 2], K[v * 4 + 3]],
      alpha: (v) => K[v * 4 + 3],
      occ: coded ? (a, d) => Math.min(1, Math.max(0, a + d / 5)) : (a, d) => Math.min(1, Math.max(0, a * Math.exp(d))),
      ratio(a, b) {
        const r = [0, 0, 0],
          s = [0, 0, 0];
        for (let v = a; v < b; v++)
          for (let k = 0; k < 3; k++) {
            r[k] += K[v * 4 + k];
            s[k] += m.color[v * 4 + k];
          }
        return r.map((x, k) => (s[k] > 1e-6 ? x / s[k] : 1));
      },
      grid(v0, nv, nu, rows) {
        const R = [];
        for (let j = 0; j <= nv; j++) R.push(rows ? rows(j / nv) : j / nv);
        const w = nu + 1;
        return (t, u, o) => {
          let j = Math.min(nv - 1, (t * nv) | 0);
          while (j > 0 && R[j] > t) j--;
          while (j < nv - 1 && R[j + 1] < t) j++;
          const fa = Math.min(1, Math.max(0, (t - R[j]) / (R[j + 1] - R[j]))),
            b = Math.min(nu, Math.max(0, ((u + 1) / 2) * nu)),
            i = Math.min(nu - 1, b | 0),
            fb = b - i;
          const p = (v0 + j * w + i) * 4,
            q = p + w * 4;
          for (let k = 0; k < 4; k++) {
            const A = K[p + k] + (K[p + 4 + k] - K[p + k]) * fb,
              C = K[q + k] + (K[q + 4 + k] - K[q + k]) * fb;
            o[k] = A + (C - A) * fa;
          }
          const nr = (fa < 0.5 ? p : q) + (fb < 0.5 ? 0 : 4);
          for (let k = 0; k < 4; k++) {
            if (k === 1 || k === 3) {
              o[4 + k] = W[nr + k];
              continue;
            }
            const A = W[p + k] + (W[p + 4 + k] - W[p + k]) * fb,
              C = W[q + k] + (W[q + 4 + k] - W[q + k]) * fb;
            o[4 + k] = A + (C - A) * fa;
          }
        };
      },
    };
    G.rec.forEach((r, idx) => {
      const i0 = B.ni,
        seed = (G.S.seed || 1) * 1000 + idx;
      if (r.type === 'leaf') leaf(B, r, X, seed, fine, F);
      else if (r.type === 'corolla') corolla(B, r, X, seed, fine, F);
      else if (r.type === 'calyx') calyx(B, r, X, fine);
      else {
        const base = B.n - r.v0;
        B.piece++;
        for (let v = r.v0; v < r.v1; v++) {
          X.use(v);
          B.v(
            m.position[v * 3],
            m.position[v * 3 + 1],
            m.position[v * 3 + 2],
            m.normal[v * 3],
            m.normal[v * 3 + 1],
            m.normal[v * 3 + 2],
            m.uv[v * 2],
            m.uv[v * 2 + 1],
            K[v * 4],
            K[v * 4 + 1],
            K[v * 4 + 2],
            K[v * 4 + 3],
          );
        }
        for (let i = r.i0; i < r.i1; i += 3) B.t(m.index[i] + base, m.index[i + 1] + base, m.index[i + 2] + base);
      }
      info[r.type] = (info[r.type] || 0) + (B.ni - i0) / 3;
    });
    const d = B.d,
      { c, s, t } = X0;
    for (let v = v00; v < B.n; v++) {
      const o = v * 20,
        x = d[o],
        z = d[o + 2],
        nx = d[o + 3],
        nz = d[o + 5];
      d[o] = c * x - s * z + t[0];
      d[o + 1] += t[1];
      d[o + 2] = s * x + c * z + t[2];
      d[o + 3] = c * nx - s * nz;
      d[o + 5] = s * nx + c * nz;
    }
  }
  const out = { index: B.I.slice(0, B.ni), pieces: B.pc.slice(0, B.n) };
  let off = 0;
  for (const ch in CH) {
    const k = CH[ch],
      A = (out[ch] = new Float32Array(B.n * k));
    for (let v = 0; v < B.n; v++) for (let j = 0; j < k; j++) A[v * k + j] = B.d[v * 20 + off + j];
    off += k;
  }
  return out;
}

export function plants() {
  const G = GROUPS.find((g) => g.name === 'perch-cups');
  return G ? G.plants.map((S) => ({ S, ...grow({ sp: G.sp, pal: G.pal, ...S }) })) : [];
}

function build(parts, F, st) {
  const t0 = performance.now(),
    grown = plants(),
    info = {};
  const out = parts.map((q) => {
    const g = rebuild(q.geometry, grown, !!q.occlCoded, F, info);
    return g ? { ...q, geometry: g } : null;
  });
  st.cupsBuildMs = Math.round(performance.now() - t0);
  st.cupsFitMm = +((info.err || 0) * 1000).toFixed(3);
  if (out.some((q) => !q)) {
    st.cupsKept = 'j7: finished mesh does not match';
    return null;
  }
  st.cupsPetalTris = info.corolla || 0;
  st.cupsLeafTris = info.leaf || 0;
  st.cupsStemTris = (info.stem || 0) + (info.calyx || 0);
  return out;
}

export default {
  dlod: { kind: 'petal', hero: true },
  async run(K) {
    const F = { ...FORM };
    for (const k in F) {
      const v = K.tune?.['cups_' + k];
      if (v != null && v !== '') F[k] = +v;
    }
    (K.engine.j8shade ||= []).push({ match: 'flower-1153', kind: 'petal', ao: 0.15, strength: 0.8 });
    const st = K.stats;
    await K.replace('flower-1153', (plant, src) => build(src.parts, F, st));
    keepShadows(K);
  },
};
