import * as B from './manta-body.js';
import { chaseBodiesAt, chaseSkin, chaseMateSkin } from '../wild-chase/wild-chase-bodies.js';
import { FROM, TO, inChase } from '../wild-chase/wild-chase-flight.js';
import { chaseTimeline } from '../wild-chase/wild-chase-camera.js';
export const WINDOW = [FROM, TO];
export const active = inChase;
export const bodies = (t) => [].concat(chaseBodiesAt(t));
export const bodyAt = (t) => (inChase(t) ? bodies(t)[0] : B.bodyAt(t));
export const companionAt = (i, t) => (inChase(t) ? bodies(t)[i + 1] : B.companionAt(i, t));
export const mantaSkin = chaseSkin;
export const companionSkin = chaseMateSkin;
import { CHASE_ENCOUNTERS } from '../fish/aug-river-encounters.js';
import * as TRACKED from '../wild-chase/wild-chase-track.js';

export const EVENTS = TRACKED.EVENTS || [];
import { toFilm } from '../wild-chase/wild-chase-flight.js';

export const meets = CHASE_ENCOUNTERS.filter((e) => e.meet).map((e) => ({
  id: e.id,
  t: toFilm(e.meet.t),
  body: e.meet.body || 0,
}));
let TL = null,
  HOME = null;
export const timelineOf = (home) => {
  if (!TL || home !== HOME) {
    HOME = home;
    TL = chaseTimeline(home || undefined);
  }
  return TL;
};
let VIEWS = null,
  VOF = null;
export function viewOf(home, ground) {
  const tl = timelineOf(home);
  if (!VIEWS || VOF !== tl) {
    VOF = tl;
    const T = tl.duration,
      N = Math.round(T * 4),
      V = [];
    for (let i = 0; i < N; i++) {
      const c = tl.camera(i / 4),
        d = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
        l = Math.hypot(...d),
        f = d.map((v) => v / l);
      const hl = Math.hypot(f[0], f[2]) || 1,
        r = [-f[2] / hl, 0, f[0] / hl],
        u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      V.push({
        p: Array.from(c.position),
        f,
        r,
        u,
        ty: Math.tan((c.fovY * Math.PI) / 360),
        m: Array.from(bodies(Math.min(i / 4, T - 0.05))[0].pos),
      });
    }
    const at = (t) => V[Math.floor((((t % T) + T) % T) * 4) % N];
    const project = (t, p) => {
      const v = at(t),
        x = p[0] - v.p[0],
        y = p[1] - v.p[1],
        z = p[2] - v.p[2],
        d = (a) => a[0] * x + a[1] * y + a[2] * z,
        q = Math.max(d(v.f), 0.01);
      return [d(v.r) / q / ((v.ty * 16) / 9), d(v.u) / q / v.ty, q];
    };
    const inView = (t, p, m = 0.85) => {
      const s = project(t, p);
      if (s[2] < 1 || Math.abs(s[0]) > m || Math.abs(s[1]) > m) return false;
      const c = at(t).p,
        g = (i, q) => c[i] + (p[i] - c[i]) * q;
      if (ground)
        for (let i = 2; i < 14; i++) {
          const q = i / 15;
          if (g(1, q) < ground.top(g(0, q), g(2, q)) - 0.05) return false;
        }
      return true;
    };
    const approach = (p) => {
      let d = 1e9,
        t = 0;
      for (let i = 0; i < N; i++) {
        const m = V[i].m,
          e = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
        if (e < d) {
          d = e;
          t = i / 4;
        }
      }
      return { d, t };
    };
    VIEWS = { at, project, inView, approach };
  }
  return VIEWS;
}
globalThis.__xtrperformed = { bodies, meets, events: EVENTS, window: WINDOW };
