import { hashU, clamp, sstep, mix, noise3 } from './util.js';

export const H1 = (a, b, c) =>
  (hashU(Math.imul(a, 0x8da6b343) ^ Math.imul(b, 0xd8163841) ^ Math.imul(c, 0xcb1ab31f)) & 0xffff) / 65535;
const CUM = new Float32Array(1025);
{
  let s = 0;
  for (let i = 0; i < 1024; i++) {
    const u = H1(i, 7, 3),
      v = H1(i, 9, 1);
    const g = Math.sqrt(-2 * Math.log(u + 1e-4)) * Math.cos(6.2832 * v);
    CUM[i] = s;
    s += Math.exp(clamp(g, -1.5, 1.5) * 0.55);
  }
  CUM[1024] = s;
  for (let i = 0; i <= 1024; i++) CUM[i] *= 1024 / s;
}
const LUT = new Uint16Array(4096);
{
  let i = 0;
  for (let k = 0; k < 4096; k++) {
    const x = k / 4;
    while (CUM[i + 1] < x) i++;
    LUT[k] = i;
  }
}
let li_ = 0,
  lf_ = 0,
  lw_ = 1;
function layer(s) {
  const per = Math.floor(s / 1024),
    x = s - per * 1024;
  let i = LUT[Math.min(4095, (x * 4) | 0)];
  while (i < 1023 && CUM[i + 1] <= x) i++;
  li_ = i + per * 1024;
  lw_ = CUM[i + 1] - CUM[i];
  lf_ = (x - CUM[i]) / lw_;
}
export function layerAt(s) {
  layer(s);
  return [li_, lf_, lw_];
}

export const O_ = { crack: 0, id: 0, edge: 0, lith: 0 };

function cellV(ia, ib, key, li, grp, seed, fa, fb, lf, plate) {
  const h = hashU(
    Math.imul(ia, 73856093) ^ Math.imul(key, 19349663) ^ Math.imul(ib, 83492791) ^ Math.imul(seed, 2654435761),
  );
  const r0 = (h & 255) / 255,
    r1 = ((h >>> 8) & 255) / 255 - 0.5,
    r2 = ((h >>> 16) & 255) / 255 - 0.5,
    r3 = (h >>> 24) / 255 - 0.5;
  return (
    (r0 - 0.5) * 1.0 +
    (H1(li, seed, 77) - 0.5) * (0.4 + 0.6 * plate) +
    (H1(grp, seed, 78) - 0.5) * 0.8 +
    (r1 * (fa - 0.5) + r2 * (fb - 0.5)) * 1.3 +
    (r3 * 0.9 + 0.45 * plate) * (lf - 0.5)
  );
}
let c_v = 0,
  c_h = 0,
  c_ea = 0,
  c_eb = 0,
  c_es = 0,
  c_li = 0,
  c_da = 0,
  c_db = 0,
  c_ds = 0,
  c_merge = false;
function evalCell(a, s, b, seed, elong, plate) {
  layer(s + (seed & 255) * 3.37);
  const li = li_,
    lf = lf_,
    lw = lw_;
  const grp = Math.floor(li / 3),
    merge = H1(grp, seed, 5) < 0.35;
  const key = merge ? grp + 50000 : li;
  const len = elong * (0.65 + 0.7 * (merge ? 1 : lw)) * (merge ? 1.7 : 1);
  const sk = (H1(key, seed, 11) - 0.5) * 0.7,
    sk2 = (H1(key, seed, 12) - 0.5) * 0.7;
  layer(a / len + (sk * s) / len + H1(key, seed, 1) * 400);
  const ia = li_,
    fa = lf_,
    wa = lw_ * len;
  layer(b / len + (sk2 * s) / len + H1(ia, key, seed) * 400);
  const ib = li_,
    fb = lf_,
    wb = lw_ * len;
  c_h = hashU(
    Math.imul(ia, 73856093) ^ Math.imul(key, 19349663) ^ Math.imul(ib, 83492791) ^ Math.imul(seed, 2654435761),
  );
  c_v = cellV(ia, ib, key, li, grp, seed, fa, fb, lf, plate);
  c_da = (fa < 0.5 ? -fa : 1 - fa) * wa;
  c_db = (fb < 0.5 ? -fb : 1 - fb) * wb;
  c_ds = (lf < 0.5 ? -lf : 1 - lf) * lw;
  c_li = li;
  c_merge = merge;
  return c_v;
}

