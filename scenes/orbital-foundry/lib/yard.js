//
//
//
import * as A from './api.js';

const { m4p, m4d, norm, mul } = A;
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const isV = (v) => v && typeof v !== 'string' && v.length === 3 && typeof v[0] === 'number';
const vec3 = (v, d) => (isV(v) ? Array.from(v) : d);
const match = (pats) => {
  const L = list(pats).map(String);
  return (id) =>
    id != null && L.some((p) => (p.endsWith('*') ? String(id).startsWith(p.slice(0, -1)) : String(id) === p));
};
const ROLES = ['other', 'berth', 'arm', 'scale'];

/*                                                          */
export function yardModels(kit) {
  const M = (kit?.MODELS || []).map((m) => (typeof m === 'string' ? m : m?.name)).filter(Boolean);
  return list(kit?.YARD)
    .map((y) => (typeof y === 'string' ? y : y?.model))
    .filter(Boolean)
    .concat(M.filter((n) => /^(yard|shipyard|foundry-yard)(-|$)/.test(n)));
}

/*                                                                                 */
export function yardSpec(plan, kit, config = {}, base = {}) {
  if (config.yard === false || config.yard === 'off' || plan.yard === false) return null;
  const named = yardModels(kit)[0],
    given =
      typeof config.yard === 'string' && config.yard !== 'on'
        ? { model: config.yard }
        : config.yard && typeof config.yard === 'object'
          ? config.yard
          : {};
  const k = kit?.YARD && typeof kit.YARD === 'object' && kit.YARD.model ? kit.YARD : {},
    p =
      typeof plan.yard === 'string'
        ? { model: plan.yard }
        : plan.yard && typeof plan.yard === 'object'
          ? plan.yard
          : {};
  const spec = { ...k, ...base, ...p, ...given };
  spec.model ??= named;
  if (!spec.model && !spec.retire) return null;
  if (spec.model && !(kit?.MODELS || []).includes(spec.model) && !spec.models?.[spec.model]) {
    console.warn(`yard: no model ${spec.model}`);
    return spec.retire ? { ...spec, model: null } : null;
  }
  return spec;
}

/*                                           */
export function yardInstances(spec, specs) {
  if (spec.kit) return { host: null, list: [], id: spec.id, go: true };
  if (!spec.model) return { host: null, list: [] };
  const on = spec.on ?? 'vessel',
    host =
      specs.find((i) => i.id === on && i.variantOf == null) ||
      specs.find((i) => i.model === on && i.variantOf == null) ||
      null;
  const id = spec.id || 'shipyard';
  const place = spec.world || (!host && spec.position) ? {} : host ? { group: host.id, socket: spec.socket } : null;
  if (!place) {
    console.warn(`yard: nothing called ${on} to stand in`);
    return { host: null, list: [] };
  }
  const top = spec.model
    ? [
        {
          id,
          model: spec.model,
          ...place,
          position: spec.position,
          quat: spec.quat,
          rotation: spec.rotation,
          scale: spec.scale,
          params: spec.params,
          joints: spec.joints,
          lod: spec.lod,
          lods: spec.lods,
          yard: true,
        },
      ]
    : [];
  return { host, id, list: top };
}
export const childrenOf = (root, recs, base) =>
  list(recs).map((c, i) => ({
    ...c,
    id: c.id ? `${root}.${c.id}` : `${root}.${c.model || i}`,
    group: base ?? root,
    yard: true,
  }));

export const recordOf = (spec, model) =>
  spec.kit
    ? {
        ...spec.info,
        stages:
          spec.info.stages ||
          Object.fromEntries(
            [
              spec.info.stage && [spec.info.stage.group || 'st_melt', spec.info.stage],
              spec.info.tow && [spec.info.tow.group || 'st_tow', spec.info.tow],
            ].filter(Boolean),
          ),
      }
    : {
        ...(model?.meta?.yard && typeof model.meta.yard === 'object' ? model.meta.yard : {}),
        ...Object.fromEntries(
          [
            'furnace',
            'stage',
            'stages',
            'clusters',
            'work',
            'arcs',
            'lanes',
            'corridor',
            'drives',
            'camera',
            'instances',
            'replaces',
            'lights',
          ]
            .filter((k) => model?.meta?.[k] != null)
            .map((k) => [k, model.meta[k]]),
        ),
        ...(spec.record || {}),
      };

