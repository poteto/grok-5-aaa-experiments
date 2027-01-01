import { decode } from './codec.js';
import { addToCache, drawnSeat } from './cache.js';
import { attach, solidClumps, lyingClumps, spoilCrumbs } from './air.js';
import { shadeCode, filtCode } from './shade.js';
import { sharedLinks } from './links.js';

const st = { rec: null, o: {}, info: {} };

async function read(file) {
  const r = await fetch(new URL('./' + file, import.meta.url));
  if (!r.ok) return null;
  const u8 = new Uint8Array(await r.arrayBuffer());
  return u8[0] === 0x1f && u8[1] === 0x8b
    ? new Uint8Array(
        await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
      )
    : u8;
}

export async function load(ctx) {
  const o = ctx.options?.sharedSnow;
  st.rec = null;
  st.info = {};
  st.o = o && typeof o === 'object' ? o : {};
  sharedLinks.sharedSnow = sharedLinks.sharedSnowLay = null;
  st.base = st.cache = null;
  if (o === false) return;
  const t0 = performance.now();
  try {
    const u8 = await read(st.o.file || 'ground.bin');
    if (!u8) return;
    st.rec = decode(u8);
    st.info.readMs = Math.round(performance.now() - t0);
    sharedLinks.sharedSnowLay = lay;
    const r = ctx.renderer,
      W = st.rec.win,
      zone = st.rec.info.zone || [W.x0 + (W.n * W.cell) / 2, W.z0 + (W.n * W.cell) / 2, 0.9];
    if (r && st.o.shade !== false) {
      const prev = r.keyLate,
        log = (st.info.shade = []);
      r.keyLate = (c, label) => {
        const o = prev ? prev(c, label) : c;
        if (label === 'snowSurface') return shadeCode(o, zone, st.o.shade, log);
        if (label === 'field_filt') return filtCode(o, zone, st.o.shade);
        return o;
      };
    }
  } catch (e) {
    console.error('[sharedSnow] ' + (e?.stack || e));
  }
}

export function snow(cache, ctx) {
  if (!st.rec || !cache?.data) return cache;
  if (st.base !== cache) return lay(cache, ctx) || cache;
  st.cache.clumps = cache.clumps;
  st.cache.count = cache.count;
  return st.cache;
}

function lay(cache, ctx) {
  const rec = st.rec;
  if (!rec || !cache?.data) return null;
  const W = rec.win,
    t0 = performance.now();
  if (
    Math.abs(cache.cell - W.cell) > 1e-7 ||
    Math.abs(cache.x0 + (W.ti0 * 32 + 0.5) * W.cell - W.x0) > 1e-4 ||
    Math.abs(cache.z0 + (W.tj0 * 32 + 0.5) * W.cell - W.z0) > 1e-4
  ) {
    console.warn('[sharedSnow] recording does not fit this cache');
    st.rec = null;
    return null;
  }
  const out = addToCache(cache, W, rec, ctx.makeCache);
  const mine = out.seek,
    theirs = cache.seek,
    zero = out.data.length / 1024,
    d2 = new Uint32Array(out.data.length + 1024);
  d2.set(out.data);
  out.data = d2;
  const Z = [zero, zero, 0];
  st.shown = true;
  out.seek = (ti, t) => (st.shown ? mine(ti, t) : theirs(ti, t) || (mine(ti, t) ? Z : null));
  st.base = cache;
  st.cache = out;
  out.seat = drawnSeat(out, W, rec);
  Object.assign(st.info, out.stats.shared, { layMs: Math.round(performance.now() - t0) });
  const KX = globalThis.__pwkick;
  const crumbs = [...lyingClumps(rec, st.o.look), ...spoilCrumbs(rec, st.o.look)];
  if (KX?.crumbs && crumbs.length) {
    const f = KX.crumbs,
      T = ctx.W.terrain;
    KX.crumbs = (P, c, env, rules, x) => {
      const list = f(P, c, env, rules, x),
        room = Math.max(0, (rules.max || 1500) - list.length);
      const last = rec.frames[rec.frames.length - 1].h;
      for (const q of list) {
        const i = Math.round((q.x - W.x0) / W.cell),
          j = Math.round((q.z - W.z0) / W.cell);
        if (i >= 0 && j >= 0 && i < W.n && j < W.n && last[j * W.n + i] > 0.015) q.tall *= 0.75;
      }
      const off = (a, b) => out.offset(a, b, 1e3),
        e = 0.024;
      const add = crumbs.slice(0, room).map(({ t, x: x0, z: z0, r, tall }, i) => {
        const h = off(x0, z0),
          u = (i * 0.618034) % 1;
        return {
          x: x0,
          z: z0,
          y: (env.ground || T.height)(x0, z0) + h,
          r,
          t,
          rank: 0.2 + 0.6 * u,
          gx: (off(x0 + e, z0) - off(x0 - e, z0)) / (2 * e),
          gz: (off(x0, z0 + e) - off(x0, z0 - e)) / (2 * e),
          d: 0.05,
          h,
          soft: 0,
          seed: u,
          yaw: u * 6.283,
          shape: (i * 7) % 64,
          tall: tall || 0.65 + 0.2 * ((i * 0.7548) % 1),
        };
      });
      st.info.crumbs = add.length;
      return [...list, ...add];
    };
  }
  sharedLinks.sharedSnow = {
    solid: (list) => {
      try {
        st.info.solid = solidClumps(rec, list, st.o.look, ctx.W);
      } catch (e) {
        console.error('[sharedSnow] clumps failed', e?.stack || e);
      }
    },
    air: (B, K, env) => {
      const r = attach(B, K, rec, env, st.o.look);
      st.info.air = env.world.sharedSnowAir;
      return r;
    },
  };
  return out;
}

export function ready(ctx) {
  if (!st.rec) return;
  const W = ctx.world;
  W.sharedSnow = {
    info: st.info,
    rec: st.rec.info,
    base: st.base,
    cache: st.cache,
    show(on) {
      st.shown = !!on;
      if (W.sharedSnowAir) W.sharedSnowAir.on = !!on;
    },
  };
  if (st.info.shade?.length) console.warn('[sharedSnow] spoil shading skipped, missing ' + st.info.shade.join(' | '));
}
