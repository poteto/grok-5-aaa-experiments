//
//
//
//
//
//
import * as __adapt from '../../core/eng/adapt.js';
import { coverReader } from '../terrain/dress/cover.js';
import { treeSeat, hasSeams } from './seams.js';

export const STABLE = {
  on: 1,
  //
  //
  //
  live: [],
  keep: [],
  ground: [0.75, 1.5, 3], //
  cover: 0.35, //
  margin: 6, //
  trim: 1, //
  shelf: 1, //
  fields: 1, //
  plants: 1, //
};
const ASSET = 'forest-stable.bin';
export const LEVELS = [
  [320, 4],
  [1024, 16],
  [4608, 48],
];
export const LISTS = ['coverTrees', 'stumps', 'burntLogs', 'ledges', 'canopyUnder'];
export const FIELDS = [
  ['canopyAt', 2],
  ['litterAt', 4],
  ['burnAt', 4],
  ['moistAt', 8],
  ['avalancheAt', 8],
  ['gladeAt', 8],
  ['clearedAt', 4],
];
export const FHALF = 512;
const NONE = -32768,
  ID0 = 1000000;

let S = null; //

//
const F64 = new Float64Array(1),
  U32 = new Uint32Array(F64.buffer);
let H1 = 0,
  H2 = 0;
const mixH = (v) => {
  H1 = Math.imul(H1 ^ v, 0x01000193) | 0;
  H2 = (Math.imul(H2 + v, 0x85ebca6b) ^ (H2 >>> 13)) | 0;
};
const numH = (v) => {
  F64[0] = v;
  mixH(U32[0] | 0);
  mixH(U32[1] | 0);
};
const strH = (s) => {
  mixH(s.length);
  for (let i = 0; i < s.length; i++) mixH(s.charCodeAt(i));
};
function valH(v) {
  const t = typeof v;
  if (t === 'number') numH(v);
  else if (t === 'string') strH(v);
  else if (t === 'boolean') mixH(v ? 11 : 12);
  else if (v === undefined) mixH(13);
  else if (v === null) mixH(14);
  else if (Array.isArray(v)) {
    mixH(v.length + 100);
    for (let i = 0; i < v.length; i++) valH(v[i]);
  } else mixH(15);
}
export function hashList(L) {
  H1 = 0x811c9dc5 | 0;
  H2 = 0x9747b28c | 0;
  mixH(L.length);
  for (const o of L) {
    let n = 0;
    for (const k in o) {
      n += k.length * 31 + k.charCodeAt(0);
      valH(o[k]);
    }
    mixH(n);
  }
  return (H1 >>> 0).toString(36) + '.' + (H2 >>> 0).toString(36);
}
export function hashF32(A, n = A.length) {
  H1 = 0x811c9dc5 | 0;
  H2 = 0x9747b28c | 0;
  const u = new Uint32Array(A.buffer, A.byteOffset, n);
  mixH(n);
  for (let i = 0; i < n; i++) mixH(u[i] | 0);
  return (H1 >>> 0).toString(36) + '.' + (H2 >>> 0).toString(36);
}
const hashStr = (s) => {
  H1 = 0x811c9dc5 | 0;
  H2 = 0x9747b28c | 0;
  strH(s);
  return (H1 >>> 0).toString(36) + '.' + (H2 >>> 0).toString(36);
};

//
function unshuf(b, w, n) {
  const o = new Uint8Array(w * n);
  for (let k = 0; k < w; k++) {
    const s = k * n;
    for (let i = 0; i < n; i++) o[i * w + k] = b[s + i];
  }
  return o.buffer;
}
const dec1 = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? ('u' in v ? undefined : Number(v.n)) : v);
function column(D, c, n) {
  const m = c[0];
  if (m === 'c') return new Array(n).fill(dec1(c[1]));
  const b = D[c[1]];
  if (m === 'd') {
    const dict = c[2].map(dec1),
      o = new Array(n);
    for (let i = 0; i < n; i++) o[i] = dict[b[i]];
    return o;
  }
  if (m === 'f') return new Float32Array(unshuf(b, 4, n));
  if (m === 'g') return new Float64Array(unshuf(b, 8, n));
  const q = new Int32Array(unshuf(b, 4, n)),
    o = new Float64Array(n),
    s = c[2] || 1;
  let a = 0;
  for (let i = 0; i < n; i++) {
    a += q[i];
    o[i] = a / s;
  }
  return o;
}
function table(D, T) {
  const n = T.n,
    shapes = T.shapes,
    sh = D[T.sh],
    cols = {};
  for (const k in T.cols) {
    const c = T.cols[k],
      len = c.n;
    if (c.a) {
      const parts = c.a.map((p) => column(D, p, len)),
        o = new Array(len);
      for (let i = 0; i < len; i++) {
        const v = new Array(c.w);
        for (let j = 0; j < c.w; j++) v[j] = parts[Math.min(j, parts.length - 1)][i];
        o[i] = v;
      }
      cols[k] = o;
    } else cols[k] = column(D, c.c, len);
  }
  const at = {};
  for (const k in cols) at[k] = 0;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const keys = shapes[sh[i]],
      o = {};
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j];
      o[k] = cols[k][at[k]++];
    }
    out[i] = o;
  }
  return out;
}
function forest(D, M) {
  const far = D[M.far],
    A = table(D, M.a),
    B = table(D, M.b),
    out = new Array(M.n);
  let a = 0,
    b = 0;
  for (let i = 0; i < M.n; i++) out[i] = far[i] ? B[b++] : A[a++];
  return out;
}
const clone = (t) => {
  const o = { ...t };
  for (const k in o) if (Array.isArray(o[k])) o[k] = o[k].slice();
  return o;
};
function delta(D, M, base) {
  const idx = column(D, M.idx, M.n),
    fresh = forest(D, M.fresh),
    out = new Array(M.n);
  let f = 0;
  for (let i = 0; i < M.n; i++) out[i] = idx[i] < 0 ? fresh[f++] : clone(base[idx[i]]);
  return out;
}
const ints = (D, c, n) => Int32Array.from(column(D, c, n));

