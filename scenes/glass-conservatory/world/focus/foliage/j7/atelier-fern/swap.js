import { reach as __hr_reach, depthMaps as __hr_depthMaps } from '../../../../heir/plant/lean.js';

import { editable, views, nearEvent, xfP, xfD, seedOf, EVENTS } from '../geo.js';
import { cut, cutInst, added, windClass, windAlong, windW, tagAt } from './_core.js';
import { readFronds, depthMaps, open } from '../../fern/read.js';
import * as W from '../../../../layout.js';
import { SUN_DIR } from '../../../../plan/light.js';
import { growHero, EDITED } from './heroes.js';
import { layoutSpecimen, growLaid } from './kinds.js';
import { pieces } from './atpiece.js';
import { growFrond, grownTag, cellU, cellV, heading, FORMS, DETAIL } from './frond.js';
import { exposure } from './light.js';
import { finalWind } from './kitutil.js';
import { add, sub, mul, madd, dot, cross, len, norm, lerp3, clamp, mix, ss, rng, Out, resample, RAD } from './lib.js';
import { RULES, SHOTS } from './site.js';
import { HEROES, HIDDEN, SPECIMENS } from './compose.js';

const fract = (x) => x - Math.floor(x);
const K = 12;
export const yawTo = (dx, dz) => Math.atan2(-dz, dx);
export const towardOf = (at, yaw, e) => {
  const dx = e[0] - at[0],
    dz = e[2] - at[2],
    c = Math.cos(yaw),
    n = Math.sin(yaw);
  return Math.atan2(n * dx + c * dz, c * dx - n * dz) / RAD;
};
const toWorld = (at, yaw) => {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  return (p) => [at[0] + c * p[0] + n * p[2], at[1] + p[1], at[2] - n * p[0] + c * p[2]];
};

const GUARD = EVENTS.filter((s) => s.eye).map((s) => ({
  c: s.center,
  e: s.eye,
  r: Math.min((s.radius || 0.5) + 0.1, 0.9),
  to: s.to,
}));
const segD = (p, a, b) => {
  const d = sub(b, a),
    t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1));
  return len(sub(p, madd(a, d, t)));
};
const guarded = (p, pad) =>
  GUARD.some(
    (G) =>
      len(sub(p, G.c)) < G.r + pad ||
      segD(p, G.e, G.c) < 0.35 + pad ||
      (G.to && Math.hypot(p[0] - G.to[0], p[2] - G.to[2]) < 0.8 + pad),
  );

export function roomAt(at, yaw, over = 0.25) {
  const X = toWorld(at, yaw);
  return (pts) => {
    for (let i = 4; i < pts.length; i++) {
      const [x, y, z] = X(pts[i]);
      if (
        !W.inside(x, y, z, 0.15) ||
        W.pathSD(x, z) < -(over + clamp(pts[i][1] - 0.3, 0, 0.5) * 0.6) ||
        nearEvent(x, y, z, 0.15) ||
        W.COLUMNS.some((q) => Math.hypot(x - q[0], z - q[1]) < W.COLUMN_R + 0.12) ||
        (W.pathSD(x, z) > 0.05 && W.blocked(x, y, z, 0.03))
      )
        return i / pts.length;
    }
    return 1;
  };
}

function measure(g, F, rd) {
  if (F.m) return F.m;
  const P = g.position,
    { o, L } = resample(F.spine, 8),
    reach = new Float32Array(9),
    gs = new Float32Array(9),
    gn = new Float32Array(9);
  const step = Math.max(1, ((F.hi - F.b0) / 240) | 0);
  let u0 = 9,
    far = 0;
  const tEnd = norm(sub(o[8], o[7]));
  for (let i = F.b0; i <= F.hi; i += step) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    let b = 1e9,
      bk = 0;
    for (let k = 0; k <= 8; k++) {
      const q = o[k],
        d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
      if (d < b) {
        b = d;
        bk = k;
      }
    }
    b = Math.sqrt(b);
    if (b > reach[bk]) reach[bk] = b;
    if (bk < u0) u0 = bk;
    gs[bk] += rd(i);
    gn[bk]++;
    const ov = (x - o[8][0]) * tEnd[0] + (y - o[8][1]) * tEnd[1] + (z - o[8][2]) * tEnd[2];
    if (ov > far) far = ov;
  }
  let mx = 0,
    mk = 0,
    sum = 0,
    n = 0;
  for (let k = 0; k <= 8; k++) {
    if (reach[k] > mx) {
      mx = reach[k];
      mk = k;
    }
    sum += gs[k];
    n += gn[k];
  }
  const gain = n ? sum / n : 0,
    prof = [];
  for (let k = 0; k <= 8; k++) {
    let a = 0,
      c = 0;
    for (let j = Math.max(0, k - 1); j <= Math.min(8, k + 1); j++) {
      a += gs[j];
      c += gn[j];
    }
    prof.push(c ? a / c : gain);
  }
  return (F.m = { L, wide: mx / (L || 1), peak: mk / 8, over: Math.min(far, L * 0.2), gain, prof, stipe: u0 / 8 });
}

