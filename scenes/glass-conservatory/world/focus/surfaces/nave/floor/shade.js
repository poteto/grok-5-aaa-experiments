import { PLAN } from './plan.js';
import { CLAY_Z, LANDINGS } from './site.js';
const f = (v) => (+v).toFixed(5),
  v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;

export const GAIN = { stone: 10, grain: 8, cover: 8, tool: 8 };
const STONE = 1.0,
  GRAIN = 0.25,
  COVER = 0.5,
  TOOL = 0.6;

export const common = (T) => /* wgsl */ `
fn srfNaveFloorS() -> f32 { return clamp(srfNaveFloorK(), 0.0, 1.5); }
fn srfNaveFloorG(i: i32) -> f32 { return max(1.0 + srfNaveFloorD(i), 0.0); }
fn srfNaveFloorUV(p: vec2f) -> vec2f {
  let second = p.y >= ${f(PLAN.zs)};
  let o = select(${v2(PLAN.x[0], PLAN.z[0])}, ${v2(PLAN.x[1], PLAN.z[1])}, second);
  let t = clamp((p - o) / ${f(PLAN.t)}, vec2f(1.0), vec2f(511.0, 1023.0));
  return (t + vec2f(select(0.0, 512.0, second), 0.0)) / 1024.0;
}

fn srfNaveFloorA(p: vec2f) -> vec4f { let uv = srfNaveFloorUV(p);
  return vec4f(textureSampleLevel(srfTex, linSamp, uv, ${T.a + 1}, 0.0).rgb, ${f(PLAN.d[0])} + ${f(PLAN.d[1] - PLAN.d[0])} * textureSampleLevel(srfTex, linSamp, uv, ${T.a}, 0.0).z);
}

fn srfNaveFloorB(p: vec2f) -> vec4f {
  let uv = srfNaveFloorUV(p); let m = textureSampleLevel(srfTex, linSamp, uv, ${T.b + 1}, 0.0).rgb;
  return vec4f(m.xy, m.z * 0.8, textureSampleLevel(srfTex, linSamp, uv, ${T.b}, 0.0).z);
}
fn srfNaveFloorPx(wp: vec3f) -> f32 {
  let toE = F.camPos.xyz - wp; let d = length(toE);
  return d * F.viewport.w * 2.0 / F.proj[1][1] / sqrt(max(toE.y / max(d, 1e-3), 0.08));
}

fn srfNaveFloorDepth(p: vec2f, d0: f32, fp: f32) -> f32 {
  if (d0 < -8.0) { return d0; }
  let lod = log2(max(fp / 0.9 * 1024.0, 1.0));
  let a = srfLod(p / 0.9 + 0.21, ${T.stone}, lod).z - 0.5;
  let b = srfLod(p.yx / 2.3 + 0.6, ${T.stone}, max(lod - 1.3, 0.0)).z - 0.5;
  let j = 1.0 - smoothstep(0.0, 0.12, srfFloor(p).g);
  return d0 - (a * 1.8 + b * 2.0) + j * 0.6 * smoothstep(-4.0, -1.0, d0) + srfNaveFloorD(3) * 1.5;
}
fn srfNaveFloorWet() -> f32 { return saturate(srfNaveFloorS()) * step(-0.99, srfNaveFloorD(3)); }
`;

