const SPLIT = 0.005,
  KIND = { harness: 8, pad: 9, quilt: 10, web: 11, thread: 14, knurl: 15, jacket: 16, tether: 17 },
  MATS = {
    hCable: 8,
    hCableW: 8,
    cradlePad: 9,
    linerPad: 10,
    linerPad2: 10,
    cradleStrap: 11,
    hThread: 14,
    hKnurl: 15,
    hKnurlB: 15,
    umbJacket: 16,
    tetherWeb: 17,
    tetherDark: 17,
  },
  TABLE = {
    pad: [0.06, 0.06, 0.006, 0.065],
    pad2: [0.1, 0.025, 0.0035, 0.04],
    quilt: [0.16, 0.16, 0.012, 0.045],
    quilt2: [0.025, 0, 0.05, 0],
    web: [0.03, 0.12, 8e-4, 0.072],
    harness: [0.04, 0.008, 0.0012, 0.0024],
    thread: [0.0025, 0.08, 7e-4, 0],
    knurl: [0.0025, 0, 5e-4, 0],
    jacket: [0.0942, 0.018, 0.0012, 0],
    tether: [0.0188, 0.05, 8e-4, 0],
    formPad: [0.0085, 0.007, 0, 0.007],
    formQuilt: [0.016, 0.01, 0.0095, 0.004],
  },
  ROWS = Object.keys(TABLE),
  layout = () => new Float32Array(ROWS.flatMap((k) => TABLE[k])),
  pcg = (v) => {
    const s = (Math.imul(v, 747796405) + 2891336453) >>> 0,
      w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
    return ((w >>> 22) ^ w) >>> 0;
  },
  hh = (x, y, s) => pcg((Math.imul(x, 1597334677) ^ pcg((Math.imul(y, 3812015801) ^ s) >>> 0)) >>> 0),
  h2 = (x, y, s) => (hh(x, y, s) >>> 8) / 16777216,
  h2v = (x, y, s) => {
    const h = hh(x, y, s);
    return [(h & 65535) / 65535, (h >>> 16) / 65535];
  },
  fr = (x) => x - Math.floor(x),
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
function pucker(d, al, slot) {
  const sl = al / slot,
    [hx, hy] = h2v(Math.floor(sl), 1, 5),
    t = (fr(sl) - 0.5 + (hx - 0.5) * 0.3) / 0.17;
  return hx < 0.2 ? 0 : Math.exp(-t * t) * sat(1 - d / (0.025 + 0.045 * hy));
}
const pillow = (cx, cy) => {
  const a = 1 - 4 * cx * cx,
    b = 1 - 4 * cy * cy;
  return Math.sqrt(Math.max(0, a * b));
};
function kindOf(at) {
  if (typeof at == 'number') return at;
  const k = at?.kind;
  if (typeof k == 'number') return k;
  if (KIND[k]) return KIND[k];
  const m = String(at?.mat ?? at?.part ?? at?.name ?? '');
  return MATS[m] ?? MATS[m.replace(/^crew-|^.*\./, '')] ?? 0;
}
function height(u, v, at) {
  const k = kindOf(at),
    T = TABLE;
  if (k === 9) {
    const [cs, , D, S] = T.pad,
      [B, slot, C2, R] = T.pad2,
      x = u - 2 * Math.floor(u / 2 + 0.5),
      qx = (x + v) / cs,
      qy = (v - x) / cs,
      hc = h2(Math.floor(qx), Math.floor(qy), 4),
      dc = Math.abs(x - (x < 0 ? -S : S)),
      near = 1 - ss(0, R, dc);
    let d = dc,
      al = v + u * 0.5;
    return (
      at?.edge != null && at.edge < 0.9 && (d = Math.min(d, at.edge - 0.01)),
      v - B < d && ((d = Math.abs(v - B)), (al = u)),
      D * (pillow(fr(qx) - 0.5, fr(qy) - 0.5) * (0.8 + 0.2 * hc) - 1) * (1 - near * 0.8) -
        C2 * near * near -
        0.0025 * pucker(d, al, slot)
    );
  }
  if (k === 10) {
    const [cs, , D, R] = T.quilt,
      [slot, P, CR, CD] = T.quilt2,
      qx = u / cs,
      qy = v / cs,
      cx = fr(qx) - 0.5,
      cy = fr(qy) - 0.5,
      dx = (0.5 - Math.abs(cx)) * cs,
      dy = (0.5 - Math.abs(cy)) * cs,
      d = Math.min(dx, dy),
      hc = h2(Math.floor(qx), Math.floor(qy), 4),
      near = 1 - ss(0, R, d),
      r = Math.hypot(dx, dy),
      a = Math.atan2(dy, dx + 1e-6),
      cr = Math.pow(0.5 + 0.5 * Math.cos(a * 12 + hc * 6), 3) * ss(0, 1, 1 - r / CR) * ss(0.004, 0.02, r);
    return (
      D * (pillow(cx, cy) * (0.85 + 0.15 * hc) - 1) * 0.6 -
      D * 0.4 * near -
      P * pucker(d, dx < dy ? v : u, slot) -
      CD * cr
    );
  }
  if (k === 11) {
    const [gx, gy, D, o] = T.web,
      qx = Math.abs((fr(v / gx) - 0.5) * gx),
      qy = Math.abs((fr((u - o) / gy) - 0.5) * gy),
      bd = Math.max(qx - 0.008, qy - 0.014),
      xd = Math.abs(qx * 0.014 - qy * 0.008) / 0.0161;
    return -D * (1 - ss(0, 0.003, Math.abs(bd < -0.001 ? xd : bd)));
  }
  if (k === 8) {
    const p = at?.pitch || (/W$/.test(at?.mat || '') ? 0.03 : T.harness[0]),
      d = Math.abs((fr(v / p) - 0.5) * p);
    return -T.harness[2] * Math.exp(-d / T.harness[1]);
  }
  if (k === 14) {
    const p = at?.pitch || T.thread[0];
    return -T.thread[2] * Math.abs(fr((v + u * T.thread[1]) / p) - 0.5) * 2;
  }
  if (k === 15) {
    const p = at?.pitch || (/B$/.test(at?.mat || '') ? 0.002 : T.knurl[0]);
    return -T.knurl[2] * Math.abs(fr(u / p) - 0.5) * 2;
  }
  if (k === 16) {
    const [, p, D] = T.jacket;
    return -D * (0.5 - 0.5 * Math.cos((v / p) * 6.2831853));
  }
  if (k === 17) {
    const [, p, D] = T.tether;
    return -D * (1 - ss(0, 0.004, Math.abs((fr(v / p) - 0.5) * p)));
  }
  return 0;
}
const H4 = new Float64Array(4),
  hu = (x, y, s) =>
    pcg((Math.imul(x, 1597334677) ^ pcg((Math.imul(y, 3812015801) ^ Math.imul(s, 2654435761)) >>> 0)) >>> 0),
  h4 = (x, y, s) => {
    const a = hu(x, y, s),
      b = pcg(a);
    return (
      (H4[0] = (a & 65535) / 65535),
      (H4[1] = (a >>> 16) / 65535),
      (H4[2] = (b & 65535) / 65535),
      (H4[3] = (b >>> 16) / 65535),
      H4
    );
  },
  vis = (w, fp) => sat((w / 2 - fp) / (w / 4)),
  mix = (a, b, t) => a + (b - a) * t,
  bell = (x, w) => {
    const t = x / (w * 2);
    return t >= 1 || t <= -1 ? 0 : (1 - t * t) * (1 - t * t);
  },
  fold = (x, w) => bell(x, w) - 0.4 * bell(x - w * 2.4, w * 1.5),
  cush = (c, o, r) => {
    const x = Math.min(1, Math.abs(2 * (c - o * (1 - 4 * c * c)))),
      e = sat((1 - x) / r);
    return (1 - (1 - e) * (1 - e)) * ss(0, 0.3, 1 - x) * (1 - 0.3 * x * x);
  };
