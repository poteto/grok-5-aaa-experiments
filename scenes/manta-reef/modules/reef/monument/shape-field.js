import { Rng, clamp, sat, TAU } from '../corals/util.js';

export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h <= 0 ? (a < b ? a : b) : (a < b ? a : b) - (h * h * 0.25) / k;
};
const rmax = (a, b, e) => {
  const x = a + e,
    y = b + e;
  return x > 0 && y > 0 ? Math.sqrt(x * x + y * y) - e : a > b ? a : b;
};

function angle(y, x) {
  const ax = x < 0 ? -x : x,
    ay = y < 0 ? -y : y;
  if (ax + ay === 0) return 0;
  const z = ax > ay ? ay / ax : ax / ay,
    s = z * z;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * z + z;
  if (ay > ax) r = 1.57079637 - r;
  if (x < 0) r = 3.14159274 - r;
  return y < 0 ? -r : r;
}

const NA = 64,
  NO = 16;
let OUT = null;
export function outlines() {
  if (OUT) return OUT;
  const r = new Rng(977);
  OUT = new Float32Array(NO * (NA + 1));
  for (let n = 0; n < NO; n++) {
    const L = [],
      nl = r.int(3, 5);
    for (let i = 0; i < nl; i++) L.push([r.range(0, TAU), r.range(0.35, 0.8), r.range(-0.16, 0.3)]);
    const ng = r.int(3, 5);
    for (let i = 0; i < ng; i++) L.push([r.range(0, TAU), r.range(0.1, 0.18), -r.range(0.14, 0.28)]);
    for (let i = 0; i < 8; i++) L.push([r.range(0, TAU), r.range(0.1, 0.2), r.sym(0.06)]);
    for (let a = 0; a < NA; a++) {
      const t = (a / NA) * TAU;
      let v = 1;
      for (const [c, w, h] of L) {
        let d = Math.abs(t - c) % TAU;
        if (d > Math.PI) d -= TAU;
        v += h * Math.exp(-(d * d) / (w * w));
      }
      OUT[n * (NA + 1) + a] = clamp(v, 0.65, 1.3);
    }
    OUT[n * (NA + 1) + NA] = OUT[n * (NA + 1)];
  }
  return OUT;
}

let BEDS = null;
export function setBeds(seed, mean) {
  const r = new Rng(seed * 31 + 5),
    Y = [-60],
    A = [],
    K = [];
  while (Y[Y.length - 1] < 60) {
    const t = clamp(mean * Math.exp(r.gauss() * 0.4), mean * 0.55, mean * 1.9);
    Y.push(Y[Y.length - 1] + t);
    A.push(r.chance(0.3) ? r.range(0, 0.3) : r.range(0.6, 1.3));
    K.push(r.range(0.1, 0.7));
  }
  const lut = new Uint16Array(1200);
  let q = 0;
  for (let i = 0; i < 1200; i++) {
    const y = -60 + i / 10;
    while (Y[q + 1] <= y) q++;
    lut[i] = q;
  }
  BEDS = { Y: Float32Array.from(Y), A: Float32Array.from(A), K: Float32Array.from(K), lut, tiltA: r.range(0, TAU) };
}

