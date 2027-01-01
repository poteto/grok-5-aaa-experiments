import { rng, nrm, nv, add, sub, mixv, spin, perp, clamp, lerp, TAU } from '../util.js';
import { Elems, pack, store, E_NEEDLE, E_WOOD, E_FROND, E_SNOW, E_CONE } from './kit.js';

export const LEVELS = 4;

const KEEP = [0.7, 0.22, 0, 0],
  WIDE = [1.3, 3.2, 1, 1];

export const ERR = [0, 0.0035, 0.01, 0.028];

function skeleton(kind, hw, seed) {
  const R = rng(seed),
    S = [],
    snow = [],
    cones = [];
  const lim = hw * 0.92;
  const shoot = (p, d, L, r0, lvl, pull, o = {}) => {
    const n = o.n || 4,
      P = [p];
    let q = p;
    for (let i = 0; i < n; i++) {
      d = nv(add(add(d, pull, 1 / n), [R.g() * 0.06, R.g() * 0.06, R.g() * 0.06]));
      q = add(q, d, L / n);
      if (Math.abs(q[0]) > lim || q[1] > 0.98 || q[1] < 0) {
        if (i === 0) return null;
        break;
      }
      P.push(q);
    }
    const s = {
      P,
      r0,
      r1: r0 * 0.4,
      lvl,
      nl: o.nl || 0.022,
      from: o.from || 0,
      tone: o.tone ?? R.r(0.85, 1.15),
      key: R(),
      dens: o.dens || 1,
      spread: o.spread || 0.95,
      flat: o.flat || 0,
      L: (L * (P.length - 1)) / n,
    };
    S.push(s);
    return s;
  };
  const at = (s, t) => {
    const n = s.P.length - 1,
      f = clamp(t, 0, 0.999) * n,
      k = f | 0;
    return { p: mixv(s.P[k], s.P[k + 1], f - k), d: nv(sub(s.P[k + 1], s.P[k])) };
  };
  if (kind === 3) {
    const main = shoot([0, 0.01, 0], [0, 1, -0.08], 0.95, 0.009, 0, [0, 0, 0.3], { n: 8, from: 0.15, nl: 0.03 });
    const pairs = 10;
    for (let i = 0; i < pairs; i++)
      for (const sg of [-1, 1]) {
        const t = 0.06 + (0.86 * (i + R() * 0.5)) / pairs,
          a = at(main, t);
        const L = hw * 1.25 * Math.pow(Math.sin(Math.PI * (0.15 + 0.8 * t)), 0.6) * R.r(0.75, 1.1);
        const s = shoot(
          a.p,
          nrm(sg * 0.85, 0.55 + R() * 0.2, -0.12 + R.g() * 0.12),
          L,
          0.004,
          1,
          [0, 0.5, -0.15 + R.g() * 0.2],
          { n: 4, nl: 0.03, tone: R.r(0.85, 1.1) },
        );
        if (!s) continue;
        const k = Math.max(1, Math.round(s.L / 0.065));
        for (let j = 0; j < k; j++)
          for (const s2 of [-1, 1]) {
            if (R() < 0.15) continue;
            const u = 0.15 + (0.75 * (j + R() * 0.6)) / k,
              b = at(s, u);
            const d2 = nrm(
              b.d[0] * 0.6 + s2 * b.d[1] * 0.75,
              b.d[1] * 0.6 - s2 * b.d[0] * 0.75 + 0.25,
              R.g() * 0.25 - 0.1,
            );
            shoot(b.p, d2, Math.max(0.035, s.L * 0.42 * (1 - u * 0.6)) * R.r(0.7, 1.2), 0.0022, 2, [0, 0.2, -0.2], {
              n: 2,
              nl: 0.028,
              tone: s.tone * R.r(0.95, 1.2),
            });
          }
        if (R() < 0.3 && s.L > 0.12) {
          const t0 = R.r(0.02, 0.25);
          snow.push({ s, t0, t1: Math.min(0.8, t0 + R.r(0.3, 0.5)), w: R.r(0.022, 0.032) });
        }
      }
    for (let t0 = R.r(0.08, 0.18); t0 < 0.7;) {
      const t1 = Math.min(0.88, t0 + R.r(0.2, 0.36));
      snow.push({ s: main, t0, t1, w: R.r(0.034, 0.048) });
      t0 = t1 + R.r(0.05, 0.16);
    }
    if (R() < 0.6)
      for (let i = 0; i < 2; i++) {
        const a = at(main, R.r(0.7, 0.9));
        cones.push({ p: a.p, d: nrm(R.g() * 0.4, 0.3, -1), L: 0.08 });
      }
  } else if (kind === 4) {
    const spine = (t) => hw * (0.6 - 0.3 * Math.sin(t * 2.4) + 0.12 * t * t);
    const P = [];
    for (let i = 0; i <= 8; i++) P.push([spine(i / 8), 0.01 + (0.95 * i) / 8, 0]);
    const main = {
      P,
      r0: 0.01,
      r1: 0.003,
      lvl: 0,
      nl: 0.03,
      from: 0.1,
      tone: 1.05,
      key: 0,
      dens: 1,
      spread: 0.95,
      flat: 0,
      L: 0.95,
    };
    S.push(main);
    const n = 26;
    for (let i = 0; i < n; i++) {
      const t = 0.04 + (0.92 * (i + R())) / n,
        a = at(main, t);
      const L = hw * 1.4 * Math.sin(Math.PI * (0.12 + 0.85 * t)) * R.r(0.5, 1.1);
      const s = shoot(a.p, nrm(-0.6, 0.8, R.g() * 0.45), L, 0.0035, 1, [-1.6, -0.5, R.g() * 0.2], {
        n: 4,
        nl: 0.032,
        tone: R.r(0.8, 1.1),
      });
      if (!s) continue;
      const k = Math.round(s.L / 0.09);
      for (let j = 0; j < k; j++) {
        const u = 0.2 + 0.6 * R(),
          b = at(s, u);
        shoot(b.p, nrm(-0.4, R() < 0.7 ? 1 : -0.6, R.g() * 0.7), s.L * R.r(0.25, 0.4), 0.002, 2, [-0.8, 0, 0], {
          n: 2,
          nl: 0.03,
          tone: s.tone * 1.1,
        });
      }
    }
    for (let t0 = R.r(0.05, 0.12); t0 < 0.75;) {
      const t1 = Math.min(0.92, t0 + R.r(0.2, 0.38));
      snow.push({ s: main, t0, t1, w: R.r(0.034, 0.046) });
      t0 = t1 + R.r(0.05, 0.14);
    }
    if (R() < 0.5) {
      const a = at(main, R.r(0.75, 0.92));
      cones.push({ p: a.p, d: nrm(-1, 0.2, R.g() * 0.3), L: 0.09 });
    }
  } else {
    const grow = (p, d, L, lvl) => {
      const s = shoot(p, d, L, 0.011 / (lvl + 1), lvl, [R.g() * 0.3, 0.4, R.g() * 0.3], {
        n: 4,
        nl: 0.12,
        from: lvl ? 0.2 : 0.45,
        dens: 1.7,
        spread: 0.95,
        tone: R.r(0.85, 1.15),
      });
      if (!s || lvl >= 2) {
        if (s && R() < 0.12) cones.push({ p: at(s, 0.4).p, d: spin(d, 1.2, R() * TAU), L: 0.05 });
        return;
      }
      const k = lvl ? 3 : 9;
      for (let i = 0; i < k; i++) {
        const t = 0.2 + (0.7 * (i + R() * 0.7)) / k,
          a = at(s, t);
        grow(
          a.p,
          nv(add(spin(a.d, R.r(0.6, 1.1), i * 2.4 + R()), [0, 0.35, 0])),
          L * (lvl ? 0.55 : lerp(0.65, 0.4, t)) * R.r(0.75, 1.15),
          lvl + 1,
        );
      }
    };
    grow([0, 0.03, 0], nrm(R.g() * 0.1, 1, 0), 0.85, 0);
    for (const sg of [-1, 1]) grow([0, 0.1, 0], nrm(sg * 0.8, 0.7, R.g() * 0.5), 0.5, 1);
  }
  const up = kind === 4 ? [1, 0, 0] : [0, 0, 1];
  const Q = rng(seed + 99),
    ph = [Q() * 9, Q() * 9, Q() * 9];
  const dust = (s, t, rad) => {
    if (kind === 6) return 0;
    const p = at(s, t).p,
      f =
        0.5 +
        0.3 * Math.sin(p[0] * 11 + p[1] * 7 + ph[0]) +
        0.25 * Math.sin(p[1] * 17 - p[0] * 9 + p[2] * 13 + ph[1]) +
        0.15 * Math.sin(t * 9 + s.key * 40 + ph[2]);
    const patch = clamp((f - 0.55) * 4, 0, 1),
      lie = rad ? clamp(0.6 + 1.2 * (rad[0] * up[0] + rad[2] * up[2]), 0, 1) : 0.7;
    return patch * lie * (kind === 4 ? (s.lvl ? 1.3 - t : 1.4) : 1) * clamp(1.4 - t * 0.8, 0.3, 1.2);
  };
  return { S, snow, cones, at, kind, up, dust };
}

