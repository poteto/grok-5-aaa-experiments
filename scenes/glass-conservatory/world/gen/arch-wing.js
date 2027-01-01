import { WMesh, Glazing, Mesh, L, clamp, mix, ss, noise, wingRoof, groundH } from './arch-wing-geo.js';
import { W, ARCH, TANK, TAPOUT, PIPE, STAGE, DOOR, BEDS, LEAKPTS, ferny, KB } from './arch-wing-plan.js';
import { buildArch } from './arch-wing-arch.js';
import { buildEnd } from './arch-wing-end.js';
import { buildWork, WEEP } from './arch-wing-work.js';
import { buildFloor } from './arch-wing-floor.js';
import { buildRockery, CRAGS } from './arch-wing-rock.js';
const box = (x0, y0, z0, x1, y1, z1) => [x0, y0, z0, x1, y1, z1];
export const KEEP = (() => {
  const k = [],
    zt = ARCH.z,
    xw = ARCH.pw,
    xe = ARCH.pe,
    A2 = ARCH.pts;
  k.push(box(W.x0, -1, TANK.z0 - 0.15, TANK.x1 + 0.1, 2.4, TANK.z1 + 0.15));
  k.push(box(STAGE.x0 - 0.1, -1, STAGE.z0 - 0.1, W.x1, 1.6, STAGE.z1 + 0.1));
  k.push(box(W.x0, PIPE.y - 0.25, PIPE.z0 - 0.1, PIPE.x + 0.12, PIPE.y + 0.12, PIPE.z1 + 0.1));
  k.push(
    box(xw - 0.25, -1, zt - 0.25, xw + 0.25, 0.8, zt + 0.25),
    box(xw - 0.16, 0.8, zt - 0.18, xw + 0.16, wingRoof(xw), zt + 0.18),
  );
  k.push(box(xe - 0.16, -1, zt - 0.18, W.x1, wingRoof(xe), zt + 0.18));
  for (let i = 0, n = A2.length; i < n - 1; i += 12) {
    const p = A2.slice(i, i + 13);
    k.push(
      box(
        Math.min(...p.map((q) => q[0])) - 0.1,
        Math.min(...p.map((q) => q[1])) - 0.1,
        zt - 0.16,
        Math.max(...p.map((q) => q[0])) + 0.15,
        wingRoof(p[0][0]),
        zt + 0.16,
      ),
    );
  }
  k.push(box(DOOR.cx - DOOR.out - 0.1, -1, W.z0, DOOR.cx + DOOR.out + 0.1, wingRoof(DOOR.cx), W.z0 + 0.35));
  for (const c of CRAGS)
    k.push(box(W.x0, -1, c.z - 0.5, W.x0 + c.d * 0.6, groundH(W.x0 + 0.4, c.z) + c.h * 0.8, c.z + 0.5));
  let R = [[W.x0, W.z0, W.x1, W.zt]];
  for (const B of BEDS) {
    const q = KB,
      b = { x0: B.b[0] + q, z0: B.b[1] + q, x1: B.b[2] - q, z1: B.b[3] - q };
    const o = [];
    for (const r of R) {
      const [a, c, d, e] = r;
      if (b.x0 >= d || b.x1 <= a || b.z0 >= e || b.z1 <= c) {
        o.push(r);
        continue;
      }
      if (b.x0 > a) o.push([a, c, b.x0, e]);
      if (b.x1 < d) o.push([b.x1, c, d, e]);
      const l = Math.max(a, b.x0),
        rr = Math.min(d, b.x1);
      if (b.z0 > c) o.push([l, c, rr, b.z0]);
      if (b.z1 < e) o.push([l, b.z1, rr, e]);
    }
    R = o;
  }
  for (const r of R) k.push(box(r[0], -1, r[1], r[2], 0.4, r[3]));
  for (const [x, z] of LEAKPTS) k.push(box(x - 0.4, -1, z - 0.4, x + 0.4, 0.12, z + 0.4));
  return k;
})();
const TB = [
  [TANK.bx0, TANK.bz0],
  [TANK.bx1, TANK.bz0],
  [TANK.bx1, TANK.bz1],
  [TANK.bx0, TANK.bz1],
];
export const FLOW = {
  spouts: [
    { id: 'wing-tap', at: [...TAPOUT], dir: [0, -1, 0], radius: 0.012, flow: 0.05 },
    { id: 'wing-joint', at: [...WEEP], dir: [0, -1, 0], radius: 0.004, flow: 0.01 },
  ],
  basins: [{ id: 'wing-tank', y: TANK.water, outline: TB, depth: +(TANK.water - TANK.bed).toFixed(3) }],
};
export const LEAKS = [
  ...LEAKPTS.map(([x, z, r]) => ({ p: [x, +wingRoof(x).toFixed(3), z], r, strength: 1, kind: 'roof' })),
  { p: [...WEEP], r: 0.3, strength: 0.6, kind: 'joint' },
  { p: [...TAPOUT], r: 0.5, strength: 0.7, kind: 'drip' },
  { p: [W.x0 + 0.1, L.wTop - 0.1, W.z1 - 2.8], r: 0.6, strength: 0.7, kind: 'gutter' },
];
function finish(m) {
  if (m.auth) return;
  const d = m.d,
    mat = m.mat,
    mossy =
      mat === 'iron'
        ? 0.25
        : mat === 'brass'
          ? 0
          : mat === 'paint'
            ? 0.3
            : mat === 'wood'
              ? 0.6
              : mat === 'stone'
                ? 0.6
                : 1;
  const gcache = new Map();
  for (let i = 0; i < m.n; i++) {
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      ny = d[o + 4];
    let g = 0;
    const dressedStone = mat === 'stone' && z < W.z0 + 0.5;
    if (z > W.zt) {
      const key = Math.round(x * 5) * 1000 + Math.round(z * 5);
      g = gcache.get(key);
      if (g === undefined) gcache.set(key, (g = groundH(clamp(x, W.x0 + 0.05, W.x1 - 0.05), z)));
    } else if (z < W.z0 - 0.4) g = L.outsideY;
    const h = y - g,
      f = ferny(z),
      n = noise((x + z) * 1.3, y * 1.1, 81),
      u = x + z;
    const rise = mix(0.35, 0.9, f) * (0.6 + 0.8 * n);
    const low = ss(rise, 0, h);
    if (dressedStone) d[o + 17] *= 0.3;
    else d[o + 17] = clamp(d[o + 17] * mix(0.7, 1.2, f) + low * mix(0.35, 0.7, f) * mossy * (0.5 + n), 0, 1);
    if ((mat === 'iron' || mat === 'paint' || mat === 'stone') && !dressedStone)
      d[o + 16] = clamp(
        d[o + 16] *
          (0.45 + 0.9 * noise(u * 4, y * 4, 82)) *
          (1 + 0.6 * ss(0.7, 1.0, y) * ss(1.7, 1.4, y)) *
          (mat === 'iron' ? 0.35 : 1),
        0,
        1,
      );
    if (dressedStone) {
      const k = 1 - 0.08 * low;
      d[o + 8] *= k;
      d[o + 9] *= k;
      d[o + 10] *= k;
    } else if (mat === 'brick' || mat === 'stone') {
      const k =
        (mat === 'stone' ? 0.96 + 0.08 * noise(u * 0.4, y * 0.4, 80) : 0.9 + 0.2 * noise(u * 0.4, y * 0.4, 80)) *
        (1 - 0.12 * low);
      d[o + 8] *= k;
      d[o + 9] *= k;
      d[o + 10] *= k;
    }
    d[o + 11] = clamp(
      d[o + 11] * mix(mat === 'iron' ? 0.8 : 0.72, 1, ss(-0.05, 0.5, h)) * (ny < -0.5 ? 0.85 : 1),
      0,
      1,
    );
    d[o + 18] = clamp(d[o + 18], 0, 1);
    d[o + 13] = clamp(d[o + 13], -1, 1);
    d[o + 15] = clamp(d[o + 15], 0, 1);
  }
}
export function buildWing() {
  const C = {
    iron: new WMesh('iron', null, 50000),
    stone: new WMesh('stone', null, 40000),
    brick: new WMesh('brick', null, 4000),
    rock: new WMesh('rock', null, 30000),
    pave: new WMesh('pave', null, 16000),
    soil: new WMesh('soil', null, 12000),
    wood: new WMesh('wood'),
    paint: new WMesh('paint'),
    brass: new WMesh('brass'),
    glass: new Glazing(),
    water: new Mesh(256),
  };
  C.rock.auth = C.pave.auth = C.soil.auth = true;
  C.stone.calm = 0.6;
  buildArch(C);
  buildEnd(C);
  buildWork(C);
  buildFloor(C);
  buildRockery(C);
  const out = [];
  for (const [k, m] of Object.entries(C)) {
    if (!(m instanceof WMesh) || !m.ni) continue;
    finish(m);
    out.push({ name: 'arch-wing-' + k, mat: k, geometry: m.build() });
  }
  out.push({ name: 'arch-wing-glass', mat: 'glass', geometry: C.glass.m.build(), doubleSided: true });
  out.push({ name: 'arch-wing-basin', mat: 'water', geometry: C.water.build(), castShadow: false });
  return out;
}