const help = (T) => /* wgsl */ `
var<private> srfNaveFloorOn: f32;
var<private> srfNaveFloorW: vec4f;
fn srfNaveFloorWater(wp: vec3f, w: vec4f, clay: f32, live: f32) -> vec4f {
  let k = srfNaveFloorWet();
  if (k <= 0.0 || live <= 0.0) { return w; }
  let p = wp.xz; let A = srfNaveFloorA(p);
  if (clay > 0.5) {
    return vec4f(mix(w.x, saturate(w.x * 0.8 + A.z * 0.3), k), w.yzw);
  }
  let fp = srfNaveFloorPx(wp);
  let d = srfNaveFloorDepth(p, A.w, fp);
  let e = 0.25 + fp * 40.0;
  let pool = smoothstep(-e, e, d);
  let n = tnoise4(p * 2.1 + 0.4) - 0.5;
  let damp = max(pool, saturate(smoothstep(0.18, 0.75, A.z + n.x * 0.5 * (1.0 - abs(A.z * 2.0 - 1.0))) * 0.92 + smoothstep(-7.0, -0.5, d) * 0.3));
  srfNaveFloorW = vec4f(damp, pool, d, w.x);
  return mix(w, vec4f(damp, pool, clamp(d * 0.06 - 0.1, -1.0, 1.0), w.w), k);
}
fn srfNaveFloorTap(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(srfTex, anisoSamp, p, l, dx, dy); }
fn srfNaveFloorHash(id: f32, k: u32) -> vec3f { var v = vec3u(u32(id) * 1664525u + k * 1013904223u, k * 747796405u + u32(id), u32(id) ^ (k * 2891336453u));
  for (var i = 0; i < 2; i++) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); }
  return vec3f(v >> vec3u(8u)) / 16777216.0; }
fn srfNaveFloorRot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }

struct SrfNaveFloorF { sz: vec2f, id: f32, h: vec3f, h2: vec3f, h3: vec3f, R: mat2x2f, off: vec2f, sc: f32, amp: f32, lod: f32,
  arris: f32, gap: f32, dmg: f32, cut: vec4f, crack: f32, wear: f32, joint: f32, tool: f32, tR: mat2x2f, tlod: f32, treach: f32, spall: vec4f, dishC: vec2f, ck: vec3f, bite: vec4f, wg: f32 };
var<private> srfNaveFloorF0: SrfNaveFloorF;

fn srfNaveFloorChip(t: f32, side: f32, len: f32) -> vec2f {
  let o = srfNaveFloorF0; var bite = 0.0; var fresh = 0.0;
  let cs = 0.14; let c0 = floor(t / cs - 0.5);
  for (var i = 0; i <= 1; i++) {
    let c = c0 + f32(i); let r = hash33(vec3f(c, side * 7.0 + o.id * 1.31, o.id * 0.173));
    if (r.x > o.dmg * 1.15) { continue; }
    let at = (c + 0.25 + 0.5 * r.y) * cs; let sz = min(-log(max(1.0 - r.z * 0.97, 0.02)), 3.0);
    let dep = 0.004 + 0.01 * sz; let wid = min(dep * (1.6 + 1.8 * fract(r.x * 13.7)), 0.1);
    let q = abs(t - at) / wid;
    if (q < 1.0) { let b = dep * pow(1.0 - q * q, 0.7); if (b > bite) { bite = b; fresh = fract(r.y * 7.31); } }
  }
  if (o.bite.z > 0.0 && abs(o.bite.x - side) < 0.5) {
    let q = (t - o.bite.y * len) / o.bite.w;
    if (abs(q) < 1.0) { let jag = (vnoise(vec2f(t * 45.0, o.id)) - 0.5) * 0.35 + (vnoise(vec2f(t * 130.0, o.id)) - 0.5) * 0.15;
      let b = o.bite.z * max(pow(1.0 - abs(q), 0.6 + 0.5 * step(0.0, q)) + jag * (1.0 - abs(q)), 0.0); if (b > bite) { bite = b; fresh = 1.0; } }
  }
  if (min(t, len - t) < 0.15) { let i = select(0, 1, t > len * 0.5);
    let r = hash33(vec3f(f32(i) + 31.0, side * 3.0 + o.id * 0.71, 9.0));
    let at = select(0.0, len, i == 1); let dep = (0.015 + 0.05 * r.y * r.y) * step(r.x, o.dmg * 1.6);
    let q = abs(t - at) / max(dep * (1.2 + r.z), 1e-4);
    if (q < 1.0) { let b = dep * (1.0 - q); if (b > bite) { bite = b; fresh = r.z; } }
  }
  return vec2f(bite, fresh);
}

fn srfNaveFloorEdge(l: vec2f) -> vec3f {
  let o = srfNaveFloorF0;
  let far = l > o.sz * 0.5; let e = select(l, o.sz - l, far);
  let raw = min(e.x, e.y);
  if (raw > 0.16) { return vec3f(raw, 0.0, raw); }
  let cx = select(o.cut.x, o.cut.y, far.x); let cy = select(o.cut.z, o.cut.w, far.y);
  var ex = e.x - o.gap * (1.0 - 0.7 * cx); var ey = e.y - o.gap * (1.0 - 0.7 * cy); var fr = 0.0;
  let wob = (tnoise(l * 3.0 + o.off * 5.0) - 0.5) * 0.006 * (1.0 - max(cx, cy));
  if (e.x < 0.14) { let c = srfNaveFloorChip(l.y, select(0.0, 1.0, far.x), o.sz.y) * vec2f(1.0 - cx, 1.0); ex -= c.x; if (c.x > 0.002) { fr = c.y; } }
  if (e.y < 0.14) { let c = srfNaveFloorChip(l.x, select(2.0, 3.0, far.y), o.sz.x) * vec2f(1.0 - cy, 1.0); ey -= c.x; if (c.x > 0.002 && ey < ex) { fr = c.y; } }
  let rr = o.arris * 1.5; let q = max(vec2f(rr) - vec2f(ex, ey), vec2f(0.0));
  let d = select(min(ex, ey), rr - length(q), q.x > 0.0 && q.y > 0.0);
  return vec3f(d + wob, fr, raw);
}

fn srfNaveFloorCrack(l: vec2f) -> vec2f {
  let o = srfNaveFloorF0; if (o.crack <= 0.0) { return vec2f(1.0, 0.0); }
  let sw = o.sz.y > o.sz.x; let q = select(l, l.yx, sw); let s = select(o.sz, o.sz.yx, sw);
  let t = q.y / s.y;
  var x = mix(o.ck.x, o.ck.y, t) * s.x;
  let k1 = t * 5.0; let i1 = floor(k1); x += (mix(hash11(i1 + o.id), hash11(i1 + 1.0 + o.id), fract(k1)) - 0.5) * mix(0.07, 0.045, o.wg);
  let thin = o.wg;
  let k2 = t * 17.0; let i2 = floor(k2); x += (mix(hash11(i2 + o.id * 3.0), hash11(i2 + 1.0 + o.id * 3.0), fract(k2)) - 0.5) * mix(0.018, 0.011, thin);
  let k3 = t * 60.0; let i3 = floor(k3); x += (mix(hash11(i3 + o.id * 5.0), hash11(i3 + 1.0 + o.id * 5.0), fract(k3)) - 0.5) * 0.005;
  let d = q.x - x;
  let reach = abs(o.ck.z);
  let open = 1.0 - smoothstep(reach * 0.5, reach, select(t, 1.0 - t, o.ck.z < 0.0));
  return vec2f(abs(d) + (1.0 - open) * 0.02, sign(d) * open);
}
fn srfNaveFloorTex(l: vec2f) -> vec2f { let o = srfNaveFloorF0; return o.R * l / o.sc + o.off; }
fn srfNaveFloorTTex(l: vec2f) -> vec2f { let o = srfNaveFloorF0; return o.tR * l / ${f(TOOL)} + o.off.yx; }

fn srfNaveFloorDish(l: vec2f) -> f32 { let o = srfNaveFloorF0; let q = (l / o.sz - 0.5 - o.dishC) * 2.0 + (tnoise4(l * 1.3 + o.off).xy - 0.5) * 0.5; return exp(-dot(q, q) * 1.8); }

fn srfNaveFloorTool(l: vec2f) -> f32 {
  let o = srfNaveFloorF0; if (o.tool <= 0.0) { return 0.0; }
  let e = min(l, o.sz - l); let side = select(l, o.sz - l, o.h2.xy > vec2f(0.5));
  let d = min(select(side.x, side.y, o.h.y > 0.5), min(e.x, e.y) * 2.5);
  let n = tnoise4(l * 1.7 + o.off * 3.0) - 0.5; let n2 = tnoise(l * 6.0 + o.off) - 0.5;
  return o.tool * (1.0 - smoothstep(o.treach * 0.4, o.treach, d + n.x * 0.3 + n2 * 0.08)) * (0.55 + 0.45 * smoothstep(-0.2, 0.2, n.y));
}

fn srfNaveFloorSpall(l: vec2f) -> f32 {
  let o = srfNaveFloorF0; if (o.spall.w <= 0.0) { return 0.0; }
  let q = (l - o.spall.xy) / (o.spall.z * vec2f(1.0, 0.7));
  if (o.wg < 0.5) {
    let n = tnoise4(l * 4.0 + o.off) - 0.5;
    let d = length(q / vec2f(1.0, 0.93)) + n.x * 0.9 + n.y * 0.3;
    return (1.0 - smoothstep(0.85, 1.0, d)) * o.spall.w * (0.5 + 0.5 * saturate(q.x * 0.6 + 0.5));
  }
  if (dot(q, q) > 3.2) { return 0.0; }
  let a = atan2(q.y, q.x) / 6.2832 + 0.5;
  let k1 = a * 9.0; let i1 = floor(k1); let r1 = mix(hash11(i1 + o.id * 0.37), hash11((i1 + 1.0) % 9.0 + o.id * 0.37), smoothstep(0.0, 1.0, fract(k1)));
  let k2 = a * 29.0; let i2 = floor(k2); let r2 = mix(hash11(i2 + o.id * 0.71), hash11((i2 + 1.0) % 29.0 + o.id * 0.71), fract(k2));
  let d = length(q) / (0.78 + 0.36 * r1 + 0.1 * (r2 - 0.5));
  let side = saturate(0.5 - q.y * 0.7 + q.x * 0.3);
  let outer = 1.0 - smoothstep(1.0 - mix(0.45, 0.07, side), 1.0, d);
  let inner = 1.0 - smoothstep(0.52, 0.6, length(q - vec2f(0.15, -0.12)) / (0.75 + 0.45 * r1 + 0.2 * (r2 - 0.5)));
  return (outer * 0.6 + inner * 0.4) * o.spall.w;
}

fn srfNaveFloorFace(l: vec2f, w: f32, tk: f32) -> f32 {
  let o = srfNaveFloorF0;
  let th = srfLod(srfNaveFloorTex(l), ${T.stone}, o.lod).z;
  let top = mix(1.0, 0.55, w);
  var det = (min(th, top) - top + (max(th - top, 0.0)) * 0.25) * o.amp * (1.0 - 0.5 * w);
  if (tk > 0.01) { det += (srfLod(srfNaveFloorTTex(l), ${T.tool}, o.tlod).z - 0.8) * 0.005 * tk; }
  return det;
}
fn srfNaveFloorRim(E: f32, C: vec2f) -> f32 {
  let o = srfNaveFloorF0; let a = saturate(1.0 - E / o.arris);
  var h = -a * a * o.arris * 0.55;
  if (E < 0.0) { h = min(h, -o.joint); }
  if (o.crack > 0.0) { h -= (1.0 - smoothstep(0.0, 0.004, C.x)) * 0.004 + max(C.y, 0.0) * 0.0015; }
  return h;
}
fn srfNaveFloorH(l: vec2f, w: f32, tk: f32, rim: bool) -> f32 {
  var h = srfNaveFloorFace(l, w, tk);
  if (rim) { h += srfNaveFloorRim(srfNaveFloorEdge(l).x, srfNaveFloorCrack(l)); }
  return h;
}
`;

