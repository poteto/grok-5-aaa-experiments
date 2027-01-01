import { add, sub, scale, dot, cross, len } from '../../gen/plants-flora.js';
import { ss, ap, wander } from './brush-rig.js';
import './drop-sim.js';

export function stir(r, amp) {
  const s = r() * 90 + 1,
    f = r.range(0.9, 1.6),
    g = r.range(0.3, 0.55);
  return (t) => {
    const e = amp * ss(g, g + 0.4, wander(t, s, 0.6));
    return [e * (wander(t, s + 3, f) + 0.2 * wander(t, s + 5, 6)), e * wander(t, s + 8, f * 0.8)];
  };
}

export function findLeaflets(built, id, S, place) {
  const out = [];
  for (const part of built.parts) {
    if (part.mat !== 'leaf') continue;
    const g = part.geometry,
      P = g.position,
      E = g.extra,
      K = part.skin,
      n = K.length / 2;
    let v = 0;
    while (v < n) {
      if (K[v * 2] !== id) {
        v++;
        continue;
      }
      const key = E[v * 4 + 2],
        mode = Math.floor(E[v * 4] + 0.005);
      let e = v + 1;
      while (e < n && K[e * 2] === id && E[e * 4 + 2] === key && Math.floor(E[e * 4] + 0.005) === mode) e++;
      if (mode !== 3 && mode !== 6) {
        let u0 = 1,
          u1 = 0;
        for (let i = v; i < e; i++) {
          u0 = Math.min(u0, K[i * 2 + 1]);
          u1 = Math.max(u1, K[i * 2 + 1]);
        }
        if (u1 - u0 < 0.5) {
          const at = (i) => ap(place(K[i * 2 + 1]), [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
          let tip = null,
            far = 0,
            side = 0;
          const c = S.at(u0 + 0.01);
          for (let i = v; i < e; i++) {
            const q = at(i),
              d = sub(q, S.at(K[i * 2 + 1])),
              l = dot(d, S.up);
            side += l;
            const m = len(sub(q, c));
            if (m > far) {
              far = m;
              tip = q;
            }
          }
          if (tip && Math.abs(dot(sub(tip, c), S.up)) > 0.3 * far) {
            const pts = [],
              st = Math.max(1, Math.floor((e - v) / 60));
            for (let i = v; i < e; i += st) pts.push([at(i), K[i * 2 + 1]]);
            out.push({ part, v0: v, v1: e, u: u0 + 0.012, side: side > 0 ? 1 : -1, base: c, tip, len: far, pts });
          }
        }
      }
      v = e;
    }
  }
  return out;
}

export function findRachis(built, id, T) {
  for (const part of built.parts) {
    if (part.mat !== 'leaf') continue;
    const g = part.geometry,
      P = g.position,
      E = g.extra,
      K = part.skin,
      I = g.index,
      n = K.length / 2;
    const at = (i) => ap(T, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    let v0 = -1;
    for (let v = 0; v < n; v++)
      if (K[v * 2] === id && Math.floor(E[v * 4] + 0.005) === 3) {
        v0 = v;
        break;
      }
    if (v0 < 0) continue;
    const rings = [];
    let v = v0;
    while (v < n && K[v * 2] === id && Math.floor(E[v * 4] + 0.005) === 3) {
      const u = K[v * 2 + 1];
      let c = [0, 0, 0],
        m = 0;
      const a = v;
      while (v < n && K[v * 2] === id && Math.abs(K[v * 2 + 1] - u) < 0.01 && Math.floor(E[v * 4] + 0.005) === 3) {
        c = add(c, at(v));
        m++;
        v++;
      }
      if (rings.length && u <= rings.at(-1).u) {
        v = a;
        break;
      }
      rings.push({
        u,
        c: scale(c, 1 / m),
        col: [g.color[a * 4], g.color[a * 4 + 1], g.color[a * 4 + 2], g.color[a * 4 + 3]],
      });
    }
    let area = 0;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i];
      if (K[a * 2] !== id || (a >= v0 && a < v)) continue;
      const p = at(a);
      area += len(cross(sub(at(I[i + 1]), p), sub(at(I[i + 2]), p))) / 2;
    }
    if (rings.length > 3) return { part, v0, v1: v, rings, area, ex: Array.from(E.slice(v0 * 4, v0 * 4 + 4)) };
  }
  return null;
}
