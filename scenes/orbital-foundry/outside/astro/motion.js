//
//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  QI,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qnorm,
  qlog,
  qexp,
  qlook,
  qfromto,
  xf,
  xinv,
} from './math.js';
import {
  DIM,
  solve,
  ik2,
  boneQ,
  gripQ,
  wristFor,
  fromCom,
  GRIP,
  limitRot,
  limitWrist,
  wristAngles,
  handFrom,
  wristLoad,
  WRIST,
} from './rig.js';
import { solveHold, basePole, swivelFor, swivelPole } from './grip.js';

export const HZ = 120;
const MASS = 215,
  INERTIA = 28; //

/* 
                                                               
                                                                        
 */
export function profile(c0, v0, c1, v1, T, shape = 'push') {
  const f =
    shape === 'shove'
      ? (u) => Math.sin(Math.PI * Math.pow(u, 0.8)) ** 1.5
      : shape === 'hit'
        ? (u) => Math.sin(Math.PI * Math.pow(u, 0.55)) ** 2
        : (u) => Math.sin(Math.PI * u) ** 2;
  const g = (u) => Math.sin(2 * Math.PI * u) * Math.sin(Math.PI * u) ** 0.5;
  //
  const n = 200;
  let F1 = 0,
    G1 = 0,
    F2 = 0,
    G2 = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n,
      a = f(u),
      b = g(u);
    F1 += a / n;
    G1 += b / n;
    F2 += (a * (1 - u)) / n;
    G2 += (b * (1 - u)) / n;
  }
  const det = F1 * G2 - G1 * F2,
    A = [0, 0, 0],
    B = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const dv = (v1[k] - v0[k]) / T,
      dc = (c1[k] - c0[k] - v0[k] * T) / (T * T);
    A[k] = (dv * G2 - G1 * dc) / det;
    B[k] = (F1 * dc - dv * F2) / det;
  }
  return (u) => {
    const a = f(clamp(u)),
      b = g(clamp(u));
    return [A[0] * a + B[0] * b, A[1] * a + B[1] * b, A[2] * a + B[2] * b];
  };
}
/*                                                                                                        */
export function pulse(v0, v1, T, skew = 0.8) {
  const f = (u) => Math.sin(Math.PI * Math.pow(clamp(u), skew)) ** 1.5;
  const n = 400;
  let I = 0,
    J = 0;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n,
      a = f(u);
    I += a / n;
    J += (a * (1 - u)) / n;
  }
  const dv = sub(v1, v0);
  return { a: (u) => mul(dv, f(u) / I / T), dc: add(mul(v0, T), mul(dv, (T * J) / I)) };
}
export function rprofile(q0, w0, q1, w1, T, shape) {
  return profile([0, 0, 0], w0, qlog(qmul(q1, qinv(q0))), w1, T, shape);
}

/* 
                     
          
                        
                                                                          
                                                                                       
    
 */
export function simulate(plan) {
  const dt = 1 / HZ,
    t0 = plan.t0 ?? -1,
    n = Math.ceil((plan.t1 - t0) * HZ) + 1;
  let c = plan.c,
    v = plan.v || [0, 0, 0],
    q = plan.q,
    w = plan.w || [0, 0, 0];
  const S = [];
  const phases = plan.phases.map((p) => ({ ...p }));
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt;
    const held = plan.contacts.filter((k) => t >= k.t0 - 1e-6 && t < k.t1);
    let a = [0, 0, 0],
      al = [0, 0, 0];
    const ph = phases.find((p) => t >= p.t0 - 1e-6 && t < p.t1 - 1e-6);
    if (ph) {
      const T = ph.t1 - ph.t0,
        u = (t + dt / 2 - ph.t0) / T;
      if (!ph.init) {
        ph.init = true;
        if (ph.enter) ph.enter({ c, v, q, w }, ph);
        if (ph.c) ph.fa = profile(c, v, ph.c, ph.v || [0, 0, 0], T, ph.shape);
        if (ph.q) ph.fw = rprofile(q, w, ph.q, ph.w || [0, 0, 0], T, ph.rshape || ph.shape);
      }
      if (ph.fa) a = ph.fa(u);
      if (ph.fw) al = ph.fw(u);
      if (ph.drive) {
        const r = ph.drive({ c, v, q, w, a, al, held }, t, dt, u);
        if (r.a) a = r.a;
        if (r.al) al = r.al;
      }
    }
    //
    if (!held.length) {
      a = [0, 0, 0];
      al = [0, 0, 0];
    } else if (plan.couple) {
      //
      let r = [0, 0, 0];
      for (const k of held) r = add(r, sub(k.p, c));
      r = mul(r, 1 / held.length);
      const tq = mul(cross(r, mul(a, MASS)), (plan.couple / INERTIA) * (held.length > 1 ? 0.4 : 1));
      al = add(al, tq);
    }
    if (plan.ext) {
      const e = plan.ext(t, { c, v, q, w });
      if (e) {
        a = add(a, e.a || [0, 0, 0]);
        al = add(al, e.al || [0, 0, 0]);
      }
    }
    if (ph?.follow && held.length) {
      //
      const n = ph.follow(t + dt),
        n2 = ph.follow(t + 2 * dt),
        vN = mul(sub(n2.c, n.c), 1 / dt),
        wN = mul(qlog(qmul(n2.q, qinv(n.q))), 1 / dt);
      S.push({ t, c, v, q, w, a: mul(sub(vN, v), 1 / dt), held: held.length });
      c = n.c;
      q = n.q;
      v = vN;
      w = wN;
      continue;
    }
    S.push({ t, c, v, q, w, a, held: held.length });
    c = add(c, add(mul(v, dt), mul(a, 0.5 * dt * dt)));
    v = mad(v, a, dt);
    const wm = mad(w, al, dt / 2);
    q = qnorm(qmul(qexp(mul(wm, dt)), q));
    w = mad(w, al, dt);
  }
  return track(S, t0);
}
export function track(S, t0) {
  const at = (t) => {
    const x = clamp((t - t0) * HZ, 0, S.length - 1.001),
      i = Math.floor(x),
      f = x - i,
      A = S[i],
      B = S[i + 1];
    return {
      c: mix(A.c, B.c, f),
      v: mix(A.v, B.v, f),
      q: qslerp(A.q, B.q, f),
      w: mix(A.w, B.w, f),
      a: A.a,
      held: A.held,
    };
  };
  return { S, t0, at };
}

