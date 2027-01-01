//
//
import { anyMat } from './fit.js';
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
  perp,
  anyPerp,
  frameYZ,
  toW,
  dirW,
  fromMat,
  clamp,
} from './math.js';

const ALIAS = {
  pelvis: ['pelvis', 'hips', 'hip', 'root'],
  chest: ['chest', 'torso', 'spine', 'upperChest', 'spine2'],
  head: ['head', 'helmet'],
  handL: ['handL', 'lHand', 'L_hand', 'hand_l', 'hand_L', 'leftHand', 'gripL', 'palmL'],
  handR: ['handR', 'rHand', 'R_hand', 'hand_r', 'hand_R', 'rightHand', 'gripR', 'palmR'],
  footL: ['footL', 'lFoot', 'L_foot', 'foot_l', 'foot_L', 'leftFoot', 'ankleL'],
  footR: ['footR', 'rFoot', 'R_foot', 'foot_r', 'foot_R', 'rightFoot', 'ankleR'],
  waist: ['waist', 'tether', 'tetherPoint', 'tetherAttach', 'waistTether', 'dRing'],
  elbowL: ['elbowL', 'lElbow', 'elbow_l', 'leftElbow'],
  elbowR: ['elbowR', 'rElbow', 'elbow_r', 'rightElbow'],
  kneeL: ['kneeL', 'lKnee', 'knee_l', 'leftKnee'],
  kneeR: ['kneeR', 'rKnee', 'knee_r', 'rightKnee'],
  shoulderL: ['shoulderL', 'lShoulder', 'shoulder_l', 'leftShoulder'],
  shoulderR: ['shoulderR', 'rShoulder', 'shoulder_r', 'rightShoulder'],
  hipL: ['hipL', 'lHip', 'hip_l'],
  hipR: ['hipR', 'rHip', 'hip_r'],
  neck: ['neck'],
};
const isVec = (v) => v && typeof v !== 'string' && v.length === 3 && typeof v[0] === 'number';
function vec(v) {
  if (v == null) return null;
  if (isVec(v)) return [v[0], v[1], v[2]];
  if (v.length === 16) return [v[12], v[13], v[14]];
  if (typeof v.x === 'number') return [v.x, v.y, v.z];
  for (const k of ['position', 'pos', 'p', 'at', 'world', 'origin', 'matrix']) if (v[k] != null) return vec(v[k]);
  return null;
}
const isBody = (o) => o && typeof o === 'object' && (o.pelvis || o.chest || o.hips || o.head);

function frameIn(o) {
  for (const k of ['frame', 'matrix', 'root', 'body', 'chestFrame', 'chestMatrix', 'gearFrame']) {
    const m = o[k];
    if (m && m.length === 16) return fromMat(m);
    if (m?.matrix?.length === 16) return fromMat(m.matrix);
  }
  if (o.chest?.length === 16) return fromMat(o.chest);
  if (o.chest?.matrix?.length === 16) return fromMat(o.chest.matrix);
  return null;
}