export function blocks3(a, s, b, seed, elong, soft, plate) {
  let v = evalCell(a, s, b, seed, elong, plate);
  const h = c_h,
    li = c_li,
    da = c_da,
    db = c_db,
    ds = c_ds,
    merge = c_merge;
  const ea = Math.abs(da),
    eb = Math.abs(db),
    es = Math.abs(ds);
  let e = ea,
    ax = 0,
    dd = da;
  if (eb < e) {
    e = eb;
    ax = 1;
    dd = db;
  }
  if (es < e) {
    e = es;
    ax = 2;
    dd = ds;
  }
  const open = ((h >>> 5) & 7) < 2;
  let crack = open ? 1 - sstep(0, soft * 1.5 + 0.08, Math.min(ea, eb)) : 0;
  if (!merge && H1(li, seed, 3) < 0.3) crack = Math.max(crack, 1 - sstep(0, soft * 1.5 + 0.06, es));
  if (e < soft) {
    const st = dd + (dd < 0 ? -1e-3 : 1e-3) - dd * 0;
    const o2 = st * 2 + (dd < 0 ? -soft : soft) * 0.5;
    const v2 =
      ax === 0
        ? evalCell(a + o2, s, b, seed, elong, plate)
        : ax === 1
          ? evalCell(a, s, b + o2, seed, elong, plate)
          : evalCell(a, s + o2, b, seed, elong, plate);
    v = mix(v, v2, 0.5 * (1 - e / soft));
  }
  v -= (1 - sstep(0, 0.18 + soft, e)) * 0.18;
  O_.edge = e;
  O_.id = (h & 255) / 255;
  O_.lith = H1(Math.floor(li / 5), seed, 91);
  O_.crack = crack;
  return v;
}

function vn(x, y, z) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z),
    fx = x - ix,
    fy = y - iy,
    fz = z - iz;
  const a = H1(ix, iy, iz),
    b = H1(ix + 1, iy, iz),
    c = H1(ix, iy + 1, iz),
    d = H1(ix + 1, iy + 1, iz),
    e = H1(ix, iy, iz + 1),
    f = H1(ix + 1, iy, iz + 1),
    g = H1(ix, iy + 1, iz + 1),
    h = H1(ix + 1, iy + 1, iz + 1);
  const l0 = a + (b - a) * fx,
    l1 = c + (d - c) * fx,
    l2 = e + (f - e) * fx,
    l3 = g + (h - g) * fx,
    m0 = l0 + (l1 - l0) * fy,
    m1 = l2 + (l3 - l2) * fy;
  return m0 + (m1 - m0) * fz - 0.5;
}
export const REL = { crack: 0, id: 0, cav: 0, fresh: 0, lith: 0 };

export function relief3(G, geo, x, y, z, S0, e, seed, dmg, amp = 1, maxOct = 5) {
  const wq = 1 / (S0 * 7);
  const wa = noise3(x * wq + seed * 0.37, y * wq, z * wq) * S0 * 0.6;
  const wq2 = wq * 4,
    wb = noise3(x * wq2, y * wq2 + seed * 0.11, z * wq2) * S0 * 0.15;
  const a = G[0] * x + G[1] * y + G[2] * z + wb,
    s = G[3] * x + G[4] * y + G[5] * z + wa + wb,
    b = G[6] * x + G[7] * y + G[8] * z - wb;
  let S = S0,
    d = 0,
    crack = 0,
    cav = 0,
    id = 0.5,
    fr = 0.5,
    lith = 0;
  for (let o = 0; o < maxOct; o++) {
    const res = S / e;
    if (res < 2) break;
    const fadeO = sstep(2, 4.5, res);
    const k = 1 / S;
    const gate = o === 0 ? 0.65 + 0.55 * dmg : 0.35 + 1.0 * dmg;
    const v = blocks3(
      a * k + o * 17.3,
      s * k + o * 3.1,
      b * k + o * 5.1,
      seed + o * 31,
      geo.aspect,
      Math.min(0.35, 0.6 / res),
      geo.plate,
    );
    const A = S * 0.34 * amp * gate * fadeO * geo.amp;
    const cr = O_.crack * sstep(6, 14, res);
    d += (v - cr * 0.6) * A;
    cav += (clamp(v, -1, 1) * 0.35 - O_.crack * 0.6) * (o === 0 ? 0.8 : 0.6) * Math.min(1, gate);
    crack = Math.max(crack, O_.crack * (o < 2 ? 1 : 0.5));
    if (o === 0) {
      id = O_.id;
      fr = clamp(0.5 - v * 0.6);
      lith = O_.lith;
    } else if (o === 1) {
      id = mix(id, O_.id, 0.4);
      fr = mix(fr, clamp(0.5 - v * 0.6), 0.4);
    }
    S *= 0.5;
  }
  if (maxOct > 1) {
    let F = S0 * 0.8,
      A = S0 * 0.07 * amp;
    for (let o = 0; o < 5 && F > e * 1.8; o++) {
      const k = 1 / F;
      d += vn(a * k * 0.6 + o * 9.1, s * k * 1.6, b * k * 0.6) * A * (0.6 + 0.8 * dmg);
      F *= 0.5;
      A *= 0.6;
    }
  }
  REL.crack = crack;
  REL.id = id;
  REL.cav = clamp(cav, -1, 1);
  REL.fresh = clamp(fr * 0.6 + dmg * 0.5);
  REL.lith = lith;
  return d;
}
