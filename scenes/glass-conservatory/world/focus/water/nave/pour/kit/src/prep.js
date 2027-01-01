export const halfPrep = (code) =>
  code
    .replace('textureLoad(vT, q, 0)', 'textureLoad(vT, q >> vec3u(1u), 0)')
    .replace(
      'textureStore(oB, c, vec4f(a.xyz, saturate(aw / 4.0)));',
      'if (all((id & vec3u(1u)) == vec3u(0u))) { textureStore(oB, c >> vec3u(1u), vec4f(a.xyz, saturate(aw / 4.0))); }',
    )
    .replace(/textureLoad\(bT, q, 0\)/g, 'textureLoad(bT, q >> vec3u(1u), 0)');

export const GATHER = /* wgsl */ `
@group(0) @binding(1) var fT: texture_3d<f32>;
@group(0) @binding(2) var vT: texture_3d<f32>;
@group(0) @binding(3) var sT: texture_3d<f32>;
@group(0) @binding(4) var oA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var oB: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= DIMS)) { return; }
  let f0 = textureLoad(fT, c, 0);
  var fs = 0.0; var ws = 0.0; var acc = vec4f(0.0); var aw = 0.0; var sp = vec2f(0.0);
  var offs = array<vec3i, 15>(vec3i(0), vec3i(1, 0, 0), vec3i(-1, 0, 0), vec3i(0, 1, 0), vec3i(0, -1, 0), vec3i(0, 0, 1), vec3i(0, 0, -1),
    vec3i(1, 1, 1), vec3i(-1, -1, 1), vec3i(1, -1, -1), vec3i(-1, 1, -1), vec3i(-1, 1, 1), vec3i(1, -1, 1), vec3i(-1, -1, -1), vec3i(1, 1, -1));
  for (var k = 0; k < 15; k++) {
    let q = clamp(c + offs[k], vec3i(0), DIMS - 1);
    let w = select(select(0.6, 2.0, k < 7), 4.0, k == 0);
    let f = textureLoad(fT, q, 0);
    let sd = textureLoad(sT, q, 0).x;
    let s = f.z * f.z * SPRAYMAX; let m = f.w * f.w * MISTMAX;
    sp += vec2f(s, m) * w;
    let open = select(1.0, 0.0, sd < -0.25 * DX && f.x < 0.05);
    fs += f.x * w * open; ws += w * open;
    if (k < 7) {
      let v = textureLoad(vT, q, 0);
      let aer = wAer(f.y, max(v.w, 0.0) * P.t.w);
      let wt = (f.x + min(s / SPRAYMAX * 4.0, 0.5)) * w;
      acc += vec4f(v.xyz * VSC, aer) * wt; aw += wt;
    }
  }
  sp *= 64.0 / 20.8;
  let sm = fs / max(ws, 1e-3);
  let sd0 = textureLoad(sT, c, 0).x;
  var fill = mix(f0.x, sm, P.k.w);
  if (sd0 < 0.0) { fill = sm; }
  if (ws < 1e-3) { fill = 0.0; }
  fill = saturate(fill * max(P.c2.y, 1.0));
  let a = acc / max(aw, 1e-5);
  let wp = ORIG + (vec3f(c) + 0.5) * DX;
  let under = smoothstep(POOLY + 0.02, POOLY - 0.03, wp.y);
  let cal = mix(P.c0, P.c1, under);
  var aer = pow(saturate((a.w - cal.x) / max(cal.y - cal.x, 1e-3)), cal.z) * cal.w * P.k.x;
  let fadeE = smoothstep(0.0, EDGE * 2.2, softDist(wp.xz));
  aer *= mix(1.0, fadeE, under);
  fill = max(fill, smoothstep(POOLY - 0.03, POOLY - 0.06, wp.y) * step(0.0, sd0) * step(0.5, P.c2.y));
  textureStore(oA, c, vec4f(fill, aer, sp.x / 64.0 * P.k.y, sp.y / 64.0 * P.k.z));
  textureStore(oB, c, vec4f(a.xyz, saturate(aw / 4.0)));
}`;

