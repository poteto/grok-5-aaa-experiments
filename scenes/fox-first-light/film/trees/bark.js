import { shader, FULLSCREEN_VS, generateMips } from '../../engine/gpu.js';

const BAKE =
  FULLSCREEN_VS +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> P: vec4f; // x = layer, y = size

fn h21(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn h22(p: vec2f) -> vec2f { var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
fn h31(p: vec3f) -> f32 { var p3 = fract(p * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }

// periodic value noise; per = integer period in cells
fn pn(p: vec2f, per: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = h21(i - per * floor(i / per));
  let b = h21((i + vec2f(1, 0)) - per * floor((i + vec2f(1, 0)) / per));
  let c = h21((i + vec2f(0, 1)) - per * floor((i + vec2f(0, 1)) / per));
  let d = h21((i + vec2f(1, 1)) - per * floor((i + vec2f(1, 1)) / per));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn pfbm(p: vec2f, per: vec2f, oct: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var pr = per; var n = 0.0;
  for (var i = 0; i < oct; i++) { s += a * pn(q, pr); n += a; q = q * 2.0; pr = pr * 2.0; a *= 0.5; }
  return s / n;
}
// periodic worley: returns (F1, F2, cellhash)
fn pworley(p: vec2f, per: vec2f) -> vec3f {
  let i = floor(p); let f = fract(p);
  var d1 = 8.0; var d2 = 8.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y));
    let c = i + g; let cw = c - per * floor(c / per);
    let o = h22(cw);
    let r = g + o - f;
    let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(cw + 17.0); } else if (d < d2) { d2 = d; }
  } }
  return vec3f(sqrt(d1), sqrt(d2), id);
}

struct Out { @location(0) a: vec4f, @location(1) b: vec4f };

// ---------- white bark ----------
// Tile covers 0.6 m x 0.6 m of trunk surface. u around, v up. age: 0 young, 0.5 mature, 1 old.
const TEXEL: f32 = 0.6 / 1024.0;
fn wrapC(c: vec2f, per: vec2f) -> vec2f { return c - per * floor(c / per); }
// hard edge with one texel of antialiasing; d in metres, negative inside
fn edgeAA(d: f32) -> f32 { return clamp(0.5 - d / (TEXEL * 1.2), 0.0, 1.0); }

