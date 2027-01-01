import { buildFlock } from './flock.js';
import OPT from './opt.js';

export const objects = [{ id: 220, name: 'birds', kind: 'animated' }];

export async function init(E, film) {
  const api = { stats: {} };
  let flock = null;
  api.ready = async () => {
    if (!film?.path || !film.camera || !film.shots?.length) return;
    flock = await buildFlock(E, { sun: E.lightConfig?.sun, ...OPT }, film);
    await flock.ready();
    api.stats = flock.stats;
  };
  api.dispose = () => flock?.dispose();
  return api;
}
