import { add, sub, scale, cross, len, norm, mix3, qFromTo, qFromBasis, qMul, qRot } from './math.js';
import { storageBuffer, indexBuffer } from './gpu.js';

export const LEGS = ['FL', 'FR', 'HL', 'HR'];
export const REGION = {
  body: 0,
  head: 1,
  ear: 2,
  leg: 3,
  tail: 4,
  white: 5,
  muzzle: 6,
  nose: 7,
  eye: 8,
  pad: 9,
  innerEar: 10,
};
const SPINE = ['pelvis', 'spine1', 'spine2', 'spine3', 'chest'],
  NECK = ['neck1', 'neck2', 'neck3'];
const LAYOUT = {
  position: 0,
  furLength: 3,
  normal: 4,
  furDensity: 7,
  tangent: 8,
  comb: 8,
  clump: 11,
  furColor: 12,
  rootColor: 12,
  region: 15,
  tipColor: 16,
  stiffness: 19,
};

const xp = (M, b, [x, y, z]) => {
  const o = b * 16;
  return [
    M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12],
    M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13],
    M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14],
  ];
};
const quatOf = (M, b) => {
  const o = b * 16;
  return qFromBasis(
    norm([M[o], M[o + 1], M[o + 2]]),
    norm([M[o + 4], M[o + 5], M[o + 6]]),
    norm([M[o + 8], M[o + 9], M[o + 10]]),
  );
};

export function writeBone(out, b, [x, y, z, w], p, r) {
  const o = b * 16;
  const m0 = 1 - 2 * (y * y + z * z),
    m1 = 2 * (x * y + z * w),
    m2 = 2 * (x * z - y * w),
    m4 = 2 * (x * y - z * w),
    m5 = 1 - 2 * (x * x + z * z),
    m6 = 2 * (y * z + x * w),
    m8 = 2 * (x * z + y * w),
    m9 = 2 * (y * z - x * w),
    m10 = 1 - 2 * (x * x + y * y);
  out.set(
    [
      m0,
      m1,
      m2,
      0,
      m4,
      m5,
      m6,
      0,
      m8,
      m9,
      m10,
      0,
      p[0] - (m0 * r[0] + m4 * r[1] + m8 * r[2]),
      p[1] - (m1 * r[0] + m5 * r[1] + m9 * r[2]),
      p[2] - (m2 * r[0] + m6 * r[1] + m10 * r[2]),
      1,
    ],
    o,
  );
  return out;
}

const chain = (I, B, names, f) => [
  ...names.map((n) => f(I[n], B[I[n]].head)),
  f(I[names.at(-1)], B[I[names.at(-1)]].tail),
];

