import { cameraAt } from '../../../camera.js';
import * as W from '../../../layout.js';
import { retime } from '../../../stage/index.js';
import { usable, readFronds, depthMaps, open } from './read.js';
import { growAiry } from './airy.js';
import { Out, frond, FORMS, LODS, rng, add, sub, mul, madd, dot, cross, len, norm, lerp3, clamp, mix } from './grow.js';

export const VIEWS = [
  [7.8, 4, 4.5, 170000],
  [18.2, 4, 5, 80000, (x) => x > -2.4],
  [22.7, 7, 6.5, 180000],
];

export const ENABLE = { doorway: true, opening: true };

export const EXTRA = { doorway: [12.5, 4, 7, 22], opening: [3, 6, 9, 34] };
export const TUNE = { mass: 1.05, gain: 0.92, tr: 0.86 };
export const stats = {};

const EVENTS = [
  { c: [0.8, 0.85, 3.15], e: [0.3, 1.2, 5.5], r: 0.3 },
  { c: [-3.05, 0.4, -19.26], e: [-1.7, 0.62, -21.2], r: 0.55 },
  ...(W.SITES || [])
    .filter((s) => s.owned && s.eye)
    .map((s) => ({ c: s.center, e: s.eye, r: Math.min(s.radius || 0.5, 0.8) })),
];
const segD = (p, a, b) => {
  const d = sub(b, a),
    t = clamp(dot(sub(p, a), d) / dot(d, d));
  return len(sub(p, madd(a, d, t)));
};
const nearEvent = (p, pad) => EVENTS.some((E) => len(sub(p, E.c)) < E.r + pad || segD(p, E.e, E.c) < 0.25 + pad);

function view(t) {
  const c = cameraAt(t),
    f = norm(sub(c.target, c.position)),
    r = norm(cross(f, [0, 1, 0]));
  return { t, e: c.position, f, r, u: cross(r, f), tv: Math.tan(c.fovY / 2) };
}

function resample(S, K) {
  const acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + len(sub(S[i], S[i - 1])));
  const L = acc[acc.length - 1],
    o = [];
  let i = 0;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    o.push(lerp3(S[i], S[i + 1], clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1))));
  }
  return { o, L };
}

function measure(g, F) {
  const P = g.position,
    { o, L } = resample(F.spine, 8);
  F.L = L;
  const reach = new Float32Array(9),
    step = Math.max(1, ((F.hi - F.b0) / 300) | 0);
  let far = 0;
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
  }
  let mx = 0,
    mk = 0;
  for (let k = 0; k <= 8; k++)
    if (reach[k] > mx) {
      mx = reach[k];
      mk = k;
    }
  const tEnd = norm(sub(o[8], o[7]));
  for (let i = Math.max(F.b0, F.hi - 200); i <= F.hi; i++) {
    const d = (P[i * 3] - o[8][0]) * tEnd[0] + (P[i * 3 + 1] - o[8][1]) * tEnd[1] + (P[i * 3 + 2] - o[8][2]) * tEnd[2];
    if (d > far) far = d;
  }
  F.wide = mx / L;
  F.peak = mk / 8;
  F.over = Math.min(far, L * 0.2);
  return F;
}

const fract = (x) => x - Math.floor(x);

function tagFor(tag, ip) {
  if (!ip) return tag;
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
  return 256 + best;
}

export function regrow(parts, ctx = {}) {
  const t0 = performance.now();
  if (ctx.engine?.options?.tune?.fern === 0) return parts;
  const views = VIEWS.map((v) => ({ ...view(retime(v[0])), n: v[1], far: v[2], share: v[3], only: v[4] }));
  const chosen = choose(parts, ctx, views);
  return grow(parts, ctx, views, chosen, t0);
}

