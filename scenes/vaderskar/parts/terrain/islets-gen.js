import { sat, clamp, mix, ss, hash, rng, camBasis, project } from './util.js';

export const ICE = [0.45, 0.893];
export const FIELD = 320;
const AX = [ICE[1], -ICE[0]];

const OUTER = {
  probe: [1266, 0],
  list: [
    [1018, -337, 28, 13, -50, 2.6],
    [951, -381, 15, 9, 45, 1.6],
    [962, -357, 11, 7, 0, 1.1],
    [992, -192, 13, 8, 80, 1.4],
    [1430, -77, 24, 14, -28, 2.4],
    [1491, -178, 13, 8, 80, 1.3],
    [1364, -1212, 16, 8, -45, 1.6],
    [922, 299, 20, 13, 60, 1.9],
    [987, 367, 12, 7, 80, 1.2],
    [1024, 1191, 22, 15, 63, 2.2],
  ],
};

export function decodeField(buf) {
  const B = new Uint8Array(buf),
    n = Math.round(Math.sqrt(B.length / 4)),
    N2 = n * n,
    out = new Uint8Array(N2 * 4);
  for (let c = 0; c < 4; c++)
    for (let j = 0; j < n; j++) {
      let a = 0;
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        a = (a + B[c * N2 + k]) & 255;
        out[k * 4 + c] = a;
      }
    }
  return { n, data: out };
}

function source(L, far) {
  const g = L.farGrid;
  if (g && g.height && g.n)
    return { n: g.n, x0: g.minX, z0: g.minZ, c: g.cell, H: g.height, F: g.forest || new Float32Array(g.n * g.n) };
  if (far && far.heights) {
    const c = far.size / far.n;
    return {
      n: far.n,
      x0: far.bounds.minX + c / 2,
      z0: far.bounds.minZ + c / 2,
      c,
      H: far.heights,
      F: far.forest || new Float32Array(far.n * far.n),
    };
  }
  const fb = L.farBounds;
  if (!fb || !L.height) return null;
  const n = 256,
    c = (fb.maxX - fb.minX) / n,
    H = new Float32Array(n * n),
    F = new Float32Array(n * n),
    o = {};
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = fb.minX + (i + 0.5) * c,
        z = fb.minZ + (j + 0.5) * c;
      H[j * n + i] = L.height(x, z);
      F[j * n + i] = L.cover ? (L.cover(x, z, o) || o).forest || 0 : 0;
    }
  return { n, x0: fb.minX + c / 2, z0: fb.minZ + c / 2, c, H, F };
}

