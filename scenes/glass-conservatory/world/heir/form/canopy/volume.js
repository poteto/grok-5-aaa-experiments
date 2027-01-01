const LEAFY = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|grass|needle)/i;

export function foliageOf(objects) {
  const out = [];
  for (const o of objects) {
    const g = o?.geometry,
      m = o?.material || {};
    if (
      !g?.position ||
      !g.index ||
      g.index.length < 3 ||
      o.far ||
      (o.noGI && !o.skin) ||
      o.ownPipeline ||
      o.pl?.transparent
    )
      continue;
    if (!(o.pl ? o.pl.translucent : m.translucentShadow || o.giMode === 'foliage' || LEAFY.test(String(m.name || ''))))
      continue;
    const I = o.instData || o.instances,
      ni = o.instCount ?? (I ? (I.length / 16) | 0 : 1);
    if (o.dynamic) continue;
    if (o.visible === false) continue;
    let M = I && ni > 0 ? (I.length > ni * 16 ? I.subarray(0, ni * 16) : I) : null;
    if (M && ni === 1 && m.vertexWgsl && !(Math.abs(M[0]) + Math.abs(M[5]) + Math.abs(M[10]) > 1e-3)) M = null;
    out.push({ geometry: g, instances: M, name: o.name || '', mat: m.name || '' });
  }
  return out;
}

export function voxelize(parts, recs, box, cell = 0.125) {
  const [lo, hi] = box;
  let n = [0, 1, 2].map((k) => Math.max(4, Math.ceil((hi[k] - lo[k]) / cell)));
  const tot = n[0] * n[1] * n[2];
  if (tot > 4e6) {
    cell *= Math.cbrt(tot / 4e6);
    n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell));
  }
  const [nx, ny, nz] = n,
    sxy = nx * ny,
    A = new Float32Array(sxy * nz),
    inv = 1 / cell,
    ox = lo[0],
    oy = lo[1],
    oz = lo[2];
  let area = 0;
  const put = (x, y, z, a) => {
    const i = Math.floor((x - ox) * inv),
      j = Math.floor((y - oy) * inv),
      k = Math.floor((z - oz) * inv);
    if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
      A[i + j * nx + k * sxy] += a;
      area += a;
    }
  };
  const all = (recs || []).flatMap((r) => (r?.tail ? [r, r.tail] : [r]));
  for (const r of all) {
    const L = r?.leaves;
    if (!L) continue;
    let gone = null;
    if (r.hidden && r.sprays) {
      gone = new Uint8Array(L.length >> 4);
      const S = r.sprays;
      for (let k = 0; k < r.hidden.length; k++)
        if (r.hidden[k]) gone.fill(1, S[k * 16 + 8], S[k * 16 + 8] + S[k * 16 + 9]);
    }
    for (let i = 0; i + 15 < L.length; i += 16) {
      if (L[i + 12] > 5 || (gone && gone[i >> 4])) continue;
      const len = L[i + 3],
        a = len * L[i + 7] * 0.65;
      if (!(a > 0)) continue;
      const s = len > cell ? Math.min(4, Math.ceil(len / cell)) : 1;
      for (let q = 0; q < s; q++) {
        const h = (len * (q + 0.5)) / s;
        put(L[i] + L[i + 4] * h, L[i + 1] + L[i + 5] * h, L[i + 2] + L[i + 6] * h, a / s);
      }
    }
  }
  const big = cell * cell * 0.25;
  const cache = new Map();
  let buf = new Float32Array(1 << 16);
  for (const p of parts) {
    const g = p.geometry,
      P = g.position,
      I = g.index,
      M = p.instances,
      ni = M ? (M.length / 16) | 0 : 1;
    if (!ni) continue;
    const nt = (I.length / 3) | 0;
    const ident =
      !M ||
      (ni === 1 && M[0] === 1 && M[5] === 1 && M[10] === 1 && !M[3] && !M[7] && !M[11] && !M[1] && !M[2] && !M[4]);
    if (ident) {
      const step = nt > 20000 ? 2 : 1;
      for (let t = 0; t < nt; t += step) {
        const a = I[t * 3] * 3,
          b = I[t * 3 + 1] * 3,
          c = I[t * 3 + 2] * 3;
        const ax = P[a],
          ay = P[a + 1],
          az = P[a + 2];
        const ux = P[b] - ax,
          uy = P[b + 1] - ay,
          uz = P[b + 2] - az,
          vx = P[c] - ax,
          vy = P[c + 1] - ay,
          vz = P[c + 2] - az;
        const cx = uy * vz - uz * vy,
          cy = uz * vx - ux * vz,
          cz = ux * vy - uy * vx,
          ar = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
        if (!(ar > 0)) continue;
        if (ar > big) {
          const k = Math.min(8, Math.ceil(Math.sqrt(ar / big))),
            w8 = (ar * step) / ((k * (k + 1)) / 2);
          for (let q = 0; q < k; q++)
            for (let w = 0; w < k - q; w++) {
              const f = (q + 0.4) / k,
                h = (w + 0.4) / k;
              put(ax + ux * f + vx * h, ay + uy * f + vy * h, az + uz * f + vz * h, w8);
            }
          continue;
        }
        const i = (((ax + (ux + vx) * 0.3333 - ox) * inv + 1) | 0) - 1,
          j = (((ay + (uy + vy) * 0.3333 - oy) * inv + 1) | 0) - 1,
          k = (((az + (uz + vz) * 0.3333 - oz) * inv + 1) | 0) - 1;
        if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
          A[i + j * nx + k * sxy] += ar * step;
          area += ar * step;
        }
      }
      continue;
    }
    let S = cache.get(I);
    if (!S) {
      const step = ni > 16 && nt > 2000 ? 2 : 1;
      if (buf.length < nt * 4) buf = new Float32Array(nt * 4);
      let w0 = 0;
      for (let t = 0; t < nt; t += step) {
        const a = I[t * 3] * 3,
          b = I[t * 3 + 1] * 3,
          c = I[t * 3 + 2] * 3;
        const ax = P[a],
          ay = P[a + 1],
          az = P[a + 2];
        const ux = P[b] - ax,
          uy = P[b + 1] - ay,
          uz = P[b + 2] - az,
          vx = P[c] - ax,
          vy = P[c + 1] - ay,
          vz = P[c + 2] - az;
        const cx = uy * vz - uz * vy,
          cy = uz * vx - ux * vz,
          cz = ux * vy - uy * vx,
          ar = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
        if (!(ar > 0)) continue;
        buf[w0] = ax + (ux + vx) / 3;
        buf[w0 + 1] = ay + (uy + vy) / 3;
        buf[w0 + 2] = az + (uz + vz) / 3;
        buf[w0 + 3] = ar * step;
        w0 += 4;
      }
      cache.set(I, (S = buf.slice(0, w0)));
    }
    for (let q = 0; q < ni * 16; q += 16) {
      const m0 = M[q],
        m1 = M[q + 1],
        m2 = M[q + 2],
        m3 = M[q + 3],
        m4 = M[q + 4],
        m5 = M[q + 5],
        m6 = M[q + 6],
        m7 = M[q + 7],
        m8 = M[q + 8],
        m9 = M[q + 9],
        m10 = M[q + 10],
        m11 = M[q + 11];
      const det = m0 * (m5 * m10 - m6 * m9) - m1 * (m4 * m10 - m6 * m8) + m2 * (m4 * m9 - m5 * m8),
        sc = Math.pow(Math.abs(det), 2 / 3);
      if (!(sc > 0)) continue;
      for (let s = 0; s < S.length; s += 4) {
        const x = S[s],
          y = S[s + 1],
          z = S[s + 2];
        const i = (((m0 * x + m1 * y + m2 * z + m3 - ox) * inv + 1) | 0) - 1,
          j = (((m4 * x + m5 * y + m6 * z + m7 - oy) * inv + 1) | 0) - 1,
          k = (((m8 * x + m9 * y + m10 * z + m11 - oz) * inv + 1) | 0) - 1;
        if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) {
          const a = S[s + 3] * sc;
          A[i + j * nx + k * sxy] += a;
          area += a;
        }
      }
    }
  }
  return { lo: [...lo], n, cell, A, area };
}

