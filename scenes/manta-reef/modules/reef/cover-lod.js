export const LOD = {
  on: true,
  far: 16,
  tol: 0.014,
  twigs: 0.58,
  shoots: 0.5,
  widen: 1.65,
  twigLen: 0.17,
  minTris: 600,
  gain: 0.85,
  cell: 0.05,
  small: 0,
  stub: 0.12,
  span: 8,
};

export const LOD2 = {
  on: true,
  far: 30,
  tol: 0.04,
  twigs: 0.35,
  shoots: 0.25,
  widen: 2.1,
  twigLen: 0.3,
  minTris: 300,
  gain: 0.85,
  cell: 0.12,
  small: 0.18,
  stub: 0.25,
  span: 16,
};

export function farSeen(film, o = LOD, n = 48) {
  const cams = [];
  for (let i = 0; i < n; i++) {
    const c = film.cameraAt(((i + 0.5) / n) * film.DURATION),
      p = c.position,
      t = c.target;
    let fx = t[0] - p[0],
      fy = t[1] - p[1],
      fz = t[2] - p[2];
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    cams.push([p[0], p[1], p[2], fx, fy, fz, rx, rz, -rz * fy, rz * fx - rx * fz, rx * fy, ty, (ty * 16) / 9]);
  }
  return (x, y, z, pad = 4) => {
    for (const c of cams) {
      const dx = x - c[0],
        dy = y - c[1],
        dz = z - c[2],
        f = dx * c[3] + dy * c[4] + dz * c[5];
      if (
        f > 0 &&
        dx * dx + dy * dy + dz * dz > o.far * o.far &&
        Math.abs(dx * c[6] + dz * c[7]) < f * c[12] + pad &&
        Math.abs(dx * c[8] + dy * c[9] + dz * c[10]) < f * c[11] + pad
      )
        return true;
    }
    return false;
  };
}

const width = (n) => (n / Math.PI) * Math.sin(Math.PI / n);
let C = new Float64Array(4 * 512),
  keep = new Int32Array(512);