const land = LANDINGS.length ? LANDINGS.map((l) => `min(9.0, distance(p, ${v2(l.x, l.z)}))`)[0] : '9.0';

const NEAR = [
  [1033, 0.7, 0.5, null, [0.3, 0.4, 0.11], [0, 0.7, 0.035, 0.08]],
  [1035, 0.8, 0, [0.62, 0.5, 0.85], null, [0, 0.4, 0.03, 0.07]],
  [1032, 0.5, 1, null, null, [3, 0.82, 0.035, 0.07]],
  [1031, 0.9, 0, null, [0.42, 0.5, 0.13], [3, 0.75, 0.04, 0.08]],
  [1034, 0.6, 0.8, [0.45, 0.6, 2], null, [1, 0.75, 0.035, 0.06]],
  [1036, 0.8, 0, null, null, [2, 0.62, 0.035, 0.08]],
  [1037, 0.7, 0, null, [0.72, 0.4, 0.1], null],
  [1030, 0.7, 1, [0.4, 0.55, 2], null, null],
  [1029, 0.6, 0, null, null, null],
  [1028, 0.6, 0, null, null, null],
];
function nearFlags() {
  return (
    'if (o.id > 1027.5 && o.id < 1037.5 && kR > 0.0) { switch (i32(o.id)) {\n' +
    NEAR.map(
      ([id, r, t, c, s, b]) =>
        `case ${id}: { rough0 = ${f(r)}; o.tool = ${f(t)} * k1R * mid; o.treach = small * 0.4; ` +
        (c ? `o.crack = k1R; o.ck = vec3f(${c.map(f).join(', ')}); ` : 'o.crack = 0.0; ') +
        (s ? `o.spall = vec4f(o.sz * ${v2(s[0], s[1])}, ${f(s[2])}, k1R); ` : 'o.spall.w = 0.0; ') +
        (b ? `o.bite = vec4f(${b.map(f).join(', ')}); ` : '') +
        '}',
    ).join('\n') +
    '\ndefault: {} } }'
  );
}

