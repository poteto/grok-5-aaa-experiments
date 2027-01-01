//
import { leanOn } from './preload.js';
import { load } from './modules.js';
import { takeEarly, started } from './headstart.js';

export const fastOn = (config) => {
  const pc = leanOn(config);
  return pc && pc.fastLoad !== false ? pc : null;
};

//
const WEIGHT = { yard: 10, vessel: 10, foundry: 6, habitat: 6, 'berth-assembly': 6, loader: 2, tug: 2 };
const LODW = [1, 0.35, 0.12];
//
const SHARE = { yard: 2 };
const cost = (j) => (WEIGHT[j.name] ?? 1.5) * (LODW[j.o.lod | 0] ?? 0.5) * (j.o.params?.castHot === 'only' ? 0.1 : 1);

/* 
                                                                                                        
                                                                                                 
 */
export function nextJob(queue, w, all) {
  if (!queue.length) return -1;
  const held = (w.held ||= new Set());
  let best = -1,
    top = -1;
  for (let i = 0; i < queue.length; i++) {
    const j = queue[i],
      lim = SHARE[j.name];
    let c = cost(j);
    if (lim) {
      if (held.has(j.name)) c += 100;
      else {
        const holders = all.filter((x) => x.held?.has(j.name));
        if (holders.length >= lim || (holders.length && c < 1)) continue;
        c += 5; //
      }
    }
    if (c > top) {
      top = c;
      best = i;
    }
  }
  if (best >= 0) held.add(queue[best].name);
  return best;
}

const keyOf = (name, o) => name + '|' + JSON.stringify([o.lod ?? 0, o.seed ?? 1, o.params || {}, !!o.ao]);

/*                                                                                                          */
export function earlyKit(kit, config) {
  const fast = fastOn(config);
  if (!fast || fast.earlyModels === false || !kit?.buildAsync || typeof Worker === 'undefined') return kit;
  kit.schedule?.(nextJob);
  const ahead = new Map();
  const k = Object.create(kit),
    own = {
      source: kit,
      buildAsync(name, o = {}) {
        const key = keyOf(name, o),
          e = takeEarly(name, o);
        if (e) return e.catch(() => kit.buildAsync(name, o));
        const p = ahead.get(key);
        if (p) {
          ahead.delete(key);
          return p;
        }
        return kit.buildAsync(name, o);
      },
      startAhead(specs, extra = {}) {
        if (started()?.live) return;
        const known = new Set(kit.MODELS || []);
        for (const s of specs || []) {
          if (!s || extra[s.model] || !known.has(s.model)) continue;
          for (const lod of s.lod != null ? [s.lod] : s.lods || config.lods || [0, 1, 2]) {
            const o = { lod, seed: s.seed ?? 1, params: s.params || {}, ao: !!(s.ao ?? config.modelAO) },
              key = keyOf(s.model, o);
            if (ahead.has(key)) continue;
            const p = kit.buildAsync(s.model, o);
            p.catch(() => {});
            ahead.set(key, p);
          }
        }
      },
      dropAhead() {
        ahead.clear();
      },
    };
  for (const n in own) Object.defineProperty(k, n, { value: own[n] });
  return k;
}

//
const SOON = [
  'direction/camera.js',
  'direction/plan.js',
  'world/assembly.js',
  'models/models.js',
  'lib/relief.js',
  'perf/perf.js',
  'adopted/index.js',
  'lib/adopt.js',
  'sky/module.js',
  'lib/mat_simple.js',
  'materials/materials.js',
  'lighting/lighting.js',
  'fx/fx.js',
  'lib/mesh.js',
  'classic/fx-host.js',
];
export function fetchAhead(config) {
  if (!fastOn(config)) return;
  for (const p of SOON) load(p).catch(() => {});
}

/*                                                                         */
export const hasShotFx = (film) =>
  [...(globalThis.__forgeFxReg?.keys() || [])].some((k) => film?.shots?.some((s) => s.id === String(k).split('#')[0]));
