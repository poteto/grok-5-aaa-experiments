import { wrapSea } from './wrap.js';
import { ON } from './config.js';
import { mountOff, liveOff } from './common.js';
import * as CULL from './cull.js';
import * as FILTER from './filter.js';
import * as FOLD from './fold.js';
import * as RINGS from '../parcel/rings.js';
import { seamBridge } from './seam.js';
import { maskSkips } from './skips.js';

function gate(name, part) {
  return {
    ...part,
    attach(S) {
      if (mountOff(S.ctx, name)) return null;
      const h = part.attach(S);
      if (!h) return null;
      const off = () => liveOff(S.engine, name);
      h.off = off;
      if (h.pass) {
        const p = h.pass.bind(h);
        h.pass = (pass, fr) => (off() ? null : p(pass, fr));
      }
      return h;
    },
  };
}

export function install(Sea) {
  const parts = [];
  if (ON['mesh-cull']) parts.push(gate('mesh-cull', CULL.meshCull({ RING: RINGS.RING, buildRings: RINGS.buildRings })));
  if (ON['skip-masks'] && ON['surface-fold'])
    parts.push({
      name: 'masks',
      attach(S) {
        if (mountOff(S.ctx, 'skip-masks') || !S.src) return null;
        const c = maskSkips(S.src);
        if (!c) return null;
        S.lean = { code: c, off: () => liveOff(S.engine, 'skip-masks') };
        return {};
      },
    });
  if (ON['soft-filter']) parts.push(gate('soft-filter', FILTER.softFilter()));
  if (ON['surface-fold']) parts.push(gate('surface-fold', FOLD.foldSurface()));
  if (ON['seam-split'] || ON['seam-fold'] || ON['mesh-cull']) {
    const beside =
      ON['seam-split'] && !ON['mesh-cull'] ? CULL.meshCull({ RING: RINGS.RING, buildRings: RINGS.buildRings }) : null;
    parts.push(seamBridge(ON, beside));
  }
  if (parts.length) wrapSea(Sea, ...parts);
}
