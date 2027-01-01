export const HEAD = 16;
export const STRIDE = 4;
export const XN = 12,
  XMAX = 128,
  XLEN = XN + XMAX * 2;

export const GEOM = /* wgsl */ `
fn seamSdR(p: vec2f, r: vec4f, rad0: f32) -> f32 {
  let c = 0.5 * (r.xy + r.zw); let e = 0.5 * (r.zw - r.xy);
  let rad = min(rad0, min(e.x, e.y));
  let q = abs(p - c) - e + rad;
  return -(length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - rad);
}
fn seamSd(p: vec2f) -> f32 { return seamSdR(p, seamH(0), seamH(4).y); }
fn seamRag(p: vec2f) -> f32 {
  let t = seamH(4).x * 0.35;
  return 0.55 * sin(p.x * 0.23 + p.y * 0.17 + t) + 0.3 * sin(p.x * 0.51 - p.y * 0.43 + 1.7 - t * 1.3) + 0.15 * sin(p.x * 1.3 + p.y * 1.1 + 4.0 + t * 2.0);
}
fn seamWeightOf(p: vec2f) -> f32 {
  let g = seamH(2); let d = seamSd(p);
  let x = saturate((d + g.z) / max(g.z + g.w, 1e-3));
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0) * seamH(1).w;
}
fn seamCoreD(p: vec2f) -> f32 {
  let c = seamH(3); let a = seamH(1).w;
  if (a <= 0.0 || c.w < 0.5) { return -1e3; }
  let d = min(min(seamSd(p), seamSdR(p, seamH(10), seamH(4).y)) - c.x, seamSdR(p, seamH(8), seamH(9).x)) + seamRag(p) * seamH(4).z;
  return d - (1.0 - a) * 30.0;
}
fn seamCoverOf(p: vec2f) -> f32 {
  let c = seamH(3);
  return saturate(seamCoreD(p) / max(c.y - c.x, 0.1));
}
fn seamGuard(p: vec2f) -> f32 {
  let g = seamX(3).x;
  if (g <= 0.0) { return 0.0; }
  var d = seamSdR(p, seamX(2), 6.0);
  let R = seamX(9).x;
  if (R > 0.0) {
    let c = seamX(8); let ab = c.zw - c.xy;
    d = R - length(p - c.xy - ab * saturate(dot(p - c.xy, ab) / max(dot(ab, ab), 1e-3)));
  }
  if (d < -12.0) { return 0.0; }
  return g * smoothstep(-12.0, -1.0, d) * (1.0 - smoothstep(-3.0, 3.0, seamSd(p)));
}
fn seamCrOpen(p: vec2f) -> f32 { return 1.0 - seamGuard(p); }
fn seamQuiet(p: vec2f) -> f32 {
  let g = seamX(3).z;
  if (g <= 0.0) { return 0.0; }
  let d = seamSd(p);
  if (d < -30.0) { return 0.0; }
  return g * smoothstep(-22.0, 4.0, d + seamRag(p * 0.6) * 6.0) * (1.0 - seamGuard(p)) * seamH(1).w;
}
fn seamSlide(p: vec2f) -> vec2f {
  let s = seamH(11);
  if (s.x == 0.0 && s.y == 0.0) { return vec2f(0.0); }
  let g = seamH(12); let dir = g.zw; let cr = vec2f(-dir.y, dir.x);
  let r = seamH(0);
  let ov = p - clamp(p, r.xy, r.zw);
  let e = length(vec2f(dot(ov, dir) / s.z, dot(ov, cr) / s.w));
  let x = saturate(1.0 - e);
  let sp = max(seamX(3).y, 40.0);
  let v = clamp(dot(p - g.xy, cr), -sp, sp);
  return dir * (clamp(s.x + s.y * v, -14.0, 14.0) * x * x * (3.0 - 2.0 * x) * (1.0 - seamGuard(p)));
}

struct SeamCr { a: vec4f, b: vec4f };
fn seamCrAt(p: vec2f) -> SeamCr {
  var o: SeamCr;
  let k = seamX(1);
  if (k.w <= 0.0) { return o; }
  let f = seamX(0); let r = p - f.xy;
  let v = dot(r, vec2f(-f.w, f.z));
  let q = (v - k.x) / k.y;
  if (q <= 0.0 || q >= k.z - 1.0) { return o; }
  let i = i32(q); let w = q - f32(i); let b = ${XN} + i * 2;
  let A = mix(seamX(b), seamX(b + 2), w); let B = mix(seamX(b + 1), seamX(b + 3), w);
  o.a = vec4f(dot(r, f.zw) - A.x, A.y, A.z, A.w * k.w);
  o.b = vec4f(max(B.x, 4.0), B.y, v, 0.0);
  return o;
}
fn seamCrProf(s: f32, wf: f32, wb: f32) -> f32 {
  if (s >= 0.0) { let x = saturate(s / wf); let y = 1.0 - x; return y * y * (1.0 + 2.0 * x) * 0.55 + 0.45 * y * y * y * (1.0 + 3.0 * x) ; }
  let x = s / wb; return exp(-x * x * 1.6);
}
fn seamCrEnv(s: f32, wf: f32, wb: f32) -> f32 {
  return smoothstep(-wb * 1.5, -wb * 0.45, s) * (1.0 - smoothstep(wf * 1.1, wf * 2.6, s));
}
fn seamCrCarry(c: SeamCr) -> f32 {
  let F = seamX(10);
  if (F.z == 0.0) { return 1.0; }
  return smoothstep(-6.0, 14.0, (c.b.z - seamX(11).x) * F.z);
}
fn seamCrBody(c: SeamCr) -> f32 {
  let F = seamX(10);
  if (F.z == 0.0) { return 1.0; }
  let x = (c.b.z - F.y) * F.z / max(abs(F.x - F.y), 8.0);
  return smoothstep(-0.25, 0.35, x);
}
fn seamCrAdd(c: SeamCr, y: f32, inner: f32) -> f32 {
  if (c.a.w <= 0.001) { return 0.0; }
  let K = seamX(4); let s = c.a.x; let wf = c.b.x;
  let env = seamCrEnv(s, wf, K.w);
  if (env <= 0.0) { return 0.0; }
  var o = 0.0;
  let carry = seamCrCarry(c);
  if (inner < 1.0 && carry > 0.0) {
    let tgt = mix(c.a.z, c.a.y, seamCrProf(s, wf, K.w));
    o = (tgt - y) * (1.0 - K.z);
    if (o < 0.0) { o *= mix(0.35, 1.0, smoothstep(-K.w * 0.6, 0.0, s)); }
    o = clamp(o, -8.0, 12.0) * K.y * carry;
  }
  var i = 0.0;
  if (inner > 0.0) {
    let H = max(c.a.y - c.a.z, 4.0);
    let h = saturate((y - c.a.z) / H);
    let body = seamCrBody(c);
    let hh = smoothstep(0.15, 0.85, h);
    i = min(K.x * H * hh, 4.0) * body * smoothstep(-K.w * 1.4, -K.w * 0.4, s);
    let tr = smoothstep(wf * 0.5, wf * 1.1, s) * (1.0 - smoothstep(wf * 1.6, wf * 2.6, s));
    i -= seamX(5).w * tr * (1.0 - h) * (0.4 + 0.6 * body);
  }
  return mix(o, i, inner) * env * c.a.w;
}
fn seamCrLook(c: SeamCr) -> vec4f {
  if (c.a.w <= 0.001) { return vec4f(0.0); }
  let s = c.a.x; let wf = c.b.x; let v = c.b.z; let t = seamH(4).x;
  let x = s / wf;
  let wob = sin(v * 0.21 + t * 0.8) * 0.6 + sin(v * 0.53 - t * 1.3 + 2.0) * 0.4;
  let face = smoothstep(-0.15, 0.2, x) * (1.0 - smoothstep(0.9, 1.5, x + wob * 0.1));
  let tq = (x - 0.15) / 0.3;
  let thin = exp(-tq * tq);
  let reachL = (0.12 + 0.3 * c.b.y) * (1.0 + 0.45 * wob);
  let H = max(seamX(3).w, 8.0);
  let lip = smoothstep(-H * (0.3 + 0.4 * c.b.y), -H * 0.06, s + wob * 2.5) * (1.0 - smoothstep(reachL * 0.4, reachL, x)) * c.b.y;
  let back = smoothstep(-55.0, -28.0, s) * (1.0 - smoothstep(-6.0, 2.0, s));
  return vec4f(face, thin, lip, back) * saturate(c.a.w * 1.3);
}
fn seamHeave(p: vec2f, t: f32) -> vec3f {
  let w = p + vec2f(sin(p.y * 0.19 + t * 0.7) + 0.6 * sin(p.x * 0.31 - t * 0.5), sin(p.x * 0.17 - t * 0.6) + 0.6 * sin(p.y * 0.29 + t * 0.8)) * 1.8;
  var dirs = array<vec4f, 5>(vec4f(-0.94, 0.34, 0.30, 0.62), vec4f(-0.80, -0.60, 0.40, 0.46), vec4f(-0.34, 0.94, 0.50, 0.36),
    vec4f(0.60, -0.80, 0.62, 0.26), vec4f(-0.99, -0.12, 0.76, 0.2));
  var o = vec3f(0.0);
  for (var i = 0; i < 5; i++) {
    let d = dirs[i]; let ph = dot(w, d.xy) * d.z - t * sqrt(9.81 * d.z) * 0.9 + f32(i) * 1.7;
    let grp = 0.65 + 0.35 * sin(dot(w, vec2f(-d.y, d.x)) * 0.16 + t * 0.4 + f32(i) * 2.3);
    let s = sin(ph); let c = cos(ph);
    let a = d.w * grp;
    o += vec3f(a * (s + 0.2 * (s * s - c * c)), a * d.z * (c + 0.8 * s * c) * d.xy);
  }
  return o;
}
fn seamChurn(p: vec2f, shore: f32, open: f32, work: f32) -> f32 {
  let g = seamH(14).w;
  if (g <= 0.0) { return 0.0; }
  let wide = seamX(7).z;
  let near = (1.0 - smoothstep(16.0, 50.0 + 20.0 * wide, shore)) * smoothstep(-24.0 - 12.0 * wide, 0.0, seamSd(p));
  return g * max(near * (0.6 + 0.2 * wide), 1.25 * smoothstep(0.05, 0.6, work) * smoothstep(-26.0 - 10.0 * wide, -10.0, seamSd(p))) * smoothstep(0.2, 0.8, open) * smoothstep(0.0, 5.0, shore) * (1.0 - seamGuard(p));
}
fn seamNoise(px: vec2f) -> f32 {
  let q = px + 5.588238 * (seamH(4).w % 64.0);
  return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
}
`;

