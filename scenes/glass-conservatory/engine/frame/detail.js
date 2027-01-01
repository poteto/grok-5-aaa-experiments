import { U, B } from './base.js';
import { tex } from '../gpu.js';
import { L } from '../../world/plan/ground.js';

export const DETAIL = {
  from: 0.2,
  full: 1.5,
  ease: 0.25,
  keep: 1.0,
  extra: 0.6,
  most: 3.0,
  edge: 0.8,
  reach: 1.1,
  lim: 0.6,
  up: 0.8,
  far: 0.35,
  amount: 1,
  debug: 0,
  veil: 0.35,
  busy: 0.6,
  farAt: 8,
  wing: 0,
};

export function inWing(p) {
  if (!p) return 1;
  const [x, , z] = p,
    edge = (L.z0 + L.wz1) / 2;
  if (x < L.wx0 - 0.5 || x > L.wx1 + 0.5 || z < L.wz0 - 0.5) return 0;
  const t = Math.min(1, Math.max(0, (edge + 0.25 - z) / 0.5));
  return t * t * (3 - 2 * t);
}
const pack = (k, w = 1) => [
  k.from,
  k.full,
  k.ease,
  k.keep,
  k.extra,
  k.most,
  k.edge,
  k.reach,
  k.lim,
  k.up,
  k.far,
  k.amount * w,
  k.debug,
  k.veil,
  k.busy,
  k.farAt,
];
const KU = 'K:array<vec4f, 4>';
const LOG = `fn heirLog(c: vec3f) -> f32 { return clamp(log2(max(lum(c), 1e-5) / 0.18), -8.0, 6.0); }\n`;

const DOWN =
  U(0) +
  B(['src', 'dep', 'lit', 'air', 'gain', 'sm:s']) +
  LOG +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var s = 0.0; var a = 0.0; var b = 0.0; let t = P.outr.zw; let ex = P.fr.z * textureLoad(gain, vec2i(0), 0).r;
  for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0; let uv = i.uv + o * t;
    s += heirLog(textureSampleLevel(src, sm, uv, 0.0).rgb);
    a += min(lum(textureSampleLevel(lit, sm, uv, 0.0).rgb) * ex, 60.0);
    b += min(lum(textureSampleLevel(air, sm, uv, 0.0).rgb), 60.0);
  }
  return vec4f(s * 0.25, min(textureLoad(dep, vec2i(i.uv * P.outr.xy), 0).a, 1000.0), saturate(1.0 - a / max(b, 1e-4)), 1.0);
}`;

const taps = Array.from({ length: 20 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 20),
    a = i * 2.39996;
  return `vec2f(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`;
}).join(', ');
const BASE =
  U(0) +
  B(['src', 'sm:s', KU]) +
  /* wgsl */ `
const heirTaps = array<vec2f, 20>(${taps});
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let c = textureSampleLevel(src, sm, i.uv, 0.0).xyz;
  if (c.x < K[0].x - 2.5) { return vec4f(c.x, c.x, 0.0, 0.0); }
  let R = vec2f(P.outr.y / P.outr.x, 1.0) * 0.035 * K[1].w; let inv = 1.0 / (K[1].z * K[1].z);
  var s = c.x; var w = 1.0; var v = c.z; var m2 = 0.0; var T = heirTaps;
  for (var k = 0; k < 20; k++) { let q = textureSampleLevel(src, sm, i.uv + T[k] * R, 0.0).xyz; let d = q.x - c.x;
    let g = exp(-d * d * inv) * (0.25 + 0.75 * exp(-abs(q.y - c.y) / c.y * 6.0)); s += q.x * g; w += g; v += q.z;
    let e = clamp(d, -1.5, 1.5); m2 += e * e * g;
  }
  let sd = sqrt(m2 / w);
  let coc = abs(clamp(P.lens.y * (1.0 / P.lens.x - 1.0 / max(c.y, 0.05)), -P.lens.z, P.lens.z));
  let keep = mix(1.0, 0.25, smoothstep(K[3].y * 0.4, K[3].y * 1.4, v / 21.0)) * mix(1.0, K[2].z, smoothstep(K[3].w, K[3].w * 1.8, c.y))
  * (1.0 - smoothstep(1.0, 3.0, coc)) * mix(1.0, 0.5, smoothstep(K[3].z * 0.6, K[3].z * 1.4, sd));
  return vec4f(s / w, c.x, keep, 1.0);
}`;
const SMOOTH =
  U(0) +
  B(['src', 'sm:s', KU]) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let c = textureSampleLevel(src, sm, i.uv, 0.0); let t = 1.5 / vec2f(textureDimensions(src));
  let inv = 1.0 / (K[1].z * K[1].z);
  var s = 0.0; var w = 0.0; var kp = vec2f(0.0);
  for (var k = 0; k < 9; k++) {
    let q = textureSampleLevel(src, sm, i.uv + vec2f(f32(k % 3 - 1), f32(k / 3 - 1)) * t, 0.0); let d = q.y - c.y;
    let g = exp(-d * d * inv) + 1e-3; s += q.x * g; w += g; kp += vec2f(q.z, q.w);
  }
  return vec4f(s / w, c.y, kp.x / max(kp.y, 1e-3), 1.0);
}`;

