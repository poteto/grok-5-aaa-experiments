import {
  makeSites,
  Placer,
  frameFor,
  occupancy,
  SWAY,
  reefField,
  prominence,
  visibility,
  traceStats,
  cameraSamples,
  screenOf,
} from './placement.js';
import { planWhips, buildWhips } from './whip.js';
import { catalogue, Variants, stamp } from './variants.js';
import { localGround, holdfast, contactAO } from './ground.js';
import { whipMat, WHIP_COLORS, FAMILIES } from './materials.js';
import { dendroShape, fanShape } from './reshape.js';
export { shaders } from './shaders.js';
import { SWELL_DIR } from '../core/surge.js';
import { auditMantaClearance } from '../core/place.js';
import * as RT from '../core/runtime.js';
import { registerClasses } from './motion-classes.js';
import { MeshB, add, sub, mad, dot, norm, len, mix3, clamp, sstep, qRot, qConj, UP, TAU } from './util.js';

const HEROES = [
  [
    ['fan', 1.7],
    ['dendro', 0.45],
    ['crinoid', 1],
    ['dendro', 0.3],
  ],
  [
    ['fan', 1.4],
    ['fan', 0.6],
    ['dendro', 0.4],
  ],
  [
    ['whip', 1.3],
    ['dendro', 0.45],
    ['dendro', 0.3],
  ],
  [
    ['dendro', 0.6],
    ['dendro', 0.42],
    ['fan', 0.6],
    ['dendro', 0.3],
  ],
  [
    ['fan', 1.2],
    ['dendro', 0.42],
  ],
  [
    ['dendro', 0.55],
    ['dendro', 0.4],
    ['dendro', 0.28],
  ],
  [
    ['fan', 1.0],
    ['dendro', 0.4],
    ['crinoid', 1],
  ],
];

import { habitat } from '../../reef/lib/habitat.js';
import { outlineGuard } from '../../reef/lib/habitat.js';
const TOTAL = 44;
const FILL = [
  [
    ['fan', 1.2],
    ['dendro', 0.58],
    ['dendro', 0.4],
  ],
  [
    ['dendro', 0.7],
    ['dendro', 0.52],
    ['crinoid', 1],
    ['dendro', 0.38],
  ],
  [
    ['fan', 0.9],
    ['fan', 0.55],
    ['dendro', 0.48],
  ],
  [
    ['whip', 1.2],
    ['dendro', 0.55],
  ],
  [
    ['dendro', 0.68],
    ['fan', 0.7],
    ['dendro', 0.5],
    ['dendro', 0.36],
  ],
  [
    ['fan', 1.0],
    ['dendro', 0.56],
    ['crinoid', 1],
  ],
  [
    ['dendro', 0.64],
    ['whip', 1.0],
    ['dendro', 0.44],
  ],
];
const CAP = { crinoid: 5, whip: 1, fan: 3 };
const FAN_FILL = FILL.filter((g) => g[0][0] === 'fan');
const FILL_DIST = [3.5, 22];
const APART = 2.6;

const ORG = {
  fan: { r: 0.85, c: 0.5, lod: [6, 20] },
  dendro: { r: 0.8, c: 0.5, lod: [6, 13] },
  whip: { r: 0.8, c: 0.4, lod: [5, 14] },
  crinoid: { r: 0.25, c: 0.08, lod: [3, 9] },
};

const FOOT = { fan: ['fan.axis.', 2.0, 2.2, 0.05, 0.3, 20], dendro: ['dendro.trunk.', 1.6, 1.4, 0.1, 0.5, 25] };
const WHIP_MIN_DIST = 6;
const CRINOID_MIN_DIST = 9;

const fanSeat = (c, fr) => (fr.inPlane >= 0.45 || c.normal[1] >= 0.5) && dot(fr.up, c.normal) > 0.55;
const isLow = (k) => k === 'crinoid';

const seedOf = (ctx) => ctx.engine.rng('soft.corals.variants').int(0, 2 ** 31);

export function preload(ctx) {
  if (ctx.options && ctx.options.coralNoPreload) return null;
  const seed = seedOf(ctx);
  const url = new URL('./gen.worker.js', import.meta.url);
  const seen = new Map();
  const queue = catalogue()
    .map((s) => {
      const k = [s.kind, s.size, s.lean, s.near].join(),
        n = seen.get(k) || 0;
      seen.set(k, n + 1);
      return { s, n };
    })
    .sort((a, b) => a.n - b.n)
    .map((q) => q.s);
  const pending = new Map(),
    done = new Map();
  for (const s of queue) pending.set(s.id, new Promise((r) => done.set(s.id, r)));
  const nW = clamp((globalThis.navigator && navigator.hardwareConcurrency) || 4, 2, 4);
  let live = 0;
  const drain = () => {
    while (queue.length) done.get(queue.shift().id)(null);
  };
  for (let i = 0; i < nW; i++) {
    let w;
    try {
      w = new Worker(url, { type: 'module' });
    } catch {
      continue;
    }
    live++;
    let cur = null;
    const stop = () => {
      w.terminate();
      if (--live === 0) drain();
    };
    const next = () => {
      cur = queue.shift();
      if (cur) w.postMessage({ spec: cur, seed });
      else stop();
    };
    w.onmessage = (e) => {
      done.get(cur.id)(e.data);
      next();
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      console.warn('soft: coral worker failed', e.message);
      if (cur) done.get(cur.id)(null);
      stop();
    };
    next();
  }
  if (!live) drain();
  return { seed, pending };
}