// One population of lenticels. Returns (mask, lip, tone).
// cols x rows cells per tile; len and th are half extents in metres.
fn lenticels(uv: vec2f, cols: f32, rows: f32, keep: f32, len: vec2f, th: vec2f, seed: f32, rag: f32) -> vec3f {
  let per = vec2f(cols, rows);
  let cell = vec2f(0.6) / per;
  let q = uv * per;
  let ci = floor(q);
  var o = vec3f(0.0);
  let wob = (pn(uv * vec2f(24.0, 48.0), vec2f(24.0, 48.0)) - 0.5) * 0.0035 + (pn(uv * vec2f(180.0, 240.0), vec2f(180.0, 240.0)) - 0.5) * rag;
  for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
    let c = ci + vec2f(f32(dx), f32(dy));
    let cw = wrapC(c, per);
    let r1 = h22(cw + seed);
    let r2 = h22(cw * 1.37 + seed + 5.3);
    // lenticels gather in loose patches and leave clean stretches between
    let cl = pn(cw / per * vec2f(3.0, 7.0) + seed, vec2f(3.0, 7.0));
    let r3 = h22(cw * 0.71 + seed + 21.7);
    // rows differ in density, and each row sits off its grid line
    let rowK = h21(vec2f(cw.y, seed + 13.0));
    if (r2.x > keep * clamp(-0.1 + 2.2 * cl, 0.15, 1.6) * (0.55 + 0.9 * rowK)) { continue; }
    let rowOff = h21(vec2f(cw.y, seed + 7.0));
    let ctr = c + vec2f(fract(r1.x + rowOff), clamp(0.5 + (rowK - 0.5) * 0.5 + (r1.y - 0.5) * 0.7, 0.0, 1.0));
    // mostly short slits, a few long ones; denser patches carry longer slits
    let hl = min(mix(len.x, len.y, pow(r2.y, 2.6)) * (0.8 + 0.45 * cl), cell.x);
    var d = (q - ctr) * cell;
    if (abs(d.x) > hl + 0.002 || abs(d.y) > th.y * 2.0 + 0.012) { continue; }
    let ht = mix(th.x, th.y, clamp(0.6 * r3.x + 0.4 * r2.y, 0.0, 1.0));
    let tilt = (h21(cw + seed + 9.1) - 0.5) * 0.11;
    d.y += d.x * tilt + wob + (d.x * d.x) / hl * (r1.y - 0.5) * 0.14;
    // one end blunter than the other
    let ex = abs(d.x) / hl;
    let skew = clamp(ex * (1.0 + (r3.y - 0.5) * 0.5 * sign(d.x)), 0.0, 1.0);
    // flat-topped slit with pinched ends and an uneven thickness along its length
    let prof = pow(clamp(1.0 - skew * skew * skew, 0.0, 1.0), 0.4 + 0.5 * r3.x);
    var along = 0.55 + 0.9 * pn(vec2f(uv.x * 160.0, cw.y * 3.0 + seed), vec2f(160.0, 512.0));
    // some long slits break in two
    if (r3.y > 0.72 && hl > len.x * 3.0) { along *= smoothstep(0.03, 0.16, abs(d.x / hl - (r3.x - 0.5))); }
    let sd = max(abs(d.y) - ht * prof * along, abs(d.x) - hl);
    let m = edgeAA(sd) * step(ex, 1.0);
    if (m > o.x) { o.x = m; o.z = r1.y; }
    o.y = max(o.y, (1.0 - smoothstep(0.0, ht * 0.8 + 0.0008, sd)) * step(ex, 1.05));
  } }
  return o;
}

fn peelTilt(r: vec2f) -> f32 { return (fract(r.y * 7.7) - 0.5) * 0.12; }

