import {
  TAU,
  ASP,
  cl,
  mix,
  ss,
  wrapA,
  rng,
  gauss,
  blur,
  maxF,
  proj,
  unproj,
  overManta,
  dist,
  distIn,
  bodyIn,
  GREAT,
  SEA,
} from './world.js';
import { makeCourse, buildSchool, BHZ, CH } from './school.js';
import { FORM } from '../fish/xtr-forms.js';
import { carry, LATER } from './later.js';
import { keepOff } from './room.js';

const FUS = [
  ['fusilier', 5],
  ['scissor', 3],
  ['yellowback', 1],
];

export const PLAN = {
  schools: [
    {
      id: 'wall-a',
      shot: 0,
      n: 340,
      L: 0.37,
      ext: [2.6, 1.1, 1.5],
      forms: FUS,
      speed: 0.75,
      range: [14, 24],
      want: 17,
      seed: 11,
      meet: 6,
      band: [-0.15, 0.45],
    },
    {
      id: 'wall-b',
      shot: 1,
      n: 330,
      L: 0.37,
      ext: [2.6, 1.1, 1.5],
      forms: [
        ['scissor', 4],
        ['fusilier', 3],
        ['yellowback', 1.5],
      ],
      speed: 0.75,
      range: [14, 24],
      want: 17,
      seed: 23,
      meet: 6,
      band: [-0.3, 0.45],
    },
    {
      id: 'wall-c',
      shot: 0,
      n: 270,
      L: 0.44,
      ext: [3.3, 1.3, 1.8],
      forms: [
        ['fusilier', 3],
        ['scissor', 3],
      ],
      speed: 0.75,
      range: [24, 33],
      want: 28,
      seed: 37,
      meet: 3,
      later: 1,
      band: [-0.5, 0.3],
    },
    {
      id: 'wall-d',
      shot: 1,
      n: 270,
      L: 0.44,
      ext: [3.3, 1.3, 1.8],
      forms: [
        ['scissor', 3],
        ['fusilier', 3],
      ],
      speed: 0.75,
      range: [24, 34],
      want: 28,
      seed: 41,
      meet: 3,
      later: 1,
      band: [-0.6, 0.2],
    },
    {
      id: 'wall-e',
      shot: 0,
      n: 240,
      L: 0.52,
      ext: [4.0, 1.5, 2.1],
      forms: [
        ['fusilier', 3],
        ['scissor', 2],
      ],
      speed: 0.75,
      range: [34, 46],
      want: 39,
      seed: 53,
      later: 1,
      band: [-0.6, 0.2],
    },
  ],
  river: {
    id: 'wall-river',
    n: 900,
    L: 0.34,
    sep: 0.8,
    ext: [11, 1.0, 1.35],
    forms: [
      ['fusilier', 4],
      ['scissor', 4],
      ['yellowback', 1],
    ],
    speed: 1.0,
    seed: 5,
  },
  clouds: 10,
  cloudN: [45, 80],
};

const o3 = [0, 0, 0],
  o4 = [0, 0, 0];
const inFrame = (q, m = 0) => q[2] > 1 && Math.abs(q[0]) < ASP - m && Math.abs(q[1]) < 1 - m;
const clearAt = (W, p, B, C, slack = 0) =>
  p[1] < SEA - 4.5 &&
  p[1] - B - 0.6 + slack > Math.max(W.top(p[0], p[2]), W.bedNear(p[0], p[2])) &&
  W.rock(p[0], p[1] - B * 0.8, p[2]) > 0.5 &&
  W.intrude(p[0], p[1], p[2], B, C) < 0.3 + slack;

function over(m, sx, sy, rx, ry) {
  const dx = Math.max(0, Math.abs(sx - m.x) - m.rx) / rx,
    dy = Math.max(0, Math.abs(sy - m.y) - m.ry) / ry;
  return dx * dx + dy * dy > 1.33 ? 0 : cl(1.15 - Math.hypot(dx, dy), 0, 1);
}

export function halo(v, sx, sy, d, rx, ry) {
  for (const m of v.m) {
    if (m.b) continue;
    if (d > m.z + 32) return 0;
    const hx = m.rx * 0.85 + 0.12 + rx * 0.8,
      hy = Math.min(m.ry, 0.5) * 0.8 + (sy < m.y ? 0.3 : 0.12) + ry * 0.8;
    const dx = (sx - m.x) / hx,
      dy = (sy - m.y) / hy;
    return dx * dx + dy * dy > 1.33 ? 0 : cl((1.15 - Math.hypot(dx, dy)) * 2, 0, 1) * (d > m.z + 20 ? 0.6 : 1);
  }
  return 0;
}

function cover(v, sx, sy, d, rx, ry, skip = -1) {
  let c = 0;
  for (const m of v.m) {
    if (m.b === skip) continue;
    const k = over(m, sx, sy, rx, ry);
    if (k <= 0) continue;
    c += k * (m.b ? 0.8 : 1.3) * (d > m.z * 2.5 ? 0.7 : 1);
  }
  return c;
}

const HELD = new WeakMap();
function heldAt(K, t) {
  let M = HELD.get(K.at);
  if (!M) HELD.set(K.at, (M = new Map()));
  let q = M.get(t);
  if (!q) M.set(t, (q = K.at(t)));
  return q;
}

const SEEN = new WeakMap();
function heldSeen(list, v, t) {
  let S = SEEN.get(list),
    ok = S && S.at.length === list.length;
  if (ok)
    for (let i = 0; i < list.length; i++)
      if (S.at[i] !== list[i].at) {
        ok = false;
        break;
      }
  if (!ok) SEEN.set(list, (S = { at: list.map((K) => K.at), by: new Map() }));
  const E = S.by.get(t);
  if (E && E.v === v) return E.out;
  const out = [];
  for (const K of list) {
    const q = heldAt(K, t);
    proj(v, q[0], q[1], q[2], o4);
    if (o4[2] < 1 || o4[2] > 70) continue;
    out.push({ K, x: o4[0], y: o4[1], z: o4[2], r: K.r / (o4[2] * v.ty) });
  }
  S.by.set(t, { v, out });
  return out;
}

