//
//
import { clamp, sat, ss, ih, vn, fbm, rng } from './snoise.js';
import { woodOn, playedViews, woodField, inFrame } from './open-wood-field.js';
import { slopeTrees } from './open-wood-slope.js';
import { extendReach } from './corefar/reach.js';
import { NSINGLE, NCON } from './corefar/atlas.js';
import * as DR from '../terrain/dress/plan.js';
import * as AS from '../../world/geo/ascent.js';

const FS = 20,
  GS = 36;
export const WOOD = {
  fill: 1,
  grove: 5500,
  more: 6000,
  grovePx: 1.2,
  farPx: 0.7,
  maxPx: 9,
  stand: 170,
  meadow: 0.3,
  gold: 1,
  goldSize: 150,
  goldCore: 0.62,
  goldSoft: 0.9,
  bare: 1,
};
//
const BARE = [
  [-122, -130, 34, 62, 700],
  [-150, -205, 35, 30, 500],
  [78, -258, 42, 45, 1100, 1],
  [82, -340, 40, 55, 1000, 1],
];
//
const onCrag = (x, z) => ((x - 240) / 75) ** 2 + ((z + 105) / 65) ** 2 < 1 + 0.3 * vn(x / 30, z / 30, 940);
const held = new WeakMap();
const hostOf = (ctx) => ctx.engine || ctx;

function ground(ctx) {
  const T = ctx.terrain,
    Q = ctx.forest?.valley,
    W = ctx.works || {},
    L = ctx.layout;
  const G = T.surfaceAt || T.heightAt,
    B = T.baseHeightAt || T.heightAt;
  const huts = [W.anchors?.watchHut, W.hut?.center].filter(Boolean);
  const falls = (Array.isArray(T.falls) ? T.falls : []).filter((f) => f.lip);
  const slope = (x, z, e = 3) => Math.hypot(G(x + e, z) - G(x - e, z), G(x, z + e) - G(x, z - e)) / (2 * e);
  //
  const seat = (x, z, h, loose = 0) => {
    const y = G(x, z);
    if (!Number.isFinite(y)) return NaN;
    const sl = slope(x, z);
    if (sl > 1.15 + loose) return NaN;
    if (
      T.waterAt &&
      (T.waterAt(x, z) || T.waterAt(x + 3, z) || T.waterAt(x - 3, z) || T.waterAt(x, z + 3) || T.waterAt(x, z - 3))
    )
      return NaN;
    if (DR.riverK(z) > 0.1 && DR.waterEdge(x, z) < 5) return NaN;
    if (DR.inPlain(x, z) && y - DR.floorY(z) < 14 && DR.braidAt(x, z).d < 4) return NaN;
    if (DR.FALLS.length && DR.fallAt(x, z)[0] > 0.3) return NaN;
    for (const f of falls) if (Math.hypot(x - f.lip[0], z - f.lip[2]) < (f.poolRadius || 20) + 15) return NaN;
    const c = Q?.coverAt(x, z);
    if (c && c.w > 0.4 && (c.gravel > (loose > 0.4 ? 1.1 : 0.35) || c.ava > 0.4 || c.rock > 0.7 + loose)) return NaN;
    const tc = T.coverAt?.(x, z);
    if (tc && (tc.wet > 0.5 || tc.snow > 0.3 || (tc.rock > 0.75 && !loose))) return NaN;
    if (y > DR.treeline(x, z) + 40) return NaN;
    const t = { x, y, z, height: h };
    if (T.alpsDrop?.(t) || (T.farClaim?.(x, z) || 0) > 0.2 || (T.rockClaim?.(x, z) || 0) > 0.4) return NaN;
    if (T.farSeat && T.farSeat(t, y) === null) return NaN;
    if ((T.talusAt?.(x, z) || 0) > 0.4 || (T.p4gorge?.bareAt?.(x, z) || 0) > 0.5) return NaN;
    const sh = T.shelfRock?.topAt?.(x, z);
    if (sh != null && Math.abs(sh - y) > 1.5) return NaN;
    if (x < -60 && x > -2040) {
      AS.ascentAt(x, z, y);
      const a = AS.info;
      if (a.w > 0.3 && (a.wet > 0.3 || a.bed > 0.3 || a.chute > 0.5 || a.yard > 0.3 || a.drop > 0.5)) return NaN;
    }
    if (Math.abs(x) < 900 && Math.abs(z) < 900) {
      for (const p of huts) if (Math.hypot(x - p[0], z - p[2]) < 16) return NaN;
      if ((W.footprintAt?.(x, z) || 0) > 0.1) return NaN;
      const [s, lat] = L.trackProject(x, z),
        d = Math.abs(lat);
      if (s > L.TRACK_S_MIN + 1 && s < L.TRACK_S_MAX - 1) {
        const ry = L.trackPos(s)[1];
        if (!(s > 255 && y > ry + 14) && (d < 12 + 0.1 * Math.max(0, ry - y) || (d < 24 && y + h > ry - 6))) return NaN;
      }
      if (Q?.blocked && Q.blocked(x, B(x, z), z, h)) return NaN;
    }
    return y - 0.4 - 0.5 * Math.min(sl, 1.2);
  };
  return { G, seat };
}