export const COLUMN = /* wgsl */ `
@group(0) @binding(1) var aT: texture_3d<f32>;
@group(0) @binding(2) var bT: texture_3d<f32>;
@group(0) @binding(3) var sT: texture_3d<f32>;
@group(0) @binding(4) var surfT: texture_2d<f32>;
@group(0) @binding(5) var oC: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var oD: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); if (c.x >= DIMS.x || c.y >= DIMS.z) { return; }
  let jTop = clamp(i32((POOLY + POOLBAND - ORIG.y) / DX), 0, DIMS.y - 1);
  let j0 = clamp(i32((POOLY - 0.02 - ORIG.y) / DX), 0, DIMS.y - 1);
  var started = false; var found = false; var top = POOLY + POOLBAND; var prev = 1.0;
  var aer = 0.0; var aw = 0.0; var fl = vec2f(0.0); var deep = 0.0;
  for (var j = 0; j <= jTop; j++) {
    let q = vec3i(c.x, j, c.y); let a = textureLoad(aT, q, 0);
    let y = ORIG.y + (f32(j) + 0.5) * DX;
    if (!started) { if (a.x > 0.5) { started = true; } else { continue; } }
    if (found) { break; }
    deep += a.y * a.x * DX;
    if (y > POOLY - 0.05) { let b = textureLoad(bT, q, 0); aer += a.y * a.x; aw += a.x; fl += b.xz * a.x; }
    if (a.x < 0.5) {
      let nx = textureLoad(aT, vec3i(c.x, min(j + 1, DIMS.y - 1), c.y), 0).x;
      if (nx < 0.5 || y > POOLY - 0.04) {
        top = y - DX + DX * saturate((prev - 0.5) / max(prev - a.x, 1e-3)); found = true;
      }
    } else { prev = a.x; }
  }
  var valid = select(0.0, 1.0, started);
  if (textureLoad(sT, vec3i(c.x, j0, c.y), 0).x < 0.0) { valid = 0.0; }
  var imp = 0.0;
  let ja = clamp(i32((POOLY + 0.05 - ORIG.y) / DX), 0, DIMS.y - 1);
  let st = max(i32(0.02 / DX), 1);
  for (var k = 0; k < 5; k++) {
    let q = vec3i(c.x, min(ja + k * st, DIMS.y - 1), c.y); let a = textureLoad(aT, q, 0); let b = textureLoad(bT, q, 0);
    imp += (a.x + min(a.z / 60.0, 1.0) * 0.25) * max(-b.y - 0.6, 0.0);
  }
  var heap = 0.0;
  let jh = clamp(i32((POOLY + 0.01 - ORIG.y) / DX), 0, DIMS.y - 1);
  let jh1 = clamp(i32((POOLY + 0.25 - ORIG.y) / DX), 0, DIMS.y - 1);
  for (var j = jh; j <= jh1; j++) {
    let q = vec3i(c.x, j, c.y); let a = textureLoad(aT, q, 0); let b = textureLoad(bT, q, 0);
    heap += a.x * DX * (1.0 - smoothstep(1.5, 3.0, -b.y));
  }
  let xz = ORIG.xz + (vec2f(c) + 0.5) * DX;
  var foam = 0.0; var flow = fl / max(aw, 1e-3);
  if (P.t.z > 0.5) {
    let sc = vec2i(floor((xz - SORG) / SDX));
    if (all(sc >= vec2i(0)) && all(sc < SDIMS)) {
      let s = textureLoad(surfT, sc, 0);
      if (s.x > -50.0) {
        foam = saturate(s.y * P.c2.x); flow = mix(flow, s.zw, 0.6);
      }
    }
  }
  textureStore(oC, c, vec4f(heap, valid, aer / max(aw, 1e-3), imp / 5.0));
  textureStore(oD, c, vec4f(flow, foam, deep));
}`;