export function crop(V) {
  const [nx, ny, nz] = V.n;
  let top = 0;
  for (let z = 0; z < nz; z++)
    for (let y = ny - 1; y > top; y--) {
      const o = (y + z * ny) * nx;
      let hit = false;
      for (let x = 0; x < nx; x++)
        if (V.A[o + x] > 0) {
          hit = true;
          break;
        }
      if (hit) {
        top = y;
        break;
      }
    }
  const m = Math.min(ny, Math.max(16, Math.ceil((top + 5) / 4) * 4));
  if (m === ny) return V;
  const A = new Float32Array(nx * m * nz);
  for (let z = 0; z < nz; z++) A.set(V.A.subarray(z * nx * ny, z * nx * ny + nx * m), z * nx * m);
  return { ...V, n: [nx, m, nz], A };
}

export function blur(src, n, r, it = 2, edge = 0) {
  const [nx, ny, nz] = n,
    sxy = nx * ny;
  let a = src.slice();
  if (r < 1) return a;
  let b = new Float32Array(src.length);
  const w = 1 / (2 * r + 1),
    clampE = edge == null;
  const acc = new Float32Array(sxy);
  const lanes = (len, s, cnt, base) => {
    if (clampE) for (let i = 0; i < cnt; i++) acc[i] = a[base + i] * r;
    else acc.fill(edge * r, 0, cnt);
    for (let k = 0; k <= r; k++) {
      if (k < len) {
        const o = base + k * s;
        for (let i = 0; i < cnt; i++) acc[i] += a[o + i];
      } else if (clampE) {
        const o = base + (len - 1) * s;
        for (let i = 0; i < cnt; i++) acc[i] += a[o + i];
      }
    }
    for (let k = 0; k < len; k++) {
      const o = base + k * s,
        kp = k + r + 1,
        km = k - r;
      const add = kp < len || clampE,
        sub = km >= 0 || clampE;
      const p = base + (kp < len ? kp : len - 1) * s,
        m = base + (km >= 0 ? km : 0) * s;
      if (add && sub)
        for (let i = 0; i < cnt; i++) {
          const v = acc[i];
          b[o + i] = v * w;
          acc[i] = Math.fround(v + a[p + i]) - a[m + i];
        }
      else if (add)
        for (let i = 0; i < cnt; i++) {
          const v = acc[i];
          b[o + i] = v * w;
          acc[i] = v + a[p + i];
        }
      else if (sub)
        for (let i = 0; i < cnt; i++) {
          const v = acc[i];
          b[o + i] = v * w;
          acc[i] = v - a[m + i];
        }
      else for (let i = 0; i < cnt; i++) b[o + i] = acc[i] * w;
    }
  };
  const k0 = Math.min(r + 1, nx),
    m0 = Math.min(nx, r),
    m1 = Math.max(m0, nx - r - 1);
  for (let t = 0; t < it; t++) {
    for (let o = 0; o < a.length; o += nx) {
      const e0 = clampE ? a[o] : 0,
        e1 = clampE ? a[o + nx - 1] : 0;
      let s = e0 * r;
      for (let k = 0; k < k0; k++) s += a[o + k];
      for (let k = k0; k <= r; k++) s += e1;
      for (let k = 0; k < m0; k++) {
        b[o + k] = s * w;
        const kp = k + r + 1;
        s += (kp < nx ? a[o + kp] : e1) - e0;
      }
      for (let k = m0; k < m1; k++) {
        b[o + k] = s * w;
        s += a[o + k + r + 1] - a[o + k - r];
      }
      for (let k = m1; k < nx; k++) {
        b[o + k] = s * w;
        s += e1 - a[o + k - r];
      }
    }
    let q = a;
    a = b;
    b = q;
    for (let z = 0; z < nz; z++) lanes(ny, nx, nx, z * sxy);
    q = a;
    a = b;
    b = q;
    lanes(nz, sxy, sxy, 0);
    q = a;
    a = b;
    b = q;
  }
  return a;
}

