//
import { bounds, coverFromMeshes, simplify, meshNormals } from './kit.js';
import { SEAM4 } from './p4/plan.js';
//
const seamAt = (x) => {
  if (x < SEAM4[0][0] || x > SEAM4[SEAM4.length - 1][0]) return null;
  for (let i = 1; i < SEAM4.length; i++) {
    const a = SEAM4[i - 1],
      b = SEAM4[i];
    if (x <= b[0]) {
      const t = (x - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return null;
};
export const roleOf = (name, s) =>
  s?.role || (/^(scan|chisel|close|standin)/.test(name) ? 'close' : /^wall/.test(name) ? 'wall' : 'free');
const ok = (v) => v === v && v !== Infinity && v !== -Infinity;
export const cellOf = (C, x, z) => {
  const i = Math.floor((x - C.x0) / C.cell),
    j = Math.floor((z - C.z0) / C.cell);
  return i < 0 || j < 0 || i >= C.nx || j >= C.nz ? -1 : j * C.nx + i;
};
export function tidy(s) {
  const out = [];
  for (const P0 of s.pieces || []) {
    if (!P0 || !P0.pos || !P0.idx || !P0.pos.length || !P0.idx.length) continue;
    const P = { ...P0 };
    if (!(P.pos instanceof Float32Array)) P.pos = Float32Array.from(P.pos);
    if (!(P.idx instanceof Uint32Array)) P.idx = Uint32Array.from(P.idx);
    if (!P.nrm) P.nrm = meshNormals(P.pos, P.idx);
    else if (!(P.nrm instanceof Float32Array)) P.nrm = Float32Array.from(P.nrm);
    for (const k of ['col', 'lit', 'aux'])
      if (P[k] && !(P[k] instanceof Uint8Array) && !(P[k] instanceof Uint8ClampedArray)) {
        const f = P[k] instanceof Float32Array || P[k] instanceof Float64Array;
        P[k] = f
          ? Uint8Array.from(P[k], (v) => Math.max(0, Math.min(255, Math.round(v * 255))))
          : Uint8Array.from(P[k]);
      }
    if (P.bent && !(P.bent instanceof Int8Array)) {
      const f = P.bent instanceof Float32Array || P.bent instanceof Float64Array,
        n = P.pos.length / 3;
      if (f) {
        const w = P.bent.length === n * 3 ? 3 : 4,
          b = new Int8Array(n * 4);
        for (let i = 0; i < n; i++)
          for (let c = 0; c < 3; c++) b[i * 4 + c] = Math.round(Math.max(-1, Math.min(1, P.bent[i * w + c])) * 127);
        P.bent = b;
      } else P.bent = Int8Array.from(P.bent);
    }
    if (P.uv && !(P.uv instanceof Float32Array)) P.uv = Float32Array.from(P.uv);
    if (P.shots == null && s.shots != null) P.shots = s.shots;
    if (typeof P.shots === 'number') P.shots = [P.shots];
    if (P.shots && !Array.isArray(P.shots)) P.shots = Array.from(P.shots);
    out.push(P);
  }
  s.pieces = out;
  if (s.textures)
    s.textures = s.textures
      .filter((t) => t && t.data && t.w && t.h)
      .map((t) => {
        if (ArrayBuffer.isView(t.data)) return t;
        const src = t.data.data && t.data.type === 'Buffer' ? t.data.data : t.data,
          A = new Uint8Array(t.w * t.h * 4);
        for (let i = 0; i < A.length; i++) A[i] = src[i] || 0;
        return { ...t, data: A };
      });
  if (s.cover && s.cover.top) {
    const C = (s.cover = { ...s.cover });
    if (!(C.top instanceof Float32Array)) C.top = Float32Array.from(C.top, (v) => (v == null ? NaN : v));
    if (C.low && !(C.low instanceof Float32Array)) C.low = Float32Array.from(C.low, (v) => (v == null ? NaN : v));
    for (const k of ['claim', 'grass'])
      if (C[k] && !(C[k] instanceof Uint8Array))
        C[k] =
          C[k] instanceof Float32Array || C[k] instanceof Float64Array
            ? Uint8Array.from(C[k], (v) => Math.max(0, Math.min(255, Math.round(v * 255))))
            : Uint8Array.from(C[k]);
  } else if (s.cover && s.cover !== 'auto' && s.cover !== true) s.cover = null;
  return s;
}
export function arrange(sets, heightAt, opt = {}) {
  for (const s of sets) s.role = roleOf(s.owner, s);
  for (const s of sets)
    if (
      s.pieces.length &&
      (s.cover === 'auto' ||
        s.cover === true ||
        (s.cover === undefined && s.role !== 'free' && opt.autoCover !== false))
    )
      s.cover = coverFromMeshes(s.pieces, { heightAt });
  const rank = { close: 0, free: 1, wall: 2 };
  return sets.slice().sort((a, b) => rank[a.role] - rank[b.role]);
}
export function coverIndex(sets) {
  const covers = sets.map((s) => s.cover).filter((C) => C && C.top && C.nx > 0);
  const own = (r) => {
    const s = sets.find((s) => s.role === r && (r === 'close' || s.owner === 'wall') && s.cover?.top);
    return s?.cover;
  };
  const CC = own('close'),
    WC = own('wall');
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const C of covers) {
    x0 = Math.min(x0, C.x0);
    z0 = Math.min(z0, C.z0);
    x1 = Math.max(x1, C.x0 + C.nx * C.cell);
    z1 = Math.max(z1, C.z0 + C.nz * C.cell);
  }
  let hitC = null,
    hitK = -1;
  const find = (x, z) => {
    if (!(x >= x0 && x < x1 && z >= z0 && z < z1)) return false;
    for (let q = 0; q < covers.length; q++) {
      const C = covers[q],
        k = cellOf(C, x, z);
      if (k >= 0 && ok(C.top[k])) {
        hitC = C;
        hitK = k;
        if (C === CC && WC && z > 20 && C.top[k] < -20) {
          const m = seamAt(x);
          if (m && z > m[1] + 3 && C.top[k] < m[0] - 2) {
            const w = cellOf(WC, x, z);
            if (w >= 0 && ok(WC.top[w])) {
              hitC = WC;
              hitK = w;
            }
          }
        }
        return true;
      }
    }
    return false;
  };
  const topAt = (x, z) => {
    if (!find(x, z)) return null;
    const C = hitC,
      k = hitK,
      t = C.top[k];
    const fx = (x - C.x0) / C.cell - 0.5,
      fz = (z - C.z0) / C.cell - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= C.nx - 1 || j >= C.nz - 1) return t;
    const q = j * C.nx + i,
      a = C.top[q],
      b = C.top[q + 1],
      c = C.top[q + C.nx],
      d = C.top[q + C.nx + 1];
    if (!(ok(a) && ok(b) && ok(c) && ok(d))) return t;
    const u = fx - i,
      v = fz - j;
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  const lowAt = (x, z) => {
    if (!find(x, z)) return null;
    const l = hitC.low ? hitC.low[hitK] : NaN;
    return ok(l) ? Math.min(l, hitC.top[hitK]) : hitC.top[hitK];
  };
  const cuts = sets.filter((s) => s.cover?.top && (s.cut || s.cover.cut)).map((s) => [s.cover, s.cut || s.cover.cut]);
  const cutAt = cuts.length
    ? (x, z) =>
        cuts.some(([C, M]) => {
          const k = cellOf(C, x, z);
          return k >= 0 && M[k] > 0;
        })
    : null;
  return {
    covers,
    cutAt,
    box: [x0, z0, x1, z1],
    topAt,
    lowAt,
    at: (x, z) => (find(x, z) ? [hitC, hitK] : null),
    has: find,
  };
}
function inset(C) {
  const { nx, nz, top, cell } = C,
    D = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      D[k] = !ok(top[k]) ? 0 : i === 0 || j === 0 || i === nx - 1 || j === nz - 1 ? 1 : 1e6;
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!D[k]) continue;
      let d = D[k];
      if (i > 0) d = Math.min(d, D[k - 1] + 1);
      if (j > 0) {
        d = Math.min(d, D[k - nx] + 1);
        if (i > 0) d = Math.min(d, D[k - nx - 1] + 1.414);
        if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + 1.414);
      }
      D[k] = d;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      if (!D[k]) continue;
      let d = D[k];
      if (i < nx - 1) d = Math.min(d, D[k + 1] + 1);
      if (j < nz - 1) {
        d = Math.min(d, D[k + nx] + 1);
        if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + 1.414);
        if (i > 0) d = Math.min(d, D[k + nx - 1] + 1.414);
      }
      D[k] = d;
    }
  for (let k = 0; k < D.length; k++) D[k] = D[k] ? (D[k] - 0.5) * cell : 0;
  return D;
}
export function seatLand(grids, X, { baking = false, albedo = [0.17, 0.166, 0.158], track } = {}) {
  const res = { hide: null, lowered: 0, hidden: 0, maxDrop: 0 };
  if (!X.covers.length) return res;
  const D = new Map(X.covers.map((C) => [C, inset(C)]));
  const insetAt = (x, z) => {
    const f = X.at(x, z);
    if (!f) return 0;
    let d = D.get(f[0])[f[1]];
    if (d < 3 && X.covers.length > 1) {
      let all = true;
      for (const [a, b] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ])
        if (!X.has(x + a, z + b)) {
          all = false;
          break;
        }
      if (all) d = 3;
    }
    return d;
  };
  const [bx0, bz0, bx1, bz1] = X.box;
  grids.forEach((g, gi) => {
    if (gi > 1) return;
    const c = (2 * g.half) / g.n,
      inner = gi ? grids[gi - 1].half - ((2 * g.half) / g.n) * 2 : -1;
    const i0 = Math.max(1, Math.floor((bx0 + g.half) / c)),
      i1 = Math.min(g.n - 2, Math.ceil((bx1 + g.half) / c));
    const j0 = Math.max(1, Math.floor((bz0 + g.half) / c)),
      j1 = Math.min(g.n - 2, Math.ceil((bz1 + g.half) / c));
    if (i0 > i1 || j0 > j1) return;
    const mask = gi === 0 && !baking ? new Uint8Array(g.n * g.n) : null;
    const alb = albedo.map((v) => Math.round(255 * Math.pow(v, 1 / 2.2)));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = -g.half + (i + 0.5) * c,
          z = -g.half + (j + 0.5) * c;
        if (gi && Math.max(Math.abs(x), Math.abs(z)) < inner) continue;
        let f = X.at(x, z);
        if (!f) continue;
        //
        let under = null;
        if (f[0].seat === 'none' && !baking)
          for (const Q of X.covers) {
            if (Q.seat === 'none') continue;
            const kq = cellOf(Q, x, z);
            if (kq >= 0 && ok(Q.top[kq])) {
              if (Q.top[kq] < g.heights[j * g.n + i] - 1.5) {
                f = [Q, kq];
                under = Q;
              }
              break;
            }
          }
        const [C, k] = f,
          q = j * g.n + i,
          h = g.heights[q],
          mode = C.seat || 'auto';
        if (mode === 'none') continue;
        if (baking) {
          g.heights[q] = C.top[k];
          if (g.albedo) for (let e = 0; e < 3; e++) g.albedo[q * 4 + e] = alb[e];
          continue;
        }
        const st = Math.max(C.cell, c / 6),
          R = Math.max(1, Math.round(c / st));
        let m = Infinity,
          full = true;
        for (let b = -R; b <= R; b++)
          for (let a = -R; a <= R; a++) {
            let l = X.lowAt(x + ((a * c) / R) * 0.98, z + ((b * c) / R) * 0.98);
            if (under) {
              const kq = cellOf(under, x + ((a * c) / R) * 0.98, z + ((b * c) / R) * 0.98);
              if (kq >= 0 && ok(under.top[kq]))
                l = under.low && ok(under.low[kq]) ? Math.min(under.low[kq], under.top[kq]) : under.top[kq];
            }
            if (l === null) {
              full = false;
              continue;
            }
            if (l < m) m = l;
          }
        const d = insetAt(x, z),
          drop = C.drop ?? 0.4,
          rim = C.rim ?? 0.5;
        const hide = mask && mode !== 'lower' && full && d > Math.max(1.5 * c, 1.0);
        if (hide) {
          mask[q] = 1;
          res.hidden++;
        }
        if (mode === 'hide' && !hide) continue;
        if (m === Infinity) continue;
        let target = m - (full ? drop : Math.min(drop, 0.15));
        if (!full && rim > 0) target = Math.max(target, Math.min(h, (under ? m : X.lowAt(x, z)) - 0.1));
        const w = g.water ? g.water[q] : -1e9;
        if (w > -1e8 && h > w) target = Math.max(target, Math.min(h, w + 0.3));
        if (track && !C.sink) {
          const t = track(x, z);
          if (t && t[0] < -48 && Math.abs(t[1]) < 7) target = Math.max(target, h - 0.6);
        }
        if (track && C.sink) {
          const t = track(x, z);
          if (t && t[0] < -48 && Math.abs(t[1]) < 7) target = Math.max(target, h - C.sink(t[0], t[1]));
        }
        target = Math.max(target, h - 60);
        if (target < h) {
          g.heights[q] = target;
          res.lowered++;
          res.maxDrop = Math.max(res.maxDrop, h - target);
        }
      }
    if (mask && res.hidden) res.hide = { n: g.n, half: g.half, mask };
  });
  return res;
}
export function installQueries(T, X, base) {
  if (!X.covers.length) return;
  const B = base || T.baseHeightAt || T.heightAt;
  const slopeAt = (x, z, t) => {
    const e = 1.0,
      g = (a, b) => {
        const v = X.topAt(x + a, z + b);
        return v === null ? t : v;
      };
    return Math.hypot(g(e, 0) - g(-e, 0), g(0, e) - g(0, -e)) / (2 * e);
  };
  T.rockTopAt = (x, z) => X.topAt(x, z);
  T.rockClaim = (x, z) => {
    const f = X.at(x, z);
    if (!f) return 0;
    if (f[0].claim) return f[0].claim[f[1]] / 255;
    const s = slopeAt(x, z, f[0].top[f[1]]);
    return Math.min(1, Math.max(0, (s - 0.7) / 0.5));
  };
  const s0 = T.surfaceAt || T.heightAt;
  T.surfaceAt = (x, z) => {
    const t = X.topAt(x, z);
    return t === null ? s0(x, z) : t;
  };
  T.flintTopAt = T.rockTopAt;
  if (X.cutAt) T.flintCutAt = X.cutAt;
}
export function grassCut(X, x, z, r = 0.6) {
  const one = (a, b) => {
    const f = X.at(a, b);
    return f ? (f[0].grass ? 1 - f[0].grass[f[1]] / 255 : 1) : 0;
  };
  let v = one(x, z);
  if (v >= 1 || r <= 0) return v;
  for (let i = 0; i < 8; i++) {
    const a = i * 0.7854,
      w = one(x + Math.cos(a) * r, z + Math.sin(a) * r);
    if (w > v) {
      v = w;
      if (v >= 1) break;
    }
  }
  return v;
}
export function trimCover(X, P, S, KINDS) {
  if (!X || !X.covers.length || !P?.data) return 0;
  const D = P.data,
    [x0, z0, x1, z1] = X.box;
  let n = 0;
  for (let i = 0; i < P.n; i++) {
    const o = i * S,
      x = D[o],
      z = D[o + 2];
    if (x < x0 - 4 || x > x1 + 4 || z < z0 - 4 || z > z1 + 4) continue;
    const k = KINDS[D[o + 7] >> 2] || {},
      s = D[o + 3];
    const long = k.name === 'bole' || k.name === 'limb';
    const r = long ? s * 0.5 : k.mass ? Math.min(2.5, 0.3 + s * 0.9) : Math.min(1.5, 0.25 + s * 0.6);
    const cut = grassCut(X, x, z, r);
    if (cut > 0.5 || (cut > 0 && D[o + 6] < cut)) {
      D[o + 1] -= 2000;
      D[o + 3] = 0;
      D[o + 5] = 0;
      n++;
      continue;
    }
    const t = X.topAt(x, z);
    if (t !== null) D[o + 1] = t - 0.03;
  }
  const at = P.at;
  if (at)
    P.at = (x, z) => {
      const e = at(x, z);
      if (e && grassCut(X, x, z, 0.8) > 0.5) {
        e.dense = -1;
        e.occ = 1;
      }
      return e;
    };
  return n;
}
export function bakeMeshes(sets, maxTris = 120000) {
  const list = [];
  let total = 0;
  const rock = sets.some((s) => s.role === 'close' || s.role === 'wall');
  for (const s of sets) {
    const dressing = rock && s.role === 'free';
    const far = s.pieces.some((P) => P.shots && !P.shots.includes(5));
    for (const P of s.pieces) {
      if (P.cast === false) continue;
      if (dressing && P.shots && P.shots.every((q) => q === 5)) continue;
      if (far && P.shots && P.shots.length === 1 && P.shots[0] === 5) continue;
      list.push(P);
      total += P.idx.length / 3;
    }
  }
  const meshes = [];
  for (let P of list) {
    const tris = P.idx.length / 3;
    if (total > maxTris && tris > 2000) {
      const b = bounds(P.pos),
        ext = Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]);
      const want = Math.max(1000, (tris * maxTris) / total);
      P = simplify({ ...P, uv: null, atlas: null }, Math.max(0.25, ext / Math.sqrt(want / 2)));
    }
    const n = P.pos.length / 3;
    if (!P.idx.length) continue;
    const alb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) alb[i * 3 + c] = P.col ? (P.col[i * 4 + c] / 255) ** 2 : 0.17;
    meshes.push({ positions: P.pos, normals: P.nrm, indices: P.idx, albedo: alb, rough: 0.85 });
  }
  return meshes;
}