function gather(parts, near, X, maidAt) {
  const items = [],
    maids = [],
    fore = [];
  for (const p of parts) {
    if (
      !editable(p) ||
      (p.gen !== 'understory' && p.gen !== 'detail') ||
      /bloom|litter|pad_|^veil-|^hrExtra-/.test(p.name || '')
    )
      continue;
    const g = p.geometry,
      M = p.instances,
      E = g.extra;
    let hits = null;
    if (M) {
      hits = [];
      for (let o = 0; o < M.length; o += 16)
        if (Math.hypot(M[o], M[o + 4], M[o + 8]) > 1e-3 && near(M[o + 3], M[o + 11])) hits.push(o);
      if (!hits.length) continue;
    }
    const c0 = Math.floor(E[g.index[0] * 4 + 2] + 1e-4) >> 5;
    if (M && c0 !== 8 && c0 !== 10) continue;
    if (c0 === 10 && !M && /fore/.test(p.name)) {
      fore.push(p);
      continue;
    }
    const rd = X.of(p) || ((v) => X.at(g, v));
    if (c0 === 10 && M) {
      if (maidAt.length && p.gen === 'understory')
        for (const o of hits)
          if (maidAt.some((s) => Math.hypot(M[o + 3] - s[0], M[o + 11] - s[1]) < 1))
            maids.push({ grp: { p, o }, root: [M[o + 3], M[o + 7], M[o + 11]], area: 0 });
      continue;
    }
    const F = readFronds(g, M ? null : near);
    if (!F.length) continue;
    const taxon = (/(athyrium|thelypteris|dryopteris|davallia|nephrolepis)/.exec(p.name) || [])[1],
      kind = /regrown/.test(p.name) ? 'fine' : p.gen === 'detail' ? 'detail' : 'stock';
    if (taxon === 'nephrolepis') continue;
    if (M) {
      let t = 0;
      for (const f of F) t += f.tris;
      if (t * 3 < g.index.length * 0.85) continue;
      for (const o of hits) {
        const s = Math.hypot(M[o], M[o + 4], M[o + 8]),
          grp = { p, o },
          gi = X.inst(M[o + 15]);
        for (const f of F) {
          const m = measure(g, f, rd);
          items.push({
            f,
            m,
            grp,
            S: f.spine.map((q) => xfP(M, o, ...q)),
            n: xfD(M, o, ...f.n),
            L: (m.L + m.over) * s,
            area: f.area * s * s,
            gi,
            taxon,
            kind,
            ip: [M[o + 12], M[o + 13]],
          });
        }
      }
    } else
      for (const f of F) {
        const m = measure(g, f, rd);
        items.push({
          f,
          m,
          rd,
          grp: { p, f },
          S: f.spine,
          n: f.n,
          L: m.L + m.over,
          area: f.area,
          gi: 0,
          taxon,
          kind,
          ip: [0, 0],
        });
      }
  }
  items.sort((a, b) => b.L - a.L);
  const crowns = [],
    grid = new Map(),
    key = (i, j) => (i + 500) * 1000 + j + 500;
  const find = (b, rad, G, list) => {
    const i = Math.floor(b[0] / 0.5),
      j = Math.floor(b[2] / 0.5);
    let c = null,
      bd = rad;
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (const k of G.get(key(i + u, j + v)) || []) {
          const d = Math.hypot(k.root[0] - b[0], (k.root[1] - b[1]) * 0.7, k.root[2] - b[2]);
          if (d < bd) {
            bd = d;
            c = k;
          }
        }
    return c;
  };
  const make = (b, G, list, cls) => {
    const c = { root: b, cls, list: [], area: 0, sc: {} },
      k = key(Math.floor(b[0] / 0.5), Math.floor(b[2] / 0.5));
    (G.get(k) || G.set(k, []).get(k)).push(c);
    list.push(c);
    return c;
  };
  for (const it of items) {
    const c = it.grp.c || find(it.S[0], 0.2, grid, crowns) || make(it.S[0], grid, crowns, 8);
    it.grp.c = c;
    c.list.push(it);
    c.area += it.area;
    if (it.taxon) c.taxon ||= it.taxon;
    c.kind ||= it.kind;
  }
  const g2 = new Map(),
    mc = [];
  for (const it of maids) {
    const c = find(it.root, 0.3, g2, mc) || make(it.root, g2, mc, 10);
    c.list.push(it);
    c.area += it.area;
  }
  return { crowns: [...crowns, ...mc], fore };
}

function merit(C, V) {
  for (const c of C) {
    c.sc = {};
    c.size = 0;
    c.best = 0;
    if (c.cls === 10) continue;
    for (const it of c.list) {
      it.size = 0;
      const pts = [3, 5, 7, 9, 11].map((k) => it.S[Math.round(((it.S.length - 1) * k) / 12)]),
        L = it.L,
        w = it.area / pts.length;
      for (const v of V) {
        const dx = c.root[0] - v.e[0],
          dz = c.root[2] - v.e[2];
        if (dx * dx + dz * dz > v.far * v.far) continue;
        for (const q of pts) {
          const z = open(v, q, 0.3 + L * 0.3);
          if (!z) continue;
          const s = w / (z * z * v.tv * v.tv * 7.11);
          (c.acc ||= {})[v.i] = (c.acc[v.i] || 0) + s;
          const sz = L / (2 * z * v.tv);
          if (sz > it.size) it.size = sz;
        }
      }
    }
    for (const i in c.acc || {}) {
      const v = V[i],
        s = c.acc[i];
      if (s > (c.sc[v.shot] || 0)) c.sc[v.shot] = s;
      if (s > c.best) {
        c.best = s;
        c.shot = v.shot;
        c.view = v;
      }
    }
    for (const it of c.list) c.size = Math.max(c.size, it.size);
    if (c.view && c.cls === 8)
      for (const it of c.list) {
        const z = Math.max(0.5, len(sub(it.S[it.S.length >> 1], c.view.e)));
        if (!it.size) it.size = (0.6 * it.L) / (2 * z * c.view.tv);
      }
  }
}

