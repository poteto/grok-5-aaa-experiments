import { aerialPlan } from './aerial.js';

async function gunzip(b) {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  return new Uint8Array(
    await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}

export async function loadPlan(src, opts = {}) {
  let dir = opts.dir;
  if (dir === undefined && src.url) {
    try {
      const base = String(src.url('')),
        me = new URL('./', import.meta.url).href;
      if (me.startsWith(base)) dir = me.slice(base.length);
    } catch {}
  }
  const get = async (f) => {
    if (dir !== undefined && src.load) return src.load(dir + f);
    const r = await fetch(new URL(f, import.meta.url));
    if (!r.ok) throw new Error('missing ' + f);
    return r.arrayBuffer();
  };
  const [j, b] = await Promise.all([get('plan.json'), get('plan.bin')]);
  const json = JSON.parse(new TextDecoder().decode(await gunzip(j)));
  const ctx = src.ctx || src,
    G = src.ground;
  const crowns = opts.crowns ?? ctx.get?.('trees.crowns') ?? ctx.get?.('trees')?.crowns ?? [];
  const o = {
    heightAt: G?.heightAt || (ctx.terrain?.height && ((x, z) => ctx.terrain.height(x, z))),
    coverAt: G?.coverAt,
    nearAt: G?.nearAt,
    others: src.team?.shrubs,
    crowns,
    ...opts,
  };
  return aerialPlan(makePlan(json, await gunzip(b), o), src, o);
}

function grid(list, C = 10) {
  const m = new Map(),
    key = (i, j) => (i + 2048) * 4096 + j + 2048;
  for (const o of list) {
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
    const k = key(Math.floor(o.x / C), Math.floor(o.z / C));
    let a = m.get(k);
    if (!a) m.set(k, (a = []));
    a.push(o);
  }
  return (x, z, f) => {
    const i = Math.floor(x / C),
      j = Math.floor(z / C);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const l = m.get(key(i + a, j + b));
        if (l) for (const o of l) if (f(o, Math.hypot(o.x - x, o.z - z))) return true;
      }
    return false;
  };
}

export function makePlan(json, bytes, opts = {}) {
  const D = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const grids = json.grids.map((g) => ({
    ...g,
    x1: g.x0 + g.w * g.cell,
    z1: g.z0 + g.h * g.cell,
    data: D.subarray(g.offset, g.offset + g.w * g.h * 4),
  }));
  const live = opts.livePaths !== false && opts.coverAt ? opts.coverAt : null,
    cv = {};
  const find = (x, z) => {
    for (const g of grids) if (x >= g.x0 && z >= g.z0 && x < g.x1 && z < g.z1) return g;
    return null;
  };
  function at(x, z, out = {}) {
    const g = find(x, z);
    out.cover = out.herbs = out.dry = out.height = 0;
    if (!g) return out;
    let fx = (x - g.x0) / g.cell - 0.5,
      fz = (z - g.z0) / g.cell - 0.5;
    fx = fx < 0 ? 0 : fx > g.w - 1.001 ? g.w - 1.001 : fx;
    fz = fz < 0 ? 0 : fz > g.h - 1.001 ? g.h - 1.001 : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      A = g.data,
      k = (j * g.w + i) * 4,
      s = g.w * 4;
    const w0 = (1 - u) * (1 - v),
      w1 = u * (1 - v),
      w2 = (1 - u) * v,
      w3 = u * v;
    let c = (A[k] * w0 + A[k + 4] * w1 + A[k + s] * w2 + A[k + s + 4] * w3) / 255;
    let h = (A[k + 1] * w0 + A[k + 5] * w1 + A[k + s + 1] * w2 + A[k + s + 5] * w3) / 255;
    if (c <= 0 && h <= 0) return out;
    let ws = 0,
      d = 0,
      t = 0;
    for (let q = 0; q < 4; q++) {
      const o = k + (q & 1) * 4 + (q >> 1) * s,
        w = (q === 0 ? w0 : q === 1 ? w1 : q === 2 ? w2 : w3) * (A[o] + A[o + 1]);
      ws += w;
      d += A[o + 2] * w;
      t += A[o + 3] * w;
    }
    if (live) {
      live(x, z, cv);
      const keep = 1 - Math.min(1, Math.max(0, ((cv.path || 0) - 0.25) / 0.35));
      const f = keep * (1 - (cv.built || 0));
      c *= f;
      h *= f;
    }
    out.cover = c;
    out.herbs = h;
    out.dry = ws ? d / ws / 255 : 0;
    out.height = ws ? t / ws / 200 : 0;
    return out;
  }
  const all = json.shrubs.map((a) => ({
    x: a[0],
    z: a[1],
    h: a[2],
    r: a[3],
    kind: json.kinds[a[4]],
    seed: a[5],
    tone: a[6],
    hand: !!(a[7] & 1),
  }));
  let shrubs = all;
  const dropped = { trees: 0, path: 0, near: 0, other: 0, water: 0 };
  if (!opts.raw) {
    const T = grid(opts.crowns || []),
      O = grid(opts.others || []);
    shrubs = all.filter((s) => {
      if (T(s.x, s.z, (t, d) => d < (t.r || 1.5) + 0.5 * s.r)) {
        dropped.trees++;
        return false;
      }
      if (O(s.x, s.z, (t, d) => d < ((t.r || 1) + s.r) * 0.8)) {
        dropped.other++;
        return false;
      }
      if (opts.nearAt && opts.nearAt(s.x, s.z) > 0.5) {
        dropped.near++;
        return false;
      }
      if (opts.coverAt) {
        opts.coverAt(s.x, s.z, cv);
        if ((cv.path || 0) > 0.4 || (cv.built || 0) > 0.3) {
          dropped.path++;
          return false;
        }
      }
      if (opts.heightAt) {
        s.y = opts.heightAt(s.x, s.z);
        if (s.y < 0.3) {
          dropped.water++;
          return false;
        }
      }
      return true;
    });
  }
  return { version: json.version, grids, at, shrubs, all, dropped, reserved: json.reserved || [], kinds: json.kinds };
}
