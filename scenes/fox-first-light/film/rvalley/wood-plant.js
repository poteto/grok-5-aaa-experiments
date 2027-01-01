import * as FCOVER from './wood-cover.js';
import { plantFlank } from '../rdress/flank-plant.js';

import { rng, hash2, vnoise, clamp, sat, lerp, sstep, TAU } from '../trees/util.js';
import { forestCover, forestAge, forestTone, forestStray, forestMass, forestBank } from './wood-cover.js';

export const PLANT = {
  tall: 21.5,
  young: 9,
  space: 4.6,
  farSpace: 1.15,
  reach: 3100,
  most: 90000,
  keepTo: 500,
  keepIn: 1.5,
  wideIn: 14,
  fray: 0.85,
  loose: 0.62,
  stray: 0.32,
  roof: -0.075,
};

const D2R = Math.PI / 180;
const bear = (x, z) => Math.atan2(x, -z);
const MS = {};
const nearK0 = (d) => 1 - 0.7 * sstep(600, 1200, d);

const LIP = [
  [-0.76, 270, 14, 1.0],
  [-0.7, 250, 16, 0.9],
  [-0.655, 300, 9, 0.7],
  [-0.6, 280, 22, 1.1],
  [-0.555, 320, 8, 0.4],
  [-0.4, 270, 11, 1.0],
  [-0.34, 300, 18, 0.55],
  [-0.27, 320, 9, 0.9],
];

function cluster(x, z) {
  const S = 70,
    i = Math.floor(x / S),
    j = Math.floor(z / S);
  if (hash2(i, j, 4040) > 0.4) return 0;
  const cx = (i + 0.25 + 0.5 * hash2(i, j, 4041)) * S,
    cz = (j + 0.25 + 0.5 * hash2(i, j, 4042)) * S,
    r = 6 + 3 * hash2(i, j, 4043);
  return 1 - sstep(r * 0.6, r, Math.hypot(x - cx, z - cz));
}

export function keepWedge(views, to = PLANT.keepTo) {
  return (x, z) => {
    const dx = x + 2.5,
      dz = z - 12,
      d = Math.hypot(dx, dz);
    if (d < 30) return 0;
    const b = bear(dx, dz) / D2R;
    const n = (vnoise(x / 90, z / 160, 4020) - 0.5) * 7 + (vnoise(x / 25, z / 50, 4021) - 0.5) * 3;
    const reachIn = PLANT.keepIn * sstep(to * 0.8, to * 1.5, d + n * 25);
    const out = sstep(to * 0.8, to * 1.5, d);
    const edge = Math.min(-9.3, -10.5 + reachIn + n * lerp(0.5, 1, sstep(200, 600, d)));
    return sstep(edge - 1.5 - 4 * out, edge + 0.8, b) * (1 - sstep(17, 20, b));
  };
}

export function wideWedge(keep, to = PLANT.keepTo, reachIn = PLANT.wideIn) {
  return (x, z) => {
    const k = keep(x, z);
    if (k <= 0) return 0;
    const dx = x + 2.5,
      dz = z - 12,
      d = Math.hypot(dx, dz),
      b = bear(dx, dz) / D2R;
    const n = (vnoise(x / 90, z / 160, 4022) - 0.5) * 6 + (vnoise(x / 25, z / 50, 4023) - 0.5) * 3;
    const edge = -12 + reachIn * sstep(to * 0.8, to * 1.4, d + n * 25) + n;
    return Math.min(k, sstep(edge - 2, edge + 3, b));
  };
}