//
const side = (s) => (s ? -1 : 1);
const shoulderL = (s) => [DIM.shoulder[0] * side(s), DIM.shoulder[1], DIM.shoulder[2]];

/*                                                            */
const KINDS = {
  handrail: 'rail',
  bar: 'rail',
  pgt: 'tool',
  pistol: 'tool',
  handle: 'strap',
  webbing: 'strap',
  cargo: 'strap',
  flat: 'push',
  press: 'push',
  palm: 'push',
};
export const kindOf = (k) => {
  const v = k.hold || k.kind;
  if (typeof v === 'string') return KINDS[v] || v;
  if (v && typeof v === 'object') return v.from && v.to ? 'rail' : 'strap';
  return typeof k.p === 'function' ? 'strap' : 'rail';
};

/*                                                      */
function gripOn(k, s, T, prev) {
  const p = typeof k.p === 'function' ? k.p(T.t) : k.p;
  const ax = typeof k.axis === 'function' ? k.axis(T.t) : k.axis;
  const sh = xf(T, shoulderL(s));
  let ap = norm(sub(p, sh));
  if (k.out) ap = norm(mad(ap, k.out, -(k.press ?? 0.6)));
  ap = reject(ap, ax);
  if (len(ap) < 0.2) ap = reject(k.out ? mul(k.out, -1) : qrot(T.q, [0, 0, 1]), ax);
  ap = norm(ap);
  if (prev) ap = norm(reject(mix(prev, ap, 0.15), ax));
  return { p, ap, q: gripQ(side(s), mul(ax, k.thumb || 1), ap) };
}

const armIK = (s, w, pole) => {
  const sh = shoulderL(s),
    k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12),
    d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1));
  return { k, q2: boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1]))) };
};
const softUp = (x, m = 0.08) => (x > m ? x : x < -m ? 0 : (x + m) ** 2 / (4 * m));
/*                                                                          */
const offHull = (w, lim, m) => {
  const r = Math.hypot(w[1], w[2]),
    u = softUp(lim - r, m);
  return u > 0 ? [w[0], (w[1] * (r + u)) / r, (w[2] * (r + u)) / r] : w;
};

