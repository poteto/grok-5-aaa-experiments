import { dot, len, sub, RAD } from './math.js';

export const CHANNELS = { depth: 1, objectId: 1, normal: 3, motion: 2, fx: 1, keyVisibility: 1, albedo: 3, hdr: 3 };
export const REQUIRED = ['depth', 'objectId', 'normal', 'motion', 'fx'];
const RENDERERS = ['raster', 'raymarch', 'pathtrace', 'splat', 'neural', 'hybrid'],
  TOD = ['day', 'dusk', 'night'];
const KINDS = ['establish', 'flight', 'approach', 'landing', 'perched', 'launch', 'action', 'other'];

export function wrap(t, D) {
  t = +t;
  if (!Number.isFinite(t)) return 0;
  if (t >= 0 && t < D) return t;
  const r = ((t % D) + D) % D;
  return r >= D ? 0 : r;
}

export function makeTimeline({ duration: D, cuts = [], loop = 'cut', beats = [], events = [] }) {
  cuts = [...cuts].sort((a, b) => a - b);
  const edges = [0, ...cuts, D];
  return {
    duration: D,
    cuts,
    loop,
    wrap: (t) => wrap(t, D),
    shotIndex: (t) => {
      let i = 0;
      while (i < cuts.length && t >= cuts[i]) i++;
      return i;
    },
    shot: (t) => {
      let i = 0;
      while (i < cuts.length && t >= cuts[i]) i++;
      return {
        index: i,
        start: edges[i],
        end: edges[i + 1],
        local: t - edges[i],
        u: (t - edges[i]) / (edges[i + 1] - edges[i]),
      };
    },
    shots: edges.slice(0, -1).map((s, i) => ({ index: i, start: s, end: edges[i + 1] })),
    beat: (t) => beats.find((b) => t >= b.start && t < b.end) || beats[beats.length - 1],
    inEvent: (t) => events.some((v) => t >= v.start && t < v.end),
  };
}

export function shotPath(timeline, shots) {
  if (shots.length !== timeline.shots.length) throw new Error(`${shots.length} shots for ${timeline.cuts.length} cuts`);
  return (t) => {
    const s = timeline.shot(timeline.wrap(t));
    return shots[s.index](s.u, s.local, t);
  };
}

export class History {
  constructor(
    tl,
    { seek = 0.25, sceneCuts = [], stageSize = 1000, jumpAngle = 30, jumpMove = 0.5, jumpFov = 1.5 } = {},
  ) {
    Object.assign(this, {
      tl,
      D: tl.duration,
      seek,
      sceneCuts,
      stageSize,
      cosJump: Math.cos(jumpAngle * RAD),
      jumpMove,
      jumpFov,
    });
    this.prev = null;
    this.accum = 0;
    this.force('start');
  }
  force(reason = 'reset') {
    this.forced = reason;
  }
  jumped(a, b) {
    return (
      dot(a.fwd, b.fwd) < this.cosJump ||
      dot(a.up, b.up) < this.cosJump ||
      Math.abs(Math.log(a.tanY / b.tanY)) > Math.log(this.jumpFov) ||
      len(sub(a.position, b.position)) > Math.max(this.jumpMove * Math.min(a.dist, b.dist), 0.02 * this.stageSize)
    );
  }
  step(t, view, override) {
    const p = this.prev;
    let reason = this.forced,
      dt = 0,
      cut = false;
    if (p) {
      dt = t - p.t;
      let wrapped = false;
      if (dt < 0 && dt + this.D <= this.seek && dt < -this.D / 2) {
        dt += this.D;
        wrapped = true;
      }
      if (dt < 0 || dt > this.seek) reason ||= 'seek';
      else {
        const crossed = this.tl.cuts.filter((c) => (wrapped ? c > p.t || c <= t : c > p.t && c <= t));
        if (wrapped && this.tl.loop === 'cut') crossed.push(0);
        if (crossed.length) {
          const onPath = !override && !p.override;
          if (onPath || crossed.some((c) => this.sceneCuts.includes(c))) {
            cut = true;
            reason ||= wrapped ? 'loop' : 'cut';
          }
        }
        if (this.jumped(p.view, view)) reason ||= 'camera';
      }
    }
    const continuous = !reason;
    this.accum = continuous ? this.accum + 1 : 0;
    const r = {
      continuous,
      reason: reason || null,
      cut,
      dt: continuous ? dt : 0,
      prevT: continuous ? p.t : t,
      prevView: continuous ? p.view : view,
      accum: this.accum,
    };
    this.prev = { t, view, override };
    this.forced = null;
    this.last = r;
    return r;
  }
}
