import { toward, fits } from './room.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ss = (a, b, x) => {
  const q = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return q * q * (3 - 2 * q);
};
const rnd = (s, i) => {
  const x = Math.sin(s * 917.13 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};

export function reshape(G, o = {}) {
  const { P, N, UV, pieces, vp, na } = G;
  const PH = new Float32Array(na),
    D = new Float32Array(na * 3),
    N2 = Float32Array.from(N),
    moved = new Uint8Array(pieces.length);
  const at = (a) => [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]],
    nat = (a) => [N[a * 3], N[a * 3 + 1], N[a * 3 + 2]];
  for (const p of pieces) p.vs = [];
  for (let a = 0; a < na; a++) pieces[vp[a]].vs.push(a);
  const rings = (p) => {
    const m = new Map();
    for (const a of p.vs) {
      const k = Math.round(UV[a * 2 + 1] * 400);
      let r = m.get(k);
      if (!r) m.set(k, (r = { v: UV[a * 2 + 1], vs: [], c: [0, 0, 0] }));
      r.vs.push(a);
    }
    const R = [...m.values()].sort((x, y) => x.v - y.v);
    for (const r of R) {
      for (const a of r.vs) if (UV[a * 2] < p.u1 - 1e-4 || r.vs.length < 4) r.c = add(r.c, at(a));
      const n = r.vs.filter((a) => UV[a * 2] < p.u1 - 1e-4 || r.vs.length < 4).length || 1;
      r.c = mul(r.c, 1 / n);
      r.r = r.vs.reduce((s, a) => s + len(sub(at(a), r.c)), 0) / r.vs.length;
    }
    let s = 0;
    R.forEach((r, i) => {
      if (i) s += len(sub(r.c, R[i - 1].c));
      r.s = s;
    });
    R.forEach((r, i) => {
      r.t = s ? r.s / s : 0;
      r.T = nrm(sub(R[Math.min(R.length - 1, i + 1)].c, R[Math.max(0, i - 1)].c));
    });
    R.len = s;
    return R;
  };
  const bend = (p, R, side, turn, scale = () => [1, 1], lift) => {
    let c = R[0].c,
      ang = 0;
    const k = nrm(cross(R[0].T, side));
    R.forEach((r, i) => {
      const a1 = turn(r.t);
      if (i) {
        const seg = sub(r.c, R[i - 1].c);
        c = add(c, rot(seg, k, (ang + a1) / 2));
      }
      ang = a1;
      const [sx, sy] = scale(r.t),
        ax = nrm(cross(r.T, k));
      for (const a of r.vs) {
        const q = sub(at(a), r.c),
          x = dot(q, k),
          y = dot(q, ax),
          z = dot(q, r.T);
        let w = add(add(mul(k, x * sx), mul(ax, y * sy)), mul(r.T, z));
        w = rot(w, k, a1);
        let d = sub(add(c, w), at(a));
        if (lift) d = add(d, lift(r.t));
        D.set(d, a * 3);
        N2.set(rot(nat(a), k, a1), a * 3);
      }
    });
    moved[p.id] = 1;
  };
  const sideOf = (T0, s, upBias) => {
    const h = nrm(cross(T0, [0, 1, 0]));
    const u = nrm(cross(h, T0));
    const sg = rnd(s, 1) < 0.5 ? -1 : 1;
    return nrm(add(mul(h, sg), mul(u, upBias * (rnd(s, 2) - 0.3))));
  };
  const K = o.bend ?? 0.25,
    V = G.vessel || null;
  const bendFree = (p, R, T0, side, make, grow) => {
    make(side, 1);
    if (!V) return;
    const H = toward(V, P, p.vs, 0.035);
    if (!H.some(Boolean)) return;
    const fit = () => {
      let f = 1;
      for (let i = 0; i < H.length; i++) {
        if (!H[i]) continue;
        const a = p.vs[i] * 3;
        f = Math.min(f, fits(H[i], D[a], D[a + 1], D[a + 2], grow));
        if (f <= 0) break;
      }
      return f;
    };
    let best = fit(),
      pick = [side, 1];
    if (best > 0.97) return;
    for (const sg of [1, -1])
      for (const an of [0, 1.2, -1.2, 3.14]) {
        if (sg === 1 && an === 0) continue;
        const sd = rot(side, T0, an);
        make(sd, sg);
        const f = fit() - 0.04 * Math.abs(an) - (sg < 0 ? 0.05 : 0);
        if (f > best) {
          best = f;
          pick = [sd, sg];
        }
      }
    make(pick[0], pick[1]);
    const idx = new Map(p.vs.map((a, i) => [a, i])),
      f = R.map((r) => {
        let v = 1;
        for (const a of r.vs) v = Math.min(v, fits(H[idx.get(a)], D[a * 3], D[a * 3 + 1], D[a * 3 + 2], grow));
        return v;
      });
    for (let i = 1; i < f.length; i++) f[i] = Math.min(f[i], f[i - 1] + 2.5 * (R[i].t - R[i - 1].t));
    for (let i = f.length - 2; i >= 0; i--) f[i] = Math.min(f[i], f[i + 1] + 2.5 * (R[i + 1].t - R[i].t));
    R.forEach((r, i) => {
      for (const a of r.vs) {
        for (let k = 0; k < 3; k++) D[a * 3 + k] *= f[i];
        N2.set(nrm(add(mul(nat(a), 1 - f[i]), mul([N2[a * 3], N2[a * 3 + 1], N2[a * 3 + 2]], f[i]))), a * 3);
      }
    });
  };
  for (const p of pieces) {
    const m = p.k.mode,
      s = p.seed;
    if (m === 1) {
      const R = rings(p);
      if (R.length < 5 || R.len < 0.03) continue;
      const T0 = R[Math.min(3, R.length - 1)].T,
        side = sideOf(T0, s, 1.0),
        r1 = rnd(s, 3),
        r2 = rnd(s, 4),
        r3 = rnd(s, 5);
      const bow = (0.35 + 0.45 * r1) * K,
        hook = (r2 < 0.7 ? 0.7 + 1.0 * r3 : -0.4 - 0.5 * r3) * K,
        flat = 1 - (0.14 - 0.1 * rnd(s, 6)) * Math.min(1, K * 2);
      bendFree(
        p,
        R,
        T0,
        side,
        (sd, sg) =>
          bend(
            p,
            R,
            sd,
            (t) => bow * ss(0.12, 0.75, t) - bow * 0.25 * ss(0.05, 0.3, t) + hook * sg * ss(0.6, 1.02, t) ** 1.5,
            (t) => {
              const e = ss(0.08, 0.3, t);
              return [1 + (1 - flat) * 0.5 * e, 1 - (1 - flat) * e];
            },
            (t) => mul(sd, -bow * R.len * 0.12 * ss(0.1, 0.8, t)),
          ),
        0.0004,
      );
      p.rings = R;
    } else if (m === 2) {
      const R = rings(p);
      if (R.length < 3) continue;
      if (p.v0 > 0.28) {
        const side = sideOf(R[0].T, s, 1.2),
          amt = (0.6 + 0.6 * rnd(s, 3)) * K,
          sg = rnd(s, 4) < 0.7 ? 1 : -0.6;
        bendFree(
          p,
          R,
          R[0].T,
          side,
          (sd, g) =>
            bend(
              p,
              R,
              sd,
              (t) => amt * (0.3 * Math.sin(t * 3.1) * sg * g + t * t * 1.0),
              (t) => {
                const k = 1.1 - 0.25 * ss(0, 0.4, t) + 0.2 * ss(0.8, 1, t);
                return [k, k];
              },
            ),
          0.0002,
        );
      } else {
        const top = R[R.length - 1],
          bot = R[0];
        let far = bot.vs[0],
          fd = 0;
        for (const a of bot.vs) {
          const d = len(sub(at(a), bot.c));
          if (d > fd) {
            fd = d;
            far = a;
          }
        }
        const ph = -((UV[far * 2] - p.u0) / Math.max(1e-5, p.u1 - p.u0)) * 5,
          lobes = bot.vs.length - 1 >= 10 && top !== bot;
        for (const r of R) for (const a of r.vs) PH[a] = ph - Math.floor(ph) + (lobes ? 0 : 2);
      }
    }
  }
  const CT = new Float32Array(na);
  return { D, N2, CT, moved, PH };
}
