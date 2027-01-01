import { ASP, cl, mix, ss, wrapA, blur, proj, unproj, dist, distIn, bodyIn, SEA } from './world.js';
import { makeCourse } from './school.js';
import { over, cover, crowd, heldAt, clearAt, reads, along1, inFrame, halo } from './plan.js';

export const LATER = {
  dense: {
    n: 560,
    L: 0.34,
    ext: [2.3, 0.9, 1.2],
    sep: 0.55,
    gain: -0.15,
    bright: 0.16,
    edge: 0.05,
    lobes: 5,
    drift: 0.12,
    spread: 0.2,
    give: 0.6,
    range: [10, 15],
    want: 12,
    band: [-0.5, 0.35],
  },
  second: { n: 420, ext: [1.8, 0.85, 1.1], range: [12, 17], want: 14.5, link: 8, low: true },
  each: 2,
  most: 4,
  least: -3,
  forms: [
    [
      ['fusilier', 5],
      ['scissor', 3],
      ['yellowback', 1],
    ],
    [
      ['scissor', 4],
      ['fusilier', 3],
      ['yellowback', 1],
    ],
  ],
  fill: 0.6,
  clouds: 4,
};

const o3 = [0, 0, 0];
const leadOf = (v) => v.m.find((m) => m.b === 0);

const area = (S, v, d) => (d > 40 ? 0.3 : d > 26 && S.far ? 0.5 : 1) * (S.n * (S.L / (Math.max(d, 16) * v.ty)) ** 2);

function worth(W, S, p, t, own, skip, hd) {
  const [A, B] = S.ext,
    rad = 0.55 * (A + B),
    v = W.view(t);
  let c = -1 * W.ring(p[0], p[1], p[2], t, rad * 0.8);
  if (W.rock(p[0], p[1], p[2]) < 1.5 || p[1] < W.bed(p[0], p[2]) + 1) c -= 4;
  for (const M of W.bodies) {
    if (M.b === skip) continue;
    const R = M.span * 0.5 + rad * 0.7 + 0.3,
      d = bodyIn(W, M.b, t, p, R);
    if (d < R) c -= (R - d) * (M.b ? 0.8 : 3);
  }
  const R0 = Math.max(13, S.L * 33),
    dc = distIn(p, v.p, R0);
  if (dc < R0) c -= (R0 - dc) * 1.5 + 10 * Math.max(0, R0 - 2 - dc);
  for (const K of W.claimed) {
    if (K.id === S.id) continue;
    const R = rad * 0.8 + K.r + 0.5,
      d = distIn(p, heldAt(K, t), R);
    if (d < R) c -= R - d;
  }
  proj(v, p[0], p[1], p[2], o3);
  if (inFrame(o3, -0.25) && o3[2] < 70) {
    const sx = o3[0],
      sy = o3[1],
      d = o3[2],
      k = 1 / (d * v.ty),
      rx = 0.8 * A * k,
      ry = 1.05 * B * k,
      hero = v.shot < 2;
    const L = leadOf(v);
    if (L) c -= 24 * over(L, sx, sy, rx * 1.2, ry * 1.4);
    if (W.halo) c -= 10 * W.halo * halo(v, sx, sy, d, rx, ry);
    for (const m of v.m) if (m.b && m.b !== skip) c -= 4 * over(m, sx, sy, rx * 1.2, ry * 1.3);
    const cr = crowd(W, v, t, sx, sy, rad * k, d);
    if (hero) c -= 3 * cr - (inFrame(o3, rx * 0.5) ? 2 : 0);
    else {
      c -= 3 * cr;
      const whole = inFrame(o3, rx * 0.7) && Math.abs(sy) < 1 - ry;
      c +=
        (whole ? 3 : 0.5) *
        (v.shot === own ? 1.5 : 1) *
        (d > 40 ? 0.4 : d > 30 ? 0.7 : 1) *
        (W.need ? W.need[v.shot] : 1);
      c -= 8 * Math.max(0, sy - 0.4) + 6 * Math.max(0, -0.3 - sy);
      if (hd !== undefined) {
        const az = Math.atan2(p[0] - v.p[0], p[2] - v.p[2]);
        c += 0.6 * Math.abs(Math.sin(hd - az));
      }
    }
  }
  return c;
}