function hash01(i) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function lighten(r, o = LOD, skip = null) {
  const I = r.i,
    ni = I.length;
  if (ni < o.minTris * 3) return null;
  const F = new Float32Array(r.v),
    W = new Uint32Array(r.v),
    S = new Int8Array(r.v),
    nv = F.length >> 3;
  const out = new ArrayBuffer(nv * 32),
    OF = new Float32Array(out),
    OW = new Uint32Array(out),
    OS = new Int8Array(out);
  const OI = new Uint32Array(ni);
  let ov = 0,
    oi = 0;
  let map = null;
  const grid = o.cell ? new Map() : null,
    acc = o.cell ? new Float32Array(nv * 4) : null;
  let ng = 0;
  const gid = o.cell ? new Int32Array(nv) : null;
  const put = (v) => {
    const a = v * 8,
      b = ov * 8;
    for (let k = 0; k < 8; k++) OW[b + k] = W[a + k];
    return ov++;
  };
  const twigK = Math.min(o.widen, (1 / Math.sqrt(o.twigs)) * 0.5 + 0.5 / o.twigs),
    shootK = Math.min(o.widen, (1 / Math.sqrt(o.shoots)) * 0.5 + 0.5 / o.shoots);
  let t = 0;
  while (t < ni) {
    const t0 = t;
    let a = I[t],
      b = a;
    for (; t < ni; t += 3) {
      const x = I[t],
        y = I[t + 1],
        z = I[t + 2];
      const m0 = x < y ? (x < z ? x : z) : y < z ? y : z,
        m1 = x > y ? (x > z ? x : z) : y > z ? y : z;
      if (t > t0 && (m0 > b || m1 < a)) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    const cnt = b - a + 1,
      nt = (t - t0) / 3;
    let s = 0,
      rings = 0,
      cap = false;
    if (S[a * 32 + 15] > 0 && I[t0] === a && I[t0 + 1] === a + 1) {
      if (cnt === 4 && nt === 3 && I[t0 + 2] === a + 3) {
        s = 3;
        rings = 1;
        cap = true;
      } else {
        const s0 = I[t0 + 2] - a - 1;
        if (s0 >= 3 && s0 <= 16) {
          const rg = Math.floor(cnt / s0),
            ex = cnt - rg * s0;
          if (rg >= 2 && ex <= 1 && nt === (rg - 1) * s0 * 2 + (ex ? s0 : 0)) {
            s = s0;
            rings = rg;
            cap = ex === 1;
          }
        }
      }
    }
    const id = W[a * 8 + 7];
    if (skip && skip.has(id & 0xffff)) continue;
    if (!s && grid) {
      grid.clear();
      const ox = F[a * 8],
        oy = F[a * 8 + 1],
        oz = F[a * 8 + 2];
      let ext = 0;
      for (let v = a; v <= b; v += 4) ext = Math.max(ext, Math.abs(F[v * 8] - ox), Math.abs(F[v * 8 + 2] - oz));
      const inv = 1 / Math.min(o.cell, Math.max(0.02, ext * 0.3));
      if (!map) map = new Int32Array(nv).fill(-1);
      for (let e = t0; e < t; e += 3) {
        let p0 = 0,
          p1 = 0,
          p2 = 0;
        for (let j = 0; j < 3; j++) {
          const v = I[e + j];
          let m = map[v];
          if (m < 0) {
            const q = v * 8,
              b8 = v * 32,
              nx = S[b8 + 12],
              ny = S[b8 + 13],
              nz = S[b8 + 14],
              ax = Math.abs(nx),
              ay = Math.abs(ny),
              az = Math.abs(nz);
            const face = ay >= ax && ay >= az ? (ny > 0 ? 0 : 1) : ax >= az ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
            const key =
              (((Math.floor((F[q] - ox) * inv) + 256) * 512 + Math.floor((F[q + 1] - oy) * inv) + 256) * 512 +
                Math.floor((F[q + 2] - oz) * inv) +
                256) *
                8 +
              (face === 1 ? 1 : 0);
            m = grid.get(key);
            if (m === undefined) {
              m = put(v);
              grid.set(key, m);
              gid[m] = ng++;
            }
            const c = gid[m] * 4;
            acc[c] += F[q];
            acc[c + 1] += F[q + 1];
            acc[c + 2] += F[q + 2];
            acc[c + 3]++;
            map[v] = m;
          }
          if (j === 0) p0 = m;
          else if (j === 1) p1 = m;
          else p2 = m;
        }
        if (p0 !== p1 && p1 !== p2 && p0 !== p2) {
          OI[oi++] = p0;
          OI[oi++] = p1;
          OI[oi++] = p2;
        }
      }
      for (const m of grid.values()) {
        const c = gid[m] * 4,
          k = 1 / acc[c + 3];
        OF[m * 8] = acc[c] * k;
        OF[m * 8 + 1] = acc[c + 1] * k;
        OF[m * 8 + 2] = acc[c + 2] * k;
      }
      continue;
    }
    if (!s) {
      if (!map) map = new Int32Array(nv).fill(-1);
      for (let e = t0; e < t; e++) {
        const v = I[e];
        let m = map[v];
        if (m < 0) m = map[v] = put(v);
        OI[oi++] = m;
      }
      continue;
    }
    if (rings * 4 > C.length) {
      C = new Float64Array(rings * 8);
      keep = new Int32Array(rings * 2);
    }
    let len = 0,
      rmax = 0;
    for (let k = 0; k < rings; k++) {
      const q = (a + k * s) * 8;
      let x = 0,
        y = 0,
        z = 0,
        rr = 0;
      for (let i = 0; i < s * 8; i += 8) {
        x += F[q + i];
        y += F[q + i + 1];
        z += F[q + i + 2];
      }
      x /= s;
      y /= s;
      z /= s;
      for (let i = 0; i < s * 8; i += 8) {
        const dx = F[q + i] - x,
          dy = F[q + i + 1] - y,
          dz = F[q + i + 2] - z;
        rr += Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      rr /= s;
      const c = k * 4;
      C[c] = x;
      C[c + 1] = y;
      C[c + 2] = z;
      C[c + 3] = rr;
      if (rr > rmax) rmax = rr;
      if (k) {
        const dx = x - C[c - 4],
          dy = y - C[c - 3],
          dz = z - C[c - 2];
        len += Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
    }
    const e = (rings - 1) * 4;
    if (cap) {
      const dx = F[b * 8] - C[e],
        dy = F[b * 8 + 1] - C[e + 1],
        dz = F[b * 8 + 2] - C[e + 2];
      len += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    let fat = 1;
    const shoot = rings <= 2 && s === 3 && len < 0.12;
    if (shoot || (len < o.twigLen && rmax < 0.035)) {
      if (hash01(a) > (shoot ? o.shoots : o.twigs)) continue;
      fat = shoot ? shootK : twigK;
    }
    const n = rmax > 0.045 && s > 4 ? 4 : 3;
    fat *= width(s) / width(n);
    let nk = 0;
    keep[nk++] = 0;
    if (rings > 1) {
      let k0 = 0;
      while (k0 < rings - 1) {
        let k1 = k0 + 1;
        for (let k2 = k0 + 2; k2 < rings && k2 - k0 <= (o.span || 6); k2++) {
          const p = k0 * 4,
            q = k2 * 4,
            ex = C[q] - C[p],
            ey = C[q + 1] - C[p + 1],
            ez = C[q + 2] - C[p + 2],
            L2 = ex * ex + ey * ey + ez * ez || 1e-9;
          let ok = true;
          for (let m = k0 + 1; m < k2; m++) {
            const c = m * 4,
              dx = C[c] - C[p],
              dy = C[c + 1] - C[p + 1],
              dz = C[c + 2] - C[p + 2],
              u = (dx * ex + dy * ey + dz * ez) / L2;
            const fx = dx - ex * u,
              fy = dy - ey * u,
              fz = dz - ez * u,
              tol = Math.max(o.tol, C[c + 3] * 0.7);
            if (
              fx * fx + fy * fy + fz * fz > tol * tol ||
              Math.abs(C[c + 3] - (C[p + 3] + (C[q + 3] - C[p + 3]) * u)) > tol
            ) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
          k1 = k2;
        }
        keep[nk++] = k1;
        k0 = k1;
      }
      if (cap && nk === 2 && n === 3 && len < (o.stub || 0.1) && rmax < 0.035) nk = 1;
    }
    const v0 = ov;
    for (let j = 0; j < nk; j++) {
      const k = keep[j],
        c = k * 4,
        base = a + k * s,
        cx = C[c],
        cy = C[c + 1],
        cz = C[c + 2];
      const even = s % n === 0;
      let ux = 0,
        uy = 0,
        uz = 0,
        wx = 0,
        wy = 0,
        wz = 0;
      if (!even) {
        const p = base * 8,
          q = (base + Math.max(1, Math.round(s / 4))) * 8;
        ux = F[p] - cx;
        uy = F[p + 1] - cy;
        uz = F[p + 2] - cz;
        let l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
        ux /= l;
        uy /= l;
        uz /= l;
        wx = F[q] - cx;
        wy = F[q + 1] - cy;
        wz = F[q + 2] - cz;
        const d = wx * ux + wy * uy + wz * uz;
        wx -= ux * d;
        wy -= uy * d;
        wz -= uz * d;
        l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
        wx /= l;
        wy /= l;
        wz /= l;
      }
      for (let i = 0; i < n; i++) {
        const src = base + (Math.round((i * s) / n) % s),
          m = put(src),
          f = m * 8,
          g = src * 8;
        if (even) {
          OF[f] = cx + (F[g] - cx) * fat;
          OF[f + 1] = cy + (F[g + 1] - cy) * fat;
          OF[f + 2] = cz + (F[g + 2] - cz) * fat;
        } else {
          const an = (i / n) * 6.283185,
            ca = Math.cos(an) * C[c + 3] * fat,
            sa = Math.sin(an) * C[c + 3] * fat;
          OF[f] = cx + ux * ca + wx * sa;
          OF[f + 1] = cy + uy * ca + wy * sa;
          OF[f + 2] = cz + uz * ca + wz * sa;
        }
        const sb = OS[m * 32 + 27];
        if (sb > 0) OS[m * 32 + 27] = Math.min(127, Math.round(sb * fat));
      }
    }
    for (let j = 0; j < nk - 1; j++)
      for (let i = 0; i < n; i++) {
        const p = v0 + j * n + i,
          q = v0 + j * n + ((i + 1) % n);
        OI[oi++] = p;
        OI[oi++] = q;
        OI[oi++] = q + n;
        OI[oi++] = p;
        OI[oi++] = q + n;
        OI[oi++] = p + n;
      }
    if (cap) {
      const tp = put(b),
        L = v0 + (nk - 1) * n;
      for (let i = 0; i < n; i++) {
        OI[oi++] = L + i;
        OI[oi++] = L + ((i + 1) % n);
        OI[oi++] = tp;
      }
    }
  }
  if (!oi || oi > ni * o.gain) return null;
  return { v: out.slice(0, ov * 32), i: OI.slice(0, oi) };
}
