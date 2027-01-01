const HDR = `@in smp sLin;
struct l_PU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, g: vec4f, h: vec4f, i: vec4f, j: vec4f };

@in uniform PU: l_PU;
@in tex tMot;
fn l_mot(uv: vec2f) -> vec3f {
  let m = textureLoad(tMot, clamp(vec2i(uv * F.res.xy), vec2i(0), vec2i(F.res.xy) - 1), 0);
  var px = m.xy * PU.a.xy * PU.c.x * 0.5; let l = length(px); if (l > PU.c.y) { px *= PU.c.y / l; }
  return vec3f(px, clamp(m.z, 0.1, 60000.0));
}
fn l_coc(z: f32) -> f32 { return clamp(PU.b.y * (1.0 - PU.b.x / z), -PU.b.z, PU.b.z); }
`;
const IN = '@in tex tVel; @in texD tDepth;';

const SPIRAL =
  'const l_SP = array<vec3f, 14>(' +
  Array.from({ length: 14 }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / 14),
      a = i * 2.39996;
    return `vec3f(${(Math.cos(a) * r).toFixed(4)}, ${(Math.sin(a) * r).toFixed(4)}, ${r.toFixed(4)})`;
  }).join(',') +
  ');';

export const postShaders = (core, fullMotion) => ({
  ...(fullMotion
    ? {}
    : {
        mot:
          core +
          IN +
          `@out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= F.res.x || f32(id.y) >= F.res.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) * F.res.zw; let d = textureLoad(tDepth, id.xy, 0); let v = textureLoad(tVel, id.xy, 0);
  let z = min(linZ(d), 60000.0); var m = v.xy;
  if (v.z <= 0.5) {
    let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    let c = F.pvp * vec4f((F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * z, 1.0);
    m = select(vec2f(0), (c.xy / max(c.w, 1e-4) - n) * vec2f(0.5, -0.5), c.w > 0.0);
  }
  textureStore(o, id.xy, vec4f(m, z, v.z)); }`,
      }),
  prep:
    core +
    HDR +
    `@in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o); if (id.x >= dim.x || id.y >= dim.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  let z = min(l_mot(uv - 0.25 / vec2f(dim)).z, l_mot(uv + 0.25 / vec2f(dim)).z);
  textureStore(o, id.xy, vec4f(clamp(textureSampleLevel(a, sLin, uv, 0.0).rgb, vec3f(0), vec3f(40)), l_coc(z))); }`,
  tile:
    core +
    HDR +
    `@out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o); if (id.x >= dim.x || id.y >= dim.y) { return; }
  var best = vec2f(0); var bl = -1.0; var sl = 1e9; var nz = 1e9;
  for (var j = 0; j < 3; j++) {
    for (var i = 0; i < 3; i++) {
      let m = l_mot((vec2f(id.xy) * 16.0 + vec2f(f32(i), f32(j)) * 5.0 + 3.0) * PU.a.zw);
    let l = dot(m.xy, m.xy); if (l > bl) { bl = l; best = m.xy; } sl = min(sl, l); nz = min(nz, m.z); } }
  textureStore(o, id.xy, vec4f(best, min(l_coc(nz), 0.0), sqrt(sl))); }`,
  neigh:
    core +
    `@in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = vec2i(textureDimensions(o)); let ip = vec2i(id.xy); if (ip.x >= dim.x || ip.y >= dim.y) { return; }
  var best = vec4f(0, 0, 0, -1); var near = 0.0; var lo = 1e9; var hi0 = vec4f(1e4, -1e4, 1e4, -1e4);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let v = textureLoad(a, clamp(ip + vec2i(i, j), vec2i(0), dim - 1), 0); let l = dot(v.xy, v.xy);
      if (l > best.w) { best = vec4f(v.xy, 0, l); } near = min(near, v.z); lo = min(lo, v.w);
      hi0 = vec4f(min(hi0.x, v.x), max(hi0.y, v.x), min(hi0.z, v.y), max(hi0.w, v.y));
    }
  }
  textureStore(o, ip, vec4f(best.xy, near, max(sqrt(max(best.w, 0.0)) - lo, max(hi0.y - hi0.x, hi0.w - hi0.z)))); }`,
  dof:
    core +
    HDR +
    SPIRAL +
    `@in tex a; @in tex tiles; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o); if (id.x >= dim.x || id.y >= dim.y) { return; }
  let inv = 1.0 / vec2f(dim); let uv = (vec2f(id.xy) + 0.5) * inv; let s0 = textureLoad(a, id.xy, 0);
  let c0 = abs(s0.a);
  let near = -textureLoad(tiles, vec2i(id.xy / 8u), 0).z; let R = max(c0, near);
  if (R <= 1.0) { textureStore(o, id.xy, vec4f(s0.rgb, 0)); return; }
  let th = ign(vec2f(id.xy)) * TAU; let cs = vec2f(cos(th), sin(th)) * R; let sc = 0.5 * inv;
  var acc = s0.rgb * 0.5; var ws = 0.5; var cov = 0.0;
  for (var i = 0; i < 14; i++) {
    let k = l_SP[i]; let r = k.z * R; let off = vec2f(k.x * cs.x - k.y * cs.y, k.x * cs.y + k.y * cs.x);
    let s = textureSampleLevel(a, sLin, uv + off * sc, 0.0); let before = s.a < s0.a - 0.05;
    let c = select(min(abs(s.a), c0 * 2.0), abs(s.a), before);
    let w = sat((c - r) * 0.5 + 0.5); cov += select(0.0, w * sat(c / R), before);
    let fw = select(w, w * w / (1.0 + c * c * 0.05), before);
    acc += s.rgb * fw; ws += fw; }
  textureStore(o, id.xy, vec4f(acc / ws, max(sat(cov * 0.2), sat((c0 - 0.7) / 1.8)))); }`,
  down: `@in smp sLin; @in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(o); if (id.x >= d.x || id.y >= d.y) { return; }
  let inv = 1.0 / vec2f(d); let uv = (vec2f(id.xy) + 0.5) * inv; let e = inv * 0.5;
  let c = (textureSampleLevel(a, sLin, uv + e, 0.0).rgb + textureSampleLevel(a, sLin, uv - e, 0.0).rgb + textureSampleLevel(a, sLin, uv + vec2f(e.x, -e.y), 0.0).rgb + textureSampleLevel(a, sLin, uv + vec2f(-e.x, e.y), 0.0).rgb) * 0.25;
  textureStore(o, id.xy, vec4f(min(max(c, vec3f(0)), vec3f(100)), 1)); }`,
  up: `@in smp sLin; @in tex a; @in tex b; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(o); if (id.x >= d.x || id.y >= d.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(d); let e = 0.75 / vec2f(textureDimensions(a));
  let c = (textureSampleLevel(a, sLin, uv + e, 0.0).rgb + textureSampleLevel(a, sLin, uv - e, 0.0).rgb + textureSampleLevel(a, sLin, uv + vec2f(e.x, -e.y), 0.0).rgb + textureSampleLevel(a, sLin, uv + vec2f(-e.x, e.y), 0.0).rgb) * 0.25;

  textureStore(o, id.xy, vec4f(mix(textureLoad(b, id.xy, 0).rgb, c, 0.55), 1)); }`,
  meter:
    HDR +
    `@in tex a; @out tex o: rgba16float; var<workgroup> acc: array<vec4f, 64>;
@compute @workgroup_size(8,8) fn main(@builtin(local_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  var s = vec4f(0);
  for (var j = 0; j < 3; j++) {
    for (var i = 0; i < 3; i++) {
      let uv = (vec2f(id.xy) * 3.0 + vec2f(f32(i), f32(j)) + 0.5) / 24.0;
    let v = textureSampleLevel(a, sLin, uv, 0.0).rgb * PU.b.w; let d = uv - 0.5;

    let hot = (1.0 - smoothstep(0.35, 0.6, v.g / max(v.r, 1e-4))) * smoothstep(0.15, 0.8, v.r);
    let w0 = 1.0 - 1.2 * dot(d, d); let w = w0 * mix(1.0, 0.1, hot);
    s += vec4f(clamp(log2(max(luma(v), 1e-4)), -8.5, -2.0) * w, w, hot * w0, w0); } }
  acc[li] = s; workgroupBarrier();
  for (var k = 32u; k > 0u; k >>= 1u) { if (li < k) { acc[li] += acc[li + k]; } workgroupBarrier(); }
  if (li == 0u) {
    let m = acc[0].x / acc[0].y + 4.5 * max(acc[0].z / acc[0].w - 0.06, 0.0); let ev = clamp((PU.e.w - m) * PU.g.w, 0.0, 0.5); textureStore(o, vec2i(0), vec4f(exp2(ev), m, ev, smoothstep(PU.e.w + 1.0, PU.e.w - 0.6, m))); } }`,
  final:
    core +
    HDR +
    `@in tex tMeter; @in tex a; @in tex tiles; @in tex tDof; @in tex tGlare; @out tex o: rgba8unorm;

var<private> l_toe: f32 = 0.03;
fn l_curve(x: vec3f) -> vec3f { return sat3((x * (2.51 * x + l_toe)) / (x * (2.43 * x + 0.59) + 0.14)); }
fn l_hotness(x: vec3f, m: f32) -> f32 {
  return (1.0 - smoothstep(0.3, 0.45, x.g / m)) * (1.0 - smoothstep(0.12, 0.3, x.b / m));
}
fn l_tone(x: vec3f) -> vec3f {
  let m = max(max(x.r, x.g), max(x.b, 1e-5));
  let held = x * (l_curve(vec3f(m)).x / m);
  let base = mix(l_curve(x), held, PU.g.z);
  let hot = l_hotness(x, m) * smoothstep(0.5, 2.0, m) * PU.e.x;
  if (hot <= 0.0) { return base; }

  var t = sat((log2(m) - PU.e.y) / 6.8); t = t * (1.25 - 0.25 * t);
  let gr0 = clamp(0.75 + 2.0 * x.g / m, 0.85, 1.15);

  let g2 = (0.045 + 0.66 * pow(t, 1.5)) * gr0;
  let pc = vec3f(mix(0.40, 0.97, 1.0 - exp(-t * 3.6)), g2, 0.012 + g2 * mix(0.42, 0.26, smoothstep(0.1, 0.6, t)));
  return mix(base, sat3(pc), hot);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); let mx = vec2i(PU.a.xy) - 1; if (ip.x > mx.x || ip.y > mx.y) { return; }
  let uv = (vec2f(ip) + 0.5) * PU.a.zw; var c = textureLoad(a, ip, 0).rgb;
  c = min(max(c, vec3f(0)), vec3f(400));
  var blurred = 0.0;
  if (PU.c.x > 0.0) {
    let jit = ign(vec2f(ip)) - 0.5;
    let tm = textureLoad(tiles, clamp(vec2i((vec2f(ip) + jit * 8.0) / 16.0), vec2i(0), vec2i(textureDimensions(tiles)) - 1), 0);
    let tv = tm.xy; let tl = length(tv);
    if (tl > 1.0) {
      let n = i32(clamp(tl * 0.5, 3.0, 5.0)); var wsum = 1.0 / max(tl, 1.0) * 2.0; var acc = c * wsum;
      let st = tv * 2.0 / f32(n); let o0 = tv * ((0.5 + jit * 0.8) * 2.0 / f32(n) - 1.0);
      if (tm.w < 0.5 + 0.3 * tl) {
        acc = vec3f(0); wsum = f32(n); let su = st * PU.a.zw; var u2 = uv + o0 * PU.a.zw;
        for (var i = 0; i < n; i++) { acc += min(textureSampleLevel(a, sLin, u2, 0.0).rgb, vec3f(60)); u2 += su; }
      } else {
      let m0 = l_mot(uv); let z0 = m0.z; let v0 = length(m0.xy);
      for (var i = 0; i < n; i++) {
        let off = o0 + st * f32(i); let dist = length(off); let u2 = uv + off * PU.a.zw;
        let m = l_mot(u2); let v = length(m.xy);
        let ie = 1.0 / (0.02 * min(m.z, z0) + 0.5); let dz = (m.z - z0) * ie; let s1 = sat(v - dist + 1.0);
        let s0 = sat(v0 - dist + 1.0);
        let w = sat(1.0 - dz) * s1 + sat(1.0 + dz) * s0 + 2.0 * s1 * s0;
        acc += min(textureSampleLevel(a, sLin, u2, 0.0).rgb, vec3f(60)) * w; wsum += w; } }
      let k = smoothstep(1.0, 2.6, tl); c = mix(c, acc / wsum, k); blurred = k * 0.6; } }
  if (blurred < 0.6) {
    let nb = (textureLoad(a, clamp(ip + vec2i(1, 0), vec2i(0), mx), 0).rgb + textureLoad(a, clamp(ip - vec2i(1, 0), vec2i(0), mx), 0).rgb + textureLoad(a, clamp(ip + vec2i(0, 1), vec2i(0), mx), 0).rgb + textureLoad(a, clamp(ip - vec2i(0, 1), vec2i(0), mx), 0).rgb) * 0.25;
    c = clamp(c + (c - nb) * PU.g.x * (1.0 - blurred), c * 0.6, c * 1.6 + 0.002); }
  if (PU.b.y > 0.0) { let df = textureSampleLevel(tDof, sLin, uv, 0.0); c = mix(c, df.rgb, df.a); }
  let gl = textureSampleLevel(tGlare, sLin, uv, 0.0).rgb;

  let mr = max(c.r, 1e-5); let hk = l_hotness(c, mr) * smoothstep(1.5, 5.0, mr) * PU.e.z;
  if (hk > 0.0) { c *= mix(1.0, clamp(pow(mr / max(gl.r * 1.4, 1.0), 0.8), 0.6, 1.8), sat(hk)); }

  { let lc = max(luma(c), 1e-4); let lg = max(luma(gl), 1e-4); let dlt = clamp(log2(lc / lg), -1.5, 1.5);
    let keepm = 1.0 - max(l_hotness(c, mr) * smoothstep(0.2, 1.0, mr), l_hotness(gl, max(gl.r, 1e-5)) * smoothstep(0.1, 0.8, gl.r));
    c *= exp2(dlt * PU.i.x * keepm); }
  c = mix(c, gl, PU.c.z);

  let gm = max(gl.r, 1e-5); let gh = l_hotness(gl, gm) * smoothstep(0.3, 3.0, gm);
  c += gl * vec3f(1.0, 1.2, 1.8) * (0.06 * PU.h.y * gh);
  let mt = textureLoad(tMeter, vec2i(0), 0); let ad = mt.x;

  l_toe = 0.03 + (PU.h.z - 0.03) * mix(0.3, 1.2, mt.w) * (1.0 - 0.8 * max(smoothstep(0.1, 1.2, gm) * (1.0 - smoothstep(0.4, 0.65, gl.g / gm)), l_hotness(c, mr) * smoothstep(0.2, 1.0, mr)));

  let m1 = max(c.r, 1e-5); let expo = PU.b.w * mix(ad, 1.0, 0.3 * l_hotness(c, m1) * smoothstep(0.5, 2.0, m1));
  c *= expo;
  let q = (uv - 0.5) * vec2f(1.0, 0.8); c *= 1.0 - PU.d.z * dot(q, q);

  let l = max(luma(c), 1e-5); var l2 = l; if (PU.d.x != 1.0) { l2 = 0.12 * pow(l / 0.12, PU.d.x); c *= l2 / l; }
  c *= 1.0 + PU.d.w * vec3f(1.0) / (1.0 + l2 * 60.0);
  c *= l2 / (l2 + PU.h.w);
  c *= vec3f(1.0 + 0.12 * PU.i.y, 1.0, 1.0 - 0.12 * PU.i.y);
  {
    let ll = max(luma(c), 1e-5);
    c *= exp2(PU.j.x * (1.0 - smoothstep(0.005, 0.08, ll)) + PU.j.y * smoothstep(0.1, 0.6, ll));
    let mx0 = max(c.r, max(c.g, max(c.b, 1e-5))); let ch = (mx0 - min(c.r, min(c.g, c.b))) / mx0;
    c = max(mix(vec3f(luma(c)), c, 1.0 + PU.i.z * (1.0 - ch)), vec3f(0)); }

  {
    let ll = max(luma(c), 1e-5); let mx0 = max(c.r, max(c.g, max(c.b, 1e-5)));
    let ch = (mx0 - min(c.r, min(c.g, c.b))) / mx0;
    let sw = (1.0 - smoothstep(0.015, 0.11, ll)) * (1.0 - 0.8 * smoothstep(0.55, 0.85, ch) * step(c.b, c.r));
    let hw = smoothstep(0.05, 0.25, ll) * smoothstep(-0.3, 0.1, (c.r - c.b) / mx0);
    let tint = mix(vec3f(1), vec3f(0.97, 1.01, 1.04), sw) * mix(vec3f(1), vec3f(1.05, 1.0, 0.91), hw);
    c *= mix(vec3f(1), tint, PU.h.x); }
  c = max(mix(vec3f(luma(c)), c, PU.d.y), vec3f(0));
  var t = l_tone(c);
  t = select(1.055 * pow(t, vec3f(1.0 / 2.4)) - 0.055, t * 12.92, t < vec3f(0.0031308));
  let fr = i32(PU.c.w); let gr = fract(ign(vec2f(ip + vec2i(fr * 5, fr * 3))) + f32(fr) * 0.618034) - 0.5;
  textureStore(o, ip, vec4f(t + gr * PU.g.y, 1)); }`,
});