export const POOL = /* wgsl */ `
@group(0) @binding(1) var cT: texture_2d<f32>;
@group(0) @binding(2) var dT: texture_2d<f32>;
@group(0) @binding(3) var mT: texture_2d<f32>;
@group(0) @binding(4) var clp: sampler;
@group(0) @binding(5) var o1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var o2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var surfT: texture_2d<f32>;
@group(0) @binding(8) var m2T: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= vec2f(f32(PN)))) { return; }
  let uv = (vec2f(id.xy) + 0.5) / f32(PN);
  let xz = PORG + uv * PSIZE;
  let guv = (xz - ORIG.xz) / GSIZE.xz;
  let inside = smoothstep(0.0, EDGE, openDist(xz));
  let soft = smoothstep(0.0, EDGE * 2.2, softDist(xz));
  let mean = textureSampleLevel(mT, clp, uv, 0.0);
  let m2 = textureSampleLevel(m2T, clp, uv, 0.0);
  var C = vec4f(0.0); var D = vec4f(0.0); var wsum = 0.0;
  let px = vec2f(DX) / GSIZE.xz;
  if (inside > 0.0 || soft > 0.0) {
    for (var k = 0; k < 9; k++) {
      let a = f32(k) * 2.4; let rr = 2.6 * sqrt(f32(k) / 9.0);
      let q = guv + vec2f(cos(a), sin(a)) * rr * px; let w = 1.0 - rr / 4.0;
      C += textureSampleLevel(cT, clp, q, 0.0) * w; D += textureSampleLevel(dT, clp, q, 0.0) * w; wsum += w;
    }
    C /= wsum; D /= wsum;
  }
  let core = mean.y;
  var h = 0.0;
  if (inside > 0.0) {
    var hw = 0.0;
    for (var k = 0; k < 12; k++) {
      let a = f32(k) * 2.4; let rr = 0.07 * sqrt((f32(k) + 0.5) / 12.0); let w = 1.0 - rr / 0.1;
      h += textureSampleLevel(cT, clp, guv + vec2f(cos(a), sin(a)) * rr / GSIZE.xz, 0.0).x * w; hw += w;
    }
    h = h / hw * inside;
  }
  let liveI = saturate(C.w * P.c2.z) * soft;
  let mound = saturate(core * (0.85 + 0.3 * liveI)) * P.c2.w;
  let liveF = max(D.z, C.z) * soft;
  let foam = saturate(m2.y * (0.92 + 0.16 * liveF));
  let churn = saturate(max(core, m2.x * 0.6));
  let flow = mean.zw;
  let cloudv = m2.x;
  textureStore(o1, id.xy, vec4f(h, foam, churn, mean.x));
  textureStore(o2, id.xy, vec4f(flow, cloudv, mound));
}`;

export const COARSE = /* wgsl */ `
@group(0) @binding(1) var aT: texture_3d<f32>;
@group(0) @binding(2) var bT: texture_3d<f32>;
@group(0) @binding(3) var oC: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var oV: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= CDIMS)) { return; }
  var s = vec4f(0.0); var v = vec4f(0.0); var occ = 0.0; var n = 0.0;
  wAt(ORIG.y + (f32(c.y) + 0.5) * CDX - POOLY);
  for (var k = 0; k < CS; k++) { for (var j = 0; j < CS; j++) { for (var i = 0; i < CS; i++) {
        let q = min(c * CS + vec3i(i, j, k), DIMS - 1);
        let a = textureLoad(aT, q, 0); let b = textureLoad(bT, q, 0);
        let sg = wDepth(a.x, a.y, a.z + a.w);
        s += vec4f(sg, a.x, a.y * a.x, 0.0);
        v += vec4f(b.xyz * b.w, b.w);
        occ = max(occ, max(a.x, min((a.z + a.w) * 0.05, 1.0)));
        n += 1.0;
      } } }
  s /= n;
  textureStore(oC, c, vec4f(s.x, s.y, s.z / max(s.y, 1e-3), occ));
  textureStore(oV, c, vec4f(v.xyz / max(v.w, 1e-4), v.w / n));
}`;

export const DILATE = /* wgsl */ `
@group(0) @binding(1) var vT: texture_3d<f32>;
@group(0) @binding(2) var oV: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= CDIMS)) { return; }
  var s = vec4f(0.0);
  for (var k = -1; k <= 1; k++) { for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let q = clamp(c + vec3i(i, j, k), vec3i(0), CDIMS - 1);
        let v = textureLoad(vT, q, 0); let w = v.w * select(1.0, 4.0, i == 0 && j == 0 && k == 0);
        s += vec4f(v.xyz * w, w);
      } } }
  textureStore(oV, c, vec4f(s.xyz / max(s.w, 1e-5), min(s.w, 1.0)));
}`;