function crowd(W, v, t, sx, sy, r, d = 0) {
  let c = 0;
  const L = heldSeen(W.claimed, v, t);
  for (let i = 0; i < L.length; i++) {
    const e0 = L[i],
      R = r + e0.r,
      dx = e0.x - sx,
      dy = (e0.y - sy) * 1.5;
    if (dx * dx + dy * dy > R * R * 1.0001) continue;
    const e = Math.hypot(dx, dy);
    if (e >= R) continue;
    const K = e0.K,
      z = d || e0.z,
      apart = Math.max(z, e0.z) / Math.max(1, Math.min(z, e0.z));
    c += (1 - e / R) * mix(1, K.soft ? 0.6 : 0.45, ss(1.3, 2.2, apart)) * (K.soft || 1);
  }
  return c;
}

function traffic(W, at, rad, own, skip = -1, step = 1) {
  let c = 0;
  for (let t = 0.1; t < W.T; t += step) {
    const p = at(t),
      v = W.view(t);
    for (const M of W.bodies) {
      if (M.b === skip) continue;
      const R = M.span * 0.5 + rad * 0.7 + 0.3,
        d = bodyIn(W, M.b, t, p, R);
      if (d < R) c += (R - d) * (M.b ? 0.8 : 2.5);
    }
    if (W.rock(p[0], p[1], p[2]) < 1.5) c += 3;
    const dc = distIn(p, v.p, 12);
    if (dc < 12) c += (12 - dc) * (v.shot < 2 ? 1.5 : 0.5);
    for (const C of W.claimed) {
      const R = rad * 0.8 + C.r + 0.5,
        d = distIn(p, heldAt(C, t), R);
      if (d < R) c += R - d;
    }
    proj(v, p[0], p[1], p[2], o3);
    if (inFrame(o3, -0.2)) {
      const r = rad / (o3[2] * v.ty),
        w = v.shot === own ? 1 : v.shot < 2 ? 0.7 : 0.25,
        sx = o3[0],
        sy = o3[1],
        d = o3[2];
      c += 6 * w * cover(v, sx, sy, d, r * 1.4, r * 1.0, skip);
      if (W.halo) c += 8 * W.halo * halo(v, sx, sy, d, r * 1.2, r * 0.7);
      if (v.shot !== own && v.shot < 2)
        for (const m of v.m) if (!m.b && sy > m.y && Math.abs(sx - m.x) - m.rx < 0.6) c += 1.0;
      c += 3.5 * w * crowd(W, v, t, sx, sy, r, d);
      if (v.shot !== own && v.shot < 2 && d > 12) c -= inFrame(o3, r * 0.6) ? 0.5 : -0.6;
    }
  }
  return c * step;
}

function grow(W, p, h, hold, back, fwd, B, C, climb = 0) {
  const w = W.walls[0],
    pu = [0, 0];
  const q0 = w.near(p[0], p[2]),
    F0 = w.along(q0.s, 0);
  const al = Math.sin(h) * F0.tx + Math.cos(h) * F0.tz,
    dir = al >= 0 ? 1 : -1;
  const lane = cl(q0.d, 6, 16);
  const leg = (sg, len) => {
    const out = [];
    let x = p[0],
      y = p[1],
      z = p[2],
      hd = sg > 0 ? h : h + Math.PI;
    for (let u = 1; u <= len; u++) {
      const q = w.near(x, z),
        A = w.along(q.s + dir * sg * 10, lane);
      const goal = Math.atan2(A.x - x, A.z - z),
        k = ss(hold, hold + 8, u),
        urg = ss(-3, 0.5, W.intrude(x + Math.sin(hd) * 4, y, z + Math.cos(hd) * 4, B, C));
      hd += cl(wrapA(goal - hd), -0.11, 0.11) * Math.max(k, urg);
      const ahead = (a) => W.rock(x + Math.sin(a) * 5, y, z + Math.cos(a) * 5),
        ra = ahead(hd);
      if (ra < 3) hd += (ahead(hd + 0.6) >= ahead(hd - 0.6) ? 1 : -1) * 0.12 * ss(3, 0.5, ra);
      x += Math.sin(hd);
      z += Math.cos(hd);
      if (W.intrude(x, y, z, B, C, 3.5, pu) > 0) {
        x += pu[0];
        z += pu[1];
      }
      const rk = W.rock(x, y - B, z);
      if (rk < 1.5) {
        const e = 1,
          gx = W.rock(x + e, y - B, z) - W.rock(x - e, y - B, z),
          gz = W.rock(x, y - B, z + e) - W.rock(x, y - B, z - e),
          gl = Math.hypot(gx, gz);
        if (gl > 0.05) {
          const m = Math.min(0.5, 1.5 - rk) / gl;
          x += gx * m;
          z += gz * m;
        }
      }
      const want = Math.max(
        p[1] + climb * sg * Math.tanh(u / 12),
        W.floor(x, z) + B + 1,
        rk < 1 ? Math.min(y + 0.5, SEA - 4) : -99,
        Math.min(SEA - 4, W.bedNear(x, z) + B + 1),
      );
      y += cl(want - y, -0.12, 0.15);
      out.push([x, y, z]);
    }
    return out;
  };
  return [...leg(-1, back).reverse(), p.slice(), ...leg(1, fwd)];
}
const along1 = (pts, i0, u) => {
  const f = cl(i0 + u, 0, pts.length - 1.001),
    i = f | 0,
    a = f - i;
  return [mix(pts[i][0], pts[i + 1][0], a), mix(pts[i][1], pts[i + 1][1], a), mix(pts[i][2], pts[i + 1][2], a)];
};

