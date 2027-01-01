import { makeRng } from '../../engine/rng.js';
import { mix, clamp, smoothstep, norm } from '../../engine/math.js';
const CH = 13;
import { SLICE as T, sliceManta, viewAt, project, inView, approach, tdiff, wrapT, onRoute } from './route.js';
import { SURGE, AXIS } from './surge.js';
import { mantaSkin, bodyAt, bodiesAt, companions, companionAt, companionSkin } from './manta-body.js';
import { plan, SPECIES as NAMES } from './staging.js';
import { simulateSwimmers } from './core/swimmers.js';
import { bakeSchool, schoolOptions } from './core/schools.js';
import { restShoal } from './rest.js';
import { easeGuide, LEAN } from './level.js';

const HZ = 8,
  K = Math.round(T * HZ),
  DT = 1 / HZ;
const wk = (k) => ((k % K) + K) % K;
const M = [];
const fillM = () => {
  M.length = 0;
  for (let k = 0; k < K; k++) {
    const m = sliceManta(k / HZ),
      f = norm([m.forward[0], 0, m.forward[2]]);
    M.push({ p: m.position, fx: f[0], fz: f[2] });
  }
};
fillM();
onRoute(fillM);
export const flow = (x, y, z, t, o) => SURGE.velAt(x, y, z, t, o || [0, 0, 0]);

