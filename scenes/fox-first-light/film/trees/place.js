import { rng, hash2, vnoise, fbm, clamp, sat, lerp, sstep, TAU } from './util.js';

export const ROUTE = [
  [-3.2, -0.4],
  [-2.5, -0.35],
  [-0.85, 0],
  [-0.2, 0.17],
  [1.5, -0.1],
  [3.05, -0.43],
  [4.5, -0.6],
];

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax,
    dz = bz - az,
    L = dx * dx + dz * dz;
  const t = L > 0 ? sat(((x - ax) * dx + (z - az) * dz) / L) : 0;
  return [Math.hypot(x - ax - dx * t, z - az - dz * t), t];
}
export function routeDist(x, z, route = ROUTE) {
  let m = 1e9;
  for (let i = 1; i < route.length; i++)
    m = Math.min(m, segDist(x, z, route[i - 1][0], route[i - 1][1], route[i][0], route[i][1])[0]);
  return m;
}

export function clearTest(L) {
  const fns = [];
  for (const k of [
    'keepClear',
    'keepclear',
    'clear',
    'keepOut',
    'keepout',
    'isClear',
    'blocked',
    'noTrees',
    'sightline',
  ])
    if (typeof L[k] === 'function') fns.push([k, L[k]]);
  return (x, z, r, h) => {
    for (const [k, f] of fns) {
      const v = f(x, z, r, h);
      if (typeof v === 'number' ? v > 0.5 : v) return true;
    }
    return false;
  };
}