export function buildIslets(L, field, opt = {}) {
  const S = source(L, opt.far);
  if (!S) return null;
  const { n, x0, z0, c: C, H, F } = S,
    N2 = n * n;
  const B = opt.bounds || L.bounds || { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  const cx0 = (B.minX + B.maxX) / 2,
    cz0 = (B.minZ + B.maxZ) / 2;
  const inside = (x, z, m = 0) => x > B.minX - m && x < B.maxX + m && z > B.minZ - m && z < B.maxZ + m;
  const edgeDist = (x, z) => Math.max(B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ);
  const K = { relief: 1, lift: 1.5, trees: 1, budget: 340000, treeBudget: 60000, ...opt };
  const FN = field.n,
    FD = field.data,
    FM = FN - 1,
    fs = FN / FIELD;
  const fld = (x, z, ch, sc = 1) => {
    const u = (x * AX[0] + z * AX[1]) * fs * sc,
      v = (x * ICE[0] + z * ICE[1]) * fs * sc,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    const i0 = i & FM,
      i1 = (i + 1) & FM,
      j0 = (j & FM) * FN,
      j1 = ((j + 1) & FM) * FN;
    return (
      ((FD[(j0 + i0) * 4 + ch] * (1 - a) + FD[(j0 + i1) * 4 + ch] * a) * (1 - b) +
        (FD[(j1 + i0) * 4 + ch] * (1 - a) + FD[(j1 + i1) * 4 + ch] * a) * b) *
      (1 / 255)
    );
  };
  const NT = new Float32Array(256 * 256);
  {
    const r = rng(911);
    for (let i = 0; i < NT.length; i++) NT[i] = r();
  }
  const vn = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = i & 255,
      b = (i + 1) & 255,
      c = (j & 255) << 8,
      d = ((j + 1) & 255) << 8;
    return (NT[c + a] * (1 - u) + NT[c + b] * u) * (1 - v) + (NT[d + a] * (1 - u) + NT[d + b] * u) * v;
  };
  const bil = (A, x, z) => {
    let fx = (x - x0) / C,
      fz = (z - z0) / C;
    fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  const cub = (A, x, z) => {
    let fx = (x - x0) / C,
      fz = (z - z0) / C;
    fx = fx < 1 ? 1 : fx > n - 2.001 ? n - 2.001 : fx;
    fz = fz < 1 ? 1 : fz > n - 2.001 ? n - 2.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j;
    const w0 = (1 - u) ** 3 / 6,
      w1 = (3 * u * u * u - 6 * u * u + 4) / 6,
      w3 = (u * u * u) / 6,
      w2 = 1 - w0 - w1 - w3;
    const q0 = (1 - v) ** 3 / 6,
      q1 = (3 * v * v * v - 6 * v * v + 4) / 6,
      q3 = (v * v * v) / 6,
      q2 = 1 - q0 - q1 - q3;
    let k = (j - 1) * n + i - 1,
      s = 0;
    s += q0 * (A[k] * w0 + A[k + 1] * w1 + A[k + 2] * w2 + A[k + 3] * w3);
    k += n;
    s += q1 * (A[k] * w0 + A[k + 1] * w1 + A[k + 2] * w2 + A[k + 3] * w3);
    k += n;
    s += q2 * (A[k] * w0 + A[k + 1] * w1 + A[k + 2] * w2 + A[k + 3] * w3);
    k += n;
    s += q3 * (A[k] * w0 + A[k + 1] * w1 + A[k + 2] * w2 + A[k + 3] * w3);
    return s;
  };
  const lab = new Int32Array(N2).fill(-1),
    comps = [],
    stack = new Int32Array(N2);
  for (let k = 0; k < N2; k++) {
    if (H[k] <= 0 || lab[k] >= 0) continue;
    const id = comps.length,
      cells = [];
    let sp = 0;
    stack[sp++] = k;
    lab[k] = id;
    while (sp) {
      const q = stack[--sp];
      cells.push(q);
      const i = q % n;
      if (i > 0 && H[q - 1] > 0 && lab[q - 1] < 0) {
        lab[q - 1] = id;
        stack[sp++] = q - 1;
      }
      if (i < n - 1 && H[q + 1] > 0 && lab[q + 1] < 0) {
        lab[q + 1] = id;
        stack[sp++] = q + 1;
      }
      if (q >= n && H[q - n] > 0 && lab[q - n] < 0) {
        lab[q - n] = id;
        stack[sp++] = q - n;
      }
      if (q < N2 - n && H[q + n] > 0 && lab[q + n] < 0) {
        lab[q + n] = id;
        stack[sp++] = q + n;
      }
    }
    let sx = 0,
      sz = 0,
      hm = 0,
      f = 0,
      inb = 0,
      top = cells[0];
    for (const q of cells) {
      const x = x0 + (q % n) * C,
        z = z0 + ((q / n) | 0) * C;
      sx += x;
      sz += z;
      f += F[q];
      if (H[q] > hm) {
        hm = H[q];
        top = q;
      }
      if (inside(x, z)) inb++;
    }
    const m = cells.length;
    sx /= m;
    sz /= m;
    let a = 0,
      b = 0,
      d = 0;
    for (const q of cells) {
      const x = x0 + (q % n) * C - sx,
        z = z0 + ((q / n) | 0) * C - sz;
      a += x * x;
      b += x * z;
      d += z * z;
    }
    a = a / m + (C * C) / 12;
    d = d / m + (C * C) / 12;
    b /= m;
    const ang = m > 2 ? 0.5 * Math.atan2(2 * b, a - d) : Math.atan2(ICE[1], ICE[0]) + (hash(k, 1, 5) - 0.5) * 1.2,
      tr = (a + d) / 2,
      dt = Math.sqrt(((a - d) / 2) ** 2 + b * b);
    comps.push({
      id,
      cells,
      x: sx,
      z: sz,
      hm,
      f: f / m,
      area: m * C * C,
      inb: inb / m,
      ang,
      hl: 2 * Math.sqrt(tr + dt),
      hw: 2 * Math.sqrt(Math.max(tr - dt, 1)),
      top,
    });
  }
  const D = new Float32Array(N2);
  {
    const A = new Float32Array(N2),
      W = new Float32Array(N2),
      big = 1e6;
    for (let k = 0; k < N2; k++) {
      A[k] = H[k] > 0 ? big : 0;
      W[k] = H[k] > 0 ? 0 : big;
    }
    for (const G of [A, W]) {
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          let v = G[k];
          if (i > 0) v = Math.min(v, G[k - 1] + 1);
          if (j > 0) {
            v = Math.min(v, G[k - n] + 1);
            if (i > 0) v = Math.min(v, G[k - n - 1] + 1.414);
            if (i < n - 1) v = Math.min(v, G[k - n + 1] + 1.414);
          }
          G[k] = v;
        }
      for (let j = n - 1; j >= 0; j--)
        for (let i = n - 1; i >= 0; i--) {
          const k = j * n + i;
          let v = G[k];
          if (i < n - 1) v = Math.min(v, G[k + 1] + 1);
          if (j < n - 1) {
            v = Math.min(v, G[k + n] + 1);
            if (i < n - 1) v = Math.min(v, G[k + n + 1] + 1.414);
            if (i > 0) v = Math.min(v, G[k + n - 1] + 1.414);
          }
          G[k] = v;
        }
    }
    for (let k = 0; k < N2; k++) D[k] = H[k] > 0 ? (Math.min(A[k], 50) - 0.5) * C : -(Math.min(W[k], 50) - 0.5) * C;
  }
  const cams = (opt.cams || []).filter((c) => c && c.position && c.target && c.position[1] < 400).map(camBasis),
    pr = [0, 0, 0];
  const foot = (x, z, r) => {
    let best = Math.max(300, Math.hypot(x - cx0, z - cz0)) * 0.0016;
    for (const b of cams) {
      project(b, x, 3, z, pr);
      if (pr[2] < 50) continue;
      const m = (r / (pr[2] * b.t * b.aspect)) * 0.5 + 0.05;
      if (pr[0] > -m && pr[0] < 1 + m) best = Math.min(best, (pr[2] * 2 * b.t) / 1080);
    }
    return best;
  };
  const knolls = [],
    cuts = [];
  const addK = (x, z, hl, hw, ang, h, o = {}) => {
    if (inside(x, z, 30)) return;
    knolls.push({
      x,
      z,
      hl,
      hw,
      c: Math.cos(ang),
      s: Math.sin(ang),
      h,
      lee: o.lee ?? 0.6,
      stoss: o.stoss ?? 1.3,
      side: o.side ?? 1,
      tone: o.tone ?? 0.5,
      step: o.step ?? 0,
      seed: o.seed ?? knolls.length * 7.31,
      veg: o.veg ?? 0,
      r: Math.max(hl * (o.stoss ?? 1.3), hw) * 1.25,
    });
  };
  const SMALL = 260000;
  const small = new Float32Array(N2);
  const groves = [];
  for (const cp of comps) {
    if (cp.inb > 0.5) continue;
    const R = rng(Math.floor(cp.x * 7.1 + cp.z * 13.7) + 99),
      rr = (a, b) => a + (b - a) * R();
    cp.fp = foot(cp.x, cp.z, cp.hl);
    cp.tone = rr(0.3, 0.7);
    const ca = Math.cos(cp.ang),
      sa = Math.sin(cp.ang);
    const dir = ca * ICE[0] + sa * ICE[1] >= 0 ? 1 : -1,
      ang = cp.ang + (dir < 0 ? Math.PI : 0),
      ux = Math.cos(ang),
      uz = Math.sin(ang);
    if (cp.area < SMALL) {
      for (const q of cp.cells) small[q] = 1;
      const hm = Math.max(cp.hm, 1.2) * K.lift,
        flip = R() < 0.7 ? 1 : -1;
      const peak = flip * rr(0.2, 0.5);
      const env = (t) => {
        const s = (t - peak) / (t < peak ? 1 + peak : 1 - peak);
        return 0.3 + 0.7 * Math.pow(sat(1 - Math.abs(s) * 1.0), 0.9);
      };
      const veg = cp.f;
      if (cp.cells.length <= 6) {
        const hl = Math.max(cp.hl, 12) * 1.05,
          hw = Math.max(cp.hw * 0.9, 7);
        addK(cp.x, cp.z, hl, hw, ang, hm * 1.1, { tone: cp.tone, lee: rr(0.5, 0.8), step: R() < 0.5 ? 1 : 0 });
        if (cp.cells.length > 1)
          addK(
            cp.x + ux * hl * 0.7 * flip,
            cp.z + uz * hl * 0.7 * flip,
            hl * 0.6,
            hw * 0.6,
            ang + rr(-0.4, 0.4),
            hm * 0.6,
            { tone: cp.tone },
          );
      } else {
        const placed = [],
          order = cp.cells.slice().sort((p, q) => hash(p, 3, 1) - hash(q, 3, 1));
        const scale = clamp(Math.sqrt(cp.area) * 0.3, 14, 60);
        {
          let bx = cp.x + ux * peak * cp.hl,
            bz = cp.z + uz * peak * cp.hl,
            bq = cp.top,
            bd = 1e9;
          for (const q of cp.cells) {
            const x = x0 + (q % n) * C,
              z = z0 + ((q / n) | 0) * C,
              d = Math.hypot(x - bx, z - bz) - H[q] * 6;
            if (d < bd) {
              bd = d;
              bq = q;
            }
          }
          bx = x0 + (bq % n) * C;
          bz = z0 + ((bq / n) | 0) * C;
          const hl = Math.min(cp.hl * 0.5, scale * 1.6),
            hw = Math.min(Math.max(cp.hw * 0.55, 10), scale * 1.0);
          placed.push([bx, bz, hl * 0.8]);
          addK(bx, bz, hl, hw, ang + (flip < 0 ? Math.PI : 0) + rr(-0.2, 0.2), hm * 1.1, {
            tone: cp.tone,
            lee: rr(0.65, 0.85),
            stoss: rr(1.2, 1.5),
            side: rr(0.85, 1.15),
            step: rr(0.3, 0.8),
            veg,
          });
        }
        for (let pass = 0; pass < 2; pass++)
          for (const q of order) {
            const x = x0 + (q % n) * C + rr(-6, 6),
              z = z0 + ((q / n) | 0) * C + rr(-6, 6);
            const t = ((x - cp.x) * ux + (z - cp.z) * uz) / cp.hl;
            const sz = scale * (pass ? rr(0.35, 0.6) : rr(0.7, 1.05));
            let ok = true;
            for (const p of placed)
              if (Math.hypot(p[0] - x, p[1] - z) < (p[2] + sz) * (pass ? 0.45 : 0.6)) {
                ok = false;
                break;
              }
            if (!ok) continue;
            placed.push([x, z, sz]);
            const loc = Math.max(H[q], 0.8) / cp.hm;
            const h = hm * mix(loc, env(t) * (0.6 + 0.4 * loc), 0.7) * rr(0.75, 1.1) * (pass ? 0.8 : 0.95);
            const a2 = (R() < 0.75 ? ang : Math.atan2(ICE[1], ICE[0])) + rr(-0.35, 0.35);
            const fit = clamp(0.45 + D[q] / (sz * 1.5), 0.55, 1);
            addK(x, z, sz * rr(1.0, 1.4) * fit, sz * rr(0.6, 0.85) * fit, a2, Math.max(h, 0.9), {
              tone: clamp(cp.tone + rr(-0.2, 0.2), 0, 1),
              lee: rr(0.6, 0.9),
              stoss: rr(1.1, 1.4),
              side: rr(0.8, 1.25),
              step: R() < 0.45 ? rr(0.4, 0.8) : 0,
              veg,
            });
          }
        const nc = cp.hl > 50 ? 1 + Math.floor(R() * 2.5) : R() < 0.6 ? 1 : 0;
        for (let i = 0; i < nc; i++) {
          const t = rr(-0.65, 0.65);
          if (Math.abs(t - peak) < 0.2) continue;
          const a2 = ang + Math.PI / 2 + rr(-0.6, 0.6);
          cuts.push({
            x: cp.x + ux * t * cp.hl,
            z: cp.z + uz * t * cp.hl,
            c: Math.cos(a2),
            s: Math.sin(a2),
            len: cp.hw * rr(0.7, 1.6),
            w: rr(4, 8),
            d: rr(0.4, 0.8),
          });
        }
        if (cp.area > 5000 && cp.f < 0.3) {
          const bare = cp.f < 0.03 && cp.area < 15000,
            g = bare ? 2 : 1 + (cp.area > 20000 ? 1 : 0) + (R() < 0.5 ? 1 : 0);
          for (let i = 0; i < g; i++) {
            const t = peak + rr(-0.45, 0.25) - i * 0.3 * flip,
              o = rr(-0.2, 0.2) * cp.hw;
            groves.push({
              x: cp.x + ux * t * cp.hl - uz * o,
              z: cp.z + uz * t * cp.hl + ux * o,
              r: bare ? rr(12, 18) - i * 3 : clamp(cp.hw * rr(0.35, 0.55), 10, 32),
              k: bare ? rr(0.55, 0.75) : rr(0.6, 1),
              tall: bare ? rr(0.6, 0.8) : rr(0.7, 1),
            });
          }
        }
      }
      const ends = [R() < 0.75 ? -flip : flip, flip];
      ends.forEach((e, ei) => {
        if (ei && R() < 0.7) return;
        let d = cp.hl * 0.5;
        while (d < cp.hl * 2 && bil(H, cp.x + ux * d * e, cp.z + uz * d * e) > 0) d += 5;
        let px = cp.x + ux * d * e,
          pz = cp.z + uz * d * e,
          a2 = ang + (e < 0 ? Math.PI : 0);
        const cnt = cp.area < 1500 ? (R() < 0.5 ? 1 : 0) : 1 + Math.floor(R() * 2.6);
        let sz = clamp(cp.hw * 0.35, 6, 20);
        for (let i = 0; i < cnt; i++) {
          a2 += rr(-0.35, 0.35);
          const gap = i === 0 && R() < 0.6 ? sz * 0.1 : sz * rr(0.6, 1.5);
          px += Math.cos(a2) * (gap + sz * 0.6);
          pz += Math.sin(a2) * (gap + sz * 0.6);
          if (bil(H, px, pz) > -0.5 || bil(D, px, pz) < -70) break;
          addK(px, pz, sz * 1.3, sz * rr(0.5, 0.8), a2, clamp(sz * rr(0.1, 0.18), 0.6, 3), {
            tone: cp.tone + rr(-0.1, 0.15),
            lee: 0.8,
            stoss: 1.2,
          });
          sz *= rr(0.55, 0.85);
          if (sz < 4) break;
        }
      });
      if (cp.area > 4000)
        for (let i = 0; i < 2; i++)
          if (R() < 0.4) {
            const t = rr(-0.6, 0.6),
              sd = R() < 0.5 ? 1 : -1;
            let d = cp.hw * 0.5;
            const bx = cp.x + ux * t * cp.hl,
              bz = cp.z + uz * t * cp.hl;
            while (d < cp.hw * 2.5 && bil(H, bx - uz * d * sd, bz + ux * d * sd) > 0) d += 5;
            d += rr(12, 40);
            const sz = rr(6, 14);
            addK(bx - uz * d * sd, bz + ux * d * sd, sz * 1.4, sz * 0.7, ang + rr(-0.3, 0.3), sz * rr(0.1, 0.16), {
              tone: cp.tone,
            });
          }
    } else {
      for (const q of cp.cells) {
        if (D[q] > C || hash(q, 9, 3) > 0.035) continue;
        const x = x0 + (q % n) * C,
          z = z0 + ((q / n) | 0) * C;
        const gx = bil(D, x + C, z) - bil(D, x - C, z),
          gz = bil(D, x, z + C) - bil(D, x, z - C),
          l = Math.hypot(gx, gz) || 1,
          d = rr(30, 90),
          sz = rr(8, 24);
        const px = x - (gx / l) * d,
          pz = z - (gz / l) * d;
        if (bil(D, px, pz) > -15) continue;
        addK(px, pz, sz * 1.4, sz * 0.7, Math.atan2(ICE[1], ICE[0]) + rr(-0.5, 0.5), clamp(sz * 0.13, 1, 3.2), {
          tone: rr(0.35, 0.7),
        });
      }
    }
  }
  if (K.outer !== false && bil(H, OUTER.probe[0], OUTER.probe[1]) > 2) {
    for (const [x, z, hl, hw, deg, h] of OUTER.list) {
      const a = (deg * Math.PI) / 180;
      if (bil(H, x, z) > 0) continue;
      addK(x, z, hl, hw, a, h, { tone: 0.55, step: 0.6 });
      addK(x + Math.cos(a) * hl * 0.9, z + Math.sin(a) * hl * 0.9, hl * 0.55, hw * 0.6, a + 0.3, h * 0.55, {
        tone: 0.5,
      });
      if (hl > 18)
        addK(x - Math.cos(a) * hl * 1.9, z - Math.sin(a) * hl * 1.9 + 6, hl * 0.35, hw * 0.5, a - 0.2, h * 0.4, {
          tone: 0.6,
        });
    }
  }
  const SM = new Float32Array(N2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (!small[k]) continue;
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) {
          const ii = i + a,
            jj = j + b;
          if (ii >= 0 && jj >= 0 && ii < n && jj < n) {
            const q = jj * n + ii;
            if (H[q] <= 0 || small[q]) SM[q] = 1;
          }
        }
    }
  const BIN = 80,
    bins = new Map(),
    key = (i, j) => (i + 512) * 1024 + (j + 512);
  const bin = (o, r, list) => {
    for (let j = Math.floor((o.z - r) / BIN); j <= Math.floor((o.z + r) / BIN); j++)
      for (let i = Math.floor((o.x - r) / BIN); i <= Math.floor((o.x + r) / BIN); i++) {
        const k = key(i, j);
        let b = bins.get(k);
        if (!b) bins.set(k, (b = [[], [], []]));
        b[list].push(o);
      }
  };
  for (const k of knolls) bin(k, k.r, 0);
  for (const c of cuts) bin(c, c.len + c.w * 2, 1);
  for (const g of groves) bin(g, g.r * 1.4, 2);
  const EMPTY = [[], [], []];
  const O = { h: 0, tone: 0.5, veg: 0, wood: 0, tall: 1, inl: 0, cut: 0 };
  function surf(x, z, detail) {
    const bn = bins.get(key(Math.floor(x / BIN), Math.floor(z / BIN))) || EMPTY;
    const wa = (vn(x / 70, z / 70) - 0.5) * 22 + (vn(x / 23 + 40, z / 23) - 0.5) * 8,
      wb = (vn(x / 70 + 90, z / 70 + 30) - 0.5) * 22 + (vn(x / 23, z / 23 + 70) - 0.5) * 8;
    const ed = edgeDist(x, z),
      free = ss(0, 60, ed);
    const sx = x + wa * free,
      sz = z + wb * free;
    let b = cub(H, sx, sz);
    const sm = bil(SM, x, z),
      d0 = bil(D, sx, sz);
    const f0 = fld(x, z, 0),
      f1 = detail ? fld(x + 57, z + 131, 0, 2.3) : 0.4;
    let h;
    let hl = b;
    if (sm < 1) {
      const shoreK = ss(-3, 1.5, b);
      hl = b + ((f0 - 0.38) * 5.5 + (f1 - 0.38) * 1.6) * K.relief * shoreK * free * (0.5 + 0.5 * ss(0, 6, b));
      if (hl > 0) hl = hl + 0.5 * ss(0, 1.2, hl) * free;
    }
    let hs = -6;
    if (sm > 0) hs = b > 0 ? 0.3 + b * 0.6 * K.lift + (f0 - 0.38) * 1.5 * ss(0, 2, b) : b * 0.8;
    h = sm <= 0 ? hl : sm >= 1 ? hs : mix(hl, hs, sm);
    let tone = 0.5,
      kv = 0;
    for (const k of bn[0]) {
      const dx = x - k.x,
        dz = z - k.z;
      if (dx * dx + dz * dz > k.r * k.r) continue;
      let u = (dx * k.c + dz * k.s) / k.hl,
        v = (-dx * k.s + dz * k.c) / k.hw;
      u = u < 0 ? u / k.stoss : u / k.lee;
      v = v < 0 ? v * k.side : v / k.side;
      let r = Math.sqrt(u * u + v * v);
      if (r > 1.5) continue;
      r *= 0.86 + 0.28 * vn(x / (k.hw * 0.9) + k.seed, z / (k.hw * 0.9));
      let p;
      if (r < 1) {
        const pa = 1 - r * r * (0.6 + 0.4 * r),
          pb = ss(1.0, 0.4, r) * (0.75 + 0.25 * (1 - r));
        p = Math.pow(mix(pa, pb, ss(-0.3, 0.4, u)), 0.85);
        if (k.step > 0 && u > -0.2) {
          const q = p * 3,
            fl = Math.floor(q),
            st = (fl + ss(0.4, 0.95, q - fl)) / 3;
          p = mix(p, st, k.step * ss(-0.2, 0.3, u));
        }
        p = k.h * p + 0.15;
      } else p = 0.15 - (r - 1) * 14;
      if (p > h) {
        tone = k.tone;
        kv = k.veg;
        h = p;
      } else if (p > h - 0.6 && p > 0) h += (0.6 - (h - p)) * 0.25;
    }
    let cut = 0;
    for (const c of bn[1]) {
      const dx = x - c.x,
        dz = z - c.z,
        u = dx * c.c + dz * c.s,
        v = Math.abs(-dx * c.s + dz * c.c + (vn(u / 15, c.x) - 0.5) * 6);
      if (Math.abs(u) > c.len || v > c.w * 1.5) continue;
      const w = (1 - ss(c.w * 0.3, c.w * 1.5, v)) * (1 - ss(c.len * 0.6, c.len, Math.abs(u)));
      cut = Math.max(cut, w * c.d);
    }
    if (cut > 0 && h > -1) h = h - (Math.max(h, 0) + 0.6) * cut;
    if (sm > 0 && h > 0) h += ((f0 - 0.4) * 2.4 + (f1 - 0.4) * 1.6) * K.relief * ss(0, 2.5, h) * sm;
    if (free < 1) h = mix(bil(H, x, z), h, free);
    const f = sat(Math.max(bil(F, x, z), kv * 0.8) * 1.8),
      rank = fld(x, z, 2);
    const inl = sm > 0.5 ? Math.max(d0, 0) * 0.8 + Math.max(h, 0) * 3 : d0;
    let g = 0,
      tall = 1;
    for (const q of bn[2]) {
      const d = Math.hypot(x - q.x, z - q.z) / q.r;
      if (d < 1.4) {
        const w = q.k * (1 - ss(0.3, 1.3, d + (rank - 0.5) * 0.6));
        if (w > g) {
          g = w;
          tall = q.tall;
        }
      }
    }
    const rim = ss(1.0, 3.0, h) * ss(6, 26, inl + (rank - 0.5) * -14);
    O.veg =
      h > 0
        ? sat(rim * (0.25 + 0.75 * f + 0.3 * ss(40, 150, inl)) + g * 0.8 * ss(0.8, 2, h) + cut * 0.35 * ss(0.5, 1.5, h))
        : 0;
    O.wood = h > 0 ? Math.max(f * ss(1.0, 2.6, h) * ss(8, 28, inl), g * ss(1.2, 2.5, h)) : 0;
    O.tall = g > f ? tall : 1;
    O.h = h;
    O.tone = tone;
    O.inl = inl;
    O.cut = cut;
    O.rank = rank;
    return O;
  }
  const TC = Math.max(4, Math.round(320 / C)),
    TS = TC * C,
    NT2 = Math.ceil((n - 1) / TC);
  const tiles = [];
  const occ = new Uint8Array(NT2 * NT2),
    near = new Float32Array(NT2 * NT2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (H[k] < -2.5) continue;
      const x = x0 + i * C,
        z = z0 + j * C;
      if (inside(x, z, -C)) continue;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const ti = clamp(Math.floor((i + a) / TC), 0, NT2 - 1),
            tj = clamp(Math.floor((j + b) / TC), 0, NT2 - 1);
          occ[tj * NT2 + ti] = 1;
        }
    }
  for (const k of knolls)
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const ti = Math.floor((k.x + a * k.r - x0) / TS),
        tj = Math.floor((k.z + b * k.r - z0) / TS);
      if (ti >= 0 && tj >= 0 && ti < NT2 && tj < NT2) {
        occ[tj * NT2 + ti] = 1;
        near[tj * NT2 + ti] += (k.hl * k.hw) / (TS * TS);
      }
    }
  for (let tj = 0; tj < NT2; tj++)
    for (let ti = 0; ti < NT2; ti++) {
      if (!occ[tj * NT2 + ti]) continue;
      const tx = x0 + ti * TS,
        tz = z0 + tj * TS;
      let land = 0,
        coast = 0,
        sml = 0;
      for (let j = 0; j <= TC; j++)
        for (let i = 0; i <= TC; i++) {
          const k = Math.min(n - 1, tj * TC + j) * n + Math.min(n - 1, ti * TC + i);
          if (H[k] > -2.5) {
            land++;
            if (Math.abs(D[k]) < 60) coast++;
            if (SM[k] > 0) sml++;
          }
        }
      const fp = foot(tx + TS / 2, tz + TS / 2, TS * 0.7);
      const kn = near[tj * NT2 + ti];
      tiles.push({
        ti,
        tj,
        x: tx,
        z: tz,
        fp,
        land: Math.max(land / (TC + 1) ** 2, kn, 0.01),
        coast: coast / (TC + 1) ** 2 + kn * 10,
        sml: Math.max(sml / Math.max(land, 1), kn > 0 && land < 20 ? 1 : 0),
      });
    }
  const pick = (t, q) => {
    let c = t.fp * q * (t.sml > 0.3 ? 0.6 : 1.4);
    if (t.coast < 0.05) c *= 3;
    let s = 1;
    while (s < 8 && C / (s * 2) >= c * 0.75) s *= 2;
    return s;
  };
  let q = 3.5;
  for (let it = 0; it < 12; it++) {
    let tot = 0;
    for (const t of tiles) {
      t.s = pick(t, q);
      tot += (TC * t.s) ** 2 * 2 * Math.min(1, t.land * 1.1);
    }
    if (tot <= K.budget) break;
    q *= 1.2;
  }
  let cap = 1 << 16,
    nv = 0,
    VB = new ArrayBuffer(cap * 24),
    VF = new Float32Array(VB),
    VU = new Uint8Array(VB),
    VI = new Int8Array(VB);
  let IB = new Uint32Array(cap * 6),
    ni = 0;
  const grow = () => {
    cap *= 2;
    const nb = new ArrayBuffer(cap * 24);
    new Uint8Array(nb).set(VU);
    VB = nb;
    VF = new Float32Array(VB);
    VU = new Uint8Array(VB);
    VI = new Int8Array(VB);
  };
  const tri = (a, b, c) => {
    if (ni + 3 > IB.length) {
      const nb = new Uint32Array(IB.length * 2);
      nb.set(IB);
      IB = nb;
    }
    IB[ni++] = a;
    IB[ni++] = b;
    IB[ni++] = c;
  };
  const u8 = (v) => Math.round(sat(v) * 255);
  const vert = (x, y, z, nx, nz, veg, wood, tone, ao, can) => {
    if (nv >= cap) grow();
    const o = nv * 6,
      p = nv * 24;
    VF[o] = x;
    VF[o + 1] = y;
    VF[o + 2] = z;
    VI[p + 12] = Math.round(clamp(nx, -1, 1) * 127);
    VI[p + 13] = Math.round(clamp(nz, -1, 1) * 127);
    VI[p + 14] = 127;
    VI[p + 15] = Math.round(sat(can) * 127);
    VU[p + 16] = u8(veg);
    VU[p + 17] = u8(wood);
    VU[p + 18] = u8(tone);
    VU[p + 19] = u8(ao);
    VF[o + 5] = 0;
    return nv++;
  };
  const trees = [];
  let treeCount = 0;
  const out = [];
  tiles.sort((a, b) => a.fp - b.fp);
  for (const t of tiles) {
    const m = TC * t.s,
      c = C / t.s,
      W = m + 3,
      detail = c <= 6;
    const GH = new Float32Array(W * W),
      GV = new Float32Array(W * W),
      GW = new Float32Array(W * W),
      GT = new Float32Array(W * W),
      GC = new Float32Array(W * W),
      GL = new Float32Array(W * W),
      GR = new Float32Array(W * W);
    const canK = c >= 10 ? 1 : c >= 5 ? 0.5 : 0;
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const x = t.x + (i - 1) * c,
          z = t.z + (j - 1) * c,
          k = j * W + i;
        const d0 = bil(D, x, z);
        if (d0 < -45 && !bins.has(key(Math.floor(x / BIN), Math.floor(z / BIN)))) {
          GH[k] = -8;
          continue;
        }
        const o = surf(x, z, detail);
        GH[k] = o.h;
        GV[k] = o.veg;
        GW[k] = o.wood;
        GT[k] = o.tone;
        GL[k] = o.tall;
        GR[k] = o.rank;
        if (o.wood > 0.05) {
          const deep = ss(0.35, 0.75, o.wood) * ss(25, 70, o.inl);
          const lump = 0.75 + 0.5 * vn(x / 45 + 7, z / 45) + (vn(x / 13, z / 13 + 50) - 0.5) * 0.35;
          GC[k] = deep * canK * 9 * lump * (0.6 + 0.4 * ss(30, 150, o.inl));
        }
      }
    const map = new Int32Array(W * W).fill(-1),
      first = ni,
      v0 = nv;
    let ymax = 0;
    const at = (i, j) => {
      const k = j * W + i;
      if (map[k] >= 0) return map[k];
      const y = Math.max(GH[k], -4) + GC[k];
      const g = (kk) => Math.max(GH[kk], -4) + GC[kk];
      const hx = (g(k + 1) - g(k - 1)) / (2 * c),
        hz = (g(k + W) - g(k - W)) / (2 * c),
        l = Math.hypot(hx, 1, hz);
      const r2 = Math.max(1, Math.round(8 / c)),
        ii0 = Math.max(0, i - r2),
        ii1 = Math.min(W - 1, i + r2),
        jj0 = Math.max(0, j - r2),
        jj1 = Math.min(W - 1, j + r2);
      const avg = (GH[j * W + ii0] + GH[j * W + ii1] + GH[jj0 * W + i] + GH[jj1 * W + i]) / 4;
      const ao = clamp(1 - Math.max(0, avg - GH[k]) * 0.5, 0.35, 1) * (1 - 0.3 * GW[k]);
      if (y > ymax) ymax = y;
      return (map[k] = vert(
        t.x + (i - 1) * c,
        y,
        t.z + (j - 1) * c,
        -hx / l,
        -hz / l,
        GV[k],
        GW[k],
        GT[k],
        ao,
        GC[k] / 6,
      ));
    };
    for (let j = 1; j <= m; j++)
      for (let i = 1; i <= m; i++) {
        const k = j * W + i;
        if (Math.max(GH[k], GH[k + 1], GH[k + W], GH[k + W + 1]) <= 0) continue;
        const x = t.x + (i - 0.5) * c,
          z = t.z + (j - 0.5) * c;
        if (inside(x, z, -c)) continue;
        const a = at(i, j),
          b = at(i + 1, j),
          d = at(i, j + 1),
          e = at(i + 1, j + 1);
        if (Math.abs(GH[k] - GH[k + W + 1]) < Math.abs(GH[k + 1] - GH[k + W])) {
          tri(a, d, e);
          tri(a, e, b);
        } else {
          tri(a, d, b);
          tri(b, d, e);
        }
      }
    const skirt = (i0, j0, i1, j1) => {
      const k0 = j0 * W + i0,
        k1 = j1 * W + i1;
      if (map[k0] < 0 || map[k1] < 0) return;
      const a = map[k0],
        b = map[k1];
      const lo = (v) => {
        const o = v * 6,
          p = v * 24;
        const w = vert(VF[o], VF[o + 1] - 6, VF[o + 2], 0, 0, 0, 0, 0, 0, 0);
        for (let e = 12; e < 20; e++) VU[w * 24 + e] = VU[p + e];
        return w;
      };
      const a2 = lo(a),
        b2 = lo(b);
      tri(a, b, a2);
      tri(b, b2, a2);
      tri(a, a2, b);
      tri(b, a2, b2);
    };
    if (ni > first)
      for (let i = 1; i <= m; i++) {
        skirt(i, 1, i + 1, 1);
        skirt(i, m + 1, i + 1, m + 1);
        skirt(1, i, 1, i + 1);
        skirt(m + 1, i, m + 1, i + 1);
      }
    if (ni === first) continue;
    const t0 = treeCount;
    if (K.trees > 0 && treeCount < K.treeBudget) {
      const sp = clamp(t.fp * 6, 5, 18),
        cnt = Math.floor(TS / sp),
        big = clamp(sp / 6, 1, 2.2);
      const gi = Math.round(t.x / sp),
        gj = Math.round(t.z / sp);
      for (let j = 0; j < cnt; j++)
        for (let i = 0; i < cnt; i++) {
          if (GH[((((j + 0.5) * sp) / c + 1) | 0) * W + ((((i + 0.5) * sp) / c + 1) | 0)] < -1 && sp < c * 2) continue;
          const h1 = hash(gi + i, gj + j, 21),
            h2 = hash(gi + i, gj + j, 22);
          const lx = (i + h1) * sp,
            lz = (j + h2) * sp,
            x = t.x + lx,
            z = t.z + lz;
          if (inside(x, z, 4)) continue;
          const fi = lx / c + 1,
            fj = lz / c + 1,
            ii = fi | 0,
            jj = fj | 0,
            k = jj * W + ii,
            u = fi - ii,
            v = fj - jj;
          const g = (A) => (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + W] * (1 - u) + A[k + W + 1] * u) * v;
          const y = g(GH);
          if (y < 0.7) continue;
          const w = g(GW),
            veg = g(GV);
          if (w < 0.05 && veg < 0.05) continue;
          const h3 = hash(gi + i, gj + j, 23),
            h4 = hash(gi + i, gj + j, 24),
            can = g(GC),
            rank = GR[k],
            tall = GL[k];
          const clump = vn(x / 30 + 11, z / 30 + 5);
          let dens = sat(w * 1.3 + (clump - 0.5) * 0.9 - (rank - 0.5) * 0.5) * ss(0.05, 0.2, w);
          if (can > 5) dens *= c >= 10 ? 0.2 : 0.5;
          const shrub = sat(veg * 1.2 - rank) * (c <= 6 ? 0.3 : 0.1);
          if (h3 < dens * K.trees) {
            const edge = ss(0.1, 0.6, w);
            const stand = 0.7 + 0.6 * vn(x / 60 + 3, z / 60 + 80);
            let hgt = mix(4.5, 11, edge) * stand * (0.7 + 0.6 * h4) * tall;
            const kind = h4 > 0.95 ? 1 : vn(x / 90, z / 90 + 200) + (h2 - 0.5) * 0.5 > 0.72 ? 2 : h1 < 0.2 ? 1 : 0;
            if (h4 > 0.95) hgt *= 1.25;
            hgt = Math.max(hgt, 1.8);
            const r = (kind === 1 ? 0.27 : kind === 2 ? 0.45 : 0.42) * hgt * (0.85 + 0.3 * h2) * big;
            trees.push(x, y - 0.4, z, Math.max(hgt, can + 1.5 * big), Math.max(r, 1.2), kind, h1, 0);
            treeCount++;
          } else if (h3 > 1 - shrub * K.trees) {
            const hgt = (0.9 + 1.6 * h4) * (0.8 + 0.5 * veg);
            trees.push(x, y - 0.3, z, hgt + 0.3, hgt * (0.9 + 0.6 * h2) * big, 3, h1, 0);
            treeCount++;
          }
        }
    }
    out.push({
      first,
      count: ni - first,
      v0,
      nv: nv - v0,
      t0,
      nt: treeCount - t0,
      x: t.x,
      z: t.z,
      c,
      m,
      W,
      cx: t.x + TS / 2,
      cy: ymax / 2,
      cz: t.z + TS / 2,
      r: TS * 0.72 + 10,
      fp: t.fp,
      TH: GH,
    });
    for (let k = 0; k < W * W; k++) GH[k] = Math.max(GH[k], -4) + GC[k];
  }
  const TR = new Float32Array(trees);
  for (const t of out) {
    const { W, c } = t;
    for (let i = t.t0; i < t.t0 + t.nt; i++) {
      const o = i * 8,
        x = TR[o],
        y = TR[o + 1] + TR[o + 3],
        z = TR[o + 2],
        r = TR[o + 4] * 0.8;
      const ci = (x - t.x) / c + 1,
        cj = (z - t.z) / c + 1,
        rc = Math.max(0, Math.floor(r / c));
      for (let b = -rc; b <= rc; b++)
        for (let a = -rc; a <= rc; a++) {
          const ii = Math.round(ci) + a,
            jj = Math.round(cj) + b;
          if (ii < 0 || jj < 0 || ii >= W || jj >= W) continue;
          const k = jj * W + ii;
          if (y > t.TH[k]) t.TH[k] = y;
        }
    }
  }
  return {
    tiles: out,
    vb: new Uint8Array(VB, 0, nv * 24),
    ib: IB.subarray(0, ni),
    trees: TR,
    nv,
    nt: ni / 3,
    ntrees: treeCount,
    knolls: knolls.length,
    comps: comps.length,
  };
}

