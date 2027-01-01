import { TAAU } from '../../perf/taau-wgsl.js';
import { mul, invert } from '../../math.js';
import { tex } from '../../gpu.js';
import { paceEvents } from '../../spd/livepace.js';

const TILE = 8,
  FMT = 'rgba16float';

export const TRACK = {
  lo: 2.0,
  hi: 5.0,
  own0: 1.0,
  own1: 4.0,
  floor: 0.8,
  ztol: 0.03,
  gamma: 0.6,
  alpha: 0.6,
  sharp: 0.15,
  reach: 3.0,
  hold: 0.25,
};

const UNI = /* wgsl */ `
struct EngTrack { m: mat4x4f, k: vec4f, a: vec4f, b: vec4f, c: vec4f, res: vec4f };

fn engOwnSpeed(uv: vec2f, z: f32, v: vec2f) -> f32 {
  let nd = uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let q = engQ.m * vec4f(nd * z, z, 1.0);
  let cam = (q.xy / max(q.w, 1e-3) - nd) * vec2f(0.5, -0.5);
  return length((v - cam) * engQ.res.zw) * engQ.k.x;
}
`;

const TILES =
  /* wgsl */ `@group(0) @binding(0) var<uniform> engQ: EngTrack;` +
  UNI +
  /* wgsl */ `
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var mv: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<r32float, write>;
var<workgroup> top: atomic<u32>;
@compute @workgroup_size(4, 4) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let p = min(vec2i(g.xy) * 2 + vec2i(i32(g.y & 1u), 0), vec2i(engQ.res.xy) - 1);
  let z = textureLoad(src, p, 0).a;
  if (z < 200.0) {
    atomicMax(&top, bitcast<u32>(clamp(engOwnSpeed((vec2f(p) + 0.5) / engQ.res.xy, z, textureLoad(mv, p, 0).xy), 0.0, 200.0)));
  }
  workgroupBarrier();
  if (li == 0u) { textureStore(dst, wg.xy, vec4f(bitcast<f32>(atomicLoad(&top)), 0.0, 0.0, 1.0)); }
}`;

const SPREAD =
  /* wgsl */ `@group(0) @binding(0) var<uniform> engQ: EngTrack;` +
  UNI +
  /* wgsl */ `
@group(0) @binding(1) var tiles: texture_2d<f32>;
@group(0) @binding(2) var old: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let dim = vec2i(textureDimensions(tiles)); let p = vec2i(g.xy);
  if (any(p >= dim)) { return; }
  var s = 0.0;
  for (var y = -3; y <= 3; y++) { for (var x = -3; x <= 3; x++) {
      let t = textureLoad(tiles, clamp(p + vec2i(x, y), vec2i(0), dim - 1), 0).x;
      let d = max(length(vec2f(f32(x), f32(y))) - 1.0, 0.0) * engQ.k.y;
      s = max(s, t * saturate(1.5 - d / (t * engQ.k.z + 1.0)));
    } }
  var m = smoothstep(engQ.a.x, engQ.a.y, s);
  if (engQ.b.w < 0.5) { m = max(m, textureLoad(old, p, 0).x - engQ.k.w); }
  textureStore(dst, p, vec4f(m, 0.0, 0.0, 1.0));
}`;

function patch(src, pairs) {
  for (const [a, b] of pairs) {
    if (!src.includes(a)) return null;
    src = src.replace(a, () => b);
  }
  return src;
}

const RESOLVE = () =>
  patch(TAAU, [
    [
      '@group(0) @binding(5) var<uniform> J: vec4f;',
      '@group(0) @binding(5) var<uniform> J: vec4f;\n@group(0) @binding(6) var<uniform> engQ: EngTrack;\n@group(0) @binding(7) var engAct: texture_2d<f32>;' +
        UNI,
    ],
    [
      '  let speed = length(v * P.outr.xy);',
      `  let speed = length(v * P.outr.xy);
let act = textureSampleLevel(engAct, sm, i.uv, 0.0).x;
var resp = 0.0; var lost = 0.0;
if (act > 0.004) {
  resp = act * mix(engQ.b.x, 1.0, smoothstep(engQ.a.z, engQ.a.w, engOwnSpeed(i.uv, zn, v)));
  let ih = 1.0 / max(textureLoad(hist, clamp(vec2i(uv * P.outr.xy), vec2i(0), vec2i(P.outr.xy) - 1), 0).a, 0.05);
  let off = max(zlo - ih, ih - zhi) / max(ih, 1e-4);
  lost = act * smoothstep(engQ.b.y, engQ.b.y * 2.0, off);
}`,
    ],
    [
      '  let ext = max(sd * mix(1.35, 0.9, saturate(speed / 20.0)), vec3f(0.004));',
      '  let ext = max(sd * mix(mix(1.35, 0.9, saturate(speed / 20.0)), engQ.b.z, resp), vec3f(0.004));',
    ],
    [
      '  let k = clamp(max(0.16, 1.2 / (P.fr.x + 1.0)) * conf * up * mix(1.0, 1.4, saturate(speed / 30.0)), 0.0, 0.6);\n  let outc = mix(hr, mix(wide, cur, saturate(conf * 4.0)), k);',
      `  var k = clamp(max(0.16, 1.2 / (P.fr.x + 1.0)) * conf * up * mix(1.0, 1.4, saturate(speed / 30.0)), 0.0, 0.6);
  var now = mix(wide, cur, saturate(conf * 4.0));
  if (act > 0.004) { k = max(k, max(resp * engQ.c.x, lost)); now = mix(now, mix(wide, cur, engQ.c.y), max(resp, lost)); }
  let outc = mix(hr, now, k);`,
    ],
  ]);