function circuit(W) {
  const n = W.length,
    out = [],
    acc = [0],
    S = 24;
  for (let i = 0; i < n * S; i++) {
    const j = Math.floor(i / S),
      u = (i % S) / S,
      g = (k) => W[(j + k + n) % n],
      a = g(-1),
      b = g(0),
      c = g(1),
      d = g(2);
    out.push(
      [0, 1, 2].map(
        (e) =>
          0.5 *
          (2 * b[e] +
            (c[e] - a[e]) * u +
            (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * u * u +
            (3 * b[e] - a[e] - 3 * c[e] + d[e]) * u * u * u),
      ),
    );
    if (i) acc.push(acc[i - 1] + Math.hypot(...out[i].map((v, e) => v - out[i - 1][e])));
  }
  const N = out.length,
    len = acc[N - 1] + Math.hypot(...out[0].map((v, e) => v - out[N - 1][e]));
  const R = 256,
    E2 = [];
  let k = 0;
  out.push(out[0]);
  acc.push(len);
  for (let i = 0; i < R; i++) {
    const l = (i / R) * len;
    while (acc[k + 1] < l) k++;
    const w = (l - acc[k]) / (acc[k + 1] - acc[k]);
    E2.push(out[k].map((v, e) => mix(v, out[k + 1][e], w)));
  }
  return {
    len,
    at(l) {
      const x = ((((l / len) % 1) + 1) % 1) * R,
        i = Math.floor(x) % R,
        w = x - Math.floor(x),
        a = E2[i],
        b = E2[(i + 1) % R];
      return [mix(a[0], b[0], w), mix(a[1], b[1], w), mix(a[2], b[2], w)];
    },
  };
}

function paceFor(len, v = 1.1) {
  const extra = len - v * T,
    at = (d) => {
      const w = smoothstep(7, 13, Math.abs(d));
      return Math.sign(d) * Math.max(0, Math.abs(d) - 7) * w;
    };
  const k = extra / (2 * at(T / 2));
  return (d) => v * d + k * at(d);
}

const SIM = {
  flowCell: 3,
  floorCell: 0.75,
  cavityHeight: 0.35,
  lookahead: 2.0,
  irregularity: 1.4,
  clumps: 1.3,
  closeBehind: 1.1,
  rimPack: 1.3,
};

export function guide(G, S) {
  const t0 = S.t,
    m = sliceManta(t0),
    f = norm([m.forward[0], 0, m.forward[2]]),
    V0 = viewAt(t0);
  const c = [m.position[0], m.position[1] + (S.dy || 0), m.position[2]];
  if (S.path) return { path: S.path, v: S.speed ?? 1.1, cr: S.cross };
  let best = null;
  const top = (x, z, y) => [
    x,
    Math.max(
      y,
      G.top(x, z) + 1.6,
      G.top(x + 1.2, z) + 1.5,
      G.top(x - 1.2, z) + 1.5,
      G.top(x, z + 1.2) + 1.5,
      G.top(x, z - 1.2) + 1.5,
    ),
    z,
  ];
  const lim = (x) => clamp(x, -13, 13);
  for (let h = 0; h < 48 && (h < 24 || !best || best.relaxed); h++) {
    const relaxed = h >= 24,
      a = ((h % 24) / 24) * Math.PI * 2,
      dx = Math.cos(a),
      dz = Math.sin(a),
      cr = (Math.acos(clamp(-(dx * f[0] + dz * f[2]), -1, 1)) * 180) / Math.PI;
    if (!relaxed && (Math.abs(cr - S.cross) > 40 || cr > 115)) continue;
    const across = Math.abs(dx * V0.r[0] + dz * V0.r[2]);
    if (across < (relaxed ? 0.3 : 0.8)) continue;
    const cand = [];
    for (const side of [1, -1])
      for (const wid of [4, 7, 10])
        for (const reach of [5, 8]) {
          const q = (k) => top(lim(c[0] + dx * k), c[2] + dz * k, c[1] - 0.05 * Math.abs(k));
          const A = q(reach),
            B = q(-reach),
            o = (k, w) =>
              top(lim(c[0] + dx * k - dz * side * w), clamp(c[2] + dz * k + dx * side * w, -25, 14.5), c[1] - 0.6);
          cand.push([
            c,
            q(reach / 2),
            A,
            o(reach * 1.15, wid * 0.5),
            o(reach * 0.8, wid),
            o(0, wid * 1.1),
            o(-reach * 0.8, wid),
            o(-reach * 1.15, wid * 0.5),
            B,
            q(-reach / 2),
          ]);
        }
    if (Math.abs(dx) > 0.6)
      for (const wide of [7, 10, 13])
        for (const [back, pull] of [
          [13, 0],
          [14, 3],
          [14, -2],
        ]) {
          const sg = Math.sign(dx),
            q = (k) => top(c[0] + dx * k, c[2] + dz * k + pull * 0.15, c[1] - 0.05 * Math.abs(k));
          const out = (k) =>
              top(lim(c[0] + sg * k * wide), Math.min(back - 5, c[2] + dz * k * wide * 0.5 + pull), c[1] - 0.5),
            A = out(1),
            B = out(-1);
          cand.push([
            c,
            q(3.5),
            A,
            top(A[0], mix(A[2], back, 0.6), c[1] - 0.8),
            top(mix(A[0], B[0], 0.5), back, c[1] - 1),
            top(B[0], mix(B[2], back, 0.6), c[1] - 0.8),
            B,
            q(-3),
          ]);
        }
    for (const W of cand) {
      const circ = circuit(W);
      const v = clamp(circ.len / T, 0.9, 1.2);
      if (circ.len / T > 1.8 || circ.len / T < 0.75 * v) continue;
      const pace = paceFor(circ.len, v);
      let rough = 0;
      for (const d of [-4.5, -3, 3, 4.5]) {
        const p = circ.at(d),
          e = (p[0] - c[0]) * -dz + (p[2] - c[2]) * dx;
        rough += Math.abs(e) * 2 + Math.max(0, Math.abs(p[1] - c[1]) - 0.8) * 1.5;
      }
      if (rough > 20) continue;
      let linger = 0,
        near = 0,
        clash = 0,
        low = 0,
        close = 0,
        bend = 0;
      for (let i = 0; i < Math.round(T); i++) {
        const dt = i < Math.round(T) / 2 ? i : i - Math.round(T),
          p = circ.at(pace(dt)),
          s = t0 + dt,
          ce = viewAt(s).p;
        for (let e = 0; e < 6; e++)
          low = Math.max(low, G.top(p[0] + Math.cos(e) * 1.5, p[2] + Math.sin(e) * 1.5) + 1.0 - p[1]);
        if (Math.hypot(p[0] - ce[0], p[1] - ce[1], p[2] - ce[2]) < (project(s, p)[2] > 0.5 ? 6.5 : 5)) close++;
        const p1 = circ.at(pace(dt + 1.5)),
          p0 = circ.at(pace(dt - 1.5)),
          ax = p[0] - p0[0],
          az = p[2] - p0[2],
          bx = p1[0] - p[0],
          bz = p1[2] - p[2];
        bend = Math.max(bend, 1 - (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1));
        const pr = project(s, p);
        if (pr[2] > 0.5 && Math.abs(pr[0]) < 0.8 && pr[1] > 0.8 && pr[1] < 1.5) linger += 2;
        if (Math.abs(dt) <= 2) near += pr[2] > 1 && Math.abs(pr[0]) < 0.85 && Math.abs(pr[1]) < 0.8 ? 1 : 0;
        else if (
          Math.abs(dt) > 4 &&
          pr[2] > 0.5 &&
          Math.abs(pr[0]) < 1 + 2 / pr[2] &&
          Math.abs(pr[1]) < 1 + 2.5 / pr[2]
        )
          linger += pr[2] > 16 ? 0.6 : pr[2] < 10 ? 2.5 : 1;
        if (Math.abs(dt) > 6) {
          const mm = viewAt(s).m;
          if (Math.hypot(mm[0] - p[0], mm[1] - p[1], mm[2] - p[2]) < 5) clash++;
        }
      }
      const sc =
        near * 3 -
        rough * 2 -
        linger * 2 -
        low * 8 -
        close * 8 -
        clash * 3 -
        6 * Math.max(0, bend - 0.8) -
        12 * (1 - across) -
        0.3 * Math.abs(cr - S.cross) -
        8 * Math.max(0, circ.len / T - 1.2);
      if (!best || sc > best.sc) best = { relaxed, sc, v, circ, pace, linger, low, close, cr, bend };
    }
  }
  if (!best) return null;
  best.path = (s) => best.circ.at(best.pace(tdiff(t0, s)));
  return best;
}

function skinNear(t0) {
  const out = [];
  for (let d = -3; d <= 3; d += 0.5) out.push([wrapT(t0 + d), mantaSkin(wrapT(t0 + d)), bodyAt(t0 + d)]);
  return out;
}

export function sieve(sim, t0, skin = skinNear(t0), want = 0.5) {
  const o = new Float64Array(12),
    r = { up: 0, down: 0, left: 0, right: 0, gap: 9, cover: 0, near: 0, mateGap: 9 };
  const W = skin.map(([t, pts, b]) => {
    const q = project(t, b.pos);
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (let k = 0; k < pts.length; k += 3) {
      const e = project(t, [pts[k], pts[k + 1], pts[k + 2]]);
      x0 = Math.min(x0, e[0]);
      x1 = Math.max(x1, e[0]);
      y0 = Math.min(y0, e[1]);
      y1 = Math.max(y1, e[1]);
    }
    return { t, pts, b, q, x0, x1, y0, y1 };
  });
  for (let c = 0; c < companions(); c++)
    for (let d = -4; d <= 6; d += 0.5) {
      const t = wrapT(t0 + d),
        q = companionAt(c, t).pos;
      let pts = null;
      for (let i = 0; i < sim.count; i++) {
        sim.sample(i, t, o);
        if (Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) > 2.6) continue;
        pts ||= companionSkin(c, t);
        for (let k = 0; k < pts.length; k += 3)
          r.mateGap = Math.min(r.mateGap, Math.hypot(o[0] - pts[k], o[1] - pts[k + 1], o[2] - pts[k + 2]));
      }
    }
  for (let i = 0; i < sim.count; i++) {
    let bd = 1e9,
      bu = 0,
      bl = 0;
    for (const w of W) {
      const { t, pts, b, q } = w;
      sim.sample(i, t, o);
      const x = o[0] - b.pos[0],
        y = o[1] - b.pos[1],
        z = o[2] - b.pos[2],
        dist = Math.hypot(x, y, z);
      if (dist < bd) {
        bd = dist;
        bu = x * b.up[0] + y * b.up[1] + z * b.up[2];
        bl = x * b.fwd[2] - z * b.fwd[0];
      }
      if (dist < 3.6)
        for (let k = 0; k < pts.length; k += 3) {
          const d = Math.hypot(o[0] - pts[k], o[1] - pts[k + 1], o[2] - pts[k + 2]);
          if (d < r.gap) r.gap = d;
        }
      if (Math.abs(tdiff(t0, t)) <= 1) {
        const e = project(t, o),
          mx = (w.x0 + w.x1) / 2,
          my = (w.y0 + w.y1) / 2,
          hx = (w.x1 - w.x0) / 2,
          hy = (w.y1 - w.y0) / 2;
        if (((e[0] - mx) / hx) ** 2 + ((e[1] - my) / hy) ** 2 < 0.8) r.cover += 0.2;
        r.near +=
          0.2 *
          Math.exp(
            (-Math.hypot((e[0] - q[0]) * 1.78, e[1] - q[1]) * q[2] * ((0.466 * viewAt(t).ty) / 0.4663076581549986)) /
              2.5,
          );
      }
    }
    r[bu > 0 ? 'up' : 'down']++;
    r[bl > 0 ? 'left' : 'right']++;
  }
  const n = sim.count;
  r.merit =
    1.5 -
    4 * Math.abs(r.up / n - want) +
    2 * (r.near / n) -
    5 * (r.cover / n) +
    Math.min(r.gap, 0.6) * 1.5 -
    10 * Math.max(0, 0.4 - r.mateGap);
  return r;
}

