//
//
//
//
//
//
//
//
import { createSky, prepare } from './sky.js';
import { resolve as darkResolve } from './stage.js';
import { aimCamera } from '../../direction/camera.js';
import { wholeOf } from '../../lib/whole.js';

const KEYS = [
  'preset',
  'exposure',
  'planet',
  'sun',
  'rings',
  'ring',
  'clouds',
  'shadow',
  'air',
  'rise',
  'side',
  'limb',
  'center',
  'radius',
  'fill',
  'light',
  'stars',
  'off',
];
//
const table = (v) =>
  v === true || v === false || typeof v === 'string'
    ? { '*': v }
    : v && typeof v === 'object'
      ? KEYS.some((k) => k in v)
        ? { '*': v }
        : v
      : {};

export function wantFor(s, cfg) {
  const A = table(cfg?.skyStage),
    B = table(globalThis.__cfg?.skyStage),
    w = wholeOf(s.id) || (s.adopted && wholeOf(s.adopted));
  const list = [A['*'], B['*'], A[s.id], w?.skyStage, s.look?.skyStage, B[s.id]].filter((v) => v != null);
  if (list.length) return list;
  return w && [].concat(w.off || []).includes('all') ? [{}] : null;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => a.map((v) => v * k);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return mad(mad(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
const perp = (v, ax) => {
  const p = mad(v, ax, -dot(v, ax));
  return len(p) > 1e-4 ? norm(p) : norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};

/* 
                                                                                                                  
                                                                                         
                                         
 */
function clearSun(v, sky, film) {
  if (!sky.setRotation || !sky.sunLight || !sky.planetAngularRadius) return;
  sky.setRotation(null);
  const c0 = norm(sky.centerDirection),
    limb = sky.planetAngularRadius;
  v.shots.forEach((q) => {
    if (!q || q.K.clear === false) return;
    const { s, G } = q,
      dirs = [0, 0.5, 0.999].map((u) => norm(film.sunAt(s.start + s.duration * u).dir)),
      L = dirs[1];
    const vis = () => Math.min(...dirs.map((d) => sky.sunLight(d).visibility ?? 1));
    //
    const min = limb + (q.K.rise ? 0.2 : 0.6),
      want = mul(G.up, -1),
      ang = Math.acos(Math.max(-1, Math.min(1, dot(want, L))));
    const c = ang >= min ? want : norm(mad(mul(L, Math.cos(min)), perp(want, L), Math.sin(min)));
    const ax = len(cross(c0, c)) > 1e-5 ? norm(cross(c0, c)) : perp([0, 0, 1], c0),
      a = Math.acos(Math.max(-1, Math.min(1, dot(c0, c))));
    let best = null;
    for (let k = 0; k < 24 && !(best?.v > 0.97); k++) {
      const sw = ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI) / 12;
      const rows = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].map((e) => rot(rot(e, ax, a), c, sw).map((x) => +x.toFixed(5)));
      sky.setRotation(rows);
      const w = vis();
      if (!best || w > best.v) best = { rows, v: w };
    }
    s.planet = { ...s.planet, rotation: best.rows };
  });
  sky.setRotation(null);
}

export async function attach(device, sky, ctx) {
  if (!ctx?.film?.shots) return null;
  const want = (s) => wantFor(s, ctx.config);
  if (!ctx.film.shots.some((s) => want(s))) return null;
  //
  if (!(globalThis.__darkSkyOff ?? globalThis.__cfg?.darkSky === false))
    try {
      if (
        !ctx.film.shots.some((s) => {
          const l = want(s);
          return l && darkResolve([...l, undefined], true);
        })
      )
        return null;
    } catch {}
  try {
    const v = await createSky(ctx.device || device, {
      film: ctx.film,
      plan: ctx.plan,
      aim: aimCamera,
      want,
      scale: sky.encoding?.exposureScale ?? 1,
    });
    try {
      clearSun(v, sky, ctx.film);
    } catch (e) {
      console.warn('sky kit:', e);
      sky.setRotation?.(null);
    }
    globalThis.__skyKit = v;
    return v;
  } catch (e) {
    console.error('sky kit:', e);
    return null;
  }
}

/*                                           */
export async function wrap(sky, ctx) {
  const kit = await attach(ctx?.device, sky, ctx);
  if (!kit) return sky;
  const at = (f) => f.shotIndex ?? ctx.film.shotIndexAt(f.t);
  return Object.defineProperties(
    Object.defineProperties({}, Object.getOwnPropertyDescriptors(sky)),
    Object.getOwnPropertyDescriptors({
      render: (f) => kit.render(f) || sky.render(f),
      settle: async (f) => {
        if (f?.t != null && kit.has(at(f))) return;
        return sky.settle?.(f);
      },
      glare: (i) => kit.glare(i),
      dispose() {
        kit.dispose();
        if (globalThis.__skyKit === kit) globalThis.__skyKit = null;
        sky.dispose?.();
      },
    }),
  );
}
export { prepare };