export function body(x, y, z, ru, rv, crown, keel, o = {}) {
  return {
    x,
    y,
    z,
    ru,
    rv,
    crown,
    keel,
    yaw: o.yaw || 0,
    foot: o.foot ?? 1,
    curve: o.curve ?? 1,
    dome: o.dome ?? 0.5,
    lx: o.lx || 0,
    lz: o.lz || 0,
    ol: o.ol ?? (Math.abs(x * 7.3 + y * 3.1 + z * 5.7) | 0) % NO,
    irr: o.irr ?? 1,
    bevel: o.bevel ?? 0.35,
    k: o.k ?? 0.4,
    cut: !!o.cut,
    tone: o.tone ?? 0.5,
    tu: o.tu || 0,
    tv: o.tv || 0,
    lip: o.lip || 0,
    swell: o.swell || 0,
    wedge: o.wedge || 0,
    bottom: o.bottom ?? 0.2,
    late: !!o.late,
    bed: o.bed || 0,
    bedA: o.bedA || 0,
    tuck: o.tuck ?? 0.5,
  };
}
export function boundsOf(b) {
  const r = Math.max(b.ru, b.rv) * (1 + 0.3 * b.irr) * (Math.max(1, b.foot) + b.swell + b.lip) + b.bedA;
  const t = (Math.abs(b.tu) * b.ru + Math.abs(b.tv) * b.rv) * 1.3;
  return [
    Math.min(b.x, b.x + b.lx) - r,
    Math.max(b.x, b.x + b.lx) + r,
    Math.min(b.z, b.z + b.lz) - r,
    Math.max(b.z, b.z + b.lz) + r,
    b.y + b.crown + t,
  ];
}

