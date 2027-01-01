import { Rng, noise, clamp, sat, sstep, TAU } from '../corals/util.js';
import { cells, cellAt } from './shape-field.js';
import { groundAt } from './ground.js';
import { makeGrain, fetch3 } from '../terrain/grain.js';

export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h <= 0 ? (a < b ? a : b) : (a < b ? a : b) - (h * h * 0.25) / k;
};
const rmax = (a, b, e) => {
  const x = a + e,
    y = b + e;
  return x > 0 && y > 0 ? Math.sqrt(x * x + y * y) - e : a > b ? a : b;
};

export function storey(x, z, ang, a, b, y0, y1, o = {}) {
  const m = {
    x,
    z,
    c: Math.cos(ang),
    s: Math.sin(ang),
    a,
    b,
    y0,
    y1,
    o0: o.o0 ?? 0,
    o1: o.o1 ?? 0,
    pw: o.pw ?? 1,
    du: o.du || 0,
    dv: o.dv || 0,
    rc: Math.min(o.rc ?? Math.min(a, b) * 0.7, a, b),
    dome: o.dome ?? 0.8,
    tu: o.tu || 0,
    tv: o.tv || 0,
    irr: o.irr ?? Math.min(1.2, Math.min(a, b) * 0.3),
    bev: o.bev ?? 0.5,
    k: o.k ?? 0.6,
    tuck: o.tuck ?? 0,
    cut: !!o.cut,
    bed: o.bed ?? 0.5,
    ph: o.ph ?? x * 1.7 + z * 2.3 + y1,
    root: o.root ?? !o.cut,
    wedge: o.wedge || 0,
    lip: o.lip || 0,
    tag: o.tag ?? 100,
    late: !!o.late,
    small: !!o.small,
  };
  const H = Math.max(0.5, y1 - y0),
    slope = (Math.abs(m.o0 - m.o1) * Math.max(1, m.pw) + Math.hypot(m.du, m.dv)) / H;
  m.fix = 1 / Math.sqrt(1 + slope * slope);
  const g = Math.max(m.o0, m.o1, 0) + m.irr * 1.5 + m.k + (o.cut ? 2 : o.small ? (m.root ? 4.5 : 2.5) : 7) + m.lip;
  m.pad = g + Math.hypot(m.du, m.dv);
  const bu = m.du * m.c - m.dv * m.s,
    bv = m.du * m.s + m.dv * m.c;
  const ex = Math.hypot(a * m.c, b * m.s) + g,
    ez = Math.hypot(a * m.s, b * m.c) + g;
  m.box = [Math.min(x, x + bu) - ex, Math.max(x, x + bu) + ex, Math.min(z, z + bv) - ez, Math.max(z, z + bv) + ez];
  m.top = y1 + Math.abs(m.tu) * a + Math.abs(m.tv) * b + 0.5;
  return m;
}

export function spur(pts, o = {}) {
  const seg = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i],
      b = pts[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez) || 1;
    seg.push({
      a,
      b,
      tx: ex / l,
      tz: ez / l,
      l,
      fix: 1 / Math.sqrt(1 + ((b[2] - a[2]) / l) ** 2),
      last: i + 2 === pts.length,
    });
  }
  const m = {
    seg,
    spur: true,
    root: true,
    cut: false,
    late: false,
    batter: o.batter ?? 0.15,
    foot: o.foot ?? 2,
    footY: o.footY ?? -9,
    dome: o.dome ?? 1,
    irr: o.irr ?? 0.8,
    bev: o.bev ?? 0.8,
    k: o.k ?? 1,
    bed: o.bed ?? 0.5,
    end: o.end ?? 0.6,
    jag: o.jag ?? 0.4,
    ph: o.ph ?? pts[0][0] * 1.3 + pts[0][1],
  };
  m.fix = 1 / Math.sqrt(1 + m.batter * m.batter);
  const g = Math.max(...pts.map((p) => p[3])) + m.batter * 18 + m.foot + m.irr * 1.5 + 7;
  m.box = [
    Math.min(...pts.map((p) => p[0])) - g,
    Math.max(...pts.map((p) => p[0])) + g,
    Math.min(...pts.map((p) => p[1])) - g,
    Math.max(...pts.map((p) => p[1])) + g,
  ];
  m.top = Math.max(...pts.map((p) => p[2])) + 1;
  return m;
}

