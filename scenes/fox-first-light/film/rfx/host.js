import { FIELD } from '../../modules/force/pw/field.js';
import { groups } from '../../engine/tune.js';
import { Pool, layout, pack } from './pool.js';
import { barkPatch, snowField } from './glue.js';
import { snowHitSteps } from './demand.js';
import {
  makeView,
  fit,
  fitSteps,
  barkSeen,
  Want,
  barkItem,
  barkWant,
  barkAround,
  snowHits,
  snowWant,
  snowAround,
  partMapper,
} from './demand.js';
import * as BK from './bark-mat.js';
import * as WD from './wood-mat.js';
import * as SN from './snow-mat.js';
import './mesh.js';
import { castCut } from '../lod/core.js';

const DEF = { on: 1, bark: 1, snow: 1, debug: 0, bias: 0, rate: 24, live: 0, film: 0, calm: 1 };
const K = { ...DEF };
let S = { errors: [] };
const fail = (what, e) => {
  const m = `${what}: ${e?.message || e}`;
  S.errors.push(m);
  console.warn('[tex] ' + m);
};
const usable = (M) => M?.SPEC?.on && M.GEN && M.APPLY;

export function setup(ctx) {
  const o = ctx.options?.tex;
  Object.assign(K, DEF);
  if (o === false || o === 0) K.on = 0;
  else if (o && typeof o === 'object') for (const k in o) if (k in K) K[k] = +o[k];
  const r = ctx.renderer,
    dev = r.device,
    O = o && typeof o === 'object' ? o : {};
  S = {
    errors: [],
    r,
    dev,
    ctx,
    off: o === false || o === 0,
    bark: null,
    snow: null,
    items: [],
    meshes: [],
    t0: performance.now(),
    loadMs: 0,
    shotCache: new Map(),
    cur: {},
  };
  (ctx.world.tunables ||= {}).tex = K;
  ctx.world.tex = {
    stats,
    K,
    async settle() {
      S.done?.();
      S.cur = {};
      S.force = true;
      if (S.last) frame(S.last);
      S.force = false;
      await dev.queue.onSubmittedWorkDone();
      return stats();
    },
    fill(ms, first) {
      return fillSlice(ms, first);
    },
    flush() {
      for (const w of ['bark', 'snow']) S[w]?.pool?.clear();
      S.cur = {};
      S.shotCache.clear();
      S.jobs?.clear();
      return stats();
    },
  };
  if (S.off) return;
  S.O = O;
  const mats = [];
  const wood = usable(WD),
    woodParts = wood ? WD.SPEC.parts || [2, 3] : [];
  if (usable(BK)) {
    const parts = (BK.SPEC.parts || [0, 1]).filter((p) => !woodParts.includes(p));
    if (parts.length)
      mats.push({ M: BK, tag: 'bk', fn: /fn\s+bk_apply/.test(BK.APPLY) ? 'bk_apply' : 'wd_apply', parts });
  }
  if (wood)
    mats.push({ M: WD, tag: 'wd', fn: /fn\s+wd_apply/.test(WD.APPLY) ? 'wd_apply' : 'bk_apply', parts: woodParts });
  if (mats.length && O.bark !== false)
    try {
      const maps = { view: null };
      const pk = pack(mats.map((m) => ({ apply: m.M.APPLY }))),
        wide = pk.slots.length > 8;
      const L = layout(pk, {
        size: 1360,
        mb: O.barkMB || (wide ? 130 : 116),
        tex: 'txh_a',
        smp: 'linearSmp',
        shift: -0.35,
        band: 0.3,
        page: 32,
        max: 12800,
        sharp: 0.5,
      });
      const pool = new Pool(dev, { name: 'bark', L, apron: 1, maps, batch: 96 });
      const B = (S.bark = { pool, mats, maps, ok: false, patched: false });
      B.built = Promise.all([
        pool.ready,
        ...mats.map((m, i) =>
          pool.material(m.tag === 'bk' ? 'bark' : 'wood', m.M, m.parts, null, i).catch((e) => fail(m.tag, e)),
        ),
      ]);
      B.built.catch((e) => fail('bark', e));
    } catch (e) {
      fail('bark', e);
      S.bark = null;
    }
  if (usable(SN) && O.snow !== false) {
    const pk = pack([{ apply: SN.APPLY, snow: true }]);
    if (SN.SPEC.devShadow === false) {
      pk.per[0] = pk.per[0].filter((c) => c !== 'shadow');
      pk.slots = pk.slots.filter((q) => q[0] !== 'shadow');
    }
    S.snow = {
      pk,
      pool: null,
      ok: false,
      bound: false,
      hook: { name: 'texs', order: 950, wgsl: '', at: null, patch: (c) => c },
    };
    FIELD.add(S.snow.hook);
  }
}

const h2f = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 0x8000 ? -1 : 1;
  return s * (e === 0 ? m / 1024 / 16384 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15));
};
const PAR = 'fn bs_par(i: i32) -> vec4f { return textureLoad(pwfTex, vec2i(i, 0), bsnow_L0 + 4, 0); }';
const PATH = 'return textureSampleLevel(pwfTex, linearSmp, uv, bsnow_L0 + 4, 0.0).x;';

