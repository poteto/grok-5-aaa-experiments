import { begin as invReset } from '../invlod/rec.js';
import { asmShore, asmFollow } from '../asm/shore.js';

import { publishWorld, INCLUDE } from '../stonefx/stshore.js';
import { rasterHeights } from './geo.js';
import { collisionFrom } from '../core/collision.js';
const grid = (w, base) => rasterHeights(w, base, Math.min(1024, Math.round(LAYOUT.ext * 4)), LAYOUT.ext);
import { LAYOUT } from './layout.js';
import * as Land from './land/gen.js';
import * as Tower from './tower/gen.js';
import { buildSurface } from './surface/surface.js';
import { TEAMS } from '../core/teams.js';
import { guideRock } from './layout.js';
import { attachCrag, startCrag } from '../modules/crag/world.js';

export async function generate(opts = {}) {
  invReset(opts);
  if (TEAMS.geometry.generate) {
    const g = await TEAMS.geometry.generate(opts);
    g.rockHeight ||= guideRock;
    g.ground ||= grid(g.land || g.world, g.rockHeight);
    g.top ||= grid(g.world, (x, z) => g.ground.at(x, z));
    return g;
  }
  const rockHeight = Land.rockHeight || guideRock;
  const world = await Land.buildLand(opts);
  const landH = grid(world, rockHeight);
  if (!opts.noTower && Tower.buildTower)
    world.merge(await Tower.buildTower({ ground: (x, z) => landH.at(x, z), opts }));
  const top = grid(world, (x, z) => landH.at(x, z));
  return { world, ground: landH, top, rockHeight };
}

export class StationModule {
  static id = 'stack';
  static includes = { stacksample: INCLUDE };
  static needs = [];
  order = 5;
  async init(ctx) {
    const t0 = performance.now();
    startCrag(ctx.options);
    const { world, ground, top, rockHeight, land, ...extra } = await generate(ctx.options);
    for (const T of Object.values(TEAMS)) await T.editWorld?.(world, { ground, top, options: ctx.options });
    const crag = await attachCrag(ctx, world);
    publishWorld(
      ctx,
      asmShore((x, z) => ground.at(x, z)),
      LAYOUT.keepSeabed ? -1000 : -20,
      crag?.surf,
    );
    ctx.services.stack.lampBaseY = LAYOUT.tower.base;
    ctx.services.stack.waterline = [];
    ctx.services.world = { height: (x, z) => top.at(x, z), extent: 1536 };
    const lamp = world.info.lamp || LAYOUT.lamp;
    ctx.services.lighthouse = {
      lampPosition: lamp,
      baseY: LAYOUT.tower.base,
      galleryY: lamp[1] - 3.5,
      lanternRadius: LAYOUT.tower.lanternR,
    };
    const f = LAYOUT.shadowFocus || { center: [10, 22, 15], radius: 100 };
    ctx.engine.shadowFocus = { center: [...f.center], radius: f.radius };
    const st = (ctx.services.station = {
      ...extra,
      layout: LAYOUT,
      world,
      ground,
      top,
      rockHeight,
      tris: world.tris,
      genMs: performance.now() - t0,
    });
    if (TEAMS.geometry.services) Object.assign(st, await TEAMS.geometry.services(st, ctx.options));
    st.collision = collisionFrom(st, st.collision);
    this.s = await (TEAMS.lighting.buildSurface || buildSurface)(ctx, world, top);
    this.E = ctx.engine;
    ctx.services.station.buildMs = performance.now() - t0;
    asmFollow(ctx, st);
  }
  prepare(e, f) {
    this.s.prepare?.(e, f);
  }
  drawOpaque(p, f) {
    this.s.drawOpaque?.(p, f);
  }
  drawShadow(p, f, i) {
    this.s.drawShadow?.(p, f, i);
  }
  resize(w, h) {
    this.s.resize?.(w, h);
  }
}