export function place(L, lib, opt = {}) {
  const R = rng(opt.seed || 17);
  const H = L.height,
    cover = L.cover,
    rock = L.rock || (() => 0);
  const sun = L.sun?.dir || [-0.57, 0.13, -0.81];
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    tanE = sun[1] / sl;
  const route = opt.route || (Array.isArray(L.route) ? L.route : ROUTE);
  const routes = [route, ...(opt.routes || [])].filter((r) => r && r.length > 1);
  const rDist = (x, z) => {
    let m = 1e9;
    if (Math.abs(x) > 80 || Math.abs(z) > 80) return m;
    for (const r of routes) m = Math.min(m, routeDist(x, z, r));
    return m;
  };
  const shots = (L.shots || []).filter((s) => s.position && s.target);
  let ZN;
  try {
    ZN = readZones(L, opt.views || []);
  } catch (e) {
    console.warn('trees: zones ignored', e);
    ZN = { open: null, nOpen: 0, groves: [], planted: [] };
  }
  const uc = clearTest(L);
  const userClear = ZN.open ? (x, z, r, h) => uc(x, z, r, h) || ZN.open(x, z, r, h) : uc;
  const heroes = (L.heroes || [])
    .filter(
      (h) =>
        h &&
        isFinite(h.x) &&
        isFinite(h.z) &&
        !h.inHeight &&
        !(h.size > 80) &&
        !/^(opening|vista|gap|clearing|window|view|grove|stand)/i.test(h.kind || ''),
    )
    .map((h) => ({ ...h, src: h }));
  for (const h of ZN.planted) heroes.push({ ...h, owner: 'trees', src: h, listed: 1 });
  for (const h of heroes) if (h.size === undefined) h.size = h.h ?? h.height;
  const kindOf = (h) => String(h.kind || h.type || h.species || '').toLowerCase();
  const isTree = (k, h) =>
    !/log|fallen|trunk|down|tangle|stump|rock|boulder|erratic|outcrop|crag|shrub|bush|grass|drift|mound/.test(k) &&
    (/birch|tree|veteran|snag|clump|pine|spruce|fir|conifer|larch|cedar|sapling|caster|pole|aspen|stem|coppice|broken|deadwood|young/.test(
      k,
    ) ||
      h?.owner === 'trees');
  for (const q of heroes) {
    const k = kindOf(q),
      sz = +q.size || 2;
    q._r =
      q.clear ??
      q.radius ??
      (isTree(k, q)
        ? clamp(sz * 0.1, 0.8, 2.5)
        : /log|fallen|trunk/.test(k)
          ? clamp(sz * 0.3, 1.2, 3)
          : clamp(sz * 0.6, 1.2, 12));
  }
  for (const e of Array.isArray(L.eventSites) ? L.eventSites : []) {
    if (e && isFinite(e.x) && isFinite(e.z))
      heroes.push({ x: e.x, z: e.z, kind: 'site', owner: 'events', _r: e.r ?? 1.5 });
    const al = e && xz(e.alt);
    if (al) heroes.push({ x: al[0], z: al[1], kind: 'site', owner: 'events', _r: 1.2 });
  }
  const by = {};
  lib.forEach((a, i) => (by[a.cls] ||= []).push(i));
  const edge = lib.map((a, i) => (a.edge ? i : -1)).filter((i) => i >= 0);
  const inner = (c) => (by[c] || []).filter((i) => !lib[i].edge);
  const pick = (c) => {
    const l = inner(c);
    return l.length ? R.pick(l) : R.pick(by[c] || by.mature);
  };
  const corr = [];
  if (!L.hostClear)
    for (const s of shots) {
      const c = s.position,
        tg = s.target;
      const near = routeDist(tg[0], tg[2], route) < 6;
      const pts = near ? route : [[tg[0], tg[2]]];
      for (const p of pts) corr.push({ c, p: [p[0], H(p[0], p[1]) + 0.4, p[1]], w: near ? 1.0 : 2.0 });
      if (!near) corr.push({ c, p: tg, w: 3 });
    }
  const clearR = opt.clearance ?? 1.5;
  const room = (x, z, cr, cap = 4) => {
    let m = Infinity;
    for (const V of ZN.vistas) {
      let w = V.at(x, z);
      const e = Math.min(cr * 0.8, cap);
      if (w < 0.5 && e > 0.3) w = Math.max(w, V.at(x + e, z), V.at(x - e, z), V.at(x, z + e), V.at(x, z - e));
      if (w > 0.4) m = Math.min(m, V.ceiling(x, z) - H(x, z));
    }
    return m;
  };
  const fit = (x, z, a, s) => {
    if (!ZN.vistas.length) return [a, s];
    const A = lib[a];
    let m = room(x, z, A.cr * s);
    if (A.h * s <= m) return [a, s];
    if (m < 7) return null;
    m *= lerp(0.72, 1, sat(0.5 * R() + 0.9 * (vnoise(x / 11, z / 11, 71) - 0.22)));
    if (m / A.h >= 0.75 && A.cls !== 'lean') return [a, m / A.h];
    if (A.kind !== 'birch') return null;
    const b = pick('pole'),
      k = Math.min(1.2, m / lib[b].h);
    return k >= 0.65 ? [b, k] : null;
  };
  const authored =
    opt.authored ??
    (ZN.vistas.length > 0 || heroes.filter((h) => h.owner === 'trees' && !/caster/.test(kindOf(h))).length >= 3);
  const blocked = (x, z, r, h, cr) => {
    if (ZN.vistas.length && h > room(x, z, cr) + 0.01) return true;
    if (rDist(x, z) < clearR + r) return true;
    if (userClear(x, z, r + (ZN.open ? Math.min(0.6, cr * 0.2) : 0), h)) return true;
    for (const q of heroes) if (Math.abs(x - q.x) < q._r + r && Math.hypot(x - q.x, z - q.z) < q._r + r) return true;
    if (L.hostClear)
      return ((Math.abs(x) < 400 && Math.abs(z) < 400) || centers.length > 1) && L.hostClear(x, z, r, h, cr);
    for (const s of shots) {
      const c = s.position;
      const d = Math.hypot(x - c[0], z - c[2]);
      if (d < 2.5 + r && c[1] - H(c[0], c[2]) < h + 2) return true;
    }
    for (const k of corr) {
      const [d, t] = segDist(x, z, k.c[0], k.c[2], k.p[0], k.p[2]);
      if (t <= 0 || t >= 1) continue;
      const y = lerp(k.c[1], k.p[1], t) - H(x, z);
      if (y > h + 0.5) continue;
      const w = k.w * (0.6 + 0.8 * (1 - t)) + r + (y > h * 0.4 ? cr * 0.6 : 0.3);
      if (d < w) return true;
    }
    return false;
  };
  const out = [];
  const grid = new Map(),
    G = 4;
  const key = (i, j) => (i * 73856093) ^ (j * 19349663);
  const free = (x, z, sp) => {
    const i0 = Math.floor(x / G),
      j0 = Math.floor(z / G),
      n = Math.ceil((sp + 3) / G);
    for (let i = i0 - n; i <= i0 + n; i++)
      for (let j = j0 - n; j <= j0 + n; j++) {
        const c = grid.get(key(i, j));
        if (c) for (const t of c) if (Math.hypot(t.x - x, t.z - z) < sp + t.sp) return false;
      }
    return true;
  };
  const slopeAt = (x, z, e = 1.5) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const make = (x, z, a, s, extra = {}) => {
    const A = lib[a];
    const [gx, gz] = slopeAt(x, z);
    const g = Math.hypot(gx, gz);
    let y = H(x, z);
    const rr = A.r * s * 1.5;
    y = Math.min(y, y - g * rr) - 0.05 - A.r * s * 0.2;
    let rotA = R() * TAU,
      tx = 0,
      tz = 0;
    if (A.cls === 'lean' && g > 0.12) rotA = Math.atan2(-gz, -gx) + R.g() * 0.5;
    const ln = A.kind !== 'birch' ? 0.015 : 0.04;
    tx = R.g() * ln - gx * 0.1;
    tz = R.g() * ln - gz * 0.1;
    const t = {
      x,
      y,
      z,
      a,
      s,
      rot: rotA,
      tx,
      tz,
      seed: R(),
      tint: R(),
      girth: A.kind === 'birch' ? R.r(0.75, 1.3) : R.r(0.8, 1.25),
      sp: Math.max(0.35, A.cr * s * (A.cls === 'sapling' ? 0.35 : 0.42)),
      ...extra,
    };
    return t;
  };
  const put = (t) => {
    out.push(t);
    const k = key(Math.floor(t.x / G), Math.floor(t.z / G));
    let c = grid.get(k);
    if (!c) grid.set(k, (c = []));
    c.push(t);
    return t;
  };
  const where = String((L.meta?.place || '') + ' ' + (L.meta?.name || '') + ' ' + (L.meta?.summary || ''));
  const pine0 =
    opt.pine ??
    (/altai|katun|chemal|pine/i.test(where + ' ' + (L.meta?.flora || ''))
      ? 1
      : /karelia|saimaa|finland|punkaharju/i.test(where)
        ? 0.5
        : 0.3);
  const pineAt = (x, z) => (pine0 >= 1 || pine0 <= 0 ? pine0 : sat(pine0 + (vnoise(x / 120, z / 120, 31) - 0.5) * 0.8));
  const pineShare = (cv, x, z) =>
    cv.pine === undefined ? pineAt(x, z) : opt.pine !== undefined ? Math.max(cv.pine, pineAt(x, z)) : cv.pine;
  const ks = L.treeStyle?.kinds;
  let sizeK = opt.size ?? 1;
  if (opt.size === undefined && Array.isArray(ks) && ks.length) {
    const hs = ks.map((k) => +k.H).filter((v) => v > 0);
    if (hs.length) sizeK = clamp(Math.max(...hs) / 21, 0.45, 1.2);
  }
  let heroN = 0;
  for (const q of heroes) {
    const k = kindOf(q);
    if (!isTree(k, q)) continue;
    const con = /pine|spruce|fir|conifer|cedar/.test(k);
    if (q.owner === 'hero') {
      if (L.heroSlot) {
        L.admit?.(q.x, q.z, +q.size || 16, 2, { force: true, dense: 0.3 });
        continue;
      }
    } else if (q.owner && q.owner !== 'trees') continue;
    else if (
      !q.owner &&
      !/caster/.test(k) &&
      L.heroTaken &&
      (L.heroTaken(q.src) || (!con && opt.heroSlot !== false && !/larch|sapling|pole/.test(k)))
    )
      continue;
    const sz = +q.size || 0;
    const cls = /caster/.test(k)
      ? sz && sz < 14.5
        ? 'pole'
        : R() < 0.25
          ? 'clump'
          : 'mature'
      : /pine/.test(k) || (/spruce|conifer/.test(k) && pine0 >= 1)
        ? 'pine'
        : con
          ? 'spruce'
          : /snag|broken|dead/.test(k)
            ? 'broken'
            : /clump|multi|coppice|twin|double/.test(k) || q.stems > 1
              ? 'clump'
              : /lean|saber|bent|bow/.test(k)
                ? 'lean'
                : /veteran|giant|elder|old/.test(k)
                  ? 'veteran'
                  : /sapling|young|whip/.test(k) || (sz && sz < 7)
                    ? 'sapling'
                    : /pole|slim|thin/.test(k) || (sz && sz < 13.5)
                      ? 'pole'
                      : 'mature';
    let a = pick(cls);
    if (sz && cls !== 'broken') {
      const l = (inner(cls).length ? inner(cls) : by[cls] || [])
        .slice()
        .sort((i, j) => Math.abs(Math.log(lib[i].h / sz)) - Math.abs(Math.log(lib[j].h / sz)));
      if (l.length) {
        const c = l.filter((i) => Math.abs(Math.log(lib[i].h / sz)) < 0.3);
        a = c.length ? c[heroN++ % c.length] : l[0];
      }
    }
    if (cls === 'clump') {
      const n = q.stems || (/two-stem|twin|double/.test(k + ' ' + (q.note || '')) ? 2 : 0);
      const i = lib.findIndex((t) => t.cls === 'clump' && t.stems === n);
      if (i >= 0) a = i;
    }
    if (/snag/.test(k) || (cls === 'broken' && sz && sz < 7.5)) {
      const i = lib.findIndex((t) => t.name === 'snag1');
      if (i >= 0) a = i;
    }
    let away = null;
    for (const V of ZN.vistas) {
      if (V.wide || V.at(q.x, q.z) > 0.5) continue;
      let gx = 0,
        gz = 0;
      for (let k8 = 0; k8 < 12; k8++) {
        const an = (k8 / 12) * TAU,
          cx = Math.cos(an),
          cz = Math.sin(an);
        for (const e of [2, 4, 6]) {
          const w = V.at(q.x + cx * e, q.z + cz * e);
          gx += cx * w;
          gz += cz * w;
        }
      }
      const l = Math.hypot(gx, gz);
      if (l > 0.3) away = Math.atan2(-gz, -gx);
    }
    if (/slim|thin/.test(q.note || '') && (cls === 'mature' || cls === 'pole')) {
      const l = inner('pole')
        .concat(inner('mature'))
        .sort((i, j) => lib[i].r / lib[i].h - lib[j].r / lib[j].h);
      a = l[0];
    } else if (away !== null && cls === 'mature') {
      const l = inner(cls)
        .slice()
        .sort((i, j) => lib[i].cr / lib[i].h - lib[j].cr / lib[j].h);
      if (l.length) a = l[heroN++ % Math.min(2, l.length)];
    }
    {
      const i = lib.findIndex((t) => t.name === (q.model || q.archetype || k));
      if (i >= 0) a = i;
    }
    const A = lib[a],
      s = sz ? clamp(sz / A.h, 0.45, 1.6) : 1;
    const t = make(q.x, q.z, a, s, {
      hero: 1,
      caster: /caster/.test(k) ? 1 : 0,
      tx: R.g() * 0.015,
      tz: R.g() * 0.015,
      soft: q.soft ?? (/\bsoft\b/i.test(q.note || '') ? 1 : 0),
    });
    if (isFinite(q.rot)) t.rot = q.rot;
    if (away !== null && !q.fixedRot) {
      t.rot = away - Math.atan2(A.cz, A.cx) + R.g() * 0.3;
      t.tx = Math.cos(away) * 0.03;
      t.tz = Math.sin(away) * 0.03;
      t.girth = Math.min(t.girth, 0.95);
    }
    if (Array.isArray(q.lean) && q.lean.length >= 2) {
      t.tx = +q.lean[0] || 0;
      t.tz = +q.lean[q.lean.length - 1] || 0;
    } else if (isFinite(q.lean) && q.lean) {
      const an = isFinite(q.rot) ? q.rot : 0;
      t.tx = Math.cos(an) * q.lean;
      t.tz = Math.sin(an) * q.lean;
    }
    if (isFinite(q.girth)) t.girth = q.girth;
    put(t);
    L.admit?.(q.x, q.z, A.h * s, 2, { force: true, dense: 0.3 });
  }
  const admit = (x, z, A, s) =>
    !L.admit ||
    Math.hypot(x, z) > 280 ||
    L.admit(x, z, A.h * s, Math.min(A.cr * s, A.h * s * 0.2), {
      dense: A.kind === 'birch' ? (A.cls === 'sapling' ? 0.2 : 0.4) : 1,
      lo: clamp(A.clo / A.h, 0.1, 0.7),
    });
  const arcs = (opt.arcs || []).map((A) => {
    const c = A.cam,
      mx = (A.from[0] + A.to[0]) / 2,
      mz = (A.from[2] + A.to[2]) / 2;
    const D = Math.hypot(mx - c[0], mz - c[2]) || 1,
      fx = (mx - c[0]) / D,
      fz = (mz - c[2]) / D;
    const side = (p) => (p[0] - c[0]) * -fz + (p[2] - c[2]) * fx;
    const s0 = side(A.from),
      s1 = side(A.to),
      g = H(mx, mz);
    const pad = opt.arcPad ?? 0.45;
    return { c, D, fx, fz, lo: Math.min(s0, s1) - pad, hi: Math.max(s0, s1) + pad, g, top: A.top };
  });
  const arcDepth = opt.arcDepth ?? 140;
  const inArc = (x, z, A, s) => {
    for (const a of arcs) {
      const dx = x - a.c[0],
        dz = z - a.c[2],
        d = dx * a.fx + dz * a.fz;
      if (d < a.D || d > a.D + arcDepth) continue;
      const k = a.D / d,
        u = (dx * -a.fz + dz * a.fx) * k;
      const y = H(x, z),
        proj = (yy) => a.c[1] + (yy - a.c[1]) * k - a.g;
      const y0 = proj(y),
        y1 = proj(y + A.h * s),
        yc = proj(y + Math.min(A.clo, A.h * 0.5) * s);
      if (y1 < 0.1 || y0 > a.top * 1.1) continue;
      const w = (yc < a.top * 1.2 ? A.cr * s * 0.6 : A.r * s + 0.15) * k;
      if (u + w > a.lo && u - w < a.hi) return 1 - sstep(arcDepth * 0.7, arcDepth, d - a.D);
    }
    return 0;
  };
  let arcKept = 0;
  const arcRule = (x, z, A, s) => {
    const w = inArc(x, z, A, s);
    if (w <= 0) return 0;
    if (
      A.kind !== 'birch' ||
      A.cls === 'sapling' ||
      A.cls === 'broken' ||
      A.stems > 1 ||
      A.edge ||
      arcKept >= (opt.arcTrunks ?? 1) ||
      (arcKept > 0 && R() < 0.5 * w)
    )
      return -1;
    return w;
  };
  if (opt.arcHeroes !== false)
    for (let i = out.length - 1; i >= 0; i--) {
      const t = out[i],
        A = lib[t.a];
      if (t.caster || inArc(t.x, t.z, A, t.s) <= 0) continue;
      if (A.cls === 'sapling') {
        out.splice(i, 1);
        continue;
      }
      t.thin = opt.arcThin ?? 0.6;
    }
  for (const t of out) {
    if (inArc(t.x, t.z, lib[t.a], t.s) > 0) t.calm = 1;
    else if (t.soft) t.calm = 0.6;
  }
  const conK = opt.conifer ?? (pine0 >= 1 ? 0.8 : 1);
  const massK = opt.mass ?? 1;
  const closed = (t) => lerp(sat(t), sstep(0.06, 0.6, t), sat(massK));
  const conGroup = (x, z, share, cc = 0) => {
    if (share < 0.02) return 0;
    const n = fbm(x / 70 + 3, z / 70, 3, 44) + (vnoise(x / 23, z / 23, 45) - 0.5) * 0.15;
    return sstep(-0.05, 0.1, (n - 0.5) * 0.8 + (share * conK - 0.36) * 0.8 + cc * 0.12);
  };
  const concAt = (x, z, e = 18) =>
    (opt.gully ?? 1) * clamp((((H(x + e, z) + H(x - e, z) + H(x, z + e) + H(x, z - e)) / 4 - H(x, z)) / e) * 8, -1, 1);
  const backs = (opt.backs || []).map((b) => {
    const fx = b.target[0] - b.cam[0],
      fz = b.target[2] - b.cam[2],
      l = Math.hypot(fx, fz) || 1;
    return {
      c: b.cam,
      fx: fx / l,
      fz: fz / l,
      w: Math.tan((b.fov * Math.PI) / 360) * 1.78 + 0.12,
      y: b.target[1],
      D: l,
    };
  });
  const lift = (x, z, y) => {
    let best = 0;
    for (const b of backs) {
      const dx = x - b.c[0],
        dz = z - b.c[2],
        d = dx * b.fx + dz * b.fz;
      if (d < b.D + 15 || d > 260) continue;
      if (Math.abs(-dx * b.fz + dz * b.fx) > d * b.w + 6) continue;
      const need = b.c[1] + ((b.y - b.c[1]) * d) / b.D - y;
      if (need > 8 && need < 30) best = Math.max(best, need);
    }
    return best;
  };
  const tall = (need, cls, s) => {
    if (!need || cls === 'pine' || cls === 'spruce' || cls === 'spruceY' || cls === 'broken') return null;
    const want = need + R.r(-1, 5);
    const a = R.pick(inner('mature').concat(R() < 0.3 ? by.clump : []));
    return [a, clamp(want / lib[a].h, 0.9, 1.15)];
  };
  const choose = (x, z, cv, g, y) => {
    const b = cv.birch || 0,
      s = cv.spruce || 0,
      d = cv.dead || 0,
      tot = b + s;
    const patch = fbm(x / 45, z / 45, 3, 11),
      age = fbm(x / 70 + 9, z / 70, 2, 12);
    if (s > 0.01 && R() < conGroup(x, z, cv.share ?? s / Math.max(tot, 1e-3), concAt(x, z))) {
      const hk = 0.8 + 0.4 * age;
      if (R() < pineShare(cv, x, z)) return ['pine', R.r(0.7, 1.15) * hk];
      return R() < 0.2 ? ['spruceY', R.r(0.6, 1.5)] : [R() < 0.3 && by.fir ? 'fir' : 'spruce', R.r(0.65, 1.2) * hk];
    }
    const hk = 0.82 + 0.36 * age;
    const u = R();
    if (u < 0.02 + d * 0.15) return ['broken', R.r(0.8, 1.15)];
    const v = R() + (age - 0.5) * 0.8;
    const openness = 1 - sat(tot * 1.3);
    if (g > 0.35 && R() < 0.15) return ['lean', R.r(0.8, 1.1)];
    if (R() < 0.04) return ['lean', R.r(0.8, 1.1)];
    if (R() < 0.16 + openness * 0.25) return ['clump', R.r(0.7, 1.2) * hk];
    if (v > 0.93) return ['veteran', R.r(0.85, 1.15)];
    if (v > 0.35) return ['mature', R.r(0.72, 1.15) * hk];
    if (v > 0.08) return ['pole', R.r(0.75, 1.3) * hk];
    return ['sapling', R.r(0.7, 1.4)];
  };
  const casters =
    opt.casters ??
    (authored || heroes.some((h) => /caster/.test(kindOf(h)) || h.owner === 'trees')
      ? 0
      : heroes.some((h) => isTree(kindOf(h)) && h.x * sx + h.z * sz > 10 && Math.abs(-h.x * sz + h.z * sx) < 20)
        ? 3
        : 7);
  const [ix, iz] = opt.impact || [-0.2, 0.17];
  if (casters) {
    const px = -sz,
      pz = sx;
    for (let k = 0, tries = 0; k < casters && tries < 200; tries++) {
      const along = R.r(12, 45),
        across = R.r(-8, 8);
      const x = ix + sx * along + px * across,
        z = iz + sz * along + pz * across;
      const cls = R() < 0.5 ? 'mature' : R() < 0.6 ? 'pole' : 'clump';
      const a = pick(cls),
        s = R.r(0.85, 1.1),
        A = lib[a];
      const off = Math.abs((x - ix) * px + (z - iz) * pz);
      if (off < 1.3) continue;
      if (L.hostSun && L.hostSun(x, z, A.r * s, A.h * s * 0.5)) continue;
      if (inArc(x, z, A, s) > 0) continue;
      {
        const cv = cover(x, z) || {};
        if (opt.casterCover !== false && (cv.birch || 0) + (cv.spruce || 0) + (cv.brush || 0) < 0.02) continue;
      }
      if (blocked(x, z, A.r * s, A.h * s, A.cr * s) || !free(x, z, 1.6)) continue;
      if (rock(x, z) > 0.6) continue;
      put(make(x, z, a, s, { caster: 1 }));
      L.admit?.(x, z, A.h * s, 2, { force: true, dense: 0.3 });
      k++;
    }
  }
  const views = (opt.views || [])
    .filter((v) => v.cam && v.cam.position)
    .map((v) => {
      const c = v.cam.position,
        f = v.focus || v.cam.target,
        fx = v.cam.target[0] - c[0],
        fz = v.cam.target[2] - c[2],
        l = Math.hypot(fx, fz) || 1;
      const D = Math.max(3, ((f[0] - c[0]) * fx + (f[2] - c[2]) * fz) / l);
      return {
        c,
        fx: fx / l,
        fz: fz / l,
        D,
        tx: (Math.tan((v.cam.fovY * Math.PI) / 360) * 16) / 9,
        g: H(f[0], f[2]),
        leap: !!v.leap,
        wide: !!v.establish,
        sweep: v.sweep || [0, 0],
      };
    });
  const gladeOn = opt.glade ?? (views.length > 0 && !authored);
  const near = (x, z) => cover(x, z) || {};
  const birchOf = (cv) => sat((cv.birch || 0) + (cv.sapling || 0) * 0.5);
  const at = (v, d, u) => {
    const s = u * v.tx * d;
    return [v.c[0] + v.fx * d - v.fz * s, v.c[2] + v.fz * d + v.fx * s];
  };
  const uOf = (v, x, z) => {
    const dx = x - v.c[0],
      dz = z - v.c[2],
      d = dx * v.fx + dz * v.fz;
    return [d, (-dx * v.fz + dz * v.fx) / Math.max(0.1, d) / v.tx];
  };
  const plant = (x, z, cls, s, o = {}) => {
    const a = o.a ?? pick(cls),
      A = lib[a];
    if (rDist(x, z) < (o.min ?? 2.5)) return null;
    if (!free(x, z, o.sp ?? Math.max(0.3, A.cr * s * 0.3))) return null;
    if (rock(x, z) > 0.6) return null;
    if (blocked(x, z, A.r * s * (A.stems > 1 ? 2 : 1), A.h * s, A.cr * s)) return null;
    if (L.hostSun && cls !== 'sapling' && L.hostSun(x, z, A.r * s, A.h * s * 0.6)) return null;
    const w = arcRule(x, z, A, s);
    if (w < 0) return null;
    if (!admit(x, z, A, s)) return null;
    if (w > 0) arcKept++;
    return put(make(x, z, a, s, { calm: w, sp: o.sp ?? Math.max(0.3, A.cr * s * 0.3) }));
  };
  const trunkCls = () => {
    const u = R();
    return u < 0.5
      ? ['mature', R.r(0.8, 1.05)]
      : u < 0.8
        ? ['pole', R.r(0.95, 1.3)]
        : u < 0.95
          ? ['clump', R.r(0.85, 1.1)]
          : ['lean', R.r(0.85, 1.05)];
  };
  for (const g of ZN.groves) {
    const o = g.o,
      c = xz(o) || xz(o.center || o.centre || o.at) || [ix, iz],
      ext = num(o.r, o.radius, o.rx, o.rz, o.size) ?? 60;
    const want = num(o.count, o.n) ?? 400,
      dn = num(o.density, o.dens) ?? 0.8;
    let n = 0;
    for (let i = 0; i < 1500 && n < want; i++) {
      const x = c[0] + R.r(-ext, ext),
        z = c[1] + R.r(-ext, ext);
      if (!g.f(x, z, 0, 15)) continue;
      if (!o.count && !o.n && R() > dn * 0.5) continue;
      const [cls, s] = R() < (num(o.saplings) ?? 0.2) ? ['sapling', R.r(0.6, 1.3)] : trunkCls();
      if (plant(x, z, cls, s, { sp: cls === 'sapling' ? 0.4 : 0.9 })) n++;
    }
  }
  let groveLayout = false;
  for (const v of views)
    if (v.leap) {
      let n = 0;
      for (let d = 6; d <= 24; d += 3)
        for (let u = -1.5; u <= 1.5; u += 0.5) {
          const [x, z] = at(v, v.D + d, u);
          if (birchOf(near(x, z)) > 0.15) n++;
        }
      if (n >= 6) groveLayout = true;
    }
  if (gladeOn) {
    const order = [...views].sort((a, b) => b.leap - a.leap || a.tx - b.tx);
    for (const v of order) {
      const reach = v.leap ? 30 : 40,
        lo = -1 + v.sweep[0],
        hi = 1 + v.sweep[1];
      const count = () =>
        out.filter((t) => {
          if (lib[t.a].h * t.s < 8) return false;
          const [d, u] = uOf(v, t.x, t.z);
          return d > v.D + 2 && d < v.D + reach && u > lo && u < hi && t.y > v.g - 5;
        }).length;
      const want = Math.round((v.leap ? 10 : v.wide ? 14 : 10) * (opt.gladeK ?? 1));
      for (let i = 0, n = count(); i < 500 && n < want * 1.6; i++) {
        const d = v.D + 3 + Math.pow(R(), 1.2) * (reach - 3),
          [x, z] = at(v, d, R.r(lo - 0.15, hi + 0.15));
        const b = birchOf(near(x, z));
        if (b < 0.08 || R() > b * 1.1) continue;
        const [cls, s] = trunkCls();
        if (plant(x, z, cls, s)) {
          n++;
          if (R() < 0.5) {
            const [c2, s2] = trunkCls();
            if (plant(x + R.r(-2.5, 2.5), z + R.r(-2.5, 2.5), c2, s2)) n++;
          }
        }
      }
      if ((opt.fill ?? (groveLayout && !ZN.open && !ZN.groves.length)) && !v.wide) {
        for (let i = 0, n = count(); i < 300 && n < want * 0.7; i++) {
          const u = R() < 0.65 ? R.r(0.35, hi + 0.1) : R.r(lo - 0.1, -0.7);
          const [x, z] = at(v, v.D + R.r(5, 25), u);
          if (Math.abs(H(x, z) - v.g) > 3) continue;
          const [cls, s] = trunkCls();
          if (plant(x, z, cls, s)) n++;
        }
      }
      for (let i = 0, n = 0; i < 200 && n < (v.leap ? 4 : 6); i++) {
        const [x, z] = at(v, v.D + R.r(3, 22), R.r(lo, hi));
        const cv = near(x, z);
        const b = Math.max(birchOf(cv), cv.sapling || 0, (cv.brush || 0) * 0.5);
        if (b < 0.1 || R() > b) continue;
        if (plant(x, z, 'sapling', R.r(0.5, 1.2), { sp: 0.5 })) n++;
      }
      if (!v.leap)
        for (const side of [-1, 1]) {
          if (R() < 0.35) continue;
          for (let i = 0; i < 25; i++) {
            const [x, z] = at(v, v.D * R.r(0.45, 0.9), side * R.r(0.88, 1.05));
            if (birchOf(near(x, z)) < 0.15 && !opt.frame) continue;
            if (plant(x, z, R() < 0.5 ? 'pole' : 'mature', R.r(0.9, 1.1))) break;
          }
        }
    }
    const rt = routes[0];
    for (let i = 0, n = 0; i < 600 && n < 40; i++) {
      const k = R.i(1, rt.length - 1),
        p = rt[k - 1],
        q = rt[k],
        u = R(),
        an = R() * TAU,
        d = R.r(2.5, 12);
      const x = lerp(p[0], q[0], u) + Math.cos(an) * d,
        z = lerp(p[1], q[1], u) + Math.sin(an) * d;
      const cv = near(x, z),
        b = birchOf(cv);
      if (b < 0.08 || R() > b) continue;
      const [cls, s] = R() < 0.3 ? ['sapling', R.r(0.6, 1.3)] : trunkCls();
      if (plant(x, z, cls, s, { sp: cls === 'sapling' ? 0.5 : 1.0 })) n++;
    }
  }
  const shadesStage = (x, z, A, s) => {
    const along = x * sx + z * sz;
    if (along < 0 || along > 160) return 0;
    const across = Math.abs(x * -sz + z * sx);
    if (across > A.cr * s + 4) return 0;
    const y = H(x, z),
      lo = y + A.clo * s - along * tanE,
      hi = y + A.h * s - along * tanE;
    return hi > -0.5 && lo < 1.5 ? 1 : 0;
  };
  const nearR = opt.nearR ?? 160,
    dens = opt.density ?? (L.pv?.density ? clamp(L.pv.density / 0.7, 0.6, 1.3) : 1);
  const centers = [[0, 0, nearR]];
  for (const s of shots) {
    const c = s.position;
    if (
      Math.hypot(c[0], c[2]) > nearR * 0.6 &&
      c[1] - H(c[0], c[2]) < 40 &&
      !centers.some((q) => Math.hypot(q[0] - c[0], q[1] - c[2]) < 40)
    )
      centers.push([c[0], c[2], 70]);
  }
  const inNear = (x, z) => centers.some((c) => Math.hypot(x - c[0], z - c[1]) < c[2]);
  const maxPer = 0.075 * dens;
  for (const [cx, cz, cr] of centers) {
    const n = Math.floor(Math.PI * cr * cr * maxPer * 1.6);
    const cand = [];
    for (let i = 0; i < n; i++) {
      let x = cx + R.r(-cr, cr),
        z = cz + R.r(-cr, cr);
      if (Math.hypot(x - cx, z - cz) > cr) continue;
      if (centers[0][0] !== cx || centers[0][1] !== cz) if (Math.hypot(x, z) < nearR) continue;
      cand.push([x, z]);
    }
    const items = [];
    for (const [x, z] of cand) {
      const cv = cover(x, z) || {};
      const raw = sat((cv.birch || 0) + (cv.spruce || 0));
      if (raw < 0.01) continue;
      const dd = Math.hypot(x - ix, z - iz);
      let mid = sstep(60, 120, dd);
      if (mid > 0)
        for (const v of backs) {
          if (v.w > 0.3) continue;
          const dx = x - v.c[0],
            dz = z - v.c[2],
            al = dx * v.fx + dz * v.fz;
          if (al > 0 && Math.abs(-dx * v.fz + dz * v.fx) < al * v.w + 6) mid *= 0.3;
        }
      const tot = lerp(raw, closed(raw), mid * 0.7);
      const clumpN = fbm(x / 14, z / 14, 3, 5);
      const grp = lerp(
        clamp(0.05 + 3.2 * (clumpN - 0.36), 0.05, 1.6),
        clamp(0.3 + 2.6 * (clumpN - 0.36), 0.25, 1.6),
        mid,
      );
      const p = ((tot * grp) / 1.6) * lerp(0.85, 1.05, mid);
      if (R() > p) continue;
      if (rock(x, z) > 0.55 + R() * 0.3) continue;
      const [gx, gz] = slopeAt(x, z);
      const g = Math.hypot(gx, gz);
      if (g > 1.1) continue;
      let [cls, s] = choose(x, z, cv, g, 0);
      if (cls === 'lean' && ZN.vistas.length && room(x, z, 12) < 20) cls = 'mature';
      if (mid > 0.5 && (cls === 'sapling' || cls === 'broken' || cls === 'lean'))
        [cls, s] = [R() < 0.6 ? 'mature' : 'pole', R.r(0.7, 1.2)];
      let a = pick(cls);
      if ((cls === 'mature' || cls === 'pole') && tot < 0.45 && edge.length && R() < 0.7) a = R.pick(edge);
      const up = backs.length && !authored && R() < 0.7 ? tall(lift(x, z, H(x, z)), cls, s) : null;
      if (up) {
        items.push([x, z, up[0], up[1]]);
        continue;
      }
      items.push([x, z, a, s * (g > 0.5 ? 0.85 : 1) * (lib[a].kind === 'birch' && cls !== 'sapling' ? sizeK : 1)]);
    }
    const rank = (p) => Math.floor(Math.hypot(p[0] - ix, p[1] - iz) / 20) * 100 - lib[p[2]].h * p[3];
    items.sort((p, q) => rank(p) - rank(q));
    for (let [x, z, a, s] of items) {
      const ft = fit(x, z, a, s);
      if (!ft) continue;
      [a, s] = ft;
      const A = lib[a],
        sp = Math.max(0.35, A.cr * s * (A.cls === 'sapling' ? 0.35 : 0.36));
      if (!free(x, z, sp)) continue;
      if (blocked(x, z, A.r * s * (A.stems > 1 ? 2 : 1), A.h * s, A.cr * s)) continue;
      if (!L.admit && shadesStage(x, z, A, s) && R() < (A.kind !== 'birch' ? 1 : 0.7)) continue;
      if (L.hostSun && Math.abs(x) < 170 && Math.abs(z) < 170 && L.hostSun(x, z, A.r * s, A.h * s * 0.6)) continue;
      const w = arcRule(x, z, A, s);
      if (w < 0) continue;
      if (!admit(x, z, A, s)) continue;
      if (w > 0) arcKept++;
      put(make(x, z, a, s, { calm: w, sp }));
      if (A.cls !== 'sapling' && A.cls !== 'broken' && R() < (A.kind === 'birch' ? 0.4 : 0.8))
        for (let k = R.i(1, 2); k > 0; k--) {
          const an = R() * TAU,
            d = R.r(1.0, 2.6) + (A.kind === 'birch' ? 0 : 1.5),
            X = x + Math.cos(an) * d,
            Y = z + Math.sin(an) * d;
          const b = A.kind === 'birch' ? pick(R() < 0.6 ? 'pole' : 'mature') : pick(A.cls),
            B = lib[b],
            bs = clamp((A.h * s * R.r(0.6, 0.95)) / B.h, 0.6, 1.2);
          const c2 = cover(X, Y) || {};
          if ((c2.birch || 0) + (c2.spruce || 0) < 0.08) continue;
          if (!free(X, Y, -sp * 0.4) || blocked(X, Y, B.r * bs, B.h * bs, B.cr * bs) || inArc(X, Y, B, bs) > 0)
            continue;
          if (L.hostSun && L.hostSun(X, Y, B.r * bs, B.h * bs * 0.6)) continue;
          if (!admit(X, Y, B, bs)) continue;
          const ln = B.kind === 'birch' ? R.r(0.04, 0.12) : 0.02;
          put(make(X, Y, b, bs, { tx: Math.cos(an) * ln, tz: Math.sin(an) * ln, sp: sp * 0.8 }));
        }
      if (A.kind === 'birch' && R() < 0.12)
        for (let k = R.i(1, 4); k > 0; k--) {
          const an = R() * TAU,
            d = R.r(1.5, 5),
            X = x + Math.cos(an) * d,
            Z = z + Math.sin(an) * d,
            b = pick('sapling'),
            bs = R.r(0.6, 1.3);
          if (
            free(X, Z, 0.3) &&
            !blocked(X, Z, 0.1, lib[b].h * bs, 1) &&
            !(inArc(X, Z, lib[b], bs) > 0) &&
            admit(X, Z, lib[b], bs)
          )
            put(make(X, Z, b, bs));
        }
    }
  }
  const nNear = out.length;
  const farR = opt.farR ?? 4000,
    budget = opt.farBudget ?? 30000;
  const CN = 256,
    CS = (farR * 2) / CN,
    cache = new Float32Array(CN * CN * 4);
  let mass = 0;
  const pc = new Float32Array(CN * CN);
  const cones = shots.map((s) => {
    const fx = s.target[0] - s.position[0],
      fz = s.target[2] - s.position[2],
      fl = Math.hypot(fx, fz) || 1;
    const fov = s.fovY > 3.2 ? (s.fovY * Math.PI) / 180 : s.fovY || 0.7;
    return [
      s.position[0],
      s.position[2],
      fx / fl,
      fz / fl,
      Math.cos(Math.min(1.5, Math.atan(Math.tan(fov / 2) * 1.78) + 0.25)),
    ];
  });
  const viewW = (x, z) => {
    if (!cones.length || Math.hypot(x, z) < 300) return 1;
    for (const [cx, cz, fx, fz, lim] of cones) {
      const dx = x - cx,
        dz = z - cz,
        dl = Math.hypot(dx, dz) || 1;
      if ((fx * dx + fz * dz) / dl > lim) return 1;
    }
    return 0.08;
  };
  const stands = by.stand || [];
  const set = (w) => {
    const l = stands.filter((i) => lib[i].wide === w);
    return {
      B: l.filter((i) => lib[i].kind === 'birch'),
      C: l.filter((i) => lib[i].kind === 'pine' && !/M1/.test(lib[i].name)),
      M: l.filter((i) => /M1/.test(lib[i].name)),
      S: l.filter((i) => lib[i].kind === 'spruce'),
    };
  };
  const sN = set(false),
    sW = set(true);
  const lanes = ZN.vistas
    .filter((V) => !V.wide && V.from && V.dir)
    .map((V) => {
      const l = Math.hypot(V.dir[0], V.dir[1]) || 1;
      return [V.from[0], V.from[1], V.dir[0] / l, V.dir[1] / l];
    });
  if (!lanes.length) for (const v of views) if (v.leap) lanes.push([v.c[0], v.c[2], v.fx, v.fz]);
  const inLane = (x, z) => {
    for (const [cx, cz, fx, fz] of lanes) {
      const dx = x - cx,
        dz = z - cz,
        al = dx * fx + dz * fz;
      if (al > 250 && Math.abs(-dx * fz + dz * fx) < al * 0.2 + 30) return 1;
    }
    return 0;
  };
  const backdrop = (x, z, d) =>
    d > 400 &&
    opt.backdrop !== false &&
    ZN.vistas.some(
      (V) =>
        !V.wide &&
        (V.at(x, z) > 0 || V.at(x + 40, z) > 0 || V.at(x - 40, z) > 0 || V.at(x, z + 40) > 0 || V.at(x, z - 40) > 0) &&
        H(x, z) > V.ceiling(x, z) - 15,
    );
  const spacing = (d, ln = 0) => (10 + Math.max(0, d - 300) * 0.011) * (ln ? 0.62 : 1);
  const hg = new Float32Array(CN * CN),
    share = new Float32Array(CN * CN),
    lane = new Uint8Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const x = (i + 0.5) * CS - farR,
        z = (j + 0.5) * CS - farR,
        d = Math.hypot(x, z),
        o = (j * CN + i) * 4;
      if (d > farR) continue;
      const cv = cover(x, z) || {};
      const rk = rock(x, z);
      const k = 1 - sstep(0.5, 0.85, rk);
      cache[o] = (cv.birch || 0) * k;
      cache[o + 1] = (cv.spruce || 0) * k;
      cache[o + 2] = cv.dead || 0;
      cache[o + 3] = viewW(x, z);
      pc[o / 4] = pineShare(cv, x, z);
      share[o / 4] = cv.share ?? (cv.spruce || 0) / Math.max(1e-3, (cv.birch || 0) + (cv.spruce || 0));
      hg[o / 4] = H(x, z);
      lane[o / 4] = inLane(x, z);
      if (
        lane[o / 4] &&
        cache[o] + cache[o + 1] < 0.45 &&
        (backdrop(x, z, d) || (d > 400 && opt.backdrop !== false && cache[o] + cache[o + 1] > 0.02))
      ) {
        cache[o] = 0.6 * k;
        cache[o + 1] = 0.3 * k;
        share[o / 4] = 0.33;
        cache[o + 2] = -1;
      }
    }
  const gully = opt.gully ?? 1,
    conc = new Float32Array(CN * CN);
  const at2 = (i, j) => hg[clamp(j, 0, CN - 1) * CN + clamp(i, 0, CN - 1)];
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const o = j * CN + i,
        n = 2;
      conc[o] =
        gully *
        clamp((((at2(i + n, j) + at2(i - n, j) + at2(i, j + n) + at2(i, j - n)) / 4 - hg[o]) / (n * CS)) * 8, -1, 1);
      const d = Math.hypot((i + 0.5) * CS - farR, (j + 0.5) * CS - farR),
        sp = spacing(d, lane[o]);
      mass += (closed(cache[o * 4] + cache[o * 4 + 1]) * cache[o * 4 + 3] * CS * CS) / (sp * sp);
    }
  const thin = Math.min(1, budget / Math.max(1, mass));
  if (stands.length)
    for (let j = 0; j < CN; j++)
      for (let i = 0; i < CN; i++) {
        const o = (j * CN + i) * 4,
          raw = sat(cache[o] + cache[o + 1]);
        if (raw < 0.03) continue;
        const X = (i + 0.5) * CS - farR,
          Z = (j + 0.5) * CS - farR,
          d = Math.hypot(X, Z);
        const ln = lane[o / 4],
          sp = spacing(d, ln) / Math.sqrt((ln ? Math.max(thin, 0.8) : thin) * cache[o + 3]);
        const cc = conc[o / 4];
        const knot = clamp(0.55 + 2.2 * (fbm(X / 60, Z / 60, 2, 17) - 0.3), ln ? 0.9 : 0.45, 1.5);
        const cnt = ((closed(raw) * (1 + 0.5 * cc) * knot * CS * CS) / (sp * sp)) * dens;
        let n = Math.floor(cnt + R());
        for (let k = 0; k < n; k++) {
          const x = X + (R() - 0.5) * CS,
            z = Z + (R() - 0.5) * CS;
          if (inNear(x, z)) continue;
          let b = cache[o],
            c = cache[o + 1],
            sh = share[o / 4];
          const bd = cache[o + 2] < 0;
          if ((d < 700 || (ln && d < 1200)) && !bd) {
            const c2 = cover(x, z);
            b = c2.birch || 0;
            c = c2.spruce || 0;
            sh = c2.share ?? c / Math.max(1e-3, b + c);
            if (b + c < 0.08 || rock(x, z) > 0.75) continue;
          }
          if (d < 400 && (uc(x, z, 0.3, 15) || (L.hostClear && L.hostClear(x, z, 4, 15, 0)))) continue;
          let g = conGroup(x, z, sh, cc);
          if (g > 0 && d < 350)
            for (const v of backs) {
              const dx = x - v.c[0],
                dz = z - v.c[2],
                al = dx * v.fx + dz * v.fz;
              if (al > 0 && Math.abs(-dx * v.fz + dz * v.fx) < al * v.w + 10) g *= sstep(200, 350, al);
            }
          const pine = R() < pc[o / 4];
          const wide = sp > (ln ? 22 : 17) + R() * 6,
            Q = wide ? sW : sN,
            grow = clamp(sp / (wide ? 24 : 12), 0.9, 2.2);
          let a;
          if (g > 0.5) a = R.pick(pine || !Q.S.length ? Q.C : Q.S);
          else if (g > 0.2) a = R.pick(Q.M);
          else a = !wide && b + c < 0.3 ? (Q.B.find((i) => lib[i].name === 'standB3') ?? Q.B[0]) : R.pick(Q.B);
          const age = fbm(x / 90 + 5, z / 90, 2, 13);
          let s = R.r(0.75, 1.2) * (0.7 + 0.6 * age) * lerp(1, grow, 0.4) * (lib[a].kind === 'birch' ? sizeK : 0.95);
          const girth = R.r(0.85, 1.25) * lerp(1, grow, 0.7);
          if (ZN.vistas.length && !bd && !(ln && backdrop(x, z, d))) {
            const m = room(x, z, lib[a].cr * s * girth, 30);
            if (lib[a].h * s > m) {
              if (m / lib[a].h < 0.7) continue;
              s = (m * R.r(0.8, 1)) / lib[a].h;
            }
          }
          if (d < 300 && !admit(x, z, lib[a], s)) continue;
          const y =
            H(x, z) - 0.5 * s - (d < 1500 ? Math.min(4, Math.hypot(...slopeAt(x, z, 6)) * lib[a].stand * 0.25 * s) : 1);
          out.push({ x, y, z, a, s, rot: R() * TAU, tx: 0, tz: 0, seed: R(), tint: R(), girth, far: 1 });
        }
      }
  return { trees: out, nNear, thin, farR, openings: ZN.nOpen, groves: ZN.groves.length };
}

