import { DURATION, BEATS, TIMELINE, EDIT } from './staging.js';
import { PLAN, cutTimes } from './camera_plan.js';

export const CAM = {
  on: true,
  light: [26, 54],
  lightBest: 36,
  pin: { c: [-0.97, 13.19], at: [-0.5, 0.1], heading: 9, reach: 0.9, turn: 10 },
  cutIn: 0,
  pre: 2.6,
  minPre: 1.3,
  settle: 0.25,
  minShot: 1.8,
  length: [13, 17],
  minW: 1.85,
  step: 1.3,
  clearWood: false,
  strict: false,
  shots: {
    approach: {
      id: 'approach',
      role: 'travel',
      pos: [-3.7, 12.92],
      view: 55,
      range: [42, 78],
      alt: [{ view: 112, range: [100, 125], cost: 2 }],
      d: 13,
      h: 0.5,
      h1: 0.46,
      w: 3.5,
      w1: 3.3,
      lead: 0.12,
      cross: 0.14,
      floor: 0.24,
      slide: 0.8,
      blur: 0.95,
      apart: 8,
    },
    hunt: {
      id: 'hunt',
      role: 'hunt',
      view: 82,
      range: [72, 98],
      d: 13.1,
      h: 0.5,
      w: 2.04,
      creep: 0.05,
      post: 0.03,
      lead: 0.1,
      floor: 0.2,
      head: 0.09,
      blur: 1.0,
      slide: 0.5,
    },
    leave: {
      id: 'leave',
      role: 'travel',
      pos: [-2.79, 13.04],
      view: 120,
      range: [108, 132],
      alt: [{ view: 65, range: [50, 80], cost: 1.5 }],
      d: 13.5,
      h: 0.5,
      h1: 0.58,
      w: 3.3,
      w1: 3.5,
      lead: 0.06,
      cross: 0.26,
      floor: 0.27,
      slide: 1.4,
      blur: 0.95,
      apart: 10,
      rest: true,
    },
  },
};

const STOCK =
  '[{"id":"approach","out":["halt",0],"az":6,"search":2,"set":{"az":4},"w":3.6,"follow":0.7,"fx":-0.16,"floor":0.23,"fit":0.9,"keep":1},{"id":"hunt","out":["go",0],"az":-1.5,"search":2.5,"set":{"az":-8},"layer":1,"gap":0.3,"w":2.15,"look":0.2,"pan":[["launch",-0.3],["impact",0.3],["emerge",0]],"share":1,"over":0.03,"fx":-0.06,"fy":-0.12,"head":0.14,"tilt":0.22,"fit":0.86,"fitV":0.86,"keep":0.4},{"id":"leave","az":0,"search":4,"set":{"dodge":[-16,14]},"w":3.6,"follow":0.4,"followV":0.2,"lag":0.6,"fx":-0.06,"floor":0.24,"fit":0.92,"fitOut":["exit",1.6],"keep":1}]';
const STOCK_PLAN = { open: 2.6, openTake: 4.5, lead: 0.15, linger: 2.8, tail: 2.4, tailTake: 3.0 };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  snap = (t) => Math.round(t * 60) / 60;

export const EDIT_GIVEN =
  /const cuts = \[snap\(e0\)\]/.test(String(cutTimes)) ||
  !((EDIT.t0 === 2.5 && EDIT.t1 === 19.5) || (EDIT.t0 === 0.5 && EDIT.t1 === 19.8));
export const CUSTOM = JSON.stringify(PLAN.shots) !== STOCK;
const given = (k) => PLAN[k] !== undefined && PLAN[k] !== STOCK_PLAN[k];

if (PLAN.cam === false) CAM.on = false;
else if (PLAN.cam && typeof PLAN.cam === 'object') {
  const { shots, ...rest } = PLAN.cam;
  Object.assign(CAM, rest);
  for (const k in shots || {}) CAM.shots[k] = { ...CAM.shots[k], ...shots[k] };
}
export const ACTIVE = CAM.on && !(CUSTOM && PLAN.shots.some((q) => q.legacy));
export const STOCK_SHOTS = PLAN.shots;
if (ACTIVE && !CUSTOM) PLAN.shots = ['approach', 'hunt', 'leave'].map((k) => ({ ...CAM.shots[k] }));

