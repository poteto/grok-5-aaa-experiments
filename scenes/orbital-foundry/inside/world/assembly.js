import { fitModels } from '../lib/fit.js';
import { BAKED } from './baked.js';
import { yardModels, yardSpec, preparePlan, sourcePlan, install } from '../lib/yard.js';
import { installWithMelt } from '../fx/melt_yard_record.js';
export const FIT = { inferClasses: false };
export const YARD = {};

const VESSEL = { position: [153.05, -30.74, -129.65], quat: [0.1021, 0.5789, -0.1405, 0.7967] };
/*                                   */
export const planFor = (plan, models, config = {}) =>
  config.fit === false || config.fit === 'off' || !models?.MODELS?.length
    ? plan
    : preparePlan(
        plan,
        models,
        config,
        YARD,
        BAKED?.fit.instances.find((i) => i.id === 'vessel' && i.position && !i.group) || VESSEL,
      );
/*                                         */
export const hostAt = () => BAKED?.fit.instances.find((i) => i.id === 'vessel' && i.position && !i.group) || VESSEL;
/*                                       */
export const fitInput = (plan, models, config = {}) => {
  const src = sourcePlan(plan),
    yard = yardSpec(src, models, config, YARD),
    { yard: _, ...bare } = src;
  return { plan: 'yard' in src ? bare : src, moved: src !== plan, yard, kit: fitKit(models, yard) };
};
export async function assemble({ plan, film, seed, models, config = {}, adopt }) {
  if (config.cleared) {
    await models.prepare?.({ baseUrl: new URL('../models/', import.meta.url) });
    return { instances: [], planEffects: false, relief: false, keepOut: false, ownPlanModels: true };
  }
  const [p0, f0] = adopt?.unfit ? [adopt.unfit.plan, adopt.unfit.film] : [plan, film];
  const can = config.fit !== false && config.fit !== 'off' && models?.MODELS?.length;
  if (!can) return { instances: [] };
  await models.prepare?.({ baseUrl: new URL('../models/', import.meta.url) });
  const { plan: fp, yard, kit, moved } = fitInput(p0, models, config);
  let fit = !config.fit && BAKED?.mark === mark(fp, kit) ? BAKED.fit : null;
  if (!fit) {
    try {
      if (moved) film = (await import('../direction/camera.js')).createFilm(fp);
      fit = await fitModels({ plan: fp, film: moved ? film : f0, kit, opts: { ...FIT, ...(config.fit || {}) } });
    } catch (e) {
      console.warn('model fitting failed: ' + e.message);
      return { instances: [] };
    }
  }
  const ids = new Set(fit.instances.map((i) => i.id));
  const instances = fit.instances.map((i) => {
    const at = String(i.id).indexOf('@'),
      main = at > 0 && i.id.slice(0, at);
    return { ...i, fit: true, ...(main && ids.has(main) ? { variantOf: main } : {}) };
  });
  let asm = {
    instances,
    hide: fit.hide,
    effects: fit.effects,
    sites: fit.sites,
    shifts: fit.shifts || [],
    fitted: fit.notes,
  };
  if (adopt) asm = adopt.fitSide(asm);
  return yard
    ? installWithMelt(
        install,
        asm,
        adopt ? { ...yard, record: adopt.yardRecord(yard.record) } : yard,
        adopt ? adopt.yardPlan : plan,
        models,
        config,
      )
    : asm;
}
/*                                                                           */
export function fitKit(models, yard) {
  const off = new Set([...yardModels(models), ...(yard?.model ? [yard.model] : [])]);
  return off.size ? { ...models, MODELS: models.MODELS.filter((n) => !off.has(n)) } : models;
}

const unlit = (plan) =>
  Array.isArray(plan?.shots)
    ? {
        ...plan,
        shots: plan.shots.map((s) => {
          if (!s || !('look' in s)) return s;
          const { look, ...rest } = s;
          return rest;
        }),
      }
    : plan;
export function mark(plan, models) {
  const sig = models.MODELS.filter((n) => !/assembly/.test(n))
    .slice(0, 6)
    .map((n) => JSON.stringify(models.params?.(n) || 0))
    .join();
  const s =
    JSON.stringify(unlit(plan)) +
    models.MODELS.join() +
    sig +
    JSON.stringify(models.KIT_ID ?? models.VERSION ?? '').replace(/-[0-9a-f]{10}"$/, '"') +
    JSON.stringify(FIT);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + ':' + s.length;
}
