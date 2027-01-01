import { DURATION, BEATS, TIMELINE, EDIT, OUTCOME } from './staging.js';

const EDITS = {
  three: [
    {
      id: 'approach',
      out: ['halt', 0],
      az: 6,
      search: 2,
      set: { az: 4 },
      w: 3.6,
      follow: 0.7,
      fx: -0.16,
      floor: 0.23,
      fit: 0.9,
      keep: 1,
    },
    {
      id: 'hunt',
      out: ['go', 0],
      az: -1.5,
      search: 2.5,
      set: { az: -8 },
      layer: 1,
      gap: 0.3,
      w: 2.15,
      look: 0.2,
      pan: [
        ['launch', -0.3],
        ['impact', 0.3],
        ['emerge', 0],
      ],
      share: 1,
      over: 0.03,
      fx: -0.06,
      fy: -0.12,
      head: 0.14,
      tilt: 0.22,
      fit: 0.86,
      fitV: 0.86,
      keep: 0.4,
    },
    {
      id: 'leave',
      az: 0,
      search: 4,
      set: { dodge: [-16, 14] },
      w: 3.6,
      follow: 0.4,
      followV: 0.2,
      lag: 0.6,
      fx: -0.06,
      floor: 0.24,
      fit: 0.92,
      fitOut: ['exit', 1.6],
      keep: 1,
    },
  ],
  angle: [
    {
      id: 'approach',
      out: ['halt', 0],
      az: 6,
      search: 2,
      set: { az: 4 },
      w: 3.6,
      follow: 0.7,
      fx: -0.16,
      floor: 0.23,
      fit: 0.9,
      keep: 1,
    },
    {
      id: 'hunt',
      out: ['hold', 0],
      az: -1.5,
      search: 2.5,
      set: { az: -8 },
      layer: 1,
      gap: 0.3,
      w: 2.25,
      look: 0.2,
      pan: [
        ['launch', -0.3],
        ['impact', 0.3],
        ['emerge', 0],
      ],
      share: 1,
      over: 0.03,
      fx: -0.06,
      fy: -0.12,
      head: 0.14,
      tilt: 0.22,
      fit: 0.86,
      fitV: 0.86,
      keep: 0.4,
    },
    {
      id: 'catch',
      out: ['go', 0],
      az: -23,
      search: 2,
      set: { az: -28 },
      w: 1.55,
      look: 0.25,
      follow: 0.2,
      fx: -0.05,
      fy: -0.06,
      fit: 0.9,
      fitV: 0.8,
      match: { ev: 0.4 },
      dh: -0.1,
      keep: 0.8,
    },
    {
      id: 'leave',
      az: 0,
      search: 4,
      set: { dodge: [-16, 14] },
      w: 3.6,
      follow: 0.4,
      followV: 0.2,
      lag: 0.6,
      fx: -0.06,
      floor: 0.24,
      fit: 0.92,
      fitOut: ['exit', 1.6],
      keep: 1,
    },
  ],
};
const EDIT_USED = 'three';

export const PLAN = {
  late: true,
  open: 2.6,
  openTake: 4.5,
  lead: 0.15,
  linger: 2.8,
  tail: 2.4,
  tailTake: 3.0,
  match: { ev: 0.8, col: 0.7 },
  clear: { foreground: 1.0, ahead: 0.3 },
  coatHold: 1.0,
  shots: EDITS[EDIT_USED],
};

export function cutTimes({ stop, exit }, fox) {
  const own = fox?.beats?.moments || fox?.beats?.cues || {};
  const pub = {
    ...TIMELINE.cues,
    ...(Array.isArray(own)
      ? Object.fromEntries(own.filter((c) => Number.isFinite(c?.t)).map((c) => [c.id || c.name, c.t]))
      : own),
  };
  const num = (...k) => {
    for (const n of k) if (Number.isFinite(pub[n])) return pub[n];
    return null;
  };
  const M = {
    stop: num('stop') ?? stop,
    launch: num('liftOff', 'liftoff', 'flight', 'launch') ?? BEATS.launch,
    impact: num('impact', 'land') ?? BEATS.impact,
    emerge: num('headClear', 'reveal', 'catch', 'emerge') ?? BEATS.emerge,
    exit: num('firstStepAway', 'leaveAt', 'leave', 'exit') ?? exit,
    rest: BEATS.shakeEnd,
  };
  M.stop = Math.min(M.stop, M.launch - 1.2);
  M.emerge = Math.max(M.emerge, M.impact + 0.8);
  M.exit = Math.max(M.exit, M.emerge + 1.2);
  const take = num('liftOff', 'liftoff', 'headClear', 'firstStepAway', 'leaveAt', 'stop') !== null,
    caught = (fox?.beats?.outcome ?? OUTCOME) !== 'miss' || !!fox?.prey;
  M.halt = num('stop') !== null ? M.stop : M.stop + 0.35;
  const check = num('check', 'freeze');
  let first = M.stop - (take ? PLAN.openTake : PLAN.open);
  if (check !== null && M.stop - check < 5.5) first = Math.min(first, check - 0.8);
  M.go = caught ? M.exit - PLAN.lead : Math.min(M.exit - PLAN.lead, Math.max(M.rest, M.emerge) + PLAN.linger);
  M.hold = Math.max(M.impact + 0.5, M.emerge - 0.4);
  const last = M.exit + (take ? PLAN.tailTake : PLAN.tail);
  const at = ([k, o]) => (k in M ? M[k] : (num(k) ?? 0)) + o,
    snap = (t) => Math.round(t * 60) / 60;
  const edge = (t) => {
    for (const b of TIMELINE.list) if (Math.abs(b.t0 - t) < 0.2) return b.t0;
    return snap(t);
  };
  const e0 = Math.max(0, EDIT.t0 ?? 0),
    e1 = Math.min(DURATION, EDIT.t1 ?? DURATION);
  const cuts = [snap(Math.max(e0, first))];
  const n = PLAN.shots.length;
  for (let i = 0; i < n - 1; i++)
    cuts.push(Math.min(e1 - 0.6 * (n - 1 - i), Math.max(cuts[i] + 0.6, edge(at(PLAN.shots[i].out)))));
  cuts.push(Math.min(e1, Math.max(cuts[n - 1] + 0.6, snap(last))));
  return { M, at, cuts };
}
