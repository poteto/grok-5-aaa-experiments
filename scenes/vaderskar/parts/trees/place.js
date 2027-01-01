import { rng, hash, clamp, sat, mix, ss, fbm, vnoise } from './gen/util.js';
import { HEROES, EXTRA_TREES } from './heroes.js';
import { skylineFit, SKYLINE } from './skyline.js';
import { compose, slabLid, rngAt, woodsField } from './compose.js';

export const PLANT = {
  seed: 7,
  density: 1.0,
  height: 1.0,
  spacing: 0.74,
  maxTrees: 9000,
  mix: { pine: 0.36, spruce: 0.03, birch: 0.2, rowan: 0.13, alder: 0.2, aspen: 0.08, willow: 0.05 },
  dead: 0.008,
  compose: 1,
  skyline: 1,
  far: false,
  farMax: 5000,
};

const SOUTH_SITES = [
  [-141.7, 106.0, -2.217, 3.8, 3.6],
  [-129.5, 120.1, -0.637, 5.2, 4.6],
  [-120.1, 182.8, -0.812, 12.6, 5.6],
  [-115.1, 194.9, -0.846, 4.8, 4.2],
  [-37.3, 345.0, -1.326, 5.0, 4.0],
  [-52.2, 346.2, -0.986, 8.8, 8.0],
].map(([x, z, rotY, w, d]) => ({ x, z, rotY, w, d }));

const turnFor = (dx, dz) => ((Math.round(Math.atan2(dz, dx) / (Math.PI / 2)) % 4) + 4) % 4;

function boxDist(b, x, z) {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0),
    dx = x - b.x,
    dz = z - b.z;
  const lx = c * dx - s * dz,
    lz = s * dx + c * dz;
  let q = Math.hypot(Math.max(Math.abs(lx) - (b.w || 1) / 2, 0), Math.max(Math.abs(lz) - (b.d || 1) / 2, 0));
  if (b.porch)
    q = Math.min(
      q,
      Math.hypot(
        Math.max(Math.abs(lx) - b.porch.w / 2, 0),
        Math.max(Math.abs(lz - b.d / 2 - b.porch.d / 2) - b.porch.d / 2, 0),
      ),
    );
  return q;
}
function segDist(x, z, x0, z0, x1, z1) {
  const ex = x1 - x0,
    ez = z1 - z0,
    t = sat(((x - x0) * ex + (z - z0) * ez) / (ex * ez || 1));
  return Math.hypot(x - x0 - ex * t, z - z0 - ez * t);
}

