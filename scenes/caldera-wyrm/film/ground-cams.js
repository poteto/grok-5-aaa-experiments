import { makeContext, fitContext, makeRig } from './ground-rig.js';
import { groundShots } from './ground-plan.js';

const T0 = 10.5,
  T1 = 24;
const near = (a, b) => Math.abs(a - b) < 1e-6;

export function groundCams(film, W, duration, meta, only = null) {
  let ctx, list;
  try {
    ctx = makeContext(film, W, duration);
    list = groundShots(ctx.TD, ctx.LO);
  } catch (e) {
    console.warn('ground cameras skipped:', e);
    return film;
  }
  const own = film.shots,
    ownCam = film.camera,
    ownFit = film.fit,
    ownInfo = film.fitInfo,
    ownIndex = film.shotIndex,
    ownBeats = film.beats || meta.beats;
  const shots = own.map((s) => ({ ...s })),
    rigs = [];
  const beats = (meta.beats || []).map((b) => ({ ...b }));
  for (const S of list) {
    if (only && !only.includes(S.name)) continue;
    const i = own.findIndex((s) => s.name === S.name);
    if (i < 0 || !near(own[i].start, S.start) || S.start < T0 - 1e-6 || S.end > T1 + 1e-6 || own[i].end > T1 + 1e-6) {
      console.warn('ground cameras: left', S.name, 'alone');
      continue;
    }
    const was = own[i].end;
    if (!near(was, S.end)) {
      const nx = shots[i + 1];
      const cut =
        beats.some((b) => b.start > was + 1e-6 && b.start < S.end - 1e-6) ||
        beats.some((b) => near(b.start, was) && b.end - S.end < 1);
      if (!nx || S.end < was || nx.end - S.end < 1 || cut) {
        console.warn('ground cameras: left', S.name, 'alone');
        continue;
      }
      nx.start = S.end;
      Object.defineProperty(nx, 'layout', { value: own[i + 1] });
      for (const b of beats) {
        if (near(b.end, was)) b.end = S.end;
        if (near(b.start, was)) {
          b.start = S.end;
          if (b.key !== undefined && b.key < S.end + 0.2) b.key = +((S.end + b.end) / 2).toFixed(2);
        }
      }
    }
    rigs[i] = { spec: S, rig: makeRig(S, ctx) };
    const c = rigs[i].rig((S.start + S.end) / 2);
    delete shots[i].fStop;
    Object.assign(shots[i], { end: S.end, focalMm: c.focalMm, focus: c.focusDistance, intent: S.intent });
    if (c.fStop) shots[i].fStop = c.fStop;
    Object.defineProperty(shots[i], 'camera', { value: (t) => rigs[i].rig(t) });
  }
  if (!rigs.length) return film;
  const indexAt = (t) => {
    let i = 0;
    while (i < shots.length - 1 && t >= shots[i].end) i++;
    return i;
  };
  const fit = (creature) => {
    if (ownFit) ownFit(creature);
    own.forEach((s, i) => {
      if (!rigs[i]) {
        shots[i].focus = s.focus;
        if (s.fStop) shots[i].fStop = s.fStop;
      }
    });
    if (ctx.fitted || !fitContext(ctx, creature)) return;
    rigs.forEach((r, i) => {
      r.rig = makeRig(r.spec, ctx);
      shots[i].focus = r.rig((r.spec.start + r.spec.end) / 2).focusDistance;
    });
  };
  const kept = {
    shots: own,
    camera: ownCam,
    shotIndex: ownIndex,
    fit,
    fitInfo: ownInfo,
    beats: ownBeats,
    meta: { ...meta },
  };
  const layout = new Proxy(film, {
    get: (o, k) => (Object.hasOwn(kept, k) ? kept[k] : o[k]),
    getOwnPropertyDescriptor: (o, k) => {
      const d = Reflect.getOwnPropertyDescriptor(o, k);
      return d && Object.hasOwn(kept, k) ? { ...d, value: kept[k] } : d;
    },
  });
  meta.beats = beats;
  Object.assign(film, {
    shots,
    shotIndex: indexAt,
    fit,
    camera: (t) => {
      const r = t >= T0 && t < T1 && rigs[indexAt(t)];
      return r ? r.rig(t) : ownCam(t);
    },
    fitInfo: () => (ownInfo ? ownInfo() : own.map(() => ({}))).map((q, i) => (rigs[i] ? rigs[i].rig.info : q)),
  });
  Object.defineProperty(film, 'layout', { value: layout });
  return film;
}
