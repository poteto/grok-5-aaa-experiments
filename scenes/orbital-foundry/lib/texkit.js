import {
  streamSurface,
  streamParts,
  streamConfig,
  streamStats,
  streamReg,
  isStreamSpec,
  attachStream,
  STREAM_API,
  STREAM_WGSL,
  APPLY_WGSL,
  surfaceCode,
  lostSurface,
  partsArm,
} from './texkit_stream.js';
import './texkit_pool.js';
import { __fitIn } from './fit-twin-3.js';
export const streamUpgrade = () => false,
  streamFinish = () => -1,
  upgradeConfig = (o) => o || {},
  upgradeLib = () => {},
  upgradeOn = () => false,
  upgradeStats = () => null,
  UPGRADE_PRESETS = {},
  UPGRADE_RECIPES = {};
const UPG = {
  streamUpgrade,
  streamFinish,
  upgradeConfig,
  upgradeLib,
  upgradeOn,
  upgradeStats,
  UPGRADE_PRESETS,
  UPGRADE_RECIPES,
};
const UPG_OFF =
  '\nfn tx_finishW(f: f32) -> f32 { return 0.0; }\nfn tx_finish(k: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return vec4f(0.0); }\n';
import { replaced, aliasCode } from './texkit_mem.js';
import { streamRelease } from './texkit_stream.js';
export { streamRelease };
export { streamSurface, streamParts, streamConfig, streamStats };
import { streamLayout, streamAtlas } from './texkit_in.js';
export { streamLayout, streamAtlas };
// Generators of maps whose texels were let go once uploaded, so that a later attach can ask again.
const AGAIN = new WeakMap();
const mkKit = () => ({ sets: new Map(), parts: [], post: new Map(), live: null, sealed: false, opts: {} });
const REG = (streamReg.kit =
  streamReg === globalThis.__streamReg ? (globalThis.__texkitReg ||= mkKit()) : streamReg.kit || mkKit());
const now = () => performance.now();
const warn = (...a) => console.warn('texkit: ' + a.join(' '));
const ident = (s) =>
  String(s)
    .replace(/[^A-Za-z0-9_]/g, '_')
    .replace(/__+/g, '_');
const isUrl = (v) => typeof v === 'string' || (typeof URL !== 'undefined' && v instanceof URL);
const cfgNow = (c) => ({
  ...REG.opts,
  ...(c?.tex || {}),
  ...(globalThis.__cfg?.config?.tex || {}),
  ...(globalThis.__cfg?.tex || {}),
});
/*                      */
export const texName = (set, map) => 'TX_' + ident(set) + '_' + ident(map);
/*                                                                                */
export function texConfig(o) {
  Object.assign(REG.opts, o);
  return REG.opts;
}
/* 
                                                                                      
                                                                                      
 */
const handleOf = (S) =>
  (S.handle ||= {
    name: (k) => texName(S.name, k),
    set: S.name,
    has: (k) => S.maps.has(k) || !!REG.live?.maps.some((m) => m.set === S.name && m.name === k),
    get maps() {
      return Object.fromEntries(
        [...S.maps.keys(), ...(REG.live?.maps || []).filter((m) => m.set === S.name).map((m) => m.name)].map((k) => [
          k,
          texName(S.name, k),
        ]),
      );
    },
  });
export function textures(set, maps, defaults = {}) {
  let S = REG.sets.get(set);
  if (!S) REG.sets.set(set, (S = { name: set, maps: new Map(), files: [] }));
  handleOf(S);
  defaults ||= {};
  if (!maps) return S.handle;
  if (Array.isArray(maps))
    maps = Object.fromEntries(
      maps.filter(Boolean).map((m, i) => (Array.isArray(m) ? m : [m.name ?? m.id ?? String(i), m])),
    );
  else if (maps instanceof Map) maps = Object.fromEntries(maps);
  if (!isUrl(maps) && Object.values(maps).some(isStreamSpec)) {
    const rest = {};
    for (const [k, v] of Object.entries(maps)) {
      if (isStreamSpec(v)) streamSurface(texName(set, k), { ...defaults, ...v });
      else rest[k] = v;
    }
    maps = rest;
  }
  if (
    REG.sealed &&
    !(isUrl(maps) ? S.files.some((f) => f.url === String(maps)) : Object.keys(maps).every((k) => S.maps.has(k)))
  )
    warn(`${set}: registered after materials were made; ignored`);
  if (REG.sealed) return S.handle;
  if (isUrl(maps)) {
    if (!S.files.some((f) => f.url === String(maps)))
      S.files.push({ url: String(maps), defaults, file: openFile(String(maps), defaults.stream) });
  } else {
    for (const [k, v] of Object.entries(maps)) {
      if (S.maps.has(k) || v == null || v === false) continue;
      const spec = {
        ...defaults,
        ...(isUrl(v)
          ? { src: v }
          : ArrayBuffer.isView(v) || v instanceof ArrayBuffer || typeof v === 'function' || v.then
            ? { data: v }
            : v),
      };
      for (const q in spec) if (spec[q] === undefined) delete spec[q];
      if (Array.isArray(spec.size)) {
        spec.width ??= spec.size[0];
        spec.height ??= spec.size[1];
      }
      if (spec.w && !spec.width) {
        spec.width = spec.w;
        spec.height ??= spec.h;
      }
      if (!spec.bake && typeof spec.wgsl === 'string') spec.bake = spec.wgsl;
      if (typeof spec.bake === 'function') spec.bake = spec.bake(spec);
      const src =
        spec.src ||
        spec.url ||
        spec.file ||
        spec.path ||
        spec.href ||
        spec.bin ||
        (isUrl(spec.data) ? spec.data : null);
      if (src && isUrl(src)) {
        spec.file = openFile(String(src), spec.stream);
        if (isUrl(spec.data)) delete spec.data;
      } else {
        if (typeof spec.data === 'function' || spec.data?.then) {
          if (!__fitIn) {
            if (typeof spec.data === 'function') AGAIN.set(spec, spec.data);
          }
          spec.pending = Promise.resolve().then(() => (typeof spec.data === 'function' ? spec.data() : spec.data));
          spec.pending.catch(() => {});
        }
      }
      S.maps.set(k, spec);
    }
  }
  return S.handle;
}
export function textureParts(match, o) {
  const key = o.key || JSON.stringify(o) + String(match);
  if (!REG.sealed && !REG.parts.some((p) => p.key === key)) REG.parts.push({ key, match, o });
}
/* 
                                                                                                            
                                                    
 */
export function textureShader(name, wgsl) {
  if (!REG.sealed) REG.post.set(name, wgsl);
}
// ------------------------------------------------------------------ files
const MAGIC = (b) => String.fromCharCode(b[0], b[1], b[2], b[3]);
const FILES = new Map();
function openFile(url, lazy) {
  let F = FILES.get(url);
  if (F) {
    if (!lazy) F.all();
    return F;
  }
  F = { url, bytes: 0, parts: [] };
  const get = async (u) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`cannot load ${u} (${r.status})`);
    const b = new Uint8Array(await r.arrayBuffer());
    F.bytes += b.length;
    return b;
  };
  const parse = (b) => {
    if (MAGIC(b) !== 'TXK1') {
      F.raw = true;
      return (F.head = { maps: [], raw: true });
    }
    const n = new DataView(b.buffer, b.byteOffset).getUint32(4, true);
    F.base = 8 + n;
    return (F.head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))));
  };
  F.all = () =>
    (F.p0 ||= get(url).then((b) => {
      F.parts[0] = b;
      if (!F.head) parse(b);
      return b;
    }));
  F.part = (i) =>
    i === 0
      ? F.all()
      : (F.parts[i] ||= get(new URL(F.head.parts[i - 1], new URL(url, globalThis.location?.href)).href));
  if (lazy)
    F.header = (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`cannot load ${url} (${r.status})`);
      const rd = r.body.getReader();
      let b = new Uint8Array(0),
        need = 8;
      for (;;) {
        const { done, value } = await rd.read();
        if (value) {
          const c = new Uint8Array(b.length + value.length);
          c.set(b);
          c.set(value, b.length);
          b = c;
        }
        if (b.length >= 8) need = MAGIC(b) !== 'TXK1' ? Infinity : 8 + new DataView(b.buffer).getUint32(4, true);
        if (done) {
          F.p0 = Promise.resolve(b);
          F.parts[0] = b;
          F.bytes += b.length;
          return parse(b);
        }
        if (b.length >= need) {
          rd.cancel().catch(() => {});
          return parse(b);
        }
      }
    })();
  else F.header = F.all().then(() => F.head);
  F.header.catch(() => {});
  FILES.set(url, F);
  return F;
}
import { gunzip, expand, toNormal, unpack } from './texkit_unpack.js';