/*                                           */
export function retired(spec, R, plan, W, keepIds = []) {
  const opt = spec.retire === false || (spec.kit && !spec.retire) ? false : (spec.retire ?? R.retire ?? {});
  if (opt === false) return [];
  const o = opt === true ? {} : opt,
    roles = new Set(o.roles || ROLES),
    keep = match([...(o.keep || []), ...keepIds]),
    also = match(o.also),
    group = match(o.groups);
  const under = (n, f) => {
    for (let q = n; q; q = q.parent) if (q.id != null && f(q)) return true;
    return false;
  };
  const held = new Set(
    (plan.events || []).flatMap((e) => [e.stage?.group, ...(e.bodies || []).map((b) => b.id)]).filter((x) => x != null),
  );
  const trav = new Set([
    ...(plan.cut?.tracked || []),
    ...(plan.shots || []).flatMap((s) => Object.keys(s.tracks || {})),
  ]);
  const moves = (q) => !!q.src.spin || trav.has(q.id);
  const out = [];
  for (const n of W.nodes) {
    if (n.kind !== 'mass' || n.id == null || under(n, (q) => keep(q.id))) continue;
    if (also(n.id) || (n.parent && under(n.parent, (q) => group(q.id)))) {
      out.push(n.id);
      continue;
    }
    //
    if (roles.has(n.src.role) && !under(n, (q) => held.has(q.id) || moves(q))) out.push(n.id);
  }
  const lights = match(o.lights ?? ['docklamp*']);
  for (const l of plan.lights || []) if (lights(l.id) || also(l.id)) out.push(l.id);
  for (const x of [...(plan.sparks || []), ...(plan.links || [])]) if (also(x.id)) out.push(x.id);
  return out;
}

const pick = (o, ...k) => {
  for (const n of k) if (o?.[n] != null) return o[n];
};
const P = (m, v) => (isV(v) ? m4p(m, v) : v),
  D = (m, v) => (isV(v) ? norm(m4d(m, v)) : v);
const frame = (m, o) => {
  if (!o || typeof o !== 'object') return o;
  const r = { ...o };
  for (const k of ['position', 'center', 'centre', 'target', 'a', 'b', 'from', 'to', 'end', 'origin'])
    if (isV(r[k])) r[k] = P(m, r[k]);
  for (const k of ['normal', 'direction', 'dir', 'forward', 'flow', 'up', 'side', 'view', 'viewSide', 'axis'])
    if (isV(r[k])) r[k] = D(m, r[k]);
  for (const k of ['points', 'welds', 'path'])
    if (Array.isArray(r[k])) r[k] = r[k].map((p) => (isV(p) ? P(m, p) : frame(m, p)));
  if (r.quat?.length === 4) r.quat = A.qmul(A.m4split(m).quat, r.quat);
  return r;
};
const inWorld = (m, x) =>
  isV(x) ? P(m, x) : Array.isArray(x) ? x.map((q) => (isV(q) ? P(m, q) : frame(m, q))) : frame(m, x);
//
const LAYOUT = [
  'work',
  'workClusters',
  'glow',
  'stage',
  'st_melt',
  'tow',
  'reveal',
  'arcs',
  'mounts',
  'lanes',
  'fxMelt',
  'outlet',
  'corridor',
];

/*                                                                                                  */
function furnaceLights(F, id, m, gateShots) {
  const c0 = vec3(pick(F, 'center', 'centre', 'position'), [0, 0, 0]),
    c = P(m, c0),
    n = D(m, vec3(pick(F, 'normal', 'direction', 'forward'), [0, 0, 1]));
  const r = F.radius ?? 30,
    range = F.range ?? r * 5,
    tint = F.color || [1, 0.45, 0.16],
    k = ((F.level ?? 1) * r * r) / Math.max(0.05, 0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2]);
  const rec = { ...frame(m, F), center: c, normal: n, radius: r };
  if (F.light === false || F.passive) return { rec, lights: [] };
  const pos = c.map((v, i) => v + n[i] * (F.standOff ?? r * 0.5));
  return {
    rec,
    lights: [
      {
        id: `${id}:furnace`,
        position: pos,
        color: mul(tint, typeof F.light === 'number' ? k * F.light : k),
        range,
        radius: Math.min(F.source ?? r * 0.3, 12),
        kind: F.kind || 'melt',
        static: true,
        ...(F.cone ? { direction: n, cone: F.cone } : {}),
        ...(gateShots ? { shots: gateShots } : {}),
      },
    ],
  };
}

