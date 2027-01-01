const GW = 14,
  SACK = 22,
  LABEL = 34;

const RINGS = [
  [-3.58, -4.05, 0.32, 23],
  [-2.61, -6.51, 0.32, 245],
];

const dec = (w) => {
  let x = Math.max(-1, ((w << 16) >> 16) / 32767),
    y = Math.max(-1, (w >> 16) / 32767);
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const enc = (x, y, z) => {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  x /= l;
  y /= l;
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  return ((Math.round(x * 32767) & 0xffff) | ((Math.round(y * 32767) & 0xffff) << 16)) >>> 0;
};
const irr = (w) => {
  const s = 2 ** ((w >>> 27) - 24);
  return [(w & 511) * s, ((w >> 9) & 511) * s, ((w >> 18) & 511) * s];
};
function rgb9e5(r, g, b) {
  const M = 65408;
  r = Math.min(M, Math.max(0, r));
  g = Math.min(M, Math.max(0, g));
  b = Math.min(M, Math.max(0, b));
  const m = Math.max(r, g, b);
  if (m < 1e-8) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16,
    d = 2 ** (e - 24);
  if (Math.floor(m / d + 0.5) === 512) {
    d *= 2;
    e++;
  }
  return (Math.floor(r / d + 0.5) | (Math.floor(g / d + 0.5) << 9) | (Math.floor(b / d + 0.5) << 18) | (e << 27)) >>> 0;
}
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function ring(U, F, side, [cx, cz, R, seed]) {
  const L = [];
  for (let o = 0, n = U.length; o < n; o += GW) {
    if (Math.abs(F[o] - cx) > R || Math.abs(F[o + 2] - cz) > R || F[o + 1] > 0.7 || ((U[o + 8] >> 16) & 255) !== seed)
      continue;
    const m = U[o + 6] >>> 24;
    if (m === SACK || m === LABEL) L.push(o);
  }
  let lo = 9,
    hi = -9,
    dark = 0,
    mx = 0,
    mz = 0;
  for (const o of L)
    if (U[o + 6] >>> 24 === SACK && (U[o + 8] & 255) <= 12 && F[o + 1] > 0.2) {
      lo = Math.min(lo, F[o + 1]);
      hi = Math.max(hi, F[o + 1]);
      mx += F[o];
      mz += F[o + 2];
      dark++;
    }
  if (dark < 60) return 0;
  mx /= dark;
  mz /= dark;
  const NB = 24,
    bin = (o) => Math.floor((Math.atan2(F[o + 2] - mz, F[o] - mx) / (2 * Math.PI) + 1) * NB) % NB;
  const B = Array.from({ length: NB }, () => ({
    n: 0,
    l: [0, 0, 0],
    v: [0, 0, 0, 0],
    ao: 0,
    dw: 0,
    src: -1,
    best: -1,
  }));
  for (const o of L) {
    const y = F[o + 1];
    if (y < lo - 0.16 || y > lo + 0.01 || (U[o + 8] & 255) < 100) continue;
    const n = dec(U[o + 3]),
      dx = F[o] - mx,
      dz = F[o + 2] - mz,
      r = Math.hypot(dx, dz) || 1;
    if ((n[0] * dx + n[2] * dz) / r < 0.6) continue;
    const b = B[bin(o)],
      l = irr(U[o + 10]);
    b.n++;
    for (let c = 0; c < 3; c++) b.l[c] += l[c];
    for (let c = 0; c < 4; c++) b.v[c] += (U[o + 12] >>> (c * 8)) & 255;
    b.ao += U[o + 8] & 255;
    b.dw += U[o + 8] >>> 24;
    if (y > b.best) {
      b.best = y;
      b.src = o;
    }
  }
  const S = B.map((_, i) => {
    const s = { n: 0, l: [0, 0, 0], v: [0, 0, 0, 0], ao: 0, dw: 0, src: -1 };
    for (let w = 2; w <= NB / 2 && !s.n; w += 3)
      for (let j = -w; j <= w; j++) {
        const b = B[(i + j + NB) % NB];
        if (!b.n) continue;
        s.n += b.n;
        for (let c = 0; c < 3; c++) s.l[c] += b.l[c];
        for (let c = 0; c < 4; c++) s.v[c] += b.v[c];
        s.ao += b.ao;
        s.dw += b.dw;
      }
    for (let j = 0; j <= NB / 2 && s.src < 0; j++)
      s.src = B[(i + j) % NB].src >= 0 ? B[(i + j) % NB].src : B[(i - j + NB) % NB].src;
    return s;
  });
  let fixed = 0;
  for (const o of L) {
    const y = F[o + 1];
    if (U[o + 6] >>> 24 !== SACK || y < lo - 0.03 || (U[o + 8] & 255) > 110) continue;
    const s = S[bin(o)];
    if (!s.n) continue;
    const dx = F[o] - mx,
      dz = F[o + 2] - mz,
      r = Math.hypot(dx, dz) || 1,
      t = ss(lo, hi, y);
    const up = -0.15 + 1.1 * ss(0.55, 1, t),
      k = 0.75 + 0.3 * t;
    const nl = Math.hypot(1, up);
    U[o + 3] = enc(dx / r / nl, up / nl, dz / r / nl);
    U[o + 10] = rgb9e5((s.l[0] / s.n) * k, (s.l[1] / s.n) * k, (s.l[2] / s.n) * k);
    U[o + 8] =
      ((U[o + 8] & 0x00ffff00) | Math.round((s.ao / s.n) * (0.85 + 0.15 * t)) | (Math.round(s.dw / s.n) << 24)) >>> 0;
    U[o + 11] = U[s.src + 11];
    let v = 0;
    for (let c = 0; c < 4; c++) v |= Math.round(s.v[c] / s.n) << (c * 8);
    U[o + 12] = v >>> 0;
    if (side) {
      const a = (o / GW) * 8,
        b = (s.src / GW) * 8;
      side.copyWithin(a, b, b + 8);
    }
    fixed++;
  }
  return fixed;
}

export function mend(D) {
  if (!D || !D.U || D.mended) return D;
  const U = D.U.slice(),
    F = new Float32Array(U.buffer, U.byteOffset, U.length);
  const sd = D.H && D.H.side,
    tail = sd && D.tail ? D.tail.slice() : D.tail;
  const side = sd && tail ? tail.subarray(sd.at, sd.at + sd.n * 8) : null;
  let n = 0;
  for (const c of RINGS) n += ring(U, F, side, c);
  return n ? { ...D, U, F, tail, mended: n } : D;
}
