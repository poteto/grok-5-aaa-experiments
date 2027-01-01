import { beginWorld, worldSoon, worldJob, setWorldState, worldStateJob } from './pool.js';
import { config as lightConfig } from '../../light/index.js';
import { FILES } from '../../materials/lib.js';
import LOOK from '../../materials/look.js';
import { FLOW } from '../../materials/lavaflow.js';
import { LOOK as LIGHT_LOOK } from '../../light/look.js';
import { atmoConfig } from '../../light/atmo.js';

const stateJobs = new Map();

export function start(options) {
  beginWorld();
  stateJobs.clear();
  const seed = (options?.seed ?? 1) >>> 0 || 1;
  for (const n of FILES) {
    const url = new URL(`../../materials/assets/${n}.bin`, import.meta.url).href;
    worldSoon('surface:' + n, 'surface', [url], {
      prio: 2,
      defer: true,
      local: async () => {
        const [{ unpack }, { loadAsset }] = await Promise.all([
          import('../../materials/codec.js'),
          import('../../engine/util.js'),
        ]);
        return unpack(await loadAsset(url));
      },
    });
  }
  {
    const url = new URL('../../materials/assets/lava-rafts.bin', import.meta.url).href;
    const rc = LOOK.motion?.rafts ?? FLOW.rafts;
    worldSoon('surface:lava-rafts', 'lavaRafts', [url, rc], {
      prio: 2,
      defer: true,
      local: async () => {
        const [{ unpack }, { loadAsset }] = await Promise.all([
          import('../../materials/codec.js'),
          import('../../engine/util.js'),
        ]);
        return unpack(await loadAsset(url));
      },
    });
  }
  worldSoon('wood', 'wood', [], {
    prio: 1.5,
    defer: true,
    local: async () => {
      const T = await import('../../treedetail/tex.js');
      return [...T.woodTextures(), T.needleTexture()];
    },
  });
  worldSoon('forest', 'forest', [[...lightConfig.sun], 3000], {
    prio: 1.5,
    defer: true,
    local: async () => {
      const [{ buildModels }, VD] = await Promise.all([
        import('../../vegetation/model.js'),
        import('../../vegetation/detail.js'),
      ]);
      const r = buildModels(lightConfig.sun, (S) => (S.kind === 'fir' || S.kind === 'pine' ? 2 : 1), 3000);
      const ext = r.models.slice();
      const cr = VD.crowns(ext, r.data, r.total);
      return { models: r.models, data: r.data, total: r.total, cr, extraModels: ext.slice(r.models.length) };
    },
  });
  worldSoon('scatterArch:' + seed, 'scatterArch', [seed], {
    prio: 3,
    defer: true,
    local: async () => (await import('../../materials/scatter.js')).makeArchetypes(seed),
  });
}

export function startAfterWorldGenerate(W) {
  try {
    const L = W.layers;
    let top = 0;
    for (let i = 0; i < L.flowX.length; i += 7)
      if (L.lava[i] > 0.5) top = Math.max(top, Math.hypot(L.flowX[i], L.flowZ[i]));
    const unitless = !W.version && top < 1.05;
    const lavaIn = {
      L: { lavaDist: L.lavaDist, open: L.open, flowS: L.flowS, shear: L.shear, flowX: L.flowX, flowZ: L.flowZ },
      core: W.core
        ? {
            center: W.core.center,
            size: W.core.size,
            n: W.core.n,
            layers: {
              lavaDist: W.core.layers.lavaDist,
              open: W.core.layers.open,
              flowS: W.core.layers.flowS,
              shear: W.core.layers.shear,
              flowX: W.core.layers.flowX,
              flowZ: W.core.layers.flowZ,
            },
          }
        : null,
      n: W.n,
      ext: W.extent,
      version: W.version,
      unitless,
    };
    const p = worldJob('flowAndBraidPre', [lavaIn, LOOK.braid], { prio: 1, local: () => null });
    p.catch(() => {});
    stateJobs.set('flowAndBraidPre', p);
  } catch {}
}

function packWorldState(W, fine, N0, rawTop) {
  const D = W._;
  const gInfo = (G) => ({ data: G.data, n: G.n, cx: G.cx, cz: G.cz, size: G.size });
  const keepLayers = [
    'age',
    'oldFlow',
    'scoria',
    'debris',
    'ash',
    'drain',
    'shelter',
    'snow',
    'sediment',
    'lichen',
    'cavity',
    'lavaDist',
    'hardness',
    'erosion',
  ];
  const layers = {};
  for (const k of keepLayers) if (W.layers[k]) layers[k] = W.layers[k];
  return {
    meta: {
      version: W.version,
      vent: W.vent,
      pond: W.pond,
      perch: W.perch,
      wind: W.wind,
      cones: W.cones,
      flow: W.flow,
      flowBranches: W.flowBranches,
      fumaroles: W.fumaroles,
    },
    n: W.n,
    extent: W.extent,
    coreCenter: W.core.center,
    coreSize: W.core.size,
    coreN: W.core.n,
    coreLayers: { lavaDist: W.core.layers.lavaDist },
    layers,
    groundAux: W.groundAux ? [null, null, null, W.groundAux[3]] : null,
    gM: gInfo(D.gM),
    gC: gInfo(D.gC),
    gN: { n: D.gN.n, cx: D.gN.cx, cz: D.gN.cz, size: D.gN.size },
    gF: gInfo(D.gF),
    gB: gInfo(D.gB),
    gD: gInfo(D.gD),
    fine,
    N0,
    rawTop: D.top ? rawTop : null,
  };
}

function sampleGasCams(film) {
  const cams = [];
  const take = (t) => {
    const cm = film.camera(t),
      p = film.path(t).center || film.path(t).position;
    cams.push([cm.position, p]);
  };
  if (film?.camera && film.shots?.length > 1) {
    for (const sh of film.shots.slice(1)) {
      const len = sh.end - sh.start - 0.1,
        m = Math.max(1, Math.ceil(len));
      for (let i = 0; i <= m; i++) take(sh.start + 0.05 + (len * i) / m);
    }
  } else if (film?.camera) for (let t = 4.2; t < 30; t += 1) take(t);
  return cams;
}

export function startAfterWorldInit(W, E, fine, N0, rawTop) {
  try {
    setWorldState(packWorldState(W, fine, N0, rawTop));
    const AG = atmoConfig(W, { ...LIGHT_LOOK.gasfield });
    const gasCams = sampleGasCams(E.film);
    const gasP = worldStateJob('solveGas', [AG, gasCams], { prio: 1, local: () => null });
    gasP.catch(() => {});
    stateJobs.set('solveGas', gasP);
    const habP = worldStateJob('vegHabitat', [{ cell: 16 }], { prio: 2, local: () => false });
    habP.catch(() => {});
    stateJobs.set('vegHabitat', habP);
  } catch {}
}

export async function takeStateJob(key) {
  const p = stateJobs.get(key);
  if (!p) return null;
  stateJobs.delete(key);
  try {
    return await p;
  } catch {
    return null;
  }
}

export function queueStateJob(key, fn, args, prio = 1) {
  const p = worldStateJob(fn, args, { prio, local: () => null });
  p.catch(() => {});
  stateJobs.set(key, p);
  return p;
}
