//
//
//
//
//
//
export const CRAG_N = 1024;
export const CRAG_LAYERS = 5;
export const CRAG_DIRS = [
  [-1, 0.12],
  [-0.7, 0.7],
  [1, 0.3],
  [0.2, -1],
].map(([a, b]) => {
  const l = Math.hypot(a, b);
  return [a / l, b / l];
});

const HEAD = /* wgsl */ `
const N = ${CRAG_N}; const NF = ${CRAG_N}.0; const TAU = 6.2831853;
@group(0) @binding(0) var<storage, read_write> H: array<vec4f>;
fn hu(x: u32) -> u32 { var h = x; h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return h; }
fn r1(h: u32, s: u32) -> f32 { return f32(hu(h + s * 0x9e3779b9u) & 0xffffffu) / 16777216.0; }
fn h2(p: vec2i, s: u32) -> u32 { return hu((u32(p.x) * 0x8da6b343u) ^ hu(u32(p.y) * 0xd8163841u + s * 0xcb1ab31fu)); }
fn hs(p: vec2i, s: u32) -> f32 { return f32(h2(p, s) & 0xffffffu) / 16777216.0; }
fn wr(i: vec2i, m: vec2i) -> vec2i { return ((i % m) + m) % m; }
fn w1(i: i32, m: i32) -> i32 { return ((i % m) + m) % m; }
fn at(i: vec2i, l: i32) -> vec4f { let w = i & vec2i(N - 1); return H[l * N * N + w.y * N + w.x]; }
// periodic gradient noise, about -1..1
fn gr(c: vec2i, P: vec2i, s: u32, d: vec2f) -> f32 { let a = hs(wr(c, P), s) * TAU; return dot(vec2f(cos(a), sin(a)), d); }
fn gn(uv: vec2f, P: vec2i, s: u32) -> f32 {
  let g = uv * vec2f(P); let c = vec2i(floor(g)); let f = g - floor(g); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.5 * mix(mix(gr(c, P, s, f), gr(c + vec2i(1, 0), P, s, f - vec2f(1, 0)), w.x), mix(gr(c + vec2i(0, 1), P, s, f - vec2f(0, 1)), gr(c + vec2i(1, 1), P, s, f - vec2f(1, 1)), w.x), w.y);
}
fn fbm(uv: vec2f, P: vec2i, s: u32, o: i32) -> f32 { var r = 0.0; var a = 0.5; var p = P; for (var k = 0; k < o; k++) { r += a * gn(uv, p, s + u32(k)); p *= 2; a *= 0.5; } return r; }
// periodic irregular partition: x cell, y fraction inside, z width in cells
fn edgeAt(e: i32, M: i32, s: u32, j: f32) -> f32 { return f32(e) + j * (hs(vec2i(w1(e, M), 7), s) - 0.5); }
fn part(x: f32, M: i32, s: u32, j: f32) -> vec3f {
  var i = i32(floor(x)); var a = edgeAt(i, M, s, j); var b = edgeAt(i + 1, M, s, j);
  if (x < a) { i -= 1; b = a; a = edgeAt(i, M, s, j); } else if (x >= b) { i += 1; a = b; b = edgeAt(i + 1, M, s, j); }
  return vec3f(f32(w1(i, M)), (x - a) / (b - a), b - a);
}
// upper envelope of angular blocks; returns height in cell units and an id
fn blocks(uv: vec2f, P: vec2i, s: u32, strike: f32, spread: f32, steep: f32, flat_: f32) -> vec2f {
  let g = uv * vec2f(P); let c = vec2i(floor(g)); let asp = vec2f(1.0, f32(P.x) / f32(P.y));
  var best = -0.7; var id = 0.5;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let k = c + vec2i(i, j); let q = h2(wr(k, P), s);
    let d = (g - vec2f(k) - vec2f(r1(q, 1u), r1(q, 2u))) * asp;
    let size = 0.65 + 0.8 * r1(q, 3u); let top = 0.15 + 0.85 * r1(q, 4u);
    let a0 = strike + (r1(q, 5u) - 0.5) * spread; let a1 = a0 + 1.2 + 0.7 * r1(q, 6u);
    let x = dot(d, vec2f(cos(a0), sin(a0))); let y = dot(d, vec2f(cos(a1), sin(a1)));
    let sx = steep * (0.7 + r1(q, select(7u, 8u, x > 0.0))); let sy = steep * (0.7 + r1(q, select(9u, 10u, y > 0.0)));
    let rr = r1(q, 11u);
    let cap = top - flat_ * rr + dot(d, vec2f(r1(q, 12u) - 0.5, r1(q, 13u) - 0.5)) * 0.7;
    let h = min(top + 0.35 - max(abs(x) * sx, abs(y) * sy) / size, cap);
    if (h > best) { best = h; id = r1(q, 14u); }
  } }
  return vec2f(best, id);
}
`;

