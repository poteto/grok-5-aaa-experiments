//
import { ROLES, finishIndex } from './api.js';

export const ATTR = 8; //
export const ZONE_KINDS = { heat: 0, deposit: 1, soot: 2, slag: 3, handling: 4, contact: 4 };
export const MAX_ZONES = 8;
//
export const HULL_ZONES = {
  auto: 0,
  plain: 1,
  armour: 2,
  armor: 2,
  insulated: 3,
  insulation: 3,
  service: 4,
  thermal: 5,
  refit: 6,
  refurbished: 6,
  cargo: 7,
  engine: 8,
  hot: 8,
  bare: 9,
};
export const hullZone = (z) => (typeof z === 'number' ? z & 15 : HULL_ZONES[String(z).toLowerCase()] || 0);
export function hash32(v) {
  if (typeof v === 'number' && Number.isInteger(v)) v = '#' + v;
  let h = 2166136261;
  for (const c of String(v)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}
// Optional material inputs authored per part.
export function partExtras(p, flags) {
  const b = p.batch ?? p.matGroup ?? null,
    c = p.color || p.baseColor;
  return {
    layoutScale: (p.layoutScale ?? p.matScale) > 0 ? +(p.layoutScale ?? p.matScale) : 1,
    batch: b == null ? 0 : (hash32(b) | 1) >>> 0,
    zone: (flags >> 4) & 15,
    color: c && c.length >= 3 ? [c[0], c[1], c[2], c[3] ?? 1] : [0, 0, 0, 0],
    user: p.user,
    extra: p.extra,
  };
}
export const zoneFlags = (flags, z) => {
  const k = z == null ? 0 : hullZone(z);
  return k ? (flags & ~0xf0) | (k << 4) | (k > 1 ? 4 : 0) : flags;
};

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff;
  if (e <= 0) return s;
  return Math.min(s | 0x7bff, s | ((e << 10) + ((m + 0x1000) >> 13)));
}
export const half2 = (a, b) => (half(a) | (half(b) << 16)) >>> 0;
export function oct(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (!(l > 1e-12)) return 0;
  x /= l;
  y /= l;
  z /= l;
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const a = Math.round(Math.max(-1, Math.min(1, x)) * 32767) & 0xffff,
    b = Math.round(Math.max(-1, Math.min(1, y)) * 32767) & 0xffff;
  return (a | (b << 16)) >>> 0 || 1; //
}
export const aoq = (ao, g) => (Math.round(Math.max(0, Math.min(1, ao)) * 65535) | (g << 16)) >>> 0;
export const roleId = (r) => (typeof r === 'number' ? r : ROLES[r] || 0);
export function resolveFinish(materials, finish, id) {
  const f = finish ?? id ?? 'paint-grey';
  if (materials && materials.finishId && typeof f === 'string') {
    const r = materials.finishId(f);
    if (Number.isFinite(r)) return r >>> 0;
  }
  return (typeof f === 'number' ? f : (id ?? finishIndex(f))) >>> 0;
}

const sphereOf = (lo, hi) =>
  lo[0] > hi[0]
    ? [0, 0, 0, 0]
    : [
        (lo[0] + hi[0]) / 2,
        (lo[1] + hi[1]) / 2,
        (lo[2] + hi[2]) / 2,
        Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
      ];