let POOL = null;
function pool(n) {
  if (POOL) return POOL;
  const W = [],
    Q = [],
    live = new Map();
  let id = 0,
    broken = typeof Worker === 'undefined';
  const local = (j) => unpack(j.m).then(j.ok, j.no);
  const fail = () => {
    broken = true;
    for (const w of W) w.w.terminate();
    W.length = 0;
    for (const j of [...live.values(), ...Q.splice(0)]) local(j);
    live.clear();
  };
  const next = () => {
    for (const w of W)
      if (!w.j && Q.length) {
        const j = (w.j = Q.shift());
        live.set(j.m.id, j);
        w.w.postMessage(j.m);
      }
  };
  if (!broken)
    try {
      for (let i = 0; i < n; i++) {
        const w = { w: new Worker(new URL('./texkit_unpack.js', import.meta.url), { type: 'module' }), j: null };
        W.push(w);
        w.w.onmessage = (e) => {
          const j = w.j;
          w.j = null;
          live.delete(e.data.id);
          if (e.data.err) j.no(new Error(e.data.err));
          else j.ok(e.data.out);
          next();
        };
        w.w.onerror = (e) => {
          e.preventDefault?.();
          fail();
        };
      }
    } catch {
      fail();
    }
  return (POOL = {
    run: (m) =>
      new Promise((ok, no) => {
        const j = { m: { ...m, id: id++ }, ok, no };
        if (broken) local(j);
        else {
          Q.push(j);
          next();
        }
      }),
    end: () => {
      if (live.size || Q.length) return;
      for (const w of W) w.w.terminate();
      W.length = 0;
      broken = true;
      POOL = null;
    },
  });
}

const CH = {
  r8: 1,
  rg8: 2,
  rgb8: 3,
  rgba8: 4,
  r: 1,
  rg: 2,
  rgb: 3,
  rgba: 4,
  r8unorm: 1,
  rg8unorm: 2,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
};
const pair = (v) => (v == null ? null : Array.isArray(v) ? [+v[0], +(v[1] ?? v[0])] : [+v, +v]);
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function bytes8(d) {
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (d instanceof Uint8Array || d instanceof Uint8ClampedArray)
    return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  const o = new Uint8Array(d.length),
    k = d instanceof Uint16Array ? 255 / 65535 : 255;
  for (let i = 0; i < d.length; i++) {
    const v = d[i] * k;
    o[i] = v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
  }
  return o;
}
async function gather() {
  const maps = [];
  const add = (set, name, spec, e, F) => {
    const o = { ...(e || {}), ...spec };
    const kind =
      o.kind === 'colour' || o.kind === 'albedo' || o.srgb || o.format === 'rgba8unorm-srgb'
        ? 'color'
        : o.kind === 'normals'
          ? 'normal'
          : o.kind || 'data';
    let w = (e ? e.w : o.width || o.size) | 0,
      h = (e ? e.h : o.height || o.width || o.size) | 0;
    const layers = Math.max(1, (e ? e.layers : o.layers) | 0 || 1);
    if (!e && !w && o.data) {
      const n = (o.data.length ?? o.data.byteLength) / layers / (CH[o.format] || 4),
        q = Math.round(Math.sqrt(n));
      if (q * q === n) w = h = q;
    }
    if (w < 1 || h < 1) {
      warn(`${set}.${name}: no size`);
      return;
    }
    let c = e ? e.c : o.channels || CH[o.format] || 0;
    if (!e && o.data) {
      const n = w * h * layers,
        got = Math.round((o.data.length ?? o.data.byteLength) / n);
      if (got >= 1 && got <= 4) c = got;
    }
    if (!c) c = kind === 'normal' ? 2 : 4;
    const rect = o.rect ? o.rect.map(Number) : null,
      tile = pair(o.tile);
    const wrap =
      o.wrap === 'clamp-to-edge'
        ? 'clamp'
        : o.wrap === 'mirror-repeat'
          ? 'mirror'
          : o.wrap || (rect ? 'clamp' : 'repeat');
    const xf = rect
      ? [rect[0], rect[1], 1 / (rect[2] - rect[0]), 1 / (rect[3] - rect[1])]
      : tile
        ? [0, 0, 1 / tile[0], 1 / tile[1]]
        : [0, 0, 1, 1];
    let g = c === 3 ? 4 : c,
      srgb = false;
    if (kind === 'normal') g = o.variance === false ? 2 : 4;
    else if (kind === 'color') {
      g = 4;
      srgb = true;
    }
    let fb =
      o.fallback != null
        ? [].concat(o.fallback)
        : e?.mean
          ? e.mean.slice()
          : kind === 'normal'
            ? [0.5, 0.5, 1, 1]
            : [0.5, 0.5, 0.5, 1];
    const given = o.fallback != null;
    fb = [fb[0], fb[1] ?? (fb.length === 1 ? fb[0] : 0), fb[2] ?? (fb.length === 1 ? fb[0] : 0), fb[3] ?? 1];
    if (kind === 'normal') fb = [fb[0], fb[1], 0, 1];
    else if (srgb && !given) fb = [s2l(fb[0]), s2l(fb[1]), s2l(fb[2]), fb[3]];
    maps.push({
      id: maps.length,
      set,
      name,
      sym: texName(set, name),
      w,
      h,
      c,
      g,
      srgb,
      layers,
      kind,
      wrap,
      rect,
      xf,
      fb,
      given,
      stream: !!o.stream && !!(e || o.pending),
      bc: o.compress,
      e,
      F,
      spec: o,
    });
  };
  for (const S of REG.sets.values()) {
    for (const f of S.files) {
      try {
        const H = await f.file.header;
        if (H.raw) throw new Error(f.url + ' is not a packed texture');
        for (const e of H.maps) if (!S.maps.has(e.name)) add(S.name, e.name, f.defaults, e, f.file);
      } catch (err) {
        warn(S.name, err.message);
      }
    }
    for (const [k, spec] of S.maps) {
      try {
        if (spec.file) {
          const H = await spec.file.header;
          if (H.raw) {
            let b = await spec.file.all();
            if (b[0] === 0x1f && b[1] === 0x8b) b = await gunzip(b);
            const { file, src, url, path, href, bin, ...rest } = spec;
            add(S.name, k, { ...rest, data: b }, null, null);
            continue;
          }
          const e = H.maps.find((m) => m.name === (spec.map || k)) || H.maps[0];
          add(S.name, k, spec, e, spec.file);
          continue;
        }
        if (spec.pending && !(spec.stream && spec.width && spec.format)) {
          let d = await spec.pending;
          if (d && d.data) {
            Object.assign(spec, { ...d, ...Object.fromEntries(Object.entries(spec).filter(([q]) => q !== 'data')) });
            d = d.data;
          }
          if (d instanceof ArrayBuffer) d = new Uint8Array(d);
          if (
            d instanceof Uint8Array &&
            d[0] === 0x1f &&
            d[1] === 0x8b &&
            d.length !== (spec.width | 0) * ((spec.height || spec.width) | 0) * (CH[spec.format] || 0)
          )
            d = await gunzip(d);
          spec.data = d;
          spec.pending = null;
        }
        if (!spec.data && !spec.bake && !spec.pending) {
          warn(`${S.name}.${k}: no data`);
          continue;
        }
        add(S.name, k, spec, null, null);
      } catch (err) {
        warn(`${S.name}.${k}:`, err.message);
      }
    }
  }
  return maps;
}

async function strips(m, put) {
  const { w, h, c } = m;
  if (m.e) {
    const F = m.F;
    await F.all();
    const list = m.e.chunks,
      P = m.many ? pool(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))) : { run: unpack };
    for (const p of new Set(list.map((q) => q[0]))) F.part(p).catch(() => {});
    await Promise.all(
      list.map(async ([p, off, len, l, y, rows, f]) => {
        const b = await F.part(p),
          s = (p ? 4 : F.base) + off;
        {
          const __d = await P.run({
            b: b.subarray(s, s + len),
            w,
            rows,
            c,
            f,
            g: m.G.g,
            nrm: m.kind === 'normal' && m.g === 4,
          });
          put(l, y, rows, __d, true);
          globalThis.__mf?.(__d);
        }
      }),
    );
    return;
  }
  let d = m.spec.pending ? await m.spec.pending : m.spec.data;
  if (d?.data) d = d.data;
  d = bytes8(d);
  const n = w * h * c;
  if (d.length < n * m.layers) throw new Error(`${m.set}.${m.name}: ${d.length} bytes for ${w}x${h}x${c}`);
  for (let l = 0; l < m.layers; l++) put(l, 0, h, d.subarray(l * n, (l + 1) * n));
}

