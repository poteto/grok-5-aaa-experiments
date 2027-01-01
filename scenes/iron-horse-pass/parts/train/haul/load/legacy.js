//
//
//
//
import * as K from '../../hero/kit.js';
import { readContainer } from '../../container.js';
import * as CL from '../../hero/carsLayout.js';
import { META } from '../../hero/freightMeta.js';
import BAKED from './baked.js';
import { empty, scan, merge, within, subset } from './needs.js';
import { loadWhole, fill, mipTexture, levelsOf, bytesOf, saved, loadOn, par, texStats } from './texload.js';
import { rewrite, call, close, fl } from './wgsl.js';

//
const print = (b) => {
  let h = b.length;
  for (let i = 0; i < 64; i++) h = (h * 31 + b[Math.floor((i * (b.length - 1)) / 63)]) >>> 0;
  return h + ':' + b.length;
};
const held = new Map();
const intercept = (bytes) => (held.size ? held.get(print(bytes)) : undefined);
const stubTex = (d) => ({
  d,
  width: d.size[0],
  height: d.size[1],
  depthOrArrayLayers: d.size[2] || 1,
  mipLevelCount: d.mipLevelCount || 1,
  createView: () => ({ stub: d }),
  destroy() {},
});
const stubDev = {
  createTexture: stubTex,
  queue: { copyExternalImageToTexture() {}, writeTexture() {}, writeBuffer() {} },
};
async function prime(M, ctx, images, over) {
  if (!K.haulDecode) return null;
  K.haulDecode.fn = intercept;
  const keys = images.map(print);
  const one = Promise.resolve(
    typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : { width: 1, height: 1, close() {} },
  );
  for (const k of keys) held.set(k, one);
  try {
    return await M.load(over || ctx, stubDev);
  } catch {
    return null;
  } finally {
    for (const k of keys) held.delete(k);
  }
}
const sections = (S, n) => Array.from({ length: n }, (_, i) => S(i, Uint8Array));
const layoutIs = (r, ids) =>
  r && r.bindings?.length === ids.length && ids.every((b, i) => r.bindings[i].layout.binding === b);
const sizeOf = (t) => bytesOf(t.width, t.height, t.depthOrArrayLayers, t.mipLevelCount);

//
//
//
const SIG = {
  textureSampleLevel: ['L', ', lod: f32', 'lod'],
  textureSampleGrad: ['G', ', gx: vec2f, gy: vec2f', 'gx, gy'],
  textureSample: ['S', '', ''],
};
const v2 = (x, y) => `vec2f(${fl(x)}, ${fl(y)})`;
function helper(R, kind, smp, plain) {
  const [tag, sig, rest] = SIG[kind],
    fn = `hld${tag}_${R.name}_${smp}`;
  const tail = rest ? ', ' + rest : '';
  let body;
  if (plain) body = `return ${kind}(${R.name}, ${smp}, uv, l${tail});`;
  else {
    const m = R.map,
      L = !m ? 'l' : m.length < 2 ? '0' : m.slice(1).reduce((e, l, i) => `select(${e}, ${i + 1}, l == ${l})`, '0');
    let uv = 'uv',
      g = tail,
      pre = '';
    if (R.crop) {
      const C = R.crop,
        k = v2(C.W / C.w, C.H / C.h),
        o = (p) => v2((p.to[0] - p.from[0]) / C.W, (p.to[1] - p.from[1]) / C.H);
      if (C.parts.length === 1) uv = `(uv + ${o(C.parts[0])}) * ${k}`;
      else {
        //
        let e = o(C.parts[0]);
        for (const p of C.parts.slice(1))
          e = `select(${e}, ${o(p)}, all(t >= ${v2(p.zone[0], p.zone[1])}) && all(t < ${v2(p.zone[2], p.zone[3])}))`;
        pre = `let t = uv * ${v2(C.W, C.H)}; let o = ${e}; `;
        uv = `(uv + o) * ${k}`;
      }
      if (kind === 'textureSampleGrad') g = `, gx * ${k}, gy * ${k}`;
    }
    body = `${pre}return ${kind}(${R.name}, ${smp}, ${uv}, ${L}${g});`;
  }
  return { fn, text: `fn ${fn}(uv: vec2f, l: i32${sig}) -> vec4f { ${body} }` };
}
/*                                                                     */
function redirect(code, R, seen) {
  return rewrite(code, R.name, (kind, A) => {
    if (!/^\w+$/.test(A[1])) return null;
    const h = helper(R, kind, A[1]);
    seen.set(h.fn, h.text);
    const L = /^\d+$|^i32\(\w+\)$/.test(A[3]) ? A[3] : `i32(${A[3]})`;
    return call(h.fn, [A[2], L, ...A.slice(4)]);
  });
}
/*                                                    */
export function undo(code, names) {
  let out = '',
    i = 0,
    m;
  const re = /fn hld([LGS])_([A-Za-z0-9]+)_([A-Za-z0-9]+)\(uv: vec2f, l: i32[^)]*\) -> vec4f \{/g;
  while ((m = re.exec(code))) {
    if (!names.includes(m[2])) continue;
    const b1 = close(code, m.index + m[0].length - 1);
    if (b1 < 0) return code;
    out +=
      code.slice(i, m.index) +
      helper(
        { name: m[2] },
        Object.keys(SIG).find((k) => SIG[k][0] === m[1]),
        m[3],
        true,
      ).text;
    i = re.lastIndex = b1 + 1;
  }
  return out + code.slice(i);
}