//
export function grain(k, far) {
  if (k === 'x' || k === 'z') return far ? 64 : -1;
  if (k === 'y') return far ? 64 : 0;
  if (k === 'height' || k === 'h0' || k === 'radius') return far ? 64 : k === 'height' ? -1 : 0;
  return far ? 512 : 0;
}
export const rounded = (v, g) => (g > 0 ? Math.round(v * g) / g : g < 0 ? v : Math.fround(v));

//
function world(ctx, E, api) {
  const T = ctx.terrain,
    Q = api.valley,
    G = T.baseHeightAt || T.heightAt;
  let C = null;
  try {
    if (T.grids?.every((g) => g.vcover)) C = coverReader(T.grids, true);
  } catch {}
  const foot = ctx.works?.footprintAt,
    seat = hasSeams(ctx);
  const W = {
    T,
    Q,
    G,
    rock: (x, z) => {
      let r = T.rockTopAt ? T.rockTopAt(x, z) : null;
      if (r == null && T.shelfRock?.topAt) r = T.shelfRock.topAt(x, z);
      if (r == null && T.farTopAt) r = T.farTopAt(x, z);
      return r != null && Number.isFinite(r) ? r : null;
    },
    claim: (x, z) => Math.max(T.rockClaim ? T.rockClaim(x, z) || 0 : 0, T.farClaim ? T.farClaim(x, z) || 0 : 0),
    occ: (x, z) =>
      (typeof foot === 'function' && (foot(x, z) || 0) > 0.2) || (E?.occupied ? !!E.occupied(x, z) : false),
    block: (x, y, z, h) => !!Q?.blocked?.(x, y, z, h),
    cov: (x, z, o) => {
      if (C) {
        const c = C.at(x, z);
        o[0] = c.w > 0.3 ? c.forest : T.forestAt?.(x, z) || 0;
        o[1] = c.w > 0.3 ? c.rock : T.rockAt?.(x, z) || 0;
      } else {
        o[0] = T.forestAt?.(x, z) || 0;
        o[1] = T.rockAt?.(x, z) || 0;
      }
      return o;
    },
    ceil: (x, y, z) => {
      let r = 60;
      if (Q?.ceilingAt) r = Math.min(r, Q.ceilingAt(x, z) - y);
      if (E?.hardRoom) r = Math.min(r, E.hardRoom(x, y, z));
      return Math.max(0, r);
    },
    //
    seat: (x, y, z, h) => {
      if (!seat) return 0;
      const r = treeSeat(ctx, { x, y, z, height: h });
      return r == null ? null : r - y;
    },
  };
  return W;
}
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
const q16 = (v) => Math.max(-32000, Math.min(32000, Math.round(v * 50)));
export const CH = ['g', 'dh', 'rk', 'cl', 'fl', 'cf', 'cr', 'ce'];
export function cells() {
  let n = 0;
  for (const [h, c] of LEVELS) n += ((2 * h) / c) ** 2;
  return n;
}
function sample(W) {
  const N = cells(),
    P = {
      g: new Int32Array(N),
      dh: new Int32Array(N),
      rk: new Int32Array(N),
      cl: new Int32Array(N),
      fl: new Int32Array(N),
      cf: new Int32Array(N),
      cr: new Int32Array(N),
      ce: new Int32Array(N),
    };
  const o = [0, 0];
  let k = 0,
    inner = 0;
  for (const [half, c] of LEVELS) {
    const n = (2 * half) / c;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, k++) {
        const x = -half + (i + 0.5) * c,
          z = -half + (j + 0.5) * c;
        if (Math.max(Math.abs(x), Math.abs(z)) < inner - c) {
          P.rk[k] = NONE;
          continue;
        }
        const g = W.G(x, z),
          h = W.T.heightAt(x, z),
          r = W.rock(x, z);
        P.g[k] = Math.round(g * 50);
        P.dh[k] = q16(h - g);
        P.rk[k] = r == null ? NONE : q16(r - g);
        P.cl[k] = q8(W.claim(x, z));
        P.fl[k] =
          (W.T.waterAt?.(x, z) ? 1 : 0) |
          (W.occ(x, z) ? 2 : 0) |
          (W.block(x, g, z, 12) ? 4 : 0) |
          (W.T.alpsDrop?.({ x, y: g, z, height: 12 }) ? 8 : 0);
        W.cov(x, z, o);
        P.cf[k] = q8(o[0]);
        P.cr[k] = q8(o[1]);
        P.ce[k] = Math.round(W.ceil(x, g, z) * 4);
      }
    inner = half;
  }
  return P;
}
//
export function probe(W, t) {
  const g = W.G(t.x, t.z),
    h = t.height || 10;
  const b = Math.max(Math.abs(t.x), Math.abs(t.z)) < 1100 && W.block(t.x, g, t.z, h) ? 1 : 0;
  const s = t.hero || t.wall ? 0 : W.seat(t.x, g, t.z, h);
  return [b | (s == null ? 2 : 0), s || 0];
}

//
const inR = (r, x, z) =>
  typeof r === 'function' ? !!r(x, z) : Array.isArray(r) && x >= r[0] && z >= r[1] && x <= r[2] && z <= r[3];