let SPUR = new Float32Array(256);

export const FACET = { chip: 0.36, bias: 0.2 };
let CHIP = null;

const BED = (() => {
  const r = new Rng(811),
    Y = [-40],
    A = [];
  while (Y[Y.length - 1] < 20) {
    Y.push(Y[Y.length - 1] + clamp(3.0 * Math.exp(r.gauss() * 0.5), 1.4, 6));
    A.push(r.chance(0.4) ? r.range(0, 0.3) : r.range(0.8, 1.8));
  }
  const lut = new Uint8Array(700);
  let q = 0;
  for (let i = 0; i < 700; i++) {
    const y = -40 + i / 10;
    while (Y[q + 1] <= y) q++;
    lut[i] = q;
  }
  return { Y: Float64Array.from(Y), A: Float64Array.from(A), lut };
})();
const BY = BED.Y,
  BA = BED.A,
  BL = BED.lut;
let BMAX = 0;
for (const a of BA) BMAX = Math.max(BMAX, a);

const foot = (m, u, v) => {
  const qx = Math.abs(u) - (m.a - m.rc),
    qy = Math.abs(v) - (m.b - m.rc);
  const px = qx > 0 ? qx : 0,
    py = qy > 0 ? qy : 0;
  return Math.sqrt(px * px + py * py) + Math.min(Math.max(qx, qy), 0) - m.rc;
};

let YS = new Float64Array(256),
  BT = new Float64Array(256),
  BW = new Float64Array(256),
  B0 = new Float64Array(256),
  B1 = new Float64Array(256);
function scratch(n) {
  if (YS.length < n) {
    const m = n * 2;
    YS = new Float64Array(m);
    BT = new Float64Array(m);
    BW = new Float64Array(m);
    B0 = new Float64Array(m);
    B1 = new Float64Array(m);
  }
}

function growTable(m, oy, h, k1) {
  let T = m.gt;
  if (T && T.oy === oy && T.h === h && T.v.length >= k1) return T;
  if (m.gt2 && m.gt2.oy === oy && m.gt2.h === h && m.gt2.v.length >= k1) {
    const s = m.gt2;
    m.gt2 = T;
    m.gt = s;
    return s;
  }
  const n = Math.max(k1, 64),
    v = new Float64Array(n),
    fr = new Float64Array(n),
    H = m.y1 - m.y0;
  for (let k = 0; k < n; k++) {
    const y = oy + k * h;
    let f = (m.y1 - y) / H;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const e = m.pw === 1 ? f : Math.pow(f, m.pw);
    v[k] = m.o1 + (m.o0 - m.o1) * e;
    fr[k] = f;
  }
  m.gt2 = T;
  m.gt = { oy, h, v, fr };
  return m.gt;
}

