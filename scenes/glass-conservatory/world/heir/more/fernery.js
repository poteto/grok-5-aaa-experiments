import { stockFor, about } from '../plant/lib.js';
import { kitSource } from '../plant/stock.js';
import { fbm, noise, rng } from '../../focus/foliage/j7/cover/util.js';
import * as DROP from '../../stage/drop.js';
import {
  views,
  survey,
  solids,
  eventSpace,
  EVENT,
  sunD,
  floorSunD,
  SIGHTLINES,
  wallX,
  roofAt,
  clamp,
  mix,
  ss,
  WING,
  ARCH,
  TANK,
  STAGE,
  BENCH,
  PIPE,
  BEDS,
  pathX,
  SOIL,
  PAVE,
  ROCK,
  holdGaps,
} from './site.js';
import { holdCrowns, holdLitter } from './hold.js';
import { Crowns, look } from './fronds.js';
import { fernKit, Specimens, cached } from './specimen.js';
import { corridorSpecimens, dropSpecimens, regrowHow } from './compose.js';
import { pruneFig } from './prune.js';
import { ahead as j8ahead } from '../../j8/hook.js';
import { growCover, joinCover, afterCommit, litter, pressCover } from './cover.js';

const TAXA = ['athyrium', 'dryopteris', 'thelypteris', 'davallia'];

const FG = 1.0;
const CORRIDOR = {
  name: 'corridor',
  t0: 15.8,
  t1: 21.4,
  p0: [-2.4, 1.42, -16.0],
  p1: [-2.44, 1.43, -16.8],
  q0: [-4.0, 1.6, -26.6],
  q1: [-4.04, 1.61, -27.4],
  mm: 25,
};

