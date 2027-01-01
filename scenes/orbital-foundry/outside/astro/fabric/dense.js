import { layout, features, LAYERS, LIMIT, STEP, TAU } from './layout.js';
const NC = 512,
  RANGE = 0.008;
const ST = (globalThis.__fabricDense ||= {
  data: null,
  loading: null,
  lays: [],
  byKey: new Map(),
  models: new WeakMap(),
  cfg: () => ({}),
  claims: 0,
});
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const STATIC = ['folds', 'seams', 'tapes'];

async function readBin(url) {
  let buf;
  if (url.protocol === 'file:') {
    const fs = globalThis.process.getBuiltinModule('fs');
    buf = new Uint8Array(fs.readFileSync(url));
  } else {
    const r = await fetch(url);
    if (!r.ok) throw new Error('relief.bin ' + r.status);
    buf = new Uint8Array(await r.arrayBuffer());
  }
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (url.protocol === 'file:') {
      const z = globalThis.process.getBuiltinModule('zlib').gunzipSync(buf);
      return z.buffer.slice(z.byteOffset, z.byteOffset + z.length);
    }
    return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
}
/*                                                                        */
export function loadDense() {
  return (ST.loading ||= readBin(new URL('./assets/relief.bin', import.meta.url))
    .then((ab) => {
      const q = new Int16Array(ab),
        n = NC * NC,
        L = q.length / (2 * n),
        k = RANGE / 255;
      ST.data = [];
      leanQ = q;
      for (let l = 0; l < L; l++) {
        const ch = [0, 1].map((c) => {
          const o = new Float32Array(n);
          for (let y = 0; y < NC; y++) {
            let a = 0;
            for (let x = 0; x < NC; x++) {
              const i = y * NC + x;
              a += q[(l * 2 + c) * n + i];
              o[i] = a * k;
            }
          }
          return o;
        });
        ST.data.push({ folds: ch[0], bend: ch[1], mips: {} });
      }
      return true;
    })
    .catch((e) => {
      console.warn('[fabric] no displacement data:', e?.message || e);
      return false;
    }));
}

const SIZE = [
  [0.56, 0.6],
  [0.56, 0.6],
  [0.75, 1.0],
  [0.75, 1.0],
  [1.2, 0.4],
  [0.6, 0.6],
  [0.56, 0.6],
  [0.56, 0.6],
  [0.75, 1.0],
  [0.75, 1.0],
  [1.2, 0.4],
  [1.2, 0.48],
];
export const layerOf = (role, side, who) =>
  role === 'arm'
    ? side + who * 6
    : role === 'leg'
      ? 2 + side + who * 6
      : role === 'brief'
        ? 4 + who * 6
        : role === 'torso'
          ? 11
          : 5;
/*                                                              */
function blur(src, w, h, rx, ry) {
  let a = src;
  const tmp = new Float32Array(src.length);
  if (rx >= 1)
    for (let p = 0; p < 2; p++) {
      const o = new Float32Array(src.length),
        k = 1 / (2 * rx + 1);
      for (let j = 0; j < h; j++) {
        const b = j * w;
        let acc = 0;
        for (let i = -rx; i <= rx; i++) acc += a[b + (((i % w) + w) % w)];
        for (let i = 0; i < w; i++) {
          o[b + i] = acc * k;
          let i1 = i + rx + 1;
          if (i1 >= w) i1 -= w;
          let i0 = i - rx;
          if (i0 < 0) i0 += w;
          acc += a[b + i1] - a[b + i0];
        }
      }
      a = o;
    }
  if (ry >= 1)
    for (let p = 0; p < 2; p++) {
      const o = new Float32Array(src.length),
        k = 1 / (2 * ry + 1),
        acc = tmp.subarray(0, w);
      acc.fill(0);
      const row = (j) => (j < 0 ? 0 : j >= h ? h - 1 : j) * w;
      for (let j = -ry; j <= ry; j++) {
        const b = row(j);
        for (let i = 0; i < w; i++) acc[i] += a[b + i];
      }
      for (let j = 0; j < h; j++) {
        const b = j * w,
          b1 = row(j + ry + 1),
          b0 = row(j - ry);
        for (let i = 0; i < w; i++) {
          o[b + i] = acc[i] * k;
          acc[i] += a[b1 + i] - a[b0 + i];
        }
      }
      a = o;
    }
  return a;
}
const blurM = (src, w, h, W, H, s) =>
  blur(src, w, h, Math.min(w >> 2, Math.round(s / (W / w))), Math.round(s / (H / h)));