export function stampBody(G, b) {
  const { F, T, S, NY, h, ox, oy, oz } = G,
    O = outlines();
  const [x0, x1, z0, z1, y1] = boundsOf(b),
    pad = b.k + 1.6;
  const i0 = Math.max(0, ((x0 - pad - ox) / h) | 0),
    i1 = Math.min(S - 1, Math.ceil((x1 + pad - ox) / h));
  const j0 = Math.max(0, ((z0 - pad - oz) / h) | 0),
    j1 = Math.min(S - 1, Math.ceil((z1 + pad - oz) / h));
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw),
    ru = b.ru,
    rv = b.rv,
    mr = Math.min(ru, rv);
  const la = (b.lx * c + b.lz * s) / ru,
    lb = (-b.lx * s + b.lz * c) / rv;
  const H = Math.max(0.05, b.crown),
    D = Math.max(0.1, b.keel),
    ob = (b.ol % NO) * (NA + 1),
    ob2 = ((b.ol + 5) % NO) * (NA + 1);
  const tag = 1 + Math.round(197 * sat(b.tone)),
    bev = Math.min(b.bevel, (H + D) * 0.4, mr * 0.6);
  const NP = 32,
    W = new Float32Array(NP + 1);
  for (let q = 0; q <= NP; q++) {
    const f = q / NP;
    W[q] =
      1 +
      (b.foot - 1) * Math.pow(f, b.curve) +
      b.swell * Math.sin(Math.PI * f) -
      b.lip * Math.min(1, (f * D) / 0.9) * (1 - 0.6 * f);
  }
  const slope =
      (Math.abs(b.foot - 1) * mr * Math.max(1, b.curve) + Math.hypot(b.lx, b.lz) + ((b.lip * mr * D) / 0.9) * 0.5) / D,
    fix = 1 / Math.sqrt(1 + slope * slope);
  const wmax = Math.max(1, b.foot) + b.swell,
    lean = Math.hypot(la, lb),
    k = Math.max(0.01, b.k);
  const shoulder = 0.04 + 0.4 * b.dome,
    bed = BEDS ? b.bed : 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = ox + i * h - b.x,
        dz = oz + j * h - b.z,
        u = dx * c + dz * s,
        v = dz * c - dx * s,
        a = u / ru,
        bb = v / rv;
      const rr = Math.sqrt(a * a + bb * bb);
      if (rr > (wmax + lean) * 1.35 + (pad + b.bedA) / mr) continue;
      const fa = (angle(bb, a) + TAU) * (NA / TAU),
        ia = fa | 0,
        fr = fa - ia,
        o1 = ob + (ia & 63),
        o2 = ob2 + (ia & 63);
      const m1 = 1 + (O[o1] + (O[o1 + 1] - O[o1]) * fr - 1) * b.irr,
        m2 = 1 + (O[o2] + (O[o2 + 1] - O[o2]) * fr - 1) * b.irr;
      const rs = (rr > 1e-3 ? 0.5 * (Math.sqrt(u * u + v * v) / rr + mr) : mr) * m1;
      if ((rr / Math.max(m1, m2) - wmax - lean) * rs > pad + b.bedA) continue;
      const wx = ox + i * h,
        wz = oz + j * h,
        wsh = 1.3 * Math.sin(wx * 0.31 + wz * 0.17) + 0.8 * Math.sin(wz * 0.43 - wx * 0.21 + 1.3);
      const wa = ((angle(dz, dx) + TAU) * (NA / TAU) + b.ol * 9) | 0;
      const q = rr / m1,
        qc = q < 1 ? q : 1,
        q2 = qc * qc;
      const py = b.y + u * b.tu + v * b.tv;
      let top = H * (1 - b.dome * (0.4 * q2 + 0.6 * q2 * q2));
      let bot = -D * (1 - b.bottom * q2);
      let kfix = 1;
      if (b.wedge) {
        const t = sat(a * 0.5 + 0.5);
        bot = -D * (1 - b.wedge * t) * (1 - 0.3 * q2 * q2);
        top = H * (1 - 0.5 * t);
        const g = (D * b.wedge) / (2 * ru);
        kfix = 1 / Math.sqrt(1 + g * g);
      }
      const g = (H * b.dome * 2.4 * qc) / rs,
        tfix = 1 / Math.sqrt(1 + g * g);
      const k0 = Math.max(0, ((py + bot - pad - oy) / h) | 0),
        k1 = Math.min(NY - 1, Math.ceil((py + top + pad - oy) / h));
      const base = (j * S + i) * NY,
        bv = Math.min(bev, (top - bot) * 0.45);
      for (let kk = k0; kk <= k1; kk++) {
        const ly = oy + kk * h - py;
        let dh;
        if (ly > 0) {
          let e = ly / H;
          if (e > 1.3) e = 1.3;
          dh = (q - (1 - shoulder * e * e)) * rs;
        } else {
          let f = -ly / D;
          if (f > 1) f = 1;
          const wf = f * NP,
            wi = wf >= NP ? NP - 1 : wf | 0,
            w = W[wi] + (W[wi + 1] - W[wi]) * (wf - wi);
          let qq = q;
          if (lean > 0 || m2 !== m1) {
            const aa = a - la * f,
              b2 = bb - lb * f;
            qq = Math.sqrt(aa * aa + b2 * b2) / (m1 + (m2 - m1) * f);
          }
          dh = (qq - w) * rs * fix;
          if (bed > 0) {
            const wy = py + ly + wsh;
            let li = ((wy + 60) * 10) | 0;
            li = li < 0 ? 0 : li > 1199 ? 1199 : li;
            let bi = BEDS.lut[li];
            if (wy >= BEDS.Y[bi + 1]) bi++;
            const y0 = BEDS.Y[bi],
              th = BEDS.Y[bi + 1] - y0,
              t = sat((wy - y0) / th);
            const A0 = b.bedA * BEDS.A[bi] * sat(0.5 + 3.5 * (O[((bi * 5) & 15) * (NA + 1) + (wa & 63)] - 1));
            const A1 = b.bedA * BEDS.A[bi - 1] * sat(0.5 + 3.5 * (O[(((bi - 1) * 5) & 15) * (NA + 1) + (wa & 63)] - 1));
            const e0 = A0 * (t * (1 + BEDS.K[bi]) - BEDS.K[bi]) - 0.3 * b.bedA;
            const below = Math.max(dh - (A1 - 0.3 * b.bedA), wy - y0);
            dh = Math.min(dh - e0, below);
          }
        }
        const dt = (ly - top) * tfix,
          db = (bot - ly) * kfix;
        const d = rmax(dh, dt > db ? dt : db, bv),
          p = base + kk,
          old = F[p];
        if (b.cut) F[p] = -smin(-old, d, k);
        else {
          if (d < old) T[p] = tag;
          F[p] = smin(old, d, k);
        }
      }
    }
}