export async function plantWing(G, ctx) {
  const E = G.engine || ctx.engine,
    T = E?.options?.tune || {},
    t0 = performance.now(),
    st = { ms: {} };
  const lap = (k) => {
    st.ms[k] = Math.round(performance.now() - t0);
  };
  const r = rng(7301);
  holdGaps(G.hold);
  const F = survey(G.parts, (x, z) => G.ground(x, z));
  lap('survey');
  const C = views('corridor', CORRIDOR);
  const D = views('drop', DROP.SHOT);
  const cams = [C.a, C.m, C.b],
    dcams = [D.a, D.m, D.b],
    V = C.m,
    W = D.m;
  const EV = eventSpace(E, dcams);
  st.live = EV.live;
  lap('event');
  const zt = WING.zt,
    zEnd = WING.z0;
  const ray = (e, x, y, z, axis, at) => {
    const d = [x - e[0], y - e[1], z - e[2]],
      den = d[axis];
    if (Math.abs(den) < 1e-5) return null;
    const t = (at - e[axis]) / den;
    return t > 1 ? [e[0] + d[0] * t, e[1] + d[1] * t, e[2] + d[2] * t] : null;
  };
  const endLo = 0.55;
  const hidesHouse = (x, y, z, strict) => {
    for (const c of [C.a, C.b]) {
      const e = c.E;
      if (z > e[2] - 0.2) continue;
      const p = ray(e, x, y, z, 2, zEnd);
      if (
        p &&
        p[0] > WING.x0 - 0.05 &&
        p[0] < WING.x1 + 0.05 &&
        p[1] > (strict ? endLo : endLo + 0.35) &&
        p[1] < roofAt(p[0], zEnd) + 0.3
      )
        return true;
      const b = ray(e, x, y, z, 0, BENCH.x1 + 0.1);
      if (b && b[2] > zEnd && b[2] < BENCH.z1 + 0.5 && b[1] > 0.35 && b[1] < 2.2) return true;
      const k = ray(e, x, y, z, 0, TANK.x1);
      if (k && k[2] > TANK.z0 && k[2] < TANK.z1 && k[1] > 0.45 && k[1] < 1.3) return true;
      const s = ray(e, x, y, z, 0, STAGE.x0 - 0.1);
      if (s && s[2] > STAGE.z0 && s[2] < STAGE.z1 && s[1] > (strict ? 0.9 : 1.25) && s[1] < 2.4) return true;
    }
    return false;
  };
  const lines = (SIGHTLINES || [])
    .filter(
      (l) =>
        l.from &&
        l.to &&
        l.from[2] < WING.z1 + 2 &&
        !(DROP.SIGHTLINES || []).some((q) => q.from[0] === l.from[0] && q.from[2] === l.from[2]),
    )
    .map((l) => {
      const a = l.from,
        d = [l.to[0] - a[0], l.to[1] - a[1], l.to[2] - a[2]];
      return { a, d, l2: d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1, r: l.r };
    });
  const inLine = (x, y, z) => {
    for (const l of lines) {
      const px = x - l.a[0],
        py = y - l.a[1],
        pz = z - l.a[2],
        t = clamp((px * l.d[0] + py * l.d[1] + pz * l.d[2]) / l.l2);
      if (Math.hypot(px - l.d[0] * t, py - l.d[1] * t, pz - l.d[2] * t) < l.r) return true;
    }
    return false;
  };
  const pathD = (S, x, y, z) => {
    const a = S.a.E,
      b = S.b.E,
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t);
  };
  const nearLens = (x, y, z) => pathD(C, x, y, z) < 0.7 || pathD(D, x, y, z) < 0.9;
  const shell = (x, y, z) =>
    x < wallX(y, z) + 0.04 ||
    x > WING.x1 - 0.12 ||
    z < zEnd + 0.15 ||
    y > roofAt(x, z) - 0.3 ||
    Math.hypot(x - ARCH.pw, z - ARCH.z) < 0.2 ||
    (Math.abs(z - ARCH.z) < 0.12 && y > ARCH.se && x > ARCH.west);
  const evHit = (x, y, z) => (EV.near(x, z, 1.5) || y > 1.2 ? EV.hit(x, y, z) : 0);
  const hard = (x, y, z) => shell(x, y, z) || sunD(x, y, z) < 0.03 || evHit(x, y, z) !== 0 || nearLens(x, y, z);
  const inDrop = (x, y, z) => {
    for (const c of [D.a, D.b]) {
      const [u, v, d] = c.sc(x, y, z);
      if (d > 0.2 && d < 2.3 && u > -0.02 && u < 1.03 && v > -0.04 && v < 1.06) return true;
    }
    return false;
  };
  const ceil = (x, z) => (x < pathX(z) ? mix(1.25, 1.5, ss(WING.x0 + 0.4, WING.x0 + 1.6, x)) : 1.75);
  const bad = (x, y, z) =>
    hard(x, y, z) || inDrop(x, y, z) || inLine(x, y, z) || y > ceil(x, z) || hidesHouse(x, y, z, false);
  const floor = (x, z) => F.h(x, z);
  const edgeAt = (z) => F.edges(z) || [pathX(z) - 0.68, pathX(z) + 0.68];
  const EC = new Map();
  const edges = (z) => {
    const k = Math.round(z * 10);
    let e = EC.get(k);
    if (!e) EC.set(k, (e = edgeAt(k / 10)));
    return e;
  };
  const seat = (x, z, R = 0.5) => {
    for (let d = 0; d <= R; d += 0.06)
      for (let a = 0; a < (d ? 12 : 1); a++) {
        const px = x + Math.cos(a * 0.5236) * d,
          pz = z + Math.sin(a * 0.5236) * d;
        if (
          F.kindAt(px, pz) === SOIL &&
          F.kindAt(px + 0.06, pz) !== PAVE &&
          F.kindAt(px - 0.06, pz) !== PAVE &&
          !F.blocked(px, pz, 0.08)
        )
          return [px, Math.min(F.h(px, pz), F.top(px, pz)) - 0.01, pz];
      }
    return null;
  };
  const inWing = (p) =>
    p.root[2] < WING.z1 - 0.3 && p.root[2] > zEnd && p.root[0] > WING.x0 - 0.2 && p.root[0] < WING.x1 + 0.2;
  const here = G.plants.filter((p) => !p.dead && inWing(p) && !p.s.litter && !p.s.patch);
  const trunks = here.filter((p) => p.kind === 'treefern' || p.kind === 'tree');
  const nearTrunk = (x, z, d) => trunks.some((p) => !p.dead && Math.hypot(p.root[0] - x, p.root[2] - z) < d);
  const taken = [];
  const crowded = (x, z, d) => taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < d * (q[2] + 0.5));
  st.removed = 0;
  st.saved = 0;
  st.stock = 0;
  st.stockTris = 0;
  const drop = (p) => {
    if (G.remove(p)) {
      st.removed++;
      st.saved += p.tris;
      return true;
    }
    return false;
  };
  const swapped = [];
  for (const p of here)
    if (p.kind === 'palm' && !p.event && !p.s.pot && !p.host && p.root[2] > zt - 0.5 && p.root[2] < -13.5 && drop(p))
      swapped.push(p.root.slice());
  const S0 = solids(
    G.parts,
    trunks.map((p) => p.root),
    TANK.z0 - 1,
    Math.min(V.E[2] + 3, -13),
  );
  lap('solids');
  const solid = (x, y, z) =>
    S0(x, y, z) || shell(x, y, z) || evHit(x, y, z) !== 0 || nearLens(x, y, z) || sunD(x, y, z) < 0;
  const pools = {};
  const pool = (k) =>
    (pools[k] ||= (() => {
      let L = stockFor(G, k) || [];
      if (k === 'fern' || k === 'maidenhair') {
        const g = L.filter((e) => e.grown);
        if (g.length >= 4) L = g.filter((e, i) => i % 2 === 1);
      }
      if (k === 'bigfern') L = L.filter((e, i) => i === 0);
      return L;
    })());
  const share = (s, M, test, stop) => {
    const A = s.pts,
      n = A.length / 3;
    let h = 0;
    const lim = stop * n;
    for (let i = 0; i < A.length; i += 3) {
      const x = A[i],
        y = A[i + 1],
        z = A[i + 2];
      if (
        test(
          M[0] * x + M[1] * y + M[2] * z + M[3],
          M[4] * x + M[5] * y + M[6] * z + M[7],
          M[8] * x + M[9] * y + M[10] * z + M[11],
        ) &&
        ++h > lim
      )
        return 1;
    }
    return h / n;
  };
  const put = (k, at, h, o = {}) => {
    const L = pool(k);
    if (!L.length || !at) return null;
    const S =
      o.pick != null
        ? [L[o.pick % L.length]]
        : L.map((e) => [Math.abs(Math.log((e.height || h) / h)) + r() * 0.25, e])
            .sort((a, b) => a[0] - b[0])
            .slice(0, 2)
            .map((q) => q[1]);
    const near = EV.near(at[0], at[2], 1);
    for (const e of S) {
      const s = e.s;
      if (!s) continue;
      const k0 = clamp(h / s.height, o.fit?.[0] ?? 0.7, o.fit?.[1] ?? 1.35);
      for (const f of [1, 0.85, 0.72])
        for (let t = 0; t < (o.yaw != null ? 1 : 3); t++) {
          const M = about(s.root, at, o.yaw ?? r() * 6.283, k0 * f);
          if (near && share(s, M, (x, y, z) => EV.hit(x, y, z) !== 0 || nearLens(x, y, z), 0.0)) continue;
          if (share(s, M, o.test || bad, o.tol ?? 0.06)) continue;
          const p = G.clone(s, M, { events: true, tag: 'hrMore', ignoreKeepOut: true, wall: k === 'wallfern' });
          if (p) {
            st.stock++;
            st.stockTris += s.tris;
            if (!o.free) taken.push([at[0], at[2], Math.min(1.2, s.radius * k0 * f)]);
            return p;
          }
          return null;
        }
    }
    return null;
  };
  const kit = await fernKit(G, E);
  st.kit = !!kit;
  const L = look();
  let K = new Crowns(L),
    KD = new Crowns(L),
    seed = 11;
  const lodAt = (x, z) => {
    const d = Math.hypot(x - V.E[0], z - V.E[2]);
    if (kit && z > V.E[2] - 0.6 && !C.a.sees(x, 0.8, z, 0.25)) return 'far';
    return d < 2.2 ? 1 : d < 3.2 ? 'mid' : 'far';
  };
  const keep = (p) =>
    cams.some((c) => c.sees(p[0], p[1], p[2], 0.12)) || dcams.some((c) => c.sees(p[0], p[1], p[2], 0.15));
  const close = (x, y, z) => {
    const [u, v, d] = C.b.sc(x, y, z);
    return d > -0.2 && d < 1.15 && u > -0.1 && u < 1.1 && v > -0.1 && v < 1.1;
  };
  const solidC = (x, y, z) => solid(x, y, z) || close(x, y, z);
  const guard = kit ? cached((x, y, z) => EV.hit(x, y, z) !== 0) : (x, y, z) => EV.hit(x, y, z) !== 0;
  let dseed = 11;
  const regrowFor = (at, o, to = SR) => {
    if (!kit || o.floor === null) return null;
    const how = regrowHow(at, o, V, W);
    if (!how) return null;
    return (a, specs, taxon, q) => {
      const T = q.tape,
        L = how.keep ? specs.filter((s) => (T ? T.ask(T.play ? 0 : how.keep(s)) : how.keep(s))) : specs;
      if (!L.length) return 0;
      return to.regrow(a, L, {
        tape: T,
        sp: /dryo|dava/.test(taxon) && q.h < 0.9 ? 'male' : 'lady',
        seed: q.seed,
        guard: q.guard ? (at[2] < zt + 1 ? both : guard) : at[2] < zt + 1 ? floorGuard : null,
        floor,
        sway: q.sway ?? 1,
        ...how.o,
      });
    };
  };
  const crown = (at, o, KK = K) => {
    if (!at) return 0;
    const n = (held ? (a, q) => held.crown(KK, a, q, o) : (a, q) => KK.crown(a, q))(at, {
      regrow: KK === K ? regrowFor(at, o) : null,
      seed: KK === K ? seed++ : dseed++,
      floor,
      rest: floor,
      guard: EV.near(at[0], at[2], 1) ? guard : null,
      solid: KK === K ? solidC : solid,
      bad,
      keep: KK === K ? keep : null,
      lod: lodAt(at[0], at[2]),
      taxon: TAXA[seed % 4],
      ...o,
    });
    if (n && !o.free) taken.push([at[0], at[2], Math.min(1.2, (o.reach ?? o.h ?? 0.6) * 0.8)]);
    return n;
  };
  const SP = kit && new Specimens(kit),
    SD = kit && new Specimens(kit);
  let SR = kit && new Specimens(kit);
  const held = G.hold ? holdCrowns(G.hold, { F, EV, kit, K, KD, SR, floor, regrowFor }) : null;
  const strict = cached((x, y, z) => {
    const h = evHit(x, y, z);
    return (
      (h !== 0 && !(h === 1 && y < 0.7 && V.sc(x, y, z)[1] > 1.0)) ||
      sunD(x, y, z) < 0 ||
      floorSunD(x, y, z) < 0 ||
      nearLens(x, y, z)
    );
  });
  const hardNew = (x, y, z) => hard(x, y, z) || floorSunD(x, y, z) < 0.25;
  const floorGuard = cached((x, y, z) => floorSunD(x, y, z) < 0),
    both = (x, y, z) => guard(x, y, z) || floorGuard(x, y, z);
  const fg = clamp(Number.isFinite(+T.hrmorefg) && T.hrmorefg !== '' ? +T.hrmorefg : FG, 0, 2);
  st.fg = fg;
  for (let i = 0; i < 5; i++) r();
  seed += 4;
  for (const [u, v, R, reach] of [
    [-0.12, 0.84, 0.6, 0.5],
    [-0.1, 0.7, 0.5, 0.48],
    [-0.06, 0.58, 0.5, 0.5],
  ]) {
    const at = outside(F, W, EV, zt, u, v, R, 1.85);
    if (at) taken.push([at[0], at[2], reach * 0.8]);
  }
  {
    const g = W.ground(0.92, 0.95, 0);
    taken.push([g[0], g[2], 0.22 * 0.8]);
  }
  if (fg > 0.05) {
    if (kit)
      dropSpecimens(SD, {
        F,
        W,
        D,
        C,
        EV,
        hard: hardNew,
        r: rng(7301),
        st,
        zt,
        fg,
        find: (u, v, R, m) => outside(F, W, EV, zt, u, v, R, m),
      });
    else
      dropShot({
        F,
        W,
        D,
        EV,
        KD,
        crown: (at, o, KK) => crown(at, { ...o, free: true }, KK),
        hard,
        r: rng(7301),
        st,
        zt,
        fg,
      });
  }
  lap('drop');
  const lane = (u, v) => {
    const w = mix(0.2, 0.06, ss(0.7, 0.98, v));
    return v < 1.0 && Math.abs(u - 0.5) < w;
  };
  const rightTop = (u) => 0.56 + (1 - u) * 0.6;
  const fgBad = (x, y, z) => {
    if (hard(x, y, z) || inDrop(x, y, z) || inLine(x, y, z)) return true;
    const [u, v, d] = V.sc(x, y, z);
    if (d < 0.8) return true;
    if (lane(u, v)) return true;
    if (u < 0.5 && v < 0.6) return true;
    if (u > 0.5 && v < rightTop(u)) return true;
    return v < 0.8 && hidesHouse(x, y, z, u < 0.5);
  };
  const rootAt = (u, d, y = 0.8) => {
    let best = null;
    for (let dd = -0.4; dd <= 0.41; dd += 0.1)
      for (let du = -0.12; du <= 0.121; du += 0.03) {
        const p = V.pt(u + du, 0.8, d + dd);
        if (
          F.kindAt(p[0], p[2]) !== SOIL ||
          p[2] < zt + 0.25 ||
          nearTrunk(p[0], p[2], 0.35) ||
          F.blocked(p[0], p[2], 0.08)
        )
          continue;
        const k = F.cell(p[0], p[2]);
        if (F.dPave[k] < 0.15) continue;
        const g = F.h(p[0], p[2]);
        if (EV.room(p[0], p[2], g, 0.9) < 0.7) continue;
        const sc = Math.abs(du) * 3 + Math.abs(dd);
        if (!best || sc < best.sc) best = { sc, at: [p[0], g - 0.01, p[2]] };
      }
    return best && best.at;
  };
  const mass = (name, u, d, tips, o) => {
    const at = rootAt(u, d);
    if (!at) {
      st[name] = null;
      return;
    }
    const d0 = V.sc(at[0], at[1] + 0.8, at[2])[2];
    const aims = tips.map(([tu, tv, dd], i) => {
      const tip = V.pt(tu, tv, d0 + dd),
        len = Math.hypot(tip[0] - at[0], tip[1] - at[1], tip[2] - at[2]),
        mx = o.max || 1.25;
      if (len > mx) for (let j = 0; j < 3; j++) tip[j] = at[j] + ((tip[j] - at[j]) * mx) / len;
      return { tip, bow: 0.15, rank: 0.4 + 0.5 * ((i * 0.618) % 1) };
    });
    const dir = Math.atan2(V.E[2] - at[2] + V.fwd[1] * 1.4, V.E[0] - at[0] + V.fwd[0] * 1.4);
    const n = crown(at, {
      n: 0,
      aims,
      dir,
      spread: 1.6,
      reach: 0.9,
      lod: 'lace',
      bad: fgBad,
      face: V.E,
      faceK: 0.65,
      min: 3,
      sway: 0.5,
      wk: 0.98,
      fill: 1.02,
      dense: 1.03,
      pk: 1.0,
      ...o,
      old: kit ? name : null,
      free: !!kit,
    });
    if (kit) taken.push([at[0], at[2], Math.min(1.2, (o.reach ?? 0.9) * 0.8)]);
    st[name] = [at.map((v) => +v.toFixed(2)), n];
  };
  const strictNew = cached((x, y, z) => strict(x, y, z) || floorSunD(x, y, z) < 0.25);
  const sb = (x, y, z) =>
    strictNew(x, y, z) ||
    shell(x, y, z) ||
    sunD(x, y, z) < 0.03 ||
    inDrop(x, y, z) ||
    inLine(x, y, z) ||
    S0(x, y, z) ||
    close(x, y, z) ||
    V.sc(x, y, z)[2] < 1.0;
  if (kit) corridorSpecimens(SP, { V, C, F, seat, bad: sb, guard: strictNew, floor, st, zt, edges, nearTrunk });
  mass(
    'fgR1',
    1.0,
    2.3,
    [
      [1.01, 0.62, 0.15],
      [0.96, 0.68, 0.05],
      [0.925, 0.77, 0.0],
      [0.92, 0.89, -0.1],
      [0.98, 0.82, -0.15],
      [1.05, 0.76, 0.0],
      [0.96, 0.93, 0.0],
      [1.0, 0.72, 0.2],
    ],
    { h: 1.1, taxon: 'athyrium', max: 1.4, n: 4 },
  );
  mass(
    'fgR2',
    0.86,
    1.75,
    [
      [0.8, 0.82, 0.15],
      [0.75, 0.86, 0.05],
      [0.7, 0.93, 0.0],
      [0.81, 0.92, 0.1],
      [0.76, 0.98, -0.05],
      [0.64, 0.98, 0.05],
      [0.83, 0.88, 0.2],
      [0.6, 1.02, 0.0],
    ],
    { h: 0.95, taxon: 'thelypteris', max: 1.25, n: 3 },
  );
  mass(
    'fgL',
    0.05,
    1.85,
    [
      [0.02, 0.66, 0.25],
      [0.09, 0.75, 0.12],
      [0.16, 0.85, 0.0],
      [0.24, 0.95, -0.1],
      [0.07, 0.9, -0.15],
      [0.13, 0.8, 0.3],
      [0.04, 0.8, 0.1],
      [0.2, 0.9, 0.2],
      [0.3, 1.0, 0.0],
    ],
    { h: 1.0, taxon: 'dryopteris', n: 5, reach: 1.0 },
  );
  {
    const b2 = rootAt(0.12, 2.4);
    if (b2)
      crown(b2, {
        old: kit ? 'b2' : null,
        h: 1.05,
        reach: 1.05,
        n: 9,
        dir: Math.atan2(V.E[2] - b2[2] + V.fwd[1] * 1.4, V.E[0] - b2[0] + V.fwd[0] * 1.4),
        spread: 2.0,
        lod: 1,
        taxon: 'thelypteris',
        bad: fgBad,
        face: V.E,
        faceK: 0.55,
      });
  }
  lap('fg');
  const badE = (x, y, z) => {
    if (bad(x, y, z)) return true;
    const [u, v, d] = V.sc(x, y, z);
    return d > 0.3 && u > 0.6 && u < 1.1 && v < rightTop(Math.min(u, 1)) + 0.04;
  };
  const zA = Math.min(V.E[2] - 0.4, -13.2),
    zB = zt + 0.2;
  const groups = [
    [1.75, 1, 0.45, 1.15],
    [0.75, 1, 0.75, 1.15],
    [0.45, 1, 0.3, 0.8],
    [1.3, 1, 1.2, 1.25],
    [2.6, 1, 0.8, 1.25],
    [1.9, 0, 0.5, 1.1],
    [2.7, 0, 0.7, 1.2],
    [1.6, 0, 1.1, 1.0],
    [1.0, 0, 0.9, 1.0],
    [3.6, 1, 0.7, 1.25],
    [4.0, 0, 0.6, 1.15],
    [4.8, 1, 0.9, 1.2],
  ];
  let gi = 0;
  for (const [d, side, off, h] of groups) {
    const z = zt + d;
    gi++;
    const e = edges(z),
      sg = side ? 1 : -1,
      x = clamp((side ? e[1] : e[0]) + sg * off, WING.x0 + 0.5, WING.x1 - 0.5),
      taxon = TAXA[gi % 4];
    const seen = cams.some((c) => c.sees(x, 0.9, z, 0.2)),
      back = W.sees(x, 0.7, z, 0.1);
    if (!seen && !back) continue;
    const spots = seen
      ? [
          [0, 0, 1],
          [0.4, -0.35, 0.8],
          [0.05, 0.5, 0.7],
        ]
      : [[0, 0, 0.85]];
    for (const [a, b, k] of spots) {
      const at = seat(x + sg * a, z + b, 0.35);
      if (!at || at[2] < zB - 0.1 || crowded(at[0], at[2], 0.38) || nearTrunk(at[0], at[2], 0.25)) continue;
      const eye = seen ? V.E : W.E,
        dir = Math.atan2(eye[2] - at[2], eye[0] - at[0]);
      const bb = side ? badE : bad;
      if (!seen) {
        put('fern', at, h * k, { tol: 0.1, test: bb });
        continue;
      }
      if (k === 1 && off > 1 && put('bigfern', at, h, { tol: 0.08, test: bb })) continue;
      crown(at, {
        h: h * k,
        reach: h * k * 0.95,
        n: k === 1 ? 12 : 9,
        taxon,
        dir,
        spread: 2.3,
        lean: 0.15,
        face: eye,
        faceK: 0.5,
        tol: 1,
        bad: bb,
      });
    }
  }
  for (const p of swapped) {
    if (crowded(p[0], p[2], 0.4)) continue;
    const at = seat(p[0], p[2], 0.3);
    if (!at) continue;
    const bb = at[0] > pathX(at[2]) ? badE : bad;
    if (cams.some((c) => c.sees(at[0], 0.9, at[2], 0.1)))
      crown(at, { h: 1.05, n: 11, face: V.E, faceK: 0.5, tol: 1, bad: bb });
    else put('fern', at, 0.9, { tol: 0.1, test: bb });
  }
  lap('masses');
  for (const side of [0, 1]) {
    const sg = side ? 1 : -1;
    let i = side * 2;
    for (let z = Math.min(zA + 1.5, -13.6) - side * 0.3; z > zB; z -= r.u(0.45, 0.75)) {
      i++;
      const wave = fbm(z * 0.9, side * 7.3, 3);
      if (wave < 0.25) continue;
      const e = edges(z),
        ex = side ? e[1] : e[0],
        at = seat(ex + sg * r.u(0.22, 0.32), z, 0.25);
      if (!at) continue;
      const over = mix(0.2, 0.45, ss(0.3, 0.8, wave)),
        h = r.u(0.4, 0.65) * mix(0.85, 1.2, wave),
        aims = [];
      for (let j = 0; j < 4; j++) {
        const dz = (j - 1.5) * 0.28 + r.j(0.08),
          tx = ex - sg * over * r.u(0.6, 1.1),
          tz = z + dz + 0.1;
        aims.push({ tip: [tx, floor(tx, tz) + r.u(0.06, 0.22), tz], bow: 0.22, rank: 0.2 + j * 0.1 });
      }
      crown(at, {
        h,
        reach: h * 1.1,
        n: 5,
        aims,
        dir: side ? Math.PI : 0,
        spread: 1.7,
        lean: 0.2,
        low: 0.3,
        taxon: TAXA[(i >> 1) % 4],
        face: V.E,
        faceK: 0.4,
        free: true,
        min: 3,
      });
      if (r() < 0.6) put('maidenhair', seat(ex + sg * 0.2, z - 0.35, 0.2), r.u(0.28, 0.42), { free: true, tol: 0.1 });
    }
  }
  {
    const e = edges(zt + 0.4);
    for (const [off, h] of [
      [0.25, 0.8],
      [0.7, 1.0],
      [1.2, 1.05],
      [1.7, 1.0],
    ]) {
      const at = seat(e[1] + off, zt + 0.3, 0.25);
      if (!at) continue;
      const aims = [-0.5, -0.15, 0.2, 0.5].map((dx, j) => ({
        tip: [at[0] + dx - 0.25, r.u(0.15, 0.5), zt - r.u(0.4, 0.75)],
        bow: 0.25,
        rank: 0.2 + j * 0.1,
      }));
      crown(at, {
        h,
        reach: h,
        n: 7,
        aims,
        dir: -Math.PI / 2 - 0.7,
        spread: 1.8,
        face: V.E,
        faceK: 0.55,
        free: true,
        min: 3,
        lod: 'mid',
        bad: badE,
      });
    }
  }
  lap('edges');
  const wb = BEDS.find((b) => b.west);
  if (wb) {
    const ex = wb.b[2];
    const bedBad = (x, y, z) =>
      hard(x, y, z) ||
      inDrop(x, y, z) ||
      inLine(x, y, z) ||
      y > mix(1.6, 1.15, ss(zt, wb.b[1], z)) ||
      x > ex + 0.65 ||
      hidesHouse(x, y, z, true);
    const spots = [
      [0.6, 0.3, 1.15],
      [0.7, -0.2, 1.1],
      [0.25, -0.45, 0.75],
      [0.75, -0.9, 1.05],
      [0.3, -1.1, 0.7],
      [0.75, -1.45, 0.95],
      [0.3, -1.75, 0.6],
      [0.6, -2.1, 0.7],
    ];
    spots.forEach(([a, b, h], i) => {
      const x = ex - a,
        z = zt + b,
        k = F.kindAt(x, z);
      if (k !== SOIL && k !== ROCK) return;
      const at = [x, F.h(x, z) - (k === ROCK ? 0.06 : 0.01), z],
        aims = [];
      if (a < 0.4 && b < 0)
        for (let j = 0; j < 3; j++)
          aims.push({ tip: [ex + r.u(0.25, 0.5), r.u(0.1, 0.35), z + (j - 1) * 0.3], bow: 0.22, rank: 0.3 });
      crown(at, {
        h,
        reach: h * 1.05,
        n: a < 0.4 ? 6 : 10,
        aims,
        dir: 0.6,
        spread: 1.9,
        lean: 0.15,
        taxon: TAXA[(i >> 1) % 4],
        bad: bedBad,
        face: V.E,
        faceK: 0.6,
        lod: b > -0.5 ? 1 : 'mid',
        open: b > -0.5 ? undefined : 0.5,
        tol: 1,
        min: 4,
      });
    });
    for (let z = zt - 0.7; z > wb.b[1] + 0.2; z -= 0.55)
      put('maidenhair', seat(ex - 0.22, z, 0.15), r.u(0.35, 0.5), { free: true, tol: 0.1, test: bedBad });
  }
  lap('fill');
  let pockets = 0;
  const wallSolid = (x, y, z) =>
    x < wallX(y, z) + 0.02 ||
    S0(x, y, z) ||
    sunD(x, y, z) < 0 ||
    EV.hit(x, y, z) !== 0 ||
    (z < PIPE.z1 && z > PIPE.z0 && Math.abs(y - PIPE.y) < 0.08 && x < PIPE.x + 0.1) ||
    (Math.abs(z - PIPE.zd) < 0.12 && y < PIPE.y && x < PIPE.x + 0.15);
  const wallBad = (x, y, z) => x > WING.x0 + 1.1 || (hidesHouse(x, y, z, true) && x > WING.x0 + 0.6);
  const open = !(T.hrmoreopen != null && +T.hrmoreopen === 0);
  for (const [dz, y, s, cleared] of [
    [0.45, 1.95, 0.9, true],
    [-1.75, 1.75, 1.15],
    [-4.25, 1.9, 1.1],
  ]) {
    let z = zt + dz;
    for (const rb of WING.ribs) if (Math.abs(z - rb) < 0.4) z = rb + (z > rb ? 0.42 : -0.42);
    const at = [wallX(y, z) + 0.06, y, z];
    if (!cams.some((c) => c.sees(at[0] + 0.2, y, z, 0.05))) continue;
    const aims = [];
    for (let j = 0; j < 10; j++) {
      const a = (j / 9 - 0.5) * 2.5,
        up = [0.3, -0.42, -0.08][j % 3],
        len = s * r.u(0.5, 0.72);
      aims.push({
        tip: [at[0] + 0.08 + Math.cos(a) * len * 0.7, y + up * s * r.u(0.7, 1.2), z + Math.sin(a) * len],
        bow: 0.22,
        rank: up > 0 ? 0.8 : 0.3,
      });
    }
    const gone = open && cleared;
    const n = crown(at, {
      gone,
      h: 0.4 * s,
      reach: 0.5 * s,
      n: 0,
      aims,
      taxon: pockets % 2 ? 'dryopteris' : 'athyrium',
      bad: wallBad,
      solid: wallSolid,
      floor: null,
      rest: null,
      face: V.E,
      faceK: 0.9,
      lod: 'mid',
      free: true,
      min: 3,
      sway: 0.5,
      tone: 1.15,
      wk: 1.05,
    });
    if (!gone)
      put('wallfern', [at[0], y - 0.28 * s, z - 0.3 * s], 0.4 * s, {
        pick: 3 + 4 * (pockets % 2),
        yaw: -0.3,
        test: (x, yy, zz) => wallSolid(x, yy, zz),
        tol: 0.15,
        free: true,
      });
    if (n) pockets++;
    if (n && gone) st.cleared = (st.cleared || 0) + 1;
  }
  st.pockets = pockets - (st.cleared || 0);
  if (open)
    try {
      st.pruned = pruneFig(E, EVENT.id, { keep: (x, y, z) => dcams.some((c) => c.sees(x, y, z)) });
    } catch (e) {
      st.pruneErr = String(e.stack || e).slice(0, 300);
    }
  j8ahead(E, ['fig']);
  if (held) [K, KD, SR] = held.done();
  const cov = coverAndLitter({ G, E, F, W, EV, r, st, zt, fg, over: SD ? SD.G.filter((g) => g.over) : [] });
  lap('cover');
  const extra = (G.extraParts ||= []);
  for (const [KK, name] of [
    [K, 'hrMore-ferns'],
    [KD, 'hrMore-ferns-drop'],
  ]) {
    const g = KK.build();
    if (!g) continue;
    const s = kitSource(
      G,
      { id: 'fern', kind: 'fern', slot: 'grown', own: true },
      [{ name, mat: 'leaf', geometry: g, doubleSided: true }],
      name,
      1,
    );
    for (const k of s.kit) {
      const Wd = k.geometry.wind;
      for (const [a, b, f] of KK.calm)
        for (let i = a; i < b; i++) {
          Wd[i * 4] *= f;
          Wd[i * 4 + 2] *= f;
        }
      extra.push({ ...k.part, name, geometry: k.geometry, hrPlantSkip: true });
    }
  }
  for (const [SS, name] of [
    [SP, 'hrMore-ferns-spec'],
    [SD, 'hrMore-ferns-spec-drop'],
    [SR, 'hrMore-ferns-regrown'],
  ]) {
    const g = SS && SS.build();
    if (!g) continue;
    const s = kitSource(
      G,
      { id: 'fern', kind: 'fern', slot: 'grown', own: true },
      [{ name, mat: 'leaf', geometry: g, doubleSided: true }],
      name,
      1,
    );
    for (const k of s.kit) {
      const Wd = k.geometry.wind;
      for (const [a, b, f] of SS.calm)
        for (let i = a; i < b; i++) {
          Wd[i * 4] *= f;
          Wd[i * 4 + 2] *= f;
        }
      extra.push({ ...k.part, name, geometry: k.geometry, hrPlantSkip: true });
    }
  }
  if (kit) {
    st.specLog = [...SP.log, ...SD.log];
    st.specTris = SP.tris + SD.tris;
    st.regrown = [SR.crowns, SR.tris];
  }
  for (const p of cov) extra.push(p);
  const sp = kit ? [SP, SD, SR] : [];
  st.crowns = K.crowns + KD.crowns + sp.reduce((a, q) => a + q.crowns, 0);
  st.fronds = K.n + KD.n + sp.reduce((a, q) => a + q.n, 0);
  st.tris = Math.round(K.tris + KD.tris + st.stockTris + (st.specTris || 0) + (SR ? SR.tris : 0));
  st.dropTris = KD.tris + (SD ? SD.tris : 0);
  st.cam = V.E.map((v) => +v.toFixed(2));
  lap('all');
  if (E) E.hrMore = st;
  if (T.hrmorelog) console.log(JSON.stringify(st));
  return st.crowns + st.stock;
}