function wayOn(W, p, h, turn, climb, len, B, C, rate = 0.13) {
  const out = [],
    pu = [0, 0];
  let x = p[0],
    y = p[1],
    z = p[2],
    hd = h;
  const goal = h + turn;
  for (let u = 1; u <= len; u++) {
    hd += cl(wrapA(goal - hd), -rate, rate) * ss(0, 3, u);
    const ax = x + Math.sin(hd) * 5,
      az = z + Math.cos(hd) * 5;
    const ahead = (a) =>
      Math.min(
        W.rock(x + Math.sin(a) * 5, y, z + Math.cos(a) * 5),
        3 - W.intrude(x + Math.sin(a) * 5, y, z + Math.cos(a) * 5, B, C),
      );
    if (W.rock(ax, y, az) < 3 || W.intrude(ax, y, az, B, C) > -1)
      hd += (ahead(hd + 0.6) >= ahead(hd - 0.6) ? 1 : -1) * 0.14;
    x += Math.sin(hd);
    z += Math.cos(hd);
    if (W.intrude(x, y, z, B, C, 3.5, pu) > 0) {
      x += pu[0];
      z += pu[1];
    }
    const crest = W.bedNear(x + Math.sin(hd) * 3, z + Math.cos(hd) * 3) + B + 1.2;
    const want = Math.min(SEA - 4.5, Math.max(p[1] + climb * ss(0, 14, u), W.floor(x, z) + B + 1, crest));
    y += cl(want - y, -0.15, crest > y ? 0.3 : rate > 0.13 ? 0.22 : 0.15);
    out.push([x, y, z, hd]);
  }
  return out;
}

const runOn = (dt, v0, v1, e = 4) => (dt <= 0 ? v0 * dt : v1 * dt + (v0 - v1) * e * (1 - Math.exp(-dt / e)));

function carryOn(W, S, t0) {
  const [A, B, C] = S.ext,
    s0 = S.sAt(t0),
    C0 = S.course,
    p0 = C0.at(s0),
    h0 = C0.yaw(s0);
  const len = Math.ceil((W.T - t0) * 1.3) + 10;
  const merit = (at, hd) => {
    let c = 0;
    for (let t = t0 + 0.5; t < W.T; t += 1) c += worth(W, S, at(t), t, -1, -1, hd(t));
    return c;
  };
  const mine = W.claimed.filter((K) => K.id === S.id);
  W.claimed = W.claimed.filter((K) => K.id !== S.id);
  const base = merit(
    (t) => C0.at(S.sAt(t)),
    (t) => C0.yaw(S.sAt(t)),
  );
  let best = { c: base + 1.5 };
  for (const turn of [-1.5, -1.0, -0.6, -0.25, 0, 0.25, 0.6, 1.0, 1.5])
    for (const climb of [-2.5, 0, 2.5]) {
      const pts = [p0.concat(h0), ...wayOn(W, p0, h0, turn, climb, len, B, C)];
      for (const v1 of [0.4, 0.6, 0.8, 1.1]) {
        const at = (t) => along1(pts, 0, runOn(t - t0, S.speed, v1)),
          hd = (t) => pts[cl(Math.round(runOn(t - t0, S.speed, v1)), 0, pts.length - 1)][3];
        const c = merit(at, hd) - 1.0 * Math.abs(turn) - 0.3 * Math.abs(climb) - 1.5 * Math.abs(v1 - S.speed);
        if (c > best.c) best = { c, pts, v1, turn, climb };
      }
    }
  W.claimed.push(...mine);
  if (!best.pts) return S;
  const pts = [];
  for (let s = 0; s < s0 - 0.5; s += 1) pts.push(C0.at(s));
  for (const q of best.pts) pts.push([q[0], q[1], q[2]]);
  const course = makeCourse(pts, 1),
    sa = course.nearest(p0),
    old = S.sAt;
  const sAt = (t) => (t <= t0 ? sa + old(t) - s0 : sa + runOn(t - t0, S.speed, best.v1));
  for (const K of mine) K.at = (t) => course.at(sAt(t));
  return { ...S, course, sAt, info: { ...S.info, on: [best.turn, best.climb, best.v1, +(best.c - base).toFixed(1)] } };
}

