import { createController } from './engine/controller.js';
import build from './scene/build.js';

export async function mount(canvas, options = {}) {
  const ctrl = await createController(canvas, options, build);
  return ctrl;
}
