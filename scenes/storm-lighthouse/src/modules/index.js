import { ReachWet as __ReachWet } from './reachwet/index.js';
import { LensJoin } from './lensfx/index.js';
import { AsmShots as ASM_Pier } from './pierliquid/asm-guest.js';
import { AsmShots as ASM_Crag } from './reachliquid/asm-guest.js';
import { ReachBurst } from './reachliquid/burst/index.js';
import { ReachSurface } from './reachliquid/surface/index.js';
import { ReachSeam, ReachSeamMute } from './reachliquid/seam/index.js';
import { LiquidBurst } from './liquid/burst/index.js';
import { LiquidSurface } from './liquid/surface/index.js';
import { LiquidSeam, LiquidSeamMute } from './liquid/seam/index.js';
import { LiquidMist, LiquidMistBack } from './liquid/mist/index.js';

import * as Sky from './optsky/sky.js';
const SkyModule = Sky.SkyModule;
import * as Sea from './parcel/sea.js';
import { StationModule } from '../station/station.js';
import { CragModule } from './crag/render.js';
import { CragSpray } from './crag/spray.js';
import * as Sg from '../station/surge/surge.js';
const SurgeModule = Sg.SurgeModule;
import * as V from './volume/volume.js';
const VolumeModule = V.VolumeModule;
import * as Sp from './spray/spray.js';
const SprayModule = Sp.SprayModule;
import * as Ra from './rain/rain.js';
const RainModule = Ra.RainModule;
import * as Su from './surf/surf.js';
const SurfModule = Su.SurfModule;
import * as We from '../station/weather/weather.js';
const WeatherModule = We.WeatherModule;
import { TEAMS, OWNERS, ownerOfModule, mayControl } from '../core/teams.js';
import { WORLD, impactRecord } from '../core/world.js';
import { DEV } from '../lookdev.js';
import { openSim } from '../core/sim.js';
import { createPhysicsCore } from '../core/physics.js';
import { logSeaGrid } from '../legacy/sealog.js';
import { makeKit } from '../legacy/kit.js';

class SeaBridge {
  static id = 'core.sea';
  order = 1000;
  async init(ctx) {
    await ctx.services.surf?.attach?.();
    const ocean = ctx.engine.modules.find((m) => m.constructor.id === 'ocean');
    if (ocean?.prepare) {
      let log = null;
      const bridge = (ctx.services.sea ||= {});
      bridge.module ||= ocean;
      bridge.heightAt ||= (x, z, t) => (bridge.grid ? bridge.grid.at(x, z, t) : 0);
      bridge.log ||= () => (log ||= logSeaGrid(ctx, makeKit(ctx), ocean).then((g) => (bridge.grid = g)));
      if (Object.values(TEAMS).some((T) => T.needsSea)) await bridge.log();
    }
    ctx.services.sea ||= { heightAt: () => 0, log: async () => null };
    const pub = ctx.services.impacts;
    ctx.services.impacts = (pub || WORLD.impacts).map(impactRecord);
    if (pub) ctx.engine.impactsPublished = true;
    else ctx.engine.defaultImpacts = ctx.services.impacts;
    const fx = (ctx.services.effects ||= {});
    if (TEAMS.effects.landings && !fx.landings) fx.landings = await TEAMS.effects.landings(ctx);
    ctx.engine.fxLandings = fx.landings ||= [];
    for (const r of WORLD.regions) {
      const impl = (TEAMS.surge || TEAMS.animation).regions?.[r.id];
      if (impl) await openSim(ctx, { ...r, ...impl, mode: r.mode || impl.mode || 'cached' });
    }
  }
}

class PhysicsHost {
  static id = 'physics';
  order = 11;
  async init(ctx) {
    const pre = ctx.services.physics;
    const mine = TEAMS.physics.core ? await TEAMS.physics.core(ctx) : createPhysicsCore(ctx);
    this.core = ctx.services.physics =
      pre && pre !== mine
        ? Object.assign(pre, Object.fromEntries(Object.entries(mine).filter(([k]) => !(k in pre))))
        : mine;
  }
  prepare(enc, fr) {
    this.core.update?.(fr, enc);
  }
  dispose() {
    this.core.dispose?.();
  }
}

class SurfAttach {
  static id = 'core.surf';
  order = 1001;
  async init(ctx) {
    await ctx.services.surf?.attach?.();
  }
}

