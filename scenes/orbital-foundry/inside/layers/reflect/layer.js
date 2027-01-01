import { reflectOn, reflectFor, KITS } from './config.js';
import { reflectAttach, modeOf, passes } from './shade.js';
import { reflectSurface } from './surface.js';
import { reflectPrepare } from './parts.js';

const LATE = new WeakMap();
const edit = (f, d) =>
  f && d && typeof d.code === 'string' && d.code.includes('x.layoutScale') && d.code.includes('let o = ')
    ? f(d.code)
    : d?.code;
function arm(dev) {
  const make = dev.createShaderModule;
  if (make.reflectLate) return;
  const w = function (d) {
    const code = edit(LATE.get(dev), d);
    return make.call(this, code !== d?.code ? { ...d, code } : d);
  };
  w.reflectLate = true;
  w.reflectThrough = passes(make, Object.prototype.hasOwnProperty.call(dev, 'createShaderModule'));
  dev.createShaderModule = w;
}
function late(dev, fn) {
  if (!dev?.createShaderModule) return false;
  LATE.set(dev, fn);
  arm(dev);
  const P = globalThis.GPUDevice?.prototype;
  if (P && !P.createShaderModule.reflectLate) {
    const make = P.createShaderModule;
    const w = function (d) {
      const code = edit(LATE.get(this), d);
      return make.call(this, code !== d?.code ? { ...d, code } : d);
    };
    w.reflectLate = true;
    w.reflectThrough = passes(make, false);
    P.createShaderModule = w;
  }
  return true;
}
function materials(m, ctx) {
  if (!m?.wgsl || m.reflectWrapped) return m;
  const w = m.wgsl,
    sf = m.sfMesh,
    dev = ctx.device;
  m.reflectWrapped = true;
  m.prepareModel = reflectPrepare(m.prepareModel || null);
  const variants = !!sf?.call && sf.call !== 'of_material';
  if (variants && late(dev, (c) => reflectSurface(c, ctx, true))) return m;
  m.wgsl = (o) => reflectSurface(w(o), ctx);
  late(dev, (c) => reflectSurface(c, ctx, true));
  return m;
}
const SEEN = {};
export default {
  setup(ctx) {
    for (const k in KITS) delete KITS[k];
    for (const k in SEEN) delete SEEN[k];
    const plan = (n) => {
      const ids = Object.keys(KITS),
        ks = (ids.length ? ids : [undefined]).map((id) => reflectFor(ctx.config, SEEN[id] || { id }));
      return { modes: [...new Set(ks.map(modeOf))], dbg: true, sure: ids.length > 0 && ids.length >= n };
    };
    globalThis.__reflect = reflectOn(ctx.config)
      ? {
          attach: reflectAttach,
          materials,
          plan,
          get lean() {
            try {
              const m = plan(0).modes;
              return m.includes('low') && !m.includes('full');
            } catch {
              return false;
            }
          },
        }
      : null;
  },
  extend(q) {
    if (!globalThis.__reflect) return;
    const a = q.fxKit,
      b = q.whole?.fxKit;
    const kit = b === false || (a === false && !b) ? { reflect: false } : { ...a, ...b };
    KITS[q.id] = { reflect: kit.reflect };
    SEEN[q.id] = { id: q.id, look: q.shot?.look };
  },
};