/*                                                                                                                              */
export function furnish(spec, R, Y, F, film, launched) {
  const m = F,
    id = Y?.id || spec.id || 'shipyard',
    lights = [],
    effects = [],
    furnace = [];
  const all = film.shots.map((s) => s.id);
  list(pick(R, 'furnace', 'glow')).forEach((f, i) => {
    if (!f || typeof f !== 'object') return;
    const only = f.shots
      ? f.shots.filter((s) => all.includes(s))
      : f.inLaunch || spec.furnaceInLaunch
        ? null
        : launched.size
          ? all.filter((s) => !launched.has(s))
          : null;
    const q = furnaceLights(spec.kit ? { ...f, passive: true } : f, i ? `${id}${i}` : id, m, only);
    furnace.push(q.rec);
    if (!only || only.length) lights.push(...q.lights);
  });
  if (!spec.kit)
    list(R.lights).forEach((l, i) => {
      if (l.group && Y && Y.groups.includes(l.group) && l.group !== 'root')
        lights.push({
          ...l,
          id: `${id}:l${l.id ?? i}`,
          attach: { id, group: l.group },
          group: undefined,
          direction: l.direction,
        });
      else
        lights.push({
          static: true,
          kind: 'lamp',
          range: 80,
          ...frame(m, l),
          group: undefined,
          id: `${id}:l${l.id ?? i}`,
        });
    });
  const clusters = list(pick(R, 'clusters', 'work', 'workClusters')).filter((c) => c && typeof c === 'object');
  if (spec.sparks !== false && !spec.kit)
    clusters.forEach((c, i) => {
      if (c.weld === false) return;
      const pts = c.points?.length ? c.points : c.welds?.length ? c.welds : [pick(c, 'position', 'center')];
      pts.forEach((p, j) => {
        if (!isV(p)) return;
        const n = D(m, vec3(pick(c, 'normal', 'direction'), [0, 0, 1]));
        effects.push({
          id: `${id}:weld${i}.${j}`,
          type: 'sparks',
          position: P(m, p),
          direction: n,
          scale: c.scale ?? 1.5,
          speed: 12,
          count: c.count ?? 30,
          light: c.light ?? 0.7,
          ...(c.shots ? { shots: c.shots } : {}),
        });
      });
    });
  const st = pick(R, 'stages', 'stage') ?? R.st_melt;
  const stages = !st
    ? {}
    : isV(st.position)
      ? { [st.group && /^st_/.test(st.group) ? st.group : st.id || 'st_melt']: frame(m, st) }
      : Object.fromEntries(Object.entries(st).map(([k, v]) => [k, frame(m, v)]));
  const drives = list(R.drives)
    .filter((d) => d && (typeof d === 'string' || d.joint))
    .map((d) => (typeof d === 'string' ? { joint: d } : d));
  //
  const many = (k) => list(R[k]).map((c) => frame(m, c)),
    lamps = list(R.lights).map((l) => (l.group && l.group !== 'root' ? l : frame(m, l))),
    animate = spec.animate !== false;
  const more = Object.fromEntries(LAYOUT.filter((k) => R[k] != null).map((k) => [k, inWorld(m, R[k])]));
  const record = {
    ...R,
    ...more,
    ...(R.lights ? { lights: lamps } : {}),
    id,
    model: spec.model || null,
    matrix: Array.from(m),
    furnace,
    stages,
    clusters: clusters.map((c) => frame(m, c)),
    drives,
    animate,
    camera: frame(m, R.camera) || null,
    local: R,
  };
  if (spec.kit) {
    const { id: i, model, matrix, stages, drives, camera } = record;
    for (const k of Object.keys(record)) delete record[k];
    Object.assign(record, {
      id: i,
      model,
      name: R.name,
      description: R.description,
      matrix,
      furnace,
      stages,
      clusters: many('work'),
      work: many('work'),
      drives,
      animate,
      camera,
      reveal: frame(m, R.reveal) || null,
      arcs: many('arcs'),
      mounts: many('mounts'),
      lanes: many('lanes'),
      fxMelt: many('fxMelt'),
      lights: lamps,
      outlet: P(m, R.outlet) || null,
      corridor: R.corridor?.path ? { ...R.corridor, path: R.corridor.path.map((p) => P(m, p)) } : null,
      local: R,
    });
  }
  return { record, lights, effects, drives };
}

/*                                                                               */
export function driveRig(I, drives) {
  const out = [];
  drives.forEach((d, i) => {
    const j = I.model.joints.find((q) => q.name === d.joint);
    if (!j || j.follow || d.auto === false) return;
    const lim = j.limits || [0, j.type === 'slider' ? 10 : Math.PI * 2],
      a = d.from ?? lim[0] + (lim[1] - lim[0]) * 0.15,
      b = d.to ?? lim[1] - (lim[1] - lim[0]) * 0.15;
    if (d.rate != null) {
      out.push({
        I,
        at: (c, f, o) => {
          o[j.name] = (d.from ?? 0) + d.rate * c;
        },
      });
      return;
    }
    const v = d.speed || (j.type === 'slider' ? 1.5 : 0.03),
      T = d.period || A.clamp((2 * Math.abs(b - a)) / v, 8, 600),
      ph = d.phase ?? (i * 0.37) % 1;
    out.push({
      I,
      at: (c, f, o) => {
        o[j.name] = a + (b - a) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (c / T + ph)));
      },
    });
  });
  return out;
}