function outside(F, W, EV, zt, u, v, R = 0.6, minD = 1.5) {
  const g = W.ground(u, v, 0.05);
  let best = null;
  for (let a = -R; a <= R; a += 0.08)
    for (let b = -R; b <= R; b += 0.08) {
      const x = g[0] + a,
        z = g[2] + b;
      if (F.kindAt(x, z) !== SOIL || z < zt + 0.12) continue;
      const y = F.h(x, z);
      if (EV.room(x, z, y, 0.3) < 0.25 || W.sc(x, y, z)[2] < minD) continue;
      const s = Math.hypot(a, b);
      if (!best || s < best.s) best = { s, at: [x, y - 0.01, z] };
    }
  return best && best.at;
}

function dropShot({ F, W, D, EV, KD, crown, hard, r, st, zt, fg }) {
  const cams = [D.a, W, D.b];
  const near = (x, y, z, m = 1.32) => {
    for (const c of cams) {
      const [u, v, d] = c.sc(x, y, z);
      if (d < m && d > -0.5 && u > -0.08 && u < 1.08 && v > -0.08 && v < 1.08) return true;
    }
    return false;
  };
  const bad = (x, y, z) => hard(x, y, z) || EV.hit(x, y, z) !== 0 || near(x, y, z);
  const k = clamp(fg, 0.2, 1.6),
    cnt = (n) => Math.max(0, Math.round(n * k));
  const edge = (v) => (0.1 + 0.34 * clamp(v - 0.62, 0, 0.36)) * k;
  const badL = (x, y, z) => {
    if (bad(x, y, z)) return true;
    const [u, v, d] = W.sc(x, y, z);
    return d > 0.3 && u < 0.9 && u > edge(v) + 0.02;
  };
  const guard = (x, y, z) => EV.hit(x, y, z) !== 0 || near(x, y, z, 1.22);
  const o = {
    bad,
    lod: 3,
    face: W.E,
    faceK: 0.4,
    sway: 0.35,
    min: 2,
    hue: 0.7,
    tone: 0.78,
    tr: 0.9,
    seen: (x, y, z) => W.sees(x, y, z),
    guard,
  };
  const aim = (u, v, d, bow = 0.12) => ({ tip: W.pt(u * k, v, d), bow, rank: 0.4 + r() * 0.4 });
  const some = (L) => L.slice(0, Math.max(1, cnt(L.length)));
  const out = (st.drop = []);
  const add = (at, q) => {
    const n = crown(at, { ...o, ...q }, KD);
    out.push(at ? [+at[0].toFixed(2), +at[2].toFixed(2), n] : null);
    return n;
  };
  const find = (u, v, R, m) => outside(F, W, EV, zt, u, v, R, m);
  const dir = Math.atan2(W.R[2], W.R[0]);
  const L1 = find(-0.12, 0.95, 0.7, 1.5);
  add(L1, {
    h: 0.42,
    reach: 0.65,
    n: cnt(3),
    low: 0.3,
    bad: badL,
    taxon: 'athyrium',
    dir,
    spread: 1.5,
    aims: some([
      [0.2, 0.9, 1.6, 0.1],
      [0.15, 0.8, 1.65, 0.12],
      [0.11, 0.71, 1.7, 0.12],
      [0.21, 0.97, 1.55, 0.1],
      [0.08, 0.64, 1.75, 0.12],
      [0.17, 0.86, 1.75, 0.1],
    ]).map((a) => aim(...a)),
  });
  const L2 = find(-0.1, 0.76, 0.5, 1.85);
  if (L2 && (!L1 || Math.hypot(L1[0] - L2[0], L1[2] - L2[2]) > 0.3))
    add(L2, {
      h: 0.32,
      reach: 0.52,
      n: cnt(3),
      lod: 2,
      bad: badL,
      taxon: 'davallia',
      low: 0.25,
      dir,
      spread: 1.4,
      hue: 0.5,
      aims: some([
        [0.1, 0.72, 2.05, 0.1],
        [0.08, 0.65, 2.15, 0.1],
      ]).map((a) => aim(...a)),
    });
  const L3 = find(-0.06, 0.58, 0.5, 1.85);
  add(L3, {
    h: 0.38,
    reach: 0.55,
    n: Math.max(2, cnt(4)),
    lod: 1,
    taxon: 'dryopteris',
    low: 0.25,
    dir,
    spread: 1.4,
    hue: 0.4,
    aims: some([
      [0.08, 0.56],
      [0.1, 0.61],
    ]).map(([u, v]) => ({ tip: W.ground(u * k, v, 0.1), bow: 0.18, rank: 0.3 })),
  });
  const g = W.ground(0.97, 0.99, 0),
    R1 = [g[0], F.h(g[0], g[2]) - 0.005, g[2]],
    s = clamp(k, 0.6, 1.3);
  const badR = (x, y, z) => bad(x, y, z) || W.sc(x, y, z)[0] < 1 - 0.2 * k;
  const aimR = (u, v, d, bow = 0.12) => ({ tip: W.pt(1 - (1 - u) * k, v, d), bow, rank: 0.4 + r() * 0.4 });
  add(R1, {
    h: 0.2 * s,
    reach: 0.32 * s,
    n: cnt(3),
    low: 0.3,
    taxon: 'thelypteris',
    bad: badR,
    lod: 2,
    hue: 0.8,
    tint: [1.08, 1, 0.8],
    faceK: 0.3,
    dir: Math.atan2(-W.R[2] + W.fwd[1] * 0.5, -W.R[0] + W.fwd[0] * 0.5),
    spread: 1.5,
    aims: some([
      [0.85, 0.93, 1.55, 0.1],
      [0.91, 0.86, 1.6, 0.12],
      [0.84, 0.99, 1.5, 0.1],
      [0.96, 0.84, 1.65, 0.12],
    ]).map((a) => aimR(...a)),
  });
}

