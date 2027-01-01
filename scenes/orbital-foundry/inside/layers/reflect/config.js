import { wholeOf } from '../../lib/whole.js';
export const REFLECT = {
  strength: 1,
  level: 1.0,
  shade: 1.0,
  shadeAbs: 0.05,
  follow: 0.5,
  bands: 0.7,
  sky: 0.8,
  chroma: 0.8,
  sharp: 0.4,
  lift: 0.6,
  cap: 3.0,
  aniso: 1.0,
  stretch: 0.25,
  streak: 0.4,
  tilt: 0.04,
  sweep: 0.06,
  keep: 0.1,
  lobe: 0.8,
  lobeCap: 3.0,
  band: 1.0,
  foil: 1.0,
  crinkle: 0.8,
  foilGain: 1.6,
  crest: 3.5,
  sunKeep: 1.0,
  spread: 1.0,
  pale: 1.0,
  travel: 1.5,
  gloss: 1.0,
  hold: 1.0,
  glint: 1.0,
  glintGain: 3.0,
  density: 0.1,
  shape: 1.3,
  facet: 1.4,
  est: 0.035,
  abs: 0.55,
  probes: 3,
  cheap: 0,
  debug: 0,
};
/*                                                                                                                            */
export const FAMILIES = ['machined', 'pipe', 'tank', 'machine', 'hull', 'foil', 'radiator'];
const weight = (v) =>
  v === false || v === 'off'
    ? 0
    : v === true || v === 'on'
      ? 1
      : Number.isFinite(v)
        ? Math.max(0, Math.min(2, v))
        : undefined;
const LOW = { cheap: 1, probes: 1, glint: 0 };
const setting = (v) =>
  v === false || v === 0 || v === 'off'
    ? { strength: 0 }
    : v === true || v === 'on'
      ? { strength: 1 }
      : v === 'low' || v === 'cheap'
        ? { ...LOW }
        : typeof v === 'number'
          ? { strength: v }
          : v && typeof v === 'object'
            ? {
                ...v,
                ...(v.cheap || v.quality === 'low'
                  ? { ...LOW, ...v, cheap: v.cheap === undefined ? 1 : +v.cheap }
                  : {}),
              }
            : {};
const globalOf = (config) => globalThis.__cfg?.config?.fx_reflect ?? config?.fx_reflect;
/*                                                                  */
export const KITS = (globalThis.__reflectKits ||= {});
export function reflectOn(config) {
  const s = setting(globalOf(config));
  return !(s.strength !== undefined && !(s.strength > 0));
}
export function reflectFor(config, shot) {
  const { shots, ...all } = setting(globalOf(config));
  const id = shot?.id,
    kit = KITS[id];
  const L = [
    setting(kit?.reflect),
    setting(shot?.fxKit === false ? false : shot?.fxKit?.reflect),
    all,
    setting(shot?.look?.fx_reflect),
    setting(shots?.[id]),
  ];
  const o = Object.assign({ ...REFLECT }, ...L);
  o.families = {};
  for (const n of FAMILIES) o.families[n] = 1;
  for (const l of L)
    if (l.families && typeof l.families === 'object') {
      const all_ = weight(l.families['*'] ?? l.families.all);
      if (all_ !== undefined) for (const n of FAMILIES) o.families[n] = all_;
      for (const n of FAMILIES) {
        const w = weight(l.families[n]);
        if (w !== undefined) o.families[n] = w;
      }
    }
  const w = wholeOf(id);
  if (w?.on && !w.on('reflect')) o.strength = 0;
  for (const k in REFLECT) if (!Number.isFinite(o[k])) o[k] = REFLECT[k];
  if (all.strength !== undefined && !(all.strength > 0)) o.strength = 0;
  return o;
}