function carryRiver(W, S, t0) {
  const [A, B, C] = S.ext,
    C0 = S.course;
  const merit = (at) => {
    let c = 0;
    for (let t = Math.max(0.5, t0 - 11); t < W.T; t += 1)
      for (let u = -A; u <= A; u += A / 3) {
        const p = at(t, u),
          v = W.view(t),
          dc = distIn(p, v.p, 14);
        c -= 1.5 * W.ring(p[0], p[1], p[2], t, 1.5);
        if (dc < 14) c -= (14 - dc) * 1.0;
        if (p[1] < W.bed(p[0], p[2]) + 1) c -= 3;
        for (const K of W.claimed)
          if (K.late) {
            const d = distIn(p, heldAt(K, t), 4);
            if (d < 4) c -= 4 - d;
          }
        for (const M of W.bodies) {
          const d = bodyIn(W, M.b, t, p, 3.5);
          if (d < 3.5) c -= (3.5 - d) * (M.b ? 0.5 : 2);
        }
        proj(v, p[0], p[1], p[2], o3);
        if (inFrame(o3, 0)) {
          const r = 1.2 / (o3[2] * v.ty),
            L = leadOf(v);
          if (L) c -= 8 * over(L, o3[0], o3[1], r * 2.4, r * 2.4);
          if (W.halo) c -= 6 * W.halo * halo(v, o3[0], o3[1], o3[2], r, r);
          c -= 3 * cover(v, o3[0], o3[1], o3[2], r * 1.8, r * 1.8, 0);
          c += (o3[2] < 32 ? 1.5 : o3[2] < 42 ? 0.6 : 0.1) - 4 * Math.max(0, Math.abs(o3[1]) - 0.55);
        }
      }
    return c;
  };
  let best = { c: merit((t, u) => C0.at(S.sAt(t) + u)) + 2, t0 };
  for (const e of [0, 4])
    for (const v1 of [0.45, 0.6, 0.8]) {
      const te = t0 - e,
        se = S.sAt(te),
        c = merit((t, u) => C0.at(se + runOn(t - te, S.speed, v1) + u)) - e;
      if (c > best.c) best = { c, v1, t0: te };
    }
  for (const e of [0, 11]) {
    const te = Math.max(0, t0 - e),
      se = S.sAt(te),
      sH = se + A + 1,
      pH = C0.at(sH),
      hH = C0.yaw(sH),
      len = Math.ceil((W.T - te) * 1.3) + 12;
    for (const turn of [-2.4, -1.6, -1.0, -0.5, 0.5, 1.0, 1.6, 2.4])
      for (const climb of [-2, 0, 3]) {
        const pts = [pH, ...wayOn(W, pH, hH, turn, climb, len, B, C, 0.15)];
        const atS = (s) => (s <= sH ? C0.at(s) : along1(pts, 0, s - sH));
        for (const v1 of [0.5, 0.9]) {
          const c = merit((t, u) => atS(se + runOn(t - te, S.speed, v1) + u)) - 3 - 0.5 * e;
          if (c > best.c) best = { c, v1, pts, turn, t0: te, sH };
        }
      }
  }
  if (!best.v1) return S;
  t0 = best.t0;
  const s1 = S.sAt(t0);
  let course = C0,
    sa = s1;
  if (best.pts) {
    const sH = best.sH,
      pts = [];
    for (let s = 0; s < sH - 0.5; s += 1) pts.push(C0.at(s));
    for (const q of best.pts) pts.push([q[0], q[1], q[2]]);
    course = makeCourse(pts, 1.5);
    sa = course.nearest(C0.at(s1));
  }
  const old = S.sAt,
    sAt = (t) => (t <= t0 ? sa + old(t) - s1 : sa + runOn(t - t0, S.speed, best.v1));
  const mine = W.claimed.filter((K) => K.id === S.id);
  mine.forEach((K, i) => {
    const u = [-A * 0.7, -A * 0.25, A * 0.25, A * 0.7][i] || 0;
    K.at = (t) => course.at(sAt(t) + u);
  });
  return { ...S, course, sAt, info: { ...S.info, on: [best.turn || 0, best.v1, best.t0] } };
}

export function coverOf(W, list) {
  return W.shots.map((s) => {
    let c = 0,
      n = 0;
    for (let t = s.t0 + 0.5; t < s.t1; t += 1) {
      const v = W.view(t);
      n++;
      for (const S of list) {
        const A = S.ext[0],
          parts = S.stream ? 5 : 1;
        for (let j = 0; j < parts; j++) {
          const p = S.course.at(S.sAt(t) + (parts > 1 ? (j / (parts - 1) - 0.5) * 1.6 * A : 0));
          proj(v, p[0], p[1], p[2], o3);
          if (inFrame(o3, 0) && o3[2] < 70) c += area(S, v, o3[2]) / parts;
        }
      }
    }
    return c / Math.max(1, n);
  });
}

