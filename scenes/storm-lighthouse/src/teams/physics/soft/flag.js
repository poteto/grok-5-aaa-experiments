import { MAT, Geo } from '../../../station/geo.js';
import { WORLD } from '../../../core/world.js';
import { World } from '../core/core.js';
import { ENV, clock } from './adapter.js';

const NU = 13,
  NV = 9,
  LEN = 8,
  HGT = 4,
  FPS = 30,
  SPAN = 20;

function towerProbe(ctx) {
  const st = ctx.services.station,
    info = st?.world?.info || {},
    L = WORLD.layout || {};
  const lamp = info.lamp || L.lamp;
  if (!lamp || lamp.length < 3 || !lamp.every(Number.isFinite)) return null;
  let rad = null;
  if (typeof info.towerSDF === 'function')
    rad = (y) => {
      for (let r = 25; r > 0; r -= 0.25) if (info.towerSDF(lamp[0] + r, y, lamp[2]) < 0.15) return r;
      return 0;
    };
  else if (typeof info.towerRadius === 'function') rad = (y) => info.towerRadius(y);
  else if (L.tower?.rTop) rad = () => L.tower.rTop;
  return rad ? { lamp, rad } : null;
}

export async function buildFlag(ctx, owner) {
  const core = ctx.services.physics,
    T = towerProbe(ctx);
  if (!T || !core?.world?.wind || !ctx.dynamic) return null;
  const t0 = performance.now(),
    { lamp, rad } = T,
    wind = core.world.wind;
  const d = [core.windField?.dx ?? ENV.dir[0], core.windField?.dz ?? ENV.dir[ENV.dir.length - 1]],
    l = Math.hypot(...d) || 1;
  const dx = d[0] / l,
    dz = d[1] / l;
  let wide = 0,
    gw = 0;
  for (let y = lamp[1]; y > lamp[1] - 10; y -= 0.25) {
    const r = rad(y);
    if (r > wide + 0.3 && r <= 24) {
      wide = r;
      gw = y;
    }
  }
  if (!(wide > 1)) return null;
  const r0 = rad(gw - 6.5 - HGT - 2);
  if (!(r0 > 1 && r0 < 24)) return null;
  const out = r0 + 2.2,
    top = [lamp[0] + dx * out, gw - 6.5, lamp[2] + dz * out];
  const H = [0, -HGT, 0],
    low = [top[0], top[1] - HGT - 2, top[2]];
  const O = [top[0] + dx * 0.1, top[1] - 0.2, top[2] + dz * 0.1];
  const hz = 60,
    span = Math.min(SPAN, ENV.loop),
    W = new World({ hz, gravity: core.gravity, time: -1.5 });
  const wob = [0, 0, 0];
  W.wind = (x, y, z, t, o) => {
    wind(x, y, z, t, wob);
    const U = Math.hypot(wob[0], wob[2]),
      s = (x - O[0]) * dx + (z - O[2]) * dz,
      k = Math.min(1, U / 15);
    const sw = k * (7 * Math.sin(t * 4.1 - s * 0.25) + 3.5 * Math.sin(t * 9.3 - s * 0.9 + y * 0.3));
    const g = 0.75 + 0.25 * Math.sin(t * 2.3 + 1);
    o[0] = wob[0] * g - dz * sw;
    o[1] = wob[1] + k * 5 * Math.sin(t * 3.3 - s * 0.3);
    o[2] = wob[2] * g + dx * sw;
    return o;
  };
  W.setCollision?.(null);
  const C = W.addCloth({
    nu: NU,
    nv: NV,
    origin: O,
    u: [dx * LEN, 0, dz * LEN],
    v: H,
    pins: Array.from({ length: NV }, (_, j) => [0, j]),
    flutter: 0.4,
    bendStiffness: 0.05,
    massPerM2: 0.3,
    collideTerrain: false,
    collideBodies: false,
  });
  const n = NU * NV,
    F = Math.round(span * FPS),
    rec = new Float32Array(F * n * 3);
  for (let i = 0; i < 90; i++) W.step(1 / hz);
  for (let f = 0; f < F; f++) {
    const src = C.p;
    rec.set(src, f * n * 3);
    for (let k = 0; k < hz / FPS; k++) W.step(1 / hz);
  }
  for (let i = 0; i < rec.length; i++) if (!Number.isFinite(rec[i])) throw new Error('unstable flag');
  const BL = 30;
  for (let f = F - BL; f < F; f++) {
    const u = (f - F + BL) / BL,
      m = u * u * (3 - 2 * u);
    for (let i = 0; i < n * 3; i++) rec[f * n * 3 + i] += (rec[i] - rec[f * n * 3 + i]) * m;
  }
  const g = new Geo(n * 4),
    map = [];
  const nor = (Q, o, i, j, res) => {
    const a = o + (Math.max(0, i - 1) + NU * j) * 3,
      b = o + (Math.min(NU - 1, i + 1) + NU * j) * 3,
      c = o + (i + NU * Math.max(0, j - 1)) * 3,
      e = o + (i + NU * Math.min(NV - 1, j + 1)) * 3;
    const ux = Q[b] - Q[a],
      uy = Q[b + 1] - Q[a + 1],
      uz = Q[b + 2] - Q[a + 2],
      vx = Q[e] - Q[c],
      vy = Q[e + 1] - Q[c + 1],
      vz = Q[e + 2] - Q[c + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      s = 1 / (Math.hypot(x, y, z) || 1);
    res[0] = x * s;
    res[1] = y * s;
    res[2] = z * s;
    return res;
  };
  const nr = [0, 0, 0];
  const taper = (a) => 0.8 * (a / (NU - 1)),
    tp = (Q_, o, a, b, c) => {
      const k = o + (a + NU * b) * 3 + c,
        m = o + (a + NU * ((NV - 1) >> 1)) * 3 + c;
      return Q_[k] + (Q_[m] - Q_[k]) * taper(a);
    };
  for (let j = 0; j < NV - 1; j++)
    for (let i = 0; i < NU - 1; i++) {
      const worn = 1 - 0.35 * (i / NU) + 0.08 * Math.sin(i * 2.1 + j * 1.3);
      g.set(MAT.ROPE, { tint: [0.62 * worn, 0.2 * worn + 0.03, 0.13 * worn + 0.03], wear: 0 });
      const q = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ].map(([a, b]) => {
        map.push(a, b);
        return g.v(
          tp(rec, 0, a, b, 0),
          tp(rec, 0, a, b, 1),
          tp(rec, 0, a, b, 2),
          ...nor(rec, 0, a, b, nr),
          (a / (NU - 1)) * LEN * 3,
          (b / (NV - 1)) * HGT * 3,
        );
      });
      g.quad(...q);
    }
  const Q = new Float32Array(n * 3);
  const cloth = await ctx.dynamic.addMesh(g, {
    name: 'soft.signal',
    owner,
    shadow: false,
    update(fr, m) {
      const x = ((clock(fr.t) % span) / span) * F,
        i = Math.min(F - 1, x | 0),
        a = i * n * 3,
        b = ((i + 1) % F) * n * 3,
        u = x - i,
        V = m.verts;
      for (let k = 0; k < n * 3; k++) Q[k] = rec[a + k] + (rec[b + k] - rec[a + k]) * u;
      for (let v = 0; v < map.length / 2; v++) {
        const ii = map[v * 2],
          jj = map[v * 2 + 1],
          k = ii + NU * jj;
        nor(Q, 0, ii, jj, nr);
        for (let c = 0; c < 3; c++) {
          V[v * 8 + c] = tp(Q, 0, ii, jj, c);
          V[v * 8 + 4 + c] = nr[c];
        }
      }
      m.write();
    },
  });
  const s = new Geo(256);
  s.set(MAT.IRON, { tint: [0.8, 0.8, 0.8] });
  s.tube(low, [top[0], top[1] + 0.5, top[2]], 0.16, 0.12, 6);
  for (const [yw, yp] of [
    [low[1] + 1, low[1] + 1],
    [low[1] - 2.5, low[1] + 0.5],
  ])
    s.tube([lamp[0] + dx * (rad(yw) - 0.5), yw, lamp[2] + dz * (rad(yw) - 0.5)], [low[0], yp, low[2]], 0.1, 0.1, 6);
  const staff = await ctx.dynamic.addMesh(s, { name: 'soft.signalStaff', owner, shadow: false, deform: false });
  return {
    meshes: [cloth, staff],
    at: [top[0] + (dx * LEN) / 2, top[1] - HGT / 2, top[2] + (dz * LEN) / 2],
    dir: [dx, dz],
    ms: Math.round(performance.now() - t0),
  };
}