export function makeMotion(skel, P, { H = () => 0, source = 'legacy', duration = 20 } = {}) {
  const I = skel.index,
    B = skel.bones,
    K = skel.marks;
  const events = P.contactEvents || [],
    breaths = P.breathEvents || [];
  const matrices = (t, out) => {
    const m = P.matrices(t, out);
    if (out && m !== out) {
      out.set(m);
      return out;
    }
    return m;
  };
  const controls = P.controls || P.debug?.controls || null;
  const evaluate = P.complete === false ? (t) => completeState(P, t, H, events, breaths) : P.evaluate;
  const rest = targetsFrom(
    I,
    B,
    K,
    skel,
    (b, p) => p.slice(),
    () => [0, 0, 0, 1],
  );
  const targets =
    P.targets ||
    ((t) => {
      const M = matrices(t),
        e = evaluate(t),
        T = targetsFrom(
          I,
          B,
          K,
          skel,
          (b, p) => xp(M, b, p),
          (b) => quatOf(M, b),
        );
      const c = controls?.(t);
      for (const l of LEGS) {
        const ev = events.find((v) => v.kind === 'paw' && v.leg === l && t >= v.t0 && t < v.t1);
        T.legs[l].planted = ev ? 1 : 0;
        T.legs[l].load = ev ? (ev.strength ?? 0.5) : 0;
      }
      Object.assign(T, {
        t,
        com: e.com,
        root: e.root,
        velocity: e.velocity,
        fwd: e.fwd,
        contacts: e.contacts,
        phase: e.phase,
        shake: e.shake || 0,
        breath: e.breath || 0,
      });
      Object.assign(T.head, { pos: e.head, nose: e.nose, mouth: e.mouth || e.nose, fwd: e.headFwd, jaw: c?.jaw ?? 0 });
      if (P.prey?.at) T.prey = P.prey.at(t);
      for (const s of ['L', 'R']) Object.assign(T.ears[s], c?.['ear' + s] || {}, { blink: channels(t)['blink' + s] });
      return T;
    });
  const channels = P.channels || ((t) => ({ blinkL: 0, blinkR: 0, pupil: 0.4, breath: 0.5 + 0.5 * Math.sin(t * 3.2) }));
  let imp = P.impact;
  if (imp === undefined) {
    const e = events.find((v) => v.kind === 'impact');
    imp = e
      ? {
          t: e.t0,
          position: [e.x, e.y, e.z],
          velocity: evaluate(e.t0).velocity,
          strength: e.strength ?? 1,
          radius: e.radius ?? 0.14,
        }
      : null;
  }
  const shown = B.map((b, i) => i).filter((i) => !/^(lid|eye|earTip)/.test(B[i].name));
  return {
    ...P,
    source,
    skel,
    bones: skel.names,
    boneCount: B.length,
    duration,
    matrices,
    evaluate,
    channels,
    controls,
    targets,
    restTargets: rest,
    contactEvents: events,
    breathEvents: breaths,
    impact: imp,
    bone(name, t, M = matrices(t)) {
      const b = I[name];
      if (b === undefined) throw new Error('no reference bone ' + name);
      return { q: quatOf(M, b), p: xp(M, b, B[b].head), tail: xp(M, b, B[b].tail) };
    },
    carry: (name, restPoint, t, M = matrices(t)) => xp(M, I[name], restPoint),
    joints: (t) => {
      const M = matrices(t);
      return shown.flatMap((b) => xp(M, b, B[b].head));
    },
    track(step = 0.25) {
      const o = [];
      for (let t = 0; t <= duration + 1e-6; t += step) {
        const c = evaluate(t).com;
        o.push([c[0], c[2]]);
      }
      return o;
    },
    bounds(margin = 0.6) {
      const T = this.track();
      const xs = T.map((p) => p[0]),
        zs = T.map((p) => p[1]);
      return [Math.min(...xs) - margin, Math.min(...zs) - margin, Math.max(...xs) + margin, Math.max(...zs) + margin];
    },
    retarget(bones, opts) {
      return makeRetarget(this, bones, opts);
    },
    proxy(opts) {
      return proxyBody(skel, opts);
    },
  };
}

function targetsFrom(I, B, K, skel, f, q) {
  const legs = {};
  for (const l of LEGS) {
    const g = skel.legs[l],
      ch = g.chain.map((b) => f(b, B[b].head)),
      last = g.chain.at(-1);
    ch.push(f(last, B[last].tail));
    const o = g.fore ? 1 : 0;
    legs[l] = {
      chain: ch,
      root: ch[o],
      mid: ch[o + 1],
      ankle: ch[o + 2],
      ball: ch[o + 3],
      toe: ch[o + 4],
      sole: f(last, g.sole),
      planted: 1,
      load: 0.5,
    };
  }
  const tail = skel.names.filter((n) => /^tail/.test(n));
  const hq = q(I.head);
  return {
    com: K.com.slice(),
    spine: chain(I, B, SPINE, f),
    neck: chain(I, B, NECK, f),
    tail: chain(I, B, tail, f),
    pelvisQ: q(I.pelvis),
    chestQ: q(I.chest),
    head: {
      atlas: f(I.head, skel.atlas),
      pos: f(I.head, K.head),
      nose: f(I.head, K.nose),
      mouth: f(I.jaw, K.mouth),
      fwd: norm(sub(f(I.head, K.nose), f(I.head, skel.atlas))),
      up: qRot(hq, [0, 1, 0]),
      q: hq,
      jaw: 0,
    },
    ears: Object.fromEntries(
      ['L', 'R'].map((s) => [
        s,
        {
          base: f(I['ear' + s], K.ear[s][0]),
          tip: f(I['earTip' + s], K.ear[s][2]),
          gaze: qRot(q(I['eye' + s]), K.gaze[s]),
        },
      ]),
    ),
    legs,
  };
}