export const body = (T) => /* wgsl */ `
  let nfK = srfNaveFloorS();
  let nfRaw = vec4f(si.uv, gVary.yw); let nfCut = step(vec4f(6.0), nfRaw); let nfD = nfRaw - nfCut * 8.0;
  let nfL = nfD.xz;
  let nfF = srfFrame(si.wp, vec3f(0.0, 1.0, 0.0), nfL);
  let nfW = srfWorld(si.wp, vec3f(0.0, 1.0, 0.0));
  if (nfK > 0.0 && nfW.fp > 0.0 && si.wp.y < 0.2) {
    let K1 = min(nfK, 1.0);
    let p = si.wp.xz;
    let A = srfNaveFloorA(p); let B = srfNaveFloorB(p);
    let kR = srfNaveFloorG(0) * nfK; let kD = srfNaveFloorG(1) * nfK; let kZ = srfNaveFloorG(2) * nfK; let kG = srfNaveFloorG(4) * nfK;
    let fp = max(min(length(nfW.dx), length(nfW.dy)) * 1.5, nfW.fp * 0.3);
    let near = 1.0 - smoothstep(0.006, 0.03, fp); let mid = 1.0 - smoothstep(0.02, 0.08, fp);
    let nA = tnoise4(p * 0.7 + 0.13) - 0.5; let nB = tnoise4(p * 2.9 + 0.57) - 0.5;
    let sun = F.sunDir.xyz;
    if (gVary.x < -3.5 && si.n.y > 0.3 && dot(nfF.T, nfF.T) > 0.5) {
      var o: SrfNaveFloorF;
      o.id = floor(-gVary.x - 4.0); let age = saturate((-gVary.x - 4.1 - o.id) / 0.8);
      o.h = srfNaveFloorHash(o.id, 1u); o.h2 = srfNaveFloorHash(o.id, 2u); o.h3 = srfNaveFloorHash(o.id, 3u);
      let h4 = srfNaveFloorHash(o.id, 4u);
      o.sz = max(nfD.xz + nfD.yw, vec2f(0.05)); o.cut = nfCut;
      let hasCut = max(max(nfCut.x, nfCut.y), max(nfCut.z, nfCut.w));
      let small = min(o.sz.x, o.sz.y);
      let k1R = min(kR, 1.0);
      o.R = srfNaveFloorRot(floor(o.h.x * 4.0) * 1.5708 + (o.h.y - 0.5) * 0.5);
      o.off = o.h2.xy * 7.0; o.sc = ${f(STONE)} * (0.8 + 0.5 * o.h.z);
      o.wg = step(999.5, o.id); let wg = o.wg;
      var rough0 = saturate(smoothstep(0.3, 1.0, o.h2.z) * 0.9 + (age - 0.4) * 0.4 + 0.25 * wg);
      let wear = saturate(A.x * (0.8 + 0.4 * o.h3.y) + nA.x * 0.4);
      o.wear = wear;
      o.dishC = (o.h3.xy - 0.5) * 0.3;

      o.lod = log2(max(fp / o.sc * 1024.0, 1.0));
      let quiet = 1.0 - wear;
      let guard = smoothstep(0.12, 0.35, ${land});
      o.tR = srfNaveFloorRot(select(0.0, 1.5708, o.sz.x > o.sz.y) + (o.h.z - 0.5) * 0.25 + select(0.0, 0.7, h4.z > 0.8));
      o.tool = select(0.0, 1.0, h4.x < 0.5) * k1R * mid * (0.3 + 0.7 * guard);
      o.tlod = log2(max(fp / ${f(TOOL)} * 1024.0, 1.0));
      o.treach = small * (0.25 + 0.35 * h4.y) * (1.2 - 0.6 * wear);
      o.spall = vec4f(o.sz * (0.2 + 0.6 * h4.yz), 0.04 + 0.06 * o.h.x, select(0.0, 1.0, h4.x > 0.75 && small > 0.3) * k1R * step(0.5, guard));
      o.arris = (0.006 + 0.016 * saturate(age * 0.6 + wear * 0.5 + (o.h3.x - 0.5) * 0.6)) * min(kR, 1.5) + 0.002;
      // joints open and close along their length; both neighbours read the same world field
      let jn = tnoise4(p * 1.1 + 0.77);
      let open = smoothstep(0.35, 0.7, jn.x + (B.x - 0.3) * 0.3);
      o.gap = (0.008 * open * open + 0.0015 * o.h.y - 0.002) * min(kR, 1.3);
      o.dmg = (0.1 + 0.4 * o.h3.z * (0.5 + age)) * min(kR, 1.5) * (0.3 + 0.7 * guard);
      o.joint = (0.003 + 0.006 * open) * min(kR, 1.3);
      o.crack = select(0.0, 1.0, fract(o.h.z * 7.7 + o.h3.x) > 0.8 && hasCut < 0.5 && small > 0.3 && kR > 0.0 && guard > 0.5);
      o.ck = vec3f(0.3 + 0.4 * o.h3.x, 0.25 + 0.5 * o.h3.y, select(2.0, 0.5 + 0.4 * o.h.y, o.h3.z > 0.6) * select(1.0, -1.0, o.h.x > 0.5));
      if (o.h2.z > 0.6) { o.ck = vec3f((0.12 + (o.h3.x - 0.5) * 0.1 / o.sz.x), 0.52, o.ck.z); }
      ${nearFlags()}
      o.amp = (0.0025 + 0.006 * rough0) * kR * mix(0.4, 1.0, mid);
      srfNaveFloorF0 = o;

      let pool = s.model.y; let dry = 1.0 - pool;
      let Tl = vec2f(nfF.T.x, nfF.T.z); let Bl = vec2f(nfF.B.x, nfF.B.z);
      let toL = mat2x2f(Tl.x, Bl.x, Tl.y, Bl.y);
      let toW = transpose(toL);

      var l = nfL;
      let dish = srfNaveFloorDish(l);
      let w = saturate(wear * (0.5 + 0.8 * dish));
      let tk = srfNaveFloorTool(l);
      let e0 = min(l, o.sz - l); let C0 = srfNaveFloorCrack(l);
      let rimmed = min(e0.x, e0.y) < 0.1 || C0.x < 0.05;
      let pk = near * dry * step(0.01, kR);
      if (pk > 0.01) {
        let v = toL * si.v.xz; let ray = -v / max(si.v.y, 0.22) * pk;
        let span = 0.012; let st = span / 4.0;
        var z = 0.0; var h = -srfNaveFloorH(l, w, tk, rimmed); var prev = h;
        for (var i = 0; i < 4; i++) { if (z >= h) { break; } prev = h - z; z += st; h = -srfNaveFloorH(l + ray * z, w, tk, rimmed); }
        let after = z - h; let t = select(z - st * after / max(after + prev, 1e-5), 0.0, z <= 0.0);
        l = nfL + ray * (t - span * 0.15);
      }
      let E = srfNaveFloorEdge(l);
      let C = srfNaveFloorCrack(l);
      let spall = srfNaveFloorSpall(l);
      let tq = srfNaveFloorTex(l); let tdx = o.R * nfF.dx / o.sc; let tdy = o.R * nfF.dy / o.sc;
      let H = srfNaveFloorTap(tq, ${T.stone}, tdx, tdy); let M = srfNaveFloorTap(tq, ${T.stone + 1}, tdx, tdy);
      let R2 = srfNaveFloorRot(o.h3.y * 6.283); let sc2 = o.sc * 1.7; let tq2 = R2 * l / sc2 + o.h.yx * 3.0;
      let M2 = srfNaveFloorTap(tq2, ${T.stone + 1}, R2 * nfF.dx / sc2, R2 * nfF.dy / sc2);
      let gs = ${f(GRAIN)} * (0.8 + 0.5 * o.h2.x); let gq = o.R * l / gs + o.h3.xy * 5.0; let gdx = o.R * nfF.dx / gs; let gdy = o.R * nfF.dy / gs;
      let Gr = srfNaveFloorTap(gq, ${T.grain}, gdx, gdy); let Gm = srfNaveFloorTap(gq, ${T.grain + 1}, gdx, gdy);
      var TH = vec4f(0.5, 0.5, 0.5, 0.62); var TM = vec4f(0.5, 0.0, 0.0, 0.0);
      if (tk > 0.01) { let q = srfNaveFloorTTex(l); let dx = o.tR * nfF.dx / ${f(TOOL)}; let dy = o.tR * nfF.dy / ${f(TOOL)};
        TH = srfNaveFloorTap(q, ${T.tool}, dx, dy); TM = srfNaveFloorTap(q, ${T.tool + 1}, dx, dy); }

      let top = mix(1.0, 0.55, w);
      let planed = smoothstep(top - 0.1, top + 0.1, H.z) * w * k1R;
      let keep = (1.0 - 0.5 * planed) * (1.0 - mix(0.5, 0.3, wg) * w);
      let cav = saturate((0.58 - H.w) * 5.0) * (0.3 + 0.7 * rough0) * (1.0 - mix(0.6, 0.35, wg) * w) * k1R;
      let low = saturate((0.45 - H.z) * 4.0) * (0.3 + 0.7 * rough0) * (1.0 - 0.6 * w);
      let cutD = TM.g * tk;

      let sl = (H.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.stone)}) / o.sc * o.amp * keep;
      let gamp = 0.0008 * kD * (0.5 + rough0) * (1.0 - 0.6 * w);
      let sg = (Gr.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.grain)}) / gs * gamp;
      let stl = (TH.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.tool)}) / ${f(TOOL)} * 0.006 * tk;
      var g = transpose(o.R) * (sl + sg) + transpose(o.tR) * stl;
      let u = l / o.sz - 0.5;
      let tilt = (o.h2.xy - 0.5) * 0.06;
      let dq = (u - o.dishC) * 2.0;
      let dd = (0.006 + 0.014 * wear) * (0.6 + 0.8 * o.h.x);
      let form = (tilt + dd * dish * 3.6 * dq * 2.0 / o.sz) * kR;
      g += form;
      var gs2 = vec2f(0.0);
      if (o.spall.w > 0.0 && distance(l, o.spall.xy) < o.spall.z * 1.8) { let e = max(0.003, fp); let s0 = spall; gs2 = clamp(vec2f(srfNaveFloorSpall(l + vec2f(e, 0.0)) - s0, srfNaveFloorSpall(l + vec2f(0.0, e)) - s0) / e * mix(0.003, 0.007, wg), vec2f(-0.7), vec2f(0.7)); g -= gs2; }
      let h0r = srfNaveFloorRim(E.x, C);
      if (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03) {
        let e = max(0.002, fp);
        let lx = l + vec2f(e, 0.0); let ly = l + vec2f(0.0, e);
        let hx = srfNaveFloorRim(srfNaveFloorEdge(lx).x, srfNaveFloorCrack(lx)); let hy = srfNaveFloorRim(srfNaveFloorEdge(ly).x, srfNaveFloorCrack(ly));
        let ge = clamp(vec2f(hx - h0r, hy - h0r) / e, vec2f(-0.7), vec2f(0.7));
        g += ge * k1R;
      }
      g += vec2f(C.y, -C.y) * 0.02 * kR;

      var sh = 0.0;
      if (kR > 0.0 && mid > 0.0 && dry > 0.05) {
        let ld = toL * sun.xz; let h0 = srfNaveFloorFace(l, w, tk) + h0r; let run = ld / max(sun.y, 0.2);
        let rimS = min(e0.x, e0.y) < 0.06 || C.x < 0.03;
        for (var i = 1; i <= 4; i++) { let r = f32(i * i) / 16.0 * 0.01; let hs = srfNaveFloorH(l + run * r, w, tk, rimS); sh = max(sh, saturate((hs - h0 - r) / (0.0008 + r * 0.35))); }
        sh *= 0.75 * mid * min(kR, 1.2);
      }

      var c = s.albedo;
      let damp = select(saturate(s.model.x * 2.0), srfNaveFloorW.x, srfNaveFloorWet() > 0.0);
      let lc = luma(c); c = mix(c, lc * vec3f(1.1, 0.99, 0.82), mix(0.4, 0.12, wg));
      c *= (0.9 + 0.2 * fract(h4.y * 3.7 + o.h.x)) * mix(mix(vec3f(1.0), vec3f(0.96, 1.0, 1.05), wg), vec3f(1.05, 1.0, 0.93), h4.z * min(kD, 1.0)) ;
      let calm = 1.0 - mix(0.45, 0.25, wg) * w;
      let kd = kD * (1.0 - 0.5 * pool) * (1.0 - mix(0.3, 0.1, wg) * damp);
      c *= 1.0 + ((M.r - 0.5) * 1.2 + (M2.r - 0.5) * mix(0.8, 1.2, wg)) * kd * (0.7 + 0.6 * rough0) * calm;
      c *= 1.0 + (Gm.r - 0.5) * mix(1.0, 0.6, wg) * kd * (0.6 + 0.6 * rough0) * calm;
      c *= 1.0 - mix(0.2, 0.12, wg) * Gm.g * kd * calm;
      let iron = smoothstep(0.5, 0.85, M.g * 0.5 + M2.g * 0.5 + (o.h.z - 0.5) * 0.3);
      c *= mix(vec3f(1.0), vec3f(1.1, 0.99, 0.84), iron * mix(0.8, 0.5, wg) * min(kd, 1.0));
      c *= 1.0 - (0.2 * cav + 0.1 * low) * dry;
      c *= 1.0 - 0.28 * cutD * dry + (TM.r - 0.5) * 0.5 * tk;
      var lip = 0.0;
      if (wg < 0.5) { c *= mix(vec3f(1.0), vec3f(1.1, 1.06, 1.0), spall * 0.8); c *= 1.0 - 0.18 * spall * (1.0 - smoothstep(0.4, 0.8, spall)); }
      else if (o.spall.w > 0.0) {
        let inSp = smoothstep(0.1, 0.45, spall);
        let fresh = 0.7 + 0.3 * smoothstep(0.3, 0.7, vnoise(l * 14.0 + o.off));
        c *= mix(vec3f(1.0), vec3f(1.14, 1.12, 1.08), inSp * fresh) * (1.0 + 0.06 * smoothstep(0.7, 0.95, spall));
        c *= 1.0 + ((M.r - 0.5) * 1.4 + (Gm.r - 0.5) * 0.8 - cav * 0.2) * inSp;
        lip = clamp(-dot(toW * gs2, normalize(sun.xz + 1e-4)) * 1.6, -1.0, 1.0);
        c *= 1.0 + lip * 0.3 - 0.12 * inSp * (1.0 - smoothstep(0.35, 0.6, spall)) * 0.6;
      }
      c *= 1.0 + 0.06 * planed;
      let scr = saturate(M.b * 1.2 + Gm.b) * smoothstep(0.15, 0.6, wear + 0.2 * o.h.x) * kd;
      c = mix(c, c * 1.3 + 0.008, scr * 0.5);
      var r = mix(0.86, 0.68, w) + (o.h.y - 0.5) * 0.08 + cav * 0.1 + cutD * 0.1;
      r = mix(r, 0.66, damp);
      r = mix(r, mix(max(s.roughness, 0.5), 0.8, damp) + cav * 0.1 + cutD * 0.1, wg * 0.85);

      let kz = kZ;
      let walk = smoothstep(0.2, 0.8, w + nB.x * 0.2);
      c *= mix(1.0, 1.16, saturate(walk * kz) * (1.0 - 0.5 * pool));
      c *= 1.0 + 0.05 * dish * wear * min(kz, 1.0);
      let marg = (1.0 - smoothstep(0.04, 0.34, B.z + nA.y * 0.25 + nB.x * 0.1)) * (1.0 - 0.6 * walk);
      let idle = smoothstep(0.35, 0.0, wear) * 0.5;
      c *= mix(vec3f(1.0), mix(vec3f(0.74, 0.73, 0.6), vec3f(0.8, 0.79, 0.72), wg), saturate(max(marg, idle * 0.5) * kz));
      c *= mix(vec3f(1.0), vec3f(0.88, 0.84, 0.78), saturate(B.w * kz) * 0.7);

      let cq = p / ${f(COVER)}; let cdx = nfW.dx / ${f(COVER)}; let cdy = nfW.dy / ${f(COVER)};
      let Cv = srfNaveFloorTap(cq, ${T.cover}, cdx, cdy); let Cm = srfNaveFloorTap(cq, ${T.cover + 1}, cdx, cdy);
      let Cm2 = srfNaveFloorTap(cq.yx * 0.61 + 0.3, ${T.cover + 1}, cdx.yx * 0.61, cdy.yx * 0.61);

      let lich = (1.0 - smoothstep(0.0, 0.02 + fp * 4.0, Cm.b - (0.03 + 0.1 * B.x) * step(0.6, h4.z))) * smoothstep(0.03, 0.1, E.x) * dry * (1.0 - damp * 0.7) * (1.0 - walk);
      c = mix(c, mix(c, vec3f(luma(c)), 0.5) * 1.35 + vec3f(0.01, 0.012, 0.005), saturate(lich * kG) * 0.5);

      let rim = 1.0 - smoothstep(0.0, o.arris * 1.3, E.x);
      c *= 1.0 + rim * (0.1 * wear + 0.25 * E.y) * k1R * dry;
      var scar = 0.0;
      if (o.bite.z > 0.0 && E.z < 0.14) {
        let sd = i32(o.bite.x + 0.5); let alongX = sd >= 2;
        let t = select(l.y, l.x, alongX); let len = select(o.sz.y, o.sz.x, alongX);
        let e = select(select(l.x, o.sz.x - l.x, sd == 1), select(l.y, o.sz.y - l.y, sd == 3), alongX);
        let q = abs(t - o.bite.y * len) / (o.bite.w * 1.15);
        let reachS = o.bite.z * 1.8 * pow(max(1.0 - q, 0.0), 0.7) * (0.7 + 0.6 * vnoise(vec2f(t * 35.0, o.id + 3.0)));
        scar = (1.0 - smoothstep(reachS - 0.004 - fp, reachS, e)) * step(0.002, reachS) * k1R * dry;
        let into = select(vec2f(select(1.0, -1.0, sd == 1), 0.0), vec2f(0.0, select(1.0, -1.0, sd == 3)), alongX);
        g += into * 0.4 * scar;
        c *= mix(vec3f(1.0), vec3f(1.3, 1.26, 1.2) * (0.8 + 0.35 * saturate(e / max(reachS, 1e-3)) + (Gm.r - 0.5) * 0.8), scar);
        c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.006 + fp, abs(e - reachS))) * step(0.004, reachS) * k1R * dry;
      }

      let along = 1.0 - smoothstep(0.0, 0.02 + 0.07 * A.y, E.x);
      let sv = A.y * 1.0 + along * 0.3 * (0.2 + A.y + quiet * 0.3) + low * 0.12 + cav * 0.1 - walk * 0.3;
      let crumb = Cm.g * 0.7 + Cm2.g * 0.3;
      let soil = smoothstep(0.72, 0.92 + fp * 6.0, sv + (crumb - 0.35) * 0.6 + nB.y * 0.3) * saturate(kz) * (1.0 - 0.6 * pool);
      let dust = saturate(sv * 0.8) * saturate(kz) * (1.0 - soil);
      c *= mix(vec3f(1.0), vec3f(0.84, 0.8, 0.73), dust * 0.7);
      let sc = vec3f(0.07, 0.056, 0.04) * (0.6 + 0.9 * crumb) * mix(1.0, 0.7, damp);
      c = mix(c, sc, soil * 0.9); r = mix(r, 0.92, soil);

      let jw = max(fp * 0.5, 0.0006);
      let joint = (1.0 - smoothstep(-jw, jw, E.x)) * k1R;
      let fillK = saturate(jn.y * 2.0 - 0.5 + walk * 0.3);
      let jc = mix(vec3f(0.05, 0.041, 0.031), vec3f(0.13, 0.112, 0.088), fillK) * (0.65 + 0.8 * crumb) * mix(1.0, 0.65, damp);
      c = mix(c, jc * (1.0 - 0.3 * scar), joint * max(mix(0.9, 0.6, fillK), scar * 0.9));
      let cw = (0.0012 + 0.0018 * o.h.y) * mix(1.0, 0.5 + 0.8 * vnoise(l * 14.0 + o.off), wg);
      let crack = (1.0 - smoothstep(cw * 0.5, cw + jw, C.x)) * saturate(cw * 2.5 / (jw + cw)) * o.crack;
      c *= 1.0 - mix(0.6, 0.55, wg) * crack; c *= 1.0 - 0.08 * (1.0 - smoothstep(0.0, 0.025, C.x)) * o.crack;
      c *= 1.0 + wg * (0.03 * C.y + 0.15 * max(C.y, 0.0) * (1.0 - smoothstep(cw, cw + 0.008, C.x)) * (1.0 - crack));

      let run = smoothstep(0.3, 0.6, jn.z + (B.x - 0.4) * 0.5);
      let gv = saturate(B.x * kG) * (0.35 + 0.9 * run);
      let e2 = min(l, o.sz - l); let corner = exp(-max(e2.x, e2.y) / 0.1);
      let reach = (0.006 + 0.07 * gv * gv + 0.06 * corner * gv) * (0.7 + nB.z * 1.2 + 0.3);
      let isCut = select(select(nfCut.x, nfCut.y, l.x > o.sz.x * 0.5), select(nfCut.z, nfCut.w, l.y > o.sz.y * 0.5), e2.y < e2.x);
      let mv = (1.0 - max(E.x, 0.0) / max(reach, 0.003)) + (Cv.z - 0.5) * 1.5 + (Cm2.r - 0.5) * 1.2;
      let moss = smoothstep(0.1, 0.35 + fp * 8.0, mv) * smoothstep(0.1, 0.3, gv) * (1.0 - 0.8 * isCut) * (1.0 - 0.7 * pool) * (0.3 + 0.7 * guard) * step(0.01, kG);
      let mc = mix(vec3f(0.025, 0.036, 0.011), vec3f(0.085, 0.11, 0.03), saturate(Cm.r + (Cv.z - 0.5) * 0.8 + nA.z * 0.6));
      c *= mix(vec3f(1.0), vec3f(0.8, 0.88, 0.7), (1.0 - smoothstep(0.0, reach * 2.5, E.x)) * gv * (1.0 - isCut) * dry);
      c = mix(c, mc * mix(1.0, 0.85, damp), moss);
      r = mix(r, 0.9, max(moss, joint));

      var gw = toW * g;
      let mg = (Cv.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.cover)}) / ${f(COVER)} * 0.006;
      gw = mix(gw, mg, max(moss, joint * 0.7));
      gw *= 1.0 - 0.85 * pool;
      let base = mix(si.n.xz * 0.7, s.n.xz * (1.0 - max(moss, joint)), wg);
      let n = norm_safe(vec3f(-gw.x + base.x, 1.0, -gw.y + base.y));

      let V = saturate(1.0 - 0.3 * cav - 0.3 * cutD - 0.35 * joint * (1.0 - 0.6 * fillK) - 0.4 * crack - 0.06 * rim * (1.0 - joint));
      let rho = luma(c);
      var ind = (V / (1.0 - rho + rho * V) - 1.0) + (Cv.z - 0.45) * 0.7 * moss;
      let fw2 = toW * form; ind += clamp(dot(fw2, normalize(sun.xz + 1e-4)) * 0.0, -0.2, 0.2) * dry;
      let shade = saturate(B.y) * step(-0.5, srfNaveFloorD(5));
      ind -= 0.4 * shade;
      ind += lip * 0.3;
      let fore = (1.0 - smoothstep(-19.0, -18.75, p.y)) * srfNaveFloorWet();
      c *= mix(vec3f(1.0), vec3f(0.78, 0.77, 0.76), damp * fore);
      c *= (1.0 + srfNaveFloorD(6) * 0.1) * mix(0.95, 1.0, wg);

      s.albedo = mix(s.albedo, max(c, vec3f(0.0)), K1);
      s.n = norm_safe(mix(s.n, n, K1 * smoothstep(0.3, 0.8, si.n.y)));
      s.roughness = mix(s.roughness, mix(clamp(r, 0.4, 1.0), 0.3, pool), K1);
      s.ao = mix(s.ao, mix(s.ao, 1.0, 0.5 * (1.0 - wg)) * (1.0 - 0.3 * shade), K1);
      let cover = max(max(moss, soil), joint);
      s.model.x *= 1.0 - K1 * max(max(cover, mix(0.85, 0.5, wg)), fore);
      s.specular = mix(s.specular, s.specular * mix(0.6, 0.9, wg), K1 * dry);
      let sp = (-0.6 * cover + 0.1 * planed - 0.3 * cav) * dry;
      let a0 = select(vec3f(0.0), s.aux.xyz, s.aux.w == 2.0);
      let kept = a0 * wg * (1.0 - cover);
      s.aux = vec4f(mix(a0, vec3f(max(max(sh * (1.0 - moss * 0.5), 0.35 * shade), kept.x) * dry, ind * (1.0 - 0.6 * pool) + kept.y, sp + kept.z), K1), 2.0);
    } else if (p.y >= ${f(CLAY_Z)} && si.wp.y < 0.05 && B.z > 0.0) {
      let jn = tnoise4(p * 1.1 + 0.77);
      let cq = p / ${f(COVER)}; let Cm = srfNaveFloorTap(cq, ${T.cover + 1}, nfW.dx / ${f(COVER)}, nfW.dy / ${f(COVER)});
      let fillK = saturate(jn.y * 2.0 - 0.4 + A.x * 0.4);
      let run = smoothstep(0.3, 0.6, jn.z + (B.x - 0.4) * 0.5);
      let gv = saturate(B.x * kG) * (0.35 + 0.9 * run);
      var c = mix(vec3f(0.075, 0.063, 0.048), vec3f(0.15, 0.13, 0.102), fillK) * (0.65 + 0.8 * Cm.g) * mix(1.0, 0.65, A.z);
      let inner = smoothstep(0.06, 0.15, B.z);
      c = mix(c, mix(vec3f(0.025, 0.036, 0.011), vec3f(0.07, 0.09, 0.026), Cm.r), smoothstep(0.1, 0.3, gv) * step(0.01, kG) * inner);
      let kk = K1 * min(kR, 1.0) * select(1.0, 0.5 * saturate(smoothstep(0.35, 0.7, jn.x) + gv), gVary.x < -3.5) * inner;
      s.albedo = mix(s.albedo, c, kk); s.roughness = mix(s.roughness, 0.9, kk); s.ao = mix(s.ao, max(s.ao, 0.8), kk);
    } else if (p.y < ${f(CLAY_Z)} && si.wp.y < 0.05 && si.n.y > 0.5) {
      ${clayBody(T)}
    }
  }`;

