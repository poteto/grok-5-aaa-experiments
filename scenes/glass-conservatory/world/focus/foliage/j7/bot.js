import { settleSpans as __hrSettle, subsetSpans as __hrSubset } from '../../../heir/plant/adopt.js';

import { encode, decode, classOf, response, canWrap, wrap } from '../skin/occl-shade.js';
import { BSDF_WGSL } from '../../../../engine/shade/bsdf-wgsl.js';
import { sharePrev, joinPrev } from './botwarm.js';
import { open, bytes, Geo, SLOT_ORDER, MODE, CH, transform, merge, surveyWind } from './botgrow.js';
export { open, bytes, Geo, MODE };

const NONE = () => new Uint32Array(3);

export function cut(p, drop) {
  const g = p.geometry,
    I = g.index,
    J = new Uint32Array(I.length);
  let n = 0;
  for (let t = 0; t < I.length; t += 3)
    if (!drop[I[t]]) {
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
  if (n === I.length) return p;
  return { ...p, geometry: { ...g, index: n ? J.slice(0, n) : NONE() }, bkWas: p.bkWas || p };
}

export function keepInst(p, keep) {
  const M = p.instances,
    A = [];
  for (let i = 0; i < M.length; i += 16) if (keep(i >> 4, M, i)) A.push(i);
  if (A.length * 16 === M.length) return p;
  const was = p.bkWas || p;
  if (!A.length) return { ...p, geometry: { ...p.geometry, index: NONE() }, bkWas: was };
  const o = new Float32Array(A.length * 16);
  A.forEach((i, k) => o.set(M.subarray(i, i + 16), k * 16));
  return { ...p, instances: o, bkWas: was };
}

export const botPart = (name, mat, geometry, more = {}) => ({
  name: 'bot-' + name,
  mat,
  geometry,
  doubleSided: true,
  gen: 'extra',
  settle: 'fixed',
  keep: true,
  lod: true,
  botTag: 1,
  ...more,
});

export function occGain(ctx) {
  const r = ctx?.engine?.occl?.resp?.get('leaf');
  return (p, v) => {
    const a = p.geometry.color[v * 4 + 3];
    if (!r || !r.wrap) return (a - 0.85) * 2;
    return p.occlCoded ? decode(a) : r.R.cls[classOf(p.geometry.extra, v)].log(a);
  };
}

export function codeAO(ctx) {
  const r = ctx?.engine?.occl?.resp?.get('leaf');
  if (!r || !r.wrap) return null;
  const N = 1024,
    T = r.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU(c.log(i / N)))));
  return (a, E, v) => T[classOf(E, v)][(Math.min(1, Math.max(0, a)) * N + 0.5) | 0];
}

function holdFit(S, fitSun) {
  if (!S?.casters || S.folHeld) return;
  S.folHeld = true;
  let cur = S.fit;
  Object.defineProperty(S, 'fit', {
    configurable: true,
    enumerable: true,
    get: () => cur,
    set(f) {
      cur = f;
      try {
        const L = S.casters();
        if (!L.some((o) => o.folFit)) return;
        const was = L.filter((o) => o.folFit !== 'new').map((o) =>
          o.folFit
            ? {
                geometry: o.folFit.geometry,
                instData: o.folFit.instances || o.instData,
                instCount: o.folFit.instances ? o.folFit.instances.length / 16 : o.instCount,
                localBounds: o.localBounds,
              }
            : o,
        );
        Object.assign(
          f,
          fitSun(S.r.env.sunDir, was, {
            texels: S.P.texels,
            align: 128,
            maxDim: Math.min(8192, S.d.limits.maxTextureDimension2D),
          }),
        );
      } catch (e) {
        console.warn('bot fit: ' + e);
      }
    },
  });
}

async function queue(engine) {
  let Q = engine.folSwap;
  if (!Q) {
    Q = engine.folSwap = { jobs: [], was: null };
    const perf = (await import('../../../perf/module.js')).default,
      { fitSun } = await import('../../../../engine/shadows/fit.js');
    Q.fitSun = fitSun;
    if (!perf.folWrapped) {
      perf.folWrapped = true;
      const finish = perf.finish;
      perf.finish = async function (parts, ctx) {
        const q = ctx?.engine?.folSwap;
        if (q?.jobs.length) {
          const t = performance.now();
          let out = parts;
          for (const j of q.jobs.splice(0)) {
            try {
              out = (await j(out, ctx)) || out;
            } catch (e) {
              console.warn('swap: ' + (e.stack || e));
            }
          }
          q.was = parts;
          parts = out;
          if (ctx.engine.fol7) ctx.engine.fol7.stats.swap = Math.round(performance.now() - t);
        }
        return finish.call(this, parts, ctx);
      };
    }
  }
  return Q;
}

