import { makePass, makeTarget, makeUniform } from './pass.js';
import { Caustics } from '../water/caustics.js';

export const CAUSTICS = {
  gain: 2.8,
  scale: 1.9,
  hold: 0.25,
  shade: 0.55,
  pool: 0.8,
  from: 15,
  to: 36,
  lod: -0.3,
  wall: -0.9,
  peak: 1.5,
  calm: 0.5,
  fine: 0.3,
  own: 0.6,
  steep: 0.5,
  brk: 0.5,
};

const NET = {
  L: 11.65,
  res: 1024,
  cells: 384,
  blur: 0.014,
  halo: [0.07, 0.25],
  line: 0.9,
  core: 0.8,
  trough: 0.6,
  brk: 0.65,
  patch: 0.55,
  group: 0.6,
  warp: 0.018,
  spread: 0.6,
  speed: 0.5,
  layers: [
    { z: 10, lo: 0.32, hi: 2.4, focus: 1.15 },
    { z: 14, lo: 0.5, hi: 3.2, focus: 1.1 },
  ],
};

const U = `
struct XU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f }; //
@group(2) @binding(0) var<uniform> xu: XU;
@group(2) @binding(1) var xd: texture_depth_2d;
fn xZat(px: vec2i) -> f32 { return xZ(textureLoad(xd, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0)); }
`;

const MASK = (gi) =>
  U +
  `
@group(2) @binding(2) var xh: texture_2d<f32>;
fn xPos(px: vec2i) -> vec3f { return xView((vec2f(px) + 0.5) * frame.resolution.zw, xZat(px)); }
fn xReef(px: vec2i) -> f32 { let a = textureLoad(xh, clamp(px, vec2i(0), vec2i(frame.resolution.xy) - 1), 0).a; return select(0.0, 1.0, a > 0.9 && a < 2.7); }
fn xSun(wp: vec3f, dist: f32) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  var c = select(0, 1, dist > frame.shadowParams.x * 0.9);
  var lp = frame.shadowMat[c] * vec4f(wp, 1.0);
  if (c == 0 && any(abs(lp.xy) > vec2f(0.98))) { c = 1; lp = frame.shadowMat[c] * vec4f(wp, 1.0); }
  if (any(abs(lp.xy) > vec2f(1.0)) || lp.z > 1.0) { return 1.0; }
  let m = frame.shadowMat[c]; let zs = length(vec3f(m[0].z, m[1].z, m[2].z));
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  let o = 3.0 / f32(textureDimensions(shadowMap).x); let z = lp.z - zs * 0.25;
  return 0.25 * (textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(o, o), c, z) + textureSampleCompareLevel(shadowMap, shadowSampler, uv - vec2f(o, o), c, z)
    + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(o, -o), c, z) + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(-o, o), c, z));
}
//
fn xOpen(wp: vec3f, N: vec3f) -> vec2f {
  ${
    gi
      ? `let g = giAt(wp + N * 0.6 + vec3f(0.0, 0.4, 0.0));
  return vec2f(g.d.w, smoothstep(0.15, 0.6, length(g.d.xyz)));`
      : 'return vec2f(1.0);'
  }
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let dims = frame.resolution.xy;
  let px = min(vec2i(i.pos.xy) * 4 + 1, vec2i(dims) - 1);
  let z = xZat(px);
  let fade = 1.0 - smoothstep(xu.b.y, xu.b.z, z);
  if (fade <= 0.0) { return vec4f(0.0, min(z, 1e3), 0.0, 0.0); }
  if (xReef(px) < 0.5) { return vec4f(0.0, z, -1.0, 0.0); }
  let P = xPos(px);
  let wp = (frame.invView * vec4f(P, 1.0)).xyz;
  //
  let R = clamp(z * 0.06, 0.3, 2.0);
  let rpx = R * frame.proj[1][1] / z * 0.5 * dims.y;
  let j = xOrder(vec2i(i.pos.xy));
  var g = vec2f(0.0); var up = 0.0;
  for (var k = 0; k < 16; k++) {
    let a = (f32(k) + j) * 2.39996; let r = rpx * (0.35 + 0.65 * f32(k) / 16.0);
    let D = xPos(px + vec2i(vec2f(cos(a), sin(a)) * r)) - P;
    let l = length(D) + 1e-4;
    let w = saturate(1.5 - l / (R * 1.5));
    //
    let dn = D / l;
    g += dn.xy * -dn.z * w; up += w;
  }
  let nv = normalize(vec3f(g / max(up, 1.0) * 4.0, 1.0));
  let N = (frame.invView * vec4f(nv, 0.0)).xyz;
  let L = frame.sunDir.xyz;
  let face = smoothstep(xu.c.y, xu.c.y + 0.8, dot(N, normalize(L + vec3f(0.0, 0.6, 0.0))));
  let op = xOpen(wp, N);
  let vis = xSun(wp + L * 0.4 + N * 0.2, length(P)) * (1.0 - castShade(wp).z) * mix(0.5, 1.0, op.x);
  let s = wShaftC(wQ(wp), wDepth(wp), 3.0);
  let pool = mix(1.0, mix(xu.c.w, 1.25, smoothstep(0.75, 1.35, s)), xu.b.x);
  let ax = abs(N) * abs(N); let aw = ax / (ax.x + ax.y + ax.z + 1e-4);
  //
  let R2 = clamp(z * 0.2, 1.2, 4.0); let r2 = R2 * frame.proj[1][1] / z * 0.5 * dims.y;
  let toW = mat3x3f(frame.invView[0].xyz, frame.invView[1].xyz, frame.invView[2].xyz);
  var rise = vec2f(0.0);
  for (var k = 0; k < 8; k++) {
    let a = (f32(k) + j) * 2.39996; let r = r2 * (0.4 + 0.6 * f32(k) / 8.0);
    let D = toW * (xPos(px + vec2i(vec2f(cos(a), sin(a)) * r)) - P);
    let l = length(D) + 1e-4; let w = saturate(2.0 - l / R2);
    rise += vec2f(D.y * D.y, dot(D.xz, D.xz)) / (l * l) * w;
  }
  let slope = rise.x / max(rise.x + rise.y, 1e-3);
  let steep = mix(1.0, xu.d.w, smoothstep(0.18, 0.48, slope) * mix(0.7, 1.0, smoothstep(8.0, 18.0, z)));
  return vec4f(face * steep * mix(xu.a.w, 1.0, vis) * pool * fade * mix(0.6, 1.0, op.y), z, aw.x, aw.z);
}
`;