export function snowTex(dev, d) {
  const N = S.snow,
    bs = FIELD.list.find((h) => h.name === 'bsnow');
  if (!N) return dev.createTexture(d);
  const reads = (bs?.wgsl?.match(/pwfTex/g) || []).length;
  if (!bs?.wgsl?.includes(PAR) || !bs.wgsl.includes(PATH) || reads !== 4) {
    N.why = `off: bold's snow shader changed (${!bs ? 'no bsnow hook' : !bs.wgsl?.includes(PAR) ? 'bs_par differs' : !bs.wgsl.includes(PATH) ? 'bs_path differs' : reads + ' pwfTex reads, expected 4'})`;
    return dev.createTexture(d);
  }
  try {
    const [size, , base] = d.size;
    const mipK = (d.mipLevelCount || 1) > 1 ? 1.33 : 1;
    const saved = d.format === 'rgba16float' ? size * size * 4 * base * mipK : 0;
    const L = layout(N.pk, {
      size,
      mb: ((S.O.snowMB || (S.bark ? 206 - S.bark.pool.L.bytes / 1048576 : 120)) + saved / 1048576) / mipK,
      base,
      tex: 'pwfTex',
      smp: 'linearSmp',
      shift: -0.25,
      band: 0.3,
      page: 48,
      max: 8000,
      sharp: 0.4,
    });
    L.shared = true;
    const coarse = N.pk.per[0].includes('shadow');
    const pool = new Pool(dev, { name: 'snow', L, apron: coarse ? 5 : 1, coarse, batch: 64 });
    const tex = dev.createTexture({
      ...d,
      size: [size, size, base + L.layers * L.planes],
      format: 'rgba8unorm',
      usage: d.usage | GPUTextureUsage.STORAGE_BINDING,
    });
    pool.attach(tex);
    pool.bytes += L.bytes * (mipK - 1) - saved;
    N.pool = pool;
    N.tex = tex;
    N.par = base - 1;
    N.lut = Uint8Array.from({ length: 65536 }, (_, i) => Math.max(0, Math.min(255, Math.round(h2f(i) * 255))));
    const sd = S.r.sun.dir,
      parts = SN.SPEC.parts || [0, 1];
    N.built = Promise.all([pool.ready, pool.material('snow', SN, parts, coarse ? [sd[0], sd[2], sd[1]] : null)]).then(
      () => {
        N.ok = true;
        S.cur = {};
      },
      (e) => fail('snow', e),
    );
    const Fd = snowField(SN, L, true);
    N.hook.wgsl = Fd.wgsl;
    N.hook.at = Fd.at;
    bs.wgsl = bs.wgsl
      .replace(PAR, 'fn bs_par(i: i32) -> vec4f { return txh_h(8u + u32(i)); }')
      .replace(PATH, PATH.replace('.x;', '.x * 8.0;'));
    return tex;
  } catch (e) {
    fail('snow', e);
    N.pool = null;
    N.hook.wgsl = '';
    N.hook.at = null;
    return dev.createTexture(d);
  }
}
export function snowWrite(q, dst, data, lay, size) {
  const N = S.snow;
  if (!N?.tex || dst.texture !== N.tex) return q.writeTexture(dst, data, lay, size);
  const n = size[0] * size[1];
  if ((dst.origin?.[2] || 0) === N.par) {
    if (!dst.origin[1]) {
      N.pool.setHost(Array.from(data.subarray(0, n * 4), h2f));
      return;
    }
    const o = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) o[i * 4] = Math.max(0, Math.min(255, Math.round((h2f(data[i * 4]) / 8) * 255)));
    return q.writeTexture(dst, o, { bytesPerRow: size[0] * 4 }, size);
  }
  const o = N.tmp && N.tmp.length >= n * 4 ? N.tmp : (N.tmp = new Uint8Array(n * 4)),
    lut = N.lut;
  for (let i = 0; i < n * 4; i++) o[i] = lut[data[i]];
  return q.writeTexture(dst, o, { bytesPerRow: size[0] * 4 }, size);
}

export function snowLayout(entries) {
  if (!S.snow?.pool) return entries;
  return [...entries, { binding: 16, visibility: 2, buffer: { type: 'read-only-storage' } }];
}
export function snowBind(entries) {
  if (!S.snow?.pool) return entries;
  S.snow.bound = true;
  return [...entries, { binding: 16, resource: { buffer: S.snow.pool.buf } }];
}

export function barkLayout(entries) {
  if (!S.bark) return entries;
  return [
    ...entries,
    { binding: 6, visibility: 3, buffer: { type: 'read-only-storage' } },
    { binding: 7, visibility: 2, texture: { viewDimension: '2d-array' } },
    ...(S.bark.pool.side ? [{ binding: 8, visibility: 2, texture: { viewDimension: '2d-array' } }] : []),
  ];
}
export function barkCode(code) {
  if (!S.bark) return code;
  try {
    const c = barkPatch(code, S.bark.mats, S.bark.pool.L);
    S.bark.patched = true;
    return c;
  } catch (e) {
    fail('bark patch', e);
    return code;
  }
}