async function finisher(engine) {
  const Q = await queue(engine);
  if (!Q.bot) {
    Q.bot = { carry: new Map(), own: new Set(), code: new Set(), graft: [], replaces: new Set(), cold: new Set() };
    const perf = (await import('../../../perf/module.js')).default;
    if (!perf.botWrapped) {
      perf.botWrapped = true;
      const finish = perf.finish;
      perf.finish = async function (parts, ctx) {
        const q = ctx?.engine?.folSwap;
        if (q?.bot) {
          const t = performance.now();
          if (q.jobs.length) {
            let out = parts;
            for (const j of q.jobs.splice(0)) {
              try {
                out = (await j(out, ctx)) || out;
              } catch (e) {
                console.warn('swap: ' + (e.stack || e));
              }
            }
            q.was = parts;
            parts = out;
            if (ctx.engine.fol7) ctx.engine.fol7.stats.swap = Math.round(performance.now() - t);
          }
          try {
            parts = carry(parts, ctx, q.bot);
          } catch (e) {
            console.warn('bot carry: ' + (e.stack || e));
          }
          const seen = new Set(parts);
          let out = (await finish.call(this, parts, ctx)) || parts;
          if (out.some((p) => !seen.has(p))) {
            try {
              const fresh = out.filter((p) => !seen.has(p)),
                done = carry(fresh, ctx, q.bot);
              if (done.length !== fresh.length || done.some((p, i) => p !== fresh[i])) {
                const was = new Set(fresh),
                  moved = done.filter((p) => !was.has(p));
                await (q.bot.refresh ||= (await import('../../../../engine/perf/refresh.js')).refresh)(
                  moved,
                  (p) => {
                    const m = p.material || ctx.engine.mats?.[p.mat];
                    return m
                      ? { ...p, material: m, giMode: m.giMode || (p.mat === 'leaf' ? 'foliage' : undefined) }
                      : null;
                  },
                  !!ctx.opts?.draft,
                );
                out = [...out.filter((p) => seen.has(p)), ...done];
              }
            } catch (e) {
              console.warn('bot carry: ' + (e.stack || e));
            }
          }
          return out;
        }
        return finish.call(this, parts, ctx);
      };
    }
  }
  return Q.bot;
}

function subset(g, I) {
  const n = g.position.length / 3,
    map = new Int32Array(n).fill(-1),
    J = new Uint32Array(I.length);
  let m = 0;
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (map[v] < 0) map[v] = m++;
    J[i] = map[v];
  }
  const o = { index: J };
  for (const k in CH) {
    const s = CH[k],
      A = g[k];
    if (!A) continue;
    const B = (o[k] = new Float32Array(m * s));
    for (let v = 0; v < n; v++) {
      const w = map[v];
      if (w >= 0) for (let c = 0; c < s; c++) B[w * s + c] = A[v * s + c];
    }
  }
  return __hrSubset(g, I, o);
}
function ensureResp(E) {
  let r = E.occl?.resp?.get('leaf');
  if (r && r.wrap) return r;
  r = { R: response(E.mats.leaf.wgsl, BSDF_WGSL), wrap: true };
  E.occl ||= { stats: {}, resp: new Map(), shade: { direct: 0.35, bounce: 1 } };
  E.occl.resp.set('leaf', r);
  return r;
}

function guard(p, o, E, C) {
  const g = o.geometry,
    m = o.material;
  if (
    p.mat !== 'leaf' ||
    p.material ||
    p.far ||
    p.rig ||
    !g?.extra ||
    !g.color ||
    !m?.wgsl ||
    m.wgsl.includes('var<private> folOccK') ||
    !canWrap(m)
  )
    return;
  const Ex = g.extra;
  let hit = false;
  for (let i = 0; i < Ex.length; i += 4)
    if (Ex[i] >= 19.9 && C.code.has(Math.floor(Ex[i] + 0.005))) {
      hit = true;
      break;
    }
  if (!hit) return;
  const r = ensureResp(E);
  if (!p.occlCoded) {
    const memo = (C.memo ||= new Map());
    let A = memo.get(g.color);
    if (!A) {
      const enc = (C.enc ||= codeAO({ engine: E }));
      A = g.color.slice();
      for (let v = 0; v < A.length / 4; v++) A[v * 4 + 3] = enc(A[v * 4 + 3], Ex, v);
      memo.set(g.color, A);
    }
    o.geometry = { ...g, color: A };
  }
  r.made ||= new Map();
  let w = r.made.get(m);
  if (!w) r.made.set(m, (w = wrap(m, r.R, E.occl.shade)));
  o.material = w;
}
const SURVEYED = new WeakSet();
function carry(parts, ctx, C) {
  const E = ctx.engine;
  let r = E.occl?.resp?.get('leaf');
  if (C.code.size && C.expect && !(r && r.wrap) && canWrap(E.mats?.leaf)) r = ensureResp(E);
  const coded = !!(r && r.wrap);
  let dec = null;
  const N = 1024;
  const decT = () =>
    (dec ||= Float32Array.from({ length: N + 1 }, (_, i) => r.R.cls[0].toC(r.R.cls[0].fromU(decode(i / N)))));
  const cache = new Map(),
    raw = [],
    out = [];
  const split = (p) => {
    const g = p.geometry,
      key = g.index;
    let hit = cache.get(key);
    if (hit && hit.g.extra === g.extra) return hit.res;
    const Ex = g.extra,
      I = g.index;
    let any = false,
      code = false;
    for (let i = 0; i < Ex.length; i += 4) {
      const x = Ex[i];
      if (x >= 19.9) {
        const m = Math.floor(x + 0.005);
        if (C.carry.has(m)) {
          any = true;
          break;
        }
        if (C.code.has(m)) code = true;
      }
    }
    let res = null;
    if (any) {
      const groups = new Map();
      let rest = 0;
      const R = new Uint32Array(I.length);
      for (let t = 0; t < I.length; t += 3) {
        const c = C.carry.get(Math.floor(Ex[I[t] * 4] + 0.005));
        if (!c) {
          R[rest++] = I[t];
          R[rest++] = I[t + 1];
          R[rest++] = I[t + 2];
          continue;
        }
        let L = groups.get(c);
        if (!L) groups.set(c, (L = []));
        L.push(I[t], I[t + 1], I[t + 2]);
      }
      res = { rest: rest ? { ...g, index: R.slice(0, rest) } : null, mine: [] };
      for (const [c, L] of groups) {
        const G = rest || groups.size > 1 ? subset(g, L) : { ...g, color: g.color.slice() };
        if (p.occlCoded && coded) {
          const T = decT(),
            A = G.color;
          for (let i = 3; i < A.length; i += 4) A[i] = T[(Math.min(1, Math.max(0, A[i])) * N + 0.5) | 0];
        }
        res.mine.push([c, G]);
      }
    } else if (code && coded && !p.occlCoded) res = { recode: true };
    cache.set(key, { g, res });
    return res;
  };
  let enc = null;
  for (const p of parts) {
    const g = p?.geometry;
    if (C.own.has(p?.mat) && !p.botTag && !p.botCarried && g?.wind && !SURVEYED.has(g.wind)) raw.push(p);
    if (p?.mat !== 'leaf' || p.material || p.far || p.rig || p.skin || !g?.extra || !g.index || !g.color || g.skin) {
      out.push(p);
      continue;
    }
    const s = split(p);
    if (!s) {
      out.push(p);
      continue;
    }
    if (s.recode) {
      enc ||= codeAO(ctx);
      const A = g.color.slice();
      for (let v = 0; v < A.length / 4; v++) A[v * 4 + 3] = enc(A[v * 4 + 3], g.extra, v);
      out.push({ ...p, geometry: { ...g, color: A }, occlCoded: 1 });
      continue;
    }
    if (s.rest) out.push({ ...p, geometry: s.rest, perf: undefined });
    for (const [c, G] of s.mine) {
      const q = {
        ...p,
        name: p.name + '-' + c.mat,
        mat: c.mat,
        geometry: G,
        doubleSided: true,
        lod: c.lod,
        perf: undefined,
        botCarried: 1,
      };
      delete q.occlCoded;
      if (p.botTag || p.bkWas) q.botTag = 1;
      out.push(q);
    }
  }
  if (raw.length)
    surveyWind(
      raw.map((p) => {
        p.geometry = { ...p.geometry, wind: p.geometry.wind.slice() };
        SURVEYED.add(p.geometry.wind);
        return p;
      }),
    );
  return out;
}

