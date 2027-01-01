import { wrapSea, holdLoad, liveOff } from './wrap.js';
import { ENABLED } from './switch-field-cull.js';
import { fieldCull, cullField, fieldReadersKnown, fieldScale, setFieldView } from './fieldcull.js';
import { fastField } from './fieldcull-groups.js';
import * as FIELD from '../parcel/field.js';
import * as DRIFT from '../parcel/drift.js';
const { LEVELS, CLIP, stageWaves, WAVES } = FIELD;
export const speedSeen = {};
let CLIP_CODE = null;
let emit = '';
try {
  if (typeof DRIFT.emitCode === 'function') emit = DRIFT.emitCode('');
} catch {}
const plain = () => fieldCull({ CLIP_CODE, LEVELS, CLIP, stageWaves, emit });

function overGrouped(S) {
  const { sea, dev, engine, ctx } = S,
    old = sea.fastField;
  if (!S.src || !CLIP_CODE || !WAVES || typeof old.use !== 'function' || old.culled || !fieldReadersKnown(S.src, emit))
    return null;
  const hostBG = sea.clipBG,
    bgd = S.descOf(hostBG);
  if (!bgd || !bgd.entries.some((e) => e.binding === 7)) return null;
  const waves = old.waves || (sea.sites && stageWaves ? stageWaves(sea.sites) : null);
  const ff = waves && cullField(fastField(CLIP_CODE, WAVES, LEVELS, CLIP), LEVELS, CLIP);
  if (!ff) return null;
  const buf = S.own(dev.createBuffer({ size: ff.size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const bg = S.regroup(hostBG, { 7: buf }),
    tab = new Float32Array(ff.size / 4),
    scale = fieldScale(CLIP_CODE, ctx.options);
  let pipe = null;
  holdLoad(
    sea,
    S.ready
      .then(() => {
        const d = S.descOf(sea.clipP);
        if (!d?.compute || !d.layout || d.layout === 'auto') return;
        const given = d.compute.module?.__src;
        if (given !== undefined && given !== CLIP_CODE) return;
        return dev
          .createComputePipelineAsync({
            ...d,
            label: 'parcelFieldCulled',
            compute: { ...d.compute, module: dev.createShaderModule({ label: 'parcelFieldCulled', code: ff.code }) },
          })
          .then((p) => {
            pipe = p;
          });
      })
      .catch(() => {}),
  );
  sea.fastField = Object.assign(Object.create(old), {
    culled: true,
    use(pass, t) {
      const fr = engine.currentFrame;
      if (!pipe || !fr || sea.clipBG !== hostBG || liveOff(engine, 'fieldcull')) return old.use(pass, t);
      ff.table(waves, t, tab);
      setFieldView(ff, tab, engine, fr, scale(sea.look));
      dev.queue.writeBuffer(buf, 0, tab);
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      return true;
    },
  });
  return {
    grouped: true,
    get active() {
      return !!pipe;
    },
  };
}
export function install(Sea) {
  if (ENABLED)
    wrapSea(Sea, {
      name: 'fieldcull',
      attach: (S) => (
        (CLIP_CODE = speedSeen.field),
        S.sea.fastField ? overGrouped(S) : CLIP_CODE && stageWaves ? plain().attach(S) : null
      ),
    });
}
