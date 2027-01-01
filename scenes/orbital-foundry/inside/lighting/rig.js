//
//
//
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  nm = (a) => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const rot = (q, v) => {
  const t = [2 * (q[1] * v[2] - q[2] * v[1]), 2 * (q[2] * v[0] - q[0] * v[2]), 2 * (q[0] * v[1] - q[1] * v[0])];
  return [
    v[0] + q[3] * t[0] + q[1] * t[2] - q[2] * t[1],
    v[1] + q[3] * t[1] + q[2] * t[0] - q[0] * t[2],
    v[2] + q[3] * t[2] + q[0] * t[1] - q[1] * t[0],
  ];
};
const RIG = 14; //
export const RIGF = RIG * 4;

export const RIG_DEFAULT = {
  minWide: 500, //
  minRange: 250, //
  key: 0.6,
  kick: 0.4, //
  face: 0.15,
  lift: 0.5, //
  stand: 1.25,
  spread: 0.12,
  wrap: 0.15,
  shadow: 0.2,
  kickShadow: 0.4,
  sat: 1.5,
  dome: 0.1,
  domeOut: 1,
  domeFace: 0.45,
  domeUp: 0.8,
  domeSide: 0.6, //
  subj: 1.1,
  rest: 1.3,
  restSun: 1,
  subjSun: 1,
  spill: 0.25,
  rim: 0.14,
  rimRest: 0.6,
  rimW: 6,
  ex: 1.0,
  coolRest: 0.1,
  day: {
    ex: 1.1,
    subj: 2,
    rest: 3,
    restSun: 1.35,
    subjSun: 1.05,
    warm: 0.14,
    ao: 1.15,
    rake: 0.5,
    coolRest: 0.06,
    dome: 0.12,
    domeOut: 3,
    domeFace: 0.4,
    domeUp: 0.7,
    domeSide: 0.6,
  },
};

export const RIGS = {
  //
  lamp: { key: 0.55, kick: 0.35, face: 0.15, lift: 0.35, dome: 0.07, domeOut: 1.6, rest: 1.2, spill: 0.3 },
  //
  twilight: {
    key: 0.3,
    kick: 0.25,
    face: 0.3,
    lift: 0.5,
    dome: 0.2,
    domeOut: 1.4,
    domeCol: [0.72, 0.88, 1.18],
    rest: 1.6,
    sat: 1.2,
    spill: 0.1,
    rim: 0.1,
    grade: { contrast: 1.12 },
    day: {
      ex: 1.15,
      rest: 3.5,
      subj: 2.4,
      restSun: 1.2,
      warm: 0.06,
      dome: 0.18,
      domeOut: 2.6,
      domeCol: [0.85, 0.92, 1.05],
      ao: 1.05,
    },
  },
  //
  rake: {
    key: 0.85,
    kick: 0.8,
    face: -0.05,
    lift: 0.15,
    stand: 1.1,
    spread: 0.08,
    shadow: 0.12,
    kickShadow: 0.3,
    wrap: 0.1,
    sat: 2.1,
    dome: 0.05,
    domeOut: 1.8,
    domeCol: [0.7, 0.86, 1.2],
    rest: 1.0,
    subj: 0.9,
    spill: 0.45,
    rim: 0.3,
    rimW: 7,
    rimRest: 0.7,
    grade: { contrast: 1.22, saturation: 1.2 },
    day: {
      ex: 1.08,
      rest: 2.2,
      subj: 1.8,
      restSun: 1.7,
      subjSun: 1.1,
      warm: 0.22,
      dome: 0.08,
      domeOut: 3,
      domeCol: [0.72, 0.88, 1.15],
      rake: 0.75,
      grade: { contrast: 1.22, saturation: 1.2 },
    },
  },
  //
  //
  //
  //
  sourced: {
    key: 0,
    kick: 0.3,
    spill: 0.1,
    dome: 0.06,
    domeOut: 1.2,
    domeFace: 0,
    domeCol: [0.75, 0.88, 1.15],
    rest: 1.2,
    subj: 0.45,
    rim: 0.4,
    rimW: 7,
    rimRest: 0.7,
    sat: 1.4,
    most: { key: 0, kick: 0.3, spill: 0.1 },
    work: { weldK: 3, meltK: 5, respMelt: 5, spillReach: 9, sharp: 10 },
    grade: { contrast: 1.22, saturation: 1.2, bright: 0.7 },
    day: {
      ex: 1.08,
      rest: 1.5,
      subj: 1.3,
      restSun: 2.3,
      subjSun: 1.6,
      warm: 0.08,
      cool: 0,
      planet: 1,
      coolRest: 0,
      dome: 0.06,
      domeOut: 1.6,
      domeCol: [0.72, 0.88, 1.15],
      rake: 0.5,
      grade: { contrast: 1.22, saturation: 1.2, split: 0.2, bright: 0.6 },
    },
  },
};

