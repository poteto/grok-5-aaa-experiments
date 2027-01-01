import { setup, start } from './host.js';
export const after = 'hero';
export async function early(ctx) {
  setup(ctx);
}
export function create(ctx) {
  return start(ctx);
}
