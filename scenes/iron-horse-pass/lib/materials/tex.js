//
//
//
export const TILE_N = 1024,
  TILE_MIPS = 11;

const GEN_LIB = /*wgsl*/ `
struct MatTexel { col: vec3f, h: f32, aux: f32 };
struct MatRaw { a: vec4f, b: vec4f };
fn mgW(c: vec2f, per: vec2f, sd: f32) -> vec2f { return c - per * floor(c / per) + vec2f(sd * 131.0, sd * 71.0); }
// periodic value noise; f = cells per tile
fn mgN(uv: vec2f, f: vec2f, sd: f32) -> f32 { let p = uv * f; let i = floor(p); var t = p - i; t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  return mix(mix(matH2(mgW(i, f, sd)), matH2(mgW(i + vec2f(1, 0), f, sd)), t.x), mix(matH2(mgW(i + vec2f(0, 1), f, sd)), matH2(mgW(i + 1.0, f, sd)), t.x), t.y); }
fn mgG1(c: vec2f, f: vec2f, sd: f32, d: vec2f) -> f32 { let a = matH2(mgW(c, f, sd)) * 6.2831853; return dot(vec2f(cos(a), sin(a)), d); }
// periodic gradient noise about -1..1
fn mgG(uv: vec2f, f: vec2f, sd: f32) -> f32 { let p = uv * f; let i = floor(p); let t = p - i; let u = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  return 1.4 * mix(mix(mgG1(i, f, sd, t), mgG1(i + vec2f(1, 0), f, sd, t - vec2f(1, 0)), u.x), mix(mgG1(i + vec2f(0, 1), f, sd, t - vec2f(0, 1)), mgG1(i + 1.0, f, sd, t - 1.0), u.x), u.y); }
// periodic fbm about -1..1, at most 10 octaves
fn mgF(uv: vec2f, f0: vec2f, oct: i32, gain: f32, sd: f32) -> f32 { var s = 0.0; var a = 0.5; var f = f0; var tot = 0.0;
  for (var i = 0; i < 10; i++) { if (i >= oct) { break; } s += a * mgG(uv, f, sd + f32(i)); tot += a; a *= gain; f *= 2.0; } return s / tot; }
// periodic cells (F1, F2, id, id2)
fn mgC(uv: vec2f, f: vec2f, jit: f32, sd: f32) -> vec4f { let p = uv * f; let i = floor(p); let t = p - i; var a = 9.0; var b = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2f(f32(x), f32(y)); let h = matH2v(mgW(i + o, f, sd)); let d = o + 0.5 + (h.xy - 0.5) * jit - t; let l = dot(d, d);
    if (l < a) { b = a; a = l; id = vec2f(h.z, fract(h.x * 7.31 + h.y * 3.17)); } else if (l < b) { b = l; } } }
  return vec4f(sqrt(a), sqrt(b), id); }
// same, returning offset from the cell centre (dx, dy, F1, id)
fn mgCO(uv: vec2f, f: vec2f, jit: f32, sd: f32) -> vec4f { let p = uv * f; let i = floor(p); let t = p - i; var a = 9.0; var r = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2f(f32(x), f32(y)); let h = matH2v(mgW(i + o, f, sd)); let d = t - (o + 0.5 + (h.xy - 0.5) * jit); let l = dot(d, d);
    if (l < a) { a = l; r = vec4f(d, sqrt(l), h.z); } } } return r; }
`;

const size2 = (t) => (Array.isArray(t.size) ? t.size : [t.size, t.size]);
const f = (x) => (+x).toFixed(5);

export function tileConsts(tiles) {
  return tiles
    .map((t, i) => `const MAT_T_${t.key} = ${i}; const MAT_TS_${t.key} = vec2f(${size2(t).map(f)});`)
    .join('\n');
}