function spotWorth(W, S, v, t, sx, sy, d) {
  const [A, B] = S.ext,
    k = 1 / (d * v.ty),
    rx = 0.8 * A * k,
    ry = 0.95 * B * k,
    rad = 0.55 * (A + B);
  let c = 0;
  for (const m of v.m) {
    if (m.b) {
      c -= (m.z > 20 ? 1 : 3) * (S.spare || 1) * over(m, sx, sy, rx * (S.spare ? 1.2 : 1), ry * (S.spare ? 1.3 : 1));
      continue;
    }
    c -= 14 * over({ x: m.x, y: m.y, rx: 0.8 * m.rx, ry: 0.75 * m.ry }, sx, sy, rx, ry);
    if (S.turns) c -= 3 * (1 - ss(0.3, 0.9, Math.abs(sx - m.x)));
    const gx = Math.max(0, Math.abs(sx - m.x) - m.rx - rx),
      gy = Math.max(0, Math.abs(sy - m.y) - m.ry - ry);
    c -= (W.halo ? 3 : 4) * Math.max(0, Math.hypot(gx, gy) - (W.halo ? 0.45 : 0.2));
    if (sy > m.y + 0.3 * m.ry) c -= (S.low ? 12 : 5) * (1 - ss(m.rx + 0.3 * rx, m.rx + 1.2 * rx, Math.abs(sx - m.x)));
  }
  if (W.halo) c -= 16 * W.halo * halo(v, sx, sy, d, rx, ry);
  c -= (W.halo ? 8 : 5) * crowd(W, v, t, sx, sy, rad * k * (W.halo ? 1.3 : 1), d);
  c -=
    12 * Math.max(0, sy - S.band[1], S.band[0] - sy) +
    10 * Math.max(0, Math.abs(sx) + 0.8 * rx - ASP + 0.2) +
    8 * Math.max(0, Math.abs(sx) - 0.95);
  c -= (S.lens ? 2 : 0.8) * Math.max(0, S.range[0] - d, d - S.range[1]) + (S.lens ? 0.6 : 0.25) * Math.abs(d - S.want);
  return c;
}

function wayWorth(W, S, p, t, own) {
  const [A, B] = S.ext,
    rad = 0.55 * (A + B),
    v = W.view(t);
  let c = 0;
  const lens = S.lens || 11.5,
    hard = Math.min(9.5, lens - 1),
    dc = distIn(p, v.p, Math.max(hard, lens));
  if (dc < hard) c -= (hard - dc) * 3;
  if (S.turns && p[1] < W.top(p[0], p[2]) + B + 0.8) c -= 3;
  if (S.turns && dc < lens) c -= (lens - dc) * (own ? 10 : 4);
  if (W.rock(p[0], p[1], p[2]) < 1.5 || p[1] < W.bed(p[0], p[2]) + 1) c -= 4;
  for (const M of W.bodies) {
    const R = M.span * 0.5 + rad * 0.6,
      d = bodyIn(W, M.b, t, p, R);
    if (d < R) c -= (R - d) * (M.b ? 1 : 3);
  }
  for (const K of W.claimed) {
    const R = rad * 0.7 + K.r * 0.8,
      d = distIn(p, heldAt(K, t), R);
    if (d < R) c -= (R - d) * 0.8;
  }
  proj(v, p[0], p[1], p[2], o3);
  if (o3[2] < 1) return own ? c - 6 : c;
  const sx = o3[0],
    sy = o3[1],
    d = o3[2],
    k = 1 / (d * v.ty),
    rx = 0.8 * A * k,
    ry = 0.95 * B * k;
  if (own) {
    const L = leadOf(v),
      hit = L ? over({ x: L.x, y: L.y, rx: 0.7 * L.rx, ry: 0.7 * L.ry }, sx, sy, 0.7 * rx, 0.7 * ry) : 0;
    const roof = S.turns ? 60 * Math.max(0, sy - 0.25) + 10 * Math.max(0, Math.abs(sx) - 1.3) : 0;
    return (
      c +
      Math.max(S.low || S.turns ? -20 : -10, spotWorth(W, S, v, t, sx, sy, d)) -
      (S.turns ? 24 : 12) * hit -
      roof -
      (W.halo ? 10 * W.halo * halo(v, sx, sy, d, rx, ry) : 0)
    );
  }
  if (Math.abs(sx) < ASP + 0.5 * rx && Math.abs(sy) < 1 + 0.5 * ry) {
    const L = leadOf(v);
    if (L) c -= (S.turns ? 20 : 10) * over(L, sx, sy, rx, ry);
    if (S.turns)
      return (
        c +
        (W.room ? W.room[v.shot] : 0) -
        (S.lens ? 0 : 0.3 * Math.max(0, 20 - d)) -
        (W.halo ? 12 * W.halo * halo(v, sx, sy, d, rx, ry) : 0) -
        (W.halo ? 4 : 2) * crowd(W, v, t, sx, sy, rad * k, d) -
        20 * Math.max(0, sy - 0.5) -
        4 * cover(v, sx, sy, d, rx, ry, 0)
      );
    c -= (v.shot < 2 ? 2.5 : 2) + 0.5 * Math.max(0, 24 - d) + 2 * crowd(W, v, t, sx, sy, rad * k, d);
  }
  return c;
}

