import { uniformBuffer, computePipeline, bindGroup } from '../../engine/gpu.js';
import { whenReady } from '../../engine/loader.js';
import { fastField } from './field.js';
import { ENABLED } from './switch-field-groups.js';
const on = (o) => {
  const v = o?.speedOcean,
    l = String(o?.off || '').split(',');
  return (
    ENABLED &&
    !(
      v === false ||
      v === 'off' ||
      v === 'false' ||
      v === '0' ||
      v === 0 ||
      String(v || '')
        .split(',')
        .includes('-field') ||
      l.includes('speed-ocean') ||
      l.includes('speed-ocean-field')
    )
  );
};
export function fieldHook(dev, own, layout, code, waves, levels, clip, ctx) {
  const ff = on(ctx?.options) ? fastField(code, waves, levels, clip) : null;
  if (!ff) return null;
  const h = { pipe: null, bg: null },
    off = ctx?.engine;
  const buf = own(uniformBuffer(dev, ff.size)),
    tab = new Float32Array(ff.size / 4);
  h.job = whenReady(
    dev,
    [computePipeline(dev, null, { label: 'parcelFieldFast', code: ff.code, bindGroupLayouts: [layout], later: true })],
    (p) => {
      h.pipe = p;
    },
  );
  h.bind = (staged, res) => {
    h.waves = staged;
    h.bg = bindGroup(dev, layout, [...res.slice(0, 7), buf, ...res.slice(7)]);
  };
  h.use = (pass, t) => {
    if (!h.pipe || !h.bg) return false;
    if (off?.off?.size && (off.off.has('speed-ocean') || off.off.has('speed-ocean-field'))) return false;
    dev.queue.writeBuffer(buf, 0, ff.table(h.waves, t, tab));
    pass.setPipeline(h.pipe);
    pass.setBindGroup(0, h.bg);
    return true;
  };
  return h;
}
