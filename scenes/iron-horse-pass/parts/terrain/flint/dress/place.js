//
import { clamp, mix, ss, rng, noise3, fbm2, hash, norm, cross, dot, mix3, mul3, add, sub } from './util.js';
import { voxelize, visibility, sunlight, sites, heightField } from './surface.js';
import { Geo } from './geo.js';
import { shelf } from './rim.js';
import { Foliage, crown, dryGrass, hang, sedge, scrub, LEDGE } from './meadow.js';
import { shrub, SPECIES } from './shrub.js';
import { fragment, fragmentKit, rest, emit, grit, solidTop } from './stone.js';
import { litter, material } from './mat.js';
import { TONGUES, SHRUBS, DEBRIS } from './compose.js';
import { breakEdges, rooted } from './features.js';
import { edgeDist, trim } from './edge.js';
import { scatter } from './flint-crown-debris.js';
import { rubble, inPile } from './flint-crown-rubble.js';
import { slab, emitSlab } from './flint-crown-slab.js';
import { CROWN } from '../chisel/flint-crown-knobs.js';
import { room, SLACK, MEADOW_TINT, POCKET_TINT, outAt, turfAt, pocket, underCap } from '../p4close/grow.js';

const AMOUNT = { shrubs: 6, debris: 5, runs: 5, tongues: 10, density: 1 };