function padForm(u, v, inner, fp) {
  const F = TABLE.formPad,
    kk = Math.floor(u / 2 + 0.5),
    px = u - 2 * kk,
    ax = Math.abs(px);
  let pad = Math.min(3, Math.max(0, kk - 1));
  inner && (pad &= 1);
  const s = (pad + (inner ? 4 : 0)) * 101 + 7,
    press = Math.max(ss(0.38, 0.47, v) * (1 - 0.5 * ss(0.1, 0.24, ax)), inner ? ss(0.12, 0.3, v) * 0.6 : 0),
    hw = (pad === 0 || pad === 3 ? 0.277 : 0.241) * (0.82 + 0.18 * Math.sin(sat(v / 0.125) * 1.5708)),
    dc = Math.abs(ax - 0.065),
    de = Math.max(hw - ax, 0),
    db = Math.abs(v - 0.0888) - 0.0215,
    endOn = 1 - ss(0.27, 0.33, v),
    gate = ss(0, 0.035, db) * (1 - (1 - ss(0, 0.05, de)) * endOn) * (1 - 0.7 * ss(0.3, 0.4, v) * ss(0.1, 0.2, ax));
  if (gate <= 0) return 0;
  const qx = (px + v) / 0.06,
    qy = (v - px) / 0.06,
    ix = Math.floor(qx),
    iy = Math.floor(qy),
    r = h4(ix, iy, s),
    fill = (0.85 + 0.3 * r[0]) * (1 - 0.25 * press),
    rr = 0.85,
    puff = cush(qx - ix - 0.5, (r[1] - 0.5) * 0.12, rr) * cush(qy - iy - 0.5, (r[2] - 0.5) * 0.12, rr),
    body = ss(0, 0.065, dc);
  let h =
    F[0] *
      (puff * fill - 0.55) *
      (inner ? 0.7 : 1 - 0.3 * ss(0.3, 0.4, v)) *
      (0.35 + 0.65 * ss(0.005, 0.04, dc)) *
      vis(0.04, fp) +
    F[3] * (body - 0.6);
  const mid = vis(0.05, fp);
  if (mid > 0 && v > 0.1 && v < 0.46) {
    const roll = px > 0.065 ? 2 : px > -0.065 ? 1 : 0,
      rx = px - (roll - 1) * 0.17,
      w0 = roll === 1 ? 0.065 : 0.1;
    let f2 = 0;
    for (let j = 0; j < 3; j++) {
      const g = h4(roll, j, s + 30);
      if (g[3] < 0.45) continue;
      const yy = v - (0.16 + (j + 0.6 * g[0]) * 0.085) - (g[1] - 0.5) * 0.3 * rx - (g[2] - 0.2) * 2 * rx * rx;
      if (Math.abs(yy) > 0.14) continue;
      const e =
        sat(1 - Math.abs(rx - (g[2] - 0.5) * w0 * 0.5) / (w0 * (0.6 + 0.5 * g[3]))) * sat((w0 - Math.abs(rx)) / 0.04);
      f2 += fold(yy, Math.max(0.016 + 0.006 * g[1], fp * 1.5)) * ss(0, 0.6, e);
    }
    h -= f2 * F[1] * mid * ss(0.12, 0.18, v) * (1 - ss(0.36, 0.44, v));
  }
  return gate * h;
}
const CU = [
    [0, 2, 3, 0],
    [3, 2, 3, 1],
    [9, 2, 3, 1],
    [12, 2, 3, 0],
    [18, 2, 4, 4],
    [21, 2, 4, 5],
    [27, 2, 4, 5],
    [30, 2, 4, 4],
    [36, 4, 4, 8],
  ],
  CS = Array.from({ length: 15 }, (_, i) => {
    let b = 0,
      bd = 1e9;
    return (
      CU.forEach((c, k) => {
        const u = i * 0.48 + 0.1,
          d = Math.max(c[0] * 0.16 - u, u - (c[0] + c[1]) * 0.16, 0);
        d < bd && ((bd = d), (b = k));
      }),
      b
    );
  }),
  qg = (x, y, x0, y0, a, L, w, bend) => {
    const ca = Math.cos(a),
      sa = Math.sin(a),
      dx = x - x0,
      dy = y - y0,
      t = (ca * dx + sa * dy) / L;
    if (t <= -0.3 || t >= 1) return 0;
    const u = sat(t),
      e = 4 * u * (1 - u),
      ac = (ca * dy - sa * dx - bend * e) / (w * (0.8 + 0.9 * u)),
      k = 1 - u;
    return (bell(ac, 1) - 0.15 * bell(Math.abs(ac) - 2.5, 1.4)) * k * (1.6 - 0.6 * k) * k * ss(-0.3, 0.2, t);
  },
  qcap = (o) => (o > 0 ? (o / Math.sqrt(1 + 0.5 * o * o)) * 1.2 : o);
