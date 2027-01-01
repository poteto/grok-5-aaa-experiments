import { makeRng } from '../gen/kit.js';
import { Drops, fallTime } from '../gen/phys-drop.js';
import { DUR, WATER, GRAV } from '../gen/phys-env.js';
import * as plan from '../layout.js';

export function claimFalls(engine, streams) {
  const rng = makeRng(9187),
    D = new Drops(),
    src = [];
  const gap = (rate) => -Math.log(1 - rng() * 0.999) / rate;
  const crown = (t, x, y, z, n, up, out, r) => {
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.2832,
        u = up * (0.6 + 0.8 * rng()),
        o = out * (0.4 + rng());
      D.add(
        t + rng() * 0.03,
        fallTime(y + 0.004, u, y),
        x,
        y + 0.004,
        z,
        Math.cos(a) * o,
        u,
        Math.sin(a) * o,
        r * (0.7 + 0.8 * rng()),
        0.6 + 0.3 * rng(),
      );
    }
  };
  const sp = streams.find((s) => s.name === 'spout'),
    ov = streams.find((s) => s.name === 'overflow');
  if (sp) {
    const y1 = sp.to[1];
    for (let t = -0.6; t < DUR; t += gap(110)) {
      const s = sp.time * (0.4 + 0.5 * rng() ** 0.8),
        k = 0.92 + 0.14 * rng(),
        y = sp.from[1] + sp.v0[1] * s - 0.5 * GRAV * s * s,
        vy = (sp.v0[1] - GRAV * s) * 0.97;
      D.add(
        t,
        fallTime(y, vy, y1),
        sp.from[0] + sp.v0[0] * s,
        y,
        sp.from[2] + sp.v0[2] * s,
        sp.v0[0] * k + (rng() - 0.5) * 0.16,
        vy,
        sp.v0[2] * k + (rng() - 0.5) * 0.16,
        0.0014 + 0.0025 * rng() ** 2,
        0.7,
      );
    }
    for (let t = -0.5, last = -9; t < DUR; t += gap(28)) {
      const x = sp.to[0] + (rng() - 0.5) * 0.03,
        z = sp.to[2] + (rng() - 0.5) * 0.03;
      crown(t, x, y1, z, 3 + ((rng() * 4) | 0), 0.85, 0.4, 0.0015);
      if (t - last > 0.8) {
        last = t;
        D.hit(t, x, y1, z, 0.25 + 0.2 * rng());
      }
    }
  }
  const flow = plan.FONT_FLOW?.FONT_FLOW || plan.FONT_FLOW,
    lip = flow?.lips?.find((l) => l.id === 'overflow');
  if (lip?.pts?.length > 1)
    [lip.pts[0], lip.pts[lip.pts.length - 1]].forEach((p, i) => {
      const per = i ? 1.3 : 0.6,
        y = p[1] - 0.01,
        T = fallTime(y, 0, WATER),
        vx = ov.v0[0] * 0.25,
        vz = ov.v0[2] * 0.25,
        x = p[0] + vx * T,
        z = p[2] + vz * T;
      for (let t = -1 + rng() * per; t < DUR; t += per * (0.7 + 0.6 * rng())) {
        D.add(t, T, p[0], y, p[2], vx, 0, vz, 0.0028, 0.9);
        crown(t + T, x, WATER, z, 4, 0.6, 0.3, 0.0014);
      }
    });
  for (let t = -0.5; t < DUR; t += 0.8 + rng() * 0.3) src.push([t, ov.to[0], ov.to[2], 0.31 + 0.14 * rng()]);
  D.finish();
  D.max = Math.min(D.max, Math.max(1, D.peak));
  engine.fxOwns = { ...(engine.fxOwns || {}), falls: true };
  engine.fxFallImpacts = [...(engine.fxFallImpacts || []), ...src];
  return D;
}
export function withImpacts(D, t, list) {
  const out = list.slice(),
    I = D.I;
  for (let i = I.length - 5; i >= 0; i -= 5) {
    const age = t - I[i];
    if (age < 0) continue;
    if (age > 2.5) break;
    out.push({ x: I[i + 1], y: I[i + 2], z: I[i + 3], age, strength: I[i + 4] });
  }
  return out;
}

export function tipDribble(sim, amount = 1) {
  const bi = sim?.bodies?.findIndex((b) => b.name === 'hero-leaf') ?? -1,
    spills = sim?.info?.spills;
  if (bi < 0 || !spills?.length || !(amount > 0)) return null;
  const g = sim.bodies[bi].geometry,
    n = g.position.length / 3;
  let tip = 0;
  for (let i = 1; i < n; i++) if (g.uv[i * 2 + 1] > g.uv[tip * 2 + 1]) tip = i;
  const P = new Float32Array(n * 3),
    rng = makeRng(5521),
    D = new Drops(),
    c = sim.focus?.find((f) => f.name === 'hero-leaf')?.center;
  let k = 0;
  for (let t = -0.4; t < DUR; t += (0.06 + 0.16 * rng() ** 1.5) / amount) {
    if (spills.some((s) => t > s - 0.05 && t < s + 0.75)) continue;
    sim.deform(bi, Math.max(t, 0), P);
    const x = P[tip * 3],
      y = P[tip * 3 + 1] - 0.004,
      z = P[tip * 3 + 2];
    let ox = c ? x - c[0] : 0,
      oz = c ? z - c[2] : 0;
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol;
    oz /= ol;
    const v = 0.08 + 0.12 * rng(),
      burst = rng() < 0.3 ? 2 + ((rng() * 3) | 0) : 1;
    for (let j = 0; j < burst; j++) {
      const vx = ox * v + (rng() - 0.5) * 0.04,
        vz = oz * v + (rng() - 0.5) * 0.04,
        vy = -0.1,
        T = fallTime(y, vy, WATER);
      D.add(t + j * 0.02, T, x, y, z, vx, vy, vz, (burst > 1 ? 0.0022 : 0.0028) + 0.001 * rng(), 1);
      if (!j && k++ % 2 === 0) D.hit(t + T, x + vx * T, WATER, z + vz * T, 0.45);
    }
  }
  D.finish();
  D.max = Math.max(1, D.peak);
  return D;
}
