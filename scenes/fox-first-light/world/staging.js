import { makeTimeline } from '../engine/timeline.js';

export const DURATION = 20.0;

const ANCHORS = {
  stalkStart: 0,
  stalkEnd: 7.023,
  listenEnd: 8.973,
  crouchEnd: 10.023,
  launch: 10.19,
  apex: 10.442,
  impact: 10.75,
  emerge: 11.8,
  shakeEnd: 13.539,
  restEnd: 13.839,
  loopEnd: 20,
};

const LIST = [
  { id: 'stalk', t0: 0, t1: 7.023, role: 'travel' },
  { id: 'listen', t0: 7.023, t1: 8.973, role: 'tension' },
  { id: 'crouch', t0: 8.973, t1: 10.023, role: 'tension' },
  { id: 'pounce', t0: 10.023, t1: 10.75, role: 'action' },
  { id: 'impact', t0: 10.75, t1: 11.45, role: 'action' },
  { id: 'catch', t0: 11.45, t1: 12.47, role: 'aftermath' },
  { id: 'shake', t0: 12.47, t1: 13.439, role: 'aftermath' },
  { id: 'handle', t0: 13.439, t1: 13.839, role: 'aftermath' },
  { id: 'exit', t0: 13.839, t1: 20, role: 'closing' },
];

export const CUES = {
  check: 4.423,
  stop: 7.023,
  gather: 8.973,
  liftOff: 10.19,
  flight: 10.19,
  apex: 10.442,
  impact: 10.75,
  land: 10.75,
  struggle: 11.1,
  dig: 11.1,
  headClear: 11.8,
  emerge: 11.8,
  caught: 11.8,
  reveal: 11.8,
  firstStepAway: 13.839,
  leave: 13.839,
  shakeStart: 12.47,
  shakeStop: 13.439,
  preyRegrip: 13.519,
  headUp: 13.579,
  shakeEnd: 13.439,
  push: 10.023,
  cutOut: 14.389,
};

export const EDIT = { t0: 2.923, t1: 16.643 };

export const OUTCOME = 'catch';

export const TIMELINE = makeTimeline({ duration: DURATION, beats: ANCHORS, list: LIST, cues: CUES });
export const BEATS = TIMELINE.beats;
export const BEAT_LIST = TIMELINE.list;

export const beatTime = TIMELINE.at;

export const retime = TIMELINE.retime,
  untime = TIMELINE.untime;

export const FOX_PATH = { start: [-4.34, -0.83], stalkEnd: [-1.63, 0], pounceLand: [-0.1, 0.16], exit: [-3.92, -2.62] };

export const FOX_TRACK = [
  [-6.03, -1.26],
  [-5.18, -1.05],
  [-4.34, -0.83],
  [-3.49, -0.6],
  [-2.67, -0.31],
  [-2.04, -0.04],
  [-1.4, 0.02],
  [-0.4, 0.13],
  [-1.19, 0.06],
  [-1.79, -0.69],
  [-2.43, -1.44],
  [-3.2, -2.07],
  [-3.96, -2.65],
  [-4.7, -3.24],
];

export const ROUTE_SHIFT =
  FOX_PATH.pounceLand[0] === -0.1 && FOX_PATH.pounceLand[1] === 0.16
    ? [0, 0]
    : [FOX_PATH.pounceLand[0] + 0.1, FOX_PATH.pounceLand[1] - 0.16];
