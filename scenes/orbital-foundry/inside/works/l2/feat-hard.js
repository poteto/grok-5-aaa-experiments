const VERSION = 1,
  SPLIT = 0.005,
  MARK = 0.25,
  MARK_ALL = 0.375,
  HULL = {
    r: 4.38,
    ring: 1.83,
    seg: (2 * Math.PI * 4.38) / 6,
    w: (2 * Math.PI * 4.38) / 90,
    h: 0.915,
    clear: [0.046, 0.066],
    land: 0.03,
    rib: 0.028,
    depth: 0.008,
    bolt: 0.0065,
    pitch: 0.09,
  },
  PLATE = {
    cell: 0.5,
    cellBack: 0.32,
    land: 0.042,
    inset: 0.025,
    pitch: 0.1,
    bolt: 0.0075,
    seam: 0.0035,
    depth: 0.006,
    groove: 0.003,
  },
  DECK = { y: -0.018, pitch: 0.1, beam: 0.9, flange: 0.075, depth: 0.025, r: 4.26 },
  PANELS = new Set(['panel', 'panelG', 'panelD', 'leaf', 'panelS', 'panelM']),
  STEELS = new Set(['steel', 'steelD', 'alu']),
  cl = (x, a, b) => Math.min(b, Math.max(a, x)),
  fr = (x) => x - Math.floor(x),
  ss = (a, b, x) => {
    const t = cl((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
  rnd = (x) => Math.floor(x + 0.5),
  rbox = (x, y, hx, hy, r) => {
    const qx = Math.abs(x) - hx + r,
      qy = Math.abs(y) - hy + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  },
  smax = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  };
function hash(a, b, c) {
  let x = (Math.imul(a | 0, 2376512323) ^ Math.imul(b | 0, 3625334849) ^ Math.imul(c | 0, 3407524639)) >>> 0;
  return (
    (x = Math.imul(x ^ (x >>> 16), 2146121005) >>> 0),
    (x = Math.imul(x ^ (x >>> 15), 2221713035) >>> 0),
    (x = (x ^ (x >>> 16)) >>> 0),
    (x >>> 8) / 16777216
  );
}
const seedId = (s) => Math.floor(cl(s || 0, 0, 1) * 4095 + 0.01),
  dome = (l, R) => Math.sqrt(Math.max(1 - l * l, 0)) * R * 0.45,
  pocket = (f, d, w) => -d * (1 - ss(-w, 0.002, f)),
  HW = HULL.w,
  HH = HULL.h,
  HX = HW / 2 - HULL.clear[0] - HULL.land,
  HY = HH / 2 - HULL.clear[1] - HULL.land,
  HP = HY / 2,
  HF = HP - HULL.rib;
function hullVariant(i, j, k) {
  const g = hash(Math.floor(i / 3), j, 11),
    o = hash(i, j, 20 + k);
  if (g < 0.1) return 3;
  if (o < 0.12) return 4;
  const v = Math.floor(hash(Math.floor(i / 3), j, 12) * 4);
  return [0, 1, 2, 5][o > 0.85 ? (v + 1) % 4 : v];
}
function hullField(x, y, v) {
  if (v === 3) return 1;
  let f = rbox(x, y, HX, HF, v === 0 ? 0.03 : 0.018);
  if (v === 1) f = smax(f, 0.011 - Math.abs(y), 0.016);
  else if (v === 2) {
    const n = Math.hypot(HX, HF);
    f = smax(f, 0.01 - Math.abs(x * HF - y * HX) / n, 0.016);
  } else if (v === 4) ((f = smax(f, 0.03 - Math.hypot(x, y), 0.012)), (f = smax(f, 0.008 - Math.abs(y), 0.012)));
  else if (v === 5) {
    const n = Math.hypot(HX, HF * 0.5),
      yy = Math.abs(y) - HF * 0.5;
    ((f = smax(f, 0.009 - Math.abs(Math.abs(x) * HF * 0.5 - yy * HX) / n, 0.014)),
      (f = smax(f, 0.009 - Math.abs(y), 0.014)));
  }
  return f;
}
function hull(u, v) {
  const fx = u / HW - 0.5,
    fy = v / HH,
    i = Math.floor(fx),
    j = Math.floor(fy),
    x = (fx - i - 0.5) * HW,
    y = (fy - j - 0.5) * HH,
    k = y > 0 ? 1 : 0,
    ly = y - (k ? HP : -HP),
    variant = hullVariant(i, j, k),
    f = hullField(x, ly, variant),
    bx = Math.sign(x || 1) * (HX + HULL.land / 2),
    by = cl(rnd(y / HULL.pitch), -3, 3) * HULL.pitch,
    bd = Math.hypot(x - bx, y - by),
    weld = variant === 3 ? Math.abs(x) : 9;
  return {
    i,
    j,
    k,
    x,
    y,
    lx: x,
    ly,
    variant,
    f,
    bolt: [u - x + bx, v - y + by],
    boltR: HULL.bolt,
    bd,
    weld,
    h: pocket(f, HULL.depth, 0.012),
    hb: dome(bd / HULL.bolt, HULL.bolt),
  };
}
function plateGrid(ext, mat) {
  if (!ext) return null;
  const [w, h] = ext,
    mn = Math.min(w, h),
    steel = STEELS.has(mat);
  if (!(w > 0 && h > 0) || !(steel ? mn > 0.3 : PANELS.has(mat) && mn > 0.18)) return null;
  const back = mat === 'panelM' && mn > 0.42,
    c = back ? PLATE.cellBack : PLATE.cell,
    nx = Math.max(rnd(w / c), 1),
    ny = Math.max(rnd(h / c), 1),
    cw = w / nx,
    ch = h / ny,
    sc = cl(Math.min(cw, ch) / 0.4, 0.6, 1);
  return { nx, ny, cw, ch, sc, back, steel };
}
function plateVariant(i, j, seed, back) {
  const s = seedId(seed),
    g = Math.floor(hash(s, 7, 31) * 6),
    v = hash(i, j, s + 5e3) < 0.7 ? g : Math.floor(hash(i, j, s + 9e3) * 6);
  return back && v === 3 ? 0 : v;
}
function plateField(x, y, cw, ch, sc, v) {
  const hx = cw / 2 - PLATE.land * sc,
    hy = ch / 2 - PLATE.land * sc,
    r = 0.02 * sc;
  let f = rbox(x, y, hx, hy, r);
  const long = hx >= hy,
    a = long ? x : y,
    b = long ? y : x,
    ha = long ? hx : hy,
    hb = long ? hy : hx;
  if (v === 1) f = smax(f, 0.014 * sc - Math.abs(a), 0.02 * sc);
  else if (v === 2) f = smax(f, -rbox(x, y, hx * 0.55, hy * 0.5, r), 0.01 * sc);
  else if (v === 3) f = Math.abs(f + 0.008 * sc) - 0.006 * sc;
  else if (v === 4) {
    const p = (2 * hb) / 3,
      q = (fr((b + hb) / p) - 0.5) * p;
    f = smax(f, Math.abs(q) - p * 0.5 + 0.009 * sc, 0.012 * sc);
  } else if (v === 5) {
    const n = Math.hypot(ha, hb);
    f = smax(f, 0.012 * sc - Math.abs(Math.abs(a) * hb - Math.abs(b) * ha) / n, 0.018 * sc);
  }
  return f;
}
function plate(u, v, ext, seed, mat) {
  const G = plateGrid(ext, mat);
  if (!G) return null;
  const { nx, ny, cw, ch, sc } = G,
    i = cl(Math.floor(u / cw), 0, nx - 1),
    j = cl(Math.floor(v / ch), 0, ny - 1),
    cx = (i + 0.5) * cw,
    cy = (j + 0.5) * ch,
    x = u - cx,
    y = v - cy,
    variant = plateVariant(i, j, seed, G.back),
    f = plateField(x, y, cw, ch, sc, variant),
    ix = cw / 2 - PLATE.inset * sc,
    iy = ch / 2 - PLATE.inset * sc,
    sx = (2 * ix) / Math.max(rnd((2 * ix) / (PLATE.pitch * sc)), 1),
    sy = (2 * iy) / Math.max(rnd((2 * iy) / (PLATE.pitch * sc)), 1),
    ax = Math.sign(x || 1) * ix,
    ay = cl(rnd((y + iy) / sy) * sy - iy, -iy, iy),
    by = Math.sign(y || 1) * iy,
    bx = cl(rnd((x + ix) / sx) * sx - ix, -ix, ix),
    d1 = Math.hypot(x - ax, y - ay),
    d2 = Math.hypot(x - bx, y - by),
    one = d1 < d2,
    bd = one ? d1 : d2,
    e = Math.min(cw / 2 - Math.abs(x), ch / 2 - Math.abs(y)),
    R = PLATE.bolt * sc,
    h =
      pocket(f, PLATE.depth * sc, 0.012 * sc) -
      PLATE.groove * (1 - ss(PLATE.seam * sc, PLATE.seam * sc + 0.006 * sc, e));
  return {
    ...G,
    i,
    j,
    x,
    y,
    variant,
    f,
    e,
    bolt: [cx + (one ? ax : bx), cy + (one ? ay : by)],
    boltR: R,
    bd,
    h,
    hb: dome(bd / R, R),
  };
}
function grate(x, z) {
  const gx = x / 0.1,
    gy = z / 0.1,
    s = [gy * 1.1547005, gx + gy * 0.5773503, gx - gy * 0.5773503];
  let t = 1e-30;
  for (const q of s) {
    const f = fr(q);
    t += Math.exp((-Math.min(f, 1 - f) * 0.0866) / 0.005);
  }
  return -0.005 * Math.log(t) - 0.0115;
}
function beam(x, z) {
  let m = 9;
  for (const q of [x, x * 0.5 + z * 0.866, x * 0.5 - z * 0.866])
    m = Math.min(m, Math.abs((fr(q / 0.9 + 0.5) - 0.5) * 0.9));
  return m;
}
function deck(x, z) {
  const bd = beam(x, z),
    f = Math.min(grate(x, z), bd - DECK.flange);
  return { f, bd, h: -DECK.depth * ss(-0.006, 0.002, f) };
}
function family(at = {}) {
  const m = at.mat || at.part,
    k = at.kind;
  return m === 'hull' || k === 'hull' || k === 12
    ? 'hull'
    : m === 'grate'
      ? 'deck'
      : (at.aux || 0) > 0.5 || at.curved
        ? null
        : plateGrid(at.ext, m)
          ? 'plate'
          : null;
}
function height(u, v, at = {}) {
  const F2 = family(at);
  if (F2 === 'deck') return deck(u, v).h;
  const o = F2 === 'hull' ? hull(u, v) : F2 === 'plate' ? plate(u, v, at.ext, at.seed, at.mat || at.part) : null;
  return o ? o.h + (at.bolts ? o.hb : 0) : 0;
}
function fasteners(rect, at = {}) {
  const F2 = family(at),
    out = [],
    [u0, v0, u1, v1] = rect,
    add = (u, v, r) => {
      u >= u0 && u < u1 && v >= v0 && v < v1 && out.push([u, v, r]);
    };
  if (F2 === 'hull')
    for (let i = Math.floor(u0 / HW - 0.5); i <= Math.floor(u1 / HW - 0.5); i++)
      for (let j = Math.floor(v0 / HH); j <= Math.floor(v1 / HH); j++)
        for (const s of [-1, 1])
          for (let n = -3; n <= 3; n++)
            add((i + 1) * HW + s * (HX + HULL.land / 2), (j + 0.5) * HH + n * HULL.pitch, HULL.bolt);
  else if (F2 === 'plate') {
    const { nx, ny, cw, ch, sc } = plateGrid(at.ext, at.mat || at.part),
      ix = cw / 2 - PLATE.inset * sc,
      iy = ch / 2 - PLATE.inset * sc,
      R = PLATE.bolt * sc,
      mx = Math.max(rnd((2 * ix) / (PLATE.pitch * sc)), 1),
      my = Math.max(rnd((2 * iy) / (PLATE.pitch * sc)), 1);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const cx = (i + 0.5) * cw,
          cy = (j + 0.5) * ch;
        for (let a = 0; a <= mx; a++) for (const s of [-1, 1]) add(cx - ix + (2 * ix * a) / mx, cy + s * iy, R);
        for (let b = 1; b < my; b++) for (const s of [-1, 1]) add(cx + s * ix, cy - iy + (2 * iy * b) / my, R);
      }
  }
  return out;
}
function mark(g, v0 = 0, v1 = g.nv, all = !1) {
  for (let i = v0; i < v1; i++) g.f[i * 16 + 14] < 0.5 && (g.f[i * 16 + 14] = all ? 0.375 : 0.25);
  return g;
}
function carry(c) {
  return ((globalThis.__featHard ||= { carry: [] }).carry.push({ from: 0.5, ...c }), c);
}
function layout() {
  return [
    HW,
    HH,
    HX,
    HF,
    HP,
    HULL.depth,
    HULL.bolt,
    HULL.pitch,
    PLATE.cell,
    PLATE.cellBack,
    PLATE.land,
    PLATE.inset,
    PLATE.pitch,
    PLATE.bolt,
    PLATE.seam,
    PLATE.depth,
    DECK.pitch,
    DECK.beam,
    DECK.flange,
    DECK.depth,
    0.005,
    0.25,
    0.375,
    1,
  ];
}
const F = (v) => (+v).toFixed(7),
  WGSL = `
const fh_HW = ${F(HW)}; const fh_HH = ${F(HH)}; const fh_HX = ${F(HX)}; const fh_HF = ${F(HF)}; const fh_HP = ${F(HP)};
fn fh_hash(a: i32, b: i32, c: i32) -> f32 {
  var x = (bitcast<u32>(a) * 0x8da6b343u) ^ (bitcast<u32>(b) * 0xd8163841u) ^ (bitcast<u32>(c) * 0xcb1ab31fu);
  x = (x ^ (x >> 16u)) * 0x7feb352du; x = (x ^ (x >> 15u)) * 0x846ca68bu; x = x ^ (x >> 16u);
  return f32(x >> 8u) / 16777216.0;
}
fn fh_rnd(x: f32) -> f32 { return floor(x + 0.5); }
fn fh_rbox(p: vec2f, h: vec2f, r: f32) -> f32 { let q = abs(p) - h + r; return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r; }
fn fh_smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
fn fh_pocket(f: f32, d: f32, w: f32) -> f32 { return -d * (1.0 - smoothstep(-w, 0.002, f)); }
fn fh_dome(l: f32, R: f32) -> f32 { return sqrt(max(1.0 - l * l, 0.0)) * R * 0.45; }
fn fh_hullVar(i: i32, j: i32, k: i32) -> i32 {
  let gi = i32(floor(f32(i) / 3.0 + 0.01));
  let g = fh_hash(gi, j, 11); let o = fh_hash(i, j, 20 + k);
  if (g < 0.1) { return 3; }
  if (o < 0.12) { return 4; }
  var v = i32(fh_hash(gi, j, 12) * 4.0); if (o > 0.85) { v = (v + 1) % 4; }
  return select(v, 5, v == 3);
}
fn fh_hullField(p: vec2f, v: i32) -> f32 {
  if (v == 3) { return 1.0; }
  var f = fh_rbox(p, vec2f(fh_HX, fh_HF), select(0.018, 0.03, v == 0));
  if (v == 1) { f = fh_smax(f, 0.011 - abs(p.y), 0.016); }
  else if (v == 2) { f = fh_smax(f, 0.010 - abs(p.x * fh_HF - p.y * fh_HX) / length(vec2f(fh_HX, fh_HF)), 0.016); }
  else if (v == 4) { f = fh_smax(f, 0.030 - length(p), 0.012); f = fh_smax(f, 0.008 - abs(p.y), 0.012); }
  else if (v == 5) { let yy = abs(p.y) - fh_HF * 0.5; f = fh_smax(f, 0.009 - abs(abs(p.x) * fh_HF * 0.5 - yy * fh_HX) / length(vec2f(fh_HX, fh_HF * 0.5)), 0.014); f = fh_smax(f, 0.009 - abs(p.y), 0.014); }
  return f;
}
// x, y: position in the bay from its centre; z: field distance; w: variant. Then bolt offset.
struct FhS { p: vec2f, l: vec2f, f: f32, v: i32, b: vec2f, R: f32, e: f32, h: f32, id: vec2i, sc: f32, cs: vec2f };
fn fh_hull(uv: vec2f) -> FhS {
  var o: FhS; let cs = vec2f(fh_HW, fh_HH);
  let fc = vec2f(uv.x / cs.x - 0.5, uv.y / cs.y); let id = floor(fc);
  o.id = vec2i(id); o.cs = cs; o.sc = 1.0; o.p = (fc - id - 0.5) * cs;
  let k = select(0, 1, o.p.y > 0.0);
  o.l = vec2f(o.p.x, o.p.y - select(-fh_HP, fh_HP, k == 1));
  o.v = fh_hullVar(o.id.x, o.id.y, k); o.f = fh_hullField(o.l, o.v);
  o.b = o.p - vec2f(select(1.0, -1.0, o.p.x < 0.0) * (fh_HX + ${F(HULL.land / 2)}), clamp(fh_rnd(o.p.y / ${F(HULL.pitch)}), -3.0, 3.0) * ${F(HULL.pitch)});
  o.R = ${F(HULL.bolt)}; o.e = cs.y * 0.5 - ${F(HULL.clear[1] + 0.004)} - abs(o.p.y);
  o.h = fh_pocket(o.f, ${F(HULL.depth)}, 0.012);
  return o;
}
fn fh_plateVar(i: i32, j: i32, s: i32, back: bool) -> i32 {
  var v = i32(fh_hash(s, 7, 31) * 6.0);
  if (fh_hash(i, j, s + 5000) >= 0.7) { v = i32(fh_hash(i, j, s + 9000) * 6.0); }
  return select(v, 0, back && v == 3);
}
fn fh_plateField(p: vec2f, cs: vec2f, sc: f32, v: i32) -> f32 {
  let h = cs * 0.5 - ${F(PLATE.land)} * sc; let r = 0.02 * sc;
  var f = fh_rbox(p, h, r);
  let lg = h.x >= h.y; let q = select(p.yx, p, lg); let hq = select(h.yx, h, lg);
  if (v == 1) { f = fh_smax(f, 0.014 * sc - abs(q.x), 0.02 * sc); }
  else if (v == 2) { f = fh_smax(f, -fh_rbox(p, h * vec2f(0.55, 0.5), r), 0.01 * sc); }
  else if (v == 3) { f = abs(f + 0.008 * sc) - 0.006 * sc; }
  else if (v == 4) { let pt = 2.0 * hq.y / 3.0; let t = (fract((q.y + hq.y) / pt) - 0.5) * pt; f = fh_smax(f, abs(t) - pt * 0.5 + 0.009 * sc, 0.012 * sc); }
  else if (v == 5) { let a = abs(q); f = fh_smax(f, 0.012 * sc - abs(a.x * hq.y - a.y * hq.x) / length(hq), 0.018 * sc); }
  return f;
}
//                                                                
fn fh_plate(uv: vec2f, ext: vec2f, s: i32, mode: i32) -> FhS {
  var o: FhS;
  let back = mode == 1 && min(ext.x, ext.y) > 0.42;
  let n = max(floor(ext / select(${F(PLATE.cell)}, ${F(PLATE.cellBack)}, back) + 0.5), vec2f(1.0));
  let cs = ext / n; let sc = clamp(min(cs.x, cs.y) / 0.4, 0.6, 1.0);
  let id = clamp(floor(uv / cs), vec2f(0.0), n - 1.0);
  o.id = vec2i(id); o.cs = cs; o.sc = sc; o.p = uv - (id + 0.5) * cs; o.l = o.p;
  o.v = fh_plateVar(o.id.x, o.id.y, s, back); o.f = fh_plateField(o.p, cs, sc, o.v);
  let ins = cs * 0.5 - ${F(PLATE.inset)} * sc;
  let st = 2.0 * ins / max(floor(2.0 * ins / (${F(PLATE.pitch)} * sc) + 0.5), vec2f(1.0));
  let sg = select(vec2f(1.0), vec2f(-1.0), o.p < vec2f(0.0));
  let cc = clamp(floor((o.p + ins) / st + 0.5) * st - ins, -ins, ins);
  let b1 = o.p - vec2f(sg.x * ins.x, cc.y); let b2 = o.p - vec2f(cc.x, sg.y * ins.y);
  o.b = select(b2, b1, dot(b1, b1) < dot(b2, b2)); o.R = ${F(PLATE.bolt)} * sc;
  let ed = cs * 0.5 - abs(o.p); o.e = min(ed.x, ed.y);
  o.h = fh_pocket(o.f, ${F(PLATE.depth)} * sc, 0.012 * sc) - ${F(PLATE.groove)} * (1.0 - smoothstep(${F(PLATE.seam)} * sc, ${F(PLATE.seam + 0.006)} * sc, o.e));
  return o;
}
fn fh_grate(p: vec2f) -> f32 {
  let g = p / 0.1; let f = fract(vec3f(g.y * 1.1547005, g.x + g.y * 0.5773503, g.x - g.y * 0.5773503));
  let s = exp(-min(f, 1.0 - f) * 0.0866 / 0.005); return -0.005 * log(s.x + s.y + s.z + 1e-30) - 0.0115;
}
fn fh_beam(p: vec2f) -> f32 {
  let b = abs((fract(vec3f(p.x, p.x * 0.5 + p.y * 0.866, p.x * 0.5 - p.y * 0.866) / 0.9 + 0.5) - 0.5) * 0.9);
  return min(b.x, min(b.y, b.z));
}
fn fh_deck(p: vec2f) -> f32 { return -${F(DECK.depth)} * smoothstep(-0.006, 0.002, min(fh_grate(p), fh_beam(p) - ${F(DECK.flange)})); }
//                                                                                                      
fn feat_hard(uv: vec2f, fam: i32, ext: vec2f, seed: f32, bolts: f32) -> f32 {
  if (fam == 4) { return fh_deck(uv); }
  var o: FhS;
  if (fam == 0) { o = fh_hull(uv); } else { o = fh_plate(uv, ext, i32(floor(clamp(seed, 0.0, 1.0) * 4095.0 + 0.01)), fam - 1); }
  return o.h + select(0.0, fh_dome(length(o.b) / o.R, o.R), bolts > 0.5);
}
`;
export {
  DECK,
  HULL,
  MARK,
  MARK_ALL,
  PLATE,
  SPLIT,
  VERSION,
  WGSL,
  beam,
  carry,
  deck,
  family,
  fasteners,
  grate,
  hash,
  height,
  hull,
  hullField,
  hullVariant,
  layout,
  mark,
  plate,
  plateField,
  plateGrid,
  plateVariant,
  seedId,
};