//
export function capTrims(T) {
  if (T.most && !T.free) for (const k in T.most) T[k] = Math.min(T[k] ?? 0, T.most[k]);
  return T;
}

export const isFlood = (l, o = RIG_DEFAULT) =>
  (l.kind === 'lamp' || l.kind === 'flood') && !l.end && !l.dir && (l.range || 0) >= (o.minRange ?? 250);

//
export function findSubject(s, ctx) {
  const scene = ctx.scene,
    f = s.focus,
    cands = [];
  const shown = (I) => {
    try {
      return !scene.visibleAt || scene.visibleAt(I.id, s.t);
    } catch (e) {
      return !I.shots;
    }
  };
  for (const [ix, I] of (scene.instances || []).entries()) {
    if (!I.bounds) continue;
    const size = len(sub(I.bounds.max, I.bounds.min)) / 2;
    if (size < f.radius * 0.4 || size > f.radius * 3) continue;
    if (I.shots && I.shots.length && !I.shots.includes(s.shot.id)) continue;
    if (!shown(I)) continue;
    let C = add(I.bounds.min, sub(I.bounds.max, I.bounds.min), 0.5),
      H = sub(I.bounds.max, I.bounds.min).map((v) => v / 2),
      A = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
    const mb = I.model?.bounds;
    try {
      if (mb?.min && scene.poseAt) {
        const m = Array.from(scene.poseAt(I.id, s.t)),
          ax = [0, 4, 8].map((o) => [m[o], m[o + 1], m[o + 2]]),
          sc = ax.map(len),
          lc = add(mb.min, sub(mb.max, mb.min), 0.5);
        C = ax.reduce((c, a, k) => add(c, a, lc[k]), [m[12], m[13], m[14]]);
        A = ax.map(nm);
        H = sub(mb.max, mb.min).map((v, k) => (v / 2) * sc[k]);
      }
    } catch (e) {
      /*                   */
    }
    cands.push({ C, H, A, inst: (I.index ?? ix) + 1, size, d: len(sub(C, f.center)) });
  }
  for (const m of ctx.plan?.mainMasses || [])
    if (m.center && m.extent) {
      const H = m.extent.map((v) => v / 2),
        size = len(H);
      if (size < f.radius * 0.4 || size > f.radius * 3) continue;
      const q = m.quat || [0, 0, 0, 1];
      cands.push({
        C: m.center,
        H: H.map((v) => v * 1.1),
        A: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ].map((a) => rot(q, a)),
        inst: 0,
        size,
        d: len(sub(m.center, f.center)) + f.radius * 0.6,
      });
    }
  const c = cands.sort((a, b) => a.d - b.d)[0];
  return c && c.d < f.radius * 1.5 ? c : null;
}

//
const atLeast = (d, axis, want) => {
  const c = dot(d, axis);
  if (c >= want) return d;
  let side = sub(
    d,
    axis.map((v) => v * c),
  );
  if (len(side) < 1e-3) side = Math.abs(axis[1]) < 0.9 ? [axis[2], 0, -axis[0]] : [1, 0, 0];
  return nm(
    add(
      nm(side).map((v) => v * Math.sqrt(1 - want * want)),
      axis,
      want,
    ),
  );
};

//
export function makeRig(s, ctx, floods, o) {
  o = { ...RIG_DEFAULT, ...o };
  if (s.area.radius < o.minWide || !s.info.camera) return null;
  const S = findSubject(s, ctx);
  if (!S) return null;
  const c = s.info.camera,
    V = nm(sub(c.position, S.C));
  let U = S.A[1];
  const up = c.up || [0, 1, 0];
  if (dot(U, up) < 0) U = U.map((v) => -v);
  const L = floods
    .filter((l) => len(sub(l.pos, S.C)) < l.range * 1.3 + S.size)
    .map((l) => ({ l, d: nm(sub(l.pos, S.C)), D: len(sub(l.pos, S.C)), y: lum(l.color) }));
  return { S, V, U, L, sun: s.dir, ids: new Set(L.map((x) => x.l.id)) };
}

