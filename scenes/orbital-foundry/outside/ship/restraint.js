//
//
//
//
//
import * as k from './kit.js';
import * as PR from './profile.js';
const { sub, add, mul, madd, dot, cross, norm, len, D2R, basis } = k;

const flat = (v, n) => madd(v, n, -dot(v, n));
const isV = (v) => v && typeof v !== 'string' && v.length === 3 && typeof v[0] === 'number';
const qrot = ([x, y, z, w], [a, b, c]) => {
  const tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
};

//
//
export const FOOT = { x: 8.2, th: 57, h: 0.35, pitch: 60, yaw: -8 };
export function footOf(L) {
  const F = L?.foot;
  if (!F) return FOOT;
  if (F.pitch == null && Math.abs(F.x - 7.9) < 1e-6 && Math.abs(F.th - 58) < 1e-6)
    return { ...F, ...FOOT, ...(F.yaw != null ? { yaw: F.yaw } : {}) };
  return { ...F, h: F.h ?? FOOT.h, pitch: F.pitch ?? FOOT.pitch };
}
/*                                              */
export const withFoot = (L) =>
  L && L.foot && L.foot.pitch == null
    ? Object.assign(Object.create(Object.getPrototypeOf(L)), L, { foot: footOf(L) })
    : L;

/*                                                                                          */
export function footBase(L) {
  const F = footOf(L),
    n = k.rad(F.th * D2R),
    r = PR.radius(F.x) + F.h;
  const o = k.P(F.x, r, F.th * D2R),
    f0 = [-1, 0, 0],
    f90 = cross(n, f0);
  return { o, n, f0, f90, ground: k.P(F.x, PR.radius(F.x), F.th * D2R), pitch: F.pitch, h: F.h };
}
/*                                                           */
export function yawOf(B, d) {
  const v = flat(d, B.n);
  return Math.atan2(dot(v, B.f90), dot(v, B.f0)) / D2R;
}
export const dirOf = (B, yaw) => add(mul(B.f0, Math.cos(yaw * D2R)), mul(B.f90, Math.sin(yaw * D2R)));
/*
 */
export function footMatrix(B, yaw) {
  const d = dirOf(B, yaw),
    a = (B.pitch || 0) * D2R,
    c = Math.cos(a),
    s = Math.sin(a);
  const up = add(mul(B.n, c), mul(d, s)),
    z = sub(mul(d, c), mul(B.n, s));
  return basis(cross(B.n, d), up, z, B.o);
}

/*                                                             */
function bootYaw(B, crew, t) {
  if (!crew?.joints) return null;
  for (const id of ['B', ...(crew.ids || []).filter((i) => i !== 'B')]) {
    if (crew.has && !crew.has(id)) continue;
    const j = crew.joints(t, id);
    if (!j?.footL || !j.footR) continue;
    const mid = mul(add(j.footL, j.footR), 0.5),
      off = sub(mid, B.o);
    if (len(flat(off, B.n)) > 0.3 || Math.abs(dot(off, B.n)) > 0.3) continue;
    //
    try {
      const c = crew.raw?.crew?.[id];
      if (typeof c?.frame === 'function') {
        const a = c.frame(t, 'footL'),
          b = c.frame(t, 'footR');
        if (a?.q && b?.q && B.pitch) {
          //
          const l = flat(add(qrot(a.q, [1, 0, 0]), qrot(b.q, [1, 0, 0])), B.n);
          if (len(l) > 1) return yawOf(B, cross(norm(l), B.n));
        }
        if (a?.q && b?.q) {
          const d = flat(add(qrot(a.q, [0, 0, 1]), qrot(b.q, [0, 0, 1])), B.n);
          if (len(d) > 0.5) return yawOf(B, d);
        }
      }
    } catch {}
    const left = flat(sub(j.footL, j.footR), B.n);
    if (len(left) < 0.1) continue;
    let d = cross(norm(left), B.n);
    //
    if (!B.pitch && j.kneeL && j.kneeR) {
      const kn = flat(sub(mul(add(j.kneeL, j.kneeR), 0.5), mid), B.n);
      if (len(kn) > 0.12 && dot(norm(kn), d) < -0.8) d = mul(d, -1);
    }
    return yawOf(B, d);
  }
  return null;
}

const wrapA = (a) => ((((a + 540) % 360) + 360) % 360) - 180;

/* 
                                                           
                              
                                                                  
                                                                    
                                                 
                                                 
                                                            
                                                             
 */