export const CELLS = /* wgsl */ `
fn seamCell(p: vec2f, ch: i32) -> vec4f {
  let g = seamH(1); let n = vec2i(seamH(2).xy);
  let f = clamp((p - g.xy) / g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let u = f - vec2f(i);
  let o = ${HEAD} + (i.x + n.x * i.y) * ${STRIDE} + ch; let r = n.x * ${STRIDE};
  return mix(mix(seamH(o), seamH(o + ${STRIDE}), u.x), mix(seamH(o + r), seamH(o + r + ${STRIDE}), u.x), u.y);
}
fn seamFall(p: vec2f) -> f32 {
  let g = seamH(1); let n = vec2i(seamH(2).xy);
  let f = clamp((p - g.xy) / g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let u = f - vec2f(i);
  let o = ${HEAD} + n.x * n.y * ${STRIDE + 1} + i.x + n.x * i.y;
  return mix(mix(seamH(o).x, seamH(o + 1).x, u.x), mix(seamH(o + n.x).x, seamH(o + n.x + 1).x, u.x), u.y);
}
fn seamExt(p: vec2f) -> vec4f {
  let g = seamH(1); let n = vec2i(seamH(2).xy);
  let f = clamp((p - g.xy) / g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let u = f - vec2f(i);
  let o = ${HEAD} + n.x * n.y * ${STRIDE} + i.x + n.x * i.y;
  return mix(mix(seamH(o), seamH(o + 1), u.x), mix(seamH(o + n.x), seamH(o + n.x + 1), u.x), u.y);
}
`;