function reads(W, v, p, A, B) {
  if (W.hidden(v.p, p[0], p[1], p[2])) return -20;
  const e = 0.7 * A,
    L = [p[0] - v.r[0] * e, p[1], p[2] - v.r[2] * e],
    R = [p[0] + v.r[0] * e, p[1], p[2] + v.r[2] * e];
  let sc = W.hidden(v.p, p[0], p[1] - B, p[2]) ? -3 : 0;
  for (const q of [L, R]) if (W.hidden(v.p, ...q)) sc -= 2.5;
  const a = W.open(v.p, ...p),
    b = W.open(v.p, ...L),
    f = W.open(v.p, ...R);
  return sc + 5 * Math.min(1, ((a + b + f) / 3) * 1.25) + 0.8 * Math.abs(b - f);
}

function candidates(W, S, shot, met, off = 0) {
  const tm = cl(shot.still + off, shot.t0 + 1, shot.t1 - 1),
    v = W.mkView(tm),
    [A, B, C] = S.ext,
    rad = 0.55 * (A + B),
    band = S.band || [-0.5, 0.4];
  const lead = v.m.find((m) => m.b === 0),
    w0 = W.walls[0];
  const cands = [];
  for (let i = 0; i < 5; i++) {
    const d = mix(S.range[0], S.range[1], i / 4),
      k = 1 / (d * v.ty),
      r = rad * k,
      rx = 0.8 * A * k,
      ry = 1.05 * B * k;
    for (let sx = -ASP + rx + 0.15; sx <= ASP - rx - 0.15; sx += 0.1)
      for (let sy = -1 + ry + 0.12; sy <= 1 - ry - 0.12; sy += 0.08) {
        const p = unproj(v, sx, sy, d);
        if (!clearAt(W, p, B, C)) continue;
        let sc =
          -0.15 * Math.abs(d - S.want) -
          10 * cover(v, sx, sy, d, rx * 1.25, ry * 1.4) -
          6 * crowd(W, v, tm, sx, sy, r * 1.1, d);
        sc -= 12 * Math.max(0, sy - band[1], band[0] - sy) + 5 * Math.max(0, Math.abs(sx) - 1.1);
        if (!S.later) sc -= 1.2 * Math.max(0, -p[1] - 8);
        if (lead) {
          sc -= 8 * over(lead, sx, sy, rx * 1.5, ry * 1.7);
          if (W.halo) sc -= 10 * W.halo * halo(v, sx, sy, d, rx, ry);
          const gapx = Math.abs(sx - lead.x) - lead.rx;
          if (sy > lead.y + lead.ry * 0.5 && gapx < rx) sc -= 2.5;
        }
        const q0 = w0.near(p[0], p[2]),
          off = S.later ? -W.intrude(p[0], p[1], p[2], B, C) : q0.d - W.keep(w0, q0.s, p[1], B, C);
        sc -= (S.later ? 0.1 : 0.2) * Math.max(0, off - 4);
        cands.push({ p, sx, sy, d, r, sc, skip: -1, t: tm });
      }
  }
  cands.sort((a, b) => b.sc - a.sc);
  const top = [];
  for (const c of cands) {
    if (top.length >= 50) break;
    if (top.every((k) => Math.hypot(k.sx - c.sx, k.sy - c.sy) > 0.2 || Math.abs(k.d - c.d) > 4)) top.push(c);
  }
  for (const c of top) c.sc += reads(W, v, c.p, A, B);
  top.sort((a, b) => b.sc - a.sc);
  const list = top.slice(0, off ? 6 : 10);
  if (S.meet && !off)
    for (const M of W.bodies) {
      if (!M.b || met.has(M.b)) continue;
      const tries = [];
      for (const dt of [0, -0.75, 0.75]) {
        const t = cl(tm + dt, shot.t0 + 1, shot.t1 - 1),
          w = dt ? W.mkView(t) : v,
          m = w.m.find((e) => e.b === M.b);
        if (
          !m ||
          m.z < Math.max(12, S.range[0] - 2) ||
          m.z > S.range[1] + 5 ||
          Math.abs(m.x) > ASP - 0.45 ||
          Math.abs(m.y) > 0.75
        )
          continue;
        const P = W.body(M.b, t),
          op = W.open(w.p, ...P);
        let ax = P[0] - w.p[0],
          az = P[2] - w.p[2];
        const al = Math.hypot(ax, az) || 1;
        ax /= al;
        az /= al;
        for (const dn of [0.4, 0.9, 1.2])
          for (const lat of [-1.0, -0.5, 0, 0.5, 1.0])
            for (const far of [0.8, 2.0]) {
              if (dn < 0.6 && Math.abs(lat) < 0.9) continue;
              const p = [
                P[0] + w.r[0] * lat * A + ax * far,
                P[1] - M.span * 0.2 - B * dn,
                P[2] + w.r[2] * lat * A + az * far,
              ];
              if (!clearAt(W, p, B, C, 0.4) || p[1] < -8.6) continue;
              const q = proj(w, ...p),
                k = 1 / (q[2] * w.ty),
                r = rad * k,
                rx = 0.8 * A * k,
                ry = 1.05 * B * k;
              if (q[2] < 14 || Math.abs(q[0]) > ASP - rx * (S.far ? 1.8 : 1.1) || q[1] < -0.6 || q[1] > 0.6) continue;
              const self = over(m, q[0], q[1], rx * 0.9, ry * 0.9);
              const sc =
                S.meet +
                1.5 * op -
                1.5 * Math.abs(dt) -
                6 * Math.max(0, self - 0.35) -
                8 * Math.max(0, -q[1] - 0.4) -
                6 * cover(w, q[0], q[1], q[2], rx * 1.0, ry * 1.1, M.b) -
                w.m.reduce((a, e) => a + (e.b ? 0 : 10 * over(e, q[0], q[1], rx * 1.5, ry * 1.6)), 0) -
                5 * crowd(W, w, t, q[0], q[1], r, q[2]) -
                1.5 * Math.max(0, -p[1] - 8);
              tries.push({ p, sx: q[0], sy: q[1], d: q[2], r, sc, skip: M.b, t, w });
            }
      }
      tries.sort((a, b) => b.sc - a.sc);
      const keep = [];
      for (const c of tries) {
        if (keep.length >= 6) break;
        if (keep.every((k) => dist(k.p, c.p) > 1.2)) keep.push(c);
      }
      for (const c of keep) c.sc += 1.5 * reads(W, c.w, c.p, A, B) - 2.5;
      keep.sort((a, b) => b.sc - a.sc);
      list.push(...keep.slice(0, 3));
    }
  return list;
}