export function stampHead(G, x, y, z, r, up, down, nx, nz, el, flat, k, tag, cut = false) {
  const { F, T, S, NY, h, ox, oy, oz } = G,
    R = r * el + k + 0.6;
  const i0 = Math.max(0, ((x - R - ox) / h) | 0),
    i1 = Math.min(S - 1, Math.ceil((x + R - ox) / h));
  const j0 = Math.max(0, ((z - R - oz) / h) | 0),
    j1 = Math.min(S - 1, Math.ceil((z + R - oz) / h));
  const k0 = Math.max(0, ((y - down - k - 0.6 - oy) / h) | 0),
    k1 = Math.min(NY - 1, Math.ceil((y + up + k + 0.6 - oy) / h));
  const iu = 1 / (r * el),
    iv = 1 / r,
    sc = r;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = ox + i * h - x,
        dz = oz + j * h - z,
        u = (dx * nx + dz * nz) * iu,
        v = (dz * nx - dx * nz) * iv,
        q2 = u * u + v * v;
      if (q2 > 4) continue;
      const base = (j * S + i) * NY;
      for (let kk = k0; kk <= k1; kk++) {
        const dy = oy + kk * h - y;
        let d;
        if (dy > 0) {
          const w = dy / up,
            w2 = w * w,
            n = Math.sqrt(q2 + w2);
          d = (n - 1) * (sc + (up - sc) * (w2 / (q2 + w2 + 1e-6)));
          if (flat > 0) {
            const sq = Math.max(Math.sqrt(q2) + 0.25 * w2, w);
            d += ((sq - 1) * Math.min(sc, up * 1.5) - d) * flat;
          }
        } else {
          const w = -dy / down,
            uu = u + w * 0.45,
            n = Math.sqrt(uu * uu + v * v + w * w);
          d = (n - 1) * sc;
        }
        const p = base + kk,
          old = F[p];
        if (cut) F[p] = -smin(-old, d, k);
        else {
          if (d < old) T[p] = tag;
          F[p] = smin(old, d, k);
        }
      }
    }
}

const CN = 32;
let CELL = null;
export function cells() {
  if (CELL) return CELL;
  const r = new Rng(4242),
    n = 4,
    P = [];
  for (let i = 0; i < n * n * n; i++)
    P.push([r.range(0.15, 0.85), r.range(0.15, 0.85), r.range(0.15, 0.85), r.range(0.75, 1.3)]);
  CELL = new Float32Array(CN * CN * CN);
  for (let z = 0; z < CN; z++)
    for (let y = 0; y < CN; y++)
      for (let x = 0; x < CN; x++) {
        const px = (x / CN) * n,
          py = (y / CN) * n,
          pz = (z / CN) * n,
          ci = px | 0,
          cj = py | 0,
          ck = pz | 0;
        let f1 = 9,
          f2 = 9;
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++) {
              const I = ci + a,
                J = cj + b,
                K = ck + c,
                p = P[(((K + n) % n) * n + ((J + n) % n)) * n + ((I + n) % n)];
              const d = Math.sqrt((I + p[0] - px) ** 2 + (J + p[1] - py) ** 2 + (K + p[2] - pz) ** 2) / p[3];
              if (d < f1) {
                f2 = f1;
                f1 = d;
              } else if (d < f2) f2 = d;
            }
        const e = Math.min(1, (f2 - f1) * 2.2);
        CELL[(z * CN + y) * CN + x] = Math.sqrt(e) * 1.6 - 0.9;
      }
  return CELL;
}

export function cellAt(C, x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z),
    u = x - fx,
    v = y - fy,
    w = z - fz;
  const i = fx & 31,
    j = fy & 31,
    k = fz & 31,
    i1 = (i + 1) & 31,
    j1 = (j + 1) & 31,
    k1 = (k + 1) & 31;
  const a = (k * 32 + j) * 32,
    b = (k * 32 + j1) * 32,
    c = (k1 * 32 + j) * 32,
    d = (k1 * 32 + j1) * 32;
  const p = (C[a + i] + (C[a + i1] - C[a + i]) * u) * (1 - v) + (C[b + i] + (C[b + i1] - C[b + i]) * u) * v;
  const q = (C[c + i] + (C[c + i1] - C[c + i]) * u) * (1 - v) + (C[d + i] + (C[d + i1] - C[d + i]) * u) * v;
  return p + (q - p) * w;
}