const API = /* wgsl */ `
fn seamApart(p: vec3f) -> f32 {
  let k = seamH(9); let a = seamCell(p.xz, 0); let e = seamCell(p.xz, 3);
  let top = max(a.x, a.z + (a.x - a.z) * e.w);
  var air = smoothstep(k.z, k.z * 2.5, p.y - top);
  if (air < 1.0 && p.y - top > 0.6) { air = max(air, seamFall(p.xz) * smoothstep(0.6, 1.6, p.y - top)); }
  let rock = max(1.0 - smoothstep(0.3, 0.9, e.y), (1.0 - smoothstep(0.0, 5.0, e.z)) * smoothstep(0.5, 2.0, p.y - top));
  return max(air, rock);
}
fn seamRoot(xz: vec2f) -> f32 {
  let e = seamCell(xz, 3); let c = seamCell(xz, 0);
  return max(1.0 - smoothstep(4.0, 14.0, e.z), smoothstep(6.0, 12.0, c.z - c.y) * (1.0 - smoothstep(10.0, 20.0, e.z)) * 0.6) * seamH(13).w;
}
fn seamShare(xz: vec2f) -> f32 { return mix(seamH(9).y, 1.0, seamRoot(xz)); }
fn seamFadeAt(p: vec3f) -> f32 {
  let c = seamH(3);
  let d = seamCoreD(p.xz);
  let u = max(seamH(6).w, 0.5);
  if (d <= -u) { return seamAloft(p); }
  let x = saturate(d / max(c.y - c.x, 0.1));
  let f = x * x * (3.0 - 2.0 * x) * seamShare(p.xz);
  let g = max(f, seamApart(p) * smoothstep(-u, 1.5, d));
  if (d < 1.5) { return max(g, seamAloft(p)); }
  return g;
}
fn seamAloft(p: vec3f) -> f32 {
  let c = seamCell(p.xz, 0); let e = seamCell(p.xz, 3);
  let d = seamCoreD(p.xz);
  if (d < -16.0) { return 0.0; }
  let up = p.y - max(c.x, c.z + (c.x - c.z) * e.w);
  var air = smoothstep(4.0, 8.0, up);
  if (air < 1.0 && up > 1.0) { air = max(air, seamFall(p.xz) * smoothstep(1.0, 3.0, up)); }
  air *= smoothstep(-16.0, -10.0, d);
  let rock = (1.0 - smoothstep(0.2, 0.6, e.y)) * (1.0 - smoothstep(0.0, 2.0, e.z)) * smoothstep(-8.0, -5.0, d);
  return max(air, rock) * seamH(1).w;
}
fn seamActive() -> f32 { return seamH(1).w; }
fn seamRect() -> vec4f { return seamH(0); }
fn seamDist(xz: vec2f) -> f32 { return seamSd(xz); }
fn seamWeight(xz: vec2f) -> f32 { if (seamH(1).w <= 0.0) { return 0.0; } return seamCell(xz, 0).w; }
fn seamCover(xz: vec2f) -> f32 { return seamCoverOf(xz); }
fn seamFade(p: vec3f) -> f32 { if (seamH(3).w > 2.5) { return seamFadeAt(p); } return seamCoverOf(p.xz); }
fn seamHeight(xz: vec2f) -> f32 { return seamCell(xz, 0).x; }
fn seamHostHeight(xz: vec2f) -> f32 { return seamCell(xz, 0).y; }
fn seamSolvedHeight(xz: vec2f) -> f32 { return seamCell(xz, 0).z; }
fn seamHold(xz: vec2f) -> f32 { return seamCell(xz, 3).w; }
fn seamShore(xz: vec2f) -> f32 { return seamCell(xz, 3).z; }
fn seamAfter() -> f32 { return seamH(13).x; }
fn seamShift(xz: vec2f) -> f32 { if (seamH(1).w <= 0.0) { return 0.0; } return seamCell(xz, 3).x * seamHold(xz); }
fn seamOffset(xz: vec2f) -> f32 { if (seamH(1).w <= 0.0) { return 0.0; } let c = seamCell(xz, 0); return (c.x - c.z) * seamHold(xz); }
fn seamNear(up: f32, off: f32) -> f32 {
  let a = seamH(5).z;
  let span = max(seamH(14).z, select(min(-off * 1.25, 5.0), off * 2.5, off > 0.0));
  return 1.0 - smoothstep(a, a + span, up);
}
fn seamPlace(p: vec3f) -> vec3f {
  if (seamH(1).w <= 0.0) { return p; }
  let c = seamCell(p.xz, 0); let k = seamH(3);
  let open = seamHold(p.xz);
  let off = (c.x - c.z) * open;
  let near = seamNear(p.y - c.z, off);
  var y = p.y + off * near;
  if (k.w > 0.5 && k.w < 1.5) { y -= k.z * (1.0 - smoothstep(0.0, 0.6, seamCoverOf(p.xz))) * near * open; }
  return vec3f(p.x, y, p.z);
}
fn seamKeep(xz: vec2f) -> bool {
  let d = seamCoreD(xz);
  if (seamH(3).w < 2.5) { return d > 0.0; }
  if (d > -seamH(6).w) { return true; }
  return d > -8.0 && seamCell(xz, 3).y < 0.6;
}
fn seamKeepDither(xz: vec2f, px: vec2f) -> bool { let c = seamCoverOf(xz); return c >= 1.0 || (c > 0.0 && seamNoise(px) < c); }
fn seamNormal(xz: vec2f) -> vec3f { let s = seamCell(xz, 1).xy; return normalize(vec3f(-s.x, 1.0, -s.y)); }
fn seamHostNormal(xz: vec2f) -> vec3f { let s = seamCell(xz, 1).zw; return normalize(vec3f(-s.x, 1.0, -s.y)); }
fn seamFoam(xz: vec2f) -> f32 { return seamCell(xz, 2).x; }
fn seamHostFoam(xz: vec2f) -> f32 { return seamCell(xz, 2).y; }
fn seamVelocity(xz: vec2f) -> vec2f { return seamCell(xz, 2).zw; }
fn seamDrift(xz: vec2f) -> vec2f { return seamExt(xz).xy; }
fn seamChurnAt(xz: vec2f) -> f32 { return seamExt(xz).z; }
fn seamFallAt(xz: vec2f) -> f32 { return seamFall(xz); }
fn seamCrest(xz: vec2f) -> vec4f { return seamCrLook(seamCrAt(xz)); }
fn seamCrestAt(xz: vec2f) -> vec4f { return seamCrAt(xz).a; }
`;

