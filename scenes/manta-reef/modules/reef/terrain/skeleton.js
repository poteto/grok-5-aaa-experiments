export const STRIDE = 28;
export const MASS = 0,
  SHELF = 1,
  THICKET = 2,
  SHEET = 3,
  CLAST = 4,
  FISSURE = 5;

export const NOUT = 24,
  NA = 64;

export function makeOutlines(rnd) {
  const O = new Float32Array(NOUT * (NA + 1));
  for (let n = 0; n < NOUT; n++) {
    const v = new Float32Array(NA);
    const lobes = [];
    const nl = 3 + ((rnd() * 4) | 0);
    for (let i = 0; i < nl; i++) lobes.push([rnd() * 6.283, 0.3 + rnd() * 0.55, (rnd() - 0.45) * 0.36]);
    for (let i = 0; i < 7; i++) lobes.push([rnd() * 6.283, 0.12 + rnd() * 0.16, (rnd() - 0.5) * 0.12]);
    const cuts = [];
    const nc = n >= 12 && n < 18 ? 3 + ((rnd() * 3) | 0) : n >= 18 ? 1 : rnd() < 0.4 ? 1 : 0;
    for (let i = 0; i < nc; i++) cuts.push([rnd() * 6.283, 0.7 + rnd() * 0.2]);
    const ph = rnd() * 6;
    for (let a = 0; a < NA; a++) {
      const t = (a / NA) * 6.283185;
      let r = 1;
      for (const [c, w, h] of lobes) {
        let d = Math.abs(t - c) % 6.283185;
        if (d > 3.1416) d -= 6.283185;
        r += h * Math.exp(-(d * d) / (w * w));
      }
      if (n >= 18) r *= 0.95 + 0.12 * Math.cos(t) + 0.05 * Math.cos(5 * t + ph);
      for (const [c, k] of cuts) {
        const cs = Math.cos(t - c);
        if (cs > 0.3) r = Math.min(r, k / cs + 0.04 * Math.sin(t * 7 + c));
      }
      v[a] = Math.min(1.3, Math.max(0.62, r));
    }
    O.set(v, n * (NA + 1));
    O[n * (NA + 1) + NA] = v[0];
  }
  return O;
}

export function addSkeleton(out, kind, x, y, z, ru, rv, yaw, crown, keel, o = {}) {
  const taper = o.taper || 0,
    lean = o.lean || 0,
    ol = o.ol ?? 0;
  const bound = Math.max(ru, rv) * 1.3 * (1 - Math.min(0, taper)) + Math.abs(lean) * ru;
  out.push(
    x,
    y,
    z,
    kind,
    ru,
    rv,
    Math.cos(yaw),
    Math.sin(yaw),
    crown,
    keel,
    o.tu || 0,
    o.tv || 0,
    ol,
    o.dome ?? 0.5,
    taper,
    o.bevel ?? 0.3,
    o.cement || 0,
    o.tag ?? 0.5,
    o.stage || 0,
    bound,
    o.ca || 0,
    o.cb || 0,
    o.cc ?? 9,
    lean,
    o.ol2 ?? (ol + 7) % 12,
    o.relief || 0,
    o.ph ?? (x * 3.1 + z * 1.7) % 6.28,
    o.rough ?? 1,
  );
  return out.length - STRIDE;
}

export function reach(B, o, out) {
  const t =
    (Math.abs(B[o + 10]) * B[o + 4] + Math.abs(B[o + 11]) * B[o + 5]) * 1.25 +
    (B[o + 3] === SHELF ? Math.abs(B[o + 13]) : 0);
  out[0] = B[o + 9] + t;
  out[1] = B[o + 8] + t + B[o + 25] * 1.5;
  return B[o + 19];
}
export const spread = (B, o) =>
  Math.abs(B[o + 23]) * B[o + 4] +
  Math.max(0, -B[o + 14]) * Math.max(B[o + 4], B[o + 5]) +
  0.3 * Math.max(B[o + 4], B[o + 5]);

export const SEC = new Float64Array(14);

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

