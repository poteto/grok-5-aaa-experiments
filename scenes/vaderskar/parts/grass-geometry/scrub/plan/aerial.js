import M from '../models.js';
import { plant } from '../place.js';

export const AERIAL_SCRUB = { on: true, thin: 0.95, gap: 26 };

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const e8 = (v) => (sat(v) * 255 + 0.5) | 0;

function rng(s) {
  let q = (Math.imul(s | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    q = (q + 0x6d2b79f5) >>> 0;
    let t = q;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash01 = (x, z) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

function keepAt(F, x, z) {
  const k = F.idx(x, z);
  if (k < 0 || F.W[k] <= 0) return 1;
  const w = F.W[k],
    belt = F.BARE[k];
  const hol = (F.h1[k] - Math.max(F.H[k], 0)) / 0.12;
  const pocket = ss(
    0.4,
    1.2,
    0.6 * Math.max(-2, Math.min(2, hol)) + 0.9 * F.fbm(x / 5, z / 5, 12) + 0.5 * F.fbm(x / 14, z / 14, 11) - 0.2,
  );
  const yard = ss(12, 4, F.dB[k]);
  const foot = F.RK[k] ? ss(1.6, 0.4, F.dSoil[k]) * 0.6 : 0.5;
  const hold = Math.max(F.SEAM[k], pocket, yard * 0.8, foot);
  let keep = 1 - AERIAL_SCRUB.thin * Math.max(belt, F.RK[k] ? 0.6 : 0.3) * (1 - hold);
  keep *= 1 - F.CUT[k];
  keep *= 1 - Math.max(F.TREAD[k], 0.8 * F.VERGE[k]);
  return mix(1, keep, w);
}

export function aerialPlan(plan, src, opts = {}) {
  const S = (src.ground && src.ground.stage) || globalThis.__vkStage,
    F = S && S.aerialGround;
  if (F && F.settle) F.settle();
  if (!AERIAL_SCRUB.on || !F || !F.W || !F.SEAM || !F.BARE || !F.VERGE || !F.dRock || !F.fbm || opts.raw) return plan;
  try {
    if (src.ground && src.layout) regroup(plan, F, S, src, opts);
  } catch (e) {
    console.warn('aerial scrub: ' + e.message);
  }
  let later = false;
  try {
    later = thinCover(plan, F, src);
  } catch (e) {
    console.warn('aerial scrub cover: ' + e.message);
  }
  if (!later && F.release) F.release();
  return plan;
}

function thinCover(plan, F, src) {
  const gs = plan.grids.slice(0, 2),
    size = F.n * F.cell;
  const at0 = plan.at;
  plan.at = (x, z, out = {}) => {
    at0(x, z, out);
    if (F.SEAM && (out.cover > 0 || out.herbs > 0)) {
      const k = keepAt(F, x, z);
      out.cover *= k;
      out.herbs *= k;
    }
    return out;
  };
  const Q = src.device && src.device.queue;
  if (!Q || !Q.writeTexture) return false;
  let W = 0,
    H = 0;
  const off = gs.map((g) => {
    const o = W;
    W += g.w;
    H = Math.max(H, g.h);
    return o;
  });
  const own = Object.prototype.hasOwnProperty.call(Q, 'writeTexture'),
    orig = Q.writeTexture;
  const restore = () => {
    if (Q.writeTexture !== hook) return;
    if (own) Q.writeTexture = orig;
    else delete Q.writeTexture;
  };
  const hook = function (dst, data, lay, ext, ...rest) {
    if (data instanceof Uint8Array && data.length === W * H * 4 && lay && lay.bytesPerRow === W * 4) {
      restore();
      try {
        const D = data.slice();
        gs.forEach((g, gi) => {
          const i0 = Math.max(0, Math.floor((F.x0 - g.x0) / g.cell)),
            i1 = Math.min(g.w, Math.ceil((F.x0 + size - g.x0) / g.cell));
          const j0 = Math.max(0, Math.floor((F.z0 - g.z0) / g.cell)),
            j1 = Math.min(g.h, Math.ceil((F.z0 + size - g.z0) / g.cell));
          for (let j = j0; j < j1; j++)
            for (let i = i0; i < i1; i++) {
              const q = (j * W + off[gi] + i) * 4;
              if (!D[q]) continue;
              const x = g.x0 + (i + 0.5) * g.cell,
                z = g.z0 + (j + 0.5) * g.cell,
                k = F.idx(x, z);
              if (k < 0 || F.W[k] <= 0) continue;
              D[q] = D[q] * keepAt(F, x, z);
              D[q + 1] = e8(mix(D[q + 1] / 255, 0.1 + 0.6 * F.DRY[k], 0.6 * F.W[k]));
            }
        });
        data = D;
        F.scrubCover = true;
      } catch (e) {
        console.warn('aerial scrub cover: ' + e.message);
      }
      if (F.release) F.release();
    }
    return orig.call(Q, dst, data, lay, ext, ...rest);
  };
  Q.writeTexture = hook;
  setTimeout(restore, 60000);
  return true;
}

function regroup(plan, F, S, src, opts) {
  const G = src.ground;
  const occ = (list) => {
    const m = new Map();
    for (const q of plant(src, { ...plan, shrubs: list }, M, { shrubs: true, cover: false, windRot: 0 }).shrubs)
      m.set(q.x + ',' + q.z, q.h > 0.8 ? 1 : 0);
    return m;
  };
  const framed = (x, z) => {
    const y = G.heightAt(x, z) + 1.2;
    for (const s of S.list || [])
      for (const v of s.views) {
        const [a, b, d] = v.project([x, y, z]);
        if (d > -2 && d < 1500) {
          const m = 4 / Math.max(d, 1) / (2 * v.t);
          if (a > -0.1 - m && a < 1.1 + m && b > -0.1 - m && b < 1.1 + m) return true;
        }
      }
    return false;
  };
  const inside = (x, z) => F.near(F.W, x, z) > 0.6 && F.near(F.dP, x, z) > 14;
  const cand0 = plan.shrubs.filter((s) => inside(s.x, s.z) && !framed(s.x, s.z));
  const was = occ(cand0),
    moved = cand0.filter((s) => was.has(s.x + ',' + s.z));
  if (!moved.length) return;
  const tall = moved.filter((s) => was.get(s.x + ',' + s.z)),
    low = moved.filter((s) => !was.get(s.x + ',' + s.z));
  const R = rng(4711),
    n = F.n,
    cell = F.cell;
  const X = (k) => F.x0 + ((k % n) + 0.5) * cell,
    Z = (k) => F.z0 + (((k / n) | 0) + 0.5) * cell;
  const crowns = (opts.crowns || []).filter((c) => c && F.idx(c.x, c.z) >= 0);
  const others = opts.others || [];
  const cv = {};
  const free = (x, z, r) => {
    const k = F.idx(x, z);
    if (k < 0 || !inside(x, z)) return false;
    if (F.H[k] < 0.8 || F.dB[k] < 2.5 || F.PD[k] < 7 || F.dSea[k] < 5) return false;
    if (framed(x, z)) return false;
    for (const q of plan.reserved || []) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return false;
    for (const c of crowns)
      if (Math.abs(c.x - x) < 12 && Math.abs(c.z - z) < 12 && Math.hypot(c.x - x, c.z - z) < (c.r || 1.5) + 0.6 * r)
        return false;
    for (const c of others) if (Math.hypot(c.x - x, c.z - z) < ((c.r || 1) + r) * 0.9) return false;
    if (S.keep && (S.keep('shrubs', x, z) < 0.5 || S.keep('scrub', x, z) < 0.5)) return false;
    if (G) {
      if (G.nearAt && G.nearAt(x, z) > 0.5) return false;
      if (G.underCrown && G.underCrown(x, z, r)) return false;
      if (G.coverAt) {
        G.coverAt(x, z, cv);
        if ((cv.path || 0) > 0.2 || (cv.built || 0) > 0.1) return false;
      }
      if (G.narrowPaths && G.trackAt) {
        const t = G.trackAt(x, z);
        if (t && t.d < (t.track.verge || 1) / 2 + r) return false;
      }
      if (Math.min(G.clearAt ? G.clearAt(x, z) : 99, G.capAt ? G.capAt(x, z) : 99) < 3.5) return false;
    }
    return true;
  };
  const lone = crowns.filter(
    (c) =>
      (c.h || 9) < 7 &&
      (c.r || 2) < 3.5 &&
      F.near(F.W, c.x, c.z) > 0.6 &&
      F.near(F.FO, c.x, c.z) < 0.4 &&
      hash01(c.x, c.z) < 0.6,
  );
  const byTree = new Float32Array(n * n);
  for (const c of lone) {
    const r0 = (c.r || 1.5) + 0.8,
      R1 = r0 + 4;
    for (let z = c.z - R1; z <= c.z + R1; z += cell)
      for (let x = c.x - R1; x <= c.x + R1; x += cell) {
        const k = F.idx(x, z);
        if (k < 0) continue;
        const d = Math.hypot(x - c.x, z - c.z) - r0;
        if (d > 0) byTree[k] = Math.max(byTree[k], ss(4, 0.5, d));
      }
  }
  const suit = (k) => {
    if (F.W[k] <= 0.6 || F.FO[k] > 0.6) return 0;
    const edge = F.RK[k] ? 0.5 * ss(1.5, 0.3, F.dSoil[k]) : ss(4.5, 1.2, F.dRock[k]);
    const seam = F.SEAM[k] * (F.RK[k] ? (F.dSoil[k] > 6 ? 0.6 : 0.9) : 0.5);
    const hol = F.HOL && !F.RK[k] ? 0.85 * ss(0.5, 1.4, F.HOL[k]) : 0;
    return Math.max(edge, seam, hol, 0.9 * byTree[k]);
  };
  const C = 24,
    dens = new Map(),
    key = (x, z) => Math.floor(x / C) * 1000 + Math.floor(z / C);
  for (const s of moved)
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const q = key(s.x + a * C, s.z + b * C);
        dens.set(q, (dens.get(q) || 0) + (a || b ? 0.5 : 1));
      }
  const cand = [],
    air = S.shots && S.shots.island;
  for (let k = 0; k < n * n; k += 3) {
    if (F.W[k] <= 0.6) continue;
    const s = suit(k);
    if (s < 0.7) continue;
    const x = X(k),
      z = Z(k),
      d = dens.get(key(x, z)) || 0;
    const [u, v] = air ? air.project([x, F.H[k], z]) : [0.5, 0.55];
    const seen = ss(0.44, 0.52, v) * ss(1.0, 0.85, u) * ss(0.0, 0.1, u);
    cand.push([s * (0.8 + (0.3 * Math.min(d, 5)) / 5) * (0.4 + R()) * (byTree[k] > 0.5 ? 1.2 : 1) * (0.35 + seen), k]);
  }
  cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const want = tall.length,
    out = [],
    anchors = [];
  let nLow = 0,
    nTall = 0;
  const ga = F.grain ?? -0.62;
  for (const spread of [1, 0.6, 0.3])
    for (const [, k0] of cand) {
      if (nTall >= want) break;
      const ax = X(k0),
        az = Z(k0),
        gap = AERIAL_SCRUB.gap * spread * (0.7 + 0.8 * R());
      if (anchors.some((a) => Math.hypot(a[0] - ax, a[1] - az) < gap)) continue;
      if (!free(ax, az, 1)) continue;
      let dir = ga + (R() - 0.5) * 0.8;
      const i = k0 % n,
        j = (k0 / n) | 0;
      if (i > 4 && j > 4 && i < n - 5 && j < n - 5) {
        const sd = (k) => (F.RK[k] ? -F.dSoil[k] : F.dRock[k]);
        const gx = sd(k0 + 4) - sd(k0 - 4),
          gz = sd(k0 + 4 * n) - sd(k0 - 4 * n);
        if (F.dRock[k0] < 5 && Math.hypot(gx, gz) > 1) dir = Math.atan2(gz, gx) + Math.PI / 2;
      }
      const m = 4 + Math.floor(R() ** 1.2 * 6),
        big = 1.05 + 0.45 * R(),
        leafy = R() < (F.BARE[k0] > 0.4 ? 0.1 : 0.25),
        tone = 0.25 + 0.35 * R();
      const grp = [];
      let gl = 0;
      for (let tries = 0; grp.length < m && tries < m * 3; tries++) {
        const lead = 1 - grp.length / (m + 1),
          sz = big * (0.6 + 0.6 * lead) * (0.8 + 0.4 * R());
        const u = R();
        let kind = 'juniper',
          h,
          r,
          isLow = false;
        if (grp.length > 1 && u > 0.85 && nLow + gl < low.length) {
          isLow = true;
          h = 0.55 + 0.15 * R();
          r = h / (0.8 + 0.3 * R());
        } else if (leafy && u < 0.7) {
          kind = F.dSea[k0] < 25 && u < 0.25 ? 'rose' : 'broadleaf';
          h = (0.9 + 0.8 * R()) * sz;
          r = h / (1.0 + 0.5 * R());
        } else if (u < 0.7) {
          h = (1.3 + 1.1 * R()) * sz;
          r = h / (2.2 + 0.9 * R());
        } else {
          h = (1.0 + 0.7 * R()) * sz;
          r = h / (1.3 + 0.4 * R());
        }
        if (!isLow) h = Math.min(Math.max(h, 1.0), 3.4);
        r = Math.min(Math.max(r, 0.5), 1.7);
        let best = grp.length ? null : [ax, az],
          bs = 0.3;
        if (grp.length) {
          const p = grp[Math.floor(R() ** 1.5 * grp.length)];
          for (let c = 0; c < 8; c++) {
            const an = dir + (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 1.7,
              st = (p.r + r) * 1.15 + 3.5 * R() ** 2;
            const x = p.x + Math.cos(an) * st,
              z = p.z + Math.sin(an) * st,
              k = F.idx(x, z);
            if (k < 0 || Math.hypot(x - ax, z - az) > 13) continue;
            const s = suit(k) + 0.35 * R();
            if (s > bs && !grp.some((g) => Math.hypot(g.x - x, g.z - z) < (g.r + r) * 0.8)) {
              bs = s;
              best = [x, z];
            }
          }
        }
        if (!best || !free(best[0], best[1], r)) continue;
        const s = {
          x: best[0],
          z: best[1],
          h,
          r,
          kind,
          seed: (R() * 65535) | 0,
          tone: sat(tone + (R() - 0.5) * 0.3),
          hand: false,
          low: isLow,
        };
        if (opts.heightAt) s.y = opts.heightAt(best[0], best[1]);
        if (isLow) gl++;
        grp.push(s);
      }
      if (grp.length < (spread < 1 ? 2 : 4)) continue;
      anchors.push([ax, az]);
      for (const g of grp) {
        if (g.low) nLow++;
        else nTall++;
        out.push(g);
      }
    }
  const now = occ(out),
    T2 = out.filter((g) => !g.low && now.get(g.x + ',' + g.z) === 1),
    L2 = out.filter((g) => g.low && now.get(g.x + ',' + g.z) === 0);
  const swap = new Map();
  tall.forEach((s, i) => {
    if (T2[i]) swap.set(s, T2[i]);
  });
  low.forEach((s, i) => {
    if (L2[i]) swap.set(s, L2[i]);
  });
  for (const g of swap.values()) delete g.low;
  plan.shrubs = plan.shrubs.map((s) => swap.get(s) || s);
  F.scrub = { candidates: moved.length, moved: swap.size, groups: anchors.length };
}
