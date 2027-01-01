import * as W from '../layout.js';
import { makeHabitat } from './habitat.js';
import { airAt } from './air.js';
import { AIR } from './ext.js';
import { SPECIES } from './species.js';
import * as CAM from '../camera.js';
const { cameraAt } = CAM;

const SITES = W.SITES || [];
const staged = (t0, t1) =>
  SITES.filter((s) => (s.kind === 'flight' || s.kind === 'bask') && s.t0 < t1 - 0.25 && s.t1 > t0 + 0.25);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function stageCues(env, duration, heroes = []) {
  const cues = [],
    seen = [];
  let last = -1;
  for (let t = 0; t < duration; t += 0.2) {
    const c = cameraAt(t);
    if (c.shot === last) continue;
    last = c.shot;
    seen.push(t);
  }
  seen.push(duration);
  for (const s of SITES)
    if ((s.kind === 'flight' || s.kind === 'bask') && s.count !== 0 && s.t0 != null)
      cues.push({
        t: s.event ?? (s.t0 + s.t1) / 2,
        near: s.center,
        kind: s.kind === 'bask' ? 'bask' : 'fly',
        ...(s.species ? { species: s.species } : {}),
      });
  const cast = ['morpho', 'dryas', 'papilio', 'siproeta'];
  for (let i = 0; i + 1 < seen.length; i++) {
    for (const u of seen[i + 1] - seen[i] > 4 ? [0.3, 0.68] : [0.45]) {
      const t0 = seen[i],
        len = seen[i + 1] - t0,
        inWing = W.L.wz1 != null && cameraAt(t0 + len / 2).position[2] < W.L.wz1 - 2;
      if (inWing && u > 0.5) continue;
      const tm = t0 + len * (inWing ? 0.5 : u),
        c = cameraAt(tm);
      if (staged(t0, seen[i + 1]).length || (c.focusDistance || 9) < 3.6 || c.fovY < 0.55) continue;
      const d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
        l = Math.hypot(...d);
      let best = null,
        bs = 0;
      for (let r = 2.4; r <= 5; r += 0.4)
        for (const sx of u > 0.5 ? [0.1, 0.2, 0.3] : [-0.3, -0.2, -0.1, 0])
          for (const sy of [-0.08, 0.04, 0.12]) {
            const p = [
              c.position[0] + (d[0] / l) * r - (d[2] / l) * sx * r,
              c.position[1] + (d[1] / l) * r + sy * r,
              c.position[2] + (d[2] / l) * r + (d[0] / l) * sx * r,
            ];
            if (p[1] < (inWing ? 1.5 : 0.9) || p[1] > 2.6) continue;
            const cl = Math.min(1, env.clear(...p));
            if (cl < 0.3) continue;
            let vis = true;
            for (let q = 1.3; q < r; q += 0.25) {
              const u = q / r;
              if (
                env.clear(
                  c.position[0] + (p[0] - c.position[0]) * u,
                  c.position[1] + (p[1] - c.position[1]) * u,
                  c.position[2] + (p[2] - c.position[2]) * u,
                ) < 0.02
              ) {
                vis = false;
                break;
              }
            }
            if (!vis) continue;
            const s = cl * 0.5 + env.sun(...p) * 1.2 - r * 0.08;
            if (s > bs || !best) {
              bs = s;
              best = p;
            }
          }
      if (best)
        cues.push({
          t: tm,
          near: best,
          kind: 'fly',
          species: Math.max(
            0,
            SPECIES.findIndex((q) => (q.id === inWing ? 'papilio' : cast[cues.length % cast.length])),
          ),
        });
    }
  }
  for (const s of SITES)
    if (
      s.kind === 'perch' &&
      s.hero !== false &&
      !heroes.some((h) => h.landAt < s.t1 && h.leaveAt > s.t0) &&
      env.anchors.some((a) => dist(a.pos, s.center) < 0.35)
    )
      cues.push({ t: ((s.event ?? s.t0 + 1) + (s.leaveAt ?? s.t1 - 1)) / 2, near: s.center, kind: 'land' });
  return cues;
}

function tubes() {
  const o = [];
  for (const s of SITES) {
    if (!s.eye || s.hero === false || !(s.frameWidth < 3) || s.kind === 'gust') continue;
    const l = dist(s.eye, s.center);
    for (let q = 0.5; q < l - 0.2; q += 0.4)
      o.push({ center: s.eye.map((v, k) => v + ((s.center[k] - v) * q) / l), radius: 0.3 });
  }
  return o;
}

