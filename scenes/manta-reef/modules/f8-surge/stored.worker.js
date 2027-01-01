import { readStored, unpack } from './stored.js';
import { transfer } from './pool.js';
export async function run() {
  const buf = await readStored();
  if (!buf) return null;
  const { key, list } = unpack(buf, null);
  return transfer(
    { key, list },
    list.flatMap((r) => [r.data.buffer, r.solid.buffer, ...(r.low ? [r.low.P.buffer, r.low.W.buffer] : [])]),
  );
}
