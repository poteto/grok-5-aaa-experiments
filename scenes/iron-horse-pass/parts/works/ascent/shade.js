//
export const shadeWGSL = (lib) =>
  lib +
  /* wgsl */ `
struct AwI { o: vec4f, x: vec4f, y: vec4f, z: vec4f, q: vec4f, e: vec4f, w: vec4f, k: vec4f };
// a: albedo gain, fill, wrap, bounce   b: s0 of table, table step, seep bucket origin, debug   c: tint rgb, soot gain   d: lime gain, moss gain, bump, lod
struct AwU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f };
@group(1) @binding(0) var<uniform> awU: AwU;
@group(1) @binding(1) var<storage, read> awI: array<AwI>;
@group(1) @binding(2) var<storage, read> awT: array<vec4f>;
@group(1) @binding(3) var awTex: texture_2d_array<f32>;
@group(1) @binding(4) var awS: sampler;
@group(1) @binding(5) var awF: texture_2d_array<f32>;

struct AwV { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec4f, @builtin(instance_index) ii: u32 };
struct AwO {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f, @location(1) n: vec3f,
  @location(2) c: vec4f,   // u, v, depth, hag
  @location(3) d: vec4f,   // soot, lime, damp, grow
  @location(4) e: vec4f,   // s, l, tone, ao
  @location(5) q: vec4f,   // local x, y (m), z share, aux
  @location(6) @interpolate(flat) id: vec2u,
};

fn awH(x: f32) -> f32 { var p = fract(x * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
fn awH3(x: f32) -> vec3f { var p = fract(vec3f(x) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }
fn awSS(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn awN(p: vec2f, s: f32) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = hash13(vec3f(i, s)); let b = hash13(vec3f(i + vec2f(1, 0), s)); let c = hash13(vec3f(i + vec2f(0, 1), s)); let d = hash13(vec3f(i + vec2f(1, 1), s));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) - 0.5; }

struct AwG { p: vec3f, n: vec3f, l: vec3f, ao: f32 };

// Shape one stone from its template.
fn awStone(v: AwV, I: AwI) -> AwG {
  let hx = length(I.x.xyz); let hy = length(I.y.xyz); let D = length(I.z.xyz);
  let X = I.x.xyz / hx; let Y = I.y.xyz / hy; let Z = I.z.xyz / D;
  let seed = I.o.w * 97.0; let kind = I.q.w; let rough = I.k.z;
  let g = v.a.xy; let fr = v.a.z;
  let hm = min(hx, hy);
  let dressed = select(0.0, 1.0, (kind > 0.5 && kind < 1.5) || (kind > 2.5 && kind < 4.5) || kind > 5.5);
  let rub = select(0.0, 1.0, kind > 1.5 && kind < 2.5);
  var ins = min(v.c.x * select(1.0, 0.4, kind > 5.5) * mix(1.0, 0.55, dressed) * mix(1.0, 1.3, rub), hm * 0.6);
  let ex = max((hx - ins) * (1.0 - fr), 0.0); let ey = max((hy - ins) * (1.0 - fr), 0.0);
  var x = g.x * ex; var y = g.y * ey;
  // chipped and rounded corners, each its own
  let cid = step(0.0, g.x) + 2.0 * step(0.0, g.y);
  let ch = awH(seed + cid * 3.7);
  let corner = awSS(0.55, 1.0, abs(g.x)) * awSS(0.45, 1.0, abs(g.y)) * (1.0 - fr);
  let cut = (select(0.012, 0.07, ch > 0.6) * (0.5 + ch) * rough * (1.0 - 0.6 * dressed) + rub * hm * (0.15 + 0.5 * ch)) ;
  let cc = min(cut, hm * 0.7) * corner;
  x -= sign(g.x) * cc; y -= sign(g.y) * cc;
  // wander of the outline
  let wob = awN(vec2f(x, y) * 5.0 + seed, 1.0);
  let edgeK = 1.0 - awSS(0.0, 0.5, fr);
  x += v.b.x * wob * 0.02 * rough * edgeK * (1.0 + rub * 2.0);
  y += v.b.y * wob * 0.02 * rough * edgeK * (1.0 + rub * 2.0);
  // relief of the boss
  let r3 = awH3(seed * 1.3);
  var z = v.c.y;
  let face = awSS(0.3, 0.9, z);
  let bump = awN(vec2f(x, y) * 3.2 + seed * 3.0, 2.0) * 0.9 + awN(vec2f(x, y) * 8.0 + seed, 3.0) * 0.35;
  let tilt = (r3.xy - 0.5) * vec2f(0.9, 1.1) * rough;
  z = z + face * (bump * 0.8 * rough + dot(tilt, g) * 0.5) * (1.0 - 0.5 * dressed);
  z = max(z, select(0.15, -0.6, v.c.y < 0.0));
  // wedge and cut ends
  let xs = x * (1.0 + I.q.z * (y / hy)) + mix(I.k.x, I.k.y, saturate(x / hx * 0.5 + 0.5)) * y;
  var o: AwG;
  o.p = I.o.xyz + X * xs + Y * y + Z * (z * D);
  let rim = v.b.xy * v.b.z * mix(1.0, 0.8, dressed) * clamp(D / 0.07, 0.5, 1.6);
  let nl = vec2f(rim) - tilt * face * 0.35 + vec2f(bump, awN(vec2f(x, y) * 3.2 + seed * 5.0, 4.0)) * 0.5 * face * rough;
  o.n = normalize(X * nl.x + Y * nl.y + Z);
  o.l = vec3f(x, y, z); o.ao = v.b.w;
  return o;
}

fn awXf(v: AwV, I: AwI) -> vec3f { return I.o.xyz + I.x.xyz * v.a.x + I.y.xyz * v.a.y + I.z.xyz * v.a.z; }

@vertex fn vs(v: AwV) -> AwO {
  var o: AwO; let m = u32(v.a.w + 0.5);
  o.id = vec2u(m, v.ii);
  if (v.ii == 0u) {
    o.w = v.a.xyz; o.n = v.b.xyz; o.c = v.c; o.d = v.d; o.e = vec4f(v.e.xy, v.e.z, v.b.w); o.q = vec4f(0.0, 0.0, 1.0, v.e.w);
  } else {
    let I = awI[v.ii];
    if (m == 3u) {
      let s = awStone(v, I);
      o.w = s.p; o.n = s.n;
      let X = normalize(I.x.xyz); let Y = normalize(I.y.xyz);
      let r = s.p - I.o.xyz;
      // continuous wall coordinates: along the wall and up
      // stones on faces across the track read their own strip of the field; aux holds their true station
      let side = I.z.w != 0.0;
      let H = awHead(select(I.x.w, I.z.w, side));
      let along = dot(r, H); let across = dot(r, vec3f(-H.z, 0.0, H.x));
      o.c = vec4f(I.e.x + s.l.x, I.e.y + s.l.y, I.e.z - r.y, I.e.w + r.y);
      o.d = vec4f(I.w.xyz, I.k.w);
      o.e = vec4f(I.x.w + select(along, across, side), select(I.y.w + across, I.y.w, side), I.q.x, I.w.w * s.ao);
      o.q = vec4f(s.l, I.z.w);
    } else {
      var p = awXf(v, I);
      o.w = p; o.n = normalize(I.x.xyz * v.b.x + I.y.xyz * v.b.y + I.z.xyz * v.b.z);
      o.c = vec4f(v.c.xy, v.c.z, v.c.w);
      o.d = vec4f(I.w.xyz, I.k.w);
      o.e = vec4f(I.x.w, I.y.w, I.q.x, I.w.w * v.b.w);
      o.q = vec4f(v.a.xyz, I.z.w);
    }
  }
  o.pos = frame.viewProj * vec4f(o.w, 1.0);
  return o;
}
@vertex fn vsShadow(v: AwV) -> @builtin(position) vec4f {
  if (v.ii == 0u) { return shadowClip(v.a.xyz); }
  let I = awI[v.ii];
  if (u32(v.a.w + 0.5) == 3u) { return shadowClip(awStone(v, I).p); }
  return shadowClip(awXf(v, I));
}

// table: [0, NT) heading x, z, rail y, ground; then buckets; then seeps
fn awHead(s: f32) -> vec3f { let i = clamp(i32((s - awU.b.x) / awU.b.y), 0, i32(awU.e.x) - 1); let h = awT[i]; return vec3f(h.x, 0.0, h.y); }
fn awRail(s: f32) -> vec2f { let f = clamp((s - awU.b.x) / awU.b.y, 0.0, awU.e.x - 1.001); let i = i32(f); return mix(awT[i].zw, awT[i + 1].zw, fract(f)); }

// a painted mask broken into tongues: crisp where the mask is partial, solid where it is full
fn awMask(f: f32, k: f32, lo: f32, hi: f32) -> f32 { return awSS(lo, hi, f + k * saturate(f * 4.0)); }

fn awTx(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f { return textureSampleGrad(awTex, awS, uv, l, dx, dy).rgb; }

// Seeps: lime fans, damp runs and rust below drains and weep holes. Returns (lime, damp, rust)
fn awSeep(s: f32, y: f32, l: f32, foot: f32) -> vec3f {
  var r = vec3f(0.0);
  let b = i32(floor((s - awU.b.x) / 4.0));
  if (b < 0 || b >= i32(awU.e.y)) { return r; }
  let B = awT[i32(awU.e.x) + b];
  let lod = clamp(log2(max(foot / 0.02, 1.0)), 0.0, 6.0);
  for (var k = 0; k < 4; k++) {
    let i = i32(B[k]); if (i < 0) { break; }
    let A = awT[i]; let C = awT[i + 1]; // A: s, y, len, width   C: side, kind, strength, slot
    if (C.x * l < 0.0) { continue; }
    let dy = (A.y - y) / A.z; let dx = (s - A.x) / A.w;
    if (dy < 0.0 || dy > 1.0 || abs(dx) > 0.5) { continue; }
    let uv = vec2f((C.w + 0.5 + dx) * 0.25, dy);
    let f = textureSampleLevel(awTex, awS, uv, 6, lod).g * C.z;
    if (C.y < 0.5) { r.x = max(r.x, f); r.y = max(r.y, f * 0.6); } else if (C.y < 1.5) { r.y = max(r.y, f); } else { r.z = max(r.z, f); }
  }
  return r;
}

fn awStoneCol(tone: f32, hue: f32) -> vec3f {
  // warm limestone and gneiss: grey-buff through ochre to a cooler grey
  let base = awU.c.rgb;
  let t = mix(vec3f(0.93, 0.98, 1.06), vec3f(1.08, 0.99, 0.88), hue);
  return base * t * mix(0.62, 1.38, tone);
}

@fragment fn fs(i: AwO, @builtin(front_facing) front: bool) -> GOut {
  let dwx = dpdx(i.w); let dwy = dpdy(i.w); let dcx = dpdx(i.c.xy); let dcy = dpdy(i.c.xy); let dqx = dpdx(i.q.xy); let dqy = dpdy(i.q.xy);
  let dex = dpdx(vec2f(i.e.x, i.w.y)); let dey = dpdy(vec2f(i.e.x, i.w.y));
  let foot = max(sqrt(length(dwx) * length(dwy)), 1e-4);
  let m = i.id.x;
  var G = normalize(i.n);
  let V = normalize(frame.camPos.xyz - i.w); let L = frame.sunDir.xyz; let U = vec3f(0.0, 1.0, 0.0);
  var s = surf(vec3f(0.2), 0.85, 0.0, G); s.f0 = vec3f(0.03);
  var ao = i.e.w; var shade = 1.0; var fillK = 1.0; var sp = i.w; var sn = G;
  let H = awHead(i.e.x); let Rt = vec3f(-H.z, 0.0, H.x);

  if (m == 6u) {
    // ---- plants
    let I = awI[i.id.y]; let kind = i.c.w; let t = i.c.x; let id = i.c.z;
    let dry = I.q.y;
    var c: vec3f;
    let green = mix(vec3f(0.07, 0.10, 0.03), vec3f(0.13, 0.14, 0.045), id);
    let straw = mix(vec3f(0.24, 0.17, 0.08), vec3f(0.34, 0.25, 0.12), id);
    let rust = mix(vec3f(0.26, 0.09, 0.03), vec3f(0.36, 0.20, 0.05), fract(id * 7.0));
    if (kind < 0.5) { c = mix(green, straw, saturate(dry + (id - 0.5) * 0.6 + t * 0.3)); c *= mix(0.5, 1.15, t); }
    else if (kind < 1.5) { c = mix(green * 1.1, mix(straw, rust, 0.5), saturate(dry + (id - 0.5) * 0.5 + t * 0.25)); c *= mix(0.55, 1.1, t); }
    else if (kind < 2.5) { c = mix(green, mix(rust, straw, step(0.6, fract(I.o.w * 13.0))), saturate(dry + (id - 0.5) * 0.7)); if (id < 0.0) { c = vec3f(0.06, 0.045, 0.035); } }
    else { c = mix(green * 0.9, rust, saturate(dry + (id - 0.5) * 0.6)); }
    s.albedo = c * mix(0.75, 1.25, I.q.x); s.rough = 0.7; s.wrap = 0.6; s.trans = s.albedo * vec3f(0.9, 0.8, 0.5); s.f0 = vec3f(0.02);
    sn = normalize(G + L * 0.7); sp = i.w + L * 0.25; fillK = 0.6;
  } else if (m == 5u) {
    // ---- wrought iron, rusting
    let k = 0.7; let a = awTx(7, i.c.xy * k, dcx * k, dcy * k); let b = awTx(5, i.c.xy * 1.3, dcx * 1.3, dcy * 1.3);
    let rust = awSS(0.35, 0.7, a.x * 0.6 + a.y * 0.5 + (i.e.z - 0.5));
    s.albedo = mix(vec3f(0.035, 0.033, 0.032), vec3f(0.13, 0.06, 0.03) * (0.6 + 0.8 * b.x), rust * 0.85);
    s.rough = mix(0.5, 0.85, rust); s.f0 = mix(vec3f(0.08), vec3f(0.03), rust);
    fillK = 0.5;
  } else if (m == 8u) {
    s.albedo = vec3f(0.012, 0.011, 0.01); ao = 0.3; shade = 0.0; fillK = 0.0; s.f0 = vec3f(0.0);
  } else if (m == 12u) {
    // ---- weathered paint: i.d.xyz colour, tone wear
    let a = awTx(7, i.c.xy * 1.7, dcx * 1.7, dcy * 1.7); let b = awTx(5, i.c.xy * 2.0, dcx * 2.0, dcy * 2.0);
    let chip = awSS(0.62, 0.66, a.y * 0.7 + a.x * 0.5 + (i.e.z - 0.5) * 0.6 - 0.1);
    s.albedo = mix(i.d.xyz * (0.8 + 0.4 * a.x), vec3f(0.12, 0.10, 0.085) * (0.7 + 0.6 * b.x), chip);
    s.rough = 0.75; fillK = 0.6;
  } else if (m == 13u) {
    // ---- silvered timber: u along the grain
    let k = vec2f(0.08, 2.5); let a = awTx(7, i.c.xy * k + i.e.z * 3.1, dcx * k, dcy * k);
    let k2 = vec2f(0.05, 0.6); let st = awTx(6, vec2f(i.c.y * 0.9, i.c.x * 0.05) + i.e.z, dcx.yx * vec2f(0.9, 0.05), dcy.yx * vec2f(0.9, 0.05)).b;
    let chk = awSS(0.55, 0.8, st);
    var c = mix(vec3f(0.10, 0.085, 0.07), vec3f(0.24, 0.215, 0.185), saturate(a.x * 0.8 + a.y * 0.5 - 0.15 + (i.e.z - 0.5) * 0.8));
    c = mix(c, c * i.d.xyz, i.d.w);
    s.albedo = c * (1.0 - 0.6 * chk); s.rough = 0.85; fillK = 0.6;
  } else if (m == 14u) {
    // ---- jointed living rock, projected on three fixed axes
    let FH = vec3f(0.88, 0.0, -0.475); let FR = vec3f(0.475, 0.0, 0.88);
    let p = vec3f(dot(i.w, FH), -i.w.y, dot(i.w, FR));
    let px = vec3f(dot(dwx, FH), -dwx.y, dot(dwx, FR)); let py = vec3f(dot(dwy, FH), -dwy.y, dot(dwy, FR));
    let gl = vec3f(dot(G, FH), G.y, dot(G, FR));
    var w = pow(abs(gl), vec3f(5.0)); w /= w.x + w.y + w.z;
    let k = 1.0 / 16.0;
    let tx = awTx(8, p.zy * k, px.zy * k, py.zy * k); let ty = awTx(8, p.xz * k + 0.4, px.xz * k, py.xz * k); let tz = awTx(8, p.xy * k + 0.7, px.xy * k, py.xy * k);
    let t = tx * w.x + ty * w.y + tz * w.z;
    let pert = (FR * (tx.x - 0.5) - U * (tx.y - 0.5)) * w.x + (FH * (ty.x - 0.5) + FR * (ty.y - 0.5)) * w.y + (FH * (tz.x - 0.5) - U * (tz.y - 0.5)) * w.z;
    let q = select(select(p.xy, p.zy, w.x > w.z), p.xz, w.y > max(w.x, w.z));
    let qx = select(select(px.xy, px.zy, w.x > w.z), px.xz, w.y > max(w.x, w.z)); let qy = select(select(py.xy, py.zy, w.x > w.z), py.xz, w.y > max(w.x, w.z));
    let nb = awTx(7, q / 40.0, qx / 40.0, qy / 40.0); let nm = awTx(7, q / 9.0 + 0.3, qx / 9.0, qy / 9.0);
    let fa = awTx(4, q * 0.3, qx * 0.3, qy * 0.3);
    var c = vec3f(0.175, 0.168, 0.158) * max(t.z * 2.0, 0.1) * mix(0.85, 1.15, i.e.z);
    // patchy dark coating and a little iron stain
    let coat = awSS(0.5, 0.56, nb.x + (t.z - 0.5) * 0.4 + (nm.x - 0.5) * 0.3);
    c *= mix(1.15, 0.72, coat);
    c *= mix(vec3f(1.0), vec3f(1.03, 0.9, 0.76), awSS(0.55, 0.7, nb.x * 0.5 + i.e.z * 0.5) * 0.8);
    let ks = vec2f(1.0 / 20.0, 1.0 / 36.0); let st = awTx(9, q * ks, qx * ks, qy * ks);
    c *= 1.0 - 0.45 * awSS(0.3, 0.7, st.y * 0.8 + st.x * 0.4) * (1.0 - w.y);
    let turf = awSS(0.62, 0.7, G.y + (i.d.w - 0.5) * 0.5 + (nm.x - 0.5) * 0.4 + (t.z - 0.5) * 0.3 - 0.12);
    c = mix(c, mix(vec3f(0.06, 0.065, 0.03), vec3f(0.13, 0.11, 0.055), nm.y) * (0.6 + 0.8 * t.z), turf);
    s.albedo = c * awU.a.x; s.rough = 0.88;
    let pt = pert * 2.2 + (FH * (fa.x - 0.5) + U * (fa.y - 0.5)) * 0.6;
    s.n = normalize(G + (pt - G * dot(pt, G)) * (1.0 - 0.6 * turf));
    ao *= mix(0.7, 1.0, saturate(t.z * 2.0));
    // sky key across from the sun keeps the shaded faces modelled
    let key = normalize(vec3f(-L.x, 0.9, -L.z) + FR * 0.6);
    s.albedo *= mix(1.0, 0.7 + 0.75 * saturate(dot(s.n, key) * 0.6 + 0.4), 1.0 - awSS(0.0, 0.3, dot(G, L)));
    sp = i.w + G * 0.5; fillK = 0.7;
  } else if (m == 7u) {
    // ---- debris cushion: scree, soil and turf. d = (turf, scree, damp, soil)
    let k = 0.45; let uv = i.c.xy * k;
    let A = awTx(2, uv, dcx * k, dcy * k); let B = awTx(3, uv, dcx * k, dcy * k);
    let k3 = 1.3; let A2 = awTx(2, uv.yx * 2.9 + 0.3, dcx.yx * k3, dcy.yx * k3); let B2 = awTx(3, uv.yx * 2.9 + 0.3, dcx.yx * k3, dcy.yx * k3);
    let N1 = awTx(7, i.c.xy * 0.06, dcx * 0.06, dcy * 0.06); let N2 = awTx(7, i.c.xy * 0.31, dcx * 0.31, dcy * 0.31);
    let big = awSS(0.45, 0.6, N2.x + (i.d.y - 0.5) * 0.5);
    let st = mix(A2, A, big); let sb = mix(vec3f(B2.y, B2.x, B2.z), B, big);
    let stoneC = mix(vec3f(0.16, 0.155, 0.15), vec3f(0.34, 0.32, 0.29), st.x) * mix(1.0, 0.35, sb.z);
    let soilC = mix(vec3f(0.09, 0.07, 0.05), vec3f(0.16, 0.13, 0.10), N2.y);
    let turfC = mix(vec3f(0.11, 0.10, 0.045), vec3f(0.24, 0.18, 0.09), saturate(N1.x * 1.2 + (N2.z - 0.5))) * (0.7 + 0.6 * N2.y);
    let scree = awSS(0.4, 0.6, i.d.y + (N1.x - 0.5) * 0.8 + (N2.y - 0.5) * 0.5 + (st.z - 0.4) * 0.5);
    let turf = awSS(0.4, 0.6, i.d.x + (N1.x - 0.5) * 0.9 + (N2.z - 0.5) * 0.6) * (1.0 - scree * 0.85);
    var c = mix(mix(soilC, stoneC, scree), turfC, turf);
    c *= 1.0 - 0.4 * i.d.z;
    s.albedo = c;
    let T = normalize(H - G * dot(H, G)); let Bt = cross(G, T);
    let sl = (sb.xy * 2.0 - 1.0) * scree * (1.0 - turf);
    s.n = normalize(G + (T * sl.x - Bt * sl.y) * 0.9 + (T * (N2.y - 0.5) + Bt * (N2.z - 0.5)) * 0.5);
    ao *= mix(1.0, 0.5 + 0.5 * st.y, scree * (1.0 - turf));
    s.rough = 0.92; fillK = 0.5;
  } else {
    // ---- masonry and stone
    var tone = i.e.z; var hue = 0.5; var joint = 0.0; var cav = 1.0; var hgt = 0.6;
    var sl = vec2f(0.0); var T: vec3f; var Bt: vec3f; var FN = G;
    var tuv = i.c.xy; var tdx = dcx; var tdy = dcy;
    var fresh = 0.0; var bumpK = 1.0; var edge = 0.0; var kind = 0.0; var dry = 0.0;
    var wuv = vec2f(i.e.x + i.e.y * 0.9, i.w.y); // weathering coordinates
    var wdx = dex; var wdy = dey;
    let inst = i.id.y != 0u;
    if (m == 3u) {
      let I = awI[i.id.y];
      let hx = length(I.x.xyz); let hy = length(I.y.xyz);
      T = I.x.xyz / hx; Bt = I.y.xyz / hy; FN = normalize(I.z.xyz);
      hue = I.q.y; kind = I.q.w;
      tuv = i.q.xy + vec2f(I.o.w * 17.0, I.o.w * 31.0); tdx = dqx; tdy = dqy;
      let ed = min(hx - abs(i.q.x), hy - abs(i.q.y));
      edge = 1.0 - awSS(0.0, 0.06, ed);
      hgt = saturate(i.q.z);
      cav = mix(0.55, 1.0, awSS(0.0, 0.8, i.q.z));
      if (kind > 2.5 && kind < 3.5) { fresh = 1.0; }
      if (kind > 1.5 && kind < 2.5) { dry = 1.0; }
      bumpK = mix(1.0, 0.55, select(0.0, 1.0, kind == 1.0 || kind == 3.0 || kind == 4.0)) * clamp(I.k.z, 0.4, 1.4);
      // the boss up-sun shades the near edge of this one
      let ls = vec2f(dot(L, T), dot(L, Bt)); let ln = dot(L, FN);
      if (ln > 0.0) {
        let D = length(I.z.xyz);
        let reach = D * 0.9 / max(ln, 0.12);
        let toE = vec2f(hx - i.q.x * sign(ls.x), hy - i.q.y * sign(ls.y));
        let jit = 0.6 + 0.8 * awH(I.o.w * 51.0);
        let sx = select(1e3, toE.x / max(abs(ls.x), 1e-3), abs(ls.x) > 0.05); let sy = select(1e3, toE.y / max(abs(ls.y), 1e-3), abs(ls.y) > 0.05);
        let d = min(sx, sy) + (awN(i.q.xy * 9.0 + I.o.w * 40.0, 7.0)) * 0.08;
        let rr = min(reach, 0.35) * jit * (0.4 + 0.6 * I.k.z);
        shade = mix(0.35, 1.0, awSS(rr * 0.5, rr * 1.1 + foot, d));
        shade = mix(shade, 0.9, awSS(0.03, 0.1, foot));
      }
      sn = FN; sp = i.w + FN * 0.12;
    } else {
      // tangent frame from derivatives
      let r1 = cross(dwy, G); let r2 = cross(G, dwx);
      let t0 = r1 * dcx.x + r2 * dcy.x; let b0 = r1 * dcx.y + r2 * dcy.y;
      let im = inverseSqrt(max(max(dot(t0, t0), dot(b0, b0)), 1e-20));
      T = t0 * im; Bt = b0 * im;
      if (m == 11u) {
        let I = awI[i.id.y]; hue = I.q.y; tuv = i.c.xy * length(I.x.xyz) + I.o.w * 9.0; tdx = dcx * length(I.x.xyz); tdy = dcy * length(I.x.xyz);
        dry = 2.0; wuv = i.w.xz + i.w.y; wdx = dwx.xz; wdy = dwy.xz; sp = i.w + G * 0.05;
      } else if (m == 0u || m == 1u || m == 9u) {
        let rub = m == 1u; let k = select(1.0 / 8.0, 1.0 / 4.0, rub) * select(1.0, 1.25, m == 9u);
        let li = select(0, 2, rub);
        let uv = vec2f(tuv.x, -tuv.y) * k; let dx = vec2f(tdx.x, -tdx.y) * k; let dy = vec2f(tdy.x, -tdy.y) * k;
        let A = awTx(li, uv, dx, dy); let B = awTx(li + 1, uv, dx, dy);
        tone = saturate(A.x + (i.e.z - 0.5)); cav = A.y; hgt = A.z; joint = B.z;
        hue = fract(A.x * 3.7 + 0.2);
        sl = vec2f(B.x * 2.0 - 1.0, -(B.y * 2.0 - 1.0)) * 1.3;
        if (rub) { dry = 1.0; }
        // self shadow from the height field
        let ls = vec2f(dot(L, T), -dot(L, Bt)); let ln = dot(L, G);
        if (ln > 0.0 && foot < 0.08) {
          var occ = 0.0; let rise = ln / max(length(ls), 0.05); let dir = normalize(ls + 1e-5);
          for (var j = 1; j <= 4; j++) { let d = 0.03 * f32(j * j) * 0.6; let hh = textureSampleLevel(awTex, awS, uv + dir * d * k, li, 1.0).z; occ = max(occ, saturate(((hh - A.z) * 0.14 - d * rise) * 30.0)); }
          shade = 1.0 - 0.7 * occ * (1.0 - awSS(0.04, 0.08, foot));
        }
        bumpK = 0.6;
      } else if (m == 2u || m == 10u) {
        joint = 1.0; cav = 0.5; hgt = 0.0; if (m == 10u) { dry = 1.0; }
      } else if (m == 4u) {
        // dressed run with joints every aux metres
        let jl = max(i.q.w, 0.3); let cell = floor(tuv.x / jl); let f = (fract(tuv.x / jl)) * jl;
        let e = min(f, jl - f);
        tone = saturate(i.e.z + (awH(cell * 1.7 + 3.0) - 0.5) * 0.25); hue = awH(cell * 3.1);
        joint = 1.0 - awSS(0.006, 0.014 + foot, e);
        joint *= 1.0 - awSS(0.03, 0.1, foot) * 0.6;
        edge = 1.0 - awSS(0.0, 0.05, e);
        tuv += awH(cell) * 7.0; bumpK = 0.5; kind = 1.0;
      }
    }
    // fine split-face relief and grain
    let kf = 0.5;
    let fa = awTx(4, tuv * kf, tdx * kf, tdy * kf); let fb = awTx(5, tuv * kf, tdx * kf, tdy * kf);
    let near = 1.0 - awSS(0.004, 0.03, foot);
    var fsl = (fa.xy * 2.0 - 1.0) * bumpK * awU.d.z;
    if (foot < 0.006) { let k2 = 2.3; let f2 = awTx(4, tuv * k2 + 0.37, tdx * k2, tdy * k2); fsl += (f2.xy * 2.0 - 1.0) * 0.5 * bumpK; }
    sl += fsl * (1.0 - joint * 0.7);

    // broad variation
    let kb = 1.0 / 23.0; let nb = awTx(7, wuv * kb, wdx * kb, wdy * kb);
    let km = 1.0 / 5.3; let nm = awTx(7, wuv * km + 0.21, wdx * km, wdy * km);

    var c = awStoneCol(tone, hue);
    if (dry > 0.5) { c = mix(c, vec3f(lum(c)) * vec3f(1.0, 0.99, 0.97), 0.55) * 0.82; }
    if (dry > 1.5) { c = mix(vec3f(0.17, 0.165, 0.16), vec3f(0.33, 0.31, 0.285), tone) * mix(vec3f(0.95, 1.0, 1.05), vec3f(1.07, 1.0, 0.92), hue); }
    c *= 0.78 + 0.44 * fb.x;
    c *= 0.86 + 0.28 * nb.x;
    c *= mix(1.0, 0.9 + 0.2 * fa.z, 0.6);
    // mortar
    var mc = awU.c.rgb * vec3f(0.78, 0.78, 0.8) * (0.8 + 0.4 * nm.y);
    if (dry > 0.5) { mc = vec3f(0.035, 0.03, 0.025); }
    if (m == 2u) { mc *= 0.62; }
    c = mix(c, mc, joint);
    if (fresh > 0.5) { c = mix(c, awU.c.rgb * vec3f(1.12, 1.14, 1.2) * (0.85 + 0.3 * fb.x), 0.75); }

    // ---- weathering
    let depth = i.c.z; let hag = i.c.w;
    let keep = 1.0 - 0.8 * fresh;
    var soot = 0.0; var lime = 0.0; var damp = i.d.z; var grow = i.d.w; var rust = 0.0;
    if (dry < 1.5) {
      // structure field
      let fuv = vec2f((i.e.x - awU.b.x) / awU.e.z, (i.w.y - awU.b.z) / awU.e.w);
      let F = textureSampleLevel(awF, sLin, fuv, select(0, 1, i.e.y < 0.0), 0.0) * awU.f.xwyz;
      let ks = vec2f(1.0 / 24.0, 1.0 / 32.0);
      let fl = awTx(6, vec2f(wuv.x * ks.x, clamp(depth * ks.y, 0.002, 0.995)), wdx * ks, wdy * ks).r;
      let kst = 1.0 / 12.0; let st = awTx(6, vec2f(wuv.x, -wuv.y) * kst, wdx * kst, wdy * kst).b;
      let kst2 = vec2f(1.0 / 5.0, 1.0 / 9.0); let st2 = awTx(6, vec2f(wuv.x, -wuv.y) * kst2 + 0.5, wdx * kst2, wdy * kst2).b;
      let streak = st * 0.65 + st2 * 0.5;
      let vert = 1.0 - awSS(0.5, 0.9, abs(FN.y));
      let S = awSeep(i.e.x, i.w.y, i.e.y, foot);
      // crisp tongues break up the painted plumes; each stone takes the weather a little differently
      let kc = vec2f(1.0 / 24.0, 1.0 / 40.0);
      let Wk = awTx(9, vec2f(wuv.x, -wuv.y) * kc, wdx * kc, wdy * kc);
      let fine = Wk.x - 0.33; let broad = Wk.y - 0.4;
      let sk = fine * 0.7 + broad * 0.8;
      let bs = (tone - 0.5) * 0.35 + (hue - 0.5) * 0.2;
      let crv = max(joint, edge * 0.6);
      let sg = i.d.x + F.r * 0.4;
      let plume = awMask(F.r, sk + bs * 0.6 + crv * 0.15, 0.2, 0.5) * (0.75 + 0.5 * Wk.x);
      soot = saturate((fl * 1.3 * vert + exp(-max(depth, 0.0) / 1.2) * 0.5) * sg + plume * 0.75 + max(i.d.x - 1.0, 0.0) * (0.5 + streak));
      soot *= awU.c.w * (0.75 + 0.5 * nm.y);
      let lg = i.d.y;
      let chalk = awMask(F.g + i.d.y * saturate(F.g * 3.0), fine * 1.8 + broad * 0.4 + bs * 0.3 + crv * 0.3, 0.45, 0.7) * select(1.0, 0.6, kind == 4.0);
      lime = saturate(S.x * 1.4 + chalk * 0.75 + awSS(0.55, 0.95, lg * (0.45 + streak * 1.1) + (nm.x - 0.5) * 0.4) * 0.8) * awU.d.x;
      // lime gathers in joints first
      lime = saturate(lime * (1.0 + 0.6 * max(joint, edge * 0.6)) );
      let stain = awMask(F.b, sk * 1.1 + bs * 0.6 + crv * 0.1, 0.2, 0.46) * (0.85 + 0.3 * Wk.y);
      damp = saturate(damp + stain + S.y * 1.2 + (1.0 - awSS(0.0, 3.5 + 3.0 * nb.x, hag + (nm.x - 0.5) * 2.0)) * 0.85);
      rust = S.z;
      grow = saturate(grow + F.a * (0.8 + sk * 0.8));
      // rising damp and moss
      let low = 1.0 - awSS(0.0, 2.5 + 4.0 * nb.x, hag);
      let up = awSS(0.3, 0.9, G.y);
      let north = awSS(0.2, -0.6, dot(FN, L));
      let crev = max(max(joint, edge * 0.8), 1.0 - cav);
      let mossP = grow * 0.8 + low * 0.55 + (damp - stain * 0.45) * 0.35 + up * 0.18 + north * 0.12 + crev * 0.35 * saturate(grow + low + damp + 0.15) + dry * 0.12;
      let moss = awSS(0.62, 0.78, mossP * awU.d.y + (nm.z - 0.5) * 0.7 + (nb.x - 0.5) * 0.6 + (fb.x - 0.5) * 0.2) * keep;
      // lichen on old exposed faces
      let lich = awSS(0.62, 0.75, fb.z * (0.6 + 0.6 * nb.x) + grow * 0.2) * (1.0 - joint) * keep * (1.0 - soot) * 0.55;

      c = mix(c, mix(vec3f(0.36, 0.37, 0.30), vec3f(0.36, 0.31, 0.22), step(0.7, nm.x)) * (0.8 + 0.4 * fb.x), lich * 0.6);
      // wetting after Lagarde: darker, richer, smoother
      let wet = damp * keep;
      c = mix(c, c * c / max(lum(c), 0.05) * 0.55, wet * 0.75);
      c = mix(c, c * vec3f(0.20, 0.19, 0.185), saturate(soot) * 0.85 * keep);
      c = mix(c, vec3f(0.20, 0.09, 0.035), saturate(rust) * 0.6);
      let lm = awSS(0.25, 0.6, lime + (fb.x - 0.5) * 0.3) * keep;
      c = mix(c, vec3f(0.62, 0.60, 0.55) * (0.85 + 0.3 * nm.y), lm * 0.7);
      let mossC = mix(vec3f(0.045, 0.06, 0.02), vec3f(0.13, 0.13, 0.04), saturate(nm.z * 1.3 - 0.2 + (fb.x - 0.5)));
      c = mix(c, mossC, moss * 0.9);
      s.rough = mix(mix(0.88, 0.55, wet * 0.8), 0.95, max(moss, lm));
      sl *= 1.0 - 0.5 * max(moss, lm * 0.6);
      s.f0 = vec3f(0.03) * (1.0 - 0.6 * saturate(soot));
    } else {
      let lich = awSS(0.6, 0.75, fb.z * (0.6 + 0.6 * nb.x));
      c = mix(c, vec3f(0.33, 0.34, 0.27), lich * 0.5);
      let moss = awSS(0.55, 0.75, grow + awSS(0.4, 1.0, G.y) * 0.3 + (nm.z - 0.5) * 0.8 - 0.3);
      c = mix(c, vec3f(0.07, 0.085, 0.03) * (0.7 + 0.6 * fb.x), moss);
      c *= 1.0 - 0.45 * damp;
      fillK = 0.6;
    }
    s.albedo = c * awU.a.x;
    s.n = normalize(G + T * sl.x + Bt * sl.y);
    ao *= mix(0.45, 1.0, cav) * mix(0.7, 1.0, fb.y);
    if (m == 3u) { s.gn = normalize(mix(G, FN, 0.6)); }
    shade *= mix(0.75, 1.0, fb.y);
    if (kind > 5.5) {
      // ---- roof slate: dark blue-grey, damp, with moss on a few slabs
      var sc = mix(vec3f(0.04, 0.043, 0.05), vec3f(0.1, 0.098, 0.095), tone) * (0.78 + 0.44 * fb.x) * (0.85 + 0.3 * nb.x) * (1.04 + 0.12 * fa.z);
      let wet = i.d.z;
      sc = mix(sc, sc * sc / max(lum(sc), 0.05) * 0.55, wet * 0.75);
      let crev = max(edge * 0.8, 1.0 - cav);
      let moss = awSS(0.6, 0.85, (i.d.w * 0.8 + wet * 0.22 + 0.18 * awSS(0.3, 0.9, G.y) + crev * 0.22) * awU.d.y + (nm.z - 0.5) * 0.9 + (nb.x - 0.5) * 0.6 + ((tone - 0.5) * 0.4 + (hue - 0.5) * 0.25) * 1.1);
      s.albedo = mix(sc, mix(vec3f(0.045, 0.06, 0.02), vec3f(0.13, 0.13, 0.04), saturate(nm.z * 1.3 - 0.2 + (fb.x - 0.5))), moss * 0.8) * awU.a.x;
      s.rough = mix(mix(0.88, 0.55, wet * 0.8), 0.95, moss); s.f0 = vec3f(0.03);
      s.n = normalize(G + (T * fsl.x + Bt * fsl.y) * 1.5 * (1.0 - 0.5 * moss));
    }
  }
  s.ao = ao; s.shade = shade;

  // ---- light
  var sun = 0.0;
  let gl = dot(s.gn, L);
  if ((gl > -0.12 || s.wrap > 0.0) && shade > 0.0) { sun = sunVis(sp, sn); }
  let F = field(i.w + sn * 0.4);
  let occ = trainOcc(i.w, s.n);
  var amb = fieldE(F, s.n) * occ;
  // open sky and sunlit ground fill the grazing and shaded faces
  let sky = fieldE(F, U);
  let fk = fillK * awU.a.y;
  amb = amb * (1.0 + 0.6 * fk) + sky * vec3f(1.0, 0.93, 0.84) * fk * 0.55 * (0.75 + 0.25 * s.n.y) * occ;
  var col = shadeSurf(s, i.w, sun, amb);
  // raking sun carried round the bosses, and warm bounce off the gorge
  if (awU.a.z > 0.0 && sun > 0.0) {
    let nl = dot(s.n, L);
    let extra = max((nl + awU.a.z) / (1.0 + awU.a.z), 0.0) - max(nl, 0.0);
    col += s.albedo * frame.sunE.rgb * extra * sun * shade * awSS(-0.05, 0.2, gl) * fillK;
  }
  col += s.albedo * frame.sunE.rgb * vec3f(1.0, 0.85, 0.7) * awU.a.w * fillK * ao * saturate(0.6 - 0.5 * s.n.y) * occ;
  if (awU.b.w > 0.5) { col = select(s.albedo, vec3f(sun), awU.b.w > 1.5); if (awU.b.w > 2.5) { col = amb; } }
  return makeOut(col, i.w, i.w);
}`;
