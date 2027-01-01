import { loadGen, loadBark, buildSpecies, buildBark, buildBarkTile } from './library.js';
import { buildPrims } from './forest/prims.js';
function transfers(o, out = [], seen = new Set()) {
  if (!o || typeof o !== 'object' || seen.has(o)) return out;
  seen.add(o);
  if (ArrayBuffer.isView(o)) {
    if (!seen.has(o.buffer)) {
      seen.add(o.buffer);
      out.push(o.buffer);
    }
    return out;
  }
  for (const k in o) transfers(o[k], out, seen);
  return out;
}
self.onmessage = async (e) => {
  const j = e.data;
  try {
    let r;
    if (j.bark) {
      const BK = await loadBark(j.extra);
      r = j.tile === undefined ? buildBark(BK, j.size) : buildBarkTile(BK, j.size, j.tile);
    } else {
      r = buildSpecies(await loadGen(j.sp, j.extra), j.sun, j.opt);
      r.prims = buildPrims([r]);
    }
    self.postMessage({ id: j.id, r }, transfers(r));
  } catch (err) {
    self.postMessage({ id: j.id, err: String(err.stack || err) });
  }
};