function plantOf(tag, ip) {
  if (!ip) return tag & 31;
  const want = fract((tag & 31) * 0.0313725 + ip * 0.731);
  let best = 0,
    bd = 9;
  for (let k = 0; k < 32; k++) {
    let d = Math.abs(fract(k * 0.0313725) - want);
    d = Math.min(d, 1 - d);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best;
}

function carryWind(M, v0, v1, src) {
  const d = M.d,
    wc = windClass(src.w4),
    wa = windAlong(src.w4) || 1,
    fl = (Math.min(src.fl || 0.3, 0.45) / 0.3) * (src.k ?? 0.7);
  for (let i = v0; i < v1; i++) {
    const o = i * 20 + 12,
      x = d[o] / 0.7,
      a = clamp(Math.sqrt(0.25 + 2 * x) - 0.5),
      f = Math.min(0.45, d[o + 2] * fl * (src.k ? 1 : a));
    d[o] = src.wmax * a * a * (0.6 + 0.4 * a) * (src.k ? 1 : 0.92);
    d[o + 1] = src.ph;
    d[o + 2] = f;
    d[o + 3] = windW(wc, a * wa);
    if (src.code !== undefined) {
      if (f > 0) {
        d[o + 1] = -(src.code + 1 + 65536 * 64);
        d[o + 2] = Math.max(1 / 256, f * a);
      } else {
        d[o + 1] = (src.code >> 10) / 4096;
        d[o + 2] = 0;
      }
    }
  }
}

function rollToward(o, nrm) {
  const d = heading(o, len(sub(o[K], o[0]))),
    s0 = [-d[2], 0, d[0]],
    tm = norm(sub(o[8], o[4])),
    sm = norm(madd(s0, tm, -dot(s0, tm))),
    nm = cross(sm, tm);
  return Math.atan2(dot(nrm, sm), dot(nrm, nm));
}

export function siteOf(s) {
  const at = s.at.length === 3 ? s.at : [s.at[0], W.groundH(s.at[0], s.at[1]), s.at[1]],
    B = s.body || {};
  const floor = s.pot
    ? (x, z, u) =>
        Math.hypot(x - at[0], z - at[2]) < s.pot[0] + 0.04 ? at[1] + (u < 0.15 ? -1 : 0.04) : at[1] - s.pot[1]
    : (x, z, u) => {
        const g = W.groundH(x, z),
          sd = W.pathSD(x, z);
        return (
          Math.max(g, s.at.length === 3 ? -9 : -0.02) +
          (u < 0.3 ? -1 : 0.035 + 0.1 * (1 - ss(0.0, 0.16, Math.abs(sd - 0.05))))
        );
      };
  const A =
    B.avoid &&
    (() => {
      const [e, t, w, h, far] = B.avoid,
        f = norm(sub(t, e)),
        r = norm(cross(f, [0, 1, 0])),
        u = cross(r, f);
      return (p) => {
        const d = sub(p, e),
          z = dot(d, f);
        return z > 0.1 && z < far && Math.abs(dot(d, r)) < w * z && Math.abs(dot(d, u)) < h * z;
      };
    })();
  const keep = (f) =>
    s.room === false ||
    !f.pts.some(
      (p, i) =>
        i > 5 &&
        (nearEvent(p[0], p[1], p[2], B.pad ?? 0) ||
          (A && A(p)) ||
          (!s.pot && W.pathSD(p[0], p[2]) < -(B.over ?? 0.5)) ||
          (B.box && (p[0] < B.box[0] || p[0] > B.box[1] || p[2] < B.box[2] || p[2] > B.box[3]))),
    );
  return { at, floor, keep, sun: SUN_DIR };
}
function growSpecimen(M, s, gain, plant, log, cutA) {
  const env = siteOf(s),
    at = env.at,
    list = layoutSpecimen(s, at, env),
    v0 = M.n;
  const a = growLaid(M, s, at, list, { gain, plant });
  rawToFinal(M, v0, M.n, fract(at[0] * 0.37 + at[2] * 0.61));
  log.push(
    `specimen ${s.name} ${s.shot} n${list.length} g${gain.toFixed(2)} a${a.toFixed(2)}/${cutA.toFixed(2)} L${list
      .filter((f) => f.lead)
      .map((f) => f.L.toFixed(2))
      .join('/')}`,
  );
  return a;
}

function repose(o, L, age, k, r, guard) {
  const b = o[0],
    ch = sub(o[K], b),
    cl = len(ch) || 1e-3,
    cd = mul(ch, 1 / cl);
  const f1 = (u) => 4 * u * (1 - u),
    f2 = (u) => 10 * u * (1 - u) * (1 - 2 * u);
  let b1 = [0, 0, 0],
    b2 = [0, 0, 0],
    w1 = 0,
    w2 = 0;
  for (let i = 1; i < K; i++) {
    const u = i / K,
      d = sub(o[i], madd(b, ch, u));
    b1 = madd(b1, d, f1(u));
    b2 = madd(b2, d, f2(u));
    w1 += f1(u) ** 2;
    w2 += f2(u) ** 2;
  }
  let bow = mul(b1, 1 / w1);
  b2 = mul(b2, 0.6 / w2);
  const side = norm(cross([0, 1, 0], cd));
  let up = madd([0, 1, 0], cd, -cd[1]);
  up = len(up) < 0.15 ? mul(norm([cd[0] + 1e-3, 0, cd[2]]), -1) : norm(up);
  if (guard || k <= 0)
    return o.map((p, i) => {
      const u = i / K;
      return lerp3(p, add(madd(b, ch, u), add(mul(bow, f1(u)), mul(b2, f2(u)))), 0.6);
    });
  bow = madd(bow, side, -0.6 * dot(bow, side));
  b2 = madd(b2, side, -dot(b2, side));
  const have = dot(bow, up),
    want = cl * mix(0.14, 0.22, age);
  bow = madd(bow, up, (want > have ? want - have : have > cl * 0.32 ? (cl * 0.32 - have) * 0.5 : 0) * k);
  const sag = cl * mix(-0.03, 0.08, age) * k,
    sweep = cl * r.s(0.05) * k;
  const out = [];
  for (let i = 0; i <= K; i++) {
    const u = i / K;
    let p = add(madd(b, ch, u), add(mul(bow, f1(u)), mul(b2, f2(u))));
    p = madd(p, side, sweep * u * u);
    p[1] -= sag * u * u * u;
    p[1] += sag * 0.5 * f1(u);
    if (i > 3) {
      const fl = Math.min(W.groundH(p[0], p[2]) + 0.04, o[i][1]);
      if (p[1] < fl) p[1] = fl;
    }
    out.push(p);
  }
  return out;
}

const tint = (c, k, h) => [c[0] * k * (1 + 0.2 * h), c[1] * k, c[2] * k * (1 - 0.25 * h)];
const ageT = (a) => (a < 0.4 ? mix(1.25, 1, a / 0.4) : mix(1, 0.8, (a - 0.4) / 0.6));

function planCrown(c, R) {
  const r = rng(seedOf(...c.root) || 1),
    list = c.list,
    fine = c.kind === 'fine';
  const centre = mul(
    list.reduce((a, it) => add(a, it.S[0]), [0, 0, 0]),
    1 / list.length,
  );
  const mean = [0, 0, 0];
  let wide = 0,
    peak = 0,
    tr = 0,
    gain = 0,
    Lmean = 0,
    age0 = 0;
  for (const it of list) {
    const w = it.area / c.area;
    for (let k = 0; k < 3; k++) mean[k] += it.f.col[k] * w;
    wide += it.m.wide * w;
    peak += it.m.peak * w;
    tr += it.f.tr * w;
    age0 += it.f.age * w;
    gain += (it.m.gain + it.gi) * w;
    Lmean += it.L / list.length;
  }
  const taxon = c.taxon || (peak < 0.4 ? 'davallia' : peak < 0.5 ? 'thelypteris' : 'athyrium'),
    form = FORMS[taxon] || FORMS.athyrium;
  const guard = guarded(centre, Lmean * 0.9) || c.kind === 'detail';
  Object.assign(c, { centre, mean, form, taxon, guard, gain, Lmean });
  const SH0 = c.rule || {};
  const hue0 = form.hue + (SH0.hue ?? 0) + (R.hue ?? 0) + r.s(R.spread),
    tone0 = 1 + r.s(R.vary ?? 0.07),
    tr0 = 1 + r.s(0.1);
  const plan = list.map((it) => {
    let S = it.S;
    const L0 = resample(S, 4).L;
    if (it.m.over > 0) {
      const e = S[S.length - 1];
      S = [...S, madd(e, norm(sub(e, S[S.length - 2])), (it.m.over / it.m.L) * L0)];
    }
    const o = resample(S, K);
    return { it, o: o.o, L: o.L };
  });
  const hs = plan.map((q) => q.o[7][1] - centre[1]),
    h0 = Math.min(...hs),
    h1 = Math.max(...hs);
  const base = plantOf(list[0].f.tag, list[0].ip[1]);
  const cv = { vee: r.s(0.05), droop: r.r(0.88, 1.12), hang: r.r(0.85, 1.15) };
  const con = SH0.contrast ?? R.contrast ?? 1;
  const L0 = list[0],
    ph0 = L0.ip[0] && L0.f.ph >= 0 ? fract(L0.f.ph + L0.ip[0] * 0.618) : L0.f.ph >= 0 ? L0.f.ph : fract(r() + 0.01),
    code0 = L0.f.code;
  return plan.map((q, i) => {
    const { it, o, L } = q,
      f = it.f,
      rank = h1 > h0 + 0.02 ? (hs[i] - h0) / (h1 - h0) : 0.5;
    const age = clamp(mix(0.85, 0.1, rank) + r.s(0.12));
    const keep = it.kind === 'fine' && it.rd && (SH0.refine ?? R.refine);
    let pts = keep ? o : repose(o, L, age, (SH0.pose ?? R.pose) * (fine ? 0.4 : 1), r, guard);
    const rs = resample(pts, K);
    pts = rs.o;
    const lim = fine ? 1.6 : (R.lean ?? 0.4);
    let roll = clamp(rollToward(pts, norm(it.n)) * (fine ? 1 : 0.7), -lim, lim);
    if (SH0.face && !guard && !keep)
      roll = mix(roll, clamp(rollToward(pts, norm(sub(c.view.e, pts[7]))), -0.7, 0.7), SH0.face);
    const prof = it.m.prof,
      g0 = mix(gain, it.m.gain + it.gi, fine ? 0.8 : 0.5);
    let detail = (SH0.sizes || R.sizes).findIndex((s) => it.size > s);
    if (detail < 0) detail = 3;
    const occ = (SH0.occ ?? 0) + (R.occ ?? 0) + mix(-0.12, 0.1, rank) * con;
    const own = fine ? 0.5 : 1;
    return {
      c,
      it,
      pts,
      L: rs.L,
      form,
      age,
      age0: clamp(mix(age0, f.age, 0.5) + (0.5 - rank) * 0.1, 0.1, 0.7),
      rank,
      guard,
      keep,
      seed: (r() * 1e6) | 0,
      detail,
      roll: roll + (guard || keep ? 0 : r.s(0.08)),
      twist: guard || keep ? 0 : r.s(0.15),
      col: lerp3(mean, f.col, fine ? 1 : 0.3),
      tone:
        R.gain *
        (SH0.gain ?? 1) *
        (fine ? 1 : (R.stockGain ?? 0.95)) *
        tone0 *
        (1 + mix(-0.12, 0.1, rank) * con * own) *
        (1 + r.s(0.04)),
      hue: hue0 + (0.45 - age) * 0.4 + r.s(0.06),
      tr0: mix(tr, f.tr, fine ? 1 : 0.4) * (fine ? 1 : (R.stockTr ?? 0.9)),
      glow: mix(1, ageT(age), con * own + 0.2) * (SH0.tr ?? 1) * tr0 * (1 + r.s(0.1)),
      gain: g0 + occ,
      occ,
      gainAt: (p, u) => {
        const x = clamp(u) * 8,
          j = Math.min(7, x | 0);
        return g0 + occ + (mix(prof[j], prof[j + 1], x - j) - it.m.gain) * 0.8;
      },
      wide: clamp((mix(wide, it.m.wide, fine ? 0.7 : 0.3) * (fine ? 0.92 : (R.wide ?? 0.95))) / form.max, 0.8, 1.25),
      droop: cv.droop * mix(0.9, 1.15, age) * r.r(0.93, 1.07),
      vee: cv.vee + mix(0.05, -0.05, age),
      hang: cv.hang,
      plant: fine || !R.mixIds ? base : (base + i * 5) & 31,
      stem: lerp3(f.stem, mean, 0.35).map((x) => x * 1.15),
      wind: { k: fine ? 1 : 0, wmax: f.wmax, w4: f.w4, fl: f.fl, code: code0, ph: ph0 },
    };
  });
}

function emit(M, q, R, fill, extra = {}) {
  return growFrond(M, {
    pts: q.pts,
    L: q.L,
    form: q.form,
    r: rng(q.seed + 1),
    col: tint(q.col, q.tone, q.hue),
    stem: q.stem,
    gain: q.gain,
    gainAt: q.gainAt,
    age: q.age,
    age0: q.age0,
    tr: clamp(q.tr0 * R.tr * q.form.tr * q.glow, 0.3, 1.2),
    plant: q.plant,
    detail: q.detail,
    wide: q.wide,
    fill,
    roll: q.roll,
    twist: q.twist,
    vee: q.vee,
    droop: q.droop,
    hang: q.hang,
    ...extra,
  });
}

const ALONG = { 2: [0, 0.7], 3: [0, 0.55, 0.88], 4: [0, 0.3, 0.68, 0.91] };
const ROUND = [
  [0, 0.92],
  [0.55, 1.0],
  [0.87, 0.66],
];
function refine(M, q, R) {
  const { f, rd, grp } = q.it,
    g = grp.p.geometry,
    P = g.position,
    N = g.normal,
    U = g.uv,
    C = g.color,
    Wd = g.wind,
    E = g.extra,
    I = g.index,
    st = M.st;
  const k = tint([1, 1, 1], q.tone, q.hue),
    tk = R.tr * q.form.tr * q.glow,
    r0 = fract(q.seed * 0.618),
    calm = R.calm ?? 0.25;
  const open = /doorway|opening/.test(grp.p.name),
    tag = grownTag(q.age, q.form.look, false, open),
    tagP = grownTag(q.age, q.form.look, true, open);
  const round = !R.noRound && q.it.size > (R.roundAt ?? 0.2);
  const state = (v, tg) => {
    const o = v * 4,
      blade = E[o] < 2;
    for (let j = 0; j < 3; j++) st[j] = C[o + j] * (blade ? k[j] : 1);
    st[3] = rd(v) + q.occ;
    for (let j = 0; j < 4; j++) {
      st[4 + j] = Wd[o + j];
      st[8 + j] = E[o + j];
    }
    if (blade) {
      const z = Math.floor(E[o + 2] + 1e-4),
        rn = E[o + 2] - z;
      st[9] = tagAt(E[o + 1], tg);
      st[10] = z + 0.02 + 0.96 * fract(r0 + (rn - 0.5) * (1 - calm) + 1);
      st[11] = clamp(E[o + 3] * tk, 0.3, 1.2);
    }
  };
  const copy = (v, u, w) => M.v(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], u, w);
  let t = f.t0;
  while (t < f.t1) {
    const t0 = t;
    let lo = I[t],
      hi = I[t];
    for (; t < f.t1; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = Math.min(a, b, c),
        h = Math.max(a, b, c);
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
    }
    const n = hi - lo + 1,
      rows = (n - 1) >> 1;
    if (lo >= f.b0 && (n === 5 || n === 7 || n === 9) && (t - t0) / 3 === n - 2 && E[lo * 4] < 2) {
      const e0 = U[hi * 2] - 0.5,
        along = open ? (U[lo * 2 + 1] - 0.08) / 0.84 : (U[lo * 2 + 1] - 0.14) / 0.5,
        reach = Math.abs(e0) / (open ? 0.46 : 0.36);
      const cu = cellU(along, e0),
        cv = cellV(reach);
      if (n === 5 && round) {
        const A = lo * 3,
          B = A + 3,
          C2 = A + 6,
          D2 = A + 9,
          T2 = A + 12;
        const m0 = [0, 1, 2].map((j) => (P[A + j] + P[B + j]) / 2),
          m1 = [0, 1, 2].map((j) => (P[C2 + j] + P[D2 + j]) / 2),
          m2 = [P[T2], P[T2 + 1], P[T2 + 2]];
        const h0 = [0, 1, 2].map((j) => (P[B + j] - P[A + j]) / 2 / 0.95),
          h1 = [0, 1, 2].map((j) => (P[D2 + j] - P[C2 + j]) / 2 / 0.9);
        const c0 = [0, 1, 2].map((j) => C[lo * 4 + j]),
          c1 = [0, 1, 2].map((j) => C[(lo + 2) * 4 + j]),
          c2 = [0, 1, 2].map((j) => C[(lo + 4) * 4 + j]);
        state(lo, tag);
        const at = (v, s) => {
          const w = v < 0.7 ? v / 0.7 : (v - 0.7) / 0.34,
            X = v < 0.7 ? m0 : m1,
            Y = v < 0.7 ? m1 : m2,
            H = v < 0.7 ? lerp3(h0, h1, w) : h1,
            cc = v < 0.7 ? lerp3(c0, c1, w) : lerp3(c1, c2, w);
          const na = v < 0.7 ? (s < 0 ? A : B) : s < 0 ? C2 : D2,
            nb = v < 0.7 ? (s < 0 ? C2 : D2) : T2,
            ww = Math.min(1, w);
          for (let j = 0; j < 3; j++) st[j] = cc[j] * k[j];
          return M.v(
            mix(X[0], Y[0], w) + H[0] * s,
            mix(X[1], Y[1], w) + H[1] * s,
            mix(X[2], Y[2], w) + H[2] * s,
            mix(N[na], N[nb], ww),
            mix(N[na + 1], N[nb + 1], ww),
            mix(N[na + 2], N[nb + 2], ww),
            cu + 0.9 * (0.5 + 0.5 * s),
            cv + 0.9 * Math.min(1, v),
          );
        };
        let a0 = -1,
          b0 = -1;
        for (const [v, w] of ROUND) {
          const a1 = at(v, -w),
            b1 = at(v, w);
          if (a0 >= 0) M.q(a0, b0, b1, a1);
          a0 = a1;
          b0 = b1;
        }
        M.t(a0, b0, at(1.02, 0.1));
        continue;
      }
      const v0 = M.n,
        W0 =
          Math.hypot(P[lo * 3] - P[lo * 3 + 3], P[lo * 3 + 1] - P[lo * 3 + 4], P[lo * 3 + 2] - P[lo * 3 + 5]) || 1e-6,
        ws = [];
      let wm = W0;
      for (let i = 0; i < rows; i++) {
        const a = (lo + 2 * i) * 3;
        ws.push(Math.hypot(P[a] - P[a + 3], P[a + 1] - P[a + 4], P[a + 2] - P[a + 5]));
        wm = Math.max(wm, ws[i]);
      }
      state(lo, tag);
      for (let i = 0; i < rows; i++)
        for (let s = 0; s < 2; s++) {
          const v = lo + 2 * i + s;
          for (let j = 0; j < 3; j++) st[j] = C[v * 4 + j] * k[j];
          copy(v, cu + 0.9 * (0.5 + ((s ? 0.5 : -0.5) * ws[i]) / wm), cv + 0.9 * ALONG[rows][i]);
        }
      for (let j = 0; j < 3; j++) st[j] = C[hi * 4 + j] * k[j];
      copy(hi, cu + 0.9 * 0.6, cv + 0.9);
      for (let i = t0; i < t; i += 3) M.t(I[i] - lo + v0, I[i + 1] - lo + v0, I[i + 2] - lo + v0);
      continue;
    }
    const v0 = M.n;
    for (let v = lo; v <= hi; v++) {
      state(v, tagP);
      copy(v, U[v * 2], U[v * 2 + 1]);
    }
    for (let i = t0; i < t; i += 3) M.t(I[i] - lo + v0, I[i + 1] - lo + v0, I[i + 2] - lo + v0);
  }
}

