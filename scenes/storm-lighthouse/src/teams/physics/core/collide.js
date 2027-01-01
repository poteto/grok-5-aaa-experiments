export const BOX = 0,
  SPHERE = 1,
  CAPSULE = 2;

const cp = new Float64Array(8);

function clamp(x, a, b) {
  return x < a ? a : x > b ? b : x;
}

function segSeg(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az;
  const vx = dx - cx,
    vy = dy - cy,
    vz = dz - cz;
  const rx = ax - cx,
    ry = ay - cy,
    rz = az - cz;
  const a = ux * ux + uy * uy + uz * uz;
  const e = vx * vx + vy * vy + vz * vz;
  const f = vx * rx + vy * ry + vz * rz;
  let s = 0,
    t = 0;
  if (a <= 1e-12 && e <= 1e-12) {
    s = t = 0;
  } else if (a <= 1e-12) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = ux * rx + uy * ry + uz * rz;
    if (e <= 1e-12) s = clamp(-c / a, 0, 1);
    else {
      const b = ux * vx + uy * vy + uz * vz;
      const den = a * e - b * b;
      s = den > 1e-12 * a * e ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  cp[0] = ax + ux * s;
  cp[1] = ay + uy * s;
  cp[2] = az + uz * s;
  cp[3] = cx + vx * t;
  cp[4] = cy + vy * t;
  cp[5] = cz + vz * t;
  cp[6] = s;
  cp[7] = t;
}

function roundRound(sink, ax, ay, az, ra, bx, by, bz, rb, margin, id) {
  let nx = bx - ax,
    ny = by - ay,
    nz = bz - az;
  const d2 = nx * nx + ny * ny + nz * nz;
  const lim = ra + rb + margin;
  if (d2 > lim * lim) return;
  const d = Math.sqrt(d2);
  if (d > 1e-9) {
    nx /= d;
    ny /= d;
    nz /= d;
  } else {
    nx = 0;
    ny = 1;
    nz = 0;
  }
  const m = ra + 0.5 * (d - ra - rb);
  sink.push(ax + nx * m, ay + ny * m, az + nz * m, nx, ny, nz, d - ra - rb, id);
}

function capCap(sink, A, B, margin) {
  let ux = A.bx - A.ax,
    uy = A.by - A.ay,
    uz = A.bz - A.az;
  const vx = B.bx - B.ax,
    vy = B.by - B.ay,
    vz = B.bz - B.az;
  const lu = Math.sqrt(ux * ux + uy * uy + uz * uz),
    lv = Math.sqrt(vx * vx + vy * vy + vz * vz);
  segSeg(A.ax, A.ay, A.az, A.bx, A.by, A.bz, B.ax, B.ay, B.az, B.bx, B.by, B.bz);
  const c0 = cp[0],
    c1 = cp[1],
    c2 = cp[2],
    c3 = cp[3],
    c4 = cp[4],
    c5 = cp[5];
  if (lu > 1e-6 && lv > 1e-6) {
    ux /= lu;
    uy /= lu;
    uz /= lu;
    const dt = (ux * vx + uy * vy + uz * vz) / lv;
    if (Math.abs(dt) > 0.995) {
      let t0 = (B.ax - A.ax) * ux + (B.ay - A.ay) * uy + (B.az - A.az) * uz;
      let t1 = (B.bx - A.ax) * ux + (B.by - A.ay) * uy + (B.bz - A.az) * uz;
      const o0 = t0,
        o1 = t1;
      if (t0 > t1) {
        const q = t0;
        t0 = t1;
        t1 = q;
      }
      const lo = Math.max(0, t0),
        hi = Math.min(lu, t1);
      if (hi - lo > 0.1 * (A.r + B.r)) {
        for (let k = 0; k < 2; k++) {
          const t = k ? hi : lo,
            w = clamp((t - o0) / (o1 - o0), 0, 1);
          roundRound(
            sink,
            A.ax + ux * t,
            A.ay + uy * t,
            A.az + uz * t,
            A.r,
            B.ax + vx * w,
            B.ay + vy * w,
            B.az + vz * w,
            B.r,
            margin,
            k + 1,
          );
        }
        return;
      }
    }
  }
  roundRound(sink, c0, c1, c2, A.r, c3, c4, c5, B.r, margin, 0);
}

export function localSphereBox(x, y, z, r, hx, hy, hz, out) {
  const qx = clamp(x, -hx, hx),
    qy = clamp(y, -hy, hy),
    qz = clamp(z, -hz, hz);
  let nx = x - qx,
    ny = y - qy,
    nz = z - qz;
  const d2 = nx * nx + ny * ny + nz * nz;
  if (d2 > 1e-14) {
    const d = Math.sqrt(d2);
    out[0] = nx / d;
    out[1] = ny / d;
    out[2] = nz / d;
    out[3] = d - r;
    return;
  }
  const px = hx - Math.abs(x),
    py = hy - Math.abs(y),
    pz = hz - Math.abs(z);
  out[0] = out[1] = out[2] = 0;
  if (py <= px && py <= pz) {
    out[1] = y < 0 ? -1 : 1;
    out[3] = -py - r;
  } else if (px <= pz) {
    out[0] = x < 0 ? -1 : 1;
    out[3] = -px - r;
  } else {
    out[2] = z < 0 ? -1 : 1;
    out[3] = -pz - r;
  }
}

const sb = new Float64Array(4);
function pushLocal(sink, B, x, y, z, r, lx, ly, lz, sep, sgn, id) {
  const m = B.R;
  const nx = m[0] * lx + m[1] * ly + m[2] * lz;
  const ny = m[3] * lx + m[4] * ly + m[5] * lz;
  const nz = m[6] * lx + m[7] * ly + m[8] * lz;
  const k = -(r + 0.5 * sep);
  const wx = B.x + m[0] * x + m[1] * y + m[2] * z + nx * k;
  const wy = B.y + m[3] * x + m[4] * y + m[5] * z + ny * k;
  const wz = B.z + m[6] * x + m[7] * y + m[8] * z + nz * k;
  sink.push(wx, wy, wz, nx * sgn, ny * sgn, nz * sgn, sep, id);
}

function boxSphere(sink, B, S, margin, sgn) {
  const m = B.R,
    dx = S.x - B.x,
    dy = S.y - B.y,
    dz = S.z - B.z;
  const x = m[0] * dx + m[3] * dy + m[6] * dz;
  const y = m[1] * dx + m[4] * dy + m[7] * dz;
  const z = m[2] * dx + m[5] * dy + m[8] * dz;
  localSphereBox(x, y, z, S.r, B.hx, B.hy, B.hz, sb);
  if (sb[3] > margin) return;
  pushLocal(sink, B, x, y, z, S.r, sb[0], sb[1], sb[2], sb[3], sgn, 0);
}

const seg = new Float64Array(6),
  hh = new Float64Array(3),
  brk = new Float64Array(8);
function segBoxDist2(t) {
  let d = 0;
  for (let k = 0; k < 3; k++) {
    const p = Math.abs(seg[k] + seg[k + 3] * t) - hh[k];
    if (p > 0) d += p * p;
  }
  return d;
}

function boxCapsule(sink, B, C, margin, sgn) {
  const m = B.R,
    r = C.r;
  let dx = C.ax - B.x,
    dy = C.ay - B.y,
    dz = C.az - B.z;
  seg[0] = m[0] * dx + m[3] * dy + m[6] * dz;
  seg[1] = m[1] * dx + m[4] * dy + m[7] * dz;
  seg[2] = m[2] * dx + m[5] * dy + m[8] * dz;
  dx = C.bx - C.ax;
  dy = C.by - C.ay;
  dz = C.bz - C.az;
  seg[3] = m[0] * dx + m[3] * dy + m[6] * dz;
  seg[4] = m[1] * dx + m[4] * dy + m[7] * dz;
  seg[5] = m[2] * dx + m[5] * dy + m[8] * dz;
  hh[0] = B.hx;
  hh[1] = B.hy;
  hh[2] = B.hz;
  let tmin = 0,
    tmax = 1,
    inside = true;
  for (let k = 0; k < 3; k++) {
    const o = seg[k],
      d = seg[k + 3],
      h = hh[k];
    if (Math.max(o, o + d) < -h - r - margin || Math.min(o, o + d) > h + r + margin) return;
    if (Math.abs(d) < 1e-12) {
      if (o < -h || o > h) inside = false;
    } else {
      let a = (-h - o) / d,
        b = (h - o) / d;
      if (a > b) {
        const q = a;
        a = b;
        b = q;
      }
      if (a > tmin) tmin = a;
      if (b < tmax) tmax = b;
    }
  }
  if (tmin > tmax) inside = false;
  let nx = 0,
    ny = 0,
    nz = 0,
    axis = -1,
    bestT = 0,
    dist;
  const len = Math.sqrt(seg[3] * seg[3] + seg[4] * seg[4] + seg[5] * seg[5]);
  if (inside) {
    let best = -1e30;
    for (let k = 0; k < 3; k++) {
      const o = seg[k],
        e = o + seg[k + 3],
        h = hh[k];
      const sPos = Math.min(o, e) - h,
        sNeg = -h - Math.max(o, e);
      const s = Math.max(sPos, sNeg);
      if (s > best + 1e-6 || (k === 1 && s > best - 1e-6)) {
        best = Math.max(s, best);
        axis = k;
        const sg = sPos >= sNeg ? 1 : -1;
        nx = k === 0 ? sg : 0;
        ny = k === 1 ? sg : 0;
        nz = k === 2 ? sg : 0;
        bestT = sPos >= sNeg ? (o < e ? 0 : 1) : o > e ? 0 : 1;
      }
    }
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3,
        j = (k + 2) % 3;
      let ci = -seg[j + 3];
      let cj = seg[i + 3];
      const l = Math.sqrt(ci * ci + cj * cj);
      if (l < 1e-4 * len) continue;
      ci /= l;
      cj /= l;
      let p = ci * seg[i] + cj * seg[j];
      if (p < 0) {
        p = -p;
        ci = -ci;
        cj = -cj;
      }
      const s = p - (Math.abs(ci) * hh[i] + Math.abs(cj) * hh[j]);
      if (s > best + 0.01 + 0.05 * Math.abs(best)) {
        best = s;
        axis = -1;
        nx = k === 0 ? 0 : i === 0 ? ci : cj;
        ny = k === 1 ? 0 : i === 1 ? ci : cj;
        nz = k === 2 ? 0 : i === 2 ? ci : cj;
        const ex = k === 0 ? -hh[0] : nx > 0 ? hh[0] : -hh[0];
        const ey = k === 1 ? -hh[1] : ny > 0 ? hh[1] : -hh[1];
        const ez = k === 2 ? -hh[2] : nz > 0 ? hh[2] : -hh[2];
        segSeg(
          seg[0],
          seg[1],
          seg[2],
          seg[0] + seg[3],
          seg[1] + seg[4],
          seg[2] + seg[5],
          ex,
          ey,
          ez,
          k === 0 ? hh[0] : ex,
          k === 1 ? hh[1] : ey,
          k === 2 ? hh[2] : ez,
        );
        bestT = cp[6];
      }
    }
    dist = best;
  } else {
    let nb = 0;
    brk[nb++] = 0;
    for (let k = 0; k < 3; k++) {
      const d = seg[k + 3];
      if (Math.abs(d) < 1e-12) continue;
      for (let q = -1; q <= 1; q += 2) {
        const t = (q * hh[k] - seg[k]) / d;
        if (t > 0 && t < 1) {
          let i = nb++;
          while (i > 0 && brk[i - 1] > t) {
            brk[i] = brk[i - 1];
            i--;
          }
          brk[i] = t;
        }
      }
    }
    brk[nb++] = 1;
    let bd = 1e30;
    for (let i = 0; i < nb - 1; i++) {
      const ta = brk[i],
        tb = brk[i + 1],
        tm = 0.5 * (ta + tb);
      let A = 0,
        Bq = 0;
      for (let k = 0; k < 3; k++) {
        const p = seg[k] + seg[k + 3] * tm;
        if (p > hh[k] || p < -hh[k]) {
          const o = seg[k] - (p > 0 ? hh[k] : -hh[k]),
            d = seg[k + 3];
          A += d * d;
          Bq += o * d;
        }
      }
      const t = A > 1e-14 ? clamp(-Bq / A, ta, tb) : tm;
      const d2 = segBoxDist2(t);
      if (d2 < bd) {
        bd = d2;
        bestT = t;
      }
    }
    dist = Math.sqrt(bd);
    if (dist - r > margin) return;
    localSphereBox(
      seg[0] + seg[3] * bestT,
      seg[1] + seg[4] * bestT,
      seg[2] + seg[5] * bestT,
      r,
      hh[0],
      hh[1],
      hh[2],
      sb,
    );
    nx = sb[0];
    ny = sb[1];
    nz = sb[2];
    dist = sb[3] + r;
    axis = Math.abs(nx) > 0.999 ? 0 : Math.abs(ny) > 0.999 ? 1 : Math.abs(nz) > 0.999 ? 2 : -1;
    if (axis >= 0) {
      nx = axis === 0 ? Math.sign(nx) : 0;
      ny = axis === 1 ? Math.sign(ny) : 0;
      nz = axis === 2 ? Math.sign(nz) : 0;
    }
  }
  if (axis >= 0 && len > 1e-6) {
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 3; k++) {
      if (k === axis) continue;
      const o = seg[k],
        d = seg[k + 3],
        h = hh[k];
      if (Math.abs(d) < 1e-12) {
        if (o < -h - 1e-6 || o > h + 1e-6) hi = -1;
      } else {
        let a = (-h - o) / d,
          b = (h - o) / d;
        if (a > b) {
          const q = a;
          a = b;
          b = q;
        }
        if (a > lo) lo = a;
        if (b < hi) hi = b;
      }
    }
    if ((hi - lo) * len > 0.2 * r) {
      const sg = nx + ny + nz;
      let cnt = 0;
      for (let q = 0; q < 2; q++) {
        const t = q ? hi : lo;
        const s = (seg[axis] + seg[axis + 3] * t) * sg - hh[axis] - r;
        if (s <= margin) {
          pushLocal(
            sink,
            B,
            seg[0] + seg[3] * t,
            seg[1] + seg[4] * t,
            seg[2] + seg[5] * t,
            r,
            nx,
            ny,
            nz,
            s,
            sgn,
            q + 1,
          );
          cnt++;
        }
      }
      if (cnt) return;
    }
  }
  pushLocal(
    sink,
    B,
    seg[0] + seg[3] * bestT,
    seg[1] + seg[4] * bestT,
    seg[2] + seg[5] * bestT,
    r,
    nx,
    ny,
    nz,
    dist - r,
    sgn,
    0,
  );
}