/*                                                        */
function turnPole(s, w, a, b, e) {
  const d = norm(sub(w, shoulderL(s)));
  let A = reject(a, d),
    B = reject(b, d);
  if (len(A) < 1e-3 || len(B) < 1e-3) return e < 0.5 ? a : b;
  A = norm(A);
  B = norm(B);
  const ang = Math.atan2(dot(cross(A, B), d), dot(A, B));
  return qrot(qaxis(d, ang * e), A);
}
//
function turnPoleWay(s, w, a, b, e, way) {
  const d = norm(sub(w, shoulderL(s)));
  let A = reject(a, d),
    B = reject(b, d);
  if (len(A) < 1e-3 || len(B) < 1e-3) return e < 0.5 ? a : b;
  A = norm(A);
  B = norm(B);
  let ang = Math.atan2(dot(cross(A, B), d), dot(A, B));
  if (way > 0 && ang < -Math.PI / 2) ang += 2 * Math.PI;
  else if (way < 0 && ang > Math.PI / 2) ang -= 2 * Math.PI;
  return qrot(qaxis(d, ang * e), A);
}
const softMin = (v, m, k = 0.05) => m + softUp(v - m, k);
const softMax = (v, m, k = 0.05) => m - softUp(m - v, k);
/*                                                                                           */
function tidyArm(s, w, T, inv, hullR, fwd, inner = 0.3) {
  const sg = s ? -1 : 1,
    sh = shoulderL(s);
  w = [sg * softMin(w[0] * sg, inner, 0.06), w[1], w[2]];
  const d = sub(w, sh),
    L = softMax(softMin(len(d), 0.4, 0.05), 0.53, 0.03);
  w = mad(sh, norm(d), L);
  const sw = xf(T, sh),
    ww = xf(T, w),
    r = Math.hypot(sw[1], sw[2]),
    up = [0, sw[1] / r, sw[2] / r];
  //
  const v = sub(ww, sw),
    h = dot(v, up),
    need = hullR + 0.28 - r;
  const h2 = Math.min(L * 0.9, softMin(h, need, 0.08));
  if (h2 <= h + 1e-6) return w;
  const tg = add(
    reject(v, up),
    mul(reject(qrot(T.q, fwd ? [sg * 0.5, 0.3, fwd] : [sg, 0.2, 0]), up), (fwd ? 3 : 1.5) * (h2 - h)),
  );
  return xf(inv, add(sw, add(mul(up, h2), mul(norm(tg), Math.sqrt(Math.max(0, L * L - h2 * h2))))));
}
/*                                                                      */
function swingArm(s, a, b, e) {
  const sh = shoulderL(s),
    A = sub(a, sh),
    B = sub(b, sh),
    la = len(A),
    lb = len(B);
  const na = mul(A, 1 / la),
    nb = mul(B, 1 / lb);
  return mad(sh, qrot(qslerp(QI, qfromto(na, nb), e), na), lerp(la, lb, e));
}
const ease = (u) => {
  u = clamp(u);
  return 0.7 * (0.5 - 0.5 * Math.cos(Math.PI * u)) + 0.3 * (u - (Math.sin(2 * Math.PI * u) / (2 * Math.PI)) * 0.5);
};

/*                                                                    */
const calmEase = (u) => u * u * (3 - 2 * u);

/* 
                                                    
                                                                                                                                     
 */
