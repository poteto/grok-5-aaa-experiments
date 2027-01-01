import { TAU, clamp, norm } from './util.js';
import { heightPatch } from '../core/place.js';

export function crownSamples(x, y, z, o, N = 12) {
  const pts = [];
  for (let k = 0; k < N; k++) {
    const a = k * 2.39996,
      q = Math.sqrt((k + 0.5) / N);
    pts.push([x + Math.cos(a) * q * o.crownR, y + o.H + o.crownH * (1 - q * q * 0.8), z + Math.sin(a) * q * o.crownR]);
  }
  return pts;
}

export function mantaGapEstimate(place, x, y, z, o) {
  if (!place.mantaDist) return 6;
  const reach = Math.hypot(o.crownR * 1.1, o.H + o.crownH * 1.2);
  const allow = Math.min(reach * 0.6, 1.0) + 0.2;
  const c = [x, y + o.H + o.crownH * 0.5, z];
  const dc = place.mantaDist(c);
  if (dc - reach - allow > 1.3) return Math.min(6, dc - reach - allow);
  let gap = 6;
  for (const p of crownSamples(x, y, z, { ...o, crownR: o.crownR * 1.1, crownH: o.crownH * 1.2 }, 10)) {
    const r = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
    gap = Math.min(gap, place.mantaDist(p) - Math.min(r * 0.6, 1.0) - 0.2);
  }
  return gap;
}

export function makeGround(ctx, place, x, z, half) {
  const R = ctx.shared && ctx.shared.reef;
  const h = heightPatch(place, x, z, half, 0.04);
  const coral = R && typeof R.coralSdf === 'function' ? (p) => R.coralSdf(p) : () => 9;
  const surf = (px, pz) => (R && typeof R.surfaceAt === 'function' ? R.surfaceAt(px, pz) : null);
  return { h, coral, surf, hasReef: !!R };
}

const RING = 10;
const RC = [],
  RS = [];
for (let k = 0; k < RING; k++) {
  RC.push(Math.cos((k / RING) * TAU + 0.3));
  RS.push(Math.sin((k / RING) * TAU + 0.3));
}

export function fitGround(G, x, z, r) {
  const S = [[0, 0, G.h(x, z), 0]];
  for (const [f, n] of [
    [0.35, 6],
    [0.7, RING],
    [1.0, RING],
  ]) {
    for (let k = 0; k < n; k++) {
      const c = n === RING ? RC[k] : Math.cos((k / n) * TAU),
        s = n === RING ? RS[k] : Math.sin((k / n) * TAU);
      S.push([c * r * f, s * r * f, G.h(x + c * r * f, z + s * r * f), f]);
    }
  }
  let y0 = 0,
    gx = 0,
    gz = 0;
  for (let pass = 0; pass < 2; pass++) {
    let sw = 0,
      sx = 0,
      sz = 0,
      sy = 0,
      sxx = 0,
      szz = 0,
      sxz = 0,
      sxy = 0,
      szy = 0;
    for (const [dx, dz, y] of S) {
      let w = 1;
      if (pass) {
        const e = Math.abs(y - (y0 + gx * dx + gz * dz));
        w = 1 / (1 + (e / (0.25 * r)) ** 2);
      }
      sw += w;
      sx += w * dx;
      sz += w * dz;
      sy += w * y;
      sxx += w * dx * dx;
      szz += w * dz * dz;
      sxz += w * dx * dz;
      sxy += w * dx * y;
      szy += w * dz * y;
    }
    const mx = sx / sw,
      mz = sz / sw,
      my = sy / sw;
    const a = sxx / sw - mx * mx,
      b = sxz / sw - mx * mz,
      c = szz / sw - mz * mz,
      u = sxy / sw - mx * my,
      v = szy / sw - mz * my;
    const det = a * c - b * b || 1e-9;
    gx = (u * c - v * b) / det;
    gz = (v * a - u * b) / det;
    y0 = my - gx * mx - gz * mz;
  }
  let inner = 0,
    ni = 0,
    outer = 0,
    no = 0,
    ss = 0,
    drop = 0,
    rise = 0;
  const res = [];
  for (const [dx, dz, y, f] of S) {
    const e = y - (y0 + gx * dx + gz * dz);
    if (f < 0.5) {
      inner += e;
      ni++;
    } else if (f > 0.9) {
      outer += e;
      no++;
      res.push(e);
    }
    ss += e * e;
    drop = Math.max(drop, -e);
    rise = Math.max(rise, e);
  }
  let crev = 0;
  const mid = inner / ni;
  for (let k = 0; k < RING / 2; k++) crev = Math.max(crev, Math.min(res[k], res[k + RING / 2]) - mid);
  return {
    y0,
    gx,
    gz,
    n: norm([-gx, 1, -gz]),
    slope: Math.atan(Math.hypot(gx, gz)),
    hollow: outer / no - mid,
    crevice: crev,
    rough: Math.sqrt(ss / S.length),
    drop,
    rise,
  };
}

