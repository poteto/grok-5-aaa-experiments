import { cableRun as __cableRun } from './cablerun.js';
//
import * as L from '../../layout.js';
import { Site, Works, MAT, CL, SHAPE, clamp, hash1 } from './kit.js';
import { RAIL_C, RAIL_LEN, JOINT_PHASE } from './dims.js';
import { buildCrossing } from './crossing.js';
import { reframe, SWITCH } from './frame.js';
import { dressAshlar } from './ashlar.js';
import { dressWay } from './way.js';
import { loadTimber, dressTimber, timberLib } from './timber.js';
import { buildTrack } from './track.js';
import { buildPortals } from './portals.js';
import { buildLineside } from './lineside.js';
import { weather } from './weather.js';
import { bakeMaterials } from './bake.js';
import { buildRenderer, UHEAD } from './render.js';
import { traceMeshes } from './trace.js';
import { adaptMask, ADAPT } from './adapt.js';
import { addDetail } from './detail.js';
import { addWires } from './wires.js';
import { wearTrack } from './wear/index.js';
import { loadPalette } from './palette.js';
import { FLEX_MAX } from './shader.js';
import { CROSS, TRUSS, PORTALS } from './site.js';
import { BALLAST_HALF } from './dims.js';
import { greatOn, greatCrossing, greatWeather, greatPhysics, greatExport } from './great.js';
import { chasmWild } from './chasm-wild.js';

const KB = 150; //

export function lineRange() {
  const s0 = L.FRONT?.[0]?.[1] ?? -140,
    s1 = L.FRONT?.at(-1)?.[1] ?? 100;
  let a = Math.max(L.TRACK_S_MIN, s0 - 450),
    b = Math.min(L.TRACK_S_MAX, s1 + 450);
  const len = (L.CONSIST || []).reduce((t, c) => t + c.length, 0) || 120;
  //
  for (const p of PORTALS) {
    if (!Number.isFinite(p?.s)) continue;
    const dir = p.dir || (p.s > 0 ? 1 : -1),
      ext = p.kind === 'tunnel' ? 0 : p.kind === 'snowshed' ? (p.length || 50) + 25 : 0,
      e = p.s + dir * ext;
    if (dir < 0 && e < s0 - len - 5) a = Math.max(L.TRACK_S_MIN, p.kind === 'open' ? Math.min(a, e) : e);
    if (dir > 0 && e > s1 + 5) b = Math.min(L.TRACK_S_MAX, p.kind === 'open' ? Math.max(b, e) : e);
  }
  return [a, b];
}

export async function build(T, opts = {}) {
  const W = new Works(new Site(T), 1903);
  const great = greatOn() && opts.great !== 0;
  const E = great ? greatCrossing(W, opts) : buildCrossing(W);
  const nf = opts.frame ?? SWITCH.frame,
    nt = opts.timber ?? SWITCH.timber;
  if ((nf || nt) && !great) {
    reframe(W, E, !!nf);
    W.frame.tone = opts.tone ?? SWITCH.tone;
    W.frame.stone = opts.stone ?? SWITCH.stone;
    W.frame.track = opts.track ?? SWITCH.track;
  }
  if (!nt) {
    W.frame = null;
    for (const p of W.parts) {
      p.hero = 0;
      if (p.shape === SHAPE.HBOLT) p.shape = SHAPE.BOLT;
    }
  }
  W.flex = null;
  const wx = opts.noWeather
    ? { atlas: new Uint8Array(1024 * 16), h: 4, stats: {} }
    : great
      ? greatWeather(W, E)
      : weather(W);
  if (W.frame && timberLib() && !opts.noWeather) dressTimber(W);
  await opts.yield?.();
  const line = lineRange();
  const portals = opts.portals === false ? [] : buildPortals(W, line);
  const taken = (W.sheds || []).map((q) => [q.s0, q.s1]);
  for (const g of W.gloom || []) {
    if (g.out < 0) line[1] = Math.min(line[1], g.backS);
    else line[0] = Math.max(line[0], g.backS);
    taken.push([Math.min(g.backS, g.mouth) - 4, Math.max(g.backS, g.mouth) + 4]);
  }
  const LS = buildLineside(W, E, line, { ...opts, taken });
  LS.info.portals = portals;
  const track = buildTrack(W, {
    fine: !!W.frame?.track,
    line,
    ref: opts.ref,
    noPebbles: opts.noPebbles,
    beside:
      LS.skipTie &&
      ((s, l) => {
        const o = LS.info.siding?.latAt(s) || 0;
        return o * l > 0;
      }),
    ballastGap: E.ballastGap,
    skipTie: LS.skipTie,
    walled: (s) => E.walled(s),
  });
  if (W.frame?.stone && timberLib()) W.ashlar = dressAshlar(W);
  if (W.frame?.track && timberLib() && !opts.ref) dressWay(W, track);
  W.detail = opts.ref ? addDetail(W, E, track) : null;
  return { W, E, wx, LS, line };
}