export function dress(set, o) {
  const seed = o.seed ?? 11,
    L = o.sun,
    A = { ...AMOUNT, ...(o.amount || {}) },
    kit = o.kit;
  const pieces = (set.pieces || []).filter(
    (P) => P && P.pos && P.idx && P.idx.length && (!P.shots || [].concat(P.shots).includes(5)) && P.lodOf !== 'far',
  );
  if (!pieces.length) return null;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const P of pieces) {
    const p = P.pos,
      st = Math.max(1, (p.length / 3 / 20000) | 0) * 3;
    for (let i = 0; i < p.length; i += st)
      for (let c = 0; c < 3; c++) {
        if (p[i + c] < lo[c]) lo[c] = p[i + c];
        if (p[i + c] > hi[c]) hi[c] = p[i + c];
      }
  }
  const box = [
    Math.max(lo[0] - 0.5, -100),
    Math.max(lo[1] - 0.5, -30),
    Math.max(lo[2] - 0.5, 10),
    Math.min(hi[0] + 0.5, -30),
    Math.min(hi[1] + 0.5, 5),
    Math.min(hi[2] + 0.5, 85),
  ];
  if (box[3] <= box[0] || box[4] <= box[1] || box[5] <= box[2]) return null;
  const vol = (box[3] - box[0]) * (box[4] - box[1]) * (box[5] - box[2]);
  const G = voxelize(pieces, box, Math.max(0.25, Math.cbrt(vol / 5e6)));
  if (G.n < 100) return null;
  const HF = heightField(pieces, box, Math.max(0.1, Math.sqrt(((box[3] - box[0]) * (box[5] - box[2])) / 4e5)));
  const V = visibility(G, o.cams),
    sunAt = sunlight(G, L);
  const cam = o.cams[o.cams.length >> 1];
  const viewOf = (x, y, z) => norm([cam.e[0] - x, cam.e[1] - y, cam.e[2] - z]);
  const C = set.cover && set.cover.top ? set.cover : null;
  const GA = C && (C.turf || C.grass),
    p4 = !!(C && C.kind);
  const grass = GA
    ? (x, z) => {
        const i = Math.floor((x - C.x0) / C.cell),
          j = Math.floor((z - C.z0) / C.cell);
        return i < 0 || j < 0 || i >= C.nx || j >= C.nz ? 0 : GA[j * C.nx + i] / 255;
      }
    : null;
  const ownSun = pieces.some((P) => P.ownSun);
  const clear = (x, z) => {
    const e = edgeDist(x, z) - (p4 ? 0.2 : 1);
    if (!o.track) return e;
    if (p4) return Math.min(e, Math.abs(o.track(x, z)[1]) - 4);
    const [s, l] = o.track(x, z);
    return Math.min(e, Math.abs(l) - (s > -56 ? 12 : 7));
  };
  //
  const SH = shelf(HF, {
    grass,
    land: o.heightAt,
    seed,
    tongues: o.auto ? [] : TONGUES,
    count: A.tongues,
    allow: (x, z) => clear(x, z) > 0,
    seen: (x, y, z) => V.vis(x, y, z, 0.6),
    ...(p4 ? { low: -13, turf: turfAt } : {}),
  });
  const onShelf = (x, y, z) => {
    const k = SH.idx(x, z);
    return k >= 0 && SH.on[k] && Math.abs(SH.H[k] - y) < 0.6;
  };
  const onTop = (x, y, z) => onShelf(x, y, z) && SH.step[SH.idx(x, z)] < 0.8;
  const S = sites(G, V, sunAt, { skip: (x, y, z, isT) => (isT ? onTop(x, y, z) : false) });
  //
  const mean = [0, 0, 0];
  let mw = 0;
  for (let v = 0; v < G.n; v += 3) {
    if (G.nrm[v * 3 + 1] > 0.7) continue;
    for (let c = 0; c < 3; c++) mean[c] += G.col[v * 3 + c];
    mw++;
  }
  for (let c = 0; c < 3; c++) mean[c] = mw && mean[c] / mw > 0.03 ? mean[c] / mw : 0.19;
  //
  const parent = (x, y, z, R = 2.5, up = 6) => {
    const a = [0, 0, 0];
    let n = 0;
    const st = 0.5;
    for (let dy = -0.5; dy <= up; dy += st)
      for (let dx = -R; dx <= R; dx += st)
        for (let dz = -R; dz <= R; dz += st) {
          const v = G.at(x + dx, y + dy, z + dz);
          if (v < 0 || G.nrm[v * 3 + 1] > 0.75) continue;
          for (let c = 0; c < 3; c++) a[c] += G.col[v * 3 + c];
          n++;
        }
    const body = n > 8 ? mix3(mean, mul3(a, 1 / n), 0.7) : mean;
    const l = (body[0] + body[1] + body[2]) / 3;
    return { body, fresh: mix3(body, [l, l, l], 0.5).map((v) => v * 1.4), old: mul3(body, 0.72), soil: kit.look.soil };
  };
  const skyAt = (x, y, z) => {
    const v = G.near(x, y, z);
    return v < 0 ? 0.9 : G.sky[v];
  };
  //
  const lightAt = (x, y, z) => {
    let sky = 0,
      n = 0;
    const b = [0, 0, 0];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 2; j++)
        for (let k = -1; k <= 1; k++) {
          const v = G.at(x + i * 0.4, y + j * 0.4, z + k * 0.4);
          if (v < 0) continue;
          sky += G.sky[v];
          n++;
          for (let c = 0; c < 3; c++) b[c] += G.bent[v * 3 + c];
        }
    return n ? { sky: sky / n, bent: norm([b[0], b[1] + n * 0.2, b[2]]) } : { sky: 0.95, bent: [0, 1, 0] };
  };
  //
  const geo = o.geology || { skew: 0.5, seeps: [] };
  const info = { counts: { tongues: SH.tongues.length, crowns: 0, scrub: 0, hangs: 0, shrubs: 0, runs: 0, stones: 0 } };
  const N = info.counts;
  const FG = new Geo(1 << 17, { bent: true }),
    SG = new Geo(1 << 15, { bent: true }),
    RG = new Geo(1 << 15, { ext: true, bent: true }),
    DG = new Geo(1 << 14, { ext: true, bent: true });
  for (const g of [FG, SG, RG, DG]) g.L = L;
  const mid = [(box[0] + box[3]) / 2, -6, (box[2] + box[5]) / 2],
    Vm = viewOf(...mid);
  const F = new Foliage(FG, L, Vm, kit),
    FS = new Foliage(SG, L, Vm, kit);
  FS.tint = p4 ? POCKET_TINT : [1, 1, 0.9];
  if (p4) F.tint = MEADOW_TINT;
  //
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  const treads = [],
    joints = [];
  for (const s of S) {
    if (clear(s.x, s.z) < 0) continue;
    const q = V.screen(s.x, s.y, s.z);
    s.mx = q[0];
    s.my = q[1];
    s.rnd = hash(Math.floor(s.x * 4), Math.floor(s.y * 4), Math.floor(s.z * 4) + seed);
    (s.kind === 'tread' ? treads : joints).push(s);
  }
  //
  const storeys = [];
  const groundFor = (s) => {
    if (HF.raw(s.x, s.z) < s.y + 0.8) return HF;
    const st = { x: s.x, y: s.y, z: s.z };
    storeys.push(st);
    return st;
  };
  const taken = [];
  const free = (s, d) => taken.every((t) => d2(s, t) > Math.max(d, t.hold) ** 2);
  const framed = (s) => s.seen >= 2 || (s.mx > 0.03 && s.mx < 0.97 && s.my < 0.95);
  //
  const shrubQ = (s, where) => {
    if (s.kind === 'tread') {
      if (s.over >= 0 && s.over < 1.2) return 0;
      const shows = V.vis(s.x + s.out[0] * 0.4, s.y + 0.8, s.z + s.out[1] * 0.4, 0.5);
      if (!shows) return 0;
      let q =
        (0.4 + s.room) *
        (s.wall ? 1 + 0.6 * ss(1.6, 0.4, s.near) : 0.6) *
        (0.7 + 0.15 * shows) *
        (0.7 + 0.6 * s.sun) *
        ss(0.15, 0.6, s.sky);
      if (where === 'cleft') q *= 0.5 + 0.35 * s.enc;
      return q;
    }
    if (where === 'ledge' || !rooted(s) || (s.over >= 0 && s.over < 1)) return 0;
    return (
      ss(0.3, 0.7, s.concW) *
      (where === 'cleft' ? 2.2 : 0.9) *
      (0.7 + 0.6 * s.sun) *
      (1 + Math.max(0, s.n[1])) *
      ss(0.15, 0.6, s.sky)
    );
  };
  const rimSeats = SH.lips
    .filter((l, i) => i % 2 === 0)
    .map((l) => {
      const x = l.x - l.out[0] * 0.7,
        z = l.z - l.out[1] * 0.7,
        y = HF.at(x, z);
      return {
        x,
        y,
        z,
        kind: 'rim',
        out: l.out,
        dip: l.dip,
        seen: l.seen,
        sky: skyAt(x, y, z),
        sun: 1,
        cov: SH.at(x, z),
      };
    })
    .filter((s) => s.y > -1e8 && SH.isOn(s.x, s.z));
  const rimQ = (s) =>
    (0.5 + s.dip + 0.5 * clamp(s.cov)) * (0.7 + 0.15 * s.seen) * (p4 ? ss(0.4, 1.4, room(s.x, s.y, s.z)) : 1);
  const choose = (wish, pool, merit, hold) => {
    let best = null,
      bq = 0;
    const R = wish.r || 3;
    for (const s of pool) {
      const d = Math.hypot(s.x - wish.at[0], (s.y - wish.at[1]) * 0.7, s.z - wish.at[2]);
      if (d > R || !free(s, hold)) continue;
      const q = merit(s) * (1.15 - d / R);
      if (q > bq) {
        bq = q;
        best = s;
      }
    }
    return best;
  };
  const autoPick = (pool, merit, gap) => {
    let best = null,
      bq = 0;
    for (const s of pool) {
      if (!framed(s) || !free(s, gap)) continue;
      const q = merit(s) * (0.8 + 0.4 * (s.rnd ?? 0.5));
      if (q > bq) {
        bq = q;
        best = s;
      }
    }
    return best;
  };
  const shrubs = [];
  const wishes = o.auto ? [] : SHRUBS.slice(0, A.shrubs);
  for (const w of wishes) {
    const fitQ = (s) => (p4 ? ss(0.5, 1.5, room(s.x, s.y, s.z)) : 1);
    let s =
      w.where === 'rim'
        ? choose(w, rimSeats, rimQ, 1.5)
        : choose(
            w,
            [...treads, ...joints],
            (s) => shrubQ(s, w.where) * fitQ(s) * (p4 && s.kind === 'joint' ? 0.4 : 1),
            1.5,
          );
    if (p4 && (!s || (w.where === 'rim' && room(s.x, s.y, s.z) < 0.8)))
      s = choose(w, treads, (q) => shrubQ(q, 'ledge') * fitQ(q), 1.5) || choose(w, rimSeats, rimQ, 1.5) || s;
    if (s) {
      s.hold = 0.9;
      taken.push(s);
      shrubs.push({ s, ...w });
    }
  }
  const kinds = Object.keys(SPECIES);
  for (let i = shrubs.length; i < A.shrubs; i++) {
    const where = ['ledge', 'cleft', 'rim', 'ledge', 'cleft', 'ledge'][i % 6];
    const s =
      where === 'rim'
        ? autoPick(rimSeats, rimQ, 5)
        : autoPick([...treads, ...joints], (s) => (s.my < 0.9 ? shrubQ(s, where) : 0), 6);
    if (!s) continue;
    s.hold = 1.2;
    taken.push(s);
    shrubs.push({ s, where, size: [1.6, 1.2, 1.3, 1.4, 1.0, 1.1][i % 6], kind: kinds[i % 3] });
  }
  //
  const debrisQ = (s) => {
    if (s.room < 0.4 || s.flat < 0.6 || !s.wall || s.hi < 1.2 || (s.over >= 0 && s.over < 1)) return 0;
    const shows = V.vis(s.x, s.y + 0.35, s.z, 0.5);
    if (!shows) return 0;
    return (
      s.room *
      s.room *
      (0.6 + Math.min(s.hi, 8) / 8) *
      (0.7 + 0.2 * shows) *
      (0.7 + 0.6 * s.sun) *
      (s.my > 0.97 ? 0.5 : 1)
    );
  };
  const falls = [];
  for (const w of o.auto ? [] : DEBRIS.slice(0, A.debris)) {
    const s = choose(w, treads, debrisQ, 0.9);
    if (s) {
      s.hold = 1.5;
      taken.push(s);
      falls.push({ s, ...w });
    }
  }
  for (let i = falls.length; i < A.debris; i++) {
    const s = autoPick(treads, debrisQ, 5);
    if (!s) break;
    s.hold = 1.5;
    taken.push(s);
    falls.push({ s, big: i < 3 ? 1 : 0, n: 80 - i * 10 });
  }
  for (const e of [...shrubs, ...falls]) if (e.s.kind === 'tread') e.g = groundFor(e.s);
  if (storeys.length) {
    const lo2 = heightField(pieces, box, HF.cs, (x, y, z) =>
      storeys.some((t) => Math.abs(x - t.x) < 4 && Math.abs(z - t.z) < 4 && y < t.y + 1.0 && y > t.y - 3),
    );
    for (const e of [...shrubs, ...falls]) if (e.g && e.g !== HF) e.g = lo2;
  }
  const FK = fragmentKit(seed + 3, geo.skew);
  //
  buildRim();
  function buildRim() {
    const r = rng(seed * 31 + 1),
      { nx, nz, cs } = SH,
      look = kit.look;
    //
    const tc = [0, 0, 0];
    let tn = 0;
    for (let v = 0; v < G.n; v += 2)
      if (G.nrm[v * 3 + 1] > 0.8 && onShelf(G.pos[v * 3], G.pos[v * 3 + 1], G.pos[v * 3 + 2])) {
        for (let c = 0; c < 3; c++) tc[c] += G.col[v * 3 + c];
        tn++;
      }
    const topCol = tn > 20 ? mul3(tc, 1 / tn) : mean;
    const seenCell = new Uint8Array(nx * nz);
    for (let k = 0; k < nx * nz; k++)
      if (SH.on[k] && SH.rock[k] && SH.src[k] !== 2) {
        //
        const x = SH.X(k % nx),
          z = SH.Z((k / nx) | 0);
        if (p4) {
          seenCell[k] = 1;
          continue;
        }
        if (SH.dm[k] > 14) continue;
        seenCell[k] = V.vis(x, SH.H[k] + 0.5, z, 0.8, -0.03) ? 1 : 0;
      }
    if (p4) for (let k = 0; k < nx * nz; k++) if (SH.on[k] && SH.rock[k]) seenCell[k] = 1;
    const { tussock: turfA, green: turfB, soil: soilC, duff, worn } = look;
    //
    //
    //
    //
    const clump = (x, z) => {
      const u = x * cam.r[0] + z * cam.r[2] + 0.3 * (noise3(x * 1.7, 3.5, z * 1.7) - 0.5),
        w = z * cam.r[0] - x * cam.r[2],
        i = Math.floor(u / 2.1);
      let best = 0,
        id = 0;
      for (let a = i - 1; a <= i + 1; a++) {
        const d = Math.abs(u - (a + 0.25 + 0.5 * hash(a, seed, 61)) * 2.1) / (0.35 + 0.4 * hash(a, seed, 62));
        const v = 1 - ss(0.5, 1.0, d);
        if (v > best) {
          best = v;
          id = a;
        }
      }
      return [best * ss(0.2, 0.4, noise3(w * 0.6, id * 3.5, 9.5)), id];
    };
    const dim = new Float32Array(nx * nz),
      brk = new Float32Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) {
      if (!SH.on[k] || !SH.rock[k] || SH.src[k] === 2 || SH.dm[k] > 14) continue;
      const x = SH.X(k % nx),
        z = SH.Z((k / nx) | 0),
        d = (dim[k] = 1 - ss(0.2, 0.8, sunAt(x, SH.H[k] + 0.5, z)));
      //
      const b = (brk[k] = p4 ? 0 : d * (1 - ss(0.4, 0.8, SH.step[k])));
      if (b > 0) SH.cov[k] = mix(SH.cov[k], Math.min(SH.cov[k], 1.1) * mix(0, 1.2, clump(x, z)[0]) - 0.15, b);
    }
    const vid = new Int32Array(nx * nz).fill(-1),
      th = new Float32Array(nx * nz);
    for (let k = 0; k < nx * nz; k++) {
      if (!SH.on[k] || !SH.rock[k]) continue;
      const x = SH.X(k % nx),
        z = SH.Z((k / nx) | 0),
        c = SH.cov[k] + (noise3(x * 3.1, 4.5, z * 3.1) - 0.5) * 0.5;
      th[k] = c;
    }
    const sv = (k) => {
      if (vid[k] >= 0) return vid[k];
      const x = SH.X(k % nx),
        z = SH.Z((k / nx) | 0),
        c = th[k];
      let y = HF.at(x, z);
      if (Math.abs(y - SH.H[k]) > 0.3) y = SH.H[k];
      //
      const lift = mix(-0.05, p4 ? 0.1 : 0.07, ss(0.12, 0.6, c)) + 0.03 * noise3(x * 2, 1.5, z * 2) * ss(0.3, 0.8, c);
      const veg = ss(0.3, 0.85, c),
        m = fbm2(x * 0.6, z * 0.6, 21);
      let col = mix3(mix3(soilC, worn, ss(0.4, 0.7, m) * 0.6), mix3(turfA, turfB, ss(0.35, 0.65, m)), veg);
      col = mix3(col, duff, ss(0.55, 0.75, noise3(x * 1.7, 8.5, z * 1.7)) * 0.5);
      //
      col = mix3(topCol, col, ss(0.1, 0.4, c));
      const g = HF.grad(x, z, 0.3);
      if (brk[k]) col = mul3(mix3(col, mix3(topCol, duff, 0.5), 0.6 * brk[k] * veg), 1 - 0.3 * brk[k] * veg);
      DG.u = x;
      DG.w = z;
      DG.ax[0] = 0;
      DG.ax[1] = Math.max(0.05, clamp(c * 2));
      DG.ax[2] = veg;
      DG.ax[3] = 0;
      DG.sky = 1;
      DG.rough = 0.95;
      return (vid[k] = DG.v(x, y + lift, z, -g[0], 1, -g[1], col, 1, mix(1, 0.8, veg)));
    };
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i,
          q = [k, k + nx, k + nx + 1, k + 1];
        if (!seenCell[k] && !seenCell[k + nx + 1]) continue;
        if (q.some((a) => !SH.on[a] || !SH.rock[a])) continue;
        if (Math.max(th[q[0]], th[q[1]], th[q[2]], th[q[3]]) < 0.14) continue;
        if (!p4 && SH.src[k] && SH.src[k + nx + 1] && SH.dm[k] === 0 && deepIn(k)) continue;
        const a = sv(q[0]),
          b = sv(q[1]),
          c = sv(q[2]),
          d = sv(q[3]);
        DG.q(a, b, c, d);
      }
    function deepIn(k) {
      for (const d of [8, -8, 8 * nx, -8 * nx]) {
        const q = k + d;
        if (q >= 0 && q < nx * nz && SH.on[q] && !SH.src[q]) return false;
      }
      return true;
    }
    //
    const step = 0.5 / Math.sqrt(A.density);
    const crowns = kit.crowns,
      busy = [...shrubs, ...falls].map((e) => e.s);
    const H = (x, z) => HF.at(x, z);
    const look0 = { body: mix3(topCol, mean, 0.6), fresh: mul3(mean, 1.25), old: mul3(topCol, 0.8), soil: soilC };
    const clearOf = (x, z, d) => !busy.some((b) => Math.abs(b.x - x) < d && Math.abs(b.z - z) < d);
    for (let z = SH.z0; z < SH.z0 + nz * cs; z += step)
      for (let x = SH.x0; x < SH.x0 + nx * cs; x += step) {
        const ci = Math.round(x / step),
          cj = Math.round(z / step);
        const px = x + hash(ci, cj, 1) * step,
          pz = z + hash(ci, cj, 2) * step,
          k = SH.idx(px, pz);
        if (k < 0 || !seenCell[k]) continue;
        if (!p4 && SH.src[k] && deepIn(k)) continue;
        const c = SH.at(px, pz),
          y = H(px, pz);
        if (Math.abs(y - SH.H[k]) > 0.4) continue;
        const rr = rng(ci * 7919 + cj * 104729 + seed);
        const dl = SH.dl[k],
          q = rr(),
          q2 = rr(),
          q3 = rr();
        const near = 1 - ss(0.2, 1.4, dl);
        let out = [0, 0];
        if (near > 0) {
          const g = SH.gradOf(SH.dl, k);
          out = [-g[0], -g[1]];
        }
        const grad = HF.grad(px, pz, 0.3),
          p = [px, y + 0.01, pz],
          steepG = SH.slope[k] > 0.8 || Math.hypot(grad[0], grad[1]) > 1.1;
        const patchy = fbm2(px * 1.1, pz * 1.1, 31),
          community = noise3(px * 0.28, 17.5, pz * 0.28),
          drift = noise3(px * 0.45, 41.5, pz * 0.45);
        //
        const pc = ss(0.3, 0.95, c + (patchy - 0.5) * 0.7);
        if (p4 && dl > 3.5 && c > 0.8) {
          //
          const drift2 = fbm2(px * 0.3, pz * 0.3, 57),
            v = mix(0.55, 1.4, ss(0.35, 0.7, drift2)) * rr.range(0.8, 1.2),
            cap = Math.max(0.5, room(px, y, pz, SLACK) / 0.55);
          F.dim = dim[k];
          if (q3 < ss(0.55, 0.72, community) * 0.35) {
            scrub(F, rr, p, rr.range(0.4, 0.7), { H, h: rr.range(0.15, 0.3), red: ss(0.5, 0.7, drift) * 0.6 });
            N.scrub++;
            continue;
          }
          if (q < 0.8) {
            crown(F, rr, crowns[(q2 * crowns.length) | 0], p, {
              s: 1.2 + 0.3 * v,
              h: Math.min(cap, v),
              tint: 0.2 + 0.6 * ss(0.4, 0.75, drift),
              grad,
              tone: rr.range(0.75, 1.15) * mix(0.8, 1.1, patchy),
              keep: 0.3,
              wide: 1.8,
              dry: (1 - ss(0.35, 0.5, drift2)) * 0.4,
              lean: [rr.g() * 0.3, rr.g() * 0.3],
            });
            N.crowns++;
          }
          continue;
        }
        const isScrub = community > 0.6;
        if (steepG) continue;
        F.dim = dim[k];
        if (brk[k] > 0.5) {
          //
          const [cs2, id] = clump(px, pz),
            hue = hash(id, seed, 63),
            v = mix(0.6, 1.6, hash(id, seed, 64)) * mix(0.6, 1.1, cs2) * rr.range(0.8, 1.2),
            tn = mix(0.75, 1.3, hash(id, seed, 65));
          if (q < pc * 1.3) {
            if (q3 < (hue < 0.3 ? 0.6 : 0.15)) {
              scrub(F, rr, p, rr.range(0.3, 0.55), {
                H,
                bias: near > 0 ? out : null,
                h: rr.range(0.15, 0.3),
                red: hue > 0.6 ? 0.5 : 0,
              });
              N.scrub++;
            } else
              for (let i = 0; i < 2; i++) {
                const gx = px + i * 0.2,
                  gz = pz - i * 0.12,
                  gy = H(gx, gz);
                if (Math.abs(gy - y) > 0.3) continue;
                crown(F, rr, rr.pick(crowns), [gx, gy, gz], {
                  s: 0.8 + v * 0.4,
                  h: v * (i ? 0.7 : 1.1),
                  tint: 0.2 + 0.5 * hue,
                  grad,
                  tone: tn * rr.range(0.85, 1.15),
                  pal: hue < 0.4 ? LEDGE : undefined,
                  lean: [out[0] * near * 0.6 + rr.g() * 0.4, out[1] * near * 0.6 + rr.g() * 0.4],
                  keep: 0.6,
                  wide: 1.5,
                  dry: ss(0.45, 0.7, hue) * 0.7,
                });
                N.crowns++;
              }
          }
          if (q < pc * 1.3 || c > 0.3 || cs2 < 0.3) continue;
        }
        if (q < pc * (isScrub ? 0.6 : 1.0)) {
          const C0 = crowns[(q2 * crowns.length) | 0],
            vig = mix(0.6, 1.2, ss(0.3, 1.1, c)) * rr.range(0.7, 1.3) * mix(0.85, 1.15, drift);
          const hidden = dl > 3 && c > 0.8;
          const hh = vig * rr.range(0.95, 1.4);
          crown(F, rr, C0, p, {
            s: vig * 1.2,
            h: p4 ? Math.min(hh, Math.max(0.5, room(px, y, pz, SLACK) / 0.55)) : hh,
            tint: 0.03 + 0.4 * ss(0.55, 0.8, drift),
            grad,
            tone: rr.range(0.72, 1.25) * mix(0.9, 1.1, patchy),
            lean: [out[0] * near * 0.8 + rr.g() * 0.25, out[1] * near * 0.8 + rr.g() * 0.25],
            keep: hidden ? 0.3 : mix(0.55, 0.6, pc),
            wide: hidden ? 1.9 : 1.45,
            dry: (1 - pc) * 0.6,
          });
          N.crowns++;
          if (pc > 0.7 && !hidden && rr() < 0.3) {
            crown(F, rr, rr.pick(crowns), [px + 0.15, y, pz + 0.1], {
              s: vig,
              h: vig * 0.8,
              tint: 0.1,
              grad,
              keep: 0.4,
              wide: 1.6,
              tone: rr.range(0.7, 1.1),
            });
            N.crowns++;
          }
          continue;
        }
        //
        if (c > 0.15 && q3 < (isScrub ? 0.3 : 0.04)) {
          scrub(F, rr, p, rr.range(0.35, 0.7), {
            H,
            bias: near > 0.3 ? out : null,
            h: rr.range(0.12, 0.26),
            red: ss(0.45, 0.7, noise3(px * 0.5, 51.5, pz * 0.5)) * 0.8 * (1 - near),
          });
          N.scrub++;
          continue;
        }
        //
        const pd = ss(-0.15, 0.3, c) * (1 - ss(0.6, 0.9, c));
        if (q3 > 1 - pd * ss(0.4, 0.65, patchy) * (SH.step[k] > 0.8 ? 0.15 : 0.5)) {
          if (rr() < 0.5) {
            const v = rr.range(0.55, 0.95);
            crown(F, rr, rr.pick(crowns), p, {
              s: v,
              h: v * 1.1,
              grad,
              keep: 0.8,
              wide: 1.3,
              dry: 0.5,
              lean: [out[0] * near * 0.6, out[1] * near * 0.6],
            });
            N.crowns++;
          } else {
            dryGrass(F, rr, p, rr.range(0.25, 0.5), {
              n: 14 + ((rr() * 16) | 0),
              lean: [out[0] * near * 0.5, out[1] * near * 0.5],
            });
          }
          continue;
        }
        //
        const fringe = ss(-0.4, 0.05, c) * (1 - ss(0.45, 0.8, c)),
          hol = clamp(SH.hollow[k] + 0.2);
        const clumpN = noise3(px * 0.7, 23.5, pz * 0.7);
        if (q2 < (fringe * 0.8 + hol * 0.3) * ss(0.45, 0.7, clumpN)) {
          const n = 6 + ((rr() * 12) | 0);
          for (let i = 0; i < n; i++) {
            const gx = px + rr.g() * 0.3,
              gz = pz + rr.g() * 0.3,
              gy = H(gx, gz);
            if (Math.abs(gy - y) > 0.2) continue;
            grit(RG, rr, [gx, gy + 0.02, gz], 0.018 + 0.04 * rr() ** 2, rr() < 0.3 ? soilC : look0.body);
          }
          for (let i = 0; i < 2; i++)
            if (rr() < 0.5) {
              const R = 0.04 + 0.1 * rr() ** 2,
                gx = px + rr.g() * 0.2,
                gz = pz + rr.g() * 0.2;
              if (Math.abs(H(gx, gz) - y) > 0.2) continue;
              emit(RG, rr, rest(rr, rr.pick(FK.chip), R, gx, gz, H, { grad, sink: 0.3 }), look0, { soil: 0.6 });
            }
        }
        if (q2 > 1 - 0.07 * (fringe * 0.8 + 0.5 * hol + 0.15) && dl > 0.4 && clearOf(px, pz, 1.2)) {
          const R = 0.14 + 0.32 * rr() ** 2,
            kind = rr() < 0.45 ? 'slab' : rr() < 0.5 ? 'block' : 'wedge';
          const sol = rest(rr, rr.pick(FK[kind]), R, px, pz, H, {
            grad,
            sink: rr.range(0.35, 0.55),
            tilt: [rr.g() * 0.3, rr.g() * 0.3],
          });
          emit(RG, rr, sol, look0, { soil: 0.8, age: rr.range(0.6, 1), detail: R > 0.22 ? 1 : 0 });
          if (c > 0.1)
            for (let i = 0; i < 2; i++) {
              const a = rr() * 6.28,
                gx = px + Math.cos(a) * R * 0.9,
                gz = pz + Math.sin(a) * R * 0.9,
                gy = H(gx, gz);
              if (Math.abs(gy - y) < 0.3) {
                crown(F, rr, rr.pick(crowns), [gx, gy, gz], { s: 0.75, h: 0.75, keep: 0.5, wide: 1.4 });
                N.crowns++;
              }
            }
        }
      }
    F.dim = 0;
    //
    for (const l of SH.lips) {
      const c = Math.max(
        SH.at(l.x - l.out[0] * 0.4, l.z - l.out[1] * 0.4),
        SH.at(l.x - l.out[0] * 0.9, l.z - l.out[1] * 0.9) - 0.15,
      );
      if (c < 0.25) continue;
      const rr = rng(l.k * 13 + seed),
        br = noise3(l.x * 1.4, 5.5, l.z * 1.4);
      if (rr() > ss(0.25, 0.8, c) * ss(0.38, 0.62, br) * 0.7) continue;
      //
      let e = -0.3,
        ey = H(l.x - l.out[0] * 0.3, l.z - l.out[1] * 0.3);
      if (Math.abs(ey - l.y) > 0.6) {
        e = 0;
        ey = l.y;
      }
      for (let d = e + 0.05; d < 1.0; d += 0.05) {
        const h = H(l.x + l.out[0] * d, l.z + l.out[1] * d);
        if (h < ey - 0.12 || h < l.y - 0.5) break;
        e = d;
        ey = h;
      }
      const p = [l.x + l.out[0] * (e - 0.05), ey, l.z + l.out[1] * (e - 0.05)];
      F.dim = dim[l.k];
      if (rr() < 0.6) {
        crown(F, rr, rr.pick(crowns), [p[0] - l.out[0] * 0.15, ey, p[2] - l.out[1] * 0.15], {
          s: 0.9,
          h: rr.range(0.7, 1.1),
          keep: 0.6,
          wide: 1.4,
          lean: [l.out[0] * 1.1, l.out[1] * 1.1],
        });
        N.crowns++;
      }
      if (rr() < 0.8) {
        hang(F, rr, p, l.out, rr.range(0.3, 0.65) * (0.6 + Math.min(1, c) * 0.6), {
          n: 10 + ((rr() * 8) | 0),
          H,
          width: 0.2,
        });
        N.hangs++;
      }
      F.dim = 0;
    }
  }
  //
  shrubs.forEach((e, i) => {
    const s = e.s,
      r = rng(seed * 101 + i * 7),
      view = viewOf(s.x, s.y, s.z);
    let p, away, lean;
    if (s.kind === 'joint') {
      away = s.out;
      p = [s.x + s.m[0] * 0.05, s.y - 0.05, s.z + s.m[2] * 0.05];
      lean = 0.9;
    } else {
      const g = e.g || HF;
      let x = s.x,
        z = s.z;
      away = s.out[0] || s.out[1] ? s.out : [view[0], view[2]];
      if (s.kind === 'tread' && s.wall && s.near < 3) {
        //
        const b = Math.max(0, s.near - 0.35),
          bx = x - away[0] * b,
          bz = z - away[1] * b;
        if (Math.abs(g.at(bx, bz) - s.y) < 0.4) {
          x = bx;
          z = bz;
        }
      }
      let y = g.at(x, z);
      if (Math.abs(y - s.y) > 0.6) y = s.y;
      p = [x, y, z];
      lean = s.kind === 'rim' ? 0.45 : s.wall ? 0.7 : 0.4;
    }
    SG.sky = clamp(s.sky * 1.1 + 0.1, 0.45, 1);
    const g = e.g || HF;
    const open = (q) => {
      if (s.kind !== 'joint' && g === HF) {
        const h = HF.raw(q[0], q[2]);
        if (q[1] > h + 0.03) return true;
        if (Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.15) return true;
        return false;
      }
      return G.open(q[0], q[1], q[2]) || Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.3;
    };
    FS.dim = F.dim = 1 - s.sun;
    if (p4) {
      const S = Math.max(0.5, Math.min(e.size, room(p[0], p[1], p[2], 0.1) / 1.1));
      shrub(FS, r, p, S, { kind: e.kind, away, lean, open, view, full: e.full ? 1.5 : 1.15 });
      N.shrubs++;
      FG.sky = SG.sky;
      const gg = s.kind === 'joint' ? HF : g,
        root = s.kind === 'joint' ? [p[0], p[1], p[2]] : p,
        body = parent(p[0], p[1], p[2], 1.5, 2).body;
      N.crowns += pocket(
        {
          F,
          FS,
          kit,
          g: gg,
          seats: [...treads, ...joints],
          soil: s.kind === 'tread' ? (q, R, ax) => soilPatch(r, gg, q, R, body, 0.7, ax) : null,
          open: (b) => (q) =>
            (gg === HF ? q[1] > HF.raw(q[0], q[2]) + 0.03 : G.open(q[0], q[1], q[2])) ||
            Math.hypot(q[0] - b[0], q[1] - b[1], q[2] - b[2]) < 0.3,
        },
        r,
        root,
        away[0] || away[1] ? away : outAt(p[0], p[2]),
        S,
        { kind: e.kind, full: e.full, lean: Math.min(lean, 0.6), view },
      );
      (info.pockets ||= []).push([
        p.map((v) => +v.toFixed(1)),
        s.kind,
        +S.toFixed(2),
        V.screen(p[0], p[1], p[2]).map((v) => +v.toFixed(2)),
      ]);
      FG.sky = 1;
      FS.dim = F.dim = 0;
      return;
    }
    shrub(FS, r, p, e.size, { kind: e.kind, away, lean, open, view });
    N.shrubs++;
    //
    FG.sky = SG.sky;
    if (s.kind !== 'joint') {
      for (let k = 0; k < 7; k++) {
        const a = r() * 6.28,
          d = r.range(0.1, 0.7),
          x = p[0] + Math.cos(a) * d,
          z = p[2] + Math.sin(a) * d,
          y = g.at(x, z);
        if (Math.abs(y - p[1]) > 0.25) continue;
        crown(F, r, r.pick(kit.crowns), [x, y, z], {
          pal: s.kind === 'tread' ? LEDGE : undefined,
          s: 0.8,
          h: r.range(0.6, 1.0),
          tint: 0.5,
          keep: 0.6,
          wide: 1.3,
          grad: g.grad(x, z, 0.3),
        });
        N.crowns++;
      }
      if (s.kind === 'tread') soilPatch(r, g, p, 0.8, parent(p[0], p[1], p[2], 1.5, 2).body, 0.6);
    } else
      for (let k = 0; k < 3; k++)
        sedge(F, r, add(p, [r.g() * 0.1, r.g() * 0.1, r.g() * 0.1]), norm(cross(s.m, [0, 1, 0])), s.m, 0.35, {
          n: 14,
          dry: 0.15,
        });
    FG.sky = 1;
    FS.dim = F.dim = 0;
  });
  //
  function soilPatch(r, g, p, R, rockC, veg, stretch) {
    const n = 14,
      rings = 4,
      ph = r() * 50,
      base = DG.n,
      look = kit.look;
    const ax = stretch || [1, 0],
      el = stretch ? 1.6 : 1;
    const li = lightAt(p[0], p[1], p[2]);
    DG.sky = li.sky;
    DG.bn = li.bent;
    const ok = [];
    for (let j = 0; j <= rings; j++)
      for (let i = 0; i < (j ? n : 1); i++) {
        const a = (i / n) * 6.2832,
          f = j / rings,
          e = 0.6 + 0.8 * noise3(Math.cos(a) * 1.3 + ph, 2.5, Math.sin(a) * 1.3);
        const u = Math.cos(a) * f * R * e * el,
          v = Math.sin(a) * f * R * e;
        const x = p[0] + ax[0] * u - ax[1] * v,
          z = p[2] + ax[1] * u + ax[0] * v;
        let y = g.at(x, z);
        const good = Math.abs(y - p[1]) < 0.5;
        if (!good) y = p[1];
        ok.push(good);
        const c = 1 - f,
          col = mix3(rockC, mul3(mix3(mix3(look.soil, rockC, 0.6), look.green, veg * c), 0.8), ss(0, 0.5, c));
        DG.u = x;
        DG.w = z;
        DG.ax[0] = 0;
        DG.ax[1] = Math.max(0.05, c);
        DG.ax[2] = veg * c;
        DG.ax[3] = 0;
        DG.v(x, y + mix(-0.04, 0.04, ss(0, 0.5, c)), z, 0, 1, 0, col, 1, 1);
      }
    const id = (j, i) => (j ? 1 + (j - 1) * n + (i % n) : 0);
    const tri = (a, b, c) => {
      if (ok[a] && ok[b] && ok[c]) DG.t(base + a, base + c, base + b);
    };
    for (let i = 0; i < n; i++) {
      tri(0, id(1, i), id(1, i + 1));
      for (let j = 1; j < rings; j++) {
        tri(id(j, i), id(j + 1, i), id(j + 1, i + 1));
        tri(id(j, i), id(j + 1, i + 1), id(j, i + 1));
      }
    }
    DG.sky = 1;
    DG.bn = [0, 1, 0];
  }
  //
  falls.forEach((e, fi) => {
    if (inPile(e.s.x, e.s.z, 0.7, e.s.y)) return;
    const s = e.s,
      r = rng(seed * 57 + fi * 11),
      g = e.g,
      look = parent(s.x, s.y, s.z);
    const li = lightAt(s.x, s.y, s.z);
    RG.sky = li.sky;
    RG.bent0 = li.bent;
    const out = s.out[0] || s.out[1] ? s.out : [0, 1],
      al = [-out[1], out[0]];
    //
    const back = Math.min(s.near, 2) * 0.8,
      fx = s.x - out[0] * back,
      fz = s.z - out[1] * back;
    const solids = [];
    const Hs = (x, z) => {
      let h = g.at(x, z);
      for (const b of solids) {
        const t = solidTop(b, x, z);
        if (t > h) h = t;
      }
      return h;
    };
    const fits = (x, z, R) => {
      const y = g.at(x, z);
      if (Math.abs(y - s.y) > 0.9) return false;
      for (let a = 0; a < 6; a++) {
        const h = g.at(x + Math.cos(a * 1.047) * R * 0.6, z + Math.sin(a * 1.047) * R * 0.6);
        if (h < y - R * 0.7 - 0.06 || h > y + R * 1.3 + 0.12) return false;
      }
      return true;
    };
    soilPatch(r, g, [s.x - out[0] * back * 0.4, g.at(s.x, s.z), s.z - out[1] * back * 0.4], 0.8, look.body, 0.1, al);
    //
    const list = [];
    const CD = CROWN.debris,
      cr = CD.on && CD.vary;
    if (cr) {
      list.push(r.range(0.6, 0.72));
      if (e.big > 1 || r() < 0.5) list.push(r.range(0.4, 0.5));
      list.push(r.range(0.16, 0.22));
    } else {
      for (let i = 0; i < e.big; i++) list.push(i === 0 ? r.range(0.42, 0.52) : r.range(0.28, 0.38));
      for (let i = 0; i < 4; i++) list.push(r.range(0.13, 0.22));
    }
    const n = Math.round(e.n * A.density * (cr ? 0.75 : 1));
    for (let i = 0; i < n; i++) list.push(Math.min(0.2, 0.03 / Math.pow(1 - r() * 0.97, 0.5)));
    list.sort((a, b) => b - a);
    const spreadA = r.range(0.9, 1.5),
      age = r.range(0.2, 0.7);
    let placed = 0;
    for (let R of list) {
      const tries = R > 0.2 ? 40 : 10;
      for (let t = 0; t < tries; t++) {
        if (t && t % 15 === 0 && R > 0.3) R *= 0.88;
        //
        const run = R > 0.2 ? r.range(0.4, 0.6 + back * 1.6) : Math.abs(r.g()) * (0.5 + back * 0.6) + R,
          side = r.g() * spreadA * (R > 0.2 ? 0.8 : 1);
        const x = fx + out[0] * run + al[0] * side,
          z = fz + out[1] * run + al[1] * side;
        if (!fits(x, z, R)) continue;
        if (R > 0.2 && t < 25 && !V.vis(x, g.at(x, z) + R * 0.6, z, 0.4)) continue;
        if (R > 0.15 && solids.some((b) => Math.hypot(b.x - x, b.z - z) < (b.R + R) * 0.75)) continue;
        if (shrubs.some((h) => Math.hypot(h.s.x - x, h.s.z - z) < R + 0.3 && Math.abs(h.s.y - s.y) < 1)) continue;
        const kind =
          cr && R > 0.3
            ? placed === 0
              ? 'slab'
              : 'wedge'
            : R > 0.25
              ? placed === 0
                ? 'block'
                : r() < 0.5
                  ? 'slab'
                  : 'wedge'
              : R > 0.1
                ? r.pick(['slab', 'slab', 'wedge', 'block'])
                : 'chip';
        const fr =
          cr && R > 0.3
            ? slab(r, geo.skew, placed ? 1.25 : 1)
            : R > 0.25
              ? fragment(r, kind, geo.skew, 1.2)
              : r.pick(FK[kind]);
        const grad = g.grad(x, z, Math.max(0.2, R));
        //
        let tilt = [r.g() * 0.15, r.g() * 0.15];
        if (R > 0.12 && (kind === 'slab' ? r() < 0.7 : r() < 0.3)) {
          const k = r.range(0.5, 1.2);
          tilt = [out[0] * k + r.g() * 0.2, out[1] * k + r.g() * 0.2];
        }
        const sol = rest(r, fr, R, x, z, R > 0.2 ? g.at : Hs, {
          grad,
          tilt,
          sink: R > 0.2 ? 0.12 : 0.15,
          roll: R > 0.25 ? 0.1 : 0.3,
        });
        if (sol.top - sol.ground > R * 2.4 || sol.top - s.y > 1.6) continue;
        (cr && R > 0.3 ? emitSlab : emit)(
          RG,
          r,
          sol,
          look,
          cr
            ? { age: clamp(age + r.g() * 0.35), tone: CD.tone * r.range(1 - CD.vary, 1 + CD.vary) }
            : {
                detail: R > 0.12 ? 1 : 0,
                age: clamp(age + r.g() * 0.35),
                tone: R > 0.2 ? r.range(1.0, 1.25) : undefined,
              },
        );
        if (R > 0.07) solids.push(sol);
        N.stones++;
        placed++;
        break;
      }
    }
    for (let i = 0; i < n * 1.5; i++) {
      const run = Math.abs(r.g()) * 0.6,
        side = r.g() * spreadA,
        x = fx + out[0] * run + al[0] * side,
        z = fz + out[1] * run + al[1] * side,
        y = g.at(x, z);
      if (Math.abs(y - s.y) > 0.8) continue;
      grit(RG, r, [x, y + 0.01, z], 0.012 + 0.03 * r() ** 2, look.body);
    }
    //
    FG.sky = clamp(s.sky * 1.1 + 0.1, 0.45, 1);
    F.dim = 1 - s.sun;
    for (let i = 0; i < 4; i++) {
      const side = r.g() * spreadA * 1.2,
        x = fx + out[0] * 0.2 + al[0] * side,
        z = fz + out[1] * 0.2 + al[1] * side,
        y = g.at(x, z);
      if (Math.abs(y - s.y) < 0.3) {
        crown(F, r, r.pick(kit.crowns), [x, y, z], { pal: LEDGE, s: 0.7, h: 0.7, tint: 0.4, keep: 0.5, wide: 1.4 });
        N.crowns++;
      }
    }
    FG.sky = 1;
    F.dim = 0;
    RG.sky = 1;
    RG.bent0 = [0, 1, 0];
  });
  if (A.edges !== 0)
    breakEdges({
      few: p4,
      cams: o.cams,
      G,
      V,
      cam,
      seats: [...treads, ...joints],
      F,
      FS,
      FG,
      SG,
      RG,
      kit,
      parent,
      lightAt,
      FK,
      geo,
      taken,
      info,
      seed,
      HF,
    });
  //
  {
    const r = rng(seed * 71 + 5);
    const cand = [...joints, ...treads].filter((s) => rooted(s) && (s.kind === 'joint' || s.near < 0.8));
    const grid = new Map(),
      key = (x, y, z) => ((Math.floor(x) + 500) * 1000 + Math.floor(y) + 500) * 1000 + Math.floor(z) + 500;
    for (const s of cand) {
      const k = key(s.x, s.y, s.z);
      let a = grid.get(k);
      if (!a) grid.set(k, (a = []));
      a.push(s);
    }
    const around = (s, R) => {
      const out = [];
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const l = grid.get(key(s.x + a, s.y + b, s.z + c));
            if (l) for (const t of l) if (d2(s, t) < R * R) out.push(t);
          }
      return out;
    };
    //
    const seeps = geo.seeps;
    const merit = (s) => {
      let q = (s.kind === 'tread' ? 1.2 : 0.4 + ss(0.45, 0.7, s.concW)) * (0.8 + 0.3 * s.sun) * (0.5 + s.rnd);
      for (const t of SH.tongues)
        if (t.reach >= 1) {
          const d = Math.hypot(t.lip.x - s.x, t.lip.z - s.z);
          if (d < 3 && s.y > t.lip.y - 4) q *= 1.8;
        }
      for (const h of shrubs) {
        const d = Math.sqrt(d2(h.s, s));
        if (d < 4) q *= 1.5;
      }
      for (const w of seeps)
        if (Math.hypot(w[0] - s.x, w[2] - s.z) < 1.5 && s.y < w[1] + 1) {
          q *= 1.4;
          break;
        }
      return q * (s.my > 0.92 ? 0.4 : 1);
    };
    const seeds = [];
    for (const [, s] of cand
      .filter(framed)
      .map((s) => [merit(s), s])
      .sort((a, b) => b[0] - a[0])) {
      if (seeds.length >= A.runs) break;
      if (seeds.some((t) => d2(t, s) < 16) || !free(s, 1.2)) continue;
      if (around(s, 0.8).length < 5) continue;
      seeds.push(s);
    }
    for (const s0 of seeds) {
      //
      const nb = around(s0, 1.2);
      let c = [0, 0, 0];
      for (const t of nb) c = add(c, [t.x, t.y, t.z], 1 / nb.length);
      let ax = [0.3, 1, 0.2];
      for (let it = 0; it < 6; it++) {
        let n2 = [0, 0, 0];
        for (const t of nb) {
          const d = [t.x - c[0], t.y - c[1], t.z - c[2]];
          n2 = add(n2, d, dot(d, ax));
        }
        ax = norm(n2);
      }
      const steep = Math.abs(ax[1]) > 0.7,
        len = steep ? r.range(0.6, 1.2) : r.range(1.2, 2.6),
        dry = r.range(0.05, 0.25);
      FG.sky = clamp(s0.sky * 1.1 + 0.2, 0.7, 1);
      F.shade = 0.7;
      F.dim = 1 - s0.sun;
      let u = -len / 2;
      while (u < len / 2) {
        const run = steep ? r.range(0.15, 0.3) : r.range(0.35, 0.9),
          taper = 1 - Math.abs(u) / len;
        for (let w = 0; w < run; w += 0.12) {
          const q = { x: s0.x + ax[0] * (u + w), y: s0.y + ax[1] * (u + w), z: s0.z + ax[2] * (u + w) };
          let best = null,
            bd = 0.2;
          for (const t of around(q, 0.45)) {
            const d = d2(t, q) - (t.conc || 0.3) * 0.05;
            if (d < bd) {
              bd = d;
              best = t;
            }
          }
          if (!best) continue;
          const along = dot([q.x - best.x, q.y - best.y, q.z - best.z], ax);
          const n =
            best.kind === 'tread'
              ? norm([best.out[0] * 0.6, 1, best.out[1] * 0.6])
              : norm([best.m[0], best.m[1] + 0.15, best.m[2]]);
          const p = add([best.x, best.y, best.z], ax, along);
          sedge(
            F,
            r,
            add(p, n, 0.04),
            ax,
            n,
            (0.18 + 0.24 * taper) * (0.6 + 0.6 * Math.sin(Math.PI * clamp(w / run + 0.1))),
            { n: 14, dry, along: 0.07 },
          );
        }
        u += run + r.range(0.2, 0.6) * (steep ? 1.5 : 1);
      }
      N.runs++;
    }
    FG.sky = 1;
    F.shade = 1;
    F.dim = 0;
  }
  //
  {
    const r = rng(seed * 83 + 9),
      got = [];
    const cand = treads
      .filter(
        (s) =>
          s.seen >= 2 &&
          s.sun > 0.3 &&
          s.room >= 0.3 &&
          s.flat > 0.6 &&
          s.wall &&
          s.near < 1 &&
          s.hi > 0.5 &&
          !(s.over >= 0 && s.over < 1),
      )
      .filter((s) => {
        const k = SH.idx(s.x - s.out[0] * 1.5, s.z - s.out[1] * 1.5);
        return k >= 0 && SH.on[k] && SH.H[k] - s.y > 0.4 && SH.H[k] - s.y < 3.2 && SH.cov[k] < 0.7;
      })
      .map((s) => [s.room + s.conc + s.rnd, s])
      .sort((a, b) => b[0] - a[0]);
    for (const [, s] of cand) {
      if (got.length >= (p4 ? 2 : 5)) break;
      if (!free(s, 1.5) || got.some((t) => d2(t, s) < 12) || Math.abs(HF.at(s.x, s.z) - s.y) > 0.4) continue;
      got.push(s);
      FG.sky = clamp(s.sky * 1.1 + 0.2, 0.7, 1);
      const v = r.range(0.95, 1.35);
      for (let i = 0; i < 6; i++) {
        const u = i ? (i & 1 ? 1 : -1) * (0.15 + i * 0.12) : 0,
          x = s.x - s.out[1] * u - s.out[0] * 0.1 + r.g() * 0.08,
          z = s.z + s.out[0] * u - s.out[1] * 0.1 + r.g() * 0.08,
          y = HF.at(x, z);
        if (Math.abs(y - s.y) > 0.25) continue;
        const k = v * (1 - i * 0.1);
        crown(F, r, r.pick(kit.crowns), [x, y - 0.02, z], {
          s: k,
          h: k * r.range(0.8, 1.2),
          tint: 0.4,
          keep: 0.7,
          wide: 1.4,
          dry: 0.2,
          lean: [s.out[0] * 0.5, s.out[1] * 0.5],
        });
        N.crowns++;
      }
      if (s.drop > 1 && r() < 0.6) {
        let e = 0;
        while (e < 1 && HF.at(s.x + s.out[0] * (e + 0.1), s.z + s.out[1] * (e + 0.1)) > s.y - 0.15) e += 0.1;
        if (e < 1) {
          const x = s.x + s.out[0] * e,
            z = s.z + s.out[1] * e;
          hang(F, r, [x, HF.at(x, z), z], s.out, 0.45, { n: 12, H: HF.at, width: 0.2 });
          N.hangs++;
        }
      }
    }
    FG.sky = 1;
  }
  N.debris = scatter(RG, {
    HF,
    parent,
    lightAt,
    clear,
    skew: geo.skew,
    soil: (r, p, R, c, ax, g = HF) => soilPatch(r, g, p, R, c, 0.1, ax),
    treads,
    free: (t, d) => [...shrubs, ...falls].every((e) => d2(e.s, t) > d * d),
    shows: (x, y, z) => V.vis(x, y, z, 0.5),
    below: (st) =>
      heightField(pieces, box, HF.cs, (x, y, z) =>
        st.some((t) => Math.abs(x - t.x) < 3 && Math.abs(z - t.z) < 3 && y < t.y + 1.0 && y > t.y - 3),
      ),
  });
  N.rubble = rubble(RG, {
    HF,
    parent,
    lightAt,
    clear,
    sunAt,
    skew: geo.skew,
    avoid: (x, y, z, s) => shrubs.some((h) => Math.hypot(h.s.x - x, h.s.z - z) < s + 0.3 && Math.abs(h.s.y - y) < 2),
  });
  const common = { bake: false, detail: false, ownSun, cast: true, cull: 'back' };
  const out = [
    [FG, 'grass', { cull: 'none', amb: 0.65, spread: 0.15 }],
    [SG, 'shrubs', { cull: 'none', amb: 0.65065, spread: 0.15 }],
    [RG, 'stones'],
    [DG, 'soil'],
  ]
    .filter((p) => p[0].m)
    .map(([g, n, x]) => trim(g.piece('dress-' + n, { ...common, ...x })))
    .filter(Boolean)
    .map((P) => (p4 && P.name !== 'dress-soil' ? underCap(P) : P));
  N.tris = out.reduce((a, p) => a + p.idx.length / 3, 0);
  //
  const t0 = set.textures?.[0],
    own = t0?.data && t0.repeat && /chGrain/.test(set.wgsl || ''),
    lit = litter();
  const m = own && /vec2f\([^)]*\)\s*\/\s*([\d.]+)/.exec(set.wgsl);
  return {
    pieces: out,
    info,
    G,
    S,
    SH,
    HF,
    textures: [own ? t0 : { w: 1, h: 1, data: new Uint8Array(4).fill(128), repeat: true }, lit],
    wgsl: material(m ? +m[1] : 3.1),
  };
}
