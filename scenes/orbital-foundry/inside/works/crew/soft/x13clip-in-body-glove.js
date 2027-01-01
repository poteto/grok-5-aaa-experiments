import { clamp, mix, smooth, add, sub, madd, dot, cross, norm, mix3, perp } from './core.js';
import { BARS, EV } from '../motion/x13clip-in-body-pose.js';
import { SPEC } from './spec.js';
import { qrot, solve } from '../skel.js';
import { FIXTURES, plan } from '../motion/index.js';
const LV = SPEC.lever;
const WING = 0.3185;
const H = SPEC.handle;
function barAt(on, r, who) {
  if (on === 'sat') {
    if (!r.sat?.pos) return null;
    const q = r.sat.quat;
    return {
      c: add(r.sat.pos, qrot(q, [who === 'a' ? H.at[0] : -H.at[0], H.at[1], H.at[2]])),
      ax: qrot(q, H.dir),
      r: H.r,
      lo: -H.len / 2,
      hi: H.len / 2,
    };
  }
  if (on === 'hold') {
    const F = FIXTURES.hold;
    return { c: plan().gripA, ax: norm(F.dir), r: 0.018, lo: -0.12, hi: F.len - 0.12 };
  }
  if (on === 'lever') {
    const a = LV.a0 + (LV.a1 - LV.a0) * clamp(+r.deployer?.lever || 0),
      p = LV.pivot;
    return {
      c: [p[0], p[1] + LV.len * Math.cos(a), p[2] + LV.len * Math.sin(a)],
      ax: [1, 0, 0],
      r: LV.r,
      lo: -LV.grip / 2 - 0.04,
      hi: LV.grip / 2 + 0.012,
    };
  }
  return null;
}
const OPEN = [
  [6, 16, 8, 7],
  [8, 18, 9, 1],
  [6, 16, 8, -5],
  [2, 12, 6, -10],
];
const EASY = [
  [12, 20, 10, 6],
  [12, 20, 10, 1],
  [8, 16, 8, -4],
  [2, 12, 6, -9],
];
const CUT = 1.6;
const THUMB_OUT = [
  [0.72, -0.4, 0.56],
  [0.78, -0.36, 0.5],
  [0.85, -0.28, 0.45],
];