export function barkK() {
  const k = S.bark?.ok ? Math.max(0, K.on * K.bark) : 0;
  return k > 0 ? k + 10 * (+K.debug || 0) + 100 * Math.round((+K.bias || 0) * 4) : 0;
}

const cutOf = (h) => {
  try {
    return h?.indices
      ? castCut({ ...h, u32: new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length) }, 0.0005, 150000)
      : null;
  } catch {
    return null;
  }
};

export function barkMeshes(items, built, live, VB, XB) {
  if (!S.bark) return;
  try {
    const t0 = performance.now();
    let ov = 0,
      od = 0,
      id = 0;
    const A = [],
      D = [];
    items.forEach((it, k) => {
      const L = built[k];
      if (!L?.length) return;
      id++;
      const ms = [];
      A.push([ov, id, 0, 0]);
      const p0 = L[0];
      if (p0.xb && !it.dense?.solid?.xb) ms.push({ vb: VB, xb: XB, nv: p0.nv, off: ov, idx: p0.idx });
      for (const p of L) ov += p.nv;
      const s = it.dense?.solid;
      if (s) {
        D.push([od, id, 0, 0]);
        od += s.nv;
        if (s.xb) ms.push({ vb: s.vb, xb: s.xb, nv: s.nv, off: 0, idx: cutOf(s.h) });
      }
      const I = barkItem(id, ms);
      I.kind = it.kind;
      S.items.push(I);
    });
    S.bark.pool.setRanges(A, D);
    S.bark.pool.partMap = partMapper(S.items, S.bark.pool);
    S.meshMs = Math.round(performance.now() - t0);
  } catch (e) {
    fail('bark meshes', e);
  }
}
export function barkBind(entries) {
  if (!S.bark) return entries;
  S.bark.maps.view = entries[5].resource;
  S.bark.built.then(
    () => {
      S.bark.ok = S.bark.patched && S.bark.pool.mats.length > 0;
      S.cur = {};
    },
    () => {},
  );
  return [
    ...entries,
    { binding: 6, resource: { buffer: S.bark.pool.buf } },
    { binding: 7, resource: S.bark.pool.view },
    ...(S.bark.pool.side ? [{ binding: 8, resource: S.bark.pool.side }] : []),
  ];
}

const viewOf = (c, deg) => {
  const r = S.r;
  return makeView(c.position, c.target, deg ? (c.fovY * Math.PI) / 180 : c.fovY, r.width / r.height, r.height, c.up);
};

function disturbedFn() {
  const W = S.ctx.world,
    F = S.ctx.film,
    c = W.snow?.cache;
  const pts = [];
  try {
    const sh = F.shots,
      t0 = sh[0].t0,
      t1 = sh[sh.length - 1].t1;
    for (let t = t0; t <= t1; t += 0.1) {
      const q = F.foxAt(t);
      if (q) pts.push([q[0], q[2]]);
    }
  } catch {}
  const G = new Set(),
    cs = 0.25;
  for (const [x, z] of pts)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) G.add((Math.floor(x / cs) + i) * 4096 + Math.floor(z / cs) + j);
  const box = c && c.nx ? [c.x0, c.z0, c.x0 + c.nx * c.cell, c.z0 + c.nz * c.cell] : null;
  return (x, z, r) => {
    if (box && (x < box[0] - r || z < box[1] - r || x > box[2] + r || z > box[3] + r)) return false;
    if (!G.size) return true;
    const n = Math.min(4, Math.ceil(r / cs)),
      i0 = Math.floor(x / cs),
      j0 = Math.floor(z / cs);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (G.has((i0 + i) * 4096 + j0 + j)) return true;
    return false;
  };
}

function demand(which, views, margin, share = 1, extra = 0, around = false, guess = 0) {
  const P = S[which].pool,
    u = +K.bias || 0,
    cap = Math.floor(P.cap * share);
  const withAround = (d) => {
    if (!around) return d;
    const V = views[0],
      key = [Math.round(V.p[0]), Math.round(V.p[1]), Math.round(V.p[2]), Math.round(Math.log2(V.pa) * 2)].join();
    const D = S[which];
    if (D.aroundKey !== key) {
      const W = new Want(P);
      if (which === 'bark') barkAround(W, S.items, V);
      else snowAround(W, V);
      D.around = W.done(Math.floor(P.cap * 0.04));
      D.aroundKey = key;
      for (const v of D.around.values()) v.now = true;
    }
    const out = new Map();
    for (const [k, v] of D.around) {
      const o = d.want.get(k);
      if (o) o.w = 1;
      else out.set(k, v);
    }
    for (const [k, v] of d.want) out.set(k, v);
    d.want = out;
    return d;
  };
  if (which === 'bark') for (const V of views) V.H ||= ground();
  if (which === 'bark')
    return withAround(
      fit(
        P,
        (W, b, up) => {
          for (const V of views) barkWant(W, S.items, V, b, margin, up);
        },
        extra,
        cap,
        u,
        guess,
      ),
    );
  const H = ground();
  const reach = Math.max(...P.mats.map((m) => m.reach));
  const hits = views.map((V) => snowHits(V, H, reach, margin));
  S.dist ||= disturbedFn();
  return withAround(
    fit(
      P,
      (W, b, up) => {
        for (const h of hits) snowWant(W, h, b, S.dist, up);
      },
      extra,
      cap,
      u,
      guess,
    ),
  );
}

