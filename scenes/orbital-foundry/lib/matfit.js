import { memo as __memo } from './memo.js';
import { oneCallBuild } from './matonce.js';
import { skipBaseIn } from './fxfold_mat.js';

import { readResolve, prune } from './matprune.js';
const plans = new WeakMap();
const now = () => performance.now();
const warn = (what, e) => console.warn(`fitted materials ${what}: ` + String(e?.message || e).slice(0, 300));
/*                                                                  */
export function planFit(device, config, materials) {
  if (!device) return;
  plans.delete(device);
  const pc = { ...config?.perfConfig, ...globalThis.__cfg?.perfConfig },
    mode = pc.fitMaterials;
  if (mode === false || mode === 'off' || globalThis.__lightBake || globalThis.__recordPipes) return;
  const plan = {
    test: mode === 'test',
    jobs: [],
    key: null,
    used: new Set(),
    cfg: null,
    scene: null,
    committed: false,
    stale: false,
    undo: [],
  };
  plan.config = config;
  plans.set(device, plan);
  Promise.resolve(materials)
    .then((m) => {
      const v = m?.sfMesh;
      if (v && (typeof v.attach === 'function' || v.variants > 1)) {
        plan.aside = true;
        go(plan);
      }
    })
    .catch(() => {});
}
/*                                                                                                                 */
export function fitUse(device, key, hold) {
  const plan = plans.get(device);
  if (!plan) return;
  plan.key = null;
  if (typeof key !== 'string' || !key.startsWith('mesh')) return;
  plan.key = key;
  if (!hold) {
    plan.used.add(key);
    go(plan);
  }
}
/*                                                                                         */
export function fitNow(device) {
  const plan = plans.get(device);
  if (plan) {
    plan.aside = true;
    go(plan);
  }
}
function go(plan) {
  if (plan.aside) {
    for (const j of plan.jobs.splice(0)) j.start(null);
    return;
  }
  if (!plan.committed) return;
  plan.jobs = plan.jobs.filter((j) => {
    if (!plan.used.has(j.key)) return true;
    j.start(plan.stale ? null : plan.scene);
    return false;
  });
}
/*                                                   */
export function fitData(device, label, data) {
  if (label !== 'cfg' && label !== 'tables') return;
  const plan = plans.get(device);
  if (!plan || plan.aside) return;
  if (label === 'cfg') {
    plan.cfg = Uint32Array.from(data);
    return;
  }
  const cfg = plan.cfg;
  plan.cfg = null;
  const parts = cfg && cfg.length >= 8 && cfg[1] % 4 === 0 ? cfg[1] / 4 : 0;
  const ok =
    data instanceof Uint32Array &&
    parts > 0 &&
    cfg[2] >= cfg[1] &&
    cfg[4] >= cfg[3] &&
    (cfg[4] + parts * 3) * 4 <= data.length;
  const scene = ok ? { tab: data.slice(), cfg, parts, rigid: cfg[5] === 0 } : null;
  if (!plan.committed) {
    plan.committed = true;
    plan.scene = scene;
    go(plan);
    return;
  }
  const a = plan.scene;
  if (
    plan.stale ||
    (a &&
      scene &&
      a.tab.length === scene.tab.length &&
      a.cfg.every((v, i) => v === scene.cfg[i]) &&
      a.tab.every((v, i) => v === scene.tab[i]))
  )
    return;
  plan.stale = true;
  for (const f of plan.undo.splice(0)) f();
}
/* 
                                                                                                             
                                                  
 */
export function fitMaterials(device, s, layouts, layout, make) {
  /*lever*/ make = __lvBuild(make); /*/lever*/
  make = oneCallBuild(make, plans.get(device)?.config);
  const plan = plans.get(device);
  if (!plan || plan.aside || !plan.key) return make(s.source);
  const key = plan.key;
  plan.key = null;
  let pl = null;
  const desc = (code) => {
    pl ||= device.createPipelineLayout({ bindGroupLayouts: [...layouts, layout] });
    device.pushErrorScope('validation');
    let module;
    try {
      module = device.createShaderModule({ code, label: 'mesh materials' });
    } finally {
      device.popErrorScope().catch(() => {});
    }
    return {
      label: 'mr_resolve',
      layout: pl,
      vertex: { module, entryPoint: 'fpx_vs' },
      fragment: { module, entryPoint: 'fpx_fs', targets: s.outs.map((o) => ({ format: o.format })) },
    };
  };
  const build1 = (code) => {
    try {
      return /*lever*/ __lvRun(
        /*/lever*/ device /*lever*/,
        desc,
        code,
        () =>
          device /*/lever*/
            .createRenderPipelineAsync(desc(code)) /*lever*/,
      ) /*/lever*/
        .catch((e) => {
          warn('skipped', e);
          return null;
        });
    } catch (e) {
      warn('skipped', e);
      return Promise.resolve(null);
    }
  };
  const build = oneCallBuild(build1, plan.config);
  const early = plan.test ? make(s.source) : null;
  return new Promise((start) => {
    plan.jobs.push({ key, start });
    go(plan);
  })
    .then(async (scene) => {
      const general = () => early || make(s.source);
      if (!scene) return general();
      let r = null,
        R = null;
      const t0 = now();
      try {
        r = __memo('fit', [s.source, scene.tab, scene.cfg, scene.parts, scene.rigid], () => {
          R = readResolve(s.source);
          const q = R && prune(R, scene);
          return q ? { code: q.code, settled: q.settled, walks: q.walks } : null;
        });
      } catch (e) {
        warn('off', e);
        r = null;
      }
      const stat = { parts: scene.parts, settled: r?.settled || 0, walks: r?.walks || 0, ms: Math.round(now() - t0) };
      const t1 = now();
      const lean = r?.settled ? skipBaseIn(r.code, plan.config) : null;
      const pipe = r?.settled ? (lean !== r.code && (await build(lean))) || (await build(r.code)) : null;
      stat.buildMs = Math.round(now() - t1);
      if (!pipe && !early) return general();
      let base = null;
      if (early) {
        const k = await early;
        if (!k) return k;
        base = k.pipe;
      }
      if (plan.stale) return general();
      let cur = pipe || base;
      plan.undo.push(() => {
        try {
          cur = base || device.createRenderPipeline(desc(s.source));
        } catch (e) {
          warn('stale', e);
        }
      });
      plan.stat = stat;
      if (early)
        globalThis.__fit = {
          stat,
          r,
          R,
          scene,
          src: s.source,
          build,
          prune,
          readResolve,
          base,
          fit: cur,
          use: (p) => {
            cur = p;
          },
        };
      return {
        layout,
        fitted: stat,
        get pipe() {
          return cur;
        },
      };
    })
    .catch((e) => {
      warn('off', e);
      return early || make(s.source);
    });
}
/*                                                           */
export const fitStats = (device) => plans.get(device)?.stat || null;
/*lever*/ import { lvBuild as __lvBuild, lvRun as __lvRun } from './lever_hook.js';
/*/lever*/