export function column(W, list, x, z, g, F, base, oy, h, k0, k1, fine = 1) {
  const C = W.C,
    n = list.length;
  for (let k = k0; k < k1; k++) F[base + k] = 6;
  let wx = 0,
    wz = 0;
  if (n) {
    wx = x + 1.1 * noise(x * 0.11, 3.1, z * 0.11);
    wz = z + 1.1 * noise(x * 0.11 + 40, 7.7, z * 0.11);
  }
  let wsh = 0,
    bedMask = 0,
    topN = 0,
    ready = false,
    beds = false,
    ys = false;
  let near = 1e9,
    touched = false,
    khi = k0;
  const reach = W.reach;
  for (let q = 0; q < n; q++) {
    const m = list[q];
    if (m.spur) {
      if (!ready) {
        ready = true;
        bedMask = sat(0.5 + 2.2 * noise(x * 0.2, 11.3, z * 0.2));
        topN = 0.5 * noise(x * 0.35, 5.5, z * 0.35);
        wsh = 1.2 * Math.sin(x * 0.23 + z * 0.17) + 0.7 * Math.sin(z * 0.41 - x * 0.19 + 1.3);
      }
      const lob = m.irr * (noise(x * 0.3 + m.ph, 1.3, z * 0.3) * 1.3 + noise(x * 0.7, m.ph, z * 0.7) * 0.5);
      const bedA = m.bed * bedMask;
      if (SPUR.length < k1) SPUR = new Float32Array(k1 * 2);
      let any = false,
        jag = 0,
        jagDone = false,
        kmax = k0;
      const fix = m.fix,
        bev = m.bev,
        footY = m.footY,
        segs = m.seg;
      for (let gi = 0; gi < segs.length; gi++) {
        const G = segs[gi];
        const px = wx - G.a[0],
          pz = wz - G.a[1],
          s0 = px * G.tx + pz * G.tz,
          s = s0 < 0 ? 0 : s0 > G.l ? G.l : s0,
          t = s / G.l;
        const dx = px - G.tx * s,
          dz = pz - G.tz * s,
          dist = Math.sqrt(dx * dx + dz * dz);
        const w = G.a[3] + (G.b[3] - G.a[3]) * t;
        const bt = m.batter * (G.last && s0 > G.l ? m.end : 1),
          ft = m.foot * (G.last && s0 > G.l ? m.end : 1);
        const d0 = dist - w - lob;
        const e = d0 - bt * 8 - ft;
        if (e < near) near = e;
        if (d0 - bt * 20 - ft > 6) continue;
        if (!jagDone) {
          jagDone = true;
          jag = m.jag * (noise(x * 0.45, m.ph, z * 0.45) * 1.4 + noise(x * 1.1, 3.3, z * 1.1) * 0.6);
        }
        const top = G.a[2] + (G.b[2] - G.a[2]) * t + jag;
        const rim = sat(dist / w),
          roof = top - m.dome * rim * rim;
        const kb = Math.min(k1, Math.ceil((roof + 4 - oy) / h) + 1);
        if (!any) {
          SPUR.fill(6, k0, k1);
          any = true;
        }
        if (kb > kmax) kmax = kb;
        const gf = G.fix,
          bedOn = bedA > 0.02;
        for (let k = k0; k < kb; k++) {
          const y = oy + k * h,
            dn = Math.max(0, top - y);
          let dh = (d0 - bt * Math.min(dn, 20) - ft * sat((footY - y) / 7)) * fix;
          if (bedOn && dh > -2.5 && dh < 2.5) {
            const wy = y + wsh;
            let li = ((wy + 40) * 10) | 0;
            li = li < 0 ? 0 : li > 699 ? 699 : li;
            let bi = BL[li];
            if (wy >= BY[bi + 1]) bi++;
            const y0 = BY[bi],
              tt = sat((wy - y0) / (BY[bi + 1] - y0));
            const A0 = bedA * BA[bi],
              A1 = bi ? bedA * BA[bi - 1] : 0;
            dh = Math.min(dh - A0 * (tt * 1.3 - 0.3), Math.max(dh - A1, wy - y0));
          }
          const d = rmax(dh, (y - roof) * gf, bev);
          if (d < SPUR[k]) SPUR[k] = d;
        }
      }
      if (any) {
        touched = true;
        if (kmax > khi) khi = kmax;
        for (let k = k0; k < kmax; k++) if (SPUR[k] < 6) F[base + k] = smin(F[base + k], SPUR[k], m.k);
      }
      continue;
    }
    const dx = wx - m.x,
      dz = wz - m.z,
      u = dx * m.c + dz * m.s,
      v = dz * m.c - dx * m.s;
    const d0 = foot(m, u, v);
    if (d0 > m.pad) continue;
    const cut = m.cut,
      root = m.root,
      irr = m.irr,
      o0 = m.o0,
      o1 = m.o1,
      lip = m.lip,
      lean = m.du || m.dv,
      far = m.small ? 2.5 : 6;
    let db = d0;
    if (lean) db = foot(m, u - m.du, v - m.dv);
    if (irr >= 0) {
      const e = db - irr * 1.4 - o0 - 1e-6;
      if (
        Math.min(d0 - irr * 1.8 - o1, e) - lip - 1e-6 > far &&
        (cut || !root || e >= near || (e > reach * 1.6 + 1e-6 && reach > 0))
      )
        continue;
    }
    const lob = irr * (noise(u * 0.28 + m.ph, 1.3, v * 0.28) * 1.3 + noise(u * 0.7, m.ph, v * 0.7) * 0.5);
    const lob2 = irr * noise(u * 0.25 - m.ph, 9.1, v * 0.25) * 1.4;
    const H = m.y1 - m.y0;
    const dTop = d0 - lob,
      dBot = lean ? db - lob2 : dTop + lob - lob2;
    const dmin = Math.min(dTop - o1, dBot - o0) - lip;
    if (!cut && root) {
      const e = dBot - o0;
      if (e < near) near = e;
    }
    if (dmin > far) continue;
    const fix = m.fix,
      mk = m.k;
    let lo = (Math.min(dTop, dBot) - Math.max(o0, o1)) * fix - (lip > 0 ? lip : 0);
    if (m.bed > 0 && lo < 2.5) lo -= m.bed * BMAX;
    lo -= 1e-6;
    if (!touched && m.bev >= 0 && (cut ? lo >= mk - 6 : lo >= 6 + mk)) continue;
    if (!ready) {
      ready = true;
      bedMask = sat(0.5 + 2.2 * noise(x * 0.2, 11.3, z * 0.2));
      topN = 0.5 * noise(x * 0.35, 5.5, z * 0.35);
      wsh = 1.2 * Math.sin(x * 0.23 + z * 0.17) + 0.7 * Math.sin(z * 0.41 - x * 0.19 + 1.3);
    }
    const mr = Math.min(m.a, m.b),
      rim = sat(1 + dTop / mr);
    const top = m.y1 + u * m.tu + v * m.tv - m.dome * rim * rim * rim + topN * (cut ? 1.5 : 0.8);
    let bot = m.y0;
    if (m.wedge) bot += m.wedge * sat(0.5 + u / (2 * m.a)) * H;
    if (m.tuck) bot += m.tuck * rim * rim;
    const ka = root ? k0 : Math.max(k0, Math.floor((bot - 3 - oy) / h)),
      kb = Math.min(k1, Math.ceil((top + 3 - oy) / h) + 1);
    if (!(ka < kb)) continue;
    const bedA = m.bed * bedMask,
      bedOn = bedA > 0.02,
      slack = bedOn ? bedA * BMAX + 1e-6 : 1e-6;
    if (!ys) {
      ys = true;
      scratch(k1);
      for (let k = k0; k < k1; k++) YS[k] = oy + k * h;
    }
    if (bedOn && !beds) {
      beds = true;
      for (let k = k0; k < k1; k++) {
        const wy = YS[k] + wsh;
        let li = ((wy + 40) * 10) | 0;
        li = li < 0 ? 0 : li > 699 ? 699 : li;
        let bi = BL[li];
        if (wy >= BY[bi + 1]) bi++;
        const y0 = BY[bi],
          t = sat((wy - y0) / (BY[bi + 1] - y0));
        BT[k] = t * 1.3 - 0.3;
        BW[k] = wy - y0;
        B0[k] = BA[bi];
        B1[k] = bi ? BA[bi - 1] : 0;
      }
    }
    const T = growTable(m, oy, h, k1),
      GT = T.v,
      GF = T.fr,
      Y = YS,
      dd = dBot - dTop,
      bev = m.bev;
    if (!cut) touched = true;
    if (kb > khi) khi = kb;
    const sgn = cut ? -1 : 1,
      off = mk + slack,
      off2 = mk + 1e-6,
      safe = bev >= 0 && h > 0,
      off3 = safe ? off2 : Infinity;
    for (let k = ka; k < kb; k++) {
      const y = Y[k],
        p = base + k,
        cur = F[p] * sgn;
      let dh = (dTop + dd * GF[k] - GT[k]) * fix;
      if (lip) dh -= lip * sat(1 - (top - y) / 2.5);
      const yt = y - top;
      if (dh >= cur + off || yt >= cur + off3) continue;
      if (bedOn && dh > -2.5 && dh < 2.5) dh = Math.min(dh - bedA * B0[k] * BT[k], Math.max(dh - bedA * B1[k], BW[k]));
      let d = rmax(dh, yt, bev);
      if (!root) d = rmax(d, bot - y, bev);
      const hh = mk - Math.abs(cur - d);
      if (hh <= 0) {
        if (!(cur < d)) F[p] = d * sgn;
      } else F[p] = ((cur < d ? cur : d) - (hh * hh * 0.25) / mk) * sgn;
    }
  }
  let sk = false,
    skirt = 0;
  if (!(near > reach * 1.6 + 1e-6 && reach > 0)) {
    const tn = noise(x * 0.13, 21.7, z * 0.13),
      rch = reach * (1 + 0.6 * tn);
    const t = sat(1 - near / rch);
    sk = t > 0 || near < 0;
    if (sk) {
      const th = W.talus * (1 + 0.7 * noise(x * 0.2, 4.4, z * 0.2));
      skirt = g - 1.1 + (th + 1.1) * t * t * (1.6 - 0.6 * t) + (t > 0 ? 0.5 * noise(x * 0.5, 2.2, z * 0.5) * t : 0);
    }
  }
  const lim = W.limit ? W.limit(x, z) : -99,
    ceil = W.roof ? Math.min(W.ceil, W.roof(x, z, g)) : W.ceil;
  let zone = -1;
  const rough = W.rough,
    facet = W.facet,
    limOn = lim > -20;
  const chx = (x * 0.8 + z * 0.6) * 2.8,
    chz = (z * 0.8 - x * 0.6) * 2.8,
    chk = facet * fine,
    bias = FACET.bias;
  const n1x = x * 0.22,
    n1z = z * 0.22,
    n2x = x * 0.5,
    n2z = z * 0.5,
    c1x = x * 3.0,
    c1z = z * 3.0,
    c2x = z * 7 + 11,
    c2z = x * 7;
  let kend = k1;
  if (!limOn && h > 0 && ceil === ceil) {
    kend = khi;
    if (sk) {
      const ks = Math.ceil((skirt + 7.2 / 0.8 - oy) / h) + 1;
      if (ks > kend) kend = ks;
    }
    if (!(kend <= k1)) kend = k1;
  }
  for (let k = k0; k < kend; k++) {
    const p = base + k,
      y = oy + k * h;
    let d = F[p];
    if (sk) d = smin(d, (y - skirt) * 0.8, 1.2);
    if (fine && d > -2.2 && d < 2.2) {
      if (zone < 0) zone = 0.45 + 1.1 * sat(0.45 + 1.6 * noise(x * 0.18, 31.1, z * 0.18));
      const a = noise(n1x, y * 0.1, n1z) * 1.3 + noise(n2x, y * 0.3, n2z) * 0.6;
      const k1c = cellAt(C, c1x, y * 1.8, c1z),
        k2c = cellAt(C, c2x, y * 6.5, c2z);
      d += (a * 0.6 - k1c * 0.5 * zone - k2c * 0.2 * zone * fine) * rough;
      if (facet) d += chk * (fetch3(CHIP || (CHIP = makeGrain(613).chip), chx, y * 3.8 + 7, chz) + bias);
    }
    if (limOn) d = -smin(-d, -(lim - Math.max(0, -8 - y) * 0.5), 0.5);
    d = -smin(-d, -(y - ceil), 0.6);
    F[p] = d > 6 ? 6 : d < -6 ? -6 : d;
  }
}

