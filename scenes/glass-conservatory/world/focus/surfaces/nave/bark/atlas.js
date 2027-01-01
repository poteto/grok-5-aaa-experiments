import { fullscreenPipeline, tex, mipGenerator } from '../../../../../engine/gpu.js';
import { SKIN } from './skin.js';
import { ahead, take } from '../../../../../fast/cpu/early.js';

const url = (f) => new URL(`../../../../../assets/focus/surfaces/b/nave/bark/${f}`, import.meta.url);
async function bitmap(f) {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error('missing ' + f);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
export async function loadBin() {
  const r = await fetch(url('skin.bin'));
  if (!r.ok) throw new Error('missing skin.bin');
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const sheets = () => Promise.all(['skin0.jpg', 'skin0a.jpg', 'skin1.jpg', 'skin1a.jpg'].map(bitmap));
export const loadSheets = () => take('bark:sheets', sheets);
export const aheadSheets = () => ahead('bark:sheets', sheets);

export const SHEET = [2 * (SKIN.W + 2 * SKIN.PAD), SKIN.H + 2 * SKIN.PAD];
export function layout(w, h) {
  const y0 = Math.ceil(h / 128) * 128 + 64;
  return { W: Math.max(2048, w), H: Math.ceil((y0 + SHEET[1]) / 64) * 64, y0, w, h };
}

export function compose(d, old, sheets, Lo) {
  const U = GPUTextureUsage,
    F = 'rgba8unorm',
    tmp = [];
  const up = (bm) => {
    const t = tex(d, bm.width, bm.height, F, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: bm }, { texture: t }, [bm.width, bm.height]);
    tmp.push(t);
    return t;
  };
  const pipe = fullscreenPipeline(
    d,
    `@group(0) @binding(0) var o: texture_2d<f32>;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var b: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f { let p = vec2i(i.pos.xy);
  if (p.y < ${Lo.y0 - 32}) { return textureLoad(o, clamp(p, vec2i(0), vec2i(${Lo.w - 1}, ${Lo.h - 1})), 0); }
  let q = clamp(p - vec2i(0, ${Lo.y0}), vec2i(0), vec2i(${SHEET[0] - 1}, ${SHEET[1] - 1}));
  return vec4f(textureLoad(a, q, 0).rgb, textureLoad(b, q, 0).r);
}`,
    F,
    { label: 'nave_bark_atlas' },
  );
  const e = d.createCommandEncoder(),
    mips = Math.floor(Math.log2(Math.max(Lo.W, Lo.H))) + 1;
  const out = old.map((o, k) => {
    const t = tex(d, Lo.W, Lo.H, F, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { mips, label: 'nave_bark' + k });
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [o, up(sheets[k * 2]), up(sheets[k * 2 + 1])].map((x, binding) => ({
        binding,
        resource: x.createView(),
      })),
    });
    const p = e.beginRenderPass({
      colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
    return t;
  });
  d.queue.submit([e.finish()]);
  for (const t of out) mipGenerator(d)(t, F);
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.forEach((t) => t.destroy());
    sheets.forEach((b) => b.close());
  });
  return out;
}

function args(s, i) {
  const A = [];
  let d = 0,
    st = i + 1;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '(') d++;
    else if (c === ')') {
      if (--d === 0) {
        A.push(s.slice(st, j).trim());
        return [A, j];
      }
    } else if (c === ',' && d === 1) {
      A.push(s.slice(st, j).trim());
      st = j + 1;
    }
  }
  return null;
}

export function remap(src, Lo) {
  const k = `vec2f(${(Lo.w / Lo.W).toFixed(6)}, ${(Lo.h / Lo.H).toFixed(6)})`;
  let out = '',
    last = 0;
  const re = /\b(texture\w+)\s*\(\s*matTex[01]\b/g;
  let m;
  while ((m = re.exec(src))) {
    const r = args(src, src.indexOf('(', m.index));
    if (!r) return null;
    const [A, end] = r;
    let c;
    if (m[1] === 'textureSampleGrad')
      c = `textureSampleGrad(${A[0]}, ${A[1]}, (${A[2]}) * ${k}, (${A[3]}) * ${k}, (${A[4]}) * ${k})`;
    else if (m[1] === 'textureSampleLevel') c = `textureSampleLevel(${A[0]}, ${A[1]}, (${A[2]}) * ${k}, ${A[3]})`;
    else if (m[1] === 'textureSample') c = `textureSample(${A[0]}, ${A[1]}, (${A[2]}) * ${k})`;
    else return null;
    out += src.slice(last, m.index) + c;
    last = end + 1;
    re.lastIndex = end + 1;
  }
  out += src.slice(last);
  const left = (src.match(/matTex[01]/g) || []).length - (src.match(/\btexture\w+\s*\(\s*matTex[01]\b/g) || []).length;
  return left ? null : out;
}