function emit(K, lv, seed) {
  const E = new Elems(),
    pine = K.kind === 6;
  for (const s of K.S) {
    const n = s.P.length - 1,
      sd = (s.key * 16) | 0;
    const rAt = (t) => lerp(s.r0, s.r1, t),
      aoAt = (t) => lerp(s.lvl === 0 ? 0.55 : s.lvl === 1 ? 0.65 : 0.8, 1, t);
    if (lv < 2) {
      for (let i = 0; i < n; i++)
        E.add(s.P[i], s.P[i + 1], rAt(i / n), rAt((i + 1) / n), E_WOOD, 0.8, aoAt(i / n) * 0.8, 0, sd);
      const Q = rng((s.key * 1e9) | 0),
        per = pine ? 420 : 340,
        cnt = Math.max(4, Math.round(s.L * (1 - s.from) * per * s.dens));
      let az = Q() * TAU;
      for (let i = 0; i < cnt; i++) {
        const u = (i + Q()) / cnt,
          t = lerp(s.from, 1, u),
          keep = Q(),
          j1 = Q.r(0.75, 1.2),
          j2 = Q.r(0.8, 1.2),
          j3 = Q.r(0.8, 1.25);
        az += 2.39996;
        if (keep > KEEP[lv]) continue;
        const a = K.at(s, t),
          [p0, p1] = perp(a.d);
        let rad = add(add([0, 0, 0], p0, Math.cos(az)), p1, Math.sin(az));
        if (K.kind === 3) rad = nv([rad[0], rad[1], rad[2] * 0.45 + 0.15]);
        const ang = s.spread * j2 * (1 - 0.45 * u * u) * (pine ? 1 - 0.3 * u : 1);
        const d = nv(add(add([0, 0, 0], a.d, Math.cos(ang)), rad, Math.sin(ang)));
        const L = s.nl * j1 * (pine ? 0.7 + 0.4 * Math.sin(u * 2.6) : 1.25 - 0.5 * u * u * u) * (lv ? 1.15 : 1);
        const w = (pine ? 0.003 : K.kind === 4 ? 0.004 : 0.0034) * WIDE[lv];
        E.add(
          a.p,
          add(a.p, d, L),
          w * 1.2,
          w * 0.15,
          E_NEEDLE,
          s.tone * j3 * (0.9 + 0.25 * u),
          aoAt(t),
          K.dust(s, t, rad) * (0.85 + (j3 - 0.8) * 0.6),
          sd,
        );
      }
    } else {
      if (lv === 3 && s.lvl === 2 && s.key > 0.35) continue;
      if (lv === 3 && s.lvl === 1 && s.key > 0.8 && !pine) continue;
      const w = s.nl * (pine ? 0.85 : K.kind === 4 ? 0.85 : 0.78) * (lv === 3 ? (pine ? 1.25 : 1.8) : 1);
      const segs = lv === 3 ? Math.min(n, s.lvl === 2 ? 1 : 2) : Math.min(n, s.lvl === 0 ? 4 : s.lvl === 1 ? 3 : 1);
      if (s.from > 0.2) E.add(s.P[0], K.at(s, s.from).p, s.r0 * 1.3, s.r0, E_WOOD, 0.8, 0.6, 0, sd);
      for (let i = 0; i < segs; i++) {
        const t0 = lerp(s.from, 1, i / segs),
          t1 = lerp(s.from, 1, (i + 1) / segs);
        const pr = (t) => {
          const u = (t - s.from) / (1 - s.from);
          return pine
            ? 0.45 + 0.6 * Math.sin(Math.min(1, u * 0.85 + 0.1) * Math.PI)
            : (u < 0.15 ? 0.7 + 2 * u : 1) * (1 - 0.65 * u * u);
        };
        E.add(
          K.at(s, t0).p,
          i === segs - 1 ? add(s.P[n], K.at(s, 0.99).d, s.nl * 0.5) : K.at(s, t1).p,
          w * pr(t0),
          w * pr(t1),
          E_FROND,
          s.tone * (0.9 + 0.25 * t1),
          aoAt(t1),
          K.dust(s, (t0 + t1) / 2),
          sd,
        );
      }
    }
  }
  for (const c of K.cones) E.add(c.p, add(c.p, c.d, c.L), c.L * 0.2, c.L * 0.12, E_CONE, 1, 0.9, 0, 3);
  for (const q of K.snow) {
    const Q = rng(seed * 13 + ((q.t0 * 1e6) | 0) + ((q.w * 1e7) | 0));
    const L = (q.t1 - q.t0) * q.s.L,
      rk = Q() * 0.8,
      sd = (q.s.key * 16) | 0;
    const f1 = Q.r(7, 12),
      f2 = Q.r(16, 24),
      p1 = Q() * 6,
      p2 = Q() * 6,
      lean = Q.r(0.7, 1.3);
    const prof = (u) => {
      const e = Math.pow(Math.sin(Math.PI * Math.pow(u, lean)), 0.35);
      return Math.max(0.15, e * (0.78 + 0.22 * Math.sin(u * f1 + p1) + 0.14 * Math.sin(u * f2 + p2)));
    };
    const m = clamp(Math.round(L / [0.03, 0.04, 0.07, 0.12][lv]), 2, 14),
      o = add([0, 0, 0], K.up, q.w * 0.35);
    const P = (u) => add(K.at(q.s, lerp(q.t0, q.t1, u)).p, o);
    for (let i = 0; i < m; i++)
      E.add(P(i / m), P((i + 1) / m), q.w * prof(i / m), q.w * prof((i + 1) / m), E_SNOW, 2 / m, i / m, rk, sd);
  }
  return E;
}