function completeState(P, t, H, events, breaths) {
  const e = P.evaluate(t),
    c = e.com;
  const root = e.root || [c[0], H(c[0], c[2]), c[2]];
  const fwd = e.fwd || norm([e.head[0] - c[0], 0, e.head[2] - c[2]]);
  let velocity = e.velocity;
  if (!velocity) velocity = scale(sub(P.evaluate(t + 0.02).com, P.evaluate(t - 0.02).com), 25);
  let breath = e.breath;
  if (breath === undefined) {
    breath = 0;
    for (const v of breaths) {
      const u = (t - v.t) / v.duration;
      if (u > 0 && u < 1) breath = Math.max(breath, (v.strength ?? 0.5) * Math.sin(Math.PI * u) ** 1.5);
    }
  }
  return {
    root,
    velocity,
    fwd,
    headFwd: fwd,
    mouth: e.nose,
    breath,
    phase: 'stalk',
    snowOnHead: 0,
    shake: 0,
    contacts: events
      .filter((v) => (v.kind === 'paw' || v.kind === 'nose') && t >= v.t0 && t < v.t1)
      .map(({ t0, t1, path, ...v }) => v),
    ...e,
  };
}

export async function bakeControls(
  skel,
  { controls, duration, H = () => 0, hz = 120, contactEvents, breathEvents = [], impact, solver, post, ...more },
  pose,
) {
  pose ||= await import('../modules/fox/pose.js');
  const S = solver || pose.makeSolver(skel, H),
    t0 = -0.5,
    n = Math.ceil((duration + 1) * hz) + 1,
    nb = skel.bones.length;
  const all = new Float32Array(n * nb * 16),
    tmp = new Float32Array(nb * 16);
  for (let i = 0; i < n; i++) {
    const t = t0 + i / hz,
      c = controls(t),
      T = S.solve(c);
    if (post) post(T, t, c);
    pose.writeMatrices(skel, T, tmp);
    all.set(tmp, i * nb * 16);
  }
  const matrices = (t, out = new Float32Array(nb * 16)) => {
    const f = Math.min(Math.max((t - t0) * hz, 0), n - 1.001),
      i = Math.floor(f),
      u = f - i,
      a = i * nb * 16,
      b = a + nb * 16;
    for (let k = 0; k < nb * 16; k++) out[k] = all[a + k] + (all[b + k] - all[a + k]) * u;
    return out;
  };
  if (!contactEvents) {
    contactEvents = [];
    for (const l of LEGS) {
      let cur = null;
      for (let i = 0; i <= n; i++) {
        const t = t0 + i / hz,
          c = i < n ? controls(t) : null,
          k = c?.legs[l];
        if (k && k.planted > 0.5) {
          cur ||=
            contactEvents[
              contactEvents.push({
                kind: 'paw',
                leg: l,
                t0: t,
                t1: t,
                x: k.target[0],
                y: H(k.target[0], k.target[2]),
                z: k.target[2],
                radius: 0.03,
                depth: 0.03,
                dir: [Math.cos(k.heading || 0), Math.sin(k.heading || 0)],
                strength: 0.45,
              }) - 1
            ];
          cur.t1 = t + 1 / hz;
        } else cur = null;
      }
    }
    contactEvents.sort((a, b) => a.t0 - b.t0);
  }
  const I = skel.index,
    K = skel.marks;
  const evaluate = (t) => {
    const c = controls(t),
      M = matrices(t),
      nose = xp(M, I.head, K.nose);
    return {
      com: c.com,
      head: xp(M, I.head, K.head),
      nose,
      mouth: xp(M, I.jaw, K.mouth),
      headFwd: norm(sub(nose, xp(M, I.head, skel.atlas))),
      fwd: [Math.cos(c.heading), 0, Math.sin(c.heading)],
      shake: c.shake || 0,
      snowOnHead: c.snow || 0,
      ...(c.phase && { phase: c.phase }),
    };
  };
  const channels = (t) => {
    const c = controls(t);
    return { blinkL: c.blinkL, blinkR: c.blinkR, pupil: c.pupil, breath: 0.5 + 0.5 * Math.sin(t * 3.2) };
  };
  return { complete: false, matrices, evaluate, channels, controls, contactEvents, breathEvents, impact, ...more };
}

