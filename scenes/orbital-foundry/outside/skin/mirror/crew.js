//
//
//
import { D2R, dot, mad, mul, sub, cross, len, norm, clamp, perp } from './util.js';
import { hit } from './fit.js';

const KEYS = ['head', 'chest', 'pelvis', 'handL', 'handR', 'footL', 'footR', 'kneeL', 'kneeR', 'elbowL', 'elbowR'];
const radial = (p) => {
  const r = Math.hypot(p[1], p[2]) || 1;
  return [0, p[1] / r, p[2] / r];
};
const rAt = (h, x) => h.at(clamp(x, h.x0, h.x1));
export const heightOf = (h, p) => Math.hypot(p[1], p[2]) - rAt(h, p[0]);
const onHull = (h, p) => {
  const n = radial(p),
    r = rAt(h, p[0]);
  return [p[0], n[1] * r, n[2] * r];
};
const steelAt = (h, p, pad = 0) => {
  const th = Math.atan2(p[2], p[1]) / D2R;
  return p[0] > h.x0 && p[0] < h.x1 && Math.abs(th) < h.edge(p[0]) - pad && !h.hole(p[0], th);
};
export const centerOf = (J) => mad(J.pelvis, sub(J.head, J.pelvis), 0.4);

function proj(B, p) {
  const d = sub(p, B.p),
    z = dot(d, B.f);
  if (z < 0.1) return null;
  return [dot(d, B.r) / z / B.ty, dot(d, B.u) / z / B.ty, z];
}
/*                                                 */
function shows(h, B, p, discs) {
  const q = proj(B, p);
  if (!q) return 0;
  const asp = B.aspect || 16 / 9,
    e = Math.min(asp - Math.abs(q[0]), 1 - Math.abs(q[1]));
  if (e < 0) return 0;
  const d = sub(p, B.p),
    L = len(d),
    dn = -dot(d, radial(p)) / L;
  if (dn < 0.06) return 0;
  for (const c of discs) if (c[2] < q[2] && Math.hypot(q[0] - c[0], q[1] - c[1]) < c[3]) return 0;
  return clamp(e / 0.2) * clamp(0.4 + dn * 2.5);
}
function cast(h, p, L) {
  const d = mul(L, -1),
    t = hit(h, p, d);
  return t > 0 && t < 8 ? { p: mad(p, d, t), t } : null;
}

function gather(h, crew, cams, ts, reach) {
  const out = [];
  cams.forEach((B, k) => {
    const figs = [],
      discs = [];
    for (const id of crew.ids) {
      const J = crew.joints(ts[k], id);
      if (!J?.head || !J.pelvis) continue;
      const pts = KEYS.map((n) => J[n]).filter(Boolean);
      for (const p of pts) {
        const q = proj(B, p);
        if (q) discs.push([q[0], q[1], q[2], 0.2 / q[2] / B.ty]);
      }
      const c = centerOf(J);
      if (heightOf(h, J.chest || J.pelvis) < 0.05 || len(sub(c, B.p)) > reach) continue;
      const q = proj(B, c);
      if (!q || Math.abs(q[0]) > 2.3 || Math.abs(q[1]) > 1.6) continue;
      figs.push({ id, J, c, pts: pts.filter((p) => heightOf(h, p) > 0.04) });
    }
    if (figs.length) out.push({ B, figs, discs });
  });
  return out;
}

/*                                                      */
function castDir(h, G, sun, O, A) {
  const merit = (L) => {
    let s = 0,
      n = 0;
    for (const g of G)
      for (const f of g.figs)
        for (const p of f.pts) {
          n++;
          const q = cast(h, p, L);
          if (!q || !steelAt(h, q.p, 1)) continue;
          const el = dot(radial(q.p), L);
          let v = shows(h, g.B, q.p, g.discs) * clamp(el / 0.15) * clamp(1.6 - q.t / 3.5);
          //
          if (A) v *= 0.6 + 0.4 * clamp((dot(refl(g.B, q.p), A.A) / A.span) * 3 + 0.5);
          s += v;
        }
    return n ? s / n : 0;
  };
  const s0 = merit(sun);
  if (s0 >= O.castKeep || !O.castStage) return { dir: sun, staged: false, s0, s: s0 };
  let N = [0, 0, 0];
  for (const g of G) for (const f of g.figs) N = mad(N, radial(f.c));
  N = norm(N);
  const T = perp(sun, N),
    U = cross(N, T);
  //
  let best = { dir: sun, s: s0, v: s0 * 1.2 + 0.03 };
  const el0 = Math.asin(clamp(dot(sun, N), -1, 1)) / D2R;
  for (const up of [8, 16, 24, 32, 40])
    for (const a of [0, -12, 12, -25, 25, -40, 40]) {
      if (Math.abs(a) > O.castTurn) continue;
      const el = Math.min(75, Math.max(el0, 10) + up);
      const b = mad(mul(T, Math.cos(a * D2R)), U, Math.sin(a * D2R));
      const L = norm(mad(mul(b, Math.cos(el * D2R)), N, Math.sin(el * D2R)));
      const s = merit(L);
      const v = s * (1 - Math.abs(a) / 110) * (1 - up / 110);
      if (v > best.v) best = { dir: L, s, v };
    }
  return { dir: best.dir, staged: best.dir !== sun, s0, s: best.s };
}
function refl(B, p) {
  const d = norm(sub(p, B.p)),
    n = radial(p);
  return mad(d, n, -2 * dot(d, n));
}

