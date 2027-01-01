import { cut, keepInst, settle, occGain } from '../bot.js';
import { views, seen, nearEvent, seedOf } from '../geo.js';
import { grow } from './kit.js';
import { Field } from './plant.js';
import { survey, crowns, stems } from './read.js';
import { TUNE, HEROES } from './compose.js';
import { sub, dist, clamp, rng } from './vec.js';
import { GX, GY, cellOf, fitOf, probe } from './fit.js';
import { growAll } from '../../../../../fast/cpu/palm.js';

const UNIT = { kentia: 0.25, areca: 0.22 };

function guideOf(c, n, L, O, skip) {
  const F = c.F.filter((f) => f.len > 0.3)
    .map((f) => {
      const a = f.S[0],
        m = f.S[4],
        b = f.S[6];
      const yaw = Math.atan2(m[2] - a[2] + (b[2] - a[2]), m[0] - a[0] + (b[0] - a[0]));
      return { f, yaw, rise: (b[1] - a[1]) / f.len };
    })
    .filter((g) => !skip || !skip(g.yaw * 57.2958))
    .sort((x, y) => y.rise - x.rise);
  const out = [];
  for (let i = 0; i < n && F.length; i++) {
    if (n > F.length && i >= F.length) break;
    const g = F[n >= F.length ? i : Math.floor(((i + 0.5) * F.length) / n)],
      k = L / c.len;
    const Lf = clamp(g.f.len * k, L * 0.8, L * 1.2),
      sc = Lf / g.f.len,
      a = g.f.S[0];
    out.push({
      yaw: g.yaw,
      L: Lf,
      pts: [2, 4, 6].map((j) => [
        j / 6,
        sub(
          [0, 1, 2].map((q) => a[q] + (g.f.S[j][q] - a[q]) * sc),
          O,
        ),
      ]),
    });
  }
  return out;
}

export function sites(parts) {
  const { fronds, loose } = survey(parts),
    C = crowns(fronds),
    S = stems(parts);
  const pairs = [];
  for (const c of C)
    for (const s of S) {
      const dh = Math.hypot(c.at[0] - s.top[0], c.at[2] - s.top[2]),
        dy = Math.abs(c.at[1] - s.top[1]);
      if (dh < 0.3 && dy < 0.4)
        pairs.push([dh + dy + (c.cls === 1 ? (s.more.length ? -0.2 : 0.2) : s.more.length ? 0.3 : 0), c, s]);
    }
  pairs.sort((a, b) => a[0] - b[0]);
  for (const [, c, s] of pairs)
    if (!c.stem && !s.c) {
      c.stem = s;
      s.c = c;
    }
  const G = [];
  for (const c of C.slice().sort((a, b) => b.at[1] - a.at[1])) {
    if (!c.stem || c.F.length < 2) continue;
    let g =
      c.cls === 2 &&
      G.find(
        (g) =>
          g.cls === 2 &&
          Math.abs(g.C[0].stem.ph - c.stem.ph) < 1e-5 &&
          Math.hypot(g.C[0].stem.foot[0] - c.stem.foot[0], g.C[0].stem.foot[2] - c.stem.foot[2]) < 1,
      );
    if (!g) G.push((g = { cls: c.cls, sp: c.cls === 1 ? 'kentia' : 'areca', C: [], extra: [] }));
    g.C.push(c);
  }
  for (const s of S)
    if (!s.c) {
      const g = G.find(
        (g) => g.cls === 2 && Math.abs(g.C[0].stem.ph - s.ph) < 1e-5 && dist(g.C[0].stem.foot, s.foot) < 1,
      );
      if (g) {
        g.extra.push(s);
        s.c = g;
      }
    }
  for (const g of G) {
    const n = g.C.length;
    g.at = [0, 1, 2].map((j) => g.C.reduce((a, c) => a + c.stem.foot[j], 0) / n);
    g.at[1] += 0.05;
    g.top = Math.max(...g.C.flatMap((c) => c.F.flatMap((f) => f.S.map((p) => p[1]))));
    g.area = g.C.reduce((a, c) => a + c.area, 0);
    g.L = g.C.reduce((a, c) => a + c.len, 0) / n;
  }
  return { G, fronds, loose };
}