function choose(parts, ctx, views) {
  const close = (x, z) =>
    views.some((V) => {
      const dx = x - V.e[0],
        dz = z - V.e[2];
      return dx * dx + dz * dz < (V.far + 1.5) ** 2 && dx * V.f[0] + dz * V.f[2] > -0.5;
    });
  const items = [];
  for (const p of parts) {
    if (!usable(p) || /nephrolepis|regrown/.test(p.name || '')) continue;
    const g = p.geometry,
      I = p.instances;
    if (I) {
      const hits = [];
      for (let i = 0; i < I.length; i += 16) if (close(I[i + 3], I[i + 11])) hits.push(i);
      if (!hits.length) continue;
      const fs = readFronds(g);
      if (!fs.length) continue;
      let tris = 0;
      for (const F of fs) tris += F.tris;
      if (tris * 3 < g.index.length * 0.85) continue;
      fs.forEach((F) => measure(g, F));
      const taxon = (/(athyrium|thelypteris|dryopteris|davallia)/.exec(p.name) || [])[1];
      for (const o of hits) {
        const X = (q) =>
          [0, 4, 8].map((r) => I[o + r] * q[0] + I[o + r + 1] * q[1] + I[o + r + 2] * q[2] + I[o + r + 3]);
        const s = Math.hypot(I[o], I[o + 4], I[o + 8]),
          grp = { p, o, list: [] };
        for (const F of fs) {
          const it = {
            F,
            grp,
            S: F.spine.map(X),
            nrm: sub(X(F.n), X([0, 0, 0])),
            L: (F.L + F.over) * s,
            area: F.area * s * s,
            taxon,
            ip: [I[o + 12], I[o + 13]],
          };
          grp.list.push(it);
          items.push(it);
        }
      }
    } else {
      for (const F of readFronds(g, close)) {
        measure(g, F);
        const it = { F, S: F.spine, nrm: F.n, L: F.L + F.over, area: F.area, ip: [0, 0] };
        it.grp = { p, list: [it] };
        items.push(it);
      }
    }
  }
  const crowns = [];
  items.sort((a, b) => b.L - a.L);
  for (const it of items) {
    const b = it.S[0];
    let c = it.grp.c;
    if (!c) {
      let bd = 0.16;
      for (const k of crowns) {
        const d = Math.hypot(k.root[0] - b[0], (k.root[1] - b[1]) * 0.7, k.root[2] - b[2]);
        if (d < bd) {
          bd = d;
          c = k;
        }
      }
    }
    if (!c) crowns.push((c = { root: b, list: [], area: 0, sc: views.map(() => 0) }));
    it.grp.c = c;
    c.list.push(it);
    c.area += it.area;
    if (it.taxon) c.taxon ||= it.taxon;
  }
  const occ = [];
  for (const a of ctx.engine?.acts || [])
    for (const p of a.parts || [])
      if (p.geometry?.position && !p.instances) occ.push({ geometry: p.geometry, gen: 'act' });
  depthMaps([...parts, ...occ], views);
  for (const c of crowns)
    for (const it of c.list) {
      it.sc = 0;
      const n = it.S.length - 1,
        ch = sub(it.S[n], it.S[0]),
        sd = mul(norm(cross([0, 1, 0], ch)), it.L * it.F.wide * 0.6);
      views.forEach((V, vi) => {
        if (len(sub(c.root, V.e)) > V.far || (V.only && !V.only(c.root[0]))) return;
        for (let j = 1; j <= 6; j++) {
          const p = it.S[Math.round(n * (0.25 + (0.75 * j) / 6))];
          for (const o of [-1, 0, 1]) {
            const z = open(V, madd(p, sd, o), 0.25 + it.L * 0.3);
            if (!z) continue;
            const w = it.area / 18 / (z * z * V.tv * V.tv * 7.11);
            c.sc[vi] += w;
            it.sc = Math.max(it.sc, it.L / (z * V.tv));
          }
        }
      });
    }
  const chosen = [];
  views.forEach((V, vi) => {
    const C = crowns
      .filter((c) => c.sc[vi] > 0.001 && c.list.length >= 3)
      .sort((a, b) => b.sc[vi] - a.sc[vi])
      .slice(0, V.n);
    for (const c of C)
      if (!c.pick) {
        c.pick = true;
        c.vi = vi;
        c.merit = c.sc[vi];
        chosen.push(c);
      }
  });
  return chosen;
}

