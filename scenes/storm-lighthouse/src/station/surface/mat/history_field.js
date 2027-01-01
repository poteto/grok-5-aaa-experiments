const matOf = (b, v) => b[v * 32 + 24] & 31;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function sampleWorld(world, ok, cell, put, skipFlag, coarse) {
  const tri = (ax, ay, az, bx, by, bz, cx, cy, cz, mat) => {
    put(ax, ay, az, mat);
    const e = Math.max(
      Math.abs(ax - bx),
      Math.abs(az - bz),
      Math.abs(ax - cx),
      Math.abs(az - cz),
      Math.abs(bx - cx),
      Math.abs(bz - cz),
    );
    if (e < cell * 0.8) return;
    const n = Math.min(200, Math.ceil(e / (cell * 0.75))),
      ux = (bx - ax) / n,
      uy = (by - ay) / n,
      uz = (bz - az) / n,
      vx = (cx - ax) / n,
      vy = (cy - ay) / n,
      vz = (cz - az) / n;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) put(ax + ux * i + vx * j, ay + uy * i + vy * j, az + uz * i + vz * j, mat);
  };
  for (const m of world.meshes) {
    const g = m.geo;
    if (!g.ni || (skipFlag && m.noHeight)) continue;
    const f = g.f,
      I = g.idx,
      b = g.b;
    if (!m.inst) {
      const st = coarse ? Math.max(1, (g.ni / 60000) | 0) * 3 : 3;
      for (let t = 0; t < g.ni; t += st) {
        const mat = b[I[t] * 32 + 24] & 31;
        if (!ok[mat]) continue;
        const p = I[t] * 8,
          q = I[t + 1] * 8,
          r = I[t + 2] * 8;
        tri(f[p], f[p + 1], f[p + 2], f[q], f[q + 1], f[q + 2], f[r], f[r + 1], f[r + 2], mat);
      }
      continue;
    }
    const mat = matOf(b, I[0]),
      T = m.inst;
    if (T[15] || !ok[mat]) continue;
    m._mb ||= g.bounds();
    const [lo, hi] = m._mb;
    const sc = Math.max(Math.hypot(T[0], T[4], T[8]), Math.hypot(T[1], T[5], T[9]), Math.hypot(T[2], T[6], T[10]));
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * sc;
    const cnt = T.length / 16,
      big = size > cell * 5 && !coarse;
    const want = coarse ? 6 : Math.min(200, Math.max(12, (size / cell) ** 2 * 6));
    const vs = Math.max(1, Math.floor(g.nv / want)),
      ks = coarse ? 16 * Math.max(1, (cnt / 200) | 0) : 16,
      ts = Math.max(1, Math.floor(g.ni / 3 / 2000)) * 3;
    const X = new Float64Array(9);
    for (let k = 0; k < T.length; k += ks) {
      if (big)
        for (let t = 0; t < g.ni; t += ts) {
          for (let j = 0; j < 3; j++) {
            const o = I[t + j] * 8,
              x = f[o],
              y = f[o + 1],
              z = f[o + 2];
            X[j * 3] = T[k] * x + T[k + 1] * y + T[k + 2] * z + T[k + 3];
            X[j * 3 + 1] = T[k + 4] * x + T[k + 5] * y + T[k + 6] * z + T[k + 7];
            X[j * 3 + 2] = T[k + 8] * x + T[k + 9] * y + T[k + 10] * z + T[k + 11];
          }
          tri(X[0], X[1], X[2], X[3], X[4], X[5], X[6], X[7], X[8], mat);
        }
      else
        for (let v = 0; v < g.nv; v += vs) {
          const o = v * 8,
            x = f[o],
            y = f[o + 1],
            z = f[o + 2];
          put(
            T[k] * x + T[k + 1] * y + T[k + 2] * z + T[k + 3],
            T[k + 4] * x + T[k + 5] * y + T[k + 6] * z + T[k + 7],
            T[k + 8] * x + T[k + 9] * y + T[k + 10] * z + T[k + 11],
            mat,
          );
        }
    }
  }
}
const SOLID = Array.from({ length: 32 }, (_, m) => m <= 3 || m === 7 || m === 8 || m === 9 || m > 15),
  FE = Array.from({ length: 32 }, (_, m) => m === 4 || m === 5);