function __settle(list, ctx, name = 'kit') {
  const all = [].concat(list).flatMap((e) => transform(e.parts, e));
  surveyWind(all);
  const out = merge(all, name),
    enc = codeAO(ctx);
  return out.map((p) => {
    const q = botPart(p.name, p.mat, p.geometry, { doubleSided: p.mat !== 'bark' });
    if (enc && p.mat === 'leaf') {
      const A = p.geometry.color,
        Ex = p.geometry.extra;
      for (let v = 0; v < A.length / 4; v++) A[v * 4 + 3] = enc(A[v * 4 + 3], Ex, v);
      q.occlCoded = 1;
    }
    return q;
  });
}

async function knobRoom(slot, knobs, k) {
  const K = k.engine?.fol7?.knobs;
  if (!K) return;
  const b = K.base[slot];
  if (b != null && (b + 4) * 4 <= K.v.length) return;
  const { SLOTS } = await import('./slots.js'),
    taken = (K.botTaken ||= new Set());
  const host = ['bloom', 'cover', 'extra', 'lily', 'fine', 'atlas'].find(
    (n) => K.base[n] != null && !SLOTS[n]?.knobs && !taken.has(n),
  );
  if (!host) return;
  taken.add(host);
  K.base[slot] = K.base[host];
  for (let i = 0; i < 16; i++) K.v[K.base[slot] * 4 + i] = k.tune?.[`fk_${slot}_${i}`] ?? knobs[i] ?? 0;
  K.flush();
}

async function cpuFlowers(parts, E) {
  if (parts.some((p) => p.bkTag === 'flowers') || !E.fol7?.list?.some(([n]) => n === 'bloom')) return parts;
  try {
    const { generate } = await import('./bloom/index.js');
    return [...parts, ...(await generate()).map((p) => ({ ...p, bkTag: 'flowers', gen: 'extra', settle: 'fixed' }))];
  } catch (e) {
    console.warn('bot flowers: ' + e);
    return parts;
  }
}

