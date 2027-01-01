import { lerp } from './geo.js';
import * as DEP from './l2-frame-dep.js';
import { rails } from './l2-frame-rail.js';
function deployer(g, L, o, fn) {
  const D = L.deployer,
    R = D.rails,
    [x0, x1] = [...R.x].sort((a, b) => a - b),
    top = R.y + (o.lift || 0),
    posts = [R.z0 + 0.12, lerp(R.z0, R.z1, 0.36), lerp(R.z0, R.z1, 0.68), R.z1 - 0.45];
  return DEP.deployer(
    g,
    { x0, x1, cx: (x0 + x1) / 2, top, z0: R.z0, z1: R.z1, by: top - 0.2, posts, zc: D.seat[2] },
    fn,
  );
}
import { support } from './l2-frame-dep.js';
import { door } from './l2-frame-door.js';
import { berth } from './l2-frame-fix.js';
import './l2-frame-rules.js';
import { members, ring } from './l2-frame-shell.js';
export { berth, deployer, door, members, rails, ring, support };