function surgeAxis(ctx, kit, place) {
  const ax = (kit && kit.surgeAxis) || (place && place.surgeAxis);
  if (ax && Number.isFinite(ax[0]) && Number.isFinite(ax[1]) && Math.hypot(ax[0], ax[1]) > 1e-6)
    return norm([ax[0], 0, ax[1]]);
  const w = ctx.shared && ctx.shared.water;
  const fn = w && (w.surgeDisplacement || w.surfaceSurge || w.surgeVelocity);
  if (typeof fn === 'function') {
    let xx = 0,
      xz = 0,
      zz = 0;
    const D = ctx.layout.DURATION;
    for (const p of [0, 0.25, 0.5, 0.75].map((f) => ctx.layout.cameraAt(f * D).position)) {
      for (let i = 0; i < 72; i++) {
        let v;
        try {
          v = fn.call(w, p, (i / 72) * D);
        } catch (e) {
          v = null;
        }
        if (!v) continue;
        const x = v[0] ?? v.x ?? 0,
          z = v[2] ?? v.z ?? 0;
        xx += x * x;
        xz += x * z;
        zz += z * z;
      }
    }
    if (xx + zz > 1e-10) {
      const a = 0.5 * Math.atan2(2 * xz, xx - zz);
      return [Math.cos(a), 0, Math.sin(a)];
    }
  }
  return norm([SWELL_DIR[0], 0, SWELL_DIR[1]]);
}

