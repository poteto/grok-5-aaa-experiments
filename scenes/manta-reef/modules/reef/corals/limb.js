import { vert } from './emit.js';
import { q8, s8 } from './mesh.js';
import { sstep } from './util.js';

export function carry(branches) {
  let tot = 0;
  for (const b of branches) tot += b.p.length / 3;
  const buf = new Float32Array(tot * 2);
  let at = 0;
  for (const b of branches) {
    const n = b.p.length / 3;
    b.load = buf.subarray(at, at + n);
    b.far = buf.subarray(at + tot, at + tot + n);
    at += n;
  }
  for (let q = branches.length - 1; q >= 0; q--) {
    const b = branches[q],
      n = b.p.length / 3;
    if (n < 2) continue;
    let c = 0,
      f = 0;
    for (let k = n - 1; k >= 0; k--) {
      c += b.load[k] + (k === n - 1 ? 1 : 0);
      f = Math.max(f + 1, b.far[k]);
      b.load[k] = c;
      b.far[k] = f;
    }
    if (b.parent >= 0) {
      const p = branches[b.parent],
        at = Math.min(b.at, p.load.length - 1);
      p.load[at] += c * (b.life ? 0.35 : 1);
      p.far[at] = Math.max(p.far[at], f);
    }
  }
}

const byKids = (a, b) => b.kids - a.kids || a.id - b.id;
export function gather(branches, spacing, height) {
  const hubs = [],
    roots = [];
  for (let q = 0; q < branches.length; q++) {
    const b = branches[q];
    if (b.parent < 0 && !b.runner && b.p.length >= 9) roots.push(b);
  }
  roots.sort(byKids);
  const sp2 = spacing * spacing * 1.000001;
  for (let m = 0; m < roots.length; m++) {
    const b = roots[m],
      p = b.p,
      x = p[0],
      y = p[1],
      z = p[2];
    let hub = null;
    for (let q = 0; q < hubs.length; q++) {
      const h = hubs[q];
      if (!(Math.abs(h[1] - y) < 0.1)) continue;
      const ex = h[0] - x,
        ez = h[2] - z;
      if (ex * ex + ez * ez <= sp2 && Math.hypot(ex, ez) < spacing) {
        hub = h;
        break;
      }
    }
    if (!hub) {
      hubs.push([x, y, z, b]);
      b.crowd = 0;
      continue;
    }
    hub[3].crowd += b.kids;
    for (let k = 0; k < p.length; k += 3) {
      const w = 0.7 * (1 - sstep(0, height, Math.hypot(p[k] - x, p[k + 1] - y, p[k + 2] - z)));
      if (w <= 0) break;
      p[k] += (hub[0] - x) * w;
      p[k + 1] += (hub[1] - y) * w;
      p[k + 2] += (hub[2] - z) * w;
    }
  }
}