export function stampFace(G, c) {
  const { F, S, NY, h, ox, oy, oz } = G,
    nx = Math.cos(c.a),
    nz = Math.sin(c.a),
    C = cells();
  const k0 = Math.max(0, ((c.y0 - 3 - oy) / h) | 0);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = ox + i * h - c.x,
        z = oz + j * h - c.z,
        u = x * nx + z * nz,
        v = z * nx - x * nz;
      if (u < -4 - Math.abs(c.lean) * 20) continue;
      const bend = (v * v) / (c.span * 2.2),
        fl = 0.5 * Math.sin(v * 0.9 + c.ph) + 0.3 * Math.sin(v * 2.1 + c.ph * 2);
      const base = (j * S + i) * NY;
      for (let k = k0; k < NY; k++) {
        const b = base + k,
          old = F[b];
        if (old > 3) continue;
        const y = oy + k * h,
          rel = cellAt(C, v * 2.2 + c.ph, y * 0.8, 5.5) * 0.45;
        let d = -(u + bend + fl - rel - c.lean * (y - c.y0));
        d = Math.max(d, c.y0 - y + 0.6 * Math.sin(v * 0.7 + c.ph));
        F[b] = -smin(-old, d, 0.35);
      }
    }
}

export function stampCleft(G, c) {
  const { F, S, NY, h, ox, oy, oz } = G,
    nx = Math.cos(c.a),
    nz = Math.sin(c.a),
    C = cells();
  const R = c.depth + c.w + 3,
    cx = c.x - nx * c.depth * 0.5,
    cz = c.z - nz * c.depth * 0.5;
  const i0 = Math.max(0, ((cx - R - ox) / h) | 0),
    i1 = Math.min(S - 1, Math.ceil((cx + R - ox) / h));
  const j0 = Math.max(0, ((cz - R - oz) / h) | 0),
    j1 = Math.min(S - 1, Math.ceil((cz + R - oz) / h));
  const k0 = Math.max(0, ((c.y0 - 2 - oy) / h) | 0),
    k1 = Math.min(NY - 1, Math.ceil((c.y1 + 2 - oy) / h));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = ox + i * h - c.x,
        z = oz + j * h - c.z,
        u = -(x * nx + z * nz),
        v = z * nx - x * nz;
      if (Math.abs(v) > c.w + 4 || u > c.depth + 2) continue;
      const base = (j * S + i) * NY;
      for (let k = k0; k <= k1; k++) {
        const b = base + k,
          old = F[b];
        if (old > 3) continue;
        const y = oy + k * h,
          t = sat((y - c.y0) / (c.y1 - c.y0));
        const vv = v - c.slant * (y - c.y0) - 0.35 * Math.sin(y * 0.6 + c.ph);
        const w = c.w * (0.55 + 0.6 * t) * (1 - 0.35 * sat(u / c.depth)) + 0.25 * cellAt(C, u * 3 + c.ph, y * 3, 9.5);
        const dep = c.depth * (0.5 + 0.5 * t);
        let d = Math.max(Math.abs(vv) - w, u - dep, c.y0 - y + 0.5 * u * 0.3);
        if (!c.open) d = Math.max(d, y - c.y1);
        F[b] = -smin(-old, d, 0.3);
      }
    }
}

export function inCleft(c, x, y, z) {
  if (y < c.y0 || (!c.open && y > c.y1)) return 0;
  const nx = Math.cos(c.a),
    nz = Math.sin(c.a),
    dx = x - c.x,
    dz = z - c.z,
    u = -(dx * nx + dz * nz),
    v = dz * nx - dx * nz - c.slant * (y - c.y0);
  if (Math.abs(v) > c.w + 0.5 || u > c.depth + 0.5 || u < 0) return 0;
  return sat((u - c.depth * 0.3) / (c.depth * 0.3));
}
