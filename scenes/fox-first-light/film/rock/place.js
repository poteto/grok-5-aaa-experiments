import { rng, clamp, sstep, mix } from './util.js';
import { locateMass, sampleLocal, toWorld, toLocal } from './fit.js';
import { localGeo, pickGeo, makeGeo, readGeo } from './geo.js';
import { tileFor } from './pack.js';
import { defaultEdge } from './asset.js';
import { findLip, findHunt, site, reveal } from './lip.js';

const IS_ROCK =
  /rock|boulder|erratic|crag|cliff|outcrop|stone|tor\b|basalt|\brib|buttress|bluff|block|scarp|slab|scree|talus|monolith|pinnacle|hoodoo|stack|wall/i;
const NOT_ROCK = /tree|birch|pine|spruce|larch|log|trunk|river|lake|waterfall|forest|wood/i;
const BIG = /crag|cliff|buttress|bluff|tor\b|rib|scarp|monolith|pinnacle|hoodoo|stack|wall/i;

export function plan(env) {
  const cfg = env.cfg || {},
    R = rng(cfg.seed || 17);
  const shared = readGeo(env.geology || cfg.geology || env.meta?.geology);
  const kind =
    cfg.geo ||
    shared?.kind ||
    (['schist', 'gneiss', 'granite'].includes(env.meta?.geology) ? env.meta.geology : null) ||
    pickGeo(
      `${env.meta?.place || ''} ${env.meta?.summary || ''} ${(env.heroes || []).map((h) => h.note || '').join(' ')}`,
    );
  const gopt = { ...(shared?.o || {}), ...(cfg.geoOpt || {}) };
  const snow = { depth: cfg.snow ?? 0.13 };
  const Q = clamp(+cfg.quality || 1, 0.25, 1.5),
    qe = 1 / Math.sqrt(Q);
  const jobs = [],
    places = [],
    taken = [];
  const H = env.height;
  const shots = env.shots || [];
  const wide = shots.find((s) => s.establish) || shots[0];
  const view = wide ? [wide.cam.position[0], wide.cam.position[2]] : [0, 20];
  const free = (x, z, r) => taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + r);
  const slopeAt = (x, z, e) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
  const downAt = (x, z, e) => {
    const dx = H(x - e, z) - H(x + e, z),
      dz = H(x, z - e) - H(x, z + e);
    return Math.atan2(dx, dz);
  };
  const faceTo = (x, z) => Math.atan2(view[0] - x, view[1] - z);
  const localSun = (yaw) => {
    const [x, z] = toLocal(yaw, env.sunDir[0], env.sunDir[2]);
    return [x, env.sunDir[1], z];
  };
  const edgeFor = (d, px, per = 5) => {
    const e0 = defaultEdge(d);
    return px > 0 ? clamp((d.size / px) * per, e0, e0 * 3) : e0 * 3;
  };
  const near = (x, z, r) => Math.max(Math.abs(x), Math.abs(z)) + r < 40;
  for (const h of env.heroes || [])
    if (h.owner && h.owner !== 'rock' && !h.inHeight) taken.push([h.x, h.z, /log/.test(h.kind) ? 2.5 : 1.0]);
  let seedN = 1;
  const unique = (d, p, yaw, o = {}) => {
    const big = d.kind === 'cliff' || d.kind === 'mass';
    const px = env.seenPx(p[0], p[1] + d.size * (big ? 0.5 : 0.3), p[2], d.size * (big ? 0.6 : 0.5));
    d.edge =
      o.edge || edgeFor(d, Math.max(px, o.minPx || 0), big ? 9 : d.kind === 'slab' || d.kind === 'erratic' ? 3 : 5);
    if (big) {
      d.edge = Math.max(d.edge, d.size / 60);
      d.opt = { maxQuads: Math.round((d.kind === 'mass' ? 48000 : 40000) * Q), ...(d.opt || {}) };
    }
    d.edge *= qe;
    d.snow = { ...snow, ...(d.snow || {}) };
    const opts = { sun: big ? localSun(yaw) : undefined };
    if (
      big &&
      shots.length &&
      shots.every((s) => Math.hypot(s.cam.position[0] - p[0], s.cam.position[2] - p[2]) > d.size * 4)
    )
      opts.eyes = shots.map((s) => {
        const c = s.cam.position,
          [x, z] = toLocal(yaw, c[0] - p[0], c[2] - p[2]);
        return [x, c[1] - p[1], z];
      });
    const reach = big ? d.size * 2.2 : d.size * 1.6;
    if (!d.patch) opts.groundPatch = sampleLocal(H, null, p, yaw, reach, big ? 96 : 40);
    const inGround = !big && near(p[0], p[2], reach) && env.canEdit;
    if (inGround) opts.driftField = true;
    jobs.push({
      desc: d,
      geo: localGeo(kind, gopt, yaw),
      opts,
      lods: big ? 1 : 2,
      cost: (d.size / d.edge) ** 2 * (big ? 3 : 1),
    });
    places.push({ job: jobs.length - 1, p, yaw, s: 1, seed: 0, kind: d.kind, size: d.size, inGround, hero: !!o.hero });
    taken.push([p[0], p[2], d.size * (big ? 0.9 : 0.6)]);
    return places[places.length - 1];
  };
  const seat = (x, z, r) => {
    let lo = H(x, z),
      s = lo;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047,
        y = H(x + Math.cos(a) * r, z + Math.sin(a) * r);
      lo = Math.min(lo, y);
      s += y;
    }
    return mix(s / 7, lo, 0.5);
  };
  const kit = [];
  const kitJob = (k, size, seed, opt, snowX) => {
    const d = { kind: k, seed, size, opt, snow: { ...snow, ...snowX } };
    d.edge = (k === 'stone' ? size / 11 : defaultEdge(d)) * qe;
    jobs.push({ desc: d, geo: { kind, o: gopt }, opts: {}, lods: 2, cost: (size / defaultEdge(d)) ** 2 });
    return jobs.length - 1;
  };
  const stones = [0, 1, 2, 3].map((i) =>
    kitJob('stone', 1, 40 + i * 7, { tall: 1.25, bury: 0.15 }, { drift: 0, depth: snow.depth * 0.6 }),
  );
  const mids = [0, 1, 2].map((i) =>
    kitJob('erratic', 2.4, 60 + i * 5, { style: [0, 2, 3][i], companions: i === 0 }, { drift: 0.8 }),
  );
  kit.push(...stones, ...mids);
  let nLooseAll = 0;
  const loose = (x, y, z, d, yaw = R() * 6.283, cheap = false) => {
    if (Q < 1 && (nLooseAll++ * 0.618) % 1 > Q) return;
    const big = d > 1.7 && !cheap,
      j = big ? R.pick(mids) : R.pick(stones),
      s = d / (big ? 2.4 : 1);
    places.push({
      job: j,
      p: [x, y, z],
      yaw,
      s,
      seed: R() * 20,
      kind: big ? 'erratic' : 'stone',
      size: d,
      tint: R.range(0.85, 1.15),
      loose: true,
      cast: !cheap,
    });
  };
  const drop = (x, z, d) => {
    const r = d * 0.4,
      y = seat(x, z, r);
    loose(x, y - d * 0.05 - Math.min(d * 0.3, slopeAt(x, z, r) * r * 0.5), z, d);
  };
  const ok = (x, z, d, strict = true) => {
    const r = d * 0.55,
      h = d * 0.6;
    if (env.routeDist(x, z) < r + 2.2 || env.stageDist(x, z) < r + 0.5) return false;
    if (Math.hypot(x, z) < 250 && (env.blocksView(x, z, r, h) || (strict && d > 0.8 && env.blocksSun(x, z, r, h))))
      return false;
    return free(x, z, r);
  };
  const cluster = (x, z, d, n) => {
    for (let i = 0, t = 0; i < n && t < n * 5; t++) {
      const a = R() * 6.283,
        q = d * R.range(0.8, 2.6),
        s = clamp((d * 0.18) / Math.sqrt(1 - R() * 0.9), 0.25, d * 0.6),
        px = x + Math.cos(a) * q,
        pz = z + Math.sin(a) * q;
      if (ok(px, pz, s, false)) {
        drop(px, pz, s);
        i++;
      }
    }
  };
  let nearHeroes = 0,
    nBig = 0,
    nUnique = 0,
    nSlabs = 0;
  let K = null;
  try {
    K = site(env);
  } catch (e) {
    console.warn('[rock] views unavailable', e);
  }
  const shown = [];
  const settle = (h, r, ht) => {
    let q = { x: h.x, z: h.z, moved: 0 };
    if (K && h.owner === 'rock' && !h.fixed && cfg.reveal === true)
      try {
        q = reveal(K, h.x, h.z, r, ht);
      } catch (e) {
        console.warn('[rock] reveal failed', e);
      }
    if (K) K.take(q.x, q.z, r + 0.8);
    shown.push({ x: q.x, z: q.z, r, h: ht });
    return q;
  };
  const slab = (x, z, size, yaw, seed, opt) => {
    const p = [x, H(x, z), z],
      lit = localSun(yaw)[0] >= 0 ? 1 : -1;
    const q = unique(
      {
        kind: 'slab',
        seed,
        size,
        patch: sampleLocal(H, null, p, yaw, size * 1.6, 32),
        opt: { lit, sun: localSun(yaw), ...(opt || {}) },
      },
      p,
      yaw,
      { hero: true, minPx: 150 },
    );
    nSlabs++;
    return q;
  };
  const huntRock = (x, z, size, yaw, seed, opt) => {
    const p = [x, H(x, z), z],
      lit = localSun(yaw)[0] >= 0 ? 1 : -1;
    const px = env.seenPx(p[0], p[1] + size * 0.2, p[2], size * 0.5);
    const q = unique(
      {
        kind: 'slab',
        seed,
        size,
        patch: sampleLocal(H, null, p, yaw, size * 1.6, 32),
        opt: { lit, sun: localSun(yaw), hunt: true, open: 1.1, ...(opt || {}) },
      },
      p,
      yaw,
      { hero: true, edge: clamp((size / Math.max(px, 100)) * 3.5, size / 60, size / 40) },
    );
    q.hunt = true;
    q.tile = clamp(size * 1.7, 1.1, 3);
    return q;
  };
  let nHunt = 0;
  const viewFor = (h, size) => {
    const y = H(h.x, h.z) + size * 0.25,
      out = { yaw: faceTo(h.x, h.z), hunt: false, mmpx: 1e9, round: false };
    let best = 0,
      pick = null;
    const seen = [];
    for (const s of shots) {
      if (!s.cam) continue;
      const px = env.seenPx(h.x, y, h.z, size * 0.5, s.id) || 0;
      if (px <= 0) continue;
      let c = s.cam;
      try {
        if (s.at && s.t1 > s.t0) c = s.at((s.t0 + s.t1) / 2) || c;
      } catch (e) {
        c = s.cam;
      }
      const yaw = Math.atan2(c.position[0] - h.x, c.position[2] - h.z),
        sc = px * (s === wide ? 1.6 : 1);
      seen.push({ yaw, px });
      if (sc > best) {
        best = sc;
        pick = { yaw, px, hunt: !!(s.leap ?? (!s.establish && (s.hunt || /hunt|leap|pounce/i.test(s.id || '')))) };
      }
    }
    if (!pick) return out;
    out.yaw = pick.yaw;
    out.hunt = pick.hunt;
    out.mmpx = (size / pick.px) * 1000;
    out.round = seen.some((q) => q.px > pick.px * 0.25 && Math.cos(q.yaw - pick.yaw) < 0.3);
    return out;
  };
  for (let h of env.heroes || []) {
    const k = String(h.kind || '');
    let size = +h.size || +h.height || 0;
    if (h.owner ? h.owner !== 'rock' : !IS_ROCK.test(k) || NOT_ROCK.test(k)) continue;
    if (h.rock === false) continue;
    if (!size) size = BIG.test(k) ? 25 : 2.5;
    if (size > 220) continue;
    const dist = Math.hypot(h.x, h.z);
    const inH = h.inHeight || /in height|shaped in|in the height/i.test(h.note || '');
    const seed = h.seed || seedN++ * 3 + 1;
    if (/scree|talus/i.test(k)) {
      for (let i = 0; i < 40; i++) {
        const a = R() * 6.283,
          q = size * 0.5 * Math.sqrt(R());
        drop(h.x + Math.cos(a) * q, h.z + Math.sin(a) * q, clamp(0.5 / Math.sqrt(1 - R() * 0.97), 0.5, 4));
      }
      continue;
    }
    if (inH) {
      if (size < 8 || nBig >= 3) continue;
      let rk = env.rock;
      if (env.massRock) {
        let any = 0;
        for (let a = -1; a <= 1; a += 0.25)
          for (let b = -1; b <= 1; b += 0.25) any = Math.max(any, env.massRock(h.x + a * size, h.z + b * size));
        if (any > 0.4) rk = env.massRock;
      }
      const M = locateMass(H, rk, h.x, h.z, size, view);
      if (!M) continue;
      const patch = sampleLocal(H, rk, M.o, M.yaw, M.R, 128);
      unique({ kind: 'mass', seed, size, patch, opt: { sun: localSun(M.yaw), ...(h.opt || {}) } }, M.o, M.yaw, {
        hero: true,
        minPx: 150,
      });
      nBig++;
      for (let i = 0, k = 0; i < (h.opt?.wrap || h.opt?.prow ? 200 : 0) && k < 16; i++) {
        const a = R.range(-1.5, 1.5),
          q = size * R.range(1.0, 2.4);
        const [wx, wz] = toWorld(M.yaw, Math.sin(a) * q, Math.cos(a) * q * 0.8);
        const x = M.o[0] + wx,
          z = M.o[2] + wz;
        if (env.rock(x, z) > 0.2 || slopeAt(x, z, 3) > 0.9) continue;
        const d = clamp((size * 0.04) / Math.sqrt(1 - R() * 0.9), 1.5, 6);
        loose(x, seat(x, z, d * 0.4) - d * 0.15, z, d, R() * 6.283, true);
        k++;
      }
      continue;
    }
    const V = viewFor(h, size);
    if (
      h.hunt ||
      /hunt/i.test(k) ||
      (h.hunt !== false && size < 2.5 && V.hunt && V.mmpx < 4 && !h.opt?.worn && !h.opt?.sharp)
    ) {
      huntRock(h.x, h.z, clamp(+h.size || 0.8, 0.3, 4), h.face ?? V.yaw, seed, {
        ...(V.round ? { round: true } : {}),
        ...(h.opt || {}),
      });
      nHunt++;
      continue;
    }
    if ((BIG.test(k) && size >= 8) || size >= 14) {
      if (nBig >= 4) continue;
      const yaw = h.face ?? faceTo(h.x, h.z),
        y = seat(h.x, h.z, size * 0.4);
      let lo = y,
        hi = y;
      for (let i = 0; i < 12; i++) {
        const a = i * 0.5236,
          q = H(h.x + Math.cos(a) * size * 0.7, h.z + Math.sin(a) * size * 0.7);
        lo = Math.min(lo, q);
        hi = Math.max(hi, q);
      }
      unique(
        {
          kind: 'cliff',
          seed,
          size,
          scree: h.scree ?? 1,
          opt: { width: h.width, depth: h.depth, skirt: clamp((y - lo) / size + 0.1, 0.1, 0.8), ...(h.opt || {}) },
        },
        [h.x, y, h.z],
        yaw,
        { hero: true, minPx: 150 },
      );
      nBig++;
      continue;
    }
    const old = h.opt?.worn || h.opt?.sharp;
    const isSlab =
      /slab|lip|low/i.test(k) ||
      h.low ||
      (size < 3.5 && /outcrop|ledge/i.test(k)) ||
      (size <= 6 && dist < 60 && /outcrop|ledge/i.test(k)) ||
      (!old && size < 14 && /outcrop|ledge|rib|crag|scarp/i.test(k));
    {
      const rr = size * 0.5,
        q = settle(h, rr, size * (isSlab ? 0.34 : 0.5));
      if (q.moved) h = { ...h, x: q.x, z: q.z };
    }
    const yaw0 = h.face ?? V.yaw,
      extra = { ...(V.round ? { round: true } : {}), ...(h.opt || {}) };
    if (isSlab) {
      slab(
        h.x,
        h.z,
        clamp(size, old ? 1.2 : 0.5, old ? 8 : 14),
        yaw0,
        seed,
        size >= 3.5 ? { height: 0.4, ...extra } : extra,
      );
      if (dist < 60) nearHeroes++;
      continue;
    }
    if (/outcrop|ledge|rib|crag|scarp/i.test(k) || (old && size > 8)) {
      const s = clamp(size, 3, 16),
        sl = clamp(slopeAt(h.x, h.z, s * 0.4), 0, 0.8);
      const yaw = faceTo(h.x, h.z) + clamp((((h.rot || 0) + Math.PI) % (2 * Math.PI)) - Math.PI, -0.6, 0.6) * 0.6,
        p = [h.x, H(h.x, h.z), h.z];
      unique(
        {
          kind: 'outcrop',
          seed,
          size: s,
          patch: sampleLocal(H, null, p, yaw, s * 1.6, 40),
          opt: { slope: sl || 0.001, ...(h.opt || {}) },
        },
        p,
        yaw,
        { hero: true, minPx: 200 },
      );
      nUnique++;
      if (dist < 60) nearHeroes++;
      cluster(h.x, h.z, s * 0.5, 6);
      continue;
    }
    if (dist < 60) nearHeroes++;
    const style = /split|crack|cleft/i.test(h.note || '') ? 1 : undefined;
    if (h.opt?.sharp ? size >= 1.5 && nUnique < 8 && dist < 400 : size >= 0.3 && nUnique < 16 && dist < 600) {
      const sl = slopeAt(h.x, h.z, size * 0.5),
        y = H(h.x, h.z) + Math.min(sl, 0.8) * size * 0.15;
      if (h.opt?.sharp)
        unique(
          {
            kind: 'erratic',
            seed,
            size,
            opt: { style, bury: sl > 0.2 ? 0.18 : undefined, extend: Math.min(sl, 1) * size * 0.5, ...(h.opt || {}) },
          },
          [h.x, y, h.z],
          h.rot || 0,
          { hero: true, minPx: 200 },
        );
      else {
        const p = [h.x, H(h.x, h.z), h.z],
          q = unique(
            {
              kind: 'erratic',
              seed,
              size,
              patch: sampleLocal(H, null, p, yaw0, size * 1.6, 32),
              opt: { sun: localSun(yaw0), ...extra },
            },
            p,
            yaw0,
            { hero: true, minPx: 120 },
          );
        if (size < 1.5) q.tile = clamp(size * 1.7, 1.0, 3);
      }
      nUnique++;
    } else {
      drop(h.x, h.z, size);
      taken.push([h.x, h.z, size * 0.6]);
    }
    if (h.opt?.sharp) cluster(h.x, h.z, size, 4);
  }
  const nLip = cfg.slabs ?? 0;
  if (nLip > nSlabs) {
    let spots = [];
    try {
      if (K) spots = findLip(K, { count: nLip - nSlabs, have: shown });
    } catch (e) {
      console.warn('[rock] lip search failed', e);
    }
    spots.forEach((s, i) => slab(s.x, s.z, s.size, s.yaw, 500 + i * 13 + (cfg.seed || 0)));
  }
  const hc = cfg.hunt ?? false;
  if (hc && !nHunt)
    try {
      const ho = typeof hc === 'object' ? hc : {};
      const inHunt = K && shown.some((q) => K.seen(K.G.leap, q.x, H(q.x, q.z) + q.h * 0.5, q.z, q.r, 0.3) >= 0.4);
      if (Number.isFinite(ho.x) && Number.isFinite(ho.z)) {
        const c = K?.G.leap[0]?.p;
        huntRock(
          ho.x,
          ho.z,
          clamp(+ho.size || 0.8, 0.3, 4),
          ho.face ?? (c ? Math.atan2(c[0] - ho.x, c[2] - ho.z) : faceTo(ho.x, ho.z)),
          ho.seed || 700 + (cfg.seed || 0),
          ho.opt,
        );
      } else if (K && !inHunt) {
        const s = findHunt(K, { ...ho, have: shown });
        if (s) huntRock(s.x, s.z, s.size, s.yaw, ho.seed || 700 + (cfg.seed || 0), ho.opt);
      }
    } catch (e) {
      console.warn('[rock] hunt search failed', e);
    }
  if (cfg.auto === true) {
    const cand = [];
    const scan = (ext, cell, inner) => {
      for (let z = -ext; z < ext; z += cell)
        for (let x = -ext; x < ext; x += cell) {
          const px = x + R() * cell,
            pz = z + R() * cell;
          if (Math.max(Math.abs(px), Math.abs(pz)) < inner) continue;
          const k = env.rock(px, pz);
          if (k < 0.35) continue;
          const y = H(px, pz),
            px2 = env.seenPx(px, y + cell * 0.3, pz, cell * 0.6);
          if (px2 < 30) continue;
          cand.push({ x: px, z: pz, y, k, sl: slopeAt(px, pz, cell * 0.4), cell, merit: px2 * k * (0.6 + 0.8 * R()) });
        }
    };
    scan(120, 14, 0);
    scan(600, 60, 120);
    cand.sort((a, b) => b.merit - a.merit);
    let nOut = 0,
      nCrag = 0,
      nLoose = 0;
    for (const c of cand) {
      if (c.cell > 20) {
        if (nCrag < (cfg.crags ?? 3) && nBig + nCrag < 5 && c.sl > 0.6 && c.k > 0.6) {
          const size = clamp(c.cell * 0.5, 15, 40);
          if (!free(c.x, c.z, size * 1.2)) continue;
          const yaw = downAt(c.x, c.z, size * 0.5),
            y = c.y - size * 0.35;
          unique(
            {
              kind: 'cliff',
              seed: 100 + nCrag * 7,
              size,
              scree: 0.6,
              blocks: 20,
              opt: { skirt: 0.5, width: size * 1.8 },
            },
            [c.x, y, c.z],
            yaw,
          );
          nCrag++;
        }
        continue;
      }
      if (
        nOut < (cfg.outcrops ?? 4) &&
        c.sl > 0.15 &&
        c.sl < 1.1 &&
        free(c.x, c.z, 8) &&
        !env.blocksView(c.x, c.z, 4, 2.5) &&
        env.stageDist(c.x, c.z) > 8
      ) {
        const s = R.range(6, 11),
          yaw = downAt(c.x, c.z, 4),
          p = [c.x, c.y, c.z];
        unique(
          {
            kind: 'outcrop',
            seed: 200 + nOut * 3,
            size: s,
            patch: sampleLocal(H, null, p, yaw, s * 1.6, 40),
            opt: { slope: clamp(c.sl, 0.05, 0.8), height: 0.35 },
          },
          p,
          yaw,
        );
        nOut++;
        cluster(c.x, c.z, s * 0.5, 6);
        continue;
      }
      if (nLoose < 120)
        for (let i = 0; i < 4; i++) {
          const x = c.x + R.range(-7, 7),
            z = c.z + R.range(-7, 7),
            d = clamp(0.4 / Math.sqrt(1 - R() * 0.97), 0.4, 3);
          if (ok(x, z, d)) {
            drop(x, z, d);
            nLoose++;
          }
        }
    }
    const want = cfg.blocks ?? (nearHeroes ? 0 : 3);
    let made = 0;
    const low = shots.filter((s) => !s.establish);
    const order = [...low.filter((s) => !s.hunt), ...low.filter((s) => s.hunt)];
    for (let pass = 0; pass < 3 && made < want; pass++)
      for (const s of order) {
        if (made >= want) break;
        const c = s.cam,
          fx = c.target[0] - c.position[0],
          fz = c.target[2] - c.position[2],
          fl = Math.hypot(fx, fz) || 1,
          ux = fx / fl,
          uz = fz / fl;
        const tx = (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
        let best = null,
          bs = -1;
        for (let t = 0; t < 40; t++) {
          const side = (made + pass) % 2 ? 1 : -1,
            back = R.range(5, s.hunt ? 22 : 30),
            d = fl + back;
          const off = side * R.range(s.hunt ? 0.62 : 0.35, 0.85) * tx * d;
          const x = c.position[0] + ux * d - uz * off,
            z = c.position[2] + uz * d + ux * off;
          const size = clamp(R.range(1.4, 3.2) * (0.7 + d / 50), 1.2, 3.8);
          if (!ok(x, z, size) || !free(x, z, 5) || slopeAt(x, z, 2) > 0.6) continue;
          const y = H(x, z),
            px = env.seenPx(x, y + size * 0.3, z, size * 0.5, s.id);
          if (px < 60) continue;
          const sc =
            Math.min(px, 260) / 260 + 0.6 * (env.sunVisible ? env.sunVisible(x, y + size * 0.5, z) : 1) + R() * 0.4;
          if (sc > bs) {
            bs = sc;
            best = [x, y, z, size];
          }
        }
        if (best) {
          const [x, y, z, size] = best;
          unique(
            { kind: 'erratic', seed: 300 + made * 11, size, opt: { style: [1, 0, 2, 3][made % 4] } },
            [x, y, z],
            R() * 6.283,
          );
          cluster(x, z, size, 4);
          made++;
        }
      }
  }
  {
    const nearJ = jobs.filter((j) => (j.desc.kind === 'slab' || j.desc.kind === 'erratic') && j.desc.patch);
    const tot = nearJ.reduce((a, j) => a + (j.desc.size / j.desc.edge) ** 2, 0),
      cap = 3.5 * 85 * 85;
    if (tot > cap) {
      const k = Math.min(2.5, Math.sqrt(tot / cap));
      for (const j of nearJ) j.desc.edge *= k;
    }
  }
  const used = new Set(places.map((q) => q.job));
  if (places.some((q) => q.kind === 'cliff' || q.kind === 'mass')) stones.forEach((j) => used.add(j));
  jobs.forEach((j, i) => {
    if (!used.has(i)) j.skip = true;
  });
  return { kind, gopt, geo: makeGeo(kind, gopt), jobs, places, stones, mids };
}

