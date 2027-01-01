export const HEAD = 16;
export const STRIDE = 4;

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
fn seamFore(p: vec2f) -> f32 { let r = seamH(0); return 1.0 - smoothstep(0.0, min(28.0, 0.5 * (r.w - r.y)), p.y - r.y); }
fn seamWeightOf(p: vec2f) -> f32 {
  let g = seamH(2); let d = seamSd(p);
  let fo = seamFore(p); let inn = g.w * (1.0 + 0.8 * fo);
  let x = saturate((d + g.z) / max(g.z + inn, 1e-3));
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
fn seamSlide(p: vec2f) -> vec2f {
  let s = seamH(11);
  if (s.x == 0.0 && s.y == 0.0) { return vec2f(0.0); }
  let g = seamH(12); let dir = g.zw; let cr = vec2f(-dir.y, dir.x);
  let r = seamH(0);
  let ov = p - clamp(p, r.xy, r.zw);
  let e = length(vec2f(dot(ov, dir) / s.z, dot(ov, cr) / s.w));
  let x = saturate(1.0 - e);
  let v = clamp(dot(p - g.xy, cr), -40.0, 40.0);
  return dir * (clamp(s.x + s.y * v, -20.0, 20.0) * x * x * (3.0 - 2.0 * x));
}
fn seamHeave(p: vec2f, t: f32) -> vec3f {
  let w = p + vec2f(sin(p.y * 0.19 + t * 0.7) + 0.6 * sin(p.x * 0.31 - t * 0.5), sin(p.x * 0.17 - t * 0.6) + 0.6 * sin(p.y * 0.29 + t * 0.8)) * 1.8;
  var dirs = array<vec4f, 6>(vec4f(-0.94, 0.34, 0.33, 0.55), vec4f(-0.80, -0.60, 0.43, 0.42), vec4f(-0.34, 0.94, 0.52, 0.33),
    vec4f(0.60, -0.80, 0.63, 0.25), vec4f(-0.99, -0.12, 0.74, 0.2), vec4f(0.45, 0.89, 0.86, 0.15));
  var o = vec3f(0.0);
  for (var i = 0; i < 6; i++) {
    let d = dirs[i]; let ph = dot(w, d.xy) * d.z - t * sqrt(9.81 * d.z) * 0.8 + f32(i) * 1.7;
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
  let near = (1.0 - smoothstep(16.0, 50.0, shore)) * smoothstep(-24.0, 0.0, seamSd(p));
  return g * max(near * 0.6, 1.25 * smoothstep(0.05, 0.6, work) * smoothstep(-26.0, -10.0, seamSd(p))) * smoothstep(0.2, 0.8, open) * smoothstep(0.0, 5.0, shore);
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
  let air = smoothstep(k.z, k.z * 2.5, p.y - a.x);
  let rock = max(1.0 - smoothstep(0.3, 0.9, e.y), (1.0 - smoothstep(0.0, 5.0, e.z)) * smoothstep(0.5, 2.0, p.y - a.x));
  return max(air, rock);
}
fn seamShare(xz: vec2f) -> f32 {
  let e = seamCell(xz, 3); let c = seamCell(xz, 0);
  let root = max(1.0 - smoothstep(4.0, 16.0, e.z), smoothstep(5.0, 10.0, c.z - c.y) * (1.0 - smoothstep(14.0, 26.0, e.z)));
  return mix(seamH(9).y, 1.0, root * seamH(13).w);
}
fn seamFadeAt(p: vec3f) -> f32 {
  let c = seamH(3);
  let d = seamCoreD(p.xz);
  let u = max(seamH(6).w, 0.5);
  if (d <= -u) { return seamAloft(p); }
  let x = saturate(d / (max(c.y - c.x, 0.1) * (1.0 + 0.6 * seamFore(p.xz))));
  let f = x * x * (3.0 - 2.0 * x) * seamShare(p.xz);
  return max(max(f, seamApart(p) * smoothstep(-u, 1.5, d)), seamAloft(p));
}
fn seamAloft(p: vec3f) -> f32 {
  let c = seamCell(p.xz, 0);
  return smoothstep(3.5, 7.0, p.y - max(c.x, c.z)) * smoothstep(-16.0, -8.0, seamCoreD(p.xz)) * seamH(1).w;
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
  let span = max(seamH(14).z, select(-off * 1.25, off * 2.5, off > 0.0));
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
fn seamKeep(xz: vec2f) -> bool { return seamCoreD(xz) > select(0.0, -seamH(6).w, seamH(3).w > 2.5); }
fn seamKeepDither(xz: vec2f, px: vec2f) -> bool { let c = seamCoverOf(xz); return c >= 1.0 || (c > 0.0 && seamNoise(px) < c); }
fn seamNormal(xz: vec2f) -> vec3f { let s = seamCell(xz, 1).xy; return normalize(vec3f(-s.x, 1.0, -s.y)); }
fn seamHostNormal(xz: vec2f) -> vec3f { let s = seamCell(xz, 1).zw; return normalize(vec3f(-s.x, 1.0, -s.y)); }
fn seamFoam(xz: vec2f) -> f32 { return seamCell(xz, 2).x; }
fn seamHostFoam(xz: vec2f) -> f32 { return seamCell(xz, 2).y; }
fn seamVelocity(xz: vec2f) -> vec2f { return seamCell(xz, 2).zw; }
fn seamDrift(xz: vec2f) -> vec2f { return seamExt(xz).xy; }
fn seamChurnAt(xz: vec2f) -> f32 { return seamExt(xz).z; }
`;

export function seamWGSL(group, binding) {
  return /* wgsl */ `
@group(${group}) @binding(${binding}) var<storage, read> seamBuf: array<vec4f>;
fn seamH(i: i32) -> vec4f { return seamBuf[i]; }
${GEOM}${CELLS}${API}// ---- end liquid seam
`;
}

export const layoutEntry = (
  binding,
  visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });

const NULL_API = /* wgsl */ `
//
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
  return ctx.services?.reachSeam || nullSeam(ctx);
}