function grow(parts, ctx, views, chosen, t0) {
  const cost = (it) => LODS[it.lod].cost * it.pk * it.pk;
  views.forEach((V, vi) => {
    const all = chosen.filter((c) => c.vi === vi).flatMap((c) => c.list);
    for (const it of all) {
      it.pk = clamp(0.8 + it.L * 0.3, 0.85, 1.05);
      it.lod = it.sc > 0.8 ? 3 : it.sc > 0.45 ? 2 : 1;
    }
    let total = all.reduce((a, it) => a + cost(it), 0);
    all.sort((a, b) => a.sc - b.sc);
    for (const [top, keep] of [
      [3, 0.85],
      [2, 0.5],
      [3, 0],
      [2, 0],
      [1, 0],
    ])
      for (const it of all.slice(0, Math.floor(all.length * (1 - keep)))) {
        if (total <= V.share) break;
        if (it.lod === top) {
          total -= cost(it);
          it.lod--;
          total += cost(it);
        }
      }
  });
  const outs = views.map(() => new Out()),
    cut = new Map();
  Object.assign(stats, { crowns: chosen.length, fronds: 0, removed: 0, added: 0, list: [] });
  for (const c of chosen) {
    growCrown(outs[c.vi], c);
    for (const it of c.list) {
      const g = it.grp;
      if (g.done) continue;
      g.done = true;
      if (!cut.has(g.p)) cut.set(g.p, []);
      cut.get(g.p).push(g);
    }
  }
  const res = strip(parts, cut);
  outs.forEach((M, i) => {
    if (!M.n) return;
    stats.added += M.ni / 3;
    res.push({
      name: `under-fern-regrown-${i}`,
      mat: 'leaf',
      geometry: M.build(),
      doubleSided: true,
      gen: 'understory',
    });
  });
  const out = extra(res, ctx);
  stats.ms = Math.round(performance.now() - t0);
  if (ctx.engine) ctx.engine.folFern = { ...stats, list: stats.list.length };
  return out;
}

function extra(parts, ctx) {
  const tune = ctx.engine?.options?.tune || {};
  const names = Object.keys(EXTRA).filter((k) => ENABLE[k] && tune['fern_' + k] !== 0 && tune['fern_' + k] !== '0');
  stats.extra = {};
  if (!names.length) return parts;
  const views = names.map((k) => ({
    ...view(retime(EXTRA[k][0])),
    n: EXTRA[k][1],
    far: EXTRA[k][2],
    max: EXTRA[k][3],
    name: k,
  }));
  const chosen = choose(parts, ctx, views),
    outs = views.map(() => new Out()),
    taken = views.map(() => []),
    count = views.map(() => 0),
    cut = new Map();
  for (const c of chosen) {
    const V = views[c.vi];
    if (nearEvent(c.root, c.list[0].L * 1.1) || (count[c.vi] && count[c.vi] + c.list.length > V.max)) continue;
    const s = growAiry(outs[c.vi], c, V.e, { resample, tagFor }, taken[c.vi]);
    count[c.vi] += c.list.length;
    stats.crowns++;
    stats.fronds += s.n;
    stats.list.push({ t: V.t, ...s });
    for (const it of c.list) {
      const g = it.grp;
      if (g.done) continue;
      g.done = true;
      if (!cut.has(g.p)) cut.set(g.p, []);
      cut.get(g.p).push(g);
    }
  }
  const res = strip(parts, cut);
  outs.forEach((M, i) => {
    if (!M.n) return;
    stats.added += M.ni / 3;
    stats.extra[names[i]] = M.ni / 3;
    res.push({
      name: `under-fern-regrown-${names[i]}`,
      mat: 'leaf',
      geometry: M.build(),
      doubleSided: true,
      gen: 'understory',
    });
  });
  return res;
}

function strip(parts, cut) {
  const res = [];
  for (const p of parts) {
    const G = cut.get(p);
    if (!G) {
      res.push(p);
      continue;
    }
    if (p.instances) {
      const I = p.instances,
        drop = new Set(G.map((g) => g.o)),
        J = new Float32Array(I.length - drop.size * 16);
      let n = 0;
      for (let i = 0; i < I.length; i += 16)
        if (!drop.has(i)) {
          J.set(I.subarray(i, i + 16), n);
          n += 16;
        }
      stats.removed += (drop.size * p.geometry.index.length) / 3;
      if (n) res.push({ ...p, instances: J });
      else if (p.anchors || p.hosts) res.push(p);
      continue;
    }
    const I = p.geometry.index,
      keep = new Uint8Array(I.length / 3).fill(1);
    let gone = 0;
    for (const g of G) {
      const F = g.list[0].F;
      keep.fill(0, F.t0 / 3, F.t1 / 3);
      gone += F.tris;
    }
    const J = new Uint32Array(I.length - gone * 3);
    let n = 0;
    for (let i = 0; i < keep.length; i++)
      if (keep[i]) {
        J[n++] = I[i * 3];
        J[n++] = I[i * 3 + 1];
        J[n++] = I[i * 3 + 2];
      }
    stats.removed += gone;
    res.push({ ...p, geometry: { ...p.geometry, index: J } });
  }
  return res;
}

