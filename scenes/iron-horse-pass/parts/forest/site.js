/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ //
import { clamp, sat, mix, ss, ih, vn, fbm, rng, Field, blur, skirt } from './snoise.js';
import { buildVista, planVista } from './vista.js';
import { framingGroups } from './framing.js';
import { makeBands, dragDownhill, shares } from './bands.js';

//
export async function sampleShots(L) {
  let m = null;
  try {
    m = await import('../../shots.js');
  } catch {
    m = null;
  }
  const out = [];
  out.api = m || {};
  if (!m?.shotCamera) return out;
  const dur = L.DURATION || 35;
  let cuts = [];
  if (Array.isArray(m.SHOTS) && m.SHOTS.every((s) => Number.isFinite(s.t0) && Number.isFinite(s.t1)))
    cuts = m.SHOTS.map((s) => [s.t0, s.t1]);
  else {
    const c = [0, ...(m.CUTS || []), dur];
    cuts = c.slice(1).map((t, i) => [c[i], t]);
  }
  cuts.forEach(([t0, t1], i) => {
    const n = Math.max(3, Math.ceil((t1 - t0) / 0.5)),
      keys = [];
    for (let k = 0; k <= n; k++) {
      const t = t0 + 0.02 + ((t1 - t0 - 0.04) * k) / n;
      try {
        const c = m.shotCamera(t, null);
        if (c?.position && c.target)
          keys.push({ t, p: Array.from(c.position), q: Array.from(c.target), fov: c.fovY || 35 });
      } catch {}
    }
    if (keys.length) out.push({ i, t0, t1, keys });
  });
  return out;
}

//
export function makeLine(rows) {
  //
  const n = rows.length,
    A = new Float64Array(n * 4);
  rows.forEach((r, i) => A.set(r, i * 4));
  const seg = (i, x, z, o) => {
    const a = i * 4,
      b = a + 4,
      dx = A[b + 1] - A[a + 1],
      dz = A[b + 3] - A[a + 3],
      L2 = dx * dx + dz * dz || 1,
      rx = x - A[a + 1],
      rz = z - A[a + 3];
    let u = (rx * dx + rz * dz) / L2;
    if (u < 0) u = 0;
    else if (u > 1) u = 1;
    const ex = rx - dx * u,
      ez = rz - dz * u,
      e = ex * ex + ez * ez;
    if (e < o.e) {
      o.e = e;
      o.i = i;
      o.u = u;
      o.side = -dz * ex + dx * ez >= 0 ? 1 : -1;
    }
  };
  //
  const G = 160,
    H = 2400,
    C = (2 * H) / G,
    near = new Int32Array(G * G),
    o = { e: 0, i: 0, u: 0, side: 1 },
    stride = Math.max(1, (n / 120) | 0);
  const full = (x, z) => {
    o.e = 1e18;
    for (let i = 0; i < n - 1; i += stride) seg(i, x, z, o);
    seg(n - 2, x, z, o);
    const c = o.i;
    for (let i = Math.max(0, c - stride); i <= Math.min(n - 2, c + stride); i++) seg(i, x, z, o);
    return o.i;
  };
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) near[j * G + i] = full(-H + (i + 0.5) * C, -H + (j + 0.5) * C);
  const span = Math.ceil((C * 1.5) / Math.max(1, (A[(n - 1) * 4] - A[0]) / (n - 1))) + 1;
  const res = { s: 0, lat: 0, d: 0, y: 0, beyond: false };
  return (x, z) => {
    const gi = clamp(((x + H) / C) | 0, 0, G - 1),
      gj = clamp(((z + H) / C) | 0, 0, G - 1),
      c = near[gj * G + gi];
    o.e = 1e18;
    for (let i = Math.max(0, c - span); i <= Math.min(n - 2, c + span); i++) seg(i, x, z, o);
    const a = o.i * 4;
    res.d = Math.sqrt(o.e);
    res.s = A[a] + (A[a + 4] - A[a]) * o.u;
    res.y = A[a + 2] + (A[a + 6] - A[a + 2]) * o.u;
    res.lat = o.side * res.d;
    res.beyond = (o.i === 0 && o.u === 0) || (o.i === n - 2 && o.u === 1);
    return res;
  };
}

export function trackRows(L) {
  let s0 = L.TRACK_S_MIN ?? L.TRACK?.[0]?.[0] ?? -400,
    s1 = L.TRACK_S_MAX ?? L.TRACK?.at(-1)?.[0] ?? 400;
  return { s0, s1 };
}

//
function waterDistance(F, H, W) {
  const n = F.n,
    D = new Float32Array(n * n).fill(1e6),
    Y = new Float32Array(n * n).fill(-1e4);
  for (let k = 0; k < n * n; k++)
    if (W[k] > H[k]) {
      D[k] = 0;
      Y[k] = W[k];
    }
  const c = F.c,
    c2 = c * 1.4142;
  const rel = (k, q, w) => {
    if (D[q] + w < D[k]) {
      D[k] = D[q] + w;
      Y[k] = Y[q];
    }
  };
  for (let p = 0; p < 2; p++) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (i > 0) rel(k, k - 1, c);
        if (j > 0) {
          rel(k, k - n, c);
          if (i > 0) rel(k, k - n - 1, c2);
          if (i < n - 1) rel(k, k - n + 1, c2);
        }
      }
    for (let j = n - 1; j >= 0; j--)
      for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i;
        if (i < n - 1) rel(k, k + 1, c);
        if (j < n - 1) {
          rel(k, k + n, c);
          if (i < n - 1) rel(k, k + n + 1, c2);
          if (i > 0) rel(k, k + n - 1, c2);
        }
      }
  }
  return { D, Y };
}

