import { VF } from './volume.js';
import { clamp, sat, sstep, glook, stream, hash3 } from './common.js';

const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
const ESTART = new Int32Array(257),
  ETAB = (() => {
    const o = [];
    for (let mask = 0; mask < 256; mask++) {
      ESTART[mask] = o.length;
      for (let e = 0; e < 24; e += 2) {
        const a = EDGES[e],
          d = EDGES[e + 1];
        if (((mask >> a) & 1) === ((mask >> d) & 1)) continue;
        const ax = a & 1,
          ay = (a >> 1) & 1,
          az = (a >> 2) & 1;
        o.push(a, d, ax, ay, az, (d & 1) - ax, ((d >> 1) & 1) - ay, ((d >> 2) & 1) - az);
      }
    }
    ESTART[256] = o.length;
    return Int8Array.from(o);
  })();

let vidBuf = new Int32Array(0),
  vBuf = new Float32Array(4096 * VF),
  iBuf = new Uint32Array(4096 * 6),
  cells = new Int32Array(4096);

export function extract(G, c) {
  const { F, T, S, NY, M, h, ox, oy, oz, colSand } = G;
  const N = c.N;
  const SX = NY,
    SZ = NY * S;
  if (vidBuf.length < S * S * NY) vidBuf = new Int32Array(S * S * NY).fill(-1);
  const vid = vidBuf;
  let nv = 0,
    V = vBuf,
    I = iBuf,
    ni = 0;
  const corner = Int32Array.of(0, SX, 1, SX + 1, SZ, SZ + SX, SZ + 1, SZ + SX + 1);
  const cv = new Float64Array(8);
  const gi0 = Math.round(ox / h),
    gk0 = Math.round(oy / h),
    gj0 = Math.round(oz / h);
  const ylo = new Int32Array(S * S).fill(NY),
    yhi = new Int32Array(S * S).fill(-1);
  for (let j = M - 1; j <= M + N; j++)
    for (let i = M - 1; i <= M + N; i++) {
      const col = j * S + i,
        base = col * NY;
      const floorY = Math.min(colSand[col], colSand[col + 1], colSand[col + S], colSand[col + S + 1]) - 0.75;
      const yStart = Math.max(0, Math.floor((floorY - oy) / h));
      let prev =
        (F[base + yStart] < 0 ? 1 : 0) |
        (F[base + yStart + SX] < 0 ? 2 : 0) |
        (F[base + yStart + SZ] < 0 ? 16 : 0) |
        (F[base + yStart + SZ + SX] < 0 ? 32 : 0);
      for (let y = yStart; y < NY - 1; y++) {
        const b = base + y;
        const nxt =
          (F[b + 1] < 0 ? 1 : 0) |
          (F[b + 1 + SX] < 0 ? 2 : 0) |
          (F[b + 1 + SZ] < 0 ? 16 : 0) |
          (F[b + 1 + SZ + SX] < 0 ? 32 : 0);
        const mask = prev | (nxt << 2);
        prev = nxt;
        if (mask === 0 || mask === 255) continue;
        const c0 = F[b],
          c1 = F[b + SX],
          c2 = F[b + 1],
          c3 = F[b + SX + 1],
          c4 = F[b + SZ],
          c5 = F[b + SZ + SX],
          c6 = F[b + SZ + 1],
          c7 = F[b + SZ + SX + 1];
        cv[0] = c0;
        cv[1] = c1;
        cv[2] = c2;
        cv[3] = c3;
        cv[4] = c4;
        cv[5] = c5;
        cv[6] = c6;
        cv[7] = c7;
        let px = 0,
          py = 0,
          pz = 0;
        const e0 = ESTART[mask],
          e1 = ESTART[mask + 1],
          n = (e1 - e0) >> 3;
        for (let e = e0; e < e1; e += 8) {
          const va = cv[ETAB[e]],
            t = va / (va - cv[ETAB[e + 1]]);
          px += ETAB[e + 2] + ETAB[e + 5] * t;
          py += ETAB[e + 3] + ETAB[e + 6] * t;
          pz += ETAB[e + 4] + ETAB[e + 7] * t;
        }
        px /= n;
        py /= n;
        pz /= n;
        let gx = c1 + c3 + c5 + c7 - (c0 + c2 + c4 + c6);
        let gy = c2 + c3 + c6 + c7 - (c0 + c1 + c4 + c5);
        let gz = c4 + c5 + c6 + c7 - (c0 + c1 + c2 + c3);
        if (y > 0 && y < NY - 2) {
          gx += 0.25 * (F[b + 2 * SX] + F[b + 2 * SX + 1 + SZ] - (F[b - SX] + F[b - SX + 1 + SZ]));
          gy += 0.25 * (F[b + 2] + F[b + 2 + SX + SZ] - (F[b - 1] + F[b - 1 + SX + SZ]));
          gz += 0.25 * (F[b + 2 * SZ] + F[b + 2 * SZ + 1 + SX] - (F[b - SZ] + F[b - SZ + 1 + SX]));
        }
        const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        if ((nv + 1) * VF > V.length) {
          const V2 = new Float32Array(V.length * 2);
          V2.set(V);
          V = vBuf = V2;
          const C2 = new Int32Array(cells.length * 2);
          C2.set(cells);
          cells = C2;
        }
        const o = nv * VF;
        V[o] = (gi0 + i + px) * h;
        V[o + 1] = (gk0 + y + py) * h;
        V[o + 2] = (gj0 + j + pz) * h;
        V[o + 3] = gx / gl;
        V[o + 4] = gy / gl;
        V[o + 5] = gz / gl;
        V[o + 6] = V[o + 7] = V[o + 8] = V[o + 10] = V[o + 12] = 0;
        let best = 1e9,
          bq = 0;
        for (let q = 0; q < 8; q++)
          if (cv[q] < best) {
            best = cv[q];
            bq = q;
          }
        V[o + 9] = T[b + corner[bq]];
        V[o + 11] = V[o + 1] - colSand[col];
        vid[b] = nv;
        cells[nv++] = b;
        if (y < ylo[col]) ylo[col] = y;
        yhi[col] = y;
      }
    }
  const quad = (a, b, cc, d, flip) => {
    if (a < 0 || b < 0 || cc < 0 || d < 0) return;
    if (ni + 6 > I.length) {
      const I2 = new Uint32Array(I.length * 2);
      I2.set(I);
      I = iBuf = I2;
    }
    if (flip) {
      const t = b;
      b = d;
      d = t;
    }
    const d1 = dist2(V, a, cc),
      d2 = dist2(V, b, d);
    if (d1 <= d2) {
      I[ni++] = a;
      I[ni++] = b;
      I[ni++] = cc;
      I[ni++] = a;
      I[ni++] = cc;
      I[ni++] = d;
    } else {
      I[ni++] = a;
      I[ni++] = b;
      I[ni++] = d;
      I[ni++] = b;
      I[ni++] = cc;
      I[ni++] = d;
    }
  };
  const ext = c.nb.map((l) => (l !== c.level ? 1 : 0));
  const iA = M,
    iB = M + N + ext[0],
    jA = M,
    jB = M + N + ext[2];
  const iA2 = iA - ext[1],
    jA2 = jA - ext[3];
  for (let j = jA2; j < jB; j++)
    for (let i = iA2; i < iB; i++) {
      const col = j * S + i,
        base = col * NY;
      const ya = Math.max(1, ylo[col]),
        yb = Math.min(NY - 2, yhi[col]);
      for (let y = ya; y <= yb; y++) {
        const b = base + y,
          v0 = vid[b];
        if (v0 < 0) continue;
        const s0 = F[b] < 0;
        if (s0 !== F[b + SX] < 0) quad(vid[b - 1 - SZ], vid[b - SZ], v0, vid[b - 1], !s0);
        if (s0 !== F[b + 1] < 0) quad(vid[b - SX - SZ], vid[b - SX], v0, vid[b - SZ], !s0);
        if (s0 !== F[b + SZ] < 0) quad(vid[b - SX - 1], vid[b - 1], v0, vid[b - SX], !s0);
      }
    }
  for (let v = 0; v < nv; v++) vid[cells[v]] = -1;
  return { V: V.slice(0, nv * VF), I: I.slice(0, ni), nv };
}
function dist2(V, a, b) {
  a *= VF;
  b *= VF;
  const x = V[a] - V[b],
    y = V[a + 1] - V[b + 1],
    z = V[a + 2] - V[b + 2];
  return x * x + y * y + z * z;
}