const GF = (g, srgb) => (g === 1 ? 'r8unorm' : g === 2 ? 'rg8unorm' : srgb ? 'rgba8unorm-srgb' : 'rgba8unorm');
const VS = `struct VO { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn txv(@builtin(vertex_index) k: u32) -> VO { let q = vec2f(f32((k << 1u) & 2u), f32(k & 2u)); var o: VO; o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }`;
const BLIT =
  VS +
  `
struct BU { r: vec4f, m: vec4f, f: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> U: BU;
@fragment fn txf(v: VO) -> @location(0) vec4f {
  let uv = U.r.xy + v.uv * U.r.zw; let mode = i32(U.m.x);
  if (mode == 0) { return textureSampleLevel(src, smp, uv, 0.0); }
  if (mode == 3) { //                      
    var a = vec4f(0.0); let n = i32(U.m.w); let st = U.m.yz / f32(n);
    for (var j = 0; j < n; j++) { for (var i = 0; i < n; i++) { a += textureSampleLevel(src, smp, uv + (vec2f(f32(i), f32(j)) + 0.5 - 0.5 * f32(n)) * st, 0.0); } }
    return a / f32(n * n);
  }
  // normal mip: mean slope and the variance it hides
  let d = U.m.yz * 0.25; var s = vec2f(0.0); var q = 0.0; var al = 0.0;
  for (var k = 0; k < 4; k++) {
    let t = textureSampleLevel(src, smp, uv + d * vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1) * 2.0 - 1.0), 0.0);
    let n = t.xy * 2.0 - 1.0; s += n; q += dot(n, n) + t.z * t.z; al += t.w;
  }
  s *= 0.25; let vr = max(q * 0.25 - dot(s, s), 0.0);
  return vec4f(s * 0.5 + 0.5, sqrt(vr), al * 0.25);
}`;
function gpu(device) {
  const TU = GPUTextureUsage,
    mod = device.createShaderModule({ code: BLIT, label: 'texkit mips' });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: {} },
      { binding: 1, visibility: 2, sampler: {} },
      { binding: 2, visibility: 2, buffer: { hasDynamicOffset: true } },
    ],
  });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    pipes = new Map(),
    smps = {};
  const smp = (a) =>
    (smps[a] ||= device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: a, addressModeV: a }));
  const desc = (f) => ({
    label: 'texkit mips',
    layout: pl,
    vertex: { module: mod, entryPoint: 'txv' },
    fragment: { module: mod, entryPoint: 'txf', targets: [{ format: f }] },
  });
  const pipe = (f) => {
    let p = pipes.get(f);
    if (!p) pipes.set(f, (p = device.createRenderPipeline(desc(f))));
    return p;
  };
  const blank = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING }).createView();
  const CAP = 512;
  let jobs = [];
  const view = (t, l, m) =>
    t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
  function flush() {
    if (!jobs.length) return;
    const ub = device.createBuffer({ size: jobs.length * 256, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true }),
      A = new Float32Array(ub.getMappedRange());
    jobs.forEach((j, i) => A.set(j.u, i * 64));
    ub.unmap();
    const enc = device.createCommandEncoder({ label: 'texkit' });
    jobs.forEach((j, i) => {
      const p = enc.beginRenderPass({
        colorAttachments: [{ view: j.dst, loadOp: 'clear', storeOp: 'store', clearValue: j.clear || [0, 0, 0, 0] }],
      });
      if (j.bake) {
        p.setPipeline(j.bake.pipe);
        p.setBindGroup(
          0,
          device.createBindGroup({
            layout: j.bake.pipe.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: { buffer: ub, size: 48 } }],
          }),
          [i * 256],
        );
        p.draw(3);
      } else if (!j.clear) {
        p.setPipeline(pipe(j.f));
        p.setBindGroup(
          0,
          device.createBindGroup({
            layout: bgl,
            entries: [
              { binding: 0, resource: j.src || blank },
              { binding: 1, resource: smp(j.a || 'clamp-to-edge') },
              { binding: 2, resource: { buffer: ub, size: 48 } },
            ],
          }),
          [i * 256],
        );
        p.draw(3);
      }
      p.end();
    });
    device.queue.submit([enc.finish()]);
    ub.destroy();
    jobs = [];
  }
  const push = (j) => {
    jobs.push(j);
    if (jobs.length >= CAP) flush();
  };
  return {
    view,
    flush,
    warm: (fs) =>
      Promise.all(
        [...new Set(fs)].map((f) =>
          device.createRenderPipelineAsync(desc(f)).then(
            (p) => {
              pipes.set(f, p);
            },
            () => {},
          ),
        ),
      ),
    blit(dst, f, src, { r = [0, 0, 1, 1], mode = 0, m = [0, 0, 0], a } = {}) {
      push({ dst, f, src, a, u: [...r, mode, ...m, 0, 0, 0, 0] });
    },
    clear(dst, c) {
      push({ dst, clear: c, u: [0] });
    },
    bake(dst, bake, u) {
      push({ dst, bake, u });
    },
    mips(t, l, f, normal, a) {
      for (let k = 1; k < t.mipLevelCount; k++) {
        const w = Math.max(1, t.width >> k),
          h = Math.max(1, t.height >> k);
        push({
          dst: view(t, l, k),
          f,
          src: view(t, l, k - 1),
          a,
          u: [0, 0, 1, 1, normal ? 2 : 0, 1 / w, 1 / h, 0, 0, 0, 0, 0],
        });
      }
    },
  };
}
const BAKES = new WeakMap();
function bakePipe(device, m, f) {
  const code =
    VS +
    `
struct TxB { r: vec4f, s: vec4f, k: vec4u };
@group(0) @binding(0) var<uniform> txb: TxB;
${m.spec.bake}
@fragment fn txf(v: VO) -> @location(0) vec4f {
  var uv = txb.r.xy + v.uv * txb.r.zw;
  if (txb.k.y == 1u) { uv = fract(uv); } else { uv = clamp(uv, vec2f(0.0), vec2f(1.0)); }
  let c = bake(uv, uv * txb.s.xy, txb.k.x);
  ${m.kind === 'normal' && m.g === 4 ? `return vec4f(c.xy, 0.0, ${m.c === 4 ? 'c.w' : '1.0'});` : 'return c;'}
}`;
  let C = BAKES.get(device);
  if (!C) BAKES.set(device, (C = new Map()));
  const key = f + code;
  let P = C.get(key);
  if (!P) {
    C.set(key, (P = bakeMake(device, m, f, code)));
    P.catch(() => {});
  }
  return P;
}
async function bakeMake(device, m, f, code) {
  const mod = device.createShaderModule({ code, label: 'texkit bake ' + m.name });
  const bgl = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 2, buffer: { hasDynamicOffset: true } }],
  });
  const pipe = await device.createRenderPipelineAsync({
    label: 'texkit bake',
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    vertex: { module: mod, entryPoint: 'txv' },
    fragment: { module: mod, entryPoint: 'txf', targets: [{ format: f }] },
  });
  return { pipe };
}
const bakeU = (r, w, h, l, rep) => {
  const a = new Float32Array(12);
  a.set([...r, w, h, 0, 0]);
  new Uint32Array(a.buffer).set([l, rep ? 1 : 0], 8);
  return a;
};