const MAXC = 96;
export const cand = new Float64Array(MAXC * 5);
let candN = 0;
const pick = new Int32Array(4);

export function reduce(n, nx, ny, nz) {
  if (n <= 4) {
    for (let i = 0; i < n; i++) pick[i] = i;
    return n;
  }
  let cx = 0,
    cy = 0,
    cz = 0;
  for (let i = 0; i < n; i++) {
    cx += cand[i * 5];
    cy += cand[i * 5 + 1];
    cz += cand[i * 5 + 2];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  let i0 = 0,
    b = 1e30;
  for (let i = 0; i < n; i++) {
    const o = i * 5,
      x = cand[o] - cx,
      y = cand[o + 1] - cy,
      z = cand[o + 2] - cz;
    const s = cand[o + 3] - 0.004 * Math.sqrt(x * x + y * y + z * z);
    if (s < b) {
      b = s;
      i0 = i;
    }
  }
  const ax = cand[i0 * 5],
    ay = cand[i0 * 5 + 1],
    az = cand[i0 * 5 + 2];
  let i1 = -1;
  b = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 5,
      x = cand[o] - ax,
      y = cand[o + 1] - ay,
      z = cand[o + 2] - az,
      d = x * x + y * y + z * z;
    if (d > b) {
      b = d;
      i1 = i;
    }
  }
  pick[0] = i0;
  if (i1 < 0) return 1;
  pick[1] = i1;
  const ex = cand[i1 * 5] - ax,
    ey = cand[i1 * 5 + 1] - ay,
    ez = cand[i1 * 5 + 2] - az;
  const tx = ny * ez - nz * ey,
    ty = nz * ex - nx * ez,
    tz = nx * ey - ny * ex;
  let i2 = -1;
  b = 1e-10;
  let sg2 = 1;
  for (let i = 0; i < n; i++) {
    const o = i * 5,
      d = (cand[o] - ax) * tx + (cand[o + 1] - ay) * ty + (cand[o + 2] - az) * tz,
      ad = Math.abs(d);
    if (ad > b) {
      b = ad;
      i2 = i;
      sg2 = d < 0 ? -1 : 1;
    }
  }
  if (i2 < 0) return 2;
  pick[2] = i2;
  const p2x = cand[i2 * 5],
    p2y = cand[i2 * 5 + 1],
    p2z = cand[i2 * 5 + 2];
  const p1x = ax + ex,
    p1y = ay + ey,
    p1z = az + ez;
  let i3 = -1;
  b = 1e-10;
  for (let i = 0; i < n; i++) {
    const o = i * 5,
      x = cand[o],
      y = cand[o + 1],
      z = cand[o + 2];
    let d = -sg2 * ((x - ax) * tx + (y - ay) * ty + (z - az) * tz);
    let ux = p2x - p1x,
      uy = p2y - p1y,
      uz = p2z - p1z;
    d = Math.max(
      d,
      -sg2 * ((x - p1x) * (ny * uz - nz * uy) + (y - p1y) * (nz * ux - nx * uz) + (z - p1z) * (nx * uy - ny * ux)),
    );
    ux = ax - p2x;
    uy = ay - p2y;
    uz = az - p2z;
    d = Math.max(
      d,
      -sg2 * ((x - p2x) * (ny * uz - nz * uy) + (y - p2y) * (nz * ux - nx * uz) + (z - p2z) * (nx * uy - ny * ux)),
    );
    if (d > b) {
      b = d;
      i3 = i;
    }
  }
  if (i3 < 0) return 3;
  pick[3] = i3;
  return 4;
}
export { pick };