function arcAbout(K, T, S, P, Q, w) {
  if (w <= 0) return P;
  const ax = S.axis,
    fw = perp([1, 0, 0], ax),
    up = cross(ax, fw),
    e = Math.sin(Math.PI * w);
  const pol = (v) => {
    const d = sub(K.tp(T, v), S.c);
    let an = Math.atan2(dot(d, up), dot(d, fw));
    if (an > CUT) an -= 2 * Math.PI;
    return [dot(d, ax), an, Math.hypot(dot(d, up), dot(d, fw))];
  };
  const O = [P[0]];
  for (let k = 1; k < 4; k++) {
    const A = pol(P[k]),
      B = pol(Q[k]),
      an = mix(A[1], B[1], w),
      r0 = mix(A[2], B[2], w),
      r = Math.max(r0, Math.min(S.r + 0.014, r0 + 0.02 * e));
    O.push(K.ti(T, madd(madd(madd(S.c, ax, mix(A[0], B[0], w)), fw, r * Math.cos(an)), up, r * Math.sin(an))));
  }
  K.fixLen(O);
  const d0 = norm(sub(O[1], O[0])),
    d2 = norm(sub(O[3], O[2]));
  const c = K.ti(T, S.c),
    inward = sub(c, O[2]);
  const side = norm(madd(inward, d0, -dot(inward, d0)));
  const bend = dot(d2, side),
    want = 0.5 * smooth(0, 0.4, w);
  if (bend < want) O[3] = madd(O[2], norm(madd(d2, side, want - bend)), K.THUMB.L[2]);
  return O;
}
/*                                                                              */
export function barGlove(side, o, K) {
  const off = o.shot === 'work' ? 0 : o.shot === 'work2' ? 5 : null;
  const mine = BARS.filter((b) => b.who === o.who && b.s === side);
  if (off == null || !mine.length || typeof o.perform !== 'function' || !o.fixtures?.hold) return null;
  const palm =
    o.who === 'b' && side === 'L'
      ? (st) => {
          if (st.t == null || !st.skin) return null;
          const u = st.t + off - EV.tRel;
          return u > 0 && u < 0.38 ? u : null;
        }
      : () => null;
  const find = (st) => {
    if (st.t == null || !st.skin) return null;
    const t = st.t + off;
    for (const b of mine) {
      const u = (t - b.t0) * b.dir;
      if (u > -Math.max(b.lead, b.tlead) && u < b.fall) return [b, u];
    }
    return null;
  };
  const fits = new Map();
  const fitOf = (b) => {
    if (!fits.has(b)) {
      let F = null;
      try {
        const r = o.perform(clamp(b.t0 - b.dir * 0.05 - off, 0, 5)),
          p = r?.[b.who];
        const c = (r?.contacts || []).find((c) => c.who === b.who && c.hand === side);
        if (p && c)
          F = K.resolve(
            { grip: 1, kind: p.gripKind?.[side] || 'rail', skin: solve(p).skin['hand' + side], contact: c },
            side,
            o,
          );
      } catch {}
      fits.set(b, F);
    }
    return fits.get(b);
  };
  return {
    key: (st) => (find(st) || palm(st) != null ? '|bar' + st.t.toFixed(4) : ''),
    apply(st, R, M) {
      const pu = palm(st);
      if (pu != null) {
        const w = smooth(0, 0.1, pu) * (1 - smooth(0.26, 0.38, pu)),
          P0 = M.pose;
        const pose = {
          ...P0,
          f: P0.f.map((q) => [
            mix(q[0], Math.min(q[0], -6), w),
            mix(q[1], Math.min(q[1], 4), w),
            mix(q[2], Math.min(q[2], 2), w),
            q[3],
          ]),
        };
        let r = {};
        try {
          r = o.perform(st.t) || {};
        } catch {}
        if (!r.sat?.pos) return M;
        const c = K.b2h(K.invP(st.skin, add(r.sat.pos, qrot(r.sat.quat, [-WING, -0.07, -0.16])), 1), side, 1);
        const n = norm(K.b2h(K.invP(st.skin, qrot(r.sat.quat, [-1, 0, 0]), 0), side, 0));
        const S = {
          kind: 'flat',
          c,
          n,
          sdf: (p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2],
        };
        return { ...M, pose, S, push: 1 - smooth(0.28, 0.36, pu) };
      }
      const hit = find(st);
      if (!hit) return M;
      const [b, u] = hit;
      let F = R.mix ? (R.mix[0].kind === 'rail' ? R.mix[0] : R.mix[1]) : R;
      if (F.kind !== 'rail') return M;
      const H0 = fitOf(b);
      if (H0 && H0.kind === 'rail' && !R.mix && !st.contact) {
        F = H0;
        M = K.poseMixed({ ...H0, grip: R.grip });
      }
      const g = K.solveGrip('rail', F.c, F.axis, F.r),
        G = g.pose;
      const w = b.amt * smooth(-b.lead, b.open, u) * (1 - smooth(b.hold, b.fall, u));
      const wt = b.tamt * smooth(-b.tlead, b.topen, u) * (1 - smooth(b.hold, b.fall, u));
      const seat = smooth(-b.lead, -b.lead * 0.5, u) * (1 - smooth(b.hold * 0.7, b.fall, u));
      const P0 = M.pose;
      const T = K.xformOf(G),
        base = K.tp(T, G.th.P[0]);
      const H = [base];
      if (b.on === 'lever') THUMB_OUT.forEach((d, i) => H.push(madd(H[i], norm(d), K.THUMB.L[i])));
      else {
        const ax = g.S.axis,
          fw = perp([1, 0, 0], ax),
          up = cross(ax, fw),
          R = g.S.r + 0.02;
        const at = (al, f, h) => madd(madd(madd(g.S.c, ax, al), fw, f), up, h);
        const al0 = dot(sub(base, g.S.c), ax);
        const goal = [
          at(al0 + 0.03, -R - 0.012, -0.004),
          at(al0 + 0.055, -R - 0.004, -0.008),
          at(al0 + 0.075, -R + 0.006, -0.008),
        ];
        goal.forEach((q, i) => H.push(madd(H[i], norm(sub(q, H[i])), K.THUMB.L[i])));
      }
      const th = H.map((p) => K.ti(T, p));
      const pose = {
        pitch: mix(P0.pitch, G.pitch, seat),
        yaw: mix(P0.yaw, G.yaw, seat),
        t: mix3(P0.t, G.t, seat),
        cup: mix(P0.cup, G.cup, seat),
        f: P0.f.map((q, i) => q.map((v, k) => mix(v, (b.on === 'lever' ? OPEN : EASY)[i][k], w))),
        th: { P: arcAbout(K, T, g.S, P0.th.P, th, wt), D: P0.th.D },
      };
      const roll = F.fit ? mix(M.roll, F.fit, seat) : M.roll;
      let r = {};
      try {
        r = o.perform(st.t) || {};
      } catch {}
      const B = barAt(b.on, r, b.who);
      if (!B) return M;
      let c = K.b2h(K.invP(st.skin, B.c, 1), side, 1),
        ax = norm(K.b2h(K.invP(st.skin, B.ax, 0), side, 0));
      if (roll) {
        const cs = Math.cos(roll),
          sn = Math.sin(roll),
          un = (v, k) => {
            const y = v[1] - K.G[1] * k,
              z = v[2] - K.G[2] * k;
            return [v[0], y * cs - z * sn + K.G[1] * k, y * sn + z * cs + K.G[2] * k];
          };
        c = un(c, 1);
        ax = un(ax, 0);
      }
      const S = {
        kind: 'rail',
        c,
        axis: ax,
        r: B.r,
        sdf: (p) => {
          const x = p[0] - c[0],
            y = p[1] - c[1],
            z = p[2] - c[2],
            a = x * ax[0] + y * ax[1] + z * ax[2];
          const d = Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)) - B.r;
          return Math.max(d, B.lo - a, a - B.hi);
        },
      };
      return { pose, S: u <= 0 && u <= b.start && M.S ? M.S : S, push: 1, roll };
    },
  };
}