//
const isP = (p) => p && p.length >= 3 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);
function corridors(shots) {
  let c = shots.api?.sightCorridors;
  try {
    if (typeof c === 'function') c = c();
  } catch {
    c = null;
  }
  if (!Array.isArray(c)) return [];
  const seen = new Set(),
    q = (p) =>
      Array.from(p)
        .map((v) => Math.round(v / 4))
        .join();
  return c.filter((o) => {
    if (!o || !isP(o.a) || !isP(o.e)) return false;
    const k = q(o.a) + '|' + q(o.e);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
//
function riverPoints(L, def, all) {
  if (!def || !all) return [];
  const out = (Array.isArray(def.clear) ? def.clear : []).filter(isP).map((q) => L.trackAt(q[0], q[1], q[2]));
  if (Array.isArray(def.river) && def.river.length === 2 && Array.isArray(L.RIVER)) {
    const o = L.trackAt(0, 0, 0),
      v = L.trackAt(0, 10, 0);
    for (const r of L.RIVER) {
      if (!isP(r)) continue;
      const d = ((r[0] - o[0]) * (v[0] - o[0]) + (r[2] - o[2]) * (v[2] - o[2])) / 10;
      if (d >= def.river[0] && d <= def.river[1]) out.push([r[0], r[1] + 1, r[2]]);
    }
  }
  return out;
}
function buildCeiling(L, S, T, shots, line, range) {
  const F = new Field(448, 448, 1e5),
    SUNF = new Field(448, 448, 1e5),
    LOCO = new Field(448, 448, 1e5),
    C = F.c,
    n = F.n;
  let d = F.d,
    putG = null;
  const put = (x, z, y, r) => {
    const i0 = Math.max(0, Math.floor((x - r - F.x0) / C)),
      i1 = Math.min(n - 1, Math.floor((x + r - F.x0) / C)),
      j0 = Math.max(0, Math.floor((z - r - F.z0) / C)),
      j1 = Math.min(n - 1, Math.floor((z + r - F.z0) / C));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * n + i;
        if (y < d[k]) d[k] = y;
        if (putG && y < putG[k]) putG[k] = y;
      }
  };
  const ray = (a, b, r0, r1, stop = 1, lift = 0) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      len = Math.hypot(dx, dz),
      st = Math.max(1, Math.ceil((len * stop) / 1.6));
    for (let k = 0; k <= st; k++) {
      const u = (k / st) * stop;
      put(a[0] + dx * u, a[2] + dz * u, a[1] + dy * u - lift, r0 + (r1 - r0) * u);
    }
  };
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26;
  const trainLen = (L.CONSIST || []).reduce((a, c) => a + (c.length || 13), 0) || 114;
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const onBridge = (s) => s > tA && s < tB;
  const obsTgt = (s, up) => L.trackAt(s, 0, up);
  const inView = (c, p) => {
    let fx = c.q[0] - c.p[0],
      fy = c.q[1] - c.p[1],
      fz = c.q[2] - c.p[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    let rx = -fz,
      rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl;
    rz /= rl;
    const ux = -rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy;
    const vx = p[0] - c.p[0],
      vy = p[1] - c.p[1],
      vz = p[2] - c.p[2],
      w = vx * fx + vy * fy + vz * fz;
    if (w < 1) return null;
    const tv = Math.tan((c.fov * Math.PI) / 360);
    return { x: (vx * rx + vz * rz) / w / (tv * 1.78), y: (vx * ux + vy * uy + vz * uz) / w / tv, w };
  };
  for (const sh of shots) {
    const step = Math.max(1, Math.floor(sh.keys.length / 8));
    const k0 = sh.keys[0],
      kz = sh.keys.at(-1),
      fixed = Math.hypot(k0.p[0] - kz.p[0], k0.p[2] - kz.p[2]) < 2;
    putG = LOCO.d;
    (fixed ? [k0] : sh.keys.filter((_, i) => i % step === 0 || i === sh.keys.length - 1)).forEach((c) => {
      //
      put(c.p[0], c.p[2], c.p[1] - 3, 5);
    });
    const sA = front(sh.t0),
      sB = front(sh.t1);
    sh.keys.forEach((c, i) => {
      if (i % step && i !== sh.keys.length - 1) return;
      putG = null;
      //
      for (const off of [-0.6, 0, 0.6]) {
        const fx = c.q[0] - c.p[0],
          fz = c.q[2] - c.p[2],
          l = Math.hypot(fx, fz) || 1,
          a = (off * c.fov) / 60,
          ca = Math.cos(a),
          sa = Math.sin(a),
          ux = (fx * ca - fz * sa) / l,
          uz = (fx * sa + fz * ca) / l;
        ray(c.p, [c.p[0] + ux * 12, c.p[1] - 0.5, c.p[2] + uz * 12], 3, 4, 1, 1.5);
      }
      const f = front(c.t);
      const ge = inView(c, obsTgt(f - 7, 2.3));
      const alongClose =
        sh.i === 3 ||
        (ge &&
          c.q &&
          Math.hypot(c.p[0] - obsTgt(f, 0)[0], c.p[2] - obsTgt(f, 0)[2]) > 30 &&
          Math.abs(line(c.p[0], c.p[2]).lat) < 12);
      putG = LOCO.d;
      if (ge && Math.abs(ge.x) < 1.3 && !alongClose) ray(c.p, obsTgt(f - 7, 2.3), 6, 7, 1, 5.5);
      putG = null;
      if (alongClose) return;
      const lo = Math.max(f - trainLen, sA - 50);
      for (let s = f + 3; s > lo; s -= 5) {
        const g = inView(c, obsTgt(s, 2));
        if (!g || Math.abs(g.x) > 1.08 || Math.abs(g.y) > 1.15) continue;
        const back = f - s;
        putG = back < 24 ? LOCO.d : null; //
        if (back > 40 && Math.abs(g.x) > 0.6) continue;
        const up = onBridge(s) ? -2 : 0.4;
        ray(c.p, obsTgt(s, up), 3.5, back < 26 ? 5.5 : 3.5, 1, 0.8);
      }
    });
    putG = LOCO.d;
    //
    const extra = riverPoints(L, shots.api?.SHOTS?.[sh.i], !corridors(shots).length);
    if (extra.length)
      sh.keys.forEach((c, i) => {
        if (i % Math.max(step, fixed ? 99 : 4) && i !== sh.keys.length - 1) return;
        for (const q of extra) ray(c.p, q, 5, 5, 1, 6);
      });
    //
    sh.keys.forEach((c, i) => {
      if (i % (fixed ? 4 : Math.max(step, 3))) return;
      if (sB < tA - 20 || sh.i === 3) return;
      for (let s = tA; s <= tB; s += 4) {
        const g = inView(c, obsTgt(s, 0));
        if (!g || Math.abs(g.x) > 0.95) continue;
        const p0 = L.trackPos(s),
          drop = Math.max(0, p0[1] - T.heightAt(p0[0], p0[2]));
        ray(c.p, obsTgt(s, -Math.min(16, drop * 0.55)), 3.5, 5, 0.97, 1);
      }
    });
  }
  //
  putG = LOCO.d;
  for (const { a, e } of corridors(shots)) ray(a, e, 6, 6, 1, 7); //
  putG = null;
  //
  const ctr = (g) =>
    g.center ||
    (g.min ? g.min.map((v, i) => (v + g.max[i]) / 2) : g.track ? g.track[g.track.length >> 1].slice(1) : null);
  const rad = (g) => g.radius ?? (g.min ? Math.min(...g.min.map((v, i) => (g.max[i] - v) / 2)) : 6);
  for (const a of L.VIEW_AREAS || [])
    for (const g of a.regions || [a.region]) {
      const c = g && ctr(g);
      if (!c) continue;
      const r = rad(g);
      if (g.min) {
        for (let x = g.min[0] - 3; x <= g.max[0] + 3; x += 1.5)
          for (let z = g.min[2] - 3; z <= g.max[2] + 3; z += 1.5) put(x, z, g.min[1] - 1, 0.5);
      } else put(c[0], c[2], c[1] - r - 1, r + 3.5);
      const sc = a.subject && ctr(a.subject);
      if (sc) {
        const rr = Math.min(r, 6) + 4;
        ray(c, sc, rr, rr, 0.95, rr * 0.7);
        ray(c, [sc[0], sc[1] - rr * 0.3, sc[2]], rr, Math.min(rad(a.subject) * 0.6, 18), 0.9, 1);
      }
    }
  putG = null;
  //
  d = SUNF.d;
  const sun = L.SUN_DIR,
    hl = Math.hypot(sun[0], sun[2]);
  if (hl > 1e-3) {
    const s0 = front(0) - 20,
      s1 = front(L.DURATION || 35);
    for (let s = s0; s <= s1; s += 3) {
      const p = L.trackAt(s, 0, onBridge(s) ? -1 : 1.5),
        q = [p[0] + (sun[0] / hl) * 200, p[1] + (sun[1] / hl) * 200, p[2] + (sun[2] / hl) * 200];
      ray(p, q, 2.5, 4, 1, 0.8);
    }
  }
  for (const t of L.LIGHT_TARGETS || [])
    if (t.lit && t.p && hl > 1e-3)
      ray(
        t.p,
        [t.p[0] + (sun[0] / hl) * 160, t.p[1] + (sun[1] / hl) * 160, t.p[2] + (sun[2] / hl) * 160],
        4,
        5,
        1,
        2.5,
      );
  d = F.d;
  for (let k = 0; k < d.length; k++) if (SUNF.d[k] < d[k]) d[k] = SUNF.d[k];
  const hard = Float32Array.from(d);
  const SH = LOCO;
  skirt(F, 1.3);
  const H = new Field(n, 448);
  H.d = hard;
  return { soft: F, hard: H, sight: SH };
}

/*bk:export%20function%20survey*/ function __bk_survey /*kb*/(ctx, S, shots) {
  const L = ctx.layout,
    T = ctx.terrain;
  const grids = T.grids || [];
  const { s0, s1 } = trackRows(L);
  let a0 = s0,
    a1 = s1;
  for (const p of S.PORTALS || []) {
    if (!Number.isFinite(p.s) || p.kind === 'open' || p.kind === 'snowshed') continue;
    const dir = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
    if (dir > 0) a1 = Math.min(a1, p.s);
    else a0 = Math.max(a0, p.s);
  }
  const rows = [];
  for (let s = a0; s < a1 + 5; s += 5) {
    const q = Math.min(s, a1);
    rows.push([q, ...L.trackPos(q)]);
  }
  const line = makeLine(rows);
  let side = null;
  if (Array.isArray(L.SIDING) && L.SIDING.length > 2 && L.SIDING[0].length >= 4) side = makeLine(L.SIDING);
  const HALF = 1536,
    N = 384,
    G = new Field(N, HALF),
    c = G.c;
  const H = new Float32Array(N * N),
    W = new Float32Array(N * N).fill(-1e9);
  const wat = (x, z) => {
    const w = T.waterAt?.(x, z);
    return w ? (typeof w === 'number' ? w : w.y) : -1e9;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = -HALF + (i + 0.5) * c,
        z = -HALF + (j + 0.5) * c;
      H[k] = T.heightAt(x, z);
      W[k] = wat(x, z);
    }
  //
  for (const r of L.RIVER || [])
    if (Array.isArray(r) && G.inside(r[0], r[2])) {
      const k = G.idx(r[0], r[2]);
      if (W[k] < H[k]) W[k] = H[k] + 0.1;
    }
  const Hb = blur(H, N, 6),
    Hm = blur(H, N, 2),
    Hw = blur(H, N, 22);
  const { D: WD, Y: WY } = waterDistance(G, H, W);
  const WD1 = new Float32Array(N * N),
    soilF = new Float32Array(N * N),
    rockF = new Float32Array(N * N),
    wetF = new Float32Array(N * N),
    gulF = new Float32Array(N * N);
  //
  const order = new Uint32Array(N * N).map((_, i) => i).sort((a, b) => H[b] - H[a]),
    acc = new Float32Array(N * N).fill(1);
  const NB = [-1, 1, -N, N, -N - 1, -N + 1, N - 1, N + 1];
  for (const k of order) {
    const i = k % N,
      j = (k / N) | 0;
    if (!i || !j || i === N - 1 || j === N - 1) continue;
    let b = -1,
      bs = 0;
    for (let q = 0; q < 8; q++) {
      const s = (Hm[k] - Hm[k + NB[q]]) * (q < 4 ? 1 : 0.7);
      if (s > bs) {
        bs = s;
        b = k + NB[q];
      }
    }
    if (b >= 0) acc[b] += acc[k];
  }
  const flow = blur(
    acc.map((v) => sat((Math.log(v) - 1.5) / 4)),
    N,
    1,
  );
  const TL = S.GEOLOGY?.treeline ?? 520;
  const north = L.BLOCKOUT?.north || [0, 0, -1];
  let sx = -north[0],
    sz = -(north[2] ?? north[1]);
  {
    const l = Math.hypot(sx, sz) || 1;
    sx /= l;
    sz /= l;
  }
  const wind = L.WIND || [0.6, 0, 1.4],
    wl = Math.hypot(wind[0], wind[2]) || 1,
    wx = wind[0] / wl,
    wz = wind[2] / wl;
  const ceil = buildCeiling(L, S, T, shots, line);
  //
  const blds = (L.BUILDINGS || [])
    .filter((b) => b.base)
    .map((b) => [b.base[0], b.base[2], Math.hypot(...(b.size_xz || [6, 6])) / 2 + 12]);
  const pools = (S.FALLS || []).filter((f) => f?.foot).map((f) => [f.foot[0], f.foot[2], (f.poolRadius || 7) + 3]);
  const occupied = (x, z) => {
    for (const b of pools) if (Math.hypot(x - b[0], z - b[1]) < b[2]) return true;
    for (const b of blds) if (Math.hypot(x - b[0], z - b[1]) < b[2]) return true;
    if (side && side(x, z).d < 9) return true;
    return (ctx.works?.footprintAt?.(x, z) || 0) > 0.2;
  };
  const sightRoom = (x, y, z) => (ceil.sight.inside(x, z) ? ceil.sight.d[ceil.sight.idx(x, z)] - y : 1e5);
  //
  const plan = planVista(ctx, shots, S);
  const framing = framingGroups(ctx, { line, sightRoom, occupied, vista: plan }, shots);
  const vista = buildVista(ctx, shots, G, H, plan);
  vista.framing = framing;
  const fields = [
    'gx',
    'gz',
    'expo',
    'asp',
    'moist',
    'tl',
    'ground',
    'hq',
    'sod',
    'wL',
    'wF',
    'wS',
    'wP',
    'td',
    'cohort',
    'edge',
    'clear',
    'burn',
    'ava',
    'clump',
    'hue',
    'gap',
    'dk',
  ].reduce((o, k) => ((o[k] = new Float32Array(N * N)), o), {});
  const FS = S.FIRE_STRIP || { uphill: 14, downhill: 24 };
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26,
    bmid = (tA + tB) / 2,
    bhalf = (tB - tA) / 2;
  const front0 = L.trainFrontS ? L.trainFrontS(0) : -130;
  //
  //
  const R = rng(1920);
  const fires = [
    { s: front0 - 210, side: -1, len: 140, wid: 30, ago: 70, sev: 0.7 },
    { s: tB + 150, side: -1, len: 110, wid: 26, ago: 40, sev: 0.8 },
    { s: front0 + 30, side: 1, len: 90, wid: 45, ago: 22, sev: 0.95 },
  ];
  const throws_ = [
    { s: bmid - 75, lat: -150, r: 26, ago: 6 },
    { s: tB + 40, lat: -70, r: 16, ago: 3 },
    { s: front0 - 150, lat: -160, r: 14, ago: 9 },
  ];
  const events = {
    fires: fires.map((f) => {
      const p = L.trackAt(f.s, 0, 0),
        q = L.trackAt(f.s, f.side * 10, 0);
      return { ...f, x: p[0], z: p[2], dx: (q[0] - p[0]) / 10, dz: (q[2] - p[2]) / 10 };
    }),
    throws: throws_.map((t) => {
      const p = L.trackAt(t.s, t.lat, 0);
      return { ...t, x: p[0], z: p[2] };
    }),
  };
  const since = new Float32Array(N * N).fill(400),
    sev = new Float32Array(N * N),
    kind = new Uint8Array(N * N); //
  const doms = [
    [tB + 90, -60, 16],
    [bmid + 60, -380, 40],
  ].map(([s, l, r]) => {
    const p = L.trackAt(s, l, 0);
    return [p[0], p[2], r];
  });
  const forF = new Float32Array(N * N).fill(1),
    lushF = new Float32Array(N * N).fill(0.5),
    hasFor = !!T.forestAt;
  //
  const cover = (x, z) => (T.coverAt ? T.coverAt(x, z) : { rock: 0, soil: 0.5, grass: 0.5, wet: 0 });
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = -HALF + (i + 0.5) * c,
        z = -HALF + (j + 0.5) * c;
      if ((Math.abs(x) > 520 || Math.abs(z) > 520) && (i | j) & 1) {
        const q = (j - (j & 1)) * N + i - (i & 1);
        rockF[k] = rockF[q];
        soilF[k] = soilF[q];
        wetF[k] = wetF[q];
        gulF[k] = gulF[q];
        forF[k] = forF[q];
        lushF[k] = lushF[q];
        continue;
      }
      const cv = cover(x, z) || {};
      rockF[k] = T.rockAt?.(x, z) ?? cv.rock ?? 0;
      soilF[k] = (cv.soil || 0) + (cv.grass || 0);
      wetF[k] = cv.wet || 0;
      gulF[k] = T.gullyAt?.(x, z) || 0;
      if (hasFor) {
        rockF[k] = Math.max(rockF[k], (cv.scree || 0) * 0.9, cv.snow || 0);
        forF[k] = sat(T.forestAt(x, z) / (Math.max(Math.abs(x), Math.abs(z)) < 200 ? 0.6 : 1));
        lushF[k] = cv.lush ?? 0.5;
      }
    }
  //
  let gulN = gulF;
  if (T.gullyAt) {
    gulN = new Float32Array(N * N);
    const nz = [];
    for (let j = 1; j < N - 1; j++)
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i,
          x = -HALF + (i + 0.5) * c,
          z = -HALF + (j + 0.5) * c;
        let m = gulF[k];
        if (Math.abs(x) < 700 && Math.abs(z) < 700)
          for (const [a, b] of [
            [-3, -2],
            [3, 2],
            [2, -3],
            [-2, 3],
          ])
            m = Math.max(m, T.gullyAt(x + a, z + b) || 0);
        gulN[k] = m;
        if (m > 0.02 && !(k & 3)) nz.push(m);
      }
    nz.sort((a, b) => a - b);
    const ref = Math.max(0.1, nz[(nz.length * 0.9) | 0] || 1);
    for (let k = 0; k < N * N; k++) gulN[k] = sat(gulN[k] / ref);
    gulF.set(blur(gulN, N, 1));
    for (let k = 0; k < N * N; k++) gulF[k] = sat(Math.max(gulN[k] * 0.8, gulF[k] * 1.6));
  }
  //
  const draw = new Float32Array(N * N),
    SS = Array.isArray(S.SIDE_STREAM) ? S.SIDE_STREAM : [];
  for (let q = 1; q < SS.length; q++) {
    const a = SS[q - 1],
      b = SS[q];
    if (!a || !b) continue;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / c);
    for (let s = 0; s <= n; s++) {
      const u = s / n,
        x = mix(a[0], b[0], u),
        z = mix(a[2], b[2], u);
      if (!G.inside(x, z)) continue;
      const k = G.idx(x, z);
      for (let j = -3; j <= 3; j++)
        for (let i = -3; i <= 3; i++) {
          const m = k + j * N + i;
          if (m >= 0 && m < N * N) draw[m] = Math.max(draw[m], 1 - Math.hypot(i, j) / 3.5);
        }
    }
  }
  const merit = new Float32Array(N * N),
    bandAt = makeBands(S.GEOLOGY?.beddingUp),
    Hg = blur(H, N, 40);
  //
  const rockNear = blur(
    rockF.map((v, k) => sat(v * 1.5)),
    N,
    4,
  );
  const talusAt = (k, i, j, slope) => {
    if (rockNear[k] < 0.08 || i < 8 || j < 8 || i > N - 9 || j > N - 9) return 0;
    const gx = Hb[k + 2] - Hb[k - 2],
      gz = Hb[k + 2 * N] - Hb[k - 2 * N],
      l = Math.hypot(gx, gz) || 1;
    const u = k + Math.round((gx / l) * 5) + N * Math.round((gz / l) * 5);
    return (
      ss(0.15, 0.45, rockNear[u] + 0.2 * vn(i / 5, j / 5, 357)) *
      ss(5, 25, H[u] - H[k]) *
      ss(0.2, 0.35, Math.max(slope, l / (4 * c)))
    );
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = -HALF + (i + 0.5) * c,
        z = -HALF + (j + 0.5) * c,
        h = H[k];
      const il = Math.max(0, i - 1),
        ir = Math.min(N - 1, i + 1),
        jl = Math.max(0, j - 1),
        jr = Math.min(N - 1, j + 1);
      const gx = (H[j * N + ir] - H[j * N + il]) / ((ir - il) * c),
        gz = (H[jr * N + i] - H[jl * N + i]) / ((jr - jl) * c);
      const slope = Math.hypot(gx, gz),
        expo = clamp((h - Hb[k]) / 12 + (h - Hw[k]) / 80, -1, 1);
      const asp = slope > 0.04 ? clamp(-(gx * sx + gz * sz) / Math.max(0.3, slope), -1, 1) : 0;
      const pr = line(x, z),
        td = pr.d,
        ts = pr.s,
        lat = pr.lat;
      const wd = WD[k],
        above = h - WY[k];
      const nearW = ss(70, 5, wd) * ss(25, 2, above);
      const moist = sat(
        0.45 -
          0.2 * asp -
          0.2 * expo +
          0.45 * (flow[k] - 0.15) +
          0.4 * wetF[k] +
          0.3 * nearW +
          0.25 * gulF[k] +
          0.4 * draw[k] +
          0.25 * (lushF[k] - 0.45) +
          0.12 * fbm(x / 90, z / 90, 2, 5),
      );
      const tl = h - 55 * asp + 40 * expo + 40 * fbm(x / 160, z / 160, 3, 9) - TL;
      const fray = 0.5 * vn(x / 20, z / 20, 71) + 0.5 * vn(x / 9, z / 9, 72);
      let ground = ss(0.75, 0.35, rockF[k] + 0.12 * fray) * ss(1.2, 0.85, slope + 0.1 * fray);
      const ledge = ss(1.25, 0.95, slope) * ss(0.1, 0.5, fbm(x / 60, z / 60, 3, 74) - 0.3 * expo) * ss(300, 100, h);
      ground = Math.max(ground, ledge * 0.55 * ss(0.95, 0.6, rockF[k]));
      const radial = Math.hypot(x, z),
        out = hasFor ? ss(350, 1000, radial) : 0,
        outS = hasFor ? ss(250, 650, radial) : 0;
      // from mid distance outward the land's own forest mask decides, so trees and painted canopy agree
      if (hasFor)
        ground = mix(
          ground * mix(0.8, 1, ss(0.1, 0.6, forF[k])) * (forF[k] < 0.02 && radial > 400 ? 0.5 : 1),
          ss(0.1, 0.55, forF[k] + 0.15 * fray) * ss(1.3, 1.0, slope),
          out,
        );
      const crest = plan.shoulders.length ? plan.shoulderAt(x, z) : 0;
      if (crest > 0) ground = Math.max(ground, crest * ss(1.5, 1.1, slope));
      let hq =
        mix(0.18, 0.95, ss(70, -220, tl)) *
        mix(1, 0.8, ss(0.5, 1.0, slope)) *
        (0.88 + 0.22 * fbm(x / 60, z / 60, 2, 34)) *
        mix(0.88, 1.08, moist);
      hq *= 1 - 0.25 * ledge * ss(0.3, 0.8, rockF[k]);
      hq = mix(hq * (0.75 + 0.35 * ss(-0.5, 0.5, fbm(x / 22, z / 22, 2, 35))), 0.55 + 0.3 * forF[k], out);
      if (crest > 0) hq = Math.max(hq, 0.9 * crest);
      fields.dk[k] = vista.dark(x, z);
      //
      const keep = ss(120, 30, td) * 0.12;
      //
      const gn = fbm(x / 45, z / 45, 3, 33);
      const sod =
        Math.max(
          ss(
            0.52,
            0.72,
            -0.8 * expo + 0.6 * (flow[k] + gulF[k] * 0.6) + 0.5 * nearW + 0.6 * gn - 1.5 * slope - keep * 2,
          ),
          ss(0.68, 0.9, expo + 0.6 * gn + 0.3 * slope - keep) * 0.85,
          draw[k] * 0.5,
        ) *
        (1 - 0.85 * outS);
      //
      const grove = fbm(x / 230, z / 230, 3, 21),
        pocket = fbm(x / 55, z / 55, 3, 75),
        rel = h;
      //
      let dom = 0;
      for (const g of doms) {
        const dd = Math.hypot(x - g[0], z - g[1]) / g[2];
        if (dd < 1.6) dom = Math.max(dom, ss(1.4, 0.7, dd + 0.8 * pocket));
      }
      //
      const radial1 = ss(300, 700, Math.hypot(x, z));
      const high =
        clamp((h - Hg[k]) / (25 + 60 * radial1), -1, 1) * 0.8 +
        0.5 * (ss(40, 300, h + 0.5 * (TL - 560)) - 0.4) * radial1;
      merit[k] =
        bandAt(
          x,
          z,
          h,
          high,
          expo,
          asp,
          mix(gulF[k] + 0.6 * flow[k] + 0.8 * nearW, 0.6 * gulF[k] + 0.4 * flow[k], radial1),
        ) -
        0.6 * dom -
        0.5 * (moist - 0.5);
      //
      fields.clump[k] = fbm(x / 28, z / 28, 3, 77) + 0.5 * vn(x / 10, z / 10, 78);
      //
      {
        const qx = (x + 30 * fbm(x / 50, z / 50, 2, 83)) / 90,
          qz = (z + 30 * fbm(x / 50, z / 50, 2, 84)) / 90,
          ci = Math.floor(qx),
          cj = Math.floor(qz);
        let b1 = 9,
          b2 = 9,
          id = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = ci + di,
              jj = cj + dj,
              ex = ii + ih(ii, jj, 85) - qx,
              ez = jj + ih(ii, jj, 86) - qz,
              dd = Math.sqrt(ex * ex + ez * ez);
            if (dd < b1) {
              b2 = b1;
              b1 = dd;
              id = ih(ii, jj, 87);
            } else if (dd < b2) b2 = dd;
          }
        fields.cohort[k] = id;
        fields.edge[k] = b2 - b1;
        const e = id / 0.6;
        if (e < 1 && b2 - b1 > 0.1) {
          const ago = [180, 140, 110, 80, 55][Math.min(4, (e * 5) | 0)];
          since[k] = ago;
          sev[k] = 0.6;
          kind[k] = 1;
        }
      }
      //
      fields.gap[k] = fbm(x / 16, z / 16, 2, 61) * 0.8 + fbm(x / 45, z / 45, 2, 62) * 0.6;
      fields.hue[k] =
        vn(x / 35, z / 35, 91) * 0.5 +
        vn(x / 130, z / 130, 92) * 0.8 +
        (ih((fields.cohort[k] * 1e5) | 0, 3) - 0.5) * 0.8;
      const rag = fbm(x / 30, z / 30, 3, 8);
      for (const f of events.fires) {
        const ex = x - f.x,
          ez = z - f.z,
          al = ex * f.dx + ez * f.dz,
          cr = -ex * f.dz + ez * f.dx;
        if (al < -30 || al > f.len * 1.4 || Math.abs(cr) > f.wid * 2.2) continue;
        const u = al / f.len,
          w = f.wid * (0.55 + 0.9 * Math.sin(Math.PI * clamp(u * 0.9 + 0.05, 0, 1)));
        const m = ss(1.05, 0.8, Math.abs(cr + 18 * rag) / w) * ss(1.1, 0.85, u + 0.3 * rag) * ss(-10, 5, al);
        if (m > 0.3) {
          since[k] = f.ago;
          sev[k] = f.sev;
          kind[k] = 2;
          fields.burn[k] = m * (f.ago < 20 ? 0.6 : 0.3);
        }
      }
      for (const t of events.throws) {
        const dd = Math.hypot(x - t.x, (z - t.z) * 1.3) / t.r + 0.5 * rag;
        if (dd < 1) {
          since[k] = t.ago;
          sev[k] = 0.9;
          kind[k] = 3;
        }
      }
      //
      const wob = fbm(ts / 55, lat > 0 ? 3 : 9, 3, 4);
      const base = lat < 0 ? FS.uphill : FS.downhill,
        tongue = vn(ts / 17, lat > 0 ? 13 : 29, 14);
      const width = base * (1 + 0.6 * Math.max(-0.3, wob + 0.05)) + 5 * rag + 4 * tongue;
      let clear = ss(width + 3, width - 2, td + (pr.beyond ? 10 : 0));
      const along = Math.abs(ts - bmid) - bhalf;
      const yard = ss(45, 25, along + 16 * rag) * ss(lat > 0 ? 55 : 26, lat > 0 ? 40 : 16, td + 12 * rag);
      clear = Math.max(clear, yard);
      let burn = ss(width + 8, width - 4, td + 6 * rag) * ss(-0.25, 0.35, fbm(x / 20, z / 20, 3, 12) + 0.1);
      if (ceil.soft.inside(x, z)) {
        const room = ceil.soft.at(x, z) - h;
        const cc = ss(14, 5, room + 5 * rag);
        if (cc > clear && radial < 450) {
          burn = Math.max(burn, cc * 0.8 * ss(140, 40, td) * ss(0.0, 0.4, fbm(x / 22, z / 22, 3, 15)));
          clear = cc;
        }
      }
      fields.gx[k] = gx;
      fields.gz[k] = gz;
      fields.expo[k] = expo;
      fields.asp[k] = asp;
      fields.moist[k] = moist;
      fields.tl[k] = mix(mix(tl, -120 - 150 * forF[k], out), -250, crest);
      fields.ground[k] = ground;
      fields.hq[k] = hq;
      fields.sod[k] = Math.max(sod, talusAt(k, i, j, slope) * (radial > 120 ? 0.95 : 0)) * (1 - clear) * (1 - crest);
      fields.td[k] = td;
      fields.clear[k] = clear;
      fields.burn[k] = Math.max(fields.burn[k], burn * (pr.beyond ? 0 : 1));
      fields.ava[k] =
        td > 30 && wd > 15
          ? Math.max(
              ss(0.55, 1, gulF[k]) * ss(0.3, 0.55, slope) * 0.9 * (1 - outS),
              ss(0.75, 0.95, flow[k]) *
                ss(
                  0.25,
                  0.45,
                  Math.hypot(
                    Hb[Math.min(k + 3, N * N - 1)] - Hb[Math.max(k - 3, 0)],
                    Hb[Math.min(k + 3 * N, N * N - 1)] - Hb[Math.max(k - 3 * N, 0)],
                  ) /
                    (6 * c),
                ) *
                0.9 *
                outS,
              ss(0.55, 0.9, draw[k] + 0.2 * fray) * 0.8,
            )
          : 0;
    }
  {
    //
    const sh = shares(dragDownhill(merit, order, Hb, N, 0.6), fields.ground, N, c, HALF, 0.58, 0.36);
    for (let k = 0; k < N * N; k++) {
      const rel = H[k],
        radial = Math.hypot(G.cx(k), G.cz(k)),
        far = hasFor ? ss(150, 500, radial) : 0,
        moist = fields.moist[k];
      const cf = mix(mix(0.8, 0.15, sh[k]), mix(0.97, 0.15, sh[k]), far);
      const lowWet = ss(0.45, 0.7, moist);
      fields.wL[k] = 1 - cf;
      fields.wF[k] = cf * (0.75 - 0.45 * lowWet) * ss(450, 150, rel) + 0.01;
      fields.wS[k] = cf * (0.25 + 0.6 * lowWet + 0.4 * ss(50, 300, rel));
      fields.wP[k] = 0.2 * ss(0.1, 0.8, fields.expo[k]) * (1 - lowWet);
    }
  }
  //
  const cand = [];
  for (let k = 0; k < N * N; k += 1) {
    const sl = Math.hypot(fields.gx[k], fields.gz[k]);
    const far0 = hasFor && Math.hypot(G.cx(k), G.cz(k)) > 250;
    if (sl < (far0 ? 0.35 : 0.5) || sl > 1.3 || (fields.tl[k] < -330 && !far0)) continue;
    const sc =
      H[k] * 0.5 -
      120 * fields.expo[k] +
      200 * gulF[k] +
      150 * flow[k] +
      80 * ih(k, 1) -
      0.25 * Math.hypot(G.cx(k), G.cz(k));
    cand.push([sc, k]);
  }
  cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const g = (F, x, z) => {
    G.d = F;
    return G.at(x, z);
  };
  const chutes = [],
    tries = new Set();
  let used = 0;
  const stamp = (F, x, z, r, v) => {
    const rr = Math.ceil((r * 1.5) / c),
      k0 = G.idx(x, z),
      ci = k0 % N,
      cj = (k0 / N) | 0;
    for (let j = Math.max(0, cj - rr); j <= Math.min(N - 1, cj + rr); j++)
      for (let i = Math.max(0, ci - rr); i <= Math.min(N - 1, ci + rr); i++) {
        const k = j * N + i,
          dd = Math.hypot(G.cx(k) - x, G.cz(k) - z),
          w = v * ss(r * 1.5, r * 0.65, dd);
        if (w > F[k]) F[k] = w;
      }
  };
  for (const [, k] of cand) {
    if (chutes.length >= 60 || used > 900) break;
    const x0 = G.cx(k),
      z0 = G.cz(k),
      key = (((x0 + 2000) / 60) | 0) * 100 + (((z0 + 2000) / 60) | 0);
    if (tries.has(key)) continue;
    tries.add(key);
    used++;
    if (chutes.some((q) => Math.hypot(q[0][0] - x0, q[0][1] - z0) < 100)) continue;
    let x = x0,
      z = z0,
      vx = 0,
      vz = 0,
      en = 30;
    const wid = 9 + 12 * R(),
      pts = [];
    const h0 = H[k];
    for (let st = 0; st < 300; st++) {
      const gx = (g(Hb, x + 10, z) - g(Hb, x - 10, z)) / 20,
        gz = (g(Hb, x, z + 10) - g(Hb, x, z - 10)) / 20;
      vx = vx * 0.85 - gx * 0.3;
      vz = vz * 0.85 - gz * 0.3;
      const l = Math.hypot(vx, vz);
      if (l < 1e-4) break;
      vx /= l;
      vz /= l;
      x += vx * 5;
      z += vz * 5;
      en = Math.min(60, en + (Math.hypot(gx, gz) - 0.36) * 10);
      if (en < 0 || !G.inside(x, z)) break;
      const q = G.idx(x, z);
      if (fields.td[q] < 70 || WD[q] < 16) break;
      pts.push([x, z, wid * (0.6 + 0.6 * ss(0, 40, st) + 0.5 * ss(30, 0, en)) * (0.85 + 0.3 * vn(st / 6, k % 97))]);
    }
    if (pts.length < 25 || h0 - g(H, x, z) < 70) continue;
    chutes.push(pts);
    for (const p of pts) stamp(fields.ava, p[0], p[1], p[2], 1);
  }
  const wrap = (A) => {
    const f = new Field(N, HALF);
    f.d = A;
    return f;
  };
  const out = {
    L,
    S,
    T,
    line,
    side,
    G,
    N,
    HALF,
    c,
    H,
    W,
    WD,
    WY,
    since,
    sev,
    kind,
    events,
    chutes,
    ceil,
    vista,
    shots,
    range: [a0, a1],
    TL,
    wind: [wx, wz],
    rockF,
    ...fields,
  };
  out.F = {
    burn: wrap(fields.burn),
    ava: wrap(fields.ava),
    moist: wrap(fields.moist),
    clear: wrap(fields.clear),
    sod: wrap(fields.sod),
  };
  out.room = (x, y, z) => (ceil.soft.inside(x, z) ? ceil.soft.at(x, z) - y : 1e5);
  out.sightRoom = sightRoom;
  out.occupied = occupied;
  out.hardRoom = (x, y, z) => (ceil.hard.inside(x, z) ? ceil.hard.d[ceil.hard.idx(x, z)] - y : 1e5);
  /*bk:*/ __bk.locals({ s0, s1, ceil });
  /*kb*/ return out;
}
/*bk:*/
function __bk_survey_light(ctx, S, shots) {
  const __S = __bk.take();
  const L = ctx.layout;
  const T = ctx.terrain;
  let s0 = __S.v['s0'];
  let s1 = __S.v['s1'];
  let a0 = s0;
  let a1 = s1;
  for (const p of S.PORTALS || []) {
    if (!Number.isFinite(p.s) || p.kind === 'open' || p.kind === 'snowshed') continue;
    const dir = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
    if (dir > 0) a1 = Math.min(a1, p.s);
    else a0 = Math.max(a0, p.s);
  }
  const rows = [];
  for (let s = a0; s < a1 + 5; s += 5) {
    const q = Math.min(s, a1);
    rows.push([q, ...L.trackPos(q)]);
  }
  const line = makeLine(rows);
  const HALF = 1536;
  const N = 384;
  const G = new Field(N, HALF);
  let ceil = __S.v['ceil'];
  return {
    L: L,
    S: S,
    T: T,
    line: line,
    G: G,
    N: __S.m['N'],
    HALF: __S.m['HALF'],
    c: __S.m['c'],
    shots: shots,
    F: __S.m['F'],
    hardRoom: (x, y, z) => (ceil.hard.inside(x, z) ? ceil.hard.d[ceil.hard.idx(x, z)] - y : 1e5),
  };
}
export function survey(...a) {
  __bk.cls(Field);
  return __bk.call('survey', __bk_survey, a, __bk_survey_light);
}
/*kb*/