export function section(B, o, O, x, z, S, lim = Infinity) {
  const dx = x - B[o],
    dz = z - B[o + 2],
    c = B[o + 6],
    s = B[o + 7];
  const u = dx * c + dz * s,
    v = dz * c - dx * s;
  const ru = B[o + 4],
    rv = B[o + 5];
  const a = u / ru,
    b = v / rv;
  const rr = Math.sqrt(a * a + b * b);
  const fa = (angle(b, a) + 6.2831853) * (NA / 6.2831853);
  const ia = fa | 0,
    fr = fa - ia,
    ob = B[o + 12] * (NA + 1) + (ia & 63),
    ob2 = B[o + 24] * (NA + 1) + (ia & 63);
  const ol = O[ob] + (O[ob + 1] - O[ob]) * fr;
  const q = rr / ol;
  const mr = ru < rv ? ru : rv;
  const rs = (rr > 1e-4 ? 0.5 * (Math.sqrt(u * u + v * v) / rr + mr) : mr) * ol;
  if ((q - 1) * rs > lim) return -1;
  const ol2 = O[ob2] + (O[ob2 + 1] - O[ob2]) * fr;
  const kind = B[o + 3],
    H = B[o + 8],
    D = B[o + 9],
    dome = B[o + 13],
    ph = B[o + 26];
  S[0] = B[o + 1] + u * B[o + 10] + v * B[o + 11];
  S[3] = (q - 1) * rs;
  S[4] = rs;
  S[8] = a;
  S[9] = b;
  S[10] = 1 / ol;
  S[11] = 1 / ol2;
  S[7] = B[o + 22] < 8 ? a * B[o + 20] + b * B[o + 21] - B[o + 22] : -9;
  const qc = q < 1 ? q : 1,
    q2 = qc * qc;
  if (kind === SHELF) {
    let t = a * 0.5 + 0.5;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const w = B[o + 14],
      curl = dome * q2 + B[o + 25] * Math.sin(b * 3.1 + ph) * qc,
      edge = 1 - 0.2 * q2 * q2;
    S[1] = curl + H * (1 - 0.45 * t) * edge;
    S[2] = curl - D * (1 - w * t) * edge;
    S[5] = 0.9;
    const g = (D * w) / (ru * 2);
    S[6] = 1 / Math.sqrt(1 + g * g);
    S[12] = Math.min(B[o + 15], (S[1] - S[2]) * 0.45);
    return q;
  }
  if (kind === FISSURE || kind === SHEET) {
    const sh = Math.sqrt(1 - q2);
    S[1] = H * sh;
    S[2] = -D * sh;
    S[5] = 1;
    S[6] = 1;
    S[12] = 0;
    return q;
  }
  let top = H * (1 - dome * (0.45 * q2 + 0.55 * q2 * q2));
  const rel = B[o + 25];
  if (rel > 0)
    top +=
      rel * (Math.sin(u * 2.3 + ph) * Math.sin(v * 2.7 - ph) + 0.5 * Math.sin((u + v) * 4.1 + ph * 2)) * (1 - 0.6 * q2);
  S[1] = top;
  S[2] = -D * (1 - 0.25 * q2);
  const g = (H * dome * 2.2 * qc) / rs;
  S[5] = 1 / Math.sqrt(1 + g * g);
  const g2 = (Math.abs(B[o + 14]) * rs) / D;
  S[6] = 1 / Math.sqrt(1 + g2 * g2);
  S[12] = Math.min(B[o + 15] * mr, (H + D) * 0.4);
  return q;
}

function rmax(a, b, e) {
  const x = a + e,
    y = b + e;
  return x > 0 && y > 0 ? Math.sqrt(x * x + y * y) - e : a > b ? a : b;
}

export function secDist(B, o, S, y) {
  const ly = y - S[0],
    kind = B[o + 3];
  const dt = (ly - S[1]) * S[5];
  let d;
  if (kind === SHELF || kind === FISSURE || kind === SHEET) {
    const db = (S[2] - ly) * S[6];
    d = rmax(S[3], dt > db ? dt : db, S[12]);
  } else {
    let f = -ly / B[o + 9];
    f = f < 0 ? 0 : f > 1.2 ? 1.2 : f;
    const a = S[8] + B[o + 23] * f,
      b = S[9];
    const io = S[10] + (S[11] - S[10]) * (f < 1 ? f : 1);
    const q = Math.sqrt(a * a + b * b) * io;
    let w = 1 - B[o + 14] * f * (0.6 + 0.4 * f);
    if (ly > 0) {
      let u = ly / B[o + 8];
      if (u > 1.2) u = 1.2;
      w -= (0.08 + 0.3 * B[o + 13]) * u * u;
    }
    const dh = (q - w) * S[4] * S[6];
    const db = S[2] - ly;
    d = rmax(dh, dt > db ? dt : db, S[12]);
  }
  if (S[7] > -8) {
    const k = Math.min(B[o + 4], B[o + 5]);
    const dc = (S[7] + (ly / (B[o + 8] + 0.3)) * 0.4) * k * 0.8;
    if (dc > d) d = dc;
  }
  return d;
}