const KITS = {};
export function specimen({
  slot,
  knobs = [],
  off,
  load,
  materials,
  swap,
  swapFile,
  skins = [],
  layer,
  textures,
  after,
  modes,
  graft,
  replaces,
  ...more
}) {
  const jobs = new WeakMap(),
    done = new WeakMap();
  const get = (E, tune) => {
    let j = jobs.get(E);
    if (!j) {
      j = Promise.resolve(load ? load(tune || {}) : null);
      j.catch(() => {});
      jobs.set(E, j);
    }
    return j;
  };
  const swapOf = async (tune) => {
    if (tune?.botswap === 0) return null;
    if (swap) return swap;
    if (!swapFile) return null;
    return (await swapFile()).default || null;
  };
  const lateOf = async (tune) => {
    if (tune?.botswap === 0 || tune?.botlate === 0 || !swapFile) return null;
    return (await swapFile()).late || null;
  };
  const run = async (parts, ctx, tune) => {
    const t = performance.now();
    try {
      const f = await swapOf(tune);
      if (!f) return parts;
      const d = await get(ctx.engine, tune);
      const out = (await f(parts, ctx, d)) || parts;
      if (ctx.engine.fol7) ctx.engine.fol7.stats[slot + '.swap'] = Math.round(performance.now() - t);
      return out;
    } catch (e) {
      console.warn('bot ' + slot + ': ' + (e.stack || e));
      if (!ctx.engine.device) throw e;
      return parts;
    }
  };
  const SK = skins.map((k, i) => ({
    ...k,
    name: k.name || `bot_${slot}${i || ''}`,
    modes: [].concat(k.modes ?? [MODE[slot] + i]),
    own: !!(k.own || k.alphaWgsl),
  }));
  const texName = (k, i) => `${k.name.replace(/\W/g, '')}${i}`;
  const skinTex = SK.filter((k) => !k.own).flatMap((k) =>
    [k.tex0, k.tex1]
      .map((t, i) => t && { name: texName(k, i), rgb: t.file || t, a: t.alpha || undefined, srgb: t.srgb ?? i === 0 })
      .filter(Boolean),
  );
  const laid = new WeakSet();
  const layers = async (k) => {
    if (laid.has(k.engine)) return [];
    laid.add(k.engine);
    await loadHoist();
    await knobRoom(slot, knobs, k);
    const L = layer ? [].concat((await layer(k)) || []) : [];
    for (const s of SK) if (!s.own) L.push(skinLayer(slot, s, k, texName));
    return L;
  };
  const setup = (M, k) => {
    let j = done.get(k.engine);
    if (j) return j;
    j = (async () => {
      get(k.engine, k.tune);
      await knobRoom(slot, knobs, k);
      await queue(k.engine);
      const C = await finisher(k.engine);
      const before = new Set(Object.keys(M));
      if (materials) await materials(M, k, jobs.get(k.engine));
      for (const n of Object.keys(M)) if (!before.has(n)) C.own.add(n);
      if (modes) {
        for (const m of modes) C.code.add(m);
        C.expect = expectCoded(k.engine);
      }
      if (graft) C.graft.push(graft);
      const mine = [...Object.keys(M).filter((n) => !before.has(n)), ...SK.filter((s) => s.own).map((s) => s.name)];
      if (replaces || mine.length) {
        const live =
          hasSwap &&
          k.tune?.botswap !== 0 &&
          !!((await swapOf(k.tune).catch(() => null)) || (await lateOf(k.tune).catch(() => null)));
        if (live) for (const n of [].concat(replaces || [])) C.replaces.add(n);
        else for (const n of mine) C.cold.add(n);
      }
      if (k.engine.device) await loadHoist();
      for (const s of SK) {
        if (s.own) {
          const { modes, own, lod, prio, ...o } = s;
          M[s.name] = await botMaterial(k, slot, o);
          for (const m of modes) C.carry.set(m, { mat: s.name, lod: lod ?? !s.alphaWgsl });
        } else {
          for (const m of s.modes) C.code.add(m);
          C.expect = expectCoded(k.engine);
        }
      }
    })();
    done.set(k.engine, j);
    return j;
  };
  const hasSwap = !!(swap || swapFile);
  const H = {
    off,
    knobs,
    ...more,
    materials: (M, k) => setup(M, k),
    async early(parts, ctx) {
      const E = ctx.engine;
      if (hasSwap && E?.folSwap && E.fol7.k.tune?.botswap !== 0) {
        const job = (ps, c) => run(ps, { ...c, fol: E.fol7.k }, E.fol7.k.tune);
        if (after) (E.folSwap.botAfter ||= []).push(job);
        else E.folSwap.jobs.push(job);
        if (swapFile && E.fol7.k.tune?.botlate !== 0) {
          const T = E.fol7.k.tune,
            got = lateOf(T);
          got.catch(() => {});
          E.folSwap.jobs.push(async (ps) => {
            let L = null;
            try {
              L = await got;
            } catch (e) {
              console.warn('bot ' + slot + ': ' + e);
              if (E.options?.tune?.hstrict && Array.isArray(E.heir))
                E.heir = E.heir.concat([
                  [
                    'botlate',
                    {
                      last: () => {
                        throw e;
                      },
                    },
                  ],
                ]);
            }
            if (L) {
              const { carrier } = await import('./botlate.js');
              await carrier(E, slot, async (q, c, H) => L(q, c, await get(E, T), H))(ps);
            }
            return ps;
          });
        }
      }
      return parts;
    },
    async late(parts, ctx) {
      const E = ctx.engine;
      if (!hasSwap || !E) return parts;
      if (E.device) {
        const A = E.folSwap?.botAfter;
        if (after && A?.length) E.folSwap.jobs.push(...A.splice(0));
        return parts;
      }
      if (after && (await swapOf(E.fol7?.k?.tune))) parts = await cpuFlowers(parts, E);
      return run(parts, ctx, E.fol7?.k?.tune);
    },
    object(p, o, E) {
      const Q = E?.folSwap;
      if (Q?.was && E.parts) {
        E.parts = Q.was;
        Q.was = null;
        holdFit(E.renderer?.shadows, Q.fitSun);
      }
      if (p.botTag) o.folFit = 'new';
      else if (p.bkWas) o.folFit = p.bkWas;
      if (Q?.bot?.expect && o) {
        try {
          guard(p, o, E, Q.bot);
        } catch (e) {
          console.warn('bot guard: ' + e);
        }
      }
      prime(E, p, o);
      return more.object ? more.object(p, o, E) : o;
    },
  };
  if (layer || SK.some((s) => !s.own)) H.layer = layers;
  if (textures || skinTex.length)
    H.textures = (tune) => [...(typeof textures === 'function' ? textures(tune) : textures || []), ...skinTex];
  KITS[slot] = H;
  return H;
}

export async function installKit(slot, engine, ctx = {}) {
  if (!KITS[slot]) await import(`./${slot}/index.js`);
  const H = KITS[slot],
    M = ctx.mats || ctx.M || engine.mats;
  if (!H || !M) return;
  let S = engine.fol7;
  if (S?.k && S.list.some(([n]) => n === slot)) {
    await H.materials(M, S.k);
    return;
  }
  if (S?.botDone?.has(slot)) return;
  const K7 = await import('./kit.js'),
    { SLOTS } = await import('./slots.js'),
    r = engine.renderer || ctx.renderer || ctx.r,
    tune = engine.options?.tune || {};
  S ||= engine.fol7 = { list: [], layers: [], made: new Map(), stats: {} };
  (S.botDone ||= new Set()).add(slot);
  if (!S.k) {
    const K = (S.knobs = K7.makeKnobs(engine.device, r));
    Object.keys(SLOTS).forEach((n, j) => {
      K.base[n] = j * 4;
      for (let i = 0; i < 16; i++) K.v[j * 16 + i] = tune[`fk_${n}_${i}`] ?? SLOTS[n].knobs?.[i] ?? 0;
    });
    K.flush();
    S.tex = {};
    S.k = { engine, device: engine.device, r, tune, tex: S.tex };
  }
  const specs = S.list
    .concat([[slot, H]])
    .flatMap(([n, s]) =>
      (typeof s.textures === 'function' ? s.textures(tune) : s.textures || []).map((t) => ({ ...t, slot: n })),
    );
  if (specs.some((t) => t.slot === slot)) {
    const T = await K7.loadTextures(engine.device, r, specs);
    Object.assign(S.tex, T);
  }
  S.list.push([slot, { ...H, early: undefined, late: undefined }]);
  await H.materials(M, S.k);
  if (H.layer) {
    for (const l of [].concat((await H.layer(S.k)) || []))
      S.layers.push({
        ...l,
        slot,
        kbase: S.knobs.base[slot],
        claim: K7.bind(l.claim, slot, S.knobs, S.tex),
        surface: K7.bind(l.surface, slot, S.knobs, S.tex),
        shade: l.shade && K7.bind(l.shade, slot, S.knobs, S.tex),
      });
    S.layers.sort((a, b) => (b.prio || 0) - (a.prio || 0));
    S.made.clear();
  }
}

