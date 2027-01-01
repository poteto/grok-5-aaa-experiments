import './wgsl-prune.js';
import './speed-load-ahead.js';

const D = globalThis.GPUDevice?.prototype;
const U = (globalThis.__speedLoadUnder ||= { raw: {}, layer: {}, show: null });
if (D && !U.layer.createRenderPipelineAsync)
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const raw = D[k];
    if (typeof raw !== 'function') continue;
    U.raw[k] = function (d, ...a) {
      const p = raw.call(this, d, ...a);
      return p?.then
        ? p.catch((e) => {
            if (e && /internal|xpc|compiler|operation/i.test(String(e.message || e))) return raw.call(this, d, ...a);
            throw e;
          })
        : p;
    };
    U.layer[k] = D[k] = function (d, ...a) {
      const s = U.show;
      if (s && s.k === k && !s.hit) {
        s.hit = true;
        return Promise.resolve(s.p);
      }
      return U.raw[k].call(this, d, ...a);
    };
  }
{
  const A = globalThis.__speedLoadAhead;
  if (A && U.raw.createRenderPipelineAsync && U.raw.createComputePipelineAsync && !A.base) {
    A.base = { R: U.raw.createRenderPipelineAsync, C: U.raw.createComputePipelineAsync };
    U.raw.createRenderPipelineAsync = A.wrap('R', A.base.R);
    U.raw.createComputePipelineAsync = A.wrap('C', A.base.C);
  }
}
