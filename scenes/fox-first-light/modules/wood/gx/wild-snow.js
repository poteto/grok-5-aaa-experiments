import { EXT, has } from './ext.js';
import { historyMap, STATE } from './wild-core.js';
import { generateMips } from '../../../engine/gpu.js';

export const HIST = { relief: 1.2, shadow: 1, cavity: 1, rough: 1, dirt: 1, geo: 1, calm: 0.7, sky: 1.5 };

const DER = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> P: array<vec4f, 2>;
var<private> N: i32;
fn H(c: vec2i) -> f32 { return textureLoad(src, clamp(c, vec2i(0), vec2i(N - 1)), 0).r; }
@compute @workgroup_size(8, 8) fn der(@builtin(global_invocation_id) g: vec3u) {
  N = i32(textureDimensions(src).x); let c = vec2i(g.xy); if (c.x >= N || c.y >= N) { return; }
  let tx = P[0].x; let s = textureLoad(src, c, 0); let h = s.r;
  var vis = 1.0; var d = 1.5;
  for (var k = 0; k < 48; k++) {
    let dz = H(c + vec2i(round(P[1].xy * d))) - h - d * tx * P[1].z;
    vis = min(vis, saturate(1.0 - dz / (tx * (0.7 + d * 0.08))));
    d += 1.0 + d * 0.12;
  }
  var occ = 0.0;
  for (var a = 0; a < 8; a++) {
    let an = f32(a) * 0.7854 + 0.3; let dir = vec2f(cos(an), sin(an)); var m = 0.0; var r = 2.0;
    for (var k = 0; k < 6; k++) { m = max(m, (H(c + vec2i(round(dir * r))) - h) / (r * tx)); r *= 1.7; }
    occ += 1.0 - 1.0 / (1.0 + m * m);
  }
  textureStore(dst, c, vec4f(h, vis, 1.0 - occ / 8.0, s.g));
}`;

const FN = /* wgsl */ `
fn hsUV(p: vec2f) -> vec2f { return (p - VP.o.xy) * VP.o.z; }
fn hsIn(uv: vec2f) -> f32 { let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)); return smoothstep(0.0, 0.03, e); }
fn hsH(p: vec2f, spacing: f32) -> f32 { let uv = hsUV(p); let k = hsIn(uv); if (k <= 0.0) { return 0.0; } return textureSampleLevel(vCol, linearSmp, uv, max(0.0, log2(spacing / VP.o.w))).r * k * VP.k.z; }
`;
const FR = /* wgsl */ `
var<private> hsS: vec4f; var<private> hsG: vec2f; var<private> hsK: f32;
fn hsAt(p: vec2f, fp: f32, live: f32) {
  hsS = vec4f(0.0, 1.0, 1.0, 0.0); hsG = vec2f(0.0); hsK = 0.0;
  let uv = hsUV(p); let k = hsIn(uv) * (1.0 - live); if (k <= 0.0) { return; }
  let lod = max(0.0, log2(fp / VP.o.w));
  let s = textureSampleLevel(vCol, linearSmp, uv, lod);
  let e = VP.o.w * exp2(lod); let du = e * VP.o.z;
  let gx = textureSampleLevel(vCol, linearSmp, uv + vec2f(du, 0), lod).r - textureSampleLevel(vCol, linearSmp, uv - vec2f(du, 0), lod).r;
  let gz = textureSampleLevel(vCol, linearSmp, uv + vec2f(0, du), lod).r - textureSampleLevel(vCol, linearSmp, uv - vec2f(0, du), lod).r;
  hsG = vec2f(gx, gz) / (2.0 * e) * k * VP.ext.x;
  hsS = vec4f(s.r * k, mix(1.0, s.g, saturate(k * VP.ext.y)), mix(1.0, s.b, saturate(k * VP.ext.z)), s.a * k);
  hsK = k;
}
`;
const EDITS = [
  ['fn defH(', FN + 'fn defH('],
  [
    '  if (gCaster) { d = sign(d) * max(abs(d) - 0.05, 0.0); }\n  return h + d;',
    '  d += hsH(p, spacing);\n  if (gCaster) { d = sign(d) * max(abs(d) - 0.05, 0.0); }\n  return h + d;',
  ],
  ['@fragment fn fs(', FR + '@fragment fn fs('],
  [
    'let gb0 = baseGrad(p, clamp(pxw * 1.5, TP.nearTex.z, 1.5));',
    'hsAt(p, pxw * 1.5, sat(a.a * 1.5));\n  let gb0 = baseGrad(p, clamp(pxw * 1.5, TP.nearTex.z, 1.5)) + hsG;',
  ],
  [
    'let keep = (1.0 - dist01) * det * TP.tune.x;',
    'let keep = (1.0 - dist01) * det * TP.tune.x * (1.0 - VP.k.w * sat(hsS.a));',
  ],
  [
    'let gDet = gLm + f1.xy * keep * gk * frame.params2.z;',
    'var hsR = vec3f(0.0); if (hsS.a > 0.02 && VP.ext.w > 0.0) { hsR = rubS(p, dpx, dpy, vec2f(0.3), 0.3) * sat(hsS.a) * VP.ext.w; }\n  let gDet = gLm + f1.xy * keep * gk * frame.params2.z + hsR.xy * 0.6;',
  ],
  [
    'let gDetSoft = gLm + f1.xy * (0.2 + 0.6 * crisp) * keep * frame.params2.z;',
    'let gDetSoft = gLm + f1.xy * (0.2 + 0.6 * crisp) * keep * frame.params2.z + hsR.xy * 0.4;',
  ],
  ['let fvis = mix(b.z, bs.z, 0.7 * sss);', 'let fvis = mix(b.z, bs.z, 0.7 * sss) * hsS.y;'],
  ['let nB = select(', 'irr *= hsS.y;\n  let nB = select('],
  [
    'var sunL = direct;',
    `if (hsK > 0.0) {
    let hv2 = clamp(hsS.z, 0.05, 1.0);
    amb *= mix(vec3f(1.0), snowCavity(hv2, 0.0, 0.3, TP.tune2.z) * mix(vec3f(1.0), vec3f(hv2 * hv2, hv2, sqrt(hv2)), 0.8), 1.0);
    amb *= clamp(1.0 - dot(hsG, normalize(l.xz + vec2f(1e-4))) * 0.35 * VP.k.y, 0.55, 1.5);
    amb *= clamp(1.0 + hsR.z * 1.2, 0.8, 1.15);
  }
  var sunL = direct;`,
  ],
  [
    '  let col = ',
    `if (VP.k.x > 0.0 && aux.g > 0.004) {
    let dn = vnoise(p * 23.0) * 0.6 + vnoise(p * 71.0) * 0.4;
    let dk = smoothstep(0.35, 0.75, aux.g * VP.k.x * (0.5 + dn)) * (1.0 - dist01);
    let tintD = mix(vec3f(1.0), vec3f(0.30, 0.24, 0.18), dk);
    sunL *= tintD; amb *= tintD;
  }
  let col = `,
  ],
];

export function wildSnow({ device, shader, W, T, O, sun, cache, impact, lodField }) {
  const edits = EXT.filter((e) => e.snowWgsl);
  const apply = (src) => {
    for (const e of edits) src = e.snowWgsl(src) || src;
    return src;
  };
  if (!has('history') || O.wildHist === false) return edits.length ? { code: apply } : null;
  const o = Object.assign({}, ...EXT.map((e) => e.historyOpts || {}), O.wildHist || {});
  const M = historyMap(o),
    t0 = performance.now();
  const env = {
    H: T.height,
    L: STATE.L,
    C: STATE.C,
    S: W.forest?.site,
    world: W,
    props: W.forest?.props || [],
    trees: W.forest?.trees || [],
  };
  for (const e of EXT) if (e.history) e.history(M, env);
  const n = M.n,
    P = { ...HIST };
  for (const k in HIST) if (o[k] != null) P[k] = o[k];
  (W.tunables ||= {}).hist = P;
  const A = T.hf.nearAux,
    AN = 2048,
    ats = 96 / AN;
  for (let i = 0; i < AN * AN; i++) A[i * 4 + 1] = 0;
  const D = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      D[k * 2] = M.h[k];
      D[k * 2 + 1] = Math.min(1, Math.max(M.comp[k] * 0.6, M.rough[k]));
      if (M.dirt[k] > 0) {
        const q = (((M.z0 + (j + 0.5) * M.ts + 48) / ats) | 0) * AN + (((M.x0 + (i + 0.5) * M.ts + 48) / ats) | 0),
          v = Math.min(255, M.dirt[k] * 255);
        if (v > A[q * 4 + 1]) A[q * 4 + 1] = v;
      }
    }
  const src = device.createTexture({ size: [n, n], format: 'rg32float', usage: 6 });
  device.queue.writeTexture({ texture: src }, D, { bytesPerRow: n * 8 }, [n, n]);
  const mips = Math.min(8, Math.log2(n) | 0);
  const tex = device.createTexture({
    size: [n, n],
    format: 'rgba16float',
    mipLevelCount: mips,
    usage: 4 | 8 | 16,
    label: 'history',
  });
  const pipe = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, DER, 'histDer'), entryPoint: 'der' },
  });
  const hl = Math.hypot(sun[0], sun[2]),
    rise = Math.max(0.2, (sun[1] / hl) * (o.rise ?? 1.6));
  const pb = device.createBuffer({ size: 32, usage: 0x48 });
  device.queue.writeBuffer(pb, 0, new Float32Array([M.ts, 0, 0, 0, sun[0] / hl, sun[2] / hl, rise, 0]));
  const enc = device.createCommandEncoder(),
    pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [src.createView(), tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), { buffer: pb }].map(
        (resource, binding) => ({ binding, resource }),
      ),
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
  pass.end();
  generateMips(device, tex, enc);
  device.queue.submit([enc.finish()]);
  const ub = device.createBuffer({ size: 80, usage: 0x48 }),
    U = new Float32Array(20);
  const update = () => {
    U.set([M.x0, M.z0, 1 / M.size, M.ts, P.relief, P.shadow, P.cavity, P.rough, P.dirt, P.sky, P.geo, P.calm]);
    device.queue.writeBuffer(ub, 0, U);
  };
  update();
  console.log('history', (performance.now() - t0) | 0, 'ms');
  return {
    tex,
    ub,
    update,
    map: M,
    lod: () => {
      const x0 = Math.min(cache.x0, M.x0),
        z0 = Math.min(cache.z0, M.z0),
        x1 = Math.max(cache.x0 + cache.nx * cache.cell, M.x0 + M.size),
        z1 = Math.max(cache.z0 + cache.nz * cache.cell, M.z0 + M.size);
      const cell = 0.1,
        nx = Math.ceil((x1 - x0) / cell),
        nz = Math.ceil((z1 - z0) / cell),
        fin = new Float32Array(nx * nz);
      for (let j = 0; j < cache.nz; j += 2)
        for (let i = 0; i < cache.nx; i += 2)
          if (Math.abs(cache.final[j * cache.nx + i]) > 0.012)
            fin[
              (((cache.z0 + j * cache.cell - z0) / cell) | 0) * nx + (((cache.x0 + i * cache.cell - x0) / cell) | 0)
            ] = 1;
      const th = o.lodMin ?? 0.015;
      for (let j = 0; j < n; j += 3)
        for (let i = 0; i < n; i += 3)
          if (Math.abs(M.h[j * n + i]) > th)
            fin[(((M.z0 + j * M.ts - z0) / cell) | 0) * nx + (((M.x0 + i * M.ts - x0) / cell) | 0)] = 1;
      const F = lodField({ x0, z0, nx, nz, cell, final: fin, step: 1 }, impact);
      return F;
    },
    code(s) {
      for (const [a, b] of EDITS) {
        if (!s.includes(a)) {
          console.warn('history splice missing', a);
          return apply(s);
        }
      }
      for (const [a, b] of EDITS) s = s.replace(a, () => b);
      return apply(s);
    },
  };
}
