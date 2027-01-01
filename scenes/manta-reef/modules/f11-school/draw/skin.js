import { LAYOUT } from './xtr-draw.js';
import { adaptGroup } from '../../gi/adapt.js';
import { SKIN, SKIN_LIGHT_WGSL, SKIN_DRAW_WGSL } from './school-skin.wgsl.js';

export const skinOn = (ctx) => ({ ...SKIN, ...(ctx.options?.wallLife?.skin || {}) }).on;
export async function withSkin({ engine, device }, prep) {
  const lit = adaptGroup(engine.sharedWGSL(), { 'fish.xtrskinlight': SKIN_LIGHT_WGSL, 'fish.xtrskin': SKIN_DRAW_WGSL });
  const comp = device.createComputePipeline({
    label: 'fish.xtrskinlight',
    layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, prep.cbgl] }),
    compute: {
      module: device.createShaderModule({
        label: 'fish.xtrskinlight',
        code: engine.sharedWGSL() + '\n' + lit['fish.xtrskinlight'],
      }),
      entryPoint: 'cs',
    },
  });
  return {
    ...prep,
    comp,
    skin: true,
    draw: engine.createPipeline({
      label: 'fish.xtrskin',
      wgsl: lit['fish.xtrskin'],
      buffers: LAYOUT,
      bindGroupLayouts: [prep.dbgl],
      cullMode: 'none',
    }),
    fin: engine.createPipeline({
      label: 'fish.xtrskinfin',
      wgsl: lit['fish.xtrskin'],
      fragment: 'fsFin',
      buffers: LAYOUT,
      bindGroupLayouts: [prep.dbgl],
      cullMode: 'none',
      transparent: true,
    }),
  };
}
