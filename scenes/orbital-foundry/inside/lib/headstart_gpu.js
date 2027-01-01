import * as __gpu from '../join-fast/gpu/gpu.js';

import { load } from './modules.js';
import { quiet, sharePipelines, enablePixelPasses, leanOn } from './preload.js';
import { primePipelines } from './prime.js';
import { pipesAhead } from './pipeahead.js';
import { createShared, gbufWgsl, GFORMATS, MAX_LIGHTS } from './gbuf.js';
import { compile, explainPipelineErrors } from './grains.js';
const off = (v) => v === false || v === 'off';
export async function startGpuEarly({ deviceP, config, plan, seed, root, skyConfigOf }) {
  const pc = leanOn(config);
  if (
    !deviceP ||
    !pc ||
    pc.fastLoad === false ||
    pc.earlyGpu === false ||
    pc.overlap === false ||
    config.sky !== 'next' ||
    config.lighting !== 'next' ||
    config.materials !== 'next' ||
    off(config.adopt)
  )
    return null;
  const n = typeof config.cut === 'string' ? config.cut.split(/[+;| ]+/).filter(Boolean).length : 0;
  if (n < 2) return null;
  const mods = Promise.all([load('sky/module.js'), load('lighting/lighting.js'), load('materials/materials.js')]);
  mods.catch(() => {});
  let device;
  try {
    device = await deviceP;
  } catch {
    return null;
  }
  explainPipelineErrors(device);
  const unprime = pc.prime !== false ? primePipelines(device) : () => {};
  const unshare = sharePipelines({ device, config }),
    shared = createShared(device);
  enablePixelPasses(device, config);
  __gpu.early(device);
  if (pc.pipesAhead !== false) {
    const p = pipesAhead(device, config);
    if (globalThis.__recordPipes) await p;
  }
  const cfg = skyConfigOf(plan, config),
    key = JSON.stringify(cfg);
  const E = { device, unprime, unshare, shared, sky: null, late: false };
  E.take = (c, ctx) => {
    E.late = true;
    return E.sky?.(c, ctx) || null;
  };
  quiet(async () => {
    const S = await load('sky/module.js');
    if (!E.late && S.createRaw && pc.earlySky !== false) {
      const raw = quiet(() => S.createRaw(device, { seed, baseUrl: new URL('sky/', root), config: { ...cfg } }));
      E.sky = (c, ctx) => {
        if (JSON.stringify(c) !== key) {
          raw.then(
            (s) => s.dispose?.(),
            () => {},
          );
          E.sky = null;
          return null;
        }
        E.sky = null;
        return raw.then((s) => S.dressSky(s, c, ctx));
      };
    }
    const [, L, M] = await mods;
    if (L.precompileEarly && M.BRDF && pc.earlyLight !== false) {
      await new Promise((r) => setTimeout(r, 30));
      L.precompileEarly({
        device,
        seed,
        config,
        limits: device.limits,
        shader: (c, l) => compile(device, c, l),
        wgsl: (g = 0, opt = {}) => gbufWgsl(g, opt),
        layout: (omit) => shared.layout(omit),
        formats: GFORMATS,
        frameBuffer: shared.frameBuf,
        lightBuffer: shared.lightBuf,
        maxLights: MAX_LIGHTS,
        materials: Promise.resolve({ brdf: M.BRDF }),
        film: { shots: new Array(n).fill({}) },
      });
    }
  });
  return E;
}