function clayBody(T) {
  return T.clay
    ? /* wgsl */ `
      let P = srfFloorClay(p); let hr = hash33(vec3f(P.id, 77.0)); let hr2 = hash33(vec3f(P.id.yx, 13.0));
      let pool = s.model.y; let dry = 1.0 - pool;

      let gx = vec2f(0.70710678, 0.70710678); let gy = vec2f(-0.70710678, 0.70710678);
      let ax = select(gx, gy, P.dir > 0.5); let ay = select(gy, gx, P.dir > 0.5);
      let toL = mat2x2f(ax.x, ay.x, ax.y, ay.y);
      let sc = 0.55 + 0.3 * hr.z; let flip = vec2f(sign(hr.x - 0.5), 1.0);
      let q = P.l * flip / sc + hr.xy * 9.0; let dx = (toL * nfW.dx) * flip / sc; let dy = (toL * nfW.dy) * flip / sc;
      let H = srfNaveFloorTap(q, ${T.stone}, dx, dy); let M = srfNaveFloorTap(q, ${T.stone + 1}, dx, dy);
      let gs = 0.22; let gq = P.l / gs + hr2.xy * 5.0;
      let Gr = srfNaveFloorTap(gq, ${T.grain}, (toL * nfW.dx) / gs, (toL * nfW.dy) / gs); let Gm = srfNaveFloorTap(gq, ${T.grain + 1}, (toL * nfW.dx) / gs, (toL * nfW.dy) / gs);
      let e = min(P.e.x, P.e.y);
      let wear = A.x; let coarse = 0.4 + hr2.z;
      let cav = saturate((0.58 - H.w) * 5.0); let low = saturate((0.5 - H.z) * 3.5);
      var c = s.albedo;
      let kd = kD * (1.0 - 0.6 * pool);

      let h5 = hash33(vec3f(P.id, 131.0)); let kb = min(kD, 1.2);
      c = mix(c, vec3f(luma(c)) * vec3f(1.05, 1.0, 0.95), smoothstep(0.55, 1.0, h5.x) * 0.55 * kb);
      c *= 1.0 + (h5.y - 0.5) * 0.4 * kb;

      let bloom = smoothstep(0.55, 0.8, M.g + (Gm.r - 0.5)) * step(0.8, h5.z) * dry * min(kD, 1.0);
      c = mix(c, vec3f(luma(c)) * 1.5 + 0.02, bloom * 0.5);

      let cn = length(P.e); let bite = (0.012 + 0.025 * fract(h5.x * 7.0)) * step(0.72, fract(h5.y * 5.0 + step(0.115, P.l.x) * 0.37));
      let chipped = (1.0 - smoothstep(bite * 0.8, bite + fp, cn + (H.z - 0.5) * 0.04)) * step(0.001, bite) * min(kR, 1.0);
      c *= 1.0 + (M.r - 0.5) * 1.8 * kd * coarse + (Gm.r - 0.5) * 1.4 * kd;
      c = mix(c, c * 0.55, chipped * 0.8);
      c *= 1.0 - 0.3 * Gm.g * kd;

      let fl = smoothstep(0.3, 0.9, P.l.x / 0.23 * (hr.y - 0.5) * 2.0 + 0.5 + (M.g - 0.5));
      c *= mix(vec3f(1.0), vec3f(0.78, 0.76, 0.8), fl * step(0.5, hr2.x) * 0.8 * min(kd, 1.0));
      c *= 1.0 - 0.25 * cav * min(kR, 1.0) * dry;
      c = mix(c, c * 1.3 + 0.008, saturate(M.b + Gm.b) * wear * 0.5 * min(kd, 1.0));

      let walk = smoothstep(0.3, 0.9, wear + (hr.x - 0.5) * 0.4 + nA.x * 0.5);
      c = mix(c, mix(c, vec3f(luma(c)), 0.2) * 1.2, saturate(walk * kZ) * 0.8 * (1.0 - 0.5 * pool));
      let cq = p / ${f(COVER)}; let Cm = srfNaveFloorTap(cq, ${T.cover + 1}, nfW.dx / ${f(COVER)}, nfW.dy / ${f(COVER)});
      let Cv = srfNaveFloorTap(cq, ${T.cover}, nfW.dx / ${f(COVER)}, nfW.dy / ${f(COVER)});
      let inJ = 1.0 - smoothstep(0.0, 0.03, e);
      let corner = exp(-max(P.e.x, P.e.y) / 0.04);
      let sv = A.y + inJ * 0.3 + low * 0.2 + (hr2.y - 0.5) * 0.2;
      c *= mix(vec3f(1.0), vec3f(0.72, 0.7, 0.62), saturate(A.y * 1.2 * kZ) * 0.8);
      let soil = smoothstep(0.7, 0.85 + fp * 5.0, sv + (Cm.g - 0.35) * 0.7 + nB.y * 0.4) * saturate(kZ) * (1.0 - 0.6 * pool);
      c = mix(c, vec3f(0.06, 0.048, 0.036) * (0.6 + 0.9 * Cm.g), soil * 0.85);
      let gv = saturate(B.x * 1.3 * kG);
      let reach = 0.004 + 0.06 * gv * gv * (0.5 + hr.z) + 0.03 * corner * gv;
      let mv = 1.0 - e / reach + (Cv.z - 0.5) * 1.4 + nB.z * 0.8;
      let moss = smoothstep(0.1, 0.4 + fp * 10.0, mv) * smoothstep(0.15, 0.4, gv) * (1.0 - 0.7 * pool) * step(0.01, kG);
      c = mix(c, mix(vec3f(0.024, 0.034, 0.011), vec3f(0.075, 0.1, 0.028), saturate(Cm.r + (Cv.z - 0.5))), moss * 0.9);

      let amp = 0.005 * coarse * kR * (1.0 - 0.6 * wear) * (1.0 - pool);
      let sl = ((H.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.stone)}) / sc * amp) * flip + (Gr.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.grain)}) / gs * 0.0012 * kD * dry;
      let gw = transpose(toL) * sl;
      var sh = 0.0;
      if (kR > 0.0 && mid > 0.0) { let run = ((toL * sun.xz) * flip / sc) / max(sun.y, 0.2); let lod = log2(max(fp / sc * 1024.0, 1.0));
        for (var i = 1; i <= 4; i++) { let r = f32(i) / 4.0 * 0.5; let hs = srfLod(q + run * r * amp * 1.5, ${T.stone}, lod).z; sh = max(sh, saturate((hs - H.z - r) * 5.0)); } }
      let shade = saturate(B.y) * step(-0.5, srfNaveFloorD(5));
      c *= 1.0 + srfNaveFloorD(6) * 0.1;
      s.albedo = mix(s.albedo, max(c, vec3f(0.0)), K1);
      s.n = norm_safe(s.n - vec3f(gw.x, 0.0, gw.y) * K1);
      s.roughness = mix(s.roughness, 0.92, max(soil, moss) * K1);
      s.model.x *= 1.0 - K1 * max(max(soil, moss), 0.3);
      srfAdd(&s, max(sh * 0.6 * dry * min(kR, 1.0), 0.35 * shade) * K1, (-0.2 * cav * min(kR, 1.0) - 0.4 * shade) * K1, -0.5 * max(soil, moss) * K1);
`
    : '';
}

