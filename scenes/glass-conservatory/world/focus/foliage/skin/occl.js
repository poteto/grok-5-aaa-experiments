import { analyse, spread, samples, usable, boundsOf, now } from './occl-geo.js';
import { Field, directions } from './occl-field.js';
import { response, encode, decode, classOf, canWrap, wrap } from './occl-shade.js';
import { installLeaf } from './leaf.js';
import { figLeaves } from '../figskin/index.js';
import { BSDF_WGSL } from '../../../../engine/shade/bsdf-wgsl.js';
import { occlCacheOn, cachedBake } from '../../../../engine/spd/load/cache-occl.js';

const LEAFY = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|grass|needle)/i;
const CLEAR = /glass|water|liquid|glaz|iron|metal|rope|brass|wire/i;
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
const opt = (o, k, d) => {
  const v = o?.[k];
  return v == null || v === '' || !Number.isFinite(+v) ? d : +v;
};

function scaleOf(M, o) {
  const d =
    M[o] * (M[o + 5] * M[o + 10] - M[o + 6] * M[o + 9]) -
    M[o + 1] * (M[o + 4] * M[o + 10] - M[o + 6] * M[o + 8]) +
    M[o + 2] * (M[o + 4] * M[o + 9] - M[o + 5] * M[o + 8]);
  return Math.cbrt(Math.abs(d));
}

class Lattice {
  constructor(lo, hi, cell, ch) {
    this.cell = cell;
    this.ch = ch;
    this.o = lo.map((v) => v - 3 * cell);
    [this.nx, this.ny, this.nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 7);
    this.A = new Float32Array(this.nx * this.ny * this.nz * ch);
    this.w = new Float32Array(8);
    this.ix = new Int32Array(8);
  }
  at(x, y, z) {
    const fx = Math.min(this.nx - 1.001, Math.max(0, (x - this.o[0]) / this.cell)),
      fy = Math.min(this.ny - 1.001, Math.max(0, (y - this.o[1]) / this.cell)),
      fz = Math.min(this.nz - 1.001, Math.max(0, (z - this.o[2]) / this.cell));
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k,
      b = i + j * this.nx + k * this.nx * this.ny,
      s = this.nx * this.ny;
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        d = (c >> 1) & 1,
        e = c >> 2;
      this.ix[c] = (b + a + d * this.nx + e * s) * this.ch;
      this.w[c] = (a ? u : 1 - u) * (d ? v : 1 - v) * (e ? w : 1 - w);
    }
  }
  add(c, v) {
    for (let q = 0; q < 8; q++) this.A[this.ix[q] + c] += v * this.w[q];
  }
  get(c) {
    let s = 0;
    for (let q = 0; q < 8; q++) s += this.A[this.ix[q] + c] * this.w[q];
    return s;
  }
  ratio(fn) {
    const n = this.A.length / this.ch,
      O = new Float32Array(n);
    for (let i = 0; i < n; i++) O[i] = fn(this.A[i * 2], this.A[i * 2 + 1]);
    this.O = O;
    return this;
  }
  read(x, y, z, O = this.O) {
    const fx = Math.min(this.nx - 1.001, Math.max(0, (x - this.o[0]) / this.cell)),
      fy = Math.min(this.ny - 1.001, Math.max(0, (y - this.o[1]) / this.cell)),
      fz = Math.min(this.nz - 1.001, Math.max(0, (z - this.o[2]) / this.cell));
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k,
      nx = this.nx,
      s = nx * this.ny,
      b = i + j * nx + k * s;
    const a0 = O[b] + (O[b + 1] - O[b]) * u,
      a1 = O[b + nx] + (O[b + nx + 1] - O[b + nx]) * u,
      c = b + s;
    const b0 = O[c] + (O[c + 1] - O[c]) * u,
      b1 = O[c + nx] + (O[c + nx + 1] - O[c + nx]) * u;
    const p = a0 + (a1 - a0) * v;
    return p + (b0 + (b1 - b0) * v - p) * w;
  }
  blur(times = 1) {
    const { nx, ny, nz, ch } = this,
      st = [ch, nx * ch, nx * ny * ch],
      dim = [nx, ny, nz];
    for (let t = 0; t < times; t++)
      for (let a = 0; a < 3; a++) {
        const S = this.A,
          D = new Float32Array(S.length),
          s = st[a];
        for (let z = 0; z < nz; z++)
          for (let y = 0; y < ny; y++)
            for (let x = 0; x < nx; x++) {
              const i = (x + y * nx + z * nx * ny) * ch,
                p = a === 0 ? x : a === 1 ? y : z,
                l = p > 0 ? i - s : i,
                r = p < dim[a] - 1 ? i + s : i;
              for (let c = 0; c < ch; c++) D[i + c] = 0.5 * S[i + c] + 0.25 * (S[l + c] + S[r + c]);
            }
        this.A = D;
      }
  }
}

