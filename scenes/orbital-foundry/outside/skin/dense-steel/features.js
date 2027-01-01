//
//
import { PI, TAU, D2R, mix, clamp, range, fInv, strHash, I } from './kit.js';
import { edge, SECTIONS, thickOf, seat, vcode, lcode } from './edge.js';

const frameOf = (M) => ({ o: M.origin, x: M.along, y: M.up, z: M.across });
const rrDist = (u, v, hl, hw, r) => {
  const qx = Math.abs(u) - (hl - r),
    qy = Math.abs(v) - (hw - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const coverOf =
  (H, f, pad = 0.004) =>
  (x, th) => {
    const u = (x - f.x) * (f.frame?.ku || 1);
    if (Math.abs(u) > f.plate.hl + 0.1) return false;
    const v = ((H.arcOf(th) - f.h[1]) * f.frame.r) / H.R;
    return rrDist(u, v, f.plate.hl, f.plate.hw, f.plate.corner) < pad;
  };

/*                                                                                                           */
export const EDGE_ERR = [0, 0.0022, 0.0042],
  EDGE_FAR = 0.008;
/*                                                                                 */
export const THRUST_FAR = 0.014;

//
const weldOf = (P) => ({
  width: P.width,
  wander: P.wander,
  drift: P.drift,
  run: P.run,
  ripple: P.ripple,
  vary: P.vary,
});
function doubler(H, f, cfg, id, v2) {
  const P = f.plate,
    O = f.opening,
    m = P.hl - O.hl,
    fr = O.frame ?? 0.1;
  //
  const spec = {
    F: f.frame,
    hl: P.hl,
    hw: P.hw,
    r: P.corner,
    section: v2 ? 'doubler2' : 'doubler',
    inner: Math.min(P.corner - 0.01, m - fr + 0.05),
    skirt: [O.hl + fr, O.hw + fr, O.corner + fr],
    seed: f.seed ?? strHash(f.id),
    strength: cfg.strength ?? 1,
    id,
    ...(v2 ? { W: weldOf(P), a0: P.a0, lean: !!cfg.lean } : {}),
  };
  return {
    id: f.id,
    kind: 'doubler',
    tone: P.tone ?? 0.94,
    c: f.at(0, 0, 0),
    r: Math.hypot(P.hl, P.hw),
    err: EDGE_ERR,
    far: EDGE_FAR,
    spec,
    covers: coverOf(H, f, 0.012),
    edge: () => edge(H, spec),
  };
}

//
/*                                                                                                       */
export const TILT = 60 * D2R;
/*                                           */
export const LIPW = 0.01,
  LIPH = 0.004;

/*                                                                                   */
export function mouths(f) {
  const s = f.size ?? 1,
    k = 1 / Math.cos(TILT);
  if (f.replaces)
    return f.ports.map((p) => ({
      u: p.u,
      v: p.v,
      r: p.hl,
      k: p.hw / p.hl,
      lip: p.lip,
      du: 0,
      dv: Math.sign(p.blow?.[1] || 1),
      tilt: (p.tilt ?? 68) * D2R,
    }));
  if (f.pair) {
    //
    const r = Math.min(0.056 * s, (f.face.hw - 0.024) / k);
    return f.ports.map((p, i) => ({ u: p.u, v: p.v, r, k, lip: LIPW, tilt: TILT, du: 0, dv: i % 2 ? -1 : 1 }));
  }
  return f.ports.map((p) =>
    Math.abs(p.v) > 0.01
      ? { u: p.u, v: p.v, r: p.r * 0.6, k, lip: LIPW, tilt: TILT, du: 0, dv: Math.sign(p.v) }
      : { u: p.u, v: p.v, r: p.r * 0.85, k, lip: LIPW, tilt: TILT, du: 0, dv: Math.sign(p.u) },
  );
}

function thruster(H, f, cfg, id, v2) {
  //
  const over = !!(v2 && f.replaces),
    section = over ? 'fitting2' : 'fitting';
  const P = f.plate,
    S = SECTIONS[section],
    F = frameOf(f.mount),
    M = mouths(f);
  const strength = cfg.strength ?? 1,
    T = thickOf(S, strength);
  const spec = {
    F: f.frame,
    hl: P.hl,
    hw: P.hw,
    r: P.corner,
    section,
    inner: over
      ? cfg.lean
        ? Math.min(0.05, P.corner - 0.005)
        : 0.03
      : Math.max(0.012, Math.min(0.03, P.corner - 0.002)),
    seed: f.seed ?? strHash(f.id),
    strength,
    id,
    chunk: 9,
    ...(over ? { W: weldOf(P), a0: P.a0, lean: !!cfg.lean } : {}),
  };
  const inside = (p, pad = 0.03) => {
    const l = fInv(F, p);
    return Math.abs(l[0]) < f.face.hl + pad && Math.abs(l[2]) < f.face.hw + pad && l[1] > -0.1 && l[1] < 0.1;
  };
  return {
    id: f.id,
    kind: 'thruster',
    tone: P.tone ?? 0.97,
    c: F.o,
    r: Math.hypot(P.hl, P.hw) + 0.05,
    err: over ? [0, 0.002, 0.0045] : [0, 0.0025, 0.005],
    far: over ? EDGE_FAR : THRUST_FAR,
    near: 0.0045,
    spec,
    mouths: M,
    whole: true,
    over,
    cut: over ? null : { model: 'ship-fittings', test: (p) => inside(p) },
    skinCut: over ? null : { part: f.face.part || 'ft-plates', test: (p) => inside(p) },
    covers: coverOf(H, f, 0.01),
    edge: () => edge(H, spec),
    build(b) {
      const put = seat(H, f.frame),
        Q = [0, 0, 0, 0, 0, 0];
      b.F = I;
      b.use('face');
      b.warp = (p, n) => {
        put(p[0], p[2], p[1], Q);
        const N = [Q[3], Q[4], Q[5]],
          t = [0, -N[2], N[1]],
          tl = Math.hypot(t[1], t[2]);
        t[1] /= tl;
        t[2] /= tl;
        const x = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
        return [[Q[0], Q[1], Q[2]], [0, 1, 2].map((i) => x[i] * n[0] + N[i] * n[1] + t[i] * n[2])];
      };
      const ins = over ? (spec.lean ? Math.min(0.04, spec.inner - 0.008) : 0.02) : 0.011,
        hx = P.hl - ins,
        hz = P.hw - ins,
        seg = b.n(56, 20);
      const cF = vcode(id, 1, b.lvl),
        cL = vcode(id, 2, b.lvl),
        cB = vcode(id, 3, b.lvl);
      //
      const us = [...new Set(M.map((q) => q.u))].sort((a, c) => a - c);
      M.forEach((q) => {
        const k = q.k,
          lip = q.lip;
        //
        const L1 = spec.lean ? lcode(b.lvl, 1, 1, q.r) : 0;
        const uvOf = (u, v) =>
          spec.lean
            ? [((u - q.u) * q.du + (v - q.v) * q.dv) / (q.r * k), (-(u - q.u) * q.dv + (v - q.v) * q.du) / q.r]
            : [u, v];
        const ci = us.indexOf(q.u),
          col = M.filter((o) => o.u === q.u)
            .map((o) => o.v)
            .sort((a, c) => a - c),
          cj = col.indexOf(q.v);
        const x0 = ci ? (us[ci - 1] + q.u) / 2 : -hx,
          x1 = ci < us.length - 1 ? (us[ci + 1] + q.u) / 2 : hx;
        const z0 = cj ? (col[cj - 1] + q.v) / 2 : -hz,
          z1 = cj < col.length - 1 ? (col[cj + 1] + q.v) / 2 : hz;
        //
        const at = (al, ac) => [q.u + al * q.du - ac * q.dv, q.v + al * q.dv + ac * q.du];
        const A = range(seg + 1, (t) => t * TAU).slice(0, seg);
        for (const [cx, cz] of [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ]) {
          const du = cx - q.u,
            dv = cz - q.v;
          A.push((Math.atan2(-du * q.dv + dv * q.du, (du * q.du + dv * q.dv) / k) + TAU) % TAU);
        }
        A.sort((a, c) => a - c);
        A.push(A[0] + TAU);
        const rim = (a, e) => {
          const c = Math.cos(a),
            s = Math.sin(a);
          let nl = c / k,
            nc = s;
          const l = Math.hypot(nl, nc);
          return [c * q.r * k + (nl / l) * e, s * q.r + (nc / l) * e];
        };
        //
        const rings = b.n(4, 2),
          G = [];
        for (let j = 0; j <= rings; j++)
          G.push(
            A.map((a) => {
              const [pu, pv] = at(...rim(a, lip * 0.7)),
                du = pu - q.u,
                dv = pv - q.v;
              const tx = du > 1e-9 ? (x1 - q.u) / du : du < -1e-9 ? (x0 - q.u) / du : 1e9,
                tz = dv > 1e-9 ? (z1 - q.v) / dv : dv < -1e-9 ? (z0 - q.v) / dv : 1e9;
              const e = mix(1, Math.min(tx, tz), (j / rings) ** 1.3);
              let u = q.u + du * e,
                v = q.v + dv * e;
              //
              const cr = P.corner - ins,
                cu = Math.abs(u) - (hx - cr),
                cv = Math.abs(v) - (hz - cr);
              if (cr > 0 && cu > 0 && cv > 0) {
                const l = Math.hypot(cu, cv);
                if (l > cr) {
                  u = Math.sign(u) * (hx - cr + (cu / l) * cr);
                  v = Math.sign(v) * (hz - cr + (cv / l) * cr);
                }
              }
              return [u, T - 0.0001, v, ...uvOf(u, v), L1 || cF, 1];
            }),
          );
        b.sheet(G, { nrm: () => [0, 1, 0], wrap: true });
        //
        const nk = b.n(6, 3),
          rise = LIPH * clamp(strength, 0.5, 1.5),
          Lp = [];
        for (let j = 0; j <= nk; j++) {
          const g = (j / nk) * PI;
          Lp.push(
            A.map((a) => {
              const [u, v] = at(...rim(a, lip * (0.5 + 0.5 * Math.cos(g))));
              return [u, T - 0.0006 + (rise + 0.0006) * Math.sin(g), v, ...uvOf(u, v), L1 || cL, 1];
            }),
          );
        }
        b.sheet(Lp, spec.lean ? { wrap: true, nrm: () => [0, 1, 0] } : { wrap: true, out: () => [0, 1, 0] });
        //
        const B = b.buf,
          y = T + 0.0003,
          c0 = b.vert([q.u, y, q.v], [0, 1, 0], ...uvOf(q.u, q.v), L1 || cB, 1),
          ids = [];
        for (let j = 0; j < seg; j++) {
          const [u, v] = at(...rim((j / seg) * TAU, lip * 0.3));
          ids.push(b.vert([u, y, v], [0, 1, 0], ...uvOf(u, v), L1 || cB, 1));
        }
        for (let j = 0; j < seg; j++) B.tri(c0, ids[j], ids[(j + 1) % seg]);
      });
      b.warp = null;
    },
  };
}

const theirs = (f, cfg, v2) =>
  !!(f.skip || f.by || f.plate.by || [].concat(cfg.skip ?? (v2 ? [] : ['hatch'])).includes(f.id));
/*                                                                                         */
export const foreign = (H, layout, cfg = {}) =>
  (layout?.features || [])
    .filter((f) => f?.plate && f.frame && f.h && !f.tiled && theirs(f, cfg, layout.version >= 2))
    .map((f) => coverOf(H, f, 0.015));

/*                                                                                 */
export function collect(H, layout, cfg = {}) {
  const out = [],
    v2 = layout?.version >= 2;
  for (const f of layout?.features || []) {
    if (!f || f.tiled || !f.plate || !f.frame) continue;
    try {
      //
      if (theirs(f, cfg, v2)) continue;
      if (f.kind === 'opening' && f.opening) out.push(doubler(H, f, cfg, out.length, v2));
      else if (f.kind === 'thruster' && f.face && f.ports?.length && (!v2 || f.replaces))
        out.push(thruster(H, f, cfg, out.length, v2));
    } catch (e) {
      console.warn('dense-steel: ' + f.id, e);
    }
  }
  return out;
}