function spotsFor(W, S, shot) {
  const [A, B, C] = S.ext,
    len = shot.t1 - shot.t0,
    out = [];
  for (const u of S.turns ? [0.4, 0.55, 0.7] : [0.3, 0.5, 0.7]) {
    const tm = Math.round((shot.t0 + u * len) * 4) / 4 + 0.01,
      v = W.view(tm),
      list = [];
    for (let i = 0; i < 4; i++) {
      const d = mix(S.range[0] + 1, S.range[1] - 0.5, i / 3),
        rx = (0.8 * A) / (d * v.ty);
      for (let sx = -ASP + rx; sx <= ASP - rx; sx += 0.12)
        for (let sy = S.band[0] - 0.05; sy <= S.band[1] + 0.05; sy += 0.1) {
          const p = unproj(v, sx, sy, d);
          if (!clearAt(W, p, B, C, S.turns ? -0.5 : 0.3)) continue;
          list.push({ p, sx, sy, d, t: tm, v, shot, sc: spotWorth(W, S, v, tm, sx, sy, d) });
        }
    }
    list.sort((a, b) => b.sc - a.sc);
    const top = [];
    for (const c of list) {
      if (top.length >= 14) break;
      if (top.every((q) => Math.hypot(q.sx - c.sx, q.sy - c.sy) > 0.3 || Math.abs(q.d - c.d) > 2.5)) top.push(c);
    }
    for (const c of top) {
      c.sc += (S.turns ? 2.6 : 1.8) * reads(W, v, c.p, A, B) - 5;
      let hold = -1e9;
      for (const sg of [1, -1]) {
        let w = 0,
          n = 0;
        for (let t = shot.t0 + 0.5; t < shot.t1; t += 1) {
          const e = 0.7 * (t - tm);
          w += wayWorth(
            W,
            S,
            [c.p[0] + (sg * 0.8 * v.r[0] + 0.6 * v.f[0]) * e, c.p[1], c.p[2] + (sg * 0.8 * v.r[2] + 0.6 * v.f[2]) * e],
            t,
            true,
          );
          n++;
        }
        hold = Math.max(hold, w / n);
      }
      c.sc += 1.5 * hold;
    }
    top.sort((a, b) => b.sc - a.sc);
    out.push(...top.slice(0, 8));
  }
  return out;
}