export function makeRetarget(motion, bones, { mode = 'chain', reach = 1 } = {}) {
  const S = motion.skel,
    nb = bones.length,
    src = [],
    al = [];
  bones.forEach((b, i) => {
    const s = S.index[b.from || b.name];
    if (s === undefined && !(b.parent >= 0))
      throw new Error(`retarget: bone '${b.name}' has no reference bone and no parent`);
    if (b.parent >= i) throw new Error(`retarget: parent of '${b.name}' must come first`);
    src[i] = s;
    const limb =
      s !== undefined &&
      (b.aim ?? /^(humerus|radius|meta|femur|tibia|[fh]toe|tail|neck|spine|pelvis|chest)/.test(S.names[s]));
    al[i] = limb ? qFromTo(sub(b.tail, b.head), sub(S.bones[s].tail, S.bones[s].head)) : [0, 0, 0, 1];
  });
  const W = bones.map((b, i) => {
    const n = src[i] === undefined ? '' : S.names[src[i]];
    return b.reach ?? (/^[fh]toe/.test(n) ? 1 : /^meta/.test(n) ? 0.66 : /^(radius|tibia)/.test(n) ? 0.33 : 0) * reach;
  });
  const reaim = bones.map(() => -1);
  bones.forEach((b, i) => {
    if (b.parent >= 0 && W[i] > 0 && len(sub(b.head, bones[b.parent].tail)) < 0.01) reaim[b.parent] = i;
  });
  return (t, out = new Float32Array(nb * 16)) => {
    const M = motion.matrices(t),
      Q = [],
      P = [];
    for (let i = 0; i < nb; i++) {
      const b = bones[i],
        s = src[i],
        up = b.parent ?? -1;
      Q[i] = s === undefined ? Q[up] : qMul(quatOf(M, s), al[i]);
      const abs = s === undefined ? null : xp(M, s, b.head);
      if (up < 0 || (mode === 'absolute' && abs)) P[i] = abs;
      else {
        P[i] = add(P[up], qRot(Q[up], sub(b.head, bones[up].head)));
        if (abs && W[i] > 0) {
          P[i] = mix3(P[i], abs, W[i]);
          if (src[up] !== undefined && reaim[up] === i)
            Q[up] = qMul(qFromTo(qRot(Q[up], sub(bones[up].tail, bones[up].head)), sub(P[i], P[up])), Q[up]);
        }
      }
    }
    for (let i = 0; i < nb; i++) writeBone(out, i, Q[i], P[i], bones[i].head);
    return out;
  };
}