function baseOf(G, C, E, tab) {
  const R = G.R,
    n = R.n,
    nv = G.nv,
    of = R.of,
    va = R.va,
    vc = (G.vc = new Uint8Array(nv)),
    vl = (G.vlog = new Float32Array(nv)),
    base = (G.base = new Float32Array(n)),
    cw = new Float32Array(n);
  let lastE = NaN,
    lastZ = NaN,
    lastW = NaN,
    c = 0;
  for (let i = 0; i < nv; i++) {
    if (E) {
      const o = i * 4;
      if (E[o] !== lastE || E[o + 2] !== lastZ || E[o + 3] !== lastW) {
        lastE = E[o];
        lastZ = E[o + 2];
        lastW = E[o + 3];
        c = classOf(E, i);
      }
      vc[i] = c;
    }
    let a = C[i * 4 + 3];
    a = a > 0 ? (a < 1 ? a : 1) : 0;
    const l = tab[c][(a * 512 + 0.5) | 0];
    vl[i] = l;
    const k = of[i];
    if (k >= 0) {
      const w = va[i] + 1e-12;
      cw[k] += w;
      base[k] += l * w;
    }
  }
  for (let k = 0; k < n; k++) base[k] = Math.exp(base[k] / cw[k]);
}
function writeOut(G, C, vg, enc) {
  const vc = G.vc,
    vl = G.vlog;
  for (let i = 0; i < G.nv; i++) {
    let x = (((vl[i] + vg[i]) / 6 + 0.5) * 2048 + 0.5) | 0;
    x = x < 0 ? 0 : x > 2048 ? 2048 : x;
    C[i * 4 + 3] = enc[vc[i]][x];
  }
}

