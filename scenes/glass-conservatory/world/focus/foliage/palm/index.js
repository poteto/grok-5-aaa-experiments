import { SHOTS } from '../../../shots.js';
import { Mesh, findFronds, samples, rebuild, copyRange, xfP, vec } from './frond.js';
const { sub, dot, cross, norm, mix3 } = vec;

export const QUOTA = { doorway: [32, 8], clearing: [20, 0] };

function camera(s, u) {
  const p = mix3(s.p0, s.p1, u),
    f = norm(sub(mix3(s.q0, s.q1, u), p)),
    r = norm(cross(f, [0, 1, 0])),
    up = cross(r, f);
  return (X) => {
    const d = sub(X, p),
      z = dot(d, f);
    return z < 0.2 ? null : [0.5 + ((dot(d, r) / z) * s.mm) / 36, 0.5 - ((dot(d, up) / z) * s.mm) / 20.25, z];
  };
}

function onScreen(cam, pts) {
  let x0 = 9,
    x1 = -9,
    y0 = 9,
    y1 = -9,
    n = 0,
    inside = 0;
  for (const p of pts) {
    const a = cam(p);
    if (!a) continue;
    n++;
    if (a[0] > 0 && a[0] < 1 && a[1] > 0 && a[1] < 1) inside++;
    x0 = Math.min(x0, a[0]);
    x1 = Math.max(x1, a[0]);
    y0 = Math.min(y0, a[1]);
    y1 = Math.max(y1, a[1]);
  }
  if (inside < 3) return 0;
  const w = Math.min(1, x1) - Math.max(0, x0),
    h = Math.min(1, y1) - Math.max(0, y0);
  return w > 0 && h > 0 ? w * h * (0.4 + (0.6 * inside) / pts.length) : 0;
}

const usable = (p) =>
  p.mat === 'leaf' &&
  !p.material &&
  !p.far &&
  !p.rig &&
  !p.skin &&
  p.geometry &&
  !p.geometry.skin &&
  ['position', 'normal', 'uv', 'color', 'wind', 'extra', 'index'].every((k) => p.geometry[k]);

export function choose(parts) {
  const cand = [];
  for (const p of parts) {
    if (!usable(p) || /-f[0-9]+$/.test(p.name || '') || (p.instances && !/palmmech-(kentia|areca)/.test(p.name)))
      continue;
    if (!p.instances && p.gen !== 'canopy' && p.gen !== 'understory') continue;
    const F = findFronds(p.geometry);
    if (!F.length) continue;
    if (p.instances)
      for (let i = 0; i < p.instances.length; i += 16) {
        const X = p.instances.subarray(i, i + 16);
        cand.push({ p, F, i, pts: F.flatMap((f) => samples(f).map((q) => xfP(X, q))) });
      }
    else for (const f of F) cand.push({ p, F: [f], pts: samples(f) });
  }
  const out = [];
  for (const name in QUOTA) {
    const Q = QUOTA[name],
      s = SHOTS.find((s) => s.name === name);
    if (!s) continue;
    const cams = [0.1, 0.5, 0.9].map((u) => camera(s, u));
    const list = cand
      .filter((c) => !c.shot)
      .map((c) => ({ c, a: Math.max(...cams.map((k) => onScreen(k, c.pts))) / c.F.length }))
      .filter((e) => e.a > 0.002)
      .sort((a, b) => b.a - a.a);
    let n = 0;
    for (const { c, a } of list) {
      if (n >= Q[0]) break;
      c.shot = s.name;
      c.eye = mix3(s.p0, s.p1, 0.5);
      c.q = n < Q[1] ? 1 : 0;
      c.a = a;
      n += c.F.length;
      out.push(c);
    }
  }
  return out;
}

export function regrowPalms(parts, stats) {
  const byPart = new Map();
  for (const c of choose(parts)) {
    if (!byPart.has(c.p)) byPart.set(c.p, []);
    byPart.get(c.p).push(c);
  }
  const out = [];
  for (const p of parts) {
    const C = byPart.get(p);
    if (!C) {
      out.push(p);
      continue;
    }
    const g = p.geometry,
      add = (name, M, extra) => {
        stats.tris += M.ni / 3;
        out.push({
          name: `${p.name}-palm${name}`,
          mat: 'leaf',
          geometry: M.build(),
          doubleSided: true,
          gen: p.gen,
          ...extra,
        });
      };
    if (p.instances) {
      const take = new Set(),
        made = [];
      for (const c of C)
        if (c.q) {
          const X = p.instances.subarray(c.i, c.i + 16),
            M = new Mesh(8192);
          let ok = true;
          c.F.forEach((f, k) => {
            copyRange(M, g, f.v0, f.v1, X);
            if (!rebuild(M, f, X, 1, 977 + c.i * 13 + k, c.eye)) ok = false;
          });
          if (!ok) continue;
          take.add(c.i);
          stats.n += c.F.length;
          stats.drawn += (M.ni - g.index.length) / 3;
          made.push([
            '-' + c.i / 16,
            M,
            new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, X[12], X[13], X[14], X[15]]),
          ]);
        }
      for (const q of [0]) {
        const S = C.filter((c) => c.q === q);
        if (!S.length) continue;
        const M = new Mesh(8192);
        let ok = true;
        S[0].F.forEach((f, k) => {
          copyRange(M, g, f.v0, f.v1, null);
          if (!rebuild(M, f, null, q, 977 + k * 31 + g.position.length)) ok = false;
        });
        if (!ok) continue;
        const A = new Float32Array(S.length * 16);
        S.forEach((c, j) => {
          take.add(c.i);
          A.set(p.instances.subarray(c.i, c.i + 16), j * 16);
        });
        stats.n += S.length * S[0].F.length;
        stats.drawn += (S.length * (M.ni - g.index.length)) / 3;
        made.push([q, M, A]);
      }
      if (!made.length) {
        out.push(p);
        continue;
      }
      const B = new Float32Array(p.instances.length - take.size * 16);
      let n = 0;
      for (let i = 0; i < p.instances.length; i += 16)
        if (!take.has(i)) {
          B.set(p.instances.subarray(i, i + 16), n);
          n += 16;
        }
      if (B.length) out.push({ ...p, instances: B });
      for (const [q, M, A] of made) add(q, M, { instances: A });
    } else {
      const M = new Mesh(16384),
        drop = new Uint8Array(g.position.length / 3);
      for (const c of C) {
        const f = c.F[0];
        if (rebuild(M, f, null, c.q, f.v0 * 7919 + 13, c.eye)) {
          drop.fill(1, f.v1, f.v2);
          stats.n++;
        }
      }
      if (!M.ni) {
        out.push(p);
        continue;
      }
      const I = g.index,
        J = new Uint32Array(I.length);
      let n = 0;
      for (let i = 0; i < I.length; i += 3)
        if (!drop[I[i]]) {
          J[n++] = I[i];
          J[n++] = I[i + 1];
          J[n++] = I[i + 2];
        }
      stats.drawn += (M.ni - (I.length - n)) / 3;
      out.push({ ...p, geometry: { ...g, index: J.slice(0, n) } });
      add('', M);
    }
  }
  return out;
}

export default {
  prepare(parts) {
    const t = performance.now(),
      stats = { n: 0, tris: 0, drawn: 0 };
    try {
      parts = regrowPalms(parts, stats);
    } catch (e) {
      console.warn('palm: ' + e);
    }
    globalThis.palmStats = { ...stats, ms: Math.round(performance.now() - t) };
    return parts;
  },
};