export async function build(ctx, kit, place, pre) {
  const t0 = performance.now();
  registerClasses();
  const { engine, layout } = ctx;
  const rng = engine.rng('soft.corals');
  const surgeDir = surgeAxis(ctx, kit, place);
  const stats = { counts: {}, items: [], rejects: {}, preloaded: 0, waitMs: 0 };
  const HB = habitat(ctx.shared.reefHabitat);
  const V = new Variants(seedOf(ctx), pre && pre.seed === seedOf(ctx) ? pre.pending : null);
  stats.preloaded = V.pending.size;
  const only = ctx.options.coralOnly;
  const allowed = (k) => k !== 'whip' && (!only || only.includes(k));
  traceStats.rays = 0;
  traceStats.steps = 0;
  const sites = makeSites(ctx, place, rng, surgeDir);
  const placer = new Placer(ctx, place, sites, kit);
  const F = sites.F;
  const path = cameraSamples(layout, 48);
  const tSites = performance.now();
  const rej = (why) => {
    stats.rejects[why] = (stats.rejects[why] || 0) + 1;
  };
  const placed = [];
  const screenGap = (a, b) => {
    let g = Infinity;
    for (const cam of sites.cams) {
      const p = screenOf(cam, a),
        q = screenOf(cam, b);
      if (p[2] < 0.5 || q[2] < 0.5 || Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(q[0]), Math.abs(q[1])) > 1.1)
        continue;
      g = Math.min(g, Math.hypot((p[0] - q[0]) * 1.6, p[1] - q[1]));
    }
    return g;
  };
  const closeBy = (e, pos) => len(sub(e.pos, pos)) < 4 || screenGap(e.pos, pos) < 0.6;
  const repeatCost = (q, pos) => {
    let k = 0;
    for (const e of placed) {
      if (e.kind !== q.kind || !e.v) continue;
      if (e.v.id === q.id) {
        if (len(sub(e.pos, pos)) < 3.5) return Infinity;
        k += screenGap(e.pos, pos) < 0.5 ? 6 : 0.5;
      } else if (e.v.form && e.v.form === q.form && closeBy(e, pos)) k += 3;
    }
    return k;
  };
  const tooClose = (pos, sz) => path.some((q) => len(sub(q.p, pos)) < 1.6 + sz * 2.6);
  const second = ctx.shared.physicsBodies?.[0],
    clearM = outlineGuard(ctx.layout, second ? (t) => second(t)?.pos : null);
  const tryAt = async (kind, size, c, scales, o = {}) => {
    if (
      (kind === 'whip' && c.camD < WHIP_MIN_DIST) ||
      (kind === 'fan' && (c.camD < 6 || (stats.counts.fan || 0) >= 2)) ||
      (kind === 'crinoid' && c.camD < 6)
    ) {
      rej('near');
      return null;
    }
    if ((kind === 'fan' || kind === 'whip' || size > 0.6) && clearM(c.pos[0], c.pos[1], c.pos[2], size * 0.6) < size) {
      rej('outline');
      return null;
    }
    const jitter = o.jit ?? (kind === 'fan' ? fanJitter(sites.cams, c.pos, surgeDir) : 0),
      yaw = rng.next() * TAU;
    const fr = frameFor(kind, c, surgeDir, jitter, yaw);
    if (kind === 'fan' && !fanSeat(c, fr)) {
      rej('fanWall');
      return null;
    }
    const why0 = placer.quick(kind, isLow(kind) ? 0.2 : size * scales[scales.length - 1], c.pos, fr);
    if (why0) {
      rej(why0);
      return null;
    }
    for (const sc of scales) {
      const sz = size * sc;
      if (kind === 'dendro' && tooClose(c.pos, sz)) {
        rej('near');
        continue;
      }
      let spot;
      if (kind === 'whip') {
        const wo = whipOpts(F, c.pos, fr, c.normal, surgeDir, sz, o.hero);
        const plan = planWhips(rng, wo);
        if (plan.length < 2) {
          rej('reef');
          return null;
        }
        const S = [];
        for (const w of plan) for (let i = 2; i < w.pts.length; i += 3) S.push(...w.pts[i], 1);
        spot = { plan, wo, pts: occupancy(S, c.pos, fr.rot, 1), cell: 0.1 };
      } else {
        const v = await chooseVariant(V, kind, sz, fr, o.far ? 99 : c.camD, (q) => repeatCost(q, c.pos));
        if (!v) {
          rej('repeat');
          return null;
        }
        const scale = sz / v.size;
        spot = { v, scale, pts: occupancy(v.samples, c.pos, fr.rot, scale), cell: v.cell * scale };
      }
      const why = placer.test(kind, sz, c.pos, spot.pts, spot.cell, {
        rot: fr.rot,
        noReef: kind === 'whip',
        tight: o.group !== undefined,
        group: o.group,
      });
      if (!why) return { ...spot, c, fr, size: sz, pos: c.pos.slice(), normal: c.normal };
      rej(why);
      if (why === 'anchor' || why === 'seat' || why === 'cam' || why === 'sight') return null;
    }
    return null;
  };
  const pick = async (kind, size, list, merit, limit, o = {}, bound = null) => {
    const ranked = [];
    if (bound) {
      const upper = [];
      for (const c of list) {
        if (c.used) continue;
        const b = bound(c);
        if (b > 0) upper.push([b, c]);
      }
      upper.sort((a, b) => b[0] - a[0]);
      let cut = 0,
        merited = 0;
      for (const [b, c] of upper) {
        if (b < cut || merited > limit * 6) break;
        merited++;
        const s = merit(c);
        if (s > 0) {
          ranked.push([s, c]);
          if (ranked.length >= limit && ranked.length % 8 === 0) {
            ranked.sort((x, y) => y[0] - x[0]);
            cut = ranked[limit - 1][0];
          }
        }
      }
    } else
      for (const c of list) {
        if (c.used) continue;
        const s = merit(c);
        if (s > 0) ranked.push([s, c]);
      }
    ranked.sort((a, b) => b[0] - a[0]);
    const passes = isLow(kind) ? [[1]] : [[1, 0.85], [0.72]];
    for (const scales of passes) {
      for (let i = 0; i < Math.min(limit, ranked.length); i++) {
        const r = await tryAt(kind, size, ranked[i][1], scales, o);
        if (r) return r;
      }
    }
    return null;
  };
  let itemMs = 0,
    groupN = 0;
  const env = { kit, rng, V, F, surgeDir, path };
  const reshape = (kind, spot, group) => {
    const make = kind === 'dendro' ? dendroShape : kind === 'fan' ? fanShape : null;
    if (!make) return;
    const src = spot.v.samples,
      q = [0, 0, 0];
    let tries = [
      [0, 1],
      [1, 1],
      [2, 0.7],
      [3, 0.45],
    ];
    if (kind === 'fan') {
      const H = spot.v.size,
        inv = qConj(spot.fr.rot),
        eyes = [];
      for (let i = 0; i < path.length; i += 4) {
        const d = sub(path[i].p, spot.pos),
          l = len(d);
        if (l < 20) eyes.push([qRot(inv, d).map((c) => c / l), 1 / l]);
      }
      const facing = (S) => {
        let f = 0;
        for (const x of [-0.6, -0.3, 0.3, 0.6])
          for (const y of [0.4, 0.7]) {
            const n = norm(S.nrm(x * H, y * H, 0, [0, 0, 1], [0, 0, 0]));
            for (const [d, w] of eyes) f += w * Math.abs(dot(n, d));
          }
        return f;
      };
      tries = [0, 1, 2, 3]
        .map((s) => [facing(make(spot.v, spot.pos, s, 1)), s])
        .sort((a, b) => b[0] - a[0])
        .map((e) => [e[1], 1]);
      tries.push([tries[0][0], 0.5]);
    }
    for (const [salt, k] of tries) {
      const S = make(spot.v, spot.pos, salt, k),
        dst = new Float32Array(src.length);
      for (let i = 0; i < src.length; i += 4) {
        S.map(src[i], src[i + 1], src[i + 2], q);
        dst[i] = q[0];
        dst[i + 1] = q[1];
        dst[i + 2] = q[2];
        dst[i + 3] = src[i + 3];
      }
      const pts = occupancy(dst, spot.pos, spot.fr.rot, spot.scale);
      if (!placer.test(kind, spot.size, spot.pos, pts, spot.cell, { rot: spot.fr.rot, tight: true, group })) {
        spot.shape = S;
        spot.shaped = pts;
        return;
      }
    }
  };
  const place1 = (kind, color, spot, group, o = {}) => {
    reshape(kind, spot, group);
    spot.c.used = true;
    const tb = performance.now();
    const res = buildItem(env, kind, color, spot, o);
    itemMs += performance.now() - tb;
    const org = res.org,
      reach = org.radius * org.scale * 1.5 + 0.2;
    if (place.mantaDist(org.centerW) - reach - 1.0 < 1.5) {
      const v = auditMantaClearance(
        { skel: kit.skel, meshes: kit.meshes, orgs: [org], toWorld: (q, p) => kit.toWorld(q, p) },
        place,
      );
      if (v.length) {
        discard(kit, org);
        rej('post_manta');
        return false;
      }
    }
    placer.take(spot.pos, spot.shaped || spot.pts, spot.cell, group);
    if (spot.v) V.use(spot.v);
    placed.push({ kind, color, pos: spot.pos, size: spot.size, v: spot.v, group });
    stats.counts[kind] = (stats.counts[kind] || 0) + 1;
    stats.items.push({
      kind,
      color,
      size: +spot.size.toFixed(2),
      pos: spot.pos.map((q) => +q.toFixed(2)),
      group,
      ...res.info,
      ...(o.info ? { hero: o.info } : {}),
    });
    return true;
  };
  const groups = [];
  const familyFor = (c) => {
    let best = 0,
      bs = Infinity;
    FAMILIES.forEach((f, i) => {
      if (f.accent && groups.length) return;
      let k = (f.accent ? -2 : 0) + rng.next() * 0.5;
      for (const g of groups)
        if (g.fam === i) k += 1 + (len(sub(g.lead.pos, c.pos)) < 10 || screenGap(g.lead.pos, c.pos) < 1 ? 5 : 0);
      if (k < bs) {
        bs = k;
        best = i;
      }
    });
    return best;
  };
  const colorFor = (g, kind) => {
    const list = FAMILIES[g.fam][kind];
    let best = list[0],
      bs = Infinity;
    for (const col of list) {
      const k = g.members.filter((m) => m.kind === kind && m.color === col).length;
      if (k < bs) {
        bs = k;
        best = col;
      }
    }
    return best;
  };
  const extent = (kind, size) => (isLow(kind) ? ORG[kind].r * size : kind === 'fan' ? size * 0.45 : size * 0.5);
  const fanOverlap = (a, ha, b, hb) => {
    if (len(sub(a, b)) < (ha + hb) * 0.7) return 1;
    let o = 0,
      w = 0;
    for (const cam of sites.cams) {
      const p = screenOf(cam, mad(a, UP, ha * 0.5)),
        q = screenOf(cam, mad(b, UP, hb * 0.5));
      if (p[2] < 0.5 || q[2] < 0.5 || Math.abs(p[0]) > 1.2 || Math.abs(p[1]) > 1.2) continue;
      const g = (Math.hypot((p[0] - q[0]) * cam.tx, (p[1] - q[1]) * cam.ty) * p[2]) / ((ha + hb) * 0.6);
      w += 1 / p[2];
      if (g < 0.8) o += 1 / p[2];
    }
    return w ? o / w : 0;
  };
  const veil = (pos, size) =>
    placed.reduce((m, e) => (e.kind === 'fan' ? Math.max(m, fanOverlap(e.pos, e.size, pos, size)) : m), 0);
  const gapTo = (pos) => {
    let d = 99;
    for (const g of groups)
      for (let i = 0; i < g.members.length; i++) d = Math.min(d, len(sub(g.members[i].spot.pos, pos)) * (i ? 1.3 : 1));
    return d;
  };
  const seat = (g, kind, spot, o) => {
    const color = colorFor(g, kind);
    if (!place1(kind, color, spot, g.id, o)) return false;
    g.members.push({ kind, color, spot });
    return true;
  };
  const memberMerit = (g, kind, c) => {
    if ((kind === 'whip' && c.camD < WHIP_MIN_DIST) || (kind === 'crinoid' && c.camD < CRINOID_MIN_DIST)) return 0;
    if (c.seenG === undefined)
      c.seenG = g.cams.length ? visibility(F, g.cams, mad(mad(c.pos, c.normal, 0.15), UP, 0.15), null, false).vis : 0;
    return kindMerit(kind, c, 0.3, 0, 0.7) * (0.1 + 3 * c.seenG);
  };
  const addMember = async (g, kind, size) => {
    const host = g.members[rng.next() < 0.6 ? 0 : Math.floor(rng.next() * g.members.length)];
    const want =
      (extent(host.kind, host.spot.size) + extent(kind, size)) *
      (kind === 'fan' || host.kind === 'fan' ? rng.range(1.3, 1.8) : rng.range(1.2, 2.2));
    const spot = await pick(
      kind,
      size,
      g.around,
      (c) => {
        const d = len(sub(c.pos, host.spot.pos));
        if (d > want * 2.2 + 0.4 || placed.some((e) => e.group !== g.id && len(sub(e.pos, c.pos)) < 1.6)) return 0;
        if (kind === 'fan' && veil(c.pos, size) > 0.4) return 0;
        const dirw =
          0.7 + 0.3 * Math.abs(Math.cos(Math.atan2(c.pos[2] - g.lead.pos[2], c.pos[0] - g.lead.pos[0]) - g.side));
        let line = 1;
        for (const m of g.members) {
          const k = m.kind === 'fan' || kind === 'fan' ? 0.9 : 0.6;
          if (fanOverlap(m.spot.pos, m.spot.size * k, c.pos, size * k) > 0.5) {
            line = k > 0.6 ? 0.15 : 0.4;
            break;
          }
        }
        return memberMerit(g, kind, c) * dirw * line * Math.exp(-(((d - want) / (0.6 * want + 0.25)) ** 2));
      },
      kind === 'fan' ? 14 : 8,
      { group: g.id, far: g.far },
    );
    return !!spot && seat(g, kind, spot, {});
  };
  const startGroup = async (kind, spot, rest, o = {}) => {
    const g = { id: groupN++, lead: spot, fam: familyFor(spot.c), members: [], side: rng.next() * TAU, far: !!o.far };
    if (!seat(g, kind, spot, o)) return null;
    groups.push(g);
    const e0 = extent(kind, spot.size);
    g.around = sites.around(spot.c, Math.max(0.15, e0 * 0.6), e0 + 1.7, 32);
    const at = mad(spot.pos, UP, 0.3);
    g.cams = sites.cams
      .map((cam) => [screenOf(cam, at), cam])
      .filter(([s]) => s[2] > 1 && Math.abs(s[0]) < 1 && Math.abs(s[1]) < 1)
      .sort((a, b) => a[0][2] - b[0][2])
      .slice(0, 3)
      .map((e) => e[1]);
    const rel = o.want ? Math.max(0.8, spot.size / o.want) : 1;
    for (const [k, size] of rest)
      if (allowed(k) && (stats.counts[k] || 0) < (CAP[k] ?? 99)) await addMember(g, k, isLow(k) ? size : size * rel);
    if (g.members.length < 2 && allowed('dendro') && !(await addMember(g, 'dendro', 0.3))) {
      g.around = g.around.concat(sites.around(spot.c, 0.2, e0 + 2.2, 50));
      await addMember(g, 'dendro', 0.26);
    }
    return g;
  };
  const th = performance.now();
  const heroes = [];
  const heroCands = { fan: [], dendro: [], whip: [] };
  const hcams = sites.cams;
  const HSIZE = { fan: 1.5, dendro: 0.55, whip: 1.2 };
  for (const kind of ['fan', 'dendro', 'whip']) {
    if (!allowed(kind)) continue;
    const size = HSIZE[kind];
    const pre = [];
    for (const c of sites.cand) {
      if (c.rise < 1.2 || (kind === 'whip' && c.camD < WHIP_MIN_DIST + 1)) continue;
      if (kind === 'dendro' && tooClose(c.pos, 0.45)) continue;
      const jit = kind === 'fan' ? fanJitter(hcams, c.pos, surgeDir) : 0;
      const fr = frameFor(kind, c, surgeDir, jit, 0);
      if (kind === 'fan' && !fanSeat(c, fr)) continue;
      const pr = prominence(F, hcams, [mad(c.pos, fr.up, size * 0.6)], size, kind === 'fan' ? fr.fn : null, 1, false);
      if (pr.merit <= 0 || (kind === 'fan' && pr.face < 0.45)) continue;
      const hab =
        (0.6 + 0.4 * c.lip + (kind === 'dendro' ? 0.2 * c.facing : 0)) *
        (0.7 + 0.3 * (c.ao ?? 1)) *
        (0.6 + 0.4 * sstep(0.3, 0.8, c.relH)) *
        HB.soft(c.pos[0], c.pos[2]);
      pre.push({ c, jit, fr, hab, s: pr.merit * hab, per: pr.per });
    }
    pre.sort((a, b) => b.s - a.s);
    const cells = new Set(),
      thinned = [];
    for (const h of pre) {
      const k = Math.floor(h.c.pos[0]) * 65536 + Math.floor(h.c.pos[1]) * 256 + Math.floor(h.c.pos[2]);
      if (cells.has(k)) continue;
      cells.add(k);
      thinned.push(h);
    }
    const chosen = new Set(thinned.slice(0, kind === 'whip' ? 30 : 50));
    for (let i = 0; i < hcams.length; i += 2) {
      const byView = thinned.filter((h) => h.per[i] > 0).sort((a, b) => b.per[i] * b.hab - a.per[i] * a.hab);
      for (const h of byView.slice(0, kind === 'whip' ? 3 : 7)) chosen.add(h);
    }
    for (const h of chosen) {
      if (placer.quick(kind, size * 0.75, h.c.pos, h.fr)) continue;
      if (F.sdf(mad(h.c.pos, h.fr.up, size * 0.5)) < size * 0.15) continue;
      const pr = prominence(
        F,
        hcams,
        heroPoints(kind, size, h.c.pos, h.fr),
        size,
        kind === 'fan' ? h.fr.fn : null,
        kind === 'fan' ? 1.1 : kind === 'whip' ? 0.5 : 0.8,
      );
      if (pr.merit <= 0 || (kind === 'fan' && (pr.face < 0.55 || pr.sil < 0.15))) continue;
      if (kind === 'whip' && pr.sil < 0.2) continue;
      heroCands[kind].push({ c: h.c, pr, jit: h.jit, hab: h.hab });
    }
  }
  stats.heroMs = performance.now() - th;
  if (allowed('dendro')) {
    const win = path.filter((_, i) => i % 3 === 0);
    const size = 0.5,
      pre = [];
    for (const c of sites.cand) {
      if (c.rise < 1.0 || c.camD > 8 || tooClose(c.pos, size)) continue;
      const fr = frameFor('dendro', c, surgeDir, 0, 0);
      const pr = prominence(F, win, [mad(c.pos, fr.up, size * 0.6)], size, null, 1, false);
      if (pr.views >= 3) pre.push({ c, fr, s: pr.merit * pr.views });
    }
    pre.sort((a, b) => b.s - a.s);
    const ranked = [];
    for (const h of pre.slice(0, 36)) {
      if (placer.quick('dendro', size, h.c.pos, h.fr)) continue;
      const pr = prominence(F, win, heroPoints('dendro', size, h.c.pos, h.fr), size, null, 0.8);
      if (pr.merit > 0) ranked.push([pr.merit * pr.views, h, pr]);
    }
    ranked.sort((a, b) => b[0] - a[0]);
    for (const [, h, pr] of ranked.slice(0, 20)) {
      const spot = await tryAt('dendro', size, h.c, [1, 0.9], { hero: true });
      if (
        spot &&
        (await startGroup(
          'dendro',
          spot,
          [
            ['dendro', 0.36],
            ['dendro', 0.27],
          ],
          { hero: true, info: { show: 1, views: pr.views } },
        ))
      ) {
        heroes.push({ kind: 'dendro', sx: pr.sx, sy: pr.sy, pos: spot.pos });
        break;
      }
    }
  }
  const viewCov = new Float32Array(hcams.length);
  let viewRef = 0;
  for (const [[kind, size], ...rest] of HEROES) {
    if (!allowed(kind) || kind === 'whip' || (kind === 'fan' && (stats.counts.fan || 0) >= 2)) continue;
    const ranked = heroCands[kind]
      .filter((h) => !h.c.used && gapTo(h.c.pos) > APART)
      .map((h) => {
        let s = 0;
        for (let i = 0; i < hcams.length; i++) s += h.pr.per[i] / (1 + (viewRef ? (4 * viewCov[i]) / viewRef : 0));
        let k = 1;
        for (const o of heroes) {
          const d = Math.hypot((h.pr.sx - o.sx) * 1.6, h.pr.sy - o.sy);
          k *= 0.2 + 0.8 * sstep(0.15, 0.4, d);
        }
        if (kind === 'fan') k *= 1 - 0.95 * veil(h.c.pos, size);
        return [s * h.hab * k, h];
      })
      .filter((r) => r[0] > 0)
      .sort((a, b) => b[0] - a[0]);
    let done = false;
    for (const scales of [
      [1, 0.9],
      [0.8, 0.7],
    ]) {
      for (let i = 0; i < Math.min(20, ranked.length) && !done; i++) {
        const h = ranked[i][1];
        if (h.c.used) continue;
        const spot = await tryAt(kind, size, h.c, scales, { jit: h.jit, hero: true });
        if (!spot) continue;
        const info = {
          s: [+h.pr.sx.toFixed(2), +h.pr.sy.toFixed(2)],
          sil: +h.pr.sil.toFixed(2),
          face: +h.pr.face.toFixed(2),
          area: +(h.pr.area * 100).toFixed(2),
        };
        done = !!(await startGroup(kind, spot, rest, { hero: true, info, want: size }));
        if (!done) continue;
        heroes.push({ kind, sx: h.pr.sx, sy: h.pr.sy, pos: spot.pos });
        const norm1 = kind === 'fan' ? 1 : kind === 'whip' ? 2 : 3;
        for (let j = 0; j < hcams.length; j++) viewCov[j] += h.pr.per[j] * norm1;
        if (!viewRef) viewRef = Math.max(...viewCov) || 1;
      }
      if (done) break;
    }
  }
  const seenMid = (pos) =>
    hcams.map((cam) => {
      const [x, y, z] = screenOf(cam, pos);
      return Math.abs(x) < 0.9 && Math.abs(y) < 0.9 ? sstep(3.5, 6, z) * (1 - sstep(10, 20, z)) : 0;
    });
  const load = new Float32Array(hcams.length);
  const occupy = (pos) =>
    seenMid(pos).forEach((w, i) => {
      load[i] += w;
    });
  for (const e of placed) occupy(e.pos);
  const pool = [];
  for (const c of sites.cand) {
    if (c.used || c.camD < FILL_DIST[0] || c.camD > FILL_DIST[1] || c.rise < 1.0) continue;
    const w = seenMid(c.pos),
      sum = w.reduce((x, y) => x + y, 0);
    if (sum > 0.3) pool.push({ c, w, sum });
  }
  pool.sort((x, y) => y.sum - x.sum);
  const cellsSeen = new Set(),
    fillC = [];
  for (const h of pool) {
    if (fillC.length >= 220) break;
    const k = Math.floor(h.c.pos[0]) * 65536 + Math.floor(h.c.pos[1]) * 256 + Math.floor(h.c.pos[2]);
    if (cellsSeen.has(k)) continue;
    cellsSeen.add(k);
    if (place.mantaDist(mad(h.c.pos, UP, 0.25)) < 1.1) continue;
    const pr = prominence(F, hcams, [mad(mad(h.c.pos, h.c.normal, 0.2), UP, 0.2)], 0.45, null, 1);
    h.seen = h.w.map((w, i) => (pr.per[i] > 0 ? w : 0));
    h.sil = 1 + 2 * pr.sil;
    if (h.seen.some((w) => w > 0)) fillC.push(h);
  }
  for (const apart of [APART, APART * 0.7, APART * 0.5]) {
    for (let i = 0, fails = 0; placed.length < TOTAL - 1 && fails < FILL.length; i++) {
      const short = (stats.counts.fan || 0) < placed.length * 0.12 && i % 2 === 0;
      const [[kind, size], ...rest] = short ? FAN_FILL[(i >> 1) % FAN_FILL.length] : FILL[i % FILL.length];
      if (!allowed(kind)) {
        fails++;
        continue;
      }
      const ranked = fillC
        .filter((h) => !h.c.used && (kind !== 'whip' || h.c.camD >= WHIP_MIN_DIST + 1) && gapTo(h.c.pos) > apart)
        .map((h) => {
          let s = 0;
          for (let j = 0; j < hcams.length; j++) s += h.seen[j] / (1 + 0.15 * load[j]);
          return [s * h.sil * (0.5 + kindMerit(kind, h.c, 0.3, 0, 0.8)) * HB.soft(h.c.pos[0], h.c.pos[2]), h.c];
        })
        .sort((x, y) => y[0] - x[0]);
      let done = false;
      for (const [, c] of ranked.slice(0, kind === 'fan' ? 60 : 30)) {
        if (kind === 'fan' && veil(c.pos, size) > 0.5) continue;
        const spot = await tryAt(kind, size, c, [1, 0.8], { far: c.camD > 5 });
        const g =
          spot &&
          (await startGroup(kind, spot, rest.slice(0, Math.max(1, TOTAL - placed.length - 1)), {
            far: true,
            want: size,
          }));
        if (!g) continue;
        for (const m of g.members) occupy(m.spot.pos);
        done = true;
        break;
      }
      fails = done ? 0 : fails + 1;
    }
  }
  for (let round = 0; round < 3 && placed.length < TOTAL - 4 && allowed('dendro'); round++) {
    for (const g of groups) {
      if (placed.length >= TOTAL - 4) break;
      if (g.members.length < 5) await addMember(g, 'dendro', rng.range(0.28, 0.45));
    }
  }
  if (allowed('dendro'))
    for (const e of (layout.STAGING?.events || []).filter(
      (q) => q.kind === 'cover' && q.form === 'coral' && q.position,
    )) {
      const s = F.surface(e.position[0], e.position[2]),
        R = (e.radius || 0.8) * 2;
      if (!s || !Number.isFinite(s.y)) continue;
      const at = [e.position[0], s.y, e.position[2]];
      if (placed.some((q) => q.kind === 'dendro' && len(sub(q.pos, at)) < 1.2)) continue;
      const size = Math.min(e.height || 0.6, 0.65),
        list = sites.around({ pos: at, normal: UP }, 0.01, R, 60);
      const spot = await pick('dendro', size, list, (c) => 1 / (0.4 + len(sub(c.pos, at))), 16, { hero: true });
      if (spot)
        await startGroup(
          'dendro',
          spot,
          [
            ['dendro', size * 0.65],
            ['dendro', size * 0.45],
          ],
          { hero: true, want: size },
        );
    }
  {
    const garden = ctx.shared.physics?.soft?.garden,
      kept = [];
    const room = (p, h) =>
      clearM(p[0], p[1], p[2], 0.6) >= h &&
      !(garden.cams || []).some((c) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < 5);
    const planCalm = (r, o) => {
      if (
        kept.length >= 0 ||
        !o.at ||
        !room(o.at, o.length * 0.75) ||
        kept.some((q) => Math.hypot(q[0] - o.at[0], q[2] - o.at[2]) < 6)
      )
        return [];
      return planWhips(r, {
        ...o,
        count: Math.min(o.count, 11),
        length: o.length * 0.75,
        even: 0.45,
        radius: (o.radius || 0.007) * 1.1,
        archK: 0.9,
      });
    };
    const buildCalm = (e, kind, color, spot, o) => {
      if (kind === 'whip') kept.push(spot.pos);
      return buildItem(e, kind, 'tan', spot, o);
    };
    await garden?.grow(
      ctx,
      { ...env, place },
      {
        whipOpts: (...a) => ({ ...whipOpts(...a), at: a[1] }),
        chooseVariant,
        buildItem: buildCalm,
        discard,
        frameFor,
        occupancy,
        planWhips: planCalm,
        dendroShape,
        fanShape,
        auditMantaClearance,
        WHIP_COLORS: {},
        FAMILIES,
      },
    );
  }
  stats.buildMs = performance.now() - t0;
  stats.waitMs = V.waitMs;
  stats.sitesMs = tSites - t0;
  stats.visMs = sites.visMs;
  stats.visN = sites.visN;
  stats.nCand = sites.cand.length;
  stats.buildItemMs = itemMs;
  stats.surgeDir = surgeDir;
  if (ctx.options.softDebug || ctx.options.capture)
    console.log(
      'corals:',
      JSON.stringify(stats.counts),
      'build',
      stats.buildMs.toFixed(0),
      'ms',
      'pre',
      stats.preloaded,
      'wait',
      stats.waitMs.toFixed(0),
      'sites',
      stats.sitesMs.toFixed(0),
      'vis',
      stats.visMs.toFixed(0),
      stats.visN,
      stats.nCand,
      'hero',
      stats.heroMs.toFixed(0),
      'trace',
      JSON.stringify(traceStats),
      'items',
      itemMs.toFixed(0),
      JSON.stringify(stats.rejects),
      JSON.stringify(stats.items),
    );
  ctx.shared.corals = stats;
  if (ctx.options.herolife !== false) ctx.shared.softSites = { sites, placer };
  return {};
}

