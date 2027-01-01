import { TW } from '../../../station/tower/tower.js';
import { exposure } from '../../../station/tower/fittings.js';
import { M, MAT, TAU, clamp, mix, measure, matchTone, coverage } from './mesh.js';
import { buildGallery } from './gallery.js';
import { buildRail, buildMurette, buildCage, buildRoof, buildCrown, domeShape } from './iron.js';
import { buildFittings } from './fittings.js';

export function params(p = {}) {
  const k = +(p.lantern_k ?? 1);
  const g = (n, d) => (p['lantern_' + n] !== undefined ? +p['lantern_' + n] : d);
  let wa = 0,
    best = -1;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * TAU,
      x = exposure(a);
    if (x > best) {
      best = x;
      wa = a;
    }
  }
  const s = (a, b) => mix(a, b, k);
  const B = +(p.bold || 0),
    bb = (a, b) => mix(a, b, B);
  const paint = (n, d, c = 0) => {
    const t = g(n, d),
      ch = g(n + 'c', c);
    return [1.3 * t, (1.05 - ch * 0.5) * t, (0.9 - ch) * t].map((v) => Math.min(2, v));
  };
  return {
    k,
    B,
    exposure,
    clusters: [
      [wa + 0.5, 0.45, 1],
      [wa + 3.3, 0.35, 0.8],
    ],
    chip: g('chip', k * bb(1.2, 1.5)),
    joint: g('joint', s(0.6, bb(1.2, 1.5))),
    depth: g('depth', s(0.3, bb(0.95, 1.3))),
    foot: g('foot', bb(0.4, 0.5)),
    arch: g('arch', 0.7),
    lintel: g('lintel', 0.24),
    corbelW: g('corbel', bb(0.44, 0.42)),
    step: g('step', clamp(s(0.2, bb(0.85, 1)))),
    corona: g('corona', s(1.2, bb(1.9, 2.2))),
    lift: g('lift', s(1.2, bb(2.15, 2.3))),
    shade: g('shade', s(1.0, bb(0.5, 0.36))),
    recAO: g('recao', bb(0.6, 0.45)),
    stone: g('stone', 1.15),
    push: g('push', s(0, bb(0.12, 0.3))),
    over: g('over', s(0, bb(0.14, 0.3))),
    posts: 20,
    postW: g('post', s(0.14, bb(0.24, 0.3))),
    railH: g('rail', s(0.12, bb(0.22, 0.28))),
    midH: g('mid', s(0.09, bb(0.14, 0.18))),
    knob: s(0.09, bb(0.17, 0.22)),
    railTint: paint('rail_t', bb(1.25, 1.4), 0.2),
    murTint: paint('mur_t', 0.9),
    eaveTint: paint('eave_t', 1.0, 0.15),
    barTint: paint('bar_t', 1),
    bars: g('bars', 12),
    twist: g('twist', 1.5),
    barW: g('bar', s(0.11, bb(0.17, 0.2))),
    boss: g('boss', 0.13),
    mergeBars: g('mergebars', 0),
    ribs: g('ribs', 12),
    ribW: g('ribw', s(0.2, bb(0.44, 0.56))),
    ribH: g('ribh', s(0.12, bb(0.42, 0.58))),
    dish: g('dish', s(0.06, bb(0.3, 0.4))),
    goreAO: g('goreao', s(0.85, bb(0.5, 0.4))),
    goreTint: [0.85, 1.25, 1.1].map((v) => v * g('gore', 1.25)),
    ribMat: g('ribmat', MAT.BRONZE),
    ribTint: [1.5, 1.9, 1.75].map((v, i) => v * g('ribt', 1) * (i === 2 ? g('ribb', 1) : 1)),
    brackets: g('brackets', 1),
    brkK: g('brkk', 1.1),
    lipK: g('lipk', bb(1.35, 1.6)),
    ballR: g('ball', s(0.62, bb(0.82, 0.98))),
    ballY: s(1.6, bb(1.95, 2.15)),
    neckR: s(0.6, 0.4),
    ballMat: MAT.BRONZE,
    ballTint: [1.4, 1.8, 1.65].map((v, i) => v * (i === 2 ? g('ballb', 1) : 1)),
    finR: g('fin', s(0.06, bb(0.1, 0.12))),
    vaneY: g('vane', bb(3.6, 3.8)),
    murUp: g('murup', s(0, 0.2)),
    fit: g('fit', 1),
    levels: 4,
  };
}