function horizon(H, eye, a0, a1, reach) {
  const da = 0.006,
    NA = Math.ceil((a1 - a0) / da) + 1,
    rows = [];
  for (let d = 8; d < reach * 1.05; d += Math.max(2, d * 0.012)) rows.push(d);
  const NR = rows.length,
    HZ = new Float32Array(NA * NR);
  for (let j = 0; j < NA; j++) {
    const a = a0 + j * da,
      sx = Math.sin(a),
      sz = -Math.cos(a);
    let hz = -1e9;
    for (let i = 0; i < NR; i++) {
      const d = rows[i];
      HZ[j * NR + i] = hz;
      const e = (H(eye[0] + sx * d, eye[2] + sz * d) - eye[1]) / d;
      if (e > hz) hz = e;
    }
  }
  const rowOf = (d) => {
    let lo = 0,
      hi = NR - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (rows[m] <= d) lo = m;
      else hi = m;
    }
    return lo;
  };
  return (x, y, z) => {
    const dx = x - eye[0],
      dz = z - eye[2],
      d = Math.hypot(dx, dz);
    const j = clamp(Math.round((bear(dx, dz) - a0) / da), 0, NA - 1),
      i = rowOf(d);
    let hz = HZ[j * NR + i];
    if (j > 0) hz = Math.min(hz, HZ[(j - 1) * NR + i]);
    if (j < NA - 1) hz = Math.min(hz, HZ[(j + 1) * NR + i]);
    return y - (eye[1] + hz * d);
  };
}