const TRIES = 4;
const bakeOne = (G, S, g, seed, sideBias) =>
  bakeSchool(
    {
      ...SIM,
      extent: schoolOptions({ count: S.n, length: S.cast[1], looseness: S.opt.looseness }).extent.map(
        (e, i) => e * (S.shape || [1.3, 0.7, 0.9])[i],
      ),
      ...S.opt,
      sideBias,
      count: S.n,
      length: S.cast[1],
      path: g.path,
      speed: g.v,
      duration: T,
      loop: true,
      hz: 8,
      seed,
      seamLead: true,
    },
    { body: bodiesAt, floor: (x, z) => G.top(x, z), ceiling: 0, flow },
  );

export function chooseBake(G, S0) {
  let S = S0;
  const g0 = guide(G, S),
    want = S.share ?? 0.5;
  if (!S.path && (S.at || (g0 && NAMES[S.cast[0]] === 'snapper' && !S.cruise))) {
    const r = restShoal(G, S, flow);
    if (r) return { ...r, claim: g0?.path };
  }
  if (!g0) return null;
  const g = easeGuide(G, S, g0) || g0;
  if (g !== g0) S = { ...S, opt: { ...LEAN, ...S.opt } };
  const skin = skinNear(S.t);
  let best = null,
    bias = S.bias ?? 0;
  for (let k = 0; k < TRIES; k++) {
    const seed = S.seed + k,
      sim = bakeOne(G, S, g, seed, bias),
      j = sieve(sim, S.t, skin, want);
    if (!best || j.merit > best.j.merit) best = { g, sim, j, seed, bias, claim: g !== g0 ? g0.path : null };
    bias = clamp(bias + (want - j.up / sim.count) * 1.6, -1, 1);
    if (j.merit > 2.9) break;
  }
  return best;
}