export function perform(tr, o) {
  const E = o.energy ?? 1,
    dt = 1 / HZ,
    S = tr.S,
    N = S.length;
  const C = [0, 1].map((s) => o.contacts.filter((k) => k.hand === s).sort((a, b) => a.t0 - b.t0));
  const Ts = S.map((st) => ({ ...fromCom(st.q, st.c), t: st.t }));
  const idx = (t) => clamp(Math.round((t - tr.t0) * HZ), 0, N - 1);
  const end = o.end ?? (S[N - 1].t > 5.6 ? S[N - 1].t : 5);
  //
  for (const s of [0, 1])
    for (const k of C[s]) {
      k.i0 = clamp(Math.ceil((k.t0 - tr.t0) * HZ - 1e-6), 0, N - 1);
      k.i1 = Math.max(k.i0, idx(k.t1));
      if (k.i1 === k.i0) {
        if (k.i1 < N - 1) k.i1++;
        else k.i0--;
      }
      const kind = kindOf(k);
      const solveAs =
        k.fixed || (kind === 'tool' && k.rollSpan == null)
          ? 'fixed'
          : ['rail', 'tool', 'strap', 'push'].includes(kind)
            ? kind
            : 'rail';
      k.sol = solveHold(k, s, Ts.slice(k.i0, k.i1 + 1), HZ, {
        kind: solveAs,
        hullR: o.hullR,
        tidy: !!o.clear,
        show: k.eye ? (k.show ?? 4) : 0,
        room: k.room || 0,
        lim: k.lim || 0,
        bend: k.bend || 0,
        pole:
          (k.q || k.press >= 10) && o.free
            ? (o.free(s, clamp((Math.max(k.t0, 0) + Math.min(k.t1, end)) / 2, 0, end)) || {}).pole
            : null,
      });
      k.G = k.sol.G;
      k.side = k.sol.thumb;
    }
  const gAt = (k, i) => k.G[clamp(i - k.i0, 0, k.G.length - 1)];
  const freeDefault = (s, t) => ({
    wrist: [side(s) * 0.33, 0.14, 0.3],
    dir: [-side(s) * 0.3, -0.4, 0.85],
    back: [side(s), 0.4, 0],
    grip: 0.3,
  });
  const legDefault = (s, t) => [side(s) * 0.17, -0.76, s ? -0.06 : 0.04];
  //
  const legs = [0, 1].map(() => ({ p: null, v: [0, 0, 0] }));
  const arms = [0, 1].map(() => ({ p: null, v: [0, 0, 0] }));
  let pel = [0, 0, 0],
    pelV = [0, 0, 0];
  const out = new Array(N);
  const reachT = o.reach ?? 0.38,
    relT = o.release ?? 0.3;
  for (let i = 0; i < N; i++) {
    const st = S[i],
      T = Ts[i],
      t = st.t,
      inv = xinv(T);
    const velAt = (p) => add(st.v, cross(st.w, sub(p, st.c)));
    //
    const pt = o.pelvis ? o.pelvis(t) : [-0.15, 0, 0];
    const aL = qrot(inv.q, st.a),
      wL = qrot(inv.q, st.w);
    //
    const kk0 = o.clear ? 0.02 : 0.05,
      kick = [aL[2] * kk0, 0, -aL[0] * kk0];
    const tgt = add(pt, mul(kick, E));
    const wl = mul(wL, -0.12 * E);
    const goal = add(tgt, wl);
    pelV = add(pelV, mul(sub(mul(sub(goal, pel), o.pelK ?? 90), mul(pelV, o.pelD ?? 11)), dt));
    if (i === 0) pel = pt;
    pel = mad(pel, pelV, dt);
    const pr = [
      clamp(pel[0], -0.55, o.arch ?? 0.2),
      clamp(pel[1], -0.6, 0.6),
      clamp(pel[2], -(o.side ?? 0.25), o.side ?? 0.25),
    ];
    const pelvisQ = qexp(pr);
    const input = { pelvisQ, arm: [], leg: [] };
    for (const s of [0, 1]) {
      const sg = side(s);
      //
      if (o.feet) {
        const f = o.feet(s, t);
        input.leg.push({
          ankle: xf(inv, f.ankle),
          footQ: qmul(inv.q, f.q),
          pole: f.pole ? qrot(inv.q, f.pole) : [sg * 0.3, 0, 1],
        });
      } else {
        const L = legs[s],
          rest = (o.legs || legDefault)(s, t);
        const restP = add(DIM.waist, qrot(pelvisQ, sub(rest, DIM.waist)));
        const goalW = xf(T, restP),
          gv = velAt(goalW);
        if (!L.p) {
          L.p = goalW;
          L.v = gv;
        }
        const k = (o.legK ?? 40) * (o.pair ? 1 : s ? 0.85 : 1.1),
          d = o.legD ?? 8;
        const acc = sub(mul(sub(goalW, L.p), k), mul(sub(L.v, gv), d));
        L.v = mad(L.v, acc, dt);
        L.p = mad(L.p, L.v, dt);
        let off = sub(L.p, goalW);
        const m = (o.legMax ?? 0.32) * Math.max(0.3, E);
        if (o.clear) {
          const l = len(off);
          if (l > m) {
            L.p = mad(goalW, off, m / l);
          }
          if (l > 1e-6) off = mul(off, (m * Math.tanh(l / m)) / l);
        } else if (len(off) > m) {
          off = mul(norm(off), m);
          L.p = add(goalW, off);
        }
        let an = xf(inv, add(goalW, mul(off, clamp(E, 0, 1.3))));
        let lpole = qrot(pelvisQ, [sg * (o.splay ?? 0.3), 0.1, 1]);
        if (o.clear) {
          //
          const hp = add(DIM.waist, qrot(pelvisQ, sub([sg * DIM.hip[0], DIM.hip[1], 0], DIM.waist)));
          let v = sub(an, hp);
          const ll = len(v);
          v = mad(
            [0, 0, 0],
            norm([
              sg * softMin(v[0] * sg, o.legIn ?? 0.0, 0.06),
              softMax(v[1], o.legUp ?? -0.45),
              softMax(softMin(v[2], o.legBack ?? -0.4), o.legFwd ?? 0.55),
            ]),
            ll,
          );
          an = add(hp, v);
          const hw = xf(T, hp),
            w = xf(T, an),
            rw = Math.hypot(w[1], w[2]),
            upW = [0, w[1] / rw, w[2] / rw];
          const kk = xf(T, ik2(hp, an, DIM.thigh, DIM.shin, lpole, 0.15).mid);
          const a1 = softUp(o.hullR + o.clear - rw, 0.12),
            a2 = softUp((o.hullR + o.clear * 0.8 - Math.hypot(kk[1], kk[2])) * 1.8, 0.12);
          const want = Math.sqrt(a1 * a1 + a2 * a2);
          L.lift = L.lift == null ? want : lerp(L.lift, want, want > L.lift ? 0.12 : 0.04);
          if (L.lift > 1e-4) {
            const v2 = sub(xf(inv, mad(hw, norm(sub(mad(w, upW, L.lift), hw)), ll)), hp);
            an = mad(
              hp,
              norm([
                sg * softMin(v2[0] * sg, o.legIn ?? -0.02, 0.06),
                softMax(v2[1], o.legUp ?? -0.45),
                softMax(softMin(v2[2], o.legBack ?? -0.42), o.legFwd ?? 0.55),
              ]),
              ll,
            );
          }
        } else {
          //
          an = [sg * Math.max(0.1, an[0] * sg), Math.min(an[1], -0.35), clamp(an[2], -0.55, 0.6)];
          if (o.hullR) {
            let w = xf(T, an);
            const r = Math.hypot(w[1], w[2]),
              lim = o.hullR + 0.2;
            if (r < lim) {
              w = [w[0], (w[1] * lim) / r, (w[2] * lim) / r];
              an = xf(inv, w);
              L.p = w;
            }
          }
        }
        input.leg.push({
          ankle: an,
          pitch: (o.pitch ?? 0.3) + (o.toe == null ? 0.1 : 0.03) * s,
          toe: o.toe,
          pole: lpole,
        });
      }
      //
      const fr = (o.free || freeDefault)(s, t) || freeDefault(s, t);
      const A = arms[s],
        gw = xf(T, fr.wrist),
        gv = velAt(gw);
      if (!A.p) {
        A.p = gw;
        A.v = gv;
      }
      A.v = mad(A.v, sub(mul(sub(gw, A.p), o.armK ?? 70), mul(sub(A.v, gv), o.armD ?? 9)), dt);
      A.p = mad(A.p, A.v, dt);
      let ao = sub(A.p, gw);
      if (o.clear) {
        const l = len(ao);
        if (l > 0.1) A.p = mad(gw, ao, 0.1 / l);
        if (l > 1e-6) ao = mul(ao, (0.08 * Math.tanh(l / 0.08)) / l);
      } else if (len(ao) > 0.15) {
        ao = mul(norm(ao), 0.15);
        A.p = add(gw, ao);
      }
      const aimed = !!(fr.q && (fr.tool || fr.local || fr.exact));
      let fw = aimed ? fr.wrist : xf(inv, add(gw, mul(ao, E * (fr.stiff ? 0.2 : 1))));
      const guard = !!(o.hullR && o.clear) && !aimed;
      const clearArm = (w) => tidyArm(s, w, T, inv, o.hullR, o.armFwd, o.armIn);
      if (guard && !o.calm) fw = clearArm(fw);
      //
      const fq = aimed ? fr.q : fr.q ? qmul(inv.q, fr.q) : fr.ang ? QI : boneQ(norm(fr.dir), fr.back);
      const pole0f = fr.pole || basePole(s, fw[1]);
      let wrist = fw,
        hq = fq,
        grip = fr.grip ?? 0.3,
        locked = false,
        w8 = 0,
        hold = null;
      const list = C[s];
      let cur = null,
        prev = null,
        next = null;
      for (const k of list) {
        if (t >= k.t0 && t < k.t1) cur = k;
        else if (k.t1 <= t) prev = k;
        else if (k.t0 > t && !next) next = k;
      }
      const loc = (g, k) => {
        const q = qmul(inv.q, g.q);
        return { q, w: sub(xf(inv, g.p), qrot(q, k.sol.seat.at)), pole: g.pole };
      };
      let calmPole = false,
        gpole = null,
        seat = null,
        from = null,
        to = null,
        mixW = 0,
        direct = false,
        hA = 0,
        hB = 0;
      const hOf = (k, j) => {
        const q = xf(Ts[j], gAt(k, j).w);
        return Math.hypot(q[1], q[2]) - o.hullR;
      };
      const endA = (k, i) => {
        const key = i === k.i0 ? 'a0' : 'a1';
        if (k[key]) return k[key];
        const g = k.G[i - k.i0],
          { q2 } = armIK(s, g.w, g.pole);
        return (k[key] = wristAngles(q2, k.sol.rigid ? g.lq : limitWrist(q2, g.lq, s, 1.05), s));
      };
      if (cur) {
        const L = loc(gAt(cur, i), cur);
        wrist = L.w;
        hq = L.q;
        locked = true;
        w8 = 1;
        gpole = L.pole;
        seat = cur.sol.seat;
        const gt = o.gripT ?? 1;
        grip = lerp(0.55, cur.grip ?? 1, smooth(0, 0.1 * gt, t - cur.t0));
        if (cur.t1 - t < 0.06 * gt) grip = lerp(0.5, grip, (cur.t1 - t) / (0.06 * gt));
        hold = {
          kind: kindOf(cur),
          closure: Math.min(lerp(0.7, 1, smooth(0, 0.08 * gt, t - cur.t0)), lerp(0.7, 1, (cur.t1 - t) / (0.06 * gt))),
          held: true,
          t0: cur.t0,
          t1: cur.t1,
          on: cur.on,
          contact: cur,
        };
      } else {
        let rt = next?.reach ?? reachT,
          lt = prev?.release ?? relT;
        const gap = prev && next ? next.t0 - prev.t1 : 9;
        if (guard && rt + lt > gap) {
          const k = gap / (rt + lt);
          rt *= k;
          lt *= k;
        }
        const lift = (k, amt) => {
          const u = k.up || k.out;
          return qrot(inv.q, mul((typeof u === 'function' ? u(t) : u) || qrot(T.q, [0, 0, -1]), amt));
        };
        //
        const endL = (k, i, e) => {
          const g = gAt(k, i),
            L = loc(g, k);
          if (!guard) return L;
          const c = 1 - smooth(0.2, 1, e),
            sh = shoulderL(s),
            dv = sub(L.w, sh),
            dl = len(dv);
          //
          const lw = dl > 0.6 ? mad(sh, dv, 0.6 / dl) : L.w;
          return { q: qslerp(L.q, g.lq, c), w: mix(lw, g.w, c), pole: g.pole };
        };
        if (o.calm) {
          //
          const rel = (k, j) => {
            const g = gAt(k, j),
              j2 = j + 6 < N ? j + 6 : j - 6,
              I2 = xinv(Ts[j2]);
            return mul(sub(sub(xf(I2, g.p), qrot(qmul(I2.q, g.q), k.sol.seat.at)), g.w), HZ / (j2 - j));
          };
          const through = prev && next && gap < (o.through ?? 3);
          const seg = through
            ? [prev, next, (t - prev.t1) / gap, gap]
            : next && next.t0 - t < rt
              ? [null, next, 1 - (next.t0 - t) / rt, rt]
              : prev && t - prev.t1 < lt
                ? [prev, null, (t - prev.t1) / lt, lt]
                : null;
          if (seg) {
            const [ka, kb, u0, T] = seg,
              u = clamp(u0),
              e = (kb?.ease || ka?.ease || calmEase)(u);
            const a = ka ? gAt(ka, ka.i1).w : fw,
              b = kb ? gAt(kb, kb.i0).w : fw,
              via = kb?.via || ka?.via;
            if (ka) ka.vOut ||= rel(ka, ka.i1);
            if (kb) kb.vIn ||= rel(kb, kb.i0);
            //
            const bleed = (x, tau) => tau * (1 - Math.exp(-Math.max(0, x) / tau));
            const A0 = ka ? mad(a, ka.vOut, bleed(u * T, Math.min(o.calmTau ?? 0.25, T * 0.25))) : a,
              B0 = kb ? mad(b, kb.vIn, -bleed((1 - u) * T, Math.min(o.calmIn ?? 0.15, T * 0.2))) : b;
            wrist = mix(A0, B0, e);
            if (via) wrist = add(wrist, mul(sub(via, mix(a, b, 0.5)), 4 * e * (1 - e)));
            //
            const sh = shoulderL(s),
              dv = sub(wrist, sh),
              dl = len(dv),
              cap = Math.max(0.55, len(sub(a, sh)), len(sub(b, sh))) + 0.005;
            wrist = mad(sh, dv, lerp(dl, softMax(dl, cap, 0.04), smooth(0, 0.2, Math.min(u, 1 - u))) / dl);
            const pa = ka ? gAt(ka, ka.i1).pole : pole0f,
              pb = kb ? gAt(kb, kb.i0).pole : pole0f;
            if (kb?.steady) {
              if (kb.way == null) {
                const d = norm(sub(mix(a, b, 0.5), sh)),
                  A = norm(reject(pa, d)),
                  B = norm(reject(pb, d));
                kb.way = Math.atan2(dot(cross(A, B), d), dot(A, B)) < 0 ? -1 : 1;
              }
              gpole = turnPoleWay(s, wrist, pa, pb, e, kb.way);
            } else gpole = turnPole(s, wrist, pa, pb, e);
            calmPole = true;
            if (ka && kb) {
              from = endA(ka, ka.i1);
              to = endA(kb, kb.i0);
              mixW = e;
              w8 = 1;
              const k = u < 0.5 ? ka : kb,
                near = Math.min(t - ka.t1, kb.t0 - t);
              grip = lerp(0.5, 0.15, smooth(0, 0.45, near));
              hold = {
                kind: kindOf(k),
                closure: 0.7 * (1 - smooth(0, 0.3, near)),
                held: false,
                t0: k.t0,
                t1: k.t1,
                on: k.on,
                contact: k,
                open: smooth(0, 0.45, near),
              };
            } else if (kb) {
              to = endA(kb, kb.i0);
              mixW = e;
              w8 = e;
              const near = kb.t0 - t;
              grip = lerp(lerp(grip, 0.12, smooth(0, 0.5, u)), 0.55, 1 - smooth(0, 0.3, near));
              hold = {
                kind: kindOf(kb),
                closure: 0.7 * (1 - smooth(0, 0.3, near)),
                held: false,
                t0: kb.t0,
                t1: kb.t1,
                on: kb.on,
                contact: kb,
                open: smooth(0, 0.5, u),
              };
            } else {
              to = endA(ka, ka.i1);
              mixW = 1 - e;
              w8 = 1 - e;
              const near = t - ka.t1;
              grip = lerp(0.5, grip, smooth(0, 0.5, near));
              hold = {
                kind: kindOf(ka),
                closure: 0.7 * (1 - smooth(0, 0.3, near)),
                held: false,
                t0: ka.t0,
                t1: ka.t1,
                on: ka.on,
                contact: ka,
                open: Math.sin(Math.PI * u),
              };
            }
          }
        } else if (gap < (guard ? 0.8 : rt + lt + 0.1)) {
          //
          const u = (t - prev.t1) / gap,
            e = guard && !o.calm ? ease(u) : smoother(0, 1, u);
          const a = endL(prev, prev.i1, 1 - e),
            b = endL(next, next.i0, e);
          gpole = turnPole(s, mix(a.w, b.w, e), a.pole, b.pole, e);
          const arc = Math.sin(Math.PI * u) * (next.arc ?? 0.12);
          wrist = add(guard ? swingArm(s, a.w, b.w, e) : mix(a.w, b.w, e), lift(next, arc));
          hq = qslerp(a.q, b.q, e);
          from = endA(prev, prev.i1);
          to = endA(next, next.i0);
          mixW = e;
          direct = true;
          hA = hOf(prev, prev.i1);
          hB = hOf(next, next.i0);
          grip = lerp(0.5, 0.12, Math.sin(Math.PI * u));
          w8 = 1;
          const k = u < 0.5 ? prev : next;
          hold = {
            kind: kindOf(k),
            closure: 0.7 * (1 - smooth(0, 0.3, Math.min(u, 1 - u))),
            held: false,
            t0: k.t0,
            t1: k.t1,
            on: k.on,
            contact: k,
            open: Math.sin(Math.PI * u),
          };
        } else if (next && next.t0 - t < rt) {
          const u = 1 - (next.t0 - t) / rt,
            e = guard && !o.calm ? ease(u) : smoother(0, 1, u),
            b = endL(next, next.i0, e);
          gpole = b.pole;
          wrist = add(guard ? swingArm(s, fw, b.w, e) : mix(fw, b.w, e), lift(next, Math.sin(Math.PI * u) * 0.08));
          hq = qslerp(fq, b.q, e);
          to = endA(next, next.i0);
          mixW = e;
          hA = 0.28;
          hB = hOf(next, next.i0);
          grip = u < 0.7 ? lerp(grip, 0.1, smooth(0, 0.5, u)) : lerp(0.1, 0.55, smooth(0.7, 1, u));
          w8 = e;
          hold = {
            kind: kindOf(next),
            closure: 0.7 * smooth(0.7, 1, u),
            held: false,
            t0: next.t0,
            t1: next.t1,
            on: next.on,
            contact: next,
            open: smooth(0, 0.5, u),
          };
        } else if (prev && t - prev.t1 < lt) {
          const u = (t - prev.t1) / lt,
            e = guard && !o.calm ? ease(u) : smoother(0, 1, u),
            a = endL(prev, prev.i1, 1 - e);
          gpole = a.pole;
          wrist = add(guard ? swingArm(s, a.w, fw, e) : mix(a.w, fw, e), lift(prev, Math.sin(Math.PI * u) * 0.06));
          hq = qslerp(a.q, fq, e);
          to = endA(prev, prev.i1);
          mixW = 1 - e;
          hA = 0.28;
          hB = hOf(prev, prev.i1);
          grip = lerp(0.3, grip, e) - 0.15 * Math.sin(Math.PI * u);
          w8 = 1 - e;
          hold = {
            kind: kindOf(prev),
            closure: 0.7 * (1 - smooth(0, 0.5, u)),
            held: false,
            t0: prev.t0,
            t1: prev.t1,
            on: prev.on,
            contact: prev,
            open: Math.sin(Math.PI * u),
          };
        }
      }
      if (!hold && fr.hold)
        hold = {
          kind: kindOf({ hold: fr.hold, on: fr.on }),
          closure: fr.closure ?? clamp(((fr.grip ?? 1) - 0.3) / 0.6),
          held: (fr.grip ?? 1) > 0.6,
          on: fr.on,
        };
      //
      let pole = fr.pole || basePole(s, wrist[1]);
      if (aimed && !cur) {
        if (A.sw == null || i % 6 === 0) A.swt = swivelFor(s, wrist, hq, fr.pole, A.sw ?? 0).a;
        A.sw = A.sw == null ? A.swt : lerp(A.sw, A.swt, 0.08);
        pole = swivelPole(s, wrist, fr.pole, A.sw);
      }
      if (guard && !cur && !o.calm) {
        //
        const free = direct ? Math.sin(Math.PI * mixW) : 1 - w8;
        if (direct) wrist = mix(wrist, clearArm(wrist), smooth(0, 1, free));
        if (to) {
          const bell = Math.sin(Math.PI * mixW),
            lim = lerp(hA, hB, mixW) - 0.01 + 0.07 * bell,
            q = xf(T, wrist),
            r = Math.hypot(q[1], q[2]);
          const up = softUp(o.hullR + lim - r, 0.04) * smooth(0, 0.3, bell);
          if (up > 0) wrist = xf(inv, [q[0], (q[1] * (r + up)) / r, (q[2] * (r + up)) / r]);
        }
        if (o.armOut && o.armOut[s] && to) {
          //
          const sh = shoulderL(s),
            k = Math.sin(Math.PI * mixW) ** 2;
          wrist = add(wrist, mul(o.armOut[s], k));
          const dv = sub(wrist, sh),
            dl = len(dv);
          wrist = mad(sh, norm(dv), lerp(dl, softMin(dl, 0.36, 0.08), k));
        }
        //
        const sh = shoulderL(s),
          el = armIK(s, wrist, pole).k.mid,
          ew = xf(T, el),
          r = Math.hypot(ew[1], ew[2]);
        const push = [sg * softUp(0.36 - el[0] * sg, 0.08) * 6, 0, 0];
        const upL = qrot(inv.q, [0, ew[1] / r, ew[2] / r]);
        pole = norm(mad(add(norm(pole), push), upL, Math.min(1.5, softUp(o.hullR + 0.22 - r, 0.1) * 8)));
      }
      if (gpole) pole = w8 >= 1 || calmPole ? gpole : turnPole(s, wrist, pole, gpole, w8);
      if (!cur && !aimed) {
        //
        const { q2 } = armIK(s, wrist, pole);
        const fa =
          from ||
          (fr.ang
            ? { flex: fr.ang[0], dev: fr.ang[1], pron: fr.ang[2], load: wristLoad(fr.ang[0], fr.ang[1]) }
            : wristAngles(q2, limitWrist(q2, fq, s), s));
        if (to) {
          const cap = Math.max(1, to.load, fa.load);
          let fl = lerp(fa.flex, to.flex, mixW),
            dv = lerp(fa.dev, to.dev, mixW);
          const l = wristLoad(fl, dv);
          if (l > cap) {
            fl = WRIST.c0 + ((fl - WRIST.c0) * cap) / l;
            dv = WRIST.d0 + ((dv - WRIST.d0) * cap) / l;
          }
          hq = handFrom(q2, s, fl, dv, lerp(fa.pron, to.pron, mixW));
        } else hq = handFrom(q2, s, fa.flex, fa.dev, fa.pron);
      }
      if (hold && hold.contact) hold.seat = hold.contact.sol.seat;
      input.arm.push({
        wrist,
        handQ: hq,
        grip: Math.max(0.05, grip),
        pole,
        locked,
        exact: true,
        at: seat ? seat.at : undefined,
        rigid: !!cur?.sol.rigid,
        spread: fr.spread || 0,
        hold,
      });
    }
    out[i] = { T, input };
  }
  const cache = new Map();
  const sample = (t) => {
    const x = clamp((t - tr.t0) * HZ, 0, N - 1.001),
      i = Math.floor(x),
      f = x - i;
    if (f < 1e-3) return solved(i);
    if (f > 0.999) return solved(i + 1);
    const A = out[i],
      B = out[i + 1];
    const T = { q: qslerp(A.T.q, B.T.q, f), p: mix(A.T.p, B.T.p, f) };
    const input = {
      pelvisQ: qslerp(A.input.pelvisQ, B.input.pelvisQ, f),
      arm: A.input.arm.map((a, s) => {
        const b = B.input.arm[s];
        return {
          ...a,
          wrist: mix(a.wrist, b.wrist, f),
          handQ: qslerp(a.handQ, b.handQ, f),
          grip: lerp(a.grip, b.grip, f),
          pole: mix(a.pole, b.pole, f),
          hold: a.hold && b.hold ? { ...a.hold, closure: lerp(a.hold.closure, b.hold.closure, f) } : a.hold,
        };
      }),
      leg: A.input.leg.map((a, s) => {
        const b = B.input.leg[s];
        return {
          ...a,
          ankle: mix(a.ankle, b.ankle, f),
          footQ: a.footQ && qslerp(a.footQ, b.footQ, f),
          pole: mix(a.pole, b.pole, f),
        };
      }),
    };
    return { T, P: solve(input) };
  };
  const solved = (i) => {
    let r = cache.get(i);
    if (!r) {
      r = { T: out[i].T, P: solve(out[i].input) };
      cache.set(i, r);
    }
    return r;
  };
  /*                                                               */
  const report = () => {
    const R = [];
    for (const s of [0, 1])
      for (const k of C[s]) {
        let worst = 0,
          at = 0,
          load = 0,
          lat = 0,
          fl = 0,
          dv = 0,
          pr = [999, -999];
        for (let i = k.i0; i < k.i1; i += 3) {
          if (S[i].t < 0) continue;
          const r = solved(i);
          const g = xf(r.T, xf(r.P.B[s ? 'handR' : 'handL'], k.sol.seat.at));
          const d = dist(g, gAt(k, i).p);
          if (d > worst) {
            worst = d;
            at = S[i].t;
          }
          const w = r.P.arm[s].wrist;
          if (w.load > load) {
            load = w.load;
            lat = S[i].t;
            fl = w.flex;
            dv = w.dev;
          }
          pr = [Math.min(pr[0], w.pron), Math.max(pr[1], w.pron)];
        }
        R.push({
          hand: s ? 'R' : 'L',
          t0: k.t0,
          t1: k.t1,
          miss: +worst.toFixed(3),
          at: +at.toFixed(2),
          load: +load.toFixed(2),
          lat: +lat.toFixed(2),
          flex: Math.round(fl),
          dev: Math.round(dv),
          pron: pr.map(Math.round).join('..'),
          roll: Math.round(k.sol.roll),
          sw: Math.round(k.sol.swivel),
          tilt: k.sol.seat.tilt,
          th: k.side,
        });
      }
    return R;
  };
  return { sample, report, track: tr, contacts: o.contacts };
}
