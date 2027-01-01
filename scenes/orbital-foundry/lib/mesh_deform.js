//
import { ATTR, oct, aoq, resolveFinish, roleId, partExtras, zoneFlags } from './mesh_geom.js';
import { createSoft, commitSoft } from './soft_draw.js';

const TUBE = 10; //

function hashStr(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 8) / 16777216;
}

export function createDeformer(d, materials, index) {
  if (d.softGeom) return createSoft(d, materials, index);
  let kind = d.kind || (d.indices ? 'mesh' : 'tube');
  if (kind !== 'tube' && kind !== 'strap') kind = 'mesh';
  const dynamic = !!d.dynamic;
  const cap = Math.max(1, (dynamic ? d.maxVertices || d.count : d.count || d.maxVertices) | 0);
  const ring = kind === 'tube' ? TUBE + 1 : kind === 'strap' ? 8 : 1;
  const nV = cap * ring;
  let nI, idx;
  if (kind === 'mesh') {
    nI = dynamic
      ? Math.max(d.maxIndices || cap * 6, d.indices ? d.indices.length : 0)
      : d.indices
        ? d.indices.length
        : 0;
    nI = Math.max(3, Math.ceil(nI / 3) * 3);
    idx = new Uint32Array(nI);
    if (d.indices) for (let i = 0; i < d.indices.length; i++) idx[i] = d.indices[i] < cap ? d.indices[i] : 0;
  } else {
    const quads = kind === 'tube' ? TUBE : 4;
    idx = new Uint32Array(Math.max(0, cap - 1) * quads * 6);
    let o = 0;
    for (let i = 0; i < cap - 1; i++)
      for (let q = 0; q < quads; q++) {
        const a = i * ring + (kind === 'tube' ? q : q * 2),
          b = a + 1,
          c = a + ring,
          e = b + ring;
        idx[o++] = a;
        idx[o++] = b;
        idx[o++] = c;
        idx[o++] = b;
        idx[o++] = e;
        idx[o++] = c;
      }
  }
  const ab = new ArrayBuffer(nV * ATTR * 4),
    af = new Float32Array(ab),
    au = new Uint32Array(ab);
  for (let i = 0; i < nV; i++) {
    af[i * ATTR + 2] = 100;
    au[i * ATTR + 6] = aoq(1, 0);
  }
  const em = typeof d.emit === 'number' ? [d.emit, d.emit, d.emit] : d.emit || [0, 0, 0];
  const finish =
    d.finish ?? d.finishId ?? (kind === 'tube' ? 'carbon' : kind === 'strap' ? 'paint-safety' : 'mli-cloth');
  const flags = (d.flags ?? 8) | (kind === 'tube' ? 2 : 0) | (dynamic && !d.uvs ? 1 : 0);
  const h = {
    id: d.id,
    kind,
    index,
    cap,
    ring,
    nV,
    idx,
    af,
    au,
    dynamic,
    desc: d,
    indexCount: dynamic && !d.indices ? 0 : kind === 'mesh' ? Math.floor(d.indices.length / 3) * 3 : idx.length,
    radius: d.radius ?? 0.05,
    width: d.width ?? 0.1,
    thickness: d.thickness ?? Math.max(0.002, (d.width ?? 0.1) * 0.1),
    doubleSided: d.doubleSided ?? kind === 'mesh',
    castShadow: d.castShadow ?? true,
    pos: new Float32Array(nV * 3),
    prev: new Float32Array(nV * 4),
    nrm: new Float32Array(kind === 'mesh' ? cap * 3 : 0),
    C: new Float32Array(kind === 'mesh' ? 0 : cap * 9),
    anchor: [0, 0, 0],
    sphere: [0, 0, 0, 0],
    visible: false,
    dirty: false,
    idirty: false,
    uvReady: false,
    part: {
      ...partExtras(d, zoneFlags(flags, d.zone)),
      local: 0,
      groupIndex: 0,
      finishId: resolveFinish(materials, finish, d.finishId),
      flags: zoneFlags(flags, d.zone),
      roleId: roleId(d.role),
      tint: d.tint || [1, 1, 1],
      emit: em.map((v) => v / Math.PI),
      age: d.age ?? 0.4,
      contact: d.contact ?? 0,
      seed: hashStr(d.id ?? index),
      zones: [],
      deform: true,
    },
  };
  if (kind === 'mesh' && d.uvs) {
    for (let i = 0; i < cap; i++) {
      af[i * ATTR] = d.uvs[i * 2] || 0;
      af[i * ATTR + 1] = d.uvs[i * 2 + 1] || 0;
    }
    h.uvReady = true;
  }
  return h;
}