export function coverOf(list, hw, N = 96) {
  const g = new Float32Array(N * N),
    cell = 1 / N;
  for (const e of list) {
    if (e[8] === E_SNOW) continue;
    const dx = e[3] - e[0],
      dy = e[4] - e[1],
      l = Math.hypot(dx, dy),
      n = Math.max(1, Math.ceil(l / cell));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n,
        x = (e[0] + dx * u + 0.5) * N,
        y = (e[1] + dy * u) * N,
        r = lerp(e[6], e[7], u) * N,
        a = (((l / n) * 2 * r) / N) * N * N;
      const R = Math.max(0.5, r),
        x0 = Math.floor(x - R + 0.5),
        x1 = Math.max(x0, Math.floor(x + R - 0.5)),
        y0 = Math.floor(y - R + 0.5),
        y1 = Math.max(y0, Math.floor(y + R - 0.5)),
        w = a / ((x1 - x0 + 1) * (y1 - y0 + 1));
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++) if (xx >= 0 && yy >= 0 && xx < N && yy < N) g[yy * N + xx] += w;
    }
  }
  let s = 0;
  for (let i = 0; i < g.length; i++) s += 1 - Math.exp(-g[i]);
  return s / g.length / (2 * hw);
}

export function buildBoughs() {
  const out = [],
    byTile = {};
  const defs = [
    [3, 0.38, [12, 13], 0.45, 1.1, 0.19],
    [4, 0.41, [14, 15], 0.32, 1.07, 0.29],
    [6, 0.5, [10, 11], 0.39, 1.0, 0],
  ];
  for (const [kind, hw, tiles, fill, mean, white] of defs) {
    const ids = [];
    for (let v = 0; v < 2; v++) {
      const K = skeleton(kind, hw, 400 + kind * 31 + v * 7),
        levels = [];
      for (let lv = 0; lv < LEVELS; lv++) {
        const E = emit(K, lv, v + kind * 10),
          leafy = (e) => e[8] === E_NEEDLE || e[8] === E_FROND;
        for (let it = 0; it < 2; it++) {
          const c = coverOf(E.list, hw),
            k = clamp(Math.pow((fill * (kind === 6 ? 1 : lv < 2 ? 0.78 : 0.92)) / Math.max(c, 0.05), 1.3), 0.6, 1.8);
          for (const e of E.list)
            if (leafy(e)) {
              e[6] *= k;
              e[7] *= k;
            }
        }
        let s = 0,
          w = 0;
        for (const e of E.list)
          if (leafy(e)) {
            const a = Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) * (e[6] + e[7]);
            s += a * e[9] * e[10];
            w += a;
          }
        const g = mean / Math.max(s / Math.max(w, 1e-9), 0.1);
        for (const e of E.list) if (leafy(e)) e[9] *= g;
        if (white) {
          const ar = (e) => Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) * (e[6] + e[7]);
          let load = 0;
          for (const e of E.list) if (e[8] === E_SNOW) load += ar(e);
          const want = Math.max(white * 0.45, white * 0.8 - (0.5 * load) / w);
          for (let it = 0; it < 4; it++) {
            let d = 0;
            for (const e of E.list) if (leafy(e)) d += ar(e) * e[11];
            const k = want / Math.max(d / w, 1e-4);
            for (const e of E.list) if (leafy(e)) e[11] = Math.min(1, e[11] * k);
          }
        }
        levels.push({ list: E.list, n: E.n });
      }
      ids.push(out.length);
      out.push({ kind, hw, levels });
    }
    for (const t of tiles) byTile[t] = ids;
  }
  return { list: out, byTile };
}

export function packBoughs() {
  const B = buildBoughs();
  let n = 0;
  for (const b of B.list) for (const l of b.levels) n += l.n;
  const S = store(n);
  let at = 0;
  const list = B.list.map((b) => ({
    kind: b.kind,
    hw: b.hw,
    levels: b.levels.map((l) => {
      const sorted = [],
        g = [0];
      for (let k = 0; k < 16; k++) {
        for (const e of l.list) if ((e[12] & 15) === k) sorted.push(e);
        g.push(sorted.length);
      }
      pack(sorted, S, at);
      const o = { at, n: l.n, g };
      at += l.n;
      return o;
    }),
  }));
  return { data: S.f, list, byTile: B.byTile };
}
