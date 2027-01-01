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

export function validateDescription(d, D, subject) {
  const e = [],
    need = (c, m) => {
      if (!c) e.push(m);
      return !!c;
    };
  const num = (x) => typeof x === 'number' && Number.isFinite(x);
  const box = (b) =>
    b &&
    [b.min, b.max].every((v) => Array.isArray(v) && v.length === 3 && v.every(num)) &&
    b.min.every((v, i) => v < b.max[i]);
  if (!need(d && typeof d === 'object', 'describe() must return an object')) return e;
  need(D >= 8 && D <= 120, `duration ${D} outside 8..120`);
  need(RENDERERS.includes(d.renderer), `renderer must be one of ${RENDERERS}`);
  need(TOD.includes(d.timeOfDay), `timeOfDay must be one of ${TOD}`);
  need(['seamless', 'cut'].includes(d.loop), "loop must be 'seamless' or 'cut'");
  need(['exact', 'approximate'].includes(d.depthKind), "depthKind must be 'exact' or 'approximate'");
  const w = d.world || {};
  need(num(w.unitsPerMeter) && w.unitsPerMeter > 0, 'world.unitsPerMeter must be positive');
  if (need(box(w.bounds), 'world.bounds is not a valid box') & need(box(w.stage), 'world.stage is not a valid box')) {
    need(
      [0, 1, 2].every((i) => w.stage.min[i] >= w.bounds.min[i] && w.stage.max[i] <= w.bounds.max[i]),
      'world.stage must lie inside world.bounds',
    );
    if (subject && D > 0) {
      const g = sub(w.stage.max, w.stage.min).map((x) => x / 4);
      let inside = 0;
      const N = 200;
      for (let i = 0; i < N; i++) {
        const s = subject((i / N) * D);
        if (
          !s ||
          !s.position ||
          s.position.length !== 3 ||
          !Array.from(s.position).every(num) ||
          !(num(s.radius) && s.radius > 0)
        ) {
          e.push(`subject(${(i / N) * D}) is invalid`);
          inside = N;
          break;
        }
        if ([0, 1, 2].every((a) => s.position[a] >= w.stage.min[a] - g[a] && s.position[a] <= w.stage.max[a] + g[a]))
          inside++;
      }
      need(inside >= 0.75 * N, `only ${(inside / 2).toFixed(0)}% of the subject path is near the stage (need 75%)`);
    }
  }
  if (need(Array.isArray(d.cuts), 'cuts must be an array')) {
    const edges = [0, ...d.cuts, D];
    for (let i = 1; i < edges.length; i++)
      if (!num(edges[i]) || (d.cuts.length && edges[i] - edges[i - 1] < 1 - 1e-9)) {
        e.push(`cuts must ascend and leave shots of at least 1 s (at ${edges[i - 1]}..${edges[i]})`);
        break;
      }
  }
  if (need(Array.isArray(d.beats) && d.beats.length > 0, 'beats must be a non-empty array')) {
    let at = 0,
      seen = 0;
    for (const b of d.beats) {
      const n = `beat ${b.kind}@${b.start}`;
      need(KINDS.includes(b.kind), `${n}: unknown kind`);
      need(num(b.start) && Math.abs(b.start - at) < 1e-6, `${n}: must start at ${at}`);
      need(num(b.end) && b.end - b.start >= 1 - 1e-9, `${n}: shorter than 1 s`);
      need(b.key === undefined || (b.key >= b.start && b.key < b.end), `${n}: key outside beat`);
      need(b.framing === undefined || ['full', 'close', 'wide', 'absent'].includes(b.framing), `${n}: unknown framing`);
      need(b.timeOfDay === undefined || TOD.includes(b.timeOfDay), `${n}: unknown timeOfDay`);
      if (b.framing !== 'absent') seen += b.end - b.start;
      at = b.end;
    }
    need(Math.abs(at - D) < 1e-6, `beats end at ${at}, not ${D}`);
    need(seen >= 0.4 * D - 1e-9, `only ${((100 * seen) / D).toFixed(0)}% of the timeline shows the subject (need 40%)`);
  }
  if (need(Array.isArray(d.objects), 'objects must be an array')) {
    const ids = new Set();
    for (const o of d.objects) {
      need(
        Number.isInteger(o.id) && o.id >= 1 && o.id <= 65535 && !ids.has(o.id),
        `object id ${o.id} invalid or repeated`,
      );
      ids.add(o.id);
      need(
        typeof o.name === 'string' && ['static', 'animated', 'subject'].includes(o.kind),
        `object ${o.id}: bad name or kind`,
      );
    }
    need(ids.size <= 256, 'more than 256 objects');
    need(
      d.objects.some((o) => o.kind === 'subject'),
      "no object of kind 'subject'",
    );
  }
  if (need(Array.isArray(d.buffers), 'buffers must be an array')) {
    for (const r of REQUIRED) need(d.buffers.includes(r), `buffer '${r}' is required`);
    for (const b of d.buffers) need(b in CHANNELS, `unknown buffer '${b}'`);
  }
  if (d.events !== undefined && need(Array.isArray(d.events), 'events must be an array')) {
    let tot = 0;
    for (const v of d.events) {
      const l = v.end - v.start;
      need(
        l > 0 && l <= 1 + 1e-9 && v.start >= 0 && v.end <= D,
        `event ${v.start}..${v.end} must lie in the timeline and last at most 1 s`,
      );
      tot += l;
    }
    need(tot <= 0.1 * D + 1e-9, 'events cover more than 10% of the timeline');
  }
  return e;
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
        if ((override || p.override) && this.jumped(p.view, view)) reason ||= 'camera';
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