/*                                      */
export function readJoints(o) {
  if (!o) return null;
  if (o.joints && typeof o.joints === 'object') o = { ...o, ...o.joints };
  const J = {};
  for (const k in ALIAS)
    for (const a of ALIAS[k]) {
      const v = vec(o[a]);
      if (v && isFinite(v[0] + v[1] + v[2])) {
        J[k] = v;
        break;
      }
    }
  if (!J.pelvis && !J.chest) return null;
  J.pelvis ||= mad(J.chest, norm(sub(J.chest, J.head || add(J.chest, [0, 1, 0]))), 0.35);
  const up = norm(sub(J.head || J.chest || add(J.pelvis, [0, 1, 0]), J.pelvis));
  J.chest ||= mad(J.pelvis, up, 0.35);
  J.head ||= mad(J.pelvis, up, 0.68);
  //
  const F0 = frameIn(o);
  let fwd = vec(o.forward || o.fwd || o.facing || o.front || o.chestFwd || o.dir) || (F0 && F0.z);
  let left = vec(o.left) || (F0 && F0.x);
  if (!left && o.right) left = mul(vec(o.right), -1);
  if (!fwd) {
    if (!left && J.shoulderL && J.shoulderR) left = sub(J.shoulderL, J.shoulderR);
    if (!left && J.hipL && J.hipR) left = sub(J.hipL, J.hipR);
    if (left) fwd = cross(left, up);
    else {
      let l = [0, 0, 0],
        f = [0, 0, 0];
      if (J.handL && J.handR) {
        l = add(l, norm(perp(sub(J.handL, J.handR), up), [0, 0, 0]));
        f = add(f, perp(sub(mix(J.handL, J.handR, 0.5), J.chest), up));
      }
      if (J.footL && J.footR) l = mad(l, norm(perp(sub(J.footL, J.footR), up), [0, 0, 0]), 0.5);
      if (J.kneeL && J.kneeR && J.footL && J.footR)
        f = mad(f, perp(sub(mix(J.kneeL, J.kneeR, 0.5), mix(J.pelvis, mix(J.footL, J.footR, 0.5), 0.5)), up), 2);
      fwd = len(l) > 0.2 ? cross(norm(l), up) : f;
      if (len(perp(fwd, up)) < 1e-3) fwd = len(f) > 1e-3 ? f : anyPerp(up);
    }
  }
  const F = (J.F = frameYZ(J.pelvis, F0 && dot(F0.y, up) > 0.8 ? F0.y : up, fwd));
  const s = (J.scale = clamp(dist(J.pelvis, J.head) / 0.68, 0.7, 1.4));
  const at = (x, y, z) => toW(F, [x * s, y * s, z * s]);
  J.shoulderL ||= at(0.24, 0.47, 0);
  J.shoulderR ||= at(-0.24, 0.47, 0);
  J.hipL ||= at(0.12, -0.05, 0);
  J.hipR ||= at(-0.12, -0.05, 0);
  J.handL ||= at(0.3, 0.15, 0.35);
  J.handR ||= at(-0.3, 0.15, 0.35);
  J.footL ||= at(0.14, -0.85, -0.05);
  J.footR ||= at(-0.14, -0.85, -0.05);
  const bend = (a, b, L, pole) => {
    const d = dist(a, b),
      m = mix(a, b, 0.5),
      h = Math.sqrt(Math.max(0, (L * L) / 4 - (d * d) / 4));
    return mad(m, norm(perp(pole, norm(sub(b, a))), anyPerp(norm(sub(b, a)))), h);
  };
  J.elbowL ||= bend(J.shoulderL, J.handL, 0.62 * s, dirW(F, [0.6, -0.8, -0.2]));
  J.elbowR ||= bend(J.shoulderR, J.handR, 0.62 * s, dirW(F, [-0.6, -0.8, -0.2]));
  J.kneeL ||= bend(J.hipL, J.footL, 0.9 * s, F.z);
  J.kneeR ||= bend(J.hipR, J.footR, 0.9 * s, F.z);
  J.given = !!J.waist && dist(J.waist, J.pelvis) > 0.08;
  J.waist ||= at(-0.24, 0.05, 0.08);
  J.raw = o;
  return J;
}

/*                                                               */
export const BODY = {
  chestFront: 0.28,
  chestHalfW: 0.17,
  chestHalfH: 0.16,
  torso: 0.2,
  head: 0.18,
  arm: 0.085,
  fore: 0.072,
  hand: 0.055,
  thigh: 0.125,
  shin: 0.1,
  pack: 0.16,
};

/*                                                                    */
export function capsules(J, B = BODY, out = []) {
  const F = J.F,
    s = J.scale,
    P = (o, x, y, z) => add(o, dirW(F, [x * s, y * s, z * s]));
  const cap = (a, b, r, tag) => out.push([a[0], a[1], a[2], b[0], b[1], b[2], r * s, tag]);
  //
  cap(P(J.pelvis, 0.07, 0.02, 0), P(J.chest, 0.08, 0.06, 0), B.torso * 0.85, 'torso');
  cap(P(J.pelvis, -0.07, 0.02, 0), P(J.chest, -0.08, 0.06, 0), B.torso * 0.85, 'torso');
  cap(P(J.pelvis, 0.16, 0.1, -0.28), P(J.pelvis, 0.16, 0.72, -0.28), B.pack, 'pack');
  cap(P(J.pelvis, -0.16, 0.1, -0.28), P(J.pelvis, -0.16, 0.72, -0.28), B.pack, 'pack');
  cap(P(J.chest, 0.06, 0, B.chestFront - 0.1), P(J.chest, -0.06, 0, B.chestFront - 0.1), 0.1, 'torso');
  cap(J.head, J.head, B.head, 'head');
  for (const k of ['L', 'R']) {
    cap(J['shoulder' + k], J['elbow' + k], B.arm, 'arm' + k);
    cap(J['elbow' + k], J['hand' + k], B.fore, 'fore' + k);
    cap(J['hip' + k], J['knee' + k], B.thigh, 'leg' + k);
    cap(J['knee' + k], J['foot' + k], B.shin, 'leg' + k);
  }
  return out;
}

