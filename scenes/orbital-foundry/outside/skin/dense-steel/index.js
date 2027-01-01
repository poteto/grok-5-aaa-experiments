import { plan, levelsOf, SWITCH, featureLayout } from './scene.js';
import { code, T_WELD, T_EDGE } from './shade.js';
import { lean } from './lean.js';
import { facetSampler, lift } from './cut.js';
import { hullOf } from './layout.js';
import { collect, EDGE_FAR } from './features.js';
import { Mesh, D2R } from './kit.js';
export { plan, levelsOf };
export * as weld from './weld.js';
export const defaults = { budget: 40000, edgeBudget: 160000, bias: 1 };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function settings(env = {}) {
  const G = globalThis.__cfg || {},
    c = { ...defaults, ...(isObj(env.cfg) ? env.cfg : {}) };
  const L = isObj(env.lod) ? env.lod : {};
  for (const k of ['strength', 'error', 'force', 'cover', 'cull']) if (L[k] !== undefined) c[k] = L[k];
  for (const s of [G.denseSteel, G['dense-steel']]) if (isObj(s)) Object.assign(c, s);
  c.strength = env.strength ?? c.strength ?? 1;
  return c;
}

const isHull = (p) => p.shipSkin === 'hullSteel' || /hullSteel/.test(p.name || '');
/*                                                                                                                   */
function steelPart(d, hull, tag, name) {
  const p = hull ? { ...hull } : d.ownPart('steel', {});
  for (const k of ['id', 'start', 'count', 'bounds', 'dense', 'group']) delete p[k];
  return {
    ...p,
    name,
    user: d.user(d.K.steel, tag, hull?.user?.[1] ?? 0),
    extra: hull?.extra || [0, 0, 0, 0],
    shipSkin: 'hullSteel',
    shipSkinOf: 'hull',
    skin: 'steel',
    mirror: 'hull',
  };
}
const sliver = (c, error = 0) => ({
  v: Float32Array.from(
    [0, 1, 2].flatMap((k) => [c[0] + (k === 1 ? 1e-4 : 0), c[1] + (k === 2 ? 1e-4 : 0), c[2], 0, 1, 0, 0, 0, 100, 1]),
  ),
  i: Uint32Array.from([0, 1, 2]),
  error,
});
/*                                                        */
export function pick(errors, px, tau = 1) {
  let l = 0;
  for (let i = 1; i < errors.length; i++) if (errors[i] / px <= tau) l = i;
  return l;
}
/*                                                                                     */
const leanFor = (env, cfg, list) => cfg.lean ?? (!!env.mods?.steel?.finish?.grey && list?.version >= 2);
const CACHE = new Map();
const cached = (k, f) => CACHE.get(k) || CACHE.set(k, f()).get(k);