export function plantForest(env) {
  const t0 = performance.now();
  const { H, lib, sets, eyes, keep, ok } = env,
    K = { ...PLANT, ...(env.O || {}) };
  const a0 = env.a0 ?? -62 * D2R,
    a1 = env.a1 ?? 20 * D2R;
  const hzs = eyes.map((e) => horizon(H, e, a0 - 0.05, a1 + 0.05, K.reach));
  const clear = (x, y, z) => {
    let m = -1e9;
    for (const f of hzs) {
      const c = f(x, y, z);
      if (c > m) m = c;
    }
    return m;
  };
  const all = [],
    bodies = [];
  const bands = [
    [60, 420, 10, 0],
    [420, 900, 24, 1],
    [900, 1700, 40, 2],
    [1700, K.reach + 200, 56, 3],
  ];
  for (const [d0, d1, S, tier] of bands) {
    const n = Math.ceil(d1 / S) + 1;
    for (let j = -n; j <= 1; j++)
      for (let i = -n; i <= n; i++) {
        const cx = (i + 0.5) * S,
          cz = (j + 0.5) * S,
          d = Math.hypot(cx, cz);
        if (d < d0 || d >= d1) continue;
        const b = bear(cx, cz);
        if (b < a0 || b > a1) continue;
        const cy = H(cx, cz);
        if (cy > 650) continue;
        let seen = clear(cx, cy + 30, cz) > -4;
        if (!seen)
          for (const [u, v] of [
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ]) {
            const x = cx + u * S * 0.4,
              z = cz + v * S * 0.4;
            if (clear(x, H(x, z) + 30, z) > -4) {
              seen = true;
              break;
            }
          }
        if (!seen) continue;
        const e = Math.max(8, d * 0.012);
        let gx = (H(cx + e, cz) - H(cx - e, cz)) / (2 * e),
          gz = (H(cx, cz + e) - H(cx, cz - e)) / (2 * e);
        const slope = Math.hypot(gx, gz);
        const kp = keep(cx, cz);
        if (kp >= 1 && keep(cx - S, cz) >= 1) continue;
        const R = rng(1 + Math.floor(hash2(i, j, 4000 + tier) * 1e9));
        const age0 = forestAge(cx, cz, cy);
        const sp =
          K.space * lerp(1, K.farSpace, sstep(700, 2200, d)) * lerp(0.85, lerp(0.92, 1.25, sstep(900, 1500, d)), age0);
        const m = Math.max(2, Math.round(S / sp)),
          st = S / m;
        const list = [];
        for (let q = 0; q < m * m; q++) {
          const x = (i + ((q % m) + R()) / m) * S,
            z = (j + (Math.floor(q / m) + R()) / m) * S;
          const r1 = R(),
            r2 = R(),
            r3 = R(),
            r4 = R(),
            r5 = R();
          const kq = keep(x, z);
          if (kq > 0 && kq > r1 * 0.9 + 0.05) continue;
          const y = H(x, z),
            dt = Math.hypot(x, z),
            bb = bear(x, z);
          const farK = sstep(1000, 1700, dt);
          let lip = 0;
          if (dt < 360)
            for (const G of LIP) {
              const e = Math.hypot((bb - G[0]) * dt, (dt - G[1]) * 0.6) / G[2];
              if (e < 1) lip = Math.max(lip, (1 - e * e) * G[3]);
            }
          const c = lip > 0 ? 1 : forestCover(x, z, y, slope);
          const p = farK > 0.5 ? (c > 0.45 ? 1 : 0) : c > 0.9 ? 1 : c > 0.05 ? c * c * 1.2 : 0;
          let stray = false;
          if (r2 > p) {
            if (c > 0.3 || r2 > 0.97 || 1 - r2 > K.stray * (1 - 0.8 * farK) * forestStray(x, z, y, slope)) continue;
            stray = true;
          }
          forestMass(x, z, MS);
          const age = forestAge(x, z, y),
            tone = forestTone(x, z);
          const knot = vnoise(x / 26, z / 34, 4001),
            knot2 = vnoise(x / 11, z / 13, 4002);
          if (!stray && !lip && farK < 0.5 && knot2 < 0.2 && age > 0.5 && r3 < 0.8) continue;
          if (!stray && !lip && MS.edge < 2.5 && r5 < 0.4 * (1 - farK)) continue;
          const tallM = lerp(K.tall, K.tall * 1.2, MS.lift);
          let h = lerp(K.young, tallM, age) * (0.86 + 0.28 * knot);
          h *= r3 < 0.15 * (1 - farK) ? 0.55 + r3 : lerp(0.85 + 0.3 * r4, 0.93 + 0.14 * r4, farK);
          h *= lerp(lerp(0.7, 0.9, farK), 1, sstep(0.2, 0.8, c));
          const emergent = age > 0.7 && !stray && dt > 350 && farK < 0.5 ? cluster(x, z) : 0;
          h *= 1 + 0.2 * emergent;
          h *= lerp(0.88, 1, sstep(0, 14, MS.edge));
          const bank = forestBank(x, z);
          h = lerp(h, Math.min(h, 7 + 3 * r4), bank);
          if (lip > 0) {
            if (r2 > 0.7) continue;
            const top = 2.7 + (-0.13 + 0.085 * lip * (0.45 + 0.9 * r3)) * dt;
            h = top - y;
            if (h < 4) continue;
            h = Math.min(h, 22);
          } else if (dt < 900) {
            const left = sstep(-0.52, -0.75, bb);
            const lift = 0.05 * left + 0.012 * sstep(-0.32, -0.2, bb);
            const grp = 0.6 * vnoise(bb * 22, dt / 200, 4010) + 0.4 * vnoise(x / 30, z / 50, 4011);
            const wav =
              (0.04 * (MS.lift - 0.4) + 0.03 * (MS.age - 0.5)) * sstep(220, 400, dt) +
              0.02 * (grp - 0.5) +
              0.01 * (knot - 0.5) +
              0.02 * emergent;
            const sink = -0.035 * (1 - sstep(280, 420, dt)) * (1 - 0.8 * left);
            const room = 2.7 + (K.roof + sink + lift + wav + 0.12 * sstep(380, 650, dt)) * dt - y;
            if (room < 4) continue;
            if (h > room) h = Math.max(4.5, lerp(room, h, lerp(0.08, 0.2, sstep(300, 500, dt))) * (0.65 + 0.6 * r3));
            const open = K.loose * (1 - sstep(300, 400, dt)) * (1 - 0.5 * left);
            if (open > 0.02) {
              if (grp + (r2 - 0.5) * 0.2 < open) continue;
              h *= lerp(0.7, 1, sstep(open, open + 0.15, grp));
            }
          }
          h *= lerp(1, 0.7, kq);
          if (stray) h = Math.max(6, h * (0.55 + 0.4 * r4));
          h = clamp(h, 4, 32);
          const cl = clear(x, y + h, z);
          if (cl < 1.5) continue;
          if (dt > 500 && cl < h * 2.0) {
            const fr = vnoise(x / 40, z / 120, 4030) * 0.7 + 0.3 * vnoise(x / 15, z / 40, 4031);
            const k2 = cl / (h * 2.0);
            if (fr + k2 * 0.6 + (r4 - 0.5) * 0.2 < 0.7 * K.fray * (1 - 0.6 * farK)) continue;
            h *= lerp(0.7, 1, sat(k2 + (fr - 0.5)));
          }
          if (ok && !ok(x, y, z, h, d)) continue;
          const young = h < 8;
          const pick = Math.floor(R() * 27.99);
          const mdl = young
            ? 24 + Math.floor(r4 * 7.99)
            : r1 < 0.45 * nearK0(dt)
              ? pick < 24
                ? pick
                : pick + 8
              : Math.floor(clamp(0.15 + MS.id * 0.75 + (r1 - 0.5) * 0.7, 0, 0.999) * 24);
          const nearK = 1 - sstep(500, 1100, dt);
          const w =
            lerp(1.0 + 0.25 * R(), 0.75 + 0.75 * R() * R() + 0.1, nearK) *
            lerp(1.08, 1.65, sstep(300, 1500, d)) *
            (young ? 0.95 : 1);
          const load = lerp(0.1, 1.3, MS.snow) * (0.8 + 0.4 * R());
          const lean = (R() - 0.5) * 0.08 * (R() < 0.2 ? 1.25 : 0.6);
          const t = {
            x,
            y: y - 0.05 * h - 0.4 - slope * 1.2 - R() * 0.06 * h,
            z,
            h,
            w,
            m: mdl,
            tone: sat(0.5 + (tone - 0.5) * 1.5 + (R() - 0.5) * 0.2 + (1 - age) * 0.1),
            snow: Math.min(1.3, load),
            lean: clamp(lean, -0.05, 0.05),
            age,
            knot,
            form: R(),
            ox: MS.ox,
            oz: MS.oz,
          };
          list.push(t);
          all.push(t);
        }
        if (!list.length) continue;
        const parts = list.length > 48 ? [list.filter((t) => t.x < cx), list.filter((t) => t.x >= cx)] : [list];
        for (const L of parts) {
          if (!L.length) continue;
          let bx = 0,
            bz = 0,
            bh = 0,
            bt = 0;
          for (const t of L) {
            bx += t.x / L.length;
            bz += t.z / L.length;
            bh += t.h / L.length;
            bt += t.tone / L.length;
          }
          const C = sets[tier].C,
            a = C[Math.floor(R() * C.length)],
            A = lib[a];
          const s = clamp(bh / A.th, 0.6, 2.2);
          const gl = slope > 1.1 ? 1.1 / slope : 1;
          bodies.push({
            x: bx,
            y: H(bx, bz) - 0.4,
            z: bz,
            a,
            s,
            rot: R() * TAU,
            tx: gx * gl,
            tz: gz * gl,
            seed: R(),
            tint: 0.35 + 0.3 * bt,
            girth: clamp(Math.sqrt((L.length * st * st) / Math.PI) / ((A.cr || A.stand) * s), 0.3, 1.3),
            side: 0,
            far: 1,
            valley: 1,
            gv: { list: L, near: 1, slope },
          });
        }
      }
  }
  let flank = 0;
  try {
    flank = plantFlank({ H, lib, sets, keep, clear, bodies, all, cover: FCOVER, O: K.flank });
  } catch (e) {
    console.warn('[flank] ' + (e.stack || e));
  }
  let out = bodies;
  if (all.length > K.most) {
    const f = K.most / all.length;
    for (const B of out)
      B.gv.list = B.gv.list.filter((t, k) => k === 0 || hash2(Math.floor(t.x * 7), Math.floor(t.z * 7), 77) < f);
  }
  let behind = 0;
  try {
    behind = plantBehind(H, eyes, keep, ok, out, K);
  } catch (e) {
    console.warn('[rvalley] ' + (e.stack || e));
  }
  out.stats = { flank, behind, bodies: out.length, trees: all.length, ms: Math.round(performance.now() - t0) };
  return out;
}

