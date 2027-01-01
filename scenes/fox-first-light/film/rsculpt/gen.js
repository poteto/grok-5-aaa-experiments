export const GRID = { n: 1024, S: 7200, mid: (-22 * Math.PI) / 180, u0: -3900, v0: 1300 };

export const PEAKS = [
  [-51.5, 4300, 1150, 1300, 1.3, 10, 1],
  [-39.5, 4900, 1420, 1300, 1.2, -10, 2],
  [-63, 4800, 1300, 1400, 1.3, 15, 3],
  [-45.5, 7000, 1250, 1400, 1.25, 0, 5],
  [-33.5, 6400, 1200, 1300, 1.25, 10, 4],
  [0, 5300, 1650, 1500, 1.3, -15, 7],
  [12, 4800, 1350, 1400, 1.3, 15, 8],
  [-57, 3000, 560, 600, 2.2, 35, 11],
  [-45.5, 3400, 640, 650, 2.2, 20, 12],
  [-42.5, 3800, 520, 550, 1.9, 30, 13],
  [5, 3800, 620, 700, 2.2, 30, 17],
];

function hash(i, j, s) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const GX = new Float32Array(256),
  GY = new Float32Array(256),
  PM = new Uint8Array(512);
for (let i = 0; i < 256; i++) {
  const a = hash(i, 7, 3) * 6.2832;
  GX[i] = Math.cos(a);
  GY[i] = Math.sin(a);
  PM[i] = i;
}
for (let i = 255; i > 0; i--) {
  const j = (hash(i, 9, 5) * (i + 1)) | 0;
  const t = PM[i];
  PM[i] = PM[j];
  PM[j] = t;
}
for (let i = 0; i < 256; i++) PM[i + 256] = PM[i];
const D = [0, 0, 0];

function nd(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    X = xi & 255,
    Y = yi & 255;
  const a = PM[PM[X] + Y],
    b = PM[PM[X + 1] + Y],
    c = PM[PM[X] + Y + 1],
    d = PM[PM[X + 1] + Y + 1];
  const va = GX[a] * fx + GY[a] * fy,
    vb = GX[b] * (fx - 1) + GY[b] * fy,
    vc = GX[c] * fx + GY[c] * (fy - 1),
    vd = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dx = 30 * fx * fx * (fx * (fx - 2) + 1),
    dy = 30 * fy * fy * (fy * (fy - 2) + 1);
  const k = va - vb - vc + vd;
  D[0] = va + ux * (vb - va) + uy * (vc - va) + ux * uy * k;
  D[1] =
    GX[a] +
    ux * (GX[b] - GX[a]) +
    uy * (GX[c] - GX[a]) +
    ux * uy * (GX[a] - GX[b] - GX[c] + GX[d]) +
    dx * (uy * k + vb - va);
  D[2] =
    GY[a] +
    ux * (GY[b] - GY[a]) +
    uy * (GY[c] - GY[a]) +
    ux * uy * (GY[a] - GY[b] - GY[c] + GY[d]) +
    dy * (ux * k + vc - va);
  return D[0];
}
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const HX = new Float32Array(4096),
  HY = new Float32Array(4096);
for (let i = 0; i < 4096; i++) {
  HX[i] = hash(i, 1, 11) - 0.5;
  HY[i] = hash(i, 2, 11) - 0.5;
}
const ER = [0, 0];

function erode(x, y, dx, dy) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  let v = 0,
    g = 0,
    w = 0;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const h = (((xi + i) & 63) << 6) | ((yi + j) & 63);
      const px = fx - i - 0.5 - HX[h] * 0.6,
        py = fy - j - 0.5 - HY[h] * 0.6,
        d = px * px + py * py;
      if (d > 1.44) continue;
      const e = 1 - d / 1.44,
        wt = e * e * e,
        m = (px * dx + py * dy) * 6.283;
      v += Math.cos(m) * wt;
      g -= Math.sin(m) * wt;
      w += wt;
    }
  w = Math.max(w, 0.15);
  ER[0] = v / w;
  ER[1] = (g / w) * 6.283;
}