function footprint(W, E, line) {
  const boxes = W.foot;
  //
  const cell = 8,
    grid = new Map(),
    key = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (const b of boxes) {
    const r = Math.hypot(b.hu, b.hv) + 1;
    for (let i = Math.floor((b.c[0] - r) / cell); i <= Math.floor((b.c[0] + r) / cell); i++)
      for (let j = Math.floor((b.c[2] - r) / cell); j <= Math.floor((b.c[2] + r) / cell); j++) {
        const k = key(i, j);
        (grid.get(k) || grid.set(k, []).get(k)).push(b);
      }
  }
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let s = line[0]; s <= line[1] + 10; s += 10) {
    const p = L.trackPos(s);
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[2]);
    z1 = Math.max(z1, p[2]);
  }
  //
  const near = new Set();
  for (let s = line[0] - 4; s <= line[1] + 8; s += 3) {
    const p = L.trackPos(s);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) near.add(key(Math.floor(p[0] / cell) + i, Math.floor(p[2] / cell) + j));
  }
  return (x, z) => {
    let v = 0;
    const kk = key(Math.floor(x / cell), Math.floor(z / cell)),
      list = grid.get(kk);
    if (list)
      for (const b of list) {
        const dx = x - b.c[0],
          dz = z - b.c[2],
          u = Math.abs(dx * b.U[0] + dz * b.U[2]) - b.hu,
          w = Math.abs(dx * b.V[0] + dz * b.V[2]) - b.hv;
        v = Math.max(v, (b.k ?? 1) * clamp(1 - Math.max(u, w) / 0.8));
        if (v >= 1) return 1;
      }
    if (x < x0 - 4 || x > x1 + 4 || z < z0 - 4 || z > z1 + 4 || !near.has(kk)) return v;
    const [s, l] = L.trackProject(x, z);
    if (s > line[0] && s < line[1] && (s < E.ballastGap[0] || s > E.ballastGap[1]))
      v = Math.max(v, clamp(1 - (Math.abs(l) - BALLAST_HALF + 0.1) / 0.4));
    return v;
  };
}