function samp(A, x, y) {
  const fx = x * NC - 0.5,
    fy = clamp(y * NC - 0.5, 0, NC - 1.001);
  const ix = Math.floor(fx),
    iy = Math.floor(fy),
    tx = fx - ix,
    ty = fy - iy;
  const x0 = ((ix % NC) + NC) % NC,
    x1 = (x0 + 1) % NC,
    i = iy * NC;
  return (A[i + x0] * (1 - tx) + A[i + x1] * tx) * (1 - ty) + (A[i + NC + x0] * (1 - tx) + A[i + NC + x1] * tx) * ty;
}

function readCage(g, P, L) {
  const cage = { flaps: {}, tape: false, line: false, rings: false };
  if (!g) return cage;
  if (P.role === 'arm' && g.radius) {
    const a = Math.PI / 2,
      rr = g.radius(L.arm.patch, a, 1, 0)[0];
    if (rr > 0.03) cage.scale = Math.round(((rr * TAU) / P.C) * 100) / 100;
  }
  if (g.folds && (P.role === 'arm' || P.role === 'leg'))
    cage.rings = g.folds.filter((f) => !f.layer && f.s > P.b0 && f.s < P.b1).length >= 8;
  if (!g.lift) return cage;
  const lift = (v, a) => g.lift(v, a, Math.sin(a), Math.cos(a));
  const a0 = 0.7;
  for (const b of [P.b0, P.b1]) {
    if (!(b > -1 && b < 2)) continue;
    const above = lift(b - 0.012, a0) - lift(b + 0.03, a0);
    if (above > 0.0025) {
      let w = 0.012;
      while (w < 0.08 && lift(b - w, a0) - lift(b + 0.03, a0) > above * 0.4) w += 0.002;
      cage.flaps[b.toFixed(2)] = Math.round(w * 1000) / 1000;
      cage.seams = true;
    }
  }
  if (P.role === 'arm' || P.role === 'leg') {
    cage.tape = lift(P.J, Math.PI / 2) - lift(P.J, 0) > 0.0015;
    if (P.role === 'leg') {
      const o = ((P.side ? -1 : 1) * Math.PI) / 2;
      cage.line = lift(0.68, o) - lift(0.68, o + 0.5) > 0.0015;
    }
  }
  return cage;
}

/*                                                               */
export function register(model, L, P, parts, g) {
  const S = ST.cfg();
  P = { ...P, cage: readCage(g, P, L), bands: S.bands == null ? undefined : !!S.bands };
  const key = JSON.stringify([P.role, P.side, P.who, P.C, P.b0, P.b1, P.J, !!P.cage.seams, P.cage.rings]);
  let lay = ST.byKey.get(key);
  if (!lay) {
    lay = layout(L, P);
    lay.index = ST.lays.length;
    lay.tex = layerOf(P.role, P.side, P.who);
    lay.kf = (S.strength ?? 1) * (S.crease ?? 1) * (S.relief ?? 1.25);
    lay.ks = (S.strength ?? 1) * (S.seam ?? 1);
    ST.lays.push(lay);
    ST.byKey.set(key, lay);
    ST.version = (ST.version || 0) + 1;
    if (ST.tex && ST.data) fillTex(lay);
  }
  const rec = { lay, parts, claim: null, piece: P.piece };
  let M = ST.models.get(model);
  if (!M) ST.models.set(model, (M = []));
  M.push(rec);
  for (const p of parts) link(p, rec);
  return rec;
}
export const layouts = () => ST.lays;

const LINK = Symbol.for('fabric.relief');
ST.byExtra ||= new WeakMap();
const link = (p, rec) => {
  p[LINK] = rec;
  if (p.extra && typeof p.extra === 'object') ST.byExtra.set(p.extra, rec);
};
const linked = (p) =>
  p[LINK] || (p.extra && typeof p.extra === 'object' && isOurs(p) ? ST.byExtra.get(p.extra) : null) || null;
