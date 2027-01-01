import { BAKE } from './baked-index.js';
import * as giSave from '../outside/gi/save/engine.js';
import { SOLVE, PACK } from './solve.js';
import { METER } from './meter.js';
import { ENV_CODE, LAYER_BYTES, readLayers } from './env.js';
const MAGIC = 0x324b424c,
  VERSION = 'load-1/2',
  te = new TextEncoder();
const NO_KEY = ['baked'];
const u8 = (d) =>
  typeof d === 'string'
    ? te.encode(d)
    : ArrayBuffer.isView(d)
      ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
      : d instanceof ArrayBuffer
        ? new Uint8Array(d)
        : te.encode(JSON.stringify(d) ?? '');
const rec = () => globalThis.__lightBake;
const able = () => !!globalThis.crypto?.subtle && typeof DecompressionStream !== 'undefined';
export async function digest(parts) {
  const sha = async (d) => new Uint8Array(await crypto.subtle.digest('SHA-256', u8(d)));
  const hs = await Promise.all([VERSION, ...parts].map(sha)),
    all = new Uint8Array(hs.length * 32);
  hs.forEach((h, i) => all.set(h, i * 32));
  return [...(await sha(all))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function quick(parts) {
  let a = 2166136261,
    b = 0x9e3779b9;
  for (const p of parts) {
    const v = p instanceof Uint32Array ? p : u8(p);
    for (let i = 0; i < v.length; i++) {
      a = Math.imul(a ^ v[i], 16777619);
      b = Math.imul(b + v[i], 0x85ebca6b) ^ (b >>> 13);
    }
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
/*                                      */
export const startHint = (ctx, C) =>
  quick([
    VERSION,
    SOLVE,
    PACK,
    METER,
    ENV_CODE,
    ctx.plan || {},
    Object.fromEntries(Object.entries(C).filter(([k]) => !NO_KEY.includes(k))),
    {
      fx: ctx.config?.fx,
      sky: ctx.config?.sky,
      cfg: ctx.config?.skyConfig,
      seed: ctx.seed,
      shots: (ctx.film?.shots || []).map((s) => s.id),
    },
  ]);
/*                                                     */
export const geomHint = (G, d) => quick([G.u.subarray(0, G.n * 16), { b: d.bounds, r: d.regions, p: d.probes }]);
let geomSeen = null;
export const noteGeometry = (G, d) => {
  const __c = __sc?._geos || {};
  __sc = null;
  for (const k in __c) {
    const g = __c[k];
    if (/^\d+\|false\|/.test(k) && g.positions !== d.merged?.positions) {
      delete __c[k];
      globalThis.__mf?.(g.positions, g.indices, g.albedo, g.metal, g.emit);
    }
  }
  if (giSave.leanOn()) return true;
  if (rec() || BAKE) {
    geomSeen = geomHint(G, d);
    if (rec()) rec().geom = geomSeen;
  }
  return !BAKE || geomSeen === BAKE.geom;
};
/*                                                                                               */
let __sc;
export function expectBake(ctx, C) {
  __sc = ctx?.scene;
  if (giSave.leanEngine(ctx, C)) return true;
  if (rec()) {
    rec().start = startHint(ctx, C);
    return false;
  }
  if (!BAKE || C.baked === false || C.keep || !able()) return false;
  try {
    const ok = (geomSeen === null || geomSeen === BAKE.geom) && startHint(ctx, C) === BAKE.start;
    if (ok && C.flow !== false) open();
    return ok;
  } catch {
    return false;
  }
}
let file = null;
const open = () =>
  (file ||= (async () => {
    try {
      const r = await fetch(new URL(BAKE.file, import.meta.url));
      if (!r.ok) return null;
      const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
        w = new Uint32Array(b.buffer, 0, 2);
      if (w[0] !== MAGIC) return null;
      const H = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + w[1]))),
        parts = {};
      let o = 8 + w[1];
      for (const [k, n] of H.parts) {
        parts[k] = b.subarray(o, o + n);
        o += Math.ceil(n / 4) * 4;
      }
      return o === b.length ? { H, parts } : null;
    } catch {
      return null;
    }
  })());
function pack(H, parts) {
  H.parts = parts.map(([k, v]) => [k, v.byteLength]);
  let j = u8(JSON.stringify(H));
  if (j.length % 4) j = u8(JSON.stringify(H) + ' '.repeat(4 - (j.length % 4)));
  const out = new Uint8Array(8 + j.length + parts.reduce((a, [, v]) => a + Math.ceil(v.byteLength / 4) * 4, 0)),
    w = new Uint32Array(out.buffer);
  w[0] = MAGIC;
  w[1] = j.length;
  out.set(j, 8);
  let o = 8 + j.length;
  for (const [, v] of parts) {
    out.set(u8(v), o);
    o += Math.ceil(v.byteLength / 4) * 4;
  }
  return out;
}

function encodeEnv(bytes) {
  const h = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2),
    n = h.length / 4,
    out = new Uint8Array(n * 6);
  for (let c = 0; c < 3; c++)
    for (let i = 0, prev = 0; i < n; i++) {
      const v = h[i * 4 + c],
        d = (v - prev) & 0xffff,
        z = d & 0x8000 ? ((~d << 1) | 1) & 0xffff : d << 1;
      prev = v;
      out[c * n + i] = z >> 8;
      out[(3 + c) * n + i] = z & 255;
    }
  for (let i = 0; i < n; i++) if (h[i * 4 + 3] !== 0x3c00) return null;
  return out;
}
function decodeEnv(bytes) {
  const n = bytes.length / 6,
    h = new Uint16Array(n * 4);
  for (let c = 0; c < 3; c++)
    for (let i = 0, prev = 0; i < n; i++) {
      const z = (bytes[c * n + i] << 8) | bytes[(3 + c) * n + i],
        d = z & 1 ? ~(z >> 1) : z >> 1;
      prev = (prev + d) & 0xffff;
      h[i * 4 + c] = prev;
    }
  for (let i = 0; i < n; i++) h[i * 4 + 3] = 0x3c00;
  return new Uint8Array(h.buffer);
}

