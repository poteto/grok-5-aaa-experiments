import { later } from './early.js';
import { later as laterJob, canWork } from './job.js';
import { CACHE } from '../../world/dlod/cache.js';

const MODULES = [
  'heir/more/fernery.js',
  'focus/foliage/j7/atelier-fern/_after.js',
  'j8/shade/install.js',
  'focus/foliage/j7/fern/swap.js',
  'focus/foliage/j7/form/swap.js',
  'focus/foliage/j7/palm/swap.js',
  'focus/foliage/j7/botlate.js',
  'heir/plant/afterrun.js',
  'heir/extra/guests.js',
  'heir/plant/flora.js',
  'focus/foliage/j7/atelier-flowers/after.js',
  'focus/foliage/j7/atelier-fern/next/frame.js',
  'focus/foliage/j7/palm/beds.js',
  'j8/core/run.js',
  'j8/botanist/host.js',
  'draft/follow/ripple.js',
  'draft/follow/drift.js',
  'j8/wing/index.js',
  'draft/follow/shadow.js',
];
const mod = (f) => import(new URL('../../world/' + f, import.meta.url).href);
const quiet = (p) => {
  p.catch(() => {});
};

let pending = null;
export function loadAhead(engine) {
  if (engine.genOpts?.draft || engine.only || /[?&]t\./.test(location.search)) return;
  for (const f of MODULES.slice(0, 3)) quiet(mod(f));
  pending = () => {
    pending = null;
    for (const f of MODULES.slice(3)) quiet(mod(f));
  };
  quiet(mod('focus/foliage/j7/atelier-vine/_core.js').then((m) => m.openAhead('atelier-vine/growth.bin')));
  quiet(mod('focus/foliage/j7/botgrow.js').then((m) => m.openAhead('palm/beds.bin')));
  const urls = Object.values(CACHE).map(({ file }) => new URL('../../assets/dlod/' + file, import.meta.url));
  const got = urls.map((url) => {
    const p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null));
    quiet(p);
    return p;
  });
  const stored = Promise.all(got.map((p) => p.catch(() => null))).then((bufs) =>
    canWork() ? laterJob('./dlod-worker.js', { bufs }) : null,
  );
  urls.forEach((url, i) =>
    later('dlod:' + url.href, async () => {
      const buf = await got[i];
      if (!buf) return null;
      const s = (await stored)?.[i];
      return s ? { stored: s } : buf;
    }),
  );
  later('impact', async () => {
    const r = await fetch(new URL('../../assets/effects/impact.bin', import.meta.url));
    if (!r.ok) throw new Error('impact: missing data');
    return r.arrayBuffer();
  });
}
export const loadRest = () => pending?.();
