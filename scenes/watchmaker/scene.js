import { zstdDecompress } from './fast/zstd.js';
import { hook as __fgHook, wrap as __fgWrap } from './finegeo/boot.js';
import SRC_B64 from './fast/prime-src.js';
import BUNDLE_B64 from './fast/bundle.js';
import { hook as __ftHook, wrap as __ftWrap } from './finetex/boot.js';
globalThis.__wmZstd = zstdDecompress;
globalThis.__wmZstdUrl = URL.createObjectURL(
  new Blob(
    [
      `import { zstdDecompress } from ${JSON.stringify(new URL('./fast/zstd.js', import.meta.url).href)}; export { zstdDecompress };`,
    ],
    { type: 'text/javascript' },
  ),
);
globalThis.__wmPrimeSrc = SRC_B64;
const BASE = new URL('./', import.meta.url).href;
globalThis.__wmBase = BASE;
const blobs = (globalThis.__wmBlobMap = {});
globalThis.__wmImp = (u, fromUrl) => {
  const href = u instanceof URL ? u.href : new URL(u, fromUrl || BASE).href;
  if (href.startsWith(BASE)) {
    const rel = '/' + href.slice(BASE.length).split('?')[0].split('#')[0];
    if (blobs[rel]) return import(blobs[rel]);
  }
  return import(href);
};
const _bin = (() => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(BUNDLE_B64);
  const s = atob(BUNDLE_B64),
    u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
})();
const _j = JSON.parse(new TextDecoder().decode(zstdDecompress(_bin)));
__fgHook(_j.mods);
const _urls = new Array(_j.mods.length);
const _re = /\u0000M(\d+)\u0000/g;
for (let i = 0; i < _j.mods.length; i++) {
  const rel = _j.mods[i][0],
    src = __ftHook(rel, _j.mods[i][1]);
  const u = URL.createObjectURL(new Blob([src.replace(_re, (_, idx) => _urls[+idx])], { type: 'text/javascript' }));
  _urls[i] = u;
  blobs[rel] = u;
}
const _main = await import(_urls[_j.entry]);
export const KIT = _main.KIT;
export const mount = __fgWrap(__ftWrap(_main.mount));
