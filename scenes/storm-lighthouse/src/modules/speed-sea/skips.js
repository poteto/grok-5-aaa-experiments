import { SURFACE_EDITS } from './surface.js';
import { rewrite } from './rewrite.js';

export function maskSkips(src) {
  const e = SURFACE_EDITS.find((x) => x.name === 'skip-masks');
  if (typeof src !== 'string' || /\bneedM\b/.test(src)) return null;
  const norm = src
    .replace(/(^|[\s;{])cap(\s*=\s*saturate\(Dm\.x)/m, '$1let cap$2')
    .replace(/(^|[\s;{])rest(\s*=\s*saturate\(Dm\.y)/m, '$1var rest$2');
  if (!e.when(norm)) return null;
  const r = rewrite(src, [{ ...e, when: null }]);
  return r.applied.length ? r.code : null;
}