const ROCK =
  HEAD +
  /* wgsl */ `
// Prisms of jointed rock: steep sides on two shared joint sets, a tilted planar face, sometimes a clipped corner.
// Returns height in cell units, id, and the distance inside the nearest side.
fn prisms(uv: vec2f, P: vec2i, s: u32, strike: f32, spread: f32, side: f32, tilt: f32, back: f32) -> vec3f {
  let g = uv * vec2f(P); let c = vec2i(floor(g)); let asp = vec2f(1.0, f32(P.x) / f32(P.y));
  var best = -0.8; var id = 0.5; var ins = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let k = c + vec2i(i, j); let q = h2(wr(k, P), s);
    let d = (g - vec2f(k) - 0.15 - 0.7 * vec2f(r1(q, 1u), r1(q, 2u))) * asp;
    let top = r1(q, 4u);
    let a0 = strike + (r1(q, 5u) - 0.5) * spread; let a1 = a0 + 1.25 + 0.6 * r1(q, 6u);
    let x = dot(d, vec2f(cos(a0), sin(a0))); let y = dot(d, vec2f(cos(a1), sin(a1)));
    let wx = (0.35 + 0.5 * r1(q, select(7u, 8u, x > 0.0))); let wy = (0.35 + 0.5 * r1(q, select(9u, 10u, y > 0.0))) * asp.y;
    let a2 = a0 + 0.6 + 0.4 * r1(q, 15u) + 1.5708 * floor(r1(q, 16u) * 4.0);
    let z = dot(d, vec2f(cos(a2), sin(a2)));
    let inside = min(min(wx - abs(x), wy - abs(y)), (0.45 + 0.6 * r1(q, 17u)) - z);
    let face = top + dot(d, vec2f((r1(q, 12u) - 0.5) * tilt, (r1(q, 13u) - 0.5) * tilt + back));
    let h = face + min(inside, 0.0) * side * (0.7 + 0.6 * r1(q, 3u)) - 4.0 * max(length(d / asp) - 0.9, 0.0);
    if (h > best) { best = h; id = r1(q, 14u); ins = inside; }
  } }
  return vec3f(best, id, ins);
}
// a few long clefts that open and die out along their length
fn clefts(uv: vec2f, M: i32, s: u32) -> f32 {
  let gx = uv.x * f32(M); let c0 = i32(floor(gx)); var r = 0.0;
  for (var i = -1; i <= 1; i++) {
    let q = h2(vec2i(w1(c0 + i, M), 1), s);
    if (r1(q, 1u) < 0.55) { continue; }
    let t = fract(uv.y + r1(q, 2u)); let len = 0.15 + 0.3 * r1(q, 3u); let tt = t / len;
    if (tt > 1.0) { continue; }
    let seg = tt * 5.0; let si = u32(floor(seg));
    let kk = mix(r1(q, 10u + si), r1(q, 11u + si), fract(seg)) - 0.5;
    let xc = f32(c0 + i) + 0.5 + (r1(q, 4u) - 0.5) * 1.2 * (tt - 0.5) + 0.4 * kk;
    let w = (12.0 + 16.0 * r1(q, 5u)) * sqrt(sin(3.14159 * tt));
    r = max(r, saturate(1.0 - abs(gx - xc) * NF / f32(M) / max(w, 0.5)));
  }
  return r;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) t: vec3u) {
  let uv = (vec2f(t.xy) + 0.5) / NF; let k = i32(t.y) * N + i32(t.x);
  // broad buttresses
  let a = blocks(uv, vec2i(6, 5), 50u, 0.15, 0.7, 1.0, 0.5);
  // jointed slabs between them; damage gathers in corridors and patches
  let b = prisms(uv + 0.37, vec2i(11, 8), 60u, 0.12, 0.5, 2.2, 1.3, 0.05);
  let c = prisms(uv + 0.61, vec2i(24, 17), 70u, -0.1, 0.7, 2.4, 1.3, 0.08);
  let d = blocks(uv + 0.11, vec2i(52, 44), 80u, 0.2, 1.6, 1.2, 0.4);
  let f = blocks(uv + 0.83, vec2i(110, 96), 85u, 0.0, 2.6, 1.2, 0.3);
  let dmg = saturate(0.45 + 1.4 * fbm(uv, vec2i(4, 3), 21u, 3) + 0.6 * (b.y - 0.5));
  // small fresh breaks where single slabs have come away
  let scar = step(0.975, fract(c.y * 7.31)) * smoothstep(0.0, 0.1, c.z + 0.08 * d.x);
  let cl = saturate(clefts(uv, 6, 40u) * (0.5 + 0.9 * c.x + 0.4 * d.x));
  let rough = (0.45 + 0.9 * dmg) * (1.0 - 0.6 * scar);
  let h = a.x * 0.5 * NF / 6.0 + b.x * 0.42 * NF / 11.0 + (c.x * 0.42 - 0.15 * scar) * NF / 24.0 * (0.6 + 0.7 * dmg)
        + (d.x * 0.65 * NF / 52.0 + f.x * 0.65 * NF / 110.0) * rough - 20.0 * cl;
  let tone = (a.y - 0.5) * 0.5 + (b.y - 0.5) * 0.7 + (c.y - 0.5) * 0.5 * (0.5 + dmg) + (d.y - 0.5) * 0.5 * rough + (f.y - 0.5) * 0.4 * rough + 0.35 * fbm(uv, vec2i(4, 4), 90u, 3);
  let joint = saturate(1.0 - abs(c.z) * 6.0) * dmg;
  H[k] = vec4f(h, tone, 0.0, scar);
  H[N * N + k] = vec4f(cl, joint, dmg, fract(b.y * 3.7 + c.y * 0.61));
}`;