function morph(src, w, h, r, sgn) {
  const t = new Float32Array(w * h),
    o = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let v = src[j * w + i] * sgn;
      for (let a = Math.max(0, i - r); a <= Math.min(w - 1, i + r); a++) {
        const x = src[j * w + a] * sgn;
        if (x > v) v = x;
      }
      t[j * w + i] = v * sgn;
    }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let v = t[j * w + i] * sgn;
      for (let a = Math.max(0, j - r); a <= Math.min(h - 1, j + r); a++) {
        const x = t[a * w + i] * sgn;
        if (x > v) v = x;
      }
      o[j * w + i] = v * sgn;
    }
  return o;
}

function blur(src, w, h, r, passes = 2) {
  r = Math.max(1, Math.round(r));
  let a = Float32Array.from(src),
    b = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
      for (let x = 0; x < w; x++) {
        b[o + x] = s * inv;
        s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += b[Math.min(h - 1, Math.max(0, i)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s * inv;
        s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

export function computeField(world, { wind = [0.94, 0.34], sea = 0, maxN = 768, minCell = 0.3 } = {}) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  sampleWorld(
    world,
    SOLID,
    1e9,
    (x, y, z) => {
      if (y > sea - 1) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    },
    true,
    true,
  );
  if (x1 < x0) {
    x0 = z0 = -50;
    x1 = z1 = 50;
  }
  const pad = 12;
  x0 -= pad;
  z0 -= pad;
  x1 += pad;
  z1 += pad;
  const cell = Math.max(minCell, Math.max(x1 - x0, z1 - z0) / maxN);
  const w = Math.ceil((x1 - x0) / cell),
    h = Math.ceil((z1 - z0) / cell),
    n = w * h,
    inv = 1 / cell;
  const deep = sea - 8;
  const H = new Float32Array(n).fill(deep),
    K = new Uint8Array(n).fill(255);
  const R = new Float32Array(n);
  sampleWorld(
    world,
    SOLID,
    cell,
    (x, y, z, mat) => {
      const i = Math.floor((x - x0) * inv),
        j = Math.floor((z - z0) * inv);
      if (i < 0 || j < 0 || i >= w || j >= h) return;
      const q = j * w + i;
      if (y > H[q]) {
        H[q] = y;
        K[q] = mat;
      }
    },
    true,
  );
  {
    const C = Float32Array.from(H);
    for (let j = 1; j < h - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const q = j * w + i;
        const m = Math.max(Math.min(C[q - 1], C[q + 1]), Math.min(C[q - w], C[q + w]));
        if (Math.min(C[q - 1], C[q + 1], C[q - w], C[q + w]) > C[q] + 0.4) H[q] = m;
      }
  }
  sampleWorld(world, FE, 1.5, (x, y, z) => {
    const i = ((x - x0) * inv) | 0,
      j = ((z - z0) * inv) | 0;
    if (x >= x0 && z >= z0 && i < w && j < h && y > H[j * w + i] - 1) R[j * w + i] = 1;
  });
  const D8 = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1],
    L8 = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
  const F = Float32Array.from(H),
    done = new Uint8Array(n),
    order = new Int32Array(n);
  let cnt = 0;
  const hk = new Float32Array(n),
    hv = new Int32Array(n);
  let hn = 0;
  const push = (q, k) => {
    let i = hn++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= k) break;
      hk[i] = hk[p];
      hv[i] = hv[p];
      i = p;
    }
    hk[i] = k;
    hv[i] = q;
  };
  const pop = () => {
    const r = hv[0];
    const k = hk[--hn],
      v = hv[hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= hn) break;
      if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= k) break;
      hk[i] = hk[c];
      hv[i] = hv[c];
      i = c;
    }
    hk[i] = k;
    hv[i] = v;
    return r;
  };
  for (let q = 0; q < n; q++) {
    const i = q % w,
      j = (q / w) | 0;
    if (i === 0 || j === 0 || i === w - 1 || j === h - 1 || H[q] < sea - 0.5) {
      done[q] = 1;
      if (
        i > 0 &&
        j > 0 &&
        i < w - 1 &&
        j < h - 1 &&
        Math.max(H[q - 1], H[q + 1], H[q - w], H[q + w], H[q - w - 1], H[q - w + 1], H[q + w - 1], H[q + w + 1]) <
          sea - 0.5
      )
        continue;
      push(q, F[q]);
    }
  }
  const jit = (q) => {
    let s = Math.imul(q ^ 0x9e3779b9, 0x85ebca6b);
    s ^= s >>> 13;
    s = Math.imul(s, 0xc2b2ae35);
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
  };
  while (hn) {
    const q = pop();
    order[cnt++] = q;
    const i = q % w,
      j = (q / w) | 0;
    if (i === 0 || j === 0 || i === w - 1 || j === h - 1) {
      for (let d = 0; d < 4; d++) {
        const r = q + D8[d];
        if (r < 0 || r >= n || done[r]) continue;
        done[r] = 1;
        F[r] = Math.max(F[r], F[q] + 1e-3);
        push(r, F[r]);
      }
      continue;
    }
    for (let d = 0; d < 8; d++) {
      const r = q + D8[d];
      if (done[r]) continue;
      done[r] = 1;
      F[r] = Math.max(F[r], F[q] + 0.002 + 0.01 * jit(r));
      push(r, F[r]);
    }
  }
  const A = new Float32Array(n).fill(cell * cell),
    rust = new Float32Array(n),
    soil = new Float32Array(n);
  const wts = new Float64Array(8);
  for (let o = cnt - 1; o >= 0; o--) {
    const q = order[o],
      i = q % w,
      j = (q / w) | 0;
    if (H[q] < sea - 0.5 || i === 0 || j === 0 || i === w - 1 || j === h - 1) continue;
    if (R[q]) rust[q] = 1;
    if (K[q] === 9) soil[q] = 1;
    let s = 0,
      best = 0,
      bd = -1;
    for (let d = 0; d < 8; d++) {
      const r = q + D8[d];
      const sl = Math.max(0, (F[q] - F[r]) / L8[d]);
      const ww = sl * sl * sl;
      wts[d] = ww;
      s += ww;
      if (ww > best) {
        best = ww;
        bd = d;
      }
    }
    if (bd < 0) continue;
    for (let d = 0; d < 8; d++)
      if (wts[d] > s * 0.02) {
        const r = q + D8[d],
          fr = wts[d] / s;
        A[r] += A[q] * fr;
        const len = L8[d] * cell + Math.max(0, H[q] - H[r]) * 0.6;
        if (rust[q] === 0 && soil[q] === 0) continue;
        const pk = Math.sqrt(fr);
        rust[r] = Math.min(1, rust[r] + rust[q] * pk * Math.exp(-len / 3));
        soil[r] = Math.min(1, soil[r] + soil[q] * pk * Math.exp(-len / 8));
      }
  }
  const S1 = new Float32Array(n);
  for (let o = cnt - 1; o >= 0; o--) {
    const q = order[o],
      i = q % w,
      j = (q / w) | 0;
    if (H[q] < sea - 0.5 || i === 0 || j === 0 || i === w - 1 || j === h - 1) continue;
    if (K[q] === 0 || (K[q] > 15 && K[q] !== 255)) S1[q] += cell * cell * 2.2 * clamp01((16 - (H[q] - sea)) / 8);
    let best = 0,
      bd = -1;
    for (let d = 0; d < 8; d++) {
      const sl = ((F[q] - F[q + D8[d]]) / L8[d]) * (0.85 + 0.3 * jit(q * 8 + d));
      if (sl > best) {
        best = sl;
        bd = d;
      }
    }
    if (bd >= 0) S1[q + D8[bd]] += S1[q];
  }
  const core0 = S1.map((v, q) => (H[q] < sea - 0.5 ? 0 : clamp01((Math.log2(1 + v) - 3.6) / 3.2)));
  const drain = blur(morph(core0, w, h, 1, 1), w, h, 1, 1).map((v) => clamp01(v * 1.3));
  const drainW = blur(morph(core0, w, h, Math.max(1, Math.round(1.0 / cell)), 1), w, h, 2.0 / cell);
  let top = -1e9;
  for (let q = 0; q < n; q++) if ((K[q] === 0 || (K[q] > 15 && K[q] !== 255) || K[q] === 9) && H[q] > top) top = H[q];
  if (top < -1e8) top = sea + 10;
  const Hr = H.map((y) => Math.min(Math.max(y, sea - 4), top));
  const form = blur(Hr, w, h, 1.8 / cell, 3),
    formW = blur(Hr, w, h, 7 / cell, 2);
  const Hc = H.map((y) => Math.max(y, sea - 2));
  const rad = Math.max(1, Math.round(0.9 / cell));
  const lipH = morph(H, w, h, rad, 1),
    lowH = morph(H, w, h, rad, -1);
  const lipF = morph(
      A.map((v, q) => (H[q] > lipH[q] - 0.8 ? v : 0)),
      w,
      h,
      rad,
      1,
    ),
    lipR = morph(rust, w, h, rad, 1);
  const wallCurve = (R0) => {
    const rr = R0 / cell,
      out = new Float32Array(n),
      O = new Int32Array(10);
    for (let k = 0; k < 10; k++) {
      const a = k * 2.39996,
        r = rr * Math.sqrt((k + 0.5) / 10);
      O[k] = Math.round(Math.cos(a) * r) + w * Math.round(Math.sin(a) * r);
    }
    const R = Math.ceil(rr),
      sc = 1 / (R0 * 0.6);
    for (let j = R; j < h - R; j++)
      for (let i = R; i < w - R; i++) {
        const q = j * w + i,
          y = Hc[q];
        if (y <= sea - 2) continue;
        let s = 0;
        for (let k = 0; k < 10; k++) {
          const d = (y - Hc[q + O[k]]) * sc;
          s += d < -1 ? -1 : d > 1 ? 1 : d;
        }
        out[q] = s / 10;
      }
    return out;
  };
  const G = Math.max(2, Math.round(1.6 / cell)),
    gw = Math.ceil(w / G),
    gh = Math.ceil(h / G),
    gc = cell * G,
    gn = gw * gh;
  const land = new Float32Array(gn).fill(-99),
    skyC = new Float32Array(gn).fill(1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = ((j / G) | 0) * gw + ((i / G) | 0),
        y = Hc[j * w + i] - sea;
      if (y > land[k]) land[k] = y;
    }
  const ray = (n0, off, d0, d1, mul) =>
    Array.from({ length: n0 }, (_, k) => {
      const a = off + (k / n0) * Math.PI * 2,
        L = [];
      let last = '';
      for (let d = d0; d < d1; d *= mul) {
        const x = Math.round((Math.cos(a) * d) / gc),
          y = Math.round((Math.sin(a) * d) / gc);
        if ((!x && !y) || last === x + ',' + y) continue;
        last = x + ',' + y;
        L.push(x, y, Math.hypot(x, y) * gc);
      }
      return { a, L };
    });
  const sr = ray(8, 0.2, gc, 26, 1.35);
  for (let gj = 0; gj < gh; gj++)
    for (let gi = 0; gi < gw; gi++) {
      const k = gj * gw + gi,
        y = land[k];
      if (y <= -1.9) continue;
      let occ = 0;
      for (const { L } of sr) {
        let mx = 0;
        for (let s = 0; s < L.length; s += 3) {
          const x = gi + L[s],
            z = gj + L[s + 1];
          if (x < 0 || z < 0 || x >= gw || z >= gh) break;
          const t = (land[z * gw + x] - y) / L[s + 2];
          if (t > mx) mx = t;
        }
        occ += mx / Math.sqrt(1 + mx * mx);
      }
      skyC[k] = 1 - occ / 8;
    }
  const up = (C) => {
    const o = new Float32Array(n);
    for (let j = 0; j < h; j++) {
      const v = Math.min(gh - 1.001, Math.max(0, (j + 0.5) / G - 0.5)),
        b = v | 0,
        fv = v - b;
      for (let i = 0; i < w; i++) {
        const u = Math.min(gw - 1.001, Math.max(0, (i + 0.5) / G - 0.5)),
          a = u | 0,
          fu = u - a,
          k = b * gw + a;
        o[j * w + i] = (C[k] * (1 - fu) + C[k + 1] * fu) * (1 - fv) + (C[k + gw] * (1 - fu) + C[k + gw + 1] * fu) * fv;
      }
    }
    return o;
  };
  const sky = up(blur(skyC, gw, gh, 1, 1));
  const wet = land.map((y) => (y > 0 ? 0 : 1)),
    near = blur(wet, gw, gh, 4 / gc);
  const sw = ray(12, Math.atan2(-wind[1], -wind[0]), gc, 110, 1.25).map((r, k) => ({
    ...r,
    wt: 0.15 + Math.max(0, Math.cos((k / 12) * Math.PI * 2)) ** 2,
  }));
  const rs = sw.reduce((s, r) => s + r.wt, 0),
    shore = new Float32Array(gn),
    sm = new Float32Array(gn);
  for (let gj = 0; gj < gh; gj++)
    for (let gi = 0; gi < gw; gi++) {
      const k = gj * gw + gi;
      if (!wet[k] || near[k] > 0.97) continue;
      let e = 0;
      for (const { L, wt } of sw) {
        let t = 1;
        for (let s = 0; s < L.length; s += 3) {
          const x = gi + L[s],
            z = gj + L[s + 1];
          if (x < 0 || z < 0 || x >= gw || z >= gh) break;
          const y = land[z * gw + x];
          if (y > 0.5) {
            t *= 0.75 - Math.min(0.7, 0.1 * y);
            if (t < 0.05) break;
          }
        }
        e += t * wt;
      }
      shore[k] = e / rs;
      sm[k] = 1;
    }
  const EE = new Float32Array(gn).fill(0.2);
  for (const R0 of [40, 14, 5]) {
    const a = blur(shore, gw, gh, R0 / gc),
      m = blur(sm, gw, gh, R0 / gc);
    for (let k = 0; k < gn; k++)
      if (m[k] > 1e-5) EE[k] += (a[k] / m[k] - EE[k]) * clamp01(m[k] * (R0 === 40 ? 200 : 8));
  }
  const reach = blur(wet, gw, gh, 14 / gc);
  for (let k = 0; k < gn; k++) EE[k] = clamp01(EE[k] * 1.5) * (0.4 + 0.6 * clamp01(reach[k] * 2.5));
  const swell = up(EE);
  for (const m of world.meshes) delete m._mb;
  const lg = (a) => clamp01(Math.log2(1 + a / 1.0) / 11);
  return {
    drain,
    drainW,
    form,
    formW,
    top,
    x0,
    z0,
    w,
    h,
    cell,
    sea,
    H,
    F,
    A,
    K,
    lipH,
    lowH,
    lipF,
    lipR: blur(lipR, w, h, 1, 1),
    rust,
    soil,
    swell,
    sky,
    lg,
    c1: wallCurve(1.5),
    c2: wallCurve(6),
  };
}