function clearViews(plan) {
  const o = new Float32Array(20),
    off0 = plan.flies.map(() => []),
    hosts = plan.hosts || [];
  let any = false;
  for (const s of SITES) {
    if (
      !['perch', 'drip', 'float', 'contact', 'event'].includes(s.kind) ||
      s.hero === false ||
      s.t0 == null ||
      !(s.frameWidth < 4.5)
    )
      continue;
    const tm = (s.t0 + s.t1) / 2,
      c = cameraAt(tm),
      own = s.kind === 'perch' && !hosts.length,
      sh = CAM.SHOTS?.[c.shot],
      t0 = sh ? sh.t0 : s.t0,
      t1 = sh ? sh.t1 : s.t1;
    const f = c.target.map((v, k) => v - c.position[k]),
      l = Math.hypot(...f) || 1,
      u = f.map((v) => v / l);
    const rl = Math.hypot(u[0], u[2]) || 1,
      R = [-u[2] / rl, 0, u[0] / rl],
      U = [-R[2] * u[1], R[2] * u[0] - R[0] * u[2], R[0] * u[1]],
      ty = Math.tan(c.fovY / 2) * 1.15;
    for (let i = 0; i < plan.flies.length; i++) {
      if (hosts.includes(i)) continue;
      if (own) {
        plan.sample(i, tm, o, 0);
        if (dist(o, s.center) < 0.6) continue;
      }
      for (let t = t0; t < t1; t += 0.2) {
        plan.sample(i, t, o, 0);
        const d = [o[0] - c.position[0], o[1] - c.position[1], o[2] - c.position[2]],
          dt = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2],
          z = dt(u);
        if (z > 0.2 && z < 14 && Math.abs(dt(R)) < z * ty * 1.78 && Math.abs(dt(U)) < z * ty) {
          off0[i].push([t0, t1]);
          any = true;
          break;
        }
      }
    }
  }
  if (!any) return;
  const raw = plan.sample.bind(plan);
  plan.away = off0;
  plan.sample = (i, t, out, off = 0) => {
    raw(i, t, out, off);
    for (const w of off0[i])
      if (t >= w[0] && t < w[1]) {
        out[off + 1] -= 60;
        break;
      }
  };
}

export function buildHabitat(engine, grid) {
  const parts = engine.parts || [];
  const perches = SITES.filter((s) => s.kind === 'perch');
  const avoid = (engine.sim?.focus || [])
    .filter((f) => f.radius <= 1.2 && !perches.some((s) => dist(s.center, f.center) < 1))
    .map((f) => ({ center: f.center, radius: f.radius }));
  const sites = SITES.filter((s) => !['gust', 'perch', 'flight', 'bask'].includes(s.kind)).map((s) => ({
    center: s.center,
    radius: Math.min(s.radius, 1),
  }));
  const lens = [];
  let wing = false;
  for (let t = 0; t < W.DURATION; t += 1) {
    const e = cameraAt(t).position;
    lens.push({ center: e, radius: 0.35 });
    if (W.L.wz1 != null && e[2] < W.L.wz1 - 2) wing = true;
  }
  const H = makeHabitat(
    parts,
    { rng: engine.rng('habitat'), sunDir: W.SUN_DIR, avoid: [...avoid, ...sites, ...lens, ...tubes()], lim: 0.3, wing },
    grid,
  );
  H.wind = (x, y, z, t) => airAt([x, y, z], t, AIR.list);
  return H;
}

export function addButterflies(engine, H, planFlights, makeButterflies, opts = {}) {
  const duration = W.DURATION,
    hero = [];
  const count = opts.count ?? SPECIES.reduce((a, s) => a + s.count, 0);
  const t0 = performance.now();
  const plan = planFlights({
    duration,
    seed: engine.seed,
    rng: engine.rng('flight'),
    count,
    species: SPECIES,
    env: H,
    hero,
    cues: opts.cues ?? stageCues(H, duration, hero),
  });
  clearViews(plan);
  const planMs = performance.now() - t0;
  const A = H.anchors,
    visits = plan.flies.map(() => []);
  for (const e of [...plan.events].sort((a, b) => a.t0 - b.t0)) {
    const V = visits[e.fly];
    if (!V || !(e.anchor >= 0) || !A[e.anchor]) continue;
    const l = V[V.length - 1];
    if (l && l.anchor === e.anchor && e.t0 < l.t1 + 0.3) l.t1 = Math.max(l.t1, e.t1);
    else V.push({ anchor: e.anchor, t0: e.t0, t1: e.t1 });
  }
  const attach = (i, t, o) => {
    o[3] = 0;
    for (const e of visits[i]) {
      if (t < e.t0 - 0.5 || t > e.t1 + 0.5) continue;
      const a = A[e.anchor];
      let w = Math.min(1, (t - e.t0 + 0.5) / 0.5, (e.t1 + 0.5 - t) / 0.5);
      w = w * w * (3 - 2 * w);
      o[0] = a.pos[0];
      o[1] = a.pos[1];
      o[2] = a.pos[2];
      o[3] = w;
      o.set(a.wind, 4);
      o.set(a.ip, 8);
      o.set(a.extra, 12);
      o[16] = a.uv[0];
      o[17] = a.uv[1];
      return;
    }
  };
  const rig = makeButterflies(
    engine,
    plan.flies.map((f, i) => ({ species: f.species, seed: ((i + 1) * 0.618034) % 1 })),
    { attach, ...opts.rig },
  );
  let now = 0;
  const away = (i, t) => !!plan.away?.[i].some((w) => t >= w[0] && t < w[1]);
  const smp = (i, t, out, off) =>
    plan.sample(i, Math.min(duration, Math.max(0, away(i, t) !== away(i, now) ? now : t)), out, off);
  const update = (t) => ((now = t), rig.update(smp, t, Math.max(0, t - 0.6 / 60)));
  update(0);
  const tmp = new Float32Array(20);
  return {
    plan,
    rig,
    planMs,
    update,
    dispose: () => rig.dispose?.(),
    positions(t) {
      const o = [];
      for (let i = 0; i < plan.flies.length; i++) {
        plan.sample(i, Math.min(duration, Math.max(0, t)), tmp, 0);
        o.push(tmp[0], tmp[1], tmp[2]);
      }
      return o;
    },
  };
}