const BLUR = `
@group(2) @binding(0) var xs: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let mx = vec2i(textureDimensions(xs)) - 1;
  let c = textureLoad(xs, px, 0);
  if (c.y > 900.0) { return c; }
  var acc = vec3f(0.0); var ws = 1e-3;
  for (var k = 0; k < 25; k++) {
    let s = textureLoad(xs, clamp(px + (vec2i(k % 5, k / 5) - 2) * 2, vec2i(0), mx), 0);
    let w = step(-0.5, s.z) * max(1.0 - abs(s.y - c.y) / (0.12 * c.y + 0.2), 0.0);
    acc += s.xzw * w; ws += w;
  }
  acc /= ws;
  return vec4f(acc.x, c.y, acc.y, acc.z);
}
`;

const TAG =
  U +
  `
@group(2) @binding(2) var xh: texture_2d<f32>;
@group(2) @binding(3) var xs: texture_2d<f32>;
@group(2) @binding(4) var xn: texture_2d<f32>;
fn xPos(px: vec2i) -> vec3f { return xView((vec2f(px) + 0.5) * frame.resolution.zw, xZat(px)); }
fn xPick(l: vec3f, r: vec3f) -> vec3f { return select(l, r, abs(r.z) < abs(l.z)); }
fn xNet(q: vec2f, lod: f32, w: f32) -> f32 {
  let c = textureSampleLevel(xn, wSampRepeat, q, lod).xy;
  return log2(max(mix(c.x, c.y, w), 0.25));
}
fn xAxis(k: i32, wp: vec3f) -> vec2f {
  let sh = wQ(wp);
  if (k == 0) { return vec2f(sh.y + 0.3 * wp.x, wp.y * 0.85); }
  if (k == 1) { return sh; }
  return vec2f(sh.x + 0.3 * wp.z, wp.y * 0.85);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let dims = frame.resolution.xy; let px = vec2i(i.pos.xy);
  let z = xZat(px);
  if (z > xu.b.z) { return vec4f(0.0); }
  let h = textureLoad(xh, px, 0);
  if (h.a < 0.9 || h.a > 2.7) { return vec4f(0.0); }
  let md = vec2i(textureDimensions(xs)) - 1;
  let f = (vec2f(px) - 1.0) * 0.25; let b = vec2i(floor(f)); let fr = f - floor(f);
  var mm = vec3f(0.0); var ws = 1e-3;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let s = textureLoad(xs, clamp(b + o, vec2i(0), md), 0);
    let bw = mix(1.0 - fr, fr, vec2f(o));
    let w = (bw.x * bw.y + 0.02) * (max(1.0 - abs(s.y - z) / (0.15 * z + 0.2), 0.0) + 0.01);
    mm += s.xzw * w; ws += w;
  }
  mm /= ws;
  let m = mm.x * xu.d.x;
  if (m < 0.01) { return vec4f(0.0); }
  let P = xView(i.uv, z); let dist = length(P);
  let wp = (frame.invView * vec4f(P, 1.0)).xyz;
  let tile = W.caus.x * xu.a.y;
  let fp = dist * 2.0 / (dims.y * frame.proj[1][1]);
  let soft = smoothstep(xu.b.y * 0.9, xu.b.z, dist);
  let lod = max(log2(fp * 1.5 * f32(textureDimensions(xn).x) / tile) + xu.b.w + 1.2 * soft, 0.0);
  let far = smoothstep(10.0, 30.0, dist);
  //
  var aw = vec3f(mm.y, max(1.0 - mm.y - mm.z, 0.0) * 1.3, mm.z);
  aw = aw * aw; aw = aw * aw; aw /= (aw.x + aw.y + aw.z + 1e-6);
  //
  let k = 6;
  let ex = (frame.invView * vec4f(xPick(P - xPos(px - vec2i(k, 0)), xPos(px + vec2i(k, 0)) - P), 0.0)).xyz;
  let ey = (frame.invView * vec4f(xPick(P - xPos(px - vec2i(0, k)), xPos(px + vec2i(0, k)) - P), 0.0)).xyz;
  let lim = fp * f32(k) * 6.0;
  let dx = ex * min(1.0, lim / max(length(ex), 1e-6)); let dy = ey * min(1.0, lim / max(length(ey), 1e-6));
  //
  let tt = xu.e.y; let wb = wp * 0.7;
  let bend = sin(vec2f(wb.x + 0.6 * wb.y + tt * 0.1, wb.z - 0.5 * wb.y - tt * 0.08) + 1.3 * sin(wb.zx * 0.61 + wb.y * 0.4)) * 0.8 * xu.e.x;
  let wg = wp * 2.3 + vec3f(tt * 0.3, 0.0, -tt * 0.2) + bend.xyx * 2.0;
  let gap = 0.5 + 0.3 * sin(wg.x + wg.y * 0.7) * sin(wg.z - wg.y * 0.6 + 1.0) + 0.15 * sin(dot(wp, vec3f(0.9, 0.5, -0.7)) + tt * 0.1);
  let cut = mix(1.0, mix(0.35, 1.5, smoothstep(0.3, 0.7, gap)), xu.e.x);
  var c = 0.0; var keep = 0.0;
  for (var a = 0; a < 3; a++) {
    let w = aw[a];
    if (w < 0.02) { continue; }
    let q0 = xAxis(a, wp);
    let u = xAxis(a, wp + dx) - q0; let v = xAxis(a, wp + dy) - q0;
    let run = max(length(u), length(v));
    let smear = abs(u.x * v.y - u.y * v.x) / max(run * run, 1e-10);
    let ok = smoothstep(0.06, 0.25, smear);
    let q = (q0 + bend) / tile + f32(a) * 0.37;
    var n = xNet(q, lod, far);
    //
    let near = xu.d.y * (1.0 - smoothstep(8.0, 20.0, dist));
    if (near > 0.01) { n += near * (xNet(vec2f(q.y, -q.x) * 2.3 + 0.21, lod + 1.2, 0.0) + xu.a.z); }
    c += w * ok * cut * (n + xu.a.z); keep += w * w * ok * ok;
  }
  c /= max(sqrt(keep), 0.6);
  //
  let own = mix(xu.d.z, 1.0, smoothstep(0.01, 0.12, xLum(h.rgb)));
  let st = c * xu.a.x * m * own * mix(0.9, 1.0, smoothstep(5.0, 11.0, dist));
  let pk = xu.c.z * mix(1.0, 0.6, soft);
  return vec4f(pk * tanh(st / pk), 0.0, 0.0, 0.0);
}
`;

