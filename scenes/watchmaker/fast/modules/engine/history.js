export const MAX_HISTORY_STEP = 0.25;
const EPS = 1e-6;
export function forwardStep(a, b, duration) {
  let d = b - a;
  if (duration > 0) {
    d %= duration;
    if (d < 0) d += duration;
    if (duration - d < 1e-9) d = 0;
  }
  return d;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export function isCameraCut(a, b) {
  if (!a || !b) return false;
  if (b.cut === true && camKey(a) !== camKey(b)) return true;
  if (a.shot !== undefined && b.shot !== undefined && a.shot !== b.shot) return true;
  const da = Math.max(len(sub(a.position, a.target)), 1e-3);
  const db = Math.max(len(sub(b.position, b.target)), 1e-3);
  const d = Math.min(da, db);
  if (len(sub(a.position, b.position)) > 0.5 * d) return true;
  if (len(sub(a.target, b.target)) > 0.5 * d) return true;
  const va = norm(sub(a.target, a.position)),
    vb = norm(sub(b.target, b.position));
  if (va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2] < Math.cos((30 * Math.PI) / 180)) return true;
  const fr = (b.fovY || 1) / (a.fovY || 1);
  return fr > 1.35 || fr < 1 / 1.35;
}
export const isSeamCut = (t0, t1, b) => !!(b && b.seamCut && t1 < t0 - 1);
const LENS_KEYS = ['aperture', 'focalLength', 'sensorHeight', 'blades', 'bladeRotation', 'shutter'];
export const DEFAULT_DOF_EMPHASIS = 0.045;
export function thinLensCoc(focusDistance, aperture, focalLength) {
  const s = Math.max(focusDistance, focalLength + 1);
  return (focalLength * focalLength) / (aperture * (s - focalLength));
}
export function dofEmphasisOf(cam, fallback = DEFAULT_DOF_EMPHASIS) {
  if (!cam) return fallback;
  if (cam.dofEmphasis > 0) return cam.dofEmphasis;
  if (cam.cocScale > 0 && cam.cocScalePhysical > 0) return cam.cocScale / cam.cocScalePhysical;
  if (cam.cocScale > 0) {
    const f = cam.focalLength || 95;
    const s = cam.focusDistance ?? len(sub(cam.target, cam.position));
    return cam.cocScale / thinLensCoc(s, cam.aperture || 8, f);
  }
  return fallback;
}
export function withCocScale(cam, emphasis) {
  if (cam.cocScale !== undefined && cam.cocScale !== null) return cam;
  if (cam.dofDepth > 0) {
    const s = cam.focusDistance ?? len(sub(cam.target, cam.position));
    return { ...cam, focusDistance: s, cocScale: (0.09 * s) / cam.dofDepth };
  }
  const f = cam.focalLength || 95;
  const s = Math.max(cam.focusDistance ?? len(sub(cam.target, cam.position)), f + 1);
  const phys = thinLensCoc(s, cam.aperture || 8, f);
  return { ...cam, focusDistance: s, cocScalePhysical: phys, cocScale: phys * emphasis, dofEmphasis: emphasis };
}
export function completeCamera(cam, authored, fallbackEmphasis = DEFAULT_DOF_EMPHASIS) {
  if (!cam) return cam;
  const out = { ...cam };
  const a = authored || {};
  for (const k of ['exposure', 'film', 'haze', 'far', 'shot', 'gi', 'seamCut'])
    if (out[k] === undefined && a[k] !== undefined) out[k] = a[k];
  if (out.fovY === undefined || out.fovY === null) out.fovY = a.fovY ?? 20;
  for (const k of LENS_KEYS) if ((out[k] === undefined || out[k] === null) && a[k] !== undefined) out[k] = a[k];
  const f = out.focalLength || 95;
  if (out.focusDistance === undefined || out.focusDistance === null)
    out.focusDistance = len(sub(cam.target, cam.position));
  if (out.cocScale === undefined || out.cocScale === null) {
    if (out.dofDepth > 0) return withCocScale(out, 1);
    out.focusDistance = Math.max(out.focusDistance, f + 1);
    const emphasis = out.dofEmphasis > 0 ? out.dofEmphasis : dofEmphasisOf(authored, fallbackEmphasis);
    delete out.cocScalePhysical;
    return withCocScale(out, emphasis);
  }
  return out;
}
export function camKey(c) {
  return c
    ? `${Array.from(c.position).join(',')}|${Array.from(c.target).join(',')}|${c.fovY}|${c.focusDistance}|${c.aperture}|${c.cocScale}|${c.up ? Array.from(c.up).join(',') : ''}`
    : '';
}
export class HistoryTracker {
  constructor(duration) {
    this.duration = duration;
    this.last = null;
    this.resets = 0;
    this.stillFrames = 0;
    this.lastReason = 'init';
    this.forced = null;
  }
  decide(t, cam) {
    if (!this.last) return { reset: true, dt: 0, still: 0, reason: this.forced || 'init' };
    const step = forwardStep(this.last.t, t, this.duration);
    const sameTime = step < 1e-9;
    if (!sameTime && step > MAX_HISTORY_STEP + EPS) return { reset: true, dt: 0, still: 0, reason: 'seek' };
    if (isCameraCut(this.last.cam, cam) || isSeamCut(this.last.t, t, cam))
      return { reset: true, dt: 0, still: 0, reason: 'cut' };
    if (sameTime && camKey(cam) === this.last.key)
      return { reset: false, dt: 0, still: this.stillFrames + 1, reason: 'still' };
    return { reset: false, dt: sameTime ? 0 : step, still: 0, reason: sameTime ? 'camera' : 'advance' };
  }
  commit(t, cam, decision) {
    if (decision.reset && (decision.reason === 'seek' || decision.reason === 'cut')) this.resets++;
    if (decision.reset) this.lastReason = decision.reason;
    this.forced = null;
    this.stillFrames = decision.still;
    this.last = {
      t,
      key: camKey(cam),
      cam: {
        position: Array.from(cam.position),
        target: Array.from(cam.target),
        fovY: cam.fovY,
        up: cam.up,
        cut: cam.cut,
        shot: cam.shot,
        focusDistance: cam.focusDistance,
        aperture: cam.aperture,
        cocScale: cam.cocScale,
      },
    };
  }
  invalidate(reason = 'resize', count = true) {
    if (this.last && count) {
      this.resets++;
      this.lastReason = reason;
    }
    this.last = null;
    this.forced = reason;
    this.stillFrames = 0;
  }
}