function planSchool(W, S, met) {
  const [A, B, C] = S.ext,
    rad = 0.55 * (A + B);
  let best = null;
  const order = [S.shot, S.shot ? 0 : 1].filter((i, j, a) => i < W.shots.length && a.indexOf(i) === j);
  if (!order.length) order.push(0);
  for (const si of order)
    for (const shift of S.later ? [0, 2, -2] : [0]) {
      if (best && best.sc > 4) break;
      const shot = W.shots[si];
      for (const c of candidates(W, S, shot, met, shift)) {
        const v = c.w || W.view(c.t),
          tm = c.t,
          back = Math.ceil((tm + 2) * S.speed) + 8,
          fwd = Math.ceil((W.T - tm + 2) * S.speed) + 8;
        const az = Math.atan2(c.p[0] - v.p[0], c.p[2] - v.p[2]);
        let mh = null;
        if (c.skip > 0) {
          const a = W.body(c.skip, tm - 1),
            b = W.body(c.skip, tm + 1);
          mh = Math.atan2(b[0] - a[0], b[2] - a[2]);
        }
        for (const off of [0.9, 1.3, 1.75, 2.2, -0.9, -1.3, -1.75, -2.2]) {
          const h = az + off,
            pts = grow(W, c.p, h, 3, back, fwd, B, C);
          const at = (t) => along1(pts, back, (t - tm) * S.speed);
          const a = along1(pts, back, -A),
            b = along1(pts, back, A),
            hx = b[0] - a[0],
            hz = b[2] - a[2],
            hl = Math.hypot(hx, hz) || 1;
          const side = Math.abs(hx * Math.cos(az) - hz * Math.sin(az)) / hl;
          let sc = c.sc + 4 * side - (si === order[0] ? 0 : 2) - 0.5 * Math.abs(shift);
          if (mh !== null) sc += 1.5 * (1 - Math.cos(h - mh)) * 0.5 + 1.0 * Math.abs(Math.sin(h - mh));
          for (let t = shot.t0 + 0.3; t < shot.t1; t += 1) {
            const p = at(t),
              w = W.view(t);
            proj(w, p[0], p[1], p[2], o3);
            sc += inFrame(o3, 0.15) ? 0.3 : -0.4;
          }
          for (const o of W.shots.slice(0, 2))
            if (o !== shot) {
              const p = at(o.still),
                w = W.view(o.still);
              proj(w, p[0], p[1], p[2], o3);
              if (inFrame(o3, -0.2)) {
                const k = 1 / (o3[2] * w.ty),
                  sx = o3[0],
                  sy = o3[1],
                  d = o3[2];
                sc -= 5 * cover(w, sx, sy, d, A * k, 1.4 * B * k) + 3 * crowd(W, w, o.still, sx, sy, rad * k, d);
              }
            }
          if (best && sc + 4 < best.sc) continue;
          const heroEnd = W.shots[Math.min(1, W.shots.length - 1)].t1;
          let hit = 0;
          for (let t = 0.25; t < heroEnd; t += 0.5) {
            const w = W.view(t),
              L = w.m.find((e) => !e.b);
            if (!L) continue;
            const p = at(t);
            proj(w, p[0], p[1], p[2], o3);
            if (o3[2] > 1 && o3[2] < 60) {
              const k = 1 / (o3[2] * w.ty);
              hit +=
                over(L, o3[0], o3[1], 0.9 * A * k, 1.1 * B * k) +
                (W.halo ? 0.8 * W.halo * halo(w, o3[0], o3[1], o3[2], 0.8 * A * k, B * k) : 0);
            }
          }
          sc -= 2.0 * Math.min(hit, 14);
          if (best && sc + 4 < best.sc) continue;
          sc -= 0.2 * Math.min(60, traffic(W, at, rad, shot.i, c.skip, 1));
          if (!best || sc > best.sc) best = { ...c, h, sc, back, fwd, hit };
        }
      }
    }
  if (!best || best.sc < (S.opt ? 6 : S.later ? -6 : -20) || (S.later && best.hit > (W.halo ? 7 : 4))) return null;
  const r = rng(S.seed),
    tm = best.t;
  const course = makeCourse(grow(W, best.p, best.h, 3, best.back, best.fwd, B, C, (r() - 0.5) * 2.4), 2);
  const sa = course.nearest(best.p);
  const sAt = (t) => sa + S.speed * (t - tm) + 0.3 * Math.sin((t - tm) * 0.5);
  W.claimed.push({ id: S.id, r: rad * 0.85, at: (t) => course.at(sAt(t)) });
  if (best.skip > 0) met.add(best.skip);
  const moves =
    best.skip >= 0
      ? []
      : [
          {
            t: tm - 0.8,
            x: 0,
            y: -0.45,
            z: 0,
            rise: 1.1,
            hold: 0.8,
            fall: 2.8,
            pick: (k, rr) => k.b < -0.1 * B && rr() < 0.6,
          },
        ];
  return {
    ...S,
    course,
    sAt,
    moves,
    info: {
      t: tm,
      p: best.p.map((x) => +x.toFixed(1)),
      at: [best.sx, best.sy, best.d].map((x) => +x.toFixed(2)),
      meet: best.skip,
      merit: +best.sc.toFixed(1),
    },
  };
}