function contribute(E, W) {
  const bents = E.bents.map((b) =>
    b.height > 0 ? { s: b.s, height: Math.max(2, b.height), stiffness: b.stiffness } : { s: b.s, height: 0 },
  );
  return (desc) => {
    const old = desc.trestle || {};
    const proto = (old.spans || []).find((q) => q && q.kind === 'truss') || {
      kind: 'truss',
      deflection: (TRUSS.s1 - TRUSS.s0) / 1867,
    };
    const spans = E.bents
      .slice(1)
      .map((_, i) => (Math.abs(E.bents[i].s - TRUSS.s0) < 0.01 ? { ...proto, kind: 'truss', depth: TRUSS.depth } : {}));
    desc.trestle = {
      ...old,
      bents: bents.map((b) => ({ ...b })),
      spans,
      deckHalfWidth: E.deck.halfWidth,
      deckDepth: -E.deck.top,
    };
    if (old.debris) desc.trestle.debris = { ...old.debris, trussHalfWidth: TRUSS.halfGauge };
    //
    const keep = (desc.solids || []).filter((q) => {
      if (q.carrier !== undefined && q.carrier >= 0) return true;
      const p = q.center || q.a;
      if (!p) return true;
      const [s, l] = L.trackProject(p[0], p[2]);
      return !(s > CROSS.s0 - 2 && s < CROSS.s1 + 2 && Math.abs(l) < 8);
    });
    desc.solids = [...keep, ...E.solids];
    const reach = desc.staging?.dust?.chordReach ?? 0.62;
    desc.ledges = E.ledges
      .filter((q) => q.where !== 'chord' || (q.s - TRUSS.s0) / (TRUSS.s1 - TRUSS.s0) < reach)
      .map((q) => ({ s: +q.s.toFixed(2), lat: +q.lat.toFixed(2), drop: +q.drop.toFixed(2), where: q.where }));
  };
}

//
const MEAN = { timber: 0.5, creosote: 0.95, ballast: 0.52, stone: 0.52, masonry: 0.42, woodPaintRed: 0.8, rock: 0.55 };
function bakeInput(W, P) {
  const mat = (k) => {
    const b = P.bake(k);
    return MEAN[k] && b.albedo ? { ...b, albedo: b.albedo.map((v) => v * MEAN[k]) } : b;
  };
  const half = (W.site.T.grids?.[0]?.half ?? 240) - 10;
  const home = L.trackPos((CROSS.s0 + CROSS.s1) / 2);
  const fam = (p) =>
    p.mat === MAT.WOOD
      ? p.creo > 0.5
        ? 'creosote'
        : p.age < 0.3
          ? 'timberNew'
          : 'timber'
      : p.mat === MAT.IRON
        ? 'iron'
        : p.mat === MAT.ROCK
          ? 'rock'
          : p.mat === MAT.CLAD
            ? p.roof
              ? 'roof'
              : 'woodPaintRed'
            : p.mat === MAT.PAINT || p.mat === MAT.PANE
              ? 'roof'
              : 'stone';
  const box = new Float32Array([-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]);
  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
  ]);
  const groups = {};
  for (const p of W.parts) {
    if (p.cl === CL.NEAR || p.cl === CL.DETAIL || p.cl === CL.TINY || (Math.min(p.hy, p.hz) < 0.025 && p.L < 1))
      continue;
    if (Math.abs(p.c[0] - home[0]) > half || Math.abs(p.c[2] - home[2]) > half || p.shape === SHAPE.PEBBLE) continue;
    if (p.track && Math.abs(p.s - (CROSS.s0 - 40)) > 90) continue;
    (groups[fam(p)] ||= []).push(p);
  }
  const meshes = Object.entries(groups).map(([k, list]) => {
    const xf = new Float32Array(list.length * 12);
    list.forEach((p, i) => {
      const f = p.deckPitch ? 0.6 : 1;
      xf.set(
        [...p.ax.map((v) => (v * p.L) / 2), ...p.ay.map((v) => v * p.hy * f), ...p.az.map((v) => v * p.hz), ...p.c],
        i * 12,
      );
    });
    return { positions: box, indices: idx, transforms: xf, ...P.bake(k) };
  });
  //
  const by = {},
    keys = new Map();
  for (const m of W.meshes.values()) {
    const o = keys.get(m.key);
    if (m.i.length && (!o || (m.key[0] === 't' ? m.lod > o.lod : m.lod < o.lod))) keys.set(m.key, m);
  }
  const name = {
    [MAT.RAIL]: 'rail',
    [MAT.BALLAST]: 'ballast',
    [MAT.MASONRY]: 'masonry',
    [MAT.SOIL]: 'soil',
    [MAT.MOUTH]: 'roof',
  };
  for (const m of keys.values()) {
    const map = {};
    for (let t = 0; t < m.i.length; t += 3) {
      const k = name[m.v[m.i[t] * 16 + 8]] || 'masonry',
        g = (by[k] ||= { p: [], i: [] });
      const mm = (map[k] ||= new Map());
      for (let j = 0; j < 3; j++) {
        const v = m.i[t + j];
        let q = mm.get(v);
        if (q === undefined) {
          q = g.p.length / 3;
          mm.set(v, q);
          g.p.push(m.v[v * 16], m.v[v * 16 + 1], m.v[v * 16 + 2]);
        }
        g.i.push(q);
      }
    }
  }
  for (const k in by)
    meshes.push({ positions: new Float32Array(by[k].p), indices: new Uint32Array(by[k].i), ...mat(k) });
  return { meshes, probes: [] };
}