const RF = new Float64Array(9);
const AR = new Float64Array(9);
const T = new Float64Array(3),
  HA = new Float64Array(3),
  HB = new Float64Array(3);
let poly = new Float64Array(16 * 4),
  poly2 = new Float64Array(16 * 4);

function boxBox(sink, A, B, margin) {
  const a = A.R,
    b = B.R;
  const dx = B.x - A.x,
    dy = B.y - A.y,
    dz = B.z - A.z;
  HA[0] = A.hx;
  HA[1] = A.hy;
  HA[2] = A.hz;
  HB[0] = B.hx;
  HB[1] = B.hy;
  HB[2] = B.hz;
  for (let i = 0; i < 3; i++) {
    const x = a[i],
      y = a[i + 3],
      z = a[i + 6];
    T[i] = x * dx + y * dy + z * dz;
    for (let j = 0; j < 3; j++) {
      const v = x * b[j] + y * b[j + 3] + z * b[j + 6];
      RF[i * 3 + j] = v;
      AR[i * 3 + j] = Math.abs(v);
    }
  }
  let sA = -1e30,
    iA = 0,
    sB = -1e30,
    iB = 0;
  for (let i = 0; i < 3; i++) {
    const s = Math.abs(T[i]) - HA[i] - (HB[0] * AR[i * 3] + HB[1] * AR[i * 3 + 1] + HB[2] * AR[i * 3 + 2]);
    if (s > margin) return;
    if (s > sA) {
      sA = s;
      iA = i;
    }
  }
  for (let j = 0; j < 3; j++) {
    const t = T[0] * RF[j] + T[1] * RF[3 + j] + T[2] * RF[6 + j];
    const s = Math.abs(t) - HB[j] - (HA[0] * AR[j] + HA[1] * AR[3 + j] + HA[2] * AR[6 + j]);
    if (s > margin) return;
    if (s > sB) {
      sB = s;
      iB = j;
    }
  }
  let sE = -1e30,
    eI = -1,
    eJ = -1,
    lx = 0,
    ly = 0,
    lz = 0;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const r0 = RF[j],
        r1 = RF[3 + j],
        r2 = RF[6 + j];
      let x, y, z;
      if (i === 0) {
        x = 0;
        y = -r2;
        z = r1;
      } else if (i === 1) {
        x = r2;
        y = 0;
        z = -r0;
      } else {
        x = -r1;
        y = r0;
        z = 0;
      }
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l < 0.02) continue;
      x /= l;
      y /= l;
      z /= l;
      const ra = HA[0] * Math.abs(x) + HA[1] * Math.abs(y) + HA[2] * Math.abs(z);
      const j1 = (j + 1) % 3,
        j2 = (j + 2) % 3;
      const rb =
        HB[j1] * Math.abs(x * RF[j1] + y * RF[3 + j1] + z * RF[6 + j1]) +
        HB[j2] * Math.abs(x * RF[j2] + y * RF[3 + j2] + z * RF[6 + j2]);
      let t = x * T[0] + y * T[1] + z * T[2];
      if (t < 0) {
        t = -t;
        x = -x;
        y = -y;
        z = -z;
      }
      const s = t - ra - rb;
      if (s > margin) return;
      if (s > sE) {
        sE = s;
        eI = i;
        eJ = j;
        lx = x;
        ly = y;
        lz = z;
      }
    }
  const sF = Math.max(sA, sB);
  if (eI >= 0 && sE > sF + 0.005 + 0.05 * Math.abs(sF)) {
    const nx = a[0] * lx + a[1] * ly + a[2] * lz,
      ny = a[3] * lx + a[4] * ly + a[5] * lz,
      nz = a[6] * lx + a[7] * ly + a[8] * lz;
    let px = A.x,
      py = A.y,
      pz = A.z,
      qx = B.x,
      qy = B.y,
      qz = B.z;
    for (let k = 0; k < 3; k++) {
      if (k !== eI) {
        const s = a[k] * nx + a[k + 3] * ny + a[k + 6] * nz > 0 ? HA[k] : -HA[k];
        px += a[k] * s;
        py += a[k + 3] * s;
        pz += a[k + 6] * s;
      }
      if (k !== eJ) {
        const s = b[k] * nx + b[k + 3] * ny + b[k + 6] * nz < 0 ? HB[k] : -HB[k];
        qx += b[k] * s;
        qy += b[k + 3] * s;
        qz += b[k + 6] * s;
      }
    }
    const ux = a[eI] * HA[eI],
      uy = a[eI + 3] * HA[eI],
      uz = a[eI + 6] * HA[eI];
    const vx = b[eJ] * HB[eJ],
      vy = b[eJ + 3] * HB[eJ],
      vz = b[eJ + 6] * HB[eJ];
    segSeg(px - ux, py - uy, pz - uz, px + ux, py + uy, pz + uz, qx - vx, qy - vy, qz - vz, qx + vx, qy + vy, qz + vz);
    sink.push((cp[0] + cp[3]) / 2, (cp[1] + cp[4]) / 2, (cp[2] + cp[5]) / 2, nx, ny, nz, sE, 100 + eI * 3 + eJ);
    return;
  }
  const flip = sB > sA + 0.002 + 0.02 * Math.abs(sA);
  const Rf = flip ? B : A,
    In = flip ? A : B,
    Hr = flip ? HB : HA,
    Hi = flip ? HA : HB;
  const k = flip ? iB : iA,
    rm = Rf.R,
    im = In.R,
    sg = flip ? -1 : 1;
  const d = sg * (dx * rm[k] + dy * rm[k + 3] + dz * rm[k + 6]);
  const fs = d < 0 ? -1 : 1;
  const nx = rm[k] * fs,
    ny = rm[k + 3] * fs,
    nz = rm[k + 6] * fs;
  let q = 0,
    bd = -1,
    qs = 1;
  for (let j = 0; j < 3; j++) {
    const v = im[j] * nx + im[j + 3] * ny + im[j + 6] * nz;
    if (Math.abs(v) > bd) {
      bd = Math.abs(v);
      q = j;
      qs = v > 0 ? -1 : 1;
    }
  }
  const u = (k + 1) % 3,
    v = (k + 2) % 3;
  const ux = rm[u],
    uy = rm[u + 3],
    uz = rm[u + 6],
    vx = rm[v],
    vy = rm[v + 3],
    vz = rm[v + 6];
  const ox = In.x - Rf.x + im[q] * Hi[q] * qs,
    oy = In.y - Rf.y + im[q + 3] * Hi[q] * qs,
    oz = In.z - Rf.z + im[q + 6] * Hi[q] * qs;
  const q1 = (q + 1) % 3,
    q2 = (q + 2) % 3;
  for (let c = 0; c < 4; c++) {
    const s1 = c === 0 || c === 3 ? Hi[q1] : -Hi[q1],
      s2 = c < 2 ? Hi[q2] : -Hi[q2];
    const x = ox + im[q1] * s1 + im[q2] * s2,
      y = oy + im[q1 + 3] * s1 + im[q2 + 3] * s2,
      z = oz + im[q1 + 6] * s1 + im[q2 + 6] * s2;
    poly[c * 4] = x * ux + y * uy + z * uz;
    poly[c * 4 + 1] = x * vx + y * vy + z * vz;
    poly[c * 4 + 2] = x * nx + y * ny + z * nz;
    poly[c * 4 + 3] = c;
  }
  let n = 4;
  for (let p = 0; p < 4 && n > 0; p++) {
    const c = p >> 1,
      s = p & 1 ? -1 : 1,
      h = (c ? Hr[v] : Hr[u]) + 1e-4;
    let o = 0;
    for (let i = 0; i < n; i++) {
      const i0 = i * 4,
        i1 = ((i + 1) % n) * 4;
      const d0 = h - s * poly[i0 + c],
        d1 = h - s * poly[i1 + c];
      if (d0 >= 0) {
        poly2[o] = poly[i0];
        poly2[o + 1] = poly[i0 + 1];
        poly2[o + 2] = poly[i0 + 2];
        poly2[o + 3] = poly[i0 + 3];
        o += 4;
      }
      if (d0 >= 0 !== d1 >= 0) {
        const t = d0 / (d0 - d1);
        poly2[o] = poly[i0] + (poly[i1] - poly[i0]) * t;
        poly2[o + 1] = poly[i0 + 1] + (poly[i1 + 1] - poly[i0 + 1]) * t;
        poly2[o + 2] = poly[i0 + 2] + (poly[i1 + 2] - poly[i0 + 2]) * t;
        poly2[o + 3] = 4 + p * 32 + (poly[i0 + 3] & 15) * 2 + (d0 >= 0 ? 0 : 1);
        o += 4;
      }
    }
    const tmp = poly;
    poly = poly2;
    poly2 = tmp;
    n = o >> 2;
  }
  candN = 0;
  const key = ((flip ? 6 : 0) + k * 2 + (fs > 0 ? 1 : 0)) * 256 + 256;
  for (let i = 0; i < n; i++) {
    const s = poly[i * 4 + 2] - Hr[k];
    if (s > margin) continue;
    const pu = poly[i * 4],
      pv = poly[i * 4 + 1],
      w = Hr[k] + 0.5 * s,
      o = candN++ * 5;
    cand[o] = Rf.x + ux * pu + vx * pv + nx * w;
    cand[o + 1] = Rf.y + uy * pu + vy * pv + ny * w;
    cand[o + 2] = Rf.z + uz * pu + vz * pv + nz * w;
    cand[o + 3] = s;
    cand[o + 4] = key + poly[i * 4 + 3];
  }
  const cnt = reduce(candN, nx, ny, nz);
  for (let i = 0; i < cnt; i++) {
    const o = pick[i] * 5;
    sink.push(cand[o], cand[o + 1], cand[o + 2], nx * sg, ny * sg, nz * sg, cand[o + 3], cand[o + 4]);
  }
}