//
export function rigTrims(r, s, look) {
  const night = r.L.length > 0 || s.back > 0.3,
    base = { ...RIG_DEFAULT, ...look.rig, day: { ...RIG_DEFAULT.day, ...look.rig?.day } };
  const P = RIGS[look.rig?.style] || {},
    over = look.rig?.over || {};
  if (!night)
    return {
      night,
      ...base,
      grade: null,
      key: 0,
      kick: 0,
      rim: 0,
      coolRest: 0,
      spill: 0,
      ...base.day,
      ...P.day,
      ...over,
    };
  return { ...base, ...P, night, ...over };
}

//
export function packRig(out, o0, r, T, cam, K, sun) {
  out.fill(0, o0, o0 + RIGF);
  if (!r) return;
  const { S, V, U, L } = r,
    rel = (p) => sub(p, cam),
    C = rel(S.C),
    R = Math.max(...S.H);
  const put = (i, a, w) => out.set([a[0], a[1], a[2], w], o0 + i * 4);
  for (let k = 0; k < 3; k++)
    put(
      k,
      S.A[k].map((v) => v / S.H[k]),
      C[k],
    );
  put(3, [S.inst, T.subj, T.rest], R);
  //
  let nb = 0;
  const bank = (d, col, E, wrap, D) => {
    if (E <= 0 || nb >= 2) return;
    const y = lum(col) || 1,
      i = 6 + nb++ * 2;
    put(i, rel(add(S.C, d, D)), D);
    put(
      i + 1,
      col.map((v) => (Math.max(0, y + (v - y) * T.sat) / y) * E * K),
      wrap,
    );
  };
  const W = nm(add(U, V, -dot(U, V))),
    side = [W[1] * V[2] - W[2] * V[1], W[2] * V[0] - W[0] * V[2], W[0] * V[1] - W[1] * V[0]];
  const D = R * T.stand;
  let keyDir = null;
  if (L.length) {
    const merit = (x) => dot(x.d, V) * 2 + dot(x.d, U) * 0.7;
    const sorted = L.slice().sort((a, b) => merit(b) - merit(a)),
      lead = sorted[0];
    const merge = (g) => {
      const d = nm(g.reduce((a, x) => add(a, x.d), [0, 0, 0])),
        col = g.reduce((a, x) => add(a, x.l.color), [0, 0, 0]);
      return { d, col };
    };
    const near = sorted.filter((x) => dot(x.d, lead.d) > 0.6),
      far = sorted.filter((x) => dot(x.d, lead.d) <= 0.6);
    const A = merge(near);
    keyDir = atLeast(atLeast(A.d, U, T.lift), V, T.face);
    bank(keyDir, A.col, T.key, T.wrap, D);
    if (far.length) {
      const B = merge(far);
      const c =
        dot(B.d, V) > -0.2
          ? atLeast(
              B.d,
              V.map((v) => -v),
              0.2,
            )
          : B.d;
      bank(atLeast(c, U, 0.2), B.col, T.kick, T.wrap, D * 1.2);
    }
  }
  if (T.dome > 0 && T.limb) {
    //
    const c = T.domeCol || [1, 0.8, 0.6],
      y = lum(c) || 1,
      hz = nm(add(r.sun, W, -dot(r.sun, W)));
    put(10, nm(add(add(hz, W, -(T.limbDown ?? 0.6)), V, T.limbFace ?? 0.2)), T.domeOut);
    put(
      11,
      c.map((v) => ((v / y) * T.dome * K) / Math.PI),
      1,
    );
  } else if (T.dome > 0) {
    //
    const ref = keyDir || r.sun,
      sg = dot(ref, side) > 0 ? -1 : 1,
      c = T.domeCol || [0.8, 0.9, 1.1],
      y = lum(c);
    put(
      10,
      nm(
        add(
          add(
            V.map((v) => v * T.domeFace),
            W,
            T.domeUp,
          ),
          side,
          T.domeSide * sg,
        ),
      ),
      T.domeOut,
    );
    put(
      11,
      c.map((v) => ((v / y) * T.dome * K) / Math.PI),
      1,
    );
  }
  put(4, [T.subjSun, T.restSun, T.spill], nb);
  put(5, [T.spread, T.shadow, T.kickShadow], T.coolRest);
  const sy = lum(sun) || 1,
    tint = [1, 0.72, 0.45];
  put(
    12,
    tint.map((v) => v * T.rim * K * Math.min(1, sy / K + 0.4)),
    T.rimW,
  );
  put(13, [T.rimRest, T.rimNear || 0, 0], 1);
}