export function sampler(G, P) {
  const { F, S, NY, h, ox, oy, oz } = G;
  const inv = 1 / h,
    SZ = NY * S;
  return (x, y, z) => {
    const fx = (x - ox) * inv,
      fy = (y - oy) * inv,
      fz = (z - oz) * inv;
    if (fx < 0 || fz < 0 || fx >= S - 1 || fz >= S - 1 || fy >= NY - 1) {
      const far = (y - glook(P.top, x, z) + 0.3) * 0.7;
      if (fy >= NY - 1 || fy < 0) return Math.max(0.6, far);
      const ci = clamp(fx, 0, S - 1.001) | 0,
        cj = clamp(fz, 0, S - 1.001) | 0;
      const edge = F[(cj * S + ci) * NY + (fy | 0)];
      const out = Math.max(-fx, fx - S + 1, -fz, fz - S + 1) * h;
      return edge + (far - edge) * sat(out / 1.5);
    }
    if (fy < 0) return -1;
    const i = fx | 0,
      k = fy | 0,
      j = fz | 0,
      u = fx - i,
      v = fy - k,
      w = fz - j;
    const b = (j * S + i) * NY + k;
    const a0 = F[b] + (F[b + NY] - F[b]) * u,
      a1 = F[b + 1] + (F[b + 1 + NY] - F[b + 1]) * u;
    const c = b + SZ;
    const b0 = F[c] + (F[c + NY] - F[c]) * u,
      b1 = F[c + 1] + (F[c + 1 + NY] - F[c + 1]) * u;
    const p = a0 + (a1 - a0) * v,
      q = b0 + (b1 - b0) * v;
    return p + (q - p) * w;
  };
}