export function assemble(P, built) {
  const map = new Map(),
    assets = [],
    insts = [];
  const use = (j) => {
    if (!map.has(j)) {
      map.set(j, assets.length);
      assets.push(built[j]);
    }
    return map.get(j);
  };
  const add = (q) => {
    const B = built[q.job];
    if (!B || !B.lods[0].i.length) return;
    const a = use(q.job),
      L = B.lods[0];
    insts.push({
      asset: a,
      p: q.p,
      yaw: q.yaw,
      s: q.s,
      seed: q.seed,
      tile: q.tile || tileFor(q.kind, q.size),
      frame: L.info.frame,
      tint: q.tint ?? (q.kind === 'cliff' ? 1.25 : q.kind === 'mass' ? 1.0 : 1),
      snow: q.snow ?? 1,
      cast: q.cast,
      loose: !!q.loose,
      baked: !!P.jobs[q.job].opts.sun,
    });
  };
  for (const q of P.places) {
    add(q);
    const L = built[q.job]?.lods[0];
    if (L && !q.loose)
      for (const b of L.blocks) {
        const [x, z] = toWorld(q.yaw, b[0], b[2]);
        add({
          job: P.stones[Math.floor(b[4] * 97) % P.stones.length],
          p: [q.p[0] + x, q.p[1] + b[1] - b[3] * 0.12, q.p[2] + z],
          yaw: b[4],
          s: b[3],
          seed: b[4] * 3,
          kind: 'stone',
          size: b[3],
          loose: true,
          cast: q.kind !== 'mass',
        });
      }
  }
  return { assets, insts };
}

export function stampDrifts(P, built, g) {
  for (const q of P.places) {
    const D = built[q.job]?.lods[0].drift;
    if (!D || !q.inGround) continue;
    const ext =
      Math.max(Math.abs(D.x0), Math.abs(D.z0), Math.abs(D.x0 + D.nx * D.cell), Math.abs(D.z0 + D.nz * D.cell)) * 1.42;
    g.each(q.p[0], q.p[2], ext, (x, z, o) => {
      const [lx, lz] = toLocal(q.yaw, x - q.p[0], z - q.p[2]);
      const fx = (lx - D.x0) / D.cell,
        fz = (lz - D.z0) / D.cell;
      if (fx < 0 || fz < 0 || fx >= D.nx - 1 || fz >= D.nz - 1) return;
      const i = fx | 0,
        k = fz | 0,
        u = fx - i,
        v = fz - k,
        c = k * D.nx + i,
        A = D.h;
      const h = (A[c] * (1 - u) + A[c + 1] * u) * (1 - v) + (A[c + D.nx] * (1 - u) + A[c + D.nx + 1] * u) * v;
      if (h > 0) g.A[o] += h;
    });
  }
}
