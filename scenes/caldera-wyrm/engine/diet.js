import { unpack } from '../fast/assets/load.js';
export const isDiet = (b) => {
  if (b.byteLength < 16) return false;
  const h = new Uint8Array(b, 0, 4);
  return h[0] === 0xc5 && h[1] === 0x44 && h[2] === 0 && h[3] === 0x54;
};
export async function undiet(b, url) {
  return unpack(b, url);
}