const APPLY =
  U(0) +
  B(['src', 'base', KU]) +
  LOG +
  /* wgsl */ `
fn heirSlope(e: f32) -> f32 { let m = 0.17 * P.grade.x * 5.0 / 0.53; return pow(max(1.0 - e / 5.0, 0.05), m - 1.0); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let c = textureLoad(src, vec2i(i.pos.xy), 0).rgb; let l = heirLog(c);
  if (l < K[0].x - 1.5) { return vec4f(1.0); }
  let dim = vec2f(textureDimensions(base)); let f0 = i.uv * dim - 0.5; let b0 = floor(f0); let f = f0 - b0;
  let inv = 1.0 / (K[1].z * K[1].z);
  var s = l * 0.02; var w = 0.02; var z = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1)); let q = textureLoad(base, vec2i(clamp(b0 + o, vec2f(0.0), dim - 1.0)), 0);
    let d = q.y - l; let g = (mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 0.05) * (exp(-d * d * inv) + 0.01);
    s += q.x * g; z += q.z * g; w += g;
  }
  let b = s / w; z /= w;
  let on = smoothstep(K[0].x, K[0].y, b) * K[2].w * saturate(z);
  if (K[3].x > 0.5) { return vec4f(vec3f(0.2 + on * 3.0), 1.0); }
  if (on <= 0.0) { return vec4f(1.0); }
  let over = max(b - K[0].x, 0.0);
  let b2 = b - K[0].z * over * over / (over + 1.0) * on;
  let d = l - b;
  let g = min((1.0 + K[0].w * (1.0 / heirSlope(max(b2, 0.0)) - 1.0)) * (1.0 + K[1].x), K[1].y) - 1.0;
  let t = d / K[2].x; let soft = d / (1.0 + t * t);
  let room = K[2].y * (1.0 - 0.7 * smoothstep(1.5, 3.5, b2));
  let o = b2 + d + soft * g * on * select(1.0, room, d > 0.0);
  return vec4f(vec3f(exp2(o - l)), 1.0);
}`;

export async function installDetail(r, o = {}, pc = r.post) {
  const d = r.device,
    HDR = 'rgba16float';
  if (!pc?.mk) return null;
  pc.heirDetail?.dispose();
  const n0 = pc.jobs.length;
  pc.mk('heirDetDown', DOWN, HDR);
  pc.mk('heirDetBase', BASE, HDR);
  pc.mk('heirDetSmooth', SMOOTH, HDR);
  pc.mk('heirDetApply', APPLY, HDR, {
    color: { srcFactor: 'zero', dstFactor: 'src' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  });
  const K = { buffer: d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
  let on = true;
  const here = () => (F.set.wing > 0 ? inWing(pc.cam?.position) : 1);
  const F = {
    get on() {
      return on && here() > 0;
    },
    set on(v) {
      on = !!v;
    },
    set: { ...DETAIL, ...o },
    texs: [],
    key: null,
  };
  const free = () => {
    for (const t of F.texs) t.destroy();
    F.texs = [];
    F.key = null;
  };
  const size = () => {
    if (F.key === pc.lt) return;
    free();
    F.key = pc.lt;
    const w = pc.lt.width,
      h = pc.lt.height;
    const T = (a, b) => {
      const t = tex(d, a, b, HDR, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
      t.v = t.createView();
      F.texs.push(t);
      return t;
    };
    const q = () => T(Math.ceil(w / 4), Math.ceil(h / 4));
    F.T = { copy: T(w, h), a: q(), b: q() };
  };
  let share = 1;
  const put = () => d.queue.writeBuffer(K.buffer, 0, new Float32Array(pack(F.set, share)));
  F.update = (v = {}) => {
    Object.assign(F.set, v);
    put();
  };
  F.update();
  pc.mk(
    'heirDetCopy',
    B(['src'], 0, 0) +
      '@fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureLoad(src, vec2i(i.pos.xy), 0); }',
    HDR,
  );
  await Promise.all(pc.jobs.splice(n0));
  const feat = {
    name: 'hrform-detail',
    owner: 'form',
    after_lens(e) {
      if (!F.on || r.skip?.lens || r.env.debugView || pc.set.giDebug || !pc.lt || !pc.comb) return;
      const w = here();
      if (w !== share) {
        share = w;
        put();
      }
      size();
      const T = F.T;
      pc.pass(e, 'heirDetCopy', T.copy, { src: pc.lt });
      pc.pass(e, 'heirDetDown', T.a, {
        src: T.copy,
        dep: pc.hist[pc.k],
        lit: pc.lit,
        air: pc.comb,
        gain: pc.meterOn ? pc.meterH[pc.k] : pc.meterOne,
      });
      pc.pass(e, 'heirDetBase', T.b, { src: T.a, K });
      pc.pass(e, 'heirDetSmooth', T.a, { src: T.b, K });
      pc.pass(e, 'heirDetApply', pc.lt, { src: T.copy, base: T.a, K }, true);
    },
    dispose: () => F.dispose(),
  };
  F.dispose = () => {
    free();
    K.buffer.destroy();
    const i = r.features.indexOf(feat);
    if (i >= 0) r.features.splice(i, 1);
    if (pc.heirDetail === F) pc.heirDetail = null;
  };
  if (pc.lt) size();
  r.features.push(feat);
  pc.heirDetail = F;
  return F;
}

export function autoDetail(r, pc = r.post) {
  const t = r.opts?.tune || {},
    k = t.form_detail ?? 1;
  if (t.heir === 0 || t.h_form === 0 || !(k > 0)) return Promise.resolve(null);
  return installDetail(r, { amount: +k, wing: +(t.form_detail_wing ?? DETAIL.wing) }, pc).catch((e) => {
    if (t.hstrict) throw e;
    console.warn('form detail skipped: ' + (e?.message || e));
    return null;
  });
}