const HOOKS = ['help', 'pre', 'late', 'light', 'post'];
const PROBES = [false, true].map((far) => ({ far, loco: false, has: () => true, G: null, own: false, lit: false }));
const blank = (dev) =>
  dev.createTexture({
    size: [1, 1, 1],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });

/*                                                                                                                 */
async function upload(dev, imgs, keep, maxL = 99, crop = null, div = 1) {
  texStats.skipped += imgs.length - keep.length;
  if (!keep.length) return blank(dev);
  const im = await Promise.all(keep.map((i) => K.decodeImage(imgs[i])));
  if (!crop) return loadWhole(dev, im, maxL);
  const w = crop.w / div,
    h = crop.h / div,
    n = Math.min(levelsOf(w, h), crop.levels - Math.log2(div));
  const tex = mipTexture(dev, w, h, im.length, n);
  im.forEach((x, l) => {
    for (const p of crop.parts)
      dev.queue.copyExternalImageToTexture(
        { source: x, origin: [p.from[0] / div, p.from[1] / div] },
        { texture: tex, origin: [p.to[0] / div, p.to[1] / div, l] },
        [(p.from[2] - p.from[0]) / div, (p.from[3] - p.from[1]) / div],
      );
    x.close?.();
    texStats.layers++;
  });
  fill(dev, tex, []);
  return tex;
}

//
const G64 = 64,
  down = (v, g = G64) => Math.floor(v / g) * g,
  up = (v, g = G64) => Math.ceil(v / g) * g;
