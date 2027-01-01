export const SPEC = {
  on: true,
  texel: 0.0002,
  depth: 0.01,
  parts: [2, 3],
  normalStrength: 1.0,
  reach: 0.01,
  shadowReach: 0.02,
  hostKeep: [0.7, 0.15],
  hostLod: 4,
};

export const GEN = /* wgsl */ `
fn wd_u(c: vec2i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu);
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return h;
}
fn wd_h4(c: vec2i, s: u32) -> vec4f { return unpack4x8unorm(wd_u(c, s)); }
fn wd_h(c: vec2i, s: u32) -> f32 { return f32(wd_u(c, s) & 65535u) / 65535.0; }
fn wd_n(q: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(q)); let f = fract(q); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wd_h(i, s), wd_h(i + vec2i(1, 0), s), u.x), mix(wd_h(i + vec2i(0, 1), s), wd_h(i + vec2i(1, 1), s), u.x), u.y);
}
fn wd_n1(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  return mix(wd_h(vec2i(i, 7), s), wd_h(vec2i(i + 1, 7), s), u);
}
// share of a feature of width w that survives at texel t
fn wd_f(w: f32, t: f32) -> f32 { return smoothstep(0.8, 2.5, w / t); }
// coverage of a band of half width w at distance d, keeping its area when thinner than a texel
fn wd_band(d: f32, w: f32, t: f32) -> f32 {
  let e = max(t * 0.6, 1e-5); let ww = max(w, e * 0.5);
  return (1.0 - smoothstep(ww - e, ww + e, abs(d))) * saturate(w / ww);
}
fn wd_edge(d: f32, t: f32) -> f32 { let e = max(t * 0.6, 1e-5); return smoothstep(-e, e, d); }
fn wd_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

struct wd_S { c: vec3f, h: f32, cav: f32, r: f32, fr: f32, v: f32 };

// Voronoi cells. x: distance to the nearest site, y: gap to the second, zw: site hash
fn wd_cell(q: vec2f, s: u32) -> vec4f {
  let i = vec2i(floor(q)); let f = fract(q);
  var d1 = 9.0; var d2 = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let r = wd_h4(i + o, s);
    let d = length(vec2f(o) + 0.15 + 0.7 * r.xy - f);
    if (d < d1) { d2 = d1; d1 = d; id = r.zw; } else if (d < d2) { d2 = d; }
  } }
  return vec4f(d1, d2 - d1, id);
}

// Fibre bundles running along y. Each column is cut into lengths with slanted, torn ends.
// x: profile 0..1 across the bundle, y: tone, z: length position 0..1, w: 1 inside
fn wd_fibre(p: vec2f, w: f32, l: f32, t: f32, s: u32) -> vec4f {
  let cx = floor(p.x / w); let ci = i32(cx);
  let rc = wd_h4(vec2i(ci, 3), s);
  let fx = p.x / w - cx;
  let yy = p.y / (l * (0.6 + 0.8 * rc.x)) + rc.y * 17.0;
  // torn end: slanted and toothed
  let jag = (fx - 0.5) * (rc.z - 0.5) * 0.25 + 0.04 * sin(fx * 23.0 + rc.w * 9.0);
  let cy = floor(yy + jag); let fy = yy + jag - cy;
  let r = wd_h4(vec2i(ci, i32(cy)), s + 11u);
  let ends = smoothstep(0.0, 0.06 + 0.25 * r.z, fy) * smoothstep(1.0, 0.95 - 0.2 * r.w, fy);
  let mid = 0.5 + (r.x - 0.5) * 0.3; let hw = (0.25 + 0.25 * r.y) * (0.4 + 0.6 * ends);
  let a = abs(fx - mid) / hw;
  let prof = saturate(1.0 - a * a);
  return vec4f(prof * ends, r.z, fy, r.w);
}

// Piecewise-linear noise: kinks instead of waves, for splits that jog across fibres.
fn wd_l1(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x);
  return mix(wd_h(vec2i(i, 7), s), wd_h(vec2i(i + 1, 7), s), f);
}

// One drying check per cell, running along y, lens shaped with sharp lips.
// x: inside, y: lip, z: depth profile, w: signed side
fn wd_check(p: vec2f, cw: f32, cl: f32, wmax: f32, dens: f32, t: f32, s: u32) -> vec4f {
  var o = vec4f(0.0);
  let cx = floor(p.x / cw); let ci = i32(cx);
  let off = wd_h(vec2i(ci, 1), s) * 13.0;
  let yy = p.y / cl + off; let cy = floor(yy); let fy = yy - cy;
  let r = wd_h4(vec2i(ci, i32(cy)), s + 5u);
  if (r.x > dens) { return o; }
  let len = 0.5 + 0.48 * r.y; let y0 = (1.0 - len) * r.z;
  let u = (fy - y0) / len;
  if (u <= 0.0 || u >= 1.0) { return o; }
  let sd = wd_u(vec2i(ci, i32(cy)), s + 9u) & 4095u;
  let taper = sqrt(saturate(4.0 * u * (1.0 - u)));
  let mid0 = cw * (0.32 + 0.36 * r.w);
  if (abs((p.x - cx * cw) - mid0) > cw * 0.1 + wmax * 3.0) { return o; }
  let wob = (wd_l1(p.y / (cl * 0.1), sd) - 0.5) * cw * 0.2 + (wd_l1(p.y / (wmax * 2.5), sd + 1u) - 0.5) * wmax * 0.6;
  let mid = mid0 + wob;
  let w = wmax * (0.5 + 0.5 * fract(r.x * 7.3 + r.w)) * taper * (0.7 + 0.6 * wd_n1(p.y / (wmax * 10.0), sd + 2u));
  let d = (p.x - cx * cw) - mid;
  o.x = wd_band(d, w, t);
  o.y = wd_band(abs(d) - w * 1.5, w * 0.5, t) * wd_f(w * 1.5, t);
  o.z = saturate(1.0 - abs(d) / max(w, 1e-5));
  o.w = sign(d);
  return o;
}

// Splinters: tapered slivers torn up from the face. Neighbours overlap.
// x: cover, y: shadow beside, z: lift 0..1 toward the tip, w: tone
fn wd_splinter(p: vec2f, cw: vec2f, wmax: f32, dens: f32, t: f32, s: u32) -> vec4f {
  var o = vec4f(0.0);
  let q = p / cw; let c0 = vec2i(floor(q));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let ci = c0 + vec2i(i, j);
    let rr = wd_h4(ci, s);
    if (rr.x > dens) { continue; }
    var d = (q - vec2f(ci) - rr.yz) * cw;
    if (abs(d.x) > cw.x * 0.45 + wmax * 3.2 || abs(d.y) > cw.y * 0.56) { continue; }
    let r2 = wd_h4(ci, s + 1u);
    if (r2.x > 0.5) { d.y = -d.y; }
    let L = cw.y * (0.5 + 0.5 * rr.w);
    let v = d.y / L + 0.5;
    if (v < 0.0 || v > 1.05) { continue; }
    let dx = d.x - (v - 0.5) * (r2.y - 0.5) * cw.x * 0.9;
    if (dx < -wmax * 1.2 || dx > wmax * 3.2) { continue; }
    let w = wmax * (0.45 + 0.55 * r2.z) * pow(saturate(1.0 - v), 0.8) * (0.85 + 0.3 * wd_l1(v * 9.0, u32(r2.w * 255.0)));
    let root = smoothstep(0.0, 0.2, v);
    let ins = wd_band(dx, w, t) * root * step(v, 1.0);
    let sw = wmax * (0.15 + 0.9 * v);
    let sh = wd_band(dx - w - sw * 0.8, sw, t) * root * (1.0 - smoothstep(0.95, 1.05, v));
    if (ins > o.x) { o.x = ins; o.z = v; o.w = r2.w; }
    o.y = max(o.y, sh);
  } }
  o.y *= 1.0 - o.x;
  return o;
}

// A bark beetle gallery: mother tunnel along the grain, larval tunnels leaving both sides, curving and widening.
// x: tunnel, y: frass, z: exit hole
fn wd_gallery(p: vec2f, t: f32, dens: f32) -> vec3f {
  let cs = vec2f(0.11, 0.16);
  let q = p / cs; let ci = vec2i(floor(q));
  let rr = wd_h4(ci, 80u);
  if (rr.x > dens) { return vec3f(0.0); }
  let sd = wd_u(ci, 81u) & 4095u;
  let d = (fract(q) - vec2f(0.4 + 0.2 * rr.y, 0.5)) * cs;
  let hl = 0.03 + 0.02 * rr.z;
  if (abs(d.x) > 0.05 || abs(d.y) > hl * 1.5) { return vec3f(0.0); }
  let mx = d.x - (wd_n1(d.y / 0.03, sd) - 0.5) * 0.01;
  let ends = 1.0 - smoothstep(hl * 0.8, hl, abs(d.y));
  var m = wd_band(mx, 0.0018, t) * ends;
  var fr = 0.0; var ho = wd_band(length(vec2f(mx, d.y - hl * 0.9)), 0.0024, t);
  let side = select(0u, 1u, mx > 0.0);
  let ax = abs(mx);
  // tunnels fan away from the middle of the gallery
  let yb = d.y / (1.0 + ax * 9.0) + (wd_n(vec2f(ax / 0.01, d.y / 0.015), sd + side) - 0.5) * 0.005;
  let pitch = 0.0075;
  let row = floor(yb / pitch);
  let lr = wd_h4(vec2i(i32(row), i32(side)), sd + 7u);
  let reach = 0.015 + 0.025 * lr.x;
  let u = ax / reach;
  let ly = (yb / pitch - row - 0.5 + (lr.y - 0.5) * 0.25) * pitch * (1.0 + ax * 9.0);
  let on = step(abs(yb), hl * 0.85) * step(0.2, lr.z);
  let lw = mix(0.0006, 0.0019, saturate(u));
  let lar = wd_band(ly, lw, t) * (1.0 - smoothstep(0.9, 1.0, u)) * on;
  m = max(m, lar);
  let gr = mix(0.5, wd_h(vec2i(floor(p / 0.0007)), 82u), wd_f(0.0007, t));
  fr = lar * step(0.45, lr.w) * smoothstep(0.1, 0.4, u) * (0.5 + 0.5 * gr);
  ho = max(ho, wd_band(length(vec2f(ax - reach, ly)), 0.002, t) * on * step(lr.w, 0.45));
  return vec3f(m, fr, ho);
}


// Ridged grain: every bundle fills its column with a sharp crest and a furrow at each side.
// x: profile 0..1, y: tone, z: flank -1..1
fn wd_ridge(p: vec2f, w: f32, l: f32, t: f32, s: u32) -> vec3f {
  let cx = floor(p.x / w); let ci = i32(cx);
  let rc = wd_h4(vec2i(ci, 3), s);
  let fx = p.x / w - cx;
  let yy = p.y / (l * (0.6 + 0.8 * rc.x)) + rc.y * 17.0 + (fx - 0.5) * (rc.z - 0.5) * 0.3;
  let cy = floor(yy); let fy = yy - cy;
  let r = wd_h4(vec2i(ci, i32(cy)), s + 11u);
  let ends = smoothstep(0.0, 0.08 + 0.2 * r.z, fy) * smoothstep(1.0, 0.92 - 0.15 * r.w, fy);
  let mid = 0.3 + 0.4 * r.x;
  let a = select((fx - mid) / (1.0 - mid), (fx - mid) / mid, fx < mid);
  let prof = (1.0 - abs(a)) * (0.5 + 0.8 * r.y) * ends;
  return vec3f(prof, mix(0.5, r.z, ends), clamp(a * 3.0, -1.0, 1.0) * (1.0 - abs(a)) * 2.0 * ends);
}
// Lichen crust grown out of the host's lichen front: ruffled lobes, a raised pale margin, granules and dark fruiting discs.
fn wd_lichen(p: vec2f, t: f32, amt: f32, gl: vec4f, o: ptr<function, wd_S>) {
  let front = gl.r - (1.0 - amt);
  if (front < -0.1) { return; }
  let lobe = wd_n(p / 0.014, 72u) - 0.5;
  if (front + lobe * 0.1 < -0.05) { return; }
  let fine = wd_f(0.003, t);
  var ruf = 0.0; var gran = 0.5; var disc = 0.0; var sc = 0.5;
  if (fine > 0.0) {
    ruf = ((wd_n(p / 0.005, 73u) - 0.5) + 0.5 * (wd_n(p / 0.0022, 74u) - 0.5)) * fine;
    let cc = wd_cell((p + ruf * 0.002) / 0.006, 71u);
    sc = mix(0.5, cc.z, fine);
    disc = (1.0 - wd_edge((cc.x - 0.16) * 0.006, t)) * step(0.7, cc.w) * fine;
    let g2 = wd_f(0.001, t);
    if (g2 > 0.0) { gran = mix(0.5, wd_n(p / 0.001, 75u), g2); }
  }
  let fr = front + lobe * 0.1 + ruf * 0.06;
  let m = wd_edge(fr * 0.15, t);
  if (m <= 0.0) { return; }
  let rim = 1.0 - smoothstep(0.0, 0.04, fr);
  disc *= 1.0 - rim;
  var lc = mix(vec3f(0.94, 1.04, 0.97), vec3f(1.1, 1.04, 0.82), smoothstep(0.8, 0.9, gl.b)) * (0.95 + 0.5 * lobe + 0.5 * ruf + 0.2 * (sc - 0.5) + 0.35 * (gran - 0.5) + 0.35 * rim + 0.5 * (gl.g - 0.5));
  lc = mix(lc, vec3f(0.5, 0.42, 0.36), disc);
  (*o).c = mix((*o).c, lc, m * 0.75);
  (*o).h = mix((*o).h, (*o).h * 0.3 + 0.0008 + 0.001 * lobe + 0.0003 * ruf + 0.00005 * (gran - 0.5) + 0.0006 * rim, m);
  (*o).cav = mix((*o).cav, 1.0 - 0.3 * saturate(-ruf * 2.0), m);
  (*o).r = mix((*o).r, 0.1, m);
}

// Hoar: clusters of faceted ice blades crossing at sixty degrees. amt is how thickly they grow here.
fn wd_hoar(p: vec2f, t: f32, amt: f32, o: ptr<function, wd_S>) {
  if (amt <= 0.01) { return; }
  let cs = 0.005;
  let fine = wd_f(0.002, t);
  var m = saturate(amt) * 0.55; var hh = 0.0;
  if (fine > 0.0) {
    let q = p / cs; let i = vec2i(floor(q)); let f = fract(q);
    var k = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let oo = vec2i(x, y); let r = wd_h4(i + oo, 91u);
      if (r.w > amt) { continue; }
      let d = (f - vec2f(oo) - r.xy) * cs;
      let R = cs * (0.5 + 0.5 * r.z);
      let l = length(d); if (l > R) { continue; }
      let ca = normalize(vec2f(r.x - 0.5, r.y - 0.49) + vec2f(0.001, 0.0));
      let q2 = vec2f(dot(d, ca), dot(d, vec2f(-ca.y, ca.x)));
      // a faceted blade with two shorter blades crossing it at sixty degrees
      let w0 = R * (0.38 + 0.22 * r.w);
      let b0 = wd_edge(w0 * (1.0 - abs(q2.x) / R) - abs(q2.y), t);
      let q3 = vec2f(q2.x * 0.5 + q2.y * 0.866, q2.y * 0.5 - q2.x * 0.866);
      let q4 = vec2f(q2.x * 0.5 - q2.y * 0.866, q2.y * 0.5 + q2.x * 0.866);
      let b1 = wd_edge(w0 * 0.7 * (1.0 - abs(q3.x) / (R * 0.75)) - abs(q3.y), t);
      let b2 = wd_edge(w0 * 0.6 * (1.0 - abs(q4.x) / (R * 0.6)) - abs(q4.y), t);
      let facet = select(0.75, 1.0, q2.y > 0.0);
      k = max(k, max(b0 * facet, max(b1, b2) * 0.85) * (0.75 + 0.25 * r.y));
    } }
    m = mix(m, k, fine); hh = k * fine;
  }
  (*o).fr = m;
  (*o).h += 0.0008 * hh;
  (*o).r -= 0.3 * m;
}

fn wd_wood(p: vec2f, t: f32) -> wd_S {
  var o = wd_S(vec3f(1.0), 0.0, 1.0, 0.0, 0.0, 0.0);
  let wa = st_map(4u, p); let wn = st_map(5u, p);
  let hl = wd_lum(wa.rgb * wa.rgb);
  let near = 1.0 - smoothstep(0.0012, 0.004, t);
  // the grain wanders slowly, shared by every element
  let sway = (wd_n(p / vec2f(0.15, 0.6), 1u) - 0.5) * 0.03 + (wd_n(p / vec2f(0.04, 0.2), 2u) - 0.5) * 0.006;
  let g = vec2f(p.x + sway, p.y);
  let zone = wd_n(p / vec2f(0.1, 0.35), 3u);
  let zone2 = wd_n(p / vec2f(0.07, 0.2), 4u);
  var rag = 0.0; if (near > 0.0) { rag = (wd_n(g / vec2f(0.0015, 0.015), 5u) - 0.5) * near; }
  let rot = smoothstep(0.62, 0.78, wn.a + rag * 0.3);
  let sound = 1.0 - rot;

  // split staves: the face breaks into long strips of uneven width. Each strip sits at its own level and tilt,
  // and the seam between two strips opens into a check along part of its length.
  let sw = 0.026;
  let gx = g.x / sw + (wd_n(vec2f(g.x / 0.08, g.y / 0.8), 8u) - 0.5) * 1.6;
  let col = floor(gx); let ci = i32(col); let fx = gx - col;
  let rc = wd_h4(vec2i(ci, 3), 10u);
  let sl = 0.18 + 0.3 * rc.x;
  let kink = (wd_l1(fx * 5.0 + rc.w * 20.0, 11u) - 0.5) * 0.12;
  let yy = g.y / sl + rc.y * 17.0 + (fx - 0.5) * (rc.z - 0.5) * 0.3 + kink;
  let row = floor(yy); let fy = yy - row;
  let rs = wd_h4(vec2i(ci, i32(row)), 12u);
  let fst = wd_f(0.014, t);
  // seam on the nearer side
  let right = fx > 0.5;
  let seam = select(ci, ci + 1, right);
  let ex = select(fx, 1.0 - fx, right) * sw;
  let open = smoothstep(0.15, 0.4, wd_n1(g.y / 0.16, u32(seam & 4095) + 100u)) ;
  let cw = (0.0015 + 0.0035 * wd_h(vec2i(seam, 5), 13u)) * open * (0.75 + 0.5 * wd_l1(g.y / 0.012, u32(seam & 4095)));
  let chk1 = wd_band(ex, cw, t) * step(0.0001, cw);
  let lip1 = wd_band(ex - cw - 0.0025, 0.0025, t) * open * wd_f(0.005, t);
  let dep1 = saturate(1.0 - ex / max(cw, 1e-4));
  // cross break at the end of a strip
  let ey = min(fy, 1.0 - fy) * sl;
  let brk = wd_band(ey, 0.0015 * step(0.5, rs.w), t) * step(0.5, rs.w);
  let tilt = (rs.z - 0.5) * 2.0;
  let crown = 1.0 - abs(fx - 0.5) * 2.0;
  var tone = 1.0 + (rs.x - 0.5) * 0.8 * fst + (fx - 0.5) * tilt * 0.5 * fst;
  var c = vec3f(tone) * mix(vec3f(1.0), vec3f(1.12, 0.98, 0.82), smoothstep(0.6, 0.9, rs.y) * fst);
  var h = ((rs.y - 0.5) * 0.004 + (fx - 0.5) * tilt * 0.006 + crown * 0.0015 - 0.0007) * fst;
  var cav = 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.004, ex)) * fst;
  var r = 0.0;
  var expo = lip1 * step(0.2, rs.w) + saturate((rs.y - 0.6) * 3.0) * (1.0 - smoothstep(0.0, 0.005, ex)) * 0.7 * fst;

  // weathered grain over sound and rotted wood alike: split bundles with raised ridges and dark furrows
  let g2 = g + vec2f((wd_n(g / vec2f(0.03, 0.15), 7u) - 0.5) * 0.008, 0.0);
  var gr = 1.0; var grh = 0.0; var silv = 0.0;
  let f0 = wd_f(0.008, t);
  if (f0 > 0.0) {
    // coarse bundles, each a ridge with a lit and a shaded flank
    let a = wd_ridge(g2 + vec2f(0.13, 0.4), 0.011, 0.16, t, 25u);
    gr *= 1.0 + ((a.x - 0.5) * 0.8 + a.z * 0.45 + (a.y - 0.5) * 0.5) * f0;
    grh += (a.x - 0.5) * 0.003 * f0;
  }
  let f1 = wd_f(0.003, t);
  if (f1 > 0.0) {
    let a = wd_ridge(g2 + vec2f(0.37, 0.11), 0.004, 0.06, t, 20u);
    let k = f1 * (0.8 + 0.5 * zone2);
    gr *= 1.0 + ((a.x - 0.5) * 0.9 + a.z * 0.4 + (a.y - 0.5) * 0.45) * k;
    grh += (a.x - 0.5) * 0.0016 * k;
    silv = a.x * f1;
  }
  let f2 = wd_f(0.0012, t);
  if (f2 > 0.0) {
    let a = wd_ridge(g2 + vec2f(0.71, 0.53), 0.0014, 0.02, t, 30u);
    gr *= 1.0 + ((a.x - 0.5) * 0.6 + (a.y - 0.5) * 0.35) * f2;
    grh += (a.x - 0.5) * 0.0004 * f2;
  }
  gr = max(gr, 0.15);
  c *= gr * mix(vec3f(1.06, 0.98, 0.9), vec3f(0.95, 1.0, 1.07), silv);
  h += grh;
  r -= 0.2 * silv;
  let vr = 0.03 * (1.0 - f1) + 0.01 * (1.0 - f2);

  // host splits, cut again with a crisp edge and a worn lip
  let hc = 0.07 - hl + rag * 0.03;
  let split = smoothstep(0.0, 0.012 + t * 10.0, hc) * near;
  let lipH = smoothstep(-0.05, -0.015, hc) * (1.0 - split) * near;

  // shorter checks grouped where the host's grain is stressed
  let dens2 = 0.6 + 0.3 * smoothstep(0.35, 0.7, zone) + 0.2 * (1.0 - wn.b);
  var k2 = vec4f(0.0);
  let fk2 = wd_f(0.0025, t);
  if (fk2 > 0.0) { k2 = wd_check(g2 + vec2f(0.013, 0.2), 0.012, 0.14, 0.0016, dens2, t, 50u) * vec4f(fk2, fk2, fk2, 1.0); }
  let chk = max(max(chk1, k2.x), brk * 0.8);
  let lip = max(max(lip1, k2.y * 0.8), lipH * 0.6);
  c *= 1.0 - 0.88 * chk - 0.1 * (1.0 - fk2) * dens2;
  c *= 1.0 + 0.6 * lip;
  c *= 1.0 - 0.4 * split;
  h -= 0.008 * chk1 * (0.5 + 0.5 * dep1) + 0.0035 * k2.x + 0.002 * brk + 0.002 * split;
  h += 0.0015 * lip;
  r += 0.1 * chk;
  expo += k2.y * 0.2 + lipH * 0.3;

  // beetle galleries
  let fg = wd_f(0.0025, t);
  if (fg > 0.0 && sound > 0.0) {
    let gl3 = wd_gallery(p, t, 0.2) * fg;
    c = mix(c, c * vec3f(0.45, 0.4, 0.37), gl3.x);
    c = mix(c, vec3f(1.5, 1.22, 0.9), gl3.y * 0.9);
    c *= 1.0 - 0.9 * gl3.z;
    h += -0.0022 * gl3.x + 0.0014 * gl3.y - 0.004 * gl3.z;
    cav *= 1.0 - 0.45 * gl3.x - 0.6 * gl3.z;
    r += 0.1 * gl3.x;
  }
  // scattered exit holes
  let fh = wd_f(0.003, t);
  let hz = smoothstep(0.35, 0.65, wd_n(p / vec2f(0.12, 0.2), 6u));
  if (fh > 0.0 && hz > 0.0) {
    let hs = 0.016; let hq = p / hs; let hr = wd_h4(vec2i(floor(hq)), 89u);
    if (hr.w <= 0.4 * hz) {
    let hd = length((fract(hq) - (0.3 + 0.4 * hr.xy)) * hs);
    let rad = 0.0015 + 0.002 * hr.z * hr.z;
    let on = step(hr.w, 0.4 * hz) * fh;
    let ho = wd_band(hd, rad, t) * on;
    c *= (1.0 - 0.9 * ho) * (1.0 + 0.3 * wd_band(hd - rad - 0.0006, 0.0006, t) * on);
    h -= 0.004 * ho; cav *= 1.0 - 0.6 * ho; }
  }

  // flakes of tan inner bark left clinging in patches
  let flz = smoothstep(0.6, 0.75, wd_n(p / vec2f(0.1, 0.2), 110u));
  let ff = wd_f(0.005, t);
  if (flz > 0.0 && ff > 0.0) {
    let a = wd_fibre(g + vec2f(1.3, 0.4), 0.007, 0.022, t, 113u);
    let on = step(a.w, 0.3 + 0.5 * flz) * flz * ff;
    let fm = wd_edge((a.x - 0.25) * 0.004, t) * on;
    let fe = (1.0 - wd_edge((a.x - 0.45) * 0.004, t)) * fm;
    c = mix(c, vec3f(1.35, 1.08, 0.8) * (0.85 + 0.3 * a.y) * (1.0 - 0.4 * fe), fm * 0.85);
    h += fm * 0.001 + fe * 0.0004;
  }

  // rot pockets: brown rot breaks into uneven blocks; whole groups of blocks have crumbled out
  if (rot > 0.0) {
    let bw = 0.018;
    let bx0 = g.x / bw + (wd_n(p / vec2f(0.06, 0.15), 103u) - 0.5) * 1.8 + (wd_n(p / 0.012, 106u) - 0.5) * 0.15;
    let bx = floor(bx0); let bi = i32(bx);
    let rb0 = wd_h4(vec2i(bi, 9), 100u);
    let bl = 0.025 + 0.06 * rb0.x;
    let u = bx0 - bx;
    let by0 = g.y / bl + rb0.y * 9.0 + (u - 0.5) * (rb0.z - 0.5) * 0.6 + (wd_l1(u * 4.0 + rb0.w * 30.0, 104u) - 0.5) * 0.15;
    let by = floor(by0); let v = by0 - by;
    let rb = wd_h4(vec2i(bi, i32(by)), 101u);
    let ex2 = min(u, 1.0 - u) * bw; let ey2 = min(v, 1.0 - v) * bl;
    let fb = wd_f(0.008, t);
    let crk = mix(0.18, max(wd_band(ex2, 0.0006 + 0.0016 * rb0.w, t), wd_band(ey2, 0.0005 + 0.0022 * rb.x, t) * step(0.3, rb.w)), fb);
    let pocket = wd_n(p / vec2f(0.05, 0.1), 105u);
    let gone = step(rb.y * 0.45 + (1.0 - pocket) * 0.65, 0.42) * fb;
    // fibrous crumble
    var crumb = 0.5;
    let fc = wd_f(0.002, t);
    if (fc > 0.0) {
      let a = wd_fibre(g + vec2f(0.2, 0.9), 0.0025, 0.007, t, 102u);
      crumb = mix(0.5, 0.25 + 0.5 * a.y + 0.4 * (a.x - 0.4), fc);
    }
    let bt = 1.0 + ((rb.z - 0.5) * 0.9 + (u - 0.5) * (rb.w - 0.5) * 0.8) * fb + (pocket - 0.5) * 0.5;
    var rc3 = vec3f(1.1, 1.0, 0.92) * bt * (0.75 + 0.5 * crumb);
    rc3 = mix(rc3, vec3f(0.62, 0.52, 0.45) * (0.35 + 1.5 * crumb) * (0.8 + 0.5 * (u - 0.5) * (rb.x - 0.5) * 2.0), gone);
    rc3 *= 1.0 - 0.8 * crk;
    let rh = ((rb.w - 0.5) * 0.005 + (u - 0.5) * (rb.x - 0.5) * 0.004) * fb - gone * 0.006 - crk * 0.004 + (crumb - 0.5) * 0.0006 + 0.002;
    rc3 *= mix(1.0, gr, 0.8) * (1.0 - 0.85 * chk);
    c = mix(c, rc3, rot); h = mix(h, rh + grh * 0.8 - 0.004 * chk, rot);
    cav = mix(cav, 1.0 - 0.7 * crk - 0.4 * gone, rot); r = mix(r, 0.12, rot);
    expo = mix(expo, (1.0 - smoothstep(0.001, 0.006, min(ex2, ey2))) * (1.0 - crk) * (1.0 - gone) * step(0.5, rb.w) * 0.8 * fb, rot);
  }

  // splinters, thickest in torn stretches
  let fsp = wd_f(0.005, t);
  if (fsp > 0.0) {
    let sp = wd_splinter(g, vec2f(0.024, 0.11), 0.0065, 0.6 + 0.3 * smoothstep(0.3, 0.7, zone2), t, 60u);
    let ins = sp.x * fsp; let sh = sp.y * fsp;
    let sc = mix(vec3f(1.75, 1.72, 1.68), vec3f(1.9, 1.55, 1.15), sp.w) * (0.85 + 0.4 * sp.z) * mix(1.0, clamp(gr, 0.6, 1.4), 0.6);
    c = mix(c, sc, ins);
    c *= 1.0 - 0.8 * sh;
    h = mix(h, h + 0.0015 + 0.007 * sp.z, ins) - 0.002 * sh;
    r -= 0.1 * ins;
    expo = max(expo * (1.0 - sh), ins * smoothstep(0.5, 0.95, sp.z) * step(0.4, sp.w));
  }

  o.c = c; o.h = h; o.cav = cav; o.r = r; o.v = vr;
  let gl = st_map(6u, p);
  wd_lichen(p, t, 0.06, gl, &o);
  // hoar rimes the exposed edges, thickest on the host's frost front
  let gf = st_map(7u, p + vec2f(0.31, 0.57));
  let front = smoothstep(0.35, 0.85, gf.r);
  let fa = saturate(expo * 1.4) * (0.7 + 0.6 * front) + smoothstep(0.9, 0.99, gf.r) * (0.2 + 0.4 * gf.g);
  wd_hoar(p, t, saturate(fa) * (1.0 - chk * sound), &o);
  return o;
}

// A tear path: runs nearly straight along the fibre, then jogs across it. x in cells, result about -0.5..0.5.
fn wd_tear(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x);
  let a = wd_h4(vec2i(i, 3), s); let b = wd_h4(vec2i(i + 1, 3), s).x;
  let j0 = 0.1 + 0.9 * a.y; let jw = 0.3 + 0.5 * a.z;
  let g = saturate((f - j0 * (1.0 - jw)) / jw);
  return mix(a.x, b, g) - 0.5;
}

// Lenticels drawn fresh: pointed lenses in loose rows around the stem. x: core, y: lip, z: tone
fn wd_lent(p: vec2f, cs: vec2f, th: f32, dens: f32, t: f32, s: u32) -> vec3f {
  let row = floor(p.y / cs.y); let ri = i32(row);
  let xo = wd_h(vec2i(ri, 2), s) * 9.0;
  let qx = p.x / cs.x + xo; let col = floor(qx);
  let r = wd_h4(vec2i(i32(col), ri), s + 1u);
  if (r.x > dens) { return vec3f(0.0); }
  let hl = cs.x * (0.15 + 0.33 * r.y);
  let cx = hl + (cs.x - 2.0 * hl) * r.z;
  let d = vec2f((qx - col) * cs.x - cx, (p.y / cs.y - row - 0.4 - 0.2 * r.w) * cs.y);
  let u = d.x / hl;
  if (abs(u) > 1.0) { return vec3f(0.0); }
  let tp = pow(1.0 - u * u, 0.8);
  let w = th * (0.6 + 0.6 * fract(r.y * 5.3)) * tp;
  let dy = d.y - (u * u) * th * (r.w - 0.5) * 1.5;
  let core = wd_band(dy, w, t) * step(1e-5, w);
  let lip = wd_band(abs(dy) - w - th * 0.5, th * 0.45 * tp + 1e-6, t) * (1.0 - core) * tp;
  return vec3f(core, lip, fract(r.z * 7.1 + r.x));
}

// One layer of torn paper. Each tear opens a window onto the sheets beneath; the freed paper folds back
// as a thin, ragged flap whose thinnest rim lets light through. Tears gather in loose groups.
// Returns x: exposure of raised edges, y: translucency.
fn wd_sheets(p0: vec2f, off: vec2f, cs: vec2f, dens: f32, t: f32, k: f32, s: u32, grain: f32, o: ptr<function, wd_S>) -> vec2f {
  var res = vec2f(0.0);
  let p = p0 + off;
  let row0 = floor(p.y / cs.y);
  let sc = cs.y / 0.08;
  let fine = wd_f(0.0015, t);
  for (var j = -1; j <= 1; j++) {
    let row = row0 + f32(j); let ri = i32(row);
    let xo = wd_h(vec2i(ri, 4), s) * 7.0;
    let col0 = floor(p.x / cs.x + xo);
    for (var i = -1; i <= 1; i++) {
      let col = col0 + f32(i); let cid = vec2i(i32(col), ri);
      let rr = wd_h4(cid, s + 1u);
      if (rr.x > dens) { continue; }
      let r2 = wd_h4(cid, s + 2u);
      let r3 = wd_h4(cid, s + 7u);
      let ctr = vec2f((col + 0.25 + 0.5 * r2.x - xo) * cs.x, (row + 0.3 + 0.4 * r2.y) * cs.y);
      // about a third are short torn tabs; the rest span threefold in length and width
      let tab = r3.x < 0.35;
      let hw = cs.x * select(0.4 + 0.8 * rr.y, 0.2 + 0.16 * rr.y, tab);
      let hh = cs.y * select(0.12 + 0.24 * rr.z, 0.16 + 0.16 * rr.z, tab);
      var d = p - ctr;
      if (abs(d.x) > hw * 1.05 || abs(d.y) > min(cs.y * 1.3, hh * 2.2 + cs.y * 0.2 + hw * 0.5)) { continue; }
      // whether a tear exists is decided once, at its centre
      let pc = ctr - off;
      let zc = wd_n(pc / vec2f(0.22, 0.13), 201u);
      let grp = 0.15 + 1.1 * smoothstep(0.4, 0.62, zc);
      if (rr.x > grp * dens) { continue; }
      // each tear leans its own way and bows along its length
      let ang = (r3.y - 0.5) * min(select(0.7, 1.1, tab), (cs.y * 1.3 - hh * 1.5) * 2.0 / hw);
      let ca = vec2f(1.0 - 0.5 * ang * ang, ang);
      d = vec2f(d.x * ca.x + d.y * ca.y, d.y * ca.x - d.x * ca.y);
      if (abs(d.x) > hw) { continue; }
      if (rr.w > 0.5) { d.y = -d.y; }
      if (r2.z > 0.5) { d.x = -d.x; }
      let u = d.x / hw;
      let bow = (r3.z - 0.5) * 2.0;
      d.y -= bow * (u * u - 0.5) * min(min(hh * 1.1, hw * 0.3), cs.y * 0.3) + (r3.w - 0.5) * min(hh, cs.y * 0.25) * 1.6 * u * (1.0 - u * u);
      if (d.y > hh * 2.1 || d.y < -hh * 1.3) { continue; }
      let gc = st_map(0u, pc).g + st_map(0u, pc + vec2f(0.012, 0.012)).g;
      if (rr.x > grp * dens * (0.3 + 0.7 * smoothstep(1.07, 1.3, gc))) { continue; }
      let sd = wd_u(cid, s + 3u) & 4095u;
      let x = d.x / sc;
      // outline: the hinge runs along the fibre, the far edge tears away in jogs; one end tapers, the other is cut
      let taper = saturate((u + 1.0) / select(0.5 + 0.9 * r2.w, 0.25 + 0.3 * r2.w, tab)) * saturate((1.0 - u) / select(0.25 + 0.5 * fract(r2.w * 3.1), 0.15 + 0.25 * fract(r2.w * 3.1), tab));
      let env = min(taper, 1.0);
      let hi = hh * (0.5 + 0.2 * wd_tear(x / 0.1, sd + 2u)) * (0.5 + 0.5 * env);
      let teeth = (wd_l1(x / 0.004, sd + 1u) - 0.5) * 0.0025 * sc * fine;
      let lo = hi - hh * 1.4 * env * (0.85 + 0.5 * wd_tear(x / 0.08 + d.y / 0.03, sd)) - teeth * env;
      let win = wd_edge(min(d.y - lo, hi - d.y), t) * step(0.01, env);

      // the flap: folded back over part of the hinge, its free rim torn into tongues with pieces missing
      let seg = wd_tear(x / 0.045, sd + 4u) + 0.5;
      let gap = 0.3 + 0.7 * smoothstep(0.15, 0.45, wd_n1(x / 0.06, sd + 9u) + 0.2);
      let tongue = (wd_l1(x / 0.018, sd + 5u) - 0.5) * 0.7 + (wd_l1(x / 0.006, sd + 6u) - 0.5) * 0.3 * fine;
      let f0 = -1.0 + 0.9 * fract(r3.y * 5.7) * select(1.0, 0.2, tab);
      let fl = select(0.8 + 1.2 * fract(r3.z * 4.1), 2.0, tab);
      let fu = (u - f0) / fl;
      let span = smoothstep(0.0, 0.25, fu) * smoothstep(1.0, 0.85, fu);
      let fwid = 0.3 + 0.6 * fract(rr.y * 3.7);
      // swells toward one end
      let swell = mix(1.0, 0.4 + 1.1 * saturate(fu), fract(r3.w * 3.3));
      let fw = min(hh * fwid * (0.7 + 0.6 * seg) * (1.0 + tongue) * smoothstep(0.0, 0.5, env) * gap * span * swell * select(1.0, 1.4, tab), hh * 1.1);
      let fy = d.y - (hi - fw * 0.3);
      let cv = fy / max(fw, 1e-4);
      let hasF = smoothstep(0.0005, 0.002, fw);
      let flap = wd_edge(min(fy, fw - fy), t) * hasF;
      // profile: rises steeply off the fold, creases, then lies flatter toward the rim
      let crease = 0.2 + 0.4 * fract(rr.z * 2.9);
      let prof = select(1.0 - 0.55 * saturate((cv - crease) / (1.0 - crease)), saturate(cv / crease), cv < crease);
      let facet = select(0.0, 1.0, cv < crease);
      // thin rim where only one lamina is left
      let rimw = 0.4 + 0.3 * seg;
      let thin = smoothstep(1.0 - rimw - 0.15, 1.0 - rimw + 0.25, cv) * flap;

      // inside the window: stacked laminae, each torn on its own path
      let depth = hi - fw * 0.3 - d.y;
      let l2 = wd_edge(d.y - lo - hh * (0.25 + 0.5 * (wd_tear(x / 0.05, sd + 11u) + 0.5)) - teeth, t);
      let l3 = wd_edge(d.y - lo - hh * (0.6 + 0.6 * (wd_tear(x / 0.06, sd + 12u) + 0.5)), t) * l2;
      let tone = fract(rr.z * 4.3);
      let mott = wd_n1(x / 0.025 + d.y / (0.012 * sc), sd + 13u);
      var ic = mix(vec3f(1.0, 0.86, 0.72), vec3f(0.9, 0.82, 0.76), tone);
      ic = mix(ic, mix(vec3f(0.9, 0.68, 0.5), vec3f(0.74, 0.64, 0.57), tone), l2);
      ic = mix(ic, mix(vec3f(0.78, 0.58, 0.44), vec3f(0.64, 0.57, 0.53), tone), l3 * step(0.4, r2.x));
      ic *= (0.88 + 0.24 * mott) * mix(1.0, grain, 1.3);
      // a translucent fringe of the outer sheet hangs over the torn edge
      let frw = hh * (0.1 + 0.3 * (wd_tear(x / 0.04, sd + 14u) + 0.5)) * (1.0 + tongue) * env;
      let fringe = (1.0 - wd_edge(d.y - lo - frw, t)) * win;
      ic = mix(ic, mix(ic, vec3f(1.25, 1.02, 0.78), 0.6) * grain, fringe * 0.8);
      // cast shadow under the fold: a hard-edged core thrown by the flap inside a softer penumbra
      let shw = min(fw * (0.6 + 0.6 * r2.w) + hh * 0.12, hh * 0.6) * (0.4 + 0.6 * env);
      let core = 1.0 - wd_edge(depth - shw, t * 1.5);
      let pen = 1.0 - smoothstep(shw, shw * 2.0 + 0.002, depth);
      ic *= mix(vec3f(1.0), vec3f(0.8, 0.78, 0.8), pen);
      ic *= mix(vec3f(1.0), vec3f(0.24, 0.22, 0.23) * (0.8 + 0.5 * mott), core);

      // flap colour: the warm underside, creased, thinning to amber at the rim
      let back = mix(vec3f(1.12, 1.04, 0.94), vec3f(1.08, 0.93, 0.76), r2.w) * (0.9 + 0.18 * fract(r3.x * 7.7));
      var oc = back * mix(1.12, 0.78, facet) * (0.9 + 0.2 * mott) * mix(1.0, grain, 0.8);
      oc *= 1.0 - 0.3 * wd_band((cv - crease) * fw, 0.0005 * sc, t);
      oc = mix(oc, mix((*o).c, vec3f(1.25, 0.98, 0.72), 0.55) * grain, thin * 0.9);
      // narrow contact shadow past the rim
      let outS = (1.0 - smoothstep(0.0, 0.002 + fw * 0.4, fy - fw)) * step(fw, fy) * hasF;

      let wk = win * k; let ck = flap * k;
      let amp = min(sc, 1.3);
      (*o).c = mix((*o).c * (1.0 - 0.45 * outS * k), ic, wk);
      (*o).c = mix((*o).c, oc, ck);
      (*o).h = mix((*o).h, (*o).h * 0.3 - (0.0005 + 0.0004 * l2 + 0.0003 * l3) * amp + 0.0003 * fringe, wk);
      (*o).h = mix((*o).h, (0.0006 + 0.003 * prof) * amp, ck);
      res.x = max(res.x * (1.0 - wk), ck * (1.0 - smoothstep(0.05, 0.4, abs(cv - crease))) * step(0.5, r2.x));
      res.y = mix(mix(res.y, fringe * 0.8, wk), thin, ck);
    }
  }
  return res;
}

fn wd_paper(p: vec2f, t: f32) -> wd_S {
  var o = wd_S(vec3f(1.0), 0.0, 1.0, 0.0, 0.0, 0.0);
  let near = 1.0 - smoothstep(0.004, 0.01, t);
  let pa0 = st_map(0u, p);
  let hc = max(pa0.rgb * pa0.rgb, vec3f(0.04));
  let hl = wd_lum(hc);
  // read the host again through a small fray so its marks come back torn and crisp
  let fray = vec2f((wd_n(p / vec2f(0.008, 0.003), 202u) - 0.5) * 0.002, (wd_l1(p.x / 0.008, 211u) - 0.5) * 0.001 + (wd_n1(p.x / 0.02 + p.y * 30.0, 212u) - 0.5) * 0.002) * near;
  let pa = st_map(0u, p + fray); let pn = st_map(1u, p + fray);
  let pl = wd_lum(pa.rgb * pa.rgb);
  // how much dark lies around: tells broad rough islands from single lenticels
  // and roughly what the host shows once SPEC.hostKeep has calmed it toward its 1.6 cm mip
  var soft = hc * 0.2;
  for (var i = 0; i < 4; i++) {
    let sg = vec2f(select(-1.0, 1.0, (i & 1) == 1), select(-1.0, 1.0, i > 1));
    let c = st_map(0u, p + sg * select(vec2f(0.009, 0.005), vec2f(0.005, 0.009), i == 0 || i == 3)).rgb;
    soft += c * c * 0.2;
  }
  let around = wd_lum(soft);
  let island = 1.0 - smoothstep(0.3, 0.42, around + (wd_n(p / 0.01, 214u) - 0.5) * 0.08);
  let shed = saturate(pn.a * 1.6);

  // paper fibres run around the stem
  let q = vec2f(p.y + (wd_n(p / vec2f(0.05, 0.015), 204u) - 0.5) * 0.004, p.x);
  var grain = 1.0; var gh = 0.0;
  let f1 = wd_f(0.003, t);
  if (f1 > 0.0) {
    let a = wd_fibre(q, 0.003, 0.03, t, 210u);
    let on = step(0.5, a.w) * f1;
    grain *= 1.0 + (a.y - 0.5) * 0.25 * a.x * on;
    gh += a.x * 0.00005 * on;
  }
  let f2 = wd_f(0.0008, t) * step(t, 0.0006);
  if (f2 > 0.0) {
    let a = wd_fibre(q + vec2f(0.3, 0.7), 0.001, 0.012, t, 220u);
    grain *= 1.0 + (a.y - 0.5) * 0.22 * a.x * f2;
    gh += a.x * 0.00004 * f2;
  }

  // what the paper should look like, in the host's units, built fresh over the host's layout
  let clean = vec3f(0.66, 0.635, 0.605);
  let drift = wd_n(p / vec2f(0.2, 0.05), 203u) - 0.5;
  let drift2 = wd_n(p / vec2f(0.06, 0.015), 213u) - 0.5;
  var want = clean * (1.0 + drift * 0.3 + drift2 * 0.18) * mix(vec3f(1.0), vec3f(1.03, 0.98, 0.93), saturate(0.5 - drift * 2.0));
  want *= mix(1.0, grain, 0.5);
  o.h = gh * 0.6;

  // the host's lenticels, cut again with a crisp edge and a corky core
  let lent = 1.0 - smoothstep(0.22 - t * 40.0, 0.28 + t * 40.0, pl);
  let rimL = smoothstep(0.22, 0.3, pl) * (1.0 - smoothstep(0.34, 0.45, pl));
  var cork = 0.5; var corkH = 0.0;
  let fsc = wd_f(0.004, t);
  if (fsc > 0.0 && lent + island > 0.0) {
    // irregular cork flakes stretched around the stem
    let cq = q + vec2f(wd_n(p / vec2f(0.02, 0.01), 207u) * 0.006, 0.0);
    let a = wd_fibre(cq, 0.0045, 0.016, t, 205u);
    let a2 = wd_fibre(cq + vec2f(0.0021, 0.37), 0.006, 0.011, t, 208u);
    let b = wd_n(p / vec2f(0.03, 0.01), 206u);
    let fl = max(a.x * a.w, a2.x * a2.w * 0.8);
    cork = mix(0.5, 0.2 + 0.5 * fl + 0.45 * b, fsc);
    corkH = (fl - 0.35) * fsc;
  }
  let lc = vec3f(0.14, 0.12, 0.11) * (0.7 + 0.8 * cork);
  want = mix(want, lc, lent * 0.85);
  want *= 1.0 + 0.06 * rimL;
  o.h += 0.0002 * rimL - 0.0003 * lent;

  // fresh lenticels in two sizes
  let fl1 = wd_f(0.0025, t);
  if (fl1 > 0.0) {
    let L1 = wd_lent(q.yx, vec2f(0.08, 0.018), 0.002, 0.38, t, 270u);
    want = mix(want, mix(vec3f(0.36, 0.29, 0.24), vec3f(0.14, 0.12, 0.11), L1.z) * grain, L1.x * fl1);
    o.h += (0.0003 * L1.y - 0.0002 * L1.x) * fl1;
    let fl2 = wd_f(0.001, t);
    if (fl2 > 0.0) {
      let L2 = wd_lent(q.yx + vec2f(0.3, 0.1), vec2f(0.03, 0.008), 0.0007, 0.3, t, 275u);
      want = mix(want, vec3f(0.4, 0.33, 0.28), L2.x * fl2 * 0.8);
    }
  }

  // the host's shed sheets: a crisp torn edge, a lifted lip and a shadow inside
  let se = pn.a - 0.25;
  let sin_ = smoothstep(-0.02 - t * 30.0, 0.02 + t * 30.0, se);
  let slip = (1.0 - smoothstep(0.0, 0.08 + t * 40.0, abs(se + 0.06))) * near * 0.6;
  let ssh = (1.0 - smoothstep(0.0, 0.15, abs(se - 0.14))) * near;
  want = mix(want, want * vec3f(0.98, 0.86, 0.74) * grain, sin_);
  want *= (1.0 + 0.2 * slip) * (1.0 - 0.4 * ssh);
  o.h += 0.0008 * slip - 0.0004 * sin_;

  // broad rough islands keep the host's darkness, broken into cork scales and fibres
  let isl = max(hc, vec3f(0.08)) * (0.8 + 0.65 * cork) * grain;
  want = mix(want, isl, island);
  o.h += corkH * 0.0003 * island;

  // the host keeps a little of its own paint; the rest is drawn here over its calmed colour
  let seen = mix(soft, hc, 0.15);
  o.c = clamp(want / max(seen, vec3f(0.06)), vec3f(0.15), vec3f(2.2));
  o.c = mix(vec3f(1.0), o.c, near);

  // brittle cross cracks where dead paper has dried
  let fcr = wd_f(0.0012, t);
  if (fcr > 0.0) {
    let kc = wd_check(p, 0.04, 0.08, 0.0008, 0.3, t, 250u) * (fcr * (0.15 + 0.85 * max(shed, island)));
    o.c *= 1.0 - 0.6 * kc.x; o.h -= 0.001 * kc.x; o.cav *= 1.0 - 0.4 * kc.x;
  }

  // torn sheets in two sizes, built in the same units and laid over the replaced paper
  var top = slip * 0.5; var tr = 0.0;
  var sh = wd_S(vec3f(1.0), 0.0, 1.0, 0.0, 0.0, 0.0);
  let fs = wd_f(0.005, t);
  if (fs > 0.0) { let a = wd_sheets(p, vec2f(0.37, 0.11), vec2f(0.12, 0.075), 0.45, t, fs, 260u, grain, &sh); top = max(top, a.x); tr = max(tr, a.y); }
  let fl = wd_f(0.01, t);
  if (fl > 0.0) { let a = wd_sheets(p, vec2f(0.0), vec2f(0.18, 0.11), 0.85, t, fl, 230u, grain, &sh); top = max(top * 0.7, a.x); tr = max(tr * 0.6, a.y); }
  o.c *= sh.c; o.h += sh.h; o.cav *= sh.cav;
  o.v = tr;

  let gf = st_map(7u, p + vec2f(0.31, 0.57));
  let front = smoothstep(0.4, 0.85, gf.r);
  let fa = saturate(top * 1.6) * (0.8 + 0.5 * front) + smoothstep(0.9, 0.99, gf.r) * (0.2 + 0.4 * gf.g);
  wd_hoar(p, t, saturate(fa), &o);
  o.r = 0.1 * lent - 0.1 * tr;
  return o;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  if (part != 2u && part != 3u) { return d; }
  var o: wd_S; var gain = vec3f(1.0); var hb = 0.0;
  // measured means at fine, middle and coarse texels keep the multiplier centred on 1
  let m1 = smoothstep(0.0004, 0.002, texel); let m2 = smoothstep(0.002, 0.005, texel);
  if (part == 2u) { o = wd_wood(p, texel); gain = 1.0 / mix(mix(vec3f(0.700, 0.647, 0.585), vec3f(0.798, 0.723, 0.641), m1), vec3f(0.789, 0.713, 0.632), m2); hb = mix(mix((-0.00126), (-0.00089), m1), (-0.00083), m2); }
  else { o = wd_paper(p, texel); gain = 1.0 / mix(mix(vec3f(0.988, 0.935, 0.889), vec3f(1.012, 0.962, 0.917), m1), vec3f(1.057, 1.017, 0.980), m2); hb = mix(mix((0.00002), (0.00000), m1), (0.00007), m2); }
  // stored as its square root, so factors up to 4 fit and darks keep precision; wd_apply squares it
  d.color = sqrt(clamp(o.c * gain, vec3f(0.0), vec3f(4.0)));
  d.height = clamp(o.h - hb, -0.01, 0.01);
  d.cavity = saturate(o.cav);
  d.rough = o.r + select(0.0, o.v, part == 2u);
  d.metal = saturate(o.fr);
  // paper translucency, kept inside the 0..0.5 the streamer stores
  d.variance = select(0.5 * saturate(o.v), 0.0, part == 2u);
  return d;
}
`;

