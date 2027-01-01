import { createWorld } from './core/world.js';
import { waveNumber } from './core/flow.js';
import { STRAND_MATERIALS } from './core/strands.js';
import { bakeSchool, schoolOptions, loopPath, meetingPath, findMeetings, makeSchool } from './core/schools.js';
import { sandEvents } from './core/forage.js';
import { SURGE } from './surge.js';
import { FLOW } from './flow.js';
import * as staging from './staging.js';
import { SLICE as T, wrapT, survey, bindRoute, viewAt, project, inView, approach } from './route.js';
import { loadPose, bodyAt, bodiesAt, loadCompanions, companions } from './manta-body.js';
import { makeGarden, anemoneSpots } from './garden.js';
import { MAT, publicBake, probeSurge, bakeSoft } from './softphys.js';
import { wakeDetail } from './wake.js';
import { makeSand, sedimentDraw } from './sediment.js';
import { flow, swim, makeResidents, simulateResidents, sampleFish, clearTrack } from './fishphys.js';

export const BEFORE_EARLY = false;
const LAYOUT = 'pos3 fwd3 up3 phase amplitude speed';

export function install(ctx) {
  if (ctx.options?.physics === false) return;
  ctx.shared.physics = { surge: SURGE, flow: FLOW };
}

const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export default async function create(ctx) {
  const { shared, options = {} } = ctx;
  if (options.physics === false || !shared.reef?.surfaceAt) {
    delete shared.physics;
    return { name: 'physics' };
  }
  let cam = await import('../../scene/camera.js');
  if (options.cameraModule)
    cam =
      typeof options.cameraModule === 'string'
        ? await import(new URL('../../' + options.cameraModule.replace(/^\.?\//, ''), import.meta.url).href)
        : options.cameraModule;
  staging.setPlan(options.physicsStaging || cam.PHYSICS_STAGING);
  const info = {},
    G = survey(shared.reef),
    plan = staging.plan;
  let R = null,
    bodySrc;
  const sync = () => {
    const cb = shared.physicsBody;
    const manta = cb
      ? (t) => {
          const b = cb(t) || {},
            l = ctx.layout.mantaAt(t / T);
          return {
            ...l,
            position: Array.from(b.pos || b.position || l.position),
            forward: norm3(b.fwd || b.forward || b.vel || l.forward),
          };
        }
      : shared.mantaAt
        ? (t) => shared.mantaAt(t / T)
        : null;
    bindRoute({ camera: shared.cameraAt || ctx.layout.cameraAt, manta });
  };
  sync();
  await loadPose(shared.physicsBody);
  bodySrc = shared.physicsBody;
  let mateSrc = [].concat(shared.physicsBodies || []);
  info.companions = loadCompanions(shared);
  await FLOW.load(true);
  const matesMoved = () => {
    const m = [].concat(shared.physicsBodies || []);
    return m.length !== mateSrc.length || m.some((f, i) => f !== mateSrc[i]);
  };
  const rebind = async () => {
    if ((shared.physicsBody !== bodySrc || matesMoved()) && !R) {
      bodySrc = shared.physicsBody;
      mateSrc = [].concat(shared.physicsBodies || []);
      await loadPose(bodySrc);
      info.companions = loadCompanions(shared);
      sync();
      await FLOW.load(true);
    }
  };
  const planned = () => [
    ...plan.schools.map((S) => ({
      t: S.t,
      position: Array.from(bodyAt(S.t).pos),
      kind: 'school',
      count: S.n,
      species: staging.SPECIES[S.cast[0]],
      cross: S.cross,
      baked: false,
    })),
  ];
  const sediment = makeSand(G, info);
  const garden = makeGarden(G);
  garden.dir = SURGE.dir;
  garden.refresh = sync;
  const preview = () => {
    if (R) return R;
    sync();
    const avoid =
      info.anemones ||
      (shared.soft?.kit?.orgs || [])
        .filter((o) => o.kind === 'anemone' && !o.disabled)
        .map((o) => [0, o.pos[0], 0, o.pos[2]]);
    R = makeResidents(G, info, avoid);
    R.fish.push(...sediment.fish);
    api.encounters = [
      ...R.schools.map(({ S, g, sim, j, seed, bias, claim, rest }) => ({
        t: S.t,
        position: Array.from(bodyAt(S.t).pos),
        kind: 'school',
        count: sim.count,
        species: staging.SPECIES[S.cast[0]],
        cross: Math.round(g.cr),
        over: j.up,
        under: j.down,
        gap: j.gap,
        seed,
        sideBias: bias,
        mode: rest ? 'hold' : 'cruise',
        at: Array.from(g.path(S.t)),
        course: g.path,
        guide: claim || g.path,
        school: sim,
        baked: true,
      })),
      ...R.heads.map((h) => ({ t: h.a.t, position: [h.x, h.y, h.z], kind: 'cover', count: 20, baked: true })),
      ...sediment.sites.map((s) => ({
        t: s.t,
        position: [s.x, s.y, s.z],
        kind: 'sediment',
        count: sediment.fish.length ? 2 : 0,
        baked: true,
      })),
    ].sort((a, b) => a.t - b.t);
    info.fish = R.fish.length;
    return R;
  };
  const fish = {
    layout: LAYOUT,
    stride: 12,
    school: (spec = {}, env = {}) =>
      bakeSchool(
        { duration: T, loop: true, hz: 8, ...spec },
        { body: bodiesAt, floor: G.top, ceiling: 0, flow, ...env },
      ),
    swimmers(list, opt) {
      const r = swim(list, G, opt),
        raw = r.sample;
      return Object.assign(r, {
        count: r.n,
        duration: T,
        lengths: r.params.map((p) => p.length),
        sample: (i, t, o) => raw(i, wrapT(t), o),
      });
    },
    staged() {
      const r = preview();
      if (!r.adopted) simulateResidents(r, G, info, null);
      const hz = 8,
        N = Math.round(T * hz),
        groups = new Map();
      for (const f of r.fish) (groups.get(f.g) || groups.set(f.g, []).get(f.g)).push(f);
      return [...groups.values()].map((L) => {
        const data = new Float32Array((N + 1) * L.length * 12),
          o = new Float64Array(12);
        for (let k = 0; k <= N; k++)
          L.forEach((f, i) => data.set(sampleFish(f, (k % N) / hz, o), (k * L.length + i) * 12));
        return Object.assign(
          makeSchool({
            count: L.length,
            lengths: L.map((f) => f.L),
            seeds: L.map((f) => f.seed),
            duration: T,
            hz,
            frames: N + 1,
            stride: 12,
            data,
            loop: true,
          }),
          {
            kind: L[0].kind,
            species: staging.SPECIES[L[0].sp],
            speciesIndex: L[0].sp,
            variants: L.map((f) => f.v),
            t: L[0].t,
          },
        );
      });
    },
    schoolOptions,
    loopPath,
    meetingPath,
    clear: (track, channels = 13) => clearTrack(track, channels, G),
    findMeetings: (path, within = 3) => findMeetings(path, bodyAt, T, within),
    meet(t, { cross = 60, side = 1, speed = 1.1, dy = 0 } = {}) {
      const b = bodyAt(t),
        a = Math.atan2(-b.fwd[2], -b.fwd[0]) + (side * cross * Math.PI) / 180;
      return meetingPath({
        at: [b.pos[0], b.pos[1] + dy, b.pos[2]],
        tMeet: t,
        heading: [Math.cos(a), 0, Math.sin(a)],
        speed,
        duration: T,
      });
    },
  };
  const api = Object.assign(shared.physics || (shared.physics = {}), {
    duration: T,
    surge: SURGE,
    flow: FLOW,
    info,
    ground: G,
    sediment,
    fish,
    body: bodyAt,
    bodies: (t) => [].concat(bodiesAt(t)),
    companions,
    core: { createWorld, waveNumber, materials: STRAND_MATERIALS, sandEvents },
    view: { at: viewAt, project, inView, approach },
    plan,
    encounters: planned(),
    stage(over) {
      if (R) throw new Error('physics.stage after the bake');
      staging.setPlan({ ...plan, ...over });
      api.encounters = planned();
      sync();
      return api.encounters;
    },
    bake() {
      preview();
      return api.encounters;
    },
    soft: {
      materials: MAT,
      bake: (o = {}) => publicBake(o, o.span || o.duration || T),
      garden,
      anemones: {
        extra: anemoneSpots(),
        spots: plan.anemones.map(([x, z, size, palette]) => ({ x, z, size, palette })),
        grown: (i) => plan.grownAnemones[i] || 0,
        placed: (i, x, y, z, size) => {
          (info.anemones ||= []).push([i, x, y, z, size].map((v) => +v.toFixed(2)));
        },
      },
      attach(kit, nT, span, names, seg) {
        if (options.physicsWake === false) info.noWake = true;
        info.grown = kit.orgs.filter((o) => o.onRoute && !o.disabled).map((o) => o.kind);
        return bakeSoft(kit, nT, span, names, seg, info).then((b) => ({
          ...b,
          surge: probeSurge(kit.probes, nT, span),
        }));
      },
    },
  });
  if (options.physicsGrowth === false) {
    delete api.soft.garden;
    delete api.soft.anemones;
  }
  let haze = null;
  return {
    name: 'physics',
    async link() {
      sync();
      await rebind();
      if (options.physicsWake !== false)
        try {
          wakeDetail([].concat(shared.heroLife?.items || []), info);
        } catch (e) {
          console.warn('physics: wake skipped', e);
        }
      if (shared.physicsBody !== bodySrc)
        console.warn(
          'physics: shared.physicsBody arrived after the fish bake; set it in an install() or preload() export',
        );
      if (options.physicsHaze !== false && sediment.fallback && sediment.events.length && shared.water) {
        haze = sedimentDraw(ctx, sediment, G);
        this.preUpdate = haze.preUpdate;
        this.drawTransparent = haze.drawTransparent;
      }
      if (options.physicsDebug) console.log('physics', JSON.stringify(info));
    },
    stats: () => info,
    dispose() {
      haze?.dispose();
    },
  };
}
