import { cutOf } from '../../scene/b-cut.js';
import { getPool, disposePool } from './pool.js';
import { K, AMP, AXIS, DRIVE, GRID, SIM, FOCUS, BEND, SHOTS, MORE, shotAt, varyStands } from './stage.js';
import { STANDS } from './stands.js';
import { keyOf, pack, unpack, loadStored, fetchStored, holdFlow } from './stored.js';
import { openKept, packKept } from './kept.js';
import { watchCanopy, surface, fetchSeat, loadSeat } from './canopy.js';
import { plan, viewOf, proj } from './place.js';
import { drawWGSL, shadowWGSL } from './shade.js';
import { surgeForm } from '../geolod/film/surge.js';
import { detailMips, DRES } from './detail.js';
import { sampler } from './sim.js';
import { gridOf, solveCfg, measure } from './field.js';
import { bakeBend, HZ } from './respond.js';
import { bendShot } from './bend.js';

const LAYOUT = [
  {
    arrayStride: 32,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
      { shaderLocation: 2, offset: 16, format: 'unorm8x4' },
      { shaderLocation: 3, offset: 20, format: 'unorm8x4' },
      { shaderLocation: 4, offset: 24, format: 'snorm8x4' },
      { shaderLocation: 5, offset: 28, format: 'unorm8x4' },
    ],
  },
];

const weight = (j) => (j.kind === 'bush' ? (j.part.crowns ?? 3) : 1) + (j.part.skirt ? 1 : 0) + (j.lod > 0.6 ? 2 : 0);
const url = (f) => new URL(f, import.meta.url).href;

function frustumPlanes(m, out) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    r0 = r(0),
    r1 = r(1),
    r2 = r(2),
    r3 = r(3);
  const pl = [
    r3.map((v, i) => v + r0[i]),
    r3.map((v, i) => v - r0[i]),
    r3.map((v, i) => v + r1[i]),
    r3.map((v, i) => v - r1[i]),
    r3.map((v, i) => v - r2[i]),
  ];
  for (let k = 0; k < 5; k++) {
    const p = pl[k],
      l = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let j = 0; j < 4; j++) out[k * 4 + j] = p[j] / l;
  }
  return out;
}

let keptAhead = null,
  soon = null;
export function preload(ctx) {
  const o = ctx.options?.surge;
  if (o === false) return null;
  try {
    fetchSeat();
    if (!o?.live) fetchStored();
    getPool().prime([url('./build.worker.js')]);
    if (!o?.fresh && o?.growth !== false) {
      keptAhead = openKept();
      soon = new Map();
      const E = soon;
      keptAhead.then((k) => {
        if (k && soon === E)
          for (const { key, job } of k.jobs) {
            const p = getPool().run(url('./build.worker.js'), job);
            p.catch(() => {});
            E.set(key, p);
          }
      });
    }
  } catch {}
  return null;
}

export function install(ctx) {
  if (ctx.options?.surge !== false) watchCanopy(ctx.engine?.device);
}

let ahead = null,
  begun = null;
export function startEarly(ctx) {
  const opt = ctx.options?.surge;
  if (opt === false || opt?.early === false || !ctx.shared?.reef || begun === ctx.shared) return;
  const p = prepare(ctx);
  p.catch(() => {});
  ahead = { shared: ctx.shared, p };
}