const ground = () => {
  const T = S.ctx.world.terrain;
  return T?.height ? (S.H ||= (x, z) => T.height(x, z)) : null;
};

const SHARE = { bark: 0.6, snow: 0.7 };
const shotKey = (which, id) => which + id + ':' + S.r.height + ':' + S.r.width + ':' + K.bias + ':' + K.film;
function* shotSteps(which, id, key) {
  const s = S.shots.find((q) => q.id === id),
    P = S[which].pool,
    H = ground();
  const a0 = s.at(s.t0 + 0.01),
    a1 = s.at(s.t1 - 0.01),
    still =
      Math.hypot(a0.position[0] - a1.position[0], a0.position[1] - a1.position[1], a0.position[2] - a1.position[2]) <
        0.3 &&
      Math.abs(a0.fovY - a1.fovY) < a0.fovY * 0.03 &&
      !turned(a0, a1, 0.05);
  const n = still ? 2 : 3,
    views = [],
    hits = [],
    margin = 0.04,
    reach = Math.max(0, ...P.mats.map((m) => m.reach));
  for (let i = 0; i < n; i++) {
    const t = s.t0 + (s.t1 - s.t0) * (0.002 + (0.996 * i) / (n - 1)),
      c = s.at(t),
      V = viewOf(c, true);
    V.merge = true;
    V.H = H;
    try {
      const L = S.r.lens?.({
        cam: {
          position: c.position,
          target: c.target,
          fovY: (c.fovY * Math.PI) / 180,
          filmFocus: c.focusDist,
          shotId: id,
          filmStop: c.fStop,
        },
        time: t,
      });
      if (L?.cocInf)
        V.coc = (z) =>
          Math.min(L.maxCoc || 20, L.cocAt ? Math.abs(L.cocAt(z)) : Math.abs((L.cocInf * (z - L.focus)) / z));
    } catch {}
    views.push(V);
    if (which === 'bark') V.vis = barkSeen(S.items, V, reach, margin);
    else hits.push(snowHits(V, H, reach, margin));
    yield;
  }
  S.dist ||= disturbedFn();
  const cap = Math.floor(P.cap * SHARE[which]);
  const d = yield* fitSteps(
    P,
    which === 'bark'
      ? (W, b, up) => {
          for (const V of views) barkWant(W, S.items, V, b, margin, up);
        }
      : (W, b, up) => {
          for (const h of hits) snowWant(W, h, b, S.dist, up);
        },
    +K.film || 0,
    cap,
    +K.bias || 0,
  );
  d.key = key;
  S.shotCache.set(key, d);
  return d;
}

function shotDemand(which, id, ms = Infinity) {
  const key = shotKey(which, id);
  let d = S.shotCache.get(key);
  if (d) return d;
  const t0 = performance.now(),
    J = (S.jobs ||= new Map());
  let g = J.get(key);
  if (!g) J.set(key, (g = shotSteps(which, id, key)));
  let r;
  do r = g.next();
  while (!r.done && performance.now() - t0 < ms);
  S.demandMs = (S.demandMs || 0) + performance.now() - t0;
  if (!r.done) return null;
  J.delete(key);
  return r.value;
}

const camKey = (c) =>
  [
    c.position[0],
    c.position[1],
    c.position[2],
    c.target[0],
    c.target[1],
    c.target[2],
    c.fovY,
    S.r.height,
    S.r.width,
    K.bias,
  ].join();

function wanted(which, f, id) {
  const W = S.ctx.world;
  if (!f.who) {
    const st = (f.st = f.stack ? f.stack() : '');
    f.who = /spstill/.test(st) ? 'bark' : /spcrust/.test(st) ? 'snow' : '-';
  }
  if (f.who !== which) return false;
  const pl = S.plan;
  if (which === 'bark') {
    const L = W.spstill?.lap;
    if (L && !('plan' in L)) return false;
    if (pl?.spstill?.per) {
      const E = Object.entries(pl.spstill.per).filter(([n]) => n.split(' ')[0] === String(id));
      if (E.length && !E.some(([, q]) => q.keep?.includes('herowood'))) return false;
    }
    return true;
  }
  const C = W.spcrust;
  if (!C) return true;
  if (pl?.spcrust?.keepShots && !pl.spcrust.keepShots.includes(id)) return false;
  if (/\bat (async )?(fixed|bake)\b/.test(f.st)) (S.baking ||= new Set()).add(id);
  return !!S.baking?.has(id);
}

const budget = (P, ms, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(ms / (P.ms || 0.05))));