const NAMES = ['A', 'B', 'C', 'D'];
const canon = (k, i) => {
  const s = String(k);
  const m = /^(?:astro|crew|ev)?[-_ ]?([a-d1-4])$/i.exec(s);
  if (m) return /\d/.test(m[1]) ? NAMES[+m[1] - 1] : m[1].toUpperCase();
  return s || NAMES[i];
};

//
const RIGMAP = {
  shoulderL: ['upperL', 'upperArmL', 'shoulderL'],
  shoulderR: ['upperR', 'upperArmR', 'shoulderR'],
  elbowL: ['foreL', 'forearmL', 'elbowL'],
  elbowR: ['foreR', 'forearmR', 'elbowR'],
  hipL: ['thighL', 'hipL'],
  hipR: ['thighR', 'hipR'],
  kneeL: ['shinL', 'kneeL'],
  kneeR: ['shinR', 'kneeR'],
};
function withRig(o, j, t) {
  const F = o.frames(t);
  if (!F) return j;
  const out = { ...j },
    m = anyMat(F.chest || F.spine3 || F.torso);
  if (m) out.frame = m;
  const names = o.rig?.names,
    rest = o.rig?.rest;
  if (names && rest)
    for (const k in RIGMAP) {
      if (out[k]) continue;
      for (const n of RIGMAP[k]) {
        const i = names.indexOf(n),
          M = F[n];
        if (i < 0 || !M) continue;
        const v = rest[i];
        out[k] = [0, 1, 2].map((c) => M[c] * v[0] + M[4 + c] * v[1] + M[8 + c] * v[2] + M[12 + c]);
        break;
      }
    }
  return out;
}

/*                                                                                                */
export function adaptCrew(src, ctx = {}) {
  if (!src) return null;
  const shot = ctx.shot;
  const call = (f, self, ...a) => {
    try {
      return f.apply(self, a);
    } catch (e) {
      return null;
    }
  };
  for (const k of ['crew', 'astro', 'astronauts', 'cast', 'performance', 'performers', 'actors']) {
    const v = src[k];
    if (v && typeof v === 'object' && !src.joints) {
      const r = adaptCrew(v, ctx);
      if (r) return { ...r, src: r.src || src, outer: src };
    }
  }
  const per = {};
  const one = (o, id) => {
    const f = o && (o.joints || o.jointsAt || o.getJoints);
    if (typeof f !== 'function') return;
    per[id] = (t) => {
      const j = f.call(o, t);
      if (!j || j.frame || j.forward) return j;
      try {
        if (typeof o.frame === 'function') {
          const m = anyMat(o.frame(t, 'chest'));
          if (m) return { ...j, frame: m };
        }
        if (typeof o.frames === 'function') return withRig(o, j, t);
      } catch (e) {
        /* none */
      }
      return j;
    };
  };
  if (Array.isArray(src)) src.forEach((o, i) => one(o, canon(o?.id ?? o?.name ?? NAMES[i], i)));
  else if (src instanceof Map) [...src].forEach(([k, o], i) => one(o, canon(k, i)));
  else {
    const f = src.joints || src.jointsAt || src.getJoints || src.crewJoints;
    if (typeof f === 'function') {
      //
      let probe = call(f, src, 0),
        get = (id, t) => f.call(src, t)[id],
        ids = null;
      if (!probe || (!isBody(probe) && !Object.values(probe).some((v) => isBody(v) || isBody(v?.joints)))) {
        const p2 = shot != null ? call(f, src, shot, 0) : null;
        if (p2 && Object.values(p2).some((v) => isBody(v) || isBody(v?.joints))) {
          probe = p2;
          get = (id, t) => f.call(src, shot, t)[id];
        } else {
          const names = src.ids || src.crewIds || src.names || ['A', 'B', 'C'];
          for (const [i, n] of [...names, 'a', 'b', 'c'].entries()) {
            if (per[canon(n, i)]) continue;
            if (isBody(call(f, src, n, 0))) per[canon(n, i)] = (t) => f.call(src, n, t);
            else if (isBody(call(f, src, 0, n))) per[canon(n, i)] = (t) => f.call(src, t, n);
          }
          probe = null;
        }
      }
      if (probe) {
        if (isBody(probe)) per[canon(src.id ?? 'A', 0)] = (t) => f.call(src, t);
        else {
          ids = Object.keys(probe).filter((k) => isBody(probe[k]) || isBody(probe[k]?.joints));
          ids.forEach((k, i) => {
            per[canon(probe[k].id ?? k, i)] = (t) => get(k, t);
          });
        }
      }
    } else if (f && typeof f === 'object')
      for (const [i, k] of Object.keys(f).entries()) {
        if (typeof f[k] === 'function') per[canon(k, i)] = f[k];
        else one(f[k], canon(k, i));
      }
    else
      for (const [i, k] of Object.keys(src).entries())
        if (src[k] && typeof src[k] === 'object') one(src[k], canon(k, i));
  }
  const ids = Object.keys(per).filter((id) => readJoints(call(per[id], null, 0)));
  if (!ids.length) return null;
  return { ids, at: (id, t) => (per[id] ? readJoints(per[id](t)) : null), src };
}

