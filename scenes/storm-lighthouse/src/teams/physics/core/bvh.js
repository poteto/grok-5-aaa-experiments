export class BVH {
  constructor(nb, leaf = 4) {
    this.cap = nb;
    this.leaf = leaf;
    this.nb = nb;
  }
  static create(maxItems, leaf = 4) {
    const t = new BVH(maxItems, leaf);
    const cap = Math.max(64, Math.ceil(maxItems / leaf) * 4 + 4096);
    t.B = new Float32Array(cap * 6);
    t.N = new Int32Array(cap * 2);
    t.count = 0;
    t.order = new Int32Array(maxItems);
    return t;
  }
  alloc(k) {
    if ((this.count + k) * 6 > this.B.length) {
      const c = Math.max((this.B.length / 6) * 2, this.count + k + 64);
      const B = new Float32Array(c * 6),
        N = new Int32Array(c * 2);
      B.set(this.B);
      N.set(this.N);
      this.B = B;
      this.N = N;
    }
    const i = this.count;
    this.count += k;
    return i;
  }
  build(bounds, first, n) {
    const root = this.alloc(1),
      O = this.order,
      leaf = this.leaf;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = first * 6, e = (first + n) * 6; i < e; i += 6) {
      if (bounds[i] < x0) x0 = bounds[i];
      if (bounds[i + 1] < y0) y0 = bounds[i + 1];
      if (bounds[i + 2] < z0) z0 = bounds[i + 2];
      if (bounds[i + 3] > x1) x1 = bounds[i + 3];
      if (bounds[i + 4] > y1) y1 = bounds[i + 4];
      if (bounds[i + 5] > z1) z1 = bounds[i + 5];
    }
    const K = this.kk && this.kk.length >= n ? this.kk : (this.kk = new Uint32Array(n)),
      sc = 511.5 / Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-9);
    for (let i = 0; i < n; i++) {
      const o = (first + i) * 6;
      K[i] =
        spread((((bounds[o] + bounds[o + 3]) * 0.5 - x0) * sc) | 0) |
        (spread((((bounds[o + 1] + bounds[o + 4]) * 0.5 - y0) * sc) | 0) << 1) |
        (spread((((bounds[o + 2] + bounds[o + 5]) * 0.5 - z0) * sc) | 0) << 2);
    }
    if (!this.sc || this.sc[0].length < n) this.sc = [0, 1, 2, 3].map(() => new Uint32Array(n));
    let ka = K,
      kb = this.sc[0],
      oa = this.sc[1],
      ob = this.sc[2];
    for (let i = 0; i < n; i++) oa[i] = i;
    const cnt = new Uint32Array(1024);
    for (let sh = 0; sh < 30; sh += 10) {
      cnt.fill(0);
      for (let i = 0; i < n; i++) cnt[(ka[i] >>> sh) & 1023]++;
      let acc = 0;
      for (let i = 0; i < 1024; i++) {
        const c = cnt[i];
        cnt[i] = acc;
        acc += c;
      }
      for (let i = 0; i < n; i++) {
        const k = ka[i],
          d = cnt[(k >>> sh) & 1023]++;
        kb[d] = k;
        ob[d] = oa[i];
      }
      let sw = ka;
      ka = kb;
      kb = sw;
      sw = oa;
      oa = ob;
      ob = sw;
    }
    for (let i = 0; i < n; i++) O[first + i] = first + oa[i];
    this.alloc(2 * Math.ceil(n / Math.max(1, leaf / 2)) + 4);
    this.count = root + 1;
    const B = this.B,
      N = this.N,
      st = new Int32Array(1024);
    let sp = 0;
    st[sp++] = root;
    st[sp++] = 0;
    st[sp++] = n;
    while (sp) {
      const e = st[--sp],
        s = st[--sp],
        node = st[--sp],
        c = e - s;
      if (c <= leaf) {
        N[node * 2] = first + s;
        N[node * 2 + 1] = c;
        let a0 = Infinity,
          a1 = Infinity,
          a2 = Infinity,
          b0 = -Infinity,
          b1 = -Infinity,
          b2 = -Infinity;
        for (let i = first + s; i < first + e; i++) {
          const o = O[i] * 6;
          if (bounds[o] < a0) a0 = bounds[o];
          if (bounds[o + 1] < a1) a1 = bounds[o + 1];
          if (bounds[o + 2] < a2) a2 = bounds[o + 2];
          if (bounds[o + 3] > b0) b0 = bounds[o + 3];
          if (bounds[o + 4] > b1) b1 = bounds[o + 4];
          if (bounds[o + 5] > b2) b2 = bounds[o + 5];
        }
        const o = node * 6;
        B[o] = a0;
        B[o + 1] = a1;
        B[o + 2] = a2;
        B[o + 3] = b0;
        B[o + 4] = b1;
        B[o + 5] = b2;
        continue;
      }
      let m = s + (c >> 1);
      const diff = ka[s] ^ ka[e - 1];
      if (diff && c > 2 * leaf) {
        const bit = 1 << (31 - Math.clz32(diff));
        let l = s,
          h = e - 1;
        while (h - l > 1) {
          const q = (l + h) >> 1;
          if (ka[q] & bit) h = q;
          else l = q;
        }
        if (h - s > c >> 3 && e - h > c >> 3) m = h;
      }
      const L = this.count;
      this.count += 2;
      if (this.count * 6 > B.length) throw new Error('bvh capacity');
      N[node * 2] = L;
      N[node * 2 + 1] = 0;
      st[sp++] = L + 1;
      st[sp++] = m;
      st[sp++] = e;
      st[sp++] = L;
      st[sp++] = s;
      st[sp++] = m;
    }
    for (let i = this.count - 1; i >= root; i--) {
      if (N[i * 2 + 1]) continue;
      const o = i * 6,
        l = N[i * 2] * 6,
        r = l + 6;
      for (let k = 0; k < 3; k++) {
        B[o + k] = B[l + k] < B[r + k] ? B[l + k] : B[r + k];
        B[o + 3 + k] = B[l + 3 + k] > B[r + 3 + k] ? B[l + 3 + k] : B[r + 3 + k];
      }
    }
    return root;
  }
}