export const APPLY = /* wgsl */ `
fn wd_apply(s: TxS, part: u32, host: TxHost) -> TxOut {
  var o = tx_out(host);
  if (part != 2u && part != 3u) { return o; }
  let w = s.k * (1.0 - host.snow);
  let wood = part == 2u;
  let tn = -s.slope * w;
  let kd = host.lt.xy / max(length(host.lt.xy), 0.2);
  // how far this face turns toward the sun, bounded both ways so light gained and lost cancel
  let rel = tanh(dot(tn, kd) * select(2.6, 3.0, wood));
  // the normal takes only the share of that swing the host's wrapped sunlight has room for
  let run = max(length(host.lt.xy), 0.2);
  let room = clamp((host.lt.z + 0.25) / run, 0.0, 1.0);
  let along = dot(tn, kd);
  o.tn = kd * rel * room * 0.8 + (tn - kd * along) * 0.4;
  // hoar thickens low on the wood and where the host already frosts
  let fk = 1.1 + 0.5 * host.frost + 0.2 * (1.0 - smoothstep(0.1, 0.6, host.hag));
  let fr = saturate(s.metal * fk) * w * 0.9;
  let fc = min(vec3f(0.8, 0.9, 1.1), host.alb * vec3f(2.4, 2.9, 3.7) + vec3f(0.1, 0.13, 0.2));
  // the mean share of hoar is taken back out of the base so the surface keeps its brightness
  let fm = min(select(0.017, 0.078, wood) * fk * 0.9, 0.3);
  let base = max((host.alb - fc * fm) / (1.0 - fm), host.alb * 0.5);
  // in sunlight the film's shoulder swallows brightening while darkening still shows, so contrast eases and lifts there
  let lit = max(smoothstep(-0.3, 0.1, host.lt.z), smoothstep(-0.75, -0.3, dot(host.lt, host.vt))) * mix(0.5, 1.0, saturate(host.vis));
  let con = mix(1.0, select(1.0, 1.15, wood), lit);
  let ev = mix(mix(select(1.095, 1.06, wood), select(1.05, 1.30, wood), lit), select(1.1, 1.2, wood), smoothstep(0.0012, 0.0028, host.foot)) * select(mix(1.0, 0.94, lit), 1.0, wood);
  let c = max(s.color, vec3f(0.0));
  var col = max(mix(vec3f(1.0), c * c, con), vec3f(0.0)) * (1.0 + select(0.45, 0.65, wood) * rel * min(con, 1.0));
  // thin paper rims glow amber where sunlight passes through them, most when seen against the sun
  let tr = select(saturate(s.variance * 2.0), 0.0, wood) * w;
  let thru = tr * (0.5 + 0.5 * saturate(0.5 - 0.5 * dot(host.lt, host.vt)));
  col *= mix(vec3f(1.0), vec3f(1.4, 1.05, 0.68), thru);
  o.alb = mix(host.alb, base * col * ev, w);
  o.rough = clamp(host.rough + s.rough * w, 0.25, 1.0);
  // relief keeps reading in shade
  o.shade = host.shade * (1.0 + select(0.4, 0.6, wood) * rel) * (1.0 + 0.3 * thru);
  // on wood the furrows also hold back skylight
  if (wood) { o.shade *= mix(1.0, clamp(0.6 + 0.45 * c.g * c.g, 0.6, 1.5), w); }
  o.alb = mix(o.alb, fc, fr);
  return o;
}`;