//
function fitIslands(tri, idx, uv, owner, nV, fitPart, ext, N, minExt = 0.05) {
  const par = new Int32Array(nV);
  for (let i = 0; i < nV; i++) par[i] = i;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let t = 0; t < tri; t++) {
    const a = idx[t * 3];
    if (!fitPart[owner[a]]) continue;
    let ra = a,
      rb = idx[t * 3 + 1],
      rc = idx[t * 3 + 2];
    while (par[ra] !== ra) {
      par[ra] = par[par[ra]];
      ra = par[ra];
    }
    while (par[rb] !== rb) {
      par[rb] = par[par[rb]];
      rb = par[rb];
    }
    while (par[rc] !== rc) {
      par[rc] = par[par[rc]];
      rc = par[rc];
    }
    if (rb !== ra) par[rb] = ra;
    if (rc !== ra) par[rc] = ra;
  }
  const bb = new Float32Array(nV * 4);
  for (let i = 0; i < nV; i++)
    if (par[i] === i && fitPart[owner[i]]) {
      bb[i * 4] = bb[i * 4 + 1] = 1e30;
      bb[i * 4 + 2] = bb[i * 4 + 3] = -1e30;
    }
  for (let i = 0; i < nV; i++) {
    if (!fitPart[owner[i]]) continue;
    const r = (par[i] = find(i)),
      o = r * 4,
      u = uv[i * 2],
      v = uv[i * 2 + 1];
    if (u < bb[o]) bb[o] = u;
    if (v < bb[o + 1]) bb[o + 1] = v;
    if (u > bb[o + 2]) bb[o + 2] = u;
    if (v > bb[o + 3]) bb[o + 3] = v;
  }
  //
  for (let i = 0; i < nV; i++)
    if (fitPart[owner[i]] === 3) {
      const r = par[i] * 3,
        k = i * 3;
      if (N[r] * N[k] + N[r + 1] * N[k + 1] + N[r + 2] * N[k + 2] < 0.98) bb[par[i] * 4 + 2] = bb[par[i] * 4] = 0;
    }
  const packed = new Uint32Array(nV);
  let fitted = 0;
  for (let i = 0; i < nV; i++) {
    if (par[i] !== i || fitPart[owner[i]] < 2) continue;
    const o = i * 4,
      w = bb[o + 2] - bb[o],
      h = bb[o + 3] - bb[o + 1];
    if (w >= minExt && h >= minExt && w < 60000 && h < 60000) {
      packed[i] = half2(w, h);
      fitted++;
    }
  }
  for (let i = 0; i < nV; i++) {
    if (fitPart[owner[i]] < 2) continue;
    const r = par[i];
    if (packed[r]) {
      uv[i * 2] -= bb[r * 4];
      uv[i * 2 + 1] = uv[i * 2 + 1] - bb[r * 4 + 1];
      ext[i] = packed[r];
    }
  }
  return fitted;
}

const AHEAD = new WeakMap();
/* 
                                                                                                             
                                                                                                               
 */
export function prepareAhead(model, opts, fitPlanar = true, options = {}) {
  if (AHEAD.has(model)) return;
  try {
    AHEAD.set(model, {
      g: prepareModel(model, opts, { fitPlanar }, options),
      fitPlanar: !!fitPlanar,
      ds: !!opts.doubleSided,
    });
  } catch {}
}
// Geometry arrays computed off the main thread (lib/headstart.js). They are used only when every input they
//
const GEO = new WeakMap();
const MESH_KEYS = ['positions', 'normals', 'uvs', 'edges', 'ao', 'partIds', 'indices'];
export function geoSignature(model, parts) {
  let s = (model.joints || []).map((j) => j.name || 'root').join('\u0001') + '\u0002';
  for (const p of parts) {
    const e = p.extent;
    s +=
      (p.id ?? '') +
      ',' +
      (p.group || 'root') +
      ',' +
      p.start +
      ',' +
      p.count +
      ',' +
      (zoneFlags(p.flags | 0, p.zone) & 3) +
      ',' +
      (e ? e[0] + 'x' + e[1] : '') +
      ';';
  }
  return s;
}
/*                                                                                                     */
export function geoPrint(M) {
  let h = 0x811c9dc5;
  for (const k of MESH_KEYS) {
    const a = M[k];
    if (!a) {
      h = Math.imul(h ^ 7, 16777619);
      continue;
    }
    const u = new Uint32Array(a.buffer, a.byteOffset, a.length),
      st = Math.max(1, (u.length >> 12) | 1);
    h = Math.imul(h ^ u.length, 16777619);
    for (let i = 0; i < u.length; i += st) h = Math.imul(h ^ u[i], 16777619);
  }
  return h >>> 0;
}
export const geoFits = (m) =>
  !!(
    m?.mesh &&
    m.parts?.length &&
    m.mesh.normals &&
    m.mesh.uvs &&
    !m.mesh.instances &&
    !m.instances &&
    MESH_KEYS.every((k) => !m.mesh[k] || m.mesh[k].BYTES_PER_ELEMENT === 4)
  );