//
function sight(ctx, views) {
  const L = ctx.layout,
    C = 8,
    half = 800,
    n = (2 * half) / C,
    top = new Float32Array(n * n).fill(1e9);
  for (const v of views) {
    const f = L.trainFrontS(v.t),
      pts = [];
    for (let s = f - 110; s <= f + 15; s += 10) pts.push(L.trackAt(s, 0, 3));
    for (let s = -210; s <= 200; s += 15) pts.push(L.trackAt(s, 0, -12));
    for (const p of pts) {
      const dx = p[0] - v.p[0],
        dz = p[2] - v.p[2],
        D = Math.hypot(dx, dz);
      if (D < 5) continue;
      for (let r = 0; r < D + 6; r += C * 0.7) {
        const u = Math.min(1, r / D),
          y = v.p[1] + (p[1] - v.p[1]) * u - 2,
          w = 6 + 10 * (1 - u);
        for (let o = -w; o <= w; o += C) {
          const i = Math.floor((v.p[0] + dx * u - (dz / D) * o + half) / C),
            j = Math.floor((v.p[2] + dz * u + (dx / D) * o + half) / C);
          if (i >= 0 && j >= 0 && i < n && j < n && y < top[j * n + i]) top[j * n + i] = y;
        }
      }
    }
  }
  return (x, z) => {
    const i = Math.floor((x + half) / C),
      j = Math.floor((z + half) / C);
    return i < 0 || j < 0 || i >= n || j >= n ? 1e9 : top[j * n + i];
  };
}

const LIVE = { larch: 1, fir: 1, spruce: 1, pine: 1 };
const isL = (D, i) => D[i * FS + 6] < 1;