function spread(v) {
  v &= 0x3ff;
  v = (v | (v << 16)) & 0x30000ff;
  v = (v | (v << 8)) & 0x300f00f;
  v = (v | (v << 4)) & 0x30c30c3;
  return (v | (v << 2)) & 0x9249249;
}

export function rayBox(B, o, ox, oy, oz, ix, iy, iz, tmax) {
  let a = (B[o] - ox) * ix,
    b = (B[o + 3] - ox) * ix,
    t0 = a < b ? a : b,
    t1 = a < b ? b : a;
  a = (B[o + 1] - oy) * iy;
  b = (B[o + 4] - oy) * iy;
  let l = a < b ? a : b,
    h = a < b ? b : a;
  if (l > t0) t0 = l;
  if (h < t1) t1 = h;
  a = (B[o + 2] - oz) * iz;
  b = (B[o + 5] - oz) * iz;
  l = a < b ? a : b;
  h = a < b ? b : a;
  if (l > t0) t0 = l;
  if (h < t1) t1 = h;
  return t1 >= t0 && t1 >= 0 && t0 <= tmax ? t0 : Infinity;
}
export function boxD2(B, o, x, y, z) {
  let dx = B[o] - x;
  if (dx < 0) {
    dx = x - B[o + 3];
    if (dx < 0) dx = 0;
  }
  let dy = B[o + 1] - y;
  if (dy < 0) {
    dy = y - B[o + 4];
    if (dy < 0) dy = 0;
  }
  let dz = B[o + 2] - z;
  if (dz < 0) {
    dz = z - B[o + 5];
    if (dz < 0) dz = 0;
  }
  return dx * dx + dy * dy + dz * dz;
}

export function triClosest(T, o, px, py, pz, out, w) {
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2],
    bx = T[o + 3],
    by = T[o + 4],
    bz = T[o + 5],
    cx = T[o + 6],
    cy = T[o + 7],
    cz = T[o + 8];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  let u = 0,
    v = 0;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    /* A */
  } else {
    const bpx = px - bx,
      bpy = py - by,
      bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) u = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3);
    else {
      const qx = px - cx,
        qy = py - cy,
        qz = pz - cz;
      const d5 = abx * qx + aby * qy + abz * qz,
        d6 = acx * qx + acy * qy + acz * qz;
      const vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) v = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) v = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          v = (d4 - d3) / (d4 - d3 + (d5 - d6));
          u = 1 - v;
        } else {
          const dn = 1 / (va + vb + vc);
          u = vb * dn;
          v = vc * dn;
        }
      }
    }
  }
  const x = ax + abx * u + acx * v,
    y = ay + aby * u + acy * v,
    z = az + abz * u + acz * v;
  out[w] = x;
  out[w + 1] = y;
  out[w + 2] = z;
  const dx = px - x,
    dy = py - y,
    dz = pz - z;
  return dx * dx + dy * dy + dz * dz;
}

export function triRay(T, o, ox, oy, oz, dx, dy, dz) {
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2];
  const e1x = T[o + 3] - ax,
    e1y = T[o + 4] - ay,
    e1z = T[o + 5] - az,
    e2x = T[o + 6] - ax,
    e2y = T[o + 7] - ay,
    e2z = T[o + 8] - az;
  const px = dy * e2z - dz * e2y,
    py = dz * e2x - dx * e2z,
    pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-14 && det < 1e-14) return Infinity;
  const inv = 1 / det,
    tx = ox - ax,
    ty = oy - ay,
    tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-6 || u > 1 + 1e-6) return Infinity;
  const qx = ty * e1z - tz * e1y,
    qy = tz * e1x - tx * e1z,
    qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -1e-6 || u + v > 1 + 1e-6) return Infinity;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t >= 0 ? t : Infinity;
}
