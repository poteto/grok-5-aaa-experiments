import { fromFabric, sample } from './cut.js';
import { wide, half } from './cloth.js';
import { createCarrier } from './carry.js';
import { extendSuit } from './x13dsuit-carry.js';
import { survey, weights, outlineWeights } from './cover.js';
import { MAPS, formFor, registerMaps, fillMaps, refill, releaseMaps, SLOPE, RANGE } from './maps.js';
import { SLEEVE } from './sleeve.js';
import * as legs from './legs.js';
import * as shade from './shade.js';
const G = globalThis;
const DEFAULTS = {
  gain: 1,
  normals: 1.7,
  share: 0.5,
  bias: 1,
  shadow: 'same',
  sink: 0.005,
  fade: true,
  calm: 1,
  shoulder: 1,
  tuck: 0.016,
  swell: 0.7,
  spread: 1,
  budget: 250000,
  legBudget: 200000,
  stored: 2000000,
  thin: true,
  edge: 1,
  pieces: 'arm,leg,brief',
  favor: { close: 1.5, work: 1.2, lock: 1, 'work-2': 0.8 },
  force: null,
  bend: null,
  clay: false,
  debug: false,
  off: false,
  form: {},
  look: {},
  elbow: {},
  wide: 1.45,
  formShadow: 'same',
  formSink: 0.008,
  formRoom: 0.5,
  formNormals: 1.3,
  maps: true,
  strength: { arm: 1, pleat: 1, leg: 1, brief: 1, torso: 1 },
  stronger: { arm: 1.8, pleat: 1.0, leg: 1, brief: 0.8, torso: 0.6 },
  shots: {
    wide: { off: true },
    close: {},
    work: { gain: 1 },
    lock: {
      rung: 1,
      budget: 130000,
      legBudget: 0,
      stop: 0.27,
      grow: 0.003,
      clear: 0.004,
      end: 0.4,
      elbow: { on: 0, girth: 0 },
    },
    'work-2': { gain: 1.25, shade: 1.2 },
  },
  zoom: null,
  keepCaches: false,
  legs: true,
  legTune: {},
  legStrength: null,
  legLight: {},
};

const LADDER = [0.0024, 0.003, 0.0038, 0.005, 0.0062];
const ERR = 0.5;
const FAR = 0.007;
const BUILD = 0.0028;
const WEIGHT = { arm: 0.85, leg: 1.1, brief: 1.4 };
function settings() {
  const c = G.__cfg || {};
  const off = (v) => v === false || v === 0 || v === 'off';
  if (off(c.lod) || off(c.dense) || off(c.denseSuit) || G.__dense?.on === false) return null;
  let d =
    c.denseSuit ??
    (c.dense && typeof c.dense === 'object' ? (c.dense.suit ?? c.dense) : null) ??
    c.outside?.parts?.['lod-suit'];
  if (off(d)) return null;
  d = d && typeof d === 'object' ? d : {};
  if (d.on === false) return null;
  const o = { ...DEFAULTS };
  for (const k in d) if (k in DEFAULTS || ['relief', 'all', 'torso'].includes(k)) o[k] = d[k];
  const fs = +(c.formStrength ?? c.outside?.formStrength ?? G.__dense?.strength ?? 1);
  o.formStrength = isFinite(fs) && fs >= 0 ? fs : 1;
  return o;
}
/*                                         */
function gainOf(part, cfg = S.cfg) {
  const base = cfg.strength?.[part] ?? DEFAULTS.strength[part] ?? 1;
  const k = cfg.stronger?.[part] ?? DEFAULTS.stronger[part] ?? 1;
  return Math.max(0, base * (1 + (cfg.formStrength - 1) * k));
}

const legStrength = () =>
  legs.legStrength(
    S.cfg.legStrength ?? (S.cfg.strength?.leg ?? 1) * (1 + (S.cfg.formStrength - 1) * (S.cfg.stronger?.leg ?? 1)),
  );
