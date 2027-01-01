import { mountEngine } from './engine/engine.js';
import * as REG from './parts.js';
const { PARTS, DEFAULTS } = REG;
import look from './look.js';

import { budgetOptions } from './engine/budget/index.js';
export async function mount(canvas, options = {}) {
  options = budgetOptions(options);
  return mountEngine(
    canvas,
    { viewSuns: false, ...options },
    {
      registry: { ...PARTS, ...(options.registry || {}) },
      defaults: DEFAULTS,
      library: REG.HAS_LIBRARY ? new URL('./library/', import.meta.url).href : null,
      look: { ...look, ...(options.look || {}) },
      loadLayout: () => import('./layout/layout.js'),
    },
  );
}