//
export function sampleWGSL(tiles, bind) {
  const K = Math.max(tiles.length, 1);
  const info = (tiles.length ? tiles : [{ size: 1 }])
    .map((t) => {
      const [w, h] = size2(t);
      return `vec4f(${f(1 / w)}, ${f(1 / h)}, ${f(t.slope || 2)}, 1.0)`;
    })
    .join(',');
  let code = `
const MAT_TEX = ${bind ? 'true' : 'false'};
${tileConsts(tiles)}
var<private> matTI: array<vec4f, ${K}> = array<vec4f, ${K}>(${info});
fn matSNone() -> MatS { return MatS(vec3f(1.0), 0.5, vec2f(0.0), 0.5, 0.0); }
fn matSMix(a: MatS, b: MatS, k: f32) -> MatS { return MatS(mix(a.col, b.col, k), mix(a.h, b.h, k), mix(a.g, b.g, k), mix(a.aux, b.aux, k), mix(a.v, b.v, k)); }
`;
  if (!bind) {
    //
    const lo = tiles.map((t, i) => (t.lo ? `case ${i}: { return ${t.lo}(uv, m.px); }` : '')).join('\n');
    code += `
fn matS(t: i32, uv: vec2f, m: MatIn) -> MatS {
  ${lo ? `switch (t) { ${lo} default: {} }` : ''}
  let I = matTI[t]; let per = 1.0 / I.x; let k = saturate(per / m.px / 24.0 - 0.5);
  if (k <= 0.0) { return matSNone(); }
  let a = noise3(vec3f(uv * I.xy * 1.7, f32(t) * 0.137));
  return MatS(vec3f(1.0 + (a.y - 0.5) * 0.7 * k), mix(0.5, saturate((a.y - 0.5) * 1.8 + 0.5), k), (a.xz - 0.5) * 0.5 * I.z * 0.5 * k, mix(0.5, a.x, k), 0.0);
}
fn matSHex(t: i32, uv: vec2f, m: MatIn) -> MatS { return matS(t, uv, m); }
fn matRawD(t: i32, uv: vec2f, e: vec2f, second: i32) -> vec4f { return noise3(vec3f(uv * 1.3, f32(t + second) * 0.21)); }
fn matRaw(t: i32, uv: vec2f, m: MatIn, second: i32) -> vec4f { return noise3(vec3f(uv * 1.3, f32(t + second) * 0.21)); }
`;
    return code;
  }
  const T = bind.tex,
    S = bind.smp;
  code += `
${bind.decl || ''}
const matTN = ${f(TILE_N)};
// derivatives of uv for the pixel, stretched along the view on grazing surfaces
struct MatD { x: vec2f, y: vec2f };
fn matDeriv(m: MatIn, sc: vec2f) -> MatD {
  let vq = matQ(m, normalize(frame.camPos.xyz - m.p)); let nv = max(abs(dot(vq, m.qn)), 0.1);
  let a = matPx(m.p); let b = a / nv; let F = matFace(m);
  var d = vec2f(dot(vq, F.u), dot(vq, F.v)); let l = length(d); d = select(vec2f(1, 0), d / l, l > 1e-4);
  return MatD(d * min(b, a * 6.0) * sc, vec2f(-d.y, d.x) * a * sc);
}
fn matDec(A: vec4f, B: vec4f, sl: f32) -> MatS { let g = (B.xy * 255.0 - 128.0) / 127.0 * sl; let mo = B.w * 2.0 * sl * sl; return MatS(A.rgb * 4.0, B.z, g, A.a, max(mo - dot(g, g), 0.0) * 0.5); }
fn matTap(t: i32, uv: vec2f, d: MatD, sl: f32) -> MatS {
  return matDec(textureSampleGrad(${T}, ${S}, uv, t * 2, d.x, d.y), textureSampleGrad(${T}, ${S}, uv, t * 2 + 1, d.x, d.y), sl);
}
// uv in metres
fn matS(t: i32, uv: vec2f, m: MatIn) -> MatS { let I = matTI[t]; return matTap(t, uv * I.xy, matDeriv(m, I.xy), I.z); }
// raw tiles: uv in repeats
fn matRaw(t: i32, uv: vec2f, m: MatIn, second: i32) -> vec4f { let I = matTI[t]; let d = matDeriv(m, I.xy); return textureSampleGrad(${T}, ${S}, uv, t * 2 + second, d.x, d.y); }
// one layer of any tile with an explicit square footprint e in repeats; cheapest tap
fn matRawD(t: i32, uv: vec2f, e: vec2f, second: i32) -> vec4f { return textureSampleGrad(${T}, ${S}, uv, t * 2 + second, vec2f(e.x, 0.0), vec2f(0.0, e.y)); }
// stochastic hex tiling with height-sharpened blend; varr-preserving for colour
fn matSHex(t: i32, uv0: vec2f, m: MatIn) -> MatS {
  let I = matTI[t]; let uv = uv0 * I.xy; let d = matDeriv(m, I.xy);
  let u = uv * 2.2; let s = vec2f(u.x - 0.57735 * u.y, 1.1547 * u.y); let i = floor(s); let fr = s - i; let z = 1.0 - fr.x - fr.y;
  var w: vec3f; var c0: vec2f; var c1: vec2f; var c2: vec2f;
  if (z > 0.0) { w = vec3f(z, fr.y, fr.x); c0 = i; c1 = i + vec2f(0, 1); c2 = i + vec2f(1, 0); } else { w = vec3f(-z, 1.0 - fr.y, 1.0 - fr.x); c0 = i + 1.0; c1 = i + vec2f(1, 0); c2 = i + vec2f(0, 1); }
  w = w * w; w = w * w;
  let a = matTap(t, uv + matH2v(c0).xy, d, I.z);
  if (w.x > 0.97) { return a; }
  let b = matTap(t, uv + matH2v(c1).xy, d, I.z);
  if (w.y > 0.97) { return b; }
  let c = matTap(t, uv + matH2v(c2).xy, d, I.z);
  w *= vec3f(a.h, b.h, c.h) + 0.3; w /= (w.x + w.y + w.z);
  let norm = inverseSqrt(dot(w, w));
  let col = 1.0 + ((a.col - 1.0) * w.x + (b.col - 1.0) * w.y + (c.col - 1.0) * w.z) * norm;
  return MatS(max(col, vec3f(0.0)), a.h * w.x + b.h * w.y + c.h * w.z, (a.g * w.x + b.g * w.y + c.g * w.z) * norm, a.aux * w.x + b.aux * w.y + c.aux * w.z, a.v * w.x + b.v * w.y + c.v * w.z);
}
`;
  return code;
}