export function standLight(trees, lib, L, land = true) {
  const sun = L.sun?.dir || [-0.57, 0.13, -0.81];
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    tanE = Math.max(0.03, sun[1] / sl);
  const BW = 12,
    buckets = new Map();
  const n = trees.length,
    al = new Float32Array(n),
    ac = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = trees[i];
    al[i] = t.x * sx + t.z * sz;
    ac[i] = -t.x * sz + t.z * sx;
    const k = Math.floor(ac[i] / BW);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = []));
    b.push(i);
  }
  for (const b of buckets.values()) b.sort((p, q) => al[p] - al[q]);
  const reach = Math.min(200, 25 / tanE);
  for (const [k, b] of buckets) {
    const nb = [buckets.get(k - 1) || [], b, buckets.get(k + 1) || []],
      ptr = [0, 0, 0];
    for (const i of b) {
      const t = trees[i],
        A = lib[t.a],
        h = A.h * t.s;
      let o1 = 0,
        o2 = 0,
        o3 = 0;
      const y1 = t.y + h * 0.15,
        y2 = t.y + h * 0.55,
        y3 = t.y + h * 0.85;
      for (let m = 0; m < 3; m++) {
        const c = nb[m];
        while (ptr[m] < c.length && al[c[ptr[m]]] <= al[i]) ptr[m]++;
        for (let q = ptr[m], cnt = 0; q < c.length && cnt < 60; q++, cnt++) {
          const j = c[q],
            d = al[j] - al[i];
          if (d > reach) break;
          const u = trees[j],
            B = lib[u.a],
            cr = B.cr * u.s * u.girth,
            off = Math.abs(ac[j] - ac[i]);
          if (off > cr) continue;
          const ch = Math.sqrt(1 - (off / cr) ** 2),
            rise = d * tanE,
            tau = -Math.log(1 - Math.min(0.9, B.opacity)) * ch * 0.45;
          const lo = u.y + B.clo * u.s,
            hi = u.y + B.h * u.s;
          const f = (y) => {
            const yy = y + rise;
            return yy > hi || yy < u.y ? 0 : yy < lo ? 0.12 * ch : tau;
          };
          o1 += f(y1);
          o2 += f(y2);
          o3 += f(y3);
        }
      }
      t.v1 = 0.1 + 0.9 * Math.exp(-o1 * 1.2);
      t.v2 = 0.22 + 0.78 * Math.exp(-o2);
      t.v3 = 0.55 + 0.45 * Math.exp(-o3 * 0.8);
    }
  }
  if (land && L.height) {
    const memo = new Map();
    const landVis = (x, y, z) => {
      const k = Math.floor(x / 40) * 100000 + Math.floor(z / 40);
      let v = memo.get(k);
      if (v === undefined) {
        v = -1e9;
        const X = (Math.floor(x / 40) + 0.5) * 40,
          Z = (Math.floor(z / 40) + 0.5) * 40;
        for (let d = 30; d < 3000; d *= 1.35) v = Math.max(v, L.height(X + sx * d, Z + sz * d) - d * tanE);
        memo.set(k, v);
      }
      return v;
    };
    for (const t of trees) {
      const A = lib[t.a],
        h = A.h * t.s,
        v = landVis(t.x, t.y, t.z);
      const f = (q) => sstep(-3, 3, t.y + h * q - v);
      t.v1 *= f(0.15);
      t.v2 *= f(0.55);
      t.v3 *= f(0.85);
    }
  }
}