export function bake(parts, o = {}, mats = null) {
  const t0 = now(),
    K = opt(o, 'occl', 1);
  const cfg = {
    cell: opt(o, 'occlCell', 0.035),
    reach: opt(o, 'occlReach', 0.4),
    ext: opt(o, 'occlExt', 0.9),
    sub: opt(o, 'occlSub', 0.08),
    gamma: opt(o, 'occlGamma', 1.0) * K,
    spread: opt(o, 'occlSpread', 0.85),
    region: opt(o, 'occlRegion', 0.5),
    seen: opt(o, 'occlSeen', 0.5),
    bias: opt(o, 'occlBias', 0),
    inst: opt(o, 'occlInst', 0.4),
    lo: Math.log(opt(o, 'occlLo', 0.4)),
    hi: Math.log(opt(o, 'occlHi', 1.8)),
    budget: opt(o, 'occlBudget', 420000),
    solid: opt(o, 'occlSolid', 1.5),
    dirs: Math.max(6, Math.min(64, opt(o, 'occlDirs', 24) | 0)),
    direct: opt(o, 'occlDirect', 0.35),
    bounce: opt(o, 'occlBounce', 1),
  };
  const useWrap = opt(o, 'occlWrap', 1) > 0;
  const matOf = (p) => p.material || mats?.[p.mat];
  const isLeaf = (p) =>
    !p.far &&
    usable(p.geometry) &&
    (LEAFY.test(String(p.mat || '')) || (p.material || mats?.[p.mat])?.giMode === 'foliage');
  const groups = new Map(),
    solids = [];
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (!p || p.far) continue;
    if (!isLeaf(p)) {
      if (
        usable(p.geometry) &&
        !CLEAR.test(String(p.mat || '')) &&
        p.castShadow !== false &&
        p.layer !== 'glass' &&
        p.layer !== 'water'
      )
        solids.push(p);
      continue;
    }
    const g = p.geometry,
      nv = (g.position.length / 3) | 0;
    if (p.instances && p.instances.length < 16) continue;
    let G = groups.get(g.color || g);
    if (!G) {
      G = { g, nv, parts: [], place: [], bb: boundsOf(g.position), write: true };
      groups.set(g.color || g, G);
    }
    if (G.g.position !== g.position) {
      G.write = false;
    }
    G.parts.push(p);
    const m = matOf(p);
    if (
      !g.color ||
      g.color.length < nv * 4 ||
      p.rig ||
      p.skin ||
      g.skin ||
      p.dynamic ||
      p.soft ||
      p.records != null ||
      p.occl === false ||
      (m && (m.vertexWgsl || m.alphaTest != null || m.layer))
    )
      G.write = false;
    const M = p.instances || ID,
      n = (M.length / 16) | 0;
    for (let i = 0; i < n; i++) {
      const q = i * 16,
        s = scaleOf(M, q);
      if (!(s > 1e-4 && s < 1e4)) continue;
      G.place.push({ p, M, q, s });
      const b = G.bb;
      for (let c = 0; c < 8; c++) {
        const x = b[c & 1 ? 3 : 0],
          y = b[c & 2 ? 4 : 1],
          z = b[c & 4 ? 5 : 2];
        for (let r = 0; r < 3; r++) {
          const v = M[q + r * 4] * x + M[q + r * 4 + 1] * y + M[q + r * 4 + 2] * z + M[q + r * 4 + 3];
          if (v < lo[r]) lo[r] = v;
          if (v > hi[r]) hi[r] = v;
        }
      }
    }
  }
  const list = [...groups.values()].filter((G) => G.place.length && G.bb[0] <= G.bb[3]);
  if (!list.some((G) => G.write)) return null;
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(span < 2000)) return null;
  const F = new Field(lo, hi, cfg.cell, cfg.reach);
  let totalR = 0;
  for (const G of list) {
    let s = 0;
    for (const pl of G.place) s += pl.s;
    G.s = s / G.place.length;
    G.R = analyse(G.g, cfg.sub / G.s);
    totalR += G.R.n;
    const S = samples(G.g, F.cell / G.s, 48);
    for (const pl of G.place) F.splat(S, pl.M === ID ? null : pl.M, pl.q, cfg.ext * pl.s * pl.s);
  }
  if (cfg.solid > 0)
    for (const p of solids) {
      const M = p.instances || ID,
        n = (M.length / 16) | 0,
        s0 = scaleOf(M, 0) || 1;
      const S = samples(p.geometry, (F.cell * 2) / s0, 128, M === ID ? F : null);
      for (let i = 0; i < n; i++) {
        const s = scaleOf(M, i * 16);
        if (s > 0) F.splat(S, M === ID ? null : M, i * 16, cfg.solid * s * s);
      }
    }
  F.finish(directions(cfg.dirs));
  const t1 = now();
  const clampP = (v, k) => Math.min(hi[k], Math.max(lo[k], v));
  const W3 = new Float64Array(3);
  const probeAt = (R, k, M, q) => {
    const o3 = k * 3,
      x = R.pos[o3],
      y = R.pos[o3 + 1],
      z = R.pos[o3 + 2],
      a = R.nrm[o3],
      b = R.nrm[o3 + 1],
      c = R.nrm[o3 + 2];
    W3[0] = clampP(M[q] * x + M[q + 1] * y + M[q + 2] * z + M[q + 3], 0);
    W3[1] = clampP(M[q + 4] * x + M[q + 5] * y + M[q + 6] * z + M[q + 7], 1);
    W3[2] = clampP(M[q + 8] * x + M[q + 9] * y + M[q + 10] * z + M[q + 11], 2);
    let nx = M[q] * a + M[q + 1] * b + M[q + 2] * c,
      ny = M[q + 4] * a + M[q + 5] * b + M[q + 6] * c,
      nz = M[q + 8] * a + M[q + 9] * b + M[q + 10] * c;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return F.probe(W3[0], W3[1], W3[2], nx / l, ny / l, nz / l);
  };
  const lg = (v) => LG[(v * 1024 + 0.5) | 0],
    seenW = (v) => SW[(v * 256 + 0.5) | 0];
  const SW = new Float32Array(258);
  for (let i = 0; i < 258; i++) SW[i] = 0.03 + Math.pow(Math.min(1, i / 256), cfg.seen);
  const LG = new Float32Array(1026);
  for (let i = 0; i < 1026; i++) LG[i] = Math.log(Math.min(1, i / 1024) + 0.04);
  let single = 0,
    multi = 0,
    nPlace = 0;
  for (const G of list) {
    if (!G.write) continue;
    if (G.place.length === 1) single += G.R.n;
    else {
      multi += G.R.n;
      nPlace += G.place.length;
    }
  }
  const reps = Math.max(2, Math.min(6, Math.round((cfg.budget - single) / Math.max(1, multi))));
  const PROBES = 12;
  const L = new Lattice(lo, hi, cfg.region, 3);
  for (const G of list) {
    if (!G.write || !G.R.n) {
      G.write = false;
      continue;
    }
    const R = G.R,
      n = R.n,
      P = G.place.length;
    G.lv = new Float32Array(n);
    G.sw = new Float32Array(n);
    G.wp = new Float32Array(n * 3);
    const sub = [];
    if (P > 1) {
      const m = Math.min(PROBES, n);
      let acc = 0,
        k = 0;
      for (let i = 0; i < m; i++) {
        const target = ((i + 0.5) / m) * R.total;
        while (k < n - 1 && acc + R.area[k] < target) acc += R.area[k++];
        sub.push(k);
      }
    }
    G.sub = sub;
    const nr = Math.min(P, reps);
    for (let r = 0; r < nr; r++) {
      const pl = G.place[Math.floor(((r + 0.5) / nr) * P)];
      let ms = 0,
        mw = 0;
      const tmp = P > 1 ? new Float32Array(n) : G.lv;
      for (let k = 0; k < n; k++) {
        const v = probeAt(R, k, pl.M, pl.q),
          l = lg(v[0]),
          w = seenW(v[1]);
        tmp[k] = l;
        G.sw[k] += w / nr;
        ms += l * R.area[k];
        mw += R.area[k];
        if (P === 1) {
          G.wp[k * 3] = W3[0];
          G.wp[k * 3 + 1] = W3[1];
          G.wp[k * 3 + 2] = W3[2];
        }
      }
      if (P > 1) {
        ms /= mw;
        for (let k = 0; k < n; k++) G.lv[k] += (tmp[k] - ms) / nr;
      }
    }
    if (P === 1) {
      for (let k = 0; k < n; k++) {
        const w = R.area[k] * G.sw[k] * G.place[0].s ** 2;
        L.at(G.wp[k * 3], G.wp[k * 3 + 1], G.wp[k * 3 + 2]);
        L.add(0, w * G.lv[k]);
        L.add(1, w);
        L.add(2, w * G.lv[k] * G.lv[k]);
      }
    } else {
      let ms = 0,
        mw = 0,
        ss = 0;
      for (let k = 0; k < n; k++) {
        const w = R.area[k] * G.sw[k];
        ms += w * G.lv[k];
        mw += w;
        ss += R.area[k] * G.sw[k];
      }
      G.mean = ms / mw;
      G.seen = ss / R.total;
      G.var = 0;
      for (let k = 0; k < n; k++) G.var += (R.area[k] * G.sw[k] * (G.lv[k] - G.mean) ** 2) / mw;
      for (const pl of G.place) {
        const m = sub.length,
          S = (pl.S = new Float32Array(m * 5));
        let a = 0,
          b = 0;
        for (let i = 0; i < m; i++) {
          const k = sub[i],
            v = probeAt(R, k, pl.M, pl.q),
            w = seenW(v[1]),
            l = lg(v[0]),
            o5 = i * 5;
          S[o5] = W3[0];
          S[o5 + 1] = W3[1];
          S[o5 + 2] = W3[2];
          S[o5 + 3] = l;
          S[o5 + 4] = w;
          a += w * l;
          b += w;
          const W = ((R.total * pl.s * pl.s) / m) * w;
          L.at(S[o5], S[o5 + 1], S[o5 + 2]);
          L.add(0, W * l);
          L.add(1, W);
          L.add(2, W * l * l);
        }
        pl.lv = a / b;
        pl.seen = b / m;
        pl.w = R.total * pl.s * pl.s * pl.seen;
      }
    }
  }
  L.blur(1);
  const t2 = now();
  let ga = 0,
    gb = 0,
    gc = 0;
  for (let i = 0; i < L.A.length; i += 3) {
    ga += L.A[i];
    gb += L.A[i + 1];
    gc += L.A[i + 2];
  }
  const gm = gb > 0 ? ga / gb : 0,
    gv = gb > 0 ? Math.max(0.01, gc / gb - gm * gm) : 0.25,
    prior = 2e-3;
  const nn = L.A.length / 3,
    MU = new Float32Array(nn),
    SC = new Float32Array(nn);
  const scaleFor = (v) => (cfg.gamma * cfg.spread) / Math.sqrt(0.5 * v + 0.5 * gv + 0.02);
  for (let i = 0; i < nn; i++) {
    const w = L.A[i * 3 + 1] + prior,
      mu = (L.A[i * 3] + gm * prior) / w;
    MU[i] = mu;
    SC[i] = scaleFor(Math.max(0, (L.A[i * 3 + 2] + (gv + gm * gm) * prior) / w - mu * mu));
  }
  const local = (x, y, z) => L.read(x, y, z, MU),
    scaleAt = (x, y, z) => L.read(x, y, z, SC);
  const lim = K > 1 ? Math.min(1.6, 1 + 0.5 * (K - 1)) : 1,
    LO = cfg.lo * lim,
    HI = cfg.hi * lim;
  const shape = (v) => {
    const t = v / (v < 0 ? -LO : HI);
    return v / Math.sqrt(1 + t * t);
  };
  const resp = new Map();
  const respFor = (p) => {
    const m = matOf(p),
      key = p.material || (p.mat === 'bladecut' ? 'blade' : p.mat);
    let r = resp.get(key);
    if (!r) {
      const src = m?.wgsl || '';
      const R = response(
        src ||
          (p.mat === 'leaf'
            ? 's.ao = si.col.a * 0.93 (si.col.a - 0.88) * 1.2000, -0.6, 0.3000) s.aux = vec4f(even, occl'
            : 's.ao = si.col.a * 0.93'),
        BSDF_WGSL,
      );
      r = { R, wrap: useWrap && (m ? canWrap(m) : !mats) };
      r.tab = R.cls.map((c) => {
        const T = new Float32Array(513);
        for (let i = 0; i <= 512; i++) T[i] = c.log(i / 512);
        return T;
      });
      r.enc = R.cls.map((c) => {
        const T = new Float32Array(2049);
        for (let i = 0; i <= 2048; i++) {
          const l = (i / 2048 - 0.5) * 8;
          T[i] = r.wrap ? encode(c.toU(l)) : c.toC(l);
        }
        return T;
      });
      resp.set(key, r);
    }
    return r;
  };
  const live = list.filter((G) => G.write);
  let nu = 0;
  for (const G of live) nu += G.place.length === 1 ? G.R.n : G.place.length * G.sub.length;
  const UP = new Float32Array(nu * 3),
    UW = new Float32Array(nu),
    UG = new Float32Array(nu);
  let u = 0;
  for (const G of live) {
    const R = G.R,
      g = G.g,
      C = g.color,
      n = R.n,
      p0 = G.parts[0];
    G.resp = respFor(p0);
    G.u0 = u;
    const modes = G.resp.R.live && !/blade|atlas/i.test(String(p0.mat)),
      E = g.extra && g.extra.length >= G.nv * 4 ? g.extra : null;
    baseOf(G, C, modes ? E : null, G.resp.tab);
    G.gain = new Float32Array(n);
    if (G.place.length === 1) {
      const s2 = G.place[0].s ** 2;
      for (let k = 0; k < n; k++, u++) {
        const x = G.wp[k * 3],
          y = G.wp[k * 3 + 1],
          z = G.wp[k * 3 + 2];
        UP[u * 3] = x;
        UP[u * 3 + 1] = y;
        UP[u * 3 + 2] = z;
        UW[u] = R.area[k] * G.sw[k] * s2 * G.base[k];
        UG[u] = shape((G.lv[k] - local(x, y, z)) * scaleAt(x, y, z));
      }
    } else {
      let a = 0,
        b = 0,
        e = 0;
      const sc = scaleFor(G.var);
      for (let k = 0; k < n; k++) {
        G.gain[k] = shape((G.lv[k] - G.mean) * sc);
        const w = R.area[k] * G.sw[k] * G.base[k];
        a += w;
        b += w * Math.exp(G.gain[k]);
        e += R.area[k] * G.sw[k];
      }
      const fix = Math.log(a / b);
      for (let k = 0; k < n; k++) G.gain[k] += fix;
      const baseMean = a / e;
      let free = G.resp.wrap;
      for (const pl of G.place) if (pl.M === ID || pl.M[pl.q + 15] !== 0) free = false;
      G.perInst = free;
      for (const pl of G.place) {
        const S = pl.S,
          m = S.length / 5;
        let d = 0,
          dw = 0;
        for (let i = 0; i < m; i++) {
          const o5 = i * 5,
            x = S[o5],
            y = S[o5 + 1],
            z = S[o5 + 2];
          d += S[o5 + 4] * (S[o5 + 3] - local(x, y, z)) * scaleAt(x, y, z);
          dw += S[o5 + 4];
        }
        const gn = free ? shape((d / dw) * cfg.inst) : 0;
        for (let i = 0; i < m; i++, u++) {
          const o5 = i * 5;
          UP[u * 3] = S[o5];
          UP[u * 3 + 1] = S[o5 + 1];
          UP[u * 3 + 2] = S[o5 + 2];
          UW[u] = ((R.total * pl.s * pl.s) / m) * S[o5 + 4] * baseMean;
          UG[u] = gn;
        }
      }
    }
  }
  const rc = Math.max(cfg.region, 0.8);
  for (let it = 0; it < 2; it++) {
    const B = new Lattice(lo, hi, rc, 2);
    let ta = 0,
      tb = 0;
    for (let i = 0; i < nu; i++) {
      const w = UW[i],
        e = w * Math.exp(UG[i]);
      B.at(UP[i * 3], UP[i * 3 + 1], UP[i * 3 + 2]);
      B.add(0, w);
      B.add(1, e);
      ta += w;
      tb += e;
    }
    if (!(tb > 0)) break;
    B.blur(1);
    const gr = ta / tb,
      pr = (0.02 * tb) / Math.max(1, B.A.length / 2) + 0.01;
    B.ratio((a, b) => Math.max(-0.6, Math.min(0.6, Math.log((a + gr * pr) / (b + pr)))));
    for (let i = 0; i < nu; i++) UG[i] += B.read(UP[i * 3], UP[i * 3 + 1], UP[i * 3 + 2]);
  }
  {
    let ta = 0,
      tb = 0;
    for (let i = 0; i < nu; i++) {
      ta += UW[i];
      tb += UW[i] * Math.exp(UG[i]);
    }
    const f = (tb > 0 ? Math.log(ta / tb) : 0) + cfg.bias;
    for (let i = 0; i < nu; i++) UG[i] += f;
  }
  const marks = new Map(),
    commit = [];
  let sumA = 0,
    sumB = 0,
    sq = 0,
    sw = 0;
  for (const G of live) {
    const R = G.R,
      g = G.g,
      n = R.n,
      resp = G.resp,
      cls = resp.R.cls;
    let q = G.u0;
    if (G.place.length === 1)
      for (let k = 0; k < n; k++, q++) {
        G.gain[k] = UG[q];
        const w = UW[q];
        sumA += w;
        sumB += w * Math.exp(UG[q]);
        sq += w * UG[q] ** 2;
        sw += w;
      }
    else {
      const m = G.sub.length;
      for (const pl of G.place) {
        let a = 0,
          b = 0;
        for (let i = 0; i < m; i++, q++) {
          a += UW[q];
          b += UW[q] * Math.exp(UG[q]);
        }
        pl.gain = Math.log(b / a);
        pl.w = a;
        sumA += a;
        sumB += b;
        sq += a * pl.gain ** 2;
        sw += a;
      }
      let a = 0,
        b = 0;
      for (const pl of G.place) {
        a += pl.w;
        b += pl.w * Math.exp(pl.gain);
      }
      const mean = Math.log(b / a);
      for (let k = 0; k < n; k++) {
        sq += ((a * R.area[k] * G.sw[k]) / (R.total * G.seen)) * G.gain[k] ** 2;
        G.gain[k] += mean;
      }
      for (const pl of G.place) pl.gain -= mean;
      if (G.perInst)
        for (const p of G.parts) {
          if (!p.instances) continue;
          const M = p.instances.slice();
          for (const pl of G.place)
            if (pl.p === p) M[pl.q + 15] = cls[resp.R.live ? 1 : 0].toU(pl.gain) - cls[resp.R.live ? 1 : 0].toU(0);
          commit.push(() => {
            p.instances = M;
          });
        }
    }
    const vg = spread(g, R, G.gain);
    const enc = resp.enc;
    const C = g.color;
    commit.push(() => {
      writeOut(G, C, vg, enc);
      if (resp.wrap)
        for (const p of G.parts) {
          p.occlCoded = 1;
          marks.set(p, resp);
        }
    });
  }
  for (const c of commit) c();
  return {
    marks,
    resp,
    shade: { direct: cfg.direct, bounce: cfg.bounce },
    stats: {
      ms: Math.round(now() - t0),
      field: Math.round(t1 - t0),
      probe: Math.round(t2 - t1),
      write: Math.round(now() - t2),
      cell: +F.cell.toFixed(3),
      receivers: totalR,
      single,
      multi,
      places: nPlace,
      reps,
      ratio: +(sumB / sumA).toFixed(4),
      rms: +Math.sqrt(sq / sw).toFixed(3),
    },
    groups: live,
  };
}

