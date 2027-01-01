import { aheadImages, open, library, expand } from '../../focus/foliage/j7/bloom/core.js';
import { forEngine, replant, region, about, stockFor } from '../plant/lib.js';
import { rng, noise, clamp, mix, mul } from '../plant/util.js';
import { BLOOM } from './settings.js';
import { restage } from './perch.js';
import { varyHeads, redose } from './heads.js';
import { ahead, take } from '../../../fast/cpu/early.js';

const MAT = 'hrBloom',
  FILE = '../../heir/bloom/drifts';

async function fetchDrifts() {
  const t = performance.now(),
    D0 = await open(FILE + '.bin'),
    lib = library(D0),
    D = BLOOM.perch.heads ? varyHeads(D0, lib, 'perch', BLOOM.perch.heads) : D0,
    J = { D, lib, ms: performance.now() - t };
  J.B = load(J);
  return J;
}

function load({ D, lib, ms }, taken = []) {
  const t = performance.now(),
    floor = taken.filter((s) => s[3] < 1);
  const hit = (x, z) => floor.some((s) => Math.hypot(s[0] - x, s[1] - z) < s[2] + 0.1);
  let gave = 0;
  const off = (g) =>
    BLOOM.drifts[g.bin]?.off || (g.at && g.bin !== 'pots' && g.bin !== 'perch' && hit(g.at[0], g.at[2]) && ++gave);
  const out = expand(D, lib, { skip: off }).map((o) =>
    o.name === 'perch' && BLOOM.perch.restage ? restage(o, BLOOM.perch.restage) : o,
  );
  const parts = out.map((o) => {
    const g = o.geometry,
      d = BLOOM.drifts[o.name];
    if (d?.dose != null) {
      const C = g.color,
        E = g.extra,
        f = redose((D.H.drifts || []).find((q) => q.id === o.name)?.dose, d.dose, 1);
      for (let i = 0; i < C.length; i += 4)
        if (E[i] === 1) for (let j = 0; j < 3; j++) C[i + j] = Math.min(1, C[i + j] * f[j]);
    }
    if (d && (d.conc != null || d.gain != null)) {
      const C = g.color,
        E = g.extra,
        k = d.conc ?? 1,
        gn = d.gain ?? 1;
      for (let i = 0; i < C.length; i += 4)
        if (E[i] === 1)
          for (let j = 0; j < 3; j++)
            C[i + j] = Math.min(1, (0.62 * Math.max(0.002, (C[i + j] * 4) / 0.62) ** k * gn) / 4);
    }
    return {
      name: 'hrbloom-' + o.name,
      mat: MAT,
      gen: 'extra',
      geometry: g,
      doubleSided: true,
      lod: true,
      keep: true,
      settle: 'fixed',
      bkTag: 'flowers',
      hrPlantSkip: true,
      hrBloom: o.name,
      hrBloomSpans: o.spans,
    };
  });
  return {
    parts,
    heads: D.heads?.length || 0,
    perch: out.find((o) => o.name === 'perch')?.roots || [],
    H: { ...D.H, room: (D.H.room || []).filter((d) => !hit(d[1], d[2])) },
    gave,
    ms: Math.round(ms + performance.now() - t),
    tris: out.reduce((s, o) => s + o.geometry.index.length / 3, 0),
  };
}