export function makeResidents(G, info, avoid = []) {
  const rng = makeRng(4711),
    look = makeRng(77),
    fish = [],
    schools = [];
  info.encounters = [];
  plan.schools.forEach((S, k) => {
    const c = chooseBake(G, S);
    if (!c) return;
    const { g, sim, j, seed, bias: b2 } = c;
    schools.push({ S, g, sim, j, seed, bias: b2, claim: c.claim, rest: !!c.rest });
    info.encounters.push({
      t: S.t,
      sp: NAMES[S.cast[0]],
      n: sim.count,
      cross: Math.round(g.cr),
      seed,
      bias: +b2.toFixed(2),
      ...(c.rest ? { mode: 'hold' } : c.claim ? { eased: true } : {}),
      up: j.up,
      down: j.down,
      left: j.left,
      right: j.right,
      gap: +j.gap.toFixed(2),
    });
    const src = look;
    const spare = makeRng(900 + k);
    for (let i = 0; i < sim.count; i++) {
      const r = c.rest && i >= S.n ? spare : src;
      fish.push({
        g: k,
        kind: 'school',
        t: S.t,
        sp: S.cast[0],
        L: sim.lengths[i],
        v: mix(S.cast[2], S.cast[3], r.next()),
        seed: r.next(),
        sim,
        i,
        rest: !!c.rest,
      });
    }
    if (c.rest)
      for (let i = sim.count; i < S.n; i++) {
        look.next();
        look.next();
      }
  });
  const cands = [],
    heads = [];
  for (let i = 0; i < (plan.noCoverFish ? 0 : 3000); i++) {
    const x = rng.range(-9, 10),
      z = rng.range(-12, 9),
      y = G.top(x, z);
    if (G.sand(x, z) > 0.4 && y - G.bed(x, z) < 0.2) continue;
    const p = [x, y + 0.9, z],
      a = approach(p);
    if (a.d > 4.3 || a.d < 1.8) continue;
    const top = [x, y + 1.6, z];
    if (!inView(a.t - 3, top, 0.8) || !inView(a.t, top, 0.8) || !inView(a.t, [x, y + 0.5, z], 0.9)) continue;
    const e = viewAt(a.t).p,
      l = Math.hypot(x - e[0], z - e[2]);
    let back = 0;
    for (const m of [1.5, 3, 5]) {
      const q = 1 + m / l;
      if (G.top(e[0] + (x - e[0]) * q, e[2] + (z - e[2]) * q) > e[1] + (top[1] - e[1]) * q) back = 1;
    }
    if (avoid.some((q) => Math.hypot(x - q[1], z - q[3]) < 2)) continue;
    let close = false;
    for (let t = 0; t < T && !close; t += 2) {
      const q = project(t, [x, y + 1.2, z]);
      close = q[2] > 0.5 && q[2] < 5.5 && Math.abs(q[0]) < 1.2 && Math.abs(q[1]) < 1.2;
    }
    if (close) continue;
    cands.push({
      x,
      y,
      z,
      a,
      sc:
        back * 4 +
        Math.abs(project(a.t, top)[0]) * 2 +
        project(a.t, p)[2] * 0.7 +
        a.d * 0.6 +
        (y - G.bed(x, z) > 0.2 ? -0.8 : 0),
    });
  }
  for (const w0 of plan.reefTimes) {
    let b = null;
    for (const c of cands) {
      const dt = Math.abs(tdiff(w0 + 1.5, c.a.t));
      if (dt > 4.5 || heads.some((h) => Math.hypot(h.x - c.x, h.z - c.z) < 3)) continue;
      const s = c.sc + dt * 0.7;
      if (!b || s < b.s) b = { ...c, s };
    }
    if (b) heads.push(b);
  }
  heads.forEach((h, j) => {
    const [sp, l0, l1, v0, v1] = plan.reefCasts[j % plan.reefCasts.length];
    for (let i = 0; i < 20; i++) {
      const a = rng.range(0, 6.3),
        d = rng.range(0.1, 0.75),
        x = h.x + Math.cos(a) * d,
        z = h.z + Math.sin(a) * d,
        y = Math.min(G.top(x, z), h.y + 0.5);
      const s2 = 0.35,
        sx = h.x + (x - h.x) * s2 + 0.1,
        sz = h.z + (z - h.z) * s2;
      const home = [x, Math.max(y, h.y) + Math.min(rng.range(0.7, 1.5), Math.max(0.7, h.a.d - 0.5)), z];
      const shel = [sx + (rng.next() - 0.5) * 0.5, 0, sz + (rng.next() - 0.5) * 0.5];
      shel[1] = G.top(shel[0], shel[2]) + rng.range(0.1, 0.2);
      const L = rng.range(l0, l1);
      fish.push({
        g: 20 + j,
        kind: 'reef',
        t: h.a.t,
        sp,
        L,
        v: rng.range(v0, v1),
        seed: rng.next(),
        home,
        shel,
        near: h.a.d - 0.4,
        slack: 0.02,
        yaw: Math.atan2(-AXIS[0], -AXIS[1]) + rng.range(-0.5, 0.5),
      });
    }
  });
  info.heads = heads.map((h) =>
    [h.x, h.y, h.z, h.a.t, h.a.d, project(h.a.t, [h.x, h.y, h.z])[2]].map((v) => +v.toFixed(1)),
  );
  return { fish, heads, schools };
}