function sub(s, a, b, must = true) {
  if (!s.includes(a)) {
    if (must) throw new Error('nave floor: anchor missing: ' + a);
    return s;
  }
  return s.replace(a, () => b);
}

export function pave(src, T) {
  let s = src;
  const call = s.includes('let W4 = srfClayAFloor(wp, si.extra, fclay, ffar, fpx);')
    ? 'srfClayAFloor(wp, si.extra, fclay, ffar, fpx)'
    : 'fwFloor(wp, si.extra, fclay, ffar)';
  s = sub(s, `let W4 = ${call};`, `let W4 = srfNaveFloorWater(wp, ${call}, fclay, fpx);`);
  s = sub(
    s,
    'let ang = rnd * 6.283;',
    `let nfQ = select(0.0, 0.7 * saturate(srfNaveFloorK()) * saturate(1.0 + srfNaveFloorD(1)), gVary.x < -3.5 && gVary.x > -1003.5 && fpx > 0.0); let ang = rnd * 6.283;`,
  );
  s = sub(
    s,
    'alb *= 1.0 + st1 * 0.7 + st2 * 0.35;',
    'alb *= 1.0 + (st1 * 0.7 + st2 * 0.35) * (1.0 - 0.5 * nfQ);',
    false,
  );
  s = sub(
    s,
    'alb *= (0.82 + 0.36 * rnd) * (0.85 + 0.3 * A.r) * Q.col;',
    'alb *= (0.82 + 0.36 * rnd) * (0.85 + 0.3 * A.r) * mix(Q.col, vec3f(1.0), 0.85 * nfQ);',
    false,
  );
  s = sub(s, 'alb *= 0.78 + 0.36 * Q.c;', 'alb *= mix(0.78 + 0.36 * Q.c, 1.0, 0.85 * nfQ);', false);
  s = sub(
    s,
    'alb = mix(alb * vec3f(0.8, 0.78, 0.74), alb * 1.08, polish);',
    'alb = mix(alb * vec3f(0.8, 0.78, 0.74), alb * 1.08, mix(polish, 0.6, 0.8 * nfQ));',
    false,
  );
  s = sub(
    s,
    'ao = 0.75 + 0.25 * smoothstep(0.3, 0.62, Q.c);',
    'ao = mix(0.75 + 0.25 * smoothstep(0.3, 0.62, Q.c), 0.95, nfQ);',
    false,
  );
  s = sub(
    s,
    'alb = mix(alb, caW, max(fdamp * LB.y - wet * 0.8, 0.0));',
    'caW = mix(caW, mix(alb * vec3f(0.62, 0.58, 0.52), caW * 1.25, 0.4), srfNaveFloorWet() * (1.0 - fclay) * step(1e-9, fpx)); alb = mix(alb, caW, max(fdamp * LB.y - wet * 0.8, 0.0));',
    false,
  );
  const nfR = '(saturate(srfNaveFloorK()) * saturate(1.0 + srfNaveFloorD(0)))';
  s = sub(
    s,
    '* (1.0 - mix(0.37, 0.45, isCut) * joint * (1.0 - 0.3 * pool))',
    `* (1.0 - mix(0.37, 0.45, isCut) * joint * (1.0 - 0.3 * pool) * (1.0 - 0.8 * ${nfR}))`,
    false,
  );
  s = sub(
    s,
    's.albedo *= mix(vec3f(1.04), vec3f(0.74, 0.72, 0.66), saturate(dirt));',
    `s.albedo *= mix(vec3f(1.04), vec3f(0.74, 0.72, 0.66), saturate(dirt) * (1.0 - 0.6 * ${nfR} * (1.0 - clay)));`,
    false,
  );
  s = sub(s, 'mix(0.45, 0.65, fclay) * fpool', 'mix(mix(0.45, 0.25, srfNaveFloorWet()), 0.65, fclay) * fpool', false);
  return s + help(T);
}