async function prepare(ctx) {
  const { engine } = ctx,
    opt = ctx.options?.surge;
  const O = typeof opt === 'object' && opt ? opt : {};
  (O.shots || []).forEach((s, i) => {
    if (s && SHOTS[i])
      for (const k in s) SHOTS[i][k] = ['grow', 'bend'].includes(k) ? { ...SHOTS[i][k], ...s[k] } : s[k];
  });
  if (O.k) Object.assign(K, O.k);
  const amp = O.amp ?? AMP;
  const cut = cutOf(ctx),
    t0 = performance.now(),
    pool = getPool();
  const camera = (t) => cut.camera(t);
  await loadSeat().catch(() => false);
  const G = surface(ctx, cut);
  const hide = new Set(O.hide || []),
    first = O.stands || varyStands(STANDS);
  const stands = [...first, ...(O.more || MORE).map((q) => ({ ...q, more: true }))]
    .map((q, id) => ({ id, ...q }))
    .filter((s) => !hide.has(s.name) && !s.off);
  const EARLY = 2;
  const cells = gridOf(GRID, cut.canyon.sdf, G.top),
    focus = stands.map((s) => [s.at[0], G.seat(s.at[0], s.at[1]) + 1, s.at[1]]);
  const aim = FOCUS ? FOCUS.map((a) => [a[0], G.seat(a[0], a[1]) + 1, a[1]]) : focus;
  const grids = new Map();
  const cfgs = SHOTS.map((sh) => {
      const g = sh.grid || GRID;
      if (sh.grid && !grids.has(g)) grids.set(g, gridOf(g, cut.canyon.sdf, G.top));
      return solveCfg(
        g,
        sh.grid ? grids.get(g) : cells,
        O.drive || sh.drive || DRIVE,
        { ...SIM, ...(sh.sim || {}), ...(O.sim || {}) },
        AXIS,
        sh,
        sh.focus ? sh.focus.map((a) => [a[0], G.seat(a[0], a[1]) + 1, a[1]]) : aim,
      );
    }),
    fkey = keyOf(cfgs);
  const kept = O.live ? null : await loadStored(fkey);
  const sims = kept || cfgs.map((c) => pool.run(url('./sim.worker.js'), c));
  const views = [];
  SHOTS.forEach((sh, s) => {
    for (let l = 0.25; l < sh.len; l += 0.5) {
      const t = sh.t0 + l;
      views.push({ v: viewOf(camera(t)), shot: s, t, lead: cut.bodies(t)[0] });
    }
  });
  const sun = Array.from(engine.sunDirWater ? engine.sunDirWater() : cut.sun || [0.26, 0.93, -0.24]);
  const early = views.filter((v) => v.shot < EARLY),
    late = views.filter((v) => v.shot >= EARLY),
    popt = { ...(O.plan || {}) };
  const want = O.growth === false ? [] : stands;
  const P = plan(
    G,
    want.filter((q) => !q.more),
    early,
    sun,
    popt,
  );
  if (late.length)
    for (const j of P.jobs) {
      const L = P.look(j.o, j.h, late);
      for (const k in L.per) j.per[k] = L.per[k];
    }
  const more = want.filter((q) => q.more),
    sets = new Map();
  for (const q of more) {
    const k = (q.only || []).join(',');
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k).push(q);
  }
  for (const [k, L] of sets) {
    const V = k ? views.filter((v) => L[0].only.includes(SHOTS[v.shot].id)) : views;
    P.jobs.push(...plan(G, L, V, sun, popt).jobs.map((j) => ({ ...j, more: true })));
  }
  const keyIs = (j, k) => k === j.stand || k === `${j.stand}:${j.clump % 64}`;
  SHOTS.forEach((sh, s) => {
    if (sh.drop) for (const j of P.jobs) if (sh.drop.some((k) => keyIs(j, k))) delete j.per[s];
  });
  P.jobs = P.jobs.filter((j) => Object.keys(j.per).length);
  const t1 = performance.now();
  const jobs = P.jobs.map(({ per, ...j }) => j),
    keptB = O.fresh ? null : await (keptAhead || openKept());
  keptAhead = null;
  const res = jobs.map((j) => (keptB && j.kind === 'fan' ? keptB.get(j) : null)),
    nKept = res.filter(Boolean).length;
  const order = jobs
    .map((_, k) => k)
    .filter((k) => !res[k])
    .sort((a, b) => (jobs[b].kind === 'fan') - (jobs[a].kind === 'fan') || weight(jobs[b]) - weight(jobs[a]) || a - b);
  const mipsP = pool.run(url('./bend.worker.js'), { detail: true }).catch(() => detailMips());
  let E = soon;
  soon = null;
  let nEarly = 0;
  const built = Promise.all(
    order.map((k) => {
      const e = E && keptB ? E.get(keptB.keyOf(jobs[k])) : null;
      if (e) nEarly++;
      return (e || pool.run(url('./build.worker.js'), jobs[k])).then((r) => {
        res[k] = r;
      });
    }),
  );
  let solved = await Promise.all(sims);
  await built;
  E = null;
  if (O.fresh && !kept) solved = unpack(pack(solved, fkey).buffer, fkey);
  const isFan = (_, k) => jobs[k].kind === 'fan',
    keepFan = (_, k) => !!O.keepFans && isFan(_, k),
    fans = O.fresh ? res.filter(keepFan).map((r) => ({ ...r, v: r.v.slice(0) })) : null,
    fits = [];
  const t2 = performance.now();
  let nFit = 0;
  const t3 = performance.now();
  const held = solved.map(holdFlow),
    amb = solved.map((r, s) => sampler(r, held[s]));
  const pick = (t, shot) => {
    if (Number.isInteger(shot) && SHOTS[shot]) return shot;
    let s = 0;
    while (s < SHOTS.length - 1 && t >= SHOTS[s + 1].t0) s++;
    return s;
  };
  const ambient = (p, t, out = [0, 0, 0], shot) => amb[pick(t, shot)](p[0], p[1], p[2], t, out || [0, 0, 0]);
  let vb = 0,
    ni = 0;
  const list = [],
    nodes = [];
  res.forEach((r, j) => {
    if (!r.i.length) return;
    const J = P.jobs[j];
    list.push({
      r,
      j,
      J,
      nn: r.nodes.length,
      v0: vb / 32,
      i0: ni,
      n: r.i.length,
      c: r.fitC || r.c,
      dc: r.c,
      rad: r.r,
      n0: nodes.length,
      info: r.info,
    });
    vb += r.v.byteLength;
    ni += r.i.length;
    for (const n of r.nodes)
      nodes.push({ ...n, clump: J.clump, stand: J.stand, grp: n.grp === undefined ? undefined : j * 100 + n.grp });
  });
  let I = new Uint32Array(Math.max(4, ni)),
    shI = new Uint32Array(Math.ceil(ni / 3) + 3 * list.length + 3);
  let sn = 0;
  for (const it of list) {
    const src = new Uint8Array(it.r.v);
    for (let b = 0; b < src.length; b += 32) {
      const id = src[b + 29] + src[b + 30] * 256 + it.n0;
      src[b + 29] = id & 255;
      src[b + 30] = id >> 8;
    }
    const q = it.r.i;
    for (let k = 0; k < q.length; k++) I[it.i0 + k] = q[k] + it.v0;
    it.s0 = sn;
    for (let k = 0; k < q.length; k += 3)
      if (((k / 18) | 0) % 3 === 0) {
        shI[sn++] = q[k] + it.v0;
        shI[sn++] = q[k + 1] + it.v0;
        shI[sn++] = q[k + 2] + it.v0;
      }
    it.sn = sn - it.s0;
  }
  let verts = list.map((it) => {
    const v = it.r.v;
    it.r = null;
    return v;
  });
  res.length = 0;
  const med = (A, f = 0) => {
    const B = [...A].sort((a, b) => a - b);
    return B.length ? +B[B.length >> 1].toFixed(f) : 0;
  };
  const S = await Promise.all(
    SHOTS.map(async (sh, s) => {
      const vel = (x, y, z, l, out) => amb[s](x, y, z, sh.t0 + l, out);
      const th = sh.t0 + (sh.hold ?? sh.len / 2),
        view = viewOf(camera(th)),
        mine = views.filter((v) => v.shot === s);
      const mineL = list
        .filter((it) => (s < EARLY ? !it.J.more || it.J.per[s] : it.J.per[s]))
        .map((it) => ({ ...it, g0: it.n0 }));
      const own = [];
      for (const it of mineL) {
        it.n0 = own.length;
        for (let k = 0; k < it.nn; k++) own.push({ ...nodes[it.g0 + k] });
      }
      const cutAt = s < EARLY ? mineL.reduce((a, it) => a + (it.J.more ? 0 : it.nn), 0) : own.length;
      const bake = (o, fn = bakeBend) => bendShot(own, cutAt, vel, sh.axis, view.p, 360 / view.ty, o, fn);
      const bakeAway = (o) =>
        own.length && pool.ok
          ? pool
              .run(url('./bend.worker.js'), {
                own,
                cutAt,
                flow: solved[s],
                t0: sh.t0,
                axis: sh.axis,
                eye: view.p,
                focal: 360 / view.ty,
                o,
              })
              .catch(() => bake(o))
          : bake(o);
      const bopt = { seed: 21 + s, len: sh.len, amp, ...BEND, ...(sh.bend || {}), ...(O.bend || {}) };
      const focal = 360 / view.ty;
      const mid = (it) => {
        const q = proj(view, it.c);
        return (
          q[2] > 1 && q[0] > 0 && q[0] < 1 && q[1] > 0 && q[1] < 1 && it.J.per[s].some((V) => Math.abs(V.t - th) < 0.5)
        );
      };
      const across = (it, v, B, L = null) => {
        let lo = 1e9,
          hi = -1e9;
        const n = own[it.n0],
          tip = [n.root[0] + n.ax[0] * n.len, n.root[1] + n.ax[1] * n.len, n.root[2] + n.ax[2] * n.len];
        const k0 = L ? Math.max(0, Math.floor((L[0].t - sh.t0 - 0.4) * HZ)) : 0,
          k1 = L ? Math.min(B.NF, Math.ceil((L[L.length - 1].t - sh.t0 + 0.4) * HZ)) : B.NF;
        for (let k = k0; k < k1; k += 2) {
          const e = (k * own.length + it.n0) * B.W + B.W - 8,
            x = proj(v, [tip[0] + B.data[e], tip[1] + B.data[e + 1], tip[2] + B.data[e + 2]])[0] * 1280;
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
        return hi - lo;
      };
      const moving = (it, B, L) => {
        const n = own[it.n0],
          tip = [n.root[0] + n.ax[0] * n.len, n.root[1] + n.ax[1] * n.len, n.root[2] + n.ax[2] * n.len];
        const k0 = Math.max(0, Math.floor((L[0].t - sh.t0 - 0.25) * HZ)),
          k1 = Math.min(B.NF - 1, Math.ceil((L[L.length - 1].t - sh.t0 + 0.25) * HZ));
        const A = [],
          Z = [];
        for (let k = k0; k <= k1; k += 2) {
          const v = viewOf(camera(Math.min(sh.t1 - 0.01, sh.t0 + k / HZ))),
            e = (k * own.length + it.n0) * B.W + B.W - 8;
          A.push(proj(v, [tip[0] + B.data[e], tip[1] + B.data[e + 1], tip[2] + B.data[e + 2]])[0] * 1280);
          Z.push(proj(v, tip)[0] * 1280);
        }
        const w = 10,
          i = Math.round((((sh.leg ?? (sh.push ?? th) - 0.6) - sh.t0) * HZ - k0) / 2),
          pxMove = Math.round(Math.max(...A) - Math.min(...A));
        if (i < w || i >= A.length) return { pxMove, vOn: null, vOff: null };
        return { pxMove, vOn: Math.round(A[i] - A[i - w]), vOff: Math.round(Z[i] - Z[i - w]) };
      };
      const inHeld = (p) => {
        const q = cut.view.project(th, p);
        return q[2] > 1 && Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1;
      };
      const lim = (it, x) => Math.min(it.hi, Math.max(it.lo, x)),
        wantPx = (it) => (bopt.px ?? 120) * (sh.fit?.[it.J.stand] ?? it.J.fit ?? 1);
      const setSw = (it, sw) => {
        for (let k = 0; k < it.nn; k++) own[it.n0 + k].swing = sw;
      };
      for (const it of mineL) {
        const L = it.J.per[s];
        if (!L) {
          setSw(it, 70);
          continue;
        }
        const M = L[L.length >> 1],
          held = inHeld(it.c),
          d = proj(held ? view : M.v, it.c)[2],
          n0 = own[it.n0];
        let calm = it.J.calm || 0;
        if (sh.calm) for (const k in sh.calm) if (keyIs(it.J, k)) calm = sh.calm[k];
        it.lo = calm ? 64 - 14 * calm : (bopt.lo ?? 68);
        it.hi = calm ? 76 - 20 * calm : (bopt.hi ?? 78);
        setSw(
          it,
          lim(it, (70 * (wantPx(it) / focal) * d) / ((n0.face ? 0.95 : 1) * n0.len) + (it.J.part.soft - 1) * 30),
        );
        const stg = sh.stagger?.[it.J.stand],
          cap = sh.maxSwing?.[it.J.stand] ?? sh.maxSwing?.all;
        for (let k = 0; k < it.nn; k++) {
          const n = own[it.n0 + k];
          n.eye = held ? view.p : M.v.p;
          if (calm) {
            n.knee = 0.72 - 0.2 * calm;
            n.calm = 1 - 0.3 * calm;
          }
          if (stg) n.lag = (n.lag || 0) + stg[(it.J.clump % 64) % stg.length];
          if (cap) n.maxSwing = Math.min(n.maxSwing || 999, cap);
        }
      }
      const fitIn =
        (keptB || O.fresh) && (kept || O.fresh)
          ? [
              1,
              fkey,
              s,
              sh.axis,
              sh.t0,
              th,
              view,
              bopt,
              cutAt,
              O.fresh ? structuredClone(own) : own,
              mineL.map((it) => [it.n0, it.nn, it.lo, it.hi, it.c, wantPx(it), it.J.per[s]?.map((V) => [V.t, V.v.p])]),
            ]
          : null;
      const fitted = fitIn && keptB ? keptB.fit(fitIn) : null;
      const known = !!fitted && fitted.length === mineL.length;
      if (known) {
        mineL.forEach((it, k) => setSw(it, fitted[k]));
        nFit++;
      }
      let bend = known ? await bakeAway(bopt) : bake(bopt);
      if (mineL.length && !known) {
        for (const it of mineL) {
          const L = it.J.per[s];
          if (!L) continue;
          const vm = L[L.length >> 1].v,
            got =
              across(it, inHeld(it.c) && proj(view, it.c)[2] > 0.75 * proj(vm, it.c)[2] ? view : vm, bend) /
              Math.max(0.05, amp);
          setSw(it, lim(it, (own[it.n0].swing * wantPx(it)) / Math.max(10, got)));
        }
        if (O.fresh && fitIn) fits.push([fitIn, mineL.map((it) => own[it.n0].swing)]);
        bend = bake(bopt);
      }
      const fit = (B) => B;
      const sites = [],
        by = {};
      const report = () => {
        sites.length = 0;
        for (const k in by) delete by[k];
        mineL.forEach((it) => {
          const i = list.findIndex((q) => q.j === it.j);
          const L = it.J.per[s];
          if (!L || L.length < 2) return;
          const E = bend.each.slice(it.n0, it.n0 + it.nn),
            m = (k, f = 0) => +(E.reduce((a, e) => a + e[k], 0) / E.length).toFixed(f);
          const inMid = mid(it),
            vm = L[L.length >> 1].v;
          const site = {
            i,
            kind: it.J.kind,
            stand: it.J.stand,
            lead: it.J.lead,
            o: it.J.o,
            root: it.info.root,
            up: it.info.up,
            fwd: it.info.fwd,
            h: +it.info.h.toFixed(2),
            r: +it.rad.toFixed(2),
            c: it.c,
            colors: it.info.colors,
            seen: +(L.length / mine.length).toFixed(2),
            from: +(L[0].t - sh.t0).toFixed(1),
            to: +(L[L.length - 1].t - sh.t0).toFixed(1),
            d: +proj(L[L.length >> 1].v, it.c)[2].toFixed(1),
            sky: +it.J.sky.toFixed(2),
            turnDeg: it.J.part.off && Math.round((it.J.part.off * 180) / Math.PI),
            travelM: +E[0].travelM.toFixed(2),
            swing: Math.round(E[0].swing),
            peak: Math.round(E[0].peak),
            px: inMid ? Math.round(across(it, view, bend, L)) : null,
            pxSeen: Math.round(across(it, vm, bend, L)),
            ...moving(it, bend, L),
          };
          sites.push(site);
          (by[site.stand] ||= []).push(site);
        });
        const row = (A) => ({
          n: A.length,
          seen: med(
            A.map((a) => a.seen),
            2,
          ),
          from: Math.min(...A.map((a) => a.from)),
          to: Math.max(...A.map((a) => a.to)),
          d: med(
            A.map((a) => a.d),
            1,
          ),
          px: med(A.filter((a) => a.px !== null).map((a) => a.px)),
          pxSeen: med(A.map((a) => a.pxSeen)),
          travelM: med(
            A.map((a) => a.travelM),
            2,
          ),
          swing: med(A.map((a) => a.swing)),
          peak: med(A.map((a) => a.peak)),
          pxMove: med(A.map((a) => a.pxMove)),
          vOn: med(A.filter((a) => a.vOn !== null).map((a) => a.vOn)),
          vOff: med(A.filter((a) => a.vOff !== null).map((a) => a.vOff)),
        });
        return {
          all: row(sites),
          leads: row(sites.filter((a) => a.lead)),
          near: row(sites.filter((a) => a.d < 15)),
          stands: Object.fromEntries(Object.entries(by).map(([k, A]) => [k, row(A)])),
        };
      };
      const stats = {
        id: sh.id,
        flow: measure(amb[s], sh.axis, sh.t0, sh.t1, -7, sh.probe),
        growth: report(),
        bend: bend.stats,
        holds: sh.grow.holds,
      };
      const drawn = new Set(mineL.map((it) => it.j)),
        slot = new Int32Array(own.length),
        rods = new Float32Array(Math.max(16, nodes.length * 8));
      for (const it of mineL)
        for (let k = 0; k < it.nn; k++) {
          slot[it.n0 + k] = it.g0 + k;
          rods.set(bend.rod.subarray((it.n0 + k) * 8, (it.n0 + k + 1) * 8), (it.g0 + k) * 8);
        }
      const casters =
        s < EARLY
          ? null
          : new Set(
              mineL
                .filter((it) =>
                  mine.some((V) => Math.hypot(it.dc[0] - V.v.p[0], it.dc[1] - V.v.p[1], it.dc[2] - V.v.p[2]) < 14),
                )
                .map((it) => it.j),
            );
      return {
        s,
        drawn,
        casters,
        slot,
        rods,
        sh,
        vel,
        sim: solved[s],
        nodes: own,
        bend,
        sites,
        stats,
        rebake: (o, fn = bakeBend) => {
          const b = fit(bake({ ...bopt, ...o }, fn), { ...bopt, ...o });
          bend.data.set(b.data);
          bend.each = b.each;
          stats.growth = report();
          stats.bend = b.stats;
          return stats.growth;
        },
      };
    }),
  );
  let mips = await mipsP;
  disposePool();
  const bakeMs = Math.round(performance.now() - t3);
  const mesh = { verts, I, shI, mips };
  verts = I = shI = mips = null;
  return {
    O,
    amp,
    fkey,
    stored: !!kept,
    G,
    camera,
    ambient,
    list,
    nodes,
    vb,
    ni,
    mesh,
    sn,
    S,
    release: () => {
      for (const h of held) h.release();
    },
    t0,
    t1,
    t2,
    bakeMs,
    stands,
    focus,
    jobs,
    isFan,
    fans,
    fits,
    nKept,
    nFit,
    solved,
    order,
    nEarly,
  };
}