const mipBytes = (w, h, b) => Math.round((w * h * b * 4) / 3);
const ADDR = { repeat: 'repeat', clamp: 'clamp-to-edge', mirror: 'mirror-repeat' };
function plan(maps, L, slots, cfg, canBC) {
  const maxD = Math.min(L.maxTextureDimension2D || 8192, cfg.maxSize || 16384),
    pageAt = Math.min(maxD, cfg.page || maxD);
  const scale = cfg.scale || 1,
    budget = (cfg.budgetMB || 1024) * 1048576;
  const groups = new Map();
  for (const m of maps) {
    let w = Math.max(1, Math.round(m.w * scale)),
      h = Math.max(1, Math.round(m.h * scale));
    let bc = !!(m.bc ?? cfg.compress) && canBC && m.g === 4 && !m.stream;
    m.pg = null;
    if (Math.max(w, h) > pageAt) {
      const S = Math.min(4096, 2 ** Math.floor(Math.log2(pageAt))),
        G = S >= 1024 ? 32 : 8,
        C = S - 2 * G,
        nx = Math.ceil(w / C),
        ny = Math.ceil(h / C);
      const cx = Math.ceil(w / nx / 32) * 32,
        cy = Math.ceil(h / ny / 32) * 32,
        fit = (c) => Math.min(S, c + 2 * G);
      m.pg = {
        SX: fit(cx),
        SY: fit(cy),
        G,
        CX: Math.min(C, cx),
        CY: Math.min(C, cy),
        nx,
        ny,
        W: w,
        H: h,
        top: Math.log2(G) - 1,
      };
      m.n = (nx * ny + 1) * m.layers;
      w = m.pg.SX;
      h = m.pg.SY;
    } else m.n = m.layers;
    if (bc) {
      w = Math.ceil(w / 4) * 4;
      h = Math.ceil(h / 4) * 4;
    }
    const key = [m.g, m.srgb, w, h, bc, m.stream].join();
    let G = groups.get(key);
    if (!G) groups.set(key, (G = { g: m.g, srgb: m.srgb, w, h, bc, stream: m.stream, maps: [] }));
    G.maps.push(m);
  }
  let list = [...groups.values()];
  const count = (G) => G.maps.reduce((s, m) => s + m.n, 0),
    cost = (G) => mipBytes(G.w, G.h, G.bc ? 1 : G.g) * count(G);
  const slack = list.reduce((s, G) => s + cost(G), 0) * 0.1 + (8 << 20);
  let spent = 0;
  while (list.length > 1) {
    let best = null;
    const must = list.length > slots;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j];
        const paged = [...a.maps, ...b.maps].some((m) => m.pg);
        if (paged && (a.w !== b.w || a.h !== b.h)) continue;
        const mixS = a.srgb !== b.srgb,
          g = mixS ? 4 : Math.max(a.g, b.g),
          w = Math.max(a.w, b.w),
          h = Math.max(a.h, b.h),
          stream = a.stream || b.stream,
          bc = a.bc && b.bc;
        if (
          !must &&
          (mixS || a.stream !== b.stream || a.bc !== b.bc || count(a) + count(b) > (L.maxTextureArrayLayers || 256))
        )
          continue;
        const c = mipBytes(w, h, bc ? 1 : g) * (count(a) + count(b)) - cost(a) - cost(b) + (mixS ? 1e9 : 0);
        if (!best || c < best.c)
          best = { c, i, j, G: { g, srgb: a.srgb && b.srgb, w, h, bc, stream, maps: [...a.maps, ...b.maps] } };
      }
    if (!must && (!best || spent + best.c > slack)) break;
    if (best && !must) spent += best.c;
    if (!best) {
      list.sort((p, q) => cost(q) - cost(p));
      for (const m of list.pop().maps) {
        m.lost = true;
        warn(`${m.set}.${m.name}: no texture slot left`);
      }
      continue;
    }
    list[best.i] = best.G;
    list.splice(best.j, 1);
  }
  let total = list.reduce((s, G) => s + cost(G), 0);
  if (total > budget && canBC && cfg.compress !== false)
    for (const G of list)
      if (!G.bc && G.g === 4 && !G.stream && G.maps.every((m) => m.bc !== false)) {
        total -= cost(G);
        G.bc = true;
        G.w = Math.ceil(G.w / 4) * 4;
        G.h = Math.ceil(G.h / 4) * 4;
        total += cost(G);
        if (total <= budget) break;
      }
  while (total > budget) {
    const G = list
      .filter((G) => !G.maps.some((m) => m.pg) && Math.max(G.w, G.h) > 64)
      .sort((p, q) => cost(q) - cost(p))[0];
    if (!G) break;
    total -= cost(G);
    G.w = Math.max(4, G.w >> 1);
    G.h = Math.max(4, G.h >> 1);
    if (G.bc) {
      G.w = Math.ceil(G.w / 4) * 4;
      G.h = Math.ceil(G.h / 4) * 4;
    }
    total += cost(G);
    G.cut = true;
  }
  if (list.some((G) => G.cut)) warn(`over ${cfg.budgetMB || 1024} MB of GPU memory; some maps were halved`);
  list.forEach((G, i) => {
    G.i = i;
    G.f = GF(G.g, G.srgb);
    G.n = count(G);
    G.bytes = cost(G);
    let l = 0;
    for (const m of G.maps) {
      m.G = G;
      m.l = l;
      l += m.n;
      m.soft = m.srgb && !G.srgb;
      if (m.kind === 'normal') m.var = m.g === 4;
    }
  });
  return list;
}

async function fill(device, X, m, target) {
  const G = m.G,
    TU = GPUTextureUsage,
    f = G.f,
    a = ADDR[m.wrap] || 'repeat',
    nrm = m.kind === 'normal' && m.g === 4;
  const up = (t, l, y, rows, w, d, x = 0) =>
    device.queue.writeTexture({ texture: t, origin: [x, y, l] }, d, { bytesPerRow: w * G.g }, [w, rows]);
  const conv = (d, rows, done) => (done ? d : nrm ? toNormal(d, m.c, m.w * rows) : expand(d, m.c, G.g, m.w * rows));
  const tmp = [];
  try {
    if (!m.pg) {
      if (m.spec.bake) {
        const B = await bakePipe(device, m, f);
        for (let l = 0; l < m.layers; l++) {
          X.bake(X.view(target, m.l + l, 0), B, bakeU([0, 0, 1, 1], m.w, m.h, l, false));
          X.mips(target, m.l + l, f, nrm, a);
        }
      } else if (m.w === G.w && m.h === G.h) {
        await strips(m, (l, y, rows, d, k) => up(target, m.l + l, y, rows, m.w, conv(d, rows, k)));
        for (let l = 0; l < m.layers; l++) X.mips(target, m.l + l, f, nrm, a);
      } else {
        const t = device.createTexture({
          size: [m.w, m.h, m.layers],
          format: f,
          usage: TU.TEXTURE_BINDING | TU.COPY_DST,
        });
        tmp.push(t);
        await strips(m, (l, y, rows, d, k) => up(t, l, y, rows, m.w, conv(d, rows, k)));
        const taps = Math.min(4, Math.ceil(Math.max(m.w / G.w, m.h / G.h)));
        for (let l = 0; l < m.layers; l++) {
          X.blit(
            X.view(target, m.l + l, 0),
            f,
            X.view(t, l, 0),
            taps < 2
              ? { mode: 0, a }
              : nrm
                ? { mode: 2, m: [1 / G.w, 1 / G.h, 0], a }
                : { mode: 3, m: [1 / G.w, 1 / G.h, taps], a },
          );
          X.mips(target, m.l + l, f, nrm, a);
        }
      }
    } else {
      const { SX, SY, G: g, CX, CY, nx, ny, W, H } = m.pg,
        per = nx * ny + 1,
        rep = m.wrap === 'repeat';
      const rectOf = (px, py) => [(px * CX - g) / W, (py * CY - g) / H, SX / W, SY / H];
      if (m.spec.bake) {
        const B = await bakePipe(device, m, f);
        for (let l = 0; l < m.layers; l++) {
          const b = m.l + l * per;
          for (let py = 0; py < ny; py++)
            for (let px = 0; px < nx; px++) {
              const k = b + py * nx + px;
              X.bake(X.view(target, k, 0), B, bakeU(rectOf(px, py), W, H, l, rep));
              X.mips(target, k, f, nrm);
            }
          X.bake(X.view(target, b + per - 1, 0), B, bakeU([0, 0, 1, 1], W, H, l, rep));
          X.mips(target, b + per - 1, f, nrm, a);
          X.flush();
        }
      } else {
        const full = new Uint8Array(m.w * m.h * G.g * m.layers);
        await strips(m, (l, y, rows, d, k) => full.set(conv(d, rows, k), (l * m.h + y) * m.w * G.g));
        const kx = m.w / W,
          ky = m.h / H,
          cc = G.g;
        const ix = (v, n) => (rep ? ((v % n) + n) % n : v < 0 ? 0 : v >= n ? n - 1 : v);
        const buf = new Uint8Array(SX * SY * cc),
          col = new Int32Array(SX);
        const put = (k) => {
          up(target, k, 0, SY, SX, buf);
          X.mips(target, k, f, nrm);
        };
        for (let l = 0; l < m.layers; l++) {
          const base = l * m.w * m.h * cc,
            b = m.l + l * per;
          for (let py = 0; py < ny; py++)
            for (let px = 0; px < nx; px++) {
              for (let x = 0; x < SX; x++) col[x] = ix(Math.floor((px * CX - g + x) * kx), m.w) * cc;
              const x0 = px * CX - g,
                direct = kx === 1 && x0 >= 0 && x0 + SX <= m.w;
              for (let y = 0; y < SY; y++) {
                const r = base + ix(Math.floor((py * CY - g + y) * ky), m.h) * m.w * cc,
                  o = y * SX * cc;
                if (direct) buf.set(full.subarray(r + x0 * cc, r + (x0 + SX) * cc), o);
                else
                  for (let x = 0; x < SX; x++) for (let c = 0; c < cc; c++) buf[o + x * cc + c] = full[r + col[x] + c];
              }
              put(b + py * nx + px);
            }
          const sx = m.w / SX,
            sy = m.h / SY,
            T = Math.min(4, Math.max(1, Math.ceil(Math.max(sx, sy))));
          for (let y = 0; y < SY; y++)
            for (let x = 0; x < SX; x++)
              for (let c = 0; c < cc; c++) {
                let s = 0;
                for (let j = 0; j < T; j++) {
                  const r = base + Math.min(m.h - 1, ((y + (j + 0.5) / T) * sy) | 0) * m.w * cc + c;
                  for (let i = 0; i < T; i++) s += full[r + Math.min(m.w - 1, ((x + (i + 0.5) / T) * sx) | 0) * cc];
                }
                buf[(y * SX + x) * cc + c] = s / (T * T);
              }
          put(b + per - 1);
        }
      }
    }
    X.flush();
  } finally {
    X.flush();
    for (const t of tmp) t.destroy();
  }
}
function blankFill(X, m, target) {
  for (let l = 0; l < m.n; l++)
    for (let k = 0; k < target.mipLevelCount; k++) X.clear(X.view(target, m.l + l, k), m.fb);
  X.flush();
}

