const VERSION = 1,
  SPLIT = 0.005,
  SLOT = 256,
  AMP = { quilt: 0.016, fabric: 0.009, web: 0.0016 },
  T = [
    [0.2, 0.016, 0.0045, 0.075],
    [0.009, 0.42, 0.13, 0.003],
    [0.06, 0.1, 0.017, 0.0012],
    [0.0014, 9e-4, 0.05, 0.0016],
  ],
  layout = () => T.flat(),
  [QP, QD, QK, QR, FD, FL, FW, PD, PP, PR, BW, BT, WC, WR, WP, ZH] = T.flat(),
  PI = 3.14159265,
  fl = Math.floor,
  fr = (x) => x - Math.floor(x),
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
function H(x, y, s) {
  let h =
    (Math.imul((x + 4096) | 0, 2376512323) ^ Math.imul((y + 4096) | 0, 3625334849) ^ Math.imul(s | 0, 3407524639)) >>>
    0;
  return (
    (h = Math.imul(h ^ (h >>> 15), 739982445) >>> 0),
    (h = Math.imul(h ^ (h >>> 12), 695872825) >>> 0),
    ((h ^ (h >>> 15)) >>> 8) / 16777216
  );
}
const R = (a, k) => {
  let h = Math.imul((a * 16777216) | 0, Math.imul(Math.round(k * 8), 2654435761) | 1) >>> 0;
  return ((h = Math.imul(h ^ (h >>> 13), 2246822507) >>> 0), ((h ^ (h >>> 16)) >>> 8) / 16777216);
};
function fold(x) {
  const a = Math.abs(x < 0 ? x * 1.5 : x);
  if (a >= 2) return 0;
  const c = a < 1 ? 1 - a : 0,
    t = 1 - (a * a) / 4;
  return c * (0.55 + 0.45 * c) - 0.3 * t * t;
}
function cells(x, y, L, W, s, keep) {
  const j = fl(y / W),
    off = H(j, 7, s) * L,
    xx = x + off,
    i = fl(xx / L),
    a = H(i, j, s);
  if (R(a, 3.71) > keep) return 0;
  const b = R(a, 13.13),
    c = R(a, 29.71),
    d = R(a, 57.37),
    len = L * (0.3 + 0.18 * b),
    cx = (i + 0.5) * L + (c - 0.5) * (L - 2 * len),
    t = (xx - cx) / len;
  if (t <= -1 || t >= 1) return 0;
  const w = W * (0.14 + 0.04 * d),
    cy = (j + 0.5) * W + (d - 0.5) * W * 0.14 * t + (b - 0.5) * W * 0.12 * (t * t - 0.5),
    e = 1 - t * t;
  return fold((y - cy) / w) * e * (0.55 + 0.45 * c) * (R(a, 91.3) > 0.72 ? -0.8 : 1);
}
function puck(along, d, P, reach, s) {
  if (d <= 0 || d >= reach) return 0;
  const i = fl(along / P),
    a = H(i, 3, s),
    b = R(a, 17.31),
    c = R(a, 71.7),
    t = d / (reach * (0.4 + 0.6 * b));
  if (t >= 1) return 0;
  const ctr = (i + 0.5 + (a - 0.5) * 0.2 + (c - 0.5) * 0.15 * t) * P,
    e = (1 - t) * ss(0, 0.15, t) * (0.4 + 0.6 * R(a, 5.3));
  return fold((along - ctr) / (P * 0.15)) * e;
}
const O = [0, 0, 0, 0];
function quilt(u, v, s) {
  const p = (u + v) / QP,
    q = (u - v) / QP,
    i = fl(p),
    j = fl(q),
    fx = p - i,
    fy = q - j,
    a = H(i, j, s),
    b = R(a, 11.7),
    c = R(a, 23.3),
    d = R(a, 47.9);
  let gx = fx * 2 - 1,
    gy = fy * 2 - 1;
  const edge = (1 - Math.max(Math.abs(gx), Math.abs(gy))) * 0.5 * QP * 0.7071;
  ((gx += (b - 0.5) * 0.5 * (1 - gx * gx)), (gy += (c - 0.5) * 0.5 * (1 - gy * gy)));
  const px = Math.max(0, 1 - gx * gx * gx * gx),
    py = Math.max(0, 1 - gy * gy * gy * gy),
    dome = Math.sqrt(px * py) * 0.45 + Math.sqrt(Math.max(0, (1 - gx * gx) * (1 - gy * gy))) * 0.55,
    fill = 0.72 + 0.5 * a,
    ci = fx < 0.5 ? i : i + 1,
    cj = fy < 0.5 ? j : j + 1,
    S = QP * 0.7071,
    ox = Math.abs(p - ci) * S,
    oy = Math.abs(q - cj) * S,
    r = Math.sqrt(ox * ox + oy * oy);
  let k = 0;
  if (r < QR && r > 1e-5) {
    const h = H(ci * 2 + (fx < 0.5 ? 0 : 1), cj * 2 + (fy < 0.5 ? 0 : 1), s + 101),
      an = (Math.atan2(oy, ox) / (PI / 2)) * 3,
      n = Math.min(fl(an), 2),
      e = R(h, 7.1 + n * 5.3),
      t = r / (QR * (0.5 + 0.5 * e));
    t < 1 &&
      (k =
        -fold(((an - n - 0.5 - (R(e, 9.7) - 0.5) * 0.2) * r * PI) / 6 / Math.min(0.006 + 0.006 * t, r * 0.1)) *
        (1 - t) *
        ss(0, 0.2, t));
  }
  const g1 = puck(q * S, ox, S / 4, 0.04, s + 2 * Math.round(p) + 500),
    g2 = puck(p * S, oy, S / 4, 0.04, s + 2 * Math.round(q) + 900);
  if (((k += (g1 + g2) * 0.7), d > 0.55)) {
    const sl = (b - 0.5) * 1.2,
      w = (gy - sl * gx - (c - 0.5) * 0.6) / 0.22;
    k -= fold(w) * sat(1 - gx * gx * 1.6) * 0.8;
  }
  k *= ss(0, 0.008, edge);
  const hgt = QD * dome * fill + QK * k;
  return (
    (O[0] = hgt),
    (O[1] = sat(Math.exp(-edge / 0.012) * 0.8 + Math.max(0, -k) * 0.6)),
    (O[2] = dome * fill),
    (O[3] = a),
    O
  );
}
function fabric(u, v, ew, eh, s, ex) {
  const has = ew > 0,
    mn = has ? Math.min(ew, eh) : 1,
    sc = Math.min(1, Math.max(0.45, mn / 0.5));
  let amp = ex > 4.5 ? 0.45 : ex > 1.5 && ex < 2.5 ? 1.15 : 1;
  const a = H(1, 2, s),
    an = (0.35 + 0.8 * a) * (R(a, 7.7) > 0.5 ? 1 : -1),
    ca = Math.cos(an),
    sa = Math.sin(an),
    L = FL * sc,
    W = FW * sc,
    zx = u / 0.45,
    zy = v / 0.45,
    zi = fl(zx),
    zj = fl(zy),
    tx = ss(0, 1, zx - zi),
    ty = ss(0, 1, zy - zj),
    zone = mix(
      mix(H(zi, zj, s + 31), H(zi + 1, zj, s + 31), tx),
      mix(H(zi, zj + 1, s + 31), H(zi + 1, zj + 1, s + 31), tx),
      ty,
    ),
    zk = 0.3 + 1.1 * ss(0.2, 0.8, zone);
  let f = cells(u * ca + v * sa, v * ca - u * sa, L, W, s, 0.85) * zk;
  const c2 = Math.cos(an + 0.6),
    s2 = Math.sin(an + 0.6);
  f += cells(u * c2 + v * s2 + 0.37, v * c2 - u * s2, L * 0.6, W * 0.7, s + 17, 0.5) * 0.6 * zk;
  let hgt = FD * sc * f,
    cav = Math.max(0, -f) * 0.8,
    lump = 0,
    bind = 0;
  if (has) {
    const ex_ = Math.min(u, ew - u),
      ey = Math.min(v, eh - v),
      e = Math.max(0, Math.min(ex_, ey)),
      side = ex_ < ey ? (u < ew / 2 ? 0 : 1) : v < eh / 2 ? 2 : 3,
      inner = ss(BW, BW + 0.06 * sc, e);
    ((hgt *= inner), (cav *= inner));
    const reach = Math.min(0.3, mn * 0.5),
      r = Math.sqrt(ex_ * ex_ + ey * ey);
    if (r < reach && r > 1e-4) {
      const h = H(u < ew / 2 ? 0 : 1, v < eh / 2 ? 0 : 1, s + 55),
        n = (Math.atan2(ey, ex_) / (PI / 2)) * 3,
        m = Math.min(fl(n), 2),
        g = R(h, 5.3 + m * 3.9),
        t = r / (reach * (0.55 + 0.45 * g));
      if (t < 1 && g > 0.15) {
        const w = Math.min(0.016 + 0.014 * t, r * 0.1 + 1e-4),
          k = fold(((n - m - 0.5 - (R(g, 8.1) - 0.5) * 0.15) * r * PI) / 6 / w) * (1 - t) * ss(0.08, 0.3, t) * 1.3;
        ((hgt += FD * sc * k), (cav += Math.max(0, -k) * 0.7));
      }
    }
    const pk = puck(ex_ < ey ? v : u, e - BW, PP, PR * sc, s + 200 + side) * ss(0, 0.03, Math.abs(ex_ - ey));
    ((hgt += PD * pk), (cav += Math.max(0, -pk) * 0.6));
    const lx = (u / ew - (0.35 + 0.3 * R(a, 3.3))) * 2.6,
      ly = (v / eh - (0.35 + 0.3 * R(a, 19.1))) * 2.6,
      l1 = sat(1 - lx * lx - ly * ly);
    if (((lump = l1 * l1 * (3 - 2 * l1)), (hgt += FD * 0.8 * sc * lump * inner), ex < 0.5 || (ex > 2.5 && ex < 4.5))) {
      bind = 1 - ss(BW - 0.002, BW + 0.001, e);
      const gv = (e - BW - 0.002) / 0.003,
        gr = Math.exp(-gv * gv);
      ((hgt += BT * bind - BT * 0.6 * gr), (cav += gr * 0.5));
    }
  }
  if (ex > 3.5 && ex < 4.5) {
    const ch = fr(u / 0.1),
      dm = Math.sqrt(Math.max(0, Math.sin(ch * PI)));
    ((hgt = hgt * 0.5 * dm + 0.008 * dm), (cav += 1 - ss(0, 0.3, dm)), (lump = dm));
  }
  return ((O[0] = hgt * amp), (O[1] = sat(cav)), (O[2] = lump), (O[3] = bind), O);
}
function web(u, v, ew, eh, s, ex) {
  const w = ew > 0 ? eh : 0.04,
    c = sat(v / w) * 2 - 1;
  if (ex > 0.5 && ex < 1.5) {
    const zw = Math.min(0.0035, w * 0.2),
      dz = Math.abs(v - w / 2) / zw,
      coil = Math.sqrt(sat(1 - dz * dz));
    return (
      (O[0] = ZH * coil),
      (O[1] = sat(1 - Math.abs(dz - 1.3) * 2) * 0.6),
      (O[2] = coil),
      (O[3] = dz < 1 ? 1 : 0),
      O
    );
  }
  const crown = WC * Math.min(1, w / 0.04) * (1 - c * c),
    seg = fl(u / 0.25),
    r = H(seg, 5, s),
    env = Math.sin(fr(u / 0.25) * PI) * (r > 0.55 ? 1 : 0),
    rp = Math.sin((u / WP) * 2 * PI + (c * 0.5 + 0.5) * 1.5 + r * 6) * env;
  return (
    (O[0] = crown + WR * rp * (ex > 1.5 && ex < 2.5 ? 0.3 : 1)),
    (O[1] = Math.max(0, -rp) * 0.5),
    (O[2] = 1 - c * c),
    (O[3] = env),
    O
  );
}
const KIND = { fabric: 2, web: 3, quilt: 10 },
  EX = {
    cloth: 1,
    clothD: 1,
    bagV: 2,
    ripstop: 3,
    ripstopG: 3,
    sewn: 4,
    sewnG: 4,
    blanket: 5,
    blanketL: 5,
    zip: 1,
    zipD: 1,
    webS: 2,
    webST: 2,
    webSD: 2,
    webX: 3,
    webXT: 3,
    webXG: 3,
    webXD: 3,
  },
  kindOf = (m) =>
    /^(quilt|bagQ|liner|blanketQ)/.test(m)
      ? 10
      : /^(web|zip)/.test(m)
        ? 3
        : /^(bag|cloth|blanket|ripstop|sewn)/.test(m)
          ? 2
          : 0,
  exOf = (m) => EX[m] || 0,
  seedId = (sd) => Math.floor(sd * 4095);