const LOOSE =
  HEAD +
  /* wgsl */ `
// one family of debris chutes: incised bed between two levees, ending in a lobe
fn chutes(uv: vec2f, M: i32, K: i32, s: u32, wid: f32) -> vec3f {
  var r = vec3f(0.0);
  let gx = uv.x * f32(M); let c0 = i32(floor(gx));
  for (var i = -1; i <= 1; i++) {
    let ci = c0 + i; let q0 = h2(vec2i(w1(ci, M), 0), s);
    let gy = (uv.y + r1(q0, 1u)) * f32(K); let cj = i32(floor(gy)); let t = 1.0 - fract(gy); // t runs downhill
    let q = h2(vec2i(w1(ci, M), w1(cj, K)), s + 1u);
    if (r1(q, 1u) < 0.4) { continue; }
    let t0 = 0.25 * r1(q, 2u); let t1 = 0.7 + 0.29 * r1(q, 3u);
    let tt = (t - t0) / (t1 - t0); if (tt < 0.0 || tt > 1.0) { continue; }
    let lane = NF / f32(M);
    let drift = (r1(q, 4u) - 0.5) * 0.9;
    let xc = f32(ci) + 0.2 + 0.6 * r1(q, 5u) + drift * tt + 0.05 * sin(tt * (2.0 + 3.0 * r1(q, 6u)) + r1(q, 7u) * 6.0);
    let w = wid * (0.5 + 1.1 * r1(q, 8u)) * (0.6 + 0.8 * tt);
    let x = (gx - xc) * lane / w; let ax = abs(x);
    let env = smoothstep(0.0, 0.15, tt);
    let lobe = smoothstep(0.72, 0.9, tt);
    let bed = exp(-ax * ax * 1.6); let lev = exp(-(ax - 1.35) * (ax - 1.35) * 5.0);
    let run = env * (1.0 - lobe);
    let lb = exp(-ax * ax * 0.25) * sin(3.14159 * saturate((tt - 0.72) / 0.28));
    r.x += w * ((0.35 * lev - 0.5 * bed) * run + 0.3 * lb);
    r.y = max(r.y, max(bed * run, lb * 0.8) * (0.4 + 0.6 * r1(q, 9u)));
    r.z = max(r.z, lev * run);
  }
  return r;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) t: vec3u) {
  let uv = (vec2f(t.xy) + 0.5) / NF; let k = i32(t.y) * N + i32(t.x);
  // scree: sparse chutes, tongues of differing source rock, and rubble that coarsens in patches
  let c1 = chutes(uv, 10, 1, 200u, 13.0); let c2 = chutes(uv + 0.21, 24, 2, 210u, 8.0);
  let coarse = saturate(0.4 + 1.4 * fbm(uv, vec2i(6, 3), 220u, 3));
  let s1 = blocks(uv, vec2i(64, 64), 230u, 0.0, 3.1, 1.3, 0.3);
  let s2 = blocks(uv + 0.5, vec2i(128, 128), 240u, 1.0, 3.1, 1.3, 0.3);
  let s3 = blocks(uv + 0.2, vec2i(32, 32), 250u, 2.0, 3.1, 1.4, 0.3);
  let big = smoothstep(0.82, 0.9, s3.y) * coarse;
  let swell = fbm(uv, vec2i(10, 3), 260u, 3);
  let h = c1.x + 0.8 * c2.x + 16.0 * swell + (s1.x * 4.0 * (0.3 + 1.2 * coarse) + s2.x * 2.5 + s3.x * 9.0 * big) * (1.0 - 0.5 * c1.y);
  let tongue = fbm(uv, vec2i(14, 1), 270u, 4);
  let tone = 1.5 * tongue + 0.55 * c1.y + 0.35 * c2.y - 0.3 * c1.z - 0.15 * c2.z + 0.35 * (s1.y - 0.5) * (0.4 + coarse) + 0.3 * (s2.y - 0.5);
  H[2 * N * N + k] = vec4f(h, tone, max(c1.y, c2.y * 0.7), 0.0);
  // snow: drifts drawn out along the wind, gentle on the windward side and steeper in the lee
  var dr = 0.0; var am = 1.0;
  for (var o = 0; o < 3; o++) {
    let P = vec2i(5, 7) * (1 << u32(o)); let w = uv + f32(o) * 0.37;
    let n = gn(w, P, 300u + u32(o)); let n2 = gn(w + vec2f(0.3 / f32(P.x), 0.0), P, 300u + u32(o));
    dr += am * (n + 0.6 * (n - n2)); am *= 0.5;
  }
  let sw = fbm(uv, vec2i(3, 3), 310u, 3);
  let gate = 0.5 + 0.8 * saturate(0.5 + fbm(uv, vec2i(3, 3), 330u, 2) * 1.5);
  let rn = chutes(uv + 0.63, 16, 2, 320u, 9.0); let rn2 = chutes(uv + 0.13, 36, 3, 340u, 4.5);
  H[3 * N * N + k] = vec4f(14.0 * dr * gate + 22.0 * sw, dr * gate + 0.6 * sw, max(rn.y, 0.7 * rn2.y), rn.x + rn2.x);
}`;

