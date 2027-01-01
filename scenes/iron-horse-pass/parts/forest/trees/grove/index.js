import { offsets, staged, fieldOn } from '../../../../core/eng/open-spread-cull.js';
import { woodGrove } from '../../open-wood-fill.js';
/*bk:*/ import * as __bk from '../../../../core/eng/brisk-forest-kept.js';
/*kb*/ import { lightPipe, lightGroup } from '../../swift-trim.js';
import { LIBRARY } from './library.js';
import { NS, SW } from './sprays.js';
import { groveJob } from './job.js';
import { filmViews, pxOf, survey, shotKeys, shotNear, vpOf } from './seen.js';
import { LOOK, KEYS, NK, RAMP, CONI } from './look.js';
import { CACHE, CAST, DRAW, SCN, NV, MESH } from './spraywgsl.js';
import { makeCards, cardPipes, colsFor, layout, BIG } from './cards.js';
import { earlyAtlas } from './swift-atlas.js';
import { BAKE as SWIFT_BAKE } from './spraywgsl.js';
import { standLight, groups, KS } from './stand.js';
import { loadHidden, treeKeys } from '../hidden.js';
import { seamWGSL } from './seam.js';
import { startAhead, startJobs, dropAhead } from './ahead.js';
export { dropAhead };
import { BODY } from '../../../../core/x/leaf/body.js';

const FALL = 0;
const STOCK = 110;
const STOCK2 = 0;

const LIVE = new Set(['larch', 'fir', 'spruce', 'pine']);
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
function hash1(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

export { LOOK };

const MODELS = LIBRARY.slice(0, 200).map((spec) => ({ spec }));
export function prebuild(ctx, pool, trees) {
  if (!pool) return null;
  if (!trees?.length) return { pool };
  const P = plan(ctx, trees);
  warm(ctx);
  return { pool, plan: P, wait: startJobs(pool, P.jobs) };
}
let SEEN = [];
const faceK = (G) => G('fface', 1);
const optOf = (G) => ({ detail: G('fdetail', 0.5), fill: G('ffill', 1), body: G('fbody', 0.7) });
const jobOf = (m, sunEl, opt, face) => ({
  k: 'grove',
  spec: MODELS[m].spec,
  sunEl,
  opt: { ...opt, turn: face.get(m)?.turn || 0 },
});
function facing(sun, k) {
  const face = new Map();
  if (!(k > 0) || !SEEN.length) return face;
  const sunAz = Math.atan2(sun[2], sun[0]),
    end = SEEN[SEEN.length - 1].t1 || 35;
  let cx = 0,
    cy = 0,
    cw = 0;
  for (const V of SEEN) {
    if (V.t0 < end * 0.55) continue;
    for (const c of V.cams) {
      const a = 2 * (Math.atan2(-c.f[2], -c.f[0]) - sunAz),
        w = (V.t1 - V.t0) / V.cams.length;
      cx += Math.cos(a) * w;
      cy += Math.sin(a) * w;
      cw += w;
    }
  }
  if (!(cw > 0) || Math.hypot(cx, cy) < 0.3 * cw) return face;
  const a0 = 0.5 * Math.atan2(cy, cx);
  MODELS.forEach(({ spec: S }, m) => {
    if (S.sp === 'snag' || S.sp === 'pine' || S.cls === 'edge' || S.cls === 'flag' || S.cls === 'sap') return;
    const mir = hash1(m * 17 + 5) < 0.5 ? -1 : 1;
    let turn = a0 * mir + Math.PI / 2 - (S.open ?? 0);
    turn -= Math.PI * Math.round(turn / Math.PI);
    face.set(m, { mir, turn: +(turn * Math.min(1, k) + (hash1(m + 91) - 0.5) * 0.3).toFixed(4) });
  });
  return face;
}
if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  const q = new URLSearchParams(location.search);
  const [v, L] = await Promise.all([filmViews(5), import('../../../../world/sun.js').catch(() => ({}))]);
  SEEN = v;
  if (!q.has('nooverlap') && q.get('trees') !== '0' && q.get('fahead') !== '0' && q.get('q') !== 'ref' && L.SUN_DIR) {
    const G = (k, d) => +(q.get(k) ?? d),
      face = facing(L.SUN_DIR, faceK(G)),
      opt = optOf(G),
      sunEl = Math.asin(L.SUN_DIR[1]);
    const rank = ['mid', 'open', 'under', 'stand', 'young', 'old', 'sap', 'sparse', 'edge'],
      r = (m) => {
        const i = rank.indexOf(MODELS[m].spec.cls);
        return i < 0 ? 99 : i;
      };
    startAhead(
      MODELS.map((m, i) => i)
        .filter((i) => r(i) < 99)
        .sort((a, b) => r(a) - r(b) || a - b)
        .map((i) => jobOf(i, sunEl, opt, face)),
    );
  }
}

const isSnag = (t) => t.species === 'snag' || t.form === 'snag' || t.form === 'dead';
let left = 0;
export async function chooser(ctx) {
  const G = (k, d) => +(ctx.param?.(k, d) ?? d),
    all = G('fall', FALL);
  const lim = G('fstock', STOCK),
    lim2 = G('fstock2', STOCK2);
  const views = lim > 0 || lim2 > 0 ? await filmViews(5) : [];
  const early = lim > 0 ? views.filter((v) => v.t0 < 16).flatMap((v) => v.cams) : [],
    every = lim2 > 0 ? views.flatMap((v) => v.cams) : [];
  const over = (cams, t, th) => {
    for (const c of cams) {
      const dx = t.x - c.p[0],
        dz = t.z - c.p[2],
        far = (t.height * c.ps) / th;
      if (dx * dx + dz * dz > far * far) continue;
      if (pxOf(c, t.x, t.y, t.z, t.height, 0.05) > th) return true;
    }
    return false;
  };
  left = 0;
  return (t) => {
    if (!(t.height > 0)) return false;
    if (!all && (t.hero || t.framing || t.sheds || (t.seat && !t.dress))) return false;
    if (t.scrub || t.specimen === 'B1' || t.species === 'scrub' || t.form === 'charred') return false;
    if (!isSnag(t) && !LIVE.has(t.species)) return false;
    if (t.species === 'pine' && t.height < 5 && !t.cls && !t.s2) return false;
    const j = 0.85 + 0.3 * hash1((t.id | 0) + 77);
    if ((early.length && !t.dress && over(early, t, lim * j)) || (every.length && over(every, t, lim2 * j))) {
      left++;
      return false;
    }
    return true;
  };
}
const BY = {},
  BYSP = {};