function reefField(G, centres) {
  const cell = 0.2,
    N = 28,
    q = [0, 0, 0],
    H = ((N - 1) * cell) / 2;
  const boxes = centres.map((c) => ({ o: [c[0] - H, c[1] - H, c[2] - H], A: new Float32Array(N * N * N).fill(NaN) }));
  const raw = (x, y, z) => {
    if (!G.reef.sdf) return y - G.top(x, z);
    q[0] = x;
    q[1] = y;
    q[2] = z;
    return G.reef.sdf(q);
  };
  const node = (B, i, j, k) => {
    const n = (k * N + j) * N + i;
    let v = B.A[n];
    if (v !== v) v = B.A[n] = clamp(raw(B.o[0] + i * cell, B.o[1] + j * cell, B.o[2] + k * cell), -1, 3);
    return v;
  };
  let last = boxes[0];
  return (x, y, z) => {
    const inside = (B) =>
      x > B.o[0] && y > B.o[1] && z > B.o[2] && x < B.o[0] + 2 * H && y < B.o[1] + 2 * H && z < B.o[2] + 2 * H;
    if (!inside(last)) {
      const B = boxes.find(inside);
      if (!B) return raw(x, y, z);
      last = B;
    }
    const B = last,
      fx = (x - B.o[0]) / cell,
      fy = (y - B.o[1]) / cell,
      fz = (z - B.o[2]) / cell,
      i = Math.min(N - 2, fx | 0),
      j = Math.min(N - 2, fy | 0),
      k = Math.min(N - 2, fz | 0),
      u = fx - i,
      v = fy - j,
      w = fz - k;
    const L = (c) =>
      mix(mix(node(B, i, j, c), node(B, i + 1, j, c), u), mix(node(B, i, j + 1, c), node(B, i + 1, j + 1, c), u), v);
    return mix(L(k), L(k + 1), w) - 0.08;
  };
}

