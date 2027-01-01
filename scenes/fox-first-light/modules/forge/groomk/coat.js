import { load } from '../io.js';
import { expand, decodeGroom } from './fast.js';
let G = null;
export async function preload() {
  G = decodeGroom(await load(new URL('./groom.bin', import.meta.url)));
}
export function coatEdit(coat, mesh, at) {
  if (G) expand(coat, mesh, at, G);
  G = null;
}