const formTune = (cfg) => ({ amp: gainOf('arm', cfg), pleatGain: gainOf('pleat', cfg), ...cfg.form });
const S = (G.__denseSuit ||= { bodies: [], cache: new Map(), lod: null, carriers: [], ms: 0, plan: [] });
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export async function setup() {
  const cfg = settings();
  if (!cfg || typeof document === 'undefined') return;
  S.cfg = cfg;
  try {
    S.lod = await import(new URL('../../../lib/lod_shared.js', import.meta.url).href);
  } catch (e) {
    console.warn('[lod-suit] no level-of-detail hooks in this build');
    return;
  }
  if (!S.lod.isOn('owner')) {
    S.lod = null;
    return;
  }
  S.lod.LOD.halves.suit = { version: 1 };
  S.lod.LOD.hooks.prepare.unshift(prepareSuit);
  MAPS.tune = formTune(cfg);
}
const fabDense = () => {
  const f = G.__fabric;
  return f?.on && f.dense && typeof f.dense.relief === 'function' ? f.dense : null;
};
const kindOf = (seg) => (/^arm/.test(seg.piece) ? 'arm' : /^leg/.test(seg.piece) ? 'leg' : 'brief');
const wanted = (kind) => String(S.cfg.pieces).includes(kind);
const isTube = (seg) => seg.piece && /^(arm|leg|brief)/.test(seg.piece) && seg.L && wanted(kindOf(seg));
const roleOf = (p) => {
  const u = p?.user?.[0] >>> 0;
  return u >>> 24 === 0x6f ? u & 15 : 0;
};
function describe(suit, seg, part) {
  const kind = kindOf(seg),
    side = /R$/.test(seg.piece) ? 1 : 0,
    Z = suit.model.meta?.zones?.[kind] || {};
  const u = part?.user?.[0] >>> 0,
    E = part?.extra || [];
  const joint = kind === 'brief' ? null : E[3] || Z.joint || (kind === 'arm' ? 0.3 : 0.43);
  return {
    kind,
    side,
    who: (u >> 5) & 1,
    C: seg.circ,
    v0: seg.S[0],
    v1: seg.S[seg.rows - 1],
    joint,
    crook: ((Z.inside ?? (kind === 'leg' ? seg.circ / 2 : 0)) / seg.circ) * Math.PI * 2,
    seams: [E[1], E[2]],
    lay: G.__fabric?.lay || null,
  };
}
const partOf = (suit, seg) =>
  suit.model.parts.find((p) => p.piece === seg.piece && roleOf(p) && !((p.user[0] >> 6) & 1)) ||
  suit.model.parts.find((p) => p.piece === seg.piece);