function growCrown(M, c) {
  const r = rng((Math.round(c.root[0] * 1000) * 73856093) ^ (Math.round(c.root[2] * 1000) * 19349663));
  const list = c.list;
  const mean = [0, 0, 0];
  let ao = 0,
    wide = 0,
    peak = 0,
    age = 0,
    tr = 0;
  for (const it of list) {
    for (let k = 0; k < 3; k++) mean[k] += (it.F.col[k] * it.area) / c.area;
    ao += (it.F.ao * it.area) / c.area;
    wide += (it.F.wide * it.area) / c.area;
    peak += (it.F.peak * it.area) / c.area;
    age += (it.F.age * it.area) / c.area;
    tr += (it.F.tr * it.area) / c.area;
  }
  const form = FORMS[c.taxon] || (peak < 0.4 ? FORMS.davallia : peak < 0.5 ? FORMS.thelypteris : FORMS.athyrium);
  const centre = mul(
    list.reduce((a, it) => add(a, it.S[0]), [0, 0, 0]),
    1 / list.length,
  );
  const K = 12;
  const plan = list.map((it) => {
    let S = it.S;
    const { L } = resample(S, 4);
    if (it.F.over > 0) {
      const e = S[S.length - 1],
        t = norm(sub(e, S[S.length - 2]));
      S = [...S, madd(e, t, (it.F.over / it.F.L) * L)];
    }
    const R = resample(S, K);
    return { it, o: R.o, L: R.L };
  });
  const hOf = (q) => q.o[6][1] - centre[1];
  const hs = plan.map(hOf),
    h0 = Math.min(...hs),
    h1 = Math.max(...hs);
  const Lmean = plan.reduce((a, q) => a + q.L, 0) / plan.length;
  const guard = nearEvent(centre, Lmean * 1.1);
  const cv = { vee: r.s(0.05), droop: r.r(0.85, 1.15), hang: r.r(0.22, 0.34) };
  const floorAt = (x, z) => {
    const g = W.poolSD && W.poolSD(x, z) < 0 ? W.L.water : W.groundH ? W.groundH(x, z) : -9;
    return Math.min(g, centre[1] + 0.05);
  };
  const az = plan.map((q) => Math.atan2(q.o[K][2] - q.o[0][2], q.o[K][0] - q.o[0][0]));
  const lift = plan.map(() => 0);
  if (!guard)
    for (let i = 0; i < plan.length; i++)
      for (let j = i + 1; j < plan.length; j++) {
        const da = Math.abs(Math.atan2(Math.sin(az[i] - az[j]), Math.cos(az[i] - az[j])));
        if (da > 0.6) continue;
        const dh = hs[i] + lift[i] - hs[j] - lift[j],
          need = 0.1 * Lmean - Math.abs(dh);
        if (need <= 0) continue;
        const s = dh >= 0 ? 1 : -1;
        lift[i] += s * need * 0.5;
        lift[j] -= s * need * 0.5;
      }
  const specs = plan.map((q, qi) => {
    const { it, o, L } = q,
      F = it.F,
      rank = h1 > h0 + 0.02 ? (hOf(q) - h0) / (h1 - h0) : 0.5;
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
    for (let k = 1; k < K; k++) {
      const u = k / K,
        d = sub(o[k], madd(b, ch, u));
      b1 = madd(b1, d, f1(u));
      b2 = madd(b2, d, f2(u));
      w1 += f1(u) ** 2;
      w2 += f2(u) ** 2;
    }
    let bow = mul(b1, 1 / w1);
    b2 = mul(b2, 0.7 / w2);
    const side = norm(cross([0, 1, 0], cd));
    bow = madd(bow, side, -0.7 * dot(bow, side));
    b2 = madd(b2, side, -dot(b2, side));
    let up = madd([0, 1, 0], cd, -cd[1]);
    up = len(up) < 0.15 ? mul(norm([cd[0] + 1e-3, 0, cd[2]]), -1) : norm(up);
    const have = dot(bow, up),
      want = cl * mix(0.22, 0.14, rank) * r.r(0.9, 1.1);
    bow = madd(
      bow,
      up,
      (guard ? 0.4 : 0.7) * Math.max(0, want - have) + (have > cl * 0.32 ? (cl * 0.32 - have) * 0.5 : 0),
    );
    const sc = guard ? 0.98 : mix(1, clamp(Lmean / L, 0.85, 1.15), 0.35) * r.r(0.97, 1.03);
    const curl = guard ? 0 : r.s(0.04) * cl;
    const pts = [];
    for (let k = 0; k <= K; k++) {
      const u = k / K;
      let p = add(madd(b, ch, u * sc), add(madd(mul(bow, f1(u)), b2, f2(u)), mul(side, curl * u * u)));
      p[1] += clamp(lift[qi], -0.08 * L, 0.08 * L) * u * (1.6 - 0.6 * u);
      if (k > 3) {
        const fl = Math.min(floorAt(p[0], p[2]) + 0.03, o[k][1]);
        if (p[1] < fl) p = [p[0], fl, p[2]];
      }
      pts.push(p);
    }
    const R = resample(pts, K);
    const tm = norm(sub(R.o[8], R.o[4])),
      s0 = norm(cross([0, 1, 0], sub(R.o[K], R.o[0]))),
      sm = norm(madd(s0, tm, -dot(s0, tm))),
      nm = cross(tm, sm),
      on = norm(it.nrm);
    const lean = clamp(Math.atan2(-dot(on, sm), dot(on, nm)) * 0.8, -0.55, 0.55);
    const ww = F.w4 * 16,
      wcls = Math.floor(ww),
      wal = clamp((ww - wcls - 0.04) / 0.92);
    const v = mix(0.86, 1.1, rank) * (1 + r.s(0.05)),
      hue = r.s(0.04) + (0.5 - rank) * 0.04;
    const base = lerp3(mean, F.col, 0.3);
    return {
      pts: R.o,
      L: R.L,
      form,
      r: rng((r() * 4294967295) >>> 0),
      col: [base[0] * v * (1 + hue), base[1] * v, base[2] * v * (1 - hue)],
      stem: lerp3(F.stem, mean, 0.35).map((x) => x * 1.15),
      ao: clamp(mix(ao, F.ao, 0.4) * mix(0.86, 1.1, rank), 0.3, 1),
      age: clamp(mix(age, F.age, 0.5) + (0.5 - rank) * 0.12, 0.1, 0.75),
      tr: mix(tr, F.tr, 0.4) * TUNE.tr,
      code: F.code,
      tag: tagFor(F.tag, it.ip[1]),
      ph: it.ip[0] ? fract(F.ph + it.ip[0] * 0.618) : F.ph,
      wmax: F.wmax * 0.9,
      wcls,
      wal,
      fl: Math.min(F.fl, 0.45) * 0.6,
      lod: it.lod,
      pk: it.pk,
      fill: 1,
      dense: 1,
      wk: clamp((mix(wide, F.wide, 0.3) * 1.05) / form.w, 0.8, 1.25) * r.r(0.96, 1.04),
      roll: lean + r.s(0.08),
      vee: cv.vee + r.s(0.04) + (rank - 0.5) * 0.1,
      droop: cv.droop * r.r(0.9, 1.1),
      hang: cv.hang,
    };
  });
  const probe = specs.reduce((a, s) => (s.lod > a.lod ? s : a)),
    P0 = new Out();
  frond(P0, { ...probe, r: rng(1) });
  const ratio = (c.area * TUNE.mass) / (P0.area * specs.reduce((a, s) => a + (s.L / probe.L) ** 2, 0));
  const fill = clamp(Math.pow(ratio, 0.7), 0.75, 1.15),
    dense = clamp(1 + (ratio - 1) * 0.3, 0.92, 1.1),
    wk = clamp(Math.pow(ratio / fill, 0.8), 0.85, 1.22);
  const n0 = M.n;
  M.area = 0;
  M.sum = [0, 0, 0];
  M.aov = 0;
  for (const s of specs) {
    s.fill = fill;
    s.dense = dense;
    s.wk *= wk;
    frond(M, s);
    stats.fronds++;
  }
  const g = [0, 1, 2].map((k) => (mean[k] * TUNE.gain * (k === 2 ? 0.9 : 1) * M.area) / Math.max(1e-9, M.sum[k])),
    ga = clamp((ao * M.area) / Math.max(1e-9, M.aov), 0.8, 1.25);
  for (let i = n0; i < M.n; i++) {
    const o = i * 20;
    if (M.d[o + 16] < 2) {
      for (let k = 0; k < 3; k++) M.d[o + 8 + k] *= g[k];
      M.d[o + 11] = Math.min(1, M.d[o + 11] * ga);
    }
  }
  stats.list.push({
    t: VIEWS[c.vi][0],
    at: centre.map((x) => +x.toFixed(2)),
    n: list.length,
    lod: +(list.reduce((a, i) => a + i.lod, 0) / list.length).toFixed(1),
    taxon: c.taxon || '?',
    L: +Lmean.toFixed(2),
    merit: +c.merit.toFixed(3),
    area: +(M.area / c.area).toFixed(2),
    wide: +wide.toFixed(2),
    guard,
  });
}

export default {
  prepare(parts, ctx) {
    try {
      return regrow(parts, ctx);
    } catch (e) {
      console.warn('fern: ' + (e.stack || e));
      return parts;
    }
  },
};