export const LIGHT = /* wgsl */ `
@group(0) @binding(1) var cT: texture_3d<f32>;
@group(0) @binding(2) var sT: texture_3d<f32>;
@group(0) @binding(3) var clp: sampler;
@group(0) @binding(4) var oL: texture_storage_3d<rgba16float, write>;
fn sig(p: vec3f) -> f32 {
  let uv = (p - ORIG) / CSIZE;
  if (any(uv < vec3f(0.0)) || any(uv > vec3f(1.0))) { return 0.0; }
  return textureSampleLevel(cT, clp, uv, 0.0).x;
}
fn march(p: vec3f, d: vec3f, n: i32) -> f32 {
  var t = 0.0; var st = CDX * 0.75; var tau = 0.0;
  for (var i = 0; i < n; i++) { tau += sig(p + d * (t + st * 0.5)) * st; t += st; st *= 1.4; }
  return tau;
}
fn solidVis(p: vec3f, d: vec3f) -> f32 {
  var t = 0.02; var v = 1.0;
  for (var i = 0; i < 10; i++) {
    let uv = (p + d * t - ORIG) / GSIZE;
    if (any(uv < vec3f(0.0)) || any(uv > vec3f(1.0))) { break; }
    let s = textureSampleLevel(sT, clp, uv, 0.0).x;
    v = min(v, saturate(s / (0.15 * t) + 0.5)); t += max(s, 0.015);
  }
  return v;
}
fn dn(p: vec3f) -> f32 {
  let c = textureSampleLevel(cT, clp, (p - ORIG) / CSIZE, 0.0); return c.y + min(c.x / 60.0, 1.0) * 0.5;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= CDIMS)) { return; }
  var occ = 0.0;
  for (var k = -1; k <= 1; k++) { for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        occ = max(occ, textureLoad(cT, clamp(c + vec3i(i, j, k), vec3i(0), CDIMS - 1), 0).w);
      } } }
  let c0 = textureLoad(cT, c, 0);
  let p = ORIG + (vec3f(c) + 0.5) * CDX;
  var ts = 0.0; var tk = 0.0; var vis = 1.0; var rad = vec3f(0.0);
  if (occ > 0.01) {
    ts = march(p, SUN, 9);
    vis = solidVis(p, SUN);
    let q = 0.7071;
    tk = wSkyDepth(march(p, vec3f(0, 1, 0), 6), vec4f(march(p, vec3f(q, q, 0), 5), march(p, vec3f(-q, q, 0), 5), march(p, vec3f(0, q, q), 5), march(p, vec3f(0, q, -q), 5)));
    let t1 = normalize(cross(SUN, vec3f(0, 0, 1))); let t2 = cross(SUN, t1);
    let side = vec4f(march(p, t1, 5), march(p, -t1, 5), march(p, t2, 5), march(p, -t2, 5)); let bk = march(p, -SUN, 5);
    let tb = wBodyDepth(side, bk);
    let e = CDX * 1.2;
    var n = -vec3f(dn(p + vec3f(e, 0, 0)) - dn(p - vec3f(e, 0, 0)), dn(p + vec3f(0, e, 0)) - dn(p - vec3f(0, e, 0)), dn(p + vec3f(0, 0, e)) - dn(p - vec3f(0, 0, e)));
    n = n / max(length(n), 0.25);
    let rd = normalize(p - P.k.xyz);
    let k = P.k.w;
    wAt(p.y - POOLY);
    rad = wScatterEx(c0.z, select(0.0, 1.0, c0.y > 0.15), rd, n, ts * k, tk * k, tb * k, bk * k, wWidth(side) * k, vis, ENVB);
  }
  textureStore(oL, c, vec4f(ts, tk, occ, vis));
  textureStore(oL, c + vec3i(0, 0, CDIMS.z), vec4f(rad, c0.y));
}`;

export const ACCUM = /* wgsl */ `
@group(0) @binding(1) var cT: texture_3d<f32>;
@group(0) @binding(2) var vT: texture_3d<f32>;
@group(0) @binding(3) var<storage, read_write> acc: array<vec4f>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id); if (any(c >= CDIMS)) { return; }
  let i = (c.x + CDIMS.x * (c.y + CDIMS.y * c.z)) * 2;
  let a = textureLoad(cT, c, 0); let v = textureLoad(vT, c, 0);
  acc[i] += vec4f(v.xyz * v.w, v.w);
  acc[i + 1] += vec4f(a.y, a.z * a.y, a.x, a.w);
}`;
export const ACCUM2 = /* wgsl */ `
@group(0) @binding(1) var cT: texture_2d<f32>;
@group(0) @binding(2) var dT: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> acc: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); if (c.x >= DIMS.x || c.y >= DIMS.z) { return; }
  let i = (c.x + DIMS.x * c.y) * 2;
  acc[i] += textureLoad(cT, c, 0); acc[i + 1] += textureLoad(dT, c, 0);
}`;