const layIndex = (u) => ((u >>> 7) & 15) | (((u >>> 19) & 31) << 4);
const isOurs = (p) => p?.user && p.user[0] >>> 24 === 0x6f && (p.user[0] & 15) >= 1 && (p.user[0] & 15) <= 4;
/*                                                                                                      */
function recOf(model, p) {
  if (!p) return null;
  if (!isOurs(p)) return null;
  const had = linked(p);
  if (had) {
    if (!had.parts.includes(p)) {
      had.parts = [...had.parts, p];
      link(p, had);
    }
    return had;
  }
  const lay = ST.lays[layIndex(p.user[0])];
  if (!lay) return null;
  let M = ST.models.get(model);
  if (!M) ST.models.set(model, (M = []));
  let rec = M.find((r) => r.lay === lay);
  if (!rec) M.push((rec = { lay, parts: [], claim: null, piece: lay.piece }));
  if (!rec.parts.includes(p)) rec.parts = [...rec.parts, p];
  link(p, rec);
  return rec;
}

const soft = (h, m) => {
  const a = Math.abs(h),
    k = m * 0.6;
  if (a <= k) return h;
  const r = k + (m - k) * Math.tanh((a - k) / (m - k));
  return h < 0 ? -r : r;
};
/*                                                                                       */
function prepare(lay) {
  if (lay.prep) return lay.prep;
  const n = NC * NC,
    [u0, v0, u1, v1] = lay.rect,
    C = u1 - u0,
    H = v1 - v0;
  const M2 = NC >> 1,
    G = lay.raster(M2, M2, STEP),
    D = ST.data?.[lay.tex];
  const folds = new Float32Array(n),
    bend = new Float32Array(n),
    end = new Float32Array(NC),
    free = new Float32Array(n);
  let wsum = 0,
    ms = 0,
    mt = 0;
  for (let q = 0; q < M2 * M2; q++) {
    ms += G.seams[q];
    mt += G.tapes[q];
  }
  ms *= 4;
  mt *= 4;
  for (let j = 0; j < NC; j++) {
    const w = (end[j] = lay.end(v0 + ((j + 0.5) / NC) * H)),
      row = (j >> 1) * M2;
    wsum += w * NC;
    for (let i = 0; i < NC; i++) {
      const q = j * NC + i,
        st = G.s[row + (i >> 1)];
      free[q] = w * (1 - st);
      if (D) {
        folds[q] = soft(D.folds[q] * free[q] * lay.kf, 0.006);
        bend[q] = soft(D.bend[q] * w * (1 - 0.7 * st) * lay.kf, 0.005);
      }
    }
  }
  const centre = (A) => {
    let m = 0;
    for (let q = 0; q < n; q++) m += A[q];
    m /= Math.max(wsum, 1);
    for (let q = 0; q < n; q++) A[q] -= m * end[(q / NC) | 0];
  };
  centre(folds);
  centre(bend);
  const k = lay.ks / Math.max(wsum, 1);
  return (lay.prep = { folds, bend, free, G, end, seams: ms * k, tapes: mt * k, mips: {} });
}
function mip(lay, ch, edge) {
  const P = prepare(lay);
  const lvl = !edge || edge <= 0.0032 ? 0 : edge <= 0.005 ? 1 : edge <= 0.0075 ? 2 : edge <= 0.012 ? 3 : 4;
  if (!lvl) return P[ch];
  const key = ch + lvl;
  if (!P.mips[key]) {
    const s = [0, 0.0012, 0.0025, 0.0045, 0.008][lvl],
      r = lay.rect;
    P.mips[key] = blurM(P[ch], NC, NC, r[2] - r[0], r[3] - r[1], s);
  }
  return P.mips[key];
}
function field(lay, edge) {
  const M = prepare(lay),
    [u0, v0, u1, v1] = lay.rect,
    C = u1 - u0,
    H = v1 - v0;
  const e = Math.max(STEP, edge || 0);
  let A = mip(lay, 'folds', edge),
    B = mip(lay, 'bend', edge);
  const o = { seams: 0, tapes: 0, s: 0 },
    r = { folds: 0, seams: 0, tapes: 0, bend: 0 };
  return (u, v) => {
    if (!A.length) {
      A = mip(lay, 'folds', edge);
      B = mip(lay, 'bend', edge);
    }
    u -= C * Math.floor(u / C);
    const x = u / C,
      y = (v - v0) / H,
      w = lay.end(v);
    lay.eval(u, v, e, o);
    r.folds = samp(A, x, y);
    r.bend = samp(B, x, y);
    r.seams = o.seams * lay.ks - M.seams * w;
    r.tapes = o.tapes * lay.ks - M.tapes * w;
    return r;
  };
}
const lim = (h) => (h > LIMIT ? LIMIT : h < -LIMIT ? -LIMIT : h);
function grid(lay, texel = 0.002) {
  const [u0, v0, u1, v1] = lay.rect;
  return [Math.max(8, Math.round((u1 - u0) / texel)), Math.max(8, Math.round((v1 - v0) / texel))];
}
function cavityOf(T, w, h, W, H) {
  const near = blurM(T, w, h, W, H, 0.005),
    far = blurM(T, w, h, W, H, 0.014),
    o = new Float32Array(T.length);
  for (let k = 0; k < T.length; k++)
    o[k] = clamp((0.65 * (near[k] - T[k])) / 0.0014 + (0.35 * (far[k] - T[k])) / 0.0025);
  return o;
}
function bake(lay, w, h, edge) {
  const key = `${w}x${h}:${edge || 0}`;
  lay.grids ||= new Map();
  if (lay.grids.has(key)) return lay.grids.get(key);
  const M = prepare(lay),
    [u0, v0, u1, v1] = lay.rect,
    C = u1 - u0,
    H = v1 - v0,
    n = w * h;
  const R = lay.raster(w, h, Math.max(STEP, edge || 0)),
    A = mip(lay, 'folds', edge),
    B = mip(lay, 'bend', edge);
  const G = { folds: new Float32Array(n), seams: R.seams, tapes: R.tapes, bend: new Float32Array(n) };
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) / h,
      e = lay.end(v0 + y * H);
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = (i + 0.5) / w;
      G.folds[k] = samp(A, x, y);
      G.bend[k] = samp(B, x, y);
      G.seams[k] = G.seams[k] * lay.ks - M.seams * e;
      G.tapes[k] = G.tapes[k] * lay.ks - M.tapes * e;
    }
  }
  Object.defineProperty(G, 'cavity', {
    get() {
      if (!G._c) {
        const T = new Float32Array(n);
        for (let k = 0; k < n; k++) T[k] = lim(G.folds[k] + G.seams[k] + G.tapes[k]);
        G._c = cavityOf(T, w, h, C, H);
      }
      return G._c;
    },
  });
  if (lay.grids.size > 3) lay.grids.delete(lay.grids.keys().next().value);
  lay.grids.set(key, G);
  return G;
}