export const geoInput = (m) => ({
  mesh: Object.fromEntries(MESH_KEYS.filter((k) => m.mesh[k]).map((k) => [k, m.mesh[k]])),
  parts: m.parts.map((p) => ({
    id: p.id,
    group: p.group,
    start: p.start,
    count: p.count,
    flags: p.flags,
    zone: p.zone,
    extent: p.extent,
  })),
  joints: (m.joints || []).map((j) => ({ name: j.name })),
});
export function holdGeo(model, g, sig, print, arrays) {
  GEO.set(model, { g, sig, print, arrays: arrays || MESH_KEYS.map((k) => model.mesh[k]) });
}
export const geoArrays = (m) => MESH_KEYS.map((k) => m.mesh[k]);

export function prepareModel(model, opts, materials, options) {
  const h = AHEAD.get(model);
  if (h) {
    AHEAD.delete(model);
    if (
      !materials?.prepareModel &&
      !materials?.preparePart &&
      h.fitPlanar === !!materials?.fitPlanar &&
      h.ds === !!opts.doubleSided &&
      options.fitExtent === undefined &&
      options.fitPlanar === undefined
    ) {
      for (const p of h.g.outParts) p.finishId = resolveFinish(materials, p.finish, model.parts[p.local]?.finishId);
      return h.g;
    }
  }
  const M = model.mesh;
  let parts = model.parts.length
    ? model.parts
    : [
        {
          id: 0,
          name: 'body',
          group: 'root',
          finish: 'paint-grey',
          tint: [1, 1, 1],
          emit: [0, 0, 0],
          age: 0.4,
          contact: 0,
          seed: 0.5,
          flags: 1,
          extent: [0, 0],
        },
      ];
  const I0 = M.indices,
    nT = Math.floor(I0.length / 3),
    nV0 = Math.floor(M.positions.length / 3),
    nP = parts.length;
  const byId = new Map(parts.map((p, i) => [p.id ?? i, i]));
  //
  const groups = ['root'],
    gix = new Map([['root', 0]]);
  const gOf = (g) => {
    g = g || 'root';
    let k = gix.get(g);
    if (k === undefined) {
      k = groups.length;
      groups.push(g);
      gix.set(g, k);
    }
    return k;
  };
  for (const j of model.joints || []) gOf(j.name);
  const pGroup = parts.map((p) => gOf(p.group));
  let pre = null;
  if (options.keepGeo === undefined && GEO.has(model)) {
    const c = GEO.get(model);
    GEO.delete(model);
    if (
      !materials?.preparePart &&
      (options.fitExtent ?? 'auto') === 'auto' &&
      (options.fitPlanar ?? !!materials?.fitPlanar) &&
      geoFits(model) &&
      MESH_KEYS.every((k, i) => M[k] === c.arrays[i])
    ) {
      const r0 = materials?.prepareModel?.(model) || null;
      pre = { r0 };
      const ps = r0
        ? parts.map((p, i) => {
            const r = r0[i];
            if (!r) return p;
            const q = { ...p };
            for (const k in r) if (r[k] !== undefined) q[k] = r[k];
            if (r.flags !== undefined && r.zone === undefined) q.zone = undefined;
            return q;
          })
        : parts;
      if (geoSignature(model, ps) === c.sig && geoPrint(M) === c.print) pre.g = c.g;
    }
  }
  if (pre?.g) return fromGeo(model, opts, materials, parts, pre.r0, pre.g, groups, gix, byId, pGroup);
  //
  const tPart = new Int32Array(nT).fill(-1);
  let covered = 0;
  parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null) {
      const a = Math.floor(p.start / 3),
        b = Math.min(nT, Math.floor((p.start + p.count) / 3));
      tPart.fill(i, a, b);
      covered += b - a;
    }
  });
  if (covered < nT)
    for (let t = 0; t < nT; t++)
      if (tPart[t] < 0) {
        const pid = M.partIds ? M.partIds[I0[t * 3]] : 0;
        tPart[t] = byId.get(pid) ?? 0;
      }
  // materials may rewrite per-part inputs before fitting
  const prepared = (pre ? pre.r0 : materials?.prepareModel?.(model)) || null;
  if (prepared || materials?.preparePart) {
    const bx = parts.map(() => [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]);
    if (materials.preparePart)
      for (let k = 0; k < nT * 3; k++) {
        const b = bx[tPart[(k / 3) | 0]],
          v = I0[k] * 3;
        for (let j = 0; j < 3; j++) {
          const q = M.positions[v + j];
          if (q < b[j]) b[j] = q;
          if (q > b[j + 3]) b[j + 3] = q;
        }
      }
    parts = parts.map((p, i) => {
      const b = bx[i],
        ok = b[0] <= b[3];
      const r = prepared
        ? prepared[i]
        : materials.preparePart(model, p, {
            index: i,
            center: ok ? [0, 1, 2].map((j) => (b[j] + b[j + 3]) / 2) : [0, 0, 0],
            half: ok ? [0, 1, 2].map((j) => (b[j + 3] - b[j]) / 2) : [0, 0, 0],
            modelBounds: model.bounds,
          });
      if (!r) return p;
      const q = { ...p };
      for (const k in r) if (r[k] !== undefined) q[k] = r[k];
      if (r.finishId !== undefined) q.fixedFinish = true;
      if (r.flags !== undefined && r.zone === undefined) q.zone = undefined;
      return q;
    });
  }
  //
  const setOf = new Int32Array(nP).fill(-1),
    sets = [];
  for (const s of M.instances || model.instances || []) {
    let mats = s.matrices || [];
    if (mats.length && typeof mats[0] !== 'number') mats = Float32Array.from(mats.flatMap((m) => Array.from(m)));
    const n = Math.floor(mats.length / 16);
    (s.parts || []).forEach((id) => {
      const k = byId.get(id);
      if (k !== undefined) {
        setOf[k] = sets.length;
        if (s.group) pGroup[k] = gOf(s.group);
      }
    });
    sets.push({ matrices: mats, copies: n, count: 0 });
  }
  //
  let owner = new Int32Array(nV0).fill(-1);
  const src = [];
  const dup = new Map();
  const remap = new Uint32Array(nT * 3);
  for (let t = 0, k = 0; t < nT; t++)
    for (let c = 0, p = tPart[t]; c < 3; c++, k++) {
      const v = I0[k],
        w = owner[v];
      if (w === p) remap[k] = v;
      else if (w < 0) {
        owner[v] = p;
        remap[k] = v;
      } else {
        const key = v * 1048576 + p;
        let d = dup.get(key);
        if (d === undefined) {
          d = nV0 + src.length / 2;
          src.push(v, p);
          dup.set(key, d);
        }
        remap[k] = d;
      }
    }
  const nV = nV0 + src.length / 2;
  const grow = (A, c, def, keep) => {
    if (keep && A instanceof Float32Array && nV === nV0 && A.length === nV * c) return A;
    const o = new Float32Array(nV * c);
    if (A) o.set(A.length > nV0 * c ? A.subarray(0, nV0 * c) : A);
    else o.fill(def);
    for (let i = 0; i < nV - nV0; i++) for (let j = 0; j < c; j++) o[(nV0 + i) * c + j] = o[src[i * 2] * c + j];
    return o;
  };
  if (nV > nV0) {
    const o = new Int32Array(nV);
    o.set(owner);
    for (let i = nV0; i < nV; i++) o[i] = src[(i - nV0) * 2 + 1];
    owner = o;
  }
  for (let i = 0; i < nV; i++) if (owner[i] < 0) owner[i] = 0;
  const P = nV > nV0 ? grow(M.positions, 3) : M.positions,
    N = nV > nV0 ? grow(M.normals, 3) : M.normals;
  const UV = grow(M.uvs, 2, 0),
    E = grow(M.edges, 1, 100, true),
    AO = grow(M.ao, 1, 1, true);
  //
  const pb = new Float32Array(nP * 10);
  for (let o = 0; o < nP * 10; o += 10) {
    pb[o] = pb[o + 1] = pb[o + 2] = pb[o + 6] = pb[o + 7] = 1e30;
    pb[o + 3] = pb[o + 4] = pb[o + 5] = pb[o + 8] = pb[o + 9] = -1e30;
  }
  for (let i = 0; i < nV;) {
    const w = owner[i],
      o = w * 10;
    let x0 = pb[o],
      y0 = pb[o + 1],
      z0 = pb[o + 2],
      x1 = pb[o + 3],
      y1 = pb[o + 4],
      z1 = pb[o + 5],
      u0 = pb[o + 6],
      v0 = pb[o + 7],
      u1 = pb[o + 8],
      v1 = pb[o + 9];
    for (; i < nV && owner[i] === w; i++) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        u = UV[i * 2],
        v = UV[i * 2 + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    pb[o] = x0;
    pb[o + 1] = y0;
    pb[o + 2] = z0;
    pb[o + 3] = x1;
    pb[o + 4] = y1;
    pb[o + 5] = z1;
    pb[o + 6] = u0;
    pb[o + 7] = v0;
    pb[o + 8] = u1;
    pb[o + 9] = v1;
  }
  //
  const ext = new Uint32Array(nV),
    fit = new Uint8Array(nP),
    flags = new Uint32Array(nP),
    pExt = new Uint32Array(nP);
  const fitMode = options.fitExtent ?? 'auto',
    fitAll = options.fitPlanar ?? !!materials?.fitPlanar;
  parts.forEach((p, i) => {
    let fl = zoneFlags(p.flags | 0, p.zone);
    if (!M.uvs) fl |= 1;
    const e = p.extent,
      o = i * 10 + 6;
    if (e && e[0] > 0 && e[1] > 0) {
      if (Math.max(e[0], e[1]) > 60 && Math.min(e[0], e[1]) > 12) fl |= 4;
      if (!(fl & 1) && fitMode !== 'off') {
        const tol = 0.01 + 0.005 * Math.max(e[0], e[1]);
        const inside = pb[o] >= -tol && pb[o + 1] >= -tol && pb[o + 2] <= e[0] + tol && pb[o + 3] <= e[1] + tol;
        const fills =
          pb[o] <= 0.1 * e[0] + tol &&
          pb[o + 1] <= 0.1 * e[1] + tol &&
          pb[o + 2] >= 0.9 * e[0] - tol &&
          pb[o + 3] >= 0.9 * e[1] - tol;
        if (fitMode === 'part' ? inside : fills && inside) {
          pExt[i] = half2(e[0], e[1]);
          fit[i] = 1;
        } else if (fitMode === 'auto') fit[i] = 2;
      }
    } else if (fitAll && fitMode === 'auto' && !(fl & 3)) fit[i] = 3;
    flags[i] = fl >>> 0;
  });
  for (let i = 0; i < nV; i++) ext[i] = pExt[owner[i]];
  const islands = fit.some((v) => v >= 2) ? fitIslands(nT, remap, UV, owner, nV, fit, ext, N) : 0;
  //
  const zones = (model.zones || []).filter((z) => z && ZONE_KINDS[z.kind] !== undefined && z.radius > 0 && z.center);
  const gBoxes = groups.map(() => [
    [1e30, 1e30, 1e30],
    [-1e30, -1e30, -1e30],
  ]);
  const growBox = (b, x, y, z) => {
    const v = [x, y, z];
    for (let j = 0; j < 3; j++) {
      if (v[j] < b[0][j]) b[0][j] = v[j];
      if (v[j] > b[1][j]) b[1][j] = v[j];
    }
  };
  const setBox = sets.map(() => [
    [1e30, 1e30, 1e30],
    [-1e30, -1e30, -1e30],
  ]);
  for (let i = 0; i < nP; i++) {
    const o = i * 10;
    if (pb[o] > pb[o + 3]) continue;
    const b = setOf[i] < 0 ? gBoxes[pGroup[i]] : setBox[setOf[i]];
    growBox(b, pb[o], pb[o + 1], pb[o + 2]);
    growBox(b, pb[o + 3], pb[o + 4], pb[o + 5]);
  }
  const setWorld = sets.map((s, k) => {
    //
    const b = [
        [1e30, 1e30, 1e30],
        [-1e30, -1e30, -1e30],
      ],
      [lo, hi] = setBox[k];
    if (lo[0] > hi[0]) return b;
    const [cx, cy, cz, r] = sphereOf(lo, hi);
    for (let c = 0; c < s.copies; c++) {
      const m = s.matrices,
        o = c * 16,
        sc = Math.max(
          Math.hypot(m[o], m[o + 1], m[o + 2]),
          Math.hypot(m[o + 4], m[o + 5], m[o + 6]),
          Math.hypot(m[o + 8], m[o + 9], m[o + 10]),
        );
      const x = m[o] * cx + m[o + 4] * cy + m[o + 8] * cz + m[o + 12],
        y = m[o + 1] * cx + m[o + 5] * cy + m[o + 9] * cz + m[o + 13],
        z = m[o + 2] * cx + m[o + 6] * cy + m[o + 10] * cz + m[o + 14];
      growBox(b, x - r * sc, y - r * sc, z - r * sc);
      growBox(b, x + r * sc, y + r * sc, z + r * sc);
    }
    return b;
  });
  for (let i = 0; i < nP; i++)
    if (setOf[i] >= 0) {
      const b = setWorld[setOf[i]];
      if (b[0][0] <= b[1][0]) {
        growBox(gBoxes[pGroup[i]], ...b[0]);
        growBox(gBoxes[pGroup[i]], ...b[1]);
      }
    }
  const outParts = parts.map((p, i) => {
    const g = groups[pGroup[i]],
      o = i * 10,
      lo = setOf[i] < 0 ? [pb[o], pb[o + 1], pb[o + 2]] : setWorld[setOf[i]][0],
      hi = setOf[i] < 0 ? [pb[o + 3], pb[o + 4], pb[o + 5]] : setWorld[setOf[i]][1];
    const zl = [];
    zones.forEach((z, k) => {
      if ((z.group || 'root') !== g && z.group !== '*') return;
      let d = 0;
      for (let j = 0; j < 3; j++) {
        const q = Math.max(lo[j] - z.center[j], 0, z.center[j] - hi[j]);
        d += q * q;
      }
      d = Math.sqrt(d);
      if (d < z.radius) zl.push([k, (z.strength ?? 1) * (1 - (0.8 * d) / z.radius)]);
    });
    zl.sort((a, b) => b[1] - a[1]);
    const em = typeof p.emit === 'number' ? [p.emit, p.emit, p.emit] : p.emit || [0, 0, 0];
    return {
      local: i,
      id: p.id ?? i,
      name: p.name,
      role: p.role ?? null,
      roleId: roleId(p.role),
      group: g,
      groupIndex: pGroup[i],
      ...partExtras(p, flags[i]),
      finish: p.finish,
      finishId: p.fixedFinish ? p.finishId >>> 0 : resolveFinish(materials, p.finish, p.finishId),
      flags: flags[i],
      tint: p.tint || [1, 1, 1],
      emit: [em[0] / Math.PI, em[1] / Math.PI, em[2] / Math.PI],
      age: p.age ?? 0.4,
      contact: p.contact ?? 0,
      seed: p.seed ?? 0.5,
      zones: zl.slice(0, MAX_ZONES).map((z) => z[0]),
    };
  });
  //
  const ranges = [{ set: -1, start: 0, count: 0, copies: 1 }];
  for (let k = 0; k < sets.length; k++)
    ranges.push({ set: k, start: 0, count: 0, copies: sets[k].copies, matrices: sets[k].matrices });
  if (sets.length) for (let t = 0; t < nT; t++) ranges[setOf[tPart[t]] + 1].count += 3;
  else ranges[0].count = nT * 3;
  let off = 0;
  for (const r of ranges) {
    r.start = off;
    off += r.count;
    r.fill = r.start;
  }
  const idx = sets.length ? new Uint32Array(nT * 3) : remap;
  if (!sets.length) ranges[0].fill = nT * 3;
  else
    for (let t = 0; t < nT; t++) {
      const r = ranges[setOf[tPart[t]] + 1],
        o = r.fill;
      idx[o] = remap[t * 3];
      idx[o + 1] = remap[t * 3 + 1];
      idx[o + 2] = remap[t * 3 + 2];
      r.fill += 3;
    }
  const ab = new ArrayBuffer(nV * ATTR * 4),
    af = new Float32Array(ab),
    au = new Uint32Array(ab);
  for (let i = 0; i < nV; i++) {
    const o = i * ATTR,
      p = owner[i];
    af[o] = UV[i * 2];
    af[o + 1] = UV[i * 2 + 1];
    af[o + 2] = E[i];
    au[o + 3] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    au[o + 4] = p;
    au[o + 5] = ext[i];
    au[o + 6] = aoq(AO[i], pGroup[p]);
  }
  if (options.keepGeo)
    return {
      nV,
      idx,
      P: P instanceof Float32Array ? P.slice() : Float32Array.from(P),
      attr: au,
      pb,
      islands,
      count: ranges[0].count,
      ranges: ranges.filter((r) => r.count && r.copies),
      groups,
    };
  return {
    model,
    groups,
    gix,
    byId,
    nV,
    idx,
    P: P instanceof Float32Array ? P.slice() : Float32Array.from(P),
    attr: au,
    zones,
    outParts,
    islands,
    ranges: ranges.filter((r) => r.count && r.copies),
    spheres: gBoxes.map((b) => (b[0][0] > b[1][0] ? null : sphereOf(b[0], b[1]))),
    doubleSided: !!opts.doubleSided,
  };
}