const list = (r) => (!r ? [] : typeof r === 'function' || typeof r[0] === 'number' ? [r] : [...r]);
const regions = (ctx, a, b) => [...list(STABLE[a]), ...list(ctx[b]), ...list(ctx.terrain?.[b])].filter(Boolean);
const anyR = (L, x, z) => {
  for (const r of L) if (inR(r, x, z)) return true;
  return false;
};

function dilate(M, n, r) {
  if (r <= 0) return M;
  const A = new Uint8Array(n * n),
    B = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (M[j * n + i]) for (let d = Math.max(0, i - r); d <= Math.min(n - 1, i + r); d++) A[j * n + d] = 1;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (A[j * n + i]) for (let d = Math.max(0, j - r); d <= Math.min(n - 1, j + r); d++) B[d * n + i] = 1;
  return B;
}
const seatable = (P, k) => (P.rk[k] === NONE ? 1 - P.cl[k] / 255 : Math.abs(P.rk[k]) > 300 ? 0 : 1 - P.cl[k] / 255);

function compare(A, B, live, keep) {
  const L = [],
    why = { ground: 0, water: 0, works: 0, blocked: 0, cover: 0, alps: 0, rock: 0, freed: 0, declared: 0 };
  let k0 = 0,
    inner = 0,
    area = 0,
    moved = false,
    rockAny = false,
    ceilAny = false;
  const ctol = STABLE.cover * 255;
  LEVELS.forEach(([half, c], li) => {
    const n = (2 * half) / c,
      M = new Uint8Array(n * n),
      R = new Uint8Array(n * n),
      Fr = new Uint8Array(n * n),
      D = new Float32Array(n * n),
      tol = STABLE.ground[li] * 50;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const q = j * n + i,
          k = k0 + q,
          x = -half + (i + 0.5) * c,
          z = -half + (j + 0.5) * c;
        if (Math.max(Math.abs(x), Math.abs(z)) < inner - c) continue;
        const dg = B.g[k] - A.g[k],
          dh = B.g[k] + B.dh[k] - (A.g[k] + A.dh[k]),
          f = A.fl[k] ^ B.fl[k];
        D[q] = Math.abs(dg) > 1 ? dg / 50 : 0;
        if (D[q]) moved = true;
        let m = 0;
        if (Math.abs(dg) > tol || Math.abs(dh) > tol * 2) {
          m = 1;
          why.ground++;
        } else if (f & 1) {
          m = 1;
          why.water++;
        } else if (f & 2) {
          m = 1;
          why.works++;
        } else if (f & 4) {
          m = 1;
          why.blocked++;
        } else if (f & 8) {
          m = 1;
          why.alps++;
        } else if (Math.abs(A.cf[k] - B.cf[k]) > ctol || Math.abs(A.cr[k] - B.cr[k]) > ctol) {
          m = 1;
          why.cover++;
        }
        M[q] = m;
        const ra = A.rk[k] !== NONE,
          rb = B.rk[k] !== NONE;
        if (ra !== rb || (ra && Math.abs(A.rk[k] - B.rk[k]) > 10) || Math.abs(A.cl[k] - B.cl[k]) > 40) {
          R[q] = 1;
          why.rock++;
          rockAny = true;
          if (seatable(B, k) - seatable(A, k) > 0.5) {
            Fr[q] = 1;
            why.freed++;
          }
        }
        if (A.ce[k] - B.ce[k] > 12) ceilAny = true;
      }
    const r = li === 0 ? Math.round(STABLE.margin / c) : li === 1 && STABLE.margin > 0 ? 1 : 0;
    const G = dilate(M, n, r),
      V = dilate(R, n, 1);
    if (live.length || keep.length)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = -half + (i + 0.5) * c,
            z = -half + (j + 0.5) * c,
            q = j * n + i;
          if (anyR(live, x, z)) {
            G[q] = 1;
            why.declared++;
          }
          if (anyR(keep, x, z)) {
            G[q] = 0;
            V[q] = 0;
            Fr[q] = 0;
          }
        }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        if (G[j * n + i] && Math.max(Math.abs(-half + (i + 0.5) * c), Math.abs(-half + (j + 0.5) * c)) >= inner)
          area += c * c;
    L.push({ half, c, n, k0, G, V, Fr, D, R });
    k0 += n * n;
    inner = half;
  });
  const find = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    for (const l of L) if (m < l.half) return l;
    return null;
  };
  const at = (l, x, z) =>
    Math.min(l.n - 1, ((z + l.half) / l.c) | 0) * l.n + Math.min(l.n - 1, ((x + l.half) / l.c) | 0);
  const test = (key) => (x, z) => {
    const l = find(x, z);
    return l ? l[key][at(l, x, z)] === 1 : false;
  };
  const grown = test('G');
  return {
    L,
    why,
    area,
    moved,
    rockAny,
    ceilAny,
    live:
      live.length || keep.length ? (x, z) => (find(x, z) ? grown(x, z) : anyR(live, x, z) && !anyR(keep, x, z)) : grown,
    rock: test('V'),
    freed: test('Fr'),
    shift(x, z) {
      if (!moved) return 0;
      const l = find(x, z);
      if (!l) return 0;
      const fx = Math.max(0, Math.min(l.n - 1.001, (x + l.half) / l.c - 0.5)),
        fz = Math.max(0, Math.min(l.n - 1.001, (z + l.half) / l.c - 0.5)),
        i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        q = j * l.n + i,
        d = l.D;
      return (d[q] * (1 - u) + d[q + 1] * u) * (1 - v) + (d[q + l.n] * (1 - u) + d[q + l.n + 1] * u) * v;
    },
    drop(x, z) {
      const l = find(x, z);
      if (!l) return null;
      const k = l.k0 + at(l, x, z);
      return A.ce[k] - B.ce[k] > 12 ? [A.ce[k] / 4, B.ce[k] / 4] : null;
    },
  };
}