export function findSeat(ctx, place, V, G, anchor, o) {
  const span = o.span ?? 0.55;
  const r = o.Rd;
  const face = o.face || null;
  const evaluate = (x, z) => {
    const F = fitGround(G, x, z, r * 0.95);
    const y = F.y0;
    let pen = 0;
    pen += (Math.max(0, F.drop - 0.15 * r) / r) * 4.0 + (Math.max(0, F.rise - 0.3 * r) / r) * 3.0;
    pen += (Math.max(0, F.rough - 0.12 * r) / r) * 4.0;
    pen += Math.max(0, F.slope - 0.6) * 3.0;
    let coral = 0;
    if (G.hasReef) {
      const c0 = G.coral([x, y + o.H + o.crownH * 0.5, z]);
      if (c0 < r * 0.6) coral += clamp((r * 0.6 - c0) / (r * 0.6), 0, 1) * 3;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU,
          dx = Math.cos(a) * r * 0.95,
          dz = Math.sin(a) * r * 0.95;
        const c = G.coral([x + dx, y + F.gx * dx + F.gz * dz + o.H + o.crownH * 0.4, z + dz]);
        if (c < 0.06) coral += clamp((0.06 - c) / 0.1, 0, 1) * 0.6;
      }
    }
    for (const ot of o.others || []) if (Math.hypot(ot.x - x, ot.z - z) < ot.r + o.crownR * 0.85) pen += 6;
    const center = [x, y + o.H + o.crownH * 0.5, z];
    const manta = mantaGapEstimate(place, x, y, z, o);
    if (manta < 1.1) pen += 6 + (1.1 - manta) * 20;
    if (place.camClear && !place.camClear(center, o.crownR)) pen += 6;
    const moved = Math.hypot(x - anchor.x, z - anchor.z);
    const tuck = clamp(Math.max(F.hollow, F.crevice * 0.7) / r, -0.2, 0.25);
    let merit = -pen - coral * 0.5 - moved * 0.5 + tuck * 3.0;
    if (face) merit += (F.n[0] * face[0] + F.n[2] * face[2]) * 1.2;
    return { x, z, y, fit: F, base: merit, merit, overlap: coral, pen, moved, manta, visF: 0, prom: 0, framedT: 0 };
  };
  const look = (e) => {
    const pts = crownSamples(e.x, e.y, e.z, o, 6).map((p) => [
      p[0],
      p[1] + e.fit.gx * (p[0] - e.x) + e.fit.gz * (p[2] - e.z),
      p[2],
    ]);
    const S = V.survey([e.x, e.y + o.H + o.crownH * 0.5, e.z], o.crownR, pts, { step: o.viewStep || 3 });
    e.visF = S.visF;
    e.prom = S.prom;
    e.framedT = S.framedT;
    return e;
  };
  const home = evaluate(anchor.x, anchor.z);
  const cands = [];
  const st = 0.11,
    nS = Math.floor(span / st + 1e-6);
  for (let iz = -nS; iz <= nS; iz++)
    for (let ix = -nS; ix <= nS; ix++) {
      const dx = ix * st,
        dz = iz * st;
      if ((!ix && !iz) || Math.hypot(dx, dz) > span + 1e-6) continue;
      cands.push(evaluate(anchor.x + dx, anchor.z + dz));
    }
  cands.sort((a, b) => b.base - a.base);
  const pick = [];
  for (const c of cands) {
    if (pick.length >= (o.unseen ? 4 : (o.visCands ?? 8))) break;
    if (pick.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 0.15)) continue;
    const s = G.surf(c.x, c.z);
    if (s && s.kind === 'sand') continue;
    pick.push(c);
  }
  if (o.unseen) return pick[0] && pick[0].base > home.base + 0.05 ? pick[0] : home;
  look(home);
  for (const c of pick) look(c);
  const ref = Math.max(home.prom, ...pick.map((c) => c.prom), 0.2);
  let best = home;
  home.merit = home.base + (home.prom / ref) * 1.6;
  for (const c of pick) {
    c.merit = c.base + (c.prom / ref) * 1.6;
    if (c.merit > best.merit + 0.03) best = c;
  }
  return best;
}