export function placeTrees(L, models, opt = {}) {
  const P = { ...PLANT, ...(opt.plant || {}) };
  const H = opt.height || L.height;
  let R = rng(P.seed);
  const B = L.bounds;
  const wd = L.wind?.dir || [1, 0],
    wl = Math.hypot(wd[0], wd[1]) || 1,
    wx = wd[0] / wl,
    wz = wd[1] / wl;
  const windTurn = turnFor(wx, wz);
  const windJit = Math.atan2(wz, wx) - (Math.round(Math.atan2(wz, wx) / (Math.PI / 2)) * Math.PI) / 2;
  const bySp = {};
  for (const m of models) (bySp[m.species] ||= []).push(m);
  const speciesList = Object.keys(bySp);
  const cr = (m) => m.cr || m.R * 0.7;
  const cell = 4,
    nx = Math.ceil((B.maxX - B.minX) / cell),
    nz = Math.ceil((B.maxZ - B.minZ) / cell),
    n = nx * nz;
  const G = {
    h: new Float32Array(n),
    f: new Float32Array(n),
    rock: new Float32Array(n),
    dry: new Float32Array(n),
    grass: new Float32Array(n),
  };
  const cv = {};
  const WF = P.compose && P.skyline && L.views?.v5?.ortho ? woodsField() : null;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = B.minX + (i + 0.5) * cell,
        z = B.minZ + (j + 0.5) * cell,
        k = j * nx + i;
      G.h[k] = L.height(x, z);
      if (G.h[k] > -1) {
        const c = L.cover(x, z, cv) || cv;
        G.f[k] = WF ? WF.cover(x, z, c.forest || 0) : c.forest || 0;
        G.rock[k] = c.rock || 0;
        G.dry[k] = c.dry || 0;
        G.grass[k] = c.grass || 0;
      }
    }
  const blur = (A, r) => {
    const T = new Float32Array(n),
      O = new Float32Array(n),
      w = 1 / (2 * r + 1);
    for (let j = 0; j < nz; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += A[j * nx + clamp(i, 0, nx - 1)];
      for (let i = 0; i < nx; i++) {
        T[j * nx + i] = s * w;
        s += A[j * nx + Math.min(nx - 1, i + r + 1)] - A[j * nx + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += T[clamp(j, 0, nz - 1) * nx + i];
      for (let j = 0; j < nz; j++) {
        O[j * nx + i] = s * w;
        s += T[Math.min(nz - 1, j + r + 1) * nx + i] - T[Math.max(0, j - r) * nx + i];
      }
    }
    return O;
  };
  const land = G.h.map((h) => (h > 0 ? 1 : 0)),
    hc = G.h.map((h) => Math.max(h, 0));
  const hB = blur(blur(hc, 4), 4),
    fB = blur(blur(G.f, 2), 2),
    lB = blur(blur(land, 6), 6),
    rB = blur(G.rock, 2),
    dB = blur(G.dry, 2);
  const fetch = new Float32Array(n);
  {
    const order = [];
    for (let k = 0; k < n; k++) order.push(k);
    const key = (k) => (k % nx) * wx + Math.floor(k / nx) * wz;
    const K = Float32Array.from(order, key);
    order.sort((a, b) => K[a] - K[b]);
    const si = Math.round(-wx * 1.4),
      sj = Math.round(-wz * 1.4),
      dec = Math.exp((-cell * 1.4) / 120);
    for (const k of order) {
      const i = clamp((k % nx) + si, 0, nx - 1),
        j = clamp(Math.floor(k / nx) + sj, 0, nz - 1);
      fetch[k] = fetch[j * nx + i] * dec + land[k] * (1 - dec);
    }
  }
  const fetchB = blur(fetch, 2);
  const at = (A, x, z) => {
    const fx = clamp((x - B.minX) / cell - 0.5, 0, nx - 1.001),
      fz = clamp((z - B.minZ) / cell - 0.5, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + nx], A[k + nx + 1], u), v);
  };
  const coast = L.coastDist || ((x, z) => (at(lB, x, z) - 0.5) * 100);
  const blds = [...(L.buildings || []), ...(L.views?.v5?.ortho ? SOUTH_SITES : [])],
    props = (L.props || []).filter((p) => p.kind !== 'boat-afloat'),
    jets = L.jetties || [];
  const bdist = (x, z) => {
    let m = 1e9;
    for (const b of blds) {
      if (Math.abs(b.x - x) > 60 || Math.abs(b.z - z) > 60) continue;
      m = Math.min(m, boxDist(b, x, z));
    }
    return m;
  };
  const pdist = (x, z) => {
    let m = 1e9;
    for (const p of props) if (Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12) m = Math.min(m, boxDist(p, x, z));
    for (const q of jets)
      if (Math.abs(q.x0 - x) < 40 && Math.abs(q.z0 - z) < 40)
        m = Math.min(m, segDist(x, z, q.x0, q.z0, q.x1, q.z1) - (q.w || 2) / 2);
    return m;
  };
  const cams = Object.values(L.views || {}).filter(
    (v) => v.position[1] - Math.max(0, L.height(v.position[0], v.position[2])) < 30,
  );
  const fly = [];
  if (L.flight) for (let t = 0; t <= (L.duration || 30); t += 0.25) fly.push(L.flight(t).position);
  const ceiling = (x, z, r) => {
    const CL = L.stage ? L.stage.baseClear : L.clearance;
    if (L.stage && L.stage.keep('trees', x, z) < 0.5) return -1e3;
    let m = CL ? CL(x, z) : Infinity;
    if (CL && r > 1.5)
      for (let k = 0; k < 4; k++) {
        const a = k * 1.5708 + 0.6;
        m = Math.min(m, CL(x + Math.cos(a) * r * 0.7, z + Math.sin(a) * r * 0.7) + 1.0);
      }
    m = Math.min(m, slabLid(x, z, r));
    for (const p of fly) {
      const dx = p[0] - x,
        dz = p[2] - z;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const d = Math.hypot(dx, dz) - r;
      if (d < 6) m = Math.min(m, p[1] - 3 + Math.max(0, d - 2) * 2.5);
    }
    return m;
  };
  const nearCam = (x, z, r) =>
    cams.some((c) => {
      const dx = x - c.position[0],
        dz = z - c.position[2],
        d = Math.hypot(dx, dz);
      if (d < r + 4) return true;
      if (d > 45) return false;
      const fx = c.target[0] - c.position[0],
        fz = c.target[2] - c.position[2],
        fl = Math.hypot(fx, fz);
      return (dx * fx + dz * fz) / (d * fl) > 0.3;
    });
  const occ = new Map(),
    OC = 8,
    okey = (i, j) => (i + 4096) * 8192 + (j + 4096);
  const free = (x, z, r, k) => {
    const i0 = Math.floor(x / OC),
      j0 = Math.floor(z / OC);
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const a = occ.get(okey(i, j));
        if (a) for (const t of a) if (Math.hypot(t.cx - x, t.cz - z) < Math.max(1.2, (t.r + r) * k)) return false;
      }
    return true;
  };
  const trees = [];
  const ground = (x, z, tr) => {
    let y = H(x, z);
    const e = Math.max(0.3, tr * 1.5);
    return Math.min(y, H(x + e, z), H(x - e, z), H(x, z + e), H(x, z - e)) * 0.6 + y * 0.4;
  };
  const add = (m, x, z, s, o = {}) => {
    const R = o.R || rngAt(Math.round(x * 10), Math.round(z * 10), P.seed + 911);
    const turn = o.turn ?? R.i(0, 3),
      jit = o.jit ?? R.r(-0.3, 0.3),
      a = (turn * Math.PI) / 2 + jit,
      c = Math.cos(a),
      sn = Math.sin(a);
    const w = o.w || 1,
      mx = (m.cx || 0) * s * w,
      mz = (m.cz || 0) * s * w,
      ox = c * mx - sn * mz,
      oz = sn * mx + c * mz;
    if (o.centre) {
      x -= ox;
      z -= oz;
    }
    const t = {
      x,
      y: ground(x, z, (m.trunkR || 0.15) * s),
      z,
      s,
      m: m.index,
      turn,
      jit,
      w,
      tint: o.tint ?? sat(0.5 + R.g() * 0.22),
      hue: o.hue ?? sat(0.5 + R.g() * 0.22),
      seed: R(),
      lean: o.lean,
      open: 1,
      expo: o.expo ?? 1,
      r: cr(m) * s * w,
      h: m.H * s,
      cx: x + ox,
      cz: z + oz,
      sp: m.species,
      hero: o.hero,
      prio: o.prio ? 1 : 0,
    };
    trees.push(t);
    const k = okey(Math.floor(t.cx / OC), Math.floor(t.cz / OC));
    (occ.get(k) || occ.set(k, []).get(k)).push(t);
    return t;
  };
  const choose = (sp, h, r, crowd, expo, noise = 0.25, pref, bias = 0.35) => {
    const list = bySp[sp] || bySp[speciesList[0]];
    if (pref)
      for (const id of [].concat(pref)) {
        const m = list.find((q) => q.v.id === id);
        if (m) return m;
      }
    let best = list[0],
      bs = 1e9;
    for (const m of list) {
      if (m.dead || m.v.hero || String(m.v.id).startsWith('hero')) continue;
      const s = h / m.H,
        tl = String(m.v.id).startsWith('tl-');
      if (tl && pref !== undefined) continue;
      let e =
        Math.abs(Math.log(s)) * 2.2 +
        Math.abs((m.v.crowd ?? 0.4) - crowd) * 0.6 +
        Math.abs((m.v.exposure ?? 0.3) - expo) * 0.8;
      if (tl) e -= m.v.tl ? 0.1 : bias;
      if (m.v.scatter === false) continue;
      if (r) e += Math.abs(Math.log(r / (cr(m) * s))) * 1.2;
      e += R() * noise;
      if (e < bs) {
        bs = e;
        best = m;
      }
    }
    return best;
  };
  const F = P.skyline ? skylineFit(L.views, P.sky || SKYLINE) : { at: () => ({ ceil: Infinity, keep: 1 }), peaks: [] };
  const fit = F.at;
  const own = new Set((L.trees || []).map((t) => t.id));
  for (const t0 of [...(L.trees || []), ...EXTRA_TREES.filter((t) => !own.has(t.id))]) {
    const { force, shared, ...fill } = HEROES[t0.id] || {};
    const o = { ...fill, ...t0, ...(force || {}) };
    if (o.skip) continue;
    if (o.face) delete o.turn;
    const x = o.x + (o.dx || 0),
      z = o.z + (o.dz || 0),
      sp = bySp[o.species] ? o.species : speciesList[0];
    if (!o.view && !o.variant && o.h) {
      const g = H(x, z),
        lid = fit(x, g, z).ceil - g;
      if (o.h > lid + 1) {
        const h = Math.max(lid, o.h * 0.55);
        o.r = o.r && o.r * Math.sqrt(h / o.h);
        o.h = h;
      }
    }
    R = rngAt(Math.round(x * 10), Math.round(z * 10), P.seed + 7);
    const m = choose(sp, o.h || 8, o.r, 0.15, 0.3, 0.05, o.variant || []);
    const given = shared ? { h: o.h || m.H, r: o.r || cr(m) } : undefined;
    if (shared) Object.assign(o, shared);
    const s = (o.h || m.H) / m.H,
      w = o.w || (o.r ? clamp(o.r / (cr(m) * s), 0.75, 1.4) : 1);
    let turn = o.turn ?? Math.floor(hash(Math.round(x * 10), Math.round(z * 10)) * 4),
      jit = o.jit ?? 0;
    const cam = o.view && L.views?.[o.view];
    if (cam && m.v.face && o.turn === undefined) {
      const a = Math.atan2(cam.position[2] - z, cam.position[0] - x) - Math.atan2(m.v.face[1], m.v.face[0]),
        q = Math.round(a / (Math.PI / 2));
      turn = ((q % 4) + 4) % 4;
      jit = a - (q * Math.PI) / 2;
    }
    const t = add(m, x, z, s, { ...o, turn, jit, w, centre: o.centre ?? true, hero: o.id || 'x' });
    if (given) t.given = given;
  }
  const nHero = trees.length;
  const C =
    P.compose && P.skyline
      ? compose({
          L,
          H,
          models,
          F,
          P,
          add,
          free,
          ceiling,
          bdist,
          pdist,
          trees,
          wooded: WF && ((x, z) => WF.near(x, z, 6) || (!WF.inside(x, z) && at(fB, x, z) > 0.1)),
        })
      : { hold: () => null, stats: {} };
  const cands = [];
  const step = 1.6;
  for (let j = 0, z = B.minZ + 2; z < B.maxZ - 2; z += step, j++)
    for (let i = 0, x = B.minX + 2; x < B.maxX - 2; x += step, i++) {
      const px = x + hash(i, j, P.seed * 3 + 1) * step,
        pz = z + hash(i, j, P.seed * 3 + 2) * step;
      const k =
        clamp(Math.floor((pz - B.minZ) / cell), 0, nz - 1) * nx + clamp(Math.floor((px - B.minX) / cell), 0, nx - 1);
      if (fB[k] < 0.02 && G.f[k] < 0.05) continue;
      cands.push([hash(i, j, P.seed * 3 + 3), px, pz, i, j]);
    }
  cands.sort((a, b) => a[0] - b[0]);
  const snags = (bySp.pine || []).filter((m) => m.dead);
  let nSpire = 0;
  for (const pk of F.peaks) {
    if (C.stats.line) break;
    R = rngAt(Math.round(pk.u * 1000), pk.view.charCodeAt(1), P.seed + 13);
    let best = null,
      bs = 1e9;
    for (let d = pk.near; d < 900; d += 3) {
      const x = pk.origin[0] + pk.dir[0] * d,
        z = pk.origin[2] + pk.dir[2] * d;
      if (x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) break;
      const y = H(x, z);
      if (y < 1) continue;
      const c = L.cover(x, z, cv) || cv;
      if ((c.forest || 0) < 0.2 || (c.path || 0) > 0.25) continue;
      const q = fit(x, y, z, pk.view),
        h = q.ceil - y;
      if (q.keep <= 0.02 || h < 4 || h > 15) continue;
      const e = Math.abs(h - 10) * 0.5 + (q.mine - q.ceil) * 2 + d * 0.004 + R() * 1.5;
      if (e < bs && free(x, z, 2, 0.8) && bdist(x, z) > 4 && ceiling(x, z, 2) - y > h && !nearCam(x, z, 2)) {
        bs = e;
        best = [x, z, h];
      }
    }
    if (!best) continue;
    const [x, z, h] = best,
      u = R();
    const sp = u < 0.68 ? 'pine' : u < 0.9 ? 'birch' : 'spruce';
    const m = choose(bySp[sp] ? sp : speciesList[0], h, h * 0.19, 0.5, 0.3, 0.3);
    add(m, x, z, clamp(h / m.H, 0.7, 1.4), { w: R.r(0.95, 1.1), centre: true });
    nSpire++;
  }
  const front = new Map();
  for (let i = 0; i < cands.length; i += 3) {
    const [, x, z] = cands[i];
    if (at(G.f, x, z) < 0.3) continue;
    const b = fit(x, at(G.h, x, z), z).band;
    if (!b) continue;
    const k = b.view + b.col;
    if (!(front.get(k) <= b.depth)) front.set(k, b.depth);
  }
  for (const [, x, z, ci, cj] of cands) {
    if (trees.length >= P.maxTrees) break;
    const c = L.cover(x, z, cv) || cv,
      wf = WF && WF.at(x, z),
      f = wf ? wf.f : c.forest || 0;
    if (f < 0.08) continue;
    R = rngAt(ci, cj, P.seed + 101);
    const y0 = L.height(x, z);
    if (y0 < 0.7) continue;
    if ((c.path || 0) > 0.25 || (c.shore || 0) > 0.5) continue;
    const fb = at(fB, x, z),
      rock = at(rB, x, z),
      dry = at(dB, x, z),
      cd = coast(x, z);
    const hollow = clamp((at(hB, x, z) - y0) / 1.5, -1, 1);
    const shelter = at(fetchB, x, z);
    const expo = sat(0.75 - shelter * 1.1 + 0.35 * (1 - ss(5, 50, cd)) - hollow * 0.2 + rock * 0.15);
    const gap = fbm(x / 16, z / 16, 31, 3);
    const clump = fbm(x / 9, z / 9, 32, 2);
    const grp = wf ? ss(0.4, 0.6, gap * 0.6 + clump * 0.4 + (f - 0.65) * 0.3 - (c.rock || 0) * 0.05) : 1;
    let dens = wf
      ? f * P.density * (P.woods ?? 1.0) * mix(0.2, 1.5, grp)
      : f * P.density * mix(0.55, 1.35, ss(0.3, 0.7, clump)) * mix(0.25, 1, ss(0.3, 0.42, gap + hollow * 0.06));
    if (R() > dens * 0.5) continue;
    const sky = fit(x, y0, z);
    const held = C.hold(x, y0, z);
    if (held) {
      if (held.drop && wf && held.front) {
        held.drop = false;
        held.lid = held.front;
      }
      if (held.drop || held.lid < 2.6) continue;
      sky.ceil = Math.min(sky.ceil, y0 + held.lid);
      sky.keep = Math.max(sky.keep, 0.7);
      sky.band = null;
    }
    if (wf && sky.keep > 0.02) {
      sky.keep = 1;
      sky.band = null;
    }
    if (sky.keep <= 0.02) continue;
    if (sky.keep < 0.5 && R() > sky.keep * 2) continue;
    if (sky.band) {
      const e = sky.band.depth - (front.get(sky.band.view + sky.band.col) ?? sky.band.depth) - sky.band.len;
      if (e > 0) {
        sky.keep = Math.min(sky.keep, mix(0.6, 0.3, sat(e / 40)));
        if (R() > sky.keep * 2) continue;
      }
    }
    const wet = sat(hollow * 0.8 + 0.3 - dry * 0.5 + (1 - ss(2, 6, y0)) * 0.4);
    const bd = bdist(x, z);
    const edge = 1 - ss(0.25, 0.6, fb);
    const patch = (s, sc = 28) => 0.25 + 2.2 * ss(0.35, 0.7, fbm(x / sc, z / sc, s, 2));
    const north = C.stats.line ? ss(-120, -170, z) * (wf ? 0.4 : 1) : 0;
    const W = {
      pine:
        P.mix.pine *
        (0.7 + rock * 0.8 + expo * 0.5 - wet * 0.4) *
        (0.6 + 0.8 * fbm(x / 30, z / 30, 41, 2)) *
        (1 + 5 * north),
      aspen: (P.mix.aspen ?? 0.1) * (0.6 + fb * 0.8) * patch(46, 20) * (1 - 0.8 * north),
      willow: (P.mix.willow ?? 0.06) * (0.4 + edge * 1.5 + wet) * patch(47, 16),
      spruce: P.mix.spruce * (0.3 + wet * 2 + fb * 0.8) * (1 - expo * 0.8) * patch(42, 22),
      birch: P.mix.birch * (0.6 + wet * 0.8 + edge * 0.6) * patch(43),
      rowan: P.mix.rowan * (0.5 + edge * 1.6 + (1 - ss(10, 50, bd)) * 1.5) * patch(44, 18),
      alder: P.mix.alder * (0.7 + wet * 1.2 + (1 - ss(8, 35, cd)) * (1 - expo) * 2 + edge * 0.3) * patch(45, 24),
    };
    if (wf) {
      const q = { c: 5, b: 0.25, s: 0.6 }[wf.kind] || 1.2;
      W.pine *= q;
      W.spruce *= q;
      if (wf.kind === 's') {
        W.willow *= 4;
        W.rowan *= 2;
      } else {
        W.willow *= 0.5;
        W.rowan *= 0.7;
      }
    }
    let tot = 0;
    for (const s of speciesList) tot += Math.max(0, W[s] ?? 0.05);
    let pick = R() * tot,
      sp = speciesList[0];
    for (const s of speciesList) {
      pick -= Math.max(0, W[s] ?? 0.05);
      if (pick <= 0) {
        sp = s;
        break;
      }
    }
    const soil = sat(0.55 + hollow * 0.35 - rock * 0.35 + (fb - 0.5) * 0.6);
    let hc_ = mix(8, 14, soil) * mix(1, 0.72, expo) * mix(0.6, 1, ss(4, mix(15, 45, expo), cd));
    hc_ *= 0.72 + 0.56 * fbm(x / 18, z / 18, 51, 2);
    hc_ *= { pine: 1, spruce: 1.12, birch: 1, rowan: 0.72, alder: 0.95, aspen: 1.05, willow: 0.6 }[sp] || 1;
    if (wf)
      hc_ = mix(
        hc_,
        wf.h *
          (P.wh ?? 1.05) *
          (0.8 + 0.4 * ss(0.3, 0.7, fbm(x / 18, z / 18, 51, 2))) *
          mix(0.8, 1.05, grp) *
          (wf.kind === 's' ? 1 : { pine: 1.05, spruce: 1.1, rowan: 0.85, willow: 0.75 }[sp] || 1),
        0.9,
      );
    hc_ *= P.height;
    const u = R();
    let h = u < 0.1 ? mix(3, 0.6 * hc_, R()) : hc_ * clamp(0.86 + R.g() * 0.2, 0.5, 1.3);
    h = Math.max(h, 2.8);
    const crowd = sat(fb * 1.1 * mix(0.5, 1, sky.keep) - 0.1 + R.g() * 0.1);
    const broad = sp !== 'pine' && sp !== 'spruce';
    const slim = wf ? (P.slim ?? 0.92) : 1;
    let m =
      sp === 'pine' && snags.length && h > 5 && R() < P.dead / P.mix.pine
        ? R.pick(snags)
        : choose(
            sp,
            h,
            (broad ? h * 0.36 : h * 0.27) * slim,
            wf ? crowd : crowd * 0.7,
            expo,
            wf ? 0.8 : 0.5,
            undefined,
            wf ? 0.2 : 0.35,
          );
    let s = clamp(h / m.H, 0.7, 1.35);
    let r = cr(m) * s;
    if (
      !free(
        x,
        z,
        r,
        wf
          ? P.spacing * mix(1.6, 1.0, grp) * (P.wspace ?? 1)
          : P.spacing * mix(1.25, 0.9, sat(dens)) * (1 + (1 - sky.keep) * 1.1),
      )
    )
      continue;
    if (bd < Math.max(2.5, r + 1) || pdist(x, z) < Math.max(1.5, r * 0.8)) continue;
    if (nearCam(x, z, r)) continue;
    const y = H(x, z);
    const room = ceiling(x, z, r) - y,
      lid = sky.ceil - y;
    if (lid < room && m.H * s > lid * 0.6) {
      if (lid < 2.6 || (m.dead && m.H * s > lid)) continue;
      h = Math.min(Math.max(h, lid * 0.95), lid * (R() < 0.5 ? R.r(0.92, 1.02) : R.r(0.72, 0.92)));
      if (!m.dead) m = choose(sp, h, broad ? h * 0.38 : h * 0.28, crowd * 0.7, expo, 0.5);
      s = clamp(h / m.H, 0.6, 1.35);
      r = cr(m) * s;
      if (m.H * s > lid * 1.08 + 0.3) continue;
    } else if (m.H * s > room) {
      if (room < 3.5 || m.dead) continue;
      h = room * R.r(0.75, 0.97);
      m = choose(sp, h, 0, crowd, expo);
      s = Math.min(clamp(h / m.H, 0.6, 1.35), room / m.H);
      r = cr(m) * s;
      if (s < 0.55) continue;
    }
    const shaped = (m.v.exposure ?? 0) > 0.55;
    const turn = shaped ? windTurn : R.i(0, 3);
    const jit = shaped ? clamp(windJit * 0.6 + R.g() * 0.15, -0.45, 0.45) : R.r(-0.35, 0.35);
    const ln = 0.02 + 0.04 * expo;
    add(m, x, z, s, {
      turn,
      jit,
      w: (broad ? R.r(1.0, 1.3) : R.r(0.95, 1.2)) * (wf ? 0.92 : 1),
      lean: [wx * ln * expo + R.g() * 0.015, wz * ln * expo + R.g() * 0.015],
      expo: mix(1.1, 0.6, crowd) * mix(0.8, 1.2, expo),
      tint: sat(0.5 + R.g() * 0.28 + (fbm(x / 40, z / 40, 61, 2) - 0.5) * 0.6),
      hue: sat(0.5 + R.g() * 0.28 + (dry - 0.5) * 0.4),
    });
  }
  for (const t of trees) {
    let o = 0;
    const i0 = Math.floor(t.cx / OC),
      j0 = Math.floor(t.cz / OC);
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (let i = i0 - 1; i <= i0 + 1; i++)
        for (const q of occ.get(okey(i, j)) || []) {
          if (q === t) continue;
          const d = Math.hypot(q.cx - t.cx, q.cz - t.cz);
          if (d > 10) continue;
          o += (1 - d / 10) * sat((q.y + q.h - t.y - t.h * 0.5) / 6) * 0.12;
        }
    t.open = clamp(1 - o, 0.6, 1);
  }
  let nMain = trees.length;
  if (P.far && L.farGrid && opt.far !== false) {
    const F = L.farGrid,
      list = models.filter((m) => !m.dead && !m.v.open && m.H > 6 && (m.species === 'pine' || m.species === 'spruce'));
    const pool = list.length ? list : models.filter((m) => !m.dead);
    const cells = [];
    for (let j = 0; j < F.n; j++)
      for (let i = 0; i < F.n; i++) {
        const k = j * F.n + i,
          x = F.minX + i * F.cell,
          z = F.minZ + j * F.cell;
        if (F.height[k] < 1 || F.forest[k] < 0.2) continue;
        if (x > B.minX - 20 && x < B.maxX + 20 && z > B.minZ - 20 && z < B.maxZ + 20) continue;
        const d = Math.hypot(x, z);
        if (d > (opt.farDist || 2600)) continue;
        cells.push([d, x, z, F.forest[k]]);
      }
    cells.sort((a, b) => a[0] - b[0]);
    for (const [d, x, z, f] of cells) {
      if (trees.length - nMain >= P.farMax) break;
      const cnt = Math.round(f * mix(5, 1.5, ss(800, 2500, d)) + R() * 0.8 - 0.4);
      for (let q = 0; q < cnt; q++) {
        const px = x + R.r(-0.5, 0.5) * F.cell,
          pz = z + R.r(-0.5, 0.5) * F.cell,
          y = H(px, pz);
        if (y < 1) continue;
        const m = R.pick(pool),
          s = clamp(R.r(9, 15) / m.H, 0.8, 1.6);
        trees.push({
          x: px,
          y: y - 0.5,
          z: pz,
          s,
          m: m.index,
          turn: R.i(0, 3),
          jit: 0,
          w: mix(1.2, 2.2, ss(800, 2500, d)),
          tint: R(),
          hue: R(),
          seed: R(),
          open: 0.85,
          expo: 0,
          r: cr(m) * s,
          h: m.H * s,
          sp: m.species,
          far: 1,
        });
      }
    }
  }
  {
    const n = trees.length;
    C.late?.();
    nMain += trees.length - n;
  }
  const stats = {
    total: trees.length,
    heroes: nHero,
    spires: nSpire,
    ...C.stats,
    island: nMain,
    far: trees.length - nMain,
    by: {},
  };
  for (const t of trees) if (!t.far) stats.by[t.sp] = (stats.by[t.sp] || 0) + 1;
  return { trees, stats };
}