const SKY = new Float64Array(18);
for (let q = 0; q < 6; q++) {
  const a = q * 2.39996,
    el = 0.45 + 1.0 * ((q + 0.5) / 6);
  SKY[q * 3] = Math.cos(a) * Math.cos(el);
  SKY[q * 3 + 1] = Math.sin(el);
  SKY[q * 3 + 2] = Math.sin(a) * Math.cos(el);
}

function sampleOut(F, top, S, NY, h, x, y, z, fx, fy, fz) {
  const far = (y - glook(top, x, z) + 0.3) * 0.7;
  if (fy >= NY - 1 || fy < 0) return Math.max(0.6, far);
  const ci = clamp(fx, 0, S - 1.001) | 0,
    cj = clamp(fz, 0, S - 1.001) | 0;
  const edge = F[(cj * S + ci) * NY + (fy | 0)];
  const out = Math.max(-fx, fx - S + 1, -fz, fz - S + 1) * h;
  return edge + (far - edge) * sat(out / 1.5);
}

export function bakeLight(G, P, mesh) {
  const { V, nv } = mesh,
    h = G.h;
  const f = sampler(G, P);
  const { F, S, NY, ox, oy, oz } = G,
    inv = 1 / h,
    SZ = NY * S,
    S1 = S - 1,
    Y1 = NY - 1;
  const top = P.top,
    gully = P.gully,
    tone = P.tone,
    dep = P.hab ? P.hab.dep : null;
  const r1 = Math.max(0.2, h * 1.5),
    r2 = Math.max(0.5, h * 2.5),
    off = h + 0.05;
  for (let v = 0; v < nv; v++) {
    const o = v * VF,
      x = V[o],
      y = V[o + 1],
      z = V[o + 2],
      nx = V[o + 3],
      ny = V[o + 4],
      nz = V[o + 5];
    const d1 = f(x + nx * r1, y + ny * r1, z + nz * r1),
      d2 = f(x + nx * r2, y + ny * r2, z + nz * r2);
    const occ = sat((r1 - d1) / r1) * 0.45 + sat((r2 - d2) / r2) * 0.55;
    let vis = 0,
      wsum = 0;
    const sx = x + nx * off,
      sy = y + ny * off,
      sz = z + nz * off;
    for (let q = 0; q < 18; q += 3) {
      const Dx = SKY[q],
        Dy = SKY[q + 1],
        Dz = SKY[q + 2];
      const w = Dx * nx + Dy * ny + Dz * nz + 0.15;
      if (w <= 0.05) continue;
      let t = 0.3,
        m = 1;
      for (let s = 0; s < 5; s++) {
        const px = sx + Dx * t,
          py = sy + Dy * t,
          pz = sz + Dz * t;
        const fx = (px - ox) * inv,
          fy = (py - oy) * inv,
          fz = (pz - oz) * inv;
        let d;
        if (fx < 0 || fz < 0 || fx >= S1 || fz >= S1 || fy >= Y1)
          d = sampleOut(F, top, S, NY, h, px, py, pz, fx, fy, fz);
        else if (fy < 0) d = -1;
        else {
          const i = fx | 0,
            k = fy | 0,
            j = fz | 0,
            u = fx - i,
            vv = fy - k,
            ww = fz - j;
          const b = (j * S + i) * NY + k,
            c = b + SZ;
          const f0 = F[b],
            f1 = F[b + 1],
            f2 = F[c],
            f3 = F[c + 1];
          const a0 = f0 + (F[b + NY] - f0) * u,
            a1 = f1 + (F[b + 1 + NY] - f1) * u;
          const b0 = f2 + (F[c + NY] - f2) * u,
            b1 = f3 + (F[c + 1 + NY] - f3) * u;
          const p = a0 + (a1 - a0) * vv,
            qq = b0 + (b1 - b0) * vv;
          d = p + (qq - p) * ww;
        }
        const mm = (d * 2.5) / t + 0.1;
        if (mm < m) m = mm;
        if (m <= 0) {
          m = 0;
          break;
        }
        t += d < 0.35 ? 0.35 : d > 1.5 ? 1.5 : d;
        if (t > 5) break;
      }
      vis += m * w;
      wsum += w;
    }
    const open = wsum > 0 ? vis / wsum : 0;
    const hemi = sat(0.5 + 0.5 * ny),
      gl = glook(gully, x, z);
    V[o + 6] = sat(1 - occ * 0.6) * (1 - 0.25 * sstep(0.4, 0.9, gl)) * (0.68 + 0.32 * sat(open + (1 - hemi) * 0.6));
    const r3 = 0.9,
      inn = f(x - nx * r3, y - ny * r3, z - nz * r3),
      outer = f(x + nx * r3, y + ny * r3, z + nz * r3);
    const cl = sstep(0.4, 0.8, gl);
    V[o + 12] = clamp(((inn + outer) / r3) * 1.6 - cl * 0.9, -1, 1);
    if (V[o + 9] < 200) {
      const t = V[o + 9] ? V[o + 9] / 199 : 0.5;
      V[o + 9] = 1 + Math.round(197 * sat(0.5 + (glook(tone, x, z) - 0.5) * 0.9 + (t - 0.5) * 0.45));
    }
    V[o + 7] = sat(open * (0.4 + 0.6 * hemi));
    V[o + 8] = sat(occ * 1.3);
    const dp = dep ? glook(dep, x, z) : 0,
      nearTop = sat(1.6 - (glook(top, x, z) - y));
    V[o + 10] = sat(
      sstep(0.55, 0.85, ny) * sstep(0.3, 0.9, dp) * nearTop * 1.1 +
        sstep(0.6, 0.9, ny) *
          (sstep(0.3, 0.65, occ) * 0.5 + (1 - sstep(0.0, 0.3, V[o + 11])) * 0.5 + sstep(0.55, 0.85, gl) * 1.0),
    );
  }
}