function windsOf(ctx) {
  const w = ctx.physics?.wind;
  let v = L.WIND || [1, 0, 1];
  try {
    let sp = 3.5,
      d = [v[0], v[2]];
    const q = typeof w === 'function' ? w(0) : w;
    if (Array.isArray(q) || ArrayBuffer.isView(q)) return Array.from(q.length === 2 ? [q[0], 0, q[1]] : q).slice(0, 3);
    if (q && typeof q === 'object') {
      if (q.mean?.length === 3) return Array.from(q.mean);
      sp = q.speed ?? q.strength ?? sp;
      const dd = q.direction || q.dir;
      if (dd) d = dd.length === 3 ? [dd[0], dd[2]] : [dd[0], dd[1]];
      if (q.velocity) return Array.from(q.velocity).slice(0, 3);
    }
    const l = Math.hypot(d[0], d[1]) || 1;
    return [(d[0] / l) * sp, 0, (d[1] / l) * sp];
  } catch {
    return [1, 0, 3];
  }
}

async function prepare(ctx) {
  const t0 = performance.now();
  const P = await loadPalette();
  const frame = ctx.param('worksframe', SWITCH.frame),
    timber = ctx.param('workstimber', SWITCH.timber);
  const lib = ctx.baking || !timber ? null : loadTimber();
  const mats = ctx.baking
    ? null
    : bakeMaterials(
        ctx.device,
        lib?.then((l) => l?.images),
      );
  if (lib) await lib;
  const B = await build(ctx.terrain, {
    frame,
    timber,
    stone: ctx.param('workstone', SWITCH.stone),
    track: ctx.param('workstrack', SWITCH.track),
    great: ctx.param('worksgreat', 1),
    ref: ctx.quality === 'ref',
    noPebbles: !!ctx.baking,
    yield: () => new Promise((r) => setTimeout(r, 0)),
  });
  const { W, E, LS } = B;
  ctx.contributePhysics?.(E.great ? greatPhysics(E, contribute(E, W)) : contribute(E, W));
  const r3 = (p) => p.map((v) => +v.toFixed(3));
  ctx.works = {
    footprintAt: footprint(W, E, B.line),
    anchors: (({ stoveRadius, ...a }) => a)({ ...E.anchors, ...W.anchors }),
    stoveRadius: W.anchors.stoveRadius,
    deck: { ...E.deck, up: E.deck.top, drop: -E.deck.top },
    members: E.members.map((m) => {
      const d = [m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]],
        n = Math.hypot(...d) || 1,
        a = r3(m.a);
      return {
        a,
        b: r3(m.b),
        size: +m.size.toFixed(3),
        kind: m.kind,
        origin: a,
        axis: d.map((v) => +(v / n).toFixed(4)),
        up: r3(m.up || [0, 1, 0]),
        seed: m.seed ?? 0.5,
      };
    }),
    bents: E.bents.map((b) => ({ ...b })),
    truss: {
      s0: TRUSS.s0,
      s1: TRUSS.s1,
      top: E.truss.top,
      bottom: E.truss.bot,
      halfGauge: TRUSS.halfGauge,
      panels: TRUSS.panels,
      chordWidth: E.truss.chordWidth,
    },
    capHangers:
      W.frame && !W.frame.old && W.frame.sOf
        ? W.parts
            .filter((p) => p.role === 'cap' && p.mat === MAT.WOOD && W.frame.uOf(p.c) > -2.5)
            .map((p) => {
              const s = W.frame.sOf(p.c),
                end = Math.max(W.frame.lOf(p.o), W.frame.lOf(p.o.map((v, k) => v + p.ax[k] * p.L)));
              return { s, p: E.C(s, Math.min(end - 0.08, 1.95), W.frame.uOf(p.c) - p.hy + 0.02) };
            })
        : null,
    tower: E.tower,
    ledges: E.ledges,
    footings: E.footings,
    solids: E.solids,
    track: {
      s0: B.line[0],
      s1: B.line[1],
      gauge: L.RAIL_GAUGE,
      railLength: 10.0584,
      ballastHalf: BALLAST_HALF,
      open: E.ballastGap,
      /*                                              */
      railAt: (s, side = 1) => {
        const ph = JOINT_PHASE[side > 0 ? 1 : 0],
          k = Math.floor((s - ph) / RAIL_LEN),
          s0 = k * RAIL_LEN + ph;
        return {
          s0,
          s1: s0 + RAIL_LEN,
          origin: L.trackAt(s0, side * RAIL_C, -0.06),
          axis: Array.from(L.trackTangent(s)),
          seed: hash1(k * 2 + (side > 0 ? 1 : 0)),
        };
      },
    },
    ...(LS.info || {}),
  };
  if (E.great) greatExport(E, ctx.works);
  if (E.great) chasmWild(ctx, W, E);
  if (E.great && !ctx.baking) {
    try {
      ctx.works.cableRun = __cableRun(W, E, MAT.WOOD, CL.FARONLY);
    } catch (e) {
      console.warn('cable run:', e);
    }
  }
  return { ...B, P, mats, cpuMs: performance.now() - t0 };
}

