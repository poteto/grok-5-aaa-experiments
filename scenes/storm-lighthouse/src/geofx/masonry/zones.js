const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
export function h3(x, y, z) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vn(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(h3(i, j, k), h3(i + 1, j, k), u),
    b = mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u),
    c = mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u),
    d = mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}

export const SITE = {
  c: [16, -14],
  base: 18,
  wind: [0.94, 0.34],
  open: [],
  house: [37, -17, 7, 3.5, 16.6],
  deck: 6.5,
  wins: [],
};

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);

function onTower(S, x, y, z) {
  return y > S.base - 0.5 && Math.hypot(x - S.c[0], z - S.c[1]) < 13;
}

export function exposure(S, x, y, z, nx = 0, nz = 0) {
  const brk = vn(x / 5.5 + 3.1, y / 4 + 1.3, z / 5.5 - 2.2);
  let e;
  if (onTower(S, x, y, z)) {
    const dx = x - S.c[0],
      dz = z - S.c[1],
      r = Math.hypot(dx, dz) || 1,
      a = Math.atan2(dz, dx);
    const foot = 1 - ss(S.base + 1, S.base + 5.5, y + (brk - 0.5) * 4);
    const weather = ss(0.3, 0.85, -(dx * S.wind[0] + dz * S.wind[1]) / r);
    let near = 0;
    for (const o of S.open) {
      const ax = Math.max(0, Math.abs(wrap(a - o[0])) * r - o[3]);
      const ay = y < o[1] ? (o[1] - y) * 0.55 : y > o[2] ? (y - o[2]) * 2 : 0;
      const k = 1 - ss(0, 2.0, Math.hypot(ax, ay));
      if (k > near) near = k;
    }
    const k = 0.45 + 1.1 * brk;
    e = Math.max(foot * 0.85 * k, near * (0.5 + 0.7 * brk), weather * 0.58 * k) + 0.08 * weather * Math.max(foot, near);
    return ss(0.55, 0.88, e);
  }
  const H = S.house;
  if (H && Math.abs(x - H[0]) < H[2] + 1.5 && Math.abs(z - H[1]) < H[3] + 1.5 && y > H[4] - 1) {
    const foot = 1 - ss(H[4] + 0.5, H[4] + 2.2, y + (brk - 0.5) * 1.5);
    const weather = ss(0.1, 0.7, -(nx * S.wind[0] + nz * S.wind[1]));
    let near = 0;
    for (const o of S.wins) {
      const d = Math.hypot(x - o[0], y < o[1] ? (y - o[1]) * 0.6 : y - o[1], z - o[2]);
      near = Math.max(near, 1 - ss(0.7, 2.2, d));
    }
    const cx = H[2] - Math.abs(x - H[0]),
      cz = H[3] - Math.abs(z - H[1]);
    const corner = 1 - ss(0.6, 2.2, Math.hypot(cx, cz));
    e = Math.max(foot * 0.85, near * 0.8, weather * 0.7, corner * 0.7);
    return ss(0.48, 0.82, e * (0.45 + 1.1 * brk));
  }
  const low = 1 - ss(S.deck - 4, S.deck, y + (brk - 0.5) * 3);
  const weather = ss(0.1, 0.8, -(nx * S.wind[0] + nz * S.wind[1]));
  const patch = ss(0.55, 0.72, vn(x / 8 - 7, y / 5 + 3, z / 8 + 5));
  e = Math.max(low * 0.8, weather * 0.68, patch * 0.85);
  return ss(0.52, 0.85, e * (0.45 + 1.1 * brk));
}

