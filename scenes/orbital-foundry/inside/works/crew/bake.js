import { BIND, solve } from './skel.js';
import { AX, SIDES, SH_KEYS, HIP_KEYS, SI, drive, makeState, prepare } from './rig.js';
import { packWeights } from './skin.js';
import { ARM, LEG, TORSO } from './body.js';
import { strokes, stack, soft } from './folds.js';
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  perp,
  clamp,
  lerp,
  smooth,
  gauss,
  qfromto,
  qrot,
} from './util.js';
export function bake(B, lod) {
  const { S, g, info, first, nb } = B,
    n = S.n;
  const W = [];
  for (let i = 0; i < n; i++) W.push(first[i] >= 0 ? g.W[first[i]] : 'pelvis');
  const { idx, wt } = packWeights(W, n);
  const P = Float32Array.from(S.P),
    N0 = S.normals();
  const st = makeState();
  const get = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
  const skin1 = (i, M, out) => {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    let X = 0,
      Y = 0,
      Z = 0;
    for (let k = 0; k < 4; k++) {
      const w = wt[i * 4 + k];
      if (!w) break;
      const b = idx[i * 4 + k] * 12;
      X += (M[b] * x + M[b + 1] * y + M[b + 2] * z + M[b + 3]) * w;
      Y += (M[b + 4] * x + M[b + 5] * y + M[b + 6] * z + M[b + 7]) * w;
      Z += (M[b + 8] * x + M[b + 9] * y + M[b + 10] * z + M[b + 11]) * w;
    }
    out[i * 3] = X;
    out[i * 3 + 1] = Y;
    out[i * 3 + 2] = Z;
  };
  const unskin = (i, M, d) => {
    const m = new Float64Array(9);
    for (let k = 0; k < 4; k++) {
      const w = wt[i * 4 + k];
      if (!w) break;
      const b = idx[i * 4 + k] * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c] += M[b + r * 4 + c] * w;
    }
    const [a, b, c, e, f, h, p, q, r] = m;
    const A = f * r - h * q,
      Bc = h * p - e * r,
      C = e * q - f * p,
      det = a * A + b * Bc + c * C;
    if (det < 0.2) return null;
    const iv = 1 / det;
    return [
      (A * d[0] + (c * q - b * r) * d[1] + (b * h - c * f) * d[2]) * iv,
      (Bc * d[0] + (a * r - c * p) * d[1] + (c * e - a * h) * d[2]) * iv,
      (C * d[0] + (b * p - a * q) * d[1] + (a * f - b * e) * d[2]) * iv,
    ];
  };
  const O = new Float32Array(n * 3),
    T = new Float32Array(n * 3),
    tmp = new Float32Array(n * 3);
  const joints = [
    { pre: 'hp', keys: HIP_KEYS, j: 'thigh', reg: LEG, R: 0.105, reach: 0.26, fold: 0.003 },
    { pre: 'sh', keys: SH_KEYS, j: 'arm', reg: ARM, R: 0.072, reach: 0.17, fold: 0.005 },
  ];
  for (const J of joints)
    for (const [s, sg] of SIDES) {
      const jn = J.j + s,
        c0 = BIND[jn],
        d0 = AX[jn];
      const act = [],
        mask = new Float32Array(n),
        hold = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (first[i] < 0) continue;
        const p = get(P, i),
          r = info.reg[i];
        if (r !== TORSO && r !== J.reg) continue;
        const q = sub(p, c0),
          dist = len(q);
        let m;
        if (J.reg === LEG) {
          if (r === LEG && info.side[i] !== sg) m = 0.5 * smooth(0.05, 0.0, -p[0] * sg);
          else m = smooth(J.reach, J.reach * 0.7, info.a[i] * (r === LEG ? 1 : 0));
          m *= smooth(1.12, 1.0, p[1]) * smooth(-0.06, 0.03, p[0] * sg);
          hold[i] =
            r === LEG && info.side[i] === sg
              ? smooth(0.0, 0.07, p[0] * sg)
              : r === TORSO
                ? smooth(0.04, 0.12, p[0] * sg) * smooth(1.04, 0.93, p[1])
                : 0;
        } else {
          if (r === ARM && info.side[i] !== sg) continue;
          m =
            r === ARM
              ? smooth(J.reach, J.reach * 0.6, info.a[i])
              : smooth(0.22, 0.12, dist) * smooth(0.06, 0.12, p[0] * sg);
          hold[i] = r === ARM ? smooth(-0.04, 0.03, info.a[i]) : 0;
        }
        if (m > 0.01) {
          mask[i] = m;
          act.push(i);
        }
      }
      const ring = new Set(act);
      for (const i of act) for (const k of nb[i]) ring.add(k);
      const all = [...ring];
      let seed = sg > 0 ? 3 : 11;
      for (const [key, kv] of Object.entries(J.keys)) {
        const d1 = norm([kv[0] * sg, kv[1], kv[2]]);
        const pose = { rot: { [jn]: qfromto(d0, d1) } };
        const sol = prepare(pose);
        drive(sol, st, pose);
        const sig = `${J.pre}_${key}${s}`,
          kw = st.sig[SI[sig]];
        if (kw < 0.3) continue;
        for (const i of all) skin1(i, st.M, O);
        for (const i of all) for (let k = 0; k < 3; k++) T[i * 3 + k] = O[i * 3 + k];
        const par = J.reg === LEG ? st.J.pelvis : st.J['clav' + s];
        const c = st.J[jn].p,
          u0 = qrot(par.q, d0),
          u1 = qrot(st.J[jn].q, d0);
        const phi = Math.acos(clamp(dot(u0, u1), -1, 1));
        const inL = norm(perp(d1, d0)),
          sideL = cross(d0, inL);
        const fl = stack(
          seed++,
          J.reg === LEG ? 0.07 : 0.03,
          0,
          4,
          J.reg === LEG ? 0.045 : 0.035,
          1.3,
          J.reg === LEG ? 0.014 : 0.011,
          { tilt: 0.025, fan: 0.02 },
        );
        const amp = J.fold * smooth(0.3, 1.2, phi) * (lod ? 0.5 : 1);
        const disp = new Float32Array(n);
        const strength = smooth(0.1, 1.0, phi);
        const it = lod ? 6 : 12;
        for (let k = 0; k < it; k++) {
          const lam = k & 1 ? -0.52 : 0.5;
          for (const i of act) {
            let x = 0,
              y = 0,
              z = 0;
            const L = nb[i];
            for (const j of L) {
              x += T[j * 3];
              y += T[j * 3 + 1];
              z += T[j * 3 + 2];
            }
            tmp[i * 3] = x / L.length;
            tmp[i * 3 + 1] = y / L.length;
            tmp[i * 3 + 2] = z / L.length;
          }
          for (const i of act) {
            const sh = info.share[i],
              w = lam * mask[i] * strength * Math.sin(Math.PI * clamp(sh));
            for (let e = 0; e < 3; e++) T[i * 3 + e] += (tmp[i * 3 + e] - T[i * 3 + e]) * w;
          }
        }
        for (const i of act) {
          const q = sub(get(P, i), c0),
            sa = dot(q, d0),
            a = dot(q, inL),
            b = dot(q, sideL);
          const hw = hold[i] * mask[i];
          if (hw > 0) {
            const t = get(T, i),
              v = sub(t, c);
            const s1 = dot(v, u1),
              s0 = dot(v, u0);
            let ax;
            if (s1 > 0 && (s0 > -0.02 || s1 > 0.05)) ax = mad(c, u1, s1);
            else if (s0 < 0) ax = mad(c, u0, s0);
            else ax = c;
            const r0 = len(perp(q, d0)),
              rv = sub(t, ax),
              r1 = len(rv);
            const outside = smooth(0.5 * J.R, -0.3 * J.R, a);
            const want = r0 * lerp(0.8, 1.0, outside);
            if (r1 < want && r1 > 1e-3) T.set(mad(ax, rv, lerp(r1, want, hw * 0.85 * strength) / r1), i * 3);
          }
          if (info.reg[i] === J.reg && info.side[i] === sg)
            disp[i] = amp * soft(strokes(fl, sa, Math.atan2(b, a)), 1.3) * mask[i];
        }
        const D = new Float32Array(n * 3);
        for (const i of act) {
          let d = sub(get(T, i), get(O, i));
          const l = len(d);
          if (l > 0.03) d = mul(d, 0.03 / l);
          D.set(d, i * 3);
        }
        for (let k = 0; k < 10; k++) {
          for (const i of act) {
            let x = 0,
              y = 0,
              z = 0;
            const L = nb[i];
            for (const j of L) {
              x += D[j * 3];
              y += D[j * 3 + 1];
              z += D[j * 3 + 2];
            }
            tmp[i * 3] = x / L.length;
            tmp[i * 3 + 1] = y / L.length;
            tmp[i * 3 + 2] = z / L.length;
          }
          for (const i of act) for (let e = 0; e < 3; e++) D[i * 3 + e] += (tmp[i * 3 + e] - D[i * 3 + e]) * 0.6;
        }
        const E = new Float32Array(n * 3),
          gk = 1 / Math.max(kw, 0.7);
        for (const i of act) {
          const e = unskin(i, st.M, mul(get(D, i), mask[i]));
          if (e) E.set(mul(e, gk), i * 3);
        }
        for (let k = 0; k < 3; k++) {
          for (const i of act) {
            let x = 0,
              y = 0,
              z = 0;
            const L = nb[i];
            for (const j of L) {
              x += E[j * 3];
              y += E[j * 3 + 1];
              z += E[j * 3 + 2];
            }
            tmp[i * 3] = x / L.length;
            tmp[i * 3 + 1] = y / L.length;
            tmp[i * 3 + 2] = z / L.length;
          }
          for (const i of act) for (let e = 0; e < 3; e++) E[i * 3 + e] += (tmp[i * 3 + e] - E[i * 3 + e]) * 0.5;
        }
        for (const i of act) {
          const e = mad(get(E, i), get(N0, i), disp[i] * gk);
          g.shapes.add(sig, first[i], e[0], e[1], e[2]);
        }
      }
    }
}
