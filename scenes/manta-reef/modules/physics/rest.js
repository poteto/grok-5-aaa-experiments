import { mix, clamp } from '../../engine/math.js';
import { SLICE as T, viewAt, project, inView, wrapT, onRoute, tdiff } from './route.js';
import { AXIS } from './surge.js';
import { mantaSkin, bodyAt, bodiesAt, companions, companionSkin } from './manta-body.js';
import { calmSchool, footprints, exitAlong, CALM } from './core/calm.js';

const HZ = 8,
  K = Math.round(T * HZ);
const wk = (k) => ((k % K) + K) % K;
let FOOT = null,
  SKIN = null,
  TOPS = {};
onRoute(() => {
  TOPS = {};
  FOOT = SKIN = null;
});
const feet = () => (FOOT && FOOT[0].length === companions() + 1 ? FOOT : ((SKIN = null), (FOOT = hulls())));
const skinAt = (c, k) => ((SKIN ||= [])[k * 8 + c] ||= c ? companionSkin(c - 1, k / HZ) : mantaSkin(k / HZ));

export const REST = {
  size: 0.3,
  scale: 1.5,
  pack: 1.45,
  shape: [1.5, 0.9, 1.05],
  brush: 0.4,
  most: 0.8,
  opt: {
    spacing: 0.78,
    fringe: 0.12,
    wander: 0.2,
    jostle: 0.07,
    shared: 0.15,
    ride: 0.12,
    scatter: 0.45,
    sink: 0.15,
    share: 0.5,
    open: 0.5,
    haste: 0.3,
    rise: 0.12,
    lead: 3,
    lengthVar: 0.18,
    slant: 1.4,
  },
};

function hulls() {
  const F0 = Array.from({ length: K }, (_, k) => footprints(bodiesAt, k / HZ)),
    F = F0.map((l) => l.slice());
  for (let c = 0; c <= companions(); c++) {
    const E = new Float64Array(K * 6);
    for (let k = 0; k < K; k++) {
      const pts = skinAt(c, k),
        B = F0[k][c],
        e = [-1e9, -1e9, -1e9, -1e9, -1e9, -1e9];
      for (let q = 0; q < pts.length; q += 3) {
        const dx = pts[q] - B.x,
          dy = pts[q + 1] - B.y,
          dz = pts[q + 2] - B.z,
          v = [-dx * B.hz + dz * B.hx, dy, dx * B.hx + dz * B.hz];
        for (let i = 0; i < 3; i++) {
          e[i * 2] = Math.max(e[i * 2], -v[i]);
          e[i * 2 + 1] = Math.max(e[i * 2 + 1], v[i]);
        }
      }
      E.set(e, k * 6);
    }
    const w = HZ;
    for (let k = 0; k < K; k++) {
      const B = F0[k][c],
        e = Array.from(E.subarray(k * 6, k * 6 + 6));
      for (const sg of [1, -1])
        for (let j = 1; j <= w; j++) {
          const p = F0[wk(k + sg * (j - 1))][c],
            q = F0[wk(k + sg * j)][c];
          if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 0.8) break;
          for (let i = 0; i < 6; i++) e[i] = Math.max(e[i], E[wk(k + sg * j) * 6 + i] - 0.03 * j);
        }
      if (e[0] < -1e8) continue;
      const a = (e[1] - e[0]) / 2,
        y = (e[3] - e[2]) / 2,
        f = (e[5] - e[4]) / 2;
      F[k][c] = {
        x: B.x - a * B.hz + f * B.hx,
        y: B.y + y,
        z: B.z + a * B.hx + f * B.hz,
        hx: B.hx,
        hz: B.hz,
        A: ((e[0] + e[1]) / 2) * 1.08,
        H: ((e[2] + e[3]) / 2 + 0.12) * 1.15,
        C: ((e[4] + e[5]) / 2) * 1.15,
      };
    }
  }
  return F;
}

function groundMax(G, x, z, rad) {
  if (TOPS.G !== G) TOPS = { G, m: new Map() };
  const i = Math.round(x * 2),
    j = Math.round(z * 2),
    r = Math.round(rad * 4),
    key = (i + 256) * 32768 + (j + 256) * 32 + r;
  let y = TOPS.m.get(key);
  if (y === undefined) {
    y = G.top(i / 2, j / 2);
    for (let k = 0; k < 8; k++)
      y = Math.max(y, G.top(i / 2 + (Math.cos(k * 0.785) * r) / 4, j / 2 + (Math.sin(k * 0.785) * r) / 4));
    TOPS.m.set(key, y);
  }
  return y;
}

const LEVEL = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
].map(([x, z]) => [x * 0.97, -0.242, z * 0.97]);
const STILL = [
  [0, 0, 0],
  [0.7, 0, 0],
  [-0.7, 0, 0],
  [0, 0, 0.7],
  [0, 0, -0.7],
  [0, 0.75, 0],
  [0.5, 0.5, 0.3],
  [-0.5, 0.5, -0.3],
];
const contact = (S, sv) => 8 * Math.abs(sv.worst - S.habit.brush) + 12 * Math.max(0, sv.worst - S.habit.most + 0.1);