export function heading(v, B, L, shot) {
  if (
    v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    !ArrayBuffer.isView(v) &&
    !v.toward &&
    !v.dir &&
    v.yaw === undefined
  )
    v = v[shot] ?? v.default;
  const one = (q) => {
    if (typeof q === 'number') return q;
    if (q === 'bay' || q === 'hatch') {
      const o = L[q];
      return yawOf(B, sub(k.P(o.x, PR.radius(o.x) + L.foot.h, o.th * D2R), B.o));
    }
    if (isV(q)) return yawOf(B, q);
    if (q?.toward) return yawOf(B, sub(q.toward, B.o));
    if (q?.dir) return yawOf(B, q.dir);
    if (typeof q?.yaw === 'number') return q.yaw;
    return null;
  };
  if (v == null || v === 'auto') return { auto: true };
  if (typeof v === 'function') return { at: (t) => one(v(t)) ?? 0 };
  if (Array.isArray(v) && Array.isArray(v[0])) {
    const K = v.map(([t, q]) => [t, one(q) ?? 0]);
    return {
      at: (t) => {
        if (t <= K[0][0]) return K[0][1];
        for (let i = 0; i < K.length - 1; i++)
          if (t <= K[i + 1][0]) {
            const [t0, a] = K[i],
              [t1, b] = K[i + 1];
            return a + wrapA(b - a) * k.smooth(t0, t1, t);
          }
        return K[K.length - 1][1];
      },
    };
  }
  const y = one(v);
  return y == null ? { auto: true } : { fixed: y };
}

/*                                       */
export function restraint(ctx, L, setting, fallback = 0, follow = true) {
  const B = footBase(L),
    dur = ctx.duration || ctx.dur || 5;
  let H = heading(setting, B, L, ctx.shot),
    solved = null,
    seen;
  const solve = () => {
    if (H.fixed !== undefined) return H;
    if (H.at) return H;
    const crew = ctx.crew || null;
    if (solved && seen === crew) return solved;
    seen = crew;
    solved = { fixed: fallback };
    //
    const raw = crew?.raw || ctx.built?.astro;
    const names = ['footYaw', 'footHeading', 'restraintYaw'];
    let pub = null;
    for (const o of [
      raw,
      raw?.handoff,
      raw?.perf,
      raw?.performance,
      raw?.shot,
      raw?.cast?.B,
      raw?.crew?.B,
      raw?.crew?.B?.perf,
      crew,
      crew?.handoff,
    ]) {
      for (const n of names) if (pub == null && o?.[n] != null) pub = o[n];
    }
    if (pub != null) {
      const h = heading(pub, B, L, ctx.shot);
      if (!h.auto) return (solved = h);
    }
    if (!crew || !follow) return solved;
    const S = [];
    for (let i = 0; i <= 20; i++) {
      const t = (dur * i) / 20,
        y = bootYaw(B, crew, t);
      if (y != null) S.push([t, y]);
    }
    if (!S.length) return solved;
    for (let i = 1; i < S.length; i++) S[i][1] = S[i - 1][1] + wrapA(S[i][1] - S[i - 1][1]);
    const ys = S.map((s) => s[1]),
      lo = Math.min(...ys),
      hi = Math.max(...ys);
    if (hi - lo < 4) return (solved = { fixed: wrapA(ys.reduce((a, b) => a + b, 0) / ys.length) });
    let last = S[0][1];
    return (solved = {
      at: (t) => {
        const y = bootYaw(B, crew, t);
        if (y != null) last = y;
        return last;
      },
    });
  };
  const yaw = (t) => {
    const h = solve();
    return h.at ? h.at(t || 0) : h.fixed;
  };
  const matrix = (t) => footMatrix(B, yaw(t));
  return {
    base: B,
    yaw,
    matrix,
    pitch: B.pitch,
    moves: () => !!solve().at,
    /*                                                                                                                */
    set(v) {
      H = heading(v, B, L, ctx.shot);
      solved = null;
      return yaw(0);
    },
    yawOf: (d) => yawOf(B, d),
    dirOf: (y) => dirOf(B, y),
    matrixAt: (y) => footMatrix(B, y),
  };
}

/*                                               */
export function frameAnchor(m, extra = {}) {
  const x = [m[0], m[1], m[2]],
    y = [m[4], m[5], m[6]],
    z = [m[8], m[9], m[10]],
    p = [m[12], m[13], m[14]];
  return { position: p, center: p, at: p, x, y, z, up: y, forward: z, left: x, matrix: Array.from(m), ...extra };
}

