import { farLoad } from '../../invertfar/far.js';

import { createBuffer } from '../../engine/gpu.js';
import { swapStacks } from '../../stonefx/stacks.js';
import { unpackAB } from '../../engine/zstd.js';
import { decodedAsset as __slDecodeAsset } from '../../engine/speed-load-cache.js';

export const VSTRIDE = 24;

function decode(buf) {
  const dv = new DataView(buf),
    u8 = new Uint8Array(buf);
  const nm = dv.getUint32(0, true),
    nH = dv.getUint32(4, true),
    nC = dv.getUint32(8, true);
  let o = 16;
  const heads = [];
  let NV = 0,
    NT = 0,
    NC = 0;
  for (let m = 0; m < nm; m++) {
    const h = {
      kind: dv.getUint32(o, true),
      nv: dv.getUint32(o + 4, true),
      nt: dv.getUint32(o + 8, true),
      nc: dv.getUint32(o + 12, true),
      lo: [dv.getFloat32(o + 16, true), dv.getFloat32(o + 20, true), dv.getFloat32(o + 24, true)],
      step: dv.getFloat32(o + 28, true),
    };
    o += 32;
    h.cl = new Float32Array(buf.slice(o, o + h.nc * 32));
    o += h.nc * 32;
    const n = dv.getUint32(o, true);
    h.at = o + 4;
    o += 4 + ((n + 3) & ~3);
    h.v0 = NV;
    h.t0 = NT;
    h.c0 = NC;
    NV += h.nv;
    NT += h.nt;
    NC += h.nc;
    heads.push(h);
  }
  const vb = new ArrayBuffer(NV * VSTRIDE),
    F = new Float32Array(vb),
    B = new Uint8Array(vb),
    S = new Int8Array(vb);
  const I = new Uint32Array(NT * 3),
    CL = new Float32Array(NC * 12),
    CU = new Uint32Array(CL.buffer);
  for (const h of heads) {
    let p = h.at;
    const varint = () => {
      let r = 0,
        s = 0,
        b;
      do {
        b = u8[p++];
        r |= (b & 127) << s;
        s += 7;
      } while (b & 128);
      return r >>> 0;
    };
    const q = [0, 0, 0];
    for (let i = 0; i < h.nv; i++)
      for (let k = 0; k < 3; k++) {
        const z = varint();
        q[k] += (z >>> 1) ^ -(z & 1);
        F[(h.v0 + i) * 6 + k] = h.lo[k] + q[k] * h.step;
      }
    let hw = 0;
    for (let i = 0; i < h.nt * 3; i++) {
      const v = hw - varint();
      if (v === hw) hw++;
      I[h.t0 * 3 + i] = v + h.v0;
    }
    const nv = h.nv,
      a = p + nv * 2;
    for (let i = 0; i < nv; i++) {
      let x = u8[p + i * 2] / 127.5 - 1,
        z = u8[p + i * 2 + 1] / 127.5 - 1;
      const y = 1 - Math.abs(x) - Math.abs(z);
      if (y < 0) {
        const X = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
          Z = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
        x = X;
        z = Z;
      }
      const l = 127 / Math.hypot(x, y, z),
        b = (h.v0 + i) * 24;
      S[b + 12] = Math.round(x * l);
      S[b + 13] = Math.round(y * l);
      S[b + 14] = Math.round(z * l);
      S[b + 15] = u8[a + nv * 5 + i] >> 1;
      B[b + 16] = u8[a + i];
      B[b + 17] = u8[a + nv + i];
      B[b + 18] = u8[a + nv * 2 + i];
      B[b + 19] = u8[a + nv * 3 + i];
      B[b + 20] = u8[a + nv * 4 + i];
    }
    for (let c = 0; c < h.nc; c++) {
      const d = (h.c0 + c) * 12;
      CL.set(h.cl.subarray(c * 8, c * 8 + 8), d);
      CU[d + 8] = (h.t0 + c * 128) * 3;
      CU[d + 9] = Math.min(128, h.nt - c * 128) * 3;
      CU[d + 10] = h.kind === 0 ? 0 : 1;
    }
  }
  const inst = new Float32Array(buf.slice(o, o + (nH + nC) * 48));
  o += (nH + nC) * 48;
  const t16 = new Int16Array(buf.slice(o, o + 512 * 512 * 2)),
    top = new Float32Array(512 * 512);
  for (let i = 0; i < top.length; i++) top[i] = t16[i] / 10;
  return {
    heads,
    vb: B,
    F,
    I,
    CL,
    CU,
    NC,
    NV,
    NT,
    heroInst: inst.subarray(0, nH * 12),
    coastInst: inst.subarray(nH * 12),
    top,
  };
}

function attachHeight(d) {
  const top = d.top;
  d.height = (x, z) => {
    const u = (x + 1536) / 6 - 0.5,
      v = (z + 1536) / 6 - 0.5;
    if (u < 0 || v < 0 || u >= 511 || v >= 511) return -50;
    const i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * 512 + i;
    return (top[k] * (1 - fu) + top[k + 1] * fu) * (1 - fv) + (top[k + 512] * (1 - fu) + top[k + 513] * fu) * fv;
  };
  return d;
}

export async function decodeCragAsset(buf) {
  return decode(await unpackAB(buf));
}

export async function buildCragAsset(buf) {
  const D = await farLoad(await swapStacks(decode(await unpackAB(buf))));
  const count = globalThis.FAR?.count;
  if (count === undefined) throw new Error('far stacks not built');
  return { ...D, farCount: count };
}

let cache = null;
export function loadCrag() {
  return (globalThis.__farLoad ||= Promise.resolve(
    (cache ||= __slDecodeAsset(
      'modules/crag/data.js',
      'buildCragAsset',
      new URL('../../../assets/crag.bin', import.meta.url),
      decodeCragAsset,
    ).then((d) => {
      if (d.farCount === undefined) return swapStacks(attachHeight(d)).then(farLoad);
      globalThis.FAR.count = d.farCount;
      delete d.farCount;
      return attachHeight(d);
    })),
  ));
}

export function dropCrag() {
  cache = null;
  globalThis.__farLoad = null;
}

let cragTexBmpP = null;
export async function cragTexture(ctx) {
  if (ctx.services.cragTex) return ctx.services.cragTex;
  cragTexBmpP ||= fetch(new URL('../../../assets/cragtex.webp', import.meta.url))
    .then((r) => r.blob())
    .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  const bmp = await cragTexBmpP;
  const d = ctx.device;
  if (ctx.services.cragTex) return ctx.services.cragTex;
  const t = d.createTexture({
    label: 'cragTex',
    size: [512, 512, 4],
    format: 'rgba8unorm',
    mipLevelCount: 10,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  for (let l = 0; l < 4; l++) {
    d.queue.copyExternalImageToTexture(
      { source: bmp, origin: [0, l * 512] },
      { texture: t, origin: [0, 0, l], premultipliedAlpha: false },
      [512, 512, 1],
    );
  }
  const enc = d.createCommandEncoder();
  ctx.engine.mipGen.generate(enc, t, 4);
  d.queue.submit([enc.finish()]);
  return (ctx.services.cragTex = { tex: t, view: t.createView({ dimension: '2d-array' }) });
}
export { createBuffer };