export const CSLOPE = 1.5;
const SLOTS = 16;
function putTex(l, A, cav, free, W, H, wy) {
  const o = ST.tex,
    n = NC * NC,
    dx = W / NC,
    dy = H / NC,
    q = (v) => Math.round(clamp(v) * 255);
  for (let y = 0; y < NC; y++) {
    const ym = wy ? (y + NC - 1) % NC : Math.max(y - 1, 0),
      yp = wy ? (y + 1) % NC : Math.min(y + 1, NC - 1),
      sy = (wy ? 2 : yp - ym) * dy;
    for (let x = 0; x < NC; x++) {
      const k = y * NC + x,
        xm = (x + NC - 1) % NC,
        xp = (x + 1) % NC;
      const gx = (A[y * NC + xp] - A[y * NC + xm]) / (2 * dx),
        gy = (A[yp * NC + x] - A[ym * NC + x]) / sy;
      const i = (l * n + k) * 4;
      o[i] = q(0.5 + (0.5 * gx) / CSLOPE);
      o[i + 1] = q(0.5 + (0.5 * gy) / CSLOPE);
      o[i + 2] = q(0.5 + (0.5 * cav[k]) / 0.008);
      o[i + 3] = q(free ? free[k] : 1);
    }
  }
}

export const FORM_AT = SLOTS,
  FORM_SLOPE = 2,
  FORM_RANGE = 0.016;
ST.forms ||= [];
function fillForm(i) {
  const F = ST.forms[i],
    n = NC * NC * 4;
  if (!F || !ST.tex || ST.tex.length < (FORM_AT + i + 1) * n) return;
  ST.tex.set(F.data, (FORM_AT + i) * n);
}
/* 
                                                                                                    
                                                                                                                                                
 */