function step(which, f) {
  const D = S[which];
  if (!D?.ok) return;
  const P = D.pool,
    k = Math.max(0, K.on * K[which]),
    c = f.cam;
  let cur = (S.cur[which] ||= {});
  const dbg = +K.debug || 0;
  if (k <= 0) {
    P.setHead(0, dbg, cur.bias || 0);
    P.flush();
    P.st.pending = 0;
    return;
  }
  const id = shotOf(f),
    film = id != null;
  if (S.loading && (!film || !wanted(which, f, id))) return;
  if (f.skipPost && !S.loading && cur.id !== id) {
    const st = (f.st ??= f.stack());
    if (!/spstill|spcrust/.test(st)) return;
  }
  if (film) {
    const d = cur.id === id && cur.sig === sigNow() ? cur.d : shotDemand(which, id);
    const exact = S.force || f.skipPost || S.loading || (S.ctx.options.capture && !K.live);
    if (cur.key !== d.key || (exact && cur.todo?.length)) {
      S.switches = (S.switches || 0) + 1;
      P.setMerge(1);
      P.settle(d.want, exact ? Infinity : budget(P, 8, 150, 1500));
      P.st.bias = d.bias;
      cur = S.cur[which] = { key: d.key, d, id, sig: sigNow(), bias: d.bias, todo: P.later };
    } else {
      P.st.generated = 0;
      const rel = f.time - (S.ctx.film?.cut?.t0 ?? 0),
        dive = rel > 10 && rel < 10.9;
      if (cur.todo.length) {
        if (!f.skipPost) {
          P.stream(cur.todo.splice(0, budget(P, dive ? 0.4 : 1.2, 8, 400)), d.want, f.dt > 0 ? f.dt : 1 / 60, 0.12);
          P.st.pending = cur.todo.length;
        }
      } else if (P.fading.size) P.stream([], d.want, f.dt > 0 ? f.dt : 1 / 60, 0.12);
      else if (!f.skipPost && !S.loading && !cur.prepped && !dive) {
        const i = (cur.i ??= S.shots.findIndex((s) => s.id === id)),
          s = S.shots[i],
          nx = S.shots[(i + 1) % S.shots.length];
        if (nx === s) cur.prepped = true;
        else if (s.t1 - f.time < Math.min(3.5, (s.t1 - s.t0) * 0.9)) {
          if (!cur.ahead) {
            const a = shotDemand(which, nx.id, 1);
            if (a) {
              cur.ahead = a.want;
              cur.queue = [...cur.ahead.values()]
                .filter((v) => !P.map.has(v.key))
                .slice(0, Math.max(0, P.cap - d.want.size));
              if (!cur.queue.length) cur.prepped = true;
            }
          } else {
            const left = Math.max(20, (s.t1 - f.time) * 60 - 10);
            const n = Math.max(
              budget(P, 0.3, 4, 100),
              Math.min(budget(P, 0.8, 8, 200), Math.ceil(cur.queue.length / left)),
            );
            P.prepare(cur.queue.splice(0, n), d.want, cur.ahead);
            if (!cur.queue.length) cur.prepped = true;
          }
        }
      }
    }
    P.setHead(d.want.size || dbg > 1.5 ? k : 0, dbg, cur.bias || 0);
    P.flush();
    return;
  }
  const t0 = performance.now();
  const key = camKey(c),
    exact = S.force || (S.ctx.options.capture && !K.live);
  cur.age = (cur.age || 0) + 1;
  const fresh = !cur.d || cur.film !== false;
  const prev = S.prev?.[which];
  (S.prev ||= {})[which] = { position: [...c.position], target: [...c.target], fovY: c.fovY };
  const turn = !exact && !fresh && prev && turned(prev, c, 0.1);
  const jump = !exact && !fresh && prev && jumped(prev, c);
  const calm = !exact && K.calm > 0;
  if (calm) cur = calmStep(which, P, cur, c, key, f, fresh, turn, jump, prev);
  else if (
    cur.key !== key &&
    (exact ||
      fresh ||
      jump ||
      (turn && cur.age >= 2) ||
      (cur.age >= (cur.gap || 8) && moved(cur.cam, c, cur.kb)) ||
      cur.age >= 20)
  ) {
    const d = demand(
      which,
      [viewOf(c, false)],
      0.03,
      0.95,
      0,
      true,
      exact || fresh ? 0 : Math.max(0, (cur.d.up || 0) - 0.1),
    );
    P.setMerge(0);
    const rush = exact ? 0 : Math.max(cur.rush || 0, turn || jump ? 40 : 0);
    const cost = performance.now() - t0;
    cur = S.cur[which] = {
      key,
      d,
      bias: d.bias,
      done: false,
      film: false,
      cam: { position: [...c.position], target: [...c.target], fovY: c.fovY },
      kb: K.bias,
      age: 0,
      rush,
      gap: Math.max(6, Math.min(20, Math.ceil(cost / 0.6))),
    };
    P.st.bias = d.bias;
    if (exact) {
      P.settle(d.want);
      cur.done = true;
    } else {
      cur.todo = [];
      for (const v of d.want.values()) if (!P.map.has(v.key)) cur.todo.push(v);
      P.touch(d.want);
    }
  } else if (!calm) P.st.generated = 0;
  if (!calm && !cur.done) {
    const miss = cur.todo.length,
      sc = (+K.rate || 24) / 24;
    const hurry = cur.rush > 0;
    const cap = hurry
      ? Math.max(budget(P, 5 * sc, 16, 1200), Math.min(budget(P, 10 * sc, 32, 1000), Math.ceil(miss / 14)))
      : budget(P, (miss > 3000 ? 0.8 : 0.5) * sc, 3, 120);
    if (cur.rush > 0) cur.rush--;
    const now = cur.todo.splice(0, cap);
    P.stream(now, cur.d.want, f.dt > 0 ? f.dt : 1 / 60, hurry ? 0.08 : 0.15);
    P.st.pending = cur.todo.length;
    if (!cur.todo.length && !P.fading.size) cur.done = true;
  }
  P.setHead(k, dbg, cur.bias || 0);
  P.flush();
  D.cpu = performance.now() - t0;
}

