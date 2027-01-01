//
//
//
//
import { clamp, sat, mix, ss, ih, vn, fbm, rng, gauss } from './snoise.js';
import { camera, keyAt } from './vista.js';
import { SPECIES, crownOut } from './grow.js';
import * as FILM from '../../vista/stage.js';

export const REWORK = {
  spread: 1.25, //
  pull: 0.4, //
  row: 1.0, //
  group: 1.0, //
  fill: 100, //
  farH: 0.92, //
  farW: 0.8, //
  farAdd: 0.45, //
};

//
const WALL = [
  [0.24, 1],
  [0.3, 0.92],
  [0.35, 0.8],
  [0.4, 1.12],
  [0.45, 1.05],
  [0.5, 0.74],
  [0.54, 0.76],
  [0.59, 1.12],
  [0.63, 1.05],
  [0.68, 0.8],
  [0.71, 0.82],
  [0.76, 1.08],
  [0.84, 1],
];
//
const WALL_LARCH = [0.47, 0.52, 0.61, 0.71];
//
const GROUPS = [
  [-1.3, 0.1],
  [-1.0, 0.15],
  [-0.85, 0.35],
  [-0.68, 0.35],
  [-0.56, 0.25],
  [-0.46, -0.7],
  [-0.31, -0.7],
  [-0.24, 0.35],
  [-0.14, 0.25],
  [0.0, -0.4],
  [0.3, -0.2],
  [0.5, 0.1],
];

//
const ROW = [
  [-1.16, 0.07, 0.05],
  [-1.0, 0.045, 0.045],
  [-0.82, 0.08, 0.065, 'l'],
  [-0.72, 0.03, 0.05, 'c'],
  [-0.61, 0.055, 0.07, 'l'],
  [-0.5, 0.04, 0.04, 'c'],
  [-0.4, 0.085, 0.065, 'c'],
  [-0.29, 0.035, 0.05, 'c'],
  [-0.18, 0.065, 0.07, 'l'],
  [0.0, 0.05, 0.045],
  [0.12, 0.07, 0.06],
];
//
const ROW_MIX = [
  [-1.14, 'c', -0.05],
  [-1.08, 'c', -0.02],
  [-0.98, 'c', -0.06],
  [-0.9, 'c', 0.0],
  [-0.85, 'c', -0.07],
  [-0.78, 'c', -0.04],
  [-0.66, 'c', -0.06],
  [-0.57, 'c', -0.03],
  [-0.45, 'l', -0.08],
  [-0.35, 'l', -0.05],
  [-0.23, 'c', -0.04],
  [-0.16, 'c', -0.07],
  [-0.11, 'c', -0.01],
  [-0.04, 'l', -0.03],
  [0.04, 'l', -0.07],
];

//
//
const PLANNED = [
  {
    i: 0,
    fov: 29.8,
    keys: [
      [0, -85.1, -0.3, 33.3, -131.7, 3.8, 33.6],
      [1, -85.1, -0.3, 33.3, -129, 3.5, 33],
      [2, -85.1, -0.3, 33.3, -126.3, 3.2, 32.5],
      [3, -85.1, -0.3, 33.3, -123.4, 2.9, 31.8],
      [4, -85.1, -0.3, 33.3, -120.4, 2.6, 31],
      [4.5, -85.1, -0.3, 33.3, -118.8, 2.5, 30.4],
    ],
  },
];

const SP = (s) => SPECIES.indexOf(s);
const rnd = (t, k) => ih(t.id | 0, k, 977);

function cells(x, z, size, seed, out) {
  const qx = x / size,
    qz = z / size,
    ci = Math.floor(qx),
    cj = Math.floor(qz);
  let b1 = 9,
    b2 = 9,
    id = 0,
    bx = 0,
    bz = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const px = i + ih(i, j, seed),
        pz = j + ih(i, j, seed + 1),
        ex = px - qx,
        ez = pz - qz,
        dd = ex * ex + ez * ez;
      if (dd < b1) {
        b2 = b1;
        b1 = dd;
        id = ih(i, j, seed + 2);
        bx = px;
        bz = pz;
      } else if (dd < b2) b2 = dd;
    }
  out.id = id;
  out.rim = (Math.sqrt(b2) - Math.sqrt(b1)) * size;
  out.x = bx * size;
  out.z = bz * size;
  return out;
}

const along = (K, x) => {
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (x <= K[i][0]) return mix(K[i - 1][1], K[i][1], ss(K[i - 1][0], K[i][0], x));
  return K.at(-1)[1];
};