export function down(src, n, f = 2) {
  const [nx, ny, nz] = n,
    mx = Math.ceil(nx / f),
    my = Math.ceil(ny / f),
    mz = Math.ceil(nz / f),
    o = new Float32Array(mx * my * mz),
    w = 1 / (f * f * f);
  const xm = new Int32Array(nx);
  for (let x = 0; x < nx; x++) xm[x] = (x / f) | 0;
  let i = 0;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      const r = ((y / f) | 0) * mx + ((z / f) | 0) * mx * my;
      for (let x = 0; x < nx; x++, i++) {
        const v = src[i];
        if (v !== 0) o[r + xm[x]] += v * w;
      }
    }
  return { a: o, n: [mx, my, mz] };
}

export function sweep(E, n, cell, d, out, keep = 1, wall = null) {
  const ad = [Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])];
  const ax = ad[0] >= ad[1] && ad[0] >= ad[2] ? 0 : ad[1] >= ad[2] ? 1 : 2;
  const ua = ax === 0 ? 1 : 0,
    va = ax === 2 ? 1 : 2,
    st = [1, n[0], n[0] * n[1]];
  const na = n[ax],
    nu = n[ua],
    nv = n[va],
    sa = st[ax],
    su = st[ua],
    sv = st[va];
  const sg = d[ax] > 0 ? 1 : -1,
    len = cell / ad[ax];
  const du = Math.max(-0.999, Math.min(0.999, d[ua] / ad[ax])),
    dv = Math.max(-0.999, Math.min(0.999, d[va] / ad[ax]));
  const face = (axis, side) => (wall ? wall(axis, side) : 0);
  const wA = face(ax, sg),
    wU = face(ua, du > 0 ? 1 : -1),
    wV = face(va, dv > 0 ? 1 : -1);
  const pu = nu + 2,
    pv = nv + 2;
  let prev = new Float32Array(pu * pv),
    cur = new Float32Array(pu * pv);
  prev.fill(wA);
  const iu = Math.floor(du),
    iv = Math.floor(dv),
    fu = du - iu,
    fv = dv - iv;
  const w00 = (1 - fu) * (1 - fv) * keep,
    w10 = fu * (1 - fv) * keep,
    w01 = (1 - fu) * fv * keep,
    w11 = fu * fv * keep;
  const off = iu + iv * pu;
  const pad = (s) => {
    for (let i = 0; i < pu; i++) {
      s[i] = wV;
      s[(pv - 1) * pu + i] = wV;
    }
    for (let j = 1; j < pv - 1; j++) {
      s[j * pu] = wU;
      s[j * pu + pu - 1] = wU;
    }
  };
  pad(cur);
  for (let q = 0; q < na; q++) {
    const k = sg > 0 ? na - 1 - q : q,
      base = k * sa;
    for (let j = 0; j < nv; j++) {
      let g = base + j * sv,
        c = (j + 1) * pu + 1;
      for (let i = 0; i < nu; i++, g += su, c++) {
        const p = c + off,
          t = prev[p] * w00 + prev[p + 1] * w10 + prev[p + pu] * w01 + prev[p + pu + 1] * w11;
        const e = E[g] * len;
        out[g] = t + 0.5 * e;
        cur[c] = t + e;
      }
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
    if (q === 0) pad(cur);
  }
  return out;
}

export function solids(parts, V, re = /^(brick|stone|rock|wood|paint)/i) {
  const [nx, ny, nz] = V.n,
    O = new Float32Array(V.A.length),
    inv = 1 / V.cell,
    [ox, oy, oz] = V.lo;
  for (const p of parts) {
    const g = p?.geometry;
    if (
      !g?.position ||
      !g.index ||
      p.far ||
      p.instances ||
      p.dynamic ||
      p.castShadow === false ||
      !re.test(String(p.material?.name || p.mat || ''))
    )
      continue;
    const P = g.position,
      I = g.index;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        ax = P[a],
        ay = P[a + 1],
        az = P[a + 2];
      const ux = P[b] - ax,
        uy = P[b + 1] - ay,
        uz = P[b + 2] - az,
        vx = P[c] - ax,
        vy = P[c + 1] - ay,
        vz = P[c + 2] - az;
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx,
        ar = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (!(ar > 0)) continue;
      const k = Math.min(24, Math.max(1, Math.ceil(Math.sqrt(2 * ar) * inv * 1.2)));
      for (let q = 0; q < k; q++)
        for (let w = 0; w < k - q; w++) {
          const f = (q + 0.4) / k,
            h = (w + 0.4) / k;
          const i = Math.floor((ax + ux * f + vx * h - ox) * inv),
            j = Math.floor((ay + uy * f + vy * h - oy) * inv),
            l = Math.floor((az + uz * f + vz * h - oz) * inv);
          if (i >= 0 && j >= 0 && l >= 0 && i < nx && j < ny && l < nz)
            O[i + j * nx + l * nx * ny] += (ar * 2) / (k * (k + 1));
        }
    }
  }
  return O;
}

function skyDirs() {
  const D = [[0.02, 1, 0.01, 1.4]];
  const ring = (cnt, el, w, ph) => {
    for (let i = 0; i < cnt; i++) {
      const a = ((i + ph) / cnt) * Math.PI * 2,
        c = Math.cos(el);
      D.push([Math.cos(a) * c, Math.sin(el), Math.sin(a) * c, w]);
    }
  };
  ring(4, 1.0, 1.3, 0.3);
  ring(6, 0.5, 1.0, 0.1);
  ring(6, 0.1, 0.6, 0.6);
  ring(3, -0.55, 0.3, 0.4);
  return D.map(([x, y, z, w]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l, w];
  });
}

export const SOLVE = { ext: 0.4, cap: 24, reach: 3.0, sunReach: 3, solid: 1.0, alb: 0.3, sunK: 6, pen: true };