function cover(v, fronds) {
  const A = new Uint8Array(GX * GY);
  for (const f of fronds) {
    if (f.dead) continue;
    const rad = f.len * 0.22;
    for (let k = 2; k <= 6; k++) {
      const p = f.S[k],
        d = dist(p, v.e),
        c = cellOf(v, p[0], p[1], p[2]);
      if (c < 0) continue;
      const n = Math.min(4, Math.round((rad / (d * v.tv * 2)) * GY)),
        ci = c % GX,
        cj = (c / GX) | 0;
      for (let j = -n - 1; j <= n; j++)
        for (let i = -n; i <= n; i++) {
          const a = ci + i,
            b = cj + j;
          if (a >= 0 && b >= 0 && a < GX && b < GY) A[b * GX + a] = 1;
        }
    }
  }
  return A;
}

function clumpShade(list, k) {
  if (!list.length || !k) return;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const { at } of list)
    for (let j = 0; j < 3; j++) {
      lo[j] = Math.min(lo[j], at[j] - 4);
      hi[j] = Math.max(hi[j], at[j] + (j === 1 ? 9 : 4));
    }
  const f = new Field(lo, hi, 0.4);
  for (const { parts, at } of list) {
    const g = parts[0].geometry,
      P = g.position,
      I = g.index,
      E = g.extra;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (E[I[t] * 4] >= 62) continue;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx,
        fi = f.idx(P[a] + at[0], P[a + 1] + at[1], P[a + 2] + at[2]);
      if (fi >= 0) f.A[fi] += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    }
  }
  let s = 0,
    n = 0;
  const q = [0, 0, 0];
  for (const { parts, at } of list) {
    const P = parts[0].geometry.position;
    for (let i = 0; i < P.length; i += 60) {
      q[0] = P[i] + at[0];
      q[1] = P[i + 1] + at[1];
      q[2] = P[i + 2] + at[2];
      s += Math.log(f.depth(q) + 0.6);
      n++;
    }
  }
  const m = s / Math.max(1, n);
  for (const { parts, at } of list) {
    const g = parts[0].geometry,
      P = g.position,
      C = g.color;
    for (let i = 0, j = 3; i < P.length; i += 3, j += 4) {
      q[0] = P[i] + at[0];
      q[1] = P[i + 1] + at[1];
      q[2] = P[i + 2] + at[2];
      const d = clamp(-k * (Math.log(f.soft(q) + 0.6) - m), -1.2, 0.25);
      C[j] = clamp(C[j] + d * 0.25);
    }
  }
}