export function shadeIslets(G, dir) {
  const VF = new Float32Array(G.vb.buffer, G.vb.byteOffset, G.nv * 6),
    TR = G.trees;
  const l = Math.hypot(dir[0], dir[2]) || 1,
    dx = dir[0] / l,
    dz = dir[2] / l,
    rise = dir[1] / l;
  for (const t of G.tiles) {
    const { W, c, TH } = t;
    const vis = (x, y, z, skip) => {
      const fi = (x - t.x) / c + 1,
        fj = (z - t.z) / c + 1;
      let v = 1;
      for (let s = 1; s <= 10; s++) {
        const d = skip + s * (0.8 + s * 0.25) * Math.max(1, 3 / c);
        const i = Math.round(fi + dx * d),
          j = Math.round(fj + dz * d);
        if (i < 0 || j < 0 || i >= W || j >= W) break;
        const o = TH[j * W + i] - (y + d * c * rise);
        if (o > 0) {
          v = Math.min(v, 1 - o / (0.6 + d * c * 0.12));
          if (v <= 0) return 0;
        }
      }
      return v;
    };
    for (let i = t.v0; i < t.v0 + t.nv; i++) {
      const o = i * 6;
      VF[o + 5] = vis(VF[o], VF[o + 1] + 0.3, VF[o + 2], 0.5);
    }
    for (let i = t.t0; i < t.t0 + t.nt; i++) {
      const o = i * 8;
      TR[o + 7] = vis(TR[o], TR[o + 1] + TR[o + 3] * 0.75, TR[o + 2], TR[o + 4] / c + 0.5);
    }
  }
}