export function solve(V, sun, O = null, cfg = {}) {
  const C = { ...SOLVE, ...cfg },
    n = V.n,
    N = V.A.length,
    cell = V.cell,
    k3 = 1 / (cell * cell * cell);
  const E = new Float32Array(N),
    ES = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const l = Math.min(C.cap, V.A[i] * k3);
    E[i] = l * C.ext;
    ES[i] = E[i] + (O ? Math.min(20, O[i] * k3 * C.solid) : 0);
  }
  const EX = new Float32Array(1026);
  for (let i = 0; i < 1026; i++) EX[i] = Math.exp(-i / 128);
  const wall = (ax, s) => (ax === 1 && s < 0 ? 6 : 0);
  const cE = down(E, n),
    cS = down(ES, n),
    cn = cE.n,
    cN = cE.a.length,
    cc = cell * 2;
  const Tc = new Float32Array(cN),
    vis = new Float32Array(cN),
    open = new Float32Array(cN),
    enc = new Float32Array(cN),
    dx = new Float32Array(cN),
    dy = new Float32Array(cN),
    dz = new Float32Array(cN);
  const D = skyDirs();
  let wsum = 0,
    ne = 0;
  for (const [x, y, z, w] of D) {
    const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)),
      keep = Math.exp(-(cc / m) / C.reach);
    sweep(cS.a, cn, cc, [x, y, z], Tc, keep, wall);
    wsum += w;
    const wx = w * x,
      wy = w * y,
      wz = w * z,
      se = y > -0.1 && y < 0.7 ? 1 : 0;
    ne += se;
    EX[1025] = 0;
    for (let i = 0; i < cN; i++) {
      let q = (Tc[i] * 128) | 0;
      if (q > 1024) q = 1025;
      const t = EX[q];
      vis[i] += t * w;
      open[i] += t;
      dx[i] += wx * t;
      dy[i] += wy * t;
      dz[i] += wz * t;
      if (se) enc[i] += 1 - t;
    }
  }
  for (let i = 0; i < cN; i++) {
    const v = vis[i] || 1e-6;
    dx[i] /= v;
    dy[i] /= v;
    dz[i] /= v;
    vis[i] /= wsum;
    open[i] /= D.length;
    enc[i] /= ne;
  }
  const sm = Math.max(Math.abs(sun[0]), Math.abs(sun[1]), Math.abs(sun[2]));
  const tau = C.pen || !O ? sweep(E, n, cell, sun, new Float32Array(N), Math.exp(-(cell / sm) / C.sunReach)) : null;
  const tauS = O ? sweep(ES, n, cell, sun, new Float32Array(N), 1) : tau;
  const cT = down(tauS, n);
  const src = new Float32Array(cN);
  for (let i = 0; i < cN; i++) src[i] = C.alb * (vis[i] + C.sunK * Math.exp(-cT.a[i]));
  const G = [];
  for (const [x, y, z] of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 1, 1],
    [1, 1, -1],
    [-1, 1, 1],
    [-1, 1, -1],
    [1, -1, 1],
    [1, -1, -1],
    [-1, -1, 1],
    [-1, -1, -1],
  ]) {
    const l = Math.hypot(x, y, z);
    G.push([x / l, y / l, z / l]);
  }
  const J = new Float32Array(cN);
  let cur = src;
  for (let it = 0; it < 2; it++) {
    const F = new Float32Array(cN);
    for (const d of G) gather(cS.a, cE.a, cur, cn, cc, d, F, 1 / G.length, Math.exp(-cc / 2.5));
    for (let i = 0; i < cN; i++) J[i] += F[i];
    cur = F.map((v) => v * C.alb);
  }
  return { E, ES, vis, open, enc, dx, dy, dz, tau, tauS, cE: cE.a, cT: cT.a, J, cn, C };
}

function gather(ES, E, S, n, cell, d, out, w, keep) {
  const ad = [Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])];
  const ax = ad[0] >= ad[1] && ad[0] >= ad[2] ? 0 : ad[1] >= ad[2] ? 1 : 2;
  const ua = ax === 0 ? 1 : 0,
    va = ax === 2 ? 1 : 2,
    st = [1, n[0], n[0] * n[1]];
  const na = n[ax],
    nu = n[ua],
    nv = n[va],
    sa = st[ax],
    su = st[ua],
    sv = st[va];
  const sg = d[ax] > 0 ? 1 : -1,
    len = cell / ad[ax];
  const du = Math.max(-0.999, Math.min(0.999, d[ua] / ad[ax])),
    dv = Math.max(-0.999, Math.min(0.999, d[va] / ad[ax]));
  const pu = nu + 2,
    pv = nv + 2;
  let prev = new Float32Array(pu * pv),
    cur = new Float32Array(pu * pv);
  const iu = Math.floor(du),
    iv = Math.floor(dv),
    fu = du - iu,
    fv = dv - iv,
    off = iu + iv * pu;
  const w00 = (1 - fu) * (1 - fv) * keep,
    w10 = fu * (1 - fv) * keep,
    w01 = (1 - fu) * fv * keep,
    w11 = fu * fv * keep;
  for (let q = 0; q < na; q++) {
    const base = (sg > 0 ? na - 1 - q : q) * sa;
    for (let j = 0; j < nv; j++) {
      let g = base + j * sv,
        c = (j + 1) * pu + 1;
      for (let i = 0; i < nu; i++, g += su, c++) {
        const p = c + off,
          L = prev[p] * w00 + prev[p + 1] * w10 + prev[p + pu] * w01 + prev[p + pu + 1] * w11;
        out[g] += L * w;
        const es = ES[g];
        if (es > 1e-4) {
          const tr = 1 / (1 + es * len + 0.5 * es * len * es * len);
          cur[c] = L * tr + (1 - tr) * S[g] * (E[g] / es);
        } else cur[c] = L;
      }
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
}

function up(a, cn, n, f) {
  const [nx, ny, nz] = n,
    [cx, cy, cz] = cn,
    o = new Float32Array(nx * ny * nz),
    cs = cx * cy;
  const tab = (len, cl) => {
    const I = new Int32Array(len),
      W = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let x = (i + 0.5) / f - 0.5;
      x = x < 0 ? 0 : x > cl - 1.001 ? cl - 1.001 : x;
      I[i] = x | 0;
      W[i] = x - I[i];
    }
    return [I, W];
  };
  const [ix, wx] = tab(nx, cx),
    [iy, wy] = tab(ny, cy),
    [iz, wz] = tab(nz, cz);
  const row = new Float32Array(cx);
  let i = 0;
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++) {
      const b = iy[y] * cx + iz[z] * cs,
        v = wy[y],
        w = wz[z];
      for (let x = 0; x < cx; x++) {
        const p = a[b + x] + (a[b + x + cx] - a[b + x]) * v,
          q = a[b + x + cs] + (a[b + x + cs + cx] - a[b + x + cs]) * v;
        row[x] = p + (q - p) * w;
      }
      for (let x = 0; x < nx; x++, i++) {
        const k = ix[x];
        o[i] = row[k] + (row[k + 1] - row[k]) * wx[x];
      }
    }
  return o;
}

