//
//
import { clamp, mix, ss, norm, cross, dot, mix3, mul3, add, sub, len3, perp, tilt } from './util.js';

export const SPECIES = {
  //
  alder: {
    stems: [4, 6],
    spread: 0.7,
    rise: 0.2,
    droop: 0.12,
    kids: [3, 5],
    kidA: [0.5, 0.9],
    leaf: 0.12,
    lw: 0.36,
    per: [9, 14],
    spray: 0.26,
    col: [0.052, 0.07, 0.026],
    col2: [0.078, 0.09, 0.03],
    old: [0.125, 0.105, 0.036],
    bark: [0.1, 0.092, 0.082],
  },
  //
  berry: {
    stems: [6, 8],
    spread: 1.05,
    rise: 0.14,
    droop: 0.18,
    kids: [3, 4],
    kidA: [0.6, 1.0],
    leaf: 0.095,
    lw: 0.38,
    per: [10, 15],
    spray: 0.22,
    col: [0.048, 0.064, 0.025],
    col2: [0.07, 0.082, 0.028],
    old: [0.115, 0.095, 0.034],
    bark: [0.1, 0.085, 0.07],
  },
  //
  cane: {
    stems: [5, 7],
    spread: 0.65,
    rise: 0.12,
    droop: 0.28,
    kids: [2, 4],
    kidA: [0.4, 0.75],
    leaf: 0.13,
    lw: 0.26,
    per: [10, 15],
    spray: 0.32,
    col: [0.058, 0.074, 0.03],
    col2: [0.085, 0.096, 0.036],
    old: [0.13, 0.11, 0.04],
    bark: [0.11, 0.09, 0.075],
  },
};
const DEAD = [0.2, 0.19, 0.175];