fn whiteBark(uv: vec2f, age: f32) -> Out {
  let sd = age * 23.0;
  let big = pfbm(uv * vec2f(3.0, 4.0) + sd, vec2f(3.0, 4.0), 3);
  // betulin white: 0.55-0.75 linear, slightly warm, clearly below fresh snow
  let mid = pfbm(uv * vec2f(8.0, 16.0) + sd, vec2f(8.0, 16.0), 3);
  var col = vec3f(0.67, 0.655, 0.62) * (0.91 + 0.15 * big);
  col = mix(col, col * vec3f(1.02, 0.96, 0.92), smoothstep(0.45, 0.7, mid) * 0.6);
  let grey = smoothstep(0.55, 0.75, pfbm(uv * vec2f(5.0, 9.0) + 3.7 + sd, vec2f(5.0, 9.0), 4));
  col = mix(col, vec3f(0.47, 0.46, 0.44), grey * (0.15 + 0.45 * age));
  col = mix(col * vec3f(1.0, 0.95, 0.9), col, smoothstep(0.0, 0.5, age));
  col *= mix(1.0, 0.93, smoothstep(0.5, 1.0, age));
  var h = 0.5;
  var rough = 0.6;
  var cav = 1.0;

  // fine horizontal papery striations
  let stri = pn(uv * vec2f(5.0, 150.0) + sd, vec2f(5.0, 150.0));
  let stri2 = pn(uv * vec2f(18.0, 400.0), vec2f(18.0, 400.0));
  h += (stri - 0.5) * 0.05 + (stri2 - 0.5) * 0.03;
  col *= 0.96 + 0.07 * stri;

  // sheets of outer bark: broad horizontal bands of slightly different tone with crisp torn edges
  let bandN = 9.0;
  let bw = (pfbm(uv * vec2f(6.0, 12.0) + sd, vec2f(6.0, 12.0), 3) - 0.5) * 0.5 + (pn(uv * vec2f(90.0, 60.0), vec2f(90.0, 60.0)) - 0.5) * 0.04;
  let by = uv.y * bandN + bw;
  let bi = floor(by) - bandN * floor(floor(by) / bandN);
  let bt = h21(vec2f(bi, sd + 3.0));
  let seg = smoothstep(0.45, 0.5, pfbm(uv * vec2f(4.0, 9.0) + sd + 4.0, vec2f(4.0, 9.0), 2));
  col *= mix(vec3f(1.0), mix(vec3f(0.93, 0.92, 0.91), vec3f(1.03, 1.0, 0.97), bt), seg);
  let bEdge = (1.0 - smoothstep(0.0, 0.025, fract(by))) * seg;
  col *= 1.0 - bEdge * 0.12;
  h += seg * (bt - 0.5) * 0.08;

  // papery peeling: a torn window of salmon inner bark with a lifted, curled flap on one side
  let pper = vec2f(3.0, 10.0);
  let pcell = vec2f(0.6) / pper;
  let pq = uv * pper;
  let pc = floor(pq);
  var peel = 0.0; var flap = 0.0; var flapT = 0.0; var psh = 0.0; var ptone = 0.0;
  let tear = (pfbm(uv * vec2f(16.0, 40.0) + sd, vec2f(16.0, 40.0), 3) - 0.5);
  let tear2 = (pn(uv * vec2f(60.0, 300.0), vec2f(60.0, 300.0)) - 0.5) + (pn(uv * vec2f(200.0, 300.0), vec2f(200.0, 300.0)) - 0.5) * 0.5;
  let pKeep = mix(0.12, 0.34, smoothstep(0.0, 0.5, age)) - 0.04 * smoothstep(0.5, 1.0, age);
  for (var dy = -1; dy <= 1; dy++) { for (var dx = -1; dx <= 1; dx++) {
    let c = pc + vec2f(f32(dx), f32(dy));
    let cw = wrapC(c, pper);
    let r = h22(cw + 71.0 + sd);
    if (r.x > pKeep) { continue; }
    let r2 = h22(cw + 17.0 + sd);
    let ctr = c + vec2f(r.y, 0.3 + 0.4 * r2.x);
    var d = (pq - ctr) * pcell;
    let hl = 0.03 + 0.075 * r2.y;
    let hh = 0.011 + 0.018 * h21(cw + 5.0 + sd);
    if (abs(d.x) > hl * 1.3 || abs(d.y) > hh * 3.0) { continue; }
    let flip = select(1.0, -1.0, r2.x < 0.35);
    d.y = d.y * flip + tear * 0.006 + tear2 * 0.002 + d.x * (peelTilt(r) );
    let ex = abs(d.x) / hl;
    let prof = pow(clamp(1.0 - ex * ex * ex, 0.0, 1.0), 0.7);
    let top = hh * prof * (0.8 + tear * 0.8);
    let bot = -hh * prof * (1.0 + tear);
    let m = edgeAA(max(max(d.y - top, bot - d.y), abs(d.x) - hl));
    if (m > peel) { peel = m; ptone = r.y; }
    // flap hangs from the upper edge over part of the window
    let fh = hh * 0.9 * prof * (0.7 + 0.8 * pn(vec2f(uv.x * 30.0, cw.y), vec2f(30.0, 64.0)));
    let fm = edgeAA(max(max(d.y - top, (top - fh) - d.y), abs(d.x) - hl * 0.95)) * step(0.0005, fh);
    if (fm > flap) { flap = fm; flapT = clamp((top - d.y) / max(fh, 1e-4), 0.0, 1.0); }
    let below = (top - fh) - d.y;
    psh = max(psh, step(0.0, below) * (1.0 - smoothstep(0.0, 0.012 * prof + 1e-4, below)) * m);
  } }
  let inner = mix(vec3f(0.58, 0.42, 0.32), vec3f(0.62, 0.51, 0.42), ptone) * (0.92 + 0.14 * stri);
  col = mix(col, inner, peel * 0.9);
  col *= 1.0 - psh * 0.55;
  h -= peel * 0.12;
  cav -= psh * 0.3;

  // lenticels: thin, crisp, horizontal. Girth growth stretches them as the tree ages.
  let g = 0.9 + age * 0.6;
  let l0 = lenticels(uv, 16.0, 72.0, mix(0.65, 0.55, age), vec2f(0.0025, 0.018) * g, vec2f(0.0006, 0.0012), 3.0 + sd, 0.0003);
  let l1 = lenticels(uv, 8.0, 40.0, mix(0.45, 0.65, age), vec2f(0.005, 0.036) * g, vec2f(0.0010, 0.0022) * (0.85 + 0.3 * age), 11.0 + sd, 0.0005);
  let l2 = lenticels(uv, 5.0, 20.0, mix(0.22, 0.75, age), vec2f(0.010, 0.06) * g, vec2f(0.0018, 0.004), 29.0 + sd, 0.0010);
  let bcrust = pfbm(uv * vec2f(70.0, 110.0), vec2f(70.0, 110.0), 3);
  let lent = max(max(l0.x * 0.8, l1.x * 0.95), l2.x);
  let lip = max(max(l0.y * 0.5, l1.y), l2.y) * (1.0 - lent);
  let lcol = mix(vec3f(0.04, 0.036, 0.033), vec3f(0.11, 0.095, 0.085), fract(l0.z + l1.z + l2.z) * 0.9);
  col *= 1.0 - lip * 0.08;
  col = mix(col, lcol * (0.8 + 0.5 * bcrust), lent * (1.0 - peel * 0.6));
  h += lip * 0.12 - lent * 0.18;
  rough = mix(rough, 0.9, lent);

  // older bark: lenticel rows grown together into short ragged dark patches
  if (age > 0.2) {
    let l3 = lenticels(uv, 5.0, 12.0, 0.6 * age, vec2f(0.02, 0.08), vec2f(0.0035, 0.009) * (0.7 + 0.5 * age), 47.0 + sd, 0.004);
    let ragp = pfbm(uv * vec2f(40.0, 120.0) + sd, vec2f(40.0, 120.0), 3);
    let bm = l3.x * smoothstep(0.36, 0.40, ragp + 0.1 * (1.0 - l3.y));
    col = mix(col, vec3f(0.045, 0.041, 0.038) * (0.6 + 1.3 * bcrust), bm * 0.95);
    h += bm * (bcrust - 0.4) * 0.6;
    rough = mix(rough, 0.92, bm);
    cav -= bm * 0.2;
  }

  // the curled flap lies over everything: bright outer face, shaded where it rolls under
  let fcol = mix(vec3f(0.78, 0.76, 0.72), vec3f(0.55, 0.46, 0.39), flapT * flapT);
  col = mix(col, fcol, flap);
  h += flap * (0.14 + 0.3 * sin(flapT * 2.6));
  rough = mix(rough, 0.7, flap);

  var o: Out;
  o.a = vec4f(col, clamp(h, 0.0, 1.0));
  o.b = vec4f(0.0, 0.0, rough, cav - lent * 0.1);
  return o;
}