//
function curveFrames(P, n, F, stride, out, rot) {
  let px = 0,
    py = 0,
    pz = 0,
    lx = 1,
    ly = 0,
    lz = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(n - 1, i + 1) * 3,
      o = i * 9;
    let tx = P[b] - P[a],
      ty = P[b + 1] - P[a + 1],
      tz = P[b + 2] - P[a + 2];
    let l = Math.hypot(tx, ty, tz);
    if (l > 1e-9) {
      tx /= l;
      ty /= l;
      tz /= l;
      lx = tx;
      ly = ty;
      lz = tz;
    } else {
      tx = lx;
      ty = ly;
      tz = lz;
    }
    let nx = px,
      ny = py,
      nz = pz;
    if (F) {
      if (rot) {
        //
        const qx = F[i * 4],
          qy = F[i * 4 + 1],
          qz = F[i * 4 + 2],
          qw = F[i * 4 + 3];
        nx = 2 * (qx * qy - qw * qz);
        ny = 1 - 2 * (qx * qx + qz * qz);
        nz = 2 * (qy * qz + qw * qx);
      } else {
        nx = F[i * stride];
        ny = F[i * stride + 1];
        nz = F[i * stride + 2];
      }
    } else if (i === 0) {
      if (Math.abs(ty) < 0.9) {
        ny = 1;
      } else {
        nx = 1;
      }
    }
    let d = nx * tx + ny * ty + nz * tz;
    nx -= d * tx;
    ny -= d * ty;
    nz -= d * tz;
    l = Math.hypot(nx, ny, nz);
    if (!(l > 1e-5)) {
      nx = Math.abs(ty) < 0.9 ? 0 : 1;
      ny = 1 - nx;
      nz = 0;
      d = nx * tx + ny * ty;
      nx -= d * tx;
      ny -= d * ty;
      nz = -d * tz;
      l = Math.hypot(nx, ny, nz);
    }
    nx /= l;
    ny /= l;
    nz /= l;
    px = nx;
    py = ny;
    pz = nz;
    out[o] = tx;
    out[o + 1] = ty;
    out[o + 2] = tz;
    out[o + 3] = nx;
    out[o + 4] = ny;
    out[o + 5] = nz;
    out[o + 6] = ty * nz - tz * ny;
    out[o + 7] = tz * nx - tx * nz;
    out[o + 8] = tx * ny - ty * nx; //
  }
}

function sweep(h, P, n, F, dst, ds, cur) {
  const C = h.C,
    A = h.anchor;
  let stride = 3,
    rot = false;
  if (F && F.length) {
    const per = F.length / h.cap;
    if (per === 4) rot = true;
    else if (per === 9 || per === 12 || per === 16 || per === 6) stride = per;
  } else F = null;
  curveFrames(P, n, F, stride, C, rot);
  const tube = h.kind === 'tube',
    r = h.radius,
    hw = h.width / 2,
    ht = h.thickness / 2;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 9,
      cx = P[i * 3] - A[0],
      cy = P[i * 3 + 1] - A[1],
      cz = P[i * 3 + 2] - A[2];
    if (i) len += Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2], P[i * 3 + 2] - P[i * 3 - 1]);
    const nx = C[o + 3],
      ny = C[o + 4],
      nz = C[o + 5],
      bx = C[o + 6],
      by = C[o + 7],
      bz = C[o + 8];
    for (let k = 0; k < h.ring; k++) {
      const v = i * h.ring + k;
      let cn, cb, an, ab2, w;
      if (tube) {
        const t = (k / TUBE) * Math.PI * 2;
        cn = Math.cos(t);
        cb = Math.sin(t);
        an = cn * r;
        ab2 = cb * r;
        w = t * r;
      } else {
        //
        const q = k >> 1,
          s = k & 1 ? 1 : -1;
        cn = q === 0 ? 1 : q === 2 ? -1 : 0;
        cb = q === 1 ? 1 : q === 3 ? -1 : 0;
        const en = cn || -cb * s,
          eb = cb || cn * s;
        an = en * ht;
        ab2 = eb * hw;
        w = q + s * (cn ? hw : ht);
      }
      dst[v * ds] = cx + nx * an + bx * ab2;
      dst[v * ds + 1] = cy + ny * an + by * ab2;
      dst[v * ds + 2] = cz + nz * an + bz * ab2;
      if (cur) {
        h.au[v * ATTR + 3] = oct(nx * cn + bx * cb, ny * cn + by * cb, nz * cn + bz * cb);
        if (!h.uvReady) {
          h.af[v * ATTR] = len;
          h.af[v * ATTR + 1] = w;
        }
      }
    }
  }
}