export function frame(G = GRID) {
  const fx = Math.sin(G.mid),
    fz = -Math.cos(G.mid),
    rx = -fz,
    rz = fx;
  return {
    fx,
    fz,
    rx,
    rz,
    toW: (u, v) => [rx * u + fx * v, rz * u + fz * v],
    toL: (x, z) => [rx * x + rz * z, fx * x + fz * z],
  };
}

export function build(hostAt, keep, key, opt = {}) {
  const G = { ...GRID, ...opt },
    n = G.n,
    st = G.S / n,
    F = frame(G);
  const peaks = (opt.peaks || PEAKS).map(([b, R, h, r, s, ang, seed]) => {
    const a = (b * Math.PI) / 180,
      [u, v] = F.toL(Math.sin(a) * R, -Math.cos(a) * R),
      rot = G.mid - a,
      t = (ang * Math.PI) / 180 + rot;
    const spur = s > 1.8,
      arms = [];
    const rnd = (k, q) => hash(k, seed, q);
    if (spur) {
      for (let k = 0; k < 2; k++) {
        const th = t + k * Math.PI + (rnd(k, 1) - 0.5) * 0.3;
        arms.push({
          ax: Math.cos(th),
          ay: Math.sin(th),
          L: r * s * (k ? 0.8 : 1.2),
          drop: k ? 0.45 : 0.6,
          w: r * 0.85,
        });
      }
    } else {
      const fl = seed % 2 ? -1 : 1,
        fr = rot - Math.PI / 2,
        far = R > 6000 ? 0.5 : 1;
      const spec = [
        [
          t + (rnd(0, 1) - 0.5) * 0.3,
          s,
          fl > 0 ? 0.86 : 0.88,
          fl > 0 ? 0.34 : 0.2,
          (fl > 0 ? 0.1 : 0.06) * far,
          0.05,
          0.78,
        ],
        [
          t + Math.PI + (rnd(1, 1) - 0.5) * 0.3,
          s * 1.15,
          fl > 0 ? 0.86 : 0.82,
          fl > 0 ? 0.22 : 0.34,
          (fl > 0 ? 0.06 : 0.1) * far,
          -0.05,
          0.78,
        ],
        [fr + (fl > 0 ? 0.15 : 0.35), 1.25, 0.92, 0.42, 0.05 * far, 0.1 * fl, 0.78],
        [rot + Math.PI / 2 + (rnd(3, 1) - 0.5) * 0.6, 0.9, 0.8, 0.3, 0.04, 0.05, 0.78],
      ];
      spec.forEach(([th, l, dr, sp, sh, bend, wd], k) =>
        arms.push({
          ax: Math.cos(th),
          ay: Math.sin(th),
          L: r * l * (0.85 + 0.3 * rnd(k, 2)),
          drop: dr * (0.9 + 0.2 * rnd(k, 3)),
          w: r * wd,
          sp: sp + (rnd(k, 4) - 0.5) * 0.06,
          sh,
          bend,
          ph: rnd(k, 5) * 6.28,
        }),
      );
    }
    return {
      u,
      v,
      h,
      r,
      s,
      seed,
      arms,
      kx: Math.cos(rot),
      ky: Math.sin(rot),
      reach: r * Math.max(s, 1.1) * 1.25 + r,
      spur,
    };
  });
  const H = new Float32Array(n * n),
    B = new Float32Array(n * n),
    W = new Float32Array(n * n),
    CV = new Float32Array(n * n),
    RK = new Float32Array(n * n),
    O = new Float32Array(n * n),
    FC = new Float32Array(n * n);
  const c = 128,
    cs = G.S / c,
    HB = new Float32Array((c + 1) * (c + 1)),
    KP = new Float32Array((c + 1) * (c + 1));
  for (let j = 0; j <= c; j++)
    for (let i = 0; i <= c; i++) {
      const [x, z] = F.toW(G.u0 + i * cs, G.v0 + j * cs);
      HB[j * (c + 1) + i] = hostAt(x, z);
      KP[j * (c + 1) + i] = keep(x, z);
    }
  const bil = (A, u, v) => {
    const fx = Math.min(c - 1e-3, Math.max(0, u / cs)),
      fy = Math.min(c - 1e-3, Math.max(0, v / cs)),
      i = fx | 0,
      j = fy | 0,
      a = fx - i,
      b = fy - j,
      o = j * (c + 1) + i;
    return (A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + c + 1] * (1 - a) + A[o + c + 2] * a) * b;
  };
  const FOOT = opt.foot ?? 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        lu = (i + 0.5) * st,
        lv = (j + 0.5) * st,
        u = G.u0 + lu,
        v = G.v0 + lv;
      const host = bil(HB, lu, lv);
      B[k] = host;
      const wx = F.rx * u + F.fx * v,
        wz = F.rz * u + F.fz * v,
        R = Math.hypot(wx, wz),
        bear = (Math.atan2(wx, -wz) * 180) / Math.PI;
      const edge = Math.min(lu, lv, G.S - lu, G.S - lv);
      const front = (1 - sm(3800, 4700, R)) * (1 - sm(-10, -4, bear));
      const taper = 1 - front * sm(-42, -33, bear);
      const mask =
        (1 - bil(KP, lu, lv)) *
        (1 - front * sm(-34, -31.5, bear)) *
        sm(0, 500, edge) *
        sm(2300, 2700, R) *
        sm(-72, -64, bear) *
        (1 - sm(22, 30, bear));
      const own = mask * (1 - sm(-40, -33, bear)) * sm(2400, 2800, R);
      O[k] = own;
      if (mask <= 0) {
        H[k] = host - 60;
        continue;
      }
      const wu = u + nd(u / 1100, v / 1100) * 200 + nd(u / 400 + 9, v / 400) * 45,
        wv = v + nd(u / 1100 + 31, v / 1100 + 7) * 200 + nd(u / 400, v / 400 + 17) * 45;
      let pu = 0,
        ps = 0,
        bx = 0,
        by = 0,
        bw = 0,
        bf = 0,
        best = -300,
        second = -300,
        gx = 0,
        gy = 0,
        spur = 0,
        rel = 0,
        cr = 1,
        fc = 0;
      for (const p of peaks) {
        const du = wu - p.u,
          dv = wv - p.v;
        if (du > p.reach || du < -p.reach || dv > p.reach || dv < -p.reach) continue;
        let ph = -300,
          pgx = 0,
          pgy = 0,
          pc = 1,
          sx = 0,
          sy = 0,
          sw = 0;
        const top = (p.h - FOOT) * (opt.lift || 1);
        for (let q0 = 0; q0 < p.arms.length; q0++) {
          const A = p.arms[q0];
          const al = du * A.ax + dv * A.ay;
          if (al < -A.w * 1.5) continue;
          const t = al <= 0 ? 0 : al >= A.L ? 1 : al / A.L;
          const off = A.bend ? A.L * (A.bend * t * t * 1.5 + 0.035 * Math.sin(t * 11 + A.ph) * sm(0.03, 0.3, t)) : 0;
          const qx = du - A.ax * t * A.L + A.ay * off,
            qy = dv - A.ay * t * A.L - A.ax * off,
            q = Math.sqrt(qx * qx + qy * qy) + 1e-3;
          const wdt = A.w * (1 - 0.3 * t) * 1.5,
            s = q / wdt;
          if (s > 1) continue;
          let crest;
          if (A.sp) {
            const e = (t - A.sp) / 0.1,
              shd = A.sh * Math.exp(-Math.abs(e) * 1.3 * (e < 0 ? 0.7 : 1.2)) * sm(0.03, 0.12, t);
            const e2 = (t - A.sp - 0.24) / 0.05;
            const tri = (x) => Math.abs(x - Math.floor(x) - 0.5) * 4 - 1,
              stp = 0.025 * tri(t * 3.6 + A.ph) + 0.013 * tri(t * 7.3 + A.ph * 2.3);
            crest = top * (1 - A.drop * t + shd + 0.035 * Math.exp(-e2 * e2) + stp * sm(0.05, 0.2, t));
          } else crest = top * (1 - A.drop * t) * (1 + 0.08 * Math.sin(t * 8 + A.ax * 9) * sm(0.05, 0.35, t));
          const f = 1 - s,
            prof = f * (0.65 + 0.35 * f);
          const hh = crest * prof;
          const sl = (crest * (0.65 + 0.7 * f)) / wdt,
            dsl = ((top * A.drop) / A.L) * prof * sm(-100, 100, al) * (1 - sm(0.9, 1, t)),
            ax = (-qx / q) * sl - A.ax * dsl,
            ay = (-qy / q) * sl - A.ay * dsl;
          const wt = Math.exp(hh / 40);
          sx += ax * wt;
          sy += ay * wt;
          sw += wt;
          if (hh > ph) {
            ph = hh;
            pc = s;
            pgx = ax;
            pgy = ay;
          }
        }
        if (!p.spur) {
          const l = Math.hypot(du, dv) + 1e-3,
            d = l / (p.r * 1.05);
          if (d < 1) {
            const f = 1 - d,
              hh = top * 0.7 * f * Math.sqrt(f);
            const sl = (top * 1.27 * Math.sqrt(f)) / (p.r * 1.05),
              wt = Math.exp(hh / 60);
            sx += (-du / l) * sl * wt;
            sy += (-dv / l) * sl * wt;
            sw += wt;
            if (hh > ph) {
              ph = hh;
              pc = d;
              pgx = (-du / l) * sl;
              pgy = (-dv / l) * sl;
            }
          }
        }
        if (sw > 0) {
          const wt = Math.exp(ph / 80);
          bx += (sx / sw) * wt;
          by += (sy / sw) * wt;
          bw += wt;
        }
        if (sw > 0) {
          const wt = Math.exp(ph / 80),
            gl = Math.hypot(sx, sy) / sw + 0.05;
          bf += (-(sx * p.kx + sy * p.ky) / sw / gl - (p.spur ? 0.35 : 0)) * wt;
        }
        if (ph > best) {
          second = best;
          best = ph;
          spur = p.spur ? 1 : 0;
          rel = ph / top;
          cr = pc;
          pu = du * p.kx + dv * p.ky;
          ps = p.seed;
        } else if (ph > second) second = ph;
      }
      if (best < 20) {
        if (own <= 0) {
          H[k] = host - 60;
          continue;
        }
        best = Math.max(best, 0);
        second = -300;
      }
      if (bw > 0) {
        gx = bx / bw;
        gy = by / bw;
        fc = bf / bw;
      }
      const gap = best - second,
        kk = 100;
      if (gap < kk) best += ((kk - gap) * (kk - gap)) / (4 * kk);
      best *= 0.15 + 0.85 * taper;
      let h = best + FOOT;
      const big = sm(100, 700, h);
      let amp = (spur ? 55 : 85) * big * (1 - 0.5 * sm(0.8, 0.98, rel)),
        fr = spur ? 1 / 700 : 1 / 1100;
      let ex = gx,
        ey = gy;
      for (let o = 0; o < 2; o++) {
        const q = nd(u * fr + o * 13.1, v * fr + o * 7.7),
          r = Math.max(0, 1 - Math.abs(q) * 1.6),
          sg = q < 0 ? 1 : -1;
        h += (r * r - 0.5) * amp;
        ex += D[1] * sg * 3.2 * r * amp * fr;
        ey += D[2] * sg * 3.2 * r * amp * fr;
        amp *= 0.45;
        fr *= 2.1;
      }
      const band = nd(u / 700 + 50, v / 700) + 0.4 * nd(u / 300, v / 300 + 80);
      const zone = sm(-0.25, 0.25, band);
      let ea =
          (spur ? 35 : 70) * sm(80, 450, h) * (0.7 + 0.3 * taper) * (1 - 0.6 * sm(0.85, 1, rel)) * (0.65 + 0.55 * zone),
        ef = spur ? 1 / 450 : 1 / 560,
        flow = 0;
      for (let o = 0; o < 4; o++) {
        const l = Math.hypot(ex, ey) + 1e-4,
          s = sm(0.1, 0.8, l);
        const dx = (-ey / l) * s,
          dy = (ex / l) * s;
        erode(u * ef + o * 5.3, v * ef + o * 3.1, dx, dy);
        const e0 = ER[0],
          e1 = e0 > 0 ? e0 : e0 * 0.8,
          de = ER[1] * ea * ef * s;
        h += (e1 - 0.15) * ea * s;
        ex += dx * de * 0.4;
        ey += dy * de * 0.4;
        flow += e0 * (o === 0 ? 0.8 : o === 1 ? 0.4 : 0.15) * s;
        ea *= o === 0 ? 0.5 : 0.45;
        ef *= 2.1;
      }
      const onC = (1 - sm(0.02, 0.18, cr)) * (1 - sm(0.8, 0.95, rel)) * sm(0.6, 1, taper);
      if (onC > 0) {
        const q = nd(u / 260 + 70, v / 260),
          q2 = nd(u / 110, v / 110 + 40);
        h += onC * big * (Math.max(0, q - 0.15) * 70 - Math.max(0, -q2 - 0.25) * 60);
      }
      const tb = (h + band * 100 + pu * (ps % 2 ? 0.3 : -0.25) + ps * 97) / 320,
        tf = tb - Math.floor(tb);
      const run = sm(-0.25, -0.05, nd(u / 700 + 11, v / 700 + 5) + 0.25 * Math.sin(Math.floor(tb) * 2.4 + ps));
      const oc = (spur ? 0 : run) * sm(450, 650, h) * (1 - sm(0.85, 0.97, rel)) * sm(-0.8, -0.2, flow);
      const ledge = sm(0.5, 0.54, tf) * (1 - sm(0.68, 0.73, tf)) * oc;
      h += (sm(0.5, 0.62, tf) - sm(0.62, 1.0, tf)) * 35 * oc;
      FC[k] = fc;
      CV[k] = flow * (0.55 + 0.6 * zone);
      RK[k] = band * 0.45 + ledge * 1.0 - (spur ? 0.25 : 0);
      const w = mask * sm(-10, 120, h - host) * sm(0, 0.4, taper);
      const over = host - 40 + (Math.max(h, host - 40) - (host - 40)) * w;
      const mine = Math.max(h, 40 + 50 * nd(u / 700, v / 700) + 250 * sm(2500, 5500, R));
      H[k] = own > 0 ? Math.max(over, host - 15) * (1 - own) + mine * own : over;
      W[k] = Math.max(w, own > 0.02 ? 1 : 0);
    }
  return { G, n, st, F, H: blur(H, n, 1), B, W, CV, RK: blur(RK, n, 1), O, FC };
}