/*                                                                                             */
export function clothCrop(b) {
  if (!b || !(b[2] > b[0])) return null;
  const W = META.AW,
    H = META.AH,
    pad = 64;
  const x0 = Math.max(0, down(b[0] * W - pad)),
    y0 = Math.max(0, down(b[1] * H - pad)),
    x1 = Math.min(W, up(b[2] * W + pad)),
    y1 = Math.min(H, up(b[3] * H + pad));
  if ((x1 - x0) * (y1 - y0) > W * H * 0.6) return null;
  return { W, H, w: x1 - x0, h: y1 - y0, levels: 7, parts: [{ from: [x0, y0, x1, y1], to: [0, 0] }] };
}
/*                                                                                       */
export function skinCrop(faces) {
  const { AW: W, AH: H, FACES } = CL,
    pad = 96,
    parts = [];
  for (const f of Object.keys(faces || {})
    .map(Number)
    .sort()) {
    const b = faces[f],
      F = FACES[f];
    if (!F) return null;
    //
    const x0 = Math.max(0, down(F[0] + Math.min(b[0], F[2] - 40) - pad)),
      y0 = Math.max(0, down(F[1] + Math.min(b[1], F[3] - 40) - pad));
    const x1 = Math.min(up(W), up(F[0] + Math.max(b[2], 40) + pad)),
      y1 = Math.min(up(H), up(F[1] + Math.max(b[3], 40) + pad));
    parts.push({ from: [x0, y0, Math.min(x1, W), Math.min(y1, H)], zone: [F[0], F[1], F[0] + F[2], F[1] + F[3]] });
  }
  if (!parts.length) return null;
  parts.sort((a, b) => b.from[2] - b.from[0] - (a.from[2] - a.from[0]));
  const w = up(parts[0].from[2] - parts[0].from[0]);
  let x = 0,
    y = 0,
    row = 0;
  for (const p of parts) {
    const pw = up(p.from[2] - p.from[0]),
      ph = up(p.from[3] - p.from[1]);
    if (x + pw > w) {
      x = 0;
      y += row;
      row = 0;
    }
    p.to = [x, y];
    x += pw;
    row = Math.max(row, ph);
  }
  const h = y + row;
  if (w * h > W * H * 0.6) return null;
  return { W, H, w, h, levels: 7, parts };
}

//
async function freight(M, ctx, dev, N) {
  const S = await K.readSections('train-freight-tex.bin');
  if (!S) return null;
  const I = sections(S, 5),
    full = bytesOf(META.AW, META.AH, 3, levelsOf(META.AW, META.AH));
  if (!N.cloth) {
    const a = blank(dev),
      d = blank(dev);
    texStats.skipped += 5;
    saved(full + bytesOf(512, 512, 2, 10));
    return {
      bindings: [K.texBinding(24, a), K.texBinding(25, d)],
      res: [a, d],
      R: [],
      note: 'none',
      covers: (Q) => !Q.cloth,
    };
  }
  const crop = par(ctx, 'huload.crop', 1) > 0 ? clothCrop(N.cloth) : null;
  const im = await Promise.all(I.map((b) => K.decodeImage(b)));
  if (
    im.slice(0, 3).some((x) => x.width !== META.AW || x.height !== META.AH) ||
    im.slice(3).some((x) => x.width !== 512 || x.height !== 512)
  ) {
    im.forEach((x) => x.close?.());
    return null;
  }
  let a;
  if (crop) {
    const p = crop.parts[0];
    a = mipTexture(dev, crop.w, crop.h, 3, crop.levels);
    fill(
      dev,
      a,
      im.slice(0, 3).map((x, l) => ({ im: x, from: [p.from[0], p.from[1]], size: [crop.w, crop.h], at: [0, 0, l] })),
    );
    saved(full - sizeOf(a));
  } else a = loadWhole(dev, im.slice(0, 3));
  const d = loadWhole(dev, im.slice(3));
  const box = crop && [
    crop.parts[0].from[0] / META.AW,
    crop.parts[0].from[1] / META.AH,
    crop.parts[0].from[2] / META.AW,
    crop.parts[0].from[3] / META.AH,
  ];
  return {
    bindings: [K.texBinding(24, a), K.texBinding(25, d)],
    res: [a, d],
    R: crop ? [{ name: 'frTex', map: null, crop }] : [],
    note: crop ? `atlas ${crop.w}x${crop.h}` : 'whole',
    covers: (Q) => !crop || within(Q.cloth, box, -8 / META.AW),
  };
}

//
const cropFor = (ctx, N) =>
  par(ctx, 'huload.crop', 1) > 0 && N.skin.length && !N.skin.includes(2) ? skinCrop(N.faces) : null;
