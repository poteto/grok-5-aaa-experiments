import { place, ERRORS } from './kit.js';
import { kitFor, emit } from './adapter.js';
import { TAG } from './shade.js';
import { layout as wxLayout } from '../weathering/fields.js';
import { clamp, r4, cellHash, ss, n2 } from './util.js';
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const tagOf = (p) => (p?.user ? (p.user[0] >>> 4) & 0xffff : 0);

const GUESS = [900, 420, 110];

const kits = new Map();
function sharedKit(S, O, LAY) {
  const k = JSON.stringify([
    S.gap,
    S.feltDepth,
    S.knot,
    S.corner,
    S.knotCorner,
    O.gapScale,
    O.strength,
    O.form,
    O.errors,
    LAY.thick,
    LAY.pitch,
    O.seated ? O.seat : 0,
  ]);
  let e = kits.get(k);
  if (!e) {
    if (kits.size > 3) kits.clear();
    kits.set(k, (e = { kit: kitFor(S, O, LAY.thick, LAY.pitch), cache: new Map() }));
  }
  if (e.cache.size > 6000) e.cache.clear();
  return e;
}
/*                                                                                                      */
function offCentre(views, p) {
  let best = Infinity;
  for (const v of views) {
    const d = [p[0] - v.pos[0], p[1] - v.pos[1], p[2] - v.pos[2]],
      al = d[0] * v.fwd[0] + d[1] * v.fwd[1] + d[2] * v.fwd[2];
    if (al <= 0) continue;
    const t = v.tanY || Math.tan(((v.fov || 50) * Math.PI) / 360);
    const r = Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - al * al)) / (al * t);
    if (r < best) best = r;
  }
  return best;
}
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
/* 
                                                                                                                 
                                                                                                 
 */