const mips = new WeakMap();
async function bitmap(path) {
  return createImageBitmap(new Blob([await bytes(path)]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

export async function texture(device, path, { srgb = false, alpha = null } = {}) {
  const { mipGenerator, fullscreenPipeline } = await import('../../../../engine/gpu.js');
  const [b, a] = await Promise.all([bitmap(path), alpha ? bitmap(alpha) : null]),
    w = b.width,
    h = b.height;
  const format = srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
    U = GPUTextureUsage,
    use = U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT;
  const t = device.createTexture({
    size: [w, h, 1],
    format,
    mipLevelCount: Math.floor(Math.log2(Math.max(w, h))) + 1,
    usage: use,
  });
  if (!a) device.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [w, h]);
  else {
    const up = (bm, f) => {
      const x = device.createTexture({ size: [bm.width, bm.height, 1], format: f, usage: use });
      device.queue.copyExternalImageToTexture({ source: bm }, { texture: x }, [bm.width, bm.height]);
      return x;
    };
    const tc = up(b, format),
      ta = up(a, 'rgba8unorm');
    const pipe = fullscreenPipeline(
      device,
      `@group(0) @binding(0) var tc: texture_2d<f32>; @group(0) @binding(1) var ta: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); return vec4f(textureLoad(tc, p, 0).rgb, textureLoad(ta, p, 0).r);
}`,
      format,
      { label: 'botPack' },
    );
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: tc.createView() },
        { binding: 1, resource: ta.createView() },
      ],
    });
    const e = device.createCommandEncoder(),
      p = e.beginRenderPass({
        colorAttachments: [
          { view: t.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' },
        ],
      });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
    device.queue.submit([e.finish()]);
    device.queue.onSubmittedWorkDone().then(() => {
      tc.destroy();
      ta.destroy();
    });
  }
  let g = mips.get(device);
  if (!g) mips.set(device, (g = mipGenerator(device)));
  g(t, format, 1);
  return t;
}

export const BOT_LIB = /* wgsl */ `
struct BotF { T: vec3f, B: vec3f, dx: vec2f, dy: vec2f, fp: f32 };

fn botFrame(si: SurfaceIn) -> BotF {
  var f: BotF; let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); let u1 = dpdx(si.uv); let u2 = dpdy(si.uv); let n = si.n;
  f.dx = u1; f.dy = u2; f.fp = max(length(d1), length(d2));
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let t = (a2 * u1.x + a1 * u2.x) * sg; let b = (a2 * u1.y + a1 * u2.y) * sg;
  f.T = t * inverseSqrt(max(dot(t, t), 1e-30)); f.B = b * inverseSqrt(max(dot(b, b), 1e-30));
  return f;
}

fn botBump(f: BotF, n: vec3f, g: vec2f) -> vec3f {
  let v = f.T * g.x + f.B * g.y; return norm_safe(n - (v - n * dot(v, n)));
}
// Fill the fields the engine's leaf BSDF reads (engine/shade/bsdf-wgsl.js).
fn botLeaf(s0: Surface, sigma2: f32, cuticle: f32, sky: f32, beam: f32, occ: f32) -> Surface {
  var s = s0; let green = saturate((s.albedo.g / max(s.albedo.r, 1e-3) - 1.0) * 4.0);
  s.roughness = sqrt(sqrt(max(sigma2, 0.01))); s.specular = 0.46; s.transFwd = 0.22;
  s.transmission = clamp(s.transmission, vec3f(1e-4), vec3f(0.6));
  s.model = vec4f(sky, beam, green * 0.9, 10.0); s.aux = vec4f(cuticle, occ, green, 1.0);
  return s;
}
`;

export const botShade = (direct = 0.3, amb = 1) => /* wgsl */ `
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  let lit = shade(si, s); let ind = gInd; gInd = ind * ${amb.toFixed(3)};
  return max(lit - ind, vec3f(0.0)) * mix(1.0, si.col.a, ${direct.toFixed(3)}) + gInd;
}`;