const GROUND = /* wgsl */ `
fn seamG1(b: i32, i: i32) -> f32 { return seamX(b + (i >> 2u))[i & 3]; }
fn seamGroundShore(xz: vec2f) -> f32 {
  let g = seamX(${XLEN}); let n = vec2i(seamX(${XLEN + 1}).xy);
  if (g.w <= 0.0) { return 100.0; }
  let f = clamp((xz - g.xy) / g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let i = vec2i(f); let u = f - vec2f(i); let o = i.x + n.x * i.y; let b = ${XLEN + 2};
  return mix(mix(seamG1(b, o), seamG1(b, o + 1), u.x), mix(seamG1(b, o + n.x), seamG1(b, o + n.x + 1), u.x), u.y);
}
`;

export function seamWGSL(group, binding, ground = false) {
  return /* wgsl */ `
@group(${group}) @binding(${binding}) var<storage, read> seamBuf: array<vec4f>;
fn seamH(i: i32) -> vec4f { return seamBuf[i]; }
fn seamX(i: i32) -> vec4f { let n = vec2i(seamBuf[2].xy); return seamBuf[${HEAD} + n.x * n.y * ${STRIDE + 2} + i]; }
${GEOM}${CELLS}${API}${ground ? GROUND : ''}// ---- end liquid seam
`;
}

