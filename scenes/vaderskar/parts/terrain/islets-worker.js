import { prepareIslets, transferables } from './islets-gen.js';

async function get(f) {
  const r = await fetch(new URL('./data/' + f, import.meta.url));
  if (!r.ok) throw new Error('missing ' + f);
  const b = await r.arrayBuffer(),
    h = new Uint8Array(b, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b
    ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : b;
}
onmessage = async ({ data }) => {
  try {
    const [fb, tb] = await Promise.all([get('islets-field.bin'), get('islets-trees.bin')]);
    const P = prepareIslets(data.L, fb, tb, data.opt);
    postMessage({ P }, transferables(P));
  } catch (e) {
    postMessage({ error: String((e && e.message) || e) });
  }
};
