import * as W from '../layout.js';
import * as PIN from '../pinned/timeline.js';

const fountain = W.SITES.find((s) => s.kind === 'spill' && s.t0 != null);

export const FOUNTAIN_SPILL = fountain ? +(fountain.spillAt ?? fountain.t0 + 1.3).toFixed(2) : 9.6;

const r3 = (v) => Math.round(v * 1000) / 1000;

export const STAGE = {
  drip: { act: 'brush', external: false, clear: 0.6 },
  float: { act: 'drop', external: false, clear: 0.6 },
  perch: { act: 'perch', external: true, clear: 0.3, opts: { bloom: true } },
  event: { act: 'event', external: false, clear: 0.5 },
  sway: { act: 'sway', external: true, untagged: true, clear: 0 },
};

export const OVERRIDES = {};

export const UNLISTED = new Set(['leaves-fall', 'spill', 'gust', 'contact', 'hang']);
export const listed = (s) => s.listed ?? !UNLISTED.has(s.id);

const out = (p, c) => {
  const d = p.map((v, i) => v - c[i]),
    l = Math.hypot(...d) || 1;
  return p.map((v, i) => r3(v + (d[i] / l) * 0.25));
};

function common(o, at, start) {
  const ev = o.event != null ? r3(o.event - start) : undefined,
    x = ev != null ? { event: ev } : {};
  if (o.kind === 'perch') {
    x.height = r3(o.center[1] - at[1]);
    x.gripAt = o.center;
    if (ev != null)
      x.visits = [
        {
          landAt: ev,
          flutters: [
            [ev, r3(ev + 0.55), 1],
            [r3(ev + 0.55), r3(ev + 1.3), 0.6],
          ],
          leaveAt: r3((o.leaveAt ?? Math.min(o.t1 - 0.8, o.event + 2.2)) - start),
          ...(o.from ? { from: out(o.from, o.center) } : {}),
          ...(o.to ? { to: out(o.to, o.center) } : {}),
        },
      ];
  }
  if (o.kind === 'contact') x.height = r3(o.center[1] - at[1]);
  if (o.kind === 'drip') {
    x.height = r3(o.center[1] - at[1] + 0.05);
    x.floor = W.poolSD(at[0], at[2]) < 0 ? 'water' : 'ground';
    if (o.from) x.sourceAt = o.from;
  }
  if (o.kind === 'float') {
    if (o.from) x.drop = r3(o.from[1] - at[1]);
    if (o.anchor) x.anchor = o.anchor;
  }
  if (o.kind === 'hang') {
    if (o.anchor) x.anchor = o.anchor;
  }
  return x;
}

const solidY = (x, z) => (W.poolSD(x, z) < 0 ? W.L.water : W.groundH(x, z));
function stage(s) {
  const o = { ...s, ...(OVERRIDES[s.id] || {}) },
    K = STAGE[o.stage || o.kind];
  if (!K || o.off || o.hero === false || o.t0 == null || o.t1 == null) return null;
  const wind = Array.isArray(o.wind) ? o.wind : o.dir;
  let yaw = o.yaw;
  if (wind) yaw = Math.atan2(wind[2], wind[0]);
  else if (yaw == null) yaw = o.eye ? Math.atan2(o.center[2] - o.eye[2], o.center[0] - o.eye[0]) + Math.PI / 2 : 0;
  const [x, , z] = o.center,
    at = o.at || [x, K.on === 'air' ? r3(o.center[1] - K.lift) : r3(solidY(x, z)), z];
  const duration = o.duration ?? r3(Math.max(3, Math.min(8, o.t1 - o.t0))),
    start = o.start ?? Math.max(0, Math.min(o.t0, W.DURATION - duration));
  const view =
    o.view ||
    (o.eye
      ? {
          eye: o.eye,
          at: o.center,
          fov: o.frameWidth
            ? r3(2 * Math.atan((o.frameWidth * 9) / 32 / Math.hypot(...o.eye.map((v, i) => v - o.center[i]))))
            : 0.6,
        }
      : undefined);
  return {
    id: o.id,
    kind: o.kind,
    act: o.act || K.act,
    name: o.name,
    center: o.center,
    radius: o.radius || 0.8,
    eye: o.eye,
    at,
    yaw,
    start,
    duration,
    list: !o.hidden && listed(o),
    external: o.external ?? !!K.external,
    untagged: o.untagged ?? !!K.untagged,
    maxNodes: o.maxNodes,
    clear: o.clear ?? K.clear,
    also: o.also,
    sight: o.sight ?? K.sight,
    seed: o.seed,
    gust: o.gust,
    keepOut: o.keepOut ?? K.keepOut,
    ...(o.owned ? { owned: true } : {}),
    event: o.event,
    wetness: o.wetness,
    dropMax: o.dropMax ?? K.dropMax,
    dropScale: o.dropScale ?? K.dropScale,
    press: o.press ?? !!K.press,
    from: o.from,
    to: o.to,
    frameWidth: o.frameWidth,
    opts: {
      ...(o.frameWidth ? { frameWidth: o.frameWidth } : {}),
      dir: [r3(Math.cos(yaw)), 0, r3(Math.sin(yaw))],
      center: o.center,
      ...(view ? { view } : {}),
      ...common(o, at, start),
      ...(K.opts || {}),
      ...(o.opts || {}),
    },
  };
}
export const SITES = W.SITES.map(stage).filter(Boolean);

const grown = PIN.SITES.map(stage).filter(Boolean);
export const GROWN = {
  SITES: grown,
  RIG_SITES: grown
    .filter((s) => s.external || s.kind === 'drip')
    .map(({ id, kind, center, radius, at, eye, yaw, from, to, frameWidth, opts }) => ({
      id,
      kind,
      center,
      radius,
      at,
      eye,
      yaw,
      dir: opts.dir,
      from,
      to,
      frameWidth,
    })),
};

export function heroGusts() {
  return SITES.filter((s) => s.gust).map((s) => ({ id: s.id, ...s.gust }));
}

export function calmGusts(acts) {
  return SITES.filter(
    (s) =>
      ['contact', 'float', 'hang', 'event'].includes(s.kind) && acts.some((a) => a.id === s.id && !a.metrics?.gust),
  ).map((s) => ({
    id: s.id,
    origin: s.center,
    dir: s.opts.dir,
    start: s.event ?? s.start,
    peak: 0.3,
    rise: 0.4,
    fall: 0.6,
  }));
}