export function near(W, x, z) {
  return W.list.filter((m) => x > m.box[0] && x < m.box[1] && z > m.box[2] && z < m.box[3]);
}

export function coarse(W, c = 1) {
  if (W.coarse) return W.coarse;
  const [x0, x1, z0, z1, y0, y1] = W.bounds;
  const nx = Math.ceil((x1 - x0) / c) + 1,
    nz = Math.ceil((z1 - z0) / c) + 1,
    ny = Math.ceil((y1 - y0) / c) + 1,
    F = new Float32Array(nx * ny * nz);
  const done = new Uint8Array(nx * nz),
    rows = new Array(nz),
    col = [];
  const fillCol = (i, j) => {
    const id = j * nx + i;
    if (done[id]) return;
    done[id] = 1;
    const z = z0 + j * c,
      x = x0 + i * c;
    const row = rows[j] || (rows[j] = W.list.filter((m) => z > m.box[2] && z < m.box[3]));
    col.length = 0;
    for (let q = 0; q < row.length; q++) {
      const m = row[q];
      if (x > m.box[0] && x < m.box[1]) col.push(m);
    }
    column(W, col, x, z, groundAt(x, z), F, id * ny, y0, c, 0, ny, 0);
  };
  const SZ = nx * ny;
  W.coarse = (x, y, z) => {
    const fx = (x - x0) / c,
      fy = (y - y0) / c,
      fz = (z - z0) / c;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1 || fy >= ny - 1) return 6;
    if (fy < 0) return -1;
    const i = fx | 0,
      k = fy | 0,
      j = fz | 0,
      u = fx - i,
      v = fy - k,
      w = fz - j,
      id = j * nx + i,
      b = id * ny + k,
      q = b + SZ;
    if (!(done[id] & done[id + 1] & done[id + nx] & done[id + nx + 1])) {
      fillCol(i, j);
      fillCol(i + 1, j);
      fillCol(i, j + 1);
      fillCol(i + 1, j + 1);
    }
    const a0 = F[b] + (F[b + ny] - F[b]) * u,
      a1 = F[b + 1] + (F[b + 1 + ny] - F[b + 1]) * u,
      b0 = F[q] + (F[q + ny] - F[q]) * u,
      b1 = F[q + 1] + (F[q + 1 + ny] - F[q + 1]) * u;
    const p = a0 + (a1 - a0) * v,
      r = b0 + (b1 - b0) * v;
    return p + (r - p) * w;
  };
  return W.coarse;
}