function sampler(cn, n, f, at) {
  const [nx, ny, nz] = n,
    [cx, cy, cz] = cn,
    cs = cx * cy,
    sxy = nx * ny,
    M = at.length;
  const tab = (len, cl, st) => {
    const I = new Int32Array(len),
      W = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let x = (i + 0.5) / f - 0.5;
      x = x < 0 ? 0 : x > cl - 1.001 ? cl - 1.001 : x;
      I[i] = x | 0;
      W[i] = x - I[i];
      I[i] *= st;
    }
    return [I, W];
  };
  const [ix, wx] = tab(nx, cx, 1),
    [iy, wy] = tab(ny, cy, cx),
    [iz, wz] = tab(nz, cz, cs);
  const B = new Int32Array(M),
    U = new Float32Array(M),
    Vv = new Float32Array(M),
    Ww = new Float32Array(M);
  for (let q = 0; q < M; q++) {
    const i = at[q],
      z = (i / sxy) | 0,
      r = i - z * sxy,
      y = (r / nx) | 0,
      x = r - y * nx;
    B[q] = ix[x] + iy[y] + iz[z];
    U[q] = wx[x];
    Vv[q] = wy[y];
    Ww[q] = wz[z];
  }
  return (a) => {
    const o = new Float32Array(M);
    for (let q = 0; q < M; q++) {
      const b = B[q],
        c = b + cs,
        v = Vv[q],
        w = Ww[q];
      const p0 = a[b] + (a[b + cx] - a[b]) * v,
        q0 = a[c] + (a[c + cx] - a[c]) * v;
      const p1 = a[b + 1] + (a[b + 1 + cx] - a[b + 1]) * v,
        q1 = a[c + 1] + (a[c + 1 + cx] - a[c + 1]) * v;
      const r0 = p0 + (q0 - p0) * w,
        r1 = p1 + (q1 - p1) * w;
      o[q] = r0 + (r1 - r0) * U[q];
    }
    return o;
  };
}

function grow(m, N, s) {
  for (let i = N - 1; i >= s; i--) if (m[i - s] === 1 && !m[i]) m[i] = 2;
  for (let i = 0; i < N - s; i++) if (m[i + s] === 1 && !m[i]) m[i] = 2;
  for (let i = 0; i < N; i++) if (m[i]) m[i] = 1;
}

const hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

const rad = (sigma, cell) => Math.max(1, Math.round((Math.sqrt(6 * (sigma / cell) ** 2 + 1) - 1) / 2));

function grad(D, m) {
  const [a, b, c] = m,
    s = a * b,
    X = new Float32Array(D.length),
    Y = new Float32Array(D.length),
    Z = new Float32Array(D.length);
  let i = 0;
  for (let z = 0; z < c; z++)
    for (let y = 0; y < b; y++)
      for (let x = 0; x < a; x++, i++) {
        X[i] = (D[x > 0 ? i - 1 : i] - D[x < a - 1 ? i + 1 : i]) * 0.5;
        Y[i] = (D[y > 0 ? i - a : i] - D[y < b - 1 ? i + a : i]) * 0.5;
        Z[i] = (D[z > 0 ? i - s : i] - D[z < c - 1 ? i + s : i]) * 0.5;
      }
  return [X, Y, Z];
}

function masses(D, n, floor) {
  const [nx, ny, nz] = n,
    N = D.length,
    s = nx * ny,
    up1 = new Int32Array(N).fill(-1),
    off = new Int32Array(26);
  let no_ = 0;
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y || z) off[no_++] = x + y * nx + z * s;
  for (let z = 1; z < nz - 1; z++)
    for (let y = 1; y < ny - 1; y++)
      for (let x = 1; x < nx - 1; x++) {
        const i = x + y * nx + z * s;
        if (D[i] < floor) continue;
        let b = i,
          bv = D[i];
        for (let q = 0; q < 26; q++) {
          const j = i + off[q];
          if (D[j] > bv) {
            bv = D[j];
            b = j;
          }
        }
        up1[i] = b;
      }
  const lab = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (up1[i] < 0 || lab[i] >= 0) continue;
    let j = i,
      g = 0;
    while (up1[j] !== j && lab[j] < 0 && g++ < 500) j = up1[j];
    const r = lab[j] >= 0 ? lab[j] : j;
    j = i;
    g = 0;
    while (lab[j] < 0 && g++ < 500) {
      lab[j] = r;
      j = up1[j];
    }
  }
  return lab;
}

export function seen(V, E, cams, W = 48, H = 27) {
  const [nx, ny, nz] = V.n,
    S = new Float32Array(E.length),
    inv = 1 / V.cell,
    [ox, oy, oz] = V.lo,
    st = V.cell * 0.8;
  const ex = nx * V.cell,
    ey = ny * V.cell,
    ez = nz * V.cell;
  const enter = (p, d, e) => (p < 0 ? (d > 0 ? -p / d : 1e9) : p >= e ? (d < 0 ? (e - p) / d : 1e9) : 0);
  for (const c of cams) {
    const o = c.position;
    let f = [c.target[0] - o[0], c.target[1] - o[1], c.target[2] - o[2]];
    let l = hyp(...f) || 1;
    f = f.map((v) => v / l);
    let r = [-f[2], 0, f[0]];
    l = hyp(...r) || 1;
    r = r.map((v) => v / l);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
      ty = Math.tan(c.fovY / 2),
      tx = (ty * 16) / 9;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const a = (((i + 0.5) / W) * 2 - 1) * tx,
          b = (((j + 0.5) / H) * 2 - 1) * ty;
        let dx = f[0] + r[0] * a + u[0] * b,
          dy = f[1] + r[1] * a + u[1] * b,
          dz = f[2] + r[2] * a + u[2] * b;
        l = st / hyp(dx, dy, dz);
        dx *= l;
        dy *= l;
        dz *= l;
        let x = o[0] - ox,
          y = o[1] - oy,
          z = o[2] - oz,
          T = 1;
        if (x < 0 || y < 0 || z < 0 || x >= ex || y >= ey || z >= ez) {
          const t0 = Math.max(enter(x, dx, ex), enter(y, dy, ey), enter(z, dz, ez)) - 0.5;
          if (!(t0 < 1e4)) continue;
          x += dx * t0;
          y += dy * t0;
          z += dz * t0;
        }
        for (let k = 0; k < 120 && T > 0.08; k++) {
          x += dx;
          y += dy;
          z += dz;
          const ci = (x * inv) | 0,
            cj = (y * inv) | 0,
            ck = (z * inv) | 0;
          if (x < 0 || y < 0 || z < 0 || ci >= nx || cj >= ny || ck >= nz) break;
          const q = ci + cj * nx + ck * nx * ny,
            e = E[q];
          if (e > 0) {
            const x1 = e * st * 1.5,
              ab = (T * x1) / (1 + x1);
            S[q] += ab;
            T -= ab;
          }
        }
      }
  }
  return S;
}