export function dense(d) {
  const t0 = performance.now(),
    cfg = settings(d),
    shot = d.shot || 'shot';
  const stat = { live: !!d.live, chunks: 0, feats: [], weldTris: 0, featTris: 0, ms: 0 };
  (globalThis.__denseSteel ||= {})[shot] = stat;
  if (d.lod?.views && [].concat(d.lod.views).every((v) => v.shot != null && v.shot !== shot)) return;
  const open = cfg.cover === 'all' || typeof cfg.force === 'number' || !d.views?.length || cfg.cull === false;
  const tau = (cfg.error || 1) * cfg.bias,
    SW = cfg.switch || SWITCH;
  const box = open ? { x0: 0, x1: 21, th0: 0, th1: 360 } : d.seenBox((Math.max(SW[2], EDGE_FAR) / cfg.bias) * 1.15);
  if (!box) {
    stat.ms = Math.round(performance.now() - t0);
    return;
  }
  const pr = d.profile,
    lee = (pr.centre ?? 180) - 180,
    wrap = (t) => ((((t - lee) % 360) + 540) % 360) - 180;
  let th0 = -180,
    th1 = 180;
  if (box.th1 - box.th0 < 200) {
    const a = wrap(box.th0),
      b = a + (box.th1 - box.th0);
    if (b < 180) {
      th0 = a - 5;
      th1 = b + 5;
    }
  }
  const site = { x0: box.x0 - 0.5, x1: box.x1 + 0.5, th0, th1, ...(cfg.site || {}) };
  if (open && !cfg.site) {
    site.th0 = 20;
    site.th1 = 100;
    site.x0 = 2;
  }
  const items = d.ctx?.items || [];
  const find = (id) => items.find((it) => it.id === id || it.model?.name === id);
  const hullItem = items.find((it) => !it.moving && it.model?.parts?.some(isHull) && it.model.mesh);
  const hull = hullItem?.model.parts.find(isHull) || d.find('steel')[0];
  const pxOf = (c, r) => {
    const q = d.pixelAt(c[0], c[1], c[2], r);
    return isFinite(q) ? q : 0.0015;
  };
  const sees = (c, far, r) => open || d.seen(c, far / cfg.bias, r);
  const narrow = leanFor(d, cfg, d.layout?.features || featureLayout(d).list);
  const welds = narrow ? false : cfg.welds;
  const P = plan(d, {
    ...cfg,
    welds,
    narrow,
    lean: narrow,
    site,
    paths: d.welds,
    layout: d.layout?.features,
    seen: (x, th, reach, r) => open || d.seenAt(x, th, reach / cfg.bias, r),
    keep: (f) => {
      if (cfg.only) return true;
      if (open)
        return f.c[0] > site.x0 - 1 && f.c[0] < site.x1 + 1 && wrap(Math.atan2(f.c[2], f.c[1]) / D2R) > site.th0 - 5;
      return sees(f.c, f.near || f.far, f.r);
    },
  });
  stat.from = P.from;
  const H = P.H;
  if (hullItem && cfg.seat !== false) {
    let x0 = site.x0,
      x1 = site.x1;
    for (const f of P.feats) {
      x0 = Math.min(x0, f.c[0] - f.r);
      x1 = Math.max(x1, f.c[0] + f.r);
    }
    H.sag = facetSampler(hullItem.model, H, isHull, x0 - 1, x1 + 1);
  }
  const seatKey = `${cfg.seat}|${hullItem?.model.mesh.indices.length}|${cfg.strength}`;
  const forced = typeof cfg.force === 'number' ? cfg.force : null,
    free = !!d.lod?.views;
  const rims = items
    .filter((it) => /^ship-rim/.test(it.id || it.model?.name || '') && it.model?.bounds?.min)
    .map((it) => it.model.bounds);
  const list = P.chunks.map((ch) => ({ ch, px: pxOf(ch.c, ch.r) })).sort((a, b) => a.px - b.px);
  let left = cfg.budget;
  const chunks = [];
  for (const { ch } of list) {
    left -= (narrow ? 240 : 440) * (ch.s1 - ch.s0);
    if (left < 0) break;
    const far = ch.errors[1];
    chunks.push({
      bounds: [...ch.c, ch.r],
      farError: far,
      reach: free ? Infinity : far,
      keep: open || undefined,
      build: () => {
        const t = performance.now(),
          L = ch.level(0);
        stat.weldTris += L.i.length / 3;
        stat.ms += performance.now() - t;
        return { levels: [{ v: L.v, i: L.i, error: 0 }] };
      },
    });
  }
  stat.chunks = chunks.length;
  if (chunks.length)
    d.add(steelPart(d, hull, T_WELD, 'dense-steel-welds'), {
      name: 'dense-steel-welds',
      chunks,
      add: true,
      far: 'none',
      bias: cfg.bias,
      shadow: 'base',
      farError: SW[2],
      reach: SW[2],
    });
  let edgeLeft = cfg.edgeBudget;
  for (const f of P.feats) {
    if (!f.whole && rims.some((b) => f.c.every((v, k) => v > b.min[k] - 0.3 && v < b.max[k] + 0.3))) continue;
    const E = f.err,
      name = 'dense-steel-' + f.id;
    let Ed;
    const ed = () => (Ed ||= f.edge());
    const firstOf = (px) => (forced !== null ? Math.min(2, forced) : open ? 0 : pick(E, px * 0.8, tau));
    let tris = 0;
    if (!f.whole) {
      const parts = ed()
        .chunks.filter((ch) => cfg.only || sees(ch.c, f.far, ch.r))
        .map((ch, i) => ({ ch, px: pxOf(ch.c, ch.r) }))
        .sort((a, b) => a.px - b.px);
      const out = parts.map(({ ch, px }) => {
        let first = firstOf(px);
        const est = [14000, 2200, 900].map((v) => v * (ch.s1 - ch.s0));
        while (first < 2 && forced === null && est.slice(first).reduce((a, b) => a + b, 0) > edgeLeft) first++;
        const levels = [];
        for (let l = first; l < 3; l++) {
          const L = cached(`${f.id}|${ch.s0}|${l}|${seatKey}`, () => ch.level(l));
          levels.push({ v: L.v, i: L.i, error: l === first ? 0 : E[l] });
          tris += L.i.length / 3;
          edgeLeft -= L.i.length / 3;
        }
        return { bounds: [...ch.c, ch.r], levels, farError: f.far, keep: true };
      });
      if (out.length)
        d.add(steelPart(d, hull, T_EDGE, name), {
          name,
          chunks: out,
          add: true,
          far: 'none',
          bias: cfg.bias,
          shadow: 'base',
          farError: f.far,
          keep: true,
        });
      if (out.length) stat.feats.push(`${f.id}:${out.length}/${ed().chunks.length}:${tris}`);
      stat.featTris += tris;
      continue;
    }
    const first = firstOf(pxOf(f.c, f.r)),
      L = [];
    for (let l = first; l < 3; l++) {
      const G = cached(`${f.id}|${l}|${seatKey}|${cfg.density}`, () => {
        const M = new Mesh(4096);
        M.append(f.level(l));
        for (const ch of ed().chunks) M.append(ch.level(l));
        return M.out();
      });
      L.push({ v: G.v, i: G.i, error: l === first ? 0 : E[l] });
      tris += G.i.length / 3;
    }
    if (f.over) {
      d.add(steelPart(d, hull, T_EDGE, name), {
        name,
        levels: L,
        add: true,
        far: 'none',
        bias: cfg.bias,
        shadow: 'base',
        farError: f.far,
        keep: true,
      });
      stat.feats.push(`${f.id}@${first}:${tris}`);
      stat.featTris += tris;
      continue;
    }
    const common = {
      group: name,
      bias: cfg.bias,
      farError: f.far,
      keep: true,
      reduce: 'levels',
      shadow: cfg.thrustShadow || 'same',
    };
    const none = (c) => L.map((S, j) => sliver(c, j ? E[first + j] : 0));
    const C = f.skinCut;
    d.patch(
      C.part,
      (x, y, z) => C.test([x, y, z]),
      ({ base }) => ({ levels: none([base.v[0], base.v[1], base.v[2]]), far: 'base' }),
      { ...common, name: name + '-base' },
    );
    const it = find(f.cut.model);
    if (it?.model?.mesh) {
      const r = lift(it.model, f.cut.test, [...f.c, f.r + 0.2]);
      if (r.taken.length) {
        it.model = { ...r.model, name: it.model.name };
        r.taken.forEach((q, j) => {
          const { id, start, count, bounds, dense: _, ...part } = q.part;
          const src = {
            ...common,
            name: `${name}-ship${j}`,
            levels: none([q.v[0], q.v[1], q.v[2]]),
            far: 'base',
            team: 'surface',
          };
          const b = { v: q.v, i: q.i, n: q.v.length / 10, m: q.i.length };
          if (Array.isArray(d.list)) d.list.push({ b, part: { ...part, name: src.name, dense: src } });
          else d.add({ ...part, name: src.name }, src, { base: b });
        });
      }
    }
    d.add(steelPart(d, hull, T_EDGE, name), { ...common, name, levels: L, add: true, far: 'none' });
    stat.feats.push(`${f.id}@${first}:${tris}`);
    stat.featTris += tris;
  }
  stat.ms += performance.now() - t0;
  if (cfg.log) console.log('[outside] dense-steel ' + shot + ' ' + JSON.stringify(stat));
}