export default async function swap(parts, ctx) {
  const t0 = performance.now(),
    tune = ctx.fol?.tune || {};
  const { G, fronds, loose } = sites(parts);
  const V = views(3),
    shots = [...new Set(V.map((v) => v.shot))],
    byShot = Object.fromEntries(shots.map((s) => [s, V.filter((v) => v.shot === s)]));
  const gainOf = occGain(ctx);
  const drops = new Map(),
    gone = new Map();
  let removed = 0,
    made = 0,
    count = 0;
  const mark = (p, r) => {
    let a = drops.get(p);
    if (!a) drops.set(p, (a = new Uint8Array(p.geometry.position.length / 3)));
    a.fill(1, r.lo, r.hi + 1);
    removed += (r.t1 - r.t0) / 3;
  };
  const drop = (f) => {
    const { p, i, F } = f.src;
    if (i >= 0) {
      let m = gone.get(p);
      if (!m) gone.set(p, (m = new Set()));
      if (!m.has(i)) {
        m.add(i);
        removed += p.geometry.index.length / 3;
      }
    } else {
      for (const r of F.runs) mark(p, r);
      for (const l of f.more || []) mark(l.src.p, l.run);
    }
  };
  const bins = new Map(),
    taken = [];
  const CV = shots.map((s) => byShot[s][1]).map((v) => ({ v, A: cover(v, fronds) }));
  const only = tune.palm_only,
    plans = [];
  for (const g of G) {
    if (!TUNE.species.includes(g.sp) || (only && only !== g.cls)) continue;
    const c0 = g.C[0];
    const hero = HEROES.find(
      (h) => h.sp === g.sp && g.C.some((c) => Math.hypot(h.at[0] - c.at[0], h.at[1] - c.at[2]) < (h.r || 0.4)),
    );
    if (hero?.skip) continue;
    let vis = 0,
      shot = null;
    for (const s of shots) {
      const k = Math.max(...g.C.map((c) => seen(byShot[s], c.at[0], c.at[1] + c.len * 0.2, c.at[2], c.len)));
      if (k > vis) {
        vis = k;
        shot = s;
      }
    }
    if (!hero && vis < (tune.palm_seen ?? TUNE.seen)) continue;
    if (TUNE.shots && !hero && !TUNE.shots.some((s) => seen(byShot[s] || [], ...c0.at, c0.len) > TUNE.seen)) continue;
    if (nearEvent(c0.at[0], c0.at[1], c0.at[2], 0.3)) continue;
    const cam = byShot[hero?.shot || shot][1];
    const r = rng(seedOf(...g.at));
    const lod = hero?.lod ?? (vis > 0.6 ? 0 : vis > 0.16 ? 1 : 2);
    const old = g.C.flatMap((c) => c.F.flatMap((f) => [f.S[3], f.S[5]]));
    const O = g.at,
      L0 = g.L;
    const near = CV.filter((q) => dist(q.v.e, c0.at) < 14 && seen([q.v], c0.at[0], c0.at[1], c0.at[2], L0 * 1.5) > 0.1);
    const tx = cam.e[0] - c0.at[0],
      tz = cam.e[2] - c0.at[2],
      tl = Math.hypot(tx, tz) || 1,
      face = [tx / tl, tz / tl];
    const site = { O, L0, top: g.top, old, near, hero: hero ? HEROES.indexOf(hero) : -1, tx: tx / tl, tz: tz / tl };
    const sizeFor = (c, n) => {
      let L = hero?.L ? hero.L * (g.sp === 'areca' ? clamp(c.len / c0.len, 0.75, 1.1) : 1) : c.len * TUNE.len[g.sp];
      if (!hero?.L) {
        const want = Math.min(c.area, c.F.length * 0.27 * c.len * c.len) * TUNE.full[g.sp],
          have = n * UNIT[g.sp] * L * L;
        L *= clamp(Math.sqrt(want / have), 0.88, 1.12);
      }
      return L;
    };
    const seed = hero?.seed ?? 1 + Math.floor(r() * 4);
    const fit = {
      face,
      wear: hero?.wear ?? 0,
      dead: hero?.dead ?? 0,
      clean: true,
      give: hero?.give ?? 18,
      tint: hero?.tint,
      lift: hero?.lift,
      wsc: hero?.wsc ?? TUNE.wsc?.[g.sp],
    };
    if (g.sp === 'kentia') {
      const n = hero?.n || clamp(Math.round(c0.F.length * 0.95), 7, 15);
      Object.assign(fit, {
        n,
        L: sizeFor(c0, n),
        top: sub([c0.at[0], c0.at[1] + (hero?.dy || 0.03), c0.at[2]], O),
        stems: 1,
        fixed: hero?.fixed,
        yaw: hero?.yaw,
        deep: 0.1,
      });
      fit.small = hero?.small ?? fit.L < 1.25;
      if (hero?.fixed) {
        const free = [...Array(n).keys()].filter((i) => !hero.fixed.some((f) => f.slot === i));
        const near = (y) => hero.fixed.some((f) => Math.abs(((y - f.yaw + 540) % 360) - 180) < (hero.clear ?? 35));
        const G2 = guideOf(c0, free.length, fit.L, O, near);
        fit.guide = [];
        free.forEach((i, j) => (fit.guide[i] = G2[j]));
      } else fit.guide = guideOf(c0, n, fit.L, O);
      fit.trunk = fit.top[1];
    } else {
      fit.canes = g.C.map((c, i) => {
        const n = clamp(c.F.length, 4, 6),
          L = sizeFor(c, n);
        return {
          foot: sub([c.stem.foot[0], c.stem.foot[1] + 0.05, c.stem.foot[2]], O),
          top: sub(c.at, O),
          L,
          n,
          fixed: hero?.canes?.[i],
          guide: guideOf(c, n, L, O),
        };
      });
      fit.L = fit.canes[0].L;
    }
    fit.budget = hero?.budget || (g.sp === 'kentia' ? [30000, 9000, 3000][lod] : [50000, 14000, 4000][lod]);
    let gs = 0,
      gn = 0;
    for (const c of g.C) {
      for (const f of c.F) {
        const gp = f.lv ? f.lv.src.p : f.src.p,
          v = f.lv ? f.lv.run.hi : f.v;
        let q = gainOf(gp, v);
        if (f.src.i >= 0 && gp.occlCoded) q += f.src.p.instances[f.src.i * 16 + 15];
        gs += q;
        gn++;
        drop(f);
      }
      mark(c.stem.p, c.stem);
      for (const m of c.stem.more) mark(m.p, m);
      taken.push(c);
    }
    for (const s of g.extra) mark(s.p, s);
    const dg = clamp((gn ? gs / gn : 0) * (tune.palm_carry ?? 0.4) + (hero?.gain || 0), -0.8, 0.15) * 0.25;
    plans.push({ g, sp: g.sp, seed, lod, height: g.top - O[1], fit, site, dg });
  }
  let out;
  const grown = await growAll(
    plans,
    (p) => grow(p.sp, { seed: p.seed, lod: p.lod, height: p.height, fit: { ...fitOf(p.site), ...p.fit } }),
    probe,
    () => {
      for (const f of fronds) if (f.dead && taken.some((c) => c.cls === f.cls && dist(c.at, f.root) < 0.5)) drop(f);
      for (const l of loose) if (taken.some((c) => c.cls === l.cls && dist(c.at, l.at) < 0.6)) mark(l.src.p, l.run);
      out = parts.map((p) =>
        drops.has(p) ? cut(p, drops.get(p)) : gone.has(p) ? keepInst(p, (i) => !gone.get(p).has(i)) : p,
      );
    },
  );
  for (let i = 0; i < plans.length; i++) {
    const { g, dg } = plans[i],
      O = g.at,
      P = grown[i];
    if (dg) {
      const A = P[0].geometry.color;
      for (let i = 3; i < A.length; i += 4) A[i] = clamp(A[i] + dg);
    }
    made += P.reduce((a, p) => a + p.geometry.index.length / 3, 0);
    count++;
    const key = Math.floor(O[2] / 8);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push({ parts: P, at: O });
  }
  clumpShade([...bins.values()].flat(), tune.palm_clump ?? TUNE.clump ?? 0);
  for (const [k, L] of bins) out.push(...settle(L, ctx, 'palm' + k));
  if (ctx.engine?.fol7)
    Object.assign(ctx.engine.fol7.stats, {
      palmSites: G.length,
      palmPlants: count,
      palmTris: made,
      palmCut: removed,
      palmMs: Math.round(performance.now() - t0),
    });
  return out;
}

export async function late(parts, ctx, data, H) {
  return (await import('./beds.js')).lateBeds(parts, ctx, data, H);
}
