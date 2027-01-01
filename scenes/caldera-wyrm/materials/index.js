import { buildCore } from './core.js';
import { addScatter, scatterObjects } from './scatter.js';
import LOOK from './look.js';

import { contactWgsl, CONTACT_N } from './contact.js';

export const objects = scatterObjects;

const hasField = (src, f) => new RegExp(`struct\\s+WorldLayers\\s*\\{[^}]*\\b${f}\\s*:`).test(src);

export async function init(E) {
  const { W, g, device } = E,
    ww = E.world.wgsl || '';
  const standIn = !!E.world.legacyLevels;
  const strata = !standIn && hasField(ww, 'strata');
  const v1 = !standIn && !!(W.version || strata);
  const perch = W.perch?.position || E.film?.perch?.position || [0, -1e4, 0];
  const pb = W.perchBed;
  const bed =
    pb?.depth && pb.center && pb.n && pb.size && pb.depth.length >= pb.n * pb.n
      ? { center: pb.center, size: pb.size, n: pb.n, depth: pb.depth }
      : null;
  const pw = E.physics?.wgsl || '',
    fnIn = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(pw);
  const has = { deform: fnIn('physicsDeform'), normal: fnIn('physicsDeformNormal'), cover: fnIn('physicsDeformCover') };
  const contact = has.deform || !!bed;
  let last;
  const contactP = !contact
    ? null
    : E.compute(
        'contact',
        E.wgsl(...(has.deform ? ['physics'] : [])) +
          contactWgsl({ ...has, bed: bed && { c: bed.center, size: bed.size, n: Math.min(128, bed.n) } }),
      );
  contactP?.catch(() => {});
  const core = await buildCore(device, W, E.world.heightMap, {
    shots: E.film?.shots,
    rockV1: v1,
    rockV0: standIn,
    legacySnow: E.world.legacyLevels?.main?.T,
    perch,
    bed,
    strata,
    sun: E.lightConfig?.sun,
    grounded: !!E.lightConfig?.groundedDebris,
    coreMap: E.world.coreMap,
    shared: !!E.lightConfig?.sharedSurge,
    lavaFn: /fn\s+worldLava\s*\(/.test(ww),
  });
  Object.assign(g.named, core.named);
  const state = {
    gpuMB: Math.round(core.G.bytes / 1048576),
    lavaMean: +core.fld.meanLum.toFixed(3),
    vsStandIn: +(1 / core.fld.legacyRatio).toFixed(2),
  };
  const shared = !!E.lightConfig?.sharedSurge;
  const cal = !(shared && E.lightConfig.trueEmission);
  if (cal && core.fld.ready) await core.fld.ready;
  core.setBakeMode(shared, !shared, cal);
  const area = () => {
    const a = E.physics?.deformArea;
    return a?.center && a.size ? { c: a.center, size: a.size } : null;
  };
  const wgsl = core.code({ contact });
  core.code = null;
  core.free();
  let sc = null;
  try {
    sc = await addScatter(E, { wgsl, ...LOOK.scatter });
    state.scatter = sc.stats;
  } catch (e) {
    console.warn('materials: scatter skipped', e);
  }
  if (core.fld.ready) await core.fld.ready;
  state.lavaMean = +core.fld.meanLum.toFixed(3);
  state.vsStandIn = +(1 / core.fld.legacyRatio).toFixed(2);
  const scale = cal ? core.fld.legacyRatio : 1;
  return {
    reach: {
      lava: /fn\s+lvSpill\s*\(/.test(wgsl) ? null : { c: core.fld.lc, size: core.fld.ls },
      lavaReach: 20,
      parallax: 0.06,
      contact: () => (contact ? core.area() : null),
    },
    update(f) {
      sc?.update(f);
    },
    async ready() {
      if (!E.materials.keepAlbedo && !E.ctx.options?.lightBake?.keep) core.fld.alb.destroy();
      if (!contact) return;
      core.setArea(area());
      last = NaN;
      const pipe = await contactP,
        bg = pipe.bind({ m_out: core.named.m_con });
      E.pass({
        stage: 'pre',
        name: 'contact',
        prof: { once: true },
        run(enc, f) {
          if (f.t === last) return;
          last = f.t;
          const p = enc.beginComputePass();
          g.disp(p, pipe, bg, CONTACT_N, CONTACT_N);
          p.end();
        },
      });
    },
    resetHistory() {
      last = NaN;
    },
    wgsl,
    usesDeform: true,
    releaseBake() {
      core.fld.emit.destroy();
    },
    bakeWGSL: core.bake(),
    emissionIncludesCoverage: shared,
    emissionScale: scale,
    emissionMean: core.fld.meanLum,
    emissionMap: { tex: core.fld.emit, center: core.fld.lc, size: core.fld.ls },
    albedoMap: { tex: core.fld.tint, layer: 0, lod: 0, center: [0, 0], size: core.fld.ext },
    stats: () => state,
    dispose() {
      sc?.dispose();
      core.dispose();
    },
  };
}