function fromGeo(model, opts, materials, parts, prepared, G, groups, gix, byId, pGroup) {
  if (prepared)
    parts = parts.map((p, i) => {
      const r = prepared[i];
      if (!r) return p;
      const q = { ...p };
      for (const k in r) if (r[k] !== undefined) q[k] = r[k];
      if (r.finishId !== undefined) q.fixedFinish = true;
      if (r.flags !== undefined && r.zone === undefined) q.zone = undefined;
      return q;
    });
  const pb = G.pb,
    nP = parts.length,
    flags = new Uint32Array(nP);
  parts.forEach((p, i) => {
    let fl = zoneFlags(p.flags | 0, p.zone);
    const e = p.extent;
    if (e && e[0] > 0 && e[1] > 0 && Math.max(e[0], e[1]) > 60 && Math.min(e[0], e[1]) > 12) fl |= 4;
    flags[i] = fl >>> 0;
  });
  const zones = (model.zones || []).filter((z) => z && ZONE_KINDS[z.kind] !== undefined && z.radius > 0 && z.center);
  const gBoxes = groups.map(() => [
    [1e30, 1e30, 1e30],
    [-1e30, -1e30, -1e30],
  ]);
  for (let i = 0; i < nP; i++) {
    const o = i * 10;
    if (pb[o] > pb[o + 3]) continue;
    const b = gBoxes[pGroup[i]];
    for (let j = 0; j < 3; j++) {
      if (pb[o + j] < b[0][j]) b[0][j] = pb[o + j];
      if (pb[o + 3 + j] > b[1][j]) b[1][j] = pb[o + 3 + j];
    }
  }
  const outParts = parts.map((p, i) => {
    const g = groups[pGroup[i]],
      o = i * 10,
      lo = [pb[o], pb[o + 1], pb[o + 2]],
      hi = [pb[o + 3], pb[o + 4], pb[o + 5]],
      zl = [];
    zones.forEach((z, k) => {
      if ((z.group || 'root') !== g && z.group !== '*') return;
      let d = 0;
      for (let j = 0; j < 3; j++) {
        const q = Math.max(lo[j] - z.center[j], 0, z.center[j] - hi[j]);
        d += q * q;
      }
      d = Math.sqrt(d);
      if (d < z.radius) zl.push([k, (z.strength ?? 1) * (1 - (0.8 * d) / z.radius)]);
    });
    zl.sort((a, b) => b[1] - a[1]);
    const em = typeof p.emit === 'number' ? [p.emit, p.emit, p.emit] : p.emit || [0, 0, 0];
    return {
      local: i,
      id: p.id ?? i,
      name: p.name,
      role: p.role ?? null,
      roleId: roleId(p.role),
      group: g,
      groupIndex: pGroup[i],
      ...partExtras(p, flags[i]),
      finish: p.finish,
      finishId: p.fixedFinish ? p.finishId >>> 0 : resolveFinish(materials, p.finish, p.finishId),
      flags: flags[i],
      tint: p.tint || [1, 1, 1],
      emit: [em[0] / Math.PI, em[1] / Math.PI, em[2] / Math.PI],
      age: p.age ?? 0.4,
      contact: p.contact ?? 0,
      seed: p.seed ?? 0.5,
      zones: zl.slice(0, MAX_ZONES).map((z) => z[0]),
    };
  });
  return {
    ch: G.ch,
    model,
    groups,
    gix,
    byId,
    nV: G.nV,
    idx: G.idx,
    P: G.P,
    attr: G.attr,
    zones,
    outParts,
    islands: G.islands,
    ranges: G.count ? [{ set: -1, start: 0, count: G.count, copies: 1, fill: G.count }] : [],
    spheres: gBoxes.map((b) => (b[0][0] > b[1][0] ? null : sphereOf(b[0], b[1]))),
    doubleSided: !!opts.doubleSided,
  };
}
