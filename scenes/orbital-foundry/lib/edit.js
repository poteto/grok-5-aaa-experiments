//
import { createFilm } from '../direction/camera.js';
import { shiftFx } from './adopt.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);

export function trimShot(q, from = 0, to = q.shot.duration, o = {}) {
  const s = q.shot,
    D = s.duration,
    len = +(to - from).toFixed(4),
    N = 16;
  const film = createFilm({ shots: [{ ...s, id: q.id }] }),
    at = (i) => Math.min(D, from + (len * i) / N);
  const keys = Array.from({ length: N + 1 }, (_, i) => {
    const c = film.cameraAt(at(i));
    return { u: i / N, position: c.position, target: c.target, up: c.up, fovY: c.fovY, frameOffset: c.frameOffset };
  });
  const n = {
    ...s,
    duration: len,
    trim: { from, to, of: D },
    hero: Math.min(0.9, Math.max(0.1, ((s.hero ?? 0.5) * D - from) / len)),
  };
  if (!o.keepCamera) n.camera = { ease: 'linear', fovY: keys[0].fovY, keys };
  if (s.sun && !o.keepSun && (s.sun.dirEnd || s.sun.keys || s.sun.strengthEnd != null)) {
    const a = film.sunAt(from),
      b = film.sunAt(to),
      { keys: _, ...sun } = s.sun;
    n.sun = {
      ...sun,
      dir: a.dir,
      dirEnd: b.dir,
      ...(sun.strengthEnd != null ? { strength: a.strength, strengthEnd: b.strength } : {}),
    };
  }
  if (Array.isArray(s.exposureKeys))
    n.exposureKeys = Array.from({ length: 9 }, (_, i) => ({ u: i / 8, v: film.sunAt(from + (len * i) / 8).exposure }));
  const rise = s.look?.rise;
  if (rise?.own)
    n.look = { ...s.look, rise: { ...rise, own: (...a) => rise.own(...a.slice(0, 7), (from + a[7] * len) / D) } };
  if (s.beats)
    n.beats = Object.fromEntries(Object.entries(s.beats).map(([k, v]) => [k, typeof v === 'number' ? v - from : v]));
  if (s.clock != null) n.clock = s.clock + from;
  q.shot = n;
  if (!from) return q;
  const ev = list(q.events || q.event);
  if (ev.length) {
    delete q.event;
    q.events = ev.map((e) => ({
      ...e,
      tContact: (e.tContact ?? D * (s.hero ?? 0.5)) - from,
      ...(e.phases
        ? {
            phases: Object.fromEntries(
              Object.entries(e.phases).map(([k, v]) => [k, typeof v === 'number' ? v - from : v]),
            ),
          }
        : {}),
    }));
  }
  if (q.effects) q.effects = list(q.effects).map((e) => shiftFx(e, -from));
  if (q.fx)
    q.fx =
      typeof q.fx === 'function'
        ? (
            (f) => (i) =>
              f({ ...i, t0: i.t0 - from })
          )(q.fx)
        : ((q.fxFrom = (q.fxFrom || 0) + from), q.fx);
  const reg = globalThis.__forgeFxReg;
  if (reg)
    for (const [k, f] of reg)
      if (k.split('#')[0] === q.id)
        reg.set(k, async (...a) => {
          const h = await f(...a);
          return h && wrap(h, from, ['geometry', 'encode']);
        });
  const mk = q.createMovers || q.build;
  if (mk) {
    delete q.build;
    q.createMovers = async (x) => {
      const mv = await mk({ ...x, shot: { ...x.shot, start: x.shot.start - from, duration: D } });
      return mv && wrap(mv, from, ['update', 'effects', 'lights', 'deform']);
    };
  }
  q.trimFrom = from;
  return q;
}

/*                                                        */
export function wrap(h, from, names) {
  const w = Object.getPrototypeOf(h) === Object.prototype ? { ...h } : Object.assign(Object.create(h), h),
    sh = (a) => (a && typeof a === 'object' && typeof a.local === 'number' ? { ...a, local: a.local + from } : a);
  for (const k of names) if (h[k]) w[k] = (...a) => h[k](...a.map(sh));
  return w;
}