//
const adapted = new WeakMap();
const kitted = (kit) => typeof kit?.installYard === 'function';
const infoOf = async (kit, spec) => ({
  ...(kit.YARD && typeof kit.YARD === 'object' && !kit.YARD.model
    ? kit.YARD
    : (await (kit.buildAsync || kit.build)(spec.model, { lod: 2, seed: 1, params: spec.params || {}, ao: false })).meta
        ?.yard),
  ...(spec.record || {}),
});

/* 
                                                                                   
                                                                           
 */
/*                                                                                                     */
export const yardStill = (scene, cfg) =>
  scene.yard?.animate === false ? { ...cfg, animConfig: { yardDrives: false, ...cfg?.animConfig } } : cfg;

export async function preparePlan(plan, kit, config, base, vesselOf) {
  if (!kitted(kit) || !kit.adaptPlan || plan.yardInstalled || plan.cut) return plan;
  const spec = yardSpec(plan, kit, config, base);
  if (!spec?.model) return plan;
  if (!(spec.adapt ?? config.yardAdapt ?? /^(v\d|draft|drop-1$)/.test(String(plan.version ?? '')))) return plan;
  const V = vesselOf;
  if (!V) return plan;
  const out = kit.adaptPlan(plan, await infoOf(kit, spec), kit.qmat(V.quat || [0, 0, 0, 1], V.position || [0, 0, 0]));
  adapted.set(out, plan);
  return out;
}
/*                                                                      */
export function carryOver(a, b) {
  if (a !== b && adapted.has(a)) adapted.set(b, adapted.get(a));
  return b;
}
export const sourcePlan = (plan) => adapted.get(plan) || plan;

/*                                                                                                                  */
export async function install(asm, spec, plan, kit) {
  if (!kitted(kit) || !spec.model) return { ...asm, yard: spec, models: spec.models || {} };
  const info = await infoOf(kit, spec),
    id = spec.id || 'yard-main';
  const out = kit.installYard(asm, {
    plan,
    info,
    id,
    model: spec.model,
    ...(spec.moveFoundry != null ? { moveFoundry: spec.moveFoundry } : {}),
  });
  if (out === asm) return asm;
  out.instances = out.instances
    .filter((i) => !list(spec.drop).includes(i.id))
    .map((i) => (i.id === id ? { ...i, yardKit: true, ...(spec.lod != null ? { lod: spec.lod } : {}) } : i));
  const R = { ...info };
  return { ...out, yard: { ...spec, id, kit: true, info: R } };
}

/*                                                                                                                           */
export function yardMarks(spec, R, I, m) {
  const k = A.len(m4d(m, [1, 0, 0])) || 1,
    id = (r) => String(r.name || r.id),
    out = (name, c, r) => ({ name, position: Array.from(P(m, c)), radius: r * k });
  const given = list(spec.landmarks ?? R.landmarks).filter((r) => isV(r?.position ?? r?.center) && r.radius > 0);
  if (given.length || (spec.landmarks ?? R.landmarks) === false)
    return given.map((r) => out(id(r), r.position ?? r.center, r.radius));
  const X = I?.model?.mesh?.positions;
  if (!X) return [];
  //
  const stride = 3 * Math.max(1, Math.floor(X.length / 3 / 40000)),
    regions = [];
  for (const r of list(R.outline)) {
    if (!r?.id || !isV(r.min) || !isV(r.max)) continue;
    const e = [0, 1, 2].map((i) => Math.max(1, r.max[i] - r.min[i])).sort((a, b) => a - b);
    if (e[2] > 5 * e[1]) continue; //
    const c = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < X.length; i += stride) {
      if (
        X[i] < r.min[0] ||
        X[i] > r.max[0] ||
        X[i + 1] < r.min[1] ||
        X[i + 1] > r.max[1] ||
        X[i + 2] < r.min[2] ||
        X[i + 2] > r.max[2]
      )
        continue;
      c[0] += X[i];
      c[1] += X[i + 1];
      c[2] += X[i + 2];
      n++;
    }
    if (n >= 50)
      regions.push({
        id: r.id,
        at: c.map((v) => v / n),
        rad: 0.5 * Math.hypot(e[1], e[2]) * 0.8,
        w: (n * n) / (e[0] * e[1] * e[2]),
      });
  }
  const got = [];
  for (const q of regions.sort((a, b) => b.w - a.w)) {
    if (got.some((g) => Math.hypot(g.at[0] - q.at[0], g.at[1] - q.at[1], g.at[2] - q.at[2]) < 1.2 * (g.rad + q.rad)))
      continue;
    got.push(q);
    if (got.length === 3) break;
  }
  return got.map((g) => out('yard-' + g.id, g.at, g.rad));
}