function backdrop(G, t, p) {
  const c = viewAt(t).p,
    dx = p[0] - c[0],
    dy = p[1] - c[1],
    dz = p[2] - c[2],
    l = Math.hypot(dx, dy, dz);
  for (let m = 1.5; m <= 13; m += 2.5) {
    const k = 1 + m / l;
    if (G.top(c[0] + dx * k, c[2] + dz * k) + 0.4 > c[1] + dy * k) return m / 14;
  }
  return 1;
}

function survey(G, path, ext, t0) {
  const FP = feet(),
    p = path(t0);
  let worst = 0,
    cost = 0;
  if (!(p[0] > -13 && p[0] < 13 && p[2] > -25 && p[2] < 13.5)) return null;
  for (let k = 0; k < K; k += 4) {
    const t = k / HZ,
      e = viewAt(t).p,
      dc = Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]),
      keep = (Math.abs(tdiff(t0, t)) > 3 ? 5.6 : 4.6) + ext[0] * 0.7;
    if (dc < keep) cost += (keep - dc) * (project(t, p)[2] > 1 ? 12 : 3) + 1;
    for (const B of FP[k]) {
      if (
        Math.abs(B.x - p[0]) > B.A + ext[0] + 1 ||
        Math.abs(B.z - p[2]) > B.A + ext[0] + 1 ||
        Math.abs(B.y - p[1]) > B.H + ext[1] + 1
      )
        continue;
      for (const u of STILL) {
        let s = 9;
        for (const q of LEVEL) {
          s = Math.min(
            s,
            exitAlong(
              B,
              p[0] + u[0] * ext[0],
              p[1] + u[1] * ext[1],
              p[2] + u[2] * ext[2],
              q[0],
              q[1],
              q[2],
              CALM.clearance,
            ),
          );
          if (!s) break;
        }
        worst = Math.max(worst, s);
      }
      if (worst > REST.most + 0.2) return null;
    }
  }
  return { worst, cost: cost * 0.5 };
}

function openness(G, t, p, ext) {
  const v = viewAt(t);
  let n = 0;
  for (const [s, h] of [
    [0, 0],
    [0.6, 0],
    [-0.6, 0],
    [0, 0.7],
    [0, -0.8],
  ])
    n += backdrop(G, t, [p[0] + v.r[0] * s * ext[0], p[1] + h * ext[1], p[2] + v.r[2] * s * ext[0]]);
  return n / 5;
}

function framing(G, t0, path, ext, moving) {
  let s = 0;
  const dm = project(t0, bodyAt(t0).pos)[2];
  for (const d of [-2.5, -1.25, 0, 1.25, 2.5]) {
    const t = wrapT(t0 + d),
      p = path(t),
      e = project(t, p),
      w = d === 0 ? 2 : 1;
    if (!inView(t, p, 0.8)) {
      s -= 3 * w;
      continue;
    }
    s +=
      1.5 * w -
      Math.max(0, e[2] - (moving ? Math.min(8, dm + 0.5) : 9), 5.5 - e[2]) * (moving ? 5 : 0.5) * w -
      Math.max(0, Math.abs(e[1]) - 0.45) * 5 * w -
      Math.max(0, Math.abs(e[0]) - 0.55) * 6 * w;
    if (Math.abs(d) < 2) s += (moving ? 4 : 2.5) * w * openness(G, t, p, ext);
    if (!inView(t, [p[0], p[1] - ext[1], p[2]], 0.95)) s -= 1;
    const v = viewAt(t),
      r = v.r;
    if (moving) {
      const q = path(t + 1),
        l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1,
        x = Math.abs(((q[0] - p[0]) * r[0] + (q[2] - p[2]) * r[2]) / l);
      s += w * 4 * (x > 0.91 ? 1 - 50 * (x - 0.91) ** 2 : Math.max(0, 1 - 12 * (x - 0.91) ** 2));
    }
    for (const b of [].concat(bodiesAt(t))) {
      const m = project(t, b.pos),
        reach = ((b.span || 3.6) * 0.5) / m[2] / v.ty,
        mine = ext[0] / e[2] / v.ty;
      const gap = Math.hypot((e[0] - m[0]) * 1.78, (e[1] - m[1]) * 1.6);
      if (e[2] < m[2] + 0.5) s -= (moving ? 2 : 5) * w * clamp(0.8 - gap / (reach * 0.8 + mine * 0.5), 0, 1);
      s -= (moving ? 1.5 : 0.8) * Math.max(0, gap - 0.7);
    }
  }
  return s;
}

