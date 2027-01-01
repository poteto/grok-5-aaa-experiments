import { setKind, isSet } from './sets.js';

const NAMED = {
  red: [0.2, 0.035, 0.02],
  falu: [0.2, 0.035, 0.02],
  white: [0.72, 0.72, 0.69],
  black: [0.03, 0.03, 0.03],
  green: [0.05, 0.22, 0.1],
  grey: [0.2, 0.2, 0.2],
  gray: [0.2, 0.2, 0.2],
  yellow: [0.5, 0.35, 0.1],
  ochre: [0.45, 0.28, 0.08],
  tile: [0.3, 0.11, 0.06],
  metal: [0.12, 0.12, 0.13],
  tar: [0.05, 0.05, 0.05],
  weathered: [0.16, 0.1, 0.08],
  wood: [0.2, 0.17, 0.13],
  brown: [0.12, 0.07, 0.04],
  blue: [0.08, 0.14, 0.25],
  stone: [0.18, 0.18, 0.17],
};
export function colorOf(c, d) {
  if (Array.isArray(c) || ArrayBuffer.isView(c)) {
    if (c.length < 3) return d;
    const a = [+c[0], +c[1], +c[2]];
    if (!a.every(Number.isFinite)) return d;
    return Math.max(...a) > 1.001 ? a.map((v) => (v / 255) ** 2.2) : a;
  }
  if (typeof c === 'number') return [16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2);
  if (c && typeof c === 'object') return colorOf(c.color ?? c.colour ?? c.kind ?? c.type ?? c.material, d);
  if (typeof c === 'string') {
    if (/^#[0-9a-f]{6}$/i.test(c)) return [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2);
    const l = c.toLowerCase();
    for (const k in NAMED) if (l.includes(k)) return NAMED[k];
  }
  return d;
}
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const GRASSY =
  /grass|blade|meadow|flower|weed|reed|straw|herb|clover|fern|moss|lawn|turf|sward|tuft|petal|dandelion|clutter|debris|pebble|litter|decal/i;
const SKIP =
  /gull|bird|flock|particle|spray|foam|insect|butterfl|mote|dust|cloud|smoke|flag|cloth|net(s|$)|rope|wire|cable|rain|splash|backdrop|impostor-sky|sky/i;
const LEAFY =
  /tree|shrub|bush|juniper|pine|spruce|birch|alder|rowan|foliage|canopy|crown|leaf|leaves|forest|wood(s|land)|hedge|vegetat|conifer|broadleaf|thicket|sapling/i;

export function classify(d, slot) {
  const label = String(d.label || d.name || '');
  if (slot === 'grass' || slot === 'water' || String(d.owner || '').startsWith('host.')) return null;
  if (d.pass !== 'opaque' || d.enabled === false) return null;
  if (isSet(d.owner)) {
    const k = d.contactClass || setKind(d.owner, label, !!d.shadow);
    if (k === 'turf' || k === 'ground' || k === 'shrub' || SKIP.test(label)) return null;
    if (k === 'tree')
      return /trunk|bark|wood|branch/i.test(label) && !/leaf|leaves|crown|foliage|needle|canopy/i.test(label)
        ? null
        : 'canopy';
    return d.shadow ? 'solid' : null;
  }
  if (slot === 'terrain')
    return GRASSY.test(label) && !/ground|terrain/i.test(label)
      ? null
      : LEAFY.test(label) && !/ground|terrain/i.test(label)
        ? 'canopy'
        : 'terrain';
  if (GRASSY.test(label) || SKIP.test(label)) return null;
  const co = d.cullSet?.o;
  if (co) {
    const sp = co.spheres,
      n = d.cullSet.count;
    if (n > 2000 && sp && sp.length >= n * 4) {
      let r = 0;
      const k = Math.min(n, 64);
      for (let i = 0; i < k; i++) r += sp[Math.floor((i * n) / k) * 4 + 3];
      r /= k;
      if (r < 0.45 && (co.maxDistance ?? 1e9) < 400) return null;
      if (r < 0.25) return null;
    }
    if (co.maxDistance !== undefined && co.maxDistance < 150) return null;
  }
  if (slot === 'trees') return 'canopy';
  if (slot === 'buildings') return LEAFY.test(label) ? 'canopy' : 'solid';
  if (GRASSY.test(slot) || SKIP.test(slot) || /water|sea|ocean/i.test(slot)) return null;
  if (LEAFY.test(slot) || LEAFY.test(label)) return 'canopy';
  if (d.shadow === false && (d.alpha === 'coverage' || d.alpha === 'cutout')) return null;
  return 'solid';
}

const SPECIES = [
  [/spruce|fir/i, 4.0, [0.035, 0.055, 0.03], 1],
  [/pine|conifer/i, 3.2, [0.045, 0.065, 0.035], 0],
  [/birch/i, 2.6, [0.07, 0.1, 0.035], 0],
  [/juniper|shrub|bush/i, 3.0, [0.045, 0.07, 0.035], 0],
  [/dead|snag/i, 0.4, [0.1, 0.09, 0.08], 0],
  [/./, 3.4, [0.055, 0.085, 0.03], 0],
];

const sigmaOf = (depth, r, hh) => Math.min(1.6, depth / Math.max(1.2, 1.7 * Math.sqrt(r * hh)));
export const LEAF = [0.05, 0.075, 0.032];

function readOcc(E, o) {
  if (!o || typeof o !== 'object') return null;
  let c = o.center || o.centre || o.position || o.pos || o.c;
  if (c && !ArrayBuffer.isView(c) && !Array.isArray(c) && Number.isFinite(c.x)) c = [c.x, c.y, c.z];
  let r =
    o.radii ??
    o.radius ??
    o.half ??
    o.halfExtents ??
    o.r ??
    (o.size && (Array.isArray(o.size) ? o.size.map((v) => v / 2) : o.size / 2));
  const h = num(o.h ?? o.height, NaN);
  if (!c && Number.isFinite(o.x) && Number.isFinite(o.z)) {
    const rr = typeof r === 'number' ? r : r ? num(r[0], 1) : 1,
      hh = Number.isFinite(h) ? h : rr * 1.5,
      b = Math.min(Math.max(num(o.base, 0), 0), hh * 0.8);
    const y = num(o.y, E.terrain.height(o.x, o.z));
    c = [o.x, y + (hh + b) / 2, o.z];
    r = [rr, (hh - b) / 2, rr];
  } else if (!c && o.min && o.max) {
    c = [0, 1, 2].map((k) => (o.min[k] + o.max[k]) / 2);
    r = [0, 1, 2].map((k) => (o.max[k] - o.min[k]) / 2);
  }
  if (!c || c.length < 3) return null;
  if (r == null) {
    if (!Number.isFinite(h)) return null;
    r = h / 2;
  }
  if (typeof r === 'number') r = [r, Number.isFinite(h) ? h / 2 : r, r];
  else if (r.length === 2) r = [r[0], r[1], r[0]];
  const [rx, ry, rz] = [Math.abs(num(r[0], 0)), Math.abs(num(r[1], 0)), Math.abs(num(r[2] ?? r[0], 0))];
  if (!(rx > 0 && ry > 0 && rz > 0) || !Number.isFinite(c[0] + c[1] + c[2])) return null;
  return { x: +c[0], y: +c[1], z: +c[2], rx, ry, rz };
}

export function collectProxies(E, cfg = {}) {
  const crowns = [],
    boxes = [],
    shrubs = [],
    owners = new Set();
  const slotOf = (o) => E.parts.find((p) => p.name === o)?.slot || o;
  const list = E.shared?.['trees.crowns'] || E.parts.find((p) => p.slot === 'trees')?.api?.crowns;
  let haveCrowns = false;
  if (Array.isArray(list) && list.length) {
    for (const c of list) {
      if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
      const h = num(c.h, 8),
        r = num(c.r, h * 0.3);
      if (h < 0.4 || r <= 0.05) continue;
      const y = num(c.y, E.terrain.height(c.x, c.z)),
        b = Math.min(Math.max(num(c.base, h * 0.35), 0), h - 0.5);
      const sp = SPECIES.find((s) => s[0].test(String(c.species || 'x')));
      const hh = Math.max(0.4, (h - b) / 2);
      crowns.push({
        x: c.x,
        y: y + b + hh,
        z: c.z,
        rx: r * 1.1,
        ry: hh,
        rz: r * 1.1,
        rot: 0,
        sigma: (sigmaOf(sp[1], r, hh) * num(c.density, 0.6)) / 0.6,
        alb: colorOf(c.albedo, sp[2]),
        cone: sp[3],
        full: 1,
      });
    }
    if (crowns.length) {
      haveCrowns = true;
      for (const p of E.parts) if (p.slot === 'trees') owners.add(p.name);
    }
  }
  const minH = cfg.shrubMin ?? 0.6;
  const addShrub = (o) => {
    const q = readOcc(E, o);
    if (!q) return false;
    const g = E.terrain.height(q.x, q.z);
    let top = q.y + q.ry - g,
      foot = Math.max(0, q.y - q.ry - g);
    if (Math.abs(q.y - g) < 0.15 && q.ry > 0.3 && !Number.isFinite(o.x)) {
      top = 2 * q.ry;
      foot = 0;
    }
    const r = Math.sqrt(q.rx * q.rz);
    if (top > 12 || r > 12 || top <= 0) return true;
    const k = Math.min(1, Math.max(0, (top - minH * 0.75) / (minH * 0.6))) * Math.min(1, Math.max(0, (r - 0.25) / 0.3));
    if (k <= 0.02) return true;
    const den = Math.min(Math.max(num(o.density, 0.6), 0), 1.5) / 0.6;
    if (top > 4 && foot > 1) {
      crowns.push({
        ...q,
        rot: num(o.rotY, 0),
        sigma: sigmaOf(3.2, r, q.ry) * den,
        alb: colorOf(o.albedo, LEAF),
        cone: 0,
      });
      return true;
    }
    shrubs.push({
      x: q.x,
      z: q.z,
      rx: q.rx,
      rz: q.rz,
      rot: num(o.rotY, 0),
      h: top,
      sigma: ((cfg.shrubK ?? 2.2) * den * k) / Math.max(0.6, Math.min(top, 1.6 * r)),
    });
    return true;
  };
  let shrubSrc = '';
  for (const grp of E.occluders || []) {
    const items = Array.isArray(grp) ? grp : grp?.list;
    if (!items || !items.length) continue;
    const owner = grp.owner,
      slot = slotOf(owner);
    if (slot === 'water') continue;
    if (slot === 'grass' || /^set-(shrubs|grass|herbs)/.test(owner || '')) {
      if (cfg.shrubs !== false) for (const o of items) if (addShrub(o)) shrubSrc = 'occluders';
      continue;
    }
    if (haveCrowns && slot === 'trees') continue;
    let used = 0;
    for (const o of items) {
      const q = readOcc(E, o);
      if (!q) continue;
      const c = [q.x, q.y, q.z],
        { rx, ry, rz } = q;
      const den = num(o.density, o.shape === 'box' ? 1 : 0.6),
        rot = num(o.rotY, 0);
      const solid = o.shape === 'box' ? den >= 0.95 || slot === 'buildings' : den >= 1 && slot !== 'trees';
      if (solid)
        boxes.push({
          x: c[0],
          y: c[1],
          z: c[2],
          rx,
          ry,
          rz,
          rot,
          round: o.shape !== 'box',
          alb: colorOf(o.albedo, [0.2, 0.18, 0.16]),
          owner,
        });
      else
        crowns.push({
          x: c[0],
          y: c[1],
          z: c[2],
          rx,
          ry,
          rz,
          rot,
          box: o.shape === 'box',
          sigma: (sigmaOf(3.2, Math.sqrt(rx * rz), ry) * Math.min(den, 1.5)) / 0.6,
          alb: colorOf(o.albedo, LEAF),
          cone: 0,
        });
      used++;
    }
    if (used) owners.add(owner);
  }
  if (!shrubSrc && cfg.shrubs !== false) {
    const gp = E.parts.find((p) => p.slot === 'grass' && !p.standin && !E.disabled?.has(p.name));
    if (gp) {
      const api = gp.api?.inner || gp.api || {};
      const shared = Object.keys(E.shared || {})
        .filter((k) => /^(grass|shrubs?)\.(occluders|shrubs|crowns|plants)$/.test(k))
        .map((k) => E.shared[k])
        .find((a) => Array.isArray(a) && a.length);
      const own = shared || [api.occluders, api.shrubs, api.crowns].find((a) => Array.isArray(a) && a.length);
      const heroes =
        !own &&
        cfg.heroShrubs !== false &&
        Array.isArray(api.ground?.heroes) &&
        E.draws.some((d) => d.owner === gp.name && /shrub|bush/i.test(String(d.label || d.name)))
          ? api.ground.heroes
          : null;
      for (const o of own || heroes || []) if (addShrub(o)) shrubSrc = own ? 'occluders' : 'heroes';
    }
  }
  return { crowns, boxes, shrubs, shrubSrc, owners };
}

export function rasterShrubs(G, shrubs) {
  const n = G.w * G.h,
    F = new Float32Array(n * 2),
    tau = new Float32Array(n);
  for (const c of shrubs) {
    const co = Math.cos(c.rot || 0),
      si = Math.sin(c.rot || 0);
    const rx = Math.max(c.rx * 1.05, G.cell * 0.7),
      rz = Math.max(c.rz * 1.05, G.cell * 0.7),
      mass = Math.min(1, (1.1 * c.rx * c.rz) / (rx * rz));
    each(G, c.x, c.z, Math.max(rx, rz), (k, dx, dz) => {
      const lx = (co * dx - si * dz) / rx,
        lz = (si * dx + co * dz) / rz,
        q = lx * lx + lz * lz;
      if (q >= 1) return;
      const h = c.h * (0.3 + 0.7 * Math.sqrt(1 - q));
      tau[k] += h * c.sigma * mass;
      F[k * 2] = Math.max(F[k * 2], h);
    });
  }
  for (let k = 0; k < n; k++) if (F[k * 2] > 0) F[k * 2 + 1] = Math.min(tau[k] / Math.max(F[k * 2], 0.3), 4);
  return F;
}

export function layoutSolids(E) {
  const L = E.layout,
    T = E.terrain,
    out = [];
  for (const b of L.buildings || []) {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const w = num(b.w, 6),
      d = num(b.d, 5),
      h = num(b.h ?? b.ridgeH, 4.5),
      y = num(b.y, Math.max(0, T.height(b.x, b.z))),
      rot = num(b.rotY, 0);
    const wall = colorOf(b.wallColor ?? b.wall, NAMED.red),
      roof = colorOf(b.roofColor ?? b.roof, b.kind === 'lighthouse' ? NAMED.green : NAMED.tile);
    const trim = colorOf(b.trimColor ?? b.trim, NAMED.white);
    const wallMix = wall.map((v, k) => v * 0.8 + trim[k] * 0.1 + 0.004);
    if (b.kind === 'lighthouse' || b.roofShape === 'cone') {
      out.push({
        x: b.x,
        z: b.z,
        y,
        hx: w / 2,
        hz: w / 2,
        rot,
        eave: num(b.eaveH, h * 0.8),
        h,
        round: true,
        wall: wallMix,
        roof,
        bld: true,
      });
      continue;
    }
    const along = (b.ridge || (w >= d ? 'x' : 'z')) === 'x',
      inset = Math.min(0.25, w * 0.08, d * 0.08);
    const hx = (along ? w : d) / 2 - inset,
      hz = (along ? d : w) / 2 - inset,
      r2 = rot + (along ? 0 : Math.PI / 2);
    const flat = b.roofShape === 'flat';
    out.push({
      x: b.x,
      z: b.z,
      y,
      hx,
      hz,
      rot: r2,
      eave: flat ? h : num(b.eaveH, h * 0.6),
      h,
      wall: wallMix,
      roof,
      bld: true,
    });
    if (b.porch && b.porch.w && b.porch.d) {
      const lz = d / 2 - inset + b.porch.d / 2,
        ph = num(b.porch.h, 3);
      out.push({
        x: b.x + Math.sin(rot) * lz,
        z: b.z + Math.cos(rot) * lz,
        y,
        hx: b.porch.d / 2,
        hz: b.porch.w / 2,
        rot: rot + Math.PI / 2,
        eave: num(b.porch.eaveH, ph * 0.6),
        h: ph,
        wall: wallMix,
        roof,
        bld: true,
      });
    }
  }
  for (const j of L.jetties || []) {
    if (!j || !Number.isFinite(j.x0 + j.x1 + j.z0 + j.z1)) continue;
    const len = Math.hypot(j.x1 - j.x0, j.z1 - j.z0);
    if (len < 0.5) continue;
    const y = num(j.y, 0.7);
    out.push({
      x: (j.x0 + j.x1) / 2,
      z: (j.z0 + j.z1) / 2,
      y: 0,
      hx: len / 2,
      hz: num(j.w, 2) / 2,
      rot: Math.atan2(-(j.z1 - j.z0), j.x1 - j.x0),
      eave: y,
      h: y,
      wall: NAMED.wood,
      roof: NAMED.wood,
      bld: false,
    });
  }
  return out;
}

export function layoutCrowns(E) {
  const out = [];
  for (const [list, sh] of [
    [E.layout.trees, 0],
    [E.layout.shrubs, 1],
  ])
    for (const t of list || []) {
      if (!t || !Number.isFinite(t.x)) continue;
      const h = num(t.h, sh ? 1.6 : 8),
        r = num(t.r, sh ? 0.9 : h * 0.35),
        y = E.terrain.height(t.x, t.z),
        b = sh ? 0 : h * 0.35;
      const sp = SPECIES.find((s) => s[0].test(String(t.species || 'x')));
      out.push({
        x: t.x,
        y: y + (h + b) / 2,
        z: t.z,
        rx: r,
        ry: (h - b) / 2,
        rz: r,
        rot: 0,
        sigma: sigmaOf(sp[1], r, (h - b) / 2),
        alb: sp[2],
        cone: sp[3],
      });
    }
  return out;
}

function each(G, x, z, R, fn) {
  const i0 = Math.max(0, Math.floor((x - R - G.x0) / G.cell)),
    i1 = Math.min(G.w - 1, Math.floor((x + R - G.x0) / G.cell));
  const j0 = Math.max(0, Math.floor((z - R - G.z0) / G.cell)),
    j1 = Math.min(G.h - 1, Math.floor((z + R - G.z0) / G.cell));
  for (let j = j0; j <= j1; j++) {
    const pz = G.z0 + (j + 0.5) * G.cell - z;
    for (let i = i0; i <= i1; i++) fn(j * G.w + i, G.x0 + (i + 0.5) * G.cell - x, pz);
  }
}

export const pack8 = (c) =>
  (Math.min(255, Math.max(0, Math.round(Math.sqrt(Math.max(c[0], 0)) * 255))) |
    (Math.min(255, Math.round(Math.sqrt(Math.max(c[1], 0)) * 255)) << 8) |
    (Math.min(255, Math.round(Math.sqrt(Math.max(c[2], 0)) * 255)) << 16)) >>>
  0;

export function rasterSolids(G, solids) {
  const n = G.w * G.h,
    buf = new ArrayBuffer(n * 16),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  for (let i = 0; i < n; i++) F[i * 4] = -1000;
  solids.forEach((s, id) => {
    const co = Math.cos(s.rot),
      si = Math.sin(s.rot),
      pad = Math.max(1.0, G.cell),
      wc = pack8(s.wall),
      rc = pack8(s.roof);
    const hx = Math.max(s.hx, G.cell * 0.5),
      hz = Math.max(s.hz, G.cell * 0.5);
    each(G, s.x, s.z, Math.hypot(hx, hz) + pad, (k, dx, dz) => {
      const lx = co * dx - si * dz,
        lz = si * dx + co * dz;
      let inside, top;
      if (s.round) {
        const q = Math.hypot(lx / hx, lz / hz);
        inside = q <= 1;
        top = s.y + s.eave + (s.h - s.eave) * Math.max(0, 1 - q);
        if (q > 1 + pad / hx) return;
      } else {
        if (Math.abs(lx) > hx + pad || Math.abs(lz) > hz + pad) return;
        inside = Math.abs(lx) <= hx && Math.abs(lz) <= hz;
        top = s.y + s.h - (s.h - s.eave) * Math.min(1, Math.abs(lz) / hz);
      }
      const o = k * 4;
      if (inside) {
        if (top > F[o]) {
          F[o] = top;
          U[o + 1] = (id + 1) | (s.bld ? 0x10000 : 0);
          U[o + 2] = wc;
          U[o + 3] = rc;
        }
      } else if (F[o] < -999 && (s.bld || !U[o + 1])) {
        U[o + 1] = (id + 1) | 0x20000 | (s.bld ? 0x10000 : 0);
        U[o + 2] = wc;
        U[o + 3] = rc;
      }
    });
  });
  return { F, U, buf };
}

export function rasterCrowns(G, crowns) {
  const n = G.w * G.h,
    buf = new ArrayBuffer(n * 16),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  const best = new Float32Array(n);
  for (const c of crowns) {
    const co = Math.cos(c.rot || 0),
      si = Math.sin(c.rot || 0),
      col = pack8(c.alb);
    const rx = Math.max(c.rx, G.cell * 0.6),
      rz = Math.max(c.rz, G.cell * 0.6),
      mass = (c.rx * c.rz) / (rx * rz);
    each(G, c.x, c.z, Math.max(rx, rz), (k, dx, dz) => {
      const lx = (co * dx - si * dz) / rx,
        lz = (si * dx + co * dz) / rz;
      let lo, hi;
      if (c.box) {
        if (Math.abs(lx) > 1 || Math.abs(lz) > 1) return;
        lo = c.y - c.ry;
        hi = c.y + c.ry;
      } else {
        const q = lx * lx + lz * lz;
        if (q >= 1) return;
        if (c.cone) {
          lo = c.y - c.ry;
          hi = c.y - c.ry + 2 * c.ry * (1 - Math.sqrt(q) * 0.75);
        } else {
          const e = (c.full ? Math.sqrt(1 - q * q) : Math.sqrt(1 - q)) * c.ry;
          lo = c.y - e;
          hi = c.y + e;
        }
      }
      const tau = (hi - lo) * c.sigma * mass;
      if (tau <= 1e-3) return;
      const o = k * 4;
      if (F[o + 2] <= 0) {
        F[o] = lo;
        F[o + 1] = hi;
      } else {
        F[o] = Math.min(F[o], lo);
        F[o + 1] = Math.max(F[o + 1], hi);
      }
      F[o + 2] = Math.max(F[o + 2], tau) + 0.5 * Math.min(F[o + 2], tau);
      if (tau > best[k]) {
        best[k] = tau;
        U[o + 3] = col;
      }
    });
  }
  return { F, U, buf };
}