// ---------- rough base bark: long vertical irregular fissures ----------
// Tile covers 0.6 m around x 1.8 m up the trunk (shader scales v accordingly).
// Ridges are vertically elongated Voronoi cells (3-5 cm wide, 20-40 cm tall) in a warped domain, so
// fissures run mostly up the trunk, split and merge at shallow angles. Some cell edges are closed
// so neighbouring segments fuse into longer ridges.

// periodic 1D value noise in [0,1]
fn pn1(x: f32, per: f32, seed: f32) -> f32 {
  let i = floor(x); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  let a = h21(vec2f(i - per * floor(i / per), seed));
  let b = h21(vec2f((i + 1.0) - per * floor((i + 1.0) / per), seed));
  return mix(a, b, u);
}

struct VCell { edge: f32, edge2: f32, id: f32, id2: f32, local: vec2f, edgeOpen: f32, vert: f32 };

// Elongated voronoi. p in cell units; aspect = cell height / cell width in metres.
fn ridgeCells(p: vec2f, per: vec2f, aspect: f32, seed: f32, closeP: f32) -> VCell {
  let i = floor(p); let f = fract(p);
  var d1 = 1e9; var d2 = 1e9;
  var r1 = vec2f(0.0); var r2 = vec2f(0.0);
  var c1 = vec2f(0.0); var c2 = vec2f(0.0);
  var pts: array<vec2f, 25>;
  var ids: array<vec2f, 25>;
  var k = 0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let g = vec2f(f32(x), f32(y));
    let c = i + g; let cw = c - per * floor(c / per);
    let o = h22(cw + seed);
    // stagger columns so ridges interleave
    let stag = 0.5 * (cw.x - 2.0 * floor(cw.x * 0.5));
    let r = g + vec2f(0.5 + (o.x - 0.5) * 0.7, 0.5 + (o.y - 0.5) * 0.8 + stag * 0.5 - 0.25) - f;
    pts[k] = r; ids[k] = cw; k++;
    let d = dot(r, r);
    if (d < d1) { d2 = d1; r2 = r1; c2 = c1; d1 = d; r1 = r; c1 = cw; } else if (d < d2) { d2 = d; r2 = r; c2 = cw; }
  } }
  // metric distance to the nearest open edge (in cell-width units)
  var e = 1e9; var e2 = 1e9; var open = 1.0; var vert = 1.0; var id2 = 0.0;
  let id1 = h21(c1 + seed * 1.3 + 17.0);
  for (var j = 0; j < 25; j++) {
    let r = pts[j];
    let dr = r - r1;
    if (dot(dr, dr) < 1e-6) { continue; }
    // bisector in cell space; convert to metric distance
    let nC = normalize(dr);
    let distC = dot(0.5 * (r1 + r), nC);
    let nM = vec2f(nC.x, nC.y / aspect);
    let distM = distC / length(nM);
    let cw = ids[j];
    let pairH = h21(min(cw, c1) * 1.7 + max(cw, c1) * 3.1 + seed);
    let verticality = abs(nM.x) / length(nM);
    // edges that cross the ridge (horizontal-ish) close more often, fusing segments into long ridges
    let closed = pairH < closeP + (1.0 - verticality) * 0.2;
    let de = select(distM, distM + 0.6, closed);
    if (de < e) { e2 = e; e = de; open = select(1.0, 0.0, closed); vert = verticality; id2 = h21(cw + seed * 1.3 + 17.0); }
    else if (de < e2) { e2 = de; }
  }
  var o: VCell;
  o.edge = e; o.edge2 = e2; o.id = id1; o.id2 = id2; o.local = -r1; o.edgeOpen = open; o.vert = vert;
  return o;
}