//
const FLOW =
  HEAD +
  /* wgsl */ `
fn hh(i: vec2i) -> f32 { return at(i, 0).x; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) t: vec3u) {
  let x = i32(t.x); var w = 0.0; var dry = 0.01;
  for (var s = 0; s < 2 * N; s++) {
    let i = vec2i(x, 2 * N - 1 - s);
    let lip = hh(i - vec2i(0, 4)) - hh(i + vec2i(0, 4));
    let hollow = 0.5 * (hh(i + vec2i(16, 6)) + hh(i + vec2i(-16, 6))) - hh(i + vec2i(0, 6));
    let pick = at(i, 1).w;
    let src = smoothstep(4.0, 11.0, lip) * smoothstep(3.0, 12.0, hollow) * smoothstep(0.45, 0.6, pick);
    if (src > w) { w = src; dry = 1.0 / (70.0 + 220.0 * fract(pick * 7.7)); }
    w = max(w - dry, 0.0);
    if (s >= N) { H[(i.y & (N - 1)) * N + x].z = w; }
  }
}`;

const PACK =
  HEAD +
  /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> O: array<u32>;
fn hh(i: vec2i, l: i32) -> f32 { return at(i, l).x; }
fn ring(i: vec2i, r: i32, l: i32) -> f32 { var s = 0.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.7854 + 0.3; let o = vec2f(cos(a), sin(a)) * f32(r); s += hh(i + vec2i(round(o)), l) + hh(i + vec2i(round(o * 0.5)), l); }
  return s / 16.0; }
fn hor(i: vec2i, h0: f32, d: vec2f) -> f32 { var m = 0.0; var t = 1.5;
  for (var k = 0; k < 16; k++) { let o = round(d * t); m = max(m, (hh(i + vec2i(o), 0) - h0) / length(o)); t *= 1.27; }
  return m; }
