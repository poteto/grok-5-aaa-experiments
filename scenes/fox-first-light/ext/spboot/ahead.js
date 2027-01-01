import { optional } from './spkeep.js';

const flat = (o, pre, out) => {
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(o)) {
    const v = o[k],
      n = pre ? pre + '.' + k : k;
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[n] = v;
    else if (Array.isArray(v) || ArrayBuffer.isView(v)) out[n] = Array.from(v).join();
    else if (v && typeof v === 'object' && n.split('.').length < 4) flat(v, n, out);
  }
  return out;
};

export async function sources() {
  const [look, film, light] = await Promise.all([
    optional('../../world/look.js'),
    optional('../../film/core/host.js'),
    optional('../../film/light/index.js'),
  ]);
  return { look, film, light };
}

export function inputs(src, core, O) {
  const { look, film, light } = src,
    exts = core?.EXTS || [];
  const free = (o) => (typeof film?.unclaimed === 'function' ? film.unclaimed(o) : o) || {};
  const T = {};
  for (const e of exts) if (e?.knobs && !/^sp/.test(e.name)) for (const k in e.knobs) T[e.name + '.' + k] = e.knobs[k];
  if (light?.LIGHT) for (const k in light.LIGHT) T['light.' + k] = light.LIGHT[k];
  Object.assign(T, free(look?.LOOK?.tune));
  for (const e of exts) if (e?.tune && !/^sp/.test(e.name)) Object.assign(T, free(e.tune));
  if (typeof film?.slotTune === 'function') Object.assign(T, film.slotTune());
  Object.assign(T, O.tune || {});
  const all = flat(T, '', {});
  if (O.light) {
    const { k, metered, meter, ...rest } = O.light;
    flat(k, 'light', all);
    flat(rest, 'light', all);
  }
  flat(O.grade, 'post.grade', all);
  return all;
}

const EX = 344;

export function peek(r, words) {
  const S = r.settings,
    u = r.sun;
  if (!S || !u?.dir || !u.color || !S.fogAlbedo) return null;
  const F = new Float32Array(Math.max(words, EX + (r.ex?.length || 0)));
  F.set([u.dir[0], u.dir[1], u.dir[2], u.angularRadius, u.color[0], u.color[1], u.color[2], S.exposure], 164);
  F.set([S.fogDensity, S.fogFalloff, S.fogBase, S.fogG, S.fogAlbedo[0], S.fogAlbedo[1], S.fogAlbedo[2], S.mist], 192);
  F.set([S.shadowSoftness, S.aoStrength ?? 1, S.debugView || 0, 0], 212);
  if (r.ex) F.set(r.ex, EX);
  return new Uint32Array(F.buffer);
}
