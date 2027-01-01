//
//
import { makeSite, live, plain } from './site.js';
import { buildForm } from './form-g.js';
import { clamp, mix, sat } from './kit.js';
import { landEarly } from '../chasm-land-site.js';

export const ON = true;

export function ledgeEarly(gi, H, I, n, half) {
  if (!ON || gi !== 0 || !I.vrock) return;
  if (landEarly(gi, H, I, n, half)) return;
  const t0 = performance.now();
  try {
    const site = live(makeSite({ H, n, half, rock: I.vrock, scree: I.vscree, forest: I.vfor, grav: I.vgrav }));
    const F = buildForm(site);
    if (F.H === site.H0) F.H = F.H.slice();
    const { nx, nz, i0, j0 } = site;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          q = (j + j0) * n + i + i0;
        //
        const h = (F.H[k] = clamp(F.H[k], site.H0[k] - site.Down[k], site.H0[k] + site.Up[k]));
        H[q] = h;
        const w = sat(F.cov[k]);
        if (w <= 0) continue;
        const r = sat(F.rock[k]),
          s = Math.min(sat(F.scree[k]), 1 - r);
        I.vw[q] = Math.max(I.vw[q], w);
        I.vrock[q] = mix(I.vrock[q], r, w);
        I.vscree[q] = mix(I.vscree[q], s, w);
        I.vgrav[q] *= 1 - w;
        I.vfor[q] = mix(I.vfor[q], Math.min(Math.max(I.vfor[q], 0.35 * F.trees[k]), F.trees[k]), w);
        I.vmead[q] *= 1 - w;
        if (I.vava) I.vava[q] *= 1 - w;
        if (I.vledge) I.vledge[q] = mix(I.vledge[q], F.trees[k] * 0.8, w);
        if (I.vstat) I.vstat[q] = mix(I.vstat[q], Math.min(I.vstat[q] || 0.6, 0.6), w);
      }
    I.ledge = { site: plain(site), form: F, ms: performance.now() - t0 };
  } catch (e) {
    console.warn('ledge: form failed', e?.stack || e);
    I.ledge = { err: String(e?.stack || e) };
  }
}