MODELS.forEach((m, i) => {
  const s = m.spec;
  (BY[s.sp + '/' + s.cls] ||= []).push(i);
  if (s.cls !== 'veteran' && s.cls !== 'hero' && s.cls !== 'ruler' && s.cls !== 'under') (BYSP[s.sp] ||= []).push(i);
});
function pick(t, id, nb) {
  const r = hash1(id * 13 + 5),
    r2 = hash1(id * 7 + 3);
  const one = (l) => l[Math.min(l.length - 1, (r * l.length) | 0)];
  const any = (sp, ...cls) => {
    for (const c of cls) {
      const l = BY[sp + '/' + c];
      if (l) return one(l);
    }
    const l = BY[sp + '/mid'] || BYSP[sp] || BYSP.fir || [0];
    return one(l);
  };
  const f = t.form || 'normal';
  if (isSnag(t)) return any('snag', t.cls || (t.form === 'broken' ? 'broken' : 'snag'), 'snag');
  const sp = t.species,
    h = t.height,
    age = t.age ?? 0.6;
  if (t.cls === 'veteran') return any(sp, 'veteran', 'old');
  if (t.ruler || (t.seat && t.dress && h >= 24 && !t.cls)) {
    const l = BY[sp + '/ruler'] || BY['fir/ruler'] || BY[sp + '/hero'];
    if (l) return one(l);
    return any(sp, 'open', 'mid');
  }
  if (t.hero || t.framing) {
    const l = BY[sp + '/hero'];
    if (l) return one(l);
    if (!t.cls) return t.hero ? any(sp, 'mid', 'open') : any(sp, 'open', 'mid');
  }
  if (sp === 'larch' && h > 22 && BY['larch/veteran'] && hash1(id * 31 + 404) < 0.005) return one(BY['larch/veteran']);
  if (t.cls) {
    if (BY[sp + '/' + t.cls]) return one(BY[sp + '/' + t.cls]);
    if (sp !== 'larch' && BY['fir/' + t.cls]) return one(BY['fir/' + t.cls]);
  }
  if (sp === 'pine')
    return h < 6 ? (BY['pine/sap'] ? any('pine', 'sap') : any('fir', 'sap')) : any('pine', 'mid', 'open');
  if (sp !== 'larch' && (t.layer === 'subcanopy' || t.layer === 'regen') && h >= 4 && h < 14 && r2 < 0.5) {
    const l = BY[sp + '/under'] || BY['fir/under'];
    if (l) return one(l);
  }
  if (h < 5.5 || (t.layer === 'regen' && h < 7)) return any(sp, 'sap', 'young');
  const own = cl((Math.log(nb.crowd + 0.3) + 0.2) / 2.2, 0, 1);
  const rec = t.crowding != null ? cl((t.crowding - 0.4) / 0.65, 0, 1) : t.crowd;
  const c = rec != null ? 0.55 * own + 0.45 * cl(rec, 0, 1) : own;
  const alt = (cls, fb) =>
    BY[sp + '/' + cls] ? any(sp, cls) : sp !== 'larch' && BY['fir/' + cls] ? any('fir', cls) : any(sp, fb);
  if (f === 'deadtop' || (f === 'broken' && r2 < 0.5)) return alt('hurt', 'old');
  if (f === 'sparse') return r2 < 0.5 ? any(sp, 'sparse', 'old') : any(sp, 'mid');
  if (f === 'flagged') return sp === 'larch' ? any(sp, 'flag', 'sparse') : any(sp, 'flag', 'sparse', 'old');
  if (h < 10.5 && r2 < (t.layer === 'subcanopy' ? 0.45 : 0.6)) return any(sp, 'young', 'open');
  if (t.layer === 'emergent' ? r2 < 0.6 : age > 0.85 && r2 < (t.layer ? 0.2 : 0.3)) return any(sp, 'old', 'mid');
  if (r2 > (t.layer === 'subcanopy' ? 0.9 : 0.96)) return any(sp, 'sparse', 'old');
  const edge = Math.max(t.edgeAmt ?? t.edge ?? 0, nb.asym * cl(nb.crowd / 1.5, 0, 1));
  if (edge > 0.6 && c > 0.2 && c < 0.8 && r2 < 0.6) return alt('edge', 'mid');
  const j = c + (hash1(id + 44) - 0.5) * 0.4 + (t.layer === 'subcanopy' ? 0.08 : 0);
  if (j < 0.35) return any(sp, 'open');
  if (j > 0.78) return any(sp, 'stand');
  return any(sp, 'mid');
}

export function colour(t, id, mid = 1, own = 1, pass = 0) {
  const tn = t.tone > 0 ? t.tone / mid : 1;
  const tk = t.tone > 0 ? cl(1 + (tn - 1) * (pass || (t.species === 'larch' ? 0.8 : 0.6)), 0.6, 1.45) : 1,
    warm = Number.isFinite(t.warm) ? cl(t.warm, -1, 1) : 0;
  if (t.species === 'larch') {
    const grp = Math.sin(t.x * 0.11 + 1.3 * Math.sin(t.z * 0.07)) * 0.6 + Math.sin(t.z * 0.13 - t.x * 0.05 + 2.1) * 0.4;
    const v =
      (1.04 +
        0.62 * own * (hash1(id + 17) * 0.7 + hash1(id + 18) * 0.3 - 0.5) +
        0.08 * own * Math.sin(t.x * 0.06 - t.z * 0.1)) *
      tk;
    const h =
      0.44 +
      cl(((t.hue ?? 0.45) - 0.45) * 0.8, -0.2, 0.2) +
      (hash1(id + 5) + hash1(id + 8) * 0.6 - 0.8) * 0.6 +
      0.2 * grp +
      0.1 * warm;
    const m = 0.8 + 0.32 * hash1(id + 19);
    return [v * (0.97 + 0.06 * hash1(id + 20)), v, v * (2 - m) * 1.0, cl(h, 0, 1)];
  }
  const v = (1.01 + 0.6 * own * (hash1(id + 17) - 0.5)) * tk,
    w = cl((t.hue ?? 0.5) - 0.5, -0.5, 0.5) * 0.7 + (hash1(id + 6) - 0.4) * 1.3 + 0.3 * warm,
    gr = hash1(id + 61);
  const cc = (CONI[t.species] || CONI.fir).map((c, j) => c * v * (1 + [0.2, 0.02, -0.18][j] * w)),
    cy = 0.2126 * cc[0] + 0.7152 * cc[1] + 0.0722 * cc[2];
  return [...cc.map((c) => Math.max(0.002, cy + (c - cy) * (0.65 + 0.7 * gr) * 1.02)), 0];
}
const rampAt = (p) => {
  const x = cl(p, 0, 0.9999) * (RAMP.length - 1),
    i = x | 0;
  return RAMP[i].map((c, j) => c + (RAMP[i + 1][j] - c) * (x - i));
};