export function movers() {
  const MV = M.map((m, k) => {
    const a = M[wk(k - 1)].p,
      b = M[wk(k + 1)].p;
    return [0, 1, 2].map((c) => ((b[c] - a[c]) * HZ) / 2);
  });
  const b0 = bodyAt(0),
    half = b0.radii ? b0.radii[0] * 0.6 : (1.1 * b0.span) / 3.6,
    r = b0.radii ? Math.min(1, Math.max(0.2, half * 0.8)) : (0.55 * b0.span) / 3.6;
  const OFF = [-half, 0, half];
  const moverAt = (id, t) => {
    const u = wrapT(t) * HZ,
      k = Math.floor(u) % K,
      q = u - Math.floor(u),
      a = M[k],
      b = M[(k + 1) % K].p,
      l = OFF[id];
    return {
      c: [
        a.p[0] + (b[0] - a.p[0]) * q - a.fz * l,
        a.p[1] + (b[1] - a.p[1]) * q,
        a.p[2] + (b[2] - a.p[2]) * q + a.fx * l,
      ],
      v: MV[k],
      r,
    };
  };
  const others = OFF.map((_, id) => ({ id, r })),
    nc = companions();
  if (!nc) return { others, moverAt };
  for (let c = 0; c < nc; c++) {
    const b = companionAt(c, 0),
      sp = b.span || b.radii[0] / 0.56;
    for (let j = 0; j < 3; j++) others.push({ id: 3 + 3 * c + j, r: (0.55 * sp) / 3.6 });
  }
  return {
    others,
    moverAt: (id, t) => {
      if (id < 3) return moverAt(id, t);
      const b = companionAt(Math.floor(id / 3) - 1, t),
        sp = b.span || b.radii[0] / 0.56,
        g = Math.hypot(b.fwd[0], b.fwd[2]) || 1,
        l = (((id % 3) - 1) * 1.1 * sp) / 3.6 / g;
      return { c: [b.pos[0] - b.fwd[2] * l, b.pos[1], b.pos[2] + b.fwd[0] * l], v: b.vel, r: (0.55 * sp) / 3.6 };
    },
  };
}

export function swim(specs, G, opt = {}) {
  const centres = [];
  for (const f of specs) {
    const c = f.home || f.pos || (typeof f.path === 'function' ? f.path(0) : null);
    if (c && centres.length < 64 && !centres.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < 1.8))
      centres.push([c[0], c[1] - 0.5, c[2]]);
  }
  const sdf = centres.length ? reefField(G, centres) : undefined;
  return simulateSwimmers(specs, {
    t0: -4,
    t1: T,
    hz: 16,
    seed: 3,
    loop: true,
    surfaceY: 0,
    flow,
    ...(sdf ? { sdf } : {}),
    ...movers(),
    ...opt,
  });
}

