import { makePass, makeTarget, makeUniform } from './pass.js';

export const SHAFTS = {
  gain: 1.05,
  fine: 0.7,
  cut: 0.2,
  hold: 0.11,
  near: 2,
  far: 40,
  deep: 0.12,
  side: 0.6,
  shade: 0.3,
  steps: 48,
  div: 4,
  soft: 0.5,
};

const U = `
struct XU { a: vec4f, b: vec4f, c: vec4f }; //
@group(2) @binding(0) var<uniform> xu: XU;
@group(2) @binding(1) var xd: texture_depth_2d;
fn xRange(uv: vec2f) -> f32 {
  let px = clamp(vec2i(uv * frame.resolution.xy), vec2i(0), vec2i(frame.resolution.xy) - 1);
  let d = textureLoad(xd, px, 0);
  if (d <= 0.0) { return 1e3; }
  return length(xView(uv, xZ(d)));
}
`;

const MARCH =
  U +
  `
fn xVis(p: vec3f) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  let m = frame.shadowMat[1]; let lp = m * vec4f(p, 1.0);
  let e = max(abs(lp.x), abs(lp.y));
  if (e > 1.0 || lp.z > 1.0) { return 1.0; }
  let zs = length(vec3f(m[0].z, m[1].z, m[2].z));
  return mix(textureSampleCompareLevel(shadowMap, shadowSampler, vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5), 1, lp.z - zs * 0.1), 1.0, smoothstep(0.85, 1.0, e));
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let uv = i.uv; let hp = vec2i(i.pos.xy);
  let pn = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let o = frame.camPos.xyz; let v = normalize(pn.xyz / pn.w - o);
  let r = xRange(uv);
  var t1 = min(r, xu.b.y);
  if (v.y > 1e-3) { t1 = min(t1, max(SEA - o.y, 0.0) / v.y); }
  let t0 = xu.b.x;
  if (t1 <= t0) { return vec4f(0.0, min(r, 1e3), 0.0, 0.0); }
  let L = W.sunDirW.xyz;
  let gate = mix(xu.b.w, 1.0, smoothstep(-0.3, 0.7, dot(normalize(v.xz + 1e-5), normalize(L.xz + 1e-5))));
  let n = i32(xu.c.x); let j = xOrder(hp);
  let span = xu.b.y - t0;
  let texel = W.caus2.y / 512.0;
  let fp = xu.c.w * 2.0 / (frame.resolution.y * frame.proj[1][1]);
  var acc = 0.0;
  let full = 22.0 * (exp(-t0 / 22.0) - exp(-xu.b.y / 22.0));
  for (var k = 0; k < n; k++) {
    let a = f32(k) / f32(n); let b = f32(k + 1) / f32(n);
    let ta = t0 + span * a * (0.5 + 0.5 * a); let tb = t0 + span * b * (0.5 + 0.5 * b);
    if (ta >= t1) { break; }
    let te = min(tb, t1);
    let t = mix(ta, te, 0.5 + (j - 0.5) * 0.7);
    let p = o + v * t; let z = wDepth(p);
    let q = wQ(p);
    let lod = clamp(log2(max(t * fp, (te - ta) * 0.5) / texel) + xu.c.z, 0.0, 7.0);
    let c = wShaftC(q, z, lod) - 1.0;
    let f = wShaftC(vec2f(q.y, -q.x) * 2.0 + 17.0, z, lod + 1.0) - 1.0;
    let x = max(c - xu.a.z, 0.0) * (1.0 + xu.a.y * clamp(f, -0.5, 2.0)) + 0.35 * xu.a.y * max(f - xu.a.z, 0.0);
    let form = smoothstep(0.0, 2.0, z) * exp(-xu.b.z * max(z - 3.0, 0.0)) * smoothstep(t0, t0 + 4.0, t);
    let V = xVis(p) * (1.0 - castShade(p).z);
    let w = (te - ta) * exp(-t / 22.0);
    acc += w * form * ((x - xu.a.w) * V - (1.0 - V) * xu.c.y * 0.3);
  }
  return vec4f(acc / max(full, 1e-4) * gate * xu.a.x, min(r, 1e3), 0.0, 0.0);
}
`;