function stageDense(W, S, shots) {
  const [A, B, C] = S.ext,
    rad = 0.55 * (A + B);
  const stages = [];
  for (const s of shots) {
    const L = spotsFor(W, S, s);
    if (L.length) stages.push(L);
    else if (stages.length) break;
  }
  if (!stages.length) return null;
  const head = (a, b) => Math.atan2(b.p[0] - a.p[0], b.p[2] - a.p[2]);
  const side = (c, h) => Math.abs(Math.sin(h) * c.v.r[0] + Math.cos(h) * c.v.r[2]);
  const legWorth = (a, b) => {
    const T = b.t - a.t,
      L = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]),
      sp = L / T;
    if (sp > 1.6 || sp < 0.35) return -1e9;
    const h = head(a, b);
    let c =
      -10 * Math.max(0, sp - 1.1) -
      6 * Math.max(0, 0.55 - sp) -
      40 * Math.max(0, Math.abs(b.p[1] - a.p[1]) / T - 0.2) +
      4 * (side(a, h) + side(b, h));
    for (let t = a.t + 0.75; t < b.t - 0.5; t += 0.75) {
      const u = (t - a.t) / T;
      c +=
        0.45 *
        wayWorth(
          W,
          S,
          [0, 1, 2].map((k) => mix(a.p[k], b.p[k], u)),
          t,
          true,
        );
    }
    return c;
  };
  for (const c of stages[0]) c.tot = c.sc;
  let last = 0,
    sum = Math.max(...stages[0].map((c) => c.sc));
  for (let j = 1; j < stages.length; j++) {
    let ok = false;
    for (const c of stages[j]) {
      c.tot = -1e9;
      for (const a of stages[j - 1]) {
        if (a.tot < -1e8) continue;
        let k = a.tot + c.sc + legWorth(a, c);
        if (a.from) k -= 8 * Math.max(0, Math.abs(wrapA(head(a, c) - head(a.from, a))) - 1.3);
        if (k > c.tot) {
          c.tot = k;
          c.from = a;
        }
      }
      if (c.tot > -1e8) ok = true;
    }
    if (!ok) break;
    sum += Math.max(...stages[j].map((c) => c.sc));
    if (sum - Math.max(...stages[j].map((c) => c.tot)) > (S.link ?? 20) * j) break;
    last = j;
  }
  const chain = [];
  for (let c = stages[last].reduce((a, b) => (b.tot < a.tot ? a : b)); c; c = c.from) chain.unshift(c);
  const c0 = chain[0],
    c1 = chain[chain.length - 1],
    tA = c0.shot.t0,
    tB = c1.shot.t1;
  const sp0 = chain.length > 1 ? cl(dist(c0.p, chain[1].p) / (chain[1].t - c0.t), 0.6, 1.1) : S.turns ? 0.65 : 0.75;
  const sp1 =
    chain.length > 1
      ? cl(dist(c1.p, chain[chain.length - 2].p) / (c1.t - chain[chain.length - 2].t), 0.6, 1.1)
      : S.turns
        ? 0.65
        : 0.75;
  const away = S.turns && chain.length === 1 ? 0.7 : 0.9;
  const run = (u, hold, sp) => (u <= hold ? u * sp : hold * sp + runOn(u - hold, sp, away, 3));
  const holdA = c0.t - tA,
    holdB = tB - c1.t;
  const end = (c, h0, sg, hold, sp, span) => {
    const n = Math.ceil(run(span, hold, sp)) + 5;
    let best = null;
    const hs =
      h0 === null
        ? Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2)
        : [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].map((d) => h0 + d);
    for (const h of hs)
      for (const turn of S.turns || [-0.08, 0, 0.08]) {
        const pts = [c.p, ...leg(W, c.p, h0 === null ? h : h0, h0 === null ? 0 : wrapA(h - h0), turn, n, B, C)];
        let along_ = 0;
        if (S.turns) {
          const a = W.view(c.shot.t0 + 0.3).p,
            b = W.view(c.shot.t1 - 0.3).p,
            L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
            sp_ = L / Math.max(1, c.shot.t1 - c.shot.t0);
          along_ = 8 * Math.min(1.2, sp_) * sg * ((Math.sin(h) * (b[0] - a[0]) + Math.cos(h) * (b[2] - a[2])) / L);
        }
        let w =
          along_ +
          (S.turns ? 4 : 2) * side(c, h) -
          (h0 === null ? 0 : Math.abs(wrapA(h - h0))) +
          (S.turns && turn ? 1.5 : 0);
        for (let u = 0.75; u < span; u += 0.75) {
          const t = c.t + sg * u;
          if (t < 0 || t >= W.T) break;
          w += 0.5 * wayWorth(W, S, along1(pts, 0, run(u, hold, sp)), t, u < hold);
        }
        if (!best || w > best.w) best = { w, pts, h };
      }
    return best;
  };
  const pre = end(c0, chain.length > 1 ? head(chain[1], c0) : null, -1, holdA, sp0, c0.t + 2);
  const post = end(
    c1,
    chain.length > 1 ? head(chain[chain.length - 2], c1) : pre.h + Math.PI,
    1,
    holdB,
    sp1,
    W.T - c1.t + 2,
  );
  const pts = [...pre.pts.slice().reverse()];
  for (let j = 1; j < chain.length; j++) {
    const a = chain[j - 1].p,
      b = chain[j].p,
      m = Math.max(1, Math.round(dist(a, b)));
    for (let i = 1; i <= m; i++) pts.push([0, 1, 2].map((k) => mix(a[k], b[k], i / m)));
  }
  pts.push(...post.pts.slice(1));
  const course = makeCourse(pts, 3);
  const keys = chain.map((c) => [c.t, course.nearest(c.p)]);
  for (let j = 1; j < keys.length; j++) keys[j][1] = Math.max(keys[j][1], keys[j - 1][1] + 1);
  const [ka, sa] = keys[0],
    [kb, sb] = keys[keys.length - 1];
  const raw = (t) => {
    if (t <= ka) return sa - run(ka - t, holdA, sp0);
    if (t >= kb) return sb + run(t - kb, holdB, sp1);
    let j = 0;
    while (j < keys.length - 2 && keys[j + 1][0] < t) j++;
    return mix(keys[j][1], keys[j + 1][1], (t - keys[j][0]) / (keys[j + 1][0] - keys[j][0]));
  };
  const tab = blur(
    Float64Array.from({ length: Math.ceil(W.T * 8) + 33 }, (_, i) => raw(i / 8 - 2)),
    8,
    2,
  );
  const sAt = (t) => {
    const f = cl((t + 2) * 8, 0, tab.length - 1.001),
      i = f | 0;
    return mix(tab[i], tab[i + 1], f - i);
  };
  W.claimed.push({ id: S.id, r: rad * 1.15, at: (t) => course.at(sAt(t)) });
  const moves = chain.map((c) => ({
    t: c.t - 0.8,
    x: 0,
    y: -0.35,
    z: 0,
    rise: 1.1,
    hold: 0.8,
    fall: 2.6,
    pick: (k, rr) => k.b < -0.2 * B && rr() < 0.5,
  }));
  const served = chain.map((c) => c.shot.i);
  return {
    ...S,
    speed: sp0,
    course,
    sAt,
    moves,
    served,
    info: {
      t: +c0.t.toFixed(2),
      served,
      at: chain.map((c) => [c.sx, c.sy, c.d].map((x) => +x.toFixed(2))),
      merit: +c1.tot.toFixed(1),
    },
  };
}

