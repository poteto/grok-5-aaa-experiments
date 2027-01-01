import { sub, dot, cross, norm, clamp } from './util.js';

const ASPECT = 16 / 9;

export function makeViews(ctx) {
  const L = ctx.layout;
  const R = ctx.shared && ctx.shared.reef;
  const n = Math.max(24, Math.round(L.DURATION * 2));
  const views = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * L.DURATION;
    const c = L.cameraAt(t);
    const f = norm(sub(c.target, c.position)),
      r = norm(cross(f, [0, 1, 0])),
      u = cross(r, f);
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    views.push({ t, p: c.position.slice(), f, r, u, ty, tx: ty * ASPECT, dt: L.DURATION / n });
  }
  const project = (v, p) => {
    const d = sub(p, v.p),
      z = dot(d, v.f);
    const dist = Math.hypot(d[0], d[1], d[2]);
    if (z <= 0.05) return { x: 0, y: 0, z, dist, inside: false };
    const x = dot(d, v.r) / z / v.tx,
      y = dot(d, v.u) / z / v.ty;
    return { x, y, z, dist, inside: Math.abs(x) < 1 && Math.abs(y) < 1 };
  };
  const framed = (v, p, rad) => {
    const q = project(v, p);
    if (q.z <= 0.05) return 0;
    const ex = rad / (q.z * v.tx),
      ey = rad / (q.z * v.ty);
    const fx = clamp((1 + ex - Math.abs(q.x)) / (2 * ex), 0, 1);
    const fy = clamp((1 + ey - Math.abs(q.y)) / (2 * ey), 0, 1);
    return fx * fy;
  };
  const screenScale = (v, p) => {
    const q = project(v, p);
    return q.z <= 0.05 ? 0 : 1 / (2 * Math.max(q.dist, 0.5) * v.ty);
  };
  const q3 = [0, 0, 0];
  const clearLine = (p, cam) => {
    if (!R || typeof R.sdf !== 'function') return true;
    const d = sub(cam, p),
      L = Math.hypot(d[0], d[1], d[2]);
    const dx = d[0] / L,
      dy = d[1] / L,
      dz = d[2] / L;
    if (typeof R.raycast === 'function') {
      if (typeof R.substrateSdf !== 'function' || typeof R.coralSdf !== 'function')
        return !R.raycast([p[0] + dx * 0.03, p[1] + dy * 0.03, p[2] + dz * 0.03], [dx, dy, dz], L - 0.03);
      const ox = p[0] + dx * 0.03,
        oy = p[1] + dy * 0.03,
        oz = p[2] + dz * 0.03;
      let t = 0;
      for (let i = 0; i < 400 && t < L - 0.03; i++) {
        q3[0] = ox + dx * t;
        q3[1] = oy + dy * t;
        q3[2] = oz + dz * t;
        const s0 = R.substrateSdf(q3);
        if (s0 > 2.2) {
          t += s0 - 2.0;
          continue;
        }
        if (s0 < 0.01) return false;
        const s = Math.min(s0, R.coralSdf(q3));
        if (s < 0.01) return false;
        t += Math.max(s * 0.8, 0.02);
      }
      return true;
    }
    let t = 0.04;
    for (let i = 0; i < 160 && t < L; i++) {
      const s = R.sdf([p[0] + dx * t, p[1] + dy * t, p[2] + dz * t]);
      if (s < 0.012) return false;
      t += Math.max(s * 0.9, 0.03);
    }
    return true;
  };
  const survey = (center, rad, pts, o = {}) => {
    const step = o.step || 1;
    const per = [];
    let prom = 0,
      framedT = 0,
      visSum = 0,
      wSum = 0,
      distSum = 0;
    const dir = [0, 0, 0];
    for (let i = 0; i < n; i += step) {
      const v = views[i];
      const fr = framed(v, center, rad);
      if (fr <= 0) continue;
      const sc = screenScale(v, center) * rad * 2;
      let vis = 0,
        inside = 0;
      for (const p of pts) {
        if (!project(v, p).inside) continue;
        inside++;
        if (clearLine(p, v.p)) vis++;
      }
      const vf = vis / pts.length,
        inf = inside / pts.length;
      const w = v.dt * step * sc;
      prom += w * vf;
      framedT += v.dt * step * inf;
      visSum += w * vf;
      wSum += w * inf;
      const q = project(v, center);
      distSum += w * vf * q.dist;
      const d = norm(sub(v.p, center));
      for (let k = 0; k < 3; k++) dir[k] += d[k] * w * vf;
      per.push({ t: v.t, v, w: w * vf, vis: vf, framed: inf, x: q.x, y: q.y, dist: q.dist, scale: sc });
    }
    if (prom <= 0) {
      let best = views[0],
        bd = 1e9;
      for (const v of views) {
        const d = Math.hypot(...sub(v.p, center));
        if (d < bd) {
          bd = d;
          best = v;
        }
      }
      const d = norm(sub(best.p, center));
      for (let k = 0; k < 3; k++) dir[k] = d[k];
    }
    return {
      prom,
      framedT,
      visF: wSum > 0 ? visSum / wSum : 0,
      dist: prom > 0 ? distSum / prom : 0,
      dir: norm(dir),
      per,
    };
  };
  return { views, project, framed, screenScale, clearLine, survey, duration: L.DURATION };
}

export function pickHeroes(proms, o = {}) {
  const max = Math.max(0, ...proms);
  const floor = o.floor ?? 0.25,
    share = o.share ?? 0.4,
    cap = o.cap ?? 3;
  const order = proms.map((p, i) => i).sort((a, b) => proms[b] - proms[a]);
  const heroes = new Set();
  for (const i of order) {
    if (heroes.size >= cap) break;
    if (proms[i] >= floor && proms[i] >= max * share) heroes.add(i);
  }
  return heroes;
}