export function wgsl(env) {
  const cfg = settings(env),
    steel = env.mods?.steel,
    own = steel && !steel.legacy,
    fm = env.mods?.features;
  const painted = !!fm && !fm.legacy && typeof fm.placements === 'function';
  const SW = cfg.switch || SWITCH,
    k = (cfg.error || 1) * cfg.bias;
  let feats = [],
    list = null;
  try {
    const FL = featureLayout(env);
    list = FL.list;
    if (FL.list) feats = collect(hullOf(env), FL.list, cfg);
  } catch (e) {
    console.warn('dense-steel: layout', e);
  }
  const sd = { ...(steel?.defaults || {}), ...(env.all?.steel || {}) };
  const clean = [sd.color, sd.f0, sd.albedo].find(
    (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
  );
  const cleanR = [sd.rough, sd.roughness].find(Number.isFinite);
  const w = Math.max(0, Math.min(2, Number.isFinite(+env.wear) ? +env.wear : 1));
  const G = globalThis.__cfg || {},
    mm = env.mods?.mirror;
  let satin = [env.satin, env.all?.mirror?.satin, G.mirror?.satin, mm?.DEFAULTS?.satin].find(Number.isFinite) ?? 0;
  if ((env.duller || [env.alt, G.alt, G.skinAlt].some((a) => /duller/.test(String(a ?? '')))) && !mm?.alts?.duller)
    satin = Math.min(2, Math.max(1.5, satin + 0.5));
  if (leanFor(env, cfg, list))
    return lean(
      {
        satin,
        beadKeep: fm?.FINISH?.weld?.[1],
        clean,
        cleanR,
        R: env.profile?.R,
        ripple: steel?.finish?.ripple,
        fade: [SW[2] * 0.55 * k, SW[2] * 0.95 * k],
        edgeFade: [EDGE_FAR * 0.7 * k, EDGE_FAR * 0.97 * k],
        ...cfg,
        feats,
      },
      T_EDGE,
    );
  return (
    code({
      satin,
      finished: !!steel?.finish?.grey,
      soft: !own || typeof steel.welds !== 'function',
      painted,
      clean,
      cleanR,
      R: env.profile?.R,
      scorch: w <= 1 ? 0.3 + 0.5 * w : 0.8 + 0.4 * (w - 1),
      fade: [SW[2] * 0.55 * k, SW[2] * 0.95 * k],
      edgeFade: [EDGE_FAR * 0.7 * k, EDGE_FAR * 0.97 * k],
      ...cfg,
      feats,
    }) +
    `
fn sk_dense_steel(c: SkCtx, s: SkSurf) -> SkSurf { return ds_over(c, s); }
fn sk_dense_post(c: SkCtx, s: SkSurf) -> SkSurf { return ds_post(c, s); }
`
  );
}
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'dense-steel',
  () => {
    CACHE.clear();
  },
]);
