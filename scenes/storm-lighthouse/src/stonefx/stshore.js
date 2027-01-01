import { publishWorld as hostPublish } from '../modules/world/field.js';
import { readAsset } from './rock.js';
export { INCLUDE } from '../modules/world/field.js';

const raw = await readAsset('shore.bin');
const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const [n, ext] = new Float32Array(ab, 0, 2),
  H = new Int16Array(ab, 8, n * n),
  k = n / (2 * ext);

export function publishWorld(ctx, height, floor, outer) {
  return hostPublish(
    ctx,
    (x, z) => {
      const i = Math.floor((x + ext) * k),
        j = Math.floor((z + ext) * k);
      return i >= 0 && j >= 0 && i < n && j < n ? H[j * n + i] * 0.01 : height(x, z);
    },
    floor,
    outer,
  );
}
