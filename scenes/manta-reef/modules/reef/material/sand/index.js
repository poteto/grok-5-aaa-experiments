import { bakeSandTextures } from '../../sand/textures.js';
import { bakeGrit } from './grit.js';
import { layoutSand } from './layout.js';
import { floorWGSL } from './floor.wgsl.js';
import { rubbleWGSL } from './rubble.wgsl.js';
import { chipsPipeline, createChips } from './chips.js';
import { PARAMS } from './params.js';

export function sandFloorWGSL(vs) {
  if (!current.pl && PARAMS.chips.density > 0) current.pl = chipsPipeline(current.engine, PARAMS);
  return floorWGSL(PARAMS, vs);
}
export const sandRubbleWGSL = (base) => rubbleWGSL(PARAMS, base);

let current = null;

export function sandMaterialTextures(ctx) {
  const engine = ctx.engine,
    device = engine.device;
  const tex = bakeSandTextures(device);
  const entries = [tex.grainA, tex.grainB, tex.bio, tex.macro, tex.rubble, tex.rubbleN, bakeGrit(device)];
  const bindGroupLayout = device.createBindGroupLayout({
    label: 'sandTex',
    entries: entries.map((_, binding) => ({
      binding,
      visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX,
      texture: { sampleType: 'float' },
    })),
  });
  const bindGroup = device.createBindGroup({
    layout: bindGroupLayout,
    entries: entries.map((resource, binding) => ({ binding, resource })),
  });
  return (current = { device, engine, tex, bindGroupLayout, bindGroup });
}

export function sandMaterialLayout(F, rubble, ma, mb) {
  layoutSand(F, rubble, PARAMS, ma, mb);
  if (!current?.pl) return;
  const chips = createChips(current.engine, current.pl, F, mb, PARAMS),
    { update, drawOpaque } = rubble;
  if (rubble.stats) rubble.stats.chips = chips.count;
  rubble.update = (...a) => {
    update.apply(rubble, a);
    chips.update(a[0].camera.position);
  };
  rubble.drawOpaque = (...a) => {
    drawOpaque.apply(rubble, a);
    chips.draw(a[0]);
  };
}