function riverPoint(q, o, p) {
  const { t, v, wgt, late, held, memo: M } = q;
  proj(v, p[0], p[1], p[2], o3);
  M[o + 1] = late && o3[2] > -2 ? 0.5 * Math.max(0, 11 - dist(p, v.p)) : -1;
  if (!inFrame(o3, 0.05) || o3[2] > 60) {
    M[o] = 1;
    return;
  }
  const sx = o3[0],
    sy = o3[1],
    d = o3[2],
    r = 1.2 / (d * v.ty);
  M[o] = 2;
  M[o + 2] = sx;
  M[o + 3] = sy;
  M[o + 4] =
    wgt * (d < 13 ? -1.5 : d < 30 ? 1.0 : 0.4) -
    3 * wgt * crowd(held, v, t, sx, sy, r * 1.3, d) -
    6 * wgt * Math.max(0, Math.abs(sy) - 0.6);
  let k = o + 5;
  for (const m of v.m)
    M[k++] = wgt * (m.b ? 3 * over(m, sx, sy, r * 1.6, r * 1.6) : 14 * over(m, sx, sy, r * 1.8, r * 1.8));
  if (q.halo) M[k] = (late ? 2 : 1) * wgt * 6 * q.halo * halo(v, sx, sy, d, r, r);
}
function riverWorth(samples, pts, us, sm, dir, pad, sc) {
  const n = pts.length;
  for (let i = 0; i < samples.length; i++) {
    const q = samples[i],
      M = q.memo,
      st = q.st,
      run = q.run;
    let len = 0,
      px = 0,
      py = 0,
      had = false;
    for (let j = 0; j < us.length; j++) {
      const e = cl(Math.round(sm + dir * (run + us[j]) + pad), 0, n - 1),
        o = e * st;
      if (M[o] === 0) riverPoint(q, o, pts[e]);
      if (M[o + 1] >= 0) sc -= M[o + 1];
      if (M[o] === 1) {
        had = false;
        continue;
      }
      const sx = M[o + 2],
        sy = M[o + 3];
      if (had) len += Math.abs(sx - px) + 0.3 * Math.abs(sy - py);
      px = sx;
      py = sy;
      had = true;
      sc += M[o + 4];
      for (let k = o + 5; k < o + st; k++) sc -= M[k];
    }
    sc += q.wgt * 8 * Math.min(len, 1.6);
  }
  return sc;
}