/*                                      */
export async function findCrew(ctx) {
  const c = ctx.cfg?.soft || {};
  if (ctx.crew?.joints && Array.isArray(ctx.crew.ids) && ctx.crew.raw !== undefined) {
    const r = hostCrew(ctx.crew, ctx);
    if (r) return r;
  }
  const tries = [
    ctx.soft?.crew,
    c.crew,
    ctx.crew,
    ctx.astro,
    ctx.joints && ctx,
    ctx.built?.astro,
    ctx.parts?.astro,
    ctx.anchors?.astro,
    ctx.anchors?.['astro.joints'] && { joints: ctx.anchors['astro.joints'] },
    globalThis.__outside?.astro?.[ctx.shot],
    globalThis.__outside?.crew?.[ctx.shot],
    globalThis.__astro?.[ctx.shot],
  ];
  for (const t of tries) {
    const r = adaptCrew(t, ctx);
    if (r) return r;
  }
  let M = null;
  try {
    M = await import(new URL('../astro/index.js', import.meta.url).href);
  } catch (e) {
    return null;
  }
  const o = {
    shot: ctx.shot,
    layout: ctx.layout,
    cfg: ctx.cfg,
    energy: ctx.cfg?.energy ?? ctx.layout?.energy ?? 1,
    duration: ctx.duration,
    dur: ctx.duration,
  };
  for (const k of [
    'performance',
    'getPerformance',
    'performanceFor',
    'loadPerformance',
    'crewFor',
    'getCrew',
    'crew',
    'current',
  ]) {
    const f = M[k];
    if (!f) continue;
    try {
      const v =
        typeof f === 'function'
          ? await (f.length &&
            /^\s*(async\s*)?(function\s*\w*)?\s*\(?\s*\{|^\s*(async\s*)?\(?\s*(o|opts|ctx|opt)\b/.test(String(f))
              ? f(o)
              : f(ctx.shot, o))
          : f[ctx.shot] || f;
      const r = adaptCrew(v, ctx);
      if (r) return { ...r, module: M };
    } catch (e) {
      /* next */
    }
  }
  const r = adaptCrew({ joints: M.joints || M.jointsAt, ids: M.ids }, ctx);
  if (r) return { ...r, module: M, src: M };
  if (typeof M.loadCrew === 'function') {
    try {
      const r2 = adaptCrew(await M.loadCrew(o), ctx);
      if (r2) return { ...r2, module: M };
    } catch (e) {
      /* next */
    }
  }
  return null;
}

/*                                                                                               */
function hostCrew(H, ctx) {
  const own =
    adaptCrew(H.raw, ctx) ||
    (ctx.mods?.astro?.joints ? adaptCrew({ joints: ctx.mods.astro.joints, ids: H.ids }, ctx) : null);
  const map = {};
  H.ids.forEach((k, i) => {
    map[canon(k, i)] = k;
  });
  const ids = Object.keys(map);
  const at = (id, t) => {
    if (own && own.ids.includes(id)) {
      try {
        const j = own.at(id, t);
        if (j) return j;
      } catch (e) {
        /*              */
      }
    }
    return map[id] !== undefined ? readJoints(H.joints(t, map[id])) : null;
  };
  if (!ids.some((id) => at(id, 0) || at(id, (ctx.duration || 5) / 2))) return null;
  return { ids, at, src: H.raw, host: H, module: ctx.mods?.astro, standin: !!H.standin };
}