export const SHAPE = {
  s1: 0.7,
  s2: 1.3,
  mix2: 1.2,
  seg: 0.8,
  region: 2.6,
  near: 1.2,
  nearK: 0.6,
  glob: 0.08,
  key: 0.45,
  top: 0.5,
  seen: 1.5,
  camK: 0.9,
  hK: 0.5,
  bK: 1.0,
  eK: 0.6,
  ring: 0.4,
  nk: 0.5,
  gk: 1.5,
  hr: 1.0,
  br: 0.5,
};
export const RANGE = 3;
export const CAL = 12;
export const SIGS = ['form', 'gap', 'sky', 'sun', 'ms', 'shell'];

export function shape(V, R, sun, cfg = {}, extra = {}) {
  const C = { ...SHAPE, ...cfg },
    n = V.n,
    [nx, ny, nz] = n,
    N = V.A.length,
    sxy = nx * ny,
    cell = V.cell;
  const D0 = R.E.slice();
  const g0 = Math.min(ny - 4, Math.max(1, Math.round((0.1 - V.lo[1]) / cell))),
    g1 = g0 + Math.max(2, Math.round(0.4 / cell));
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      let m = 0;
      for (let y = g0; y < g1; y++) m = Math.max(m, D0[x + y * nx + z * sxy]);
      if (m > 0)
        for (let y = 0; y < g0; y++) {
          const i = x + y * nx + z * sxy;
          D0[i] = Math.max(D0[i], m);
        }
    }
  const F2 = cell < 0.2 ? 2 : 1,
    c2 = F2 > 1 ? down(D0, n, 2) : { a: D0, n },
    sn = c2.n,
    sN = c2.a.length,
    sc = cell * F2;
  const D1 = blur(c2.a, sn, rad(C.s1, sc), 2, null),
    D2 = blur(c2.a, sn, rad(C.s2, sc), 2, null);
  const [g1x, g1y, g1z] = grad(D1, sn),
    [g2x, g2y, g2z] = grad(D2, sn);
  const NX = new Float32Array(sN),
    NY = new Float32Array(sN),
    NZ = new Float32Array(sN);
  const e1 = 0.15 * sc,
    e2 = 0.04 * sc;
  for (let i = 0; i < sN; i++) {
    const k1 = 1 / (hyp(g1x[i], g1y[i], g1z[i]) + e1),
      k2 = C.mix2 / (hyp(g2x[i], g2y[i], g2z[i]) + e2);
    const x = g1x[i] * k1 + g2x[i] * k2,
      y = g1y[i] * k1 + g2y[i] * k2,
      z = g1z[i] * k1 + g2z[i] * k2;
    const l = Math.max(1, hyp(x, y, z));
    NX[i] = x / l;
    NY[i] = y / l;
    NZ[i] = z / l;
  }
  const DS = blur(c2.a, sn, rad(C.seg, sc), 2, 0),
    lab = masses(DS, sn, 0.08),
    ss = sn[0] * sn[1];
  const bnd = new Float32Array(sN),
    nb = [1, -1, sn[0], -sn[0], ss, -ss];
  const peaks = new Set();
  for (let z = 1; z < sn[2] - 1; z++)
    for (let y = 1; y < sn[1] - 1; y++)
      for (let x = 1; x < sn[0] - 1; x++) {
        const i = x + y * sn[0] + z * ss,
          l = lab[i];
        if (l < 0) continue;
        peaks.add(l);
        for (let q = 0; q < 6; q++) {
          const k = lab[i + nb[q]];
          if (k >= 0 && k !== l) {
            bnd[i] = Math.min(1, DS[i] / 0.6);
            break;
          }
        }
      }
  const bnd0 = blur(bnd, sn, rad(C.br, sc), 2, 0);
  const cE = F2 > 1 ? R.cE || down(R.E, n, 2).a : R.E,
    hy = new Float32Array(sN),
    hy2 = new Float32Array(sN);
  for (let i = 0; i < sN; i++) {
    const y = (((i / sn[0]) | 0) % sn[1]) * sc;
    hy[i] = cE[i] * y;
    hy2[i] = cE[i] * y * y;
  }
  const hr = rad(C.hr, sc),
    hw = blur(cE, sn, hr, 2, 0),
    hm = blur(hy, sn, hr, 2, 0),
    hq = blur(hy2, sn, hr, 2, 0),
    H0 = new Float32Array(sN);
  for (let i = 0; i < sN; i++) {
    const y = (((i / sn[0]) | 0) % sn[1]) * sc,
      w = hw[i] + 1e-3,
      m = hm[i] / w,
      sd = Math.sqrt(Math.max(0, hq[i] / w - m * m)) + 0.25;
    H0[i] = Math.max(-2.5, Math.min(2.5, (y - m) / sd)) * Math.min(1, hw[i] * 20);
  }
  const Df = blur(R.E, n, rad(0.2, cell), 1, 0),
    list = new Int32Array(N),
    near = new Uint8Array(N);
  let M = 0,
    no = 0;
  for (let i = 0; i < N; i++) if (R.E[i] > 0 || Df[i] * 1275 >= 0.5) near[i] = 1;
  grow(near, N, 1);
  grow(near, N, nx);
  grow(near, N, sxy);
  for (let i = 0; i < N; i++)
    if (near[i]) {
      list[M++] = i;
      if (R.E[i] > 0) no++;
    }
  const at = list.subarray(0, M),
    occ = new Int32Array(no),
    C2 = sampler(R.cn, n, 2, at),
    F2at = F2 > 1 ? C2 : (a) => Float32Array.from(at, (i) => a[i]);
  for (let q = 0, k = 0; q < M; q++) if (R.E[at[q]] > 0) occ[k++] = q;
  const occAt = new Int32Array(no);
  for (let q = 0; q < no; q++) occAt[q] = at[occ[q]];
  const O2 = sampler(R.cn, n, 2, occAt);
  const W = new Float32Array(no);
  let wtot = 0;
  const OPEN = O2(R.open),
    VIS = O2(R.vis);
  for (let q = 0; q < no; q++) {
    W[q] = Math.min(R.E[occAt[q]], 4) * (0.02 + Math.pow(OPEN[q] * 2, C.seen));
    wtot += W[q];
  }
  let SV = null;
  if (extra.cams?.length) {
    SV = seen(V, R.E, extra.cams);
    let st = 0;
    for (let q = 0; q < no; q++) st += SV[occAt[q]];
    if (st > 0) {
      const k = wtot / st;
      let RV = null,
        kr = 0;
      if (C.ring > 0) {
        const rc2 = [];
        for (let q = 1; q < extra.cams.length; q += 3) {
          const o = extra.cams[q].position,
            e = [o[0], Math.max(1.4, o[1]), o[2]];
          for (let d = 0; d < 6; d++) {
            const t = (d * Math.PI) / 3 + 0.4;
            rc2.push({ position: e, target: [e[0] + Math.cos(t), e[1], e[2] + Math.sin(t)], fovY: 1.1 });
          }
        }
        RV = seen(V, R.E, rc2, 24, 16);
        let rt = 0;
        for (let q = 0; q < no; q++) rt += RV[occAt[q]];
        kr = rt > 0 ? wtot / rt : 0;
      }
      const kc = kr > 0 ? C.camK - C.ring : C.camK,
        kq = kr > 0 ? C.ring : 0;
      for (let q = 0; q < no; q++) {
        const i = occAt[q];
        W[q] = W[q] * (1 - C.camK) + SV[i] * k * kc + (kq ? RV[i] * kr * kq : 0);
      }
    } else SV = null;
  }
  const F4 = cell < 0.2 ? 4 : 2,
    rn = n.map((v) => Math.ceil(v / F4)),
    rc = cell * F4,
    rr = rad(C.region, rc),
    rnr = rad(C.near, rc);
  const rN = rn[0] * rn[1] * rn[2],
    toR = new Int32Array(no),
    toC = new Int32Array(no),
    fw = 1 / (F4 * F4 * F4),
    cw = new Float32Array(rN),
    cW = new Float32Array(R.vis.length),
    hyO = new Float32Array(no);
  for (let q = 0; q < no; q++) {
    const i = occAt[q],
      x = i % nx,
      y = ((i / nx) | 0) % ny,
      z = (i / sxy) | 0;
    toR[q] = ((x / F4) | 0) + ((y / F4) | 0) * rn[0] + ((z / F4) | 0) * rn[0] * rn[1];
    cw[toR[q]] += W[q] * fw;
    toC[q] = (x >> 1) + (y >> 1) * R.cn[0] + (z >> 1) * R.cn[0] * R.cn[1];
    cW[toC[q]] += W[q] / 8;
    hyO[q] = V.lo[1] + (y + 0.5) * cell;
  }
  const C4 = sampler(rn, n, F4, at),
    Wb = blur(cw, rn, rr, 2, 0),
    Wn = blur(cw, rn, rnr, 2, 0),
    prior = (0.02 * wtot) / N + 1e-6;
  const mean = (v, map, nk = C.nearK) => {
    const d = new Float32Array(rN);
    let s = 0;
    for (let q = 0; q < no; q++) {
      const t = v[map ? map[q] : q] * W[q];
      d[toR[q]] += t * fw;
      s += t;
    }
    const gm = s / (wtot || 1),
      b = blur(d, rn, rr, 2, 0),
      e = nk > 0 ? blur(d, rn, rnr, 2, 0) : b;
    for (let i = 0; i < b.length; i++) {
      const m = (b[i] + gm * prior) / (Wb[i] + prior),
        p2 = prior * 4;
      b[i] = nk > 0 ? m + ((e[i] + m * p2) / (Wn[i] + p2) - m) * nk : m;
    }
    return { b, gm };
  };
  const stats = (v) => {
    let s = 0,
      s2 = 0;
    for (let q = 0; q < no; q++) {
      const x = v[occ[q]];
      s += W[q] * x;
      s2 += W[q] * x * x;
    }
    const m = s / (wtot || 1);
    return [m, Math.sqrt(Math.max(0, s2 / (wtot || 1) - m * m))];
  };
  const centre = (v, glob = C.glob, nk = C.nearK) => {
    glob = Math.min(1, glob * C.gk);
    const { b, gm } = mean(v, occ, nk * C.nk);
    for (let i = 0; i < b.length; i++) b[i] += (gm - b[i]) * glob;
    const o = C4(b);
    for (let i = 0; i < M; i++) o[i] = v[i] - o[i];
    const [m, sd] = stats(o),
      k = 1 / Math.max(0.02, sd);
    for (let i = 0; i < M; i++) o[i] = (o[i] - m) * k;
    return o;
  };
  const spread = (v) => 1 / Math.max(1e-3, stats(v)[1]);
  const mix = (a, ka, b, kb) => {
    const o = new Float32Array(M),
      x = ka * spread(a),
      y = kb * spread(b);
    for (let i = 0; i < M; i++) o[i] = a[i] * x + b[i] * y;
    return o;
  };
  const lvc = R.vis.map((v) => Math.log2(v + 0.04));
  const [kx, ky, kz] = [R.dx, R.dy, R.dz].map((d) => {
    const v = O2(d);
    return mean(v, null, 0).b;
  });
  for (let i = 0; i < kx.length; i++) {
    const l = hyp(kx[i], ky[i], kz[i]) || 1;
    const x = kx[i] / l + sun[0] * C.key,
      y = ky[i] / l + sun[1] * C.key + C.top,
      z = kz[i] / l + sun[2] * C.key,
      m = hyp(x, y, z) || 1;
    kx[i] = x / m;
    ky[i] = y / m;
    kz[i] = z / m;
  }
  const half = F4 / F2,
    KX = half > 1 ? up(kx, rn, sn, half) : kx,
    KY = half > 1 ? up(ky, rn, sn, half) : ky,
    KZ = half > 1 ? up(kz, rn, sn, half) : kz;
  const fm0 = new Float32Array(sN);
  for (let i = 0; i < sN; i++) fm0[i] = NX[i] * KX[i] + NY[i] * KY[i] + NZ[i] * KZ[i];
  const Jb = blur(R.J, R.cn, 1, 2, null);
  for (let i = 0; i < Jb.length; i++) Jb[i] = Math.log2(Jb[i] + 0.03);
  const lvS = C2(lvc);
  const S = {
    form: centre(mix(F2at(fm0), 1, F2at(H0), C.hK), 0.05, 0.8),
    gap: centre(mix(F2at(bnd0), C.bK, C2(R.enc), C.eK), 0.15, 0.6),
    sky: centre(lvS),
    sun: null,
    ms: centre(C2(Jb), 0.25, 0.4),
    shell: null,
  };
  if (R.tau && C.pen !== false) {
    const lp = new Float32Array(N),
      fs0 = new Float32Array(sN);
    for (let i = 0; i < N; i++) lp[i] = -Math.log2(1 + R.tau[i] * 1.5);
    for (let i = 0; i < sN; i++) fs0[i] = NX[i] * sun[0] + NY[i] * sun[1] + NZ[i] * sun[2];
    const lb = blur(lp, n, 1, 1, null);
    S.sun = centre(
      mix(
        Float32Array.from(at, (i) => lb[i]),
        0.8,
        F2at(fs0),
        0.6,
      ),
      0.05,
      0.6,
    );
  }
  if (C.shell !== false)
    S.shell = centre(
      mix(
        Float32Array.from(at, (i) => -Math.log2(Df[i] + 0.3)),
        1,
        lvS,
        0.6,
      ),
      0.2,
    );
  const cn = R.cn,
    cN = R.vis.length,
    cc = cell * 2,
    Cm = new Uint8Array(cN * 4);
  const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0),
    sg = (v) => q8(0.5 + v / (2 * RANGE));
  const sstep = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const shade = shadeOf(R, cW, n, cc);
  for (let i = 0; i < cN; i++)
    shade[i] *= 1 - 0.8 * sstep(1.0, 2.0, V.lo[1] + ((((i / cn[0]) | 0) % cn[1]) + 0.5) * cc);
  for (let i = 0; i < cN; i++) {
    Cm[i * 4] = q8(shade[i]);
  }
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4);
  const put = (out, c, v) => {
    for (let q = 0; q < M; q++) out[at[q] * 4 + c] = v ? sg(v[q]) : 128;
  };
  put(A, 0, S.form);
  put(A, 1, S.gap);
  put(A, 2, S.sky);
  put(A, 3, S.sun);
  put(B, 0, S.ms);
  put(B, 1, S.shell);
  for (let q = 0; q < M; q++) B[at[q] * 4 + 3] = q8(Df[at[q]] * 5);
  const src = SV ? new Float32Array(no) : W,
    step = Math.max(1, Math.floor(no / 60000));
  let cnt = 0;
  if (SV) for (let q = 0; q < no; q++) src[q] = SV[occAt[q]];
  for (let q = 0; q < no; q += step) if (src[q] > 0) cnt++;
  const cal = new Float32Array(cnt * CAL);
  let o = 0;
  const cl = (v) => (v < -RANGE ? -RANGE : v > RANGE ? RANGE : v);
  for (let q = 0; q < no; q += step) {
    if (!(src[q] > 0)) continue;
    for (let k = 0; k < 6; k++) {
      const v = S[SIGS[k]];
      cal[o + k] = v ? cl(v[occ[q]]) : 0;
    }
    cal[o + 7] = src[q] * Math.sqrt(0.3 + VIS[q]);
    cal[o + 8] = src[q] * Math.exp(-0.6 * R.tauS[occAt[q]]);
    cal[o + 9] = hyO[q];
    cal[o + 10] = shade[toC[q]];
    o += CAL;
  }
  return {
    a: A,
    b: B,
    c: Cm,
    cn,
    n,
    lo: V.lo,
    cell,
    cells: no,
    masses: peaks.size,
    cal,
    at,
    pen: !!S.sun,
    shell: !!S.shell,
  };
}