export default {
  build({ engine }) {
    const m = engine.mats?.leaf;
    if (m?.folBase) figLeaves(engine.acts, m, m.folBase, engine.device, m.tex1);
    return null;
  },
  materials(M, engine) {
    try {
      installLeaf(M, engine, opt(engine?.genOpts, 'fol', 1));
    } catch (e) {
      console.warn('leaf surface layer skipped: ' + (e && e.message));
    }
  },
  prepare(parts, ctx) {
    const o = ctx?.opts || {};
    if (!(opt(o, 'occl', 1) > 0)) return parts;
    if (occlCacheOn && ctx?.engine)
      return cachedBake(bake, parts, o, ctx.engine.mats || null).then(
        (r) => {
          if (r) ctx.engine.occl = { stats: r.stats, resp: r.resp, shade: r.shade };
          return parts;
        },
        (e) => {
          console.warn('occl pass skipped: ' + (e && e.message));
          return parts;
        },
      );
    try {
      const r = bake(parts, o, ctx?.engine?.mats || null);
      if (r && ctx?.engine) {
        ctx.engine.occl = { stats: r.stats, resp: r.resp, shade: r.shade };
      }
    } catch (e) {
      console.warn('occl pass skipped: ' + (e && e.message));
    }
    return parts;
  },
  object(p, o, engine) {
    if (p.occlCoded && engine?.occl) {
      const r = engine.occl.resp.get(p.material || (p.mat === 'bladecut' ? 'blade' : p.mat));
      if (r) {
        const src = o.material;
        if (!r.made) r.made = new Map();
        let m = r.made.get(src);
        if (!m) r.made.set(src, (m = wrap(src, r.R, engine.occl.shade)));
        o.material = m;
      }
    }
    return o;
  },
};