fn roughBark(uv: vec2f) -> Out {
  let NX = 14.0; let NY = 8.0;            // 4.3 cm x 22 cm cells
  let aspect = (1.8 / NY) / (0.6 / NX);
  // domain warp: slow wander of ridges plus jagged edges
  let w1 = pfbm(uv * vec2f(4.0, 5.0), vec2f(4.0, 5.0), 3) - 0.5;
  let w2 = pfbm(uv * vec2f(12.0, 14.0) + 7.0, vec2f(12.0, 14.0), 3) - 0.5;
  let w3 = pfbm(uv * vec2f(60.0, 90.0) + 3.0, vec2f(60.0, 90.0), 2) - 0.5;
  let w4 = pfbm(uv * vec2f(5.0, 6.0) + 11.0, vec2f(5.0, 6.0), 2) - 0.5;
  let p = uv * vec2f(NX, NY) + vec2f(w1 * 1.9 + w2 * 0.75 + w3 * 0.3, w4 * 1.0 + w2 * 0.4);
  let c = ridgeCells(p, vec2f(NX, NY), aspect, 3.0, 0.08);

  // fissure width varies along its length and per edge
  let wv = pfbm(uv * vec2f(15.0, 20.0) + 5.0, vec2f(15.0, 20.0), 3);
  let fw = (0.10 + 0.22 * smoothstep(0.3, 0.75, wv)) * mix(0.6, 1.0, c.vert);
  let jag = (pfbm(uv * vec2f(160.0, 240.0), vec2f(160.0, 240.0), 2) - 0.5) * 0.08;
  let ed = c.edge + jag;
  // V-shaped fissure with steep walls, ridge top broadly rounded
  let wall = smoothstep(fw * 0.3, fw + 0.09, ed);
  let dome = smoothstep(fw, fw + 0.45, ed);
  var h = wall * (0.62 + 0.38 * dome);

  // secondary splits inside ridges (shear-lag: new cracks open mid-ridge)
  let p2 = uv * vec2f(NX * 2.0, NY * 2.0) + vec2f(w1 * 3.8 + w2 * 1.5 + w3 * 0.6, w4 * 2.0);
  let c2 = ridgeCells(p2, vec2f(NX * 2.0, NY * 2.0), aspect, 11.0, 0.45);
  let split = (1.0 - smoothstep(0.02, 0.09, c2.edge + jag)) * smoothstep(0.45, 0.65, pfbm(uv * vec2f(8.0, 10.0) + 2.0, vec2f(8.0, 10.0), 2));
  h -= split * 0.35 * wall;

  // longitudinal striations and flaky scales on the ridge
  let stri = pfbm(uv * vec2f(110.0, 18.0) + c.id * 7.0, vec2f(110.0, 18.0), 3);
  let flake = pworley(uv * vec2f(40.0, 70.0) + vec2f(w2 * 2.0, 0.0), vec2f(40.0, 70.0));
  let flakeEdge = smoothstep(0.0, 0.12, flake.y - flake.x);
  let crumb = pfbm(uv * vec2f(90.0, 160.0), vec2f(90.0, 160.0), 3);
  // short transverse cracks across ridges
  let tq = uv.y * 40.0 + c.id * 13.0 + w2 * 3.0;
  let tc = floor(tq);
  let tOn = step(0.58, h21(vec2f(tc - 40.0 * floor(tc / 40.0), c.id * 91.0)));
  let tCrack = (1.0 - smoothstep(0.0, 0.07, abs(fract(tq) - 0.5) + jag)) * tOn * smoothstep(0.1, 0.3, ed);

  h = h * (0.85 + 0.4 * (c.id - 0.5));
  h += wall * ((stri - 0.5) * 0.35 + (flakeEdge - 0.5) * 0.10 * flake.z + (crumb - 0.5) * 0.25);
  h -= tCrack * 0.3;
  h = clamp(h, 0.0, 1.0);

  // colour: near-black fissures, charcoal ridge flanks, a few weathered grey crests
  let tone = pfbm(uv * vec2f(6.0, 8.0) + 21.0, vec2f(6.0, 8.0), 3);
  var col = mix(vec3f(0.010, 0.010, 0.010), vec3f(0.055, 0.053, 0.052), smoothstep(0.1, 0.5, h));
  col = mix(col, vec3f(0.135, 0.132, 0.128), smoothstep(0.45, 0.85, h) * (0.6 + 0.6 * tone));
  col *= 0.78 + 0.44 * crumb;
  col *= 0.82 + 0.36 * c.id;
  let crest = smoothstep(0.7, 0.95, h) * smoothstep(0.5, 0.75, stri);
  col = mix(col, vec3f(0.22, 0.216, 0.21), crest * 0.6);
  let lich = smoothstep(0.66, 0.72, pfbm(uv * vec2f(10.0, 20.0) + 9.0, vec2f(10.0, 20.0), 3)) * dome;
  col = mix(col, vec3f(0.14, 0.15, 0.13), lich * 0.3);

  var o: Out;
  o.a = vec4f(col, h);
  // b.z carries a per-ridge random value used by the shader to end ridges at different heights
  o.b = vec4f(0.0, 0.0, c.id, 0.25 + 0.75 * smoothstep(0.05, 0.75, h));
  return o;
}