export function collide(sink, A, B, margin) {
  const ta = A.t,
    tb = B.t;
  if (ta === BOX) {
    if (tb === BOX) boxBox(sink, A, B, margin);
    else if (tb === SPHERE) boxSphere(sink, A, B, margin, 1);
    else boxCapsule(sink, A, B, margin, 1);
  } else if (tb === BOX) {
    if (ta === SPHERE) boxSphere(sink, B, A, margin, -1);
    else boxCapsule(sink, B, A, margin, -1);
  } else if (ta === SPHERE && tb === SPHERE) roundRound(sink, A.x, A.y, A.z, A.r, B.x, B.y, B.z, B.r, margin, 0);
  else capCap(sink, A, B, margin);
}

export class Heightfield {
  constructor({ heights, nx, nz, x0 = 0, z0 = 0, cell = 1, friction, extend = false }) {
    if (!(nx >= 2 && nz >= 2 && cell > 0) || heights.length < nx * nz) throw new Error('bad heightfield');
    this.h = heights;
    this.nx = nx;
    this.nz = nz;
    this.x0 = x0;
    this.z0 = z0;
    this.cell = cell;
    this.inv = 1 / cell;
    this.x1 = x0 + (nx - 1) * cell;
    this.z1 = z0 + (nz - 1) * cell;
    this.friction = friction;
    this.extend = extend;
    let mx = -Infinity;
    for (let i = 0; i < nx * nz; i++) if (heights[i] > mx) mx = heights[i];
    this.max = mx;
    const tn = (this.tnx = Math.ceil(nx / 8)),
      tm = (this.tnz = Math.ceil(nz / 8));
    this.tile = new Float32Array(tn * tm).fill(-Infinity);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const t = (i >> 3) + tn * (j >> 3);
        if (heights[i + nx * j] > this.tile[t]) this.tile[t] = heights[i + nx * j];
      }
    this.gx = 0;
    this.gz = 0;
  }
  sample(x, z) {
    const nx = this.nx,
      h = this.h;
    let fx = (x - this.x0) * this.inv,
      fz = (z - this.z0) * this.inv,
      onx = 1,
      onz = 1;
    if (fx < 0) {
      fx = 0;
      onx = 0;
    } else if (fx > nx - 1) {
      fx = nx - 1;
      onx = 0;
    }
    if (fz < 0) {
      fz = 0;
      onz = 0;
    } else if (fz > this.nz - 1) {
      fz = this.nz - 1;
      onz = 0;
    }
    let i = fx | 0,
      j = fz | 0;
    if (i > nx - 2) i = nx - 2;
    if (j > this.nz - 2) j = this.nz - 2;
    const u = fx - i,
      v = fz - j,
      o = i + nx * j;
    const a = h[o],
      b = h[o + 1],
      c = h[o + nx],
      d = h[o + nx + 1];
    const top = a + (b - a) * u,
      bot = c + (d - c) * u;
    this.gx = (b - a + (d - c - (b - a)) * v) * this.inv * onx;
    this.gz = (bot - top) * this.inv * onz;
    return top + (bot - top) * v;
  }
  maxIn(ax, az, bx, bz) {
    const cl = (v, m) => (v < 0 ? 0 : v > m ? m : v);
    const i0 = cl(Math.floor((ax - this.x0) * this.inv) >> 3, this.tnx - 1),
      i1 = cl(Math.ceil((bx - this.x0) * this.inv) >> 3, this.tnx - 1);
    const j0 = cl(Math.floor((az - this.z0) * this.inv) >> 3, this.tnz - 1),
      j1 = cl(Math.ceil((bz - this.z0) * this.inv) >> 3, this.tnz - 1);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) return this.max;
    let m = -Infinity;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const v = this.tile[i + this.tnx * j];
        if (v > m) m = v;
      }
    return m;
  }
  has(x, z) {
    return this.extend || (x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1);
  }
}