export const film = (T) => /* wgsl */ `
fn srfNaveFloorFilm(si: SurfaceIn) -> vec4f {
  let toE = F.camPos.xyz - si.wp; let vz = -dot(toE, F.camFwd.xyz); let sd = sDepth(si.fragCoord * F.viewport.zw);
  let gap = (sd - vz) * (toE.y / max(vz, 0.01));
  if (gap > 0.08 || gap < -0.03) { return vec4f(0.0); }
  let wp = F.camPos.xyz - toE * (sd / max(vz, 0.01)); let p = wp.xz;
  let A = srfNaveFloorA(p); if (A.w < -8.0) { return vec4f(0.0); }
  let fp = srfNaveFloorPx(wp); let d = srfNaveFloorDepth(p, A.w, fp);
  let e = 0.25 + fp * 40.0;
  let pool = smoothstep(-e, e, d); let deep = smoothstep(0.0, 3.5, d);
  let g = tnoise4(p * 3.3 + 0.2) - 0.5;
  let film = smoothstep(-2.5, -0.3, d) * (1.0 - pool) * 0.25 * smoothstep(-0.1, 0.15, g.x);
  let B = srfNaveFloorB(p);
  let brk = mix(0.7, 1.0, smoothstep(-0.25, 0.15, g.y + deep * 0.2));
  let wet = max(pool * mix(0.6, 1.0, deep) * brk, film) * (1.0 - 0.8 * saturate(B.y));
  if (wet < 0.01) { return vec4f(0.0); }
  let fl = srfFloor(p).a;
  var sl = (fract(fl * vec2f(7.13, 3.71)) - 0.5) * 0.003 + g.zw * (0.015 + 0.05 * (1.0 - deep));
  let n = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let NoV = max(dot(n, si.v), 0.03);
  let jt = hash12(si.fragCoord + F.camFwd.w * 7.3) - 0.5;
  var R = reflect(-si.v, normalize(n + vec3f(si.v.x, 0.0, si.v.z) * jt * (0.012 + 0.03 * (1.0 - deep))));
  R.y = max(R.y, 0.03); R = normalize(R);
  var refl: vec3f; var seen = 1.0;
  if (F.cacheInv.w > 0.5 && glassHouseMask(wp) > 0.5) {
    let rr = srfRefl(wp + vec3f(0.0, 0.03, 0.0), R, 0.8 + 1.2 * (1.0 - deep)); refl = rr.rgb; seen = rr.a;
  }
  else { refl = skyRadiance(R) * 0.6; }
  refl = min(refl, vec3f(16.0)); refl /= 1.0 + luma(refl) * 0.1;
  let speck = smoothstep(0.75, 0.95, srfLod(p / 0.7, ${T.cover + 1}, log2(max(fp / 0.7 * 1024.0, 1.0))).g) * 0.6;
  let Fr = mix(min(0.025 + 0.975 * pow(1.0 - NoV, 4.0), 0.8), 0.02 + 0.98 * pow(1.0 - NoV, 5.0), 0.3);
  let a = saturate(Fr * wet * (1.0 - speck) * 1.5 * mix(0.75, 1.0, seen));
  return vec4f(refl * a * 1.1, a);
}`;