const facesIn = (crop, Q) =>
  !crop ||
  Object.entries(Q.faces).every(([f, b]) => {
    const F = CL.FACES[f],
      p = crop.parts.find((q) => q.zone[0] === F[0] && q.zone[1] === F[1]);
    return p && within([F[0] + b[0], F[1] + b[1], F[0] + b[2], F[1] + b[3]], p.from, 1);
  });

async function cars(M, ctx, dev, N) {
  const buf = await ctx.loadAsset('train-cars-skin.bin', true);
  if (!buf) return null;
  const n = CL.CARS.length,
    I = sections(await readContainer(buf), n * 2);
  const r = await prime(M, ctx, I, new Proxy(ctx, { get: (o, k) => (k === 'loadAsset' ? async () => buf : o[k]) }));
  if (!layoutIs(r, [26, 27])) return null;
  const [A, B] = r.res.map((t) => t.d);
  if (
    A.size[0] !== CL.AW ||
    A.size[1] !== CL.AH ||
    A.size[2] !== n ||
    A.format !== 'rgba8unorm' ||
    B.format !== 'rgba8unorm'
  )
    return null;
  const keep = N.skin,
    crop = cropFor(ctx, N);
  const [a, b] = await Promise.all(
    [0, 1].map((j) =>
      upload(
        dev,
        I.filter((_, i) => (i & 1) === j),
        keep,
        A.mipLevelCount,
        crop,
      ),
    ),
  );
  saved(2 * bytesOf(CL.AW, CL.AH, n, A.mipLevelCount) - sizeOf(a) - sizeOf(b));
  const map = keep.length === n ? null : keep;
  return {
    bindings: [K.texBinding(26, a), K.texBinding(27, b)],
    res: [a, b],
    R: map || crop ? ['hcA', 'hcB'].map((name) => ({ name, map, crop })) : [],
    note: `skins ${keep.join(',') || 'none'}${crop ? ` ${crop.w}x${crop.h}` : ''}`,
    covers: (Q) => subset(Q.skin, keep) && facesIn(crop, Q),
  };
}

async function wear(M, ctx, dev, N) {
  if (par(ctx, 'wflive', 0)) return null;
  const S = await K.readSections('train-wear-freight-surf.bin');
  if (!S) return null;
  const I = sections(S, 9);
  const r = await prime(M, ctx, I);
  if (!layoutIs(r, [38, 39, 41]) || r.res.map((t) => t.d.size[2]).join() !== '4,1,4') return null;
  const WM = await import('../../wear/freight/map.js');
  const crop = WM.LDIV === 2 ? cropFor(ctx, N) : null;
  const [a, b, c] = await Promise.all([
    upload(dev, I.slice(0, 4), N.cover),
    upload(dev, I.slice(4, 5), N.bark ? [0] : []),
    upload(dev, I.slice(5), N.skin, 99, crop, 2),
  ]);
  const dims = [
    [WM.CW, WM.CH, 4],
    [WM.TW, WM.TW, 1],
    [CL.AW / WM.LDIV, CL.AH / WM.LDIV, 4],
  ];
  [a, b, c].forEach((t, i) => {
    const [w, h, l] = dims[i];
    if (w && h) saved(bytesOf(w, h, l, levelsOf(w, h)) - sizeOf(t));
  });
  return {
    bindings: [K.texBinding(38, a), K.texBinding(39, b), K.texBinding(41, c)],
    res: [a, b, c],
    R: [
      { name: 'wfC', map: N.cover, crop: null },
      { name: 'wfL', map: N.skin, crop },
    ],
    note: `covers ${N.cover.join(',') || 'none'} livery ${N.skin.join(',') || 'none'}${N.bark ? ' bark' : ''}`,
    covers: (Q) => subset(Q.cover, N.cover) && subset(Q.skin, N.skin) && (N.bark || !Q.bark) && facesIn(crop, Q),
  };
}