function planRiver(W, S) {
  const [A, B, C] = S.ext,
    [h0, h1] = GREAT.hero || [30, 72];
  const heroes = W.shots.slice(0, 2),
    mid = heroes.length > 1 ? (heroes[0].still + heroes[1].still) / 2 : heroes[0].still;
  let best = null;
  const end = heroes[heroes.length - 1].t1;
  const pool = [],
    busy = [];
  for (let t = 0; t < W.T; t += 2)
    busy.push({ t, M: W.bodies.map((M) => W.body(M.b, t)), K: W.claimed.map((K) => K.at(t)) });
  for (let wi = 0; wi < W.walls.length; wi++) {
    if (wi && !W.walls[wi].built) continue;
    const pad = 30,
      w = W.walls[wi],
      east = W.walls[1 - wi];
    const n = Math.ceil(w.len + 2 * pad);
    const seen = heroes.map((s) => {
      const v = W.view(s.still),
        p = unproj(v, 0, 0, 22);
      return w.near(p[0], p[2]).s;
    });
    const c = wi
      ? cl(seen.reduce((a, b) => a + b, 0) / seen.length, 15, w.len - 15)
      : cl(seen.reduce((a, b) => a + b, 0) / seen.length, h0 - 10, h1 + 10);
    const contour = (y0, off, slope, swing, ph) => {
      const Y = new Float64Array(n),
        R = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const s = i - pad;
        Y[i] = y0 + slope * cl(s - c, -25, 25) + 0.7 * Math.sin(s * 0.14 + 1);
        R[i] = s < 0 || s > w.len ? 0 : Math.max(-7, w.faceBand(s, Y[i], B + 0.5));
      }
      const env = maxF(R, 6),
        soft = blur(R, 5, 2),
        D = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const s = i - pad;
        let d =
          Math.max(mix(env[i], soft[i], 0.7), R[i], -1.5) +
          off +
          C +
          swing * (0.5 + 0.5 * Math.sin((s - c) * 0.2 + ph));
        if (east) {
          const q = w.along(s, d),
            e = east.near(q.x, q.z),
            lim = W.keep(east, e.s, Y[i], B, C) + 1.5;
          if (e.d < lim) d = Math.max(R[i] + C + 1, d - (lim - e.d));
        }
        D[i] = d;
      }
      const Ds = blur(maxF(D, 2), 4, 2),
        pts = [];
      for (let i = 0; i < n; i++) {
        const q = w.along(i - pad, Math.max(Ds[i], R[i] + C + 0.8));
        pts.push([q.x, Math.min(SEA - 3, Math.max(Y[i], Math.min(W.floor(q.x, q.z) + B + 0.8, Y[i] + 2.5))), q.z]);
      }
      return pts;
    };
    const samples = [];
    for (const sh of W.shots)
      for (let t = sh.t0 + 0.5; t < sh.t1; t += sh.i < 2 ? 2 : 3.5)
        samples.push({ t, v: W.view(t), wgt: sh.i < 2 ? 1 : 0.4, late: sh.i >= 2 });
    for (const sh of heroes) samples.push({ t: sh.still, v: W.view(sh.still), wgt: 2 });
    const us = Float64Array.from({ length: 9 }, (_, j) => -A + (2 * A * j) / 8);
    for (const q of samples) {
      q.held = {
        claimed: W.claimed.map((K) => {
          const at = K.at(q.t);
          return { ...K, at: () => at };
        }),
      };
      q.run = q.t > end ? (end - mid) * S.speed + (q.t - end) * 0.6 * S.speed : (q.t - mid) * S.speed;
      q.halo = W.halo;
      q.st = 5 + q.v.m.length + (W.halo ? 1 : 0);
      q.memo = new Float64Array(n * q.st);
    }
    for (const y0 of [-7, -5, -3, -1.5])
      for (const off of [3, 6])
        for (const slope of [-0.15, 0, 0.15])
          for (const [swing, ph] of [
            [4, 0],
            [4, 3],
            [8, 0.8],
            [8, 3.9],
            [11, 2.4],
          ]) {
            const pts = contour(y0, off, slope, swing, ph);
            for (const q of samples) q.memo.fill(0);
            for (const dir of [1, -1])
              for (const dm of [-10, -4, 2, 8, 14]) {
                const sm = c + dm,
                  at = (u) => pts[cl(Math.round(sm + dir * u + pad), 0, n - 1)];
                const sc = riverWorth(
                  samples,
                  pts,
                  us,
                  sm,
                  dir,
                  pad,
                  -0.3 * off - 0.1 * swing - 4 * Math.max(0, -y0 - 5.5) - 6 * wi,
                );
                pool.push({ sc, y0, off, slope, dir, sm, pts, swing, w, n, at });
              }
          }
  }
  pool.sort((p, q) => q.sc - p.sc);
  for (const R of pool.slice(0, 160)) {
    const { at } = R;
    let sc = R.sc;
    for (const { t, M, K } of busy)
      for (let u = -A; u <= A; u += A / 2) {
        const p = at((t > end ? (end - mid) * S.speed + (t - end) * 0.6 * S.speed : (t - mid) * S.speed) + u),
          lw = t > end ? 0.5 : 1;
        M.forEach((m, i) => {
          const d = distIn(p, m, 3.5);
          if (d < 3.5) sc -= (3.5 - d) * (i ? 1 : 3) * lw;
        });
        for (const k of K) {
          const d = distIn(p, k, 4);
          if (d < 4) sc -= (4 - d) * 2 * lw;
        }
      }
    if (best && sc + 98 < best.sc) continue;
    for (const sh of heroes) {
      const v = W.view(sh.still);
      for (let u = -A; u <= A; u += A / 3) {
        const p = at((sh.still - mid) * S.speed + u);
        proj(v, ...p, o3);
        if (inFrame(o3)) sc += W.hidden(v.p, ...p) ? -8 : 7 * W.open(v.p, ...p);
      }
    }
    if (!best || sc > best.sc) best = { ...R, sc };
  }
  const { w, n } = best,
    pad = 30;
  const pts = best.dir > 0 ? best.pts : best.pts.slice().reverse();
  const up = Float64Array.from(pts, (p) => Math.max(0, Math.min(SEA - 3, W.bedNear(p[0], p[2]) + B + 1.5) - p[1]));
  if (up.some((v) => v > 0)) {
    const U2 = blur(maxF(up, 6), 4, 2);
    for (let i = 0; i < n; i++) pts[i][1] += Math.max(U2[i], up[i]);
  }
  const course = makeCourse(pts, 3),
    sa = course.nearest(best.pts[cl(Math.round(best.sm + pad), 0, n - 1)]);
  const sAt = (t) => sa + S.speed * (t - mid);
  for (const u of [-A * 0.7, -A * 0.25, A * 0.25, A * 0.7])
    W.claimed.push({ id: S.id, r: 1.6, at: (t) => course.at(sAt(t) + u) });
  return {
    ...S,
    course,
    sAt,
    stream: true,
    knot: 16,
    info: {
      wall: w.id,
      swing: best.swing,
      y: best.y0,
      off: best.off,
      slope: best.slope,
      dir: best.dir,
      s: +best.sm.toFixed(1),
      merit: +best.sc.toFixed(1),
    },
  };
}

