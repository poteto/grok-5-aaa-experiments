import * as branch from './branch/look.js';
import * as solid from './solid/look.js';
import * as common from './common-look.js';

export const FAMILIES = [
  ['branch', branch],
  ['solid', solid],
  ['common', common],
];
export const BASE = 12;
export const EXTRA = [];
const index = {};
for (const [fam, m] of FAMILIES)
  (m.LAYERS || []).forEach((l, k) => {
    index[fam + '/' + l.name] = BASE + EXTRA.length;
    EXTRA.push({ ...l, fam, k });
  });

export const layer = (fam, name, fallback = 0) => index[fam + '/' + name] ?? fallback;
const join = (k) => FAMILIES.map(([, m]) => m[k] || '').filter(Boolean);
export const HOOK_WGSL = join('WGSL').join('\n');
export const HOOK_ALBEDO = join('ALBEDO')
  .map((s) => `{\n${s}\n}`)
  .join('\n');
export const HOOK_LIGHT = join('LIGHT')
  .map((s) => `{\n${s}\n}`)
  .join('\n');
export const TUNE_OVER = Object.assign({}, ...FAMILIES.map(([, m]) => m.TUNE || {}));