const BLUR = `
@group(2) @binding(0) var xs: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let mx = vec2i(textureDimensions(xs)) - 1;
  let c = textureLoad(xs, px, 0);
  var acc = 0.0; var ws = 0.0;
  for (var k = 0; k < 25; k++) {
    let o = vec2i(k % 5, k / 5) - 2;
    let s = textureLoad(xs, clamp(px + o, vec2i(0), mx), 0).xy;
    let g = select(vec2f(1.0), vec2f(0.5), abs(o) == vec2i(2));
    let w = g.x * g.y * (max(1.0 - abs(min(s.y, 60.0) - min(c.y, 60.0)) / (0.15 * min(c.y, 60.0) + 0.5), 0.0) + 1e-4);
    acc += s.x * w; ws += w;
  }
  return vec4f(acc / ws, c.y, 0.0, 0.0);
}
`;

const APPLY =
  U +
  `
@group(2) @binding(2) var xs: texture_2d<f32>;
@group(2) @binding(3) var xh: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let col = textureLoad(xh, px, 0);
  let r = min(xRange(i.uv), 1e3);
  let dim = vec2f(textureDimensions(xs));
  let f = i.uv * dim - 0.5; let b = vec2i(floor(f)); let fr = f - floor(f);
  var acc = 0.0; var ws = 1e-3;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let s = textureLoad(xs, clamp(b + o, vec2i(0), vec2i(dim) - 1), 0).xy;
    let bw = mix(1.0 - fr, fr, vec2f(o)); let w0 = bw.x * bw.y + 0.01;
    let w = w0 * (max(1.0 - abs(min(s.y, 60.0) - min(r, 60.0)) / (0.2 * min(r, 60.0) + 0.5), 0.0) + 0.01);
    acc += s.x * w; ws += w;
  }
  let s = acc / ws;
  //
  let veil = max(wCellAt(wCell(vec3f(i.uv, 60.0)), 0.0).rgb, vec3f(0.0));
  let add = veil * select(0.5 * tanh(s / 0.5), 1.2 * tanh(s / 1.2), s > 0.0);
  return vec4f(max(col.rgb + add, col.rgb * 0.6), col.a);
}
`;

export async function createShafts(engine, o = { ...SHAFTS }) {
  const d = engine.device,
    ub = makeUniform(d, 3),
    A = new Float32Array(12);
  const [ma, bl, ap] = await Promise.all([
    makePass(engine, 'extras.shafts', 'ud', MARCH),
    makePass(engine, 'extras.shaftsBlur', 't', BLUR),
    makePass(engine, 'extras.shaftsApply', 'udtt', APPLY),
  ]);
  let T = null;
  const free = () => {
    T?.t.forEach((t) => t.tex.destroy());
    T = null;
  };
  return {
    o,
    run(enc, io, q) {
      const w = Math.ceil(io.width / o.div),
        h = Math.ceil(io.height / o.div);
      if (!T || T.w !== w || T.h !== h || T.depth !== io.depthView) {
        free();
        const t = [makeTarget(d, w, h, 'extras.shafts0'), makeTarget(d, w, h, 'extras.shafts1')];
        T = {
          w,
          h,
          depth: io.depthView,
          t,
          src: new Map(),
          g0: ma.group([ub, io.depthView]),
          g1: bl.group([t[0].view]),
        };
      }
      let g2 = T.src.get(io.hdr.view);
      if (!g2) {
        g2 = ap.group([ub, io.depthView, T.t[1].view, io.hdr.view]);
        T.src.set(io.hdr.view, g2);
      }
      A.set([
        o.gain * Math.min(1, q * 1.4),
        o.fine,
        o.cut,
        o.hold,
        o.near,
        o.far,
        o.deep,
        o.side,
        Math.round(o.steps * (0.35 + 0.65 * q)),
        o.shade,
        o.soft,
        o.div,
      ]);
      d.queue.writeBuffer(ub, 0, A);
      ma.run(enc, T.t[0].view, T.g0);
      bl.run(enc, T.t[1].view, T.g1);
      ap.run(enc, io.hdr2.view, g2);
      io.swap();
    },
    dispose() {
      free();
      ub.destroy();
    },
  };
}