function genCode(noise, lib, t) {
  const [w, h] = size2(t),
    sl = t.slope || 2;
  return `${noise}\n${GEN_LIB}\nconst mgSize = vec2f(${f(w)}, ${f(h)});\n${lib}\n${t.gen}\n
@group(0) @binding(0) var oA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var oB: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${f(TILE_N)};
  ${
    t.raw
      ? `let r = matGenRaw(uv); textureStore(oA, g.xy, r.a); textureStore(oB, g.xy, r.b);`
      : `let r = matGen(uv); textureStore(oA, g.xy, vec4f(r.col, r.aux)); textureStore(oB, g.xy, vec4f(r.h, ${f((t.depth || 0) / (w / TILE_N))}, ${f((t.depth || 0) / (h / TILE_N))}, ${f(sl)}));`
  }
}`;
}
const PACK = /*wgsl*/ `
@group(0) @binding(0) var iA: texture_2d<f32>; @group(0) @binding(1) var iB: texture_2d<f32>;
@group(0) @binding(2) var oA: texture_storage_2d<rgba8unorm, write>; @group(0) @binding(3) var oB: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(4) var<uniform> U: vec4f;
fn H(c: vec2i) -> f32 { return textureLoad(iB, (c + ${TILE_N}) % ${TILE_N}, 0).x; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy); let A = textureLoad(iA, c, 0); let B = textureLoad(iB, c, 0);
  if (U.x > 0.5) { textureStore(oA, c, A); textureStore(oB, c, B); return; }
  let sl = max(B.w, 1e-3);
  let gx = (H(c + vec2i(1, 0)) - H(c - vec2i(1, 0))) * 0.5 * B.y; let gy = (H(c + vec2i(0, 1)) - H(c - vec2i(0, 1))) * 0.5 * B.z;
  let s = clamp(vec2f(gx, gy) / sl, vec2f(-1.0), vec2f(1.0));
  textureStore(oA, c, vec4f(saturate(A.rgb / 4.0), saturate(A.a)));
  textureStore(oB, c, vec4f((s * 127.0 + 128.0) / 255.0, saturate(B.x), dot(s, s) * 0.5));
}`;
const MIP = /*wgsl*/ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; } let c = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2i(1, 0), 0) + textureLoad(src, c + vec2i(0, 1), 0) + textureLoad(src, c + vec2i(1, 1), 0)));
}`;

async function pipe(dev, code, label) {
  const module = dev.createShaderModule({ code, label });
  const e = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length) {
    const L = code.split('\n');
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 4)
          .map((x) => `${x.message} | ${L[x.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return dev.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'main' } });
}