export function derive(F) {
  const n = F.n,
    D = F.data,
    M = n - 1,
    o = new Uint8Array(n * n * 4),
    h = (i, j) => (D[((j & M) * n + (i & M)) * 4] / 255) * 5.5,
    m = FIELD / n;
  const e = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const G = 64,
    cs = n / G,
    J = new Float32Array(G * G * 3);
  let s = 99;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < J.length; i++) J[i] = R();
  const L = new Float32Array(n * n);
  for (let cj = 0; cj < G; cj++)
    for (let ci = 0; ci < G; ci++) {
      const q = (cj * G + ci) * 3,
        cx = (ci + J[q]) * cs,
        cy = (cj + J[q + 1]) * cs,
        r = cs * (0.7 + 0.5 * J[q + 2]),
        a = 0.6 + 0.4 * R();
      for (let y = Math.floor(cy - r); y <= cy + r; y++)
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const d = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
          if (d < 1) {
            const k = (y & M) * n + (x & M),
              v = a * Math.sqrt(1 - d);
            if (v > L[k]) L[k] = v;
          }
        }
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      o[k] = e((h(i + 1, j) - h(i - 1, j)) / (2 * m) / 3 + 0.5);
      o[k + 1] = e((h(i, j + 1) - h(i, j - 1)) / (2 * m) / 3 + 0.5);
      o[k + 2] = e(L[j * n + i]);
      o[k + 3] = e(0.5 + (D[(((j + 211) & M) * n + ((i * 1 + 97) & M)) * 4 + 3] / 255 - 0.5) * 0.8 + (R() - 0.5) * 0.3);
    }
  return o;
}

export function atlas(buf) {
  const B = new Uint8Array(buf),
    N = B.length / 4,
    o = new Uint8Array(B.length);
  for (let c = 0; c < 4; c++) for (let i = 0; i < N; i++) o[i * 4 + c] = B[c * N + i];
  return o;
}

export function prepareIslets(L, fb, tb, opt) {
  const F = decodeField(fb),
    G = buildIslets(L, F, opt);
  if (!G || !G.nt) return null;
  return { G, n: F.n, F: F.data, D: derive(F), T: atlas(tb) };
}
export const transferables = (P) =>
  P
    ? [
        P.F.buffer,
        P.D.buffer,
        P.T.buffer,
        P.G.vb.buffer,
        P.G.ib.buffer,
        P.G.trees.buffer,
        ...P.G.tiles.map((t) => t.TH.buffer),
      ]
    : [];