function stretch(S, x, y, z, tower, out) {
  const L = tower ? 2.1 : 1.5;
  const edge = (i) => (i + (h3(i, 71, tower ? 1 : 2) - 0.5) * 0.6) * L;
  let i = Math.floor(y / L);
  if (y < edge(i)) i--;
  else if (y >= edge(i + 1)) i++;
  const y0 = edge(i),
    y1 = edge(i + 1),
    cy = (y0 + y1) / 2;
  const len = (tower ? 4.2 : 3.4) * (0.75 + 0.6 * h3(i, 72, 3)),
    sh = h3(i, 73, 4) * 10;
  out.y0 = y0;
  out.y1 = y1;
  out.cy = cy;
  out.i = i;
  if (tower) {
    const dx = x - S.c[0],
      dz = z - S.c[1],
      r = Math.hypot(dx, dz) || 1,
      n = Math.max(4, Math.round((TAU * 8) / len));
    const s = (Math.atan2(dz, dx) / TAU + 0.5) * n + sh,
      k = Math.floor(s),
      a = ((k + 0.5 - sh) / n - 0.5) * TAU;
    out.k = ((k % n) + n) % n;
    out.m = 0;
    out.cx = S.c[0] + Math.cos(a) * r;
    out.cz = S.c[1] + Math.sin(a) * r;
  } else {
    const u = x * 0.8 + z * 0.6,
      w = -x * 0.6 + z * 0.8,
      k = Math.floor(u / len + sh),
      m = Math.floor(w / len + sh * 1.7);
    const cu = (k + 0.5 - sh) * len,
      cw = (m + 0.5 - sh * 1.7) * len;
    out.k = k;
    out.m = m;
    out.cx = cu * 0.8 - cw * 0.6;
    out.cz = cu * 0.6 + cw * 0.8;
  }
  return out;
}

const tmp = {};
function character(S, P, tower, nx, nz) {
  const salt = tower ? 101 : 202,
    j = P.i * 5 + P.k * 3 + P.m * 7,
    cellA = h3(Math.floor(P.i / 3), Math.floor(P.k / 3), P.m + salt);
  const a = (cellA + j * 0.618034 + (h3(P.i, P.k, P.m + salt) - 0.5) * 0.12 + 1000) % 1,
    b = h3(P.i + 977, P.k, P.m + 303);
  const c = (cellA * 7.31 + j * 0.754878 + 1000) % 1;
  const e = exposure(S, P.cx, P.cy, P.cz, nx, nz);
  const pUp = 0.1 + 0.3 * e,
    pDn = 0.08 + 0.25 * e;
  P.e = e;
  P.stand = a < pUp ? 0.6 + 0.4 * b : a > 1 - pDn ? -(0.6 + 0.4 * b) : 0;
  P.tone = (c - 0.5) * 2;
  P.lift = ((P.i * 0.618034 + h3(P.i, 91, salt) * 0.35 + 1000) % 1) * 2 - 1;
  P.b = b;
  return P;
}

export function groupOf(cx, cy, cz, seed, S = SITE, hgt = 0.7, nx = 0, nz = 0) {
  S = S || SITE;
  cx = Math.round(cx * 64) / 64 + 0.003;
  cy = Math.round(cy * 64) / 64 + 0.003;
  cz = Math.round(cz * 64) / 64 + 0.003;
  const tower = onTower(S, cx, cy, cz);
  const qx = Math.round(cx * 3),
    qy = Math.round(cy * 3),
    qz = Math.round(cz * 3);
  const r = h3(qx, qy, qz + seed * 7),
    r2 = h3(qx + 11, qy, qz + seed * 13),
    r3 = h3(qx, qy + 29, qz + seed * 3);
  const P = character(S, stretch(S, cx, cy, cz, tower, tmp), tower, nx, nz);
  const stand = P.stand,
    ptone = P.tone,
    lift = P.lift,
    pe = P.e;
  const zone = clamp(Math.max(exposure(S, cx, cy, cz, nx, nz), pe * 0.6));
  let proud = 0;
  const share = 0.38 + 0.4 * zone;
  if (stand > 0) proud = r < share ? stand * (0.7 + 0.3 * r2) : 0;
  else if (stand < 0) proud = r < share ? stand * (0.7 + 0.3 * r2) : 0;
  else if (r < 0.02 + 0.13 * zone) proud = 0.5 + 0.5 * r2;
  else if (r > 0.98 - 0.11 * zone) proud = -(0.5 + 0.5 * r2);
  return { zone, lift, stand, proud, tone: clamp(lift * 0.45 + ptone * 0.65 + (r3 - 0.5) * 0.3, -1, 1) };
}