//
const ckey = (x, z, c = 4) => (Math.floor(x / c) + 8192) * 16384 + Math.floor(z / c) + 8192;
function guards(D, M) {
  const bits = D[M.bits] || new Uint8Array(M.n),
    off = new Float32Array(M.n);
  if (M.oi) {
    const I = column(D, M.oi, M.on),
      V = column(D, M.ov, M.on);
    for (let i = 0; i < M.on; i++) off[I[i]] = V[i];
  }
  return { bits, off };
}

//
function merge(st, stored, G, live, extra) {
  const { W, Z } = st,
    isLive = extra && extra.size ? (x, z) => Z.live(x, z) || extra.has(ckey(x, z, 16)) : Z.live;
  const rep = { kept: 0, grown: 0, dropped: 0, reseated: 0, trimmed: 0, filled: 0 };
  const walls = new Map();
  for (const t of live) if (t.wall) walls.set(ckey(t.x, t.z, 0.5), t);
  const out = new Array(stored.length),
    holes = [[], []],
    near = new Map();
  const fill = Z.why.freed > 0;
  for (let i = 0; i < stored.length; i++) {
    const t = stored[i],
      x = t.x,
      z = t.z;
    let ok = !isLive(x, z);
    if (ok && t.wall) {
      const w = walls.get(ckey(x, z, 0.5));
      if (w) walls.delete(ckey(x, z, 0.5));
      else if (!st.bake) ok = false;
    }
    if (ok) {
      const dy = Z.shift(x, z);
      if (Math.abs(dy) > 0.03) t.y += dy;
      if (!t.hero && !t.wall) {
        const b = G.bits[i];
        if (!(b & 1) && Math.max(Math.abs(x), Math.abs(z)) < 1100 && W.block(x, W.G(x, z), z, t.height || 10)) {
          ok = false;
          rep.dropped++;
        } else if (!(b & 2) && (Z.rock(x, z) || G.off[i] !== 0 || (Z.rockAny && !t.skip))) {
          const s = W.seat(x, W.G(x, z), z, t.height || 10);
          if (s == null) {
            ok = false;
            rep.dropped++;
          } else if (Math.abs(s - G.off[i]) > 0.05) {
            t.y += s - G.off[i];
            rep.reseated++;
          }
        }
        if (ok && STABLE.trim && Z.ceilAny && t.height > 4) {
          const d = Z.drop(x, z);
          if (d && t.height > d[1] + 3 && t.height <= d[0] + 3) {
            const g = W.G(x, z),
              r = W.ceil(x, g, z) - (t.y - g);
            if (r < t.height * 0.85) {
              if (r < Math.max(3, t.height * 0.4)) {
                ok = false;
                rep.dropped++;
              } else {
                const k = r / t.height;
                t.height = r;
                if (t.radius) t.radius *= k ** 0.72;
                if (t.h0) t.h0 *= k;
                rep.trimmed++;
              }
            }
          }
        }
      }
    }
    if (ok) {
      out[i] = t;
      rep.kept++;
      if (fill && Z.rock(x, z)) near.set(ckey(x, z), 1);
    } else holes[t.skip ? 1 : 0].push(i);
  }
  const add = [[], []];
  for (const t of live) {
    let take = isLive(t.x, t.z);
    if (!take && t.wall) take = walls.get(ckey(t.x, t.z, 0.5)) === t;
    else if (!take && fill && Z.freed(t.x, t.z)) {
      const k = ckey(t.x, t.z);
      let busy = false;
      for (let a = -1; a <= 1 && !busy; a++)
        for (let b = -1; b <= 1; b++)
          if (near.has(k + a * 16384 + b)) {
            busy = true;
            break;
          }
      if (!busy) {
        take = true;
        rep.filled++;
      }
    }
    if (!take) continue;
    if (typeof t.id === 'number' && t.id < ID0) t.id += ID0;
    add[t.skip ? 1 : 0].push(t);
    rep.grown++;
  }
  //
  const rest = [];
  for (let c = 0; c < 2; c++) {
    const h = holes[c],
      a = add[c];
    for (let i = 0; i < a.length; i++)
      if (i < h.length) out[h[i]] = a[i];
      else rest.push(a[i]);
  }
  live.length = 0;
  for (let i = 0; i < out.length; i++) if (out[i]) live.push(out[i]);
  for (const t of rest) live.push(t);
  return rep;
}
function mergeList(st, stored, live) {
  const { Z } = st,
    out = [];
  for (const o of stored)
    if (!Z.live(o.x, o.z)) {
      const dy = Z.shift(o.x, o.z);
      if (Math.abs(dy) > 0.03 && typeof o.y === 'number') o.y += dy;
      out.push(o);
    }
  for (const o of live) if (Z.live(o.x, o.z)) out.push(o);
  live.length = 0;
  for (const o of out) live.push(o);
}
/*bk:function%20holdFields(st%2C%20api%2C%20ctx)%20%7B*/ function holdFields(st, api, ctx) {
  const was = { ...api };
  __bgFields(st, api, ctx);
  for (const k in api) if (api[k] !== was[k]) __bgFns[k] = api[k];
}
function __bgFields(st, api, ctx) {
  /*kb*/
  const { D, Z } = st,
    upd = {};
  for (const [name, c] of FIELDS) {
    const A = D['F.' + name],
      f0 = api[name];
    if (!A || typeof f0 !== 'function') continue;
    const n = (2 * FHALF) / c;
    upd[name] = (x, z) => {
      if (Math.abs(x) >= FHALF - c || Math.abs(z) >= FHALF - c || Z.live(x, z)) return f0(x, z);
      const fx = (x + FHALF) / c - 0.5,
        fz = (z + FHALF) / c - 0.5,
        i = Math.max(0, fx | 0),
        j = Math.max(0, fz | 0),
        u = Math.max(0, fx - i),
        v = Math.max(0, fz - j),
        q = j * n + i;
      return ((A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v) / 255;
    };
  }
  Object.assign(api, upd);
  if (ctx.forest) Object.assign(ctx.forest, upd);
}
//
function remark(st) {
  try {
    __adapt.markGrown(st.trees);
    __adapt.markKept({ E: st.E, api: st.api });
  } catch {}
}

const tsig = (t) =>
  Math.imul((t.x * 16) | 0, 73856093) ^
  Math.imul((t.z * 16) | 0, 19349663) ^
  Math.imul((t.height * 16) | 0, 83492791) ^
  ((t.species || '').length * 977 + (t.species || ' ').charCodeAt(0)) ^
  (t.skip ? 1 << 20 : 0) ^
  (t.dress ? 1 << 21 : 0) ^
  ((t.y * 8) | 0);
function remember(st) {
  //
  const T = st.ctx.terrain;
  if (typeof T.alpsTrees === 'function') T.alpsTrees(st.trees);
  const g = (st.given = new Map());
  for (const t of st.trees) g.set(t.id, tsig(t));
  st.givenAt = st.trees.map((t) => [t.id, t.x, t.z]);
}
function touched(st, trees) {
  const ex = new Set(),
    seen = new Set(),
    g = st.given;
  const mark = (x, z) => ex.add(ckey(x, z, 16));
  for (const t of trees) {
    const v = g.get(t.id);
    seen.add(t.id);
    if (v === undefined || v !== tsig(t)) mark(t.x, t.z);
  }
  for (const [id, x, z] of st.givenAt) if (!seen.has(id)) mark(x, z);
  return ex;
}

//
const mode = (ctx) => +(ctx.param?.('stable', STABLE.on) ?? STABLE.on);
const settings = (O, api) => hashStr(JSON.stringify([O || {}, api.valley?.params || {}]));
const tuned = (ctx) => {
  try {
    for (const p of ctx.params?.list?.() || [])
      if (p.owner === 'forest' && p.key !== 'stable' && p.def != null && +p.value !== +p.def) return p.key;
  } catch {}
  return null;
};

//
export function wrap(ctx, E, O) {
  S = null;
  const rec = globalThis.__forgeRec,
    run = E.wildLater;
  if (!run) return;
  const m = rec ? 0 : mode(ctx);
  if (!rec && (!(m > 0) || !ctx.loadAsset || !ctx.unpack)) return;
  const st = (S = { ctx, E, O, m, rec, bake: !!ctx.baking, on: false, rep: { state: 'off' } });
  const job = rec
    ? null
    : Promise.resolve()
        .then(() => ctx.loadAsset(ASSET, true))
        .then((b) => (b ? ctx.unpack(b) : null))
        .catch((e) => {
          console.warn('stable: ' + (e?.message || e));
          return null;
        });
  E.wildLater = async (c2, api) => {
    if (job) {
      st.D = await job;
      if (st.D && st.D.meta?.v !== 1) st.D = null;
    }
    const r = await run(c2, api);
    if (st.ctx.forest) st.ctx.forest.stable = st.rep;
    if (st.on) console.log('stable: ' + JSON.stringify(st.rep));
    st.pre = st.given = st.givenAt = null;
    return r;
  };
}

function activate(st) {
  if (st.Z) return;
  const { D, ctx } = st,
    N = cells(),
    A = {};
  for (const k of CH) A[k] = ints(D, D.meta.fp[k], N);
  if (st.bake && D.meta.fpb) {
    const B = D.meta.fpb,
      I = ints(D, B.i, B.n);
    for (const k of CH) {
      const V = ints(D, B[k], B.n);
      for (let i = 0; i < B.n; i++) A[k][I[i]] = V[i];
    }
  }
  /*bk:st.Z%20%3D%20compare(A%2C%20sample(st.W)%2C%20st.liveR%2C%20st.keepR)%3B*/ st.Z = compare(
    A,
    __bgSample(st, A),
    st.liveR,
    st.keepR,
  ); /*kb*/
  st.pre = forest(D, D.meta.pre);
  st.preG = guards(D, D.meta.preG);
  if (D.meta.post && STABLE.shelf) {
    st.post = delta(D, D.meta.post, st.pre);
    st.postG = guards(D, D.meta.postG);
  }
  st.on = true;
  Object.assign(st.rep, {
    state: 'held',
    ha: +(st.Z.area / 1e4).toFixed(2),
    why: Object.fromEntries(Object.entries(st.Z.why).filter((e) => e[1])),
  });
}
function holdSide(st) {
  const { D, api, ctx } = st;
  for (const k of LISTS) if (Array.isArray(api[k]) && D.meta.lists[k]) mergeList(st, table(D, D.meta.lists[k]), api[k]);
  if (STABLE.fields) holdFields(st, api, ctx);
}
const sideHash = (api) => LISTS.map((k) => (Array.isArray(api[k]) ? hashList(api[k]) : '-')).join('/');

//
export function hold(ctx, trees, E, api) {
  const st = S;
  if (!st) return;
  const t0 = performance.now();
  try {
    st.ctx = ctx;
    st.trees = trees;
    st.api = api;
    st.E = E;
    st.W = world(ctx, E, api);
    if (st.rec) {
      st.rec('pre', {
        ctx,
        trees,
        api,
        E,
        W: st.W,
        fp: sample(st.W),
        hash: hashList(trees),
        side: sideHash(api),
        set: settings(st.O, api),
        tuned: tuned(ctx),
      });
      return;
    }
    if (!st.D) {
      st.rep.state = 'missing';
      return;
    }
    const M = st.D.meta,
      sig = st.bake ? M.bake : M.live;
    if (!sig) {
      st.rep.state = 'unrecorded';
      return;
    }
    if (sig.set !== settings(st.O, api)) {
      st.rep.state = 'settings changed';
      return;
    }
    const tp = tuned(ctx);
    if (tp) {
      st.rep.state = 'tuned ' + tp;
      return;
    }
    st.sig = sig;
    st.liveR = regions(ctx, 'live', 'stableLive');
    st.keepR = regions(ctx, 'keep', 'stableKeep');
    if (st.m < 2 && !st.liveR.length && hashList(trees) === sig.pre && sideHash(api) === sig.side) {
      st.rep.state = 'same';
      st.same = true;
      st.rep.ms = Math.round(performance.now() - t0);
      return;
    }
    activate(st);
    st.rep.trees = merge(st, st.pre, st.preG, trees);
    holdSide(st);
    remark(st);
    if (st.post) {
      remember(st);
      remark(st);
    }
  } catch (e) {
    console.warn('stable: left out', e?.stack || e);
    st.on = false;
    st.same = false;
    st.rep.state = 'failed';
  }
  st.rep.ms = Math.round(performance.now() - t0);
}

//
export function shelfIn(ctx, trees) {
  const st = S;
  if (!st || st.trees !== trees) return;
  st.inShelf = true;
  if (st.on && st.given) st.extra = touched(st, trees);
}
export function shelfOut(ctx, trees) {
  const st = S;
  if (!st || !st.inShelf || st.trees !== trees) return;
  st.inShelf = false;
  const t0 = performance.now();
  try {
    if (st.rec) {
      st.rec('post', { ctx, trees, W: st.W, hash: hashList(trees) });
      return;
    }
    if (!STABLE.shelf || !st.sig || !st.D.meta.post) return;
    if (st.same) {
      if (hashList(trees) === st.sig.post) return;
      st.same = false;
      activate(st);
      holdSide(st);
    }
    if (!st.on || !st.post) return;
    st.rep.shelf = merge(st, st.post, st.postG, trees, st.extra);
    if (st.extra?.size) st.rep.shelf.touched = st.extra.size;
    remark(st);
    st.post = null;
  } catch (e) {
    console.warn('stable: shelf left out', e?.stack || e);
  }
  st.rep.ms = (st.rep.ms || 0) + Math.round(performance.now() - t0);
}

//
export function pin(name, v) {
  const st = S;
  if (!st) return v;
  if (st.rec) {
    st.rec('pin', { name, v });
    return v;
  }
  const p = st.on ? st.sig.pins?.[name] : undefined;
  return typeof p === 'number' && Number.isFinite(p) ? p : v;
}
//
export function pinIds(list, key) {
  const st = S;
  if (!st) return;
  if (st.rec) {
    st.rec('ids', { keys: list.map(key), ids: list.map((t) => t.id) });
    return;
  }
  const M = st.on && st.sig.ids;
  if (!M) return;
  const K = column(st.D, M.k, M.n),
    map = new Map();
  for (let i = 0; i < M.n; i++) map.set(K[i], M.i0 + i);
  let fresh = M.i0 + M.n + 100000;
  for (const t of list) {
    const id = map.get(key(t));
    t.id = id ?? fresh++;
  }
}

//
function segs(P) {
  const W = P.wear,
    s = P.sets;
  if (W) return [0, s.kept, W.a, W.b, W.c, P.n];
  return s ? [0, s.kept, s.split, P.n] : [0, P.n];
}
function ctab(D, M) {
  const Q = D.meta.cover.pool;
  if (!S.pool) {
    const d = new Float32Array(Q.n * 12),
      w = new Float32Array(Q.n * 2);
    for (let c = 0; c < 12; c++) {
      const v = column(D, Q.d[c], Q.n);
      for (let i = 0; i < Q.n; i++) d[i * 12 + c] = v[i];
    }
    for (let c = 0; c < 2; c++) {
      const v = column(D, Q.w[c], Q.n);
      for (let i = 0; i < Q.n; i++) w[i * 2 + c] = v[i];
    }
    S.pool = { d, w };
  }
  const n = M.n,
    idx = column(D, M.idx, n),
    d = new Float32Array(n * 12),
    w = new Float32Array(n * 2),
    P = S.pool;
  for (let i = 0; i < n; i++) {
    const j = idx[i];
    for (let c = 0; c < 12; c++) d[i * 12 + c] = P.d[j * 12 + c];
    w[i * 2] = P.w[j * 2];
    w[i * 2 + 1] = P.w[j * 2 + 1];
  }
  return { d, w, n, seg: M.seg, sh: M.sh ? Float32Array.from(column(D, M.sh, M.seg[4] - M.seg[3])) : null };
}
const chash = (P) => hashF32(P.data, P.n * 12) + '/' + segs(P).join();
function cmerge(st, C, P, only) {
  const Z = st.Z,
    L = segs(P),
    parts = [];
  let n = 0,
    sh = null;
  const grown = (x, z) => Z.live(x, z) || Z.rock(x, z);
  for (let s = 0; s < L.length - 1; s++) {
    const idx = [];
    if (only != null && s !== only) for (let i = L[s]; i < L[s + 1]; i++) idx.push(~i);
    else {
      for (let i = C.seg[s]; i < C.seg[s + 1]; i++) if (!grown(C.d[i * 12], C.d[i * 12 + 2])) idx.push(i);
      for (let i = L[s]; i < L[s + 1]; i++) if (grown(P.data[i * 12], P.data[i * 12 + 2])) idx.push(~i);
    }
    parts.push(idx);
    n += idx.length;
  }
  const d = new Float32Array(n * 12),
    w = new Float32Array(n * 2),
    seg = [0],
    mine = new Uint8Array(n);
  let o = 0;
  if (P.wear) sh = new Float32Array(parts[3].length);
  parts.forEach((idx, s) => {
    idx.forEach((i, j) => {
      const src = i >= 0 ? C.d : P.data,
        sw = i >= 0 ? C.w : P.where,
        k = i >= 0 ? i : ~i;
      for (let c = 0; c < 12; c++) d[o * 12 + c] = src[k * 12 + c];
      w[o * 2] = sw[k * 2];
      w[o * 2 + 1] = sw[k * 2 + 1];
      if (i >= 0) {
        mine[o] = 1;
        const dy = Z.shift(d[o * 12], d[o * 12 + 2]);
        if (Math.abs(dy) > 0.03) d[o * 12 + 1] += dy;
      }
      if (sh && s === 3) sh[j] = i >= 0 ? C.sh[i - C.seg[3]] : P.wear.G.shade[k - L[3]];
      o++;
    });
    seg.push(o);
  });
  P.data = d;
  P.where = w;
  P.n = n;
  if (P.wear) {
    const W = P.wear,
      [, kept, a, b, c] = seg,
      bind = W.bind;
    P.sets = { ...P.sets, kept, split: c };
    Object.assign(W, { a, b, c });
    W.G.shade = sh;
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
    W.bind = (c2) => {
      const r = bind(c2);
      r.test = `\n  if (wvU.x > 0.5) { if (g.x >= ${a}u && g.x < ${b}u) { return; } } else if (g.x >= ${b}u && g.x < ${c}u) { return; }`;
      return r;
    };
  } else if (P.sets) P.sets = { ...P.sets, kept: seg[1], split: seg[2] };
  return mine;
}
const crec = (st, name, P) =>
  st.rec('cover', {
    name,
    d: P.data.slice(0, P.n * 12),
    w: P.where.slice(0, P.n * 2),
    seg: segs(P),
    sh: P.wear ? Float32Array.from(P.wear.G.shade) : null,
    hash: chash(P),
  });
const con = () => S && STABLE.plants && !S.bake && (S.rec || (S.D?.meta.cover && S.sig));

//
export function coverIn(ctx, P) {
  if (!con() || !P?.data || !P.where) return;
  const st = S;
  try {
    if (st.rec) return crec(st, 'c0', P);
    const C = st.D.meta.cover;
    if (!st.on) {
      if (!st.same || chash(P) === C.c0.hash) return;
      activate(st);
    }
    const T = ctab(st.D, C.c0);
    if (T.seg.length !== segs(P).length) return;
    cmerge(st, T, P);
    st.c0 = chash(P);
    st.rep.cover = 'held';
  } catch (e) {
    console.warn('stable: cover left out', e?.stack || e);
  }
}
//
export function coverShelf(P, done) {
  const st = S;
  if (!st || !con()) return;
  if (st.rec) {
    if (done) crec(st, 'c1', P);
    return;
  }
  if (!done) {
    st.cstock = !!st.c0 && chash(P) === st.c0;
    return;
  }
  if (st.cstock) {
    st.c1 = new Set();
    for (let i = 0; i < P.n; i++) st.c1.add(ckey(P.data[i * 12], P.data[i * 12 + 2], 0.01));
    st.c1n = P.n;
  }
}
//
export function coverOut(ctx, P) {
  if (!con() || !P?.data || !P.where) return;
  const st = S;
  try {
    if (st.rec) return crec(st, 'c2', P);
    const C = st.D.meta.cover;
    if (!st.on) return;
    const M = P.wear ? C.c2 : C.c1;
    if (!M || M.seg.length !== segs(P).length) return;
    if (st.cstock && st.c1) {
      //
      let miss = 0,
        n = 0;
      const L = segs(P);
      for (let i = 0; i < P.n; i++) {
        if (P.wear && i >= L[3] && i < L[4]) continue;
        n++;
        if (!st.c1.has(ckey(P.data[i * 12], P.data[i * 12 + 2], 0.01))) miss++;
      }
      if (miss || n > st.c1n) st.cstock = false;
    }
    if (st.cstock) st.cmine = cmerge(st, ctab(st.D, M), P);
    else if (P.wear) {
      st.cmine = cmerge(st, ctab(st.D, M), P, 3);
      st.rep.cover = 'verge only after a foreign shelf pass';
    }
    st.cdata = P.data;
  } catch (e) {
    console.warn('stable: cover left out', e?.stack || e);
  }
}
//
export function verge(P, done) {
  const st = S;
  if (!st || !con() || !P.wear) return;
  const { b, c } = P.wear;
  if (st.rec) {
    if (!done) st.v0 = P.data.slice(b * 12, c * 12);
    else st.rec('verge', { a: st.v0, b: P.data.slice(b * 12, c * 12) });
    return;
  }
  const V = st.D.meta.cover.v;
  if (!V || !st.cmine || st.cdata !== P.data) return;
  if (!done) {
    st.v0 = P.data.slice(b * 12, c * 12);
    return;
  }
  //
  const C = st.D.meta.cover.c2,
    T = ctab(st.D, C),
    Z = st.Z,
    D = P.data;
  const map = new Map();
  for (let i = 0; i < V.i.length; i++) map.set(V.i[i], i);
  let o = b;
  for (let i = C.seg[3]; i < C.seg[4]; i++) {
    if (Z.live(T.d[i * 12], T.d[i * 12 + 2]) || Z.rock(T.d[i * 12], T.d[i * 12 + 2])) continue;
    if (o >= c || !st.cmine[o]) break;
    const q = (o - b) * 12;
    for (const e of [5, 7, 10]) D[o * 12 + e] = st.v0[q + e];
    const v = map.get(i - C.seg[3]);
    if (v !== undefined && D[o * 12 + 3] > 0) {
      D[o * 12 + 5] = V.v[v * 3];
      D[o * 12 + 7] = V.v[v * 3 + 1];
      D[o * 12 + 10] = V.v[v * 3 + 2];
    }
    o++;
  }
  st.cmine = st.v0 = st.cdata = st.pool = st.c1 = null;
}
/*bk:*/
let __bgFns = {},
  __bgD = null;
function __bgSample(st, A) {
  if (st.__bgB) {
    const B = {};
    for (const k of CH) {
      const d = st.__bgB[k],
        b = new Int32Array(d.length);
      let p = 0;
      for (let i = 0; i < d.length; i++) b[i] = A[k][i] + (p += d[i]);
      B[k] = b;
    }
    return B;
  }
  const B = sample(st.W);
  st.__bgA = A;
  st.__bgS = B;
  return B;
}
function __bgDelta(A, B) {
  const o = {};
  for (const k of CH) {
    const a = A[k],
      b = B[k],
      d = new Int32Array(b.length);
    let p = 0;
    for (let i = 0; i < b.length; i++) {
      const v = b[i] - a[i];
      d[i] = v - p;
      p = v;
    }
    o[k] = d;
  }
  return o;
}
const __bgRegion = (r) => {
  if (typeof r !== 'function') return r;
  const o = [String(r)];
  for (let i = 0; i < 400; i++) {
    const R = i & 1 ? 600 : 3000;
    o.push(r((((i * 0.618034) % 1) * 2 - 1) * R, (((i * 0.754878) % 1) * 2 - 1) * R) ? 1 : 0);
  }
  return o;
};
export const __bgHeld = {
  key(ctx) {
    if (globalThis.__forgeRec) return null;
    const over = ctx.params?.over instanceof Map ? [...ctx.params.over] : [];
    return [
      mode(ctx),
      over,
      regions(ctx, 'live', 'stableLive').map(__bgRegion),
      regions(ctx, 'keep', 'stableKeep').map(__bgRegion),
    ];
  },
  save() {
    const st = S;
    if (!st) return null;
    if (st.rep?.state === 'failed') throw new Error('forge-stable failed');
    let B = null;
    if (st.on && st.__bgS) B = __bgDelta(st.__bgA, st.__bgS);
    else if (st.same && st.W && st.D?.meta?.fp) {
      const N = cells(),
        A = {};
      for (const k of CH) A[k] = ints(st.D, st.D.meta.fp[k], N);
      B = __bgDelta(A, sample(st.W));
    }
    let own = [];
    try {
      own = (st.ctx.params?.list?.() || [])
        .filter((p) => p.owner === 'forest' && p.key !== 'stable' && p.def != null)
        .map((p) => [p.key, +p.def, +p.value]);
    } catch {}
    const fns = Object.keys(__bgFns).filter((k) => st.api?.[k] === __bgFns[k]);
    return {
      fns,
      state: {
        m: st.m,
        on: !!st.on,
        same: !!st.same,
        sig: !!st.sig,
        held: !!st.W,
        d: !!st.D,
        rep: st.rep,
        B,
        own,
        fields: fns.length > 0,
      },
    };
  },
  async open(v, ctx) {
    __bgD = null;
    if (!v) return;
    const P = ctx.params;
    for (const [k, d, x] of v.own) {
      let y = P?.get?.(k);
      if (y === undefined) {
        y = d;
        if (P?.q?.has?.(k)) {
          const n = +P.q.get(k);
          if (Number.isFinite(n)) y = n;
        } else if (!P?.q) y = ctx.param?.(k, d) ?? d;
      }
      if (+y !== x) throw new Error('setting ' + k);
    }
    if (!v.d) return;
    const b = await ctx.loadAsset(ASSET, true);
    __bgD = b ? await ctx.unpack(b) : null;
    if (!__bgD?.meta) throw new Error(ASSET + ' missing');
  },
  load(v, ctx, E, api, trees) {
    S = null;
    __bgFns = {};
    if (!v) return;
    const F = ctx.forest,
      rep = F && F.stable && typeof F.stable === 'object' ? F.stable : v.rep;
    const st = (S = { ctx, E, O: {}, m: v.m, rec: undefined, bake: !!ctx.baking, on: v.on, rep, D: __bgD, __bgB: v.B });
    if (v.held) {
      st.trees = trees;
      st.api = api;
      st.W = world(ctx, E, api);
    }
    if (v.sig) {
      st.sig = st.D.meta.live;
      st.liveR = regions(ctx, 'live', 'stableLive');
      st.keepR = regions(ctx, 'keep', 'stableKeep');
    }
    if (v.same) st.same = true;
    if (v.on) {
      const N = cells(),
        A = {};
      for (const k of CH) A[k] = ints(st.D, st.D.meta.fp[k], N);
      st.Z = compare(A, __bgSample(st, A), st.liveR, st.keepR);
      st.pre = st.given = st.givenAt = null;
      if (v.fields) holdFields(st, api, ctx);
    }
  },
};
/*kb*/