function blur(A, n, r) {
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    inv = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    const o = j * n;
    for (let i = -r; i <= r; i++) s += A[o + Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n; i++) {
      T[o + i] = s * inv;
      s += A[o + Math.min(n - 1, i + r + 1)] - A[o + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[Math.min(n - 1, Math.max(0, j)) * n + i];
    for (let j = 0; j < n; j++) {
      O[j * n + i] = s * inv;
      s += T[Math.min(n - 1, j + r + 1) * n + i] - T[Math.max(0, j - r) * n + i];
    }
  }
  return O;
}

export function bake(M, key) {
  const { n, st, F, H, B, CV, RK, O } = M;
  const Z = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) Z[k] = O[k] > 0.5 ? H[k] : Math.max(H[k], B[k]);
  let [ku, kv] = F.toL(key[0], key[2]);
  const hl = Math.hypot(ku, kv);
  ku /= hl;
  kv /= hl;
  const rise = key[1] / hl;
  const C = new Float32Array(n * n).fill(-1e4),
    Dd = new Float32Array(n * n);
  const major = Math.abs(ku) > Math.abs(kv),
    mu = major ? ku : kv,
    nu = major ? kv : ku;
  const dir = mu > 0 ? -1 : 1,
    slope = nu / Math.abs(mu),
    len = st * Math.hypot(1, slope),
    drop = len * rise;
  const idx = major ? (a, b) => b * n + a : (a, b) => a * n + b;
  for (let s = 1; s < n; s++) {
    const a = dir > 0 ? s : n - 1 - s,
      pa = a - dir;
    for (let b = 0; b < n; b++) {
      const k = idx(a, b),
        fb = b + slope;
      if (fb < 0 || fb > n - 1) continue;
      const b0 = Math.min(n - 2, fb | 0),
        t = fb - b0,
        k0 = idx(pa, b0),
        k1 = idx(pa, b0 + 1);
      const c0 = Math.max(C[k0], Z[k0]),
        c1 = Math.max(C[k1], Z[k1]);
      C[k] = c0 + (c1 - c0) * t - drop;
      const kk = t < 0.5 ? k0 : k1;
      Dd[k] = (Z[kk] >= C[kk] ? 0 : Dd[kk]) + len;
    }
  }
  const fb = blur(M.FC, n, 6),
    b1 = blur(Z, n, 3),
    b2 = blur(blur(Z, n, 14), n, 14),
    b3 = blur(Z, n, 40);
  const A = new Uint8Array(n * n * 4),
    Bm = new Uint8Array(n * n * 4);
  const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const enc = (g) => 0.5 + 0.5 * Math.sign(g) * Math.sqrt(Math.min(1, Math.abs(g) / 4));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        i0 = i > 0 ? k - 1 : k,
        i1 = i < n - 1 ? k + 1 : k,
        j0 = j > 0 ? k - n : k,
        j1 = j < n - 1 ? k + n : k;
      const gx = (H[i1] - H[i0]) / ((i1 - i0) * st),
        gy = (H[j1] - H[j0]) / (((j1 - j0) / n) * st),
        sl = Math.hypot(gx, gy);
      const pen = Math.max(4, Dd[k] * 0.03);
      const vis = sm(-pen, pen, Z[k] + 2 - C[k]);
      const cvx = (Z[k] - b1[k]) / 12,
        cv2 = (Z[k] - b2[k]) / 80;
      const ao = Math.min(
        1,
        Math.max(0.35, 1 + Math.min(0, (Z[k] - b3[k]) / 500) + Math.min(0, cv2) * 0.25 + Math.min(0, cvx) * 0.12),
      );
      A[k * 4] = b8(enc(gx));
      A[k * 4 + 1] = b8(enc(gy));
      A[k * 4 + 2] = b8(vis);
      A[k * 4 + 3] = b8(ao);
      const h = H[k];
      const rock =
        -0.45 + (sl - 1.2) * 0.4 + cvx * 0.35 + cv2 * 0.25 + RK[k] * 1.0 + CV[k] * 0.95 - 0.85 * (1 - sm(350, 650, h));
      const wood =
        (1 - sm(200, 340, h + RK[k] * 250 - CV[k] * 80)) * (1 - sm(1.0, 1.5, sl)) * sm(-0.15, 0.1, RK[k] + CV[k] * 0.2);
      Bm[k * 4] = b8(0.5 + rock * 0.5);
      Bm[k * 4 + 1] = b8(0.5 + cvx * 0.3 + cv2 * 0.25);
      Bm[k * 4 + 2] = b8(wood);
      Bm[k * 4 + 3] = b8(0.5 + 0.5 * fb[k]);
    }
  return { A, Bm };
}