function simulate(list, G, info) {
  if (!list.length) return;
  const t0 = performance.now(),
    groups = new Map();
  for (const f of list) {
    const g = groups.get(f.g) || [0, 0, 0, 0];
    for (let c = 0; c < 3; c++) g[c] += f.home[c];
    g[1] -= 0.5;
    g[3]++;
    groups.set(f.g, g);
  }
  const sdf = reefField(
    G,
    [...groups.values()].map((g) => [g[0] / g[3], g[1] / g[3], g[2] / g[3]]),
  );
  const sdfNormal = (x, y, z, o) => {
    const e = 0.1,
      d = sdf(x, y, z);
    let a = sdf(x + e, y, z) - sdf(x - e, y, z),
      b = sdf(x, y + e, z) - sdf(x, y - e, z),
      c = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(a, b, c) || 1;
    o[0] = a / l;
    o[1] = b / l;
    o[2] = c / l;
    return d;
  };
  const n3 = [0, 0, 0],
    free = (p, r) => {
      const q = p.slice();
      for (let i = 0; i < 12; i++) {
        const d = sdfNormal(q[0], q[1], q[2], n3);
        if (d >= r) break;
        const st = Math.min(0.3, r - d + 0.02);
        if (Math.hypot(n3[0], n3[1], n3[2]) < 0.5) n3[1] = 1;
        q[0] += n3[0] * st;
        q[1] += n3[1] * st;
        q[2] += n3[2] * st;
      }
      return q;
    };
  const specs = list.map((f) => {
    const cl = Math.max(0.06, 0.4 * f.L),
      home = free(f.home, cl + 0.1);
    let shel = home.slice();
    for (let i = 1; i <= 16; i++) {
      const w = i / 16,
        p = [0, 1, 2].map((c) => mix(home[c], f.shel[c], w));
      if (sdf(p[0], p[1], p[2]) < cl + 0.06 + f.slack + 0.03) break;
      shel = p;
    }
    return {
      length: f.L,
      group: f.g,
      school: 0.5,
      home,
      shelter: shel,
      fleeDist: clamp(f.near + 0.3, 1.5, 3.8),
      shelterWait: 2,
      emerge: 4.5,
      clearance: cl,
      wander: 0.12,
      maxPitch: 0.8,
      heading: [Math.sin(f.yaw), 0, Math.cos(f.yaw)],
    };
  });
  const sim = simulateSwimmers(specs, {
    t0: -4,
    t1: T,
    hz: 16,
    seed: 3,
    loop: true,
    surfaceY: 0,
    flow,
    sdf,
    sdfNormal,
    ...movers(),
  });
  const o = new Float64Array(12);
  list.forEach((f, i) => {
    f.rec = new Float32Array(K * 12);
    f.goal = specs[i];
    for (let k = 0; k < K; k++) {
      sim.sample(i, k * DT, o);
      f.rec.set(o, k * 12);
    }
  });
  info.swimMs = Math.round(performance.now() - t0);
}

function adopt(schools, G, avoid) {
  const cands = [];
  if (!schools.tracks || !schools.groups || !G.reef.sdf) return cands;
  schools.tracks.forEach(({ track, start }, gi) => {
    const gr = schools.groups[gi] || {},
      id = String(gr.id || ''),
      d = track && track.data;
    if (!d || !track.length || track.keys !== K || id === 'wrasse' || id.startsWith('fusil') || gr.kind === 'jack')
      return;
    for (let i = 0; i < track.count; i++) {
      const sp = schools.species[start + i];
      if (sp === 7 || sp === 0 || sp === 4 || sp === 5 || sp >= 8) continue;
      const b = i * K * CH,
        p = [0, 0, 0];
      for (let k = 0; k < K; k += 16) for (let c = 0; c < 3; c++) p[c] += d[b + k * CH + c] / (K / 16);
      let near = 1e9,
        t = 0;
      for (let k = 0; k < K; k += 6) {
        const m = M[k].p,
          e = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
        if (e < near) {
          near = e;
          t = k * DT;
        }
      }
      if (near > 4.6 || !(inView(t - 2, p, 0.95) || inView(t, p, 0.95))) continue;
      const depth = project(t, p)[2];
      if (depth > 13 || depth < 4) continue;
      if (G.reef.sdf(p) < 0.2) continue;
      cands.push({ track, i, b, sp, p, near, depth });
    }
  });
  cands.sort((a, b) => a.depth - b.depth);
  const out = [],
    used = [];
  for (const c of cands) {
    if (used.length >= 10) break;
    if (
      c.taken ||
      used.some((u) => Math.hypot(u[0] - c.p[0], u[2] - c.p[2]) < 2.2) ||
      avoid.some((u) => Math.hypot(u[0] - c.p[0], u[2] - c.p[2]) < 1.5)
    )
      continue;
    const mine = cands
      .filter((e) => !e.taken && Math.hypot(e.p[0] - c.p[0], e.p[1] - c.p[1], e.p[2] - c.p[2]) < 1.3)
      .slice(0, 30);
    if (mine.length < 6) continue;
    const g = 60 + used.length;
    used.push(c.p);
    const low = Math.min(...mine.map((e) => e.near));
    for (const e of mine) {
      e.taken = true;
      const d = e.track.data,
        b = e.b;
      out.push({
        src: e,
        g,
        sp: e.sp,
        L: e.track.length[e.i],
        home: e.p,
        shel: [mix(e.p[0], c.p[0], 0.3), e.p[1] - 1.2, mix(e.p[2], c.p[2], 0.3)],
        near: low - 0.3,
        slack: 0.04,
        yaw: Math.atan2(d[b + 3], d[b + 5]),
      });
    }
  }
  return out;
}