export function sampleSurface(G, P, mesh, c, per, seed) {
  const { V, I } = mesh;
  const f = sampler(G, P);
  const rnd = stream(hash3(c.id, 7, 3, seed));
  const out = [];
  let acc = rnd() * per,
    total = 0;
  const e = 0.35;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      d = I[t + 2] * VF;
    if (V[a + 11] < 0.03 && V[b + 11] < 0.03 && V[d + 11] < 0.03) continue;
    if (V[a] < c.x0 || V[a] >= c.x0 + 4.8 || V[a + 2] < c.z0 || V[a + 2] >= c.z0 + 4.8) continue;
    const ux = V[b] - V[a],
      uy = V[b + 1] - V[a + 1],
      uz = V[b + 2] - V[a + 2],
      vx = V[d] - V[a],
      vy = V[d + 1] - V[a + 1],
      vz = V[d + 2] - V[a + 2];
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    total += area;
    acc += area;
    while (acc >= per) {
      acc -= per;
      let r1 = rnd(),
        r2 = rnd();
      if (r1 + r2 > 1) {
        r1 = 1 - r1;
        r2 = 1 - r2;
      }
      const r0 = 1 - r1 - r2,
        g = (k) => V[a + k] * r0 + V[b + k] * r1 + V[d + k] * r2;
      const rise = g(11);
      if (rise < 0.03) continue;
      const x = g(0),
        y = g(1),
        z = g(2);
      let nx = g(3),
        ny = g(4),
        nz = g(5);
      const cx = x + nx * 0.2,
        cy = y + ny * 0.2,
        cz = z + nz * 0.2;
      let bx = f(cx + e, cy, cz) - f(cx - e, cy, cz),
        by = f(cx, cy + e, cz) - f(cx, cy - e, cz),
        bz = f(cx, cy, cz + e) - f(cx, cy, cz - e);
      const bl = Math.hypot(bx, by, bz);
      if (bl > 0.05 && (bx * nx + by * ny + bz * nz) / bl > 0.2) {
        nx = nx * 0.3 + (bx / bl) * 0.7;
        ny = ny * 0.3 + (by / bl) * 0.7;
        nz = nz * 0.3 + (bz / bl) * 0.7;
      }
      let l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const ao = g(6),
        sky = g(7),
        cav = g(8);
      if ((ny < -0.1 && rnd() < 0.7) || (cav > 0.7 && rnd() < 0.6) || (V[a + 9] >= 215 && rnd() < 0.8)) {
        total -= per;
        continue;
      }
      const mx = glook(P.broad, x - 1, z) - glook(P.broad, x + 1, z),
        mz = glook(P.broad, x, z - 1) - glook(P.broad, x, z + 1);
      const ml = Math.hypot(mx, 2, mz);
      if (ny > 0.1) {
        nx = nx * 0.55 + (mx / ml) * 0.45;
        ny = ny * 0.55 + (2 / ml) * 0.45;
        nz = nz * 0.55 + (mz / ml) * 0.45;
        l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        nz /= l;
      }
      const expo = sat(0.3 + 0.4 * sstep(0.5, 7, rise) + 0.35 * (sky - 0.5) + 0.1 * ny);
      out.push(
        x,
        y,
        z,
        nx,
        ny,
        nz,
        0.35 + 0.65 * ao,
        expo,
        g(10) * (glook(P.gully, x, z) > 0.6 ? 1.0 : 0.7),
        sstep(0.6, 1.0, cav) * 0.9,
        sat(0.45 + sky * 0.8),
        0,
      );
    }
  }
  return { data: new Float32Array(out), area: total };
}

export function packQuery(G, c) {
  const { F, S, NY, M, h, oy } = G;
  const W = c.N + 1,
    q = Math.max(h, 0.15) / 12;
  const data = new Int8Array(W * W * NY);
  const top = new Float32Array(W * W);
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const src = ((j + M) * S + i + M) * NY,
        dst = (j * W + i) * NY;
      let tp = oy;
      for (let y = NY - 1; y >= 0; y--) {
        const d = F[src + y],
          s = d / q;
        data[dst + y] = s >= 127 ? 127 : s <= -127 ? -127 : Math.round(s);
        if (tp === oy && d < 0 && y < NY - 1) tp = oy + (y + d / (d - F[src + y + 1])) * h;
      }
      top[j * W + i] = tp;
    }
  return { data, top, W, NY, oy, h, q };
}