//
function plan(ctx, F, nf, O = WOOD) {
  const t0 = performance.now(),
    views = playedViews(3).filter((v) => v.fov > 20 && v.t0 !== 4.5);
  const { G, seat } = ground(ctx),
    W = woodField(ctx, views, G),
    ceil = sight(ctx, views),
    Q = ctx.forest?.valley;
  const { K, C, n } = W,
    R = rng(4711);
  const st = { views: views.length };
  //
  const near = (ctx.forest.trees || []).filter((t) => !t.skip && LIVE[t.species] && t.height > 4 && !t.scrub);
  const cnt = new Float32Array(K),
    gold = new Float32Array(K),
    nr = new Float32Array(K),
    hs = new Float32Array(K);
  const src = Array.from({ length: K }, () => null);
  const put = (x, z, h, l, ref, isN) => {
    const k = W.cell(x, z);
    if (k < 0) return;
    cnt[k]++;
    hs[k] += h;
    if (l) gold[k]++;
    if (isN) nr[k]++;
    (src[k] ||= []).push(ref);
  };
  near.forEach((t, i) => put(t.x, t.z, t.height, t.species === 'larch', -1 - i, 1));
  for (let i = 0; i < nf; i++) {
    const o = i * FS;
    if (F[o + 3] > 4) put(F[o], F[o + 2], F[o + 3], F[o + 6] < 1, i, 0);
  }
  const blurK = (A, r) => {
    const o = new Float32Array(K);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let b = -r; b <= r; b++)
          for (let a = -r; a <= r; a++) {
            const u = i + a,
              v = j + b;
            if (u >= 0 && v >= 0 && u < n && v < n) s += A[v * n + u];
          }
        o[j * n + i] = s;
      }
    return o;
  };
  const c1 = blurK(cnt, 1),
    g1 = blurK(gold, 1),
    n1 = blurK(nr, 1),
    h1 = blurK(hs, 1),
    c3 = blurK(cnt, 3),
    g3 = blurK(gold, 3),
    n3 = blurK(nr, 3);
  //
  const occ = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const mark = (x, z) => {
    const k = key(Math.floor(x / 5), Math.floor(z / 5));
    let l = occ.get(k);
    if (!l) occ.set(k, (l = []));
    l.push(x, z);
  };
  const free = (x, z, r) => {
    const i = Math.floor(x / 5),
      j = Math.floor(z / 5);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = occ.get(key(i + a, j + b));
        if (l) for (let q = 0; q < l.length; q += 2) if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < r * r) return false;
      }
    return true;
  };
  //
  const standAt = (x, z) => fbm(x / O.stand, z / O.stand, 3, 911) + 0.25 * vn(x / 40, z / 40, 912);
  const cells = [],
    ha = (C * C) / 1e4;
  let want = 0,
    wsum = 0,
    base = 0,
    area = 0,
    g0 = 0;
  const wt = new Float32Array(K),
    samp = [];
  for (let k = 0; k < K; k++)
    if (W.bits[k] && W.px[k] >= O.farPx && W.px[k] <= O.maxPx && c1[k] > 0) {
      cells.push(k);
      wt[k] = standAt(W.P[k * 3], W.P[k * 3 + 2]);
      if (cnt[k] > 0) samp.push(wt[k]);
    }
  samp.sort((a, b) => a - b);
  const th = samp[Math.floor(samp.length * O.meadow)] ?? 0;
  for (const k of cells) {
    const need = cnt[k] * Math.max(0, W.grow[k] - 1) * O.fill;
    base += cnt[k];
    g0 += gold[k];
    area += W.grow[k];
    want += need;
    const den = (cnt[k] * 0.5 + c1[k] / 18) / ha;
    wt[k] =
      ss(th - 0.08, th + 0.25, wt[k]) *
      ss(70, 180, den) *
      (cnt[k] * 0.6 + (c1[k] / 9) * 0.4) *
      Math.max(0, W.grow[k] - 1);
    wsum += wt[k];
  }
  const inSet = new Uint8Array(K);
  for (const k of cells) inSet[k] = 1;
  for (const t of near) if (inSet[W.cell(t.x, t.z)]) mark(t.x, t.z);
  for (let i = 0; i < nf; i++) if (inSet[W.cell(F[i * FS], F[i * FS + 2])]) mark(F[i * FS], F[i * FS + 2]);
  const add = [],
    o3 = [0, 0, 0];
  const refAt = (r) =>
    r >= 0
      ? [F[r * FS], F[r * FS + 2], F[r * FS + 3], isL(F, r)]
      : ((t) => [t.x, t.z, t.height, t.species === 'larch'])(near[-1 - r]);
  const pickRef = (k, l, rad = 2) => {
    const i = k % n,
      j = (k / n) | 0;
    for (let r = 0; r <= rad; r++)
      for (let tries = 0; tries < (r ? 8 : 1); tries++) {
        const u = i + (r ? Math.floor(R() * (2 * r + 1)) - r : 0),
          v = j + (r ? Math.floor(R() * (2 * r + 1)) - r : 0),
          L = u >= 0 && v >= 0 && u < n && v < n ? src[v * n + u] : null;
        if (!L) continue;
        for (let q = 0; q < 6; q++) {
          const ref = L[(R() * L.length) | 0];
          if (l === undefined || refAt(ref)[3] === l) return ref;
        }
      }
    return null;
  };
  let debt = 0;
  const plant = (k, x, z, h, l, loose, ref) => {
    const y = seat(x, z, h, loose);
    if (y !== y) return false;
    W.off(x, z, o3);
    const lim = ceil(x + o3[0], z + o3[2]) - (y + o3[1]);
    if (lim < h) {
      if (lim < Math.max(6, h * 0.55)) return false;
      h = lim;
    }
    mark(x, z);
    add.push({ x, y, z, h, l: l && !onCrag(x, z), k, ref, u: R() });
    return true;
  };
  want = Math.min(want, base * Math.max(0, area / Math.max(1, cells.length) - 1) * O.fill);
  const gain = wsum > 0 ? (1.15 * want) / wsum : 0;
  //
  const left = new Float32Array(K);
  for (let pass = 0; pass < 3; pass++) {
    if (pass === 2) {
      const rest = want - add.length;
      if (rest <= 0) break;
      for (const k of cells) left[k] = Math.min((1.2 * rest * wt[k]) / wsum, cnt[k] * 0.4);
    }
    for (const k of cells) {
      if (add.length >= want) break;
      let m = pass
        ? left[k]
        : Math.min(wt[k] * gain, Math.min(420 * W.grow[k] * ha, cnt[k] * (1 + 1.6 * (W.grow[k] - 1)) + 6) - cnt[k]);
      left[k] = pass ? 0 : Math.max(0, wt[k] * gain - m);
      m = Math.floor(m + R());
      if (m <= 0) continue;
      const share = c1[k] > 4 ? g1[k] / c1[k] : c3[k] ? g3[k] / c3[k] : 0.3,
        hm = c1[k] ? h1[k] / c1[k] : 16,
        gap = clamp((C / Math.sqrt(cnt[k] + m)) * 0.55, 1.6, 4.5);
      let miss = 0,
        gx = 0,
        gz = 0,
        gh = hm,
        gl = false,
        run = 0;
      for (let q = 0; q < m; q++) {
        const p = clamp(share + clamp(debt * 0.01, -0.2, 0.2) * (share > 0.02 ? 1 : 0.2), 0, 1);
        let done = false;
        for (let a = 0; a < 5 && !done; a++) {
          const ref = pickRef(k, undefined, 1);
          let x,
            z,
            h = hm;
          if (run > 0 && a < 2) {
            const an = R() * 6.283,
              d = gap * (1 + 1.6 * R());
            x = gx + Math.cos(an) * d;
            z = gz + Math.sin(an) * d;
            h = gh;
          } else if (ref !== null && a < 3) {
            const r = refAt(ref),
              an = R() * 6.283,
              d = gap + R() * (6 + a * 4);
            x = r[0] + Math.cos(an) * d;
            z = r[1] + Math.sin(an) * d;
            h = r[2];
            if (W.cell(x, z) !== k && a < 2) {
              x = W.cx(k) + (R() - 0.5) * C;
              z = W.cz(k) + (R() - 0.5) * C;
            }
          } else {
            x = W.cx(k) + (R() - 0.5) * C;
            z = W.cz(k) + (R() - 0.5) * C;
          }
          if (!free(x, z, gap)) continue;
          const h0 = h;
          h = clamp(Math.max(h, hm * 0.7) * (0.85 + 0.25 * R()), 7, 30);
          //
          const l =
            run > 0 && a < 2 && R() < 0.85 && Math.abs(debt) < 40
              ? gl
              : sat(0.5 + 1.6 * vn(x / 28, z / 28, 913) + (R() - 0.5) * 0.5) < p;
          done = plant(k, x, z, h, l, a > 2 ? 0.25 : 0, ref);
          if (done) {
            debt += share - (l ? 1 : 0);
            if (run > 0) run--;
            else {
              gx = x;
              gz = z;
              gh = h0;
              gl = l;
              run = 2 + ((R() * 5) | 0);
            }
          }
        }
        if (!done) {
          miss++;
          run = 0;
        }
      }
      if (pass < 2 && miss) {
        const i = k % n,
          j = (k / n) | 0,
          nb = [];
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const q = (j + b) * n + i + a;
            if ((a || b) && q >= 0 && q < K && inSet[q] && wt[q] > 0 && cnt[q] / ha > 120) nb.push(q);
          }
        for (const q of nb) left[q] += miss / nb.length;
      }
    }
  }
  //
  if (O.bare > 0)
    for (const [bx, bz, rx, rz, per, bank] of BARE) {
      let have = 0;
      for (const t of near) if (((t.x - bx) / rx) ** 2 + ((t.z - bz) / rz) ** 2 < 1) have++;
      const m = Math.max(0, Math.round((per * O.bare * Math.PI * rx * rz) / 1e4 - have));
      let got = 0;
      for (let q = 0; q < m * 6 && got < m; q++) {
        const x = bx + (R() * 2 - 1) * rx,
          z = bz + (R() * 2 - 1) * rz,
          e = ((x - bx) / rx) ** 2 + ((z - bz) / rz) ** 2,
          k = W.cell(x, z);
        if (
          k < 0 ||
          e > 1 + 0.3 * vn(x / 20, z / 20, 914) ||
          vn(x / 22, z / 22, 915) < (bank ? -0.6 : -0.45) ||
          !free(x, z, bank ? 1.7 : 2.4)
        )
          continue;
        const share = bank ? (c1[k] > 4 ? g1[k] / c1[k] : 0) : c3[k] ? g3[k] / c3[k] : 0.3,
          l = sat(0.5 + 1.4 * vn(x / 30, z / 30, 916) + (R() - 0.5) * 0.4) < share * 0.8;
        if (
          plant(
            k,
            x,
            z,
            (bank ? 11 + 12 * R() + 3 * vn(x / 18, z / 18, 919) : 13 + 9 * R()) * (1.1 - 0.3 * e),
            l,
            bank ? 0.5 : 0.35,
            pickRef(k, undefined, 3),
          )
        ) {
          got++;
          add.at(-1).bare = bank ? 2 : 1;
        }
      }
    }
  if (O.bare > 0)
    for (const t of slopeTrees(ctx, G, near)) {
      t.k = W.cell(t.x, t.z);
      if (t.k >= 0) add.push(t);
    }
  //
  const share = (k) => (c1[k] > 3 ? n1[k] / c1[k] : c3[k] ? n3[k] / c3[k] : 0);
  const cand = add.filter((t) => t.bare || (t.ref !== null ? t.ref < 0 : t.u < share(t.k)));
  const isC = new Set(cand),
    pri = (t) => clamp(0.6 + 0.25 * W.px[t.k], 0.7, 1.5) * (W.bits[t.k] === 32 ? 0.6 : 1);
  let tot = 0;
  for (const t of cand) tot += t.bare ? 0 : pri(t);
  const keep = O.grove / Math.max(1, tot);
  //
  const heavy = playedViews(3).filter((v) => v.t0 === 4.5),
    hb = views.reduce((b, v) => (v.t0 === 24.7 ? b | (1 << v.i) : b), 0),
    w2 = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const X = W.P[k * 3],
      Y = W.P[k * 3 + 1] + 8,
      Z = W.P[k * 3 + 2];
    let f = 1;
    for (const v of heavy) {
      const d = inFrame(v, X, Y, Z, 40, 0.15);
      if (d) f = Math.min(f, d < 350 ? 0.15 : 0.5);
    }
    if (W.bits[k] & hb) f = Math.min(f, 0.6);
    w2[k] = f * (1 - 0.6 * ss(4, 9, W.px[k]));
  }
  const extra = (t) => (t.u - keep * pri(t)) / Math.max(1e-3, 1 - keep * pri(t));
  let tot2 = 0;
  for (const t of cand) if (!t.bare && t.u >= keep * pri(t)) tot2 += w2[t.k];
  const keep2 = O.more / Math.max(1, tot2);
  let ng = 0,
    w = 0,
    cut = 0;
  for (const t of add) {
    if (isC.has(t)) {
      //
      if (t.bare || t.u < keep * pri(t) || extra(t) < keep2 * w2[t.k]) {
        t.g = 1;
        ng++;
      } else if (W.px[t.k] > O.grovePx) {
        cut++;
        continue;
      }
    }
    add[w++] = t;
  }
  add.length = w;
  st.cut = cut;
  //
  const fl = [];
  for (let i = 0; i < nf; i++) {
    const q = i * FS;
    if (F[q + 18] < 0.25 && F[q + 6] < 3)
      fl.push({
        x: F[q],
        y: F[q + 1],
        z: F[q + 2],
        h: F[q + 3],
        l: F[q + 6] < 1,
        lit: 1 - F[q + 7],
        set: (l) => recolor(F, q, l),
      });
  }
  for (const t of add)
    if (!t.g)
      fl.push({
        x: t.x,
        y: t.y,
        z: t.z,
        h: t.h,
        l: t.l,
        lit: 0.6,
        set: (l) => {
          t.l = l;
        },
      });
  st.gatherFar = gather(ctx, W, views, fl, O);
  const filled = add.filter((t) => !t.bare).length,
    A0 = cells.length * ha,
    A1 = area * ha;
  let n0 = 0;
  for (const k of cells) n0 += nr[k];
  st.nearPerHa = [n0 / A0, n0 / A1, (n0 + ng) / A1].map((v) => +v.toFixed(1));
  st.slope = add.filter((t) => t.bare === 3).length;
  Object.assign(st, {
    cells: cells.length,
    ha0: +A0.toFixed(1),
    ha1: +A1.toFixed(1),
    stretch: +(A1 / A0).toFixed(2),
    trees: base,
    perHa0: +(base / A0).toFixed(1),
    perHaThin: +(base / A1).toFixed(1),
    perHa1: +((base + filled) / A1).toFixed(1),
    perHaAll: +((base + add.length) / A1).toFixed(1),
    want: Math.round(want),
    filled,
    bare: add.length - filled,
    grove: ng,
    far: add.length - ng,
    gold0: +(g0 / base).toFixed(3),
    goldAdd: +(add.filter((t) => t.l).length / Math.max(1, add.length)).toFixed(3),
    ms: Math.round(performance.now() - t0),
  });
  return { W, views, add, st };
}

