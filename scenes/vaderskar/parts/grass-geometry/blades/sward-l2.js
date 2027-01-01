import { loadSward, vkL2 } from './sward.js';
import { buildCards, lightCards } from './cards.js';

const KEEP = ['mVis', 'mSky', 'cal', 'mMS', 'mAge', 'mTone', 'pk', 'lo'];
const JOBS = 3;

async function bytes(f) {
  const r = await fetch(new URL(f, import.meta.url));
  if (!r.ok) throw new Error(`missing ${f} (${r.status})`);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (h[0] === 0x1f && h[1] === 0x8b)
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}

function digest(v, h = 0x811c9dc5 | 0, depth = 0) {
  const mix = (w) => {
    h = Math.imul(h ^ w, 16777619);
    h ^= h >>> 13;
  };
  if (v instanceof ArrayBuffer) v = new Uint8Array(v);
  if (ArrayBuffer.isView(v)) {
    const n = v.byteLength,
      q = (n >> 2) * 4;
    mix(n);
    let i = 0;
    if (v.byteOffset % 4 === 0) {
      const w = new Int32Array(v.buffer, v.byteOffset, n >> 2);
      for (let k = 0; k < w.length; k++) mix(w[k]);
      i = q;
    }
    if (i < n) {
      const w = new Uint8Array(v.buffer, v.byteOffset, n);
      for (; i < n; i++) mix(w[i]);
    }
  } else if (v && typeof v === 'object' && depth < 6) {
    for (const k of Object.keys(v)) h = digest(v[k], digest(k, h, depth + 1), depth + 1);
  } else {
    const s = typeof v === 'number' ? String(v) : (JSON.stringify(v) ?? 'u');
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  }
  return h;
}
const sign = (T) => digest(T, 0);

function decodeOnly(env) {
  const e = Object.create(env);
  e.vkHold = true;
  return loadSward(e);
}

export async function vkSwardJob(sun, part, of, given) {
  let list, n, total, cells;
  if (given) {
    list = given;
    n = 0;
    total = 0;
    cells = 0;
  } else {
    const io = {
      load: bytes,
      url: (f) => new URL(f, import.meta.url).href,
      loadText: async (f) => new TextDecoder().decode(await bytes(f)),
      loadJSON: async (f) => JSON.parse(new TextDecoder().decode(await bytes(f))),
    };
    const SW = await decodeOnly({ ...io, ctx: io, textures: null });
    list = [];
    for (let i = part; i < SW.types.length; i += of) list.push([i, SW.types[i]]);
    n = SW.types.length;
    total = SW.total;
    cells = digest(SW.cells);
  }
  const out = [];
  for (const [i, T0] of list) {
    const sig = given ? 0 : sign(T0),
      base = T0.base,
      T = { ...T0, base: 0 },
      L = new Uint32Array(T.n);
    vkL2.prepare(T);
    vkL2.relight(T, sun, L);
    const one = [];
    one[i] = T;
    const cards = buildCards(one);
    lightCards(cards);
    const keep = {};
    for (const k of KEEP) if (k in T) keep[k] = T[k];
    out.push({ i, sig, base, keep, L, cards: cards.map((c) => c.img) });
  }
  return { out, n, total, cells };
}

export function vkLoadSward(env, sun) {
  const H = globalThis.__vkL2?.sward,
    pool = env.ctx?.pool;
  if (!H || !pool || !env.load || !Array.isArray(sun)) return loadSward(env);
  const mod = import.meta.url,
    S = [sun[0], sun[1], sun[2]],
    K = Array.from({ length: JOBS }, (_, k) => k);
  const t0 = performance.now();
  let first;
  try {
    first = Promise.all(K.map((k) => pool.run(mod, 'vkSwardJob', [S, k, JOBS], { transfer: true, maxMB: 0.001 })));
  } catch (e) {
    first = Promise.reject(e);
  }
  first.catch(() => {});
  const p = (async () => {
    const SW = await decodeOnly(env);
    let R = null,
      why = '';
    try {
      const sigs = SW.types.map(sign),
        cells = digest(SW.cells);
      const whole = (R) => {
        const all = R.flatMap((r) => r.out);
        return (
          all.length === SW.types.length &&
          all.every((o) => SW.types[o.i] && o.base === SW.types[o.i].base && o.L.length === SW.types[o.i].n)
        );
      };
      try {
        R = await first;
        if (
          !whole(R) ||
          !R.every(
            (r) =>
              r.n === SW.types.length &&
              r.total === SW.total &&
              r.cells === cells &&
              r.out.every((o) => o.sig === sigs[o.i]),
          )
        ) {
          R = null;
          why = 'workers decoded other data';
        }
      } catch (err) {
        R = null;
        why = String(err?.message || err).split('\n')[0];
      }
      if (!R)
        try {
          R = await Promise.all(
            K.map((k) =>
              pool.run(
                mod,
                'vkSwardJob',
                [S, k, JOBS, SW.types.map((T, i) => [i, T]).filter(([i]) => i % JOBS === k)],
                { transfer: true, cache: false },
              ),
            ),
          );
          if (!whole(R)) R = null;
          else H.info.resent = true;
        } catch (err) {
          R = null;
          why = String(err?.message || err).split('\n')[0];
        }
    } catch (err) {
      R = null;
      why = String(err?.message || err).split('\n')[0];
    }
    if (!R) {
      H.skip(why || 'no result');
      for (const T of SW.types) vkL2.prepare(T);
      return SW;
    }
    const L = new Uint32Array(SW.total),
      cards = [],
      all = R.flatMap((r) => r.out).sort((a, b) => a.i - b.i);
    for (const o of all) {
      const T = SW.types[o.i];
      L.set(o.L, T.base);
      for (const img of o.cards) cards.push({ img });
    }
    SW.vk = {
      sun: S,
      L,
      cards,
      apply() {
        for (const o of all) Object.assign(SW.types[o.i], o.keep);
      },
    };
    H.ok(Math.round(performance.now() - t0));
    return SW;
  })();
  p.catch(() => {});
  return p;
}
