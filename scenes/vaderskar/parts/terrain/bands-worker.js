import { makeSurface, ctlSampler, picked, applyRanks, heroRows } from './world.js';
import { heroApply } from './hero.js';
import { coverField } from './cover.js';
import { makePaths } from './paths.js';
import { decodePlanting } from './planting.js';
import { boxBlur } from './util.js';

let surf = null,
  paths = null,
  C = null;
const open = {};
const jobs = {
  init({ ctl, P, mac, given, lay }) {
    ctl.at = ctlSampler(ctl.x0, ctl.z0, ctl.cell, ctl.n);
    C = ctl;
    if (mac.planting) mac.planting = decodePlanting(mac.planting);
    surf = makeSurface({}, ctl, mac, P, given);
    paths = lay ? makePaths(lay) : null;
    return true;
  },
  geo({ x0, z0, size, n, base, outer, blur }) {
    const g = surf.geo.raster(x0, z0, size, n, base, outer ? { salt: 7, skip: surf.spread.copyTest() } : {});
    delete g.B;
    delete g.base;
    if (blur) g.bk = boxBlur(g.BRK, n, 3 / (size / n), 1);
    delete g.BRK;
    return g;
  },
  cover: ({ x0, z0, size, cn, cb, grain, salt }) => coverField(x0, z0, size, cn, cb, grain, { seed: 77 + salt }),
  hero({ x0, z0, size, n, parent, state, hab0, act, j0, j1, base }) {
    surf = null;
    let c = 0;
    return heroRows(x0, z0, size, n, parent, heroApply(state, C), {}, hab0, act, j0, j1, () => base[c++]);
  },
  blur: ({ A, n, r, it }) => boxBlur(A, n, r, it),
  paths: ({ x0, z0, size, n }) => paths(x0, z0, size, n),
  begin({ key, x0, z0, size, n, base, band }) {
    const it = surf.spread.steps(x0, z0, size, n, base, band);
    open[key] = { it, from: band.j0 * n, st: Math.max(1, ((n * n) / 40000) | 0) };
    return { OFF: it.next().value.OFF.slice() };
  },
  rank({ key, OB, OB2 }) {
    const c = open[key],
      r = (c.r = c.it.next({ OB, OB2 }).value),
      pick = (A) => picked(A, r.mask, c.st, c.from);
    return { AC: pick(r.AC), RK: pick(r.RK), TN: pick(r.TN) };
  },
  end(E) {
    const { it, r } = open[E.key];
    delete open[E.key];
    applyRanks(r.AC, E.AC);
    applyRanks(r.RK, E.RK);
    applyRanks(r.TN, E.TN);
    return it.next(r).value;
  },
};
function buffers(o, list = []) {
  if (ArrayBuffer.isView(o)) {
    if (o.byteLength === o.buffer.byteLength && o.byteLength && !list.includes(o.buffer)) list.push(o.buffer);
  } else if (o && typeof o === 'object') for (const k in o) buffers(o[k], list);
  return list;
}
onmessage = ({ data: { id, job, arg } }) => {
  try {
    const r = jobs[job](arg);
    postMessage({ id, r }, buffers(r));
  } catch (e) {
    postMessage({ id, err: String((e && e.message) || e) });
  }
};