function* calmSteps(which, c, guess) {
  const D = S[which],
    P = D.pool,
    u = +K.bias || 0,
    cap = Math.floor(P.cap * 0.95),
    V = viewOf(c, false),
    H = ground();
  const reach = Math.max(0, ...P.mats.map((m) => m.reach));
  let gather;
  if (which === 'bark') {
    V.H ||= H;
    V.vis = barkSeen(S.items, V, reach, 0.03);
    yield;
    gather = (W, b, up) => barkWant(W, S.items, V, b, 0.03, up);
  } else {
    const hits = yield* snowHitSteps(V, H, reach, 0.03);
    S.dist ||= disturbedFn();
    gather = (W, b, up) => snowWant(W, hits, b, S.dist, up);
  }
  const d = yield* fitSteps(P, gather, 0, cap, u, guess);
  yield;
  const key = [Math.round(V.p[0]), Math.round(V.p[1]), Math.round(V.p[2]), Math.round(Math.log2(V.pa) * 2)].join();
  if (D.aroundKey !== key) {
    const W = new Want(P);
    if (which === 'bark') barkAround(W, S.items, V);
    else snowAround(W, V);
    D.around = W.done(Math.floor(P.cap * 0.04));
    D.aroundKey = key;
    for (const v of D.around.values()) v.now = true;
    yield;
  }
  const out = new Map();
  for (const [k, v] of D.around) {
    const o = d.want.get(k);
    if (o) o.w = 1;
    else out.set(k, v);
  }
  for (const [k, v] of d.want) out.set(k, v);
  d.want = out;
  const todo = [];
  for (const v of out.values()) if (!P.map.has(v.key)) todo.push(v);
  return { d, todo };
}

function calmStep(which, P, cur, c, key, f, fresh, turn, jump, prev) {
  const J = (S.calm ||= {});
  const snap = () => ({ position: [...c.position], target: [...c.target], fovY: c.fovY });
  if (fresh) {
    J[which] = null;
    cur = S.cur[which] = {
      key: '',
      d: { want: new Map(), up: 0, bias: cur.bias || 0 },
      bias: cur.bias || 0,
      done: true,
      film: false,
      cam: snap(),
      kb: K.bias,
      age: 0,
      rush: 0,
      gap: 0,
      todo: [],
    };
  }
  if (jump || turn) cur.rush = 40;
  let j = J[which];
  if (j && (j.of !== cur || jump)) j = J[which] = null;
  if (
    !j &&
    cur.key !== key &&
    (jump || (cur.age >= cur.gap && (cur.rush > 0 || moved(cur.cam, c, cur.kb))) || cur.age >= 30)
  )
    j = J[which] = { of: cur, key, cam: snap(), kb: K.bias, g: calmSteps(which, c, cur.d.up || 0), spent: 0 };
  P.st.generated = 0;
  if (j && f.planned !== true) {
    const other = J[which === 'bark' ? 'snow' : 'bark'];
    if (!(which === 'bark' && other && S.calmLast === 'bark')) {
      f.planned = true;
      S.calmLast = which;
      const t0 = performance.now();
      let r;
      do r = j.g.next();
      while (!r.done && performance.now() - t0 < 2.5);
      j.spent += performance.now() - t0;
      if (r.done) {
        const { d, todo } = r.value;
        J[which] = null;
        P.setMerge(0);
        cur = S.cur[which] = {
          key: j.key,
          d,
          bias: d.bias,
          done: false,
          film: false,
          cam: j.cam,
          kb: j.kb,
          age: 0,
          rush: cur.rush || 0,
          gap: Math.max(12, Math.min(40, Math.ceil(j.spent))),
          todo,
        };
        P.st.bias = d.bias;
        P.touch(d.want);
      }
    }
  }
  if (cur.done) {
    if (cur.rush > 0) cur.rush--;
    return cur;
  }
  const miss = cur.todo.length,
    sc = (+K.rate || 24) / 24,
    hurry = cur.rush > 0;
  const moving =
    !!prev &&
    (prev.position[0] !== c.position[0] ||
      prev.position[1] !== c.position[1] ||
      prev.position[2] !== c.position[2] ||
      prev.target[0] !== c.target[0] ||
      prev.target[1] !== c.target[1] ||
      prev.target[2] !== c.target[2] ||
      prev.fovY !== c.fovY);
  const cap = hurry
    ? moving
      ? budget(P, 1.2 * sc, 6, 160)
      : budget(P, 4 * sc, 16, 800)
    : budget(P, (miss > 3000 ? 0.8 : 0.5) * sc, 3, 120);
  if (cur.rush > 0) cur.rush--;
  P.stream(cur.todo.splice(0, cap), cur.d.want, f.dt > 0 ? f.dt : 1 / 60, hurry ? 0.08 : 0.15);
  P.st.pending = cur.todo.length;
  if (!cur.todo.length && !P.fading.size) cur.done = true;
  return cur;
}
const sigNow = () => S.r.height * 1e5 + S.r.width + '|' + K.bias + '|' + K.film;
const moved = (a, b, kb) => {
  if (kb !== K.bias) return true;
  const dist = Math.hypot(b.target[0] - b.position[0], b.target[1] - b.position[1], b.target[2] - b.position[2]) || 1,
    h = dist * b.fovY;
  return (
    Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) >
      h * 0.03 ||
    Math.abs(Math.log(a.fovY / b.fovY)) > 0.04 ||
    turned(a, b, 0.04)
  );
};
const dirOf = (c) => {
  const d = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
    l = Math.hypot(...d) || 1;
  return d.map((v) => v / l);
};
const turned = (a, b, q0 = 0.12) => {
  const p = dirOf(a),
    q = dirOf(b);
  return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < Math.cos(Math.min(0.2, b.fovY * q0));
};
const jumped = (a, b) =>
  !a ||
  Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) >
    Math.max(
      1,
      0.15 * Math.hypot(b.target[0] - b.position[0], b.target[1] - b.position[1], b.target[2] - b.position[2]),
    ) ||
  Math.max(a.fovY, b.fovY) / Math.min(a.fovY, b.fovY) > 1.2;