export function simulateResidents(R, G, info = {}, schools = null) {
  const own = R.fish.filter((f) => f.kind === 'reef'),
    more = (R.adopted =
      schools && !plan.noCoverFish
        ? adopt(
            schools,
            G,
            R.heads.map((h) => [h.x, h.y, h.z]),
          )
        : []);
  simulate([...own, ...more], G, info);
  info.adopted = more.length;
  return R;
}

export function sampleFish(f, t, o) {
  if (f.sim) return f.sim.sample(f.i, t, o);
  if (f.rec) {
    const u = wrapT(t) * HZ,
      k = Math.floor(u) % K,
      w = u - Math.floor(u),
      a = k * 12,
      b = ((k + 1) % K) * 12;
    for (let c = 0; c < 12; c++) o[c] = mix(f.rec[a + c], f.rec[b + c], c === 9 ? 0 : w);
    return o;
  }
  const p = f.path(t),
    q = f.path(t + 0.1),
    d = f.fwd(t);
  o.set([
    p[0],
    p[1],
    p[2],
    d[0],
    d[1],
    d[2],
    0,
    1,
    0,
    (wrapT(t) / T) * Math.PI * 2 * Math.round(T * (4 - 4 * f.L)),
    0.5 + 0.5 * f.drive(t),
    Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 10,
  ]);
  return o;
}

export function clearTrack(track, ch = CH, G = null) {
  const nc = companions(),
    d = track && track.data,
    n = track && track.keys;
  if (!nc || !d || !n || !track.length) return 0;
  const W = Math.max(2, Math.round((1.6 * n) / T)),
    lift = new Float32Array(n);
  let moved = 0;
  for (let c = 0; c < nc; c++) {
    const F = Array.from({ length: n }, (_, k) => {
      const b = companionAt(c, (k / n) * T),
        f = norm(b.fwd),
        u = norm(b.up),
        r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
      return { p: b.pos, f, u, r, R: b.radii || [b.span * 0.52, b.span * 0.16, b.span * 0.34] };
    });
    for (let i = 0; i < track.count; i++) {
      const o = i * n * ch,
        m = 0.3 + 0.4 * track.length[i];
      let any = false,
        side = 0,
        at = 0;
      for (let pass = 0; pass < 2; pass++) {
        if (pass) {
          if (!any) break;
          lift.fill(0);
        }
        for (let k = 0; k < n; k++) {
          const q = o + k * ch,
            b = F[k],
            x = d[q] - b.p[0],
            y = d[q + 1] - b.p[1],
            z = d[q + 2] - b.p[2];
          if (x * x + y * y + z * z > 9) continue;
          const A = b.R[0] + m,
            H = b.R[1] + m,
            C = b.R[2] + m,
            lx = (x * b.r[0] + y * b.r[1] + z * b.r[2]) / A,
            ly = (x * b.u[0] + y * b.u[1] + z * b.u[2]) / H,
            lz = (x * b.f[0] + y * b.f[1] + z * b.f[2]) / C;
          const flat = lx * lx + lz * lz;
          if (flat + ly * ly >= 1) continue;
          if (!pass) {
            any = true;
            side += ly;
            at = q;
            continue;
          }
          const need = (side * Math.sqrt(1 - flat) - ly) * H;
          lift[k] = side * Math.max(0, side * need);
        }
        if (!pass && any) {
          side = side >= 0 ? 1 : -1;
          if (side < 0 && G && d[at + 1] - G.top(d[at], d[at + 2]) < 1.8) side = 1;
        }
      }
      if (!any) continue;
      moved++;
      const E = new Float32Array(n);
      for (let k = 0; k < n; k++)
        if (lift[k])
          for (let j = -W; j <= W; j++) {
            const kk = (k + j + n) % n,
              v = Math.abs(lift[k]) * (0.5 + 0.5 * Math.cos((Math.PI * j) / (W + 1)));
            if (v > E[kk]) E[kk] = v;
          }
      for (let k = 0; k < n; k++) {
        const q = o + k * ch;
        if (!E[k]) continue;
        const sl = (side * (E[(k + 1) % n] - E[(k + n - 1) % n]) * n) / (2 * T);
        d[q + 1] += side * E[k] * 1.05;
        const fy = d[q + 4] + clamp(0.25 * sl, -0.15, 0.15),
          l = Math.hypot(d[q + 3], fy, d[q + 5]) || 1;
        d[q + 3] /= l;
        d[q + 4] = fy / l;
        d[q + 5] /= l;
      }
    }
  }
  return moved;
}