function plantBehind(H, eyes, keep, ok, bodies, K) {
  const b0 = -88 * D2R,
    b1 = 20 * D2R;
  const hzs = eyes.map((e) => horizon(H, [e[0], e[1] + 1.5, e[2]], b0 - 0.05, b1 + 0.05, 2200));
  const clear = (x, y, z) => {
    let m = -1e9;
    for (const f of hzs) {
      const c = f(x, y, z);
      if (c > m) m = c;
    }
    return m;
  };
  const C = 48,
    key = (i, j) => (i + 512) * 1024 + j + 512,
    near = new Map(),
    occ = new Set();
  const okey = (x, z) => key(Math.floor(x / 8), Math.floor(z / 8));
  for (const B of bodies) {
    if (!B.gv?.list || B.fl) continue;
    const k = key(Math.floor(B.x / C), Math.floor(B.z / C));
    let l = near.get(k);
    if (!l) near.set(k, (l = []));
    l.push(B);
  }
  for (const B of bodies) for (const e of B.gv?.list || []) occ.add(okey(e.x, e.z));
  let n = 0;
  const S = 32,
    M = {};
  for (let j = -64; j <= 0; j++)
    for (let i = -64; i <= 16; i++) {
      const cx = (i + 0.5) * S,
        cz = (j + 0.5) * S,
        d = Math.hypot(cx, cz);
      if (d < 200 || d > 2000) continue;
      const b = bear(cx, cz);
      if (b < b0 || b > b1) continue;
      const cy = H(cx, cz);
      if (cy > 400) continue;
      const out = b < -64 * D2R;
      if (!out && clear(cx, cy + 40, cz) > 0 && clear(cx + 14, H(cx + 14, cz + 14) + 10, cz + 14) > 0) continue;
      const cand = [];
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++)
          for (const B of near.get(key(Math.floor(cx / C) + u, Math.floor(cz / C) + v)) || []) cand.push(B);
      if (!cand.length) continue;
      const e = 10,
        slope = Math.hypot(H(cx + e, cz) - H(cx - e, cz), H(cx, cz + e) - H(cx, cz - e)) / (2 * e);
      const R = rng(1 + Math.floor(hash2(i, j, 4100) * 1e9)),
        m = d < 900 ? 5 : 4;
      for (let q = 0; q < m * m; q++) {
        const x = (i + ((q % m) + R()) / m) * S,
          z = (j + (Math.floor(q / m) + R()) / m) * S,
          r1 = R(),
          r2 = R(),
          r3 = R(),
          r4 = R();
        if (occ.has(okey(x, z))) continue;
        const bb = bear(x, z),
          dt = Math.hypot(x, z);
        const fade = sstep(b0, -66 * D2R, bb + (vnoise(x / 120, z / 120, 4101) - 0.5) * 0.2);
        if (r1 > fade || keep(x, z) > 0.3) continue;
        const y = H(x, z),
          c = forestCover(x, z, y, slope);
        if (c < 0.3 || r2 > c) continue;
        forestMass(x, z, M);
        const age = forestAge(x, z, y),
          knot = vnoise(x / 26, z / 34, 4001);
        let h = lerp(K.young, lerp(K.tall, K.tall * 1.2, M.lift), age) * (0.86 + 0.28 * knot) * (0.85 + 0.3 * r3);
        h = Math.min(h, lerp(h, 9, forestBank(x, z)));
        if (bb > -64 * D2R) {
          const room = -clear(x, y, z) - 3;
          if (room < 6) continue;
          h = Math.min(h, room);
        }
        h = clamp(h, 5, 30);
        if (ok && !ok(x, y, z, h, d)) continue;
        let best = null,
          bd = 70;
        for (const B of cand) {
          const q2 = Math.hypot(B.x - x, B.z - z);
          if (q2 < bd && (B.gv.behind?.length || 0) < 120) {
            bd = q2;
            best = B;
          }
        }
        if (!best) continue;
        (best.gv.behind ||= []).push({
          x,
          y: y - 0.05 * h - 0.4 - slope * 1.2,
          z,
          h,
          w: lerp(1.1, 1.6, sstep(300, 1500, dt)) * (0.9 + 0.25 * r4),
          m: h < 8 ? 24 + Math.floor(r4 * 7.99) : Math.floor(r3 * 23.99),
          tone: sat(0.5 + (forestTone(x, z) - 0.5) * 1.5 + (r1 - 0.5) * 0.2),
          snow: Math.min(1.3, lerp(0.1, 1.3, M.snow) * (0.8 + 0.4 * r4)),
          lean: (r2 - 0.5) * 0.05,
          knot,
          form: r4,
        });
        n++;
      }
    }
  return n;
}