function neighbours(all, sun, box) {
  const lh = Math.hypot(sun[0], sun[2]) || 1,
    sdx = sun[0] / lh,
    sdz = sun[2] / lh,
    rise = sun[1] / lh;
  const C = 6,
    x0 = box[0] - 100,
    z0 = box[2] - 100,
    nx = Math.min(1200, Math.ceil((box[1] + 100 - x0) / C) + 1),
    nz = Math.min(1200, Math.ceil((box[3] + 100 - z0) / C) + 1);
  const list = [];
  for (const t of all) {
    if (!(t.height >= 3) || t.species === 'log' || t.species === 'snag' || t.specimen === 'B1' || t.scrub) continue;
    const i = Math.floor((t.x - x0) / C),
      j = Math.floor((t.z - z0) / C);
    if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
    list.push(t);
  }
  const M = list.length,
    head = new Int32Array(nx * nz).fill(-1),
    next = new Int32Array(M),
    Q = new Float32Array(M * 6);
  for (let m = 0; m < M; m++) {
    const t = list[m],
      c = Math.floor((t.z - z0) / C) * nx + Math.floor((t.x - x0) / C);
    next[m] = head[c];
    head[c] = m;
    Q.set([t.x, t.z, t.y + t.height, t.height, t.height * 0.15, t.species === 'larch' ? 0.65 : 0.9], m * 6);
  }
  const near = new Int32Array(4096),
    stamp = new Int32Array(nx * nz).fill(-1);
  let gen = 0;
  const HQ = [0.3, 0.6, 0.9];
  return (t, r) => {
    gen++;
    let nn = 0;
    for (let d = 0; d < 90; d += C / 2) {
      const i0 = Math.floor((t.x + sdx * d - x0) / C),
        j0 = Math.floor((t.z + sdz * d - z0) / C);
      for (let b = j0 - 1; b <= j0 + 1; b++)
        for (let a = i0 - 1; a <= i0 + 1; a++) {
          if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
          const c = b * nx + a;
          if (stamp[c] === gen) continue;
          stamp[c] = gen;
          for (let m = head[c]; m >= 0; m = next[m]) {
            if (list[m] === t) continue;
            const o = m * 6,
              dx = Q[o] - t.x,
              dz = Q[o + 1] - t.z;
            if (Math.abs(dx * sdz - dz * sdx) < Q[o + 4] + r && nn < 4096) near[nn++] = o;
          }
        }
    }
    let cover = 0,
      crowd = 0,
      px = 0,
      pz = 0;
    const ci = Math.floor((t.x - x0) / C),
      cj = Math.floor((t.z - z0) / C),
      reach = cl(t.height * 0.6, 5, 14);
    for (let b = Math.max(0, cj - 2); b <= Math.min(nz - 1, cj + 2); b++)
      for (let a = Math.max(0, ci - 2); a <= Math.min(nx - 1, ci + 2); a++)
        for (let m = head[b * nx + a]; m >= 0; m = next[m]) {
          if (list[m] === t) continue;
          const o = m * 6,
            dx = Q[o] - t.x,
            dz = Q[o + 1] - t.z,
            d = Math.sqrt(dx * dx + dz * dz),
            up = Q[o + 2] - (t.y + t.height * 0.4),
            cr = Q[o + 4];
          if (up <= 0 || d < 1e-3) continue;
          if (d < 12) cover += ((cr * cr * Q[o + 5]) / (d * d + 8)) * Math.min(1, up / 8);
          if (d < reach) {
            const w = (1 - d / reach) * Math.min(1.2, up / (t.height * 0.6)) * Math.min(1.5, cr / Math.max(r, 0.5));
            crowd += w;
            px -= (dx / d) * w;
            pz -= (dz / d) * w;
          }
        }
    const res = [0, 0, 0, 0.25 + 0.75 / (1 + cover * 5)];
    for (let q = 0; q < 3; q++) {
      const y0 = t.y + t.height * HQ[q];
      let v = 0;
      for (let s = -1; s <= 1; s++) {
        const ox = t.x - sdz * r * 0.6 * s,
          oz = t.z + sdx * r * 0.6 * s;
        let tau = 0;
        for (let k = 0; k < nn; k++) {
          const o = near[k],
            dx = Q[o] - ox,
            dz = Q[o + 1] - oz,
            al = dx * sdx + dz * sdz;
          if (al < 0.5) continue;
          const pe = Math.abs(dx * sdz - dz * sdx),
            cr = Q[o + 4];
          if (pe > cr) continue;
          const y = y0 + al * rise,
            top = Q[o + 2],
            h = Q[o + 3];
          if (y > top || y < top - h * 0.8) continue;
          const re = cr * Math.min(1, 0.25 + (top - y) / (h * 0.6));
          if (pe > re) continue;
          tau += Q[o + 5] * 2.2 * Math.sqrt(1 - (pe / re) ** 2);
          if (tau > 5) break;
        }
        v += Math.exp(-tau) / 3;
      }
      res[q] = v;
    }
    const pl = Math.hypot(px, pz);
    return {
      res,
      crowd,
      asym: crowd > 1e-3 ? pl / crowd : 0,
      ox: pl > 1e-4 ? px / pl : 0,
      oz: pl > 1e-4 ? pz / pl : 0,
    };
  };
}

const swell = (t) => 0.6 * Math.sin(t.x * 0.11 + t.z * 0.07 + 1.3) + 0.4 * Math.sin(t.x * -0.05 + t.z * 0.13 + 4.1);

function plan(ctx, trees) {
  const N = trees.length,
    G = (k, d) => +(ctx.param?.(k, d) ?? d),
    sun = ctx.layout.SUN_DIR,
    sunEl = Math.asin(sun[1]);
  /*bk:*/ const { mod, sites } = __bk.call(
    'sites',
    () => {
      /*kb*/ const box = [1e9, -1e9, 1e9, -1e9];
      for (const t of trees) {
        box[0] = Math.min(box[0], t.x);
        box[1] = Math.max(box[1], t.x);
        box[2] = Math.min(box[2], t.z);
        box[3] = Math.max(box[3], t.z);
      }
      const at = neighbours(ctx.forest?.trees || trees, sun, box);
      const mod = new Uint16Array(N);
      const sites = trees.map((t, i) => {
        const id = (t.id ?? i) | 0,
          s = at(t, t.height * 0.13);
        if (Array.isArray(t.edgeDir) && t.edgeAmt > 0) {
          const w = cl(t.edgeAmt, 0, 1),
            x = s.ox * s.asym + t.edgeDir[0] * w,
            z = s.oz * s.asym + t.edgeDir[1] * w,
            l = Math.hypot(x, z);
          if (l > 1e-3) {
            s.ox = x / l;
            s.oz = z / l;
            s.asym = Math.max(s.asym, w);
            s.crowd = Math.max(s.crowd, 1.5 * w);
          }
        }
        mod[i] = pick(t, id, s);
        return s;
      });
      /*bk:*/
      return { mod, sites };
    },
    [trees, ctx, sun, N],
  );
  /*kb*/ const used = [...new Set(mod)].sort((a, b) => a - b),
    slot = new Map(used.map((m, i) => [m, i]));
  const opt = optOf(G);
  const face = facing(sun, faceK(G));
  const jobs = used.map((m) => jobOf(m, sunEl, opt, face));
  return { mod, sites, used, slot, jobs, face };
}