let TMP = new Float64Array(1024);
const BEND = [];
function bendOf(n) {
  let B = BEND[n];
  if (!B) {
    B = BEND[n] = new Float64Array(n);
    for (let k = 1; k < n - 1; k++) B[k] = Math.sin(Math.pow(k / (n - 1), 0.8) * Math.PI);
  }
  return B;
}
export function curve(branches, bend, passes = 3) {
  for (const b of branches) {
    const p = b.p,
      n = p.length / 3;
    if (b.parent >= 0) {
      const par = branches[b.parent].p,
        o = Math.min(b.at, par.length / 3 - 1) * 3;
      const dx = par[o] - p[0],
        dy = par[o + 1] - p[1],
        dz = par[o + 2] - p[2];
      for (let k = 0; k < n; k++) {
        const w = 1 - 0.5 * (k / Math.max(1, n - 1));
        p[k * 3] += dx * w;
        p[k * 3 + 1] += dy * w;
        p[k * 3 + 2] += dz * w;
      }
    }
    if (n < 4) continue;
    const len3 = p.length;
    if (TMP.length < len3) TMP = new Float64Array(len3 * 2);
    const tmp = TMP;
    for (let it = 0; it < passes; it++) {
      for (let k = 0; k < len3; k++) tmp[k] = p[k];
      for (let k = 3; k < (n - 1) * 3; k++) p[k] = 0.5 * tmp[k] + 0.25 * (tmp[k - 3] + tmp[k + 3]);
    }
    if (b.runner) continue;
    const e = (n - 1) * 3,
      cx = p[e] - p[0],
      cy = p[e + 1] - p[1],
      cz = p[e + 2] - p[2];
    const len = Math.hypot(cx, cy, cz) || 1,
      hl = Math.hypot(cx, cz) || 1;
    const a = bend * len * (0.7 + 0.6 * ((b.tone * 31.7) % 1)) * sstep(3, 12, n);
    const out = 0.5 + 0.5 * (hl / len),
      an = b.tone * 97,
      sx = Math.cos(an) * 0.3,
      sz = Math.sin(an) * 0.3;
    const bx = (cx / hl) * (cy / len) * out + sx,
      bz = (cz / hl) * (cy / len) * out + sz,
      by = -(hl / len) * 0.6;
    const B = bendOf(n);
    for (let k = 1; k < n - 1; k++) {
      const w = B[k] * a;
      p[k * 3] += bx * w;
      p[k * 3 + 1] += by * w;
      p[k * 3 + 2] += bz * w;
    }
  }
}

const A4 = new Float64Array(4),
  CS = new Float64Array(128);