@fragment fn fsBake(i: FSOut) -> Out {
  if (P.x < 0.5) { return whiteBark(i.uv, 0.5); }
  if (P.x < 1.5) { return roughBark(i.uv); }
  if (P.x < 2.5) { return whiteBark(i.uv, 0.0); }
  return whiteBark(i.uv, 1.0);
}
`;

const NORM =
  FULLSCREEN_VS +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var srcB: texture_2d<f32>;
@group(0) @binding(2) var<uniform> P: vec4f;
@fragment fn fsNorm(i: FSOut) -> @location(0) vec4f {
  let dim = vec2i(textureDimensions(src));
  let p = vec2i(i.pos.xy);
  let s = P.x;
  var hx = 0.0; var hy = 0.0;
  for (var k = -1; k <= 1; k++) {
    let w = select(1.0, 2.0, k == 0);
    hx += w * (textureLoad(src, (p + vec2i(1, k) + dim) % dim, 0).a - textureLoad(src, (p + vec2i(-1, k) + dim) % dim, 0).a);
    hy += w * (textureLoad(src, (p + vec2i(k, 1) + dim) % dim, 0).a - textureLoad(src, (p + vec2i(k, -1) + dim) % dim, 0).a);
  }
  let n = normalize(vec3f(-hx * s, -hy * s, 1.0));
  let b = textureLoad(srcB, p, 0);
  return vec4f(n.xy * 0.5 + 0.5, b.z, b.w);
}
`;

