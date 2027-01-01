import { createBuffer, storageBuffer } from '../../engine/gpu.js';
import { decompress } from '../../engine/zstd.js';
import { layout, bg, pipeC, submitWait } from './util.js';
import { ALB } from './shared.wgsl.js';
import { attachTransport } from './light-transport.js';
import { LAYOUT } from '../layout.js';

const f3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(4)).join(',')})`;

export function volWGSL(V) {
  return (
    /* wgsl */ `
const VLO = ${f3(V.lo)}; const VSIZE = ${f3(V.size)}; const VCELL = ${V.cell.toFixed(5)};
const VDIM = vec3i(${V.dim.join(',')}); const PDIM = vec3f(${V.pdim.join(',')}.0); const PCELL = ${(V.cell * V.K).toFixed(5)};
const WIND = vec2f(${LAYOUT.wind.map((v) => v.toFixed(3)).join(',')});
`.replace(`vec3f(${V.pdim.join(',')}.0)`, `vec3f(${V.pdim.map((v) => v + '.0').join(',')})`) +
    /* wgsl */ `
fn vuv(p: vec3f) -> vec3f { return (p - VLO) / VSIZE; }
fn inVol(u: vec3f) -> bool { return all(u > vec3f(0.0)) && all(u < vec3f(1.0)); }
fn slab(p: vec3f, f: f32) -> vec3f {
  var u = clamp(vuv(p), 0.5 / PDIM, 1.0 - 0.5 / PDIM);
  u.y = (u.y + f) / 6.0; return u;
}
fn cubeAt(t: texture_3d<f32>, p: vec3f, n: vec3f) -> vec4f {
  let w = n * n;
  return textureSampleLevel(t, sampClamp, slab(p, select(1.0, 0.0, n.x > 0.0)), 0.0) * w.x
       + textureSampleLevel(t, sampClamp, slab(p, select(3.0, 2.0, n.y > 0.0)), 0.0) * w.y
       + textureSampleLevel(t, sampClamp, slab(p, select(5.0, 4.0, n.z > 0.0)), 0.0) * w.z;
}
const SKY0 = 3.2; const SUN0 = 0.42;
fn skyRad(d: vec3f, rough: f32) -> vec3f {
  let c = textureSampleLevel(envCube, sampEnv, normalize(vec3f(d.x, max(d.y, 0.03), d.z)), rough * 8.0).rgb * frame.keyColor.w;
  return c / (1.0 + luminance(c) / 1.2);
}
fn seaRad(d: vec3f) -> vec3f { return skyRad(vec3f(d.x, 0.3 - d.y * 0.5, d.z), 0.8) * vec3f(0.32, 0.36, 0.38); }
`
  );
}

export const TRACE = /* wgsl */ `
fn occ(p: vec3f, l: f32) -> vec4f { return textureSampleLevel(voxT, sampClamp, vuv(p), l); }
fn march(o: vec3f, d: vec3f, tmax: f32, steps: i32, grow: f32) -> f32 {
  var t = 0.0;
  for (var i = 0; i < steps; i++) {
    let p = o + d * t;
    if (!inVol(vuv(p))) { return -1.0; }
    let l = min(log2(1.0 + t * grow), 3.0);
    let c = occ(p, l).r;
    if (c > mix(0.45, 0.16, saturate(l / 2.5))) { return t; }
    t += VCELL * mix(0.6, 1.0, saturate(l)) * exp2(l);
    if (t > tmax) { return -1.0; }
  }
  return -1.0;
}
fn vnormal(p: vec3f, l: f32) -> vec3f {
  let e = VCELL * exp2(l);
  let g = vec3f(occ(p - vec3f(e, 0, 0), l).r - occ(p + vec3f(e, 0, 0), l).r, occ(p - vec3f(0, e, 0), l).r - occ(p + vec3f(0, e, 0), l).r, occ(p - vec3f(0, 0, e), l).r - occ(p + vec3f(0, 0, e), l).r);
  return normalize(g + vec3f(0.0, 1e-4, 0.0));
}
fn voxAlbedo(v: vec4f) -> vec3f {
  let a = v.g / max(v.r, 1e-3); let gr = saturate(v.b / max(v.r, 1e-3));
  return a * mix(vec3f(1.04, 1.0, 0.95), vec3f(0.9, 1.0, 0.55), gr);
}
`;

const giUrl = (f) => new URL('../../../assets/prebake/' + f, import.meta.url).href;
const fetchZst = (f) =>
  fetch(giUrl(f)).then((r) => {
    if (!r.ok) throw new Error('missing ' + f);
    return r.arrayBuffer();
  });

export function prefetchGI(device) {
  return Promise.all([
    fetch(giUrl('gi-meta.json')).then((r) => {
      if (!r.ok) throw new Error('missing gi-meta.json');
      return r.json();
    }),
    fetchZst('gi-vox.zst'),
    fetchZst('gi-run.zst'),
    fetchZst('gi-wx.zst'),
  ]);
}

export async function buildGI(ctx, scene, rockHeight, lights, lamp, preP) {
  const d = ctx.device,
    t0 = performance.now(),
    T = GPUTextureUsage;
  const meta = await fetch(giUrl('gi-meta.json')).then((r) => {
    if (!r.ok) throw new Error('missing gi-meta.json');
    return r.json();
  });
  const V = meta.V;
  const [vx, vy, vz] = V.dim,
    [px, py, pz] = V.pdim,
    H0 = py * 6;
  const W = px * meta.cols,
    H = H0 * meta.rows;
  const MIPS = 5,
    U3 = T.TEXTURE_BINDING | T.COPY_DST;
  const voxT = d.createTexture({
    label: 'giVox',
    size: V.dim,
    dimension: '3d',
    format: 'rgba8unorm',
    mipLevelCount: MIPS,
    usage: U3,
  });
  const runT = d.createTexture({ label: 'giRun', size: V.dim, dimension: '3d', format: 'rgba8unorm', usage: U3 });
  const wxT = d.createTexture({ label: 'giWx', size: V.pdim, dimension: '3d', format: 'rgba8unorm', usage: U3 });
  const A0 = d.createTexture({
      label: 'giA',
      size: [1, 1, 1],
      dimension: '3d',
      format: 'rgba16float',
      usage: T.TEXTURE_BINDING,
    }),
    B0 = A0;
  const ready = (preP || prefetchGI(d)).then(([, voxZ, runZ, wxZ, aRgbBmp, aAlpBmp, bRgbBmp, bAlpBmp, pUnpack]) => {
    const voxU8 = decompress(new Uint8Array(voxZ));
    const runU8 = decompress(new Uint8Array(runZ));
    const wxU8 = decompress(new Uint8Array(wxZ));
    let off = 0;
    for (let m = 0; m < MIPS; m++) {
      const mw = Math.max(1, vx >> m),
        mh = Math.max(1, vy >> m),
        md = Math.max(1, vz >> m);
      const len = mw * mh * md * 4;
      d.queue.writeTexture(
        { texture: voxT, mipLevel: m },
        voxU8.subarray(off, off + len),
        { bytesPerRow: mw * 4, rowsPerImage: mh },
        [mw, mh, md],
      );
      off += len;
    }
    d.queue.writeTexture({ texture: runT }, runU8, { bytesPerRow: vx * 4, rowsPerImage: vy }, [vx, vy, vz]);
    d.queue.writeTexture({ texture: wxT }, wxU8, { bytesPerRow: px * 4, rowsPerImage: py }, [px, py, pz]);
    gi.bakeMs = performance.now() - t0;
  });
  ready.catch(() => {});
  const gi = {
    V,
    vox: voxT.createView(),
    A: A0.createView(),
    B: B0.createView(),
    wx: wxT.createView(),
    run: runT.createView(),
    baked: true,
    ready,
    voxMs: performance.now() - t0,
    bakeMs: 0,
    lights,
    bake() {},
    async revoxelize() {},
    rays: ctx.options.surfaceRays || [48, 64, 96],
  };
  attachTransport(ctx, gi, { lights, lamp });
  return gi;
}