export function build(ctx) {
  const P = params(ctx.params),
    out = [],
    report = {};
  const { cx, cz } = TW;
  const shell = ctx.mesh('tw-shell');
  const marks = {};
  for (const m of ctx.extra.invLanternMark || []) marks[m.key] = m;
  const ranges = {};
  const span = (key, a, b) => {
    if (shell && marks[a] && marks[b] && marks[a].geo === shell.geo && marks[b].i > marks[a].i)
      ranges[key] = { mesh: shell, i0: marks[a].i, i1: marks[b].i };
  };
  span('gallery', 'gallery', 'galleryEnd');
  span('murette', 'murette', 'eave');
  span('eave', 'eave', 'ceiling');
  span('dome', 'dome', 'vent');
  span('vent', 'vent', 'inside');
  const haveShell = !!(ranges.murette && ranges.eave && ranges.dome && ranges.vent);
  for (const n of ['tw-iron', 'tw-cage']) {
    const m = ctx.mesh(n);
    if (m && !m.inst) ranges[n] = { mesh: m, i0: 0, i1: m.geo.ni };
  }
  const slotOf = (x, z, G) => {
    const a = (Math.atan2(z - cz, x - cx) + TAU) % TAU;
    return Math.min(G - 1, Math.floor((a / TAU) * G));
  };
  const hideRing = (keys, insts, G) => {
    const L = Array.from({ length: G }, () => []);
    for (const key of keys) {
      const R = ranges[key];
      if (!R) continue;
      const { f, idx } = R.mesh.geo;
      let cur = null,
        cs = -1;
      for (let i = R.i0; i < R.i1; i += 3) {
        const a = idx[i] * 8,
          b = idx[i + 1] * 8,
          c = idx[i + 2] * 8;
        const s = slotOf((f[a] + f[b] + f[c]) / 3, (f[a + 2] + f[b + 2] + f[c + 2]) / 3, G);
        if (s === cs && cur) cur.i1 = i + 3;
        else {
          L[s].push((cur = { mesh: R.mesh, i0: i, i1: i + 3 }));
          cs = s;
        }
      }
    }
    for (const n of insts) {
      const m = ctx.mesh(n);
      if (m && m.inst)
        for (let k = 0; k < m.inst.length / 16; k++)
          L[slotOf(m.inst[k * 16 + 3], m.inst[k * 16 + 11], G)].push({ mesh: m, inst: k });
    }
    return (i) => L[i];
  };
  const hideAll = (keys) => keys.filter((k) => ranges[k]).map((k) => ({ ...ranges[k] }));
  const stats = !!ctx.params.lantern_stats;
  const piece = (o, make) => {
    const fp = o.fp ?? ctx.seen(o.c, o.n || null, o.r);
    if (!fp) return null;
    const e = clamp(ctx.edge(fp) * (o.fine || 0.8), 0.04, 0.3);
    const geos = [];
    for (let lv = 0; lv < P.levels; lv++) {
      const g = new M(lv ? 512 : 2048);
      make(g, lv, e, fp);
      geos.push(g);
    }
    if (!geos[0].ni) return null;
    const err = measure(geos, { n: o.samples || 120 });
    const tone = matchTone(geos, o.axis === null ? null : [cx, 0, cz]);
    if (o.occ)
      geos.forEach((g, i) => {
        const f = o.occ[i];
        if (f !== 1) for (let v = 0; v < g.nv; v++) g.b[v * 32 + 31] = Math.round(g.b[v * 32 + 31] * f);
      });
    const pc = {
      c: o.c,
      r: o.r,
      hide: o.hide || [],
      levels: geos.map((geo, i) => ({ geo, err: err[i] })),
      name: 'lantern-' + o.name,
    };
    if (o.n) pc.n = o.n;
    if (o.bias) pc.bias = o.bias;
    pc.inst = !!o.inst;
    if (o.shadow) pc.shadow = o.shadow;
    out.push(pc);
    if (ctx.report)
      ctx.report.lantern = {
        depth: +P.depth.toFixed(2),
        ribW: +P.ribW.toFixed(2),
        ribH: +P.ribH.toFixed(2),
        ballR: +P.ballR.toFixed(2),
        postW: +P.postW.toFixed(2),
        railH: +P.railH.toFixed(2),
      };
    if (stats) {
      const R = (report[o.name] ||= {
        n: 0,
        tris: [0, 0, 0, 0],
        err: [0, 0, 0, 0],
        errMax: [0, 0, 0, 0],
        tone: [0, 0, 0, 0],
        base: 0,
        cov: [0, 0, 0, 0],
        baseCov: 0,
        fp,
      });
      R.n++;
      geos.forEach((g, i) => {
        R.tris[i] += g.ni / 3;
        R.err[i] += err[i];
        R.errMax[i] = Math.max(R.errMax[i], err[i]);
        R.tone[i] += tone[i];
      });
      const B = new M(1024);
      for (const h of pc.hide) {
        const m = h.mesh;
        if (h.inst !== undefined) {
          R.base += m.geo.ni / 3;
          ctx.copyBase(B, m, 0, m.geo.ni, h.inst);
        } else {
          R.base += (h.i1 - h.i0) / 3;
          ctx.copyBase(B, m, h.i0, h.i1, 0);
        }
      }
      if (o.cov || o.free) {
        const d = o.n || nrm2(o.c[0] - cx, o.c[2] - cz);
        geos.forEach((g, i) => (R.cov[i] += coverage(g, d)));
        R.baseCov += coverage(B, d);
      }
    }
    return pc;
  };
  const nrm2 = (x, z) => {
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  const ring = (name, G, r, y, rad, o, make) => {
    const S = Array.from({ length: G }, (_, i) => {
      const am = ((i + 0.5) / G) * TAU,
        c = TW.at(am, r, y),
        n = o.free ? undefined : [Math.cos(am), 0, Math.sin(am)];
      return { c, n, fp: ctx.seen(c, n || null, rad) };
    });
    const seenFp = S.map((s) => s.fp).filter(Boolean);
    if (!seenFp.length) return;
    const near = Math.min(...seenFp);
    S.forEach((s, i) => {
      const fp = s.fp || (o.whole ? near : S[(i + 1) % G].fp || S[(i + G - 1) % G].fp);
      if (!fp) return;
      const a0 = (i / G) * TAU,
        a1 = ((i + 1) / G) * TAU;
      piece(
        {
          name,
          fp,
          c: s.c,
          r: rad,
          n: s.n,
          hide: o.hide(i),
          free: o.free,
          shadow: o.shadow,
          fine: o.fine,
          bias: o.bias,
        },
        (g, lv, e) => make(g, lv, e, a0, a1, i),
      );
    });
  };
  const D = { yS: TW.deck + 1.3 + P.murUp, yE: TW.lamp + 2.8, bays: 12 };
  D.dome = domeShape(TW, D);
  const E = { ctx, TW, P, D, piece, ring, hideRing, hideAll, ranges, marks, kerbTop: TW.deck + 0.31 };
  const only = ctx.params.lantern_only;
  const on = (n) => !only || String(only).split('+').includes(n);
  if (ctx.seen([cx, TW.lamp, cz], null, 10)) {
    if (on('gallery')) {
      const gh = hideRing(['gallery'], [], 20);
      const E2 = {
        ...E,
        piece: (o, make) => {
          const a = (Math.atan2(o.n[2], o.n[0]) + TAU) % TAU;
          const gi = Math.floor((a / TAU) * 20) % 20;
          return piece({ ...o, hide: [...o.hide, ...gh(gi)] }, make);
        },
      };
      buildGallery(E2);
      E.kerbTop = E2.kerbTop;
    }
    if (on('rail') && ranges['tw-iron']) buildRail(E);
    if (haveShell && on('murette')) buildMurette(E);
    if (on('cage') && ranges['tw-cage']) buildCage(E);
    if (haveShell && on('roof')) buildRoof(E);
    if (haveShell && on('crown')) buildCrown(E);
  }
  if (P.fit && on('fit')) buildFittings(E);
  if (ctx.report)
    ctx.report.lantern = {
      depth: +P.depth.toFixed(2),
      ribW: +P.ribW.toFixed(2),
      ribH: +P.ribH.toFixed(2),
      ballR: +P.ballR.toFixed(2),
      postW: +P.postW.toFixed(2),
      railH: +P.railH.toFixed(2),
    };
  if (stats) {
    for (const R of Object.values(report))
      for (let i = 0; i < 4; i++) {
        R.err[i] = +(R.err[i] / R.n).toFixed(3);
        R.errMax[i] = +R.errMax[i].toFixed(3);
        R.tone[i] = +(R.tone[i] / R.n).toFixed(3);
        R.cov[i] = +R.cov[i].toFixed(2);
      }
    globalThis.INV_LANTERN_REPORT = report;
    console.log(JSON.stringify(report));
  }
  return out;
}
