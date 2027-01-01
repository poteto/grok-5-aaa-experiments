import * as W from '../pinned/layout.js';
import { SHOTS } from '../pinned/shots.js';
import * as F from './plants-field.js';
import * as Shared from './plants-shared.js';
import { withGrad, clamp, mix, ss, norm } from './plants-flora.js';

export function worldEnv(o = {}) {
  const hosts = [];
  const hostD = (x, y, z) => {
    let d = 99;
    for (let i = 0; i < hosts.length; i++) {
      const h = hosts[i];
      const px = x - h.a[0],
        py = y - h.a[1],
        pz = z - h.a[2];
      const t = clamp((px * h.e[0] + py * h.e[1] + pz * h.e[2]) / h.l2);
      const q = Math.hypot(px - h.e[0] * t, py - h.e[1] * t, pz - h.e[2] * t) - mix(h.r0, h.r1, t);
      if (q < d) d = q;
    }
    return d;
  };
  const colD = (x, y, z) => {
    let d = 99;
    for (const c of W.COLUMNS) d = Math.min(d, Math.hypot(x - c[0], z - c[1]) - W.COLUMN_R);
    return d;
  };
  const wallD = (x, y, z) => {
    const wing = z < -9.25;
    return Math.min(
      x - F.wallX(y, z),
      (wing ? W.L.wx1 : W.L.x1) - x,
      wing ? Math.min(z - W.L.wz0, W.L.wz1 - z) : Math.min(z - W.L.z0, W.L.z1 - z),
      F.roof(x, z) - y,
      colD(x, y, z),
      hostD(x, y, z),
    );
  };
  let opt = 0,
    shade = null,
    keepClimb = false;
  const e = withGrad({
    kind: 'house',
    L: W.L,
    sun: W.SUN_DIR,
    water: W.L.water,
    bounds: [W.L.x0, W.L.wz0, W.L.x1, W.L.z1],
    heroes: W.HEROES,
    shafts: W.SHAFTS,
    spaces: W.SPACES,
    props: W.PROPS,
    columns: W.COLUMNS,
    columnR: W.COLUMN_R,
    font: W.FONT,
    pathPts: W.pathPoints,
    sites: W.SITES || o.sites || [],
    ground: (x, z) => F.surfH(x, z),
    soil: F.gh,
    floor: F.floorY,
    path: F.pd,
    pool: F.wd,
    moist: F.moist,
    roof: F.roof,
    plantable: (x, z, pad = 0.1) => F.canPlant(x, z, pad),
    mode(m = 0) {
      opt = m & (127 | 512);
      F.setSpaceRoom(m & 1024 ? e.room : 0.22);
      keepClimb = !!(m & 128);
    },
    free: (x, y, z) => F.freeD(x, y, z, opt),
    shell: (x, y, z) => F.shellD(x, y, z),
    keepout: (x, y, z) => (keepClimb && y < 0.5 ? 9 : F.obstD(x, y, z, opt)),
    solid: wallD,
    addHost(a, b, r0, r1 = r0) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      if (l2 > 1e-6) hosts.push({ a, e: d, l2, r0, r1 });
    },
    sight: (x, y, z) => F.sightD(x, y, z),
    shaft: (x, y, z) => F.shaftD(x, y, z),
    cam: F.camD,
    detail: (x, y, z) => F.detail(x, y, z),
    lean: (x, z) => W.lightLean(x, z),
    sky: (x, z) =>
      clamp(
        0.45 +
          0.4 * ss(-5.5, 4, x) -
          (z < -9.25 ? mix(0.22, 0.02, ss(-19.5, -22, z)) : 0) +
          0.15 * (F.noise(x * 0.35, z * 0.35, 91) - 0.5),
      ),
    inShaft: (x, y, z) => W.inShaft(x, y, z),
    setShade(f) {
      shade = f;
    },
    light: (x, y, z) => {
      const s = e.sky(x, z) * (0.55 + 0.45 * ss(0, 6, y));
      return shade ? shade(x, y, z, s) : s;
    },
  });
  e.leaks =
    W.L.wz0 < -21
      ? [
          { x: -3.6, z: -15.6, r: 0.8 },
          { x: -3.9, z: -18.6, r: 0.8 },
        ]
      : [];
  e.prop = W.FRAME && !W.FRAME.limbProp ? null : [-2.9, 3.4, 2.6];
  e.sockets = [];
  e.views = SHOTS.map((h) => ({
    name: h.name,
    a: h.p0,
    b: h.p1,
    t: h.q0,
    tanv: 10.125 / (h.mm || 30),
    wide: (h.mm || 30) < 38,
  }));
  e.view = (x, y, z) => F.viewD(x, y, z);
  e.focus = W.FOCUS;
  e.sightlines = W.SIGHTLINES;
  e.canopy = (x, z) => F.cover(x, z);
  e.room = 0.22;
  Shared.install(e, F.addKeep);
  return e;
}