//
//
//
export const LIFT = 0.3;
export function slotSpec(L) {
  const o = PR.OPENINGS[1],
    size = L.bag?.size?.length === 3 ? L.bag.size : [0.7, 0.5, 0.42];
  const clear = [size[0] + 0.24, size[1] + 0.02, size[2] + 0.1]; //
  const cx = o.len / 2 - 0.1 - clear[2] / 2,
    cz = 0;
  const floor = -Math.max(o.depth - 0.03, size[1] + 0.03); //
  const lift = L.bay?.lift ?? LIFT; //
  return { o, size, clear, cx, cz, floor, lift };
}
export function slotAnchor(L) {
  const S = slotSpec(L),
    F = k.on(S.o.x, PR.HULL.r, S.o.th * D2R);
  const up = k.G.xfD(F, [0, 1, 0]),
    z = k.G.xfD(F, [-1, 0, 0]),
    x = cross(up, z);
  const seat = k.G.xfP(F, [S.cx, S.floor, S.cz]),
    seated = madd(seat, up, S.size[1] / 2);
  const floor = madd(seat, up, S.lift),
    c = madd(seated, up, S.lift);
  const m = basis(x, up, z, c);
  return frameAnchor(m, {
    size: [...S.size],
    clear: [...S.clear],
    floor,
    out: up,
    exit: madd(seated, up, S.size[1] + 0.1), //
    depth: -(S.floor + S.lift),
    seated,
    seatedMatrix: basis(x, up, z, seated),
    seat,
    lift: S.lift, //
  });
}

//
//
//
//
export function workSpec(L) {
  const S = slotSpec(L),
    x0 = S.cx - S.clear[2] / 2,
    sz = S.clear[0] / 2;
  const beam = { x: x0 - 0.1, w: 0.1, top: -0.012 };
  const bolts = [0.04, -0.14, -0.32].map((z) => [beam.x, beam.top + 0.032, z]);
  const brace = { c: [S.cx - 0.12, 0.14, sz + 0.07], len: 0.4 };
  //
  const unit = { cx: beam.x - beam.w / 2 - 0.03 - S.size[2] / 2, cy: S.floor + S.size[1] / 2, cz: 0 };
  return { S, beam, bolts, brace, unit };
}
/*                                                            */
export const WORK_POSE = { lean: 1.12, crouch: 1, bend: 0.4, side: 0.12 };
export function workAnchors(L) {
  const W = workSpec(L),
    F = k.on(W.S.o.x, PR.HULL.r, W.S.o.th * D2R);
  const P = (p) => k.G.xfP(F, p),
    D = (d) => k.G.xfD(F, d);
  const up = D([0, 1, 0]),
    drive = D([0, -1, 0]),
    axis = D([1, 0, 0]);
  const bolts = W.bolts.map(P),
    c = W.brace.c,
    h = W.brace.len / 2;
  const p = P(c),
    a = P([c[0] - h, c[1], c[2]]),
    b = P([c[0] + h, c[1], c[2]]);
  const grip = [P([c[0] - h + 0.06, c[1], c[2]]), P([c[0] + h - 0.06, c[1], c[2]])];
  return {
    bolts,
    boltFrames: bolts.map((q, i) => ({
      id: 'bolt-' + (i + 1),
      position: q,
      p: q,
      tip: q,
      normal: up,
      up,
      dir: drive,
      drive,
      size: 0.011,
    })),
    brace: {
      position: p,
      center: p,
      p,
      at: p,
      point: p,
      axis,
      up,
      normal: up,
      a,
      b,
      from: a,
      to: b,
      grip,
      len: W.brace.len,
      size: [0.035, 0.022],
      hand: 'L',
      hold: 'rail',
      on: 'bay',
    },
    workPose: { ...WORK_POSE, face: 'bay' },
  };
}
/*                                                                      */
export function unitMatrix(L) {
  const W = workSpec(L),
    F = k.on(W.S.o.x, PR.HULL.r, W.S.o.th * D2R);
  const up = k.G.xfD(F, [0, 1, 0]),
    z = k.G.xfD(F, [-1, 0, 0]);
  return basis(cross(up, z), up, z, k.G.xfP(F, [W.unit.cx, W.unit.cy, W.unit.cz]));
}