//
function gather(ctx, W, views, list, O = WOOD) {
  views = views.filter((v) => Math.abs(v.t0 - 18.5) < 0.1);
  if (!views.length || !(O.gold > 0)) return null;
  const Q = ctx.forest?.valley,
    bit = 1 << views[0].i,
    items = [],
    o = [0, 0, 0],
    v = views[1] || views[0],
    sz = O.goldSize;
  for (const t of list) {
    const k = W.cell(t.x, t.z);
    if (k < 0 || !(W.bits[k] & bit) || onCrag(t.x, t.z)) continue;
    W.off(t.x, t.z, o);
    const X = t.x + o[0],
      Y = t.y + o[1] + t.h * 0.6,
      Z = t.z + o[2];
    let d = 0;
    for (const c of views) {
      d = inFrame(c, X, Y, Z, 10, 0.05);
      if (d) break;
    }
    if (!d || d > 1400) continue;
    const q = v.proj(X, Y, Z);
    if (!q) continue;
    items.push({ t, X, Y, Z, q });
  }
  const S = 40,
    grid = new Map(),
    gk = (i, j) => (i + 2048) * 4096 + j + 2048;
  for (const e of items) {
    const k = gk(Math.floor(e.X / S), Math.floor(e.Z / S));
    let g = grid.get(k);
    if (!g) grid.set(k, (g = [0, 0, 0]));
    g[0]++;
    if (e.t.l) g[1]++;
    g[2] += e.t.lit;
  }
  const memo = new Map();
  const at = (i, j) => {
    const k = gk(i, j);
    let m = memo.get(k);
    if (!m) {
      let a = 0,
        b = 0,
        c = 0;
      for (let u = -1; u <= 1; u++)
        for (let w = -1; w <= 1; w++) {
          const g = grid.get(gk(i + u, j + w));
          if (g) {
            const f = u || w ? 1 : 2;
            a += g[0] * f;
            b += g[1] * f;
            c += g[2] * f;
          }
        }
      memo.set(k, (m = [b / Math.max(1, a), c / Math.max(1, a)]));
    }
    return m;
  };
  const around = (x, z) => {
    const fx = x / S - 0.5,
      fz = z / S - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      w = fz - j,
      a = at(i, j),
      b = at(i + 1, j),
      c = at(i, j + 1),
      d = at(i + 1, j + 1);
    return [0, 1].map((n) => (a[n] * (1 - u) + b[n] * u) * (1 - w) + (c[n] * (1 - u) + d[n] * u) * w);
  };
  const parts = new Map(),
    ca = Math.cos(v.az),
    sa = Math.sin(v.az);
  items.forEach((e, i) => {
    const dx = e.X - v.p[0],
      dz = e.Z - v.p[2],
      al = dx * ca + dz * sa,
      ac = -dx * sa + dz * ca,
      [sh, lit] = around(e.X, e.Z);
    //
    e.s =
      sh * 1.6 +
      0.5 * fbm(ac / sz, (al * 0.55 + e.Y) / sz, 2, 931) +
      0.5 * lit +
      0.1 * e.t.lit -
      0.5 * (Q?.darkAt?.(e.t.x, e.t.z) || 0) +
      0.12 * vn(e.X / 35, e.Z / 35, 932);
    //
    e.u = clamp(
      0.5 + 0.4 * vn(e.X / 11, e.Z / 11, 936) + 0.75 * (ih(i, 7, 933) - 0.5) + (e.t.l ? -0.08 : 0.02),
      0.01,
      0.99,
    );
    e.i = i;
    const j = 0.15 * vn(e.X / 80, e.Z / 80, 935),
      key = clamp(Math.floor((e.q.x + 1 + j) * 1.5), 0, 2) * 4 + clamp(Math.floor((e.q.y + 0.2 + j) * 2.5), 0, 3);
    let L = parts.get(key);
    if (!L) parts.set(key, (L = []));
    L.push(e);
  });
  let moved = 0,
    gold = 0;
  for (const L of parts.values()) {
    const want = L.reduce((s, e) => s + (e.t.l ? 1 : 0), 0);
    gold += want;
    if (!want) continue;
    L.sort((a, b) => b.s - a.s || a.i - b.i);
    //
    const core = Math.min(0.95, Math.max(O.goldCore, (1.3 * want) / L.length)),
      reach = (r) => (want / core) * r;
    const key = (e, r, w) => e.u - core * (1 - ss(w * (1 - O.goldSoft * 0.5), w * (1 + O.goldSoft), r));
    let lo = 0.5,
      hi = 6;
    for (let n = 0; n < 12; n++) {
      const m = (lo + hi) / 2,
        w = reach(m);
      let c = 0;
      for (let r = 0; r < L.length; r++) if (key(L[r], r, w) < 0) c++;
      if (c < want) lo = m;
      else hi = m;
    }
    const w = reach((lo + hi) / 2);
    L.forEach((e, r) => {
      e.k = key(e, r, w) + (0.3 * r) / L.length;
    });
    L.sort((a, b) => a.k - b.k || a.i - b.i);
    L.forEach((e, r) => {
      const l = r < want;
      if (l !== e.t.l && ih(e.i, 9, 934) < O.gold) {
        e.t.set(l);
        moved++;
      }
    });
  }
  return { seen: items.length, gold, moved };
}
function recolor(F, q, l) {
  const tile = F[q + 13],
    hue = F[q + 6] % 1,
    u = F[q + 5],
    v = (tile % 32) % NCON,
    rest = tile - (tile % 32);
  F[q + 13] = rest + v + (l ? NCON : 0);
  F[q + 6] = l ? clamp(0.25 + 0.45 * u, 0, 0.98) : 1 + (u < 0.5 ? 0 : 1) + clamp(hue, 0.05, 0.95);
}