export function rework(E, trees, H, ctx) {
  const t0 = performance.now(),
    P = (k, d) => {
      const v = +(ctx.param?.(k, d) ?? d);
      return Number.isFinite(v) ? v : d;
    };
  const { L, T } = E,
    front = L.trainFrontS || ((t) => -130 + 7 * t);
  const st = { raised: 0, lowered: 0, moved: 0, turned: 0, farAdd: 0 };
  const fixed = (t) => t.hero || t.framing || t.seat || t.scrub || t.specimen;
  const live = (t) => SPECIES.indexOf(t.species) >= 0 && t.height > 0;
  const shots = (E.shots || []).map((sh, i) => {
    const c = camera(keyAt(sh, i ? 0.5 : 0.4)),
      e = L.trackAt(front(c.t) - 8, 0, 2),
      g = c.proj(...e) || { x: 0, y: 0, w: 50 };
    return { i, sh, c, e, g };
  });
  if (shots.length < 7) return st;
  const drop = new Set();
  const camOf = (k, fov) => camera({ t: k[0], p: k.slice(1, 4), q: k.slice(4, 7), fov });
  const planned = PLANNED.map((S) => ({ i: S.i, cams: S.keys.map((k) => camOf(k, S.fov)) }));
  //
  const guards = planned.map((S) => S.cams);
  if (Array.isArray(FILM.FILM_SHOTS))
    FILM.FILM_SHOTS.forEach((F, i) => {
      const K = F?.keys,
        O = shots[i];
      if (![0, 3, 5].includes(i) || !Array.isArray(K) || !K.length || !O || !Array.isArray(K[0]) || K[0].length < 7)
        return;
      const step = Math.max(1, Math.floor(K.length / 6)),
        cams = K.filter((_, j) => j % step === 0 || j === K.length - 1).map((k) => camOf(k, F.fov || 35));
      const away = (c, o) => Math.hypot(c.p[0] - o[0], c.p[2] - o[2]) > 4;
      if (
        cams.some((c) => away(c, keyAt(O.sh, sat((c.t - O.sh.t0) / (O.sh.t1 - O.sh.t0))).p)) &&
        !planned.some((S) => S.i === i && !away(cams[0], S.cams[0].p))
      )
        guards.push(cams);
    });
  //
  const lines = guards.flatMap((G0) =>
    G0.flatMap((c) =>
      [2, -6, -14, -22, -30].map((b) => {
        const e = L.trackAt(front(c.t) + b, 0, 1),
          dx = e[0] - c.p[0],
          dz = e[2] - c.p[2],
          l = Math.hypot(dx, dz) || 1;
        return { p: c.p, e, dx: dx / l, dz: dz / l, l };
      }),
    ),
  );
  const eyes = guards.flatMap((G0) => G0.map((c) => c.p)),
    box = [1e9, 1e9, -1e9, -1e9];
  for (const l of lines)
    for (const p of [l.p, l.e]) {
      box[0] = Math.min(box[0], p[0] - 20);
      box[1] = Math.min(box[1], p[2] - 20);
      box[2] = Math.max(box[2], p[0] + 20);
      box[3] = Math.max(box[3], p[2] + 20);
    }
  //
  const sight = (x, y, z, r) => {
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return 1e9;
    for (const p of eyes) if (Math.hypot(x - p[0], z - p[2]) < 10.5) return -1;
    let m = 1e9;
    for (const l of lines) {
      const ax = x - l.p[0],
        az = z - l.p[2],
        u = (ax * l.dx + az * l.dz) / l.l;
      if (u <= 0 || u >= 1) continue;
      if (Math.abs(ax * l.dz - az * l.dx) < r + 2) m = Math.min(m, (mix(l.p[1], l.e[1], u) - y - 0.5) / 1.15);
    }
    return m;
  };
  st.cleared = 0;
  const keepClear = (t, gone) => {
    if (t.species === 'log' || t.hero) return;
    const m = sight(t.x, t.y, t.z, t.radius || 1);
    if (t.height <= m) return;
    st.cleared++;
    if (m < 2) gone(t);
    else {
      t.radius *= Math.pow(m / t.height, 0.8);
      t.height = m;
    }
  };
  for (const t of trees) keepClear(t, (q) => drop.add(q));
  const near = trees.filter((t) => !t.skip && live(t) && !drop.has(t));
  const roomAt = (x, y, z) => Math.min(E.hardRoom(x, y, z) - 0.5, E.room(x, y, z) - 1, sight(x, y, z, 3));
  const setH = (t, h, free) => {
    const h0 = t.height;
    if (h > h0) {
      h = Math.min(
        h,
        34,
        Math.max(h0, free ? Math.min(E.hardRoom(t.x, t.y, t.z) - 0.5, sight(t.x, t.y, t.z, 3)) : roomAt(t.x, t.y, t.z)),
      );
      if (h > h0 + 0.05 && !H.fits(t.x, t.y, t.z, h, h * 0.13)) h = h0;
    }
    if (Math.abs(h - h0) < 0.05) return;
    t.radius = (t.radius || h0 * 0.16) * Math.pow(h / h0, 0.8);
    t.height = h;
    if (h > h0) st.raised++;
    else st.lowered++;
  };
  const touched = new Set(),
    wallLarch = new Set();
  //
  const S0 = shots[0];
  let nid = trees.reduce((m, t) => Math.max(m, t.id || 0), 0) + 500;
  const grown = [];
  const clone = (t, x, y, z, h, o) => {
    const n = {
      ...t,
      id: nid++,
      x,
      y,
      z,
      height: h,
      radius: h * 0.16,
      form: 'normal',
      hero: false,
      yaw: ih(nid, 1, 55) * 6.283,
      ...o,
    };
    delete n.specimen;
    delete n.scrub;
    delete n.under;
    delete n.plant;
    delete n.cause;
    if (o?.specimen) n.specimen = o.specimen;
    grown.push(n);
    return n;
  };
  {
    const side = Math.sign(E.line(S0.c.p[0], S0.c.p[2]).lat),
      fg = [];
    for (const t of near) {
      if (fixed(t) || t.height > 12) continue;
      const p = S0.c.proj(t.x, t.y + t.height, t.z);
      if (!p || p.w > S0.g.w + 30 || p.x < -1.3 || p.x > 0.2) continue;
      if (Math.sign(E.line(t.x, t.z).lat) !== side) continue;
      fg.push({ t, s: p.x, top: p.y, w: p.w });
    }
    fg.sort((a, b) => b.top - a.top);
    const lead = fg.find((o) => o.s > -0.95 && o.s < -0.6) || fg[0];
    if (lead) {
      const c = S0.c,
        Q = rng(515),
        hl = Math.hypot(c.f[0], c.f[2]),
        fx = c.f[0] / hl,
        fz = c.f[2] / hl;
      //
      const clumps = [
        [
          [-0.82, -0.56, 5, 'larch'],
          [-0.885, -0.63, 7, 'larch'],
          [-0.765, -0.68, 6, 'fir'],
          [-0.94, -0.72, 6, 'larch'],
          [-0.85, -0.75, 3, 'larch'],
          [-0.725, -0.81, 5, 'larch'],
          [-0.79, -0.83, 3, 'larch'],
          [-0.985, -0.82, 7, 'spruce'],
          [-0.91, -0.86, 4, 'larch'],
        ],
        [
          [-0.54, -0.66, 7, 'larch'],
          [-0.505, -0.74, 8, 'larch'],
          [-0.575, -0.79, 6, 'larch'],
          [-0.53, -0.85, 5, 'larch'],
          [-0.48, -0.87, 8, 'larch'],
        ],
        [
          [-1.12, -0.68, 6, 'larch'],
          [-1.16, -0.78, 8, 'fir'],
          [-1.2, -0.84, 5, 'larch'],
        ],
      ];
      let n = 0;
      for (const M of clumps)
        for (const [u, v, dw, sp] of M) {
          let w = S0.g.w + dw,
            x,
            z,
            y,
            h;
          //
          for (let i = 0; i < 14; i++) {
            x = c.p[0] + (fx + c.r[0] * u * c.tw) * w;
            z = c.p[2] + (fz + c.r[2] * u * c.tw) * w;
            y = T.heightAt(x, z);
            h = c.yAt(x, z, v) - y;
            if (h < 9 || E.line(x, z).d < 11) break;
            w += 1.5;
          }
          h = Math.min(clamp(h, 2.6, 11), sight(x, y, z, 2));
          if (h < 2 || E.line(x, z).d < 7) continue;
          const t = clone(lead.t, x, y - 0.1, z, h, {
            species: sp,
            age: clamp(0.15 + (h - 3) * 0.07, 0.15, 0.7),
            crowd: 0.25 + 0.35 * Q(),
            hue: sp === 'larch' ? 0.3 + 0.4 * Q() : Q(),
            edge: 0.5 * Q(),
            lean: 0.3 + 0.6 * Q(),
            radius: crownOut(SP(sp), h, 0.3) * 1.15,
          });
          touched.add(t);
          n++;
        }
      for (const o of fg) drop.add(o.t);
      st.fore = [fg.length, n];
    }
  }
  //
  {
    const wall = [];
    for (const t of near) {
      if (fixed(t) || touched.has(t)) continue;
      const p = S0.c.proj(t.x, t.y + t.height * 0.7, t.z);
      if (!p || p.w < 65 || p.w > 230 || p.x < 0.24 || p.x > 0.84) continue;
      wall.push({ t, p });
      touched.add(t);
    }
    for (const o of wall) {
      const t = o.t,
        q = rnd(t, 4),
        deep = ss(170, 120, o.p.w),
        f = mix(1, along(WALL, o.p.x), deep) * (0.9 + 0.24 * q);
      setH(t, Math.max(4, t.height * f), 1);
      if (f < 0.8) {
        t.crowd = 0.3;
        t.edge = 1;
        t.age = Math.min(t.age ?? 0.7, 0.55);
      } else t.crowd = 0.3 + 0.5 * rnd(t, 5);
      if (!t.s2) {
        const v = 0.85 + 0.6 * rnd(t, 6);
        t.tint = [v, v, v];
        t.hue = rnd(t, 7);
      }
      if (t.form === 'broken' && rnd(t, 8) < 0.6) t.form = 'normal';
      if (t.species !== 'larch' && t.height > 12 && o.p.w > 100 && rnd(t, 9) < 0.08) t.form = 'sparse';
    }
    const cand = wall.filter(
      (o) => o.t.species !== 'larch' && !o.t.s2 && o.t.height > 12 && o.p.w > 95 && o.p.w < 150 && o.p.x > 0.44,
    );
    for (const s of WALL_LARCH) {
      let best = null,
        bd = 1e9;
      for (const o of cand) {
        if (o.t.species === 'larch') continue;
        if (Math.abs(o.p.x - s) > 0.04) continue;
        const d = Math.abs(o.p.x - s) * 3 - S0.c.proj(o.t.x, o.t.y + o.t.height, o.t.z).y;
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        wallLarch.add(best.t);
        setH(best.t, clamp(best.t.height * 1.05, 16, 21), 1);
        best.t.radius *= 0.8;
        Object.assign(best.t, {
          species: 'larch',
          form: 'normal',
          crowd: 0.85,
          edge: 0,
          hue: 0.3 + 0.35 * rnd(best.t, 10),
          tint: [1, 1, 1],
        });
        st.turned++;
      }
    }
    //
    const keep = wall
      .filter((o) => o.t.species === 'larch' && !o.t.s2 && !wallLarch.has(o.t) && o.p.x > 0.3 && o.p.w < 160)
      .sort((a, b) => b.t.height - a.t.height)[0];
    if (keep) wallLarch.add(keep.t);
    const old = cand
      .filter((o) => o.t.species !== 'larch' && o.t.height > 18 && o.p.w < 140)
      .sort((a, b) => rnd(a.t, 11) - rnd(b.t, 11))[0];
    if (old) old.t.form = 'deadtop';
    st.wall = wall.length;
  }
  //
  //
  if (P('rwgrp', REWORK.group) > 0) {
    const c = S0.c,
      gs = P('rwgrp', REWORK.group),
      set = [],
      NB = 80,
      col = new Float32Array(NB),
      tot = new Float32Array(NB);
    const bi = (x) => clamp((((x + 1.4) / 2) * NB) | 0, 0, NB - 1);
    //
    const span = (cams) => {
      let a = 9,
        b = -9;
      for (const k of cams)
        for (const o of [2, -12]) {
          const g = k.proj(...L.trackAt(front(k.t) + o, 0, 3));
          if (g) {
            a = Math.min(a, g.x);
            b = Math.max(b, g.x);
          }
        }
      return [a, b];
    };
    const cams0 = [0.3, 0.5, 0.7].map((u) => camera(keyAt(S0.sh, u))),
      cams1 = planned[0].cams.slice(1, 4),
      s0 = span(cams0),
      s1 = span(cams1);
    const behind = (k, s, t, jit) => {
      const g = k.proj(t.x, t.y + t.height * 0.7, t.z);
      if (!g) return 0;
      const x = g.x + jit;
      return ss(s[0] - 0.04, s[0] + 0.06, x) * ss(s[1] + 0.04, s[1] - 0.06, x);
    };
    const k0 = cams0[1],
      k1 = cams1[2];
    for (const t of trees) {
      if (!live(t) || drop.has(t) || fixed(t) || t.s2 || wallLarch.has(t)) continue;
      const p = c.proj(t.x, t.y + t.height * 0.8, t.z);
      if (!p || p.w < 75 || p.w > 800 || p.x < -1.3 || p.x > 0.5) continue;
      const o = { t, p, was: t.species === 'larch', a: (t.height / p.w) ** 2 * 1e4 };
      set.push(o);
      if (p.w < 420) {
        const i = bi(p.x);
        tot[i] += o.a;
        if (o.was) col[i] += o.a;
      }
    }
    const share = (x) => {
      let g = 0,
        n = 0;
      const i = bi(x);
      for (let j = -4; j <= 4; j++) {
        const k = clamp(i + j, 0, NB - 1),
          w = 5 - Math.abs(j);
        g += col[k] * w;
        n += tot[k] * w;
      }
      return n ? g / n : 0.5;
    };
    for (const o of set) {
      const t = o.t,
        x = o.p.x + 0.07 * vn(o.p.w / 45, o.p.x * 6, 91) + 0.04 * vn(t.x / 9, t.z / 9, 92);
      const jit = 0.05 * vn(t.x / 12, t.z / 12, 94),
        dk = Math.max(behind(k0, s0, t, jit), behind(k1, s1, t, jit));
      o.s =
        gs * (along(GROUPS, x) + 0.3 * (share(x) - 0.5) + 0.3 * vn(t.x / 14, t.z / 14, 93)) -
        4 * dk +
        (o.was ? 0.25 : 0) +
        (rnd(t, 70) - 0.5) * 1.6;
    }
    for (const [a, b] of [
      [0, 250],
      [250, 420],
      [420, 1e9],
    ]) {
      const S1 = set.filter((o) => o.p.w >= a && o.p.w < b).sort((m, k) => k.s - m.s);
      let gold = 0;
      for (const o of S1) if (o.was) gold += o.a;
      if (a === 0) gold *= 0.92;
      for (const o of S1) {
        const isL = gold > o.a * 0.5;
        if (isL) gold -= o.a;
        if (isL === o.was) continue;
        const t = o.t;
        t.species = isL ? 'larch' : rnd(t, 71) < 0.5 ? 'fir' : 'spruce';
        t.hue = isL ? 0.3 + 0.3 * rnd(t, 72) : rnd(t, 72);
        if (!t.skip && t.form !== 'normal') t.form = 'normal';
        st.turned++;
      }
    }
  }
  //
  if (P('rwrow', REWORK.row) > 0) {
    const c = S0.c,
      k = P('rwrow', REWORK.row),
      X0 = -1.25,
      X1 = 0.26,
      NB = 60,
      bw = (X1 - X0) / NB;
    const row = [];
    for (const t of trees) {
      if (!live(t) || drop.has(t) || fixed(t) || touched.has(t) || t.s2 || t.height < 4) continue;
      const p = c.proj(t.x, t.y + t.height, t.z);
      if (!p || p.w < 95 || p.w > 520 || p.x < X0 || p.x > X1) continue;
      row.push({ t, p });
    }
    const bin = (x) => clamp(((x - X0) / bw) | 0, 0, NB - 1);
    //
    const top = new Float32Array(NB).fill(-1),
      fr = new Float32Array(NB).fill(1e9);
    for (const o of row) {
      const i = bin(o.p.x);
      if (o.p.y > top[i]) top[i] = o.p.y;
      if (!o.t.skip && o.t.height > 7 && o.p.w < fr[i]) fr[i] = o.p.w;
    }
    const sky = Float32Array.from(top, (_, i) => {
      let s = 0,
        n = 0;
      for (let j = -5; j <= 5; j++) {
        const v = top[clamp(i + j, 0, NB - 1)];
        if (v > -0.9) {
          s += v;
          n++;
        }
      }
      return n ? s / n : -0.2;
    });
    const fro = Float32Array.from(fr, (_, i) => {
      let m = 1e9;
      for (let j = -3; j <= 3; j++) m = Math.min(m, fr[clamp(i + j, 0, NB - 1)]);
      return m;
    });
    const skyAt = (x) => {
      const f = clamp((x - X0) / bw - 0.5, 0, NB - 1.001),
        i = f | 0;
      return mix(sky[i], sky[i + 1], f - i);
    };
    const edgeW = (x) => ss(X0, X0 + 0.1, x) * ss(X1, X1 - 0.12, x) * k;
    const K = ROW.map(([x, w, up, sp]) => ({ x, w, up, sp }));
    const near1 = (x) => {
      let b = K[0],
        bd = 9;
      for (const q of K) {
        const d = Math.abs(x - q.x) / q.w;
        if (d < bd) {
          bd = d;
          b = q;
        }
      }
      return [b, bd];
    };
    const dip = 0.03;
    const mass = (x) => {
      let m = 0;
      for (const q of K) m = Math.max(m, ss(1.3, 0.3, Math.abs(x - q.x) / q.w));
      return m;
    };
    const lift = (x) => {
      let m = 0;
      for (const q of K) m = Math.max(m, (dip + q.up * 0.7) * ss(1.3, 0.3, Math.abs(x - q.x) / q.w));
      return (m - dip) * edgeW(x);
    };
    const roof = (t) => Math.min(38, E.hardRoom(t.x, t.y, t.z) - 0.5, sight(t.x, t.y, t.z, 3));
    const resize = (t, h, up = 1.4) => {
      const h0 = t.height;
      if (h > h0) {
        h = Math.max(h0, Math.min(h, roof(t), h0 * up));
        if (!t.skip && h > h0 + 0.05 && !H.fits(t.x, t.y, t.z, h, h * 0.12)) h = h0;
      }
      h = Math.max(h, Math.min(h0, 4));
      if (Math.abs(h - h0) < 0.05) return;
      t.radius = (t.radius || h0 * 0.16) * Math.pow(h / h0, 0.8);
      t.height = h;
      if (h > h0) st.raised++;
      else st.lowered++;
    };
    const hFor = (o, v) => o.t.height + (v - o.p.y) * o.p.w * c.th;
    const turn = (t, sp) => {
      const isL = sp === 'l';
      if (isL === (t.species === 'larch')) return;
      t.species = isL ? 'larch' : rnd(t, 81) < 0.5 ? 'fir' : 'spruce';
      t.hue = isL ? 0.3 + 0.3 * rnd(t, 82) : rnd(t, 82);
      t.form = 'normal';
      st.turned++;
    };
    const leaders = new Set();
    const pick = (x, w, v) =>
      row
        .filter(
          (o) =>
            !o.t.skip &&
            Math.abs(o.p.x - x) < w &&
            o.t.height > 8 &&
            !leaders.has(o.t) &&
            hFor(o, v) < Math.min(roof(o.t), o.t.height * 1.6),
        )
        .map((o) => ({ o, s: Math.abs(o.p.x - x) / w + (o.p.w - fro[bin(o.p.x)]) / 60 }))
        .sort((a, b) => a.s - b.s)
        .map((e) => e.o);
    const lead = (o, v, sp, wide) => {
      const t = o.t;
      leaders.add(t);
      if (sp) turn(t, sp);
      t.form = 'normal';
      t.crowd = wide ? 0.4 : 0.8;
      t.age = Math.max(t.age ?? 0.6, 0.75);
      resize(t, hFor(o, v), 1.4);
      t.radius = t.height * (wide ? 0.24 : 0.16);
      t.tint = [1.12, 1.12, 1.12];
    };
    //
    for (const q of K) {
      const v = skyAt(q.x) + k * q.up,
        cand = pick(q.x, Math.max(q.w, 0.04), v);
      cand
        .slice(0, q.w > 0.06 ? 5 : 3)
        .forEach((o, i) =>
          lead(
            o,
            v - (i ? 0.015 + i * 0.02 + 0.02 * rnd(o.t, 86) : 0),
            (q.w < 0.04 && i) || i === 3 || (i === 2 && q.sp === 'l') ? '' : q.sp,
            i !== 2 && i !== 4,
          ),
        );
    }
    //
    for (const [x, sp, up] of ROW_MIX) {
      const v = skyAt(x) + up * k,
        o = pick(x, 0.03, v)[0];
      if (o) lead(o, v, sp, rnd(o.t, 87) < 0.4);
    }
    let n = 0;
    for (const o of row) {
      const t = o.t;
      if (leaders.has(t)) continue;
      const w = edgeW(o.p.x);
      if (w < 0.05) continue;
      const [q, d] = near1(o.p.x),
        r1 = rnd(t, 83),
        r2 = rnd(t, 84),
        r3 = rnd(t, 85),
        depth = o.p.w - fro[bin(o.p.x)],
        m = mass(o.p.x);
      const front = !t.skip && depth < 80;
      //
      if (front && d < 2.2) {
        const mv = clamp((q.x - o.p.x) * o.p.w * c.tw * (0.35 + 0.35 * r3), -8, 8) * w,
          x = t.x + c.r[0] * mv,
          z = t.z + c.r[2] * mv,
          y = T.heightAt(x, z),
          g0 = T.heightAt(t.x, t.z);
        if (
          Math.abs(mv) > 0.5 &&
          Math.abs(y - g0) < 3 &&
          E.hardRoom(x, y, z) > t.height &&
          H.fits(x, y, z, t.height, t.height * 0.12)
        ) {
          t.x = x;
          t.z = z;
          t.y += y - g0;
          st.moved++;
        }
      }
      const L1 = lift(o.p.x),
        ceil = skyAt(o.p.x) + L1 - w * 0.06 * r1 * r1;
      let v = o.p.y + (front ? L1 * (0.6 + 0.8 * r2) - (1 - m) * 0.03 * w * r2 : L1 * 0.7 * (0.5 + r2));
      if (v > ceil) v = mix(v, ceil, sat(w));
      if (q.sp === 'c' && q.w > 0.06 && t.species === 'larch') v = Math.min(v, o.p.y);
      if (Math.abs(v - o.p.y) > 0.004) {
        resize(t, Math.max(hFor(o, v), t.height * 0.8));
        n++;
      }
      if (!t.skip) {
        t.crowd = r2 < 0.5 ? 0.35 : 0.85;
        t.radius = t.height * (r3 < 0.6 ? 0.26 : 0.15);
        t.lean = 1;
        const g = (front ? 1.08 : 0.9) + 0.4 * (r1 - 0.5);
        t.tint = [g, g, g];
      }
    }
    st.row = [leaders.size, n];
  }
  //
  {
    const c4 = camera(keyAt(shots[3].sh, 0.5)),
      c7 = camera(keyAt(shots[6].sh, 0.6)),
      spread = P('rwspread', REWORK.spread),
      pull = P('rwpull', REWORK.pull),
      cc = {};
    const low = [0.1, 0.5, 0.9].map((u) => camera(keyAt(shots[4].sh, u)));
    const inSpan = (t) =>
      low.some((c) => {
        const p = c.proj(t.x, t.y + t.height, t.z);
        return p && Math.abs(p.x) < 1.1 && p.w < 500 && p.y > -1.02;
      });
    let n = 0;
    for (const t of near) {
      if (fixed(t) || touched.has(t) || t.height < 6) continue;
      let w = 0,
        p = c4.proj(t.x, t.y + t.height, t.z),
        thin = 0;
      if (p && p.w > 150 && p.y > -0.4) {
        w = ss(1.15, 1.0, Math.abs(p.x)) * ss(750, 650, p.w);
        thin = w * ss(0.5, 0.65, p.x);
      }
      p = c7.proj(t.x, t.y + t.height, t.z);
      if (p && p.w > 120) w = Math.max(w, ss(-1.2, -1.05, p.x) * ss(-0.2, -0.35, p.x) * ss(650, 550, p.w));
      if (w < 0.05 || inSpan(t)) continue;
      n++;
      touched.add(t);
      const q = rnd(t, 20),
        q2 = rnd(t, 21),
        q3 = rnd(t, 22);
      cells(t.x + 4 * vn(t.x / 15, t.z / 15, 31), t.z + 4 * vn(t.x / 15, t.z / 15, 32), 20, 40, cc);
      //
      const dx = cc.x - t.x,
        dz = cc.z - t.z,
        d = Math.hypot(dx, dz) || 1,
        mv = Math.min(4.5, d * pull * (0.5 + q3)) * w * (1 - thin),
        x = t.x + (dx / d) * mv,
        z = t.z + (dz / d) * mv,
        y = T.heightAt(x, z),
        g0 = T.heightAt(t.x, t.z);
      if (
        mv > 0.5 &&
        Math.abs(y - g0) < 2.5 &&
        H.fits(x, y, z, t.height, t.height * 0.13) &&
        (t.height <= roomAt(x, y, z) || roomAt(x, y, z) >= roomAt(t.x, t.y, t.z))
      ) {
        t.x = x;
        t.z = z;
        t.y += y - g0;
        st.moved++;
      }
      let f = 1.06 + 0.26 * (cc.id - 0.5) + 0.3 * (q2 - 0.5);
      if (q < 0.25) f *= 0.72;
      else if (q > 0.8) f *= 1.1;
      f = clamp(mix(1, f, w * spread), 0.6 + 0.15 * thin, t.height > 18 ? 1.12 - 0.07 * thin : 1.25);
      setH(t, Math.max(5, t.height * f), E.line(t.x, t.z).d > 30);
      if (t.s2) {
        t.lean = 0.01 + 0.06 * q3 * q3;
        if (f < 0.8) {
          t.crowd = 0.3;
          t.edge = 0.7;
        } else if (q2 > 0.5) t.crowd = 0.3 + 0.6 * rnd(t, 23);
      }
    }
    st.rows = n;
    const ht = (x, z) => T.heightAt(x, z),
      slope = (x, z) => Math.hypot(ht(x + 2, z) - ht(x - 2, z), ht(x, z + 2) - ht(x, z - 2)) / 4,
      Q = rng(8083);
    //
    {
      const most = P('rwfill', REWORK.fill),
        cand = [];
      for (const t of near) {
        if (fixed(t) || drop.has(t) || t.height < 7) continue;
        const p = c4.proj(t.x, t.y + t.height * 0.6, t.z);
        if (!p || p.w < 200 || p.w > 520 || p.y < -0.15 || E.line(t.x, t.z).lat > 0) continue;
        const q = c7.proj(t.x, t.y, t.z),
          w = ss(-0.65, -0.45, p.x) * ss(0.2, 0.0, p.x) * (q ? ss(0.8, 0.6, q.x) : 1);
        if (w > 0.05) cand.push({ t, w, k: rnd(t, 43) });
      }
      cand.sort((a, b) => a.k - b.k);
      const loc = near.filter((t) => {
        const p = c4.proj(t.x, t.y, t.z);
        return p && p.x > -0.8 && p.x < 0.35 && p.w > 180 && p.w < 560 && t.height > 4;
      });
      let nf = 0;
      for (const { t, w } of cand) {
        if (nf >= most) break;
        if (rnd(t, 44) > 0.6 * w) continue;
        const nb = loc.filter((o) => Math.abs(o.x - t.x) < 20 && Math.abs(o.z - t.z) < 20);
        let best = null,
          bs = 1.0;
        for (let k = 0; k < 5; k++) {
          const a = Q() * 6.283,
            r = (0.3 + 0.3 * Q()) * t.height + 1.5,
            x = t.x + Math.cos(a) * r,
            z = t.z + Math.sin(a) * r;
          let gap = 3;
          for (const o of nb) gap = Math.min(gap, Math.hypot(o.x - x, o.z - z) / (0.13 * (o.height + t.height * 0.85)));
          if (gap > bs) {
            bs = gap;
            best = [x, z];
          }
        }
        if (!best) continue;
        const [x, z] = best,
          y = ht(x, z);
        if (Math.abs(y - ht(t.x, t.z)) > 5 || slope(x, z) > 1.1) continue;
        const h = Math.min(t.height * (0.65 + 0.45 * Q()), 28, E.hardRoom(x, y, z) - 0.5, sight(x, y, z, 3));
        if (h < 5 || !H.fits(x, y, z, h, h * 0.12)) continue;
        loc.push(
          clone(t, x, y - 0.2, z, h, {
            form: 'normal',
            radius: (t.radius || t.height * 0.16) * Math.pow(h / t.height, 0.8),
            hue: clamp((t.hue ?? 0.5) + (Q() - 0.5) * 0.2, 0.05, 0.95),
          }),
        );
        nf++;
      }
      st.fill = nf;
    }
    //
    {
      const eyes = [0.15, 0.6, 0.95].map((u) => camera(keyAt(shots[6].sh, u))),
        old = [];
      for (const t of near) {
        if (drop.has(t) || t.hero || t.framing || t.seat) continue;
        const p = c7.proj(t.x, t.y, t.z);
        if (!p || p.x < 0.38 || p.x > 1.15 || p.y > -0.05 || p.w > 175) continue;
        const l = E.line(t.x, t.z);
        if (l.lat < 5 || l.s < 36) continue;
        old.push(t);
      }
      const capAt = (x, y, z) => {
        const l = E.line(x, z),
          g = L.trackAt(l.s, 0, 0);
        let cap = sight(x, y, z, 2);
        for (const e of eyes) {
          const q = e.proj(g[0], g[1], g[2]);
          if (q && Math.abs(q.x) < 1.3) cap = Math.min(cap, e.yAt(x, z, q.y - 0.03) - y);
        }
        return cap;
      };
      if (old.length > 5) {
        const tpl = old.find((t) => t.s2) || old[0];
        //
        const G = [
          [0.7, -0.42, 14, 13, 3.2, 0.2],
          [0.9, -0.26, 15, 11, 3.4, 0.8],
          [0.99, -0.5, 12, 9, 2.8, 0.3],
        ];
        let ng = 0;
        for (const t of old) drop.add(t);
        for (const [u, v, lead, m, rad, ls] of G) {
          const d = [0, 1, 2].map((i) => c7.f[i] + c7.r[i] * u * c7.tw + c7.u[i] * v * c7.th);
          let r = 20;
          for (; r < 300; r += 1) if (c7.p[1] + d[1] * r < ht(c7.p[0] + d[0] * r, c7.p[2] + d[2] * r)) break;
          const cx = c7.p[0] + d[0] * r,
            cz = c7.p[2] + d[2] * r,
            mem = [],
            ang = Q() * 3.14,
            ax = Math.cos(ang),
            az = Math.sin(ang);
          for (let i = 0; i < m * 6 && mem.length < m; i++) {
            const k = mem.length,
              a = !k && i ? gauss(Q) * 2 : k ? clamp(gauss(Q), -1.6, 1.6) * rad : 0,
              b = !k && i ? gauss(Q) * 2 : k ? clamp(gauss(Q), -1.6, 1.6) * rad * 0.7 : 0,
              x = cx + ax * a - az * b,
              z = cz + az * a + ax * b,
              y = ht(x, z),
              q = Q();
            const e = Math.hypot(a, b) / rad;
            const h = Math.min(capAt(x, y, z), k ? lead * clamp(1.0 - 0.36 * e, 0.36, 0.88) * (0.75 + 0.35 * q) : lead);
            if (
              h < 4.5 ||
              slope(x, z) > 1.3 ||
              mem.some((o) => Math.hypot(o.x - x, o.z - z) < 1.0 + 0.1 * h) ||
              !(H.low || H.fits)(x, y, z, h, h * 0.13)
            )
              continue;
            const sp = Q() < ls ? 'larch' : Q() < 0.5 ? 'fir' : 'spruce';
            mem.push(
              clone(tpl, x, y - 0.2, z, h, {
                species: sp,
                crowd: 0.8 + 0.1 * Q(),
                edge: 0.1,
                age: 0.4 + 0.2 * Q(),
                lean: 0.02,
                radius: h * 0.16,
                hue: sp === 'larch' ? 0.35 + 0.2 * Q() : Q(),
              }),
            );
            ng++;
          }
        }
        st.low = [old.length, ng];
      }
    }
  }
  //
  const fH = P('rwfarh', REWORK.farH),
    fW = P('rwfarw', REWORK.farW),
    fA = P('rwfara', REWORK.farAdd),
    added = [];
  const views = [...[0, 2, 3, 6].map((i) => shots[i].c), ...planned.map((S) => S.cams[S.cams.length >> 1])];
  const inView = (t) =>
    views.some((c) => {
      const p = c.proj(t.x, t.y, t.z);
      return p && Math.abs(p.x) < 1.3;
    });
  for (const t of trees) {
    if (!t.skip || !live(t) || drop.has(t)) continue;
    const d = H.dist(t.x, t.z),
      u = ss(300, 900, d),
      q = rnd(t, 30),
      q2 = rnd(t, 31),
      r0 = t.radius;
    const h = Math.max(4, t.height * mix(0.95, fH, u) * (0.85 + 0.3 * q)),
      r = h * (r0 / t.height) * mix(0.88, fW, u) * (0.9 + 0.2 * q2);
    t.h0 = t.height;
    t.height = h;
    t.radius = r;
    if (rnd(t, 32) < fA * ss(250, 600, d) * ss(2200, 1500, d) && inView(t)) {
      const a = rnd(t, 33) * 6.283,
        o = r0 * (0.9 + 0.6 * rnd(t, 34)),
        x = t.x + Math.cos(a) * o,
        z = t.z + Math.sin(a) * o,
        y = T.heightAt(x, z),
        g0 = T.heightAt(t.x, t.z);
      if (Math.abs(y - g0) < r0 * 1.2) {
        const k = 0.72 + 0.28 * rnd(t, 35);
        added.push({
          ...t,
          id: nid++,
          x,
          z,
          y: t.y + y - g0 - 0.3,
          height: h * k,
          radius: r * k * 1.05,
          hue: clamp((t.hue ?? 0.5) + (rnd(t, 36) - 0.5) * 0.3, 0, 1),
        });
        st.farAdd++;
      }
    }
  }
  for (const t of grown) added.push(t);
  for (const t of trees) if (!drop.has(t)) keepClear(t, (q) => drop.add(q));
  let w = 0;
  for (const t of trees) {
    if (!drop.has(t)) trees[w++] = t;
  }
  trees.length = w;
  for (const t of added) {
    let ok = 1;
    keepClear(t, () => {
      ok = 0;
    });
    if (ok) trees.push(t);
  }
  st.ms = (performance.now() - t0) | 0;
  return st;
}