export function world(list, o = {}) {
  list = [
    ...list.filter((m) => !m.cut && !m.late),
    ...list.filter((m) => m.cut),
    ...list.filter((m) => !m.cut && m.late),
  ];
  const W = {
    list,
    C: cells(),
    reach: o.reach ?? 5,
    talus: o.talus ?? 2.2,
    rough: o.rough ?? 1,
    sea: o.sea ?? 8,
    limit: o.limit || null,
    facet: o.facet ?? FACET.chip,
    ceil: o.ceil ?? (o.sea ?? 8) - 0.8,
  };
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    top = -1e9;
  for (const m of list)
    if (!m.cut) {
      x0 = Math.min(x0, m.box[0]);
      x1 = Math.max(x1, m.box[1]);
      z0 = Math.min(z0, m.box[2]);
      z1 = Math.max(z1, m.box[3]);
      top = Math.max(top, m.top);
    }
  let lo = 1e9;
  for (let x = x0; x <= x1; x += 3) for (let z = z0; z <= z1; z += 3) lo = Math.min(lo, groundAt(x, z));
  W.bounds = [x0 - 2, x1 + 2, z0 - 2, z1 + 2, Math.floor(lo - 3), Math.min(W.sea, Math.ceil(top + 2))];
  W.top = Math.min(top, W.sea - 1);
  return W;
}