function stemFlags(S, B) {
  const nm = (S.cls || '') + ' ' + (S.name || '') + ' ' + (S.char || '');
  return (
    (['under', 'sap', 'young', 'ruler'].includes(S.cls) || S.sp === 'pine' ? 1 : 0) +
    (S.cls === 'hurt' || S.top === 'dead' || /dead|stag|spike|dying/i.test(S.cls) ? 2 : 0) +
    (/high|bare|trunk|pole|pruned/i.test(nm) || B.base > 0.25 ? 4 : 0)
  );
}

function spread(trees, f, grp, n) {
  const s = new Float64Array(n * 3);
  trees.forEach((t, i) => {
    const v = f(t),
      g = grp(t, i);
    if (g < 0 || !(v > 0)) return;
    s[g * 3] += v;
    s[g * 3 + 1] += v * v;
    s[g * 3 + 2]++;
  });
  return Array.from({ length: n }, (_, g) => {
    const c = s[g * 3 + 2];
    if (c < 20) return { m: 1, sd: 0 };
    const m = s[g * 3] / c;
    return { m, sd: Math.sqrt(Math.max(0, s[g * 3 + 1] / c - m * m)) / m };
  });
}

const mkLay = (dev, spec) =>
  dev.createBindGroupLayout({
    entries: spec.map(([binding, type, visibility]) =>
      type === 't'
        ? { binding, visibility, texture: {} }
        : {
            binding,
            visibility,
            buffer: { type: type === 'u' ? 'uniform' : type === 'w' ? 'storage' : 'read-only-storage' },
          },
    ),
  });
const mkG = (dev, layout, list) =>
  dev.createBindGroup({
    layout,
    entries: list.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
  });
let WARM = null;
function warm(ctx, take) {
  if (take) {
    const w = WARM;
    WARM = null;
    if (w && w.dev === ctx.device) return w;
  } else if (!ctx.frameBGL || ctx.engine?.isolate || !+(ctx.param?.('fearly', 1) ?? 1)) return null;
  const dev = ctx.device,
    V = GPUShaderStage.VERTEX,
    FR = GPUShaderStage.FRAGMENT,
    C = GPUShaderStage.COMPUTE,
    VF = V | FR;
  const l1 = mkLay(dev, [
      [0, 'r', V],
      [2, 'r', V],
      [3, 'r', V],
      [4, 'u', VF],
      [5, 'r', V],
      [6, 'r', V],
      [7, 't', FR],
      [8, 't', FR],
    ]),
    l2 = mkLay(dev, [
      [0, 'r', V],
      [1, 'r', V],
    ]),
    l3 = mkLay(dev, [
      [0, 'r', C],
      [3, 'w', C],
    ]);
  const d2 = ctx.addDrawable({
    label: 'trees-grove-cast',
    code: CAST,
    bindGroupLayout: l2,
    castsStaticShadow: true,
    draw() {},
  });
  const kp = lightPipe(ctx, CACHE, async () =>
    ctx
      .shader(ctx.commonWGSL + CACHE, 'forest-light')
      .then((module) =>
        dev.createComputePipelineAsync({
          label: 'forest-light',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, l3] }),
          compute: { module, entryPoint: 'main' },
        }),
      ),
  );
  const cards = cardPipes(ctx, BODY);
  kp.catch(() => {});
  cards.catch(() => {});
  const d1 = ctx.addDrawable({ label: 'trees-grove', code: DRAW(seamWGSL(ctx), BODY), bindGroupLayout: l1, draw() {} });
  const w = { dev, l1, l2, l3, d2, kp, cards, d1 };
  if (!take) WARM = w;
  return w;
}