const APPLY =
  U +
  `
@group(2) @binding(2) var xs: texture_2d<f32>;
@group(2) @binding(3) var xh: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let col = textureLoad(xh, px, 0);
  var st = textureLoad(xs, px, 0).x;
  if (st == 0.0) { return col; }
  //
  let l = xLum(col.rgb);
  st *= select(mix(0.5, 1.0, smoothstep(0.02, 0.15, l)), mix(1.0, 0.5, smoothstep(0.4, 1.5, l)), st > 0.0);
  return vec4f(col.rgb * exp2(st * vec3f(1.0, 1.0, 0.96)), col.a);
}
`;

export async function createCaustics(engine, o = { ...CAUSTICS }) {
  const d = engine.device,
    ub = makeUniform(d, 5),
    A = new Float32Array(20);
  const [ma, bl, tg, ap] = await Promise.all([
    makePass(engine, 'extras.causticMask', 'udt', MASK(engine.sharedWGSL().includes('fn giAt('))),
    makePass(engine, 'extras.causticBlur', 't', BLUR),
    makePass(engine, 'extras.caustics', 'udttt', TAG),
    makePass(engine, 'extras.causticsApply', 'udtt', APPLY),
  ]);
  const net = new Caustics(engine, engine.waterDebug.waves, NET);
  let T = null;
  const free = () => {
    T?.t.forEach((t) => t.tex.destroy());
    T = null;
  };
  const memo = (m, k, f) => {
    let g = m.get(k);
    if (!g) m.set(k, (g = f(k)));
    return g;
  };
  return {
    o,
    trace(enc, io, q, time) {
      const w = io.width,
        h = io.height;
      if (!T || T.w !== w || T.h !== h || T.depth !== io.depthView) {
        free();
        const t = [
          makeTarget(d, Math.ceil(w / 4), Math.ceil(h / 4), 'extras.causticMask0'),
          makeTarget(d, Math.ceil(w / 4), Math.ceil(h / 4), 'extras.causticMask1'),
          makeTarget(d, w, h, 'extras.caustics'),
        ];
        T = { w, h, depth: io.depthView, t, m: new Map(), n: new Map(), a: new Map(), g1: bl.group([t[0].view]) };
      }
      const v = io.hdr.view,
        dv = io.depthView;
      net.run(enc, time);
      A.set([
        o.gain,
        o.scale,
        o.hold,
        o.shade,
        o.pool,
        o.from,
        o.to,
        o.lod,
        0,
        o.wall,
        o.peak,
        o.calm,
        Math.min(1, q * 1.4),
        o.fine * Math.min(1, q * 1.2),
        o.own,
        o.steep,
        o.brk,
        time % 600,
      ]);
      d.queue.writeBuffer(ub, 0, A);
      ma.run(
        enc,
        T.t[0].view,
        memo(T.m, v, (x) => ma.group([ub, dv, x])),
      );
      bl.run(enc, T.t[1].view, T.g1);
      tg.run(
        enc,
        T.t[2].view,
        memo(T.n, v, (x) => tg.group([ub, dv, x, T.t[1].view, net.view])),
      );
    },
    apply(enc, io) {
      if (!T) return;
      ap.run(
        enc,
        io.hdr2.view,
        memo(T.a, io.hdr.view, (x) => ap.group([ub, io.depthView, T.t[2].view, x])),
      );
      io.swap();
    },
    dispose() {
      free();
      ub.destroy();
      for (const t of [net.tex, net.raw, net.tmp, net.shafts?.tex]) t?.destroy();
    },
  };
}