function weave(list, stride) {
  const out = new Uint8Array(list[0].length * list.length);
  for (let c = 0, o = 0; c < list[0].length; c += stride)
    for (const l of list) {
      out.set(l.subarray(c, c + stride), o);
      o += stride;
    }
  return out;
}
function unweave(all, n, stride) {
  const list = Array.from({ length: n }, () => new Uint8Array(all.length / n));
  for (let c = 0, o = 0; c < all.length / n; c += stride)
    for (const l of list) {
      l.set(all.subarray(o, o + stride), c);
      o += stride;
    }
  return list;
}
const skyKey = (device, e) => {
  const t = e?.prefilteredTexture,
    ok =
      t &&
      t.usage & GPUTextureUsage.COPY_SRC &&
      t.format === 'rgba16float' &&
      t.mipLevelCount > 1 &&
      t.depthOrArrayLayers === 6;
  return ok
    ? readLayers(device, t, t.width >> 1, 0, 6, 1)
        .then((b) => digest([b]))
        .catch(() => null)
    : Promise.resolve(null);
};
/*                                                      */
export const seeSkies = (device, env, n) =>
  giSave.leanOn()
    ? []
    : Array.from({ length: n }, (_, i) =>
        skyKey(device, env.prepare?.(i) || env.sky.updateEnvironment(env.suns[i].dir)),
      );
/* 
                                                                        
                                                                                             
 */
export function openBake(desc, look) {
  const __m = desc.merged,
    gs = giSave.emptyBake(desc);
  if (gs) {
    if (__m && !desc.yard && !desc.debug) {
      globalThis.__mf?.(__m.positions, __m.indices, __m.albedo, __m.metal, __m.emit, __m.two);
    }
    return gs;
  }
  const R = rec();
  if (!desc.bake || desc.keep || !able() || !desc.env?.sky || !desc.suns.length) return null;
  if (!R && (!BAKE || look.baked === false || desc.bake === 'skip')) return null;
  const got = R ? Promise.resolve(null) : open(),
    n = desc.suns.length;
  let pre = null,
    B = null,
    key = null,
    st = 0;
  const sky = [],
    meters = [],
    stored = { parts: [] };
  const mkey = (si, d) => digest([key, METER, { si }, d]);
  return {
    recording: !!R,
    get used() {
      return !!B;
    },
    /*                                                              */
    geometry(G, d) {
      if (R && !R.geom) R.geom = geomHint(G, d);
    },
    inputs(parts) {
      pre = digest([SOLVE, PACK, ENV_CODE, ...parts]);
      pre.catch(() => {});
    },
    /*                                                                                                          */
    seeSky(device, e) {
      const t = e?.prefilteredTexture,
        ok =
          t &&
          t.usage & GPUTextureUsage.COPY_SRC &&
          t.format === 'rgba16float' &&
          t.mipLevelCount > 1 &&
          t.depthOrArrayLayers === 6;
      sky.push(
        ok
          ? readLayers(device, t, t.width >> 1, 0, 6, 1)
              .then((b) => digest([b]))
              .catch(() => null)
          : Promise.resolve(null),
      );
    },
    seen(list) {
      sky.push(...list);
    },
    async match(cellBytes, stride) {
      st = stride;
      try {
        const s = await Promise.all(sky);
        if (s.length !== n || s.includes(null)) throw new Error('sky environment cannot be read back');
        key = await digest([await pre, s]);
        const f = await got;
        if (
          f &&
          f.H.key === key &&
          f.H.n === n &&
          f.parts.env?.length * 4 === LAYER_BYTES * 6 * n * 3 &&
          f.H.stride === stride &&
          f.parts.cells?.length === cellBytes * n
        ) {
          f.cells ||= unweave(f.parts.cells, n, stride);
          B = f;
        }
      } catch (e) {
        key = null;
        if (R) throw e;
      }
      return !!B;
    },
    env: () => decodeEnv(B.parts.env),
    envM: () => B.H.envM.map((m) => ({ ...m })),
    cells: (i) => B.cells[i],
    info: () => B.H.info,
    async record({ env, envM, suns, info, readback }) {
      const e = encodeEnv(await env.save());
      if (!e) throw new Error('unexpected environment alpha');
      stored.parts.push(['env', e]);
      stored.parts.push([
        'cells',
        weave(await Promise.all(suns.map(async (s) => new Uint8Array(await readback(s.cells)))), st),
      ]);
      Object.assign(R, { data: () => pack({ key, n, stride: st, envM, info, meters }, stored.parts) });
    },
    /*                                                      */
    async meter(si, d) {
      if (!B) return null;
      const k = await mkey(si, d),
        j = B.H.meters.indexOf(k),
        p = j < 0 ? null : B.parts['m' + j];
      return p ? new Float32Array(p.buffer, p.byteOffset, p.byteLength / 4) : null;
    },
    async recordMeter(si, d, out) {
      const k = await mkey(si, d);
      stored.parts.push(['m' + meters.length, new Uint8Array(out)]);
      meters.push(k);
    },
  };
}
