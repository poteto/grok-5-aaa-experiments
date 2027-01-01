//
import { mat, add, sub, mul, cross, qrot, xf, xmul, qbasis, clamp } from './math.js';
import { buildSuit, loadFabric } from './suit.js';
export { loadFabric };
import { solve, DIM, GRIP } from './rig.js';
import { seatGroup, seatGroups } from './x13clip-patch-seat.js';
// Moves each shoulder patch of a built suit into a seated group of its own.
const seatSuit = ({ model, soft, groups, ...rest }) => {
  const seats = seatGroups(model, soft);
  return {
    model,
    soft,
    groups: [...new Set(model.parts.map((p) => p.group))].filter((g) => g !== 'root'),
    seats,
    ...rest,
  };
};

const CACHE = new Map();
export function suitFor(o) {
  const k = JSON.stringify([o.lod, o.stripes, o.num, o.tools, o.skip]);
  if (!CACHE.has(k)) CACHE.set(k, seatSuit(buildSuit({ ...o, name: 'astronaut-' + CACHE.size })));
  return CACHE.get(k);
}

export function jointsOf(T, P, rings = RINGS) {
  const W = (p) => xf(T, p),
    B = P.B;
  return {
    pelvis: W(B.pelvis.p),
    chest: W(DIM.chest),
    head: W(DIM.head),
    waist: W(DIM.tether),
    handL: W(xf(B.handL, GRIP)),
    handR: W(xf(B.handR, GRIP)),
    footL: W(xf(B.footL, [0, -0.1, 0.06])),
    footR: W(xf(B.footR, [0, -0.1, 0.06])),
    com: W(DIM.com),
    elbowL: W(B.farmL.p),
    elbowR: W(B.farmR.p),
    kneeL: W(B.shinL.p),
    kneeR: W(B.shinR.p),
    shoulderL: W(B.uarmL.p),
    shoulderR: W(B.uarmR.p),
    hipL: W(B.thighL.p),
    hipR: W(B.thighR.p),
    tetherL: W(xf(rings.L.bone ? B[rings.L.bone] : B.chest, rings.L.p)),
    tetherR: W(xf(rings.R.bone ? B[rings.R.bone] : B.chest, rings.R.p)),
    gearFrame: mat(T.q, T.p),
  };
}
const RINGS = { L: { p: DIM.ring }, R: { p: [-DIM.ring[0], DIM.ring[1], DIM.ring[2]] } };

/* 
                                             
                                                                                        
                                                                                                         
                                                                                
 */
export function gripOf(T, P, s) {
  const A = P.arm[s],
    H = xmul(T, P.B[s ? 'handR' : 'handL']),
    h = A.hold || {};
  const st = h.seat,
    point = xf(H, st ? st.at : GRIP),
    up = qrot(H.q, st ? st.up : [0, 0, 1]),
    forward = qrot(H.q, st ? st.forward : [0, -1, 0]);
  const axis = qrot(H.q, st ? st.axis : [s ? 1 : -1, 0, 0]),
    X = cross(up, forward);
  return {
    side: s ? 'R' : 'L',
    kind: h.kind || null,
    closure: h.kind ? clamp(h.closure ?? 0) : 0,
    curl: A.grip,
    open: h.open || 0,
    held: !!h.held,
    t0: h.t0,
    t1: h.t1,
    on: h.on,
    point,
    axis,
    up,
    forward,
    matrix: mat(qbasis(X, up, forward), point),
    wrist: mat(H.q, H.p),
    twist: A.twist,
    bend: A.wrist,
    seat: st ? { name: st.name, tilt: st.tilt, pitch: st.pitch } : null,
  };
}

/*                                               */
export function makeBody(suit, perf) {
  const base = perf;
  const { soft, model, groups } = suit,
    n = soft.order.length,
    nv = soft.P.length;
  const ring = [0, 1, 2].map(() => ({
    t: NaN,
    P: null,
    T: null,
    O: new Float32Array(n * 3),
    N: new Float32Array(n * 3),
    G: null,
    M: null,
    done: false,
  }));
  const tmpP = new Float32Array(nv),
    tmpN = new Float32Array(nv);
  let next = 0,
    f2c = null;
  const at = (t) => {
    for (const r of ring) if (r.t === t) return r;
    const r = ring[next];
    next = (next + 1) % ring.length;
    const s = f2c ? f2c(perf(t), t) : perf(t);
    r.t = t;
    r.T = s.T;
    r.P = s.P || solve(s.input);
    r.done = false;
    r.s = s;
    r.M = mat(s.T.q, s.T.p);
    r.G = {};
    for (const g of groups) seatGroup(suit.seats, r.G, g, r.P);
    return r;
  };
  const skin = (r) => {
    if (r.done === true) return r;
    soft.run(r.P, tmpP);
    soft.normals(tmpP, tmpN);
    const ord = soft.order;
    for (let i = 0; i < n; i++) {
      const j = ord[i] * 3,
        k = i * 3;
      r.O[k] = tmpP[j];
      r.O[k + 1] = tmpP[j + 1];
      r.O[k + 2] = tmpP[j + 2];
      r.N[k] = tmpN[j];
      r.N[k + 1] = tmpN[j + 1];
      r.N[k + 2] = tmpN[j + 2];
    }
    r.done = true;
    return r;
  };
  const mover = (id) => ({
    id,
    model,
    pose: (t) => at(t).M,
    groups: (t) => at(t).G,
    deform: (t, out) => {
      if (globalThis.__noN) {
        const r = at(t);
        if (r.done === true) {
          out.set(r.O);
          return { normals: r.N };
        }
        soft.run(r.P, tmpP);
        const ord = soft.order;
        for (let i = 0; i < n; i++) {
          const j = ord[i] * 3,
            k = i * 3;
          out[k] = tmpP[j];
          out[k + 1] = tmpP[j + 1];
          out[k + 2] = tmpP[j + 2];
        }
        return { normals: r.N };
      }
      const r = skin(at(t));
      out.set(r.O);
      return { normals: r.N };
    },
  });
  return {
    model,
    suit,
    mover,
    layer: {
      base,
      f2c(f) {
        f2c = f;
        for (const r of ring) r.t = NaN;
      },
      set(f) {
        perf = f;
        for (const r of ring) r.t = NaN;
      },
    },
    add(S, id = 'astronaut') {
      const { id: i, model: m, pose, ...o } = mover(id);
      return S.move(i, m, pose, o);
    },
    pose: (t) => at(t).M,
    state: (t) => at(t),
    joints: (t) => {
      const r = at(t);
      return jointsOf(r.T, r.P, suit.rings);
    },
    grip: (t, side = 'R') => {
      const r = at(t);
      return gripOf(r.T, r.P, side === 'L' || side === 0 ? 0 : 1);
    },
    grips: (t) => {
      const r = at(t);
      return { L: gripOf(r.T, r.P, 0), R: gripOf(r.T, r.P, 1) };
    },
    matrix: (t, bone = 'chest') => {
      const r = at(t),
        b = xmul(r.T, r.P.B[bone]);
      return mat(b.q, b.p);
    },
    frame: (t, bone = 'chest') => {
      const r = at(t);
      return xmul(r.T, r.P.B[bone]);
    },
  };
}