export function bakeBark(device, size = 1024) {
  const mips = Math.log2(size) + 1;
  const usage =
    GPUTextureUsage.RENDER_ATTACHMENT |
    GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.COPY_SRC |
    GPUTextureUsage.COPY_DST;
  const albedo = device.createTexture({
    size: [size, size, 4],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage,
    label: 'barkAlbedo',
  });
  const tmpB = device.createTexture({ size: [size, size, 4], format: 'rgba8unorm', usage, label: 'barkTmpB' });
  const normal = device.createTexture({
    size: [size, size, 4],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage,
    label: 'barkNormal',
  });
  const mod = shader(device, BAKE, 'barkBake');
  const pipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: { module: mod, entryPoint: 'fsBake', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
  });
  const nmod = shader(device, NORM, 'barkNorm');
  const npipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: nmod, entryPoint: 'vsFull' },
    fragment: { module: nmod, entryPoint: 'fsNorm', targets: [{ format: 'rgba8unorm' }] },
  });
  const enc = device.createCommandEncoder();
  const bufs = [];
  for (let l = 0; l < 4; l++) {
    const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub, 0, new Float32Array([l, size, 0, 0]));
    bufs.push(ub);
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: ub } }],
    });
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: albedo.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        },
        {
          view: tmpB.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();
    const ub2 = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub2, 0, new Float32Array([l === 1 ? 3.5 : 3.0, 0, 0, 0]));
    bufs.push(ub2);
    const bg2 = device.createBindGroup({
      layout: npipe.getBindGroupLayout(0),
      entries: [
        {
          binding: 0,
          resource: albedo.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, mipLevelCount: 1 }),
        },
        { binding: 1, resource: tmpB.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }) },
        { binding: 2, resource: { buffer: ub2 } },
      ],
    });
    const p2 = enc.beginRenderPass({
      colorAttachments: [
        {
          view: normal.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    p2.setPipeline(npipe);
    p2.setBindGroup(0, bg2);
    p2.draw(3);
    p2.end();
  }
  generateMips(device, albedo, enc);
  generateMips(device, normal, enc);
  device.queue.submit([enc.finish()]);
  return {
    albedo,
    normal,
    albedoView: albedo.createView({ dimension: '2d-array' }),
    normalView: normal.createView({ dimension: '2d-array' }),
  };
}