export async function initGrove(ctx, trees, pre) {
  let N = trees.length;
  if (!N) return {};
  const t0 = performance.now(),
    G = (k, d) => +(ctx.param?.(k, d) ?? d);
  const sun = ctx.layout.SUN_DIR,
    sunAz = Math.atan2(sun[2], sun[0]),
    sunEl = Math.asin(sun[1]);
  const bakeInput = () => {
    const grp = [[], [], []];
    for (const t of trees) grp[isSnag(t) ? 2 : t.species === 'larch' ? 0 : 1].push(t);
    const pos = [];
    for (let k = 0; k < 3; k++) {
      const a = k * 1.0472,
        x = Math.cos(a),
        z = Math.sin(a);
      pos.push(-x, 0.25, -z, x, 0.25, z, 0, 1, 0);
    }
    const C = [
      [0.28, 0.19, 0.052],
      [0.05, 0.079, 0.049],
      [0.15, 0.14, 0.13],
    ];
    return {
      meshes: grp.flatMap((l, g) => {
        if (!l.length) return [];
        const X = new Float32Array(l.length * 12);
        l.forEach((t, k) => {
          const r = g === 2 ? 0.25 : t.height * 0.13;
          X.set([r, 0, 0, 0, t.height, 0, 0, 0, r, t.x, t.y, t.z], k * 12);
        });
        return [
          {
            positions: new Float32Array(pos),
            indices: Uint32Array.from({ length: 9 }, (_, i) => i),
            albedo: C[g],
            rough: 0.7,
            transforms: X,
            ...(g < 2 ? { transmit: C[g].map((v) => v * 0.6), coverage: g ? 0.75 : 0.55 } : {}),
          },
        ];
      }),
    };
  };
  const hooks = { bakeInput };
  if (ctx.baking || !ctx.device) return hooks;
  const picks = {},
    look = { ...LOOK };
  for (const k of KEYS) look[k] = G('f_' + k, look[k]);
  look.clay = G('fclay', look.clay);
  if (!SEEN.length) SEEN = await filmViews(5);
  const { mod, sites, used, slot, jobs, face } = pre?.plan || plan(ctx, trees);
  const tSite = performance.now() - t0;
  const pool = pre?.pool;
  const built = pre?.wait ? await pre.wait() : pool ? await startJobs(pool, jobs)() : jobs.map(groveJob);
  const tGen = performance.now() - t0;
  const dev = ctx.device,
    U = GPUBufferUsage,
    NL = built.length;
  const E = new Uint32Array(NL * NS * SW);
  built.forEach((B, l) => {
    E.set(new Uint32Array(B.buf), l * NS * SW);
    B.buf = null;
  });
  const wscale = G('fwide', 1.0),
    wl = G('fwl', 1.0),
    wc = G('fwc', 1.0),
    hvar = G('fhvar', 1.25),
    wpass = G('fwpass', 1.15),
    grownK = G('fgrown', 1.0),
    wmean = G('fwmean', 0.1),
    cwc = G('fcw', 0.335),
    cwl = G('fcwl', 0.36),
    wvar = G('fwvar', 1);
  const Q = ctx.forest?.valley,
    shadeAt = typeof Q?.shadeAt === 'function' ? Q.shadeAt : null,
    qfill = Q?.params?.fill ?? 0.5;
  const meanSil = [0, 0],
    nSil = [0, 0];
  for (let i = 0; i < N; i++) {
    const S = MODELS[mod[i]].spec;
    if (S.sp === 'snag' || S.cls === 'ruler' || S.cls === 'under') continue;
    const k = S.sp === 'larch' ? 0 : 1;
    meanSil[k] += built[slot.get(mod[i])].outline * 0.95;
    nSil[k]++;
  }
  for (let k = 0; k < 2; k++) meanSil[k] /= Math.max(1, nSil[k]);
  const meanW = [0, 0],
    nW = [0, 0];
  for (let i = 0; i < N; i++) {
    const S = MODELS[mod[i]].spec;
    if (S.sp === 'snag' || S.cls === 'ruler' || S.cls === 'under' || trees[i].height < 14) continue;
    const k = S.sp === 'larch' ? 0 : 1;
    meanW[k] += built[slot.get(mod[i])].cw || 0.35;
    nW[k]++;
  }
  for (let k = 0; k < 2; k++) meanW[k] = nW[k] > 20 ? meanW[k] / nW[k] : k ? 0.35 : 0.4;
  const grpOf = (t) => (isSnag(t) ? -1 : (t.species === 'larch' ? 0 : 1) + (t.dress ? 0 : 2));
  const TN = spread(trees, (t) => t.tone, grpOf, 4),
    WD = spread(
      trees,
      (t) => (t.wide > 0 ? cl(t.wide, 0.5, 2) : 0),
      (t, i) => {
        const c = MODELS[mod[i]].spec.cls;
        return c === 'under' || c === 'ruler' ? -1 : grpOf(t);
      },
      4,
    );
  for (const w of WD) {
    const e = w.m - 1;
    w.out = e <= 0 ? 1 + e * 0.5 : 1 + wmean * e;
    w.jit = cl(1.2 - w.sd * 2, 0.85, 1.2) * wvar;
  }
  for (const q of TN) {
    q.m = cl(q.m, 0.6, 1.3);
    q.own = cl(1.2 - q.sd * 2, 0.8, 1.2);
    q.pass = cl(0.16 / Math.max(q.sd, 0.05), 0.7, 1.0);
  }
  let ST = 36,
    F = new Float32Array(N * ST),
    RAD = new Float32Array(N);
  const YAW = new Float32Array(N);
  trees.forEach((t, i) => {
    const id = (t.id ?? i) | 0,
      nb = sites[i],
      l = slot.get(mod[i]),
      S = MODELS[mod[i]].spec,
      B = built[l];
    picks[S.sp + '/' + S.cls] = (picks[S.sp + '/' + S.cls] || 0) + 1;
    const kind = S.sp === 'snag' ? 2 : S.sp === 'larch' ? 0 : 1,
      fixed = t.hero || t.framing || t.seat || t.ruler,
      live = kind < 2,
      s2w = cl(+t.s2w || 0, 0, 1);
    const H =
      t.height *
      (live && t.height > 6 && !fixed
        ? 1 + hvar * (t.dress ? 1 : 1.5) * (-0.12 + 0.26 * hash1(id + 12) + 0.08 * swell(t))
        : 1);
    let wk = t.wide > 0 ? cl(t.wide, 0.3, 3) : 1;
    if (live) {
      const goal = kind ? cl(0.205 - 0.0024 * t.height, 0.15, 0.195) : cl(0.19 - 0.001 * t.height, 0.165, 0.185);
      const own = Math.max(0.06, B.outline * 0.95),
        avg = meanSil[kind] || own;
      const fit =
        S.cls === 'ruler' || S.cls === 'under'
          ? 1
          : B.grown
            ? cl(
                ((grownK * (kind ? cwc : cwl)) / meanW[kind]) * Math.pow(goal / (kind ? 0.165 : 0.172), 0.4),
                0.7,
                1.15,
              ) * cl(Math.pow(own / avg, 0.15 * wvar), 0.92, 1.08)
            : cl(goal / avg, 0.75, 1.1) * cl(Math.pow(avg / own, 0.25), 0.85, 1.12) * (kind ? 1.1 : 1.06);
      const w = WD[grpOf(t)],
        jit = (hash1(id + 9) - 0.5) * (kind ? 0.5 : 0.38);
      if (S.cls === 'under' || S.cls === 'ruler')
        wk = cl(1 + (wk - 1) * 0.6, 0.8, 1.25) * (kind ? wc : wl) * (1 + jit * 0.6);
      else {
        wk =
          cl(w.out * (1 + ((t.wide > 0 ? wk / w.m : 1) - 1) * wpass), 0.7, 1.5) *
          fit *
          (kind ? wc : wl) *
          (1 + jit * w.jit);
        if (B.grown) {
          const rel = (wk * own) / avg / fit,
            top = kind ? 1.4 : 1.35;
          if (rel > top) wk *= (top + (rel - top) * 0.5) / rel;
        }
      }
    }
    wk *= wscale;
    let mir = hash1(id + 31) < 0.5 ? -1 : 1;
    const fc = face?.get(mod[i]);
    if (fc) mir = fc.mir;
    if ((S.cls === 'edge' || S.cls === 'flag') && nb.asym > 0.1) {
      const want = Math.atan2(nb.oz, nb.ox);
      mir = Math.cos(B.open + sunAz - want) >= Math.cos(-B.open + sunAz - want) ? 1 : -1;
    }
    const yaw = sunAz + (hash1(id + 32) - 0.5) * 0.5,
      sc = H * wk;
    const q = hash1(id + 23),
      lean =
        kind === 2
          ? 0.03 + 0.09 * q
          : (t.lean != null && t.lean <= 0.3 ? Math.min(0.12, Math.abs(t.lean)) : 0) + 0.005 + 0.06 * q * q,
      la = Number.isFinite(t.leanYaw) ? t.leanYaw : hash1(id + 22) * 6.283;
    let col = [0.15, 0.14, 0.13];
    const tq = live ? TN[grpOf(t)] : null,
      laid = t.tone > 0 && tq;
    if (live) {
      const c = colour(t, id, laid ? tq.m : 1, laid ? tq.own : 1, laid ? tq.pass : 0);
      col = kind ? c.slice(0, 3) : rampAt(c[3]).map((v, j) => v * c[j]);
    }
    if (kind === 1) {
      const lone = cl((nb.res[3] - 0.6) / 0.35, 0, 1) * (S.cls === 'ruler' ? 1 : 0.6);
      col = col.map((v) => v * (1 - 0.25 * lone));
    }
    const nl = nb.res.map((v, j) => (j < 3 ? v + (1 - v) * 0.3 * s2w : v + (1 - v) * 0.4 * s2w));
    let fill = 0;
    if (live && (shadeAt || t.fill > 0)) {
      fill =
        t.fill > 0
          ? t.fill
          : shadeAt && t.dress !== 0
            ? cl(+shadeAt(t.x, t.z) || 0, 0, 1) * qfill * (kind ? 1 : 0.6)
            : 0;
    }
    const sky = t.canopyLight != null ? cl(0.5 + (t.canopyLight - 0.72) * 1.2, 0, 1) : 0.5;
    if (fill > 0) nl[3] = Math.max(nl[3], 0.55 + 0.3 * Math.min(1, fill));
    F.set(
      [
        t.x,
        t.y,
        t.z,
        H,
        Math.cos(yaw) * sc,
        Math.sin(yaw) * sc,
        B.r * sc * 0.9,
        l,
        Math.cos(la) * lean,
        Math.sin(la) * lean,
        B.base,
        B.top,
        ...col,
        kind,
        nl[0],
        nl[1],
        nl[2],
        mir,
        nl[3],
        s2w,
        live ? 1 + Math.floor(hash1(id + 71) * 254) + 0.02 + 0.96 * hash1(id + 72) : 0,
        hash1(id + 77),
        cl(fill, 0, 1.9),
        0,
        sky,
        B.n,
      ],
      i * ST,
    );
    RAD[i] = B.hw * sc;
    YAW[i] = yaw;
  });
  const tc0 = performance.now(),
    HS = new Float32Array(N);
  for (let i = 0; i < N; i++) HS[i] = F[i * ST + 3];
  const SL = standLight(trees, HS, ctx.forest?.trees || trees, sun);
  for (let i = 0; i < N; i++) for (let k = 0; k < KS; k++) F[i * ST + 28 + k] = SL[i * KS + k];
  const GR = groups(trees, sun, G('fgrp', 17)); //
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) F[i * ST + 32 + k] = GR[i * 4 + k];
    F[i * ST + 35] =
      Math.round((GR.off[i * 2] * 0.5 + 0.5) * 4000) * 4096 + Math.round((GR.off[i * 2 + 1] * 0.5 + 0.5) * 4000);
  }
  const standMs = performance.now() - tc0;
  const STEP = (Math.PI * 2) / NV,
    views = await filmViews(5);
  const { hits } = survey(views, trees, 6);
  const top = new Map();
  for (const h of hits) {
    const o = top.get(h.i);
    if (!o || h.s > o.s) top.set(h.i, h);
  }
  for (const h of top.values()) {
    const i = h.i,
      o = i * ST,
      mir = F[o + 19],
      sc = Math.hypot(F[o + 4], F[o + 5]),
      a = ((h.az - YAW[i]) * mir) / STEP;
    YAW[i] += (a - Math.round(a)) * STEP * mir;
    F[o + 4] = Math.cos(YAW[i]) * sc;
    F[o + 5] = Math.sin(YAW[i]) * sc;
  }
  const reachD = new Float32Array(N).fill(1e9),
    seam0 = G('fseam0', 320);
  for (const h of hits) {
    const t = trees[h.i],
      c = views.find((v) => v.i === h.shot)?.cams[0];
    if (!c) continue;
    reachD[h.i] = Math.min(reachD[h.i], ((t.height * c.ps) / h.s) * Math.pow(cl(c.th / 0.42, 0.3, 1.5), 0.75));
  }
  for (let i = 0; i < N; i++) {
    const t = trees[i],
      o = i * ST;
    if (!t.dress || t.seat || t.ruler || reachD[i] > 1e8) continue;
    const x = cl((reachD[i] - seam0) / 500, 0, 1),
      w = x * x * (3 - 2 * x),
      add = w - F[o + 21];
    if (add > 0) {
      for (let j = 0; j < 3; j++) F[o + 16 + j] += (1 - F[o + 16 + j]) * 0.3 * add;
      F[o + 20] += (1 - F[o + 20]) * 0.4 * add;
      F[o + 21] = w;
    }
  }
  const endC = views.length ? views[views.length - 1].cams : [];
  if (endC.length) {
    const dd = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let b = 1e9;
      for (const c of endC) b = Math.min(b, Math.hypot(c.p[0] - trees[i].x, c.p[2] - trees[i].z));
      dd[i] = b;
    }
    const seenD = hits
      .filter((h) => h.shot === views[views.length - 1].i)
      .map((h) => dd[h.i])
      .sort((a, b) => a - b);
    const R = seenD.length > 50 ? seenD[(seenD.length * 0.98) | 0] : 700;
    for (let i = 0; i < N; i++) F[i * ST + 25] = cl((dd[i] / R - 0.55) / 0.45, 0, 1);
  } else for (let i = 0; i < N; i++) F[i * ST + 25] = 0;
  const wt = new Float32Array(NL * NV),
    we = new Float32Array(NL * NV),
    ws = new Float32Array(NL * NV),
    wm = new Float32Array(NL * NV);
  for (const h of hits) {
    const i = h.i,
      a = ((h.az - YAW[i]) * F[i * ST + 19]) / STEP,
      v0 = Math.floor(a),
      f = a - v0,
      l = slot.get(mod[i]) * NV,
      w = h.s * h.s;
    for (const [v, k] of [
      [v0, 1 - f],
      [v0 + 1, f],
    ]) {
      if (k < 0.2) continue;
      const j = l + (((v % NV) + NV) % NV);
      wt[j] += w * k;
      we[j] += h.el * w * k;
      ws[j] += h.s * w * k;
      if (h.s > wm[j]) wm[j] = h.s;
    }
  }
  const maxCards = G('fcards', NL > 85 ? 560 : 480),
    order = [];
  for (let l = 0; l < NL; l++) {
    let best = -1,
      tot = 0;
    for (let v = 0; v < NV; v++) {
      tot += wt[l * NV + v];
      if (best < 0 || wt[l * NV + v] > wt[l * NV + best]) best = v;
    }
    if (tot <= 0) {
      for (let v = 0; v < NV; v += views.length ? 8 : 2) order.push([l * NV + v, 1e12]);
      continue;
    }
    for (let v = 0; v < NV; v++) {
      const w = wt[l * NV + v];
      if (v === best) order.push([l * NV + v, 1e12 + w]);
      else if (w > tot * 0.01) order.push([l * NV + v, w]);
    }
  }
  order.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const chosen = order
    .slice(0, Math.max(maxCards, NL))
    .map((o) => o[0])
    .sort((a, b) => a - b);
  const bpx = G('fbpx', 1.3),
    lfine = G('flfine', 2.0),
    MAP = new Uint32Array(NL * NV),
    cards = [],
    have = new Int32Array(NL * NV).fill(-1);
  const bigPx = G('fbig', 120),
    nBig = G('fbigs', 48);
  const bigSet = new Set(
    chosen
      .filter((j) => wm[j] > bigPx && MODELS[used[(j / NV) | 0]].spec.sp !== 'snag')
      .sort((a, b) => wm[b] - wm[a] || a - b)
      .slice(0, nBig),
  );
  const big = chosen.map((j) => (bigSet.has(j) ? 1 : 0)),
    cols = colsFor(chosen.length + 3 * bigSet.size),
    lay = { cols, big, ...layout(big, cols) };
  chosen.forEach((j, c) => {
    const l = (j / NV) | 0,
      v = j % NV,
      B = built[l],
      S = MODELS[used[l]].spec,
      kind = S.sp === 'snag' ? 2 : S.sp === 'larch' ? 0 : 1;
    const px = wt[j] > 0 ? ws[j] / wt[j] : 100,
      ar = B.outline * px * px,
      seen = wt[j] > 0 ? Math.max(px, 0.5 * (px + wm[j])) : 100;
    const fine = B.arch ? lfine : 1;
    const cnt =
      kind === 2 || big[c]
        ? B.n * 1.3
        : cl((Math.max(ar, B.outline * seen * seen) / bpx) * 1.4 * fine, 500 * fine, B.n * 1.3);
    have[j] = lay.at[c] + (big[c] ? BIG : 0);
    cards.push([
      v * STEP,
      wt[j] > 0 ? cl(we[j] / wt[j], -0.2, 0.4) : 0.05,
      l,
      kind,
      B.hw,
      B.hh,
      B.yc,
      hash1(l * 7 + 1),
      B.base,
      B.top,
      cnt,
      big[c] ? Math.max(seen, 0.8 * wm[j]) : seen,
      1,
      B.n,
      B.airy || 0,
      B.arch ? 1 + B.opens : B.stem ? -1 : 0,
    ]);
  });
  for (let l = 0; l < NL; l++)
    for (let v = 0; v < NV; v++)
      for (let d = 0; d <= NV / 2; d++) {
        const c =
          have[l * NV + ((v + d) % NV)] >= 0 ? have[l * NV + ((v + d) % NV)] : have[l * NV + ((v - d + NV) % NV)];
        if (c >= 0) {
          MAP[l * NV + v] = c;
          break;
        }
      }
  const LIB = new Float32Array(NL * 16);
  built.forEach((B, l) =>
    LIB.set([B.hw, B.hh, B.yc, B.r, ...B.ext, B.own || 0, B.arch ? 1 : 0, stemFlags(MODELS[used[l]].spec, B)], l * 16),
  );
  const wd = woodGrove(
    ctx,
    trees,
    F,
    RAD,
    (i) => !/veteran|hero|ruler|hurt|bare|flag|edge|sparse|under/.test(MODELS[mod[i]].spec.cls),
  );
  if (wd) ({ F, RAD, N } = wd);
  const bufT = ctx.buffer(F, U.STORAGE),
    bufE = ctx.buffer(E, U.STORAGE),
    bufL = ctx.buffer(LIB, U.STORAGE),
    bufM = ctx.buffer(MAP, U.STORAGE);
  const bufV = dev.createBuffer({ size: N * 4, usage: U.STORAGE | U.COPY_DST }),
    bufC = dev.createBuffer({ size: N * 96, usage: U.STORAGE | U.COPY_SRC });
  const KU = new Float32Array(NK * 4),
    bufK = dev.createBuffer({ size: NK * 16, usage: U.UNIFORM | U.COPY_DST });
  let stale = true;
  const BAKED = [
    'bough',
    'trace',
    'tip',
    'scat',
    'glow',
    'full',
    'notch',
    'split',
    'ldeep',
    'lhue',
    'lfill',
    'tuft',
    'ctuft',
    'clus',
    'cclus',
    'glint',
    'age',
    'lopen',
    'near',
    'limb',
    'cgap',
    'larcho',
    'trel',
    'tvert',
    'tside',
    'tinner',
    'lrel',
    'lstem',
    'bdist',
    'snagw',
    'bark',
  ];
  const tune = (o) => {
    if (o) for (const k of BAKED) if (k in o && o[k] !== look[k]) stale = true;
    Object.assign(look, o || {});
    KEYS.forEach((k, i) => (KU[i] = look[k] ?? 0));
    dev.queue.writeBuffer(bufK, 0, KU);
  };
  tune();
  ctx.treeStats ||= {};
  const stats = (ctx.treeStats.grove = {
    trees: N,
    stock: left,
    models: NL,
    views: cards.length,
    viewsWanted: order.length,
    bigViews: bigSet.size,
    faced: face ? face.size : 0,
    wide: WD.map((w) => +w.out.toFixed(3)),
    crownW: meanW.map((w) => +w.toFixed(3)),
    genMs: performance.now() - t0,
    siteMs: tSite,
    standMs,
    waitMs: tGen,
    tufts: built.reduce((s, b) => s + b.tufts, 0),
    picks,
    tune,
    look,
    MB: (E.byteLength + F.byteLength + N * 100) / 1e6,
    read: async () => {
      const b = dev.createBuffer({ size: N * 96, usage: U.MAP_READ | U.COPY_DST }),
        e = dev.createCommandEncoder();
      e.copyBufferToBuffer(bufC, 0, b, 0, N * 96);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const r = new Float32Array(b.getMappedRange().slice(0));
      b.destroy();
      return { C: r, F, ST };
    },
  });
  const idx = [],
    meshes = MESH.map(([c, r], m) => {
      const a = idx.length;
      for (let y = 0; y < r; y++)
        for (let x = 0; x < c; x++) {
          const v = m * 256 + y * 16 + x;
          idx.push(v, v + 1, v + 17, v, v + 17, v + 16);
        }
      return [a, idx.length - a];
    });
  const bufX = ctx.buffer(new Uint16Array(idx), U.INDEX);
  const runs = [
    [0, 0],
    [0, 0],
  ];
  let cacheP = null,
    cacheG = null,
    cached = 0,
    atlas = null;
  let swAtlas = null;
  const setup = async () => {
    const P = warm(ctx, true);
    cacheG = lightGroup(ctx, CACHE, bufT, bufC, () =>
      mkG(dev, P.l3, [
        [0, bufT],
        [3, bufC],
      ]),
    );
    P.d2.bindGroup = mkG(dev, P.l2, [
      [0, bufT],
      [1, bufE],
    ]);
    P.d2.draw = (p, v) => {
      if (v.kind === 'shadow') p.draw(SCN * 3, N);
    };
    const job = makeCards(ctx, bufE, bufK, cards, BODY, lay, P.cards);
    const d1 = P.d1;
    d1.draw = (p, v) => {
      if (v.kind !== 'main' || ctx.treeStats?.off || stats.off || !d1.bindGroup) return;
      p.setIndexBuffer(bufX, 'uint16');
      for (let m = 1; m >= 0; m--) if (runs[m][1]) p.drawIndexed(meshes[m][1], runs[m][1], meshes[m][0], 0, runs[m][0]);
    };
    atlas = await job;
    stats.MB += atlas.MB;
    swAtlas = earlyAtlas(
      ctx,
      atlas,
      () => SWIFT_BAKE(BODY),
      () => stale && !(stale = false),
    );
    d1.bindGroup = mkG(dev, P.l1, [
      [0, bufT],
      [2, bufV],
      [3, bufC],
      [4, bufK],
      [5, bufL],
      [6, bufM],
      [7, atlas.A.createView()],
      [8, atlas.B.createView()],
    ]);
    cacheP = await P.kp;
    await Promise.all([d1.job, P.d2.job]);
  };
  const early = ctx.frameBGL && !ctx.engine?.isolate && G('fearly', 1) ? setup() : null;
  early?.catch(() => {});
  hooks.lateInit = () => early || setup();
  const vis = new Uint32Array(N),
    key = new Uint16Array(N),
    bins = new Uint32Array(1025),
    inst = new Uint32Array(N),
    pl = new Float32Array(16);
  const small = G('fsmall', 70);
  const N0 = trees.length,
    keys = treeKeys(F, N0, ST, 3),
    sent = globalThis.__hiddenProbe ? new Uint8Array(N) : null;
  let hidden = await loadHidden(ctx, keys, 'g');
  if (!hidden && !sent && Q) {
    try {
      const M = await import('../../valleyhide.js');
      if (M.landHidden) {
        const H8 = new Float32Array(N0 * 8);
        for (let i = 0; i < N0; i++)
          H8.set([F[i * ST], F[i * ST + 1], F[i * ST + 2], F[i * ST + 3], 0, 0, (wd ? wd.R0 : RAD)[i], 0], i * 8);
        hidden = await M.landHidden(ctx, H8, 8, 6);
        stats.landHide = hidden;
      }
    } catch {}
  }
  if (sent) globalThis.__hiddenProbe('g', { N, keys, sent, stats });
  const emit = (nv) => {
    let big = 0;
    for (let k = 1; k <= 512; k++) big += bins[k];
    for (let k = 0; k < 1024; k++) bins[k + 1] += bins[k];
    for (let j = 0; j < nv; j++) inst[bins[key[j]]++] = vis[j];
    runs[1][1] = big;
    runs[0][0] = big;
    runs[0][1] = nv - big;
    if (nv) dev.queue.writeBuffer(bufV, 0, inst.buffer, 0, nv * 4);
    stats.vis = nv;
  };
  const owO = offsets(F, N, ST);
  const path = G('ffix', 1) && !sent ? await filmViews(8, 0.1) : [],
    fixed = new Map();
  let cur = -1,
    free = -1;
  const fixFor = (S) => {
    let L = fixed.get(S.i);
    if (L) return L;
    let hid = null;
    if (hidden) {
      hid = new Uint8Array(N).fill(1);
      for (const c of S.cams) {
        const m = hidden.at({ camPos: c.p, t: c.t, viewProj: vpOf(c) });
        if (!m) {
          hid = null;
          break;
        }
        for (let i = 0; i < N; i++) hid[i] &= m[i];
      }
    }
    const K2 = shotKeys(S, F, ST, RAD, small, hid);
    let nv = 0;
    bins.fill(0);
    for (let i = 0; i < N; i++)
      if (K2[i] >= 0) {
        vis[nv] = i;
        key[nv++] = K2[i];
        bins[K2[i] + 1]++;
      }
    emit(nv);
    fixed.set(S.i, (L = { inst: inst.slice(0, nv), big: runs[1][1] }));
    return L;
  };
  if (!wd) for (const S of path) fixFor(S);
  runs[0][1] = runs[1][1] = 0;
  stats.vis = 0;
  const onPath = (fr) => {
    if (Math.abs(fr.width / fr.height - 16 / 9) > 0.03) return null;
    const m = fr.viewProj,
      fl = Math.hypot(m[3], m[7], m[11]) || 1;
    return shotNear(path, fr.camPos, [m[3] / fl, m[7] / fl, m[11] / fl], fl / (Math.hypot(m[1], m[5], m[9]) || 1));
  };
  hooks.update = (t, fr) => {
    const tc0 = performance.now(),
      m = fr.viewProj,
      c = fr.camPos;
    const S0 = path.length ? onPath(staged(fr)) : null,
      S = fieldOn() || wd ? null : S0,
      fr2 = S0 || !path.length ? 0 : 1;
    if (fr2 !== free) {
      free = fr2;
      KU[NK * 4 - 1] = free;
      dev.queue.writeBuffer(bufK, 0, KU);
    }
    if (S) {
      if (cur !== S.i) {
        const L = fixFor(S),
          nv = L.inst.length;
        cur = S.i;
        runs[1][1] = L.big;
        runs[0][0] = L.big;
        runs[0][1] = nv - L.big;
        if (nv) dev.queue.writeBuffer(bufV, 0, L.inst);
        stats.vis = nv;
        stats.skipped = 0;
      }
      stats.shot = S.i;
      stats.cpu = performance.now() - tc0;
      return;
    }
    cur = -1;
    stats.shot = -1;
    for (let q = 0; q < 4; q++) {
      const a = q >> 1,
        s = q & 1 ? -1 : 1,
        x = m[3] + s * m[a],
        y = m[7] + s * m[4 + a],
        z = m[11] + s * m[8 + a],
        w = m[15] + s * m[12 + a],
        l = 1 / (Math.hypot(x, y, z) || 1);
      pl[q * 4] = x * l;
      pl[q * 4 + 1] = y * l;
      pl[q * 4 + 2] = z * l;
      pl[q * 4 + 3] = w * l;
    }
    const ps = fr.height * 0.5 * Math.hypot(m[1], m[5], m[9]);
    let nv = 0,
      skipped = 0;
    bins.fill(0);
    const hid = hidden && !fieldOn() && !wd ? hidden.at(fr) : null,
      ow = owO();
    if (sent) sent.fill(0);
    for (let i = 0; i < N; i++) {
      if (hid && hid[i]) {
        skipped++;
        continue;
      }
      const o = i * ST,
        h = F[o + 3],
        x = F[o] + ow[i * 3],
        y = F[o + 1] + h * 0.5 + ow[i * 3 + 1],
        z = F[o + 2] + ow[i * 3 + 2],
        rad = h * 0.6 + RAD[i] + 1;
      if (
        pl[0] * x + pl[1] * y + pl[2] * z + pl[3] < -rad ||
        pl[4] * x + pl[5] * y + pl[6] * z + pl[7] < -rad ||
        pl[8] * x + pl[9] * y + pl[10] * z + pl[11] < -rad ||
        pl[12] * x + pl[13] * y + pl[14] * z + pl[15] < -rad
      )
        continue;
      const dx = x - ow[i * 3] - c[0],
        dy = y - ow[i * 3 + 1] - c[1],
        dz = z - ow[i * 3 + 2] - c[2],
        d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const k = Math.min(511, (Math.log2(d) * 40) | 0) + ((h * ps) / d < small ? 512 : 0);
      vis[nv] = i;
      key[nv++] = k;
      bins[k + 1]++;
      if (sent) sent[i] = 1;
    }
    emit(nv);
    stats.skipped = skipped;
    stats.cpu = performance.now() - tc0;
  };
  hooks.prepare = (e) => {
    if (swAtlas?.stale()) stale = true;
    if (atlas && stale) {
      stale = false;
      const b = dev.createCommandEncoder(),
        done = atlas.bake(b);
      dev.queue.submit([b.finish()]);
      dev.queue.onSubmittedWorkDone().then(done);
    }
    if (!cacheP || cached > 2) return;
    cached++;
    const p = e.beginComputePass();
    p.setPipeline(cacheP);
    p.setBindGroup(0, ctx.engine.mainView.bg);
    p.setBindGroup(1, cacheG);
    p.dispatchWorkgroups(Math.min(65535, Math.ceil(N / 64)));
    p.end();
  };
  return hooks;
}