function quiltSoft(u, v, fp) {
  const C2 = CU[CS[Math.min(14, Math.max(0, Math.floor((u + 0.16) / 0.48)))]],
    k = C2[3],
    s = k * 131 + 300,
    px = u - C2[0] * 0.16,
    nu = C2[1] * 0.16,
    nv = C2[2] * 0.16,
    mu = px + CU[k][0] * 0.16,
    ox = Math.max(-px, px - nu, 0),
    oy = Math.max(-v, v - nv, 0),
    sh = Math.max(ox, oy),
    qx = mu / 0.16,
    qy = v / 0.16,
    ix = Math.floor(qx),
    iy = Math.floor(qy),
    cx = (qx - ix - 0.5) * 0.16,
    cy = (qy - iy - 0.5) * 0.16,
    dx = 0.08 - Math.abs(cx),
    dy = 0.08 - Math.abs(cy),
    d = Math.min(dx, dy);
  let f2 = 0;
  if (sh <= 0 && d > 0.004) {
    const r = h4(ix, iy, s + 60),
      r0 = r[0],
      r1 = r[1],
      r2 = r[2],
      r3 = r[3],
      n = Math.floor(r2 * 4),
      sg = n & 1 ? -1 : 1,
      x = (n < 2 ? cy : cx) * (r3 < 0.5 ? 1 : -1),
      y = 0.08 + (n < 2 ? cx : cy) * sg,
      w = Math.max(0.014, fp * 1.6);
    let o = 0.3 * bell(Math.hypot((x + 0.01) * 0.7, y - 0.07), 0.03) * ss(0.2, 0.6, r3);
    (r0 > 0.25 &&
      (o += qg(x, y, -0.04 + 0.03 * r1, 0.01, 0.85 + fr(r3 * 2) * 0.4, 0.13 + 0.03 * r1, w, (r0 - 0.6) * 0.03)),
      r1 > 0.3 &&
        (o += 0.7 * qg(x, y, 0.015 + 0.02 * r0, 0.01, 1.7 + fr(r2 * 4) * 0.35, 0.09 + 0.03 * r3, w * 0.9, 0.004)),
      (f2 += qcap(o) * ss(0.004, 0.03, d) * (1 - ss(0.09, 0.15, y)) * ss(0.004, 0.05, 0.08 - Math.abs(x))));
  }
  const side = ss(0.005, 0.045, sh) * (1 - ss(0, 0.04, Math.min(ox, oy)));
  if (side > 0) {
    const r = h4(ix, iy, s + 160),
      r0 = r[0],
      r1 = r[1],
      r2 = r[2],
      r3 = r[3],
      xs = ox > oy,
      al = (xs ? cy : cx) * (r0 < 0.5 ? 1 : -1),
      dn = sh * 2,
      w = Math.max(0.017, fp * 2),
      g = h4(ix, iy, s + 161);
    let o = 0;
    (g[0] > 0.12 &&
      (o +=
        (0.75 + 0.25 * g[1]) *
        qg(al, dn, -0.05 + 0.03 * g[2], 0.03 + 0.08 * r1, 0.95 + 0.45 * r2, 0.18 + 0.08 * r3, w, (g[3] - 0.5) * 0.04)),
      g[1] > 0.4 &&
        (o +=
          0.7 * qg(al, dn, 0.05 - 0.02 * g[3], 0.08 + 0.08 * g[0], 1.85 + 0.3 * r0, 0.14 + 0.05 * r1, w * 0.9, -0.008)),
      (f2 += qcap(o) * side * ss(0.004, 0.055, xs ? dy : dx)));
  }
  return f2;
}
function quiltForm(u, v, fp) {
  const F = TABLE.formQuilt,
    C2 = CU[CS[Math.min(14, Math.max(0, Math.floor((u + 0.16) / 0.48)))]],
    k = C2[3],
    s = k * 131 + 300,
    px = u - C2[0] * 0.16,
    nu = C2[1] * 0.16,
    nv = C2[2] * 0.16,
    mu = px + CU[k][0] * 0.16,
    ox = Math.max(-px, px - nu, 0),
    oy = Math.max(-v, v - nv, 0),
    sh = Math.max(ox, oy),
    qx = mu / 0.16,
    qy = v / 0.16,
    ix = Math.floor(qx),
    iy = Math.floor(qy),
    cx = qx - ix - 0.5,
    cy = qy - iy - 0.5,
    dx = (0.5 - Math.abs(cx)) * 0.16,
    dy = (0.5 - Math.abs(cy)) * 0.16,
    d = Math.min(dx, dy),
    r = h4(ix, iy, s),
    r0 = r[0],
    face = ss(0, 0.05, Math.min(px, nu - px, v, nv - v)),
    puff = cush(cx, (r[1] - 0.5) * 0.16, 1) * cush(cy, (r[2] - 0.5) * 0.16, 1) * ss(0, 0.03, d);
  let h = face * (F[0] * (puff * (0.75 + 0.5 * r0) - 0.3) + F[3] * (ss(0, 0.06, d) - 0.4));
  const mid = vis(0.05, fp);
  if (mid > 0) {
    const q = quiltSoft(u, v, fp) * mix(F[1], F[2], ss(0, 0.03, sh)) * mid;
    h -= sh > 0 ? q : q > 0 ? q * ss(-0.006, 0.006, h) * face : q * face;
  }
  return h * (1 - ss(0.1, 0.16, sh));
}
function form(u, v, at, fp = 0) {
  const k = kindOf(at);
  if (k === 9) {
    const s = at?.side || 0;
    return s <= 0
      ? padForm(u, v, !1, fp)
      : s >= 1
        ? padForm(u, v, !0, fp)
        : mix(padForm(u, v, !1, fp), padForm(u, v, !0, fp), s);
  }
  if (k === 10) return quiltForm(u, v, fp);
  if (k === 11) {
    const e = Math.min(v - 0.0673, 0.1103 - v);
    return 0.003 * ss(0, 0.006, e) + 0.001 * ss(0.004, 0.008, e) * (1 - ss(0.009, 0.013, e));
  }
  return k === 16 ? TABLE.jacket[2] * 0.5 * Math.cos((v / TABLE.jacket[1]) * 6.2831853) : 0;
}
function cavity(u, v, at, fp = 0) {
  const k = kindOf(at);
  return k === 9 || k === 10 ? sat(0.4 - form(u, v, at, fp) / (k === 9 ? TABLE.formPad[0] : TABLE.formQuilt[0])) : 0;
}
const f = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n)),
  C = ROWS.map((k) => `const FP_${k.toUpperCase()} = vec4f(${TABLE[k].map(f).join(', ')});`).join(`
`),
  WGSL = `
${C}
fn fp_pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn fp_hh(c: vec2i, s: u32) -> u32 { return fp_pcg((bitcast<u32>(c.x) * 1597334677u) ^ fp_pcg((bitcast<u32>(c.y) * 3812015801u) ^ s)); }
fn fp_h2(c: vec2i, s: u32) -> f32 { return f32(fp_hh(c, s) >> 8u) / 16777216.0; }
fn fp_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn fp_pucker(d: f32, al: f32, slot: f32) -> f32 {
  let sl = al / slot; let h = fp_hh(vec2i(i32(floor(sl)), 1), 5u); let hv = vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0;
  let t = (fract(sl) - 0.5 + (hv.x - 0.5) * 0.3) / 0.17;
  return exp(-t * t) * clamp(1.0 - d / (0.025 + 0.045 * hv.y), 0.0, 1.0) * step(0.2, hv.x);
}
fn fp_pillow(c: vec2f) -> f32 { let a = 1.0 - 4.0 * c * c; return sqrt(max(0.0, a.x * a.y)); }
//                                                                                                               
fn feat_pay(uv: vec2f, kind: i32, p: f32) -> f32 {
  if (kind == 9) {
    let x = uv.x - 2.0 * floor(uv.x / 2.0 + 0.5); let q = vec2f(x + uv.y, uv.y - x) / FP_PAD.x;
    let hc = fp_h2(vec2i(floor(q)), 4u); let dc = abs(x - select(FP_PAD.w, -FP_PAD.w, x < 0.0)); let near = 1.0 - fp_ss(0.0, FP_PAD2.w, dc);
    var d = dc; var al = uv.y + uv.x * 0.5;
    if (p > 0.0 && p < 0.9) { d = min(d, p - 0.01); }
    if (uv.y - FP_PAD2.x < d) { d = abs(uv.y - FP_PAD2.x); al = uv.x; }
    return FP_PAD.z * (fp_pillow(fract(q) - 0.5) * (0.8 + 0.2 * hc) - 1.0) * (1.0 - near * 0.8) - FP_PAD2.z * near * near - 0.0025 * fp_pucker(d, al, FP_PAD2.y);
  }
  if (kind == 10) {
    let q = uv / FP_QUILT.x; let c = fract(q) - 0.5; let dm = (0.5 - abs(c)) * FP_QUILT.x; let d = min(dm.x, dm.y);
    let hc = fp_h2(vec2i(floor(q)), 4u); let near = 1.0 - fp_ss(0.0, FP_QUILT.w, d);
    let r = length(dm); let a = atan2(dm.y, dm.x + 1e-6);
    let cr = pow(0.5 + 0.5 * cos(a * 12.0 + hc * 6.0), 3.0) * fp_ss(0.0, 1.0, 1.0 - r / FP_QUILT2.z) * fp_ss(0.004, 0.02, r);
    return FP_QUILT.z * (fp_pillow(c) * (0.85 + 0.15 * hc) - 1.0) * 0.6 - FP_QUILT.z * 0.4 * near - FP_QUILT2.y * fp_pucker(d, select(uv.x, uv.y, dm.x < dm.y), FP_QUILT2.x) - FP_QUILT2.w * cr;
  }
  if (kind == 11) {
    let q = abs((fract(vec2f(uv.y, uv.x - FP_WEB.w) / FP_WEB.xy) - 0.5) * FP_WEB.xy);
    let bd = max(q.x - 0.008, q.y - 0.014); let xd = abs(q.x * 0.014 - q.y * 0.008) / 0.0161;
    return -FP_WEB.z * (1.0 - fp_ss(0.0, 0.003, abs(select(bd, xd, bd < -0.001))));
  }
  if (kind == 8) { let pt = select(FP_HARNESS.x, p, p > 0.0); return -FP_HARNESS.z * exp(-abs((fract(uv.y / pt) - 0.5) * pt) / FP_HARNESS.y); }
  if (kind == 14) { let pt = select(FP_THREAD.x, p, p > 0.0); return -FP_THREAD.z * abs(fract((uv.y + uv.x * FP_THREAD.y) / pt) - 0.5) * 2.0; }
  if (kind == 15) { let pt = select(FP_KNURL.x, p, p > 0.0); return -FP_KNURL.z * abs(fract(uv.x / pt) - 0.5) * 2.0; }
  if (kind == 16) { return -FP_JACKET.z * (0.5 - 0.5 * cos(uv.y / FP_JACKET.y * 6.2831853)); }
  if (kind == 17) { return -FP_TETHER.z * (1.0 - fp_ss(0.0, 0.004, abs((fract(uv.y / FP_TETHER.y) - 0.5) * FP_TETHER.y))); }
  return 0.0;
}
//                                    
const fp_cu = array<vec4f, 9>(${CU.map((c) => `vec4f(${c.map(f).join(', ')})`).join(', ')});
const fp_cs = array<i32, 15>(${CS.join(', ')});
fn fp_sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn fp_h4(c: vec2i, s: u32) -> vec4f { let a = fp_hh(c, s * 2654435761u); let b = fp_pcg(a); return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0; }
fn fp_vis(w: f32, fp: f32) -> f32 { return fp_sat((w / 2.0 - fp) / (w / 4.0)); }
fn fp_bell(x: f32, w: f32) -> f32 { let t = x / (w * 2.0); let r = max(1.0 - t * t, 0.0); return r * r; }
//                                                   
fn fp_hu(c: vec2i, s: u32) -> u32 { return fp_hh(c, s * 2654435761u); }
fn fp_h1(c: vec2i, s: u32) -> f32 { return f32(fp_hu(c, s) >> 8u) / 16777216.0; }
fn fp_vn(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(fp_h1(i, s), fp_h1(i + vec2i(1, 0), s), u.x), mix(fp_h1(i + vec2i(0, 1), s), fp_h1(i + vec2i(1, 1), s), u.x), u.y); }
fn fp_folds(p: vec2f, gap: f32, len: f32, amt: f32, s: u32, fp: f32) -> f32 {
  let ph = p.y / gap + (fp_vn(p / vec2f(len * 1.6, gap * 3.0), s) - 0.5) * 1.3; let row = floor(ph); let r = fp_h4(vec2i(i32(row), 5), s + 3u);
  let e = min(max(gap * (0.09 + 0.05 * r.w), fp * 1.3), gap * 0.13); let x = (fract(ph) - 0.42 + (r.z - 0.5) * 0.16) * gap;
  let c = fp_bell(x, e) - 0.5 * fp_bell(x - e * 1.8, e * 1.1);
  if (c == 0.0) { return 0.0; }
  return c * fp_ss(0.72 - 0.45 * amt, 0.95 - 0.4 * amt, fp_vn(vec2f(p.x / (len * (0.6 + 0.8 * r.x)) + r.y * 40.0, row * 1.7), s + 4u)) * (0.5 + 0.7 * r.x);
}
fn fp_rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn fp_unroll(x: f32, n: f32) -> f32 { let o = max(max(-x, x - n), 0.0); let e = o + 1.1 * max(o - 0.03, 0.0); return select(select(x, n + e, x > n), -e, x < 0.0); }
fn fp_gs(x: f32, w: f32) -> f32 { let t = x / w; return select(exp(-t * t), 0.0, abs(t) > 3.0); }
fn fp_cr(x: f32, w: f32, fp: f32) -> f32 { return fp_gs(x, max(w, fp * 1.5)); }
fn fp_pk1(d: f32, al: f32) -> f32 {
  let sl = al / 0.025; let h = fp_hh(vec2i(i32(floor(sl)), 1), 5u); let hv = vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0;
  if (hv.x < 0.2) { return 0.0; }
  return fp_bell(fract(sl) - 0.5 + (hv.x - 0.5) * 0.3, 0.18) * fp_ss(0.0, 1.0, 1.0 - d / (0.025 + 0.045 * hv.y));
}
fn fp_fan(q: vec2f, reach: f32, id: vec2i, s: u32, fp: f32) -> f32 {
  let r = length(q); if (r > reach * 1.3) { return 0.0; }
  let an = atan2(q.y, q.x + 1e-7); var o = 0.0;
  for (var j = 0; j < 2; j++) {
    let h = fp_h4(id, s + u32(j) * 17u); if (h.w + h.z * 0.4 < 0.55) { continue; }
    let a0 = 0.3 + (f32(j) + h.x) / 2.0 * 0.97; let L = reach * (0.4 + 0.9 * h.y);
    let x = (an - a0 - (h.z - 0.5) * 0.9 * r / L) * r; let w = reach * (0.06 + 0.05 * h.w) * (0.6 + r / L);
    o += (fp_cr(x, w, fp) - 0.4 * fp_cr(x + w * 2.3, w * 1.5, fp)) * fp_sat(1.0 - r / L) * fp_ss(0.0, reach * 0.12, r);
  }
  return o * fp_ss(0.0, 0.3, min(an, 1.5708 - an));
}
fn fp_lean(c: vec2f, o: vec2f) -> vec2f { return 2.0 * (c - o * (1.0 - 4.0 * c * c)); }
fn fp_puffs(e: vec2f) -> f32 { let a = 1.0 - e * e; return max(0.0, a.x * a.y); }
fn fp_dome(q: f32) -> f32 { return 1.0 - (1.0 - q) * (1.0 - q) * (1.0 - q * 0.5); }
fn fp_fold(x: f32, w: f32) -> f32 { return fp_bell(x, w) - 0.4 * fp_bell(x - w * 2.4, w * 1.5); }
fn fp_cush(c: f32, o: f32, r: f32) -> f32 { let x = min(1.0, abs(2.0 * (c - o * (1.0 - 4.0 * c * c)))); let e = 1.0 - fp_sat((1.0 - x) / r); return (1.0 - e * e) * fp_ss(0.0, 0.3, 1.0 - x) * (1.0 - 0.3 * x * x); }
fn fp_padf(uv: vec2f, inner: bool, fp: f32) -> f32 {
  let F = FP_FORMPAD; let kk = floor(uv.x / 2.0 + 0.5); let px = uv.x - 2.0 * kk; let v = uv.y; let ax = abs(px);
  var pad = clamp(i32(kk) - 1, 0, 3); if (inner) { pad = pad & 1; }
  let s = u32(pad + select(0, 4, inner)) * 101u + 7u;
  let press = max(fp_ss(0.38, 0.47, v) * (1.0 - 0.5 * fp_ss(0.1, 0.24, ax)), select(0.0, fp_ss(0.12, 0.3, v) * 0.6, inner));
  let hw = select(0.241, 0.277, pad == 0 || pad == 3) * (0.82 + 0.18 * sin(fp_sat(v / 0.125) * 1.5708));
  let dc = abs(ax - 0.065); let de = max(hw - ax, 0.0); let db = abs(v - 0.0888) - 0.0215;
  let gate = fp_ss(0.0, 0.035, db) * (1.0 - (1.0 - fp_ss(0.0, 0.05, de)) * (1.0 - fp_ss(0.27, 0.33, v))) * (1.0 - 0.7 * fp_ss(0.3, 0.4, v) * fp_ss(0.1, 0.2, ax));
  if (gate <= 0.0) { return 0.0; }
  let q = vec2f(px + v, v - px) / 0.06; let c = fract(q) - 0.5; let r = fp_h4(vec2i(floor(q)), s);
  let fill = (0.85 + 0.3 * r.x) * (1.0 - 0.25 * press); let rr = 0.85;
  let puff = fp_cush(c.x, (r.y - 0.5) * 0.12, rr) * fp_cush(c.y, (r.z - 0.5) * 0.12, rr);
  var h = F.x * (puff * fill - 0.55) * select(1.0 - 0.3 * fp_ss(0.3, 0.4, v), 0.7, inner) * (0.35 + 0.65 * fp_ss(0.005, 0.04, dc)) * fp_vis(0.04, fp) + F.w * (fp_ss(0.0, 0.065, dc) - 0.6);
  let mid = fp_vis(0.05, fp);
  if (mid > 0.0 && v > 0.1 && v < 0.46) {
    let roll = select(select(0, 1, px > -0.065), 2, px > 0.065); let rx = px - f32(roll - 1) * 0.17; let w0 = select(0.1, 0.065, roll == 1);
    var k = 0.0;
    for (var j = 0; j < 3; j++) {
      let g = fp_h4(vec2i(roll, j), s + 30u); if (g.w < 0.45) { continue; }
      let yy = v - (0.16 + (f32(j) + 0.6 * g.x) * 0.085) - (g.y - 0.5) * 0.3 * rx - (g.z - 0.2) * 2.0 * rx * rx;
      if (abs(yy) > 0.14) { continue; }
      let e = fp_sat(1.0 - abs(rx - (g.z - 0.5) * w0 * 0.5) / (w0 * (0.6 + 0.5 * g.w))) * fp_sat((w0 - abs(rx)) / 0.04);
      k += fp_fold(yy, max(0.016 + 0.006 * g.y, fp * 1.5)) * fp_ss(0.0, 0.6, e);
    }
    h -= k * F.y * mid * fp_ss(0.12, 0.18, v) * (1.0 - fp_ss(0.36, 0.44, v));
  }
  return gate * h;
}
fn fp_qg(p: vec2f, o: vec2f, a: f32, L: f32, w: f32, bend: f32) -> f32 {
  let dv = vec2f(cos(a), sin(a)); let q = p - o; let t = dot(dv, q) / L;
  if (t <= -0.3 || t >= 1.0) { return 0.0; }
  let u = fp_sat(t); let e = 4.0 * u * (1.0 - u); let ac = (dv.x * q.y - dv.y * q.x - bend * e) / (w * (0.8 + 0.9 * u)); let k = 1.0 - u;
  return (fp_bell(ac, 1.0) - 0.15 * fp_bell(abs(ac) - 2.5, 1.4)) * k * (1.6 - 0.6 * k) * k * fp_ss(-0.3, 0.2, t);
}
fn fp_qcap(o: f32) -> f32 { return select(o, o / sqrt(1.0 + 0.5 * o * o) * 1.2, o > 0.0); }
fn fp_qsoft(uv: vec2f, fp: f32) -> f32 {
  let C = fp_cu[fp_cs[clamp(i32(floor((uv.x + 0.16) / 0.48)), 0, 14)]];
  let k = i32(C.w); let s = u32(k) * 131u + 300u; let p = vec2f(uv.x - C.x * 0.16, uv.y);
  let o2 = max(max(-p, p - C.yz * 0.16), vec2f(0.0)); let sh = max(o2.x, o2.y);
  let q = vec2f(p.x + fp_cu[k].x * 0.16, p.y) / 0.16; let id = vec2i(floor(q)); let c = (fract(q) - 0.5) * 0.16;
  let dm = 0.08 - abs(c); let d = min(dm.x, dm.y);
  var f = 0.0;
  if (sh <= 0.0 && d > 0.004) {
    let r = fp_h4(id, s + 60u);
    let n = i32(floor(r.z * 4.0)); let sg = select(1.0, -1.0, (n & 1) == 1);
    let l = vec2f(select(c.x, c.y, n < 2) * select(-1.0, 1.0, r.w < 0.5), 0.08 + select(c.y, c.x, n < 2) * sg);
    let w = max(0.014, fp * 1.6);
    var o = 0.3 * fp_bell(length(vec2f((l.x + 0.01) * 0.7, l.y - 0.07)), 0.03) * fp_ss(0.2, 0.6, r.w);
    if (r.x > 0.25) { o += fp_qg(l, vec2f(-0.04 + 0.03 * r.y, 0.01), 0.85 + fract(r.w * 2.0) * 0.4, 0.13 + 0.03 * r.y, w, (r.x - 0.6) * 0.03); }
    if (r.y > 0.3) { o += 0.7 * fp_qg(l, vec2f(0.015 + 0.02 * r.x, 0.01), 1.7 + fract(r.z * 4.0) * 0.35, 0.09 + 0.03 * r.w, w * 0.9, 0.004); }
    f += fp_qcap(o) * fp_ss(0.004, 0.03, d) * (1.0 - fp_ss(0.09, 0.15, l.y)) * fp_ss(0.004, 0.05, 0.08 - abs(l.x));
  }
  let side = fp_ss(0.005, 0.045, sh) * (1.0 - fp_ss(0.0, 0.04, min(o2.x, o2.y)));
  if (side > 0.0) {
    let r = fp_h4(id, s + 160u); let xs = o2.x > o2.y;
    let l = vec2f(select(c.x, c.y, xs) * select(-1.0, 1.0, r.x < 0.5), sh * 2.0); let w = max(0.017, fp * 2.0); let g = fp_h4(id, s + 161u);
    var o = 0.0;
    if (g.x > 0.12) { o += (0.75 + 0.25 * g.y) * fp_qg(l, vec2f(-0.05 + 0.03 * g.z, 0.03 + 0.08 * r.y), 0.95 + 0.45 * r.z, 0.18 + 0.08 * r.w, w, (g.w - 0.5) * 0.04); }
    if (g.y > 0.4) { o += 0.7 * fp_qg(l, vec2f(0.05 - 0.02 * g.w, 0.08 + 0.08 * g.x), 1.85 + 0.3 * r.x, 0.14 + 0.05 * r.y, w * 0.9, -0.008); }
    f += fp_qcap(o) * side * fp_ss(0.004, 0.055, select(dm.x, dm.y, xs));
  }
  return f;
}
fn fp_quiltf(uv: vec2f, fp: f32) -> f32 {
  let F = FP_FORMQUILT; let C = fp_cu[fp_cs[clamp(i32(floor((uv.x + 0.16) / 0.48)), 0, 14)]];
  let k = i32(C.w); let s = u32(k) * 131u + 300u; let p = vec2f(uv.x - C.x * 0.16, uv.y);
  let o = max(max(-p, p - C.yz * 0.16), vec2f(0.0)); let sh = max(o.x, o.y);
  let q = vec2f(p.x + fp_cu[k].x * 0.16, p.y) / 0.16; let id = vec2i(floor(q)); let c = fract(q) - 0.5;
  let dm = (0.5 - abs(c)) * 0.16; let d = min(dm.x, dm.y); let r = fp_h4(id, s);
  let rim = min(p, C.yz * 0.16 - p); let face = fp_ss(0.0, 0.05, min(rim.x, rim.y));
  let puff = fp_cush(c.x, (r.y - 0.5) * 0.16, 1.0) * fp_cush(c.y, (r.z - 0.5) * 0.16, 1.0) * fp_ss(0.0, 0.03, d);
  var h = face * (F.x * (puff * (0.75 + 0.5 * r.x) - 0.3) + F.w * (fp_ss(0.0, 0.06, d) - 0.4));
  let mid = fp_vis(0.05, fp);
  if (mid > 0.0) { let q2 = fp_qsoft(uv, fp) * mix(F.y, F.z, fp_ss(0.0, 0.03, sh)) * mid; h -= select(q2, select(q2, q2 * fp_ss(-0.006, 0.006, h), q2 > 0.0) * face, sh <= 0.0); }
  return h * (1.0 - fp_ss(0.1, 0.16, sh));
}
//                                                                             
fn feat_pay_form(uv: vec2f, kind: i32, p: f32, fp: f32) -> f32 {
  if (kind == 9) { if (p <= 0.0) { return fp_padf(uv, false, fp); } if (p >= 1.0) { return fp_padf(uv, true, fp); } return mix(fp_padf(uv, false, fp), fp_padf(uv, true, fp), p); }
  if (kind == 10) { return fp_quiltf(uv, fp); }
  if (kind == 11) { let e = min(uv.y - 0.0673, 0.1103 - uv.y); return 0.003 * fp_ss(0.0, 0.006, e) + 0.001 * fp_ss(0.004, 0.008, e) * (1.0 - fp_ss(0.009, 0.013, e)); }
  if (kind == 16) { return FP_JACKET.z * 0.5 * cos(uv.y / FP_JACKET.y * 6.2831853); }
  return 0.0;
}
`;
export { KIND, MATS, SPLIT, TABLE, WGSL, cavity, form, height, kindOf, layout };