function append(M, g, X, yaw, gainOf) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw),
    v0 = M.n,
    P = g.position,
    N = g.normal,
    C = g.color,
    st = M.st;
  for (let i = 0, m = P.length / 3; i < m; i++) {
    const p = X([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]),
      a = N[i * 3],
      d = N[i * 3 + 2];
    for (let k = 0; k < 3; k++) st[k] = C[i * 4 + k];
    st[3] = gainOf(C[i * 4 + 3], p);
    for (let k = 0; k < 4; k++) {
      st[4 + k] = g.wind[i * 4 + k];
      st[8 + k] = g.extra[i * 4 + k];
    }
    M.v(p[0], p[1], p[2], c * a + n * d, N[i * 3 + 1], -n * a + c * d, g.uv[i * 2], g.uv[i * 2 + 1]);
  }
  for (let t = 0; t < g.index.length; t += 3) M.t(g.index[t] + v0, g.index[t + 1] + v0, g.index[t + 2] + v0);
  return v0;
}
function rawToFinal(M, v0, v1, phase) {
  const n = v1 - v0,
    g = {
      position: new Float32Array(n * 3),
      wind: new Float32Array(n * 4),
      extra: new Float32Array(n * 4),
      uv: new Float32Array(n * 2),
    },
    d = M.d;
  for (let i = 0; i < n; i++) {
    const o = (v0 + i) * 20;
    for (let k = 0; k < 3; k++) g.position[i * 3 + k] = d[o + k];
    for (let k = 0; k < 4; k++) {
      g.wind[i * 4 + k] = d[o + 12 + k];
      g.extra[i * 4 + k] = d[o + 16 + k];
    }
    g.wind[i * 4 + 1] = phase;
  }
  const Wf = finalWind([{ mat: 'leaf', geometry: g }])[0].geometry.wind;
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) d[(v0 + i) * 20 + 12 + k] = Wf[i * 4 + k];
}
export function rebuild(parts, ctx, opt = {}) {
  const tune = ctx.fol?.tune || ctx.engine?.options?.tune || {};
  const R = { ...RULES, ...opt },
    SH = { ...SHOTS, ...(opt.shots || {}) };
  const off = (k) => tune['fern_' + k] === 0 || tune['fern_' + k] === '0';
  if (off('compose')) Object.assign(R, { heroes: [], hidden: {}, specimens: [] });
  const on = (s) => SH[s] && !off(s),
    P = pieces(ctx),
    piece = (n, set) => !n || P.on(n, set || 'both');
  const heroes = (R.heroes || HEROES).filter((h) => on(h.shot) && piece(h.name, h.set));
  const specs = (R.specimens || SPECIMENS)
    .map((s, i) => ({ ...s, name: s.name || s.id || `${s.kind}-${s.seed}`, plant: s.plant ?? (i * 7 + 3) & 31 }))
    .filter((s) => on(s.shot) && piece(s.name, s.set));
  const X = exposure(ctx.engine);
  const V = views(3).map((v, i) => ({ ...v, i, far: SH[v.shot]?.far ?? 7 }));
  const busy = V.filter((v) => on(v.shot) && SH[v.shot].budget > 0);
  const spot = (s) => [s.at[0], s.at[s.at.length - 1]],
    spots = [...heroes, ...specs].map(spot);
  const near = (x, z) => {
    for (const s of spots) if (Math.abs(x - s[0]) < 1.6 && Math.abs(z - s[1]) < 1.6) return true;
    for (const v of busy) {
      const dx = x - v.e[0],
        dz = z - v.e[2];
      if (dx * dx + dz * dz < (v.far + 1) ** 2 && dx * v.f[0] + dz * v.f[2] > -1) return true;
    }
    return false;
  };
  const { crowns, fore } = gather(parts, near, X, specs.filter((s) => s.cutMaid).map(spot));
  if (busy.length) {
    const occ = [];
    for (const a of ctx.engine?.acts || [])
      for (const p of a.parts || [])
        if (p.geometry?.position && !p.instances) occ.push({ geometry: p.geometry, gen: 'act' });
    const N = __hr_reach(
      crowns.filter((c) => c.cls !== 10),
      V,
      (s) => on(s) && SH[s].budget > 0,
    );
    __hr_depthMaps([...parts, ...occ], N.V, 128, 72);
    merit(N.C, N.V);
  }
  const outs = {},
    out = (s) => (outs[s] ||= new Out(65536)),
    gone = [],
    whole = new Set(),
    log = [],
    own = [];
  const solo = (shot, id, kind, root) => {
    const M = new Out(16384);
    own.push({ shot, id, kind, root, M });
    return M;
  };
  for (const h0 of heroes) {
    const h = { ...EDITED[h0.name], ...h0 };
    const at = [h.at[0], h.at[1] ?? W.groundH(h.at[0], h.at[2]), h.at[2]];
    const yaw = h.face ? yawTo(h.face[0] - at[0], h.face[1] - at[2]) : h.yaw || 0,
      Xw = toWorld(at, yaw);
    for (const c of crowns)
      if (!c.taken && c.cls === (h.cls || 8) && Math.hypot(c.root[0] - at[0], c.root[2] - at[2]) < (h.clear ?? 0.4)) {
        c.taken = true;
        gone.push(c);
      }
    if (h.cls === 10)
      for (const p of fore) {
        const Q = p.geometry.position;
        if (Math.hypot(Q[0] - at[0], Q[2] - at[2]) < 3) whole.add(p);
      }
    const M = h.name ? solo(h.shot, h.name, h.cls === 10 ? 'maidenhair' : 'fern', at) : out(h.shot);
    const g = growHero(h, {
      lod: 0,
      face: towardOf(at, yaw, h.eye || V.find((v) => v.shot === h.shot).e),
      room: roomAt(at, yaw, h.over ?? 0.25),
    });
    const v0 = append(M, g, Xw, yaw, (a) => X.fromPlain(a) + (h.gain || 0));
    rawToFinal(M, v0, M.n, fract(at[0] * 0.37 + at[2] * 0.61));
    log.push(`hero ${h.name || h.id} ${h.shot}`);
  }
  let areaIn = 0,
    areaOut = 0;
  for (const s of specs) {
    const [x, z] = spot(s);
    let g = 0,
      w = 0,
      cutA = 0;
    for (const c of crowns) {
      const d = Math.hypot(c.root[0] - x, c.root[2] - z);
      if (d > 1.2 || (s.at.length === 3 && Math.abs(c.root[1] - s.at[1]) > 0.5)) continue;
      if (c.cls === 8)
        for (const it of c.list) {
          const k = it.area / (0.3 + d);
          g += (it.m.gain + it.gi) * k;
          w += k;
        }
      if (!c.taken && d < (s.clear ?? 0.4) && (c.cls === 8 ? !s.cut || c.kind === s.cut : s.cutMaid)) {
        c.taken = true;
        gone.push(c);
        cutA += c.area;
      }
    }
    const M = solo(s.shot, s.name, 'fern', siteOf(s).at);
    areaIn += growSpecimen(M, s, (s.gain ?? (w ? g / w : 0)) + (s.occ || 0), s.plant, log, cutA);
    areaOut += cutA;
  }
  const cand = crowns
    .filter(
      (c) =>
        !c.taken &&
        c.shot &&
        on(c.shot) &&
        SH[c.shot].budget > 0 &&
        c.best > SH[c.shot].min &&
        c.list.length >= 2 &&
        !(R.hidden || HIDDEN)[c.shot]?.(c.root),
    )
    .sort((a, b) => b.best - a.best);
  const plans = [];
  for (const c of cand) {
    if (c.kind === 'detail' && !R.detail) continue;
    if (c.size < (SH[c.shot].sizes || R.sizes)[3]) continue;
    c.rule = SH[c.shot];
    const Q = planCrown(c, R);
    if (c.kind === 'fine' && Q.some((q) => q.keep)) for (const q of Q) if (!q.keep) q.hold = true;
    c.Q = Q;
    plans.push(c);
  }
  const kept = (q) => q.keep || q.hold;
  for (const s of Object.keys(SH)) {
    let Pl = plans.filter((c) => c.shot === s);
    const B = SH[s].budget || 0;
    if (!Pl.length) continue;
    const cost = (q) => (kept(q) ? 0 : DETAIL[q.detail].cost),
      tot = () => Pl.reduce((a, c) => a + c.Q.reduce((b, q) => b + cost(q), 0), 0);
    let T = 0;
    const floor = SH[s].floor ?? 2;
    Pl = Pl.filter((c) => {
      const m = c.Q.reduce((b, q) => b + (kept(q) ? 0 : DETAIL[Math.max(q.detail, floor)].cost), 0);
      if (T + m > B) {
        c.skip = true;
        return false;
      }
      T += m;
      return true;
    });
    const F = Pl.flatMap((c) => c.Q)
      .filter((q) => !kept(q))
      .sort((a, b) => a.it.size - b.it.size);
    T = tot();
    for (const lim of [1, 2, 3])
      for (const q of F) {
        if (T <= B) break;
        if (q.detail < lim && (lim <= floor || q.it.size < 0.3)) {
          T -= cost(q);
          q.detail = lim;
          T += cost(q);
        }
      }
  }
  const probeM = new Out(8192);
  for (const c of plans) {
    if (c.skip) continue;
    const Q = c.Q;
    gone.push(c);
    const M = out(c.shot),
      G = Q.filter((q) => !kept(q));
    let ratio = 1,
      pr = Q[0];
    for (const q of Q) if (kept(q) && !q.hold) refine(M, q, R);
    if (G.length) {
      pr = G.reduce((a, q) => (q.detail < a.detail ? q : a));
      probeM.n = probeM.ni = 0;
      probeM.area = 0;
      const a0 = emit(probeM, pr, R, 1),
        est = a0 * G.reduce((a, q) => a + ((q.L * q.wide) / (pr.L * pr.wide)) ** 2, 0),
        b0 = M.area;
      const S1 = SH[c.shot],
        want = G.reduce((a, q) => a + q.it.area, 0);
      ratio =
        (want * R.mass * (S1.mass ?? 1) * (c.kind === 'fine' ? 1.0 : (R.stockMass ?? 1.05))) / Math.max(1e-6, est);
      const fill = clamp(Math.pow(ratio, 0.7), 0.75, 1.15),
        wk = clamp(Math.pow(ratio / fill, 0.8), 0.85, 1.2),
        dense = clamp(1 + (ratio - 1) * 0.3, 0.92, 1.1);
      for (const q of G) {
        const v0 = M.n;
        emit(M, q, R, fill, { wide: q.wide * wk, dense });
        carryWind(M, v0, M.n, q.wind);
      }
      areaIn += M.area - b0;
      areaOut += want;
    }
    log.push(
      `${c.shot} ${c.taxon} ${c.kind} n${Q.length}/${c.list.length} g${G.length} d${pr.detail} ${c.centre.map((v) => v.toFixed(1))} g${c.gain.toFixed(2)} r${ratio.toFixed(2)}${c.guard ? ' G' : ''}`,
    );
  }
  const drops = new Map(),
    insts = new Map();
  const drop = (p, o, f) => {
    if (f) {
      let d = drops.get(p);
      if (!d) drops.set(p, (d = new Uint8Array(p.geometry.position.length / 3)));
      d.fill(1, f.lo, f.hi + 1);
    } else (insts.get(p) || insts.set(p, new Set()).get(p)).add(o);
  };
  for (const c of gone) {
    const held = new Set((c.Q || []).filter((q) => q.hold).map((q) => q.it.grp));
    for (const it of c.list) held.has(it.grp) || drop(it.grp.p, it.grp.o, it.grp.f);
  }
  const res = parts.map((p) =>
    whole.has(p)
      ? cut(p, new Uint8Array(p.geometry.position.length / 3).fill(1))
      : drops.has(p)
        ? cut(p, drops.get(p))
        : insts.has(p)
          ? cutInst(p, (M, o) => insts.get(p).has(o))
          : p,
  );
  const stats = { fernCrowns: gone.length, fernTris: 0, fernArea: `${areaIn.toFixed(1)}/${areaOut.toFixed(1)}` };
  const put = (s, name, M, more) => {
    if (!M.n) return;
    const g = M.build(),
      L = new Float32Array(M.n);
    for (let i = 0; i < M.n; i++) L[i] = clamp(g.color[i * 4 + 3], -1.5, 1.5);
    const p = added(name, g, more);
    X.pack(p, L);
    res.push(p);
    stats['fern_' + s] = (stats['fern_' + s] || 0) + g.index.length / 3;
    stats.fernTris += g.index.length / 3;
  };
  for (const [s, M] of Object.entries(outs)) put(s, 'fern-' + s, M);
  for (const o of own) put(o.shot, 'fern-' + o.id, o.M, P.own(o.id, o.kind, o.root));
  return { parts: res, stats, log };
}

export async function swap(parts, ctx) {
  const tune = ctx.fol?.tune || ctx.engine?.options?.tune || {};
  if (tune.fernswap === 0 || tune.atbench) return parts;
  const { parts: out, stats, log } = rebuild(parts, ctx, globalThis.fernOpt || {});
  if (tune.fernlog) globalThis.fernPlan = log;
  if (ctx.engine?.fol7) Object.assign(ctx.engine.fol7.stats, stats);
  return out;
}