function legFor(suit, seg, d) {
  const fd = fabDense(),
    strength = legStrength(),
    key = legs.legKey(d, strength);
  let out = S.cache.get(key);
  if (!out) {
    let given = null;
    try {
      given = fd.relief(suit.model, partOf(suit, seg)) || fd.relief(suit.model, seg.piece);
    } catch {}
    if (G.GPUQueue?.prototype) G.GPUQueue.prototype.__legMark = true;
    const t0 = performance.now(),
      R = (S.legFn || legs.legForm)({ ...d, given, strength }, S.cfg.legTune || {}, wide);
    R.slot = R.tex && fd?.formMap ? fd.formMap(legs.legKey(d, ''), R.tex, { shade: R.shade }) : -1;
    if (R.slot >= 0 && R.w >= 512 && R.h >= 512 && !(R.w & 1) && !(R.h & 1))
      Object.assign(R, {
        H: half(R.H, R.w, R.h),
        B: null,
        w: R.w >> 1,
        h: R.h >> 1,
        dx: R.dx * 2,
        dy: R.dy * 2,
        filter: (R.filter ?? 0.3) * 0.8,
      });
    out = { R, ms: performance.now() - t0 };
    S.ms += out.ms;
    S.legMs = (S.legMs || 0) + out.ms;
    S.cache.set(key, out);
  }
  return out;
}
function reliefFor(suit, seg, d) {
  const fd = fabDense();
  if (!fd) return null;
  const part = partOf(suit, seg);
  let given = null;
  try {
    given = fd.relief(suit.model, part) || fd.relief(suit.model, seg.piece);
  } catch (e) {
    console.warn('[lod-suit] fabric relief failed:', e?.message || e);
  }
  if (!given?.map) return null;
  if (d.kind === 'arm') {
    const u = (given.parts?.[0] || part)?.user?.[0] >>> 0,
      lay = G.__fabricDense?.lays?.[((u >>> 7) & 15) | (((u >>> 19) & 31) << 4)];
    try {
      const F = formFor(d.side, d.who, lay?.role === 'arm' ? lay : null, given.features);
      return { R: F.mesh, ms: F.ms, given };
    } catch (e) {
      console.warn('[lod-suit] sleeve form failed:', e?.message || e);
    }
  }
  const key = [d.kind, d.side, d.who, d.C, d.joint, ...d.seams].join('/');
  let out = S.cache.get(key);
  if (!out) {
    const t0 = performance.now();
    out = { R: fromFabric({ ...d, given }, S.cfg.relief || {}), ms: 0 };
    out.ms = performance.now() - t0;
    S.ms += out.ms;
    S.cache.set(key, out);
  }
  return { ...out, given };
}
/*                                                                    */
export async function attachDense(C, dense) {
  if (dense && dense.on === false) return;
  await note(C);
}
/*                                              */
export async function extend(q, ctx, C) {
  await note(C);
}
async function note(C) {
  if (!S.lod || !C) return;
  try {
    const crew = C.built?.astro?.crew;
    if (!crew) return;
    const fd = fabDense();
    if (!fd) return;
    let any = false;
    for (const b of Object.values(crew)) {
      const suit = b?.suit;
      if (!suit?.soft?.segs || !suit.soft.map) continue;
      const it = C.items.find(
        (i) =>
          i.o?.deform &&
          (i.model === b.model || i.model === b.gear?.model || (b.movers && i.o.deform === b.movers[0]?.deform)),
      );
      if (!it || S.bodies.some((e) => e.it === it)) continue;
      S.bodies.push({ body: b, suit, it, C });
      any = true;
    }
    if (!any) return;
    try {
      await fd.loadDense?.();
    } catch {}
    if (S.cfg.maps && wanted('arm') && G.__fabric?.baked)
      try {
        if (S.maps) fillMaps();
        else if (!S.tried) {
          S.tried = true;
          S.maps = await registerMaps(formTune(S.cfg));
        }
      } catch (e) {
        console.warn('[lod-suit] no sleeve maps:', e?.message || e);
      }
    const look = { ...shade.LOOK, ...S.cfg.look };
    if (S.cfg.legs)
      for (const e of S.bodies)
        if (e.C === C)
          for (const seg of e.suit.soft.segs)
            if (isTube(seg) && legs.wantsLegs(C.shot, seg.piece))
              try {
                legFor(e.suit, seg, { ...describe(e.suit, seg, partOf(e.suit, seg)), legs: true });
              } catch (err) {
                console.warn('[lod-suit] legs:', err?.message || err);
              }
    shade.install({
      clay: !!S.cfg.clay,
      debug: !!S.cfg.debug,
      mark: fd.EDGE_MARK || 4,
      maps: !!S.maps && !!G.__fabric?.baked,
      slope: SLOPE,
      range: RANGE,
      look,
      keep: MAPS.tune.keep || SLEEVE.keep,
      sole: S.cfg.legs ? legs.SOLE_BODY || '' : '',
    });
  } catch (e) {
    console.warn('[lod-suit]', e?.message || e);
  }
}
const claim = (r) => {
  try {
    r.claim?.({
      layers: ['folds', 'seams', 'tapes'],
      normals: 'dense',
      keep: 1 - S.cfg.share,
      on: true,
      handoff: 'edges',
    });
  } catch {}
};
/*                                                             */
function dressTorso(ctx, e, model) {
  const fd = fabDense(),
    L = S.lod;
  if (!fd || !L.LOD.halves.core || !wanted('torso') || S.cfg.torso === false) return;
  for (const m of [model])
    for (const p of m.parts || []) {
      if (roleOf(p) !== 4 || p.dense) continue;
      const r = fd.relief(m, p);
      if (!r) continue;
      claim(r);
      p.dense = {
        team: 'owner',
        reach: FAR,
        farError: FAR,
        maxTriangles: 20000,
        reduce: 'levels',
        shadow: 'coarse',
        build: (info) => {
          const edge = clamp(info.pixel * 6, 0.008, 0.012),
            [u0, v0, u1, v1] = r.rect,
            w = Math.round((u1 - u0) / 0.004),
            h = Math.round((v1 - v0) / 0.004);
          const map = r.map({ width: w, height: h, edge, layers: { folds: 1, seams: 1, tapes: 1 } });
          const f = sample({ w, h, rect: r.rect }, map.data);
          const base = L.toMesh(info.base);
          if (!base?.uvs) return null;
          const lv = [1].map((k) => {
            const d = L.displace(
              base,
              {
                edge: (x, y, z) => edge * k * (z < -0.06 ? 2.5 : 1),
                fn: (x, y, z, nx, ny, nz, at) => f(at.u, at.v) * S.cfg.gain * gainOf('torso'),
                smooth: 0.5,
              },
              { maxTriangles: 10000 },
            );
            const E = d.edges
              ? Float32Array.from(d.edges, (x) => clamp(x > 50 ? 0 : x) + (fd.EDGE_MARK || 4))
              : new Float32Array(d.n).fill(fd.EDGE_MARK || 4);
            return {
              positions: d.positions,
              normals: d.normals,
              uvs: d.uvs,
              edges: E,
              ao: d.ao,
              indices: d.indices,
              error: 0,
            };
          });
          return { levels: lv };
        },
      };
    }
}
/*                                                                   */
function zoomOf(shot, cfg) {
  if (cfg.zoom) return +cfg.zoom;
  let z = null;
  try {
    z = G.__lod?.zoom?.(shot);
  } catch {}
  if (z == null) {
    const q = G.__cfg?.lod?.zoom;
    z = typeof q === 'object' && q ? q[shot] : q;
  }
  return z > 0 ? +z : shot === 'wide' ? 1 : 3;
}
async function prepareSuit(ctx) {
  const api = G[Symbol.for('of.chars')]?.soft;
  if (!api || api.denseSuit || !S.bodies.length) return;
  const t0 = performance.now(),
    cfg = S.cfg,
    L = S.lod,
    lc = L.cfg();
  const all = lc.cover === 'all' || (lc.force != null && lc.force !== 'base') || cfg.force != null || cfg.all;
  const byId = new Map(S.bodies.filter((e) => e.it.eid != null).map((e) => [String(e.it.eid), e]));
  const views = L.filmViews(ctx, 6),
    memo = [];
  const states = (i) => (memo[i] ||= ctx.W.evaluate(ctx.W.fAt(views[i].time, views[i].shotIndex)));
  const plans = new Map(),
    items = [],
    legList = [];
  const scale = (lc.error || 1) * cfg.bias;
  const shotErr = (shot) => {
    const q = L.shotError?.(shot) ?? lc.shotError?.[shot] ?? G.__cfg?.lod?.shotError?.[shot];
    return q > 0 ? +q : 1;
  };
  for (const d of ctx.W.deformers) {
    const X = d.X;
    if (!X) continue;
    const e = byId.get(String(X.host)) || byId.get(String(X.d.id).replace(/:d\d+$/, ''));
    if (!e) continue;
    const I = ctx.W.instances.find((I) => I.soft?.includes(X));
    if (!I) continue;
    const si = ctx.film.shots.findIndex((s) => X.on.has(s.id));
    if (si < 0) continue;
    const m = (I.lodFor && I.lods[I.lodFor[si]]) || I.model,
      Gm = m && ctx.W.soft?.geoAt?.(X, m);
    if (!Gm) continue;
    const segs = e.suit.soft.segs.filter(isTube);
    let seen = null;
    try {
      seen = survey(ctx, L, X, I, Gm, e.suit, segs, views, states);
    } catch (err) {
      L.warn('dense suit survey', err);
    }
    const shot = ctx.film.shots[si].id;
    const plan = {
      e,
      I,
      id: String(X.d.id),
      tubes: new Map(),
      shot,
      favor: cfg.favor?.[shot] ?? 1,
      opt: cfg.shots?.[shot] || {},
      zoom: zoomOf(shot, cfg),
      err: shotErr(shot),
    };
    plans.set(plan.id, plan);
    let near = false;
    if (plan.opt.off && !all) continue;
    if (cfg.legs)
      for (const seg of segs) {
        if (!legs.wantsLegs(shot, seg.piece)) continue;
        const o = seen?.get(seg.piece);
        if (o && !isFinite(o.px) && !all) continue;
        let bend = 0,
          hip = 0;
        const dur = ctx.film.shots[si].duration || 6;
        for (let k = 0; k < 5; k++)
          try {
            const st = seg.prep(e.body.state((dur * (k + 0.5)) / 5).P, seg);
            bend += st.H.bend / 5;
            hip += st.B.ang / 5;
          } catch {
            bend = 0.9;
            hip = 0.4;
            break;
          }
        const w = all || !o ? null : weights(o, 0.5);
        let far = o ? o.px : 0;
        if (o) for (const q of o.per) if (isFinite(q)) far = Math.max(far, q);
        const q = {
          seg,
          plan,
          shot,
          px: all || !o ? 0.001 : o.px * scale * plan.err,
          farPx: all || !o ? 0 : far * scale,
          all,
          w,
          zoom: plan.zoom,
          fill: w ? w.fill : 1,
          area: seg.circ * (seg.S[seg.rows - 1] - seg.S[0]),
          bend,
          hip,
          seed: (String(e.it.eid).match(/astro\.(\w)/)?.[1] || 'A').charCodeAt(0) - 65,
        };
        (plan.legs ||= new Map()).set(seg.piece, q);
        legList.push(q);
      }
    if (plan.legs)
      try {
        legs.dressBoots(L, m, {
          shot,
          px: Math.min(...[...plan.legs.values()].map((q) => q.px)),
          strength: legStrength(),
        });
      } catch (err) {
        L.warn('dense boots skipped', err);
      }
    for (const seg of segs) {
      if (plan.legs?.has(seg.piece)) continue;
      const o = seen?.get(seg.piece),
        kind = kindOf(seg);
      let px = o ? o.px : 0.002;
      if (all) px = 0;
      if (!isFinite(px)) continue;
      if (kind !== 'arm' && plan.opt.legBudget === 0) continue;
      if (px * scale > (kind === 'arm' ? BUILD : 0.0019 * Math.min(1, plan.favor))) continue;
      near = true;
      const w = all || !o ? null : kind === 'arm' ? outlineWeights(o) : weights(o);
      const area = seg.circ * (seg.S[seg.rows - 1] - seg.S[0]) * (w ? w.fill : 1);
      let far = px;
      if (o && !all) for (const q of o.per) if (isFinite(q) && q * scale <= FAR) far = Math.max(far, q);
      const it = { seg, kind, px, far, o, w, area, base: (seg.rows - 1) * seg.cols * 2, plan, wt: WEIGHT[kind] };
      plan.tubes.set(seg.piece, it);
      items.push(it);
    }
    if (near && [...plan.tubes.values()].some((t) => t.px * scale < 0.0016 * Math.min(1, plan.favor)))
      try {
        dressTorso(ctx, e, m);
      } catch (err) {
        L.warn('dense torso skipped', err);
      }
  }
  const capOf = (plan, arm) =>
    arm ? Math.min(cfg.budget, plan.opt.budget ?? Infinity) : Math.min(cfg.legBudget, plan.opt.legBudget ?? Infinity);
  const LAST = LADDER.length - 1;
  const edgeOf = (it, l) => LADDER[l] * (it.kind === 'brief' ? 2.5 : it.kind === 'leg' ? 1.9 : 1) * cfg.edge;
  const wideOf = (it) => (it.kind === 'arm' ? cfg.wide : 1.1);
  const trisOf = (it, l) => ((2 * it.area) / (edgeOf(it, l) ** 2 * wideOf(it))) * 1.08;
  const extra = (it, l) => Math.max(0, trisOf(it, l) - it.base);
  const rungs = (l) => (l >= LAST ? [LAST] : l >= LAST - 2 ? [l, LAST] : [l, l + 2, LAST]);
  const cost = (it, l = it.first) => rungs(l).reduce((c, r) => c + trisOf(it, r), 0);
  const rungAt = (it, px) => {
    const p = (px * scale * it.plan.err) / Math.sqrt(it.plan.favor);
    let l = 0;
    while (l + 1 < LAST && edgeOf(it, l + 1) * ERR <= p) l++;
    return l;
  };
  for (const it of items) {
    const floor = it.kind === 'arm' ? it.plan.opt.rung || 0 : 1;
    it.film = all ? 0 : Math.max(floor, rungAt(it, it.px));
    it.first = all ? 0 : LAST - 1;
    it.film = Math.min(it.film, LAST - 1);
    it.want = all
      ? 0
      : Math.min(
          it.film,
          Math.max(
            it.kind === 'arm' ? 0 : floor,
            rungAt(it, it.px / it.plan.zoom),
            it.film - (it.kind === 'arm' ? 1 : 0),
          ),
        );
  }
  if (!all) {
    const idx = {};
    for (const s of ctx.film.shots)
      idx[s.id] = views.map((v, i) => (v.shot === s.id && !v.extra ? i : -1)).filter((i) => i >= 0);
    const group = (it) => it.kind === 'arm';
    const peak = (shot, g) => {
      let m = 0;
      for (const v of idx[shot]) {
        let t = 0;
        for (const it of items)
          if (group(it) === g && it.plan.shot === shot && it.o && it.o.per[v] * scale <= FAR) t += extra(it, it.first);
        m = Math.max(m, t);
      }
      return m;
    };
    let total = items.reduce((c, it) => c + cost(it), 0);
    for (const goal of ['film', 'want']) {
      const stuck = new Set();
      for (;;) {
        let best = null,
          bw = 0;
        for (const it of items) {
          if (it.first <= it[goal] || stuck.has(it)) continue;
          const w = (edgeOf(it, it.first) * it.plan.favor) / (it.px ** 2 * 1000 * it.wt);
          if (w > bw) {
            bw = w;
            best = it;
          }
        }
        if (!best) break;
        const more = cost(best, best.first - 1) - cost(best),
          g = group(best);
        if (total + more > cfg.stored) {
          stuck.add(best);
          continue;
        }
        best.first--;
        if (peak(best.plan.shot, g) > capOf(best.plan, g)) {
          best.first++;
          stuck.add(best);
          continue;
        }
        total += more;
      }
    }
  }
  const fd = fabDense();
  if (legList.length) {
    try {
      legs.planLegs(legList, cfg.legTune || {});
    } catch (err) {
      L.warn('dense legs skipped', err);
      for (const q of legList) q.skip = true;
    }
    for (const q of legList) if (q.skip) q.plan.legs.delete(q.seg.piece);
    S.legPlan = legList.map((q) => ({
      shot: q.shot,
      id: q.plan.e.it.eid,
      piece: q.seg.piece,
      px: +(q.px * 1000).toFixed(2),
      want: q.want,
      tris: q.tris,
      bend: +q.bend.toFixed(2),
    }));
    for (const q of legList) {
      if (q.skip) continue;
      const suit = q.plan.e.suit;
      let r = null;
      try {
        r = legFor(suit, q.seg, { ...describe(suit, q.seg, partOf(suit, q.seg)), legs: true });
      } catch (err) {
        L.warn('dense leg skipped', err);
        q.plan.legs.delete(q.seg.piece);
        continue;
      }
      if (!(r.R.slot >= 0))
        for (const m of new Set([suit.model, ...(q.plan.I.lods || []), q.plan.I.model].filter(Boolean)))
          for (const p of m.parts || [])
            if (p.piece === q.seg.piece && roleOf(p))
              try {
                fd.relief(m, p)?.claim({
                  layers: ['folds', 'seams', 'tapes'],
                  normals: 'dense',
                  keep: 0,
                  on: true,
                  handoff: 'edges',
                });
              } catch {}
    }
  }
  for (const it of items) {
    if (it.kind === 'arm') continue;
    for (const m of new Set([it.plan.e.suit.model, ...(it.plan.I.lods || []), it.plan.I.model].filter(Boolean)))
      for (const p of m.parts || [])
        if (p.piece === it.seg.piece && roleOf(p))
          try {
            const q = fd.relief(m, p);
            if (q) claim(q);
          } catch {}
  }
  const ladder = (it) => {
    const ls = rungs(it.first);
    if (!all && it.film > it.first && !ls.includes(it.film)) {
      ls.splice(1, 0, it.film);
      if (ls.length > 3 && ls[2] !== LAST) ls.splice(2, 1);
    }
    const se = scale * it.plan.err,
      hold = Math.min(it.far * se * 1.1, FAR * 0.6);
    const errors = ls.map((l, i) => {
      if (!i) return 0;
      if (all) return edgeOf(it, l) * ERR;
      if (l <= it.film) return it.px * se * 0.8;
      const k = ls.filter((q) => q > it.film).indexOf(l),
        n = ls.filter((q) => q > it.film).length;
      const e1 = Math.max(hold, Math.min(edgeOf(it, l) * ERR, FAR * 0.6));
      return e1 * Math.pow((FAR * 0.8) / e1, k / n);
    });
    return { ls, errors };
  };
  const find = (R) => {
    const plan = plans.get(String(R.X.d.id));
    if (!plan || R.mode === 'skin') return null;
    const hs = L.LOD.halves.soft;
    if (hs?.plans?.get?.(R.G)) return null;
    const e = plan.e;
    return {
      suit: e.suit,
      body: e.body,
      shot: plan.shot,
      tube: (seg) => {
        const q = plan.legs?.get(seg.piece);
        if (q) {
          const d = {
              ...describe(e.suit, seg, partOf(e.suit, seg)),
              legs: true,
              bend: q.bend,
              hip: q.hip,
              seed: q.seed,
            },
            r = legFor(e.suit, seg, d);
          return {
            ...d,
            seg,
            suit: e.suit,
            relief: r.R,
            ms: r.ms,
            drive: () => 0,
            first: q.first,
            cover: q.w,
            edges: q.edges,
            errors: q.errors,
            farError: q.farError,
            fadeFrom: q.fadeFrom,
            budget: q.budget,
            weight: 0.5,
            lowAt: q.lowAt ?? 0.008,
          };
        }
        const it = plan.tubes.get(seg.piece);
        if (!it) return null;
        const d = describe(e.suit, seg, partOf(e.suit, seg)),
          r = reliefFor(e.suit, seg, d);
        if (!r) return null;
        const drive =
          d.kind === 'arm'
            ? (a) => 0.1 + 0.9 * sm(0.3, 1.4, a)
            : d.kind === 'leg'
              ? (a) => 0.2 + 0.8 * sm(0.15, 1.1, a)
              : () => 0;
        const { ls, errors } = ladder(it),
          o = plan.opt;
        const spec = {
          ...d,
          seg,
          suit: e.suit,
          relief: r.R,
          ms: r.ms,
          drive,
          first: it.first,
          cover: it.w,
          edges: ls.map((l) => edgeOf(it, l)),
          errors,
          farError: FAR,
          fadeFrom: all ? 0.55 : clamp((it.far * scale * it.plan.err * 1.05) / FAR, 0.55, 0.8),
          weight: it.wt,
          lowAt: FAR * 1.4,
          wide: wideOf(it),
          cap: capOf(plan, d.kind === 'arm'),
        };
        if (r.R.sleeve)
          Object.assign(spec, {
            gain: o.gain ?? 1,
            stop: o.stop ?? 0.45,
            grow: o.grow ?? 0.004,
            growAll: o.growAll ?? 0.05,
            clear: o.clear || 0,
            end: o.end ?? 0.4,
            elbow: o.elbow,
            shade: o.shade ?? 1,
            up: clamp((cfg.formStrength - 1) * 2, 0, 1),
          });
        else spec.gain = gainOf(d.kind);
        return spec;
      },
    };
  };
  S.plan = items.map((it) => ({
    shot: it.plan.shot,
    id: it.plan.id,
    piece: it.seg.piece,
    px: +(it.px * 1000).toFixed(2),
    first: it.first,
    film: it.film,
    fill: +(it.w?.fill ?? 1).toFixed(2),
    gone: false,
    rungs: ladder(it).ls,
  }));
  const Lc = {
    cfg,
    lod: L,
    report: L.report,
    get marker() {
      return !!shade.ST.hooked;
    },
    get maps() {
      return !!(S.maps && shade.ST.maps && MAPS.filled && !MAPS.failed);
    },
  };
  if (!cfg.keepCaches)
    Lc.settle = () => {
      S.release();
    };
  const hook = function suitLate() {
    const car = createCarrier(ctx, api, Lc, find);
    api.denseSuit = car;
    S.carriers.push(car);
    extendSuit(ctx, api, Lc, car);
  };
  const H = L.LOD.hooks.prepare;
  for (let i = H.length - 1; i >= 0; i--) if (H[i].name === 'suitLate') H.splice(i, 1);
  H.push(hook);
  S.prepMs = performance.now() - t0;
}
S.set = (o) => {
  Object.assign(S.cfg, o);
  for (const c of S.carriers) c.touch();
};
S.retune = (o) => {
  S.cfg.relief = { ...S.cfg.relief, ...o };
  S.cache.clear();
  for (const c of S.carriers) c.remap((T) => reliefFor(T.spec.suit, T.spec.seg, T.spec)?.R);
};
S.reform = (o) => {
  MAPS.tune = { ...MAPS.tune, ...o };
  if (!MAPS.tex) refill();
  MAPS.forms.clear();
  for (const c of S.carriers) c.remap((T) => (T.R.sleeve ? reliefFor(T.spec.suit, T.spec.seg, T.spec)?.R : null));
};
S.releg = async (o) => {
  if (o) S.cfg.legTune = { ...S.cfg.legTune, ...o };
  else S.legFn = (await import(new URL('./legs.js?' + Date.now(), import.meta.url).href)).legForm;
  S.cache.clear();
  for (const c of S.carriers) c.remap((T) => (T.spec.legs ? legFor(T.spec.suit, T.spec.seg, T.spec)?.R : null));
};
/*                                          */
function bytesIn(o, seen = new Set(), d = 0) {
  if (!o || typeof o !== 'object' || d > 4 || seen.has(o)) return 0;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return o.byteLength;
  let n = 0;
  for (const v of o instanceof Map ? o.values() : Object.values(o)) n += bytesIn(v, seen, d + 1);
  return n;
}
/*                                                                            */
S.release = () => {
  let n = 0;
  for (const c of S.carriers) n += c.release();
  S.cache.clear();
  MAPS.forms.clear();
  const F = G.__fabricDense;
  for (const l of F?.lays || []) {
    n += bytesIn(l.prep) + bytesIn(l.grids);
    {
      const p = l.prep;
      if (p) {
        globalThis.__mf?.(p.folds, p.bend, p.free, p.end, ...Object.values(p.mips), ...Object.values(p.G));
      }
      for (const g of l.grids?.values() || []) {
        globalThis.__mf?.(g.folds, g.seams, g.tapes, g.bend);
      }
    }
    l.prep = null;
    l.grids = null;
  }
  if (F?.tex && F.forms)
    for (const f of F.forms)
      if (f.data) {
        n += f.data.byteLength;
        f.data = null;
      }
  const done = G.__texkitReg?.live?.loaded;
  const out = (S.freed = { mb: +(n / 1048576).toFixed(1) });
  if (done)
    Promise.resolve(done).then(
      () => {
        try {
          out.mb = +((n + releaseMaps()) / 1048576).toFixed(1);
        } catch {}
      },
      () => {},
    );
  return out;
};
S.stats = () =>
  S.carriers.flatMap((c) =>
    c.recs.map((D) => ({
      id: D.R.X.d.id,
      ms: Math.round(D.ms),
      stored: D.stored,
      drawn: D.h.indexCount / 3,
      base: D.baseCount / 3,
      tubes: D.tubes.map(
        (T) =>
          `${T.seg.piece} L${T.level} ${(1000 / (T.k || 1)).toFixed(2)}mm [${T.levels.map((l) => l.tris).join(',')}]`,
      ),
    })),
  );