function leg(W, p, h0, dh, turn, n, B, C) {
  const out = [],
    pu = [0, 0];
  let x = p[0],
    y = p[1],
    z = p[2],
    hd = h0,
    left = dh;
  for (let u = 1; u <= n; u++) {
    const st = cl(left, -0.15, 0.15);
    hd += st + turn * (1 - ss(12, 22, u));
    left -= st;
    const ahead = (a) =>
      Math.min(
        W.rock(x + Math.sin(a) * 5, y, z + Math.cos(a) * 5),
        3 - W.intrude(x + Math.sin(a) * 5, y, z + Math.cos(a) * 5, B, C),
      );
    if (ahead(hd) < 3) hd += (ahead(hd + 0.6) >= ahead(hd - 0.6) ? 1 : -1) * 0.14;
    x += Math.sin(hd);
    z += Math.cos(hd);
    if (W.intrude(x, y, z, B, C, 3.5, pu) > 0) {
      x += pu[0];
      z += pu[1];
    }
    y += cl(Math.min(SEA - 4.5, Math.max(p[1], W.floor(x, z) + B + 1, W.bedNear(x, z) + B + 1)) - y, -0.12, 0.2);
    out.push([x, y, z]);
  }
  return out;
}

export function bringNear(W, list, dense, opt = {}) {
  const O = {
    most: 4,
    want: 1100,
    range: [10, 14],
    aim: 12,
    lens: 9.5,
    L: 0.32,
    keep: 0.5,
    least: -40,
    link: 30,
    ...opt,
  };
  const nearOf = (S) =>
    W.shots.map((s) => {
      let c = 0,
        n = 0;
      for (let t = s.t0 + 0.5; t < s.t1; t += 1) {
        n++;
        const v = W.view(t),
          parts = S.stream ? 5 : 1;
        for (let j = 0; j < parts; j++) {
          const p = S.course.at(S.sAt(t) + (parts > 1 ? (j / (parts - 1) - 0.5) * 1.6 * S.ext[0] : 0));
          proj(v, p[0], p[1], p[2], o3);
          if (inFrame(o3, 0) && o3[2] > 7 && o3[2] < 16) c += S.n / parts;
        }
      }
      return c / Math.max(1, n);
    });
  const out = list.slice(),
    near = out.map(nearOf),
    given = W.shots.map(() => 0),
    tried = new Set();
  const total = () => W.shots.map((_, i) => near.reduce((a, r) => a + r[i], 0));
  W.claimed = W.claimed.map((K) => ({ ...K }));
  let moved = 0;
  for (let round = 0; round < O.most + 3 && moved < O.most; round++) {
    const H = total();
    const todo = W.shots.filter((s) => H[s.i] < O.want && given[s.i] < 2).sort((a, b) => H[a.i] - H[b.i]);
    if (!todo.length) break;
    const s = todo[0];
    const pool = out
      .map((_, i) => i)
      .filter((i) => !out[i].stream && !out[i].moved && !tried.has(i) && Math.max(...near[i]) < O.keep * out[i].n)
      .sort((a, b) => out[b].n - out[a].n);
    if (!pool.length) break;
    const i = pool[0],
      S = out[i];
    const mine = W.claimed.filter((K) => K.id === S.id);
    W.claimed = W.claimed.filter((K) => K.id !== S.id);
    W.room = H.map((h, k) => cl(3 * (1 - (h - near[i][k]) / O.want), -1, 3));
    const L = Math.min(S.L, O.L),
      k = Math.max(0.9, Math.min(1.05, Math.cbrt(S.n / dense.n) * 1.15));
    const D = {
      ...dense,
      id: S.id,
      seed: S.seed,
      forms: S.forms,
      n: S.n,
      L,
      ext: dense.ext.map((e) => e * k),
      sep: 1.15 * dense.sep * (dense.L / L),
      range: O.range,
      want: O.aim,
      lens: O.lens,
      link: O.link,
      moved: true,
    };
    const next = W.shots[s.i + 1],
      prev = W.shots[s.i - 1];
    const chain = next && H[next.i] < O.want ? [s, next] : prev && H[prev.i] < O.want ? [prev, s] : [s];
    let J = stageDense(W, D, chain);
    if (J && J.info.merit / J.served.length < O.least) {
      W.claimed.pop();
      J = null;
    }
    if (!J) {
      W.claimed.push(...mine);
      tried.add(i);
      continue;
    }
    out[i] = J;
    near[i] = nearOf(J);
    moved++;
    for (const q of J.served) given[q]++;
  }
  W.room = null;
  return out;
}