//
let live = [],
  need = null;
export const legacyStats = {};
const made = {};
async function wanted() {
  if (!BAKED) return null;
  return (need ||= (async () => {
    const { makeCloth } = await import('../../cloth.js');
    const c = makeCloth({}, 2, null);
    return merge(BAKED, scan(empty(), c.mesh, c.carrier));
  })());
}
const fixAll = (R, code, seen) => {
  for (const r of R) {
    if (code == null) return null;
    code = redirect(code, r, seen);
  }
  return code;
};

function wrapped(M, kind, plan) {
  const W = { ...M };
  let R = null,
    seen = null;
  W.fix = (code) => (R && code ? (fixAll(R, code, new Map()) ?? code) : code);
  for (const h of HOOKS)
    if (M[h])
      W[h] = (o) => {
        let c = M[h](o);
        if (!R || !c) return c;
        c = fixAll(R, c, new Map()) ?? c;
        return h === 'help' ? c + '\n' + [...seen.values()].join('\n') + '\n' : c;
      };
  W.load = async (ctx, dev) => {
    R = null;
    if (
      !loadOn(ctx) ||
      !(par(ctx, 'huload.legacy', 1) > 0) ||
      !(par(ctx, 'huload.mips', 1) > 0) ||
      ctx?.quality === 'ref'
    )
      return M.load(ctx, dev);
    let st = null;
    try {
      const N = await wanted();
      if (N) st = await plan(M, ctx, dev, N);
    } catch (e) {
      console.warn('train: haul load ' + kind, e?.message || e);
      st = null;
    }
    if (!st) return M.load(ctx, dev);
    const S = new Map();
    const ok = PROBES.every((o) => {
      const help = M.help?.(o) || '',
        rest = [...HOOKS.slice(1).map((h) => M[h]?.(o) || ''), M.livery?.(o) || ''].join('\n');
      return fixAll(st.R, help + '\n' + rest, S) !== null && (help || !st.R.some((r) => rest.includes(r.name)));
    });
    if (!ok) {
      st.res.forEach((r) => r.destroy());
      return M.load(ctx, dev);
    }
    if (st.R.length) {
      R = st.R;
      seen = S;
    }
    legacyStats[kind] = st.note;
    live.push({
      kind,
      st,
      ctx,
      full: async () => {
        const r = await M.load(ctx, dev);
        R = null;
        return r;
      },
    });
    return { bindings: st.bindings, res: st.res };
  };
  return W;
}
/*                                                             */
export function legacy(M, kind) {
  if (made[kind]) return made[kind];
  const W = (made[kind] = wrapped(M, kind, { freight, cars, wear }[kind]));
  //
  if (kind === 'cars') {
    const h = W.help;
    W.help = (o) => {
      const c = h(o);
      return c && made.wear ? made.wear.fix(c) : c;
    };
  }
  return W;
}
export function resetLegacy() {
  live = [];
  for (const k in legacyStats) delete legacyStats[k];
}
export const legacyLive = () => live.length > 0;

/* 
                                                                                   
                                                                                                 
 */
export async function legacyCheck(meshes, cloth) {
  if (!live.length) return null;
  const Q = empty();
  meshes.forEach((t, v) => {
    if (v) for (const m of t) scan(Q, m.mesh, v);
  });
  scan(Q, cloth.mesh, cloth.carrier);
  const miss = live.filter((l) => !l.st.covers(Q));
  if (!miss.length) return null;
  console.warn(
    'train: haul load record is stale for ' + miss.map((l) => l.kind).join(', ') + '; the load bake needs refreshing',
  );
  const more = [],
    names = [];
  for (const l of miss) {
    const r = await l.full();
    if (r) {
      more.push(r);
      names.push(...l.st.R.map((x) => x.name));
      legacyStats[l.kind] = 'whole (stale record)';
    }
  }
  live = live.filter((l) => !miss.includes(l));
  return { more, names };
}