function meshNormals(h, n) {
  const P = h.pos,
    N = h.nrm,
    I = h.idx;
  N.fill(0, 0, n * 3);
  for (let k = 0; k < h.indexCount; k += 3) {
    const a = I[k] * 3,
      b = I[k + 1] * 3,
      c = I[k + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let i = 0; i < n; i++) h.au[i * ATTR + 3] = oct(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
}

function meshUV(h, n) {
  //
  const P = h.pos,
    N = h.nrm;
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < n * 3; i += 3) {
    x += N[i];
    y += N[i + 1];
    z += N[i + 2];
  }
  let l = Math.hypot(x, y, z) || 1;
  x /= l;
  y /= l;
  z /= l;
  let a = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let t = [a[1] * z - a[2] * y, a[2] * x - a[0] * z, a[0] * y - a[1] * x];
  l = Math.hypot(...t) || 1;
  t = t.map((v) => v / l);
  const b = [y * t[2] - z * t[1], z * t[0] - x * t[2], x * t[1] - y * t[0]];
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    h.af[i * ATTR] = P[o] * t[0] + P[o + 1] * t[1] + P[o + 2] * t[2];
    h.af[i * ATTR + 1] = P[o] * b[0] + P[o + 1] * b[1] + P[o + 2] * b[2];
  }
}

export function updateDeformer(h, P, Q, F, dyn, visible = true) {
  h.visible = visible !== false && !!P;
  if (!h.visible) return;
  let n = Math.min(h.cap, dyn && dyn.count != null ? dyn.count : h.desc.count || h.cap, Math.floor(P.length / 3));
  if (h.kind === 'mesh') {
    if (dyn && dyn.indices) {
      const c = Math.floor(Math.min(h.idx.length, dyn.indexCount ?? dyn.indices.length) / 3) * 3;
      for (let i = 0; i < c; i++) {
        const v = dyn.indices[i];
        h.idx[i] = v < n ? v : 0;
      }
      h.indexCount = c;
      h.idirty = true;
    } else if (dyn && dyn.indexCount != null) h.indexCount = Math.floor(Math.min(h.idx.length, dyn.indexCount) / 3) * 3;
  } else h.indexCount = Math.max(0, n - 1) * (h.kind === 'tube' ? TUBE : 4) * 6;
  if (n < 1 || !h.indexCount) {
    h.visible = false;
    return;
  }
  //
  const A = h.anchor;
  for (let j = 0; j < 3; j++) A[j] = Math.round(P[j] / 64) * 64;
  let lo0 = 1e30,
    lo1 = 1e30,
    lo2 = 1e30,
    hi0 = -1e30,
    hi1 = -1e30,
    hi2 = -1e30;
  for (let i = 0; i < n * 3; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < lo0) lo0 = x;
    if (x > hi0) hi0 = x;
    if (y < lo1) lo1 = y;
    if (y > hi1) hi1 = y;
    if (z < lo2) lo2 = z;
    if (z > hi2) hi2 = z;
  }
  const pad = h.kind === 'tube' ? h.radius : h.kind === 'strap' ? h.width + h.thickness : 0;
  h.sphere = [(lo0 + hi0) / 2, (lo1 + hi1) / 2, (lo2 + hi2) / 2, Math.hypot(hi0 - lo0, hi1 - lo1, hi2 - lo2) / 2 + pad];
  const R = Q && Q.length >= n * 3 ? Q : P;
  h.react = h.dynamic && R === P ? 0.8 : h.dynamic ? 0.3 : 0;
  const T = dyn && dyn.temp;
  if (h.kind === 'mesh') {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++) {
        h.pos[i * 3 + j] = P[i * 3 + j] - A[j];
        h.prev[i * 4 + j] = R[i * 3 + j] - A[j];
      }
    meshNormals(h, n);
    if (!h.uvReady && !h.dynamic) {
      meshUV(h, n);
      h.uvReady = true;
    }
  } else {
    sweep(h, P, n, F, h.pos, 3, true);
    sweep(h, R, n, F, h.prev, 4, false);
    h.uvReady = true;
  }
  if (T != null)
    for (let i = 0; i < n; i++) {
      const k = typeof T === 'number' ? T : Math.max(0, T[i] || 0);
      for (let r = 0; r < h.ring; r++) h.prev[(i * h.ring + r) * 4 + 3] = k;
    }
  else if (h.hadTemp) for (let i = 0; i < n * h.ring; i++) h.prev[i * 4 + 3] = 0;
  h.hadTemp = T != null;
  h.dirty = true;
}