//
export function woodFar(ctx, r, all, E) {
  if (!woodOn(ctx) || !ctx.forest?.trees) return r;
  try {
    const nf = r.idx ? r.idx.length : r.n;
    if (nf < 100) return r;
    const F = r.data.slice(0, nf * FS);
    const P = plan(ctx, F, nf);
    held.set(hostOf(ctx), P);
    const { W } = P,
      R = rng(977);
    //
    const don = [new Map(), new Map()],
      pool = [[], []];
    for (let i = 0; i < nf; i++) {
      const q = i * FS;
      if (F[q + 18] > 0.25 || F[q + 3] < 6) continue;
      const l = F[q + 6] < 1 ? 0 : 1,
        k = Math.floor(F[q] / 120) * 4096 + Math.floor(F[q + 2] / 120);
      let a = don[l].get(k);
      if (!a) don[l].set(k, (a = []));
      a.push(i);
      if (i % 7 === 0) pool[l].push(i);
    }
    const donor = (x, z, l) => {
      const c = l ? 0 : 1,
        i = Math.floor(x / 120),
        j = Math.floor(z / 120);
      for (let d = 0; d < 6; d++)
        for (let a = -d; a <= d; a++)
          for (let b = -d; b <= d; b++) {
            if (Math.max(Math.abs(a), Math.abs(b)) !== d) continue;
            const L = don[c].get((i + a) * 4096 + j + b);
            if (L) return L[(R() * L.length) | 0];
          }
      return pool[c][(R() * pool[c].length) | 0];
    };
    const rows = [];
    const row = (x, y, z, h, l, rad) => {
      const d = donor(x, z, l);
      if (d === undefined) return;
      const o = F.slice(d * FS, d * FS + FS),
        k = h / o[3];
      o[0] = x;
      o[1] = y;
      o[2] = z;
      o[3] = h;
      o[4] = rad || o[4] * Math.pow(k, 0.7);
      o[5] = Math.min(0.999, R());
      if (o[13] >= 64 && R() < 0.7) o[13] = (l ? NCON : 0) + [2, 6, 4, 0][(R() * 4) | 0];
      if (R() < 0.5) o[13] ^= 32;
      o[7] = clamp(o[7] + 0.05, 0, 0.97);
      o[11] = Math.min(1, o[11] + 0.1);
      rows.push(o);
    };
    for (const t of P.add) if (!t.g) row(t.x, t.y - 0.5, t.z, t.h, t.l);
    //
    let back = 0,
      ext = 0;
    if (all?.length > nf) {
      const ck = (x, z) => (Math.floor(x / 2) + 8192) * 16384 + Math.floor(z / 2) + 8192,
        have = new Set();
      for (let i = 0; i < nf; i++) have.add(ck(F[i * FS], F[i * FS + 2]));
      const kept = (x, z) => {
        for (let a = -1; a <= 1; a += 2)
          for (let b = -1; b <= 1; b += 2) if (have.has(ck(x + a * 0.1, z + b * 0.1))) return true;
        return false;
      };
      const list = [],
        o = [0, 0, 0];
      for (const t of all) {
        const k = W.cell(t.x, t.z);
        if (k < 0 || !W.bits[k]) continue;
        W.off(t.x, t.z, o);
        list.push({ t, x: t.x + o[0], y: t.y + o[1], z: t.z + o[2], vis: 0, kept: kept(t.x, t.z) });
      }
      for (const v of P.views.filter((_, i) => i % 3 === 1)) {
        const span = Math.atan(v.tw) + 0.1,
          NB = Math.ceil((2 * span) / 0.005),
          hor = new Float32Array(NB).fill(-9),
          L = [];
        for (const e of list) {
          const dx = e.x - v.p[0],
            dz = e.z - v.p[2];
          let a = Math.atan2(dz, dx) - v.az;
          a -= 6.283185 * Math.round(a / 6.283185);
          if (Math.abs(a) < span) {
            e.d = Math.max(1, Math.hypot(dx, dz));
            e.b = Math.min(NB - 1, ((a + span) / 0.005) | 0);
            L.push(e);
          }
        }
        L.sort((a, b) => a.d - b.d);
        for (const e of L) {
          const y = e.y - v.p[1],
            h = e.t.height;
          if ((y + h) / e.d > hor[e.b] - 0.002) e.vis = 1;
          const occ = (y + h * 0.5) / e.d,
            w = Math.min(12, Math.round(((e.t.radius || 3) * 0.5) / e.d / 0.005));
          for (let q = Math.max(0, e.b - w); q <= Math.min(NB - 1, e.b + w); q++) if (occ > hor[q]) hor[q] = occ;
        }
      }
      for (const e of list)
        if (e.vis && !e.kept) {
          row(e.t.x, e.t.y, e.t.z, e.t.height, e.t.species === 'larch', e.t.radius);
          back++;
        }
    }
    //
    const more = extendReach(ctx, all || [], { shots: r.shots || E?.shots }, { reach: 1 }, P.views);
    for (const t of more) {
      row(t.x, t.y, t.z, t.height, t.species === 'larch', t.radius);
      if (rows.length) {
        const o = rows.at(-1);
        o[13] = (t.species === 'larch' ? NCON : 0) + 64 + NSINGLE + 2 + ((R() * 4) | 0);
      }
      ext++;
    }
    P.st.back = back;
    P.st.reach = ext;
    //
    const tiles = new Map();
    for (const o of rows) {
      const k = Math.floor(o[0] / 300) * 4096 + Math.floor(o[2] / 300);
      let a = tiles.get(k);
      if (!a) tiles.set(k, (a = []));
      a.push(o);
    }
    const D = new Float32Array((nf + rows.length) * FS);
    D.set(F.subarray(0, nf * FS));
    const chunks = r.chunks.slice();
    let at = nf;
    for (const a of tiles.values()) {
      const c = { start: at, n: a.length, m: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
      for (const o of a) {
        D.set(o, at++ * FS);
        for (let i = 0; i < 3; i++) {
          c.lo[i] = Math.min(c.lo[i], o[i] - (i === 1 ? 2 : 20));
          c.hi[i] = Math.max(c.hi[i], o[i] + (i === 1 ? o[3] + 2 : 20));
        }
      }
      chunks.push(c);
    }
    ctx.forest.wood = P.st;
    return { ...r, data: D, chunks, idx: { length: at } };
  } catch (e) {
    console.warn('wood:', e?.stack || e);
    return r;
  }
}

//
export function woodGrove(ctx, trees, F, RAD, ok) {
  const P = held.get(hostOf(ctx));
  if (!P) return null;
  held.delete(hostOf(ctx));
  try {
    const n0 = trees.length,
      R = rng(613),
      don = [new Map(), new Map()],
      pool = [[], []];
    const ck = (i, j) => i * 4096 + j;
    for (let i = 0; i < n0; i++) {
      const t = trees[i],
        q = i * GS,
        kind = F[q + 15];
      if (kind > 1 || !ok(i) || t.hero || t.ruler || F[q + 3] < 5) continue;
      const k = ck(Math.floor(t.x / 60), Math.floor(t.z / 60));
      let a = don[kind].get(k);
      if (!a) don[kind].set(k, (a = []));
      a.push(i);
      pool[kind].push(i);
    }
    if (!pool[0].length || !pool[1].length) return null;
    const donor = (x, z, c, h) => {
      const i = Math.floor(x / 60),
        j = Math.floor(z / 60);
      let best = -1,
        bs = 1e9;
      for (let d = 0; d < 5 && best < 0; d++)
        for (let a = -d; a <= d; a++)
          for (let b = -d; b <= d; b++) {
            if (Math.max(Math.abs(a), Math.abs(b)) !== d) continue;
            const L = don[c].get(ck(i + a, j + b));
            if (!L) continue;
            for (let s = 0; s < 4; s++) {
              const m = L[(R() * L.length) | 0],
                e = Math.abs(Math.log(F[m * GS + 3] / h)) + R() * 0.3;
              if (e < bs) {
                bs = e;
                best = m;
              }
            }
          }
      if (best < 0)
        for (let s = 0; s < 12; s++) {
          const m = pool[c][(R() * pool[c].length) | 0],
            e = Math.abs(Math.log(F[m * GS + 3] / h));
          if (e < bs) {
            bs = e;
            best = m;
          }
        }
      return best;
    };
    const mine = P.add.filter((t) => t.g),
      N = n0 + mine.length,
      O = new Float32Array(N * GS),
      RR = new Float32Array(N),
      cw = new Map();
    O.set(F.subarray(0, n0 * GS));
    RR.set(RAD.subarray(0, n0));
    //
    const body = (q, d, h, at) => {
      const s = d * GS,
        k = h / F[s + 3];
      for (const i of [4, 5, 6]) O[q + i] = F[s + i] * k;
      for (const i of [3, 7, 8, 9, 10, 11, 12, 13, 14, 15, 19, 22, 23, 27]) O[q + i] = F[s + i];
      O[q + 3] = h;
      for (const i of [16, 17, 18, 20, 21, 24, 25, 26, 28, 29, 30, 31, 32, 33, 34, 35]) O[q + i] = F[at + i];
      return RR[d] * k;
    };
    const from = new Int32Array(mine.length);
    //
    const full = pool.map((L) =>
      L.filter(
        (i) =>
          F[i * GS] < 0 &&
          F[i * GS + 3] > 7 &&
          F[i * GS + 3] < 24 &&
          F[i * GS + 6] / F[i * GS + 3] > 0.22 &&
          F[i * GS + 10] < 0.15,
      ),
    );
    mine.forEach((t, m) => {
      const q = (n0 + m) * GS,
        c = t.l ? 0 : 1,
        d = t.bare === 3 && full[c].length ? full[c][(R() * full[c].length) | 0] : donor(t.x, t.z, c, t.h),
        at = donor(t.x, t.z, c, t.h);
      const near = Math.hypot(F[at * GS] - t.x, F[at * GS + 2] - t.z) < 80 ? at : d;
      from[m] = near;
      RR[n0 + m] = body(q, d, t.h, near * GS);
      O[q] = t.x;
      O[q + 1] = t.y;
      O[q + 2] = t.z;
      O[q + 22] = 1 + Math.floor(R() * 254) + 0.02 + 0.96 * R();
      O[q + 23] = R();
      if (t.bare === 3) {
        O[q + 8] *= 0.4;
        O[q + 9] *= 0.4;
        for (let i = 16; i < 19; i++) O[q + i] = 0.55 + 0.15 * (i - 16);
        O[q + 31] = 0.4;
      }
      if (t.bare === 2) {
        for (const i of [4, 5, 6]) O[q + i] *= 1.2;
        RR[n0 + m] *= 1.2;
      }
      const g = (c ? 0.94 : 1.0) + 0.12 * R();
      for (let i = 12; i < 15; i++) O[q + i] *= g;
      if (!t.bare) O[q + 31] = Math.min(1, O[q + 31] + 0.1);
      else {
        for (let i = 16; i < 19; i++) O[q + i] = Math.max(O[q + i], 0.35 + 0.2 * (i - 16));
        O[q + 20] = Math.max(O[q + 20], 0.6);
      }
      const k = (F[near * GS + 15] === c || !(trees[near].cwk > 0) || !(trees[d].cwk > 0) ? trees[near] : trees[d]).cwk;
      if (k > 0) cw.set(n0 + m, k);
    });
    const list = [];
    for (let i = 0; i < N; i++) {
      const q = i * GS,
        t = trees[i];
      if (
        O[q + 15] > 1 ||
        (t && (t.hero || t.ruler || t.kind || t.host || t.species === 'pine' || t.cls === 'veteran'))
      )
        continue;
      const x = O[q],
        y = O[q + 1],
        z = O[q + 2],
        h = O[q + 3];
      list.push({
        x,
        y,
        z,
        h,
        l: O[q + 15] < 0.5,
        lit: 0.5 * (O[q + 17] + O[q + 18]) + 0.4 * O[q + 30],
        set: (l) => {
          const keep = O.slice(q, q + GS),
            d = donor(x, z, l ? 0 : 1, h),
            at = i < n0 ? i : from[i - n0];
          RR[i] = body(q, d, h, at * GS);
          for (const c of [16, 17, 18, 20, 31]) O[q + c] = keep[c];
          if (trees[at].cwk > 0 && trees[d].cwk > 0) cw.set(i, trees[d].cwk);
          if (l) {
            const g = 0.92 + 0.12 * R() + 0.08 * vn(x / 25, z / 25, 937);
            for (let c = 12; c < 15; c++) O[q + c] *= g;
          }
        },
      });
    }
    P.st.gather = gather(ctx, P.W, P.views, list);
    O.woodLook = cw;
    P.st.groveDrawn = mine.length;
    return { F: O, RAD: RR, R0: RAD, N };
  } catch (e) {
    console.warn('wood:', e?.stack || e);
    return null;
  }
}