function shotOf(f) {
  const c = f.cam;
  if (c.shotId != null) return S.shots.some((s) => s.id === c.shotId) ? c.shotId : null;
  if (!f.skipPost) return null;
  const s = S.shots.find((q) => f.time >= q.t0 && f.time < q.t1);
  if (!s) return null;
  const a = s.at(f.time);
  return Math.hypot(a.position[0] - c.position[0], a.position[1] - c.position[1], a.position[2] - c.position[2]) < 0.5
    ? s.id
    : null;
}

function frame(f) {
  if (!f?.cam?.position) return;
  if (S.ctx.world.light?.state?.metering) return;
  if (S.loading && !f.skipPost) {
    const W = S.ctx.world,
      over = (q) => !q || q.off || q.ms != null || q.state !== 'idle';
    if (over(W.spstill) && over(W.spcrust)) {
      if (
        !S.ctx.options.capture &&
        !S.burst &&
        S.shots.length > 1 &&
        f.cam.shotId != null &&
        f.cam.shotId !== S.shots[0].id
      ) {
        S.burst = true;
        S.bursting = true;
        Promise.resolve().then(() => {
          S.bursting = false;
        });
      }
      if (S.bursting && f.cam.shotId !== S.shots[0]?.id) return;
      S.done();
    }
  }
  if (!f.skipPost) S.last = f;
  if (f.skipPost && shotOf(f) == null) return;
  for (const w of ['bark', 'snow'])
    try {
      step(w, f);
    } catch (e) {
      fail(w + ' frame', e?.stack || e);
      S[w].ok = false;
    }
}

export async function start(ctx) {
  const W = ctx.world;
  (W.tunables ||= {}).tex = K;
  if (S.off || !S.r) return null;
  const t0 = performance.now();
  await Promise.all([S.bark?.built, S.snow?.built].filter(Boolean).map((p) => p.catch(() => {})));
  try {
    const F = await import('../../ext/spboot/fastload-plan.js');
    if (F.planMatches?.(ctx, S.r.outW || S.r.width, S.r.outH || S.r.height)) S.plan = F.PLAN;
  } catch {}
  if (S.snow && !S.snow.bound) {
    S.snow.ok = false;
    fail('snow', S.snow.why || (S.snow.pool ? 'snow layout not hooked' : 'off: bold made no snow texture'));
  }
  if (S.snow && FIELD.log.some((l) => /spot (detail|end)|no shade/.test(l))) {
    S.snow.ok = false;
    fail('snow', FIELD.log.join(' | '));
  }
  S.ctx = ctx;
  S.shots = (ctx.film?.shots || []).filter((s) => s.cam && s.at);
  S.loadMs = Math.round(performance.now() - t0);
  const r = S.r;
  S.loading = true;
  S.done = () => {
    if (!S.loading) return;
    S.loading = false;
    S.loadGen = stats().totalGenerated;
    bypass();
  };
  const render0 = r.render,
    setup0 = r.setupFrame;
  let pend = null;
  r.render = function (cam, time, dt, extra) {
    pend = extra || {};
    try {
      return render0.call(this, cam, time, dt, extra);
    } finally {
      pend = null;
    }
  };
  r.setupFrame = function (...a) {
    const f = setup0.apply(this, a);
    if (pend) {
      const x = pend;
      pend = null;
      frame({
        cam: f.cam,
        time: f.time,
        dt: f.dt,
        skipPost: x.skipPost,
        outView: x.outView,
        stack: () => {
          const L = Error.stackTraceLimit;
          Error.stackTraceLimit = 30;
          const s = new Error().stack || '';
          Error.stackTraceLimit = L;
          return s;
        },
      });
    } else if (r.refSample) frame({ cam: f.cam, time: f.time, dt: f.dt, outView: 1 });
    return f;
  };
  return null;
}