const RADII = {
  pelvis: [0.055, 0.06, 0, 0.03],
  spine1: [0.05, 0.055, 0, 0.03],
  spine2: [0.058, 0.065, 0, 0.03],
  spine3: [0.065, 0.068, 0, 0.03],
  chest: [0.068, 0.06, 0, 0.035],
  neck1: [0.05, 0.045, 0, 0.035],
  neck2: [0.045, 0.04, 0, 0.035],
  neck3: [0.04, 0.04, 1, 0.03],
  head: [0.045, 0.018, 1, 0.015],
  earR: [0.018, 0.008, 2, 0.004],
  earL: [0.018, 0.008, 2, 0.004],
  humerus: [0.03, 0.02, 3, 0.012],
  radius: [0.017, 0.013, 3, 0.008],
  metacarpus: [0.013, 0.013, 3, 0.008],
  ftoe: [0.016, 0.014, 3, 0.008],
  femur: [0.045, 0.025, 3, 0.02],
  tibia: [0.022, 0.013, 3, 0.01],
  metatarsus: [0.013, 0.013, 3, 0.008],
  htoe: [0.016, 0.014, 3, 0.008],
};
export function proxyBody(skel, { scale: k = 1, drop = 0.035, coat = 1 } = {}) {
  const D = [],
    SI = [],
    SW = [],
    IX = [];
  let n = 0;
  const R = 10;
  const tube = (b, A, Z, ra, rb, reg, fur) => {
    const d = sub(Z, A),
      L = len(d),
      f = norm(d),
      u = norm(cross(Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], f)),
      v = cross(f, u);
    const rows = Math.max(3, Math.ceil(L / 0.015)),
      base = n;
    for (let i = -2; i <= rows + 2; i++) {
      const s = Math.min(1, Math.max(0, i / rows)),
        cap = i < 0 ? i / 2.2 : i > rows ? (i - rows) / 2.2 : 0,
        r0 = (ra + (rb - ra) * s) * k,
        w = Math.sqrt(1 - cap * cap);
      const c = add(mix3(A, Z, s), scale(f, cap * r0 * 0.6));
      for (let j = 0; j < R; j++) {
        const a = (j / R) * 2 * Math.PI,
          o = add(scale(u, Math.cos(a)), scale(v, Math.sin(a))),
          p = add(c, scale(o, r0 * w)),
          nn = norm(add(scale(o, w), scale(f, cap)));
        D.push(
          ...p,
          fur * coat,
          ...nn,
          fur ? 1 : 0,
          -f[0],
          -f[1],
          -f[2],
          0.5,
          0.2,
          0.08,
          0.03,
          reg,
          0.6,
          0.25,
          0.08,
          0.5,
        );
        SI.push(b, 0, 0, 0);
        SW.push(1, 0, 0, 0);
        if (i < rows + 2) {
          const q = n,
            q2 = n + ((j + 1) % R) - j;
          IX.push(q, q2, q + R, q2, q2 + R, q + R);
        }
        n++;
      }
    }
  };
  skel.bones.forEach((bn, b) => {
    const nm = bn.name,
      tl = /^tail(\d)/.exec(nm);
    let r = RADII[nm] || RADII[nm.slice(0, -1)];
    if (tl) {
      const g = (j) => 0.018 + 0.02 * Math.sin(Math.PI * Math.min(1, j / 8));
      r = [g(+tl[1]), +tl[1] === 7 ? 0.01 : g(+tl[1] + 1), 4, 0.05];
    }
    if (!r) return;
    const dn = SPINE.includes(nm) ? [0, -drop, 0] : [0, 0, 0];
    tube(b, add(bn.head, dn), nm === 'head' ? skel.marks.nose : add(bn.tail, dn), ...r);
  });
  const N = skel.marks.nose;
  tube(skel.index.head, add(N, [-0.005, 0, 0]), add(N, [0.005, 0, 0]), 0.01, 0.01, REGION.nose, 0);
  for (const s of ['L', 'R']) {
    const e = skel.marks.eye[s];
    tube(skel.index['eye' + s], e, add(e, [0.004, 0, 0]), 0.01, 0.01, REGION.eye, 0);
  }
  return {
    vertexCount: n,
    data: new Float32Array(D),
    skinIndex: new Uint16Array(SI),
    skinWeight: new Float32Array(SW),
    indices: new Uint32Array(IX),
  };
}

export const filledFrom = new WeakMap();
export function fillFox(motion, part = {}) {
  const fox = { ...part };
  filledFrom.set(fox, { part });
  if (!fox.boneMatrices) fox.boneMatrices = part.rig ? motion.retarget(part.rig, part.retarget) : motion.matrices;
  fox.bones ||= part.rig ? part.rig.map((b) => b.from || b.name) : motion.bones;
  fox.boneCount ||= fox.bones.length;
  const own = fox.boneMatrices;
  if (part.rig || part.boneMatrices)
    fox.boneMatrices = (t, out) => {
      const m = own(t, out);
      if (out && m && m !== out) {
        out.set(m);
        return out;
      }
      return m || out;
    };
  fox.contactEvents ??= motion.contactEvents;
  fox.breathEvents ??= motion.breathEvents;
  fox.impact = 'impact' in part ? part.impact : motion.impact;
  if (!fox.rest) {
    if (part.rig || part.boneMatrices)
      throw new Error('fillFox: a body with its own bones must supply rest (the skinned proxy mesh)');
    fox.rest = motion.proxy(part.proxyOptions);
  }
  if (!fox.evaluate) {
    const mk = part.marks,
      hb = fox.bones.indexOf('head'),
      jb = Math.max(fox.bones.indexOf('jaw'), -1);
    fox.evaluate = !mk
      ? motion.evaluate
      : (t) => {
          const e = motion.evaluate(t),
            M = fox.boneMatrices(t),
            o = { ...e };
          if (mk.head) o.head = xp(M, hb, mk.head);
          if (mk.nose) o.nose = xp(M, hb, mk.nose);
          if (mk.mouth) o.mouth = xp(M, jb < 0 ? hb : jb, mk.mouth);
          return o;
        };
  }
  if (!fox.joints)
    fox.joints = part.rig
      ? (t) => {
          const M = fox.boneMatrices(t);
          return part.rig.flatMap((b, i) => (/^(lid|eye|earTip)/.test(fox.bones[i]) ? [] : xp(M, i, b.head)));
        }
      : motion.joints;
  for (const k of ['prey', 'beats']) if (motion[k] !== undefined) fox[k] ??= motion[k];
  fox.motion = motion;
  delete fox.rig;
  delete fox.retarget;
  delete fox.marks;
  delete fox.proxyOptions;
  return fox;
}