export async function bakeTiles(dev, noise, tiles) {
  const layers = Math.max(2, tiles.length * 2);
  const tex = dev.createTexture({
    label: 'materials',
    size: [TILE_N, TILE_N, layers],
    format: 'rgba8unorm',
    mipLevelCount: TILE_MIPS,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.STORAGE_BINDING |
      GPUTextureUsage.COPY_SRC |
      GPUTextureUsage.COPY_DST,
  });
  const sampler = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const ready = tiles.length
    ? (async () => {
        const [pack, mip, ...gens] = await Promise.all([
          pipe(dev, PACK, 'matpack'),
          pipe(dev, MIP, 'matmip'),
          ...tiles.map((t) => pipe(dev, genCode(noise, t.lib || '', t), 'tile ' + t.key)),
        ]);
        const tmp = () =>
          dev.createTexture({
            size: [TILE_N, TILE_N],
            format: 'rgba16float',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
          });
        const a = tmp(),
          b = tmp(),
          av = a.createView(),
          bv = b.createView();
        const uni = (v) => {
          const u = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          dev.queue.writeBuffer(u, 0, new Float32Array([v, 0, 0, 0]));
          return { buffer: u };
        };
        const U = [uni(0), uni(1)];
        const view = (l, m) =>
          tex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
        const run = (e, P, res, n) => {
          const c = e.beginComputePass();
          c.setPipeline(P);
          c.setBindGroup(
            0,
            dev.createBindGroup({
              layout: P.getBindGroupLayout(0),
              entries: res.map((resource, binding) => ({ binding, resource })),
            }),
          );
          c.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
          c.end();
        };
        for (let i = 0; i < tiles.length; i++) {
          const e = dev.createCommandEncoder();
          run(e, gens[i], [av, bv], TILE_N);
          run(e, pack, [av, bv, view(i * 2, 0), view(i * 2 + 1, 0), U[tiles[i].raw ? 1 : 0]], TILE_N);
          for (let l = 0; l < 2; l++)
            for (let m = 1; m < TILE_MIPS; m++)
              run(e, mip, [view(i * 2 + l, m - 1), view(i * 2 + l, m)], Math.max(1, TILE_N >> m));
          dev.queue.submit([e.finish()]);
          if (i % 3 === 2) await dev.queue.onSubmittedWorkDone();
        }
        await dev.queue.onSubmittedWorkDone();
        a.destroy();
        b.destroy();
      })()
    : Promise.resolve();
  ready.catch(() => {});
  return {
    view: tex.createView({ dimension: '2d-array' }),
    sampler,
    texture: tex,
    layers,
    size: TILE_N,
    ready,
    dispose: () => tex.destroy(),
  };
}