export function skeletonDist(B, o, O, x, y, z) {
  section(B, o, O, x, z, SEC);
  return secDist(B, o, SEC, y);
}

export function fuse(a, b, k) {
  const m = a < b ? a : b;
  if (k <= 0) return m;
  const g = a > b ? a - b : b - a;
  if (g >= k) return m;
  const t = 1 - g / k;
  return m - k * 0.28 * t * (0.4 + 0.6 * t);
}

export function stampMass(B, o, O, F, T, K, S, NY, gi, gj, gk, h, oy, i0, i1, j0, j1, pd, lim0, tag, kw) {
  const cx = B[o],
    cy = B[o + 1],
    cz = B[o + 2],
    ru = B[o + 4],
    rv = B[o + 5],
    c = B[o + 6],
    s = B[o + 7];
  const H = B[o + 8],
    D = B[o + 9],
    tu = B[o + 10],
    tv = B[o + 11],
    dome = B[o + 13],
    taper = B[o + 14],
    cem = B[o + 16];
  const ca = B[o + 20],
    cb = B[o + 21],
    cc = B[o + 22],
    lean = B[o + 23],
    rel = B[o + 25],
    ph = B[o + 26];
  const ob0 = B[o + 12] * (NA + 1),
    ob20 = B[o + 24] * (NA + 1);
  const mr = ru < rv ? ru : rv,
    bv = Math.min(B[o + 15] * mr, (H + D) * 0.4),
    kc = Math.min(ru, rv);
  const sh = 0.08 + 0.3 * dome,
    atap = Math.abs(taper),
    wf = taper < 0 ? 1 - taper * 1.296 : 1,
    lean2 = lean * 1.2,
    hc = H + 0.3;
  const iu = 1 / (ru * 1.3 + lim0 * 2.01),
    iv = 1 / (rv * 1.3 + lim0 * 2.01);
  const w0 = 1 - taper * 0 * (0.6 + 0.4 * 0);
  for (let j = j0; j <= j1; j++) {
    const z = (gj + j) * h,
      dz = z - cz,
      dzs = dz * s,
      dzc = dz * c;
    for (let i = i0; i <= i1; i++) {
      const x = (gi + i) * h,
        dx = x - cx;
      const u = dx * c + dzs,
        v = dzc - dx * s;
      const eu = u * iu,
        ev = v * iv;
      if (eu * eu + ev * ev > 1) continue;
      const a = u / ru,
        b = v / rv,
        b2 = b * b;
      const rr = Math.sqrt(a * a + b2);
      const fa = (angle(b, a) + 6.2831853) * (NA / 6.2831853);
      const ia = fa | 0,
        fr = fa - ia,
        ob = ob0 + (ia & 63);
      const ol = O[ob] + (O[ob + 1] - O[ob]) * fr;
      const q = rr / ol;
      const rs = (rr > 1e-4 ? 0.5 * (Math.sqrt(u * u + v * v) / rr + mr) : mr) * ol;
      if ((q - 1) * rs > lim0) continue;
      const ob2 = ob20 + (ia & 63);
      const ol2 = O[ob2] + (O[ob2 + 1] - O[ob2]) * fr;
      const io0 = 1 / ol,
        io1 = 1 / ol2;
      const g2 = (atap * rs) / D,
        fk = 1 / Math.sqrt(1 + g2 * g2);
      const a2 = a + lean2,
        lo = a < a2 ? a : a2,
        hi = a < a2 ? a2 : a,
        am = lo > 0 ? lo : hi < 0 ? hi : 0;
      const fl = (Math.sqrt(am * am + b2) * (io0 < io1 ? io0 : io1) - wf) * rs * fk - 1e-6;
      if (fl > pd) continue;
      const deep = fl - cem > -0.6 ? fl - cem : -0.6;
      const qc = q < 1 ? q : 1,
        q2 = qc * qc;
      const y = cy + u * tu + v * tv,
        bot = -D * (1 - 0.25 * q2);
      const base = (j * S + i) * NY;
      let top = H * (1 - dome * (0.45 * q2 + 0.55 * q2 * q2));
      let y0 = Math.max(0, Math.ceil((y + bot - pd - oy) / h));
      const na = Math.floor((y + bot - pd - 1e-6) / h) - gk;
      if (na > y0) y0 = na;
      if (rel > 0) {
        const yb = Math.min(NY - 1, Math.floor((y + (top + rel * 1.5 * (1 - 0.6 * q2) + 1e-6) + pd + 0.2 - oy) / h));
        while (y0 <= yb && F[base + y0] < deep) y0++;
        if (y0 > yb) continue;
        top +=
          rel *
          (Math.sin(u * 2.3 + ph) * Math.sin(v * 2.7 - ph) + 0.5 * Math.sin((u + v) * 4.1 + ph * 2)) *
          (1 - 0.6 * q2);
      }
      const g = (H * dome * 2.2 * qc) / rs,
        ft = 1 / Math.sqrt(1 + g * g);
      let y1 = Math.min(NY - 1, Math.floor((y + top + pd + 0.2 - oy) / h));
      const nb = Math.ceil((y + top + pd / ft + 1e-6) / h) - gk;
      if (nb < y1) y1 = nb;
      while (y0 <= y1 && F[base + y0] < deep) y0++;
      if (y0 > y1) continue;
      const cut = cc < 8 ? a * ca + b * cb - cc : -9,
        di = io1 - io0;
      const qa = a + lean * 0,
        q0 = Math.sqrt(qa * qa + b2) * (io0 + di * 0);
      for (let n = y0; n <= y1; n++) {
        const idx = base + n,
          d = F[idx];
        if (d < deep) continue;
        const lim = d + cem < pd ? d + cem : pd;
        const ly = (gk + n) * h - y,
          dt = (ly - top) * ft,
          db = bot - ly,
          dv = dt > db ? dt : db;
        if (dv > lim) continue;
        let dh;
        if (ly >= 0) {
          let w = w0;
          if (ly > 0) {
            let uu = ly / H;
            if (uu > 1.2) uu = 1.2;
            w -= sh * uu * uu;
          }
          dh = (q0 - w) * rs * fk;
        } else {
          let f = -ly / D;
          f = f < 0 ? 0 : f > 1.2 ? 1.2 : f;
          const aa = a + lean * f;
          const qq = Math.sqrt(aa * aa + b2) * (io0 + di * (f < 1 ? f : 1));
          const w = 1 - taper * f * (0.6 + 0.4 * f);
          dh = (qq - w) * rs * fk;
        }
        if (dh > lim) continue;
        const px = dh + bv,
          py = dv + bv;
        let e = px > 0 && py > 0 ? Math.sqrt(px * px + py * py) - bv : dh > dv ? dh : dv;
        if (cut > -8) {
          const dc = (cut + (ly / hc) * 0.4) * kc * 0.8;
          if (dc > e) e = dc;
        }
        if (e > pd || e > d + cem) continue;
        if (e < d) {
          T[idx] = tag;
          K[idx] = kw;
        }
        F[idx] = fuse(d, e, cem);
      }
    }
  }
}