const F = (v) => {
  const s = String(+(+v).toPrecision(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
const V2 = (a, b) => `vec2f(${F(a)}, ${F(b)})`,
  V4 = (a) => `vec4f(${a.map(F).join(', ')})`;
const COMMON = `
struct TxF { uv: vec2f, dx: vec2f, dy: vec2f };
fn tx_frame(p: vec3f, dpx: vec3f, dpy: vec3f, T: vec3f, B: vec3f) -> TxF { return TxF(vec2f(dot(p, T), dot(p, B)), vec2f(dot(dpx, T), dot(dpx, B)), vec2f(dot(dpy, T), dot(dpy, B))); }
fn tx_unpack(t: vec4f) -> vec4f { let n = t.xy * 2.0 - 1.0; return vec4f(n, sqrt(max(1.0 - dot(n, n), 0.0)), t.z * t.z); }
fn tx_bend(n: vec3f, T: vec3f, B: vec3f, t: vec3f, k: f32) -> vec3f { return normalize(n * max(t.z, 0.05) + (T * t.x + B * t.y) * k); }
fn tx_rough(r: f32, v: f32) -> f32 { let a = r * r; return sqrt(sqrt(min(a * a + 2.0 * v, 1.0))); }
fn tx_edge(q: vec2f, e: vec2f) -> f32 { let d = min(q, 1.0 - q) / max(e, vec2f(1e-6)); return smoothstep(0.0, 1.0, min(d.x, d.y)); }
fn tx_lin(c: vec4f) -> vec4f { return vec4f(select(pow((c.rgb + 0.055) / 1.055, vec3f(2.4)), c.rgb / 12.92, c.rgb <= vec3f(0.04045)), c.a); }
fn tx_w3(n: vec3f) -> vec3f { let a = abs(n); var w = a * a; w = w * w; w = max(w - 0.02, vec3f(0.0)); return w / max(w.x + w.y + w.z, 1e-6); }
`;
const API = {
  tx_sample: ['s', 'uv: vec2f, dx: vec2f, dy: vec2f', 'vec4f'],
  tx_layer: ['k', 'uv: vec2f, k: u32, dx: vec2f, dy: vec2f', 'vec4f'],
  tx_lod: ['l', 'uv: vec2f, lod: f32', 'vec4f'],
  tx_mask: ['m', 'uv: vec2f, e: f32', 'f32'],
  tx_size: ['z', '', 'vec2f'],
  tx_normal: ['n', 'uv: vec2f, dx: vec2f, dy: vec2f', 'vec4f'],
  tx_tri: ['t', 'p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f', 'vec4f'],
};
const argNames = (s) => (s ? s.split(',').map((a) => a.split(':')[0].trim()) : []);
function mapCode(m, need) {
  if (m.by) return aliasCode(m, need, m.code);
  const i = m.id,
    [ox, oy, sx, sy] = m.xf,
    live = m.G && !m.lost;
  const Q = ox || oy || sx !== 1 || sy !== 1 ? `(uv - ${V2(ox, oy)}) * ${V2(sx, sy)}` : 'uv',
    D = (v) => (sx !== 1 || sy !== 1 ? `${v} * ${V2(sx, sy)}` : v);
  const out = [];
  const post = (e) => (m.soft ? `tx_lin(${e})` : e);
  const tri = need.has('t'),
    nrm = need.has('n'),
    smp = need.has('s') || nrm || tri;
  let grad, lod;
  if (!live) {
    grad = () => `return ${V4(m.fb)};`;
    lod = `return ${V4(m.fb)};`;
  } else {
    const T = `tx_a${m.G.i}`,
      S = `tx_${m.wrap in ADDR ? m.wrap : 'repeat'}`;
    if (!m.pg) {
      grad = (k) =>
        `return ${post(`textureSampleGrad(${T}, ${S}, ${Q}, ${k == null ? m.l : `${m.l}u + min(${k}, ${m.layers - 1}u)`}, ${D('dx')}, ${D('dy')})`)};`;
      const bias = Math.log2(m.G.w / m.w);
      lod = `return ${post(`textureSampleLevel(${T}, ${S}, ${Q}, ${m.l}, ${Math.abs(bias) > 0.01 ? `lod + ${F(bias)}` : 'lod'})`)};`;
    } else {
      const { SX, SY, G: g, CX, CY, nx, ny, W, H, top } = m.pg,
        per = nx * ny + 1,
        ov = Math.log2(Math.max(W / SX, H / SY)),
        CC = V2(CX, CY);
      out.push(`fn tx_p${i}(uv: vec2f, b: i32, dx: vec2f, dy: vec2f, lod: f32) -> vec4f {
  let q = ${m.wrap === 'repeat' ? `fract(${Q})` : `clamp(${Q}, vec2f(0.0), vec2f(1.0))`}; let t = q * ${V2(W, H)};
  let c = min(floor(t / ${CC}), ${V2(nx - 1, ny - 1)}); let l = (t - c * ${CC} + ${F(g)}) / ${V2(SX, SY)}; let k = b + i32(c.y) * ${nx} + i32(c.x);
  let w = smoothstep(${F(top - 1)}, ${F(top)}, lod); var r = vec4f(0.0);
  if (w < 1.0) { r = textureSampleGrad(${T}, tx_clamp, l, k, dx * ${V2(W / SX, H / SY)}, dy * ${V2(W / SX, H / SY)}); }
  if (w > 0.0) { r = mix(r, textureSampleLevel(${T}, ${S}, q, b + ${per - 1}, max(lod - ${F(ov)}, 0.0)), w); }
  return ${post('r')}; }
fn tx_g${i}(uv: vec2f, b: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = ${D('dx')}; let c = ${D('dy')}; let la = length(a * ${V2(W, H)}); let lc = length(c * ${V2(W, H)});
  let hi = max(max(la, lc), 1e-4); let f = max(min(la, lc), hi / 4.0); let s = min(1.0, max(f, 1.0) * 4.0 / hi);
  return tx_p${i}(uv, b, a * s, c * s, log2(f)); }`);
      grad = (k) =>
        `return tx_g${i}(uv, ${k == null ? m.l : `${m.l} + i32(min(${k}, ${m.layers - 1}u)) * ${per}`}, dx, dy);`;
      lod = `{ let e = exp2(max(lod, 0.0)) / ${V2(W, H)}; return tx_p${i}(uv, ${m.l}, vec2f(e.x, 0.0), vec2f(0.0, e.y), lod); }`;
    }
  }
  if (smp) out.push(`fn tx_s${i}(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { ${grad(null)} }`);
  if (need.has('k'))
    out.push(`fn tx_k${i}(uv: vec2f, k: u32, dx: vec2f, dy: vec2f) -> vec4f { ${grad(m.layers > 1 ? 'k' : null)} }`);
  if (need.has('l')) out.push(`fn tx_l${i}(uv: vec2f, lod: f32) -> vec4f { ${lod} }`);
  if (need.has('m'))
    out.push(
      `fn tx_m${i}(uv: vec2f, e: f32) -> f32 { return ${!m.lost ? `tx_edge(${Q}, e * abs(${V2(sx, sy)}))` : '0.0'}; }`,
    );
  if (need.has('z')) out.push(`fn tx_z${i}() -> vec2f { return ${V2(m.w, m.h)}; }`);
  if (nrm)
    out.push(
      `fn tx_n${i}(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return tx_unpack(${m.var ? `tx_s${i}(uv, dx, dy)` : `vec4f(tx_s${i}(uv, dx, dy).xy, 0.0, 1.0)`}); }`,
    );
  if (tri)
    out.push(`fn tx_t${i}(p: vec3f, n: vec3f, dpx: vec3f, dpy: vec3f) -> vec4f { let w = tx_w3(n); var r = vec4f(0.0);
  if (w.x > 0.0) { r += w.x * tx_s${i}(p.zy, dpx.zy, dpy.zy); } if (w.y > 0.0) { r += w.y * tx_s${i}(p.xz, dpx.xz, dpy.xz); } if (w.z > 0.0) { r += w.z * tx_s${i}(p.xy, dpx.xy, dpy.xy); } return r; }`);
  return out.join('\n');
}

function args(src, at) {
  let d = 0,
    s = at + 1;
  const A = [];
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (c === '(' || c === '[') d++;
    else if (c === ')' || c === ']') {
      if (--d === 0) {
        A.push(src.slice(s, i).trim());
        return { A, end: i + 1 };
      }
    } else if (c === ',' && d === 1) {
      A.push(src.slice(s, i).trim());
      s = i + 1;
    }
  }
  return null;
}
const CALL = /\b(tx_sample|tx_layer|tx_lod|tx_mask|tx_size|tx_normal|tx_tri)\s*\(/g;
const CALL2 =
  /\b(tx_sample|tx_layer|tx_lod|tx_mask|tx_size|tx_normal|tx_tri|tx_streamLayer|tx_streamTri|tx_stream|tx_relief)\s*\(/g;
const API2 = { ...API, ...STREAM_API };
const AUX = { s: 'A', k: 'B' };
function shaderFor(st, src, outer, o) {
  const bySym = new Map(st.maps.map((m) => [m.sym, m])),
    all = st.maps.slice();
  const SB = st.sb,
    CALLX = SB ? CALL2 : CALL,
    APIX = SB ? API2 : API;
  const addS = (S, aux) => {
    const m = { id: all.length, sym: aux ? S.sym + '_aux' : S.sym, S, aux, set: '', name: '' };
    bySym.set(m.sym, m);
    all.push(m);
    return m;
  };
  if (SB)
    for (const S of SB.list) {
      addS(S);
      addS(S, true);
    }
  const odd = st.maps
    .filter((m) => m.sym !== 'TX_' + m.set + '_' + m.name)
    .map((m) => ['TX_' + m.set + '_' + m.name, m.sym])
    .sort((a, b) => b[0].length - a[0].length);
  const tidy = (t) => {
    for (const [a, b] of odd) if (t.includes(a)) t = t.split(a).join(b);
    return t;
  };
  if (odd.length) {
    src = tidy(src);
    if (typeof outer === 'string') outer = tidy(outer);
  }
  const find = (sym) => {
    let m = bySym.get(sym);
    if (!m && SB) {
      const t = src + (outer?.text ?? outer ?? '');
      if (new RegExp('tx_(?:stream|relief)\\w*\\s*\\(\\s*' + sym + '\\b').test(t)) {
        warn(`${sym} is not registered`);
        return addS(lostSurface(sym));
      }
    }
    if (!m) {
      warn(`${sym} is not registered; it reads as mid grey`);
      m = { id: all.length, sym, w: 1, h: 1, layers: 1, xf: [0, 0, 1, 1], fb: [0.5, 0.5, 0.5, 1], lost: true };
      bySym.set(sym, m);
      all.push(m);
    }
    return m;
  };
  for (const s of new Set((src + '\n' + tidy(outer?.text ?? outer)).match(/\bTX_\w+/g) || [])) find(s);
  const need = new Map(),
    dyn = new Set(),
    want = (m, k) => {
      let n = need.get(m.id);
      if (!n) need.set(m.id, (n = new Set()));
      n.add(k);
    };
  const rewrite = (text) => {
    if (odd.length) text = tidy(text);
    let out = '',
      last = 0,
      r;
    const re = new RegExp(CALLX.source, 'g');
    while ((r = re.exec(text))) {
      const c = args(text, r.index + r[0].length - 1);
      if (!c) break;
      let [k, sig] = APIX[r[1]];
      const m = bySym.get(c.A[0]),
        rest = c.A.slice(1).map(rewrite);
      if (m?.aux && AUX[k]) k = AUX[k];
      if ((k === 'k' || k === 'R' || k === 'L' || k === 'B') && rest[1] != null) rest[1] = `u32(${rest[1]})`;
      if (m && (m.S || !STREAM_API[r[1]]) && rest.length === argNames(sig).length) {
        want(m, k);
        out += text.slice(last, r.index) + `tx_${k}${m.id}(${rest.join(', ')})`;
      } else {
        dyn.add(r[1]);
        out += text.slice(last, r.index) + `${r[1]}(${[rewrite(c.A[0]), ...rest].join(', ')})`;
      }
      last = re.lastIndex = c.end;
    }
    return out + text.slice(last);
  };
  const body = rewrite(src);
  if (outer) {
    if (typeof outer === 'string') for (const r of outer.matchAll(CALLX)) dyn.add(r[1]);
    else outer.apply(rewrite);
  }
  let code = '';
  for (const name of dyn) {
    const [k, sig, ret] = APIX[name],
      A = argNames(sig).join(', ');
    const cases = (STREAM_API[name] ? all.filter((m) => m.S && !m.aux) : all)
      .map((m) => {
        want(m, k);
        return `case ${m.id}u: { return tx_${k}${m.id}(${A}); }`;
      })
      .join('\n');
    code += `fn ${name}(id: u32${sig ? ', ' + sig : ''}) -> ${ret} { switch id { ${cases}\n default: { return ${ret}(); } } }\n`;
  }
  const g = o.group ?? 1,
    b = (o.base ?? 0) + st.base;
  let decl = all.map((m) => `const ${m.sym}: u32 = ${m.id}u;`).join('\n') + '\n';
  st.bind.forEach((e, i) => {
    decl += `@group(${g}) @binding(${b + i}) var${e.uni ? '<uniform>' : e.space ? `<${e.space}>` : ''} ${e.name}: ${e.type};\n`;
  });
  if (
    !/fn tx_qDetail\(/.test(SB?.wgsl || '') &&
    (SB || src.includes('tx_q') || (outer?.text ?? outer ?? '').includes('tx_q'))
  )
    for (const f of ['tx_q', 'tx_qRelief', 'tx_qDetail'])
      if (!src.includes(`fn ${f}(`)) decl += `fn ${f}() -> f32 { return 0.0; }\n`;
  if (SB) {
    const emit = (m) =>
      !m.S
        ? mapCode(m, need.get(m.id))
        : m.S.lost
          ? surfaceCode(m.S, m.id, need.get(m.id), '')
          : SB.code(m.S, m.id, need.get(m.id));
    return (
      body +
      '\n// texkit\n' +
      decl +
      COMMON +
      (/\btx_finish/.test(body) ? UPG_OFF : '') +
      STREAM_WGSL +
      (!o.pass || /\btx_apply(Tri)?\s*\(/.test(src) ? APPLY_WGSL : '') +
      (SB.wgsl || '') +
      (SB.reliefMore ? SB.reliefMore(src + (outer?.text ?? outer ?? '')) : '') +
      '\n' +
      all
        .filter((m) => need.has(m.id))
        .map(emit)
        .join('\n') +
      '\n' +
      code
    );
  }
  return (
    body +
    '\n// texkit\n' +
    decl +
    COMMON +
    (/\btx_finish/.test(body) ? UPG_OFF : '') +
    all
      .filter((m) => need.has(m.id))
      .map((m) => mapCode(m, need.get(m.id)))
      .join('\n') +
    '\n' +
    code
  );
}

const GATE = 0xb7,
  ROWS = 2048;
function partsCode(st) {
  const sym = (n) => {
    if (!n) return null;
    const s = String(n).startsWith('TX_') ? n : 'TX_' + ident(n);
    return s;
  };
  const arms = REG.parts
    .map(({ o, sp }, j) => {
      if (sp) return partsArm(j, sp);
      const A = sym(o.albedo),
        N = sym(o.normal),
        O = sym(o.orm),
        R = sym(o.rough),
        k = F(o.strength ?? 1),
        sc = F(1 / (o.scale ?? 1)),
        mul = o.mode === 'multiply';
      const get = (s) =>
        o.triplanar ? `tx_tri(${s}, i.pos * ${sc}, i.ng, i.dpx * ${sc}, i.dpy * ${sc})` : `tx_sample(${s}, q, gx, gy)`;
      return `if (j == ${j}u) {
  ${A ? `{ let c = ${get(A)}; o.s.albedo = mix(o.s.albedo, ${mul ? 'o.s.albedo * c.rgb * 2.0' : 'c.rgb'}, ${k}); }` : ''}
  ${O ? `{ let c = ${get(O)}; o.s.cavity = mix(o.s.cavity, c.r, ${k}); o.occl *= mix(1.0, c.r, ${k}); o.s.rough = mix(o.s.rough, ${mul ? 'saturate(o.s.rough + c.g - 0.5)' : 'c.g'}, ${k}); ${mul ? '' : `o.s.metal = mix(o.s.metal, c.b, ${k});`} }` : ''}
  ${R ? `{ let c = ${get(R)}.r; o.s.rough = mix(o.s.rough, ${mul ? 'saturate(o.s.rough + c - 0.5)' : 'c'}, ${k}); }` : ''}
  ${o.metal != null ? `o.s.metal = ${F(o.metal)};` : ''}
  ${N ? `{ let c = tx_normal(${N}, q, gx, gy); o.s.n = tx_bend(o.s.n, T, B, c.xyz, ${F((o.bump ?? 1) * (o.strength ?? 1))}); o.s.rough = tx_rough(o.s.rough, c.w * ${k}); }` : ''}
}`;
    })
    .join('\n');
  return `
fn of_material(i: MkIn, V: vec3f, x0: MkExtra) -> MkOut {
  if ((x0.user.x >> 24u) != ${GATE}u) { return tx_base(i, V, x0); }
  let row = tx_rows[x0.user.x & 0xffffu]; var x = x0; x.user.x = row.x; let j = row.y;
  var o = tx_base(i, V, x);
  var q = i.uv; var gx = i.duvx; var gy = i.duvy; var T = i.tangent; var B = i.btan;
  if ((i.flags & 1u) != 0u) {
    let a = abs(i.ng);
    if (a.x > a.y && a.x > a.z) { T = vec3f(0.0, 0.0, 1.0); B = vec3f(0.0, 1.0, 0.0); } else if (a.y > a.z) { T = vec3f(1.0, 0.0, 0.0); B = vec3f(0.0, 0.0, 1.0); } else { T = vec3f(1.0, 0.0, 0.0); B = vec3f(0.0, 1.0, 0.0); }
    let f = tx_frame(i.pos, i.dpx, i.dpy, T, B); q = f.uv; gx = f.dx; gy = f.dy;
  }
  ${arms}
  return o;
}`.replace(/if \(j == (\d+)u\) \{([\s\S]*?)\n\}/g, (s, j, b) => {
    const sc = F(1 / (REG.parts[j].o.scale ?? 1));
    return sc === '1.0' ? s : s.replace(/, q, gx, gy\)/g, `, q * ${sc}, gx * ${sc}, gy * ${sc})`);
  });
}
const matcher = (t) =>
  typeof t === 'function' ? t : t instanceof RegExp ? (p) => t.test(p.name || '') : (p) => p.tex === t || p.name === t;

/*                                          */
export function texDevice(adapter, limits) {
  const L = adapter.limits,
    cfg = cfgNow();
  if (cfg.off || cfg.lowLimits) return { requiredLimits: limits };
  const more = { maxSampledTexturesPerShaderStage: 32, maxTextureDimension2D: 16384, maxTextureArrayLayers: 1024 };
  for (const k in more) if (L[k] !== undefined) limits[k] = Math.max(limits[k] || 0, Math.min(more[k], L[k]));
  return {
    requiredLimits: limits,
    requiredFeatures: adapter.features.has('texture-compression-bc') ? ['texture-compression-bc'] : [],
  };
}
async function outerCode() {
  const C = globalThis[Symbol.for('of.chars')];
  if (!C) return { text: '', apply() {} };
  let hook = '';
  try {
    hook = (await import('./chars_hook.js')).wgsl || '';
  } catch {}
  const orig = (C.__tx ||= { shading: C.shading, shaders: { ...(C.shaders || {}) } });
  const text = [orig.shading || hook, ...Object.values(orig.shaders)].join('\n');
  return {
    text,
    apply(rw) {
      if (!/\btx_/.test(text)) return;
      const h = orig.shading || hook;
      if (h) C.shading = rw(h);
      for (const k in orig.shaders) C.shaders[k] = rw(orig.shaders[k]);
    },
  };
}

export async function attachTextures(M, ctx) {
  try {
    return await attach(M, ctx);
  } catch (e) {
    console.error('texkit: ' + (e?.stack || e));
    return M;
  } finally {
    REG.device = ctx?.device;
    REG.done?.();
  }
}
REG.wait ||= new Promise((r) => (REG.done = r));
/* 
                                                                        
                                                                                                                     
 */
export async function texPass(code, o = {}) {
  await REG.wait;
  return texPass.now(code, o);
}
texPass.now = (code, { group = 2, base = 0, visibility = 6, device } = {}) => {
  const st = REG.live && !REG.live.dead ? REG.live : { maps: [], bind: [], base: 0 },
    dev = device || REG.device;
  const B = st.bind.filter((e) => !e.uni),
    S = { ...st, bind: B, base: 0 };
  const layoutEntries = B.map((e, i) => ({ binding: base + i, visibility, ...e.layout })),
    bindEntries = B.map((e, i) => ({ binding: base + i, resource: e.res }));
  const layout = dev.createBindGroupLayout({ label: 'texkit pass', entries: layoutEntries });
  if (streamReg.passFix && st.sb) code = streamReg.passFix(code, st.sb);
  return {
    code: shaderFor(S, code, '', { group, base, pass: true }),
    layoutEntries,
    bindEntries,
    layout,
    bindGroup: dev.createBindGroup({ layout, entries: bindEntries }),
    ready: st.loaded || Promise.resolve(),
  };
};
async function attach(M, ctx) {
  if (!M?.wgsl || !M.layoutEntries || !ctx?.device || M.__texkit) return M;
  if (!REG.sets.size && !REG.parts.length && !REG.post.size && !streamReg.list.size) return M;
  for (const S of REG.sets.values()) {
    for (const f of S.files) f.file = openFile(f.url, f.defaults.stream);
    if (__fitIn) {
      for (const sp of S.maps.values()) if (sp.file) sp.file = openFile(sp.file.url, sp.stream);
    } else {
      for (const sp of S.maps.values()) {
        if (sp.file) sp.file = openFile(sp.file.url, sp.stream);
        else if (sp.spent) {
          const f = AGAIN.get(sp);
          sp.spent = false;
          sp.pending = Promise.resolve().then(() => f());
          sp.pending.catch(() => {});
        }
      }
    }
  }
  const device = ctx.device,
    cfg = cfgNow(ctx.config),
    t0 = now();
  REG.sealed = true;
  const maps = await gather();
  const outer = await outerCode();
  const E = M.layoutEntries({ base: 0 }) || [];
  const base = Math.max(E.length, ...E.map((e) => e.binding + 1));
  const used = E.filter((e) => e.texture).length + 4;
  let slots = Math.max(0, Math.min(cfg.maxArrays || 12, (device.limits.maxSampledTexturesPerShaderStage || 16) - used));
  let sb = null;
  if (streamReg.list.size) {
    const free = (device.limits.maxSampledTexturesPerShaderStage || 16) - used;
    try {
      sb = await attachStream(device, ctx, Math.max(1, Math.min(8, free - (maps.length ? 4 : 0))));
    } catch (e) {
      console.error('stream: ' + (e?.stack || e));
    }
    if (sb) {
      slots = Math.max(maps.length ? 1 : 0, Math.min(slots, free - sb.bind.filter((e) => e.layout.texture).length));
      for (const p of streamReg.parts)
        if (!REG.parts.some((q) => q.key === p.key)) REG.parts.push({ key: p.key, match: p.match, o: {}, sp: p });
    }
  }
  let kept = maps,
    freed = 0;
  const gone = [];
  if (sb && !sb.cfg?.off && sb.cfg?.release !== false && maps.length) {
    const R = replaced(streamReg, sb.list, maps);
    let text = null;
    for (const m of maps) {
      if (m.upDrop) {
        gone.push(m.set + '.' + m.name);
        freed += mipBytes(m.w, m.h, m.g) * m.layers;
        continue;
      }
      const r = R.get(m.sym);
      if (!r || m.up || !r.S.bake || !sb.fetch(r.S, 0)) continue;
      if (r.auto) {
        try {
          text ??=
            M.wgsl({ group: 1, base: 0, stage: 'compute' }) + (outer.text || '') + [...REG.post.values()].join('\n');
        } catch {
          text = m.sym;
        }
        if (text.includes(m.sym)) continue;
      }
      if (__fitIn) {
        await r.S.checked;
      } else {
        if (!(r.auto && r.S.name === 'hull.steelweld')) await r.S.checked;
      }
      if (streamReg.errors.some((e) => e.startsWith(r.S.name + ':'))) continue;
      m.by = r;
      m.code = sb.code;
      gone.push(m.set + '.' + m.name);
      freed += mipBytes(m.w, m.h, m.g) * m.layers;
    }
    if (gone.length) kept = maps.filter((m) => !m.by && !m.upDrop);
  }
  const st = {
    maps,
    base,
    bind: [],
    groups: [],
    stats: { maps: maps.length, arrays: 0, gpuMB: 0, diskMB: 0, planMs: 0, loadMs: 0, streamMs: 0, bc7: 0 },
  };
  const owned = [];
  st.sb = sb;
  let enc = null;
  if (gone.length) Object.assign(st.stats, { released: gone, releasedMB: +(freed / 1048576).toFixed(1) });
  if (!cfg.off && slots > 0 && kept.length) {
    const canBC = device.features.has('texture-compression-bc');
    st.groups = plan(kept, device.limits, slots, cfg, canBC);
    if (st.groups.some((G) => G.bc)) {
      try {
        const B = await import('./texkit_bc7.js');
        enc = { target: (...a) => B.bc7Target(device, ...a), p: B.bc7Encoder(device) };
        enc.p.catch(() => {});
      } catch (e) {
        warn('bc7 off:', e.message);
        for (const G of st.groups)
          if (G.bc) {
            G.bc = false;
            G.bytes *= 4;
          }
      }
    }
  } else {
    for (const m of kept) m.lost = !cfg.off ? true : false;
    if (!cfg.off && kept.length) warn('no texture slots left; maps read as their fallback');
  }
  const X = st.groups.length ? gpu(device) : null,
    TU = GPUTextureUsage;
  const packed = maps.filter((m) => m.G && m.e),
    many = packed.reduce((s, m) => s + m.w * m.h * m.c * m.layers, 0) > 48 << 20;
  for (const m of packed) {
    m.many = many;
    if (!m.stream) for (const p of new Set(m.e.chunks.map((q) => q[0]))) m.F.part(p).catch(() => {});
  }
  const aniso = Math.max(1, Math.min(16, cfg.aniso || 8));
  const wraps = new Set();
  for (const m of maps)
    if (m.G) {
      wraps.add(m.wrap in ADDR ? m.wrap : 'repeat');
      if (m.pg) wraps.add('clamp');
    }
  for (const w of wraps)
    st.bind.push({
      name: 'tx_' + w,
      type: 'sampler',
      layout: { sampler: {} },
      res: device.createSampler({
        addressModeU: ADDR[w],
        addressModeV: ADDR[w],
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        maxAnisotropy: aniso,
      }),
    });
  const jobs = [],
    later = [],
    warm = X ? X.warm(st.groups.map((G) => G.f)) : null;
  for (const G of st.groups) {
    const levels = Math.floor(Math.log2(Math.max(G.w, G.h))) + 1;
    const t = device.createTexture({
      label: 'texkit ' + G.i,
      size: [G.w, G.h, G.n],
      format: G.f,
      mipLevelCount: levels,
      usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_DST,
      ...(G.bc && G.srgb ? { viewFormats: ['rgba8unorm'] } : {}),
    });
    const one = async (m) => {
      try {
        if (m.spec.bake) bakePipe(device, m, G.f);
        await warm;
        await fill(device, X, m, t);
      } catch (e) {
        warn(`${m.set}.${m.name}:`, e.message || e);
        blankFill(X, m, t);
      }
    };
    const e = { name: 'tx_a' + G.i, type: 'texture_2d_array<f32>', layout: { texture: { viewDimension: '2d-array' } } };
    st.bind.push(e);
    if (G.bc) {
      const out = enc.target(G.w, G.h, G.n, levels, G.f, String(G.i));
      owned.push(out);
      e.res = out.createView({ dimension: '2d-array' });
      st.stats.bc7++;
      jobs.push(
        Promise.all(G.maps.map(one))
          .then(async () => (await enc.p).compress(t, { into: out }))
          .catch((err) => warn('bc7:', err.message))
          .finally(() => t.destroy()),
      );
    } else {
      owned.push(t);
      e.res = t.createView({ dimension: '2d-array' });
      for (const m of G.maps) {
        if (m.stream) {
          blankFill(X, m, t);
          later.push(() => one(m));
        } else jobs.push(one(m));
      }
    }
  }
  if (sb) {
    st.bind.push(...sb.bind);
    jobs.push(sb.ready);
  }
  const loaded = Promise.all(jobs).then(() => {
    st.stats.loadMs = Math.round(now() - t0);
    return device.queue.onSubmittedWorkDone();
  });
  const w0 = M.wgsl,
    l0 = M.layoutEntries,
    b0 = M.bindEntries,
    d0 = M.dispose,
    p0 = M.prepareModel;
  let parts = '';
  if (REG.parts.length && !cfg.off) {
    const rows = new Uint32Array(ROWS * 4),
      index = new Map(),
      ub = device.createBuffer({
        label: 'texkit parts',
        size: rows.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
    owned.push(ub);
    st.bind.push({
      name: 'tx_rows',
      type: `array<vec4u, ${ROWS}>`,
      layout: { buffer: {} },
      res: { buffer: ub },
      uni: true,
    });
    const tests = REG.parts.map((p) => matcher(p.match));
    M.prepareModel = (model) => {
      const r = p0 ? p0.call(M, model) : null;
      if (!model?.parts) return r;
      let out = r;
      model.parts.forEach((p, i) => {
        const j = tests.findIndex((t) => {
          try {
            return t(p, model);
          } catch {
            return false;
          }
        });
        if (j < 0) return;
        const b = r?.[i] || null,
          us = b?.user ?? p.user,
          U = typeof us === 'number' ? [us, 0] : us || [0, 0],
          u0 = (U[0] || 0) >>> 0,
          key = u0 + ':' + j;
        let k = index.get(key);
        if (k === undefined) {
          k = index.size;
          if (k >= ROWS) return;
          index.set(key, k);
          rows[k * 4] = u0;
          rows[k * 4 + 1] = j;
          device.queue.writeBuffer(ub, k * 16, rows, k * 4, 4);
        }
        if (out === r) out = model.parts.map((_, n) => r?.[n] || null);
        out[i] = { ...(b || {}), user: [((GATE << 24) | k) >>> 0, (U[1] || 0) >>> 0] };
      });
      return out;
    };
    parts = partsCode(st);
  }
  const memo = new Map();
  M.wgsl = (o = {}) => {
    let src = w0.call(M, o);
    const key = (o.group ?? 1) + ':' + (o.base ?? 0),
      hit = memo.get(key);
    if (hit && hit.src === src) return hit.out;
    const orig = src,
      head = /fn\s+of_material\s*\(/;
    if (parts && head.test(src)) src = src.replace(head, 'fn tx_base(') + parts;
    if (REG.post.size && head.test(src))
      src =
        src.replace(head, 'fn tx_under(') +
        '\n' +
        [...REG.post.values()].join('\n') +
        `\nfn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut { var o = tx_under(i, V, x); ${[...REG.post.keys()].map((k) => `o = ${k}(o, i, V, x);`).join(' ')} return o; }\n`;
    const out = shaderFor(st, src, outer, o);
    memo.set(key, { src: orig, out });
    return out;
  };
  M.layoutEntries = (o = {}) => [
    ...l0.call(M, o),
    ...st.bind.map((e, i) => ({
      binding: (o.base ?? 0) + base + i,
      visibility: o.visibility ?? GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT,
      ...e.layout,
    })),
  ];
  M.bindEntries = (o = {}) => [
    ...b0.call(M, o),
    ...st.bind.map((e, i) => ({ binding: (o.base ?? 0) + base + i, resource: e.res })),
  ];
  M.dispose = () => {
    st.dead = true;
    sb?.dispose();
    for (const t of owned) t.destroy();
    FILES.clear();
    REG.sealed = false;
    REG.wait = new Promise((r) => (REG.done = r));
    d0?.call(M);
  };
  const r0 = M.ready ?? M.kit?.ready;
  M.ready = Promise.all([r0, loaded]);
  st.streamed = loaded.then(async () => {
    if (!later.length) return;
    await new Promise((r) => setTimeout(r, cfg.streamDelay ?? 50));
    const s0 = now();
    for (const f of later) {
      if (st.dead) return;
      await f();
    }
    st.stats.streamMs = Math.round(now() - s0);
  });
  st.streamed.then(
    __fitIn
      ? () => {
          POOL?.end();
          st.stats.diskMB = +([...FILES.values()].reduce((s, F) => s + F.bytes, 0) / 1048576).toFixed(1);
          for (const F of FILES.values()) {
            F.p0 = null;
            F.parts = [];
          }
        }
      : () => {
          POOL?.end();
          st.stats.diskMB = +([...FILES.values()].reduce((s, F) => s + F.bytes, 0) / 1048576).toFixed(1);
          for (const F of FILES.values()) {
            F.p0 = null;
            F.parts = [];
          }
          if (st.dead || cfg.keepData || globalThis.__cfg?.keepSpent) return;
          let n = 0;
          for (const S of REG.sets.values())
            for (const [k, sp] of S.maps) {
              if (!AGAIN.has(sp) || sp.pending || !sp.data || sp.bake) continue;
              n += sp.data.byteLength || 0;
              if (/^skin_(weathering\.mid|steel\.(bend|far|cells|welds|grain))$/.test(S.name + '.' + k)) {
                globalThis.__mf?.(sp.data);
              }
              sp.data = null;
              sp.spent = true;
              for (const m of maps) if (m.set === S.name && m.name === k) m.spec.data = null;
            }
          for (const m of maps)
            if (!m.e && !m.F && m.spec.data && REG.sets.get(m.set)?.maps.get(m.name)?.file) {
              n += m.spec.data.byteLength || 0;
              globalThis.__mf?.(m.spec.data);
              m.spec.data = null;
            }
          (globalThis.__spentMB ||= {}).textures = Math.round(n / 1048576);
        },
  );
  st.loaded = loaded;
  st.stats.planMs = Math.round(now() - t0);
  M.__texkit = st;
  REG.live = st;
  return M;
}
export function texStats() {
  const st = REG.live;
  if (!st) return null;
  const mb = (b) => +(b / 1048576).toFixed(1);
  return {
    ...st.stats,
    arrays: st.groups.length,
    gpuMB: mb(st.groups.reduce((s, G) => s + G.bytes, 0)),
    diskMB: mb([...FILES.values()].reduce((s, F) => s + F.bytes, 0)),
    groups: st.groups.map((G) => `${G.f}${G.bc ? '/bc7' : ''} ${G.w}x${G.h}x${G.n} ${mb(G.bytes)}MB`),
  };
}
/*                                            */
export const texStreamed = () => REG.live?.streamed || Promise.resolve();
const KITAPI = {
  version: 1,
  streamLayout,
  streamAtlas,
  streamSurface,
  streamParts,
  streamConfig,
  streamStats,
  textures,
  textureParts,
  textureShader,
  texPass,
  texConfig,
  texName,
  stats: texStats,
  streamed: texStreamed,
};
KITAPI.streamRelease = streamRelease;
Object.assign(KITAPI, UPG);
Object.assign(streamReg.api, UPG);
if (streamReg === globalThis.__streamReg) globalThis.__texkit = KITAPI;