function field(u, v, at) {
  const k = typeof at.kind == 'number' ? at.kind : at.kind ? KIND[at.kind] || 0 : kindOf(at.mat || ''),
    ex = at.ex ?? exOf(at.mat),
    s = at.sid ?? Math.floor((at.seed || 0) * 4095),
    ew = at.ext ? at.ext[0] : 0,
    eh = at.ext ? at.ext[1] : 0;
  return k === 10
    ? quilt(u, v, s)
    : k === 2
      ? fabric(u, v, ew, eh, s, ex)
      : k === 3
        ? web(u, v, ew, eh, s, ex)
        : ((O[0] = O[1] = O[2] = O[3] = 0), O);
}
const height = (u, v, at) => field(u, v, at)[0],
  F = (x) => {
    const t = String(+x.toFixed(7));
    return /[.e]/.test(t) ? t : t + '.0';
  },
  WGSL = `
const FEAT_SOFT_SPLIT: f32 = ${F(0.005)};
const FEAT_SOFT_SLOT: u32 = 256u;
const FS_PI: f32 = 3.14159265;
fn fsH(x: f32, y: f32, s: u32) -> f32 {
  var h = (u32(i32(x) + 4096) * 0x8da6b343u) ^ (u32(i32(y) + 4096) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
fn fsR(a: f32, k: f32) -> f32 {
  var h = u32(a * 16777216.0) * ((u32(round(k * 8.0)) * 0x9e3779b1u) | 1u); h = (h ^ (h >> 13u)) * 0x85ebca6bu;
  return f32((h ^ (h >> 16u)) >> 8u) / 16777216.0;
}
fn fsFold(x: f32) -> f32 {
  let a = abs(select(x, x * 1.5, x < 0.0)); if (a >= 2.0) { return 0.0; }
  let c = max(1.0 - a, 0.0); let t = 1.0 - a * a / 4.0;
  return c * (0.55 + 0.45 * c) - 0.3 * t * t;
}
fn fsCells(x: f32, y: f32, L: f32, W: f32, s: u32, keep: f32) -> f32 {
  let j = floor(y / W); let xx = x + fsH(j, 7.0, s) * L; let i = floor(xx / L);
  let a = fsH(i, j, s); if (fsR(a, 3.71) > keep) { return 0.0; }
  let b = fsR(a, 13.13); let c = fsR(a, 29.71); let d = fsR(a, 57.37);
  let len = L * (0.3 + 0.18 * b); let cx = (i + 0.5) * L + (c - 0.5) * (L - 2.0 * len);
  let t = (xx - cx) / len; if (abs(t) >= 1.0) { return 0.0; }
  let w = W * (0.14 + 0.04 * d);
  let cy = (j + 0.5) * W + (d - 0.5) * W * 0.14 * t + (b - 0.5) * W * 0.12 * (t * t - 0.5);
  return fsFold((y - cy) / w) * (1.0 - t * t) * (0.55 + 0.45 * c) * select(1.0, -0.8, fsR(a, 91.3) > 0.72);
}
fn fsPuck(along: f32, d: f32, P: f32, reach: f32, s: u32) -> f32 {
  if (d <= 0.0 || d >= reach) { return 0.0; }
  let i = floor(along / P); let a = fsH(i, 3.0, s); let b = fsR(a, 17.31); let c = fsR(a, 71.7);
  let t = d / (reach * (0.4 + 0.6 * b)); if (t >= 1.0) { return 0.0; }
  let ctr = (i + 0.5 + (a - 0.5) * 0.2 + (c - 0.5) * 0.15 * t) * P;
  return fsFold((along - ctr) / (P * 0.15)) * (1.0 - t) * smoothstep(0.0, 0.15, t) * (0.4 + 0.6 * fsR(a, 5.3));
}
fn fsQuilt(uv: vec2f, s: u32) -> vec4f {
  let p = vec2f(uv.x + uv.y, uv.x - uv.y) / ${F(QP)}; let ij = floor(p); let f = p - ij;
  let a = fsH(ij.x, ij.y, s); let b = fsR(a, 11.7); let c = fsR(a, 23.3); let d = fsR(a, 47.9);
  var g = f * 2.0 - 1.0;
  let S = ${F(QP)} * 0.7071;
  let edge = (1.0 - max(abs(g.x), abs(g.y))) * 0.5 * S;
  g += (vec2f(b, c) - 0.5) * 0.5 * (1.0 - g * g);
  let g2 = g * g; let pp = max(1.0 - g2 * g2, vec2f(0.0));
  let dome = sqrt(pp.x * pp.y) * 0.45 + sqrt(max((1.0 - g2.x) * (1.0 - g2.y), 0.0)) * 0.55;
  let fill = 0.72 + 0.5 * a;
  let hi = step(vec2f(0.5), f); let cc = ij + hi; let o = abs(p - cc) * S; let r = length(o);
  var k = 0.0;
  if (r < ${F(QR)} && r > 1e-5) {
    let h = fsH(cc.x * 2.0 + hi.x, cc.y * 2.0 + hi.y, s + 101u);
    let an = atan2(o.y, o.x) / (FS_PI / 2.0) * 3.0; let n = min(floor(an), 2.0); let e = fsR(h, 7.1 + n * 5.3);
    let t = r / (${F(QR)} * (0.5 + 0.5 * e));
    if (t < 1.0) { k = -fsFold(((an - n - 0.5 - (fsR(e, 9.7) - 0.5) * 0.2) * r * FS_PI / 6.0) / min(0.006 + 0.006 * t, r * 0.1)) * (1.0 - t) * smoothstep(0.0, 0.2, t); }
  }
  let rr = floor(p + 0.5);
  k += (fsPuck(p.y * S, o.x, S / 4.0, 0.04, u32(i32(s) + 2 * i32(rr.x) + 500)) + fsPuck(p.x * S, o.y, S / 4.0, 0.04, u32(i32(s) + 2 * i32(rr.y) + 900))) * 0.7;
  if (d > 0.55) { let w = (g.y - (b - 0.5) * 1.2 * g.x - (c - 0.5) * 0.6) / 0.22; k -= fsFold(w) * saturate(1.0 - g2.x * 1.6) * 0.8; }
  k *= smoothstep(0.0, 0.008, edge);
  return vec4f(${F(QD)} * dome * fill + ${F(QK)} * k, saturate(exp(-edge / 0.012) * 0.8 + max(-k, 0.0) * 0.6), dome * fill, a);
}
fn fsFabric(uv: vec2f, ext: vec2f, s: u32, ex: f32) -> vec4f {
  let hasE = ext.x > 0.0; let mn = select(1.0, min(ext.x, ext.y), hasE);
  let sc = clamp(mn / 0.5, 0.45, 1.0);
  let amp = select(select(1.0, 1.15, ex > 1.5 && ex < 2.5), 0.45, ex > 4.5);
  let a = fsH(1.0, 2.0, s); let an = (0.35 + 0.8 * a) * select(-1.0, 1.0, fsR(a, 7.7) > 0.5);
  let L = ${F(FL)} * sc; let W = ${F(FW)} * sc;
  let z = uv / 0.45; let zi = floor(z); let zt = smoothstep(vec2f(0.0), vec2f(1.0), z - zi);
  let zone = mix(mix(fsH(zi.x, zi.y, s + 31u), fsH(zi.x + 1.0, zi.y, s + 31u), zt.x), mix(fsH(zi.x, zi.y + 1.0, s + 31u), fsH(zi.x + 1.0, zi.y + 1.0, s + 31u), zt.x), zt.y);
  let zk = 0.3 + 1.1 * smoothstep(0.2, 0.8, zone);
  let d1 = vec2f(cos(an), sin(an)); let d2 = vec2f(cos(an + 0.6), sin(an + 0.6));
  var f = fsCells(dot(uv, d1), uv.y * d1.x - uv.x * d1.y, L, W, s, 0.85) * zk;
  f += fsCells(dot(uv, d2) + 0.37, uv.y * d2.x - uv.x * d2.y, L * 0.6, W * 0.7, s + 17u, 0.5) * 0.6 * zk;
  let FD = ${F(FD)} * sc;
  var hgt = FD * f; var cav = max(-f, 0.0) * 0.8; var lump = 0.0; var bind = 0.0;
  if (hasE) {
    let ed = min(uv, ext - uv); let e = max(min(ed.x, ed.y), 0.0);
    let side = select(select(3u, 2u, uv.y < ext.y * 0.5), select(1u, 0u, uv.x < ext.x * 0.5), ed.x < ed.y);
    let inner = smoothstep(${F(BW)}, ${F(BW)} + 0.06 * sc, e);
    hgt *= inner; cav *= inner;
    let reach = min(0.3, mn * 0.5); let r = length(ed);
    if (r < reach && r > 1e-4) {
      let h = fsH(step(ext.x * 0.5, uv.x), step(ext.y * 0.5, uv.y), s + 55u);
      let n = atan2(ed.y, ed.x) / (FS_PI / 2.0) * 3.0; let m = min(floor(n), 2.0); let g = fsR(h, 5.3 + m * 3.9);
      let t = r / (reach * (0.55 + 0.45 * g));
      if (t < 1.0 && g > 0.15) {
        let w = min(0.016 + 0.014 * t, r * 0.1 + 1e-4);
        let k = fsFold(((n - m - 0.5 - (fsR(g, 8.1) - 0.5) * 0.15) * r * FS_PI / 6.0) / w) * (1.0 - t) * smoothstep(0.08, 0.3, t) * 1.3;
        hgt += FD * k; cav += max(-k, 0.0) * 0.7;
      }
    }
    let pk = fsPuck(select(uv.x, uv.y, ed.x < ed.y), e - ${F(BW)}, ${F(PP)}, ${F(PR)} * sc, s + 200u + side) * smoothstep(0.0, 0.03, abs(ed.x - ed.y));
    hgt += ${F(PD)} * pk; cav += max(-pk, 0.0) * 0.6;
    let l = (uv / ext - vec2f(0.35 + 0.3 * fsR(a, 3.3), 0.35 + 0.3 * fsR(a, 19.1))) * 2.6;
    let l1 = saturate(1.0 - dot(l, l)); lump = l1 * l1 * (3.0 - 2.0 * l1);
    hgt += FD * 0.8 * lump * inner;
    if (ex < 0.5 || (ex > 2.5 && ex < 4.5)) {
      bind = 1.0 - smoothstep(${F(BW - 0.002)}, ${F(BW + 0.001)}, e);
      let gv = (e - ${F(BW + 0.002)}) / 0.003; let gr = exp(-gv * gv);
      hgt += ${F(BT)} * bind - ${F(BT)} * 0.6 * gr; cav += gr * 0.5;
    }
  }
  if (ex > 3.5 && ex < 4.5) { let dm = sqrt(max(sin(fract(uv.x / 0.1) * FS_PI), 0.0)); hgt = hgt * 0.5 * dm + 0.008 * dm; cav += 1.0 - smoothstep(0.0, 0.3, dm); lump = dm; }
  return vec4f(hgt * amp, saturate(cav), lump, bind);
}
fn fsWeb(uv: vec2f, ext: vec2f, s: u32, ex: f32) -> vec4f {
  let w = select(0.04, ext.y, ext.x > 0.0); let c = saturate(uv.y / w) * 2.0 - 1.0;
  if (ex > 0.5 && ex < 1.5) {
    let zw = min(0.0035, w * 0.2); let dz = abs(uv.y - w * 0.5) / zw; let coil = sqrt(saturate(1.0 - dz * dz));
    return vec4f(${F(ZH)} * coil, saturate(1.0 - abs(dz - 1.3) * 2.0) * 0.6, coil, select(0.0, 1.0, dz < 1.0));
  }
  let crown = ${F(WC)} * min(1.0, w / 0.04) * (1.0 - c * c);
  let r = fsH(floor(uv.x / 0.25), 5.0, s); let env = sin(fract(uv.x / 0.25) * FS_PI) * select(0.0, 1.0, r > 0.55);
  let rp = sin(uv.x / ${F(WP)} * 2.0 * FS_PI + (c * 0.5 + 0.5) * 1.5 + r * 6.0) * env;
  return vec4f(crown + ${F(WR)} * rp * select(1.0, 0.3, ex > 1.5 && ex < 2.5), max(-rp, 0.0) * 0.5, 1.0 - c * c, env);
}
//                                                                      
fn feat_soft4(uv: vec2f, ext: vec2f, sd: f32, kind: u32, ex: f32) -> vec4f {
  let s = u32(round(sd * 4095.0));
  if (kind == 10u) { return fsQuilt(uv, s); }
  if (kind == 2u) { return fsFabric(uv, ext, s, ex); }
  if (kind == 3u) { return fsWeb(uv, ext, s, ex); }
  return vec4f(0.0);
}
fn feat_soft(uv: vec2f, ext: vec2f, sd: f32, kind: u32, ex: f32) -> f32 { return feat_soft4(uv, ext, sd, kind, ex).x; }
//                                        
fn feat_soft_geo(slot: u32) -> bool { return (slot & FEAT_SOFT_SLOT) != 0u; }
`;
export { AMP, SLOT, SPLIT, VERSION, WGSL, exOf, field, height, kindOf, layout, seedId };
