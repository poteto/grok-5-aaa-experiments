import { LIST } from './list.js';
import { layout, EX_KNOBS } from './layout.js';
import { REG } from './reg.js';
import { ext as B2_SNOW } from './spsnow/ext.js';
import * as ST from './static.js';
export * from './util.js';
export { EX_KNOBS };
export let EXTS = [],
  EX_ON = false,
  EX_ROWS = EX_KNOBS,
  EX_STORE = 0,
  EX_FIELDS = '',
  EX_WGSL = '';
let s = 0,
  inited = false;
function init() {
  if (inited) return;
  inited = true;
  const LY = layout(LIST);
  ({ EXTS, on: EX_ON, rows: EX_ROWS, store: EX_STORE, fields: EX_FIELDS, wgsl: EX_WGSL } = LY);
  s = EX_STORE;
  B2_SNOW._k = [];
  B2_SNOW._p = {};
  EXTS = [...EXTS, B2_SNOW].sort((a, b) => (a.order || 0) - (b.order || 0));
  if (REG.air) exAir(...REG.air);
}
export const exOptions = () => (init(), Object.assign({}, ...EXTS.map((e) => e.options || {})));
export const exTune = () => Object.assign({}, ...EXTS.map((e) => e.tune || {}));
export const exWood = () => EXTS.filter((e) => e.wood).map((e) => ({ name: 'ex_' + e.name, ...e.wood }));

export function exInstall(r) {
  init();
  if (!EX_ON) return;
  r.ex = new Float32Array(EX_ROWS * 4);
  const dev = r.device;
  if (s)
    r.exStore = dev.createBuffer({
      size: s * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      label: 'exStore',
    });
  const sh = EXTS.filter((e) => e.shader);
  if (ST.EX_WGSL !== EX_WGSL || ST.EX_FIELDS !== EX_FIELDS) {
    const A = '  fm: array<vec4f, 15>,   // directional form, see modules/lighting/form.js\n',
      Z = '  return exp(-frame.fogParams.x * max(integ, 0.0) * d);\n}\n';
    sh.unshift({
      name: 'core',
      shader: (c) =>
        c.includes(A) ? c.replace(A + ST.EX_FIELDS, () => A + EX_FIELDS).replace(Z + ST.EX_WGSL, () => Z + EX_WGSL) : c,
    });
  }
  if (sh.length) {
    const P = GPUDevice.prototype;
    P.__exMake ||= P.createShaderModule;
    const make = P.__exMake;
    P.createShaderModule = function (desc) {
      let code = desc.code;
      const label = desc.label || '';
      for (const e of sh) {
        try {
          const c = e.shader(code, label);
          if (typeof c === 'string') code = c;
        } catch (err) {
          console.error(`ext ${e.name} shader ${label}: ${err.stack || err}`);
        }
      }
      return make.call(this, code === desc.code ? desc : { ...desc, code });
    };
  }
  for (const e of EXTS)
    e._api = {
      params: e._p,
      renderer: r,
      data(i, v) {
        r.ex.set(v, (EX_KNOBS + e._d + i) * 4);
      },
      store(i, arr) {
        dev.queue.writeBuffer(r.exStore, (e._s + i) * 16, arr);
      },
    };
}
export async function exEarly(ctx) {
  for (const e of EXTS) await e.early?.(ctx, e._api);
}
export async function exStage(name, load, r, ctx) {
  for (const e of EXTS) if (e.replace?.[name]) return e.replace[name](r, ctx, e._api);
  return (await load()).create(r, ctx);
}
export async function exCreate(ctx) {
  if (!EX_ON) return;
  const r = ctx.renderer,
    W = ctx.world;
  W.tunables ||= {};
  W.probeFeatures ||= {};
  r.exStages = { preAo: [], postAo: [], postVol: [], prePost: [] };
  for (const e of EXTS) {
    W.tunables[e.name] = e._p;
    e._on = true;
    const m = await e.create?.(ctx, e._api);
    if (m) {
      m.name ||= e.name;
      r.addModule(m);
    }
    for (const [at, f] of Object.entries(e.stages || {})) {
      const st = await f(ctx, e._api);
      if (st) {
        st._e = e;
        r.exStages[at].push(st);
        r.stages[`${e.name}_${at}`] = st;
      }
    }
    W.probeFeatures[e.name] = (on) => {
      e._on = !!on;
      e.off?.(!!on, e._api);
    };
  }
  r.exSync = () => {
    for (const e of EXTS) for (const [n, i] of e._k) r.ex[i] = e._on || e.off ? +e._p[n] : 0;
  };
  r.addModule({
    name: 'ext',
    order: -2000,
    update(f) {
      for (const e of EXTS) e.update?.(f, e._api);
    },
  });
}
export function exRun(r, at, enc, f, io) {
  const L = r.exStages?.[at];
  if (L) for (const st of L) if (st._e._on || st._e.off) st.encode(enc, f, io);
}
export function exSnow(cache, ctx) {
  for (const e of EXTS)
    if (e.snow) {
      try {
        cache = e.snow(cache, ctx) || cache;
      } catch (err) {
        console.error(`ext ${e.name} snow: ${err.stack || err}`);
      }
    }
  return cache;
}
export function exAir(G, D) {
  for (const e of EXTS)
    if (e.air) {
      Object.assign(D, e.air.params || {});
      if (e.air.gen) {
        G['ex_' + e.name] = e.air.gen;
        D.gens = [...D.gens, 'ex_' + e.name];
      }
    }
}

REG.core = { exSnow, exAir, exWood };