export const layoutEntry = (
  binding,
  visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });

const NULL_API = /* wgsl */ `
fn seamActive() -> f32 { return 1.0; }
fn seamRect() -> vec4f { return vec4f(-1e5, -1e5, 1e5, 1e5); }
fn seamDist(xz: vec2f) -> f32 { return 1e5; }
fn seamWeight(xz: vec2f) -> f32 { return 1.0; }
fn seamCover(xz: vec2f) -> f32 { return 1.0; }
fn seamFade(p: vec3f) -> f32 { return 1.0; }
fn seamHeight(xz: vec2f) -> f32 { return 0.0; }
fn seamHostHeight(xz: vec2f) -> f32 { return 0.0; }
fn seamSolvedHeight(xz: vec2f) -> f32 { return 0.0; }
fn seamOffset(xz: vec2f) -> f32 { return 0.0; }
fn seamShift(xz: vec2f) -> f32 { return 0.0; }
fn seamShore(xz: vec2f) -> f32 { return 100.0; }
fn seamAfter() -> f32 { return 0.0; }
fn seamPlace(p: vec3f) -> vec3f { return p; }
fn seamKeep(xz: vec2f) -> bool { return true; }
fn seamKeepDither(xz: vec2f, px: vec2f) -> bool { return true; }
fn seamNormal(xz: vec2f) -> vec3f { return vec3f(0.0, 1.0, 0.0); }
fn seamHostNormal(xz: vec2f) -> vec3f { return vec3f(0.0, 1.0, 0.0); }
fn seamFoam(xz: vec2f) -> f32 { return 0.0; }
fn seamHostFoam(xz: vec2f) -> f32 { return 0.0; }
fn seamVelocity(xz: vec2f) -> vec2f { return vec2f(0.0); }
fn seamDrift(xz: vec2f) -> vec2f { return vec2f(0.0); }
fn seamChurnAt(xz: vec2f) -> f32 { return 0.0; }
fn seamFallAt(xz: vec2f) -> f32 { return 0.0; }
fn seamCrest(xz: vec2f) -> vec4f { return vec4f(0.0); }
fn seamCrestAt(xz: vec2f) -> vec4f { return vec4f(0.0); }
`;
let nullBuf = null;
export function nullSeam(ctx) {
  const buffer = (nullBuf ||= ctx.device.createBuffer({
    label: 'seamNone',
    size: 256,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  }));
  return {
    present: false,
    meta: null,
    buffer,
    active: () => 1,
    filmTime: (fr) => (fr || ctx.engine.currentFrame)?.filmT ?? 0,
    wgsl: () => NULL_API,
    layoutEntry,
    bindEntry: (binding) => ({ binding, resource: { buffer } }),
    configure() {},
    setEnabled() {},
    sample: () => ({ weight: 1, cover: 1, solved: 0, foam: 0, vx: 0, vz: 0 }),
  };
}
export function getSeam(ctx) {
  return ctx.services?.seam || nullSeam(ctx);
}
