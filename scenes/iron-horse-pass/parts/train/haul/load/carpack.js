//
import * as AT from '../core/atlas.js';
import * as TM from '../core/texmeta.js';
import { setRoute, settings, loadLess, fill, mipTexture, levelsOf, bytesOf, saved, texStats } from './texload.js';
import { rewrite, call, close } from './wgsl.js';

const NAME = 'huCar';
let pack = null; //

/*                                                                                    */
export function packed(code, { n0, P }) {
  const shift = n0 - P;
  //
  const f0 = code.search(/\bfn huCarAt\s*\(/),
    b0 = f0 < 0 ? -1 : code.indexOf('{', f0),
    b1 = b0 < 0 ? -1 : close(code, b0);
  const body = b1 < 0 ? '' : code.slice(b0, b1 + 1);
  const own =
    /\blet l = ci \* 2;/.test(body) &&
    (code.slice(f0, b1).match(/\b(?:let|var|const)\s+l\b|[(,]\s*l\s*:/g) || []).length === 1;
  let any = false,
    smp = null,
    count = 0;
  const one = (inside) => (k, A) => {
    if (k !== 'textureSampleLevel' || (smp && smp !== A[1])) return null;
    smp = A[1];
    count++;
    const [, s, uv, L, lod] = A,
      lit = /^(\d+)i?\s*(?:\+|$)/.exec(L);
    if (lit && +lit[1] >= n0)
      return call(k, [NAME, s, uv, +lit[1] - shift + L.slice(lit[1].length).replace(/^i/, ''), lod]);
    if (inside && /^l(\s*\+\s*1)?$/.test(L)) return `hldCarA(${uv}, ${L}, ${lod})`;
    any = true;
    return `hldCarX(${uv}, ${L}, ${lod})`;
  };
  const parts = own
    ? [
        rewrite(code.slice(0, b0), NAME, one(false)),
        rewrite(body, NAME, one(true)),
        rewrite(code.slice(b1 + 1), NAME, one(false)),
      ]
    : [rewrite(code, NAME, one(false))];
  const out = parts.includes(null) ? null : parts.join('');
  if (out == null || !count) return null;
  const at = `(uv * 0.5 + vec2f(f32(l & 1), f32((l >> 1u) & 1)) * 0.5)`;
  return (
    out +
    `\nfn hldCarA(uv: vec2f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(${NAME}, ${smp}, ${at}, l >> 2u, max(lod - 1.0, 0.0)); }\n` +
    (any
      ? `fn hldCarX(uv: vec2f, l: i32, lod: f32) -> vec4f { let a = l < ${n0}; return textureSampleLevel(${NAME}, ${smp}, select(uv, ${at}, a), select(l - ${shift}, l >> 2u, a), select(lod, max(lod - 1.0, 0.0), a)); }\n`
      : '')
  );
}

/*                                       */
export const common = (code) => (pack && packed(code, pack)) || code;

function carAtlas(dev, imgs, maxL, probe) {
  const w = imgs[0].width,
    h = imgs[0].height,
    n0 = (AT.ATLAS_CARS?.length || 0) * 2,
    n = levelsOf(w, h, maxL);
  pack = null;
  if (!settings().ao || !probe || !n0 || imgs.length < n0 || (w | h) & 15) return null;
  const L = { n0, P: Math.ceil(n0 / 4) };
  let code;
  try {
    code = probe();
  } catch {
    return null;
  }
  if (!code || !packed(code, L)) {
    texStats.car = 'whole (reads not recognised)';
    return null;
  }
  const total = L.P + imgs.length - n0,
    tex = mipTexture(dev, w, h, total, n),
    hw = w >> 1,
    hh = h >> 1;
  for (let i = n0; i < imgs.length; i++) {
    dev.queue.copyExternalImageToTexture({ source: imgs[i] }, { texture: tex, origin: [0, 0, i - n0 + L.P] }, [w, h]);
    imgs[i].close?.();
    texStats.layers++;
  }
  const jobs = imgs.slice(0, n0).map((im, i) => ({ im, at: [(i & 1) * hw, ((i >> 1) & 1) * hh, i >> 2] }));
  fill(dev, tex, jobs, 1);
  pack = L;
  saved(bytesOf(w, h, imgs.length, n) - bytesOf(w, h, total, n));
  texStats.car = `${imgs.length} -> ${total} layers`;
  return tex;
}

function material(dev, imgs, maxL) {
  const w = imgs[0].width,
    max = settings().tex;
  let k = 0;
  if (max > 0) while (w >> k > max && w >> (k + 1) >= 64) k++;
  texStats.tex = `${w} -> ${w >> k}`;
  return loadLess(dev, imgs, k, maxL);
}

setRoute((dev, imgs, maxL, probe) => {
  if (!imgs) {
    pack = null;
    return null;
  }
  const w = imgs[0]?.width,
    h = imgs[0]?.height;
  if (!w || imgs.some((i) => !i || i.width !== w || i.height !== h)) return null;
  if (w === AT.AW && h === AT.AH) return carAtlas(dev, imgs, maxL, probe);
  if (w === h && TM.TEX && imgs.length === TM.TEX.length * 2 && maxL >= 99) return material(dev, imgs, maxL);
  return null;
});
