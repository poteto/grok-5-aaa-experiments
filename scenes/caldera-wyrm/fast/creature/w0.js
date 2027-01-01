import { loadAsset } from '../../engine/util.js';
import { BI } from '../../creature/rig.js';
import { buildSpars } from '../../creature/mesh.js';
import * as skin from '../../creature/skin.js';
import { buildHandSpars } from '../../creature/hide-hand.js';
import { measureTail } from '../../creature/secondary.js';
import { widenFlesh } from '../../creature/body-follow.js';
import { hornPrep, HORN_DETAIL } from '../../creature/horn-detail.js';
import { BODY_LOD } from '../../creature/body-lod.js';
import { OPT } from '../../lod/dragon/opt.js';
import { mergeMeshes, collectTransfer } from './merge.js';
import { buildBodyLodCpu } from './simplify.js';
import { packDragonLodCpu } from './pack-dragon.js';
import { buildLayerMips } from './mip.js';
import { prepPack } from '../../geo/body/prep.js';
import { computeFlankProbes } from './membrane-static.js';
import { prepHide } from '../../fine/hide-prep.js';

const ASSET_BASE = new URL('../../creature/assets/', import.meta.url);
const DRAGON_CFG = { proj: 0.85, carrier: 2, casterMin: 2 };

self.onmessage = async (e) => {
  const t0 = performance.now();
  const opts = e.data || {};
  try {
    const fetched = Object.fromEntries(skin.SKIN_FILES.map((n) => [n, loadAsset(new URL(n, ASSET_BASE))]));
    const sparsArm = buildSpars(['arm']);
    const body = await skin.buildBody((n) => fetched[n]);
    const tailR = measureTail(body);
    const flanks = computeFlankProbes(body);
    let own = 0;
    for (let i = 0; i < body.nhide; i++) {
      const b = body.bones[i * 4];
      if ((b === BI.clawL || b === BI.clawR) && body.weights[i * 4] > 0.8) own++;
    }
    const spars = own > 800 ? sparsArm : buildHandSpars(body);
    const tSkin = performance.now();
    const KS0 = skin.buildSkin(body, spars, { skipProceduralTex: true });
    const KS = hornPrep(widenFlesh(KS0), { skipTex: true });
    const skinMs = Math.round(performance.now() - tSkin);
    const tMerge = performance.now();
    const M = mergeMeshes(KS.meshes);
    const mergeMs = Math.round(performance.now() - tMerge);
    let lodCpu = null,
      dragonPack = null;
    if (!opts.noBodyLod && KS.meshes[0]?.attr0 && KS.meshes[0].index.length / 3 >= BODY_LOD.minTris) {
      lodCpu = buildBodyLodCpu(KS.meshes[0], M.idx, {
        maxLods: BODY_LOD.levels,
        ratio: BODY_LOD.ratio,
        lockBorder: true,
      });
      const ci = Math.min(DRAGON_CFG.carrier, lodCpu.levels.length);
      if (ci > 0 && lodCpu.levels[ci - 1]?.idx && KS.bake?.A && KS.meshes[1]) {
        dragonPack = packDragonLodCpu(KS, M, lodCpu.levels[ci - 1].idx, DRAGON_CFG, OPT);
        try {
          if (dragonPack && !dragonPack.empty) dragonPack.geoBody = prepPack(KS, M, dragonPack);
        } catch {
          dragonPack.geoBody = null;
        }
      }
    }
    const detMips01 = buildLayerMips(KS.tex, 512, 512);
    try {
      KS.finePrep = prepHide(KS);
    } catch {
      KS.finePrep = null;
    }
    const bodyOut = {
      count: body.count,
      nhide: body.nhide,
      eyeR: body.eyeR,
      pos: body.pos,
      bones: body.bones,
      weights: body.weights,
      index: body.index,
      kind: body.kind,
    };
    delete spars.claws;
    const out = {
      body: bodyOut,
      spars,
      tailR,
      flanks,
      KS,
      M,
      lodCpu,
      dragonPack,
      detMips01,
      hornState: { layer0: 3, ready: !!HORN_DETAIL.on },
      timing: {
        totalMs: Math.round(performance.now() - t0),
        skinMs,
        mergeMs,
        lodMs: lodCpu?.ms || 0,
        denseMs: Math.round(dragonPack?.ms || 0),
      },
    };
    const transfer = collectTransfer(out);
    self.postMessage(out, transfer);
  } catch (err) {
    self.postMessage({ err: String(err?.stack || err?.message || err) });
  }
};