/*                                                                                                      */
export function pivotOf(h, J) {
  const c = centerOf(J);
  let acc = [0, 0, 0],
    w = 0;
  for (const k of ['footL', 'footR', 'handL', 'handR', 'kneeL', 'kneeR', 'pelvis', 'chest']) {
    const p = J[k];
    if (!p) continue;
    const q = 1 / (0.15 + Math.max(0, heightOf(h, p))) ** 2;
    acc = mad(acc, p, q);
    w += q;
  }
  return onHull(h, mad(c, sub(mul(acc, 1 / w), c), 0.7));
}
/*                                                                                                                    */
export function anchor(h, eye, P, o) {
  const n = radial(P),
    to = perp(sub(eye, P), n),
    side = cross(n, to);
  return onHull(h, mad(mad(P, to, o[0]), side, o[1]));
}
/*                                                                                                            */
export function leanNormal(eye, P, Q, c, s) {
  const d = norm(sub(Q, eye)),
    r = sub(c, P),
    L = len(r) || 1;
  //
  const w = sub(P, eye),
    t0 = dot(w, d),
    off2 = Math.max(0, dot(w, w) - t0 * t0);
  const reach = L * (0.5 + 0.5 * s);
  const t = Math.max(t0 + Math.sqrt(Math.max(reach * reach - off2, 0)), len(sub(Q, eye)) + 0.1);
  const m = sub(mad(eye, d, t), P);
  let n = norm(sub(r, m));
  for (let i = 0; i < 6; i++) {
    const k = dot(r, n);
    if (k < 1e-3) break;
    n = norm(mad(n, sub(mad(r, n, -(1 + s) * k), m), -0.8 / L));
  }
  return n;
}

export function stageCrew(h, crew, cams, ts, sun, O, F) {
  const res = { cast: { dir: sun, staged: false, s0: 0, s: 0 }, lean: {}, lit: {} };
  if (!crew) return res;
  const G = gather(h, crew, cams, ts, 16);
  if (!G.length) return res;
  res.cast = castDir(h, G, sun, O, F);
  if (!O.lean) return res;
  const ids = [...new Set(G.flatMap((g) => g.figs.map((f) => f.id)))];
  for (const id of ids) {
    let best = null;
    for (const a of [0.3, 0.5, 0.75, 1.0])
      for (const b of [0, -0.3, 0.3, -0.6, 0.6, -0.9, 0.9]) {
        let s = 0;
        for (const g of G) {
          const f = g.figs.find((q) => q.id === id);
          if (!f) continue;
          const P = pivotOf(h, f.J),
            Q = anchor(h, g.B.p, P, [a, b]),
            n = radial(Q);
          const sh = cast(h, f.c, res.cast.dir);
          const to = perp(sub(Q, P), n),
            sd = cross(n, to);
          for (const [i, j] of [
            [0, 0],
            [0.4, 0],
            [-0.3, 0],
            [0, 0.3],
            [0, -0.3],
            [0.8, 0],
          ]) {
            const p = onHull(h, mad(mad(Q, to, i), sd, j));
            if (!steelAt(h, p, 0.5)) continue;
            let v = shows(h, g.B, p, g.discs);
            if (sh) v *= 0.5 + 0.5 * clamp(len(sub(p, sh.p)) / 1.0);
            //
            if (F) v *= 0.55 + 0.45 * clamp(0.5 - (dot(refl(g.B, p), F.A) / F.span) * 3);
            s += v;
          }
        }
        s *= 1 - Math.abs(b) * 0.35 - Math.abs(a - 0.6) * 0.4;
        if (!best || s > best.s) best = { s, o: [a, b] };
      }
    if (best && best.s > 0) {
      res.lean[id] = best.o;
      //
      let lit = 0,
        n = 0;
      for (const g of G) {
        const f = g.figs.find((q) => q.id === id);
        if (!f || !F) continue;
        lit += clamp(0.5 + (dot(refl(g.B, anchor(h, g.B.p, pivotOf(h, f.J), best.o)), F.A) / F.span) * 4);
        n++;
      }
      res.lit[id] = n ? lit / n : 0;
    }
  }
  return res;
}
export const footOf = onHull;
