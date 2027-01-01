import { later, canWork } from './job.js';
let held = null;
export function growAhead(names) {
  if (held || !names.length || !canWork()) return;
  held = later('./atelier-worker.js', { names }, async () => (await import('./atelier-grow.js')).growAll(names)).then(
    (r) => r || {},
  );
}
export async function takeGrown(name) {
  if (!held) return null;
  const r = await held,
    g = r[name] || null;
  delete r[name];
  return g;
}
export function dropGrown() {
  held = null;
}