function bypass() {
  const sig = (w) => [K.on * K[w], +K.debug || 0, +K.bias || 0].join();
  for (const [w, mod, part] of [
    ['snow', /^terrain$/, 'spcrust'],
    ['bark', /^hero(wood)?$/, 'spstill'],
  ]) {
    const m = S.r.modules.find((q) => mod.test(q.name));
    if (!S[w] || !m?.drawOpaque) continue;
    let P;
    try {
      P = groups(S.r, S.ctx.world)[part];
    } catch {}
    if (!P || !('on' in P)) continue;
    const was = sig(w),
      dr = m.drawOpaque;
    const c = part === 'spstill' && S.ctx.world.spstill?.dev?.cands?.find((q) => q.m === m);
    if (c)
      m.drawOpaque = function (...a) {
        if (sig(w) === was) return dr.apply(this, a);
        const o = c.dead;
        c.dead = true;
        try {
          return dr.apply(this, a);
        } finally {
          c.dead = o;
        }
      };
    else
      m.drawOpaque = function (...a) {
        if (sig(w) === was) return dr.apply(this, a);
        const o = P.on;
        P.on = 0;
        try {
          return dr.apply(this, a);
        } finally {
          P.on = o;
        }
      };
  }
}

function fillSlice(ms, first) {
  const f = S.last;
  if (S.off || !S.shots || S.loading || !f?.cam?.position) return -1;
  let left = 0,
    did = false,
    planned = false;
  for (const which of ['bark', 'snow'])
    try {
      const D = S[which];
      if (!D?.ok || !(K.on * K[which] > 0)) continue;
      const P = D.pool,
        c = f.cam,
        id = shotOf(f);
      let cur = S.cur[which] || {};
      if (id != null) {
        if (cur.id !== id || !cur.todo) continue;
        if (!cur.todo.length && !P.fading.size) continue;
        did = true;
        P.stream(cur.todo.splice(0, budget(P, ms, 16, 600)), cur.d.want, 1 / 30, 0.1);
        P.st.pending = cur.todo.length;
        P.flush();
        left += cur.todo.length + P.fading.size;
        continue;
      }
      const key = camKey(c);
      if (cur.key !== key || cur.film !== false || (first && !cur.whole)) {
        if (planned) {
          did = true;
          left++;
          continue;
        }
        planned = true;
        did = true;
        const d = demand(which, [viewOf(c, false)], 0.03, 0.95, 0, true, 0);
        P.setMerge(0);
        cur = S.cur[which] = {
          key,
          d,
          bias: d.bias,
          done: false,
          film: false,
          whole: true,
          cam: { position: [...c.position], target: [...c.target], fovY: c.fovY },
          kb: K.bias,
          age: 0,
          rush: 0,
          gap: 20,
          todo: [],
        };
        for (const v of d.want.values()) if (!P.map.has(v.key)) cur.todo.push(v);
        P.touch(d.want);
        P.st.bias = d.bias;
        P.st.pending = cur.todo.length;
        P.setHead(Math.max(0, K.on * K[which]), +K.debug || 0, cur.bias || 0);
        P.flush();
        left += cur.todo.length + 1;
        continue;
      }
      if (cur.done) continue;
      did = true;
      const now = cur.todo.splice(0, budget(P, ms, 16, 800));
      P.stream(now, cur.d.want, 1 / 30, 0.1);
      if (now.length && !P.st.generated) cur.todo.length = 0;
      P.st.pending = cur.todo.length;
      if (!cur.todo.length && !P.fading.size) {
        P.settle(cur.d.want);
        cur.done = true;
      }
      P.setHead(Math.max(0, K.on * K[which]), +K.debug || 0, cur.bias || 0);
      P.flush();
      left += cur.todo.length + P.fading.size;
    } catch (e) {
      fail(which + ' fill', e?.stack || e);
      S[which].ok = false;
    }
  return did ? left : -1;
}

function stats() {
  const b = S.bark?.pool.stats(),
    s = S.snow?.pool?.stats(),
    levels = [];
  for (const q of [b, s])
    q?.levels.forEach((v, i) => {
      levels[i] = (levels[i] || 0) + v;
    });
  const sum = (k) => +((b?.[k] || 0) + (s?.[k] || 0)).toFixed(1);
  return {
    poolMB: sum('poolMB'),
    usedMB: sum('usedMB'),
    pages: sum('pages'),
    capacity: sum('capacity'),
    levels: Array.from(levels, (v) => v || 0),
    generated: sum('generated'),
    totalGenerated: sum('totalGenerated'),
    pending: sum('pending'),
    bark: b && {
      ...b,
      on: S.bark.ok,
      items: S.items.length,
      cells: S.items.reduce((n, i) => n + i.cells.length, 0),
      cpuMs: +(S.bark.cpu || 0).toFixed(2),
      meshMs: S.meshMs,
    },
    snow: s && { ...s, on: S.snow.ok, cpuMs: +(S.snow.cpu || 0).toFixed(2) },
    waitMs: S.loadMs,
    loadGenerated: S.loadGen,
    demandMs: Math.round(S.demandMs || 0),
    gpuMB: sum('poolMB'),
    shotLoads: S.switches || 0,
    errors: S.errors.slice(),
  };
}
