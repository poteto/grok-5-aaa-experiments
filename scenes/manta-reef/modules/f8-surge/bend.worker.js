import { bendShot } from './bend.js';
import { sampler } from './sim.js';
import { detailMips } from './detail.js';
import { transfer } from './pool.js';
export function run(j) {
  if (j.detail) {
    const m = detailMips();
    return transfer(
      m,
      m.map((x) => x.data.buffer),
    );
  }
  const f = sampler(j.flow),
    vel = (x, y, z, l, out) => f(x, y, z, j.t0 + l, out);
  const r = bendShot(j.own, j.cutAt, vel, j.axis, j.eye, j.focal, j.o);
  return transfer(r, [r.data.buffer, r.rod.buffer]);
}