export function formMap(key, data, o = {}) {
  const spec = globalThis.__texkitReg?.sets?.get?.('fabric')?.maps?.get?.('coarse');
  if (!ST.tex && leanTail) leanFill();
  if (!ST.tex || !spec || data?.length !== NC * NC * 4) return -1;
  let i = ST.forms.findIndex((f) => f.key === key);
  if (i < 0) {
    if (globalThis.__texkitReg.sealed || ST.forms.length >= 12) return -1;
    i = ST.forms.length;
    const n = NC * NC * 4,
      t = new Uint8Array((FORM_AT + i + 1) * n);
    t.set(ST.tex);
    globalThis.__mf?.(ST.tex);
    ST.tex = t;
    spec.data = t;
    spec.layers = FORM_AT + i + 1;
  }
  ST.forms[i] = { key, data };
  if (o.shade) ST.formShade = o.shade;
  ST.version = (ST.version || 0) + 1;
  fillForm(i);
  return i;
}
function fillTex(lay) {
  if (lay.index + 1 >= SLOTS) {
    console.warn('[fabric] too many layouts; shading of', lay.piece, 'is approximate');
    return;
  }
  if (lay.prep && !lay.prep.free.length) lay.prep = null;
  const P = prepare(lay),
    r = lay.rect,
    W = r[2] - r[0],
    H = r[3] - r[1];
  const M2 = NC >> 1,
    T = new Float32Array(NC * NC),
    G = P.G;
  for (let y = 0; y < NC; y++) {
    const fy = clamp((y + 0.5) / 2 - 0.5, 0, M2 - 1.001),
      y0 = fy | 0,
      ty = fy - y0,
      r0 = y0 * M2,
      r1 = r0 + M2,
      off = (P.seams + P.tapes) * P.end[y];
    for (let x = 0; x < NC; x++) {
      const fx = (x + 0.5) / 2 - 0.5 + M2,
        x0 = fx | 0,
        tx = fx - x0,
        a = x0 % M2,
        b = (x0 + 1) % M2;
      const s =
        (G.seams[r0 + a] + G.tapes[r0 + a]) * (1 - tx) * (1 - ty) +
        (G.seams[r0 + b] + G.tapes[r0 + b]) * tx * (1 - ty) +
        (G.seams[r1 + a] + G.tapes[r1 + a]) * (1 - tx) * ty +
        (G.seams[r1 + b] + G.tapes[r1 + b]) * tx * ty;
      T[y * NC + x] = P.folds[y * NC + x] + s * lay.ks - off;
    }
  }
  putTex(lay.index + 1, P.folds, T, P.free, W, H, false);
  globalThis.__mf?.(T, P.free, P.end, G.seams, G.tapes, G.s);
}
/*                                                                                                                 */
export function coarseTexture() {
  if (!ST.tex && leanTail) leanFill();
  if (!ST.tex) {
    ST.tex = new Uint8Array(SLOTS * NC * NC * 4);
    for (let i = 0; i < ST.tex.length; i += 4) {
      ST.tex[i] = ST.tex[i + 1] = ST.tex[i + 2] = 128;
      ST.tex[i + 3] = 255;
    }
    const S = ST.cfg(),
      k = (S.strength ?? 1) * (S.crease ?? 1) * (S.relief ?? 1.25);
    const T = ST.data[5].folds.map((v) => v * k);
    putTex(0, T, T, null, 0.6, 0.6, true);
    globalThis.__mf?.(T);
    for (const l of ST.lays) fillTex(l);
  }
  return {
    data: ST.tex,
    width: NC,
    height: NC,
    layers: ST.tex.length / (NC * NC * 4),
    format: 'rgba8',
    wrap: 'repeat',
    fallback: [0.5, 0.5, 0.5, 1],
  };
}

const weight = (l, k) => (l && typeof l === 'object' && !Array.isArray(l) && typeof l[k] === 'number' ? l[k] : 1);
const names = (l) => {
  const a =
    l == null ? STATIC : Array.isArray(l) ? l : typeof l === 'string' ? [l] : Object.keys(l).filter((k) => l[k]);
  return a;
};
export function denseOff() {
  const G = globalThis.__cfg || {},
    lod = G.lod;
  return (
    G.dense === false ||
    G.outside?.dense === false ||
    lod === false ||
    lod === 0 ||
    lod === 'off' ||
    lod?.dense === false ||
    lod?.on === false ||
    lod?.off === true ||
    lod?.enabled === false ||
    lod?.force === 'base' ||
    lod?.teams?.owner === false
  );
}