function coverAndLitter({ G, E, F, W, EV, r, st, zt, fg, over = [] }) {
  const fig = EV.to || EVENT.to;
  const dFig = (x, z) => Math.hypot(x - fig[0], z - fig[2]);
  const roomC = new Map();
  const room = (x, z, g) => {
    const k = Math.round(x * 25) * 4096 + Math.round(z * 25);
    let v = roomC.get(k);
    if (v === undefined) roomC.set(k, (v = EV.lowRoom(x, z, g, 0.24)));
    return v;
  };
  const COL = [
    {
      kind: 'sela',
      L: [
        [-0.02, 1.04, 0.24, 0.11],
        [0.12, 0.99, 0.17, 0.09],
        [0.25, 1.0, 0.12, 0.07],
        [0.35, 0.97, 0.08, 0.06],
        [0.42, 0.99, 0.05, 0.05],
      ],
    },
    {
      kind: 'sela',
      L: [
        [0.1, 0.97, 0.12, 0.09],
        [0.2, 0.91, 0.1, 0.07],
        [0.27, 0.87, 0.06, 0.05],
      ],
    },
    {
      kind: 'creep',
      L: [
        [0.0, 0.83, 0.17, 0.08],
        [0.1, 0.8, 0.12, 0.07],
        [0.18, 0.82, 0.08, 0.06],
        [0.24, 0.8, 0.05, 0.05],
      ],
    },
    {
      kind: 'sela',
      L: [
        [0.02, 0.67, 0.16, 0.1],
        [0.1, 0.65, 0.11, 0.08],
        [0.17, 0.68, 0.07, 0.05],
      ],
    },
    {
      kind: 'sela',
      L: [
        [1.02, 1.05, 0.22, 0.1],
        [0.9, 1.01, 0.15, 0.08],
        [0.8, 1.0, 0.1, 0.07],
        [0.72, 0.97, 0.06, 0.05],
      ],
    },
    {
      kind: 'creep',
      L: [
        [0.9, 1.0, 0.1, 0.07],
        [0.85, 0.94, 0.08, 0.06],
        [0.8, 0.91, 0.05, 0.05],
      ],
    },
  ];
  const lobes = [],
    KS = 0.7 * Math.sqrt(clamp(fg, 0, 2)),
    reachK = clamp(fg, 0, 1.4);
  if (fg > 0.05)
    COL.forEach((C, ci) => {
      const [u0, v0] = C.L[0],
        P = C.L.map(([u, v, rad, h]) => {
          const g = W.ground(u0 + (u - u0) * reachK, v0 + (v - v0) * reachK, 0);
          return [g[0], g[2], rad * KS, h];
        });
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[i + 1] || a,
          n = b === a ? 1 : Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.06));
        for (let j = 0; j < n; j++) {
          const t = j / n;
          lobes.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t), ci]);
        }
      }
    });
  const field = (x, z) => {
    let best = -9,
      h = 0,
      ci = -1;
    for (const l of lobes) {
      const dx = x - l[0],
        dz = z - l[1];
      if (Math.abs(dx) > 0.6 || Math.abs(dz) > 0.6) continue;
      const s = l[2] - Math.hypot(dx, dz);
      if (s > best) {
        best = s;
        h = l[3];
        ci = l[4];
      }
    }
    if (ci < 0) return [-9, 0, -1];
    const rag = (fbm(x * 5, z * 5, 17) - 0.5) * 0.16 + (noise(x * 13, z * 13, 23) - 0.5) * 0.06;
    return [best + rag * clamp(0.5 + h * 6, 0.5, 1.2), h, ci];
  };
  const fu = W.sc(fig[0], 0, fig[2])[0];
  const gap = (x, z) => {
    const [u, v] = W.sc(x, 0.02, z);
    return v > 0.6 && Math.abs(u - fu + (fbm(x * 4, z * 4, 53) - 0.5) * 0.08) < 0.08;
  };
  const mask = (x, z) => {
    const [u, v, d] = W.sc(x, 0.03, z);
    if (fg <= 0.05 || d < 0.6 || u < -0.15 || u > 1.15 || v > 1.2 || v < 0.42 || gap(x, z)) return 0;
    const df = dFig(x, z);
    if (df < 0.45) return 0;
    const k = F.cell(x, z);
    if (k < 0) return 0;
    const [s] = field(x, z);
    let m = ss(-0.03, 0.04, s);
    if (z > zt + 0.15 && v < 0.7) {
      const n = fbm(x * 2.6, z * 2.6, 31) - 0.5;
      m = Math.max(m, ss(0.2 * KS, 0.06 * KS, F.dSoil[k] + n * 0.5));
    }
    return m * ss(0.45, 0.6, df);
  };
  const pick = (x, z, e, q) => {
    const f = fbm(x * 1.8, z * 1.8, 8),
      a = q();
    if (e < 0.12) return a < 0.5 ? 'creep' : a < 0.8 ? 'moss' : 'sela';
    if (f < 0.4) return a < 0.7 ? 'sela' : 'fern';
    if (f < 0.62) return a < 0.55 ? 'creep' : a < 0.8 ? 'sela' : 'pilea';
    return a < 0.5 ? 'fern' : a < 0.8 ? 'sela' : 'moss';
  };
  const pickD = (x, z, e, q) => {
    const [s, h, ci] = field(x, z),
      a = q();
    if (ci < 0 || s < -0.05) return pick(x, z, e, q);
    const K = COL[ci].kind;
    if (K === 'moss') return a < 0.7 ? 'moss' : 'creep';
    if (h < 0.065 || e < 0.06) return a < 0.35 ? 'creep' : a < 0.6 ? 'moss' : a < 0.9 ? 'sela' : 'pilea';
    if (K === 'sela') return a < 0.7 ? 'sela' : a < 0.85 ? 'creep' : 'pilea';
    if (K === 'creep') return a < 0.6 ? 'creep' : a < 0.85 ? 'sela' : 'moss';
    if (K === 'fern') return a < 0.5 ? 'fern' : 'sela';
    return 'moss';
  };
  const blocked = (x, y, z) =>
    dFig(x, z) < 0.42 || (EV.hit(x, y, z) !== 0 && EV.hit(x, y, z) !== 4) || EV.hides(x, y, z);
  const box = [-3.9, zt - 0.9, -1.2, zt + 3.4];
  const extra = [
    [0.12, 0.98, 'fern', 0.5, 0.7, false],
    [0.08, 0.81, 'sela', 0.6, 1, false],
    [0.22, 0.92, 'pilea', 0.5, 0.6, true],
    [0.17, 0.81, 'pilea', 0.5, 0.6, true],
    [0.82, 1.0, 'pilea', 0.5, 0.6, true],
  ]
    .map(([u, v, ...q]) => {
      const g = W.ground(u, v, 0);
      return [g[0], g[2], ...q];
    })
    .filter((q) => field(q[0], q[1])[0] > 0.02);
  let leaves = 0;
  const grown = [],
    join = (rec) => {
      if (rec?.leaves) {
        grown.push(rec);
        leaves += rec.leaves.length / 16;
      }
    };
  if (fg > 0.05)
    try {
      const R = growCover(F, box, {
        cell: 0.04,
        mask,
        room: (x, z, g) => {
          const [s, h] = field(x, z);
          return Math.min(room(x, z, g), h ? Math.max(0.05, h * mix(0.6, 1.2, ss(0, 0.2, s))) : 0.2);
        },
        hard: (x, z, y) => blocked(x, y + 0.02, z) || gap(x, z),
        spill: (x, z) => 0.01 + 0.08 * ss(0.45, 0.8, fbm(x * 7, z * 7, 41)),
        pick: pickD,
        extra,
        alt: (id, q) => (id === 'fern' ? q() < 0.3 : undefined),
        taper: 0.6,
        budget: Math.round(clamp(30000 * fg, 8000, 50000)),
        lai: 1.7,
        step: 0.09,
        hk: 0.7,
        size: 0.55,
        seed: 71,
        imp: () => 0.4,
      });
      if (R) {
        st.pressed = pressCover(R.rec, over, F);
        join(R.rec);
        st.cover = R.stats.counts;
      }
    } catch (e) {
      st.coverErr = String(e.stack || e).slice(0, 300);
    }
  const wb = BEDS.find((b) => b.west);
  if (wb)
    try {
      const ex = wb.b[2],
        zb = wb.b[1];
      const m2 = (x, z) => {
        const k = F.cell(x, z);
        if (k < 0 || F.kind[k] === SOIL || F.prop[k] > F.H[k] + 0.03) return 0;
        const dx = Math.max(0, x - ex),
          dz = Math.max(0, zb - z),
          d = Math.hypot(dx, dz),
          w = fbm(z * 1.3 + x, 3.1, 29);
        if (z > zt + 0.1) return 0;
        return ss(0.12 + 0.35 * ss(0.35, 0.8, w), 0.05, d + (fbm(x * 4, z * 4, 5) - 0.5) * 0.2);
      };
      const R = growCover(F, [WING.x0, zb - 0.6, ex + 0.7, zt + 0.2], {
        mask: m2,
        room: () => 0.2,
        hard: (x, z, y) => EV.near(x, z) && blocked(x, y + 0.02, z),
        pick,
        budget: 14000,
        step: 0.2,
        hk: 0.9,
        seed: 72,
        imp: () => 0.2,
      });
      if (R) join(R.rec);
    } catch (e) {
      st.coverErr2 = String(e.stack || e).slice(0, 300);
    }
  st.leaves = leaves;
  if (grown.length)
    afterCommit(G, () => {
      try {
        for (const rec of grown) joinCover(E, G.recs, rec);
      } catch (e) {
        st.coverErr = String(e.stack || e).slice(0, 300);
      }
    });
  const list = [];
  const ok = (x, z, m = 0.55) => {
    const k = F.kindAt(x, z);
    return (
      k === PAVE &&
      field(x, z)[0] < -0.06 &&
      dFig(x, z) > m &&
      !EV.hit(x, F.h(x, z) + 0.02, z, true) &&
      !F.blocked(x, z, 0.05)
    );
  };
  const drift = (x, z, n, rad, k = 1, m, q = r) => {
    for (let i = 0; i < n; i++) {
      const px = x + q.g(rad * 0.5),
        pz = z + q.g(rad * 0.5);
      if (ok(px, pz, m)) list.push([px, F.top(px, pz) + 0.004 + i * 0.0006, pz, k * q.u(0.6, 1.05), q() < 0.3]);
    }
  };
  const rd = rng(811),
    onScreen = (u, v, n, rad, k) => {
      const g = W.ground(u, v, 0);
      drift(g[0], g[2], n, rad, k, 0.55, rd);
    };
  onScreen(0.33, 0.85, 6, 0.2, 0.8);
  onScreen(0.42, 0.92, 4, 0.15, 0.75);
  onScreen(0.7, 0.91, 4, 0.14, 0.75);
  onScreen(0.18, 0.6, 7, 0.25, 0.9);
  onScreen(0.3, 0.52, 7, 0.3, 1);
  onScreen(0.33, 0.72, 3, 0.2, 0.7);
  onScreen(0.58, 0.95, 3, 0.12, 0.7);
  onScreen(0.26, 0.66, 3, 0.15, 0.8);
  if (wb) for (let z = zt - 0.4; z > wb.b[1] - 0.2; z -= r.u(0.5, 0.8)) drift(wb.b[2] + 0.3, z, 5, 0.3, 1);
  for (let x = -1.6; x < 0; x += 0.6) drift(x, zt - 0.4, 5, 0.3, 1);
  const L = G.hold ? holdLitter(G.hold, list, ok) : list;
  st.litter = L.length;
  return litter(G.parts, L, 9);
}