export default async function create(ctx) {
  const { engine, shared } = ctx,
    dev = engine.device,
    opt = ctx.options?.surge;
  if (opt === false) {
    K.on = 0;
    return { name: 'f8-surge' };
  }
  if (engine.waterDebug?.settings) engine.waterDebug.settings.surge = K;
  begun = shared;
  const job = ahead && ahead.shared === shared ? ahead.p : prepare(ctx);
  ahead = null;
  const {
    O,
    amp,
    fkey,
    stored,
    G,
    camera,
    ambient,
    list,
    nodes,
    vb,
    ni,
    mesh,
    sn,
    S,
    release,
    t0,
    t1,
    t2,
    bakeMs,
    stands,
    focus,
    jobs,
    isFan,
    fans,
    fits,
    nKept,
    nFit,
    solved,
    order,
    nEarly,
  } = await job;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
      { binding: 1, visibility: 2, texture: {} },
      { binding: 2, visibility: 2, sampler: {} },
      { binding: 3, visibility: 1, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: 1, buffer: { type: 'read-only-storage' } },
    ],
  });
  const sbgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 1, buffer: { type: 'uniform' } },
      { binding: 3, visibility: 1, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: 1, buffer: { type: 'read-only-storage' } },
    ],
  });
  const draw = engine.createPipeline({
    label: 'surge.growth',
    wgsl: drawWGSL(/fn fillIrradiance\(/.test(engine.lightingWGSL || '')),
    buffers: LAYOUT,
    bindGroupLayouts: [bgl],
    cullMode: 'none',
  });
  const shadow = engine.createShadowPipeline({
    label: 'surge.shadow',
    wgsl: shadowWGSL(),
    bindGroupLayouts: [sbgl],
    buffers: [
      { arrayStride: 32, attributes: LAYOUT[0].attributes.filter((a) => [0, 1, 4, 5].includes(a.shaderLocation)) },
    ],
  });
  const tex = dev.createTexture({
    size: [DRES, DRES],
    mipLevelCount: mesh.mips.length,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  mesh.mips.forEach((m, l) =>
    dev.queue.writeTexture({ texture: tex, mipLevel: l }, m.data, { bytesPerRow: m.n * 4 }, [m.n, m.n]),
  );
  const samp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 4,
  });
  const U = new Float32Array(12),
    ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const store = (n, data) => {
    const b = dev.createBuffer({ size: Math.max(64, n * 4), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (data && data.length) dev.queue.writeBuffer(b, 0, data);
    return b;
  };
  const vbuf = dev.createBuffer({ size: Math.max(32, vb), usage: GPUBufferUsage.VERTEX, mappedAtCreation: true });
  const ibuf = dev.createBuffer({ size: Math.max(16, ni * 4), usage: GPUBufferUsage.INDEX, mappedAtCreation: true });
  const film = surgeForm(
    ctx,
    engine,
    list.map((it, k) => ({
      v0: it.v0,
      J: it.J,
      r: { v: mesh.verts[k], i: mesh.I.subarray(it.i0, it.i0 + it.n).map((x) => x - it.v0) },
    })),
    vb,
    () => drawWGSL(/fn fillIrradiance\(/.test(engine.lightingWGSL || '')),
    LAYOUT,
  );
  const V = new Uint8Array(vbuf.getMappedRange());
  list.forEach((it, k) => V.set(new Uint8Array(mesh.verts[k]), it.v0 * 32));
  new Uint32Array(ibuf.getMappedRange()).set(mesh.I.subarray(0, ni));
  vbuf.unmap();
  ibuf.unmap();
  const sibuf = dev.createBuffer({ size: Math.max(16, sn * 4), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  if (sn) dev.queue.writeBuffer(sibuf, 0, mesh.shI.subarray(0, sn));
  mesh.verts = mesh.I = mesh.shI = mesh.mips = null;
  const cur = new Float32Array(Math.max(64, nodes.length * 64)),
    nb = store(cur.length),
    rb = store(nodes.length * 8);
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: ub } },
      { binding: 1, resource: tex.createView() },
      { binding: 2, resource: samp },
      { binding: 3, resource: { buffer: nb } },
      { binding: 4, resource: { buffer: rb } },
    ],
  });
  film?.bind([
    { binding: 0, resource: { buffer: ub } },
    { binding: 1, resource: tex.createView() },
    { binding: 2, resource: samp },
    { binding: 3, resource: { buffer: nb } },
    { binding: 4, resource: { buffer: rb } },
  ]);
  const sbg = dev.createBindGroup({
    layout: sbgl,
    entries: [
      { binding: 0, resource: { buffer: ub } },
      { binding: 3, resource: { buffer: nb } },
      { binding: 4, resource: { buffer: rb } },
    ],
  });
  const packed = O.fresh
    ? await packKept(
        jobs.filter((j) => !!O.keepFans && j.kind === 'fan'),
        fans,
        fits,
        O.keepFans ? [] : order.map((k) => jobs[k]),
      )
    : null;
  const stats = {
    planMs: Math.round(t1 - t0),
    buildMs: Math.round(t2 - t1),
    bakeMs,
    colonies: list.length,
    tris: Math.round(ni / 3),
    MB: +((vb + ni * 4) / 1e6).toFixed(1),
    canopy: G.captured,
    seated: G.seated,
    stored,
    keptFans: nKept,
    early: nEarly,
    fans: jobs.filter(isFan).length,
    keptFits: nFit,
    shots: S.map((q) => q.stats),
  };
  const hidden = new Set();
  shared.surge = {
    flowKey: stored ? fkey : null,
    release,
    K,
    SHOTS,
    amp,
    velocity: ambient,
    ambient,
    camera,
    axis: (t, shot) => SHOTS[pick(t, shot)].axis,
    shotAt,
    stats,
    shots: S.map((q) => ({
      sh: q.sh,
      vel: q.vel,
      sim: q.sim,
      nodes: q.nodes,
      bend: q.bend.data,
      W: q.bend.W,
      sites: q.sites,
      stats: q.stats,
      rebake: q.rebake,
    })),
    stands: stands.map((s) => ({ name: s.name, at: s.at, c: focus[stands.indexOf(s)] })),
    hideStand: (name, off = true) => {
      if (off) hidden.add(name);
      else hidden.delete(name);
    },
    top: G.top,
    casts: (s, i, t) => {
      const q = S[s],
        it = list[i];
      if (!q || !it) return true;
      if (q.casters) return q.casters.has(it.j);
      const e = camera(t).position;
      return Math.hypot(it.dc[0] - e[0], it.dc[1] - e[1], it.dc[2] - e[2]) < 14;
    },
    packFlow: () => pack(solved, fkey),
    packBuilt: () => packed,
  };
  const look = Object.keys(K).map((k) => ({
    name: 'surge' + k[0].toUpperCase() + k.slice(1),
    about: 'surge: ' + k,
    min: 0,
    max: 3,
    default: K[k],
    set: (x) => {
      K[k] = x;
    },
  }));
  const pl = new Float32Array(20);
  const seen = (c, r) => {
    for (let k = 0; k < 20; k += 4)
      if (pl[k] * c[0] + pl[k + 1] * c[1] + pl[k + 2] * c[2] + pl[k + 3] < -r) return false;
    return true;
  };
  let live = null,
    eye = [0, 0, 0],
    rodsOf = null;
  return {
    name: 'f8-surge',
    stats,
    look,
    preUpdate(st) {
      const s = K.on ? shotAt(st.time) : -1;
      live = s >= 0 && ni ? S[s] : null;
      if (!live) return;
      eye = camera(st.time).position;
      const L = live,
        l = st.time - L.sh.t0,
        f = Math.min(Math.max(l * HZ, 0), L.bend.NF - 1.001),
        i = f | 0,
        a = f - i;
      U.set([K.gain, K.glow, K.sat, K.flow * K.sway, l, 1, 0.9, 0, K.water, K.form, K.fan, 0]);
      dev.queue.writeBuffer(ub, 0, U);
      if (rodsOf !== L) {
        dev.queue.writeBuffer(rb, 0, L.rods);
        rodsOf = L;
      }
      const W = L.bend.W,
        N = L.nodes.length,
        A = i * N * W,
        B = A + N * W,
        D = L.bend.data;
      for (let q = 0; q < N; q++) {
        const a0 = A + q * W,
          b0 = B + q * W,
          c0 = L.slot[q] * W;
        for (let k = 0; k < W; k++) cur[c0 + k] = D[a0 + k] + (D[b0 + k] - D[a0 + k]) * a;
      }
      dev.queue.writeBuffer(nb, 0, cur);
    },
    drawShadow(pass) {
      if (!live || K.growth <= 0) return;
      pass.setPipeline(shadow);
      pass.setBindGroup(1, sbg);
      pass.setVertexBuffer(0, vbuf);
      pass.setIndexBuffer(sibuf, 'uint32');
      for (const it of list)
        if (
          it.sn &&
          live.drawn.has(it.j) &&
          !hidden.has(it.J.stand) &&
          (live.casters
            ? live.casters.has(it.j)
            : Math.hypot(it.dc[0] - eye[0], it.dc[1] - eye[1], it.dc[2] - eye[2]) < 14)
        )
          pass.drawIndexed(it.sn, 1, it.s0);
    },
    drawOpaque(pass) {
      if (!live || K.growth <= 0) return;
      frustumPlanes(engine.viewProj, pl);
      if (!film?.draw(pass, vbuf)) {
        pass.setPipeline(draw);
        pass.setBindGroup(2, bg);
        pass.setVertexBuffer(0, vbuf);
      }
      pass.setIndexBuffer(ibuf, 'uint32');
      for (const it of list)
        if (live.drawn.has(it.j) && !hidden.has(it.J.stand) && seen(it.dc, it.rad + 1.2))
          pass.drawIndexed(it.n, 1, it.i0);
    },
  };
}