export function carry(W, list, opt = {}) {
  if (opt === false || (W.shots.length < 3 && !opt.every)) return { list, info: null };
  const O = { ...LATER, ...opt },
    t0 = W.shots[Math.min(1, W.shots.length - 1)].t1;
  W.held = W.claimed;
  W.claimed = W.claimed.map((K) => ({ ...K }));
  const before = coverOf(W, list),
    goal = O.fill * 0.5 * (before[0] + (before[1] ?? before[0]));
  const need = (cv) => {
    W.need = cv.map((c) => cl(1.8 - c / Math.max(goal, 1e-6), 0.6, 1.6));
  };
  need(before);
  const on = W.shots.length > 2;
  let out = list.map((S) => (S.stream && on ? carryRiver(W, S, t0) : S));
  const order = out
    .map((S, i) => i)
    .filter((i) => on && !out[i].stream)
    .sort((a, b) => (out[b].later || 0) - (out[a].later || 0));
  const hits = (S, a, b) => {
    let hit = 0;
    for (let t = a; t < b; t += 0.5) {
      const v = W.view(t),
        L = leadOf(v),
        p = S.course.at(S.sAt(t));
      if (!L) continue;
      proj(v, p[0], p[1], p[2], o3);
      if (o3[2] > 1) {
        const k = 1 / (o3[2] * v.ty);
        hit += over(L, o3[0], o3[1], 0.6 * S.ext[0] * k, 0.8 * S.ext[1] * k);
      }
    }
    return hit;
  };
  for (const i of order) {
    need(coverOf(W, out));
    const S = out[i];
    const ta = S.info.t + 0.8;
    out[i] = carryOn(W, S, hits(S, ta, t0) > 1.5 ? Math.min(ta, t0) : t0);
  }
  W.need = null;
  if (O.dense && O.every) {
    let n = 0,
      fish = 0;
    const given = W.shots.map(() => 0);
    for (let round = 0; round < O.each; round++) {
      const cv = coverOf(W, out),
        D = round ? { ...O.dense, ...O.second } : O.dense;
      const todo = W.shots.filter((s) => cv[s.i] < O.every).sort((a, b) => cv[a.i] - cv[b.i]);
      for (const s of todo) {
        if (n >= O.most || fish + D.n > (O.budget || 1e9)) break;
        const now = coverOf(W, out);
        if (now[s.i] >= O.every) continue;
        W.room = now.map((c) => cl(2 * (O.every - c), -4, 1.5));
        const J = stageDense(
          W,
          { ...D, id: 'wall-' + 'ghijklmn'[n % 8], seed: 71 + 12 * n, forms: O.forms[n % O.forms.length] },
          [s],
        );
        if (!J) continue;
        if (given[s.i] && J.info.merit < O.least && (W.halo || coverOf(W, out)[s.i] > 0.8 * O.every)) {
          W.claimed.pop();
          continue;
        }
        n++;
        fish += D.n;
        given[s.i]++;
        out = [...out, J];
      }
    }
    W.room = null;
  } else if (O.dense) {
    const want = W.shots.map((s) => (s.i < 2 || W.claimed.some((K) => K.meet >= s.t0 && K.meet < s.t1) ? 0 : O.each));
    let n = 0;
    for (let round = 0; round < O.each; round++) {
      let todo = W.shots.filter((s) => want[s.i] > 0);
      const D = round ? { ...O.dense, ...O.second } : O.dense;
      while (todo.length && n < O.most) {
        let e = 1;
        while (e < todo.length && todo[e].i === todo[e - 1].i + 1) e++;
        const J = stageDense(
          W,
          { ...D, id: 'wall-' + 'ghijklmn'[n % 8], seed: 71 + 12 * n, forms: O.forms[n % O.forms.length] },
          todo.slice(0, e),
        );
        n++;
        if (!J) {
          n--;
          todo = todo.slice(e);
          continue;
        }
        if (round && J.info.merit / J.served.length < O.least) {
          W.claimed.pop();
          n--;
          todo = todo.filter((s) => s.i > J.served[J.served.length - 1]);
          continue;
        }
        for (const i of J.served) want[i]--;
        out = [...out, J];
        todo = todo.filter((s) => s.i > J.served[J.served.length - 1]);
      }
    }
  }
  const r2 = (a) => a.map((c) => +c.toFixed(2));
  return { list: out, info: { cover: r2(before), carried: r2(coverOf(W, out)) } };
}
