import { readContainer, classify, roleOf, normMeta, mapsOf, maskPlan } from './format.js';
import { createDecoder, fetchBytes, sniff, limiter } from './decode.js';
import {
  createBuilder,
  toFloat,
  MODE,
  NSRC,
  F_CUT,
  F_DERIVE,
  F_WRAP,
  F_FLIPY,
  F_KEEPZ,
  F_WEIGHT,
  F_COVER,
  F_MONO,
  F_WT,
  F_PREMUL,
  F_COMPACT,
  F_LIN,
  F_MAX,
  F_MIN,
} from './build.js';
import { TX_WGSL, txWGSL } from './wgsl.js';
import { trims, trimPlanes } from './trim.js';

export const TEX_VERSION = 2;
export { TX_WGSL, txWGSL };
const REG = Symbol.for('vaderskar.tex');
const registry = () => (globalThis[REG] ||= new WeakMap());

const KIND = {
  color: 'color',
  colour: 'color',
  albedo: 'color',
  srgb: 'color',
  diffuse: 'color',
  emissive: 'color',
  data: 'data',
  linear: 'data',
  rgba: 'data',
  orm: 'data',
  mask: 'mask',
  r: 'mask',
  gray: 'mask',
  grey: 'mask',
  scalar: 'mask',
  height: 'mask',
  rough: 'mask',
  roughness: 'mask',
  ao: 'mask',
  rg: 'rg',
  rg8: 'rg',
  normal: 'normal',
  normals: 'normal',
  nr: 'nr',
  normalrough: 'nr',
  alpha: 'alpha',
  opacity: 'alpha',
  coverage: 'alpha',
  float: 'float',
  height16: 'float',
};
const guessKind = (name) => {
  const c =
    classify(String(name).replace(/(\.[a-z0-9]+)?$/i, (m) => m || '.png')) ||
    classify('x_' + String(name).replace(/^.*\//, ''));
  const r = c?.role || roleOf(String(name).replace(/^.*\//, '').replace(/\..*$/, ''));
  return !r
    ? null
    : r === 'albedo'
      ? 'color'
      : r === 'normal' || r === 'normaldx'
        ? 'normal'
        : r === 'alpha'
          ? 'alpha'
          : ['orm', 'rma', 'mra', 'mask'].includes(r)
            ? 'data'
            : 'mask';
};
const chanIdx = (c) =>
  typeof c === 'number'
    ? c
    : Math.max(
        0,
        'rgba'.indexOf(
          String(c || 'r')[0]
            .toLowerCase()
            .replace('x', 'r')
            .replace('y', 'g')
            .replace('z', 'b')
            .replace('w', 'a'),
        ),
      );
const srgbEnc = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const keyOf = (o) =>
  JSON.stringify(o, (k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((x) => [x, v[x]]),
        )
      : v,
  );

export async function createTextures(E) {
  let lib = null;
  if (E.library) {
    try {
      const M = await import(new URL('materials.js', E.library).href);
      lib = M.createLibrary(E.device, E.host?.options?.materials || {});
      E.shared.materials = lib;
    } catch (e) {
      console.warn('materials library failed to load: ' + e);
    }
  }
  let seen = null,
    obs = null;
  const take = (list) => {
    for (const e of list) if (e.name.startsWith(E.library)) seen.add(e.name);
  };
  if (lib && typeof PerformanceObserver !== 'undefined') {
    seen = new Set();
    try {
      obs = new PerformanceObserver((l) => take(l.getEntries()));
      obs.observe({ type: 'resource' });
    } catch {
      obs = null;
    }
  }
  const used = () => {
    if (obs) take(obs.takeRecords());
    take(performance.getEntriesByType('resource'));
    return (lib.list || []).filter((m) => m.file && seen.has(new URL(m.file, E.library).href)).map((m) => m.id);
  };
  const dev = E.device,
    opts = E.host?.options || E.options || {};
  const off = (v) => v === 0 || v === false || v === '0' || v === 'false' || v === 'off';
  const warn = (m) => {
    (E.host?.warn || (() => {}))('[tex] ' + m);
    console.warn('[tex] ' + m);
  };
  const cfg = {
    bc: dev.features.has('texture-compression-bc') && !off(opts.texBC),
    max: Math.min(dev.limits.maxTextureDimension2D, +(opts.texMax || 16384)),
    scale: +(opts.texScale || 1),
    warn,
  };
  const S = { bytes: 0, rawBytes: 0, textures: 0, images: 0, fetched: 0, decodeMs: 0, gpuMs: 0, wallMs: 0, shared: 0 };
  const decoder = createDecoder({ workers: opts.texWorkers !== undefined ? +opts.texWorkers : undefined });
  const B = createBuilder(dev, decoder, cfg, S);
  const net = limiter(12);
  const get = (url) =>
    net(() => fetchBytes(url)).then((b) => {
      S.fetched += b.byteLength;
      return b;
    });
  const mkS = (mode) =>
    dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: mode,
      addressModeV: mode,
      maxAnisotropy: 16,
    });
  const sampler = mkS('repeat'),
    samplerClamp = mkS('clamp-to-edge');
  let busy = 0,
    t0 = 0;
  const timed = async (f) => {
    if (busy++ === 0) t0 = performance.now();
    try {
      return await f();
    } finally {
      if (--busy === 0) S.wallMs += performance.now() - t0;
    }
  };
  const cache = new Map(),
    live = new Set();
  function cached(key, make) {
    if (key && cache.has(key)) {
      S.shared++;
      return cache.get(key);
    }
    const p = timed(make);
    if (key) {
      cache.set(key, p);
      p.catch(() => cache.delete(key));
    }
    p.then(
      (h) => {
        h._key = key;
        live.add(h);
      },
      () => {},
    );
    return p;
  }
  const release = (h, list) => {
    if (!live.delete(h)) return;
    for (const o of list) {
      o.gone = true;
      o.texture.destroy();
      S.bytes -= o.bytes;
      S.rawBytes -= o.raw;
      S.textures--;
    }
    if (h._key) cache.delete(h._key);
  };
  const watch = (o, owner) => {
    const t = o.texture,
      d = t.destroy.bind(t);
    try {
      t.destroy = () => {
        if (o.gone) return d();
        owner().destroy();
      };
    } catch {}
  };
  function fit(w, h, o) {
    let W = w,
      H = h;
    const want = o.size || o.resolution;
    if (want) {
      const [a, b] = Array.isArray(want) ? want : [want, Math.round((want * h) / w)];
      W = a;
      H = b;
    } else if (cfg.scale !== 1) {
      W *= cfg.scale;
      H *= cfg.scale;
    }
    const cap = Math.min(cfg.max, o.maxSize || o.max || Infinity),
      k = Math.min(1, cap / Math.max(W, H));
    W = Math.max(1, Math.round(W * k));
    H = Math.max(1, Math.round(H * k));
    if (cfg.bc && o.compress !== false && W >= 64 && H >= 64 && o.exactSize !== true) {
      W = Math.round(W / 4) * 4;
      H = Math.round(H / 4) * 4;
    }
    return [W, H];
  }
  const packs = new Map();
  function openPack(url) {
    if (!packs.has(url)) {
      const p = get(url).then((b) => readContainer(b));
      p.catch(() => packs.delete(url));
      packs.set(url, p);
    }
    return packs.get(url);
  }
  const isPacked = (s) => typeof s === 'string' && /\.(bin|vtx)(#.*)?$/i.test(s);
  const split = (s, base) => {
    const i = s.indexOf('#'),
      f = i < 0 ? s : s.slice(0, i);
    return { file: f, name: i < 0 ? null : s.slice(i + 1), url: new URL(f, base).href };
  };
  const blobSrc = (P, i) => {
    const b = P.head.blobs[i];
    return {
      bytes: P.blob(i),
      t: b.t,
      w: b.w,
      h: b.h,
      c: b.c,
      f: b.f,
      z: b.z,
      delta: b.delta,
      range: b.range,
      lv: b.lv,
    };
  };
  const fromPack = (P, L) => {
    const map = new Map(),
      srcs = [],
      ch = {};
    for (const [k, v] of Object.entries(L.ch)) {
      if (typeof v === 'number') {
        ch[k] = v;
        continue;
      }
      if (!map.has(v[0])) {
        map.set(v[0], srcs.length);
        srcs.push(blobSrc(P, v[0]));
      }
      ch[k] = [map.get(v[0]), v[1] || 0, v[2] ?? 1, v[3] ?? 0, v[4]];
    }
    return { srcs, ch };
  };
  const isGPU = (s) => typeof GPUTexture !== 'undefined' && s instanceof GPUTexture;
  const isHandle = (s) => s && s.compressed !== undefined && isGPU(s.texture);
  function source(s, base) {
    if (typeof s === 'string' || s instanceof URL) {
      const url = new URL(s, base).href;
      return { url, key: url, fetch: () => get(url) };
    }
    if (isGPU(s))
      return { gpu: s, w: s.width, h: s.height, c: /^r\d/.test(s.format) ? 1 : /^rg\d/.test(s.format) ? 2 : 4 };
    if (s instanceof Blob) return { fetch: async () => new Uint8Array(await s.arrayBuffer()) };
    if (s instanceof ArrayBuffer || ArrayBuffer.isView(s)) {
      const bytes = s instanceof ArrayBuffer ? new Uint8Array(s) : new Uint8Array(s.buffer, s.byteOffset, s.byteLength);
      return { bytes };
    }
    if (s && s.data) {
      const w = s.width || s.w,
        h = s.height || s.h || w;
      return {
        data: s.data,
        w,
        h,
        c: (typeof s.channels === 'number' && s.channels) || s.c || Math.round(s.data.length / (w * h)),
        half: !!s.half,
      };
    }
    if (s && isGPU(s.texture)) return { ...source(s.texture, base), layer: s.layer || 0 };
    if (s && s.width) return { image: s, w: s.width, h: s.height, keep: true };
    throw new Error('textures: unsupported source ' + String(s));
  }
  const isRef = (m) => m && typeof m === 'object' && !Array.isArray(m) && (m.src || m.file) && !m.data;
  const refSrc = (m) => (isRef(m) ? m.src || m.file : m);
  const refCh = (m, i, def = 0) => {
    const c = isRef(m) ? chanIdx(m.channel ?? m.ch ?? def) : def;
    return isRef(m) && m.invert ? [i, c, -1, 1] : [i, c];
  };
  function handle(o, extra) {
    const dim = extra.array || o.layers > 1 ? '2d-array' : '2d',
      t = o.texture;
    const h = {
      texture: t,
      view: t.createView({ dimension: dim }),
      dim,
      width: o.w,
      height: o.h,
      layers: o.layers,
      mips: o.mips,
      format: o.format,
      bytes: o.bytes,
      compressed: !!o.bc,
      ...extra,
      depthOrArrayLayers: o.layers,
      mipLevelCount: o.mips,
      dimension: '2d',
      usage: t.usage,
      label: t.label,
    };
    h.createView = (d) => (d ? t.createView(d) : h.view);
    h.layerView = (i) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
    h.destroy = h.dispose = () => release(h, [o]);
    h._o = o;
    return h;
  }
  const own = (h) => {
    watch(h._o, () => h);
    return h;
  };
  const mipFlags = (o) =>
    (o.flipY ? F_FLIPY : 0) |
    (o.premultiply ? F_PREMUL | F_WEIGHT : 0) |
    (o.filter === 'max' ? F_MAX : o.filter === 'min' ? F_MIN : 0);
  const wantsCover = (o) => (o.cutoff !== undefined && o.cutoff !== false) || !!o.alphaTest || !!o.coverage;
  const cutOf = (o, d = 0.5) =>
    typeof o.cutoff === 'number' ? o.cutoff : typeof o.alphaTest === 'number' ? o.alphaTest : d;
  function genericLayer(kind, srcs, o, chans, ex = {}) {
    const c = chans || 4,
      flipG = o.flipGreen || o.directx;
    const L = { srcs: [...srcs], ch: {}, flags: mipFlags(o), cutoff: cutOf(o) };
    const cover = wantsCover(o);
    const add = (m, def = 0) => {
      L.srcs.push(ex.src(refSrc(m)));
      return refCh(m, L.srcs.length - 1, def);
    };
    const isSrc = (v) => v && typeof v !== 'boolean' && typeof v !== 'number';
    let mode;
    if (kind === 'normal' || kind === 'nr') {
      mode = kind === 'normal' ? MODE.normal : MODE.nr;
      L.ch = {
        nx: [0, 0],
        ny: flipG ? [0, 1, -1, 1] : [0, 1],
        rough: kind === 'nr' ? [0, 2] : typeof o.roughness === 'number' ? o.roughness : 0.5,
        ao: kind === 'nr' ? [0, 3] : 1,
      };
      if (kind === 'normal' && c >= 3 && o.twoChannel !== true) {
        L.ch.nz = [0, 2];
        L.flags |= F_KEEPZ;
      }
      if (isSrc(o.roughness)) L.ch.rough = add(o.roughness);
      if (kind === 'nr' && isSrc(o.ao)) L.ch.ao = add(o.ao);
      L.strength = o.normalStrength;
    } else if (kind === 'alpha') {
      mode = MODE.data;
      const k = o.channel !== undefined ? chanIdx(o.channel) : 0;
      L.ch = { r: [0, k], g: [0, k], b: [0, k], alpha: [0, k] };
      L.flags |= F_MONO;
      if (o.cutoff !== false) L.flags |= F_COVER;
    } else {
      mode = kind === 'color' ? MODE.color : MODE.data;
      const sw = o.swizzle ? [...o.swizzle].map(chanIdx) : [0, 1, 2, 3],
        K = ['r', 'g', 'b', 'alpha'];
      K.forEach((k, i) => {
        const s = sw[i] ?? i;
        L.ch[k] = s < c ? [0, s] : i === 3 ? 1 : c === 1 && kind === 'color' ? [0, 0] : 0;
      });
      if (isSrc(o.alpha)) L.ch.alpha = add(o.alpha);
      if (kind !== 'color' && o.alphaChannel !== undefined) {
        const k = chanIdx(o.alphaChannel);
        if (k < 3) {
          [L.ch[K[k]], L.ch.alpha] = [L.ch.alpha, L.ch[K[k]]];
          L.swap = k;
        }
      }
      if (cover) L.flags |= F_COVER | F_WEIGHT;
      else if (o.premultiplyMips) L.flags |= F_WEIGHT;
      if (kind === 'color' && (o.linear || (srcs[0].gpu && /srgb/.test(srcs[0].gpu.format) && o.linear !== false)))
        L.flags |= F_LIN;
    }
    if (isSrc(o.weight)) {
      L.ch.wt = add(o.weight);
      L.flags |= F_WT;
    }
    return { L, mode };
  }
  const defaultBC = (kind, o) =>
    kind === 'mask' || kind === 'alpha'
      ? 'bc4'
      : kind === 'rg'
        ? 'bc5'
        : kind === 'normal' && o.twoChannel
          ? 'bc5'
          : 'bc7';
  const modeOf = (kind) =>
    kind === 'color' ? MODE.color : kind === 'normal' ? MODE.normal : kind === 'nr' ? MODE.nr : MODE.data;
  const buildOne = (kind, w, h, layers, o, nm, x = {}) =>
    B.build({
      w,
      h,
      layers,
      mode: modeOf(kind),
      mips: o.mips,
      label: nm,
      gain: o.variance ?? 1,
      quality: o.quality ?? 1,
      measure: o.measure,
      planes: [{ name: kind, bc: defaultBC(kind, o), want: o.compress ?? o.format, srgb: kind === 'color' }],
      ...x,
    });
  const hasChannels = (s) => s && Array.isArray(s.channels);
  function channelLayer(list, o, base) {
    const srcs = [],
      ch = {},
      K = ['r', 'g', 'b', 'alpha'];
    const kind = KIND[o.kind] || (list.length === 1 ? 'mask' : list.length === 2 ? 'rg' : 'data');
    const add = (m) => {
      srcs.push(source(refSrc(m), base));
      return refCh(m, srcs.length - 1);
    };
    K.forEach((k, i) => {
      const c = list[i];
      ch[k] = c === undefined || c === null ? (i === 3 ? 1 : 0) : typeof c === 'number' ? c : add(c);
    });
    const L = { srcs, ch, flags: mipFlags(o), cutoff: cutOf(o) };
    if (kind !== 'color' && o.alphaChannel !== undefined) {
      const k = chanIdx(o.alphaChannel);
      if (k < 3) {
        [ch[K[k]], ch.alpha] = [ch.alpha, ch[K[k]]];
        L.swap = k;
      }
    }
    if (wantsCover(o)) L.flags |= F_COVER | F_WEIGHT;
    if (o.weight) {
      ch.wt = add(o.weight);
      L.flags |= F_WT;
    }
    return { kind, L };
  }
  async function prepare(src, o, base) {
    const list = Array.isArray(src) ? src : [src];
    if (hasChannels(list[0])) {
      const all = list.map((s) => channelLayer(s.channels, o, base));
      const f = all[0].L.srcs[0];
      if (!f) throw new Error('textures: channels need at least one image');
      const d = await B.decode(f);
      all[0].L.srcs[0] = d;
      return { kind: all[0].kind, w: d.w, h: d.h, layers: all.map((a) => a.L) };
    }
    if (list.some(isPacked)) {
      const parts = await Promise.all(
        list.map(async (s) => {
          const { P, it } = await findItem(s, o, base);
          return itemLayers(P, it, { ...(it.opts || {}), ...o });
        }),
      );
      return { ...parts[0], layers: parts.flatMap((p) => p.layers), meta: parts[0].meta };
    }
    let srcs = list.map((s) => source(s, base));
    if (srcs.length === 1 && srcs[0].gpu && srcs[0].gpu.depthOrArrayLayers > 1 && (isGPU(src) || isHandle(src)))
      srcs = Array.from({ length: srcs[0].gpu.depthOrArrayLayers }, (_, layer) => ({ ...srcs[0], layer }));
    const first = await B.decode(srcs[0]);
    let kind =
      KIND[String(o.kind || o.type || '').toLowerCase()] ||
      (o.srgb === true ? 'color' : o.srgb === false ? 'data' : null) ||
      (typeof list[0] === 'string' && guessKind(list[0])) ||
      (first.c === 1 ? 'mask' : first.c === 2 ? 'rg' : 'color');
    if (o.format && /float/.test(o.format)) kind = 'float';
    const all = [first, ...srcs.slice(1)];
    if (kind === 'float') return { kind, w: first.w, h: first.h, layers: all, c: o.channels || first.c || 4 };
    const ex = { src: (s) => source(s, base) };
    return {
      kind,
      w: first.w,
      h: first.h,
      layers: all.map((s) => genericLayer(kind, [s], o, s.c || first.c || 4, ex).L),
    };
  }
  async function finish(p, o, nm, isArr, base) {
    const [w, h] = fit(p.w, p.h, p.kind === 'float' ? { ...o, compress: false } : o),
      extra = { kind: p.kind, array: isArr, name: nm, ...(p.meta && { meta: p.meta }) };
    let h1;
    if (p.kind === 'float') {
      const [r] = await B.buildFloat({
        w,
        h,
        layers: p.layers,
        channels: p.c,
        mips: o.mips,
        label: nm,
        format: o.format,
        flipY: o.flipY,
      });
      h1 = handle(r, extra);
    } else {
      const r = await buildOne(p.kind, w, h, p.layers, o, nm);
      h1 = handle(r[0], { ...extra, ...(r.measure && { error: r.measure }) });
    }
    h1.update = (src, layer = 0) =>
      timed(async () => {
        const q = await prepare(src, { ...o, kind: p.kind }, base),
          into = [h1._o];
        if (layer + q.layers.length > h1.layers) throw new Error('textures: update runs past the last layer');
        if (p.kind === 'float') await B.buildFloat({ w, h, layers: q.layers, into, z0: layer, flipY: o.flipY });
        else await buildOne(p.kind, w, h, q.layers, { ...o, measure: false }, nm, { into, z0: layer });
        return h1;
      });
    return own(h1);
  }
  const keyPart = (v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? isRef(v)
        ? { ...v, src: keyPart(refSrc(v)), file: 0 }
        : undefined
      : v;
  async function loadTex(src, o, base) {
    if (typeof o === 'string') o = { kind: o };
    o = { ...(o || {}) };
    if (src instanceof URL) src = src.href;
    if (isPacked(src)) {
      const { P, it, url } = await findItem(src, o, base);
      return loadItem(P, it, o, url, base);
    }
    const list = Array.isArray(src) ? src : [src],
      isArr = Array.isArray(src) || !!o.array;
    const strs =
      list.every((s) => typeof s === 'string') &&
      ['alpha', 'roughness', 'ao', 'weight'].every(
        (k) =>
          o[k] === undefined || (keyPart(o[k]) !== undefined && (!isRef(o[k]) || typeof refSrc(o[k]) === 'string')),
      );
    const key =
      strs && o.cache !== false
        ? 't' + keyOf([list.map((s) => new URL(s, base).href), isArr, { ...o, label: 0 }])
        : null;
    return cached(key, async () =>
      finish(
        await prepare(src, o, base),
        o,
        o.label || (typeof list[0] === 'string' ? list[0] : 'texture'),
        isArr,
        base,
      ),
    );
  }
  async function findItem(src, o, base) {
    const { file, name, url } = split(src, base),
      P = await openPack(url),
      items = P.head.items.filter((i) => i.type === 'texture');
    const want = o.name || name,
      it = want ? items.find((i) => i.name === want) : items[0];
    if (!it)
      throw new Error(
        `textures: no texture '${want || ''}' in ${file}. Has: ${items.map((i) => i.name).join(', ') || 'none'}${setItems(P).length ? ' (sets in this file load with loadSet)' : ''}`,
      );
    return { P, it, url };
  }
  function itemLayers(P, it, q) {
    const kind = KIND[q.kind || it.kind] || 'color',
      meta = it.meta || {};
    if (kind === 'float')
      return { kind, w: it.w, h: it.h, c: it.c || 1, meta, layers: it.layers.map((L) => blobSrc(P, L.ch.r[0])) };
    const layers = it.layers.map((L) => {
      const x = fromPack(P, L),
        cut = typeof q.cutoff === 'number' ? q.cutoff : (L.cutoff ?? it.cutoff);
      let flags =
        (L.keepZ ? F_KEEPZ : 0) | mipFlags(q) | (kind === 'alpha' ? F_MONO : 0) | (x.ch.wt !== undefined ? F_WT : 0);
      if (cut !== undefined && cut !== false && q.cutoff !== false)
        flags |= F_COVER | (kind === 'alpha' ? 0 : F_WEIGHT);
      return { ...x, flags, swap: L.swap, cutoff: typeof cut === 'number' ? cut : 0.5, strength: q.normalStrength };
    });
    return { kind, w: it.w, h: it.h, meta, layers };
  }
  function loadItem(P, it, o, url, base) {
    const { name, ...rest } = o;
    return cached(o.cache === false ? null : 'i' + keyOf([url, it.name, rest]), () => {
      const q = { ...(it.opts || {}), ...rest };
      return finish(itemLayers(P, it, q), q, it.name, it.layers.length > 1 || !!it.array || !!q.array, base);
    });
  }
  async function decodeCPU(src, o, base) {
    o = o || {};
    const layer = o.layer || 0;
    if (isPacked(src)) {
      const { P, it } = await findItem(src, o, base),
        L = it.layers[Math.min(layer, it.layers.length - 1)];
      if (it.kind === 'float') {
        const d = await B.decode(blobSrc(P, L.ch.r[0]));
        return {
          width: d.w,
          height: d.h,
          channels: d.c,
          data: o.raw ? d.data : toFloat(d.data),
          layers: it.layers.length,
          meta: it.meta || {},
        };
      }
      const p = itemLayers(P, { ...it, layers: [L] }, { ...(it.opts || {}), ...o });
      const [r] = await buildOne(p.kind, it.w, it.h, p.layers, { ...o, mips: false, compress: false }, it.name);
      const out = await B.read(r.texture);
      r.texture.destroy();
      S.bytes -= r.bytes;
      S.rawBytes -= r.raw;
      S.textures--;
      return { ...out, channels: 4, layers: it.layers.length, meta: it.meta || {} };
    }
    const p = await prepare(src, { kind: 'data', ...o }, base);
    const [r] = await buildOne(
      p.kind,
      p.w,
      p.h,
      [p.layers[layer] || p.layers[0]],
      { ...o, mips: false, compress: false },
      'decode',
    );
    const out = await B.read(r.texture);
    r.texture.destroy();
    S.bytes -= r.bytes;
    S.rawBytes -= r.raw;
    S.textures--;
    return { ...out, channels: 4, layers: p.layers.length, meta: {} };
  }
  const role = (k) => (String(k).length > 1 ? roleOf(k) : null);
  function looseLayer(spec, base) {
    const maps = mapsOf(spec);
    for (const [k, v] of Object.entries(spec.maps || spec)) {
      const r = role(k);
      if (
        r &&
        v !== undefined &&
        v !== null &&
        !(k === 'mask' && v.r !== undefined && typeof v.r === 'string' && !v.file)
      )
        maps[r] = v;
    }
    const meta = normMeta({ ...spec, ...(spec.meta || {}) });
    for (const k in meta) if (roleOf(k) && k !== 'mask') delete meta[k];
    if (typeof meta.mask !== 'object' || meta.mask.file || meta.mask.data || meta.mask.width) delete meta.mask;
    const srcs = [],
      idx = new Map(),
      ch = {};
    const src = (s) => {
      const k = typeof s === 'string' ? new URL(s, base).href : s;
      if (!idx.has(k)) {
        idx.set(k, srcs.length);
        srcs.push(source(s, base));
      }
      return idx.get(k);
    };
    const wrapped = (m) => m && typeof m === 'object' && (m.file || m.src);
    const file = (m) => (wrapped(m) ? m.file || m.src : m);
    const one = (role) => {
      const m = maps[role];
      if (m === undefined || m === null) return undefined;
      if (typeof m === 'number') return m;
      if (wrapped(m)) {
        const c = chanIdx(m.channel ?? m.ch ?? 0);
        return m.invert ? [src(file(m)), c, -1, 1] : [src(file(m)), c];
      }
      return [src(m), 0];
    };
    if (Array.isArray(maps.albedo)) ['r', 'g', 'b'].forEach((k, i) => (ch[k] = srgbEnc(maps.albedo[i])));
    else if (maps.albedo) {
      const i = src(file(maps.albedo));
      ch.r = [i, 0];
      ch.g = [i, 1];
      ch.b = [i, 2];
      if (meta.cutout || meta.cutoff !== undefined) ch.alpha = [i, 3];
    }
    const nrm = maps.normal || maps.normaldx;
    if (nrm) {
      const i = src(file(nrm)),
        dx = !!maps.normaldx || spec.directx || spec.flipGreen;
      ch.nx = [i, 0];
      ch.ny = dx ? [i, 1, -1, 1] : [i, 1];
    }
    if (maps.albedo && !Array.isArray(maps.albedo)) {
      const s0 = srcs[ch.r[0]];
      if (spec.linear || (s0.gpu && /srgb/.test(s0.gpu.format))) meta._lin = 1;
    }
    const packed = (role, order) => {
      if (maps[role]) {
        const i = src(file(maps[role]));
        order.forEach((k, c) => (ch[k] = [i, c]));
      }
    };
    packed('orm', ['ao', 'rough', 'metal']);
    packed('rma', ['rough', 'metal', 'ao']);
    packed('mra', ['metal', 'rough', 'ao']);
    if (maps.mask !== undefined) {
      if (typeof maps.mask === 'number' || (wrapped(maps.mask) && maps.mask.channel !== undefined) || !meta.mask)
        ch.mask = one('mask');
      else {
        const i = src(file(maps.mask)),
          { plan, desc } = maskPlan(meta);
        for (const [k, c] of Object.entries(plan)) if (c === 0 || desc[c]) ch[k] = [i, c];
      }
    }
    for (const r of ['rough', 'ao', 'height', 'metal', 'alpha', 'mask2', 'mask3']) {
      const v = one(r);
      if (v !== undefined) ch[r] = v;
    }
    if (maps.gloss !== undefined && ch.rough === undefined) {
      const v = one('gloss');
      ch.rough = typeof v === 'number' ? 1 - v : [v[0], v[1], -1, 1];
    }
    if (!srcs.length)
      throw new Error(
        'textures: a set needs at least one map (albedo, normal, roughness, ao, height, mask, metal, alpha, orm)',
      );
    if (srcs.length > NSRC) throw new Error(`textures: at most ${NSRC} source images per set`);
    return {
      srcs,
      ch,
      meta,
      cut: ch.alpha !== undefined && meta.cutout !== false,
      cutoff: meta.cutoff,
      derive: spec.derive,
    };
  }
  const setItems = (P) => P.head.items.filter((i) => i.type === 'set');
  const itemLayer = (P, it) => ({
    ...fromPack(P, it.layers[0]),
    w: it.w,
    h: it.h,
    meta: it.meta || {},
    cut: !!it.cutout,
    cutoff: it.cutoff,
    derive: it.derive,
    name: it.name,
  });
  const isMap = (v) => Array.isArray(v);
  function prep(L, o, w, h) {
    const m = L.meta,
      ch = { ...L.ch };
    ['r', 'g', 'b'].forEach((k) => (ch[k] ??= 0.5));
    ch.rough ??= 0.8;
    ch.ao ??= 1;
    ch.height ??= 0.5;
    ch.alpha ??= 1;
    ch.metal ??= 0;
    ch.mask ??= 0;
    ch.mask2 ??= 0;
    ch.mask3 ??= 0;
    let flags = (m.address === 'clamp' || o.clamp ? 0 : F_WRAP) | (m._lin ? F_LIN : 0) | (o.flipY ? F_FLIPY : 0),
      derive = null;
    if (L.cut) {
      flags |= F_CUT | F_WEIGHT;
      if (o.coverage !== false && o.cutoff !== false) flags |= F_COVER;
    }
    if (ch.nx === undefined) {
      if (isMap(ch.height)) {
        if (Array.isArray(L.derive)) derive = [(L.derive[0] * w) / L.w, (L.derive[1] * h) / L.h];
        else if (typeof L.derive === 'number') derive = [L.derive * w, L.derive * h];
        else if (m.depthM) {
          const sx = m.sizeM || 1,
            sy = m.sizeY || sx;
          derive = [(m.depthM * w) / sx, (m.depthM * h) / sy];
        }
        if (derive) flags |= F_DERIVE;
      }
      ch.nx = 0.5;
      ch.ny = 0.5;
    }
    return {
      srcs: L.srcs,
      ch,
      flags,
      derive,
      cutoff: (typeof o.cutoff === 'number' ? o.cutoff : undefined) ?? L.cutoff ?? 0.5,
      strength: o.normalStrength ?? 1,
    };
  }
  async function loadSet(spec, o, base) {
    o = o || {};
    let list,
      names,
      isArr = !!o.array;
    const isFile = (s) => typeof s === 'string';
    const fromFile = async (s) => {
      const { file: f, name: n, url } = split(s, base),
        P = await openPack(url),
        items = setItems(P);
      if (!n) return items.map((it) => itemLayer(P, it));
      const it = items.find((i) => i.name === n);
      if (!it) throw new Error(`textures: no set '${n}' in ${f}. Has: ${items.map((i) => i.name).join(', ')}`);
      return [itemLayer(P, it)];
    };
    let layers,
      keyable = true;
    if (isFile(spec)) {
      layers = await fromFile(spec);
      if (o.only)
        layers = o.only.map(
          (n) =>
            layers.find((l) => l.name === n) ||
            (() => {
              throw new Error(`textures: no set '${n}' in ${spec}`);
            })(),
        );
      names = layers.map((l) => l.name);
      isArr ||= layers.length > 1 || !!o.only;
    } else {
      if (Array.isArray(spec)) {
        list = spec;
        names = spec.map((s, i) =>
          isFile(s) ? s.split('#')[1] || s.replace(/^.*\//, '').replace(/\.\w+$/, '') : s.name || String(i),
        );
        isArr = true;
      } else if (spec && typeof spec === 'object' && !spec.maps && !Object.keys(spec).some((k) => role(k))) {
        names = Object.keys(spec);
        list = Object.values(spec);
        isArr = true;
      } else {
        list = [spec];
        names = [spec?.name || 'set'];
      }
      keyable = list.every(
        (s) =>
          isFile(s) ||
          Object.values(s.maps || s).every(
            (v) => typeof v !== 'object' || v === null || typeof (v.file || v.src) === 'string' || Array.isArray(v),
          ),
      );
      layers = await Promise.all(list.map(async (s) => (isFile(s) ? (await fromFile(s))[0] : looseLayer(s, base))));
    }
    if (!layers.length || layers.some((l) => !l)) throw new Error('textures: no sets to load');
    if (layers.length > dev.limits.maxTextureArrayLayers) throw new Error('textures: too many layers');
    const { label, ...rest } = o;
    const key = keyable && o.cache !== false ? 's' + keyOf([base, spec, rest]) : null;
    return cached(key, async () => {
      await Promise.all(
        layers.map(async (L) => {
          if (!L.w) {
            const d = await B.decode(L.srcs[0]);
            L.srcs[0] = d;
            L.w = d.w;
            L.h = d.h;
          }
        }),
      );
      const big = layers.reduce((a, l) => (l.w * l.h > a.w * a.h ? l : a));
      const [w, h] = fit(big.w, big.h, o);
      const built = layers.map((l) => prep(l, o, w, h));
      const any = (k) => built.some((L) => isMap(L.ch[k]) || L.ch[k] > 0);
      const cutH = layers.some((l, i) => l.cut && isMap(built[i].ch.height));
      const compact = o.layout === 'compact';
      const needExtra = compact ? cutH : (o.extra ?? (any('mask2') || any('mask3') || cutH));
      const want = o.compress ?? true,
        pick = (k) => (want && typeof want === 'object' ? (want[k] ?? true) : want);
      const skip = (v) => (v && v < 1 ? Math.max(0, Math.min(4, Math.round(-Math.log2(v)))) : 0);
      let planes;
      if (compact) {
        for (const L of built) L.flags |= F_COMPACT;
        const masks = any('mask') || any('metal') || any('mask2') || any('mask3');
        planes = [
          { name: 'color', bc: 'bc7', want: pick('color'), srgb: true },
          { name: 'normal', bc: 'bc7', want: pick('normal') },
          masks
            ? {
                name: 'data',
                bc: any('mask2') || any('mask3') ? 'bc7' : any('metal') ? 'bc5' : 'bc4',
                want: pick('data'),
                skip: skip(o.dataScale),
              }
            : null,
        ];
      } else
        planes = [
          { name: 'color', bc: 'bc7', want: pick('color'), srgb: true },
          { name: 'normal', bc: 'bc5', want: pick('normal') },
          {
            name: 'data',
            bc: any('mask') || any('metal') ? 'bc7' : 'bc5',
            want: pick('data'),
            skip: skip(o.dataScale),
          },
        ];
      if (needExtra) planes.push({ name: 'extra', bc: 'bc7', want: pick('extra'), skip: skip(o.extraScale) });
      if (!compact && !needExtra && cfg.bc && o.mips !== false && isFile(spec) && trims(split(spec, base).url))
        planes = trimPlanes(planes, layers, w, h, dev.features.has('texture-compression-unaligned'));
      const nm = label || (layers.length === 1 ? names[0] : `set[${layers.length}]`);
      const all = await B.build({
        w,
        h,
        layers: built,
        mode: MODE.mat,
        planes,
        label: nm,
        mips: o.mips,
        gain: o.variance ?? 1,
        quality: o.quality ?? 2,
        measure: o.measure,
      });
      const outs = all.filter(Boolean);
      outs.measure = all.measure;
      const index = {};
      names.forEach((n, i) => {
        index[n] = i;
      });
      const set = {
        names,
        index,
        layers: layers.length,
        width: w,
        height: h,
        mips: outs[0].mips,
        dim: isArr ? '2d-array' : '2d',
        compressed: !!outs[0].bc,
        meta: layers.map((l) => {
          const { _lin, ...m } = l.meta;
          return m;
        }),
        cutout: layers.map((l) => !!l.cut),
        cutoff: built.map((l) => l.cutoff),
        data: null,
        extra: null,
        layout: compact ? 'compact' : 'full',
        bytes: outs.reduce((s, x) => s + x.bytes, 0),
        ...(outs.measure && { error: outs.measure }),
      };
      for (const x of outs) set[x.name] = handle(x, { kind: x.name, array: isArr, name: `${nm}.${x.name}` });
      set.textures = outs.map((x) => set[x.name]);
      set.destroy = set.dispose = () => release(set, outs);
      for (const t of set.textures) {
        t.destroy = t.dispose = set.destroy;
        watch(t._o, () => set);
      }
      return set;
    });
  }
  const stats = () => ({
    textures: S.textures,
    gpuMB: +(S.bytes / 1048576).toFixed(1),
    savedMB: +((S.rawBytes - S.bytes) / 1048576).toFixed(1),
    fetchedMB: +(S.fetched / 1048576).toFixed(1),
    loadMs: Math.round(S.wallMs + (busy ? performance.now() - t0 : 0)),
    images: S.images,
    reused: S.shared,
    bc: cfg.bc,
  });
  async function compress(t, o = {}) {
    const bc = await B.bc();
    const tex = t.texture || t;
    if (typeof o === 'string') o = { format: o };
    if (!bc) return { texture: tex, compressed: false };
    if (o.into) o = { ...o, into: o.into.texture || o.into };
    return { ...(await bc.compress(tex, o)), compressed: true };
  }
  const read = (t, o) => B.read(t.texture || t, o);
  function api(part) {
    const base = part.url || (typeof location !== 'undefined' ? location.href : undefined);
    const pair = (v) =>
      Array.isArray(v) &&
      v.length === 2 &&
      ((typeof v[1] === 'object' && v[1] && !v[1].data && !v[1].width && !v[1].channels && !isGPU(v[1])) ||
        (typeof v[1] === 'string' && KIND[v[1]]));
    return {
      version: TEX_VERSION,
      bc: cfg.bc,
      sampler,
      samplerClamp,
      wgsl: TX_WGSL,
      base,
      wgslAs: (prefix) => txWGSL(prefix),
      load: (s, o) => loadTex(s, o, base),
      array: (list, o) => loadTex(list, { ...(typeof o === 'string' ? { kind: o } : o), array: true }, base),
      async loadAll(spec, o = {}) {
        if (typeof spec === 'string') {
          const url = new URL(spec, base).href,
            P = await openPack(url);
          const items = P.head.items.filter((i) => i.type === 'texture' && (!o.only || o.only.includes(i.name)));
          const { only, ...rest } = o;
          return Object.fromEntries(
            await Promise.all(items.map(async (i) => [i.name, await loadItem(P, i, rest, url, base)])),
          );
        }
        if (Array.isArray(spec)) return Promise.all(spec.map((s) => loadTex(s, o, base)));
        return Object.fromEntries(
          await Promise.all(
            Object.entries(spec).map(async ([k, v]) => [
              k,
              pair(v)
                ? await loadTex(v[0], { ...o, ...(typeof v[1] === 'string' ? { kind: v[1] } : v[1]) }, base)
                : await loadTex(v, o, base),
            ]),
          ),
        );
      },
      loadSet: (s, o) => loadSet(s, o, base),
      decode: (s, o) => decodeCPU(s, o, base),
      prefetch: (s) => {
        const p = openPack(split(s, base).url);
        p.catch(() => {});
        return p.then(() => {});
      },
      async inspect(src) {
        const P = await openPack(new URL(src, base).href);
        return P.head.items.map(({ layers, ...i }) => ({ ...i, layers: layers.length }));
      },
      compress,
      read,
      stats,
      at: (url) => api({ ...part, url: String(url) }),
    };
  }
  function install(ctx, part) {
    const A = api(part),
      url0 = ctx.url,
      views = new Map();
    Object.defineProperty(ctx, 'textures', {
      enumerable: true,
      configurable: true,
      get() {
        if (this === ctx || !this || typeof this.url !== 'function' || this.url === url0) return A;
        let v = views.get(this.url);
        if (!v) {
          try {
            v = api({ ...part, url: new URL('.', this.url('x')).href });
          } catch {
            v = A;
          }
          views.set(this.url, v);
        }
        return v;
      },
      set(v) {
        Object.defineProperty(this, 'textures', { value: v, enumerable: true, configurable: true, writable: true });
      },
    });
    return A;
  }
  let warm = false;
  for (const p of E.parts || []) {
    const d = p.mod && p.mod.preload;
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.then === 'function') continue;
    const A = api({
      name: p.name,
      url:
        p.mod.url ||
        new URL(p.standin ? `../../standin/${p.slot}.js` : `../../parts/${p.name}/index.js`, import.meta.url).href,
    });
    const quiet = (x) => x.catch(() => {});
    try {
      if (d.textures) quiet(A.loadAll(d.textures));
      if (d.set) quiet(A.loadSet(d.set, d.setOptions));
      if (d.fetch) for (const f of [].concat(d.fetch)) quiet(A.prefetch(f));
      warm = true;
    } catch (e) {
      warn(`preload ${p.name}: ${e.message}`);
    }
  }
  if (warm || (opts.texWarm && !off(opts.texWarm))) B.init().catch(() => {});
  const root = {
    version: TEX_VERSION,
    ctx: (part, ctx) => {
      if (ctx && typeof ctx === 'object') {
        install(ctx, part);
        return { materials: lib };
      }
      return { materials: lib, textures: api(part) };
    },
    stats: () => ({ ...(lib ? lib.stats() : {}), ...stats(), ...(seen && { used: used() }) }),
    compress,
    bc: cfg.bc,
    releaseBC: () =>
      B.bc()
        .then((b) => b?.release())
        .catch(() => {}),
    api,
    dispose() {
      for (const h of [...live]) h.destroy();
      B.dispose();
      decoder.dispose();
      lib?.dispose();
      obs?.disconnect();
      cache.clear();
      packs.clear();
      if (registry().get(dev) === root) registry().delete(dev);
    },
  };
  registry().set(dev, root);
  return root;
}