export function moments(M0, fox) {
  const own = fox?.beats?.moments || {},
    C = { ...TIMELINE.cues };
  for (const k in own) if (Number.isFinite(own[k])) C[k] = own[k];
  const num = (...k) => {
    for (const n of k) if (Number.isFinite(C[n])) return C[n];
    return null;
  };
  const L = fox?.beats?.beats || TIMELINE.list || [];
  const M = { ...C, ...M0 };
  M.stop = num('stop') ?? M0.stop;
  M.launch = num('liftOff', 'liftoff', 'launch') ?? M0.launch;
  M.impact = Math.max(M.launch + 0.15, num('impact', 'land') ?? M0.impact);
  M.apex = clamp(num('apex') ?? (M.launch + M.impact) / 2, M.launch + 0.05, M.impact - 0.05);
  M.push = clamp(
    num('push') ?? L.find((b) => b.id === 'pounce')?.t0 ?? M.launch - 0.22,
    M.launch - 0.6,
    M.launch - 0.05,
  );
  M.gather = clamp(num('gather') ?? BEATS.listenEnd, M.stop, M.push - 0.1);
  M.emerge = Math.max(M.impact + 0.4, num('headClear', 'emerge') ?? M0.emerge);
  M.exit = Math.max(M.emerge + 0.6, num('firstStepAway', 'leave') ?? M0.exit);
  const sb = L.find((b) => b.id === 'shake');
  let s0 = num('shakeStart') ?? sb?.t0,
    s1 = num('shakeStop', 'shakeEnd') ?? sb?.t1;
  M.hasShake = Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0 && s0 > M.impact && s0 < M.exit;
  if (!M.hasShake) {
    s0 = s1 = M.emerge + (M.exit - M.emerge) * 0.6;
  }
  M.shake0 = s0;
  M.shake1 = Math.min(s1, M.exit);
  M.check = num('check');
  return M;
}

export function editCuts(measured, fox) {
  const mine = PLAN.shots;
  let base;
  try {
    if (!CUSTOM) PLAN.shots = STOCK_SHOTS;
    base = cutTimes(measured, fox);
  } finally {
    PLAN.shots = mine;
  }
  const M = moments(base.M, fox);
  const at = (k) =>
    Array.isArray(k) ? (Number.isFinite(M[k[0]]) ? M[k[0]] + (k[1] || 0) : base.at(k)) : Number.isFinite(k) ? k : 0;
  if (CUSTOM)
    return {
      M,
      at: (k) => (Array.isArray(k) ? (k[0] in base.M ? base.at(k) : at(k)) : at(k)),
      cuts: base.cuts.slice(),
    };
  const e0 = Math.max(0, EDIT.t0 ?? 0),
    e1 = Math.min(DURATION, EDIT.t1 ?? DURATION);
  let a = base.cuts[0],
    b = base.cuts[base.cuts.length - 1];
  const L = fox?.beats?.beats || TIMELINE.list || [];
  const edges = L.map((e) => e.t0).filter((t) => t > 0);
  const edge = (t, r = 0.5, ok = () => true) => {
    let best = null;
    for (const e of edges)
      if (Math.abs(e - t) <= r && ok(e) && (best === null || Math.abs(e - t) < Math.abs(best - t))) best = e;
    return best ?? snap(t);
  };
  const pinned = (...k) => {
    for (const n of k) if (Number.isFinite(M[n])) return M[n];
    return null;
  };
  let c1 = pinned('cutIn', 'editCut');
  if (c1 === null) {
    c1 = M.stop + CAM.cutIn;
    if (M.gather - c1 > CAM.pre + 0.8) c1 = M.gather - CAM.pre;
    if (M.push - c1 < CAM.minPre) c1 = M.push - CAM.minPre - 0.3;
    c1 = CAM.cutIn ? snap(c1) : edge(c1, 0.5, (e) => e <= M.push - 0.8);
  } else c1 = snap(c1);
  let c2 = pinned('cutOut', 'editClose');
  if (c2 === null) {
    c2 = given('lead') || given('linger') ? Math.max(base.M.go, M.shake1 + 0.15) : M.exit;
    if (M.hasShake && c2 < M.shake1 + 0.1) c2 = M.shake1 + CAM.settle;
    c2 = edge(c2, 0.4, (e) => !M.hasShake || e >= M.shake1);
  } else c2 = snap(c2);
  if (!EDIT_GIVEN) {
    if (c1 - a < CAM.minShot) a = Math.max(e0, c1 - CAM.minShot - 1);
    if (b - c2 < CAM.minShot) b = Math.min(e1, c2 + CAM.minShot + 0.6);
    if (b - a > CAM.length[1] && !given('openTake')) a = Math.max(a, Math.min(c1 - 3, b - CAM.length[1]));
    if (b - a > CAM.length[1] && !given('tailTake')) b = Math.min(b, Math.max(c2 + 2.2, a + CAM.length[1]));
    if (b - a < CAM.length[0]) {
      a = Math.max(e0, Math.min(a, b - CAM.length[0]));
      b = Math.min(e1, Math.max(b, a + CAM.length[0]));
    }
  }
  const m = Math.min(CAM.minShot, (b - a) / 5);
  const k1 = clamp(c1, a + m, b - 2 * m),
    k2 = clamp(c2, k1 + m, b - m);
  return { M, at, cuts: [snap(a), k1 === c1 ? c1 : snap(k1), k2 === c2 ? c2 : snap(k2), snap(b)] };
}