function station(G, S, ext) {
  const face = (t) => {
    const r = viewAt(t).r,
      sg = S.seed & 1 ? 1 : -1;
    let hx = r[0] * sg,
      hz = r[2] * sg;
    const d = hx * AXIS[0] + hz * AXIS[1];
    if (Math.abs(d) > 0.6) {
      hx = mix(hx, AXIS[0] * Math.sign(d), 0.5);
      hz = mix(hz, AXIS[1] * Math.sign(d), 0.5);
    }
    const a = 0.2 * sg;
    return [hx * Math.cos(a) - hz * Math.sin(a), 0, hz * Math.cos(a) + hx * Math.sin(a)];
  };
  const done = (c, facing) => ({ path: () => c, at: c, facing, v: 0, cr: 0 });
  if (S.at) return done(S.at, S.facing || face(S.t));
  const b = bodyAt(S.t);
  let best = null;
  for (let x = -6; x <= 6; x += 0.75)
    for (let z = -6; z <= 6; z += 0.75) {
      const px = b.pos[0] + x,
        pz = b.pos[2] + z,
        top = groundMax(G, px, pz, ext[0]);
      for (const up of [0.6, 1.2, 1.8, 2.5, 3.2]) {
        const c = [px, top + ext[1] + up, pz];
        if (c[1] > b.pos[1] - 0.8 || !inView(S.t, c, 0.7)) continue;
        const fr = framing(G, S.t, () => c, ext, false);
        if (fr < 0) continue;
        let near = top;
        for (let k = 0; k < 8; k++) near = Math.max(near, G.top(px + Math.cos(k) * 3, pz + Math.sin(k) * 3));
        const pre = fr - up * 0.6 + clamp(near - c[1] + 2, 0, 2) * 0.8;
        if (best && pre < best.sc) continue;
        const sv = survey(G, () => c, ext, S.t, false, S.taken || [], S.habit);
        if (!sv) continue;
        const sc = pre - sv.cost - contact(S, sv);
        if (!best || sc > best.sc) best = { sc, c };
      }
    }
  return best && { ...done(best.c, S.facing || face(S.t)), sc: best.sc };
}

function gaps(sim, t0) {
  const FP = feet(),
    o = new Float64Array(12),
    r = { up: 0, down: 0, left: 0, right: 0, gap: 9, mateGap: 9 };
  for (let k = 0; k < K; k += 2)
    FP[k].forEach((B, c) => {
      for (let i = 0; i < sim.count; i++) {
        sim.sample(i, k / HZ, o);
        if ((o[0] - B.x) ** 2 + (o[1] - B.y) ** 2 + (o[2] - B.z) ** 2 > (B.A + 1.2) ** 2) continue;
        const pts = skinAt(c, k),
          key = c ? 'mateGap' : 'gap';
        for (let q = 0; q < pts.length; q += 3)
          r[key] = Math.min(r[key], Math.hypot(o[0] - pts[q], o[1] - pts[q + 1], o[2] - pts[q + 2]));
      }
    });
  const b = bodyAt(t0);
  for (let i = 0; i < sim.count; i++) {
    sim.sample(i, t0, o);
    r[o[1] > b.pos[1] ? 'up' : 'down']++;
    r[(o[0] - b.pos[0]) * b.fwd[2] - (o[2] - b.pos[2]) * b.fwd[0] > 0 ? 'left' : 'right']++;
  }
  return r;
}

export function restShoal(G, S0, flow) {
  const S = { ...S0, habit: REST },
    L = REST.size,
    n = Math.max(1, Math.min(180, Math.round(S.n * REST.scale)));
  const sc = Math.cbrt((Math.max(n, 6) * (REST.pack * L) ** 3) / 4.19),
    ext = REST.shape.map((e) => e * sc);
  const g = station(G, S, ext);
  if (!g) return null;
  const env = { footprints: feet(), flow, floor: (x, z) => G.top(x, z) };
  const spec = {
    ...REST.opt,
    across: viewAt(S.t).r,
    ...(S.calm || {}),
    count: n,
    length: L,
    extent: ext,
    duration: T,
    hz: HZ,
    seed: S.seed,
    center: g.at,
    facing: g.facing,
  };
  let sim = calmSchool(spec, env);
  for (let k = 0; k < 4 && !S.at && sim.shift > REST.most; k++) {
    const c = [g.at[0], g.at[1] - 0.35, g.at[2]];
    if (groundMax(G, c[0], c[2], ext[2]) > c[1] - ext[1] - 0.4) break;
    g.at = spec.center = c;
    g.path = () => c;
    sim = calmSchool(spec, env);
  }
  let j = gaps(sim, S.t);
  for (let k = 0; k < 2 && Math.min(j.gap, j.mateGap) < 0.33; k++) {
    spec.clearance = (spec.clearance ?? CALM.clearance) + 0.25;
    sim = calmSchool(spec, env);
    j = gaps(sim, S.t);
  }
  if (!S.at && (sim.shift > REST.most + 0.8 || Math.min(j.gap, j.mateGap) < 0.22)) return null;
  return { g, sim, j, seed: S.seed, bias: 0, rest: true };
}