export const HANDOFF = { always: 0, level: 1, fade: 2, edges: 3 };
export const EDGE_MARK = 4;
export function userOf(p) {
  const rec = linked(p);
  if (!rec) return p.user;
  rec.read = true;
  const c = rec.claim;
  let b = 0;
  if (c && c.normals !== 'base' && !denseOff()) {
    if (c.layers.includes('folds')) b |= 1 << 11;
    if (c.layers.includes('seams')) b |= 1 << 12;
    if (c.layers.includes('tapes')) b |= 1 << 13;
    b |= Math.round(clamp(c.keep) * 7) << 14;
    b |= (HANDOFF[c.handoff] ?? 0) << 17;
  }
  return [((p.user[0] & ~(0xff << 11)) | b) >>> 0, p.user[1]];
}
const encode = (rec, p) => {
  const r = rec.read;
  p.user = userOf(p);
  rec.read = r;
};
export const layoutBits = (i) => ((i & 15) << 7) | (((i >> 4) & 31) << 19);
function api(rec) {
  const lay = rec.lay,
    cache = new Map();
  const fnFor = (edge) => {
    const k = edge ? Math.round(edge * 2000) : 0;
    let f = cache.get(k);
    if (!f) cache.set(k, (f = field(lay, k / 2000)));
    return f;
  };
  let cav = null;
  const R = {
    piece: rec.piece,
    role: lay.role,
    circ: lay.C,
    rect: [...lay.rect],
    wrap: true,
    wrapU: true,
    wrapV: false,
    layers: [...LAYERS, 'cavity'],
    limit: LIMIT,
    parts: rec.parts,
    patches: lay.patches.map((p) => ({ ...p, rect: [...p.rect] })),
    get features() {
      return (lay.features ||= features(lay));
    },
    /*                                                                        */
    height(u, v, edge, layers) {
      const L = layers ? names(layers) : STATIC,
        r = fnFor(edge)(u, v);
      let h = 0;
      for (const l of L) if (l !== 'cavity') h += (r[l] || 0) * (layers ? weight(layers, l) : 1);
      return lim(h);
    },
    layer(name, u, v, edge) {
      if (name === 'cavity') {
        cav ||= (() => {
          const [w, h] = grid(lay, 0.003);
          return { w, h, d: bake(lay, w, h, 0).cavity };
        })();
        const [u0, v0, u1, v1] = lay.rect,
          x = Math.floor(((((u / lay.C) % 1) + 1) % 1) * cav.w),
          y = clamp(Math.floor(((v - v0) / (v1 - v0)) * cav.h), 0, cav.h - 1);
        return cav.d[y * cav.w + x];
      }
      return fnFor(edge)(u, v)[name] || 0;
    },
    /*                                                   */
    sample(u, v, edge) {
      return { ...fnFor(edge)(u, v) };
    },
    /*                                                      */
    map({ texel = 0.002, layers, edge, width, height } = {}) {
      let [w, h] = grid(lay, texel);
      if (width) w = width;
      if (height) h = height;
      const G = bake(lay, w, h, edge),
        L = names(layers),
        d = new Float32Array(w * h);
      if (L.length === 1 && L[0] === 'cavity') d.set(G.cavity);
      else {
        for (const l of L)
          if (G[l] && l !== 'cavity') {
            const A = G[l],
              s = weight(layers, l);
            for (let k = 0; k < d.length; k++) d[k] += A[k] * s;
          }
        for (let k = 0; k < d.length; k++) d[k] = lim(d[k]);
      }
      return { width: w, height: h, data: d, scale: 1, bias: 0, rect: [...lay.rect], wrap: true, wrapU: true };
    },
    /* 
                                                                          
                                                                                                                   
     */
    claim(o = {}) {
      if (rec.read && !ST.late) {
        ST.late = true;
        console.warn('[fabric] claim after materials were prepared has no effect:', rec.piece);
      }
      if (o === false || o === null || o.on === false) {
        rec.claim = null;
      } else {
        let ho = o.handoff ?? (o.on ? 'always' : 'fade');
        if (Array.isArray(ho)) {
          ST.fade = ho;
          ho = 'fade';
          ST.version++;
        }
        rec.claim = {
          layers: names(o.layers),
          normals: o.normals || 'dense',
          keep: o.keep ?? 0,
          handoff: ho,
          on: !!o.on,
        };
        ST.claims++;
      }
      for (const p of rec.parts) encode(rec, p);
      return R;
    },
    release() {
      return R.claim(false);
    },
    /*                                                                                              */
    mark(edges) {
      for (let i = 0; i < edges.length; i++) if (edges[i] < EDGE_MARK - 0.5) edges[i] += EDGE_MARK;
      return edges;
    },
    /*                                                                               */
    source({ edge = 0.004, layers, texel, drive, claim = true, ...rest } = {}) {
      const L = names(layers),
        base = L.filter((l) => l !== 'bend');
      const displace = { edge, map: R.map({ texel: texel || Math.max(0.0015, edge / 2), layers: base, edge }) };
      if (drive && (lay.role === 'arm' || lay.role === 'leg'))
        displace.layers = [
          { map: R.map({ texel: texel || Math.max(0.0015, edge / 2), layers: ['bend'], edge }), drive },
        ];
      if (claim) R.claim({ layers: base, normals: 'dense', ...(typeof claim === 'object' ? claim : {}) });
      return { displace, reach: LIMIT, team: 'owner', ...rest };
    },
  };
  return R;
}
/*                                                                                                 */
const modelOf = (m) => (!m || m.mesh ? m : m.gear?.model || m.movers?.[0]?.model || m.model || m);
export function relief(model, part) {
  model = modelOf(model);
  if (!model?.parts) return null;
  let p = part;
  if (typeof part === 'string')
    p = model.parts.find((q) => {
      const r = recOf(model, q);
      return r && (r.piece === part || q.name === part);
    });
  else if (typeof part === 'number') p = model.parts[part];
  const rec = recOf(model, p);
  if (!rec) return null;
  for (const q of model.parts) if (linked(q) === rec) recOf(model, q);
  return (rec.api ||= api(rec));
}
export function pieces(model) {
  model = modelOf(model);
  return [...new Set((model?.parts || []).map((p) => recOf(model, p)?.piece).filter(Boolean))];
}
/*                                                                             */
export function attachDense(model, o = {}) {
  model = modelOf(model);
  let n = 0;
  for (const p of model?.parts || []) {
    const rec = recOf(model, p);
    if (!rec || p.dense) continue;
    if (o.only && !o.only.some((k) => rec.piece.startsWith(k))) continue;
    const { only, ...rest } = o;
    p.dense = relief(model, p).source(rest);
    n++;
  }
  return n;
}
export const dense = {
  version: 3,
  loadDense,
  relief,
  pieces,
  attachDense,
  formMap,
  form: { size: NC, slope: FORM_SLOPE, range: FORM_RANGE, mark: 200 },
  off: denseOff,
  layers: LAYERS,
  limit: LIMIT,
  EDGE_MARK,
};
export function configure(fn) {
  ST.cfg = fn;
}
export const state = ST;
/*leanmem*/
var leanQ = null;
(globalThis.__leanMem ||= []).push([
  'folds',
  () => {
    const q = leanQ;
    if (!q || !ST.data) return 0;
    const n = NC * NC,
      k = RANGE / 255;
    let b = -q.byteLength;
    ST.data.forEach((D, l) =>
      ['folds', 'bend'].forEach((key, c) => {
        if (!D[key]) return;
        b += D[key].byteLength;
        let o = null;
        Object.defineProperty(D, key, {
          configurable: true,
          enumerable: true,
          set: (v) => {
            o = v;
          },
          get: () => {
            if (o) return o;
            o = new Float32Array(n);
            for (let y = 0; y < NC; y++) {
              let a = 0;
              for (let x = 0; x < NC; x++) {
                const i = y * NC + x;
                a += q[(l * 2 + c) * n + i];
                o[i] = a * k;
              }
            }
            return o;
          },
        });
      }),
    );
    return b;
  },
]);
/*leanmem*/
var leanTail = null;
function leanFill() {
  if (ST.tex) return ST.tex;
  const tail = leanTail,
    n = NC * NC * 4,
    had = ST.lays.map((l) => l.prep);
  leanTail = null;
  const head = coarseTexture().data;
  ST.lays.forEach((l, i) => {
    if (!had[i]) l.prep = null;
  });
  const t = new Uint8Array(head.length + tail.length);
  t.set(head);
  t.set(tail, head.length);
  return (ST.tex = t);
}
(globalThis.__leanTex ||= []).push([
  'fabric',
  'coarse',
  (d) => {
    if (d !== ST.tex || !ST.data?.[5] || d.length < SLOTS * NC * NC * 4) return null;
    leanTail = d.slice(SLOTS * NC * NC * 4);
    ST.tex = null;
    return leanFill;
  },
]);