export function limb(M, s, P, R, n, sides, attr, cone, twist, dome = 0, wob = 0, flat = 1) {
  const v0 = M.nv;
  let tx = P[3] - P[0],
    ty = P[4] - P[1],
    tz = P[5] - P[2];
  const l0 = Math.hypot(tx, ty, tz);
  const up = Math.abs(ty) >= 0.9 * l0;
  let bx = up ? 1 : tz,
    by = 0,
    bz = up ? 0 : -tx;
  let sl = 0.3,
    cx = 0,
    cy = 0,
    cz = 0;
  const rings = n + dome;
  M.reserve(rings * sides + 1, (rings - 1) * sides * 6 + sides * 3);
  for (let i = 0; i < sides; i++) {
    const an = (i / sides) * 6.283185 + twist;
    CS[i * 2] = Math.cos(an);
    CS[i * 2 + 1] = Math.sin(an);
  }
  const F = M.F,
    W = M.W,
    bare = M.bare;
  const sx = s.x,
    sy = s.y,
    sz = s.z,
    ux = s.ux,
    uy = s.uy,
    uz = s.uz,
    ax = s.ax,
    ay = s.ay,
    az = s.az,
    vx = s.vx,
    vy = s.vy,
    vz = s.vz;
  const can = (s8(M.canopy) & 255) << 24,
    soft = (s8(M.soft) & 255) << 24;
  const uvw = ((M.uvs * 1000) & 0xffff) | ((M.extra * 32767) << 16),
    idw = (M.col | (M.mat << 16) | (M.fade << 24)) >>> 0;
  let o8 = v0 * 8,
    aw = 0,
    nl = 1,
    seg = l0 || 1;
  const o = (n - 1) * 3,
    rt = R[n - 1];
  for (let k = 0; k < rings; k++) {
    let x,
      y,
      z,
      r,
      slope = 0,
      kk = k;
    if (k < n) {
      const q = k * 3,
        a = k > 0 ? q - 3 : 0,
        b = k < n - 1 ? q + 3 : q;
      tx = P[b] - P[a];
      ty = P[b + 1] - P[a + 1];
      tz = P[b + 2] - P[a + 2];
      let l = n > 1 && (k === 0 || (k === n - 1 && (!bare || n === 2))) ? seg : Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      const d = bx * tx + by * ty + bz * tz;
      bx -= tx * d;
      by -= ty * d;
      bz -= tz * d;
      l = Math.hypot(bx, by, bz) || 1;
      bx /= l;
      by /= l;
      bz /= l;
      cx = ty * bz - tz * by;
      cy = tz * bx - tx * bz;
      cz = tx * by - ty * bx;
      x = P[q];
      y = P[q + 1];
      z = P[q + 2];
      r = R[k];
      if (!bare) {
        attr(k, A4);
        aw = q8(A4[0]) | (q8(A4[1]) << 8) | (q8(A4[2]) << 16) | (q8(A4[3]) << 24);
        if (k < n - 1) {
          if (k > 0) seg = Math.hypot(P[q + 3] - x, P[q + 4] - y, P[q + 5] - z) || 1;
          sl = Math.max(-1, Math.min(1.5, (r - R[k + 1]) / seg));
          slope = sl;
        } else slope = Math.max(sl, 0.3);
        nl = 1 / Math.sqrt(1 + slope * slope);
      }
    } else {
      const th = ((k - n + 1) / (dome + 0.6)) * 1.5708,
        f = Math.sin(th) * rt * cone;
      x = P[o] + tx * f;
      y = P[o + 1] + ty * f;
      z = P[o + 2] + tz * f;
      r = rt * Math.cos(th);
      kk = n - 1;
      if (!bare) {
        slope = Math.min(3, Math.tan(th) / cone);
        nl = 1 / Math.sqrt(1 + slope * slope);
      }
    }
    for (let i = 0; i < sides; i++, o8 += 8) {
      const ca = CS[i * 2],
        sa = CS[i * 2 + 1];
      const w = wob ? 1 + wob * Math.sin(((i / sides) * 6.283185 + twist) * 2 + kk * 1.3 + twist * 5) : 1;
      const u = x + (bx * ca * flat + cx * sa) * r * w,
        h = y + (by * ca * flat + cy * sa) * r * w,
        v = z + (bz * ca * flat + cz * sa) * r * w;
      F[o8] = sx + ux * u + ax * h + vx * v;
      F[o8 + 1] = sy + uy * u + ay * h + vy * v;
      F[o8 + 2] = sz + uz * u + az * h + vz * v;
      if (bare) continue;
      const nu = (bx * ca + cx * sa + tx * slope) * nl,
        nh = (by * ca + cy * sa + ty * slope) * nl,
        nv = (bz * ca + cz * sa + tz * slope) * nl;
      const nw =
        (s8(ux * nu + ax * nh + vx * nv) & 255) |
        ((s8(uy * nu + ay * nh + vy * nv) & 255) << 8) |
        ((s8(uz * nu + az * nh + vz * nv) & 255) << 16);
      W[o8 + 3] = nw | can;
      W[o8 + 4] = uvw;
      W[o8 + 5] = aw;
      W[o8 + 6] = nw | soft;
      W[o8 + 7] = idw;
    }
  }
  const ext = rt * cone;
  M.nv = v0 + rings * sides;
  const t = vert(
    M,
    s,
    P[o] + tx * ext,
    P[o + 1] + ty * ext,
    P[o + 2] + tz * ext,
    tx,
    ty,
    tz,
    0,
    0,
    A4[0],
    A4[1],
    A4[2],
    A4[3],
  );
  if (bare) return v0;
  const I = M.I;
  let q = M.ni;
  for (let k = 0; k < rings - 1; k++) {
    const base = v0 + k * sides;
    for (let i = 0; i < sides; i++) {
      const a = base + i,
        b = i + 1 < sides ? a + 1 : base;
      I[q] = a;
      I[q + 1] = b;
      I[q + 2] = b + sides;
      I[q + 3] = a;
      I[q + 4] = b + sides;
      I[q + 5] = a + sides;
      q += 6;
    }
  }
  const last = v0 + (rings - 1) * sides;
  for (let i = 0; i < sides; i++) {
    I[q] = last + i;
    I[q + 1] = last + (i + 1 < sides ? i + 1 : 0);
    I[q + 2] = t;
    q += 3;
  }
  M.ni = q;
  return v0;
}