export async function botMaterial(
  k,
  slot,
  { name, wgsl, tex0, tex1, params = [], alphaWgsl = null, alphaTest = 0.5, shade = null, ...rest },
) {
  const d = k.device || k.engine.device,
    base = k.engine?.fol7?.knobs?.base?.[slot] ?? SLOT_ORDER.indexOf(slot) * 4;
  const K = `fn botK(i: i32) -> vec4f { return folU[${base} + i]; }\n`;
  const ld = (t, srgb) =>
    !t
      ? k.engine.mats?.leaf?.tex0
      : typeof t === 'string'
        ? texture(d, `${slot}/${t}`, { srgb })
        : t.file
          ? texture(d, `${slot}/${t.file}`, { srgb: t.srgb ?? srgb, alpha: t.alpha ? `${slot}/${t.alpha}` : null })
          : t;
  const [a, b] = await Promise.all([ld(tex0, true), ld(tex1, false)]);
  const P = new Array(16).fill(0);
  params.forEach((v, i) => (P[i] = v));
  const A = `fn botP(i: i32) -> vec4f { return M.p[i]; }
fn botTex0(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(matTex0, anisoSamp, uv, dx, dy); }
fn botTex1(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(matTex1, anisoSamp, uv, dx, dy); }
`;
  const m = {
    kind: 'custom',
    name: name || 'bot_' + slot,
    wgsl: K + A + BOT_LIB + wgsl,
    shadeWgsl: shade || botShade(),
    tex0: a,
    tex1: b,
    params: P,
    doubleSided: true,
    noMerge: true,
    translucentShadow: true,
    giMode: 'foliage',
    ...rest,
  };
  if (alphaWgsl) {
    m.alphaWgsl = alphaWgsl.replace(/\bbotK\(/g, 'botKA(');
    m.alphaWgsl = K.replace('botK', 'botKA') + m.alphaWgsl;
    m.alphaTest = alphaTest;
  }
  return m;
}

const expectCoded = (E) => {
  const o = E?.genOpts?.occl,
    w = E?.genOpts?.occlWrap;
  return (o == null || +o > 0) && (w == null || +w > 0) && (!E?.mats?.leaf || canWrap(E.mats.leaf));
};

function skinLayer(slot, s, k, texName) {
  const id = 'B' + s.name.replace(/\W/g, ''),
    pre = `fol${id}_`;
  const P = new Array(16).fill(0);
  (s.params || []).forEach((v, i) => (P[i] = v));
  const v4 = (i) =>
    `vec4f(${P.slice(i * 4, i * 4 + 4)
      .map((v) => (+v).toExponential(6))
      .join(', ')})`;
  const tx = (i) => (s['tex' + i] ? `folTexAt(uv, FOLTEX_${texName(s, i)}, dx, dy)` : 'vec4f(0.5, 0.5, 0.5, 1.0)');
  const coded = expectCoded(k.engine);
  let ao = 'fn botAO(c: f32) -> f32 { return c; }\n';
  if (coded) {
    const src =
      k.engine?.mats?.leaf?.wgsl ||
      's.ao = si.col.a * 0.93 (si.col.a - 0.88) * 1.2000, -0.6, 0.3000) s.aux = vec4f(even, occl';
    const R = response(src, BSDF_WGSL),
      C = R.cls[0],
      n = 24,
      u0 = C.toU(C.log(0)),
      u1 = C.toU(C.log(1));
    const T = Array.from({ length: n + 1 }, (_, i) => C.toC(C.fromU(u0 + ((u1 - u0) * i) / n)).toFixed(4));
    ao = `var<private> botAOT: array<f32, ${n + 1}> = array<f32, ${n + 1}>(${T.join(', ')});
fn botAO(c: f32) -> f32 { let u = folOccG / max(folKD().z, 1e-3) + ${R.slope.toFixed(5)} * (c - 0.85); let x = clamp((u - (${u0.toFixed(5)})) / ${(u1 - u0).toFixed(5)}, 0.0, 1.0) * ${n}.0; let i = min(i32(x), ${n - 1}); return mix(botAOT[i], botAOT[i + 1], x - f32(i)); }\n`;
  }
  const head =
    `fn botK(i: i32) -> vec4f { return folKnob(i); }
fn botP(i: i32) -> vec4f { var a = array<vec4f, 4>(${[0, 1, 2, 3].map(v4).join(', ')}); return a[i]; }
fn botTex0(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ${tx(0)}; }
fn botTex1(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ${tx(1)}; }
var<private> botAOv: f32;
` +
    ao +
    BOT_LIB;
  const clean = (t) => t.replace(/\/\/[^\n]*/g, '');
  let surf = clean(head + s.wgsl)
    .replace(/\bM\.p\[/g, 'botP([')
    .replace(/botP\(\[([^\]]+)\]/g, 'botP($1)');
  let sh = clean(s.shade || botShade()).replace(/\bM\.p\[([^\]]+)\]/g, 'botP($1)');
  const names = new Set();
  for (const t of [surf, sh]) {
    let d = 0,
      top = '';
    for (const ch of t) {
      if (ch === '{') d++;
      top += d ? ' ' : ch;
      if (ch === '}') d--;
    }
    for (const m of top.matchAll(
      /(?:^|[;}\s])(?:fn|struct|const|alias|override)\s+([A-Za-z_]\w*)|var\s*<\s*private\s*>\s*([A-Za-z_]\w*)/g,
    ))
      names.add(m[1] || m[2]);
  }
  const re = new RegExp(`(?<![.\\w])(${[...names].join('|')})\\b`, 'g'),
    rn = (t) => t.replace(re, pre + '$1');
  surf =
    rn(surf) +
    `\nfn fol${id}Surface(si: SurfaceIn) -> Surface { var q = si; q.col.a = ${pre}botAO(si.col.a); ${pre}botAOv = q.col.a; return ${pre}materialSurface(q); }\n`;
  sh =
    rn(sh) +
    `\nfn fol${id}Shade(si: SurfaceIn, s: Surface) -> vec3f { var q = si; q.col.a = ${pre}botAOv; return ${pre}xShade(q, s); }\n`;
  return {
    id,
    claim: s.modes.map((m) => `mode == ${m}`).join(' || '),
    prio: s.prio ?? 10,
    surface: surf,
    shade: s.shade === false ? undefined : sh,
    occ: false,
  };
}