const CLOUD = [
  { forms: [['chromis', 1]], L: 0.17, gain: 0.5 },
  {
    forms: [
      ['anthias', 5],
      ['chromis', 1],
    ],
    L: 0.18,
    gain: 0.4,
    near: true,
  },
  {
    forms: [
      ['pyramid', 3],
      ['chromis', 2],
    ],
    L: 0.22,
    gain: 0.4,
    k: 0.6,
  },
  {
    forms: [
      ['chromis', 3],
      ['damsel', 1],
    ],
    L: 0.17,
    gain: 0.5,
  },
  { forms: [['anthias', 1]], L: 0.18, gain: 0.4, near: true },
  { forms: [['trigger', 1]], L: 0.32, gain: 0.2, k: 0.25 },
  {
    forms: [
      ['sergeant', 2],
      ['chromis', 2],
    ],
    L: 0.21,
    gain: 0.3,
    k: 0.6,
  },
];
function planClouds(W, P, had = null) {
  const r = rng(had ? 78 : 77),
    cands = [];
  const vs = W.shots.map((s) => W.mkView(s.still));
  for (const w of W.walls)
    if (w.built)
      for (let s = 8; s < w.len - 8; s += 1.5)
        for (let y = -12; y <= SEA - 4; y += 1) {
          const here = w.face(s, y),
            below = w.face(s, y - 1.5),
            above = w.face(s, y + 2);
          if (below < -9) continue;
          const ledge = cl(below - Math.max(here, -9), 0, 4),
            prow = cl(here - 0.5 * (w.face(s - 5, y) + w.face(s + 5, y)), 0, 4),
            crest = above < -9 && here > -9 ? 1.5 : 0;
          const feat = ledge + 0.8 * prow + crest;
          const d = Math.max(here, below) + 1.5,
            q = w.along(s, d),
            p = [q.x, y + 0.4, q.z];
          if (W.rock(p[0], p[1], p[2]) < 0.8 || p[1] < W.floor(p[0], p[2]) + 1) continue;
          let sc = 0.8 * feat,
            dmin = 99,
            seen = 0;
          vs.forEach((v, i) => {
            proj(v, p[0], p[1], p[2], o3);
            if (!inFrame(o3, 0.12) || o3[2] > 36 || o3[2] < 8) return;
            const k = had ? (i < 2 ? 0 : 2) : i < 2 ? 3 : 0.8;
            if (!k) return;
            sc += k * (1 - ss(18, 36, o3[2]) * 0.7) - 8 * overManta(v, o3[0], o3[1], 0.25);
            seen += k;
            dmin = Math.min(dmin, o3[2]);
          });
          if (!seen) continue;
          cands.push({ s, y, d, p, sc: sc + r() * 0.8, dmin, q, seen });
        }
  cands.sort((a, b) => b.sc - a.sc);
  const out = [];
  for (const c of cands) {
    if (out.length >= P.clouds) break;
    if (out.some((k) => dist(k.p, c.p) < 6)) continue;
    if (had) {
      if (had.some((g) => dist(g.at(), c.p) < 6)) continue;
      let bad = 0;
      for (let t = 0; t < W.T; t += 1) {
        const v = W.view(t);
        proj(v, ...c.p, o3);
        bad += W.ring(...c.p, t, 1) + (inFrame(o3, -0.2) ? 2 * overManta(v, o3[0], o3[1], 0.3, true) : 0);
      }
      if (bad > 3) continue;
    }
    if (
      c.seen &&
      vs.every((v) => {
        proj(v, ...c.p, o3);
        return !inFrame(o3) || W.hidden(v.p, ...c.p);
      })
    )
      continue;
    let hit = false,
      onLead = 0;
    for (let t = 0; t < W.T; t += 1) {
      const v = W.view(t);
      proj(v, ...c.p, o3);
      if (inFrame(o3, -0.2) && o3[2] < 45) onLead += overManta(v, o3[0], o3[1], 1.2 / (o3[2] * v.ty), true);
    }
    if (onLead > 4) continue;
    for (let t = 0; t < W.T && !hit; t += 1) {
      for (const M of W.bodies) if (dist(c.p, W.body(M.b, t)) < M.span * 0.5 + 1.5) hit = true;
      for (const K of W.claimed) if (dist(c.p, K.at(t)) < 2.5) hit = true;
    }
    if (hit) continue;
    out.push(c);
  }
  let ci = had ? had.length : 0;
  return out.map((c, i) => {
    let kind = CLOUD[ci++ % CLOUD.length];
    if (kind.near && c.dmin > 20) kind = CLOUD[ci++ % CLOUD.length];
    if (kind.near && c.dmin > 20) kind = CLOUD[0];
    const n = Math.round(mix(P.cloudN[0], P.cloudN[1], r()) * (kind.k || 1));
    return buildCloud(W, c, kind, n, r, 'cloud-' + (i + (had ? had.length : 0)));
  });
}

