import { CPU } from './cpu-list.js';
export const CPUS = CPU.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
const chain = (k) =>
  CPUS.some((c) => c[k])
    ? (...a) => {
        for (const c of CPUS) c[k]?.(...a);
      }
    : null;
export const groomEdit = chain('groomEdit'),
  coatEdit = chain('coatEdit');
export const groomParams = Object.assign({}, ...CPUS.map((c) => c.groomParams || {}));
export const look = Object.assign({}, ...CPUS.map((c) => c.look || {}));
export async function specimen(spec, o) {
  for (const c of CPUS) if (c.specimen) spec = (await c.specimen(spec, o)) || spec;
  return spec;
}