export function trackInit(pc, r, mk, HDR) {
  pc.engTrack = null;
  if (pc.set.track === 0) return;
  const code = RESOLVE();
  if (!code) return;
  const d = r.device,
    n0 = pc.jobs.length;
  const ub = d.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const S = (pc.engTrack = {
    K: { ...TRACK },
    u: new Float32Array(36),
    Q: { buffer: ub },
    on: true,
    texs: [],
    all: pc.set.track === 2,
    acts: [],
    was: false,
  });
  mk('engTrack', code, HDR);
  const cs = (src, key, label) =>
    d
      .createComputePipelineAsync({
        label,
        layout: 'auto',
        compute: { module: d.createShaderModule({ code: src, label }), entryPoint: 'main' },
      })
      .then((p) => {
        S[key] = p;
      });
  pc.jobs.push(cs(TILES, 'pTiles', 'engTrackTiles'), cs(SPREAD, 'pSpread', 'engTrackSpread'));
  for (let i = n0; i < pc.jobs.length; i++) pc.jobs[i] = pc.jobs[i].catch(() => {});
}

export function trackResize(pc, w, h) {
  const S = pc.engTrack;
  if (!S) return;
  for (const t of S.texs) t.destroy();
  S.tw = Math.ceil(w / TILE);
  S.th = Math.ceil(h / TILE);
  const T = (f) =>
    tex(pc.r.device, S.tw, S.th, f, GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, {
      label: 'eng-track',
    });
  S.texs = [T('r32float'), T(FMT), T(FMT)];
  [S.tiles, ...S.act] = S.texs.map((t) => t.createView());
  S.bg = null;
}

export function trackEvents(r, acts) {
  paceEvents(r, acts);
  const S = r.post?.engTrack;
  if (S) S.acts = (acts || []).filter((a) => a?.focus?.center);
}

function watching(S, cam, t) {
  if (S.all) return true;
  const f = [0, 1, 2].map((i) => cam.target[i] - cam.position[i]),
    fl = Math.hypot(...f) || 1;
  for (const a of S.acts) {
    if (t < a.start - 0.5 || t > a.end + 0.5) continue;
    const v = [0, 1, 2].map((i) => a.focus.center[i] - cam.position[i]),
      l = Math.hypot(...v) || 1;
    if (l > 8) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / (l * fl))));
    if (ang < (cam.fovY || 1) * 0.9 + Math.atan((a.focus.radius || 0.6) / l)) return true;
  }
  return false;
}

export function trackRun(pc, r, E, a, b) {
  const S = pc.engTrack;
  if (!S || !S.on || !S.act || !S.pTiles || !S.pSpread || !pc.P.engTrack.pipe) return false;
  const was = S.was;
  S.was = watching(S, pc.cam, pc.t);
  if (!S.was) return false;
  const d = r.device,
    T = r.temporal,
    K = S.K,
    u = S.u,
    F = r.frameData;
  if (!S.bg || S.src !== pc.comb || S.mv !== r.mvTex) {
    const G = (p, ...v) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [S.Q, ...v].map((resource, binding) => ({ binding, resource })),
      });
    S.src = pc.comb;
    S.mv = r.mvTex;
    S.bg = [
      G(S.pTiles, pc.comb.v, r.mvTex.createView(), S.tiles),
      G(S.pSpread, S.tiles, S.act[1], S.act[0]),
      G(S.pSpread, S.tiles, S.act[0], S.act[1]),
    ];
  }
  const toView = new Float32Array([1 / F[16], 0, 0, 0, 0, 1 / F[21], 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);
  u.set(mul(r.prevUvp, mul(invert(r.view), toView)));
  const sc = 1080 / r.oh,
    moving = T.dt > 0;
  const fade = moving ? Math.min(0.1, Math.max(T.dt, 1 / 240)) / K.hold : 0.25;
  u.set(
    [
      moving ? sc : 0,
      ((TILE * r.ow) / r.w) * sc,
      K.reach,
      fade,
      K.lo,
      K.hi,
      K.own0,
      K.own1,
      K.floor,
      K.ztol,
      K.gamma,
      was ? pc.u[9] : 1,
      K.alpha,
      K.sharp,
      0,
      0,
      r.w,
      r.h,
      r.ow,
      r.oh,
    ],
    16,
  );
  d.queue.writeBuffer(S.Q.buffer, 0, u);
  const e = E(),
    c = e.beginComputePass();
  c.setPipeline(S.pTiles);
  c.setBindGroup(0, S.bg[0]);
  c.dispatchWorkgroups(S.tw, S.th);
  c.setPipeline(S.pSpread);
  c.setBindGroup(0, S.bg[1 + a]);
  c.dispatchWorkgroups(Math.ceil(S.tw / 8), Math.ceil(S.th / 8));
  c.end();
  pc.pass(e, 'engTrack', pc.hist[a], {
    src: pc.comb,
    hist: pc.hist[b],
    mv: r.mvTex,
    J: pc.J_(),
    engQ: S.Q,
    engAct: S.act[a],
  });
  return true;
}