function buildCloud(W, c, kind, n, r, id) {
  const K = Math.round(W.T * BHZ) + 1,
    D = new Float32Array(n * K * CH),
    L = new Float32Array(n),
    form = new Int16Array(n),
    seed = new Float32Array(n),
    shade = new Float32Array(n),
    hz = new Float32Array(n);
  const { tx, tz, nx, nz } = c.q,
    big = Math.cbrt(n / 50) * (kind.L / 0.16) ** 0.6;
  const A = 1.7 * big,
    B = 0.85 * big,
    C = 0.8 * big;
  const face = r() < 0.5 ? 1 : -1,
    base = Math.atan2(tx * face + nx * 0.3, tz * face + nz * 0.3);
  const lobes = Array.from({ length: 3 }, (_, i) => ({
    a: (i - 1) * 0.6 * A + gauss(r) * 0.2,
    b: gauss(r) * 0.3 * B,
    c: gauss(r) * 0.3 * C,
    k: 0.7 + 0.5 * r(),
    p: r() * TAU,
  }));
  const pull = new Float64Array(K);
  for (let q = 0; q < K; q += 2) {
    let m = 0;
    for (const M of W.bodies) m = Math.max(m, 1 - ss(3, 7, dist(c.p, W.body(M.b, q / BHZ))));
    pull[q] = m;
    if (q + 1 < K) pull[q + 1] = m;
  }
  const PL = blur(maxF(pull, 8), 8, 2);
  const turnT = r() * W.T,
    turnA = (r() < 0.5 ? -1 : 1) * (0.5 + 0.4 * r()),
    ph = r() * TAU;
  const forms = kind.forms;
  for (let i = 0; i < n; i++) {
    const l = lobes[i % 3];
    let a = l.a + gauss(r) * 0.45 * A * l.k,
      b = l.b + gauss(r) * 0.5 * B * l.k,
      e = Math.abs(l.c + gauss(r) * 0.6 * C) * (r() < 0.75 ? 1 : -0.4);
    b = Math.max(b, -B);
    e += 0.3 * b;
    let x = c.p[0] + tx * a + nx * e,
      y = c.p[1] + b,
      z = c.p[2] + tz * a + nz * e;
    for (let it = 0; it < 10 && W.rock(x, y, z) < 0.9; it++) {
      x += nx * 0.4;
      z += nz * 0.4;
      y += 0.1;
    }
    form[i] = formOf(forms, r);
    L[i] = kind.L * (1 + 0.15 * gauss(r));
    seed[i] = r();
    hz[i] = 3 + 1.5 * r();
    shade[i] = 0.2 * r();
    const jy = gauss(r) * 0.35,
      jp = gauss(r) * 0.1,
      p1 = r() * TAU,
      p2 = r() * TAU,
      w1 = 0.6 + 0.8 * r(),
      w2 = 0.5 + 0.7 * r(),
      tone = kind.gain + gauss(r) * 0.3;
    const dartT = r() * W.T,
      dartD = 0.3 + 0.3 * r(),
      lag = 0.4 * r() + (a / A) * 0.3;
    for (let q = 0; q < K; q++) {
      const t = q / BHZ,
        k = PL[q];
      const sw = 0.18 * Math.sin(t * 0.8 + ph),
        roam = 0.5 * Math.sin(t * 0.23 + l.p);
      const du = (((t - dartT) % 9) + 9) % 9,
        dart = dartD * (ss(0, 0.5, du) - ss(1.5, 4, du));
      const ma = sw + roam + 0.12 * Math.sin(t * w1 + p1) + dart * face,
        mb = 0.15 * Math.sin(t * 0.31 + l.p * 2) + 0.06 * Math.sin(t * w2 + p2),
        me = 0.12 * Math.sin(t * 0.8 + ph + 1) + 0.08 * Math.sin(t * w2 + p1);
      const sh = 1 - 0.35 * k;
      const o = (i * K + q) * CH;
      D[o] = c.p[0] + (x - c.p[0]) * sh + tx * ma + nx * (me - 0.4 * k);
      D[o + 1] = c.p[1] + (y - c.p[1]) * sh + mb - 0.3 * k;
      D[o + 2] = c.p[2] + (z - c.p[2]) * sh + tz * ma + nz * (me - 0.4 * k);
      const tu = t - turnT - lag,
        tw = turnA * (ss(0, 1, tu) - ss(5, 6.5, tu));
      D[o + 3] = base + jy + tw + 0.25 * Math.sin(t * w2 + p2) + 0.2 * Math.sin(t * 0.23 + l.p);
      D[o + 4] = jp + 0.06 * Math.sin(t * w1 + p1);
      D[o + 5] = 0.1 * Math.sin(t * w1 + p2);
      D[o + 6] = 0.6 + 0.5 * (du < 0.6 ? 1 : 0) + 0.3 * k;
      D[o + 7] = tone;
    }
  }
  return { id, n, K, D, L, form, seed, shade, hz, at: () => c.p, r: A, cloud: true };
}
function formOf(forms, r) {
  let s = 0;
  for (const f of forms) s += f[1];
  let p = r() * s;
  for (const f of forms) {
    p -= f[1];
    if (p <= 0) return FORM[f[0]] ?? 0;
  }
  return 0;
}

export function plan(W, opt = {}) {
  const P = { ...PLAN, ...opt },
    groups = [],
    info = [],
    met = new Set();
  const k = P.density ?? 1;
  const list = [],
    plan1 = (S) => {
      if (S) list.push(S);
    };
  if (P.river) plan1(planRiver(W, P.river));
  for (const S of P.schools.filter((s) => !s.later)) plan1(planSchool(W, S, met));
  for (const S of P.schools.filter((s) => s.later)) plan1(planSchool(W, S, met));
  const cl_ = planClouds(W, P);
  const { list: all, info: carried } = carry(W, list, P.later);
  for (const S of all) {
    let near = 99;
    for (let t = 0; t < W.T; t += 0.5) {
      const v = W.view(t);
      for (const u of S.stream ? [-0.8, -0.4, 0, 0.4, 0.8] : [0]) {
        const p = S.course.at(S.sAt(t) + u * S.ext[0]);
        proj(v, p[0], p[1], p[2], o3);
        if (inFrame(o3, -0.2)) near = Math.min(near, (o3[2] - (S.stream ? 0 : 0.5 * S.ext[0])) * v.ty);
      }
    }
    const L = S.served ? S.L : cl((near * 40) / 540, 0.85 * S.L, S.L),
      g = buildSchool(W, {
        ...S,
        L,
        sep: (S.sep ?? (S.stream ? 0.75 : 0.68)) * (S.L / L),
        n: Math.round(S.n * k),
        ...(P.look || {}),
      });
    const off = keepOff(W, (t, f) => {
      const k = Math.min(g.K - 1, Math.round(t * BHZ));
      for (let i = 0; i < g.n; i += 6) {
        const a = (i * g.K + k) * CH;
        f(g.D[a], g.D[a + 1], g.D[a + 2], g.L[i]);
      }
    });
    if (off) {
      const s = [0, 0, 0];
      for (let k = 0; k < g.K; k++) {
        off(k / BHZ, s);
        for (let i = 0; i < g.n; i++) {
          const a = (i * g.K + k) * CH;
          g.D[a] += s[0];
          g.D[a + 1] += s[1];
          g.D[a + 2] += s[2];
        }
      }
    }
    g.spec = { ...S, L };
    groups.push(g);
    info.push({ id: S.id, n: g.n, reacts: g.reacts, ...S.info });
  }
  if (carried) {
    info.push(carried);
    const more = (P.later && P.later.clouds) ?? LATER.clouds;
    if (more) cl_.push(...planClouds(W, { ...P, clouds: more }, cl_));
  }
  for (const g of cl_) groups.push(g);
  info.push({
    clouds: cl_.length,
    n: cl_.reduce((s, g) => s + g.n, 0),
    at: cl_.map((g) => g.at().map((v) => +v.toFixed(1))),
  });
  return { groups, info };
}

export { over, cover, crowd, heldAt, clearAt, reads, grow, along1, inFrame };
