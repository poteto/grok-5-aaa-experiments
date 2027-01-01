//
//
import { unpackSet } from '../kit.js';
import { WGSL, detailTile } from '../wall/material.js';
import { decodePiece, decodeCover } from './codec.js';
import { forestHook, plantInForest } from './trees.js';
export { plantInForest };
export const ASSET = 'terrain-flint-p4east.bin';
const SP = [null, 'spruce', 'fir', 'pine'];
export async function build(env) {
  const b = await env.load(ASSET);
  if (!b) return { role: 'free', pieces: [], cover: false };
  const { meshes, cov, spots, ...rest } = unpackSet(b);
  const set = { ...rest, role: 'wall', pieces: meshes.map(decodePiece), cover: decodeCover(cov) };
  if (!env.baking) {
    set.wgsl = WGSL;
    set.textures = [detailTile()];
    if (spots && env.ctx && !env.deferTrees)
      try {
        const T = [];
        for (let i = 0; i < spots.length; i += 7)
          T.push({
            x: spots[i],
            y: spots[i + 1],
            z: spots[i + 2],
            h: spots[i + 3],
            q: spots[i + 4],
            yaw: spots[i + 5],
            sp: SP[spots[i + 6]] || undefined,
            p4: true,
          });
        const m = await forestHook();
        if (m && !env.ctx.forest) plantInForest(m, T);
      } catch (e) {
        console.warn('p4east: trees unavailable', e);
      }
    async function __decImg(b, w, h) {
      const ty =
        b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
      const im = await createImageBitmap(new Blob([b], { type: ty }), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      im.close();
      return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
    }
    async function __decTiled(b, live, ca, cols, tw, th, w, h) {
      const out = new Uint8Array(w * h * 4);
      for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
      if (!live.length) return out;
      const px = await __decImg(b, tw, th);
      live.forEach((c, idx) => {
        const ox = (idx % cols) * w,
          oy = ((idx / cols) | 0) * h;
        for (let y = 0; y < h; y++) {
          const src = ((oy + y) * tw + ox) * 4,
            dst = y * w * 4 + c;
          for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
        }
      });
      return out;
    }
    async function __decSplit(rgbB, aB, ca, w, h) {
      if (aB) {
        const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
        for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
        return r;
      }
      const r = await __decImg(rgbB, w, h);
      if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
      return r;
    }
    await Promise.all(
      set.pieces.flatMap((P) =>
        P.atlas
          ? ['col', 'lit', 'nrm', 'aux']
              .filter((k) => P.atlas[k]?.kind)
              .map(async (k) => {
                const x = P.atlas[k];
                P.atlas[k] =
                  x.kind === 'c'
                    ? await __decSplit(x.rgb, x.a || null, x.ca, P.atlas.w, P.atlas.h)
                    : await __decTiled(x.b, x.live, x.ca, x.cols, x.tw, x.th, P.atlas.w, P.atlas.h);
              })
          : [],
      ),
    );
  }
  return set;
}