export function attachSkin(device, fox) {
  if (fox.skin?.buffer) return null;
  const { data: D, vertexCount: n, skinIndex: I, skinWeight: W, indices } = fox.rest,
    out = new Float32Array(D),
    st = new Uint32Array(indices);
  const buffer = storageBuffer(device, D, 'foxSkin'),
    prevBuffer = storageBuffer(device, D, 'foxSkinPrev');
  fox.skin = {
    vertexCount: n,
    buffer,
    prevBuffer,
    stride: 20,
    layout: LAYOUT,
    indexBuffer: indexBuffer(device, st, 'foxIndex'),
    indexCount: st.length,
    indexFormat: 'uint32',
    proxy: true,
  };
  const put = (t, buf) => {
    const M = fox.boneMatrices(t);
    for (let v = 0; v < n; v++) {
      const o = v * 20;
      let x = 0,
        y = 0,
        z = 0,
        a = 0,
        b = 0,
        c = 0;
      for (let j = 0; j < 4; j++) {
        const w = W[v * 4 + j];
        if (!w) continue;
        const m = I[v * 4 + j] * 16,
          X = D[o],
          Y = D[o + 1],
          Z = D[o + 2],
          A = D[o + 4],
          B = D[o + 5],
          C = D[o + 6];
        x += w * (M[m] * X + M[m + 4] * Y + M[m + 8] * Z + M[m + 12]);
        y += w * (M[m + 1] * X + M[m + 5] * Y + M[m + 9] * Z + M[m + 13]);
        z += w * (M[m + 2] * X + M[m + 6] * Y + M[m + 10] * Z + M[m + 14]);
        a += w * (M[m] * A + M[m + 4] * B + M[m + 8] * C);
        b += w * (M[m + 1] * A + M[m + 5] * B + M[m + 9] * C);
        c += w * (M[m + 2] * A + M[m + 6] * B + M[m + 10] * C);
      }
      const l = Math.hypot(a, b, c) || 1;
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      out[o + 4] = a / l;
      out[o + 5] = b / l;
      out[o + 6] = c / l;
    }
    device.queue.writeBuffer(buf, 0, out);
  };
  return (f) => {
    put(f.time, buffer);
    put(f.time - (f.dt ?? 1 / 60), prevBuffer);
  };
}

export function checkFox(fox, duration) {
  const e = [];
  if (!fox) return ['world.fox is missing'];
  for (const k of ['evaluate', 'boneMatrices', 'joints'])
    if (typeof fox[k] !== 'function') e.push('world.fox.' + k + ' missing');
  for (const k of ['contactEvents', 'breathEvents', 'bones'])
    if (!Array.isArray(fox[k])) e.push('world.fox.' + k + ' must be an array');
  const r = fox.rest;
  if (
    !r ||
    r.data.length !== r.vertexCount * 20 ||
    r.skinIndex?.length !== r.vertexCount * 4 ||
    r.skinWeight?.length !== r.vertexCount * 4 ||
    !r.indices
  )
    e.push('world.fox.rest needs 20 floats and 4 weights per vertex plus indices');
  if (e.length) return e;
  let mx = 0;
  for (const i of r.skinIndex) if (i > mx) mx = i;
  if (mx >= fox.boneCount) e.push('world.fox.rest indexes a bone past boneCount');
  for (const t of [0, duration / 2, duration]) {
    const s = fox.evaluate(t);
    for (const k of ['root', 'com', 'head', 'nose', 'fwd', 'headFwd', 'velocity'])
      if (!s[k] || ![...s[k]].every(Number.isFinite)) e.push(`world.fox.evaluate(${t}).${k} invalid`);
    const M = fox.boneMatrices(t);
    if (M.length < fox.boneCount * 16 || !M.every(Number.isFinite)) e.push(`world.fox.boneMatrices(${t}) invalid`);
  }
  return e;
}