class SurfSpray {
  static id = 'surfspray';
  order = 21.99;
  isParticles = true;
  init(ctx) {
    const s = (this.s = ctx.services.surf);
    if (s && !this.inside) this.drawVolume = (enc, fr, e) => s.drawSpray?.(enc, e);
    if (s && this.inside) {
      const orig = s.drawSpray.bind(s);
      s.drawSpray = (enc, e) => {
        if (!e.hidden.has('surfspray')) orig(enc, e);
      };
    }
  }
}

export async function createModules(engine, opts) {
  let list = [
    SkyModule,
    StationModule,
    CragModule,
    CragSpray,
    SurfModule,
    Sea.ParcelSea,
    VolumeModule,
    Sea.ParcelDrift,
    SprayModule,
    RainModule,
    WeatherModule,
    SurgeModule,
    LiquidMistBack,
    LiquidMist,
    LiquidSeam,
    LiquidSeamMute,
    LiquidSurface,
    LiquidBurst,
    ReachSeam,
    ReachSeamMute,
    ReachSurface,
    ReachBurst,
    ASM_Crag,
    ASM_Pier,
    LensJoin,
  ].filter(Boolean);
  list.push(__ReachWet);
  list.push(...__pierModules);
  const off = new Set([
    ...String(opts.skip || '')
      .split(',')
      .filter(Boolean),
    ...(engine.profile.disable || []),
  ]);
  const added = [],
    added_by = new Map();
  for (const [team, T] of Object.entries(TEAMS)) {
    for (const id of T.disable || [])
      if (
        mayControl(team, id) &&
        (ownerOfModule(id) === team ||
          !(OWNERS.guestTune || []).includes(id) ||
          (team === 'surge' && (id === 'surge' || id === 'drift')))
      )
        off.add(id);
    for (const M of T.modules || []) {
      if (!M.id) throw new Error(`${team}: module without static id`);
      if (ownerOfModule(M.id) !== team && !OWNERS.tracks[team]?.includes(ownerOfModule(M.id)))
        throw new Error(`${team}: module id '${M.id}' must start with '${team}.'`);
      const at = list.findIndex((L) => L.id === M.id);
      off.delete(M.id);
      added_by.set(M, team);
      if (at >= 0) {
        list[at] = M;
      } else added.push(M);
    }
  }
  list = list.filter((M) => !off.has(M.id));
  const par = added.filter((M) => Array.isArray(M.needs)),
    ser = added.filter((M) => !Array.isArray(M.needs));
  const hosts = [SeaBridge, ...(off.has('physics') ? [] : [PhysicsHost])];
  const late = new Set(['core.sea', 'physics']);
  const early = [...list.filter((M) => Array.isArray(M.needs)), ...par];
  for (let grew = true; grew;) {
    grew = false;
    for (const M of early)
      if (!late.has(M.id) && M.needs.some((n) => late.has(n))) {
        late.add(M.id);
        grew = true;
      }
  }
  const inh = list.filter((M) => !Array.isArray(M.needs));
  const attacher = list.includes(SurfModule) && !list.includes(SprayModule) ? [SurfAttach] : [];
  const pending = [
    ...early.filter((M) => !late.has(M.id)),
    ...attacher,
    ...inh,
    ...hosts,
    ...early.filter((M) => late.has(M.id)),
    ...ser,
  ];
  const out = [];
  while (pending.length) {
    const i = pending.findIndex((M) => !(M.needs || []).some((n) => pending.some((o) => o !== M && o.id === n)));
    if (i < 0) throw new Error('cyclic module needs');
    out.push(...pending.splice(i, 1));
  }
  const inside = out.includes(SprayModule);
  if (out.includes(SurfModule) && !off.has('surfspray')) out.push(SurfSpray);
  engine.disabledAtLoad = off;
  return out.map((M) => {
    const m = new M();
    m.team = added_by.get(M) || ownerOfModule(M.id);
    if (M === SurfSpray) m.inside = inside;
    const over = M === SkyModule || M.earlyTune ? DEV.mods?.[M.id] : null;
    if (over && !Object.getOwnPropertyDescriptor(M.prototype, 'look')) {
      if (m.look) Object.assign(m.look, over);
      else {
        let v;
        Object.defineProperty(m, 'look', {
          configurable: true,
          enumerable: true,
          get: () => v,
          set: (o) => {
            v = o && typeof o === 'object' ? Object.assign(o, over) : o;
          },
        });
      }
    }
    return m;
  });
}
import { PIER_MODULES as __pierModules } from './pierliquid/modules.js';
