import './speed-host-reuse.js';

export const SH = { on: false, live: true, cfg: {}, S: null, info: {}, device: null, hooks: {}, toggles: [], has: {} };

export const RAW = typeof GPUDevice !== 'undefined' ? GPUDevice.prototype.createShaderModule : null;

export const SEEN = new WeakMap();

export const PIPES = new WeakMap();
const WATCH = new WeakSet();
if (RAW)
  try {
    const P = GPUDevice.prototype;
    P.createShaderModule = function (desc) {
      const m = RAW.call(this, desc);
      if (SH.on && m && desc && typeof desc.code === 'string') {
        const l = desc.label;
        if (l === 'post' || l === 'blur') SEEN.set(m, desc.code);
        else if (typeof l === 'string' && ((SH.watch && SH.watch.test(l)) || (SH.watch2 && SH.watch2.test(l)))) {
          SEEN.set(m, desc.code);
          WATCH.add(m);
        }
      }
      return m;
    };
    const mine = (desc) => SH.on && desc && desc.vertex && desc.vertex.module && WATCH.has(desc.vertex.module);
    const rA = P.createRenderPipelineAsync,
      rS = P.createRenderPipeline;
    P.createRenderPipelineAsync = function (desc) {
      const r = rA.call(this, desc);
      return mine(desc)
        ? r.then((p) => {
            PIPES.set(p, desc);
            return p;
          })
        : r;
    };
    P.createRenderPipeline = function (desc) {
      const p = rS.call(this, desc);
      if (mine(desc)) PIPES.set(p, desc);
      return p;
    };
  } catch (e) {}

export const flag = (k, d = 1) => {
  const v = SH.cfg[k];
  return v === undefined || v === null ? d : v;
};

export function sum(s) {
  let a = 0x811c9dc5,
    b = 0x1234567;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x5bd1e995) ^ (b >>> 15);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length;
}

export function takeDevice(make) {
  const f = SH.device;
  if (!f) return null;
  SH.device = null;
  try {
    return f(make);
  } catch (e) {
    return null;
  }
}

export function call(name, ...a) {
  const f = SH.on && SH.hooks[name];
  if (!f) return undefined;
  try {
    return f(...a);
  } catch (e) {
    console.warn(`speed host: ${name} skipped (${e && e.message})`);
    delete SH.hooks[name];
    return undefined;
  }
}