export function coverage(views, cells, P, fine) {
  const pts = cells.map((c) => {
    const B = c.band,
      u = clamp(c.u, 0, B.u1);
    return { p: B.pt(u, c.v, B.top), n: B.nm(u, c.v) };
  });
  const A = P * P * 0.866,
    per = cells.map(() => ({ px: Infinity, face: 0, inside: false }));
  let share = 0,
    deep = 0;
  for (const v of views) {
    const t = v.tanY || Math.tan(((v.fov || 50) * Math.PI) / 360),
      frame = (4 * t * t * 16) / 9;
    let s = 0,
      dp = 0;
    for (let k = 0; k < cells.length; k++) {
      const { p, n } = pts[k],
        x = p[0] - v.pos[0],
        y = p[1] - v.pos[1],
        z = p[2] - v.pos[2];
      const al = dot(v.fwd, x, y, z);
      if (al <= 0.05) continue;
      const dist = Math.hypot(x, y, z),
        face = -dot(n, x, y, z) / dist;
      if (face <= 0) continue;
      const pad = 0.12;
      let inside;
      if (v.right && v.up) {
        const rx = Math.abs(dot(v.right, x, y, z)),
          ry = Math.abs(dot(v.up, x, y, z)),
          ly = al * t,
          lx = (ly * 16) / 9;
        if (rx > lx + pad || ry > ly + pad) continue;
        inside = rx < lx && ry < ly;
      } else {
        const r = Math.sqrt(Math.max(0, dist * dist - al * al));
        if (r > al * t * 2 + pad) continue;
        inside = r < al * t * 1.6;
      }
      const px = (2 * dist * t) / 1080;
      if (px < per[k].px) {
        per[k].px = px;
        per[k].face = face;
      }
      if (inside) per[k].inside = true;
      if (inside && px < fine) {
        s += (A * face) / (dist * dist) / frame;
        dp = Math.max(dp, cells[k].inward);
      }
    }
    share = Math.max(share, s);
    deep = Math.max(deep, dp);
  }
  return { share, deep, per };
}
/*                                                       */
function inClose(views, p) {
  for (const v of views || []) {
    if (!v.right || (v.t !== undefined && (v.t < 3.2 || v.t > 5.1))) continue;
    const x = p[0] - v.pos[0],
      y = p[1] - v.pos[1],
      z = p[2] - v.pos[2],
      al = dot(v.fwd, x, y, z);
    if (al <= 0) continue;
    const fx = 0.5 + dot(v.right, x, y, z) / ((al * v.tanY * 16) / 9) / 2,
      fy = 0.5 - dot(v.up, x, y, z) / (al * v.tanY) / 2;
    if (Math.abs(fx - 0.7) < 0.3 && Math.abs(fy - 0.75) < 0.3) return true;
  }
  return false;
}
let WX = null;
/*                                                                                  */
function hotField(d, B, K, stats, box, spread = 1, core = 0.08) {
  const D = Math.PI / 180,
    S = [];
  try {
    const L = (WX ||= wxLayout(Object.assign(Object.create(d), { cfg: { seed: 41 } }))),
      R = L.R;
    const thOf = (b) => L.pr.centre - b / R / D;
    for (const s of L.smears) {
      if (s.x < box[0] - 0.5 || s.x - s.run > box[1] + 0.5 || s.g < 0.1) continue;
      const tm = thOf(s.b);
      if (Math.abs(((((tm - (box[2] + box[3]) / 2) % 360) + 540) % 360) - 180) > (box[3] - box[2]) / 2 + 25) continue;
      let x = s.x,
        b = Math.abs(s.b);
      const pts = [];
      for (let i = 0; i < 200 && s.x - x < s.run; i++) {
        pts.push([x, thOf(Math.sign(s.b) * b) * D * 4.5, (s.x - x) / s.run]);
        [x, b] = L.F.trace(x, b, s.k, 0.1);
      }
      S.push({ pts, w: s.wid, x1: s.x + 0.5, x0: s.x - s.run - 0.5 });
    }
  } catch (e) {
    stats.marks = String(e?.message || e);
  }
  stats.smears = S.length;
  const at = (c, u, v) => {
    const [x, th] = B.at(u, v),
      y = th * D * 4.5;
    let h = 0;
    for (const s of S)
      if (x > s.x0 && x < s.x1)
        for (const [px, py, t] of s.pts) {
          if (Math.abs(px - x) > 0.5 * spread) continue;
          const w = (0.06 + s.w * (0.35 + 1.4 * Math.sqrt(t)) * 1.1) * spread;
          h = Math.max(h, (1 - ss(w * 0.6, w * 1.4, Math.hypot(x - px, y - py))) * (1 - ss(0.55, 0.95, t)));
        }
    if (!S.length) h = ss(0.42, 0.62, n2((x * 0.93 - y * 0.37) / 1.6, (y * 0.93 + x * 0.37) / 0.5, 771)) * 0.9;
    return h * K;
  };
  at.run = (c, u, v, pad) => {
    const [x, th] = B.at(u, v),
      y = th * D * 4.5;
    let h = 0;
    for (const s of S)
      if (x > s.x0 && x < s.x1)
        for (let i = 0; i < s.pts.length - 1; i++) {
          const [px, py, t] = s.pts[i];
          if (Math.abs(px - x) > 0.5) continue;
          const [qx, qy] = s.pts[i + 1],
            ex = qx - px,
            ey = qy - py,
            f = clamp(((x - px) * ex + (y - py) * ey) / (ex * ex + ey * ey || 1));
          const r = Math.hypot(x - px - ex * f, y - py - ey * f) - pad;
          h = Math.max(h, (1 - ss(core * 0.6, core * 1.2, r)) * (1 - ss(0.5, 0.8, t)));
        }
    return h * Math.min(1, K);
  };
  return at;
}
export function buildLive(d, base, O) {
  if (isObj(O.seat) && d.live && O.seat.shots.includes(d.shot)) {
    const big = d.shot === 'wide';
    O = {
      ...O,
      seated: true,
      errors: O.seat.errors,
      lip: 0.004,
      nicks: O.seat.nicks ?? 0,
      flatToo: true,
      patch: O.seat.patch ?? 4,
      budget: big ? 700000 : 40000,
      stored: big ? 2200000 : 120000,
      total: 2600000,
      ...(big ? { sliver: false } : { strip: O.seat.strip ?? 1.3, sliverReach: 0.004, sliver: true }),
    };
  }
  const G3 = O.seated ? [700, 300, 130] : GUESS;
  const t0 = performance.now(),
    LAY = d.layout?.tiles;
  if (!LAY?.bands || !LAY.settings || typeof d.seenCells !== 'function' || typeof d.replace !== 'function') return null;
  const S = LAY.settings,
    SUB = base.SUB,
    CODE0 = base.CODE0 ?? 256;
  const E = O.errors || ERRORS,
    far = E[3],
    tau = O.error || 1;
  const forced = typeof O.level === 'number' ? clamp(O.level | 0, 0, 3) : null;
  const open = forced !== null || O.cover === 'all' || !d.views?.length;
  const stats = {
    shot: d.shot || 'skin',
    live: !!d.live,
    tiles: 0,
    patches: 0,
    stored: 0,
    drawn: 0,
    levels: [0, 0, 0],
  };
  const report = () => {
    stats.ms = Math.round(performance.now() - t0);
    globalThis.__denseTiles = stats;
    (globalThis.__denseTilesShots ||= {})[stats.shot] = stats;
    if (O.log !== false) console.log('[outside] dense tiles ' + JSON.stringify(stats));
    return stats;
  };
  if (forced === 3) return report();
  const asked = [].concat(d.lod?.views || []);
  if (
    asked.length &&
    d.shot &&
    d.views?.length === asked.length &&
    asked.every((v) => v.shot != null) &&
    !asked.some((v) => v.shot === d.shot)
  )
    return report();
  let where = isObj(O.region) ? O.region : undefined;
  if (!where && open && O.region !== 'all') {
    const s = d.site || { x0: 2, x1: 17 };
    where = { x0: s.x0 - 1, x1: s.x1 + 1 };
  }
  let cells = d
    .seenCells(far, where)
    .filter((c) => c.band?.layout && c.edges && c.bytes && (c.solid || (O.flatToo ?? S.coverSlant === undefined)));
  if (!cells.length) return report();
  for (const c of cells)
    c.inward = c.band.full || !c.band.edge ? 9 : Math.max(0, c.band.edge(clamp(c.u, 0, c.band.u1)) - Math.abs(c.v));
  let sliver = false;
  if (!open) {
    const V = coverage(d.views, cells, LAY.pitch, O.fine ?? 0.004);
    stats.share = +(V.share * 100).toFixed(1);
    stats.deep = +V.deep.toFixed(2);
    sliver = O.sliver ?? (V.share < O.field || V.deep < (O.deep ?? 0.5));
    stats.cover = sliver ? 'edge' : 'field';
    if (sliver && O.sliver === undefined && V.share < 0.001) {
      stats.cover = 'none';
      return report();
    }
    const lim = sliver ? O.sliverReach : far,
      offered = cells.some((c) => c.offered);
    cells = cells.filter((c, k) => {
      const q = V.per[k];
      if (!(q.px < lim / tau)) return false;
      c.pixel = q.px;
      c.face = q.face;
      if (sliver && (c.inward > O.strip || q.face < (O.seated ? 0.03 : 0.06))) return false;
      if (O.seated) return q.face > 0.03 && (c.solid || !offered);
      return c.solid || (!sliver && q.px < 0.0045 && c.inward < 3.2);
    });
    if (!cells.length) return report();
  } else cells = cells.filter((c) => c.solid);
  stats.box = [
    Math.min(...cells.map((c) => c.x)),
    Math.max(...cells.map((c) => c.x)),
    Math.min(...cells.map((c) => c.th)),
    Math.max(...cells.map((c) => c.th)),
  ].map((v) => +v.toFixed(1));
  stats.flat = cells.filter((c) => !c.solid).length;
  const N = Math.max(1, O.patch | 0),
    byKey = new Map();
  for (const c of cells) {
    const k = `${c.band.idx}:${Math.floor(c.i / N)}:${Math.floor(c.j / N)}`;
    let P = byKey.get(k);
    if (!P) byKey.set(k, (P = { key: k, B: c.band, cells: [], px: Infinity, list: [] }));
    P.cells.push(c);
    P.px = Math.min(P.px, c.pixel);
  }
  let patches = [...byKey.values()].sort((a, b) => a.px - b.px);
  const top = sliver ? 1 : 0;
  O.shot0 = d.shot;
  const pick = (px, t, k = 1) => {
    if (forced !== null) return forced;
    if (far / px <= t) return 3;
    let l = top;
    while (l < 2 && (E[l + 1] * k) / px <= t) l++;
    return l;
  };
  const spent = Object.entries(globalThis.__denseTilesShots || {}).reduce(
    (s, [k, v]) => s + (k === stats.shot ? 0 : v.stored || 0),
    0,
  );
  const room = Math.min(O.stored, Math.max(O.stored * 0.3, (O.total ?? 1.6e6) - spent));
  let t = tau;
  const firstOf = (P) => {
    if (O.shot0 !== 'wide') return 1;
    const lim = (E[1] / tau) * 1.2;
    if (P.px < lim) return 0;
    if (P.close === undefined)
      P.close =
        P.px < lim * 2 &&
        P.cells.some((c, i) => i % 3 === 0 && inClose(d.views, P.B.pt(clamp(c.u, 0, P.B.u1), c.v, P.B.top)));
    return P.close ? 0 : 1;
  };
  const plan = () => {
    let drawn = 0,
      stored = 0;
    const keep = [];
    for (const P of patches) {
      P.lv = pick(P.px, t);
      if (P.lv > 2) continue;
      P.first = forced !== null ? (d.live ? 0 : forced) : O.seated ? firstOf(P) : pick(P.px * 0.85, t);
      if (!d.live) P.first = P.lv;
      P.last = d.live ? 2 : P.lv;
      let s = 0;
      for (let l = P.first; l <= P.last; l++) s += G3[l] * P.cells.length;
      if (open && stored + s > O.stored * 1.5) continue;
      drawn += G3[P.lv] * P.cells.length;
      stored += s;
      keep.push(P);
    }
    return { drawn, stored, keep };
  };
  let R = plan();
  for (let i = 0; i < 14 && forced === null && (R.drawn > O.budget || R.stored > room); i++) {
    t *= 1.15;
    R = plan();
  }
  patches = R.keep;
  if (!patches.length) return report();
  const bias = t / tau;
  const { kit, cache } = sharedKit(S, O, LAY);
  const byBand = new Map();
  for (const P of patches) {
    let J = byBand.get(P.B);
    if (!J) byBand.set(P.B, (J = { B: P.B, cells: [], of: new Map() }));
    for (const c of P.cells) {
      J.cells.push(c);
      J.of.set(c, P);
    }
  }
  const chips = (S.chips ?? 1) > 0 ? O.chips : 0;
  for (const { B, cells: C, of } of byBand.values()) {
    const opts = {
      wear: S.wear,
      taper: S.taper,
      edgeLow: S.edgeLow,
      rampShade: S.rampShade,
      gap: S.gap,
      chips,
      nicks: O.nicks,
      recess: O.recess,
      steps: O.steps,
      lip: O.lip,
      forceChip: O.forceChip || [],
      matched: !!S.feltMatched,
    };
    if (O.seated)
      Object.assign(opts, {
        taper: O.seat.taper,
        hot: hotField(d, B, O.seat.hot, stats, stats.box, O.seat.spread, O.seat.run),
      });
    let L = place(kit, B, C, opts);
    if (!open && !sliver) {
      const mid = [];
      for (const i of L.list)
        if (i.type === 'body' && i.cell.full && i.cell.pixel < 0.0032) {
          const r = offCentre(d.views, B.pt(i.x, i.y, B.top));
          if (r < 0.8)
            mid.push({
              c: i.cell,
              r,
              cls: kit.shapes[i.shape].cls,
              st: L.taken.get(i.cell.i * 4096 + i.cell.j).st,
              h: r4(cellHash(i.cell.i, i.cell.j, 4243))[0],
            });
        }
      if (mid.length >= 6) {
        mid.sort((a, b) => a.h - b.h);
        const more = {};
        const have = mid.filter((m) => m.cls === 'nick' || m.cls === 'chip').length;
        if (S.wear > 0.5 && O.nicks > 0 && have < 2) {
          const add = (more.nickAt = []);
          for (const m of mid) {
            if (have + add.length >= 2) break;
            if (m.cls === 'hex' && add.every((a) => Math.hypot(a.u - m.c.u, a.v - m.c.v) > 0.4)) add.push(m.c);
          }
        }
        if (!O.seated && O.steps > 0 && mid.filter((m) => m.st).length < 2)
          more.stepAt = mid.filter((m) => m.cls === 'hex').sort((a, b) => a.r - b.r)[Math.min(2, mid.length >> 2)]?.c;
        if (more.nickAt || more.stepAt) L = place(kit, B, C, { ...opts, ...more });
      }
    }
    for (const k in L.stats) stats[k] = (stats[k] || 0) + L.stats[k];
    for (const i of L.list) of.get(i.cell).list.push(i);
  }
  const roll = O.roll ?? (S.feltMatched ? 0.5 : 0.8);
  for (const P of patches) {
    const B = P.B,
      mine = P.list.filter((i) => i.type === 'body').map((i) => i.cell);
    if (!mine.length) continue;
    const hurt = sliver
      ? 1
      : P.list.some((i) => i.type === 'body' && kit.shapes[i.shape].cls === 'chip')
        ? 1.5
        : P.list.some((i) => i.type === 'body' && kit.shapes[i.shape].spec?.damage?.length)
          ? 1.1
          : 1;
    if (forced === null) {
      P.lv = Math.min(2, pick(P.px, t, hurt));
      P.first = O.seated ? firstOf(P) : d.live ? Math.min(2, pick(P.px * 0.9, t, hurt)) : P.lv;
      if (!d.live) P.last = P.lv;
    }
    const group = `dt-${stats.shot}-${P.key}`;
    const cast = O.cast && O.cast !== 'auto' ? O.cast : mine.some((c) => c.cut) ? 'coarse' : 'base';
    const common = { group, farError: far, bias, flat: ['edges'], shadow: cast, reduce: 'levels', team: 'surface' };
    const chains = { glaze: [], cut: [], detail: [] };
    for (let l = P.first; l <= P.last; l++) {
      const cap = Math.max(256, (G3[l] * mine.length * 0.6) | 0);
      const bufs = { glaze: new d.Buf(cap), cut: new d.Buf(256), detail: new d.Buf(cap) };
      let n = 0;
      for (const i of P.list) n += emit(kit, i, l, B, S, (s) => bufs[s], cache, CODE0, roll);
      stats.stored += n;
      if (l === P.lv) stats.drawn += n;
      for (const s in bufs)
        if (bufs[s].m)
          chains[s].push({ ...d.trim(bufs[s]), error: l === P.first ? 0 : Math.min(far * 0.9, E[l] * hurt) });
    }
    stats.patches++;
    stats.levels[P.lv] += mine.length;
    const extra = {};
    if (!d.live) {
      const pts = mine.map((c) => B.pt(clamp(c.u, 0, B.u1), c.v, B.top)),
        ctr = [0, 1, 2].map((a) => pts.reduce((s, p) => s + p[a], 0) / pts.length);
      extra.farError = 1;
      extra.bounds = [
        ...ctr,
        Math.max(...pts.map((p) => Math.hypot(p[0] - ctr[0], p[1] - ctr[1], p[2] - ctr[2]))) + 0.1,
      ];
    }
    const src = (s) => ({
      ...common,
      ...extra,
      levels: chains[s],
      ...(O.seated ? { data: [P.first, 1, 0, 0] } : P.first && d.live ? { data: [P.first, 0, 0, 0] } : {}),
    });
    const left = new Set(['glaze', 'cut'].filter((s) => chains[s].length));
    d.replace(
      mine,
      {
        face: ({ part }) => {
          const tg = tagOf(part),
            s = tg === SUB.cutnear ? 'cut' : tg === SUB.near ? 'glaze' : null;
          if (!s && (tg === SUB.far || tg === SUB.cutfar)) {
            if (!O.seated) return null;
            const f = tg === SUB.cutfar ? 'cut' : 'glaze';
            if (!left.has(f)) return false;
            left.delete(f);
            return src(f);
          }
          if (!s || !left.has(s)) return false;
          left.delete(s);
          return src(s);
        },
        felt: false,
        wall: false,
        chip: false,
        rim: false,
      },
      { ...common, ...extra, name: `dense-tiles-${P.key}`, keep: true },
    );
    for (const s of left)
      d.add(
        d.K.ownTiles,
        { ...src(s), keep: true },
        { name: `dense-tiles-${P.key}-${s}`, tag: s === 'cut' ? SUB.cutnear : SUB.near, band: B },
      );
    if (chains.detail.length)
      d.add(
        d.K.wall,
        { ...src('detail'), keep: true },
        { name: `dense-tiles-${P.key}-detail`, tag: TAG.detail, seed: 101, extra: [LAY.thick, 0, 0, 1] },
      );
  }
  if (O.seated) {
    kits.clear();
    WX = null;
  }
  return report();
}
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'dense-tiles',
  () => {
    kits.clear();
  },
]);