function shadeOf(R, cW, n, cc) {
  const cn = R.cn,
    cE = R.cE || down(R.E, n).a,
    cT = R.cT || down(R.tauS, n).a,
    N = cE.length,
    r = rad(0.8, cc);
  const a = new Float32Array(N),
    b = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    a[i] = Math.min(cE[i], 3);
    b[i] = a[i] * (R.vis[i] + 2 * Math.exp(-cT[i]));
  }
  const A = blur(a, cn, r, 2, 0),
    B = blur(b, cn, r, 2, 0),
    o = new Float32Array(N);
  let s = 0,
    s2 = 0,
    w = 0;
  for (let i = 0; i < N; i++) {
    o[i] = Math.log2(B[i] / (A[i] + 1e-3) + 0.03);
    s += cW[i] * o[i];
    s2 += cW[i] * o[i] * o[i];
    w += cW[i];
  }
  const m = s / (w || 1),
    sd = Math.max(0.1, Math.sqrt(Math.max(0, s2 / (w || 1) - m * m)));
  for (let i = 0; i < N; i++) {
    const t = Math.max(0, Math.min(1, ((m - o[i]) / sd - 0.2) / 0.9));
    o[i] = A[i] > 1e-3 ? t * t * (3 - 2 * t) : 0;
  }
  return o;
}
