import { half2, octPack } from '../../perf/geom.js';
import { makeView, select, gather } from '../kit/lod.js';
import { decodeRock } from './codec.js';
import { splitCreases, sharpenNormals } from './normals.js';

function packIndices(h, I, nv) {
  const U = h.u32,
    nc = h.count,
    C = new Uint32Array(nc * 4);
  const tab = new Uint32Array(Math.ceil(I.length * 1.5) + nc * 2 + 8),
    seen = new Int32Array(nv),
    stamp = new Int32Array(nv).fill(-1);
  let list = new Uint32Array(4096),
    loc = new Uint32Array(4096),
    w = 0,
    acc = 0,
    nb = 0;
  const bits = (x) => 32 - Math.clz32(x);
  const put = (v, k) => {
    acc |= v << nb;
    if (nb + k >= 32) {
      tab[w++] = acc;
      acc = nb ? v >>> (32 - nb) : 0;
      nb += k - 32;
    } else nb += k;
  };
  for (let c = 0; c < nc; c++) {
    const f = U[c * 16 + 14],
      n = U[c * 16 + 15];
    let m = 0,
      lo = nv,
      hi = 0;
    if (n > loc.length) {
      loc = new Uint32Array(n);
      list = new Uint32Array(n);
    }
    for (let k = 0; k < n; k++) {
      const v = I[f + k];
      if (stamp[v] !== c) {
        stamp[v] = c;
        seen[v] = m;
        list[m++] = v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      loc[k] = seen[v];
    }
    if (!m) lo = 0;
    const a = Math.max(1, bits(hi - lo)),
      b = Math.max(1, bits(Math.max(m - 1, 0)));
    C[c * 4] = w;
    C[c * 4 + 1] = lo;
    C[c * 4 + 2] = n;
    C[c * 4 + 3] = a | (b << 5) | (m << 10);
    for (let k = 0; k < m; k++) put(list[k] - lo, a);
    for (let k = 0; k < n; k++) put(loc[k], b);
    if (nb) {
      tab[w++] = acc;
      acc = nb = 0;
    }
  }
  return { C, tab: tab.slice(0, w + 4) };
}

export function prepRock(buf, OPT) {
  const t1 = performance.now(),
    d = decodeRock(buf),
    { P, A, h, H } = d,
    X = (OPT.off || []).includes('shade') ? null : d.X,
    nv = P.length / 3;
  if (X) {
    const mo = H.bake.occ,
      k = OPT.occK ?? 1;
    for (let v = 0; v < nv; v++) {
      const w = X[v * 4 + 2],
        base = 0.62 + 0.63 * Math.min(1, Math.max(0, A[v * 4]));
      const rel = 1 + (X[v * 4 + 1] / mo - 1) * k * w;
      A[v * 4] = base * Math.min(1.5, Math.max(0.3, rel));
      A[v * 4 + 2] = X[v * 4];
      A[v * 4 + 3] += 4;
    }
  }
  const S = splitCreases(P, h, OPT.crease ?? H.crease ?? 42, OPT.creaseFine ?? H.creaseFine ?? 60);
  sharpenNormals(S, h, X, OPT.sharpN ?? H.sharpN ?? 0);
  const halfBits = (b) => {
    const s = (b >>> 16) & 0x8000;
    let e = ((b >>> 23) & 255) - 112,
      m = b & 0x7fffff;
    if (e <= 0) {
      if (e < -10) return s;
      m |= 0x800000;
      return s | ((m >> (14 - e)) + ((m >> (13 - e)) & 1));
    }
    if (e >= 31) return s | 0x7bff;
    return Math.min(s | 0x7bff, s | (((e << 10) | (m >> 13)) + ((m >> 12) & 1)));
  };
  const AU = new Uint32Array(A.buffer, A.byteOffset, A.length),
    SN = S.N,
    Ssrc = S.src;
  const geo = new Uint32Array((S.n + ((S.n + 1) >> 1) + 1) * 4),
    gf = new Float32Array(geo.buffer);
  geo.set([0, S.n, 1, 1], geo.length - 4);
  for (let i = 0; i < S.n; i++) {
    const v = Ssrc[i],
      v3 = v * 3,
      v4 = v * 4,
      o = i * 4,
      i3 = i * 3,
      a = S.n * 4 + i * 2;
    gf[o] = P[v3];
    gf[o + 1] = P[v3 + 1];
    gf[o + 2] = P[v3 + 2];
    geo[o + 3] = octPack(SN[i3], SN[i3 + 1], SN[i3 + 2]);
    geo[a] = (halfBits(AU[v4]) | (halfBits(AU[v4 + 1]) << 16)) >>> 0;
    geo[a + 1] = (halfBits(AU[v4 + 2]) | (halfBits(AU[v4 + 3]) << 16)) >>> 0;
  }
  const GI = S.I;
  const gh = { ...h, indices: GI },
    cut = (e) =>
      gather(gh, select(h, makeView({ eye: [0, 0, 0], ortho: true, pixelsPerUnit: 1, threshold: e }), { cull: false }));
  const shIdx = cut((OPT.shadowTexels ?? 2.0) * (124 / 4096)),
    fIdx = X ? cut(OPT.fineErr ?? 0.02) : new Uint32Array(0),
    cIdx = cut(0.15);
  const pk = packIndices(h, GI, S.n);
  const smp = [];
  if (X) for (let v = 0; v < nv; v += 7) if (X[v * 4 + 2] > 0.5) smp.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  let nL = 0,
    mx = 0;
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let c = 0; c < h.count; c++) {
    nL = Math.max(nL, h.level[c] + 1);
    mx = Math.max(mx, h.u32[c * 16 + 15]);
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], h.data[c * 16 + k] - h.data[c * 16 + 3]);
      box[k + 3] = Math.max(box[k + 3], h.data[c * 16 + k] + h.data[c * 16 + 3]);
    }
  }
  return {
    H,
    baked: !!X,
    map: X ? d.S.map.slice() : null,
    sample: Float32Array.from(smp),
    geo,
    verts: S.n,
    shIdx,
    fIdx,
    cIdx,
    ...pk,
    nL,
    box,
    h: { count: h.count, data: h.data, level: h.level, sourceTriangles: h.sourceTriangles, near: h.near },
    ms: performance.now() - t1,
  };
}

export function transferables(r) {
  return [r.map, r.sample, r.geo, r.shIdx, r.fIdx, r.cIdx, r.C, r.tab, r.h.data, r.h.level]
    .filter(Boolean)
    .map((a) => a.buffer);
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope && !globalThis.__cwWorker) {
  self.onmessage = async ({ data }) => {
    try {
      const { loadAsset } = await import('../../engine/util.js');
      const r = prepRock(await loadAsset(data.url), data.opt);
      r.aside = true;
      self.postMessage({ r }, transferables(r));
    } catch (e) {
      self.postMessage({ err: String(e?.message || e) });
    }
  };
}