//
export function shrub(F, r, p, S, o = {}) {
  const G = F.G,
    L = F.L,
    sp = SPECIES[o.kind] || SPECIES.alder;
  const { lean, open, view } = o,
    away = norm([o.away[0], 0, o.away[1]]),
    side = norm(cross([0, 1, 0], view));
  const up = norm(add([0, 1, 0], away, lean * 0.9));
  const wood = [],
    sprays = [];
  const full = o.full || 1,
    nS = Math.round(r.range(sp.stems[0], sp.stems[1]) * clamp(0.6 + S * 0.35, 0.7, 1.2) * (full > 1 ? 1.2 : 1));
  //
  const flank = (r() < 0.5 ? -1 : 1) * r.range(0.35, 0.7),
    az0 = r() * 6.28;
  const nDead = o.cheap || full > 1.2 ? 0 : S > 0.9 ? 1 + (r() < 0.5 ? 1 : 0) : r() < 0.6 ? 1 : 0;
  const hue = r();
  const grow = (start, dir, len, rad, depth, dead, vig) => {
    const segs = depth === 0 ? 6 : depth === 1 ? 4 : 2,
      st = len / segs,
      pts = [start];
    let d = dir,
      q = start;
    const wander = [r.g(), r.g(), r.g()];
    for (let i = 0; i < segs; i++) {
      const f = i / segs;
      d = norm([
        d[0] + r.g() * 0.16 + wander[0] * 0.06 + away[0] * 0.08 * lean,
        d[1] +
          r.g() * 0.1 +
          sp.rise * (depth ? 0.6 : 1) * (1 - f) -
          sp.droop * f * (dead ? 0.3 : 1) * (depth ? 1.3 : 1),
        d[2] + r.g() * 0.16 + wander[2] * 0.06 + away[2] * 0.08 * lean,
      ]);
      let nq = add(q, d, st);
      if (!open(nq)) {
        //
        let ok = false;
        for (let k = 0; k < 5 && !ok; k++) {
          d = norm(add(add(d, away, 0.6), [r.g() * 0.3, 0.35, r.g() * 0.3]));
          nq = add(q, d, st);
          ok = open(nq);
        }
        if (!ok) break;
      }
      pts.push(nq);
      q = nq;
    }
    if (pts.length < 2) return;
    const n = pts.length - 1,
      grown = n * st;
    wood.push({ pts, rad: pts.map((_, i) => mix(rad, rad * (dead && depth === 0 ? 0.35 : 0.25), i / n)), depth, dead });
    const at = (f) => {
      const x = clamp(f) * n,
        i = Math.min(n - 1, x | 0);
      return [mix3(pts[i], pts[i + 1], x - i), norm(sub(pts[i + 1], pts[i]))];
    };
    if (depth < 2) {
      const nk = Math.max(
        1,
        Math.round(
          r.range(sp.kids[0], sp.kids[1]) *
            (depth ? 0.7 : 1) *
            (dead ? 0.7 : 1) *
            clamp(grown / (S * (depth ? 0.4 : 0.8)), 0.5, 1.3),
        ),
      );
      let az = r() * 6.28;
      for (let k = 0; k < nk; k++) {
        const f = mix(depth ? 0.3 : 0.32, 0.92, (k + r.range(0.1, 0.9)) / nk),
          [b, t] = at(f);
        az += 2.4 + r.g() * 0.6;
        let kd = tilt(t, r.range(sp.kidA[0], sp.kidA[1]), az);
        kd = norm(add(add(kd, away, 0.35 * lean), [0, 0.25, 0]));
        const kl = grown * mix(0.62, 0.3, f) * r.range(0.6, 1.35);
        const kdead = dead || (depth === 0 && f < 0.5 && r() < 0.18 / (full * full));
        grow(b, kd, Math.max(0.12, kl), rad * mix(1, 0.3, f) * 0.62, depth + 1, kdead, vig * r.range(0.6, 1.3));
      }
    }
    if (dead) {
      if (depth === 2 || r() < 0.5)
        for (let k = 0; k < 2; k++) {
          const [b, t] = at(r.range(0.5, 1));
          const kd = tilt(t, r.range(0.4, 0.9), r() * 6.28),
            e = add(b, kd, r.range(0.08, 0.2) * Math.min(1.3, S));
          if (open(e)) wood.push({ pts: [b, e], rad: [0.006, 0.003], depth: 3, dead: true });
        }
      return;
    }
    //
    //
    const ns = Math.round((depth === 0 ? 3 : depth === 1 ? 2 + grown * 5 : 2 + grown * 6) * vig);
    const tone = clamp(hue * 0.5 + r() * 0.6),
      old = r() < 0.08;
    for (let k = 0; k < ns; k++) {
      const f = k === 0 ? 1 : mix(depth === 0 ? 0.75 : depth === 1 ? 0.5 : 0.3, 0.97, Math.sqrt(r())),
        [b, t] = at(f);
      const sd = k === 0 ? t : norm(add(tilt(t, r.range(0.45, 1.1), r() * 6.28), [0, 0.25, 0]));
      sprays.push({
        b,
        d: sd,
        len: sp.spray * r.range(0.7, 1.35) * clamp(0.7 + S * 0.3, 0.8, 1.25),
        tone: clamp(tone + r.g() * 0.15),
        old: old || r() < 0.03,
        k: r.range(0.85, 1.15),
      });
    }
  };
  for (let i = 0; i < nS; i++) {
    const lead = i === 0,
      dead = i > 0 && i <= nDead;
    const az = az0 + i * 2.4 + r.g() * 0.5,
      ring = [Math.cos(az), 0, Math.sin(az)];
    const out = lead ? 0.15 : sp.spread * r.range(0.4, 1.3);
    let d = norm(add(add(up, ring, out), side, flank * (lead ? 0.5 : 0.8)));
    if (dot(d, away) < -0.2) d = norm(add(d, away, -dot(d, away) * 1.3));
    //
    const reacher = i === nS - 1;
    if (reacher) d = norm(add(add(add(mul3(up, 0.6), side, Math.sign(flank) * 1.0), away, 0.5 * lean), ring, 0.2));
    const len = S * (lead ? 1.2 : reacher ? 1.15 : dead ? r.range(0.7, 1.1) : r.range(0.45, 0.95));
    const b = [p[0] + ring[0] * 0.05 * S, p[1] - 0.06, p[2] + ring[2] * 0.05 * S];
    grow(
      b,
      d,
      len,
      (0.01 + 0.01 * S) * (lead ? 1.25 : r.range(0.7, 1.05)),
      0,
      dead,
      lead ? 1.2 : reacher ? 0.9 : r() < 0.3 / (full * full) ? 0.35 : r.range(0.8, 1.3),
    );
  }
  //
  let c = [0, 0, 0];
  for (const s of sprays) c = add(c, s.b, 1 / sprays.length);
  if (!sprays.length) c = add(p, up, S * 0.5);
  let ext = 0.2;
  for (const s of sprays) ext = Math.max(ext, len3(sub(s.b, c)));
  //
  const face = norm(add(view, [0, 0.2, 0]));
  for (const w of wood) {
    if (o.cheap && w.depth === 2) continue;
    const col = w.dead ? DEAD : sp.bark,
      k = w.dead ? r.range(0.75, 1.1) : r.range(0.8, 1.15),
      ao = w.dead ? 0.95 : 0.6;
    G.bn = norm(add(view, [0, 0.8, 0]));
    const cc = mul3(col, k);
    const prevSky = G.sky;
    G.sky = prevSky * 0.6;
    G.gain = 1.5;
    if (w.depth === 0 || (w.depth === 1 && w.rad[0] > 0.008))
      G.tube(
        w.pts,
        w.rad.map((v) => Math.max(v, 0.009)),
        cc,
        w.depth ? 3 : 4,
        ao,
      );
    else {
      const m = w.pts[w.pts.length >> 1],
        e = w.pts[w.pts.length - 1],
        pts = w.pts.length > 2 ? [w.pts[0], m, e] : w.pts;
      G.ribbon(
        pts,
        Math.max(w.dead ? 0.009 : 0.007, w.rad[0]),
        w.dead ? 0.005 : 0.004,
        face,
        cc,
        ao,
        1,
        norm(add(add(view, L, 0.9), [0, 0.3, 0])),
      );
    }
    G.sky = prevSky;
    G.gain = 1;
  }
  //
  const budget = ((1500 * Math.max(S * S, o.cheap ? 0.8 : 0)) / 2) * full,
    per = (sp.per[0] + sp.per[1]) / 2,
    thin = Math.min(1, budget / Math.max(1, sprays.length * per));
  const lk = Math.min(1.35, 1 / Math.sqrt(Math.sqrt(thin))) * (full > 1 ? 1.15 : 1);
  for (const s of sprays) {
    if (o.cheap && thin < 0.4 && r() > thin * 2.5) continue;
    const n = Math.max(4, Math.round(r.range(sp.per[0], sp.per[1]) * thin)),
      rel = sub(s.b, c),
      rl = len3(rel) || 1,
      outw = mul3(rel, 1 / rl);
    const expo = clamp(0.35 + (0.75 * rl) / ext + 0.2 * outw[1]);
    //
    const pn = norm(add(add([0, 1, 0], outw, 0.7), [r.g() * 0.6, r.g() * 0.3, r.g() * 0.6]));
    let sd = cross(s.d, pn);
    if (dot(sd, sd) < 1e-4) sd = perp(s.d);
    sd = norm(sd);
    const base = s.old ? mix3(sp.col2, sp.old, r.range(0.5, 1)) : mix3(sp.col, sp.col2, s.tone);
    const droop = r.range(0.1, 0.5);
    for (let j = 0; j < n; j++) {
      const f = (j + 0.5) / n,
        sg = j & 1 ? 1 : -1;
      const b = add(add(s.b, s.d, s.len * f), [0, -1, 0], droop * s.len * f * f);
      const ang = j === n - 1 ? 0 : sg * r.range(0.5, 1.1);
      const d = norm(
        add(add(mul3(s.d, Math.cos(ang)), sd, Math.sin(ang)), [r.g() * 0.25, r.g() * 0.3 - 0.1, r.g() * 0.25]),
      );
      const ll = sp.leaf * lk * r.range(0.75, 1.25) * (1.1 - 0.35 * f),
        w = ll * sp.lw;
      let ls = cross(d, pn);
      if (dot(ls, ls) < 1e-4) ls = perp(d);
      ls = norm(add(norm(ls), pn, r.g() * 0.5));
      let ln = norm(cross(ls, d));
      if (dot(ln, pn) < 0) ln = mul3(ln, -1);
      const nn = norm(add(add(mul3(ln, 0.55), outw, 0.45), [0, 0.25, 0]));
      const ndl = dot(nn, L),
        k =
          s.k *
          r.range(0.78, 1.22) *
          mix(1, mix(0.5, 1.6, ss(0.35, 1.05, expo * 0.6 + 0.35 * outw[1] + 0.3 * nn[1])), F.dim);
      //
      const sunSide = mix(0.6, 1.25, ss(-0.7, 0.7, dot(outw, L)));
      const R =
        (0.8 * clamp(ndl * 0.9 + 0.25) + 0.3 * (F.kF + 0.5 * F.kB) + 0.08) * mix(0.5, 1.2, expo) * sunSide * 1.25;
      const A = mix(0.5, 1.3, expo) * (0.75 + 0.25 * clamp(nn[1]));
      const cr = base[0] * k,
        cg = base[1] * k,
        cb = base[2] * k;
      const mx = b[0] + d[0] * ll * 0.45,
        my = b[1] + d[1] * ll * 0.45,
        mz = b[2] + d[2] * ll * 0.45;
      if (j % 3) {
        //
        const w2 = w * 1.25,
          bx = b[0] + d[0] * ll * 0.15,
          by = b[1] + d[1] * ll * 0.15,
          bz = b[2] + d[2] * ll * 0.15;
        const v = F.put(
          bx + ls[0] * w2,
          by + ls[1] * w2,
          bz + ls[2] * w2,
          nn[0],
          nn[1],
          nn[2],
          cr * 0.9,
          cg * 0.9,
          cb * 0.9,
          R,
          A * 0.95,
        );
        F.put(
          bx - ls[0] * w2,
          by - ls[1] * w2,
          bz - ls[2] * w2,
          nn[0],
          nn[1],
          nn[2],
          cr * 0.9,
          cg * 0.9,
          cb * 0.9,
          R,
          A * 0.95,
        );
        F.put(
          b[0] + d[0] * ll * 1.15,
          b[1] + d[1] * ll * 1.15 - ll * 0.12,
          b[2] + d[2] * ll * 1.15,
          nn[0],
          nn[1],
          nn[2],
          cr * 1.12,
          cg * 1.12,
          cb * 1.1,
          R,
          A,
        );
        G.t(v, v + 1, v + 2);
        continue;
      }
      const v = F.put(b[0], b[1], b[2], nn[0], nn[1], nn[2], cr * 0.85, cg * 0.85, cb * 0.85, R, A * 0.9);
      F.put(mx + ls[0] * w, my + ls[1] * w, mz + ls[2] * w, nn[0], nn[1], nn[2], cr, cg, cb, R, A);
      F.put(
        b[0] + d[0] * ll,
        b[1] + d[1] * ll - ll * 0.12,
        b[2] + d[2] * ll,
        nn[0],
        nn[1],
        nn[2],
        cr * 1.12,
        cg * 1.12,
        cb * 1.1,
        R,
        A,
      );
      F.put(mx - ls[0] * w, my - ls[1] * w, mz - ls[2] * w, nn[0], nn[1], nn[2], cr, cg, cb, R, A);
      G.t(v, v + 1, v + 2);
      G.t(v, v + 2, v + 3);
    }
  }
}