export default {
  name: 'works',
  async init(ctx) {
    const B = await prepare(ctx),
      { W, E, wx, P, mats } = B;
    const out = {
      bakeInput: () => bakeInput(W, P),
      info: {
        ...wx.stats,
        parts: W.parts.length,
        cpuMs: Math.round(B.cpuMs),
        line: B.line,
        detail: W.detail,
        damaged: W.damaged,
      },
    };
    if (ctx.baking) return out;
    W.sAt([0, 0, 0]);
    wearTrack(ctx, B);
    let lib = '',
      core = '',
      mask = 0,
      fams = [];
    if (P.lib?.matWGSL) ({ mask, fams } = adaptMask(P.lib, ctx, ctx.param('worksmat', ADAPT)));
    try {
      if (P.lib?.matWGSL && ctx.param('workslib', 1)) {
        let c = '';
        if (mask === 1)
          try {
            c = P.lib.matWGSL(ctx, ['rail']);
            if (!/fn matTrackIn/.test(c)) c = '';
          } catch {
            c = '';
          }
        if (!c) c = P.lib.matWGSL(ctx, fams);
        if (/fn shadeSurf/.test(c) && /fn surf/.test(c) && /gn: vec3f/.test(c) && /trans: vec3f/.test(c)) {
          lib = c;
          core = fams.length ? P.lib.matWGSL(ctx, []) : c;
        }
      }
    } catch {
      lib = '';
    }
    const R = buildRenderer(
      ctx,
      W,
      mats.view,
      wx,
      { d: W._lut.d, sun: [L.SUN_DIR[0], 0, L.SUN_DIR[2]] },
      { A: P.A, lib, core, mask, lod: ctx.param('workslod', 1), timber: !!timberLib()?.images && !W.frame?.tone },
    );
    const wires = addWires(ctx, W.wires);
    //
    if (ctx.features?.startEarly && ctx.track && !ctx.engine?.isolate && !ctx.query?.has('nooverlap'))
      ctx.track(mats.ready);
    else await mats.ready;
    out.info.draw = R.stats;
    if (ctx.param('worksspread', 0)) {
      out.members = wx.mem;
      out.spread = () => out.traceInput().then(() => W.spread);
    }
    let traced;
    out.traceInput = () =>
      (traced ||= Promise.resolve(mats.ready)
        .then(() => traceMeshes(ctx, W, R, P))
        .then((r) => ((out.info.trace = W.traceStats), r))
        .catch((e) => {
          console.warn('works trace', e?.message || e);
          return bakeInput(W, P);
        }));
    const U = R.ubuf;
    U[3] = ctx.param('worksflex', 1);
    U[4] = E.RD[0];
    U[6] = E.RD[2];
    let pxm = 1300;
    const hook = () => {
      const d = R.dr.draw;
      if (d && !R.hooked) {
        R.hooked = 1;
        R.dr.draw = (p, v) => {
          if (v.kind === 'main' && v.pxScale && Math.abs(v.pxScale - pxm) > 1) {
            pxm = v.pxScale;
            U[15] = pxm;
            if (ctx.quality !== 'ref') U[23] = (KB * pxm) / 1300;
            ctx.device.queue.writeBuffer(R.ubo, 0, U);
          }
          d(p, v);
        };
      }
    };
    U[5] = (W.frame?.track ? 1 : 0) + (W.frame?.tone && !W.frame.old ? 2 : 0);
    U[11] = ctx.param('worksgain', 1);
    U[15] = pxm;
    U[23] = ctx.quality === 'ref' ? 1e5 : KB;
    const prevTab = new Float32Array(FLEX_MAX * 4),
      curTab = new Float32Array(FLEX_MAX * 4);
    const grab = (tab, o, dec, n) => {
      for (let i = 0; i < n; i++) {
        const j = i * dec * 4;
        o[i * 4] = tab[j] || 0;
        o[i * 4 + 1] = tab[j + 1] || 0;
        o[i * 4 + 2] = Math.min(1, Math.abs(tab[j + 3] || 0) * 0.2);
      }
    };
    out.lateInit = () => {
      hook();
      U.set(windsOf(ctx), 12);
    };
    out.update = (t, fr) => {
      hook();
      const prev = fr?.prevT ?? t;
      U[7] = t;
      U[8] = prev;
      U[3] = ctx.param('worksflex', 1);
      U[11] = ctx.param('worksgain', 1);
      const ph = ctx.physics,
        D = ph?.core?.meta?.deck;
      if (D && D.count > 1) {
        const dec = Math.ceil(D.count / FLEX_MAX),
          n = Math.floor((D.count - 1) / dec) + 1;
        U[0] = D.s0;
        U[1] = 1 / (D.ds * dec);
        U[2] = n;
        if (U[3] > 0) {
          const mask = ph.MASK?.deck ?? 8;
          {
            ph.core.evaluate(Math.max(0, prev), mask);
            grab(ph.core.out.deck, prevTab, dec, n);
            ph.core.evaluate(t, mask);
            grab(ph.core.out.deck, curTab, dec, n);
            if (ph.t === t) ph.t = NaN;
          }
          U.set(curTab, UHEAD);
          U.set(prevTab, UHEAD + FLEX_MAX * 4);
        }
        if (ctx.train?.state)
          for (const [tt, o] of [
            [t, 16],
            [prev, 24],
          ]) {
            const q = ctx.train.state(tt);
            U[o] = q.s;
            U[o + 1] = q.speed;
          }
      }
      ctx.device.queue.writeBuffer(R.ubo, 0, U);
    };
    if (R.tx.any) out.prepare = (e, fr) => R.tx.prepare(e, fr);
    out.dispose = () => {
      R.dispose();
      wires?.dispose();
      mats.tex.destroy();
    };
    return out;
  },
};