fn sm(i: vec2i, l: i32) -> f32 { return 0.4 * hh(i, l) + 0.15 * (hh(i + vec2i(1, 0), l) + hh(i - vec2i(1, 0), l) + hh(i + vec2i(0, 1), l) + hh(i - vec2i(0, 1), l)); }
fn grad(i: vec2i, l: i32) -> vec2f { return vec2f(sm(i + vec2i(1, 0), l) - sm(i - vec2i(1, 0), l), sm(i + vec2i(0, 1), l) - sm(i - vec2i(0, 1), l)) * 0.5; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) t: vec3u) {
  let i = vec2i(t.xy); let k = i.y * N + i.x; let NN = N * N;
  let c = at(i, 0); let e = at(i, 1); let g = grad(i, 0);
  let r1_ = c.x - ring(i, 28, 0); let r2_ = c.x - ring(i, 8, 0);
  let rel = (r1_ + 1.5 * r2_) / 13.0;
  O[k] = pack4x8unorm(vec4f(0.5 + clamp(g, vec2f(-2.0), vec2f(2.0)) / 4.0, 0.5 + rel * 0.2, 0.5 + c.y * 0.4));
  O[NN + k] = pack4x8unorm(vec4f(${CRAG_DIRS.map((d) => `hor(i, c.x, vec2f(${d[0].toFixed(4)}, ${d[1].toFixed(4)}))`).join(', ')}) / 2.5);
  var stain = 0.0; for (var s = -3; s <= 3; s++) { stain += at(i + vec2i(s * 2, 0), 0).z; }
  stain = saturate(stain / 5.0 * (0.75 + 0.6 * gn(vec2f(i) / NF, vec2i(160, 10), 400u)) + 0.25 * saturate(-r1_ / 25.0 - 0.3)) * (1.0 - c.w);
  // snow rests on treads (faces turned up the slope), in hollows and in clefts
  let g4 = (hh(i + vec2i(0, 4), 0) - hh(i - vec2i(0, 4), 0)) / 8.0;
  let hold = saturate(0.5 - 0.18 * g4 - 0.22 * rel + 0.4 * e.x);
  O[2 * NN + k] = pack4x8unorm(vec4f(stain, c.w, hold, saturate(e.x * 1.5 + 0.4 * e.y)));
  let s = at(i, 2); let gs = grad(i, 2);
  let rs = ((s.x - ring(i, 16, 2)) + (s.x - ring(i, 5, 2))) / 3.2;
  O[3 * NN + k] = pack4x8unorm(vec4f(0.5 + clamp(gs, vec2f(-1.5), vec2f(1.5)) / 3.0, 0.5 + rs * 0.2, 0.5 + s.y * 0.4));
  let w = at(i, 3);
  let gw = vec2f(hh(i + vec2i(2, 0), 3) - hh(i - vec2i(2, 0), 3), hh(i + vec2i(0, 2), 3) - hh(i - vec2i(0, 2), 3)) / 4.0;
  O[4 * NN + k] = pack4x8unorm(vec4f(0.5 + clamp(gw, vec2f(-1.0), vec2f(1.0)) / 2.0, 0.5 + w.y * 0.4, w.z));
}`;

export const cragPipes = (ctx) =>
  Promise.all([
    ctx.compute(ROCK, 'horn-rock'),
    ctx.compute(LOOSE, 'horn-loose'),
    ctx.compute(FLOW, 'horn-flow'),
    ctx.compute(PACK, 'horn-pack'),
  ]);

export function makeCrag(ctx, pipes, mip) {
  const d = ctx.device,
    n = CRAG_N,
    sz = n * n * 4,
    L = CRAG_LAYERS,
    mips = 11;
  const hb = d.createBuffer({ size: n * n * 16 * 4, usage: 128 }),
    ob = d.createBuffer({ size: sz * L, usage: 128 | 4 });
  const tex = d.createTexture({
    label: 'hnCrag',
    size: [n, n, L],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: 4 | 8 | 2 | 1,
  });
  const e = d.createCommandEncoder();
  let c = e.beginComputePass();
  pipes.forEach((pipe, i) => {
    c.setPipeline(pipe);
    c.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: (i < 3 ? [hb] : [hb, ob]).map((buffer, binding) => ({ binding, resource: { buffer } })),
      }),
    );
    if (i === 2) c.dispatchWorkgroups(n / 64);
    else c.dispatchWorkgroups(n / 8, n / 8);
  });
  c.end();
  e.copyBufferToTexture({ buffer: ob, bytesPerRow: n * 4, rowsPerImage: n }, { texture: tex }, [n, n, L]);
  for (let m = 1; m < mips; m++) {
    c = e.beginComputePass();
    c.setPipeline(mip);
    c.setBindGroup(
      0,
      d.createBindGroup({
        layout: mip.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex.createView({ dimension: '2d-array', baseMipLevel: m - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: tex.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 }) },
        ],
      }),
    );
    const w = Math.ceil((n >> m) / 8);
    c.dispatchWorkgroups(w, w, L);
    c.end();
  }
  d.queue.submit([e.finish()]);
  hb.destroy();
  ob.destroy();
  ctx.hornCrag = tex;
  ctx.hornMip = mip;
  return tex.createView({ dimension: '2d-array' });
}