const LIT =
  /\b(shade|folPrevRaw|lightSun|lightAmbient|bsdfDirect|bsdfAmbient|bsdfDirectLeaf|bsdfAmbientLeaf|bsdfDirectBase|bsdfAmbientBase|sunShadow|probeFetch|cacheTrace)\s*\(/g;
function fnBody(src, name) {
  const m = new RegExp(`fn\\s+${name}\\s*\\(([^)]*)\\)\\s*->\\s*\\w+\\s*\\{`).exec(src);
  if (!m) return null;
  let d = 1,
    i = m.index + m[0].length;
  const o = i;
  for (; i < src.length && d; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') d--;
  }
  return d
    ? null
    : {
        args: m[1]
          .split(',')
          .map((a) => a.split(':')[0].trim())
          .filter(Boolean),
        body: src.slice(o, i - 1),
        start: m.index,
        end: i,
      };
}
const written = (body, v) =>
  new RegExp(
    `(?<![.\\w]|(?:var|let)\\s+)${v}(\\s*\\.\\s*\\w+)*\\s*(\\[[^\\]]*\\])?\\s*([-+*/%&|^]|<<|>>)?=(?!=)|&\\s*${v}\\b|(?<![.\\w])${v}\\s*(\\+\\+|--)`,
  ).test(body);

function litKind(code, entry, outer) {
  const f = fnBody(code, entry);
  if (!f) return null;
  const rest = code.slice(0, f.start) + code.slice(f.end);
  if (rest.match(LIT) || /\bbsdfPrep\s*\(/.test(rest)) return null;
  const B = f.body,
    [A, S] = f.args;
  const alias = (v) => {
    const set = new Set([v]);
    for (const m of B.matchAll(new RegExp(`(?:var|let)\\s+(\\w+)\\s*(?::\\s*\\w+\\s*)?=\\s*${v}\\s*;`, 'g')))
      if (!written(B, m[1])) set.add(m[1]);
    return set;
  };
  const As = alias(A),
    Ss = alias(S);
  const calls = [...B.matchAll(LIT)].map((m) => m[1]);
  const n = (k) => calls.filter((c) => c === k).length;
  const arg = (k) => {
    const m = new RegExp(`\\b${k}\\s*\\(([^()]*)\\)`).exec(B);
    return m && m[1].split(',').map((x) => x.trim());
  };
  const bound = (k) => {
    const m = new RegExp(`(?:var|let)\\s+(\\w+)\\s*(?::\\s*\\w+\\s*)?=\\s*${k}\\s*\\(`).exec(B);
    return m && !written(B, m[1]) ? m[1] : null;
  };
  if (calls.length === 1 && (calls[0] === 'shade' || calls[0] === 'folPrevRaw')) {
    const a = arg(calls[0]);
    return a && As.has(a[0]) && Ss.has(a[1]) ? 'full' : null;
  }
  if (calls.length === 4 && ['lightSun', 'lightAmbient', 'bsdfDirect', 'bsdfAmbient'].every((k) => n(k) === 1)) {
    const b = bound('bsdfPrep'),
      sl = bound('lightSun'),
      li = bound('lightAmbient'),
      p = arg('bsdfPrep');
    if (!b || !sl || !li || !p || !As.has(p[0]) || !Ss.has(p[1])) return null;
    const ok = (k, more) => {
      const a = arg(k);
      return a && a[0] === b && As.has(a[1]) && Ss.has(a[2]) && more.every((x, i) => a[3 + i] === x);
    };
    if (
      ok('lightSun', []) &&
      ok('lightAmbient', []) &&
      ok('bsdfDirect', ['F.sunDir.xyz', sl + '.col']) &&
      ok('bsdfAmbient', [li])
    )
      return 'raw';
  }
  return null;
}
let CORE;
function litCore() {
  if (CORE !== undefined) return CORE;
  CORE = null;
  const f = LIGHT && fnBody(LIGHT, 'shade');
  if (!f) return null;
  let b = f.body;
  const need = [
    'if (s0.aoBack >= 0.0) { return shadeFar(si, s0); }',
    'if (W > 0.0 && s.specular >= 0.0) {',
    'if (sl.shadow > 0.0) { col = bsdfDirect(b, si, s, F.sunDir.xyz, sl.col); }',
    'var am = bsdfAmbient(b, si, s, amb);',
  ];
  if (!need.every((x) => b.includes(x))) return null;
  b = b
    .replace(need[0], 'if (!botHraw && s0.aoBack >= 0.0) { return shadeFar(si, s0); }')
    .replace(need[1], 'if (!botHraw && W > 0.0 && s.specular >= 0.0) {')
    .replace(
      need[2],
      'if (sl.shadow > 0.0) { col = bsdfDirect(b, si, s, F.sunDir.xyz, sl.col); } botHsl = sl; botHcol = col;',
    )
    .replace(need[3], 'var am = bsdfAmbient(b, si, s, amb); botHli = amb; botHam = am;');
  return (CORE = `var<private> botHraw: bool; var<private> botHsl: SunIn; var<private> botHcol: vec3f; var<private> botHli: Ambient;
var<private> botHam: AmbOut; var<private> botHlit: vec3f;
fn botHcore(si: SurfaceIn, s0: Surface) -> vec3f {${b}}
fn botHshade(si: SurfaceIn, s: Surface) -> vec3f { return botHlit; }
fn botHsun(b: Bsdf, si: SurfaceIn, s: Surface) -> SunIn { return botHsl; }
fn botHdir(b: Bsdf, si: SurfaceIn, s: Surface, L: vec3f, c: vec3f) -> vec3f { return botHcol; }
fn botHamb(b: Bsdf, si: SurfaceIn, s: Surface) -> Ambient { return botHli; }
fn botHout(b: Bsdf, si: SurfaceIn, s: Surface, li: Ambient) -> AmbOut { return botHam; }
`);
}
let LIGHT = null,
  K7M = null;
async function loadHoist() {
  if (K7M) return;
  try {
    LIGHT = (await import('../../../../engine/light/shade-wgsl.js')).LIGHT_SHADE_WGSL;
    K7M = await import('./kit.js');
  } catch (e) {
    console.warn('bot hoist: ' + e);
  }
}
export function hoist(m, layers, share = true) {
  let out = null;
  if (share)
    try {
      const P = sharePrev(m, layers);
      if (P) out = joinPrev(K7M.layer(m, P.layers), layers, P.S);
    } catch (e) {
      console.warn('bot share: ' + e);
    }
  out ||= K7M.layer(m, layers);
  if (out === m || !out.shadeWgsl || layers.filter((l) => l.shade).length < 1) return out;
  const core = litCore();
  if (!core) return out;
  const prev = m.shadeWgsl
    ? m.shadeWgsl.replace(/\bxShade\b/g, 'folPrevShade')
    : 'fn folPrevShade(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }';
  if (!out.shadeWgsl.startsWith(prev) || litKind(prev, 'folPrevShade') !== 'full') return out;
  const coded = m.wgsl.includes('var<private> folOccK');
  const to = (t) =>
    t
      .replace(/\bshade\s*\(/g, 'botHshade(')
      .replace(/\blightSun\s*\(/g, 'botHsun(')
      .replace(/\bbsdfDirect\s*\(/g, 'botHdir(')
      .replace(/\blightAmbient\s*\(/g, 'botHamb(')
      .replace(/\bbsdfAmbient\s*\(/g, 'botHout(');
  let tail = out.shadeWgsl.slice(prev.length);
  const k = tail.lastIndexOf('fn xShade(');
  if (k < 0) return out;
  const head = tail.slice(0, k),
    raw = [],
    keep = [];
  let code = to(head.slice(0, head.indexOf('\n', head.indexOf('fn folPrevRaw(')))),
    body = '';
  for (const [i, l] of layers.entries()) {
    if (!l.shade) continue;
    let t = l.shade.replace(/\bfolPrevShade\(/g, 'folPrevRaw(');
    const w = fnBody(t, `fol${l.id}Shade`),
      inner = w && /return (\w+)\(q, s\);/.exec(w.body);
    const kind = litKind(t, inner ? inner[1] : `fol${l.id}Shade`);
    if (kind) {
      t = to(t);
      if (kind === 'raw') raw.push(i + 1);
    } else keep.push(i + 1);
    body += t + '\n';
  }
  const disp = tail.slice(k).replace('fn xShade(', 'fn botHpick(');
  const is = (L) => L.map((i) => `folWho == ${i}`).join(' || ');
  return {
    ...out,
    shadeWgsl: `${core}${to(prev)}${code}\n${body}${disp}
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  ${raw.length ? `botHraw = ${is(raw)};` : 'botHraw = false;'}
  ${keep.length ? `if (!(${is(keep)})) { botHlit = botHcore(si, s); }` : 'botHlit = botHcore(si, s);'}
  return botHpick(si, s);
}
`,
  };
}

export const ownOnly = (layers) =>
  layers.every((l) => {
    const c = String(l.claim || '').replace(/[()\s]/g, '');
    if (!/^mode(==|>=|>|<=|<)\d+((\|\||&&)mode(==|>=|>|<=|<)\d+)*$/.test(c)) return false;
    return c
      .split('||')
      .every((t) => [...t.matchAll(/mode(==|>=|>)(\d+)/g)].some((x) => +x[2] + (x[1] === '>' ? 1 : 0) >= 20));
  });
const plainSeen = new WeakMap();
function spare(E, p, o) {
  const S = E.fol7,
    m = o.material,
    g = o.geometry;
  if (
    m.wgsl.includes('var<private> folOccK') ||
    !E.occl?.resp?.get('leaf')?.wrap ||
    S.k?.tune?.botspare === 0 ||
    E.hrFol?.on?.length
  )
    return false;
  if (
    (S.botOwn?.L === S.layers && S.botOwn.n === S.layers.length
      ? S.botOwn
      : (S.botOwn = { L: S.layers, n: S.layers.length, v: ownOnly(S.layers) })
    ).v === false
  )
    return false;
  const X = g?.extra;
  if (!X) return true;
  let hit = plainSeen.get(X);
  if (hit === undefined) {
    hit = false;
    for (let i = 0; i < X.length; i += 4)
      if (X[i] >= 19.5) {
        hit = true;
        break;
      }
    plainSeen.set(X, hit);
  }
  return !hit;
}
function prime(E, p, o) {
  const S = E?.fol7;
  if (
    !K7M ||
    !S?.layers?.length ||
    !o ||
    p.mat !== 'leaf' ||
    p.material ||
    p.far ||
    !o.material?.wgsl ||
    S.k?.tune?.bothoist === 0
  )
    return;
  if (spare(E, p, o)) {
    S.made.set(o.material, o.material);
    return;
  }
  if (S.made.get(o.material) === o.material && S.botOwn?.v && !o.material.wgsl.includes('var<private> folOccK'))
    S.made.delete(o.material);
  if (S.made.has(o.material)) return;
  let m;
  try {
    m = compose(E, o.material);
  } catch (e) {
    console.warn('bot hoist: ' + e);
    return;
  }
  S.made.set(o.material, m);
}
function compose(E, m) {
  let out = hoist(
    m,
    E.fol7.layers,
    E.fol7.k?.tune?.botshare !== 0 &&
      !(E.hrFol?.on?.length && E.fol7.layers.length < 2 && E.fol7.k?.tune?.botshare !== 1),
  );
  for (const g of E.folSwap?.bot?.graft || []) {
    try {
      const w = g(out.wgsl);
      if (w && w !== out.wgsl) out = { ...out, wgsl: w };
    } catch (e) {
      console.warn('bot graft: ' + e);
    }
  }
  return out;
}

export function settle(...a) {
  return __hrSettle(__settle, ...a);
}
