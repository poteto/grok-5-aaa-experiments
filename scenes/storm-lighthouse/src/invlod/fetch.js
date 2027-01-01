import { unpackU8 } from '../engine/zstd.js';

import CFG from './config.js';
export function fetchBin(name) {
  const C = (globalThis.INVLOD_FETCH ||= {});
  return (C[name] ||= (async () => {
    const r = await fetch(new URL('../../assets/invlod/' + name, import.meta.url));
    if (!r.ok) throw new Error(name + ' ' + r.status);
    let raw = new Uint8Array(await r.arrayBuffer());
    raw = await unpackU8(raw);
    return raw;
  })().catch(() => null));
}
if (/^https?:/.test(import.meta.url)) for (const f of CFG.files || []) fetchBin(f);