export function bedMass(B, o, O, F, Y0, HI, only, GX0, GZ0, st, nx, VN, vmax, i0, i1, j0, j1, pad, lim0) {
  const cx = B[o],
    cy = B[o + 1],
    cz = B[o + 2],
    ru = B[o + 4],
    rv = B[o + 5],
    c = B[o + 6],
    s = B[o + 7];
  const H = B[o + 8],
    D = B[o + 9],
    tu = B[o + 10],
    tv = B[o + 11],
    dome = B[o + 13],
    taper = B[o + 14],
    cem = B[o + 16];
  const ca = B[o + 20],
    cb = B[o + 21],
    cc = B[o + 22],
    lean = B[o + 23],
    rel = B[o + 25],
    ph = B[o + 26];
  const ob0 = B[o + 12] * (NA + 1),
    ob20 = B[o + 24] * (NA + 1);
  const mr = ru < rv ? ru : rv,
    bv = Math.min(B[o + 15] * mr, (H + D) * 0.4),
    kc = Math.min(ru, rv);
  const sh = 0.08 + 0.3 * dome,
    atap = Math.abs(taper),
    wf = taper < 0 ? 1 - taper * 1.296 : 1,
    lean2 = lean * 1.2,
    hc = H + 0.3;
  const iu = 1 / (ru * (1.3 + lim0 / ru)),
    iv = 1 / (rv * (1.3 + lim0 / rv));
  const w0 = 1 - taper * 0 * (0.6 + 0.4 * 0);
  for (let j = j0; j <= j1; j++) {
    const z = GZ0 + j * st,
      dz = z - cz,
      dzs = dz * s,
      dzc = dz * c;
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (only !== null && !only[k]) continue;
      const dx = GX0 + i * st - cx;
      const u = dx * c + dzs,
        v = dzc - dx * s;
      const eu = u * iu,
        ev = v * iv;
      if (eu * eu + ev * ev > 1.2) continue;
      const a = u / ru,
        b = v / rv,
        b2 = b * b;
      const rr = Math.sqrt(a * a + b2);
      const fa = (angle(b, a) + 6.2831853) * (NA / 6.2831853);
      const ia = fa | 0,
        fr = fa - ia,
        ob = ob0 + (ia & 63);
      const ol = O[ob] + (O[ob + 1] - O[ob]) * fr;
      const q = rr / ol;
      const rs = (rr > 1e-4 ? 0.5 * (Math.sqrt(u * u + v * v) / rr + mr) : mr) * ol;
      if ((q - 1) * rs > lim0) continue;
      const ob2 = ob20 + (ia & 63);
      const ol2 = O[ob2] + (O[ob2 + 1] - O[ob2]) * fr;
      const io0 = 1 / ol,
        io1 = 1 / ol2;
      const g2 = (atap * rs) / D,
        fk = 1 / Math.sqrt(1 + g2 * g2);
      const a2 = a + lean2,
        lo = a < a2 ? a : a2,
        hi = a < a2 ? a2 : a,
        am = lo > 0 ? lo : hi < 0 ? hi : 0;
      const fl = (Math.sqrt(am * am + b2) * (io0 < io1 ? io0 : io1) - wf) * rs * fk - 1e-6;
      const deep = fl - cem > -1 ? fl - cem : -1;
      const qc = q < 1 ? q : 1,
        q2 = qc * qc;
      const y = cy + u * tu + v * tv,
        bot = -D * (1 - 0.25 * q2);
      const base = Y0[k],
        at = k * VN;
      let top = H * (1 - dome * (0.45 * q2 + 0.55 * q2 * q2));
      let n = Math.max(0, Math.ceil((y + bot - pad - base) / st));
      if (rel > 0) {
        const reach = rel * 1.5 * (1 - 0.6 * q2) + 1e-6;
        const yb = Math.min(VN - 1, Math.floor((y + (top + reach) + pad - base) / st));
        while (n <= yb && F[at + n] < deep) n++;
        if (n > yb && yb <= HI[k]) continue;
        top +=
          rel *
          (Math.sin(u * 2.3 + ph) * Math.sin(v * 2.7 - ph) + 0.5 * Math.sin((u + v) * 4.1 + ph * 2)) *
          (1 - 0.6 * q2);
      }
      const y1 = Math.min(VN - 1, Math.floor((y + top + pad - base) / st));
      if (y1 > HI[k]) HI[k] = y1;
      while (n <= y1 && F[at + n] < deep) n++;
      if (n > y1) continue;
      const g = (H * dome * 2.2 * qc) / rs,
        ft = 1 / Math.sqrt(1 + g * g);
      const cut = cc < 8 ? a * ca + b * cb - cc : -9,
        di = io1 - io0;
      const qa = a + lean * 0,
        q0 = Math.sqrt(qa * qa + b2) * (io0 + di * 0);
      for (; n <= y1; n++) {
        const idx = at + n,
          d = F[idx];
        if (d < deep) continue;
        const lim = d + cem,
          ly = base + n * st - y,
          dt = (ly - top) * ft,
          db = bot - ly,
          dv = dt > db ? dt : db;
        if (dv >= lim) continue;
        let dh;
        if (ly >= 0) {
          let w = w0;
          if (ly > 0) {
            let uu = ly / H;
            if (uu > 1.2) uu = 1.2;
            w -= sh * uu * uu;
          }
          dh = (q0 - w) * rs * fk;
        } else {
          let f = -ly / D;
          f = f < 0 ? 0 : f > 1.2 ? 1.2 : f;
          const aa = a + lean * f;
          const qq = Math.sqrt(aa * aa + b2) * (io0 + di * (f < 1 ? f : 1));
          const w = 1 - taper * f * (0.6 + 0.4 * f);
          dh = (qq - w) * rs * fk;
        }
        if (dh >= lim) continue;
        const px = dh + bv,
          py = dv + bv;
        let e = px > 0 && py > 0 ? Math.sqrt(px * px + py * py) - bv : dh > dv ? dh : dv;
        if (cut > -8) {
          const dc = (cut + (ly / hc) * 0.4) * kc * 0.8;
          if (dc > e) e = dc;
        }
        if (e < lim) F[idx] = Math.max(-vmax, fuse(d, e, cem));
      }
    }
  }
}
