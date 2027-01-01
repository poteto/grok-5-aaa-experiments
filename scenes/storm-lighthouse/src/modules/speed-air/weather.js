import { Engine } from '../../engine/engine.js';

export const WEATHER_RATE = { interleave: '2x2', resetFull: true, blend: 0.5, idlePull: 0.1, taps: 5 };
export const WEATHER_GUARD = { maxDt: 1 / 40, after: 6 };

const fits = (o) =>
  o && o.interleave === '2x1' && o.blend === 0.3 && !o.idlePull && !o.resetFull && !o.taps && o.writable && o.adapted;

export async function installWeatherRate(engine) {
  const w = engine.modules.find((m) => (m.modId || m.constructor.id) === 'weather');
  const svc = engine.services?.perf?.volumetrics,
    L0 = w?.layer;
  if (!L0 || !svc?.createMarch || !w.drawVolume || !w.drawFast || !(w.groups instanceof Map) || !fits(L0.o))
    return null;
  if (typeof L0.begin !== 'function' || typeof L0.reset !== 'function' || typeof L0.render !== 'function') return null;
  const L1 = await svc.createMarch({ ...L0.o, ...WEATHER_RATE });
  if (!L1 || L1.pat?.[2]?.length !== 4) {
    L1?.dispose?.();
    return null;
  }
  const G = { ...WEATHER_GUARD };
  const S = (engine.weatherRate = { guard: G, active: false, frames: 0, used: 0 });
  let cur = L0,
    avg = 1 / 60,
    hold = 0;
  const beamOn = (fr) => fr.frame.views.beamOrigin[3] > 0 && (w.look?.beam ?? 1) > 0;
  const use = (l) => {
    if (l !== cur) {
      l.reset();
      cur = l;
    }
    w.layer = l;
    S.active = l === L1;
  };
  const begin = L1.begin;
  L1.begin = function (fr, x) {
    if (!fr || this.begun === fr) return begin.call(this, fr, x);
    this.sync?.();
    if (!fr.historyValid) hold = 0;
    if (fr.frame.views.flashPos[3] > 0 || x?.reactivity > 0.05 || beamOn(fr)) hold = G.after;
    else if (hold > 0) hold--;
    if (!(hold > 0) || !this.full) return begin.call(this, fr, x);
    const sparse = this.sparse;
    this.sparse = this.full;
    try {
      return begin.call(this, fr, x);
    } finally {
      this.sparse = sparse;
    }
  };
  const draw = w.drawVolume;
  w.drawVolume = function (enc, fr, eng) {
    if (this.layer !== cur) return draw.call(this, enc, fr, eng);
    const off = engine.off.has('speedWeather');
    if (fr.historyValid && fr.dt > 0) avg += (Math.min(fr.dt, 0.1) - avg) * 0.1;
    if (!fr.historyValid) use(off || beamOn(fr) || avg > G.maxDt ? L0 : L1);
    else if (off) use(L0);
    S.frames++;
    if (cur === L1) S.used++;
    return draw.call(this, enc, fr, eng);
  };
  const resize = w.resize;
  if (resize)
    w.resize = function (...a) {
      L0.reset();
      L1.reset();
      return resize.apply(this, a);
    };
  const dispose = w.dispose;
  w.dispose = function (...a) {
    this.layer = cur = L0;
    L1.dispose();
    return dispose?.apply(this, a);
  };
  return S;
}

const load = Engine.prototype.loadModules;
if (typeof load === 'function')
  Engine.prototype.loadModules = async function (...a) {
    const r = await load.apply(this, a);
    if (this.options?.speedWeather !== false) {
      try {
        await installWeatherRate(this);
      } catch (e) {
        console.warn('[speedWeather] off:', e?.message || e);
      }
    }
    return r;
  };