function chooseVariant(V, kind, size, fr, camD, cost) {
  if (kind === 'fan') {
    const small = size < 0.85;
    return V.peek((s) => s.kind === 'fan' && !!s.small === small, cost);
  }
  if (kind === 'dendro') {
    const near = camD < ORG.dendro.lod[0] + 1;
    const lean = fr.lean > 0.25 ? 1 : 0;
    return V.peek(
      (s) => s.kind === 'dendro' && (s.near === near || near),
      (s) => (cost ? cost(s) : 0) + (s.lean === lean ? 0 : 2) + (s.near === near ? 0 : 20),
    );
  }
  return V.peek((s) => s.kind === kind, cost);
}

function whipOpts(F, pos, fr, n, surgeDir, size, hero) {
  const org = { pos, rot: fr.rot, scale: 1 };
  const G = localGround(F, org),
    A = localGround(F, org, F.sdf);
  const up = G.toLocal(UP);
  return {
    length: size,
    count: hero ? 9 : 6,
    spreadR: hero ? 0.28 : 0.2,
    up,
    n: G.toLocal(n),
    surge: G.toLocal(surgeDir),
    G,
    free: A.sdf,
    grad: A.grad,
    tropK: 0.6 + 2.5 * (1 - up[1]),
  };
}

function lodsOnPath(path, org) {
  if (!path) return 7;
  const r = org.radius * org.scale * 1.3 + 0.1;
  let lo = 1e9,
    hi = 0;
  for (const c of path) {
    const d = Math.max(len(sub(c.p, org.centerW)) - r * 0.5, 0.3);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  lo *= 0.85;
  hi *= 1.1;
  return (lo < org.lod[0] ? 1 : 0) | (hi >= org.lod[0] && lo < org.lod[1] ? 2 : 0) | (hi >= org.lod[1] ? 4 : 0);
}

function buildItem(env, kind, color, spot, o) {
  const { kit, rng, F, surgeDir, path } = env;
  const { pos, normal: n, fr, size, v } = spot;
  const delay = (((dot(pos, surgeDir) * 0.08) % 1.5) + 1.5) % 1.5;
  const O = ORG[kind];
  if (kind === 'whip') {
    const org = kit.organism({
      pos,
      rot: fr.rot,
      radius: size * O.r,
      center: [0, size * O.c, 0],
      shadow: false,
      lod: O.lod,
      kind,
      swayScale: SWAY.whip,
    });
    const lite = spot.c.camD > 12;
    const c = buildWhips(kit, rng, { ...spot.wo, plan: spot.plan, mat: whipMat(kit, color), delay, lite });
    kit.endOrganism();
    return { info: { whips: c }, org };
  }
  const u = isLow(kind) ? 1 : v.size;
  const camD = spot.c.camD ?? 0;
  const shadow =
    RT.SUPPORTS_SHADOW_PROXY === true &&
    ((kind === 'fan' && size > 0.8 && (o.hero || camD < 10)) ||
      (kind === 'dendro' && size > 0.4 && (o.hero || camD < 10)));
  const org = kit.organism({
    pos,
    rot: fr.rot,
    scale: spot.scale,
    radius: O.r * u,
    center: [0, O.c * u, 0],
    shadow,
    lod: kind === 'dendro' ? [O.lod[0], O.lod[1] * clamp(size / 0.5, 0.7, 1.1)] : O.lod,
    kind,
    swayScale: SWAY[kind],
  });
  const lods = lodsOnPath(path, org);
  const G = localGround(F, org);
  const contact = kind === 'crinoid' ? null : contactAO(G, kind === 'fan' ? 0.18 : v.size * 0.3, 0.6);
  let eye = null;
  if (path && kind === 'dendro') {
    let best = path[0];
    for (const q of path) if (len(sub(q.p, pos)) < len(sub(best.p, pos))) best = q;
    eye = qRot(qConj(fr.rot), sub(best.p, pos)).map((x) => x / spot.scale);
  }
  const calm = kind === 'dendro' && path ? 0.78 + 0.24 * sstep(3.5, 7, camD) : 1;
  const base = stamp(kit, v, { color, delay, lods, shadow, contact, eye, calm, shape: spot.shape });
  if (v.info.foot) {
    const c = G.project([0, 0, 0], UP, 0.1);
    const mat = kit.matIndex.get(FOOT[kind][0] + color);
    const lite = camD > 10;
    const mb = new MeshB();
    const r = v.info.foot,
      [, spread, hk, along, ao, radMM] = FOOT[kind];
    holdfast(mb, G, {
      c,
      n: norm(mix3(G.toLocal(n), G.grad(c, 0.06), 0.5)),
      up: v.info.footDir || UP,
      r,
      spread,
      h: r * hk,
      node: base,
      mat,
      along,
      ramp: kind === 'dendro',
      ao,
      radMM,
      sides: lite ? 8 : 14,
      lite,
      seed: rng.next(),
    });
    mb.emit(kit, mat, { lodMask: 7, shadow: false });
  }
  kit.endOrganism();
  return { info: { v: v.id, lods }, org };
}

function discard(kit, org) {
  org.disabled = true;
  for (const mi of org.meshes) {
    kit.meshes[mi].verts = [];
    kit.meshes[mi].idx = [];
  }
  for (let i = org.nodeStart; i < org.nodeStart + org.nodeCount; i++) {
    const n = kit.skel.nodes[i];
    n.p = org.pos.slice();
    n.radius = 0;
  }
  org.centerW = org.pos.slice();
  org.radius = 0.01;
  org.swayScale = 0;
}

function kindMerit(kind, c, vis, sil, face) {
  const up = c.normal[1];
  let s;
  if (kind === 'fan')
    s =
      (0.3 + sstep(0.1, 0.6, c.slope) * 0.5 + c.lip * 0.5 + (c.kind === 'fan' ? 0.4 : 0)) * (0.25 + 1.5 * face * face);
  else if (kind === 'whip') s = 0.3 + sstep(0.2, 0.7, c.slope) * 0.5 + c.lip * 0.5;
  else if (kind === 'dendro')
    s = 0.2 + sstep(0.1, 0.5, c.slope) * 0.4 + c.lip * 0.6 + c.facing * 0.3 + (c.kind === 'soft' ? 0.3 : 0);
  else s = sstep(0.4, 0.8, up) * (0.3 + c.lip);
  if (kind === 'fan' && up < 0.0) s *= 0.4;
  const high = 0.45 + 0.55 * sstep(0.2, 0.7, c.relH);
  const seen = 0.05 + vis * 2.5 + sil * 3.5;
  return s * seen * sstep(1.0, 3.0, c.rise) * high * (0.6 + 0.4 * (c.ao ?? 1));
}

function fanJitter(cams, pos, surgeDir) {
  let dx = 0,
    dz = 0;
  for (const c of cams) {
    const x = pos[0] - c.p[0],
      z = pos[2] - c.p[2],
      l = Math.hypot(x, z) || 1;
    dx += x / l;
    dz += z / l;
  }
  const l = Math.hypot(dx, dz) || 1;
  let best = 0,
    bs = -1;
  for (let i = -4; i <= 4; i++) {
    const j = i * 0.05,
      cs = Math.cos(j),
      sn = Math.sin(j);
    const fx = surgeDir[0] * cs - surgeDir[2] * sn,
      fz = surgeDir[0] * sn + surgeDir[2] * cs;
    const s = Math.abs(dx * fx + dz * fz) / l - Math.abs(j) * 0.004;
    if (s > bs) {
      bs = s;
      best = j;
    }
  }
  return best;
}

function heroPoints(kind, size, pos, fr) {
  const L =
    kind === 'fan'
      ? [
          [0, 0.4],
          [-0.4, 0.7],
          [0.4, 0.7],
        ]
      : kind === 'whip'
        ? [
            [0, 0.4],
            [0, 0.75],
          ]
        : [
            [0, 0.5],
            [0, 0.85],
          ];
  return L.map(([x, y]) => add(pos, qRot(fr.rot, [x * size, y * size, 0])));
}