async function tend(G, B) {
  const S = BLOOM,
    F = S.fill,
    r = rng(4242),
    st = (B.stats = { swapped: 0, removed: 0, cleared: 0, spared: 0, calmed: 0 });
  const room = (B.H.room || []).filter((d) => !S.drifts[d[0]]?.off);
  const pots = S.drifts.pots?.off ? [] : B.H.pots || [];
  const inRoom = (x, z, k = 1) => room.some((d) => Math.hypot(d[1] - x, d[2] - z) < d[3] * k);
  const may = (p) => (p.event === 'perch' && S.perch.on ? { events: true } : {});
  const garden = G.o?.ctx?.garden;
  const kinds = new Set(S.room.kinds);
  for (const p of G.plants) {
    if (p.dead || p.host || p.s.pot || p.s.stump || !kinds.has(p.kind) || p.height > S.room.maxH) continue;
    if (
      room.some(
        (d) =>
          Math.abs(d[1] - p.root[0]) < d[3] &&
          Math.hypot(d[1] - p.root[0], d[2] - p.root[2]) < d[3] &&
          p.height < d[4] &&
          p.height > (d[5] || 0),
      )
    )
      st.cleared += G.remove(p);
  }
  const K = S.backdrop,
    back = K?.on ? region(K.in) : null;
  let calm = null;
  if (back && !F.kit) {
    const all = stockFor(G, K.kind).filter((e) => e.grown);
    calm = all.filter((e) => K.taxon.includes(e.taxon));
    if (!calm.length) calm = all.length ? all : null;
  }
  const calmOpts = { tint: K?.tint, ...(calm ? { pool: calm, spread: 3 } : {}) };
  const fitH = (x, y, z, h) => {
    if (!garden) return h;
    for (let i = 0; i < 4 && h > 0.35; i++) {
      const t = y + h;
      if ((garden.sunD?.(x, t, z) ?? 9) > 0.1 && (garden.clearD?.(x, t, z) ?? 9) > 0.1) break;
      h *= 0.85;
    }
    return h;
  };
  const put = (what, x, y, z, h, o = {}) =>
    G.place(what, x, y, z, {
      height: h,
      fit: [0.6, 1.4],
      seed: 100 + st.removed + st.calmed * 7,
      kit: F.kit || undefined,
      tag: 'hrbloom-fill',
      sink: 0.01,
      ...o,
    });
  const V = S.view,
    views = (B.H.view || [])
      .filter((v) => !S.drifts[v[0]]?.off)
      .map((v) => region({ capsule: [v[1], v[2], v[3], v[4], v[5], v[6], v[7] * 0.7, v[7]] }));
  const inView = (x, y, z) => views.some((R) => R.d(x, y, z) < 0.1);
  if (V.on && views.length)
    for (const p of G.plants) {
      if (
        p.dead ||
        p.host ||
        p.event ||
        p.s.pot ||
        p.s.stump ||
        p.s.patch ||
        p.s.litter ||
        p.kind === 'flower' ||
        p.height > V.maxH
      )
        continue;
      const small = kinds.has(p.kind),
        s0 = G.share(p, views);
      if (s0 <= (small ? V.tol : V.tolTall)) continue;
      if (small) {
        G.xform(p, about(p.root, p.root, 0, V.minScale));
        if (G.share(p, views) > V.tol * 2) st.cleared += G.remove(p);
        else st.eased = (st.eased || 0) + 1;
        continue;
      }
      if (!V.tall.includes(p.kind) || p.guests.length) continue;
      const M0 = p.M,
        was = p.moved;
      let best = null,
        bs = s0;
      for (const k of V.scales) {
        for (let i = 0; i < 12; i++) {
          if (k === 1 && !i) continue;
          const T = about(p.root, p.root, ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 6, k);
          p.M = mul(T, M0);
          p.moved = true;
          const s = G.share(p, views) + (1 - k) * 0.01;
          if (s < bs) {
            bs = s;
            best = T;
          }
        }
      }
      p.M = M0;
      p.moved = was;
      if (best) st.eased = (st.eased || 0) + G.xform(p, best);
    }
  const filled = [];
  for (const p of G.plants.slice()) {
    if (p.dead || p.kind !== 'flower' || p.host || p.copy || p.added) continue;
    const o = may(p);
    if (p.event && !o.events) {
      st.spared++;
      continue;
    }
    const [x, y, z] = p.root;
    G.remove(p, o);
    st.removed++;
    if (p.s.pot) {
      if (!pots.some((q) => Math.hypot(q[0] - x, q[2] - z) < 0.3))
        st.swapped += await put(
          F.pot[st.removed % F.pot.length],
          x,
          y,
          z,
          clamp(p.height * F.scale, F.potHeight[0], F.potHeight[1]),
        );
      continue;
    }
    if (p.event || inRoom(x, z, 1.3) || filled.some((f) => Math.hypot(f[0] - x, f[1] - z) < F.gap)) continue;
    let h = fitH(x, y, z, clamp(p.height * F.scale * mix(0.85, 1.1, r()), F.height[0], F.height[1]));
    if (V.on) while (h > V.fillMin && inView(x, y + h, z)) h *= 0.85;
    if (back?.has(x, y, z)) st.swapped += await put(K.kind, x, y, z, h, calmOpts);
    else {
      const L = z < -9 ? F.wing : F.kinds;
      const what =
        L[Math.min(L.length - 1, Math.floor(clamp((noise(x / F.patch, z / F.patch, 31) - 0.25) * 2) * L.length))];
      st.swapped += await put(what, x, y, z, h);
    }
    filled.push([x, z]);
  }
  for (const [x, z, k] of S.perch.on ? S.perch.lower : [])
    for (const p of G.select({ near: [x, z], kind: 'under' }))
      if (p.event === 'perch' && Math.hypot(p.root[0] - x, p.root[2] - z) < 0.3)
        G.xform(p, about(p.root, p.root, 0, k), { events: true });
  if (back) {
    if (K.busy?.length)
      for (const p of G.select({ in: back, kind: K.busy, height: K.busyH, copies: false })) {
        if (p.event || p.host || p.s.pot || p.s.stump) continue;
        const [x, y, z] = p.root;
        if (await put(K.kind, x, y, z, fitH(x, y, z, p.height * 0.9), calmOpts)) st.calmed += G.remove(p);
      }
    if (K.ops?.length) await G.run(K.ops);
  }
  if (S.room.keepOut && room.length)
    G.keepOut.push(region({ union: room.map((d) => ({ circle: [d[1], d[2], d[3] * S.room.keepOut] })) }));
  (G.extraParts ||= []).push(...B.parts);
  return st.removed + st.cleared;
}

export default {
  ahead() {
    aheadImages(FILE);
    ahead('hrdrifts', fetchDrifts);
  },
  async materials(M, E) {
    E.hrBloomJob = take('hrdrifts', fetchDrifts);
    E.hrBloomJob.catch(() => {});
    const { material } = await import('../../focus/foliage/j7/bloom/shade.js'),
      p = BLOOM.petal;
    M[MAT] = await material(E, MAT, FILE, { 0: BLOOM.leaf.gain, 1: p.gain, 5: p.trans, 6: p.amb, 8: p.occ });
  },
  async last(parts, ctx) {
    const E = ctx.engine,
      J = await (E.hrBloomJob || fetchDrifts()),
      sites = (E.hrDressSites || []).filter((s) => s[3] < 1);
    const B = (E.hrBloom = J.D.H.groups.some(
      (g) =>
        g.at &&
        g.bin !== 'pots' &&
        g.bin !== 'perch' &&
        sites.some((s) => Math.hypot(s[0] - g.at[0], s[1] - g.at[2]) < s[2] + 0.1),
    )
      ? load(J, sites)
      : J.B);
    const op = { op: 'run', name: 'bloom', fn: (G) => tend(G, B) };
    if (E.heir?.some(([n]) => n === 'plant')) {
      forEngine(ctx).edit(op);
      return parts;
    }
    return replant(parts, ctx, [op], { late: true });
  },
};