const nrm = new Float64Array(MAXC * 3);

function hfRound(hf, x, y, z, r, margin, id) {
  if (!hf.has(x, z) || candN >= MAXC) return;
  const H = hf.sample(x, z);
  const ny = 1 / Math.sqrt(1 + hf.gx * hf.gx + hf.gz * hf.gz);
  const gap = y - H;
  let sep = (gap > 0 ? gap * ny : gap) - r;
  if (sep > margin) return;
  const nx = -hf.gx * ny,
    nz = -hf.gz * ny,
    o = candN * 5,
    k = -(r + 0.5 * sep);
  cand[o] = x + nx * k;
  cand[o + 1] = y + ny * k;
  cand[o + 2] = z + nz * k;
  cand[o + 3] = sep;
  cand[o + 4] = id;
  nrm[candN * 3] = nx;
  nrm[candN * 3 + 1] = ny;
  nrm[candN * 3 + 2] = nz;
  candN++;
}

export function collideHeightfield(sink, hf, S, margin) {
  if (S.minY > hf.max + margin || S.minY > hf.maxIn(S.minX, S.minZ, S.maxX, S.maxZ) + margin) return;
  candN = 0;
  if (S.t === SPHERE) hfRound(hf, S.x, S.y, S.z, S.r, margin, 0);
  else if (S.t === CAPSULE) {
    const dx = S.bx - S.ax,
      dy = S.by - S.ay,
      dz = S.bz - S.az;
    let n = Math.max(2, Math.min(8, Math.ceil((2 * S.hl) / hf.cell)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      hfRound(hf, S.ax + dx * t, S.ay + dy * t, S.az + dz * t, S.r, margin, i);
    }
  } else {
    const m = S.R,
      hx = S.hx,
      hy = S.hy,
      hz = S.hz;
    const na = Math.max(2, Math.min(4, Math.ceil((2 * hx) / hf.cell)));
    const nb = Math.max(2, Math.min(3, Math.ceil((2 * hy) / hf.cell)));
    const nc = Math.max(2, Math.min(4, Math.ceil((2 * hz) / hf.cell)));
    const lim = hf.max + margin;
    for (let b = 0; b <= nb; b++) {
      const ly = -hy + (2 * hy * b) / nb;
      for (let c = 0; c <= nc; c++) {
        const lz = -hz + (2 * hz * c) / nc;
        const inner = b > 0 && b < nb && c > 0 && c < nc;
        for (let a = 0; a <= na; a += inner ? na : 1) {
          const lx = -hx + (2 * hx * a) / na;
          const y = S.y + m[3] * lx + m[4] * ly + m[5] * lz;
          if (y > lim) continue;
          hfRound(
            hf,
            S.x + m[0] * lx + m[1] * ly + m[2] * lz,
            y,
            S.z + m[6] * lx + m[7] * ly + m[8] * lz,
            0,
            margin,
            a + 8 * b + 64 * c,
          );
        }
      }
    }
    if (Math.max(hx, hy, hz) > 0.5 * hf.cell) {
      const i0 = Math.max(0, Math.ceil((S.minX - hf.x0) * hf.inv)),
        i1 = Math.min(hf.nx - 1, Math.floor((S.maxX - hf.x0) * hf.inv));
      const j0 = Math.max(0, Math.ceil((S.minZ - hf.z0) * hf.inv)),
        j1 = Math.min(hf.nz - 1, Math.floor((S.maxZ - hf.z0) * hf.inv));
      const area = (i1 - i0 + 1) * (j1 - j0 + 1);
      const st = area > 400 ? Math.ceil(Math.sqrt(area / 400)) : 1;
      HA[0] = hx;
      HA[1] = hy;
      HA[2] = hz;
      for (let j = j0; j <= j1 && candN < MAXC - 1; j += st)
        for (let i = i0; i <= i1 && candN < MAXC - 1; i += st) {
          const H = hf.h[i + hf.nx * j];
          if (H < S.minY - margin) continue;
          const wx = hf.x0 + i * hf.cell,
            wz = hf.z0 + j * hf.cell;
          const dx = wx - S.x,
            dy = H - S.y,
            dz = wz - S.z;
          T[0] = m[0] * dx + m[3] * dy + m[6] * dz;
          T[1] = m[1] * dx + m[4] * dy + m[7] * dz;
          T[2] = m[2] * dx + m[5] * dy + m[8] * dz;
          let k = 0;
          if (Math.abs(m[4]) > Math.abs(m[3])) k = 1;
          if (Math.abs(m[5]) > Math.abs(m[3 + k])) k = 2;
          const k1 = (k + 1) % 3,
            k2 = (k + 2) % 3;
          if (Math.abs(T[k1]) > HA[k1] || Math.abs(T[k2]) > HA[k2]) continue;
          const up = m[3 + k] > 0 ? 1 : -1,
            cosk = Math.abs(m[3 + k]);
          const sep = -(up * T[k] + HA[k]);
          if (sep > margin) continue;
          const fx = m[k] * up,
            fy = cosk,
            fz = m[6 + k] * up;
          const o = candN * 5;
          cand[o] = wx;
          cand[o + 1] = H;
          cand[o + 2] = wz;
          cand[o + 3] = sep;
          cand[o + 4] = 1024 + ((i * 31 + j * 17) & 1023);
          nrm[candN * 3] = fx;
          nrm[candN * 3 + 1] = fy;
          nrm[candN * 3 + 2] = fz;
          candN++;
        }
    }
  }
  if (!candN) return;
  let cnt = candN;
  if (S.t === CAPSULE && candN > 3) {
    let d = 0;
    for (let i = 1; i < candN; i++) if (cand[i * 5 + 3] < cand[d * 5 + 3]) d = i;
    pick[0] = 0;
    pick[1] = candN - 1;
    cnt = 2;
    if (d !== 0 && d !== candN - 1) pick[cnt++] = d;
  } else if (candN > 4) {
    let dmin = 1e30;
    for (let i = 0; i < candN; i++) dmin = Math.min(dmin, cand[i * 5 + 3]);
    const cut = Math.max(dmin, 0) + Math.min(margin, 0.03) + 0.02;
    let w = 0,
      gx = 0,
      gy = 0,
      gz = 0;
    for (let i = 0; i < candN; i++)
      if (cand[i * 5 + 3] <= cut) {
        for (let q = 0; q < 5; q++) cand[w * 5 + q] = cand[i * 5 + q];
        for (let q = 0; q < 3; q++) nrm[w * 3 + q] = nrm[i * 3 + q];
        gx += nrm[w * 3];
        gy += nrm[w * 3 + 1];
        gz += nrm[w * 3 + 2];
        w++;
      }
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    cnt = reduce(w, gx / l, gy / l, gz / l);
  } else for (let i = 0; i < candN; i++) pick[i] = i;
  for (let i = 0; i < cnt; i++) {
    const p = pick[i],
      o = p * 5;
    sink.push(cand[o], cand[o + 1], cand[o + 2], nrm[p * 3], nrm[p * 3 + 1], nrm[p * 3 + 2], cand[o + 3], cand[o + 4]);
  }
}

const grp = new Int32Array(MAXC),
  kept = new Float64Array(24 * 8);
function meshProbe(cw, x, y, z, r, margin, reach, id) {
  if (candN >= MAXC) return -1;
  const t = cw.nearest(x, y, z, r + Math.max(margin, reach));
  if (t === -1) return -1;
  const q = cw.q,
    sep = q[0] - r;
  if (sep > margin) return -1;
  const o = candN * 5,
    k = -(r + 0.5 * sep);
  cand[o] = x + q[4] * k;
  cand[o + 1] = y + q[5] * k;
  cand[o + 2] = z + q[6] * k;
  cand[o + 3] = sep;
  cand[o + 4] = id;
  nrm[candN * 3] = q[4];
  nrm[candN * 3 + 1] = q[5];
  nrm[candN * 3 + 2] = q[6];
  candN++;
  return q[7];
}

export function collideWorld(sink, cw, S, margin) {
  if (
    !cw.overlaps(S.minX - margin, S.minY - margin, S.minZ - margin, S.maxX + margin, S.maxY + margin, S.maxZ + margin)
  )
    return;
  candN = 0;
  let kind = 0,
    k;
  if (S.t === SPHERE) {
    k = meshProbe(cw, S.x, S.y, S.z, S.r, margin, 0, 0);
    if (k > 0) kind = k;
  } else if (S.t === CAPSULE) {
    const n = Math.max(2, Math.min(6, Math.ceil((2 * S.hl) / Math.max(S.r, 0.1))));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      k = meshProbe(
        cw,
        S.ax + (S.bx - S.ax) * t,
        S.ay + (S.by - S.ay) * t,
        S.az + (S.bz - S.az) * t,
        S.r,
        margin,
        0,
        i,
      );
      if (k > 0) kind = k;
    }
  } else {
    const m = S.R,
      hx = S.hx,
      hy = S.hy,
      hz = S.hz,
      reach = 0.5 * Math.min(hx, hy, hz);
    const inner = Math.min(hx, hy, hz),
      diag = Math.sqrt(hx * hx + hy * hy + hz * hz);
    if (cw.nearest(S.x, S.y, S.z, diag + margin) === -1) return;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          if (!a && !b && !c) continue;
          const lx = a * hx,
            ly = b * hy,
            lz = c * hz;
          k = meshProbe(
            cw,
            S.x + m[0] * lx + m[1] * ly + m[2] * lz,
            S.y + m[3] * lx + m[4] * ly + m[5] * lz,
            S.z + m[6] * lx + m[7] * ly + m[8] * lz,
            0,
            margin,
            reach,
            a + 1 + 3 * (b + 1) + 9 * (c + 1),
          );
          if (k > 0) kind = k;
        }
    if (!candN) {
      k = meshProbe(cw, S.x, S.y, S.z, inner, margin, 0, 40);
      if (k > 0) kind = k;
      else if (cw.nearest(S.x, S.y, S.z, diag + margin) !== -1) {
        const q = cw.q,
          dx = q[1] - S.x,
          dy = q[2] - S.y,
          dz = q[3] - S.z;
        const l0 = m[0] * dx + m[3] * dy + m[6] * dz,
          l1 = m[1] * dx + m[4] * dy + m[7] * dz,
          l2 = m[2] * dx + m[5] * dy + m[8] * dz;
        const n0 = m[0] * q[4] + m[3] * q[5] + m[6] * q[6],
          n1 = m[1] * q[4] + m[4] * q[5] + m[7] * q[6],
          n2 = m[2] * q[4] + m[5] * q[5] + m[8] * q[6];
        if (Math.abs(l0) < hx + margin && Math.abs(l1) < hy + margin && Math.abs(l2) < hz + margin) {
          const c0 = clamp(l0, -hx, hx),
            c1 = clamp(l1, -hy, hy),
            c2 = clamp(l2, -hz, hz);
          let sep = Math.hypot(l0 - c0, l1 - c1, l2 - c2);
          if (sep === 0) {
            const m0 = Math.abs(n0),
              m1 = Math.abs(n1),
              m2 = Math.abs(n2);
            sep = -Math.min(
              0.2,
              m0 >= m1 && m0 >= m2
                ? hx + Math.sign(n0) * l0
                : m1 >= m2
                  ? hy + Math.sign(n1) * l1
                  : hz + Math.sign(n2) * l2,
            );
          }
          if (sep < margin && candN < MAXC) {
            cand[0] = q[1];
            cand[1] = q[2];
            cand[2] = q[3];
            cand[3] = sep;
            cand[4] = 41;
            nrm[0] = q[4];
            nrm[1] = q[5];
            nrm[2] = q[6];
            candN = 1;
            kind = q[7];
          }
        }
      }
    }
  }
  if (!candN) return;
  const mu0 = sink.mu;
  if (cw.kindFriction && cw.kindFriction[kind] != null)
    sink.mu = Math.sqrt(Math.max(0, cw.kindFriction[kind] * sink.B.friction));
  if (S.t === CAPSULE && candN > 1) {
    let d = 0;
    for (let i = 1; i < candN; i++) if (cand[i * 5 + 3] < cand[d * 5 + 3] - 1e-4) d = i;
    const ux = (S.bx - S.ax) / (2 * S.hl || 1),
      uy = (S.by - S.ay) / (2 * S.hl || 1),
      uz = (S.bz - S.az) / (2 * S.hl || 1);
    if (Math.abs(ux * nrm[d * 3] + uy * nrm[d * 3 + 1] + uz * nrm[d * 3 + 2]) > 0.9) {
      let same = true;
      for (let i = 0; i < candN; i++)
        if (nrm[i * 3] * nrm[d * 3] + nrm[i * 3 + 1] * nrm[d * 3 + 1] + nrm[i * 3 + 2] * nrm[d * 3 + 2] < 0.7)
          same = false;
      if (same) {
        sink.push(
          cand[d * 5],
          cand[d * 5 + 1],
          cand[d * 5 + 2],
          nrm[d * 3],
          nrm[d * 3 + 1],
          nrm[d * 3 + 2],
          cand[d * 5 + 3],
          cand[d * 5 + 4],
        );
        sink.mu = mu0;
        return;
      }
    }
  }
  if (candN === 1) {
    sink.push(cand[0], cand[1], cand[2], nrm[0], nrm[1], nrm[2], cand[3], cand[4]);
    sink.mu = mu0;
    return;
  }
  const total = candN;
  let nk = 0;
  grp.fill(0, 0, total);
  const all = meshScratch;
  all.set(cand.subarray(0, total * 5));
  all.set(nrm.subarray(0, total * 3), MAXC * 5);
  for (let pass = 0; pass < 3; pass++) {
    let d = -1;
    for (let i = 0; i < total; i++) if (!grp[i] && (d < 0 || all[i * 5 + 3] < all[d * 5 + 3])) d = i;
    if (d < 0) break;
    const N0 = MAXC * 5,
      ax = all[N0 + d * 3],
      ay = all[N0 + d * 3 + 1],
      az = all[N0 + d * 3 + 2],
      cut = Math.max(all[d * 5 + 3], 0) + 0.04;
    let w = 0;
    for (let i = 0; i < total; i++) {
      if (grp[i]) continue;
      const n = N0 + i * 3;
      if (all[n] * ax + all[n + 1] * ay + all[n + 2] * az < 0.7) continue;
      grp[i] = 1;
      if (all[i * 5 + 3] > cut) continue;
      for (let q = 0; q < 5; q++) cand[w * 5 + q] = all[i * 5 + q];
      nrm[w * 3] = all[n];
      nrm[w * 3 + 1] = all[n + 1];
      nrm[w * 3 + 2] = all[n + 2];
      w++;
    }
    const cnt = reduce(w, ax, ay, az);
    for (let i = 0; i < cnt; i++) {
      const p = pick[i],
        o = nk++ * 8;
      for (let q = 0; q < 5; q++) kept[o + q] = cand[p * 5 + q];
      for (let q = 0; q < 3; q++) kept[o + 5 + q] = nrm[p * 3 + q];
    }
  }
  for (let i = 0; i < nk; i++) {
    const o = i * 8;
    sink.push(kept[o], kept[o + 1], kept[o + 2], kept[o + 5], kept[o + 6], kept[o + 7], kept[o + 3], kept[o + 4]);
  }
  sink.mu = mu0;
}
const meshScratch = new Float64Array(MAXC * 8);