const fin = Number.isFinite;
const xz = (p) => {
  if (!p) return null;
  if (Array.isArray(p) || ArrayBuffer.isView(p)) return p.length > 2 ? [+p[0], +p[2]] : [+p[0], +p[1]];
  if (fin(p.x) && fin(p.z)) return [p.x, p.z];
  return null;
};
const num = (...v) => {
  for (const q of v) if (fin(+q) && q !== null && q !== undefined && q !== '') return +q;
  return undefined;
};
const inPoly = (x, z, P) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i],
      b = P[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const segD = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz;
  const t = l > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const rad = (v) => (Math.abs(v) > Math.PI * 2 + 0.01 ? (v * Math.PI) / 180 : v);

export function zone(o, shots = [], defFar = 250) {
  try {
    const f = zone0(o, shots, defFar);
    if (!f) return null;
    f(0, -10, 0.2, 15);
    return f;
  } catch (e) {
    console.warn('trees: zone ignored', e);
    return null;
  }
}
function zone0(o, shots, defFar) {
  if (!o) return null;
  if (typeof o === 'function')
    return (x, z, r, h) => {
      const v = o(x, z, r, h);
      return typeof v === 'number' ? v > 0.5 : !!v;
    };
  if (Array.isArray(o)) {
    if (o.length >= 3 && o.every((p) => xz(p))) return zone({ poly: o }, shots, defFar);
    if (o.length === 2 && o.every((p) => xz(p))) return zone({ from: o[0], to: o[1] }, shots, defFar);
    if (o.length >= 3 && o.every(fin)) return zone({ x: o[0], z: o[1], r: o[2] }, shots, defFar);
    return null;
  }
  if (typeof o !== 'object') return null;
  for (const k of ['inside', 'test', 'contains', 'mask', 'at', 'fn'])
    if (typeof o[k] === 'function') return zone(o[k].bind(o));
  const maxH = num(o.maxH, o.maxHeight, o.allowBelow, o.clearAbove);
  const wrap = (f) => (maxH === undefined ? f : (x, z, r, h) => h > maxH && f(x, z, r, h));
  const poly = o.poly || o.polygon || o.points || o.pts || o.outline || o.corners || o.shape;
  if (Array.isArray(poly) && poly.length >= 3) {
    const P = poly.map(xz).filter(Boolean);
    if (P.length >= 3)
      return wrap(
        (x, z, r) => inPoly(x, z, P) || (r > 0 && P.some((p, i) => segD(x, z, p, P[(i + 1) % P.length]) < r)),
      );
  }
  const path = o.path || o.line || o.axis;
  const w0 = num(o.width, o.w),
    hw0 = num(o.halfWidth, o.half, o.hw) ?? (w0 !== undefined ? w0 / 2 : undefined);
  if (Array.isArray(path) && path.length >= 2) {
    const P = path.map(xz).filter(Boolean),
      hw = hw0 ?? num(o.r, o.radius) ?? 3;
    return wrap((x, z, r) => P.some((p, i) => i && segD(x, z, P[i - 1], p) < hw + r));
  }
  if (fin(o.x0) && fin(o.x1) && fin(o.z0) && fin(o.z1))
    return wrap(
      (x, z, r) =>
        x > Math.min(o.x0, o.x1) - r &&
        x < Math.max(o.x0, o.x1) + r &&
        z > Math.min(o.z0, o.z1) - r &&
        z < Math.max(o.z0, o.z1) + r,
    );
  if (xz(o.min) && xz(o.max)) {
    const a = xz(o.min),
      b = xz(o.max);
    return wrap((x, z, r) => x > a[0] - r && x < b[0] + r && z > a[1] - r && z < b[1] + r);
  }
  const S = shots.find((s) => s.id === (o.shot || o.shotId)) || shots.find((s) => s.leap) || shots[0];
  let from = xz(o.from || o.origin || o.apex || o.eye || o.cam || o.camera || o.start || o.a || o.p0);
  const to = xz(o.to || o.target || o.toward || o.towards || o.end || o.b || o.p1 || o.lookAt);
  let dir = xz(o.dir || o.direction || o.fwd || o.forward || o.axis);
  const ang = num(o.az, o.azimuth, o.angle, o.heading, o.bearing, o.yaw);
  const span = o.span || o.range || o.frame || o.u || o.across;
  const spanA =
    Array.isArray(span) && span.length === 2 && span.every(fin)
      ? span
      : fin(o.u0) && fin(o.u1)
        ? [o.u0, o.u1]
        : fin(o.left) && fin(o.right)
          ? [o.left, o.right]
          : null;
  const wedge = !!(
    to ||
    dir ||
    ang !== undefined ||
    spanA ||
    o.fov ||
    o.halfAngle ||
    (o.spread && !fin(o.r)) ||
    (o.shot && !fin(o.x))
  );
  if (wedge) {
    if (!from) from = xz(o) || xz(o.center || o.centre || o.at || o.pos) || (S && xz(S.cam.position));
    if (!from) return null;
    let off = 0,
      half = null;
    if (to) dir = [to[0] - from[0], to[1] - from[1]];
    else if (!dir && ang !== undefined) {
      const a = Math.abs(ang) > 6.3 || o.deg || o.degrees || o.bearing !== undefined ? (ang * Math.PI) / 180 : ang;
      dir = [Math.sin(a), -Math.cos(a)];
    } else if (!dir && S) {
      const c = xz(S.cam.position),
        t = xz(S.cam.target);
      dir = [t[0] - c[0], t[1] - c[1]];
    }
    if (!dir) return null;
    const l = Math.hypot(dir[0], dir[1]) || 1,
      fx = dir[0] / l,
      fz = dir[1] / l;
    const ha = num(o.halfAngle, o.halfFov, o.halfDeg),
      fa = num(o.fov, o.fovX, o.fovH, o.spread, o.cone, o.angleWidth, o.aperture, o.arc);
    const deg = (v) => (v > 1.0 || o.halfDeg !== undefined ? (v * Math.PI) / 180 : v);
    if (ha !== undefined) half = Math.tan(deg(ha));
    else if (fa !== undefined) half = Math.tan(deg(fa) / 2);
    if (spanA && S) {
      const tx = (Math.tan((S.cam.fovY * Math.PI) / 360) * 16) / 9;
      let [u0, u1] = spanA;
      if (u0 >= 0 && u1 <= 1 && (o.u || o.u0 !== undefined || u1 > 0.5)) {
        u0 -= 0.5;
        u1 -= 0.5;
      }
      off = (u0 + u1) * tx;
      half = Math.abs(u1 - u0) * tx;
    }
    const near = num(o.near, o.min, o.d0, o.start, o.from_d, o.minDist) ?? 0;
    const far =
      num(o.far, o.max, o.d1, o.reach, o.length, o.len, o.depth, o.dist, o.distance, o.maxDist) ??
      (to && l < 600 ? l : defFar);
    const hwA = num(o.w0, o.width0, o.widthNear) !== undefined ? num(o.w0, o.width0, o.widthNear) / 2 : hw0,
      hwB = num(o.w1, o.width1, o.widthFar) !== undefined ? num(o.w1, o.width1, o.widthFar) / 2 : undefined;
    if (half === null && hwA === undefined) half = S ? (Math.tan((S.cam.fovY * Math.PI) / 360) * 16) / 9 / 3 : 0.1;
    return wrap((x, z, r) => {
      const dx = x - from[0],
        dz = z - from[1],
        d = dx * fx + dz * fz;
      if (d < near - r || d > far + r) return false;
      const s = -dx * fz + dz * fx - off * d;
      let hw = half !== null ? half * Math.max(0, d) : 0;
      if (hwA !== undefined)
        hw = Math.max(
          hw,
          hwB !== undefined ? hwA + (hwB - hwA) * Math.min(1, Math.max(0, (d - near) / Math.max(1, far - near))) : hwA,
        );
      return Math.abs(s) < hw + r;
    });
  }
  const c = xz(o) || xz(o.center || o.centre || o.at || o.pos || o.position);
  if (!c) return null;
  const rr = num(o.r, o.radius, o.size, o.rad) ?? (w0 !== undefined ? w0 / 2 : 5);
  const rx = num(o.rx, o.sx) ?? rr,
    rz = num(o.rz, o.sz) ?? (num(o.depth) !== undefined ? num(o.depth) / 2 : rr),
    a = rad(num(o.rot, o.rotation) ?? 0),
    ca = Math.cos(a),
    sa = Math.sin(a);
  return wrap((x, z, r) => {
    const dx = x - c[0],
      dz = z - c[1],
      u = (dx * ca + dz * sa) / (rx + r),
      v = (-dx * sa + dz * ca) / (rz + r);
    return u * u + v * v < 1;
  });
}

const list = (v) => (!v ? [] : Array.isArray(v) && !(v.length && (Array.isArray(v[0]) || v.every(fin))) ? v : [v]);
const OPEN =
  /^(openings?|vistas?|views?Corridors?|viewCorridors?|corridors?|gaps?|windows?|clearings?|sightlines?|sightLines?|viewLanes?|lanes?|keepOpen|clearZones?|noTreeZones?|treeFree|exclusions?|exclude|viewGap|valleyView|valleyOpening|huntOpening|huntGap|huntView)$/i;
const GROVE = /^(groves?|stands?|treeZones?|treeGroups?|birchGroves?|huntGrove|backGrove|plantZones?)$/i;
const LIST = /^(trees|treeList|placedTrees|planted|plantings?|birches|saplings|stems|handPlaced|placed)$/i;

export function readZones(L, shots) {
  const open = [],
    groves = [],
    planted = [],
    vistas = [];
  const take = (o) => {
    if (o && typeof o === 'object' && typeof o.ceiling === 'function') {
      const f = typeof o.at === 'function' ? null : zone({ ...o, ceiling: undefined }, shots, 700);
      const at =
        typeof o.at === 'function' ? (x, z) => +o.at(x, z) || 0 : f ? (x, z) => (f(x, z, 0, 1e3) ? 1 : 0) : null;
      if (at) {
        vistas.push({
          at,
          ceiling: (x, z) => {
            const c = o.ceiling(x, z);
            return fin(c) ? c : c === Infinity ? Infinity : -Infinity;
          },
          far: num(o.far) ?? 4000,
          wide: /wide|establ/i.test(String(o.shot || o._k || '')) || (num(o.halfAngle) ?? 0) > 8,
          from: xz(o.from),
          dir: xz(o.dir),
        });
        return;
      }
    }
    const f = zone(o, shots);
    if (f) open.push(f);
  };
  const scan = (src, top) => {
    if (!src || typeof src !== 'object') return;
    for (const k of Object.keys(src)) {
      const v = src[k];
      if (!v || (typeof v !== 'object' && typeof v !== 'function')) continue;
      if (OPEN.test(k) || /(vista|opening)s?$/i.test(k) || /^(vista|opening)[A-Z_]/.test(k)) {
        if (top && typeof v === 'function' && /^sightline$/i.test(k)) continue;
        for (const o of list(v))
          take(o && typeof o === 'object' && typeof o.ceiling === 'function' ? { ...o, _k: k } : o);
      } else if (GROVE.test(k))
        for (const o of list(v)) {
          const f = zone(o, shots, 60);
          if (f) groves.push({ f, o: typeof o === 'object' ? o : {} });
        }
      else if (LIST.test(k) && Array.isArray(v))
        for (const o of v) {
          const p = Array.isArray(o) ? [o[0], o[1]] : xz(o);
          if (!p || !fin(p[0])) continue;
          planted.push(
            Array.isArray(o)
              ? { x: p[0], z: p[1], size: o[2], kind: o[3] || (/sapling/i.test(k) ? 'sapling' : 'birch') }
              : { ...o, x: p[0], z: p[1], kind: o.kind || (/sapling/i.test(k) ? 'sapling' : 'birch') },
          );
        }
    }
  };
  scan(L, true);
  scan(L.meta);
  scan(L.trees);
  scan(L.forest);
  scan(L.wood);
  scan(L.woods);
  scan(L.zones);
  scan(L.hunt);
  scan(L.treeStyle);
  for (const s of shots)
    if (s.src)
      for (const k of Object.keys(s.src))
        if (OPEN.test(k) && s.src[k])
          for (const o of list(s.src[k])) {
            if (o && typeof o.ceiling === 'function') {
              take({ shot: s.id, ...o });
              continue;
            }
            const f = zone(
              Array.isArray(o) && o.length === 2 && o.every(fin)
                ? { span: o, shot: s.id }
                : o && typeof o === 'object' && !Array.isArray(o)
                  ? { shot: s.id, ...o }
                  : o,
              shots,
            );
            if (f) open.push(f);
          }
  for (const h of L.heroes || [])
    if (h && /^(opening|vista|gap|clearing|window|view)/i.test(h.kind || '')) {
      const f = zone({ ...h, r: h.r ?? h.radius ?? (h.size ? h.size / 2 : 5) }, shots);
      if (f) open.push(f);
    }
  for (const h of L.heroes || [])
    if (h && /^(grove|stand)/i.test(h.kind || '')) {
      const f = zone({ ...h, r: h.r ?? h.radius ?? (h.size ? h.size / 2 : 8) }, shots);
      if (f) groves.push({ f, o: { ...h, kind: undefined, size: undefined } });
    }
  return {
    open: open.length ? (x, z, r, h) => open.some((f) => f(x, z, r, h)) : null,
    nOpen: open.length + vistas.length,
    groves,
    planted,
    vistas,
  };
}
