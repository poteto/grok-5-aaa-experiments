import {
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  xp,
  xd,
  frameX,
  frameY,
  frameZ,
  wall,
  azp,
  rng,
  rrect,
  circle,
  bez,
  spline,
} from './geo.js';
import * as P0 from './props.js';
import { wrap as l2wrap, keep as l2keep, tag as l2tag } from './l2-frame-rec.js';
import * as L2F from './l2-frame.js';
const P = l2wrap(P0);
import { SKIN, FR } from './shell.js';
import { station, tether } from './station.js';
import { route } from './route.js';
import { mastPath } from './mast.js';
import * as K from './structure-kit.js';
import * as DT from './structure-fix.js';
import * as DF from './structure-frame.js';
import { footPlate } from './structure-foot.js';
export const azOf = (p) => Math.atan2(p[0], p[2]) / D2R;
const radial = (p) => norm([p[0], 0, p[2]]);
const toWall = (p, r = FR) => {
  const d = radial(p);
  return [d[0] * r, p[1], d[2] * r];
};

function frameRing(g, mat, ix, iy, w, z0, z1, ch = 0.006) {
  for (const s of [-1, 1]) {
    g.bb(mat, -ix - w, s * iy, z0, ix + w, s * (iy + w), z1, ch);
    g.bb(mat, s * ix, -iy, z0, s * (ix + w), iy, z1, ch);
  }
}

function housing(g, c, zf, o = {}) {
  return o.trim ? housing_(g, c, zf, o) : L2F.berth(g, 'berth', () => housing_(g, c, zf, o));
}
function housing_(g, c, zf, o = {}) {
  const [cx, cy, cz] = c,
    t = 0.04,
    back = -cz;
  for (const s of [-1, 1]) {
    g.bb('panelG', -cx - t, s * cy, back - t, cx + t, s * (cy + t), zf - 0.05, 0.006);
    g.bb('panelG', s * cx, -cy, back - t, s * (cx + t), cy, zf - 0.05, 0.006);
    g.bb('darkG', -cx, s * (cy + 0.0005), back, cx, s * (cy + 0.004), zf - 0.05, 0);
    g.bb('darkG', s * (cx + 0.0005), -cy, back, s * (cx + 0.004), cy, zf - 0.05, 0);
  }
  g.bb('darkG', -cx, -cy, back - t, cx, cy, back, 0);
  frameRing(g, 'mach', cx, cy, 0.09, zf - 0.06, zf, 0.01);
  frameRing(g, o.trim || 'orange', cx + 0.012, cy + 0.012, 0.016, zf, zf + 0.003, 0);
  for (const z of [back + 0.05, (back + zf) / 2])
    frameRing(g, 'anod', cx + t - 0.005, cy + t - 0.005, 0.035, z, z + 0.03, 0.004);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      P.ext(
        g,
        [a * (cx + 0.06), b * (cy + 0.06), back - 0.1],
        [a * (cx + 0.06), b * (cy + 0.06), zf - 0.06],
        0.05,
        Y,
        'alu',
      );
  if (!g.hi) return;
  for (let i = -3; i <= 3; i++)
    for (const s of [-1, 1]) {
      P.bolt(g, (i * cx) / 3.2, s * (cy + 0.06), zf, 0.007);
      P.bolt(g, s * (cx + 0.06), (i * cy) / 3.2, zf, 0.007);
    }
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      g.at(M(T(a * (cx + 0.09), b * (cy + 0.09), zf - 0.03), S(a, b, 1)), () => P.gusset(g, 'mach', 0.08, 0.08, 0.02));
  for (const s of [-1, 1])
    for (const y of [-0.3, 0.3])
      l2keep(() => {
        g.box('machD', 0.05, 0.1, 0.03, s * (cx + 0.05), y, zf + 0.012, 0.005);
        g.c('chrome', 'y', 0.01, 0.12, s * (cx + 0.05), y, zf + 0.03, 8);
      });
  for (const s of [-1, 1])
    for (const k of [-0.25, 0.25])
      g.box('anod', 0.02, 0.03, zf - back - 0.1, s * (cx + t + 0.01), k, (back + zf) / 2 - 0.03, 0.004);
  P.label(g, o.key || 'berth', 0, cy + 0.055, zf + 0.004, 0.2);
  K.detail(g, 'berths', () => DT.housing(g, c, zf, !o.trim));
}

export function satellite(g, r, v = 0) {
  const sx = 0.27,
    sy = 0.33,
    sz = 0.27,
    skin = ['foil', 'silver', 'foil'][v % 3];
  g.box(skin, sx * 2, sy * 2 - 0.06, sz * 2, 0, -0.02, 0, 0.03);
  for (const s of [-1, 1])
    g.box(v === 1 ? 'darkG' : 'white', sx * 2 + 0.03, 0.035, sz * 2 + 0.03, 0, s * (sy - 0.02) - 0.02, 0, 0.006);
  for (const a of [-1, 1])
    for (const b of [-1, 1]) g.box('anod', 0.035, sy * 2 - 0.04, 0.035, a * sx, -0.02, b * sz, 0.005);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++)
      g.box(k ? 'solar' : 'carbon', 0.016, 0.44, 0.5, s * (sx + 0.03 + k * 0.025), -0.08, 0, 0.003);
    P.handrail(g, [s * 0.36, 0.2, -0.08], [s * 0.36, 0.2, 0.08], [s, 0, 0], { off: 0.08, r: 0.014 });
    if (g.hi) for (const z of [-0.15, 0.15]) g.box('mach', 0.06, 0.03, 0.05, s * (sx + 0.04), -0.3, z, 0.004);
  }
  if (v === 2) g.box('solar', 0.44, 0.5, 0.012, 0, -0.02, sz + 0.008, 0.003);
  else {
    g.box('panel', 0.26, 0.22, 0.015, -0.06, 0.06, sz + 0.008, 0.004);
    g.box('dark', 0.12, 0.3, 0.02, 0.16, -0.04, sz + 0.01, 0.004);
    if (g.hi) {
      P.label(g, 'data', -0.06, 0.08, sz + 0.017, 0.12);
      P.label(g, 'tag', -0.06, -0.14, sz + 0.004, 0.2);
      g.c('mach', 'z', 0.04, 0.05, -0.12, -0.22, sz + 0.02, 16);
      g.c('glass', 'z', 0.03, 0.052, -0.12, -0.22, sz + 0.021, 16);
    }
  }
  g.at(T(0, -sy - 0.02, 0), () => g.ring('mach', 0.16, 0.2, -0.06, 0, 32));
  g.at(T(0.04, sy - 0.02, 0.02), () => {
    g.cyl('anod', 0.03, 0, 0.05, 12);
    g.lathe(
      'white',
      [
        [0.02, 0.04],
        [0.1, 0.055],
        [0.17, 0.1],
        [0.165, 0.108],
        [0.1, 0.065],
        [0, 0.05],
      ],
      28,
      { noEdge: true },
    );
    g.cyl('machD', 0.008, 0.05, 0.12, 6);
  });
  if (g.hi) {
    g.at(M(T(-0.17, sy - 0.02, -0.12), RX(-0.4)), () => g.cyl('dark', 0.035, 0, 0.1, 14, { r1: 0.05 }));
    g.cyl('gold', 0.012, sy - 0.02, sy + 0.06, 8);
  }
}
function stowedBerth(g, r, i, own) {
  const c = [0.47, 0.52, 0.42],
    zf = 0.3;
  housing(g, c, zf, { key: 'berth' + (i + 2), trim: 'yellow' });
  for (const s of [-1, 1]) {
    g.box('liner', 0.1, 0.4, 0.6, s * 0.42, -0.1, -0.08, 0.04);
    g.box('liner', 0.6, 0.12, 0.6, 0, s * 0.46 - (s > 0 ? -0.03 : 0.02), -0.08, 0.04);
  }
  if (own) g.to(0, 0, -0.05, () => satellite(g, r, i));
  for (const y of [-0.22]) {
    g.strap(
      'webO',
      [
        [-0.52, y, zf + 0.01],
        [-0.4, y, zf + 0.02],
        [0.4, y, zf + 0.02],
        [0.52, y, zf + 0.01],
      ],
      0.045,
      Z,
      0.005,
    );
    g.at(T(0.2, y, zf + 0.024), () => P.buckle(g, 0.045));
  }
  if (g.hi) g.box('ledG', 0.03, 0.012, 0.006, 0.35, c[1] + 0.055, zf + 0.003, 0);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      g.beam(
        'steelD',
        [a * 0.5, b * 0.55, -0.45],
        [a * 0.62, b * 0.62, g.wallZ(a * 0.62, b * 0.62, -0.78)],
        0.06,
        0.06,
      );
  K.detail(g, 'berths', () => DT.stowed(g));
}

function grab(g, H, up, off, r = 0.018) {
  const d = norm(H.dir),
    a = madd(H.at, d, -H.len / 2),
    b = madd(H.at, d, H.len / 2);
  K.plain(g, () => P.handrail(g, a, b, up, { off, r: H.r || r, span: 5 }));
  return [a, b];
}
export const EXTRA_BERTHS = [
  [114, 3.72, 2.745],
  [50, 3.72, 2.745],
  [222, 3.72, 2.745],
];
export function fixtures(g, L, F, lights) {
  try {
    return build(g, L, F, lights);
  } finally {
    K.release(g);
  }
}
function build(g, L, F, lights) {
  const r = rng(21),
    skip = F.skip || new Set();
  const B = L.berth,
    c = B.cavity || [0.55, 0.58, 0.5];
  const BM = frameZ(B.out, Y, B.at);
  const zf = c[2] - 0.04;
  const wallZ = -(FR - len([B.at[0], 0, B.at[2]]));
  let st;
  g.at(BM, () => {
    housing(g, c, zf, { key: 'berth' });
    const ox = c[0] + 0.09,
      oy = c[1] + 0.09;
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const wz = g.wallZ(a * (ox + 0.15), b * (oy + 0.15), wallZ - 0.12);
        g.beam(
          'steelD',
          [a * (ox - 0.03), b * (oy - 0.03), Math.max(-c[2] - 0.05, wz + 0.15)],
          [a * (ox + 0.15), b * (oy + 0.15), wz],
          0.07,
          0.07,
        );
        g.box('steel', 0.16, 0.16, 0.02, a * (ox + 0.15), b * (oy + 0.15), wz + 0.03, 0.004);
      }
    if (g.hi) {
      for (const s of [-1, 1]) g.box('lamp', 0.012, 0.3, 0.006, s * (c[0] + 0.06), 0, zf + 0.003, 0);
      g.box('ledA', 0.04, 0.014, 0.006, 0.38, c[1] + 0.06, zf + 0.003, 0);
      for (const s of [-1])
        g.at(M(T(s * ox, 0.42, zf - 0.02), RY(s * 0.5)), () => {
          g.box('yellow', 0.12, 0.05, 0.025, s * 0.06, 0, 0, 0.006);
          g.c('machD', 'y', 0.02, 0.08, 0, 0, 0, 10);
        });
    }
    K.detail(g, 'berths', () => DT.berthMounts(g, c, zf, wallZ));
    P.cables(
      g,
      [
        [-ox, -0.4, -0.3],
        [-ox - 0.12, -0.5, -0.3],
        [-ox - 0.15, -0.75, -0.35],
        [-0.6, -oy - 0.2, -0.4],
      ],
      [0, 0, 1],
      { r, n: 6, mats: ['cableW', 'braidW', 'cable', 'cableO'] },
    );
    st = K.plain(g, () => station(g, r, ox, oy, wallZ, zf));
  });
  lights.push({
    position: xp(BM, st.light),
    target: xp(BM, st.aim),
    cone: 1.2,
    color: [0.45, 0.43, 0.4],
    range: 3,
    radius: 0.15,
  });
  const BH = F.berthHold || B.hold;
  if (BH && !skip.has('berthHold')) {
    const up = mul(radial(BH.at), -1);
    const [a, b] = grab(g, BH, up, 0.16);
    const d = norm(BH.dir);
    const A2 = madd(madd(a, up, -0.17), d, -0.08),
      B2 = madd(madd(b, up, -0.17), d, 0.08);
    g.beam('mach', A2, B2, 0.06, 0.03, up);
    for (const p of [A2, B2]) {
      g.beam('anod', p, toWall(p, FR + 0.1), 0.04, 0.04, d);
    }
    K.detail(g, 'rails', () => DT.grabBar(g, a, b, up, d, A2, B2, (p) => toWall(p, FR + 0.1)));
  }
  EXTRA_BERTHS.forEach(([a, rr, y], i) => g.at(wall(a, rr, y), () => stowedBerth(g, r, i, !F.softSat)));
  const R = F.rail || L.rail;
  if (R && !skip.has('rail'))
    L2F.rails(g, 'rail', () => {
      const mid = lerp3(R.a, R.b, 0.5),
        up = mul(radial(mid), -1),
        d = norm(sub(R.b, R.a));
      l2tag('bar', () => g.rod('railY', R.a, R.b, R.r || 0.018, 16));
      {
        const n = Math.max(1, Math.round(dist(R.a, R.b) / 1.2)),
          rr = R.r || 0.018;
        for (let i = 0; i <= n; i++) {
          const p = lerp3(R.a, R.b, i / n);
          g.rod('anod', madd(p, up, -0.13), madd(p, up, -rr * 0.5), 0.011, 10);
          g.box('anod', 0.05, 0.05, 0.05, ...madd(p, up, -0.12), 0.005);
        }
        for (const p of [R.a, R.b]) K.plain(g, () => g.ball('railY', p, rr, 12));
      }
      const a = madd(madd(R.a, up, -0.15), d, -0.1),
        b = madd(madd(R.b, up, -0.15), d, 0.1);
      P.ext(g, a, b, 0.05, up, 'machD');
      const n = Math.max(2, Math.round(dist(a, b) / 1.2));
      for (let i = 0; i <= n; i++) {
        const p = lerp3(a, b, i / n),
          side = norm(cross(d, up));
        for (const s of [-1, 1]) g.beam('steelD', p, toWall(madd(p, side, s * 0.2), FR + 0.08), 0.03, 0.03, d);
      }
      K.detail(g, 'rails', () => DT.rail(g, R, up, d, a, b, toWall));
    });
  const PD = F.pad || L.pad;
  if (PD && !skip.has('pad')) {
    const n = norm(PD.normal),
      m = frameZ(n, F.padToe || Y, PD.at);
    const pw = 1.0,
      ph = 0.76,
      oy = -0.12,
      ox = 0.04;
    g.at(M(m, T(ox, oy, 0)), () => {
      const nc = K.live(g) ? 8 : 4;
      g.plate('greyL', rrect(pw, ph, 0.1, nc), -0.07, -0.02, 0.012);
      g.plate('yellow', rrect(pw, ph, 0.1, nc), -0.03, 0, 0.008);
      g.plate('tread', rrect(pw - 0.13, ph - 0.13, 0.05, nc), -0.01, 0.003);
      for (const s of [-1, 1]) {
        g.plate('rubber', rrect(0.15, 0.32, 0.06, nc, s * 0.14 - ox, -oy + 0.02), 0, 0.005);
        if (g.hi)
          for (let i = -3; i <= 3; i++)
            g.box('rubberG', 0.11, 0.014, 0.004, s * 0.14 - ox, -oy + 0.02 + i * 0.04, 0.006, 0);
      }
      for (const s of [-1, 1]) {
        g.box('haz', 0.035, ph - 0.22, 0.006, s * (pw / 2 - 0.033), 0, 0.002, 0);
        g.box('haz', pw - 0.22, 0.035, 0.006, 0, s * (ph / 2 - 0.033), 0.002, 0);
      }
      for (const s of [-1, 1]) g.box('rubberG', 0.025, 0.36, 0.004, s * 0.32, 0.05, 0.005, 0);
      if (g.hi) P.label(g, 'push', 0, -0.2, 0.006, 0.36);
      for (const x of [-0.25, 0, 0.25]) g.box('machD', 0.03, ph - 0.12, 0.06, x * 1.4, 0, -0.1, 0.005);
      g.box('machD', pw - 0.14, 0.03, 0.06, 0, 0, -0.1, 0.005);
      if (g.hi) {
        P.bolts4(g, pw - 0.24, ph - 0.24, 0.003, 0.012);
      }
      K.detail(g, 'pad', () => DT.padFace(g, pw, ph, ox, oy));
    });
    const hub = xp(m, [0, oy, -0.16]),
      out = radial(hub),
      side = norm(cross(Y, out));
    g.at(frameY(n, hub), () => {
      g.cyl('machD', 0.13, -0.04, 0.1, 24);
      g.cyl('yellow', 0.135, 0.0, 0.03, 24, { ch: 0 });
    });
    const roof = B.at[1] + c[1] + 0.12;
    const base = toWall(add(hub, mul(n, -0.9)), FR + 0.06);
    const y0 = Math.max(roof + 0.05, base[1] - 0.45),
      y1 = Math.min(L.bay.y1 - 0.3, Math.max(y0 + 0.9, base[1] + 0.7));
    const corner = (a, y) => toWall(madd([base[0], y, base[2]], side, a * 0.7), FR + 0.02);
    const C4 = [corner(-1, y0), corner(1, y0), corner(-1, y1), corner(1, y1)];
    for (const [i, j] of [
      [0, 1],
      [2, 3],
      [0, 2],
      [1, 3],
    ])
      g.beam('greyL', C4[i], C4[j], 0.08, 0.08, out);
    const knee = lerp3(hub, lerp3(C4[0], C4[3], 0.5), 0.35);
    g.rod('greyL', hub, knee, 0.07, 18);
    g.ball('machD', knee, 0.1, 18);
    C4.forEach((q, i) => {
      g.rod('greyL', knee, q, 0.04, 14);
      g.rod('yellow', lerp3(knee, q, 0.12), lerp3(knee, q, 0.22), 0.046, 14);
      g.box('machD', 0.14, 0.14, 0.14, ...q, 0.015);
    });
    const ties = [],
      props = [];
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const p = xp(m, [ox + a * 0.38, oy + b * 0.26, -0.08]);
      const q = C4.reduce((u, v) => (dist(v, p) < dist(u, p) ? v : u));
      g.rod('greyL', p, q, 0.03, 12);
      g.ball('machD', p, 0.045, 12);
      ties.push([p, q]);
    }
    const bl = (p) => {
      const d = sub(p, B.at);
      return [0, 1, 2].map((i) => dot(d, BM.slice(i * 4, i * 4 + 3)));
    };
    const kl = bl(knee);
    if (kl[1] > c[1] && kl[1] < c[1] + 1.2 && Math.abs(kl[0]) < c[0] + 0.5)
      for (const s of [-1, 1]) {
        const q = xp(BM, [clamp(kl[0] + s * 0.3, -c[0], c[0]), c[1] + 0.05, clamp(kl[2], -c[2] + 0.1, zf - 0.15)]);
        g.rod('greyL', knee, q, 0.03, 12);
        g.ball('machD', q, 0.05, 12);
        props.push(q);
      }
    K.detail(g, 'pad', () => DT.padTruss(g, n, hub, knee, C4, ties, props));
    F.padZone = [azOf(base), 12, y0 - 0.3, y1 + 0.15];
    lights.push({
      position: madd(PD.at, n, 0.9),
      target: PD.at,
      cone: 0.9,
      color: [0.35, 0.34, 0.32],
      range: 2.2,
      radius: 0.2,
    });
  }
  g.remap = { grey: 'worn' };
  const socks = ['a', 'b']
    .map((k) => {
      const s = F.sockets?.[k];
      return Array.isArray(s) || ArrayBuffer.isView(s) ? Array.from(s) : s?.at || s?.pos || s?.position;
    })
    .filter(Boolean);
  deployer(g, L, r, lights, { lift: F.railLift || 0, socks, sun: F.sun });
  g.remap = null;
  const FT = F.feet || L.feet;
  if (FT && !skip.has('feet')) {
    const up = norm(FT.up || Y),
      D = L.deployer,
      Rl = D.rails;
    let fw = F.stance?.fwd || FT.face || FT.dir || sub(D.seat, FT.at);
    fw = madd(fw, up, -dot(fw, up));
    if (len(fw) < 1e-3) fw = madd(Z, up, -up[2]);
    fw = norm(fw);
    const m = basis(cross(up, fw), up, fw, F.stance?.at || FT.at),
      sp = F.stance?.half || 0.14;
    g.at(m, () => {
      g.at(RX(-PI / 2), () =>
        K.live(g)
          ? footPlate(g, K.hm('footPlate', 'gold'), sp)
          : g.plate(K.hm('footPlate', 'gold'), rrect(0.62, 0.44, 0.08, 4, 0, -0.05), -0.035, 0, 0.006),
      );
      for (const s of [-1, 1]) {
        const x = s * sp;
        g.box(K.hm('gripPad', 'rubber'), 0.13, 0.004, 0.3, x, 0.001, 0.05, 0);
        K.plain(g, () =>
          g.pipe(
            K.hm('toeBar', 'gold'),
            [
              [x - 0.085, 0, 0.15],
              [x - 0.085, 0.115, 0.16],
              [x + 0.085, 0.115, 0.16],
              [x + 0.085, 0, 0.15],
            ],
            0.011,
            0.03,
            10,
          ),
        );
        for (const k of [-1, 1]) g.box('machD', 0.02, 0.05, 0.07, x + k * 0.085, 0.025, -0.07, 0.005);
        g.box('machD', 0.15, 0.04, 0.02, x, 0.02, -0.13, 0.005);
      }
      K.smooth(g, 1.6, () => {
        g.cyl('machD', 0.12, -0.1, -0.035, 24);
        g.cyl('anod', 0.08, -0.16, -0.1, 20);
      });
      if (g.hi) {
        for (const s of [-1, 1]) g.box('machD', 0.06, 0.03, 0.1, s * 0.33, -0.02, 0.05, 0.008);
        g.c('machD', 'x', 0.04, 0.05, 0.15, -0.07, 0, 14);
        g.at(M(T(0, 0.002, 0.25), RX(-PI / 2)), () => P.label(g, 'feet', 0, 0, 0, 0.14));
      }
      K.detail(g, 'feet', () => DT.feet(g, sp));
    });
    const hub = xp(m, [0, -0.16, 0]);
    const [x0, x1] = [...Rl.x].sort((a, b) => a - b),
      s = hub[0] < (x0 + x1) / 2 ? -1 : 1,
      rx = s < 0 ? x0 : x1;
    const top = Rl.y + (F.railLift || 0),
      za = Rl.z0 + 0.15,
      zb = Rl.z1 - 0.5;
    const sx = rx + s * 0.14,
      sy = clamp(hub[1] - 0.25, 0.45, top - 0.32);
    let zc = clamp(hub[2], za, zb);
    for (const q of socks)
      if (Math.abs(q[0] - rx) < 0.6 && Math.abs(q[2] - zc) < 0.45)
        zc = clamp(q[2] + (zc < q[2] + 0.2 ? -0.45 : 0.45), za, zb);
    const mount = [sx, sy, zc];
    let elbow = madd(hub, up, -0.12);
    const under = (p) => dot(sub(p, hub), up);
    for (let k = 0; k < 12; k++) {
      let bad = false;
      for (let t = 0.05; t < 1; t += 0.05) {
        const p = lerp3(elbow, mount, t),
          w = sub(p, hub);
        if (under(p) > 0.02 && len(madd(w, up, -dot(w, up))) < 0.5) {
          bad = true;
          break;
        }
      }
      if (!bad) break;
      elbow = madd(elbow, up, -0.06);
    }
    elbow = [elbow[0], Math.max(0.25, elbow[1]), elbow[2]];
    if ((elbow[0] - rx) * s < 0.2) elbow = [rx + s * 0.2, Math.max(elbow[1], top + 0.12), elbow[2]];
    L2F.support(g, 'arm', () => {
      g.ball('machD', hub, 0.075, 16);
      g.rod('anod', hub, elbow, 0.045, K.live(g) ? 28 : 16);
      g.ball('machD', elbow, 0.07, 16);
      const bl = dist(elbow, mount);
      g.rod('anod', elbow, mount, 0.045, K.live(g) ? 28 : 16);
      g.rod(
        'machD',
        lerp3(elbow, mount, 0.35),
        lerp3(elbow, mount, Math.min(0.6, 0.35 + 0.12 / Math.max(bl, 0.2))),
        0.062,
        16,
      );
      if (bl > 0.7) {
        g.rod('grey', lerp3(elbow, mount, 0.55), mount, 0.06, 16);
        g.rod('yellow', lerp3(elbow, mount, 0.53), lerp3(elbow, mount, 0.56), 0.064, 16);
      }
      g.box('machD', 0.14, 0.2, 0.2, ...mount, 0.01);
      g.beam('grey', [rx, sy, zc], mount, 0.12, 0.14);
      g.beam('grey', [rx, sy, zc], [rx, top - 0.18, zc], 0.07, 0.07, X);
      g.beam('grey', [rx, 0.28, zc], [rx, sy, zc], 0.06, 0.06, X);
      const mid = bl > 0.6 ? lerp3(elbow, mount, 0.3) : elbow;
      let foot = [lerp(mid[0], rx, 0.35), 0.04, mid[2]];
      if ((foot[0] - rx) * s < 0.3) foot[0] = rx + s * 0.3;
      const fr = Math.hypot(foot[0], foot[2]);
      if (fr > 3.9) foot = [(foot[0] * 3.9) / fr, 0.04, (foot[2] * 3.9) / fr];
      g.rod('steel', mid, foot, 0.04, K.live(g) ? 24 : 12);
      g.ball('machD', mid, 0.06, 12);
      g.box('steelD', 0.24, 0.03, 0.24, foot[0], 0.015, foot[2], 0.005);
      g.rod('steel', lerp3(mid, foot, 0.5), [rx, 0.3, zc], 0.03, 10);
      const z2 = clamp(zc + (zc - 0.7 > za ? -0.7 : 0.7), za, zb);
      g.rod('steel', mid, [rx + s * 0.06, 0.3, z2], 0.028, 10);
      g.box('machD', 0.1, 0.1, 0.12, rx + s * 0.05, 0.3, z2, 0.008);
      if (mid[1] > 1.5) g.rod('steel', lerp3(elbow, mount, 0.65), lerp3(mid, foot, 0.6), 0.022, 10);
      K.detail(g, 'feet', () => {
        const Q = { hub, elbow, mount, mid, foot, up, rx, s, sy, zc, z2, top, bl };
        DT.feetArm(g, Q);
        DF.armJoints(g, Q);
      });
      F.feetFoot = foot;
    });
    const an = F.tetherB || add(FT.at, [-0.25, 0.15, -0.3]);
    {
      const lo = [an[0], Math.max(0.15, Math.min(elbow[1], an[1]) - 0.2), an[2]];
      if (dist(an, elbow) > 0.9) {
        const b0 = [rx + s * 0.06, 0.9, clamp(an[2], za, zb)],
          b1 = [an[0], an[1] - 0.35, an[2]];
        g.pipe('anod', [b0, b1, madd(an, Y, -0.03)], 0.02, 0.08, 10);
        g.rod('steel', lerp3(b0, b1, 0.7), [b0[0], 0.3, b0[2]], 0.015, 8);
        g.box('machD', 0.08, 0.1, 0.1, ...b0, 0.008);
      } else g.pipe('anod', [elbow, lo, madd(an, Y, -0.03)], 0.018, 0.06, 10);
    }
    {
      const lo = [an[0], Math.max(0.15, Math.min(elbow[1], an[1]) - 0.2), an[2]];
      K.detail(g, 'feet', () =>
        DT.tetherPost(
          g,
          an,
          dist(an, elbow) > 0.9
            ? [
                [rx + s * 0.06, 0.9, clamp(an[2], za, zb)],
                [an[0], an[1] - 0.35, an[2]],
              ]
            : [elbow, lo],
        ),
      );
    }
    g.at(M(T(an), RX(PI / 2)), () => K.plain(g, () => g.torus('mach', 0.03, 0.007, 16, 6)));
  }
  const H = F.hold || L.hold;
  if (H && !skip.has('hold')) {
    const D = L.deployer,
      rr = H.r || 0.018;
    const MP = mastPath(H, D, F.limbs || [add(H.at, [0.4, 0.1, 0.5]), add(H.at, [0, 0.4, 0])], [F.cam2], socks, F.grip);
    if (MP) {
      const { free, held, path, top, knee, foot, rx, s } = MP;
      K.plain(g, () => {
        g.pipe(K.hm('holdY', 'railY'), [free, held, path[1], top], rr, 0.06, 14);
        g.ball('railY', free, rr, 12);
        g.rod('machD', madd(free, norm(sub(held, free)), 0.02), madd(free, norm(sub(held, free)), 0.05), rr * 1.2, 12);
      });
      L2F.support(g, 'mast', () => {
        g.rod('machD', madd(top, Y, 0.03), lerp3(top, knee, 0.15), 0.026, 14);
        g.sweep(
          'greyL',
          [lerp3(top, knee, 0.1), knee],
          [
            [-0.02, -0.025],
            [0.02, -0.025],
            [0.025, -0.02],
            [0.025, 0.02],
            [0.02, 0.025],
            [-0.02, 0.025],
            [-0.025, 0.02],
            [-0.025, -0.02],
          ],
          { up: Z, scale: (t) => 0.9 + t * 0.4 },
        );
        g.sweep(
          'greyL',
          [knee, foot],
          [
            [-0.02, -0.025],
            [0.02, -0.025],
            [0.025, -0.02],
            [0.025, 0.02],
            [0.02, 0.025],
            [-0.02, 0.025],
            [-0.025, 0.02],
            [-0.025, -0.02],
          ],
          { up: Z, scale: (t) => 1.3 + t * 0.5 },
        );
        g.ball('machD', knee, 0.04, 14);
        const bz = clamp(foot[2] + (foot[2] > knee[2] ? -0.4 : 0.4), D.rails.z0 + 0.1, D.rails.z1 - 0.1);
        const f2 = socks.some((q) => Math.abs(q[0] - rx) < 0.7 && Math.abs(q[2] - bz) < 0.25)
          ? [foot[0], foot[1], clamp(foot[2] * 2 - bz, D.rails.z0 + 0.1, D.rails.z1 - 0.1)]
          : [foot[0], foot[1], bz];
        g.rod('anod', lerp3(knee, foot, 0.45), f2, 0.018, 10);
        for (const f of [foot, f2]) {
          g.box('machD', 0.1, 0.12, 0.12, ...f, 0.01);
          g.c('chrome', 'x', 0.022, 0.13, ...f, 12);
          g.beam('grey', [rx, f[1], f[2]], f, 0.08, 0.1);
          g.beam('grey', [rx, 0.3, f[2]], [rx, D.rails.y - 0.1, f[2]], 0.06, 0.06, X);
        }
        g.beam('grey', foot, f2, 0.06, 0.08);
        K.detail(g, 'mast', () => {
          const Q = { top, knee, foot, f2, rx, s, D };
          DT.mast(g, Q);
          DF.mastJoints(g, Q);
        });
        F.mastZ = [foot[2], f2[2]];
      });
    }
  }
  L2F.rails(g, 'route', () => route(g, L, F));
  const U = { ...L.umbilical, ...(F.umbilical || {}) };
  for (const k of ['a', 'b']) {
    const p = U[k];
    if (!p || skip.has('umbilical') || F.sockets?.[k]) continue;
    const n = norm(add(mul(radial(p), -1), [0, k === 'b' ? 0.5 : 0, 0]));
    g.at(frameZ(n, Y, p), () => socket(g));
    const back = madd(p, n, -0.2);
    if (p[1] < 1.5 && Math.hypot(p[0], p[2]) < 3.2) {
      g.beam('anod', [back[0], 0, back[2]], back, 0.1, 0.1, X);
      g.box('steelD', 0.3, 0.03, 0.3, back[0], 0.015, back[2], 0.005);
      P.cables(g, [add(back, [0.06, 0, 0]), [back[0] + 0.06, 0.3, back[2]], [back[0] + 0.1, 0.03, back[2]]], X, {
        r,
        n: 4,
      });
    } else {
      g.beam('anod', back, toWall(back, FR + 0.1), 0.08, 0.08);
      g.rod('steel', back, toWall(add(back, [0, -0.5, 0]), FR + 0.1), 0.02, 8);
      P.cables(
        g,
        [add(back, [0, 0.05, 0]), add(lerp3(back, toWall(back), 0.5), [0, 0.06, 0]), add(toWall(back), [0, 0.1, 0])],
        Y,
        { r, n: 4 },
      );
    }
  }
}
function socket(g) {
  g.at(RX(PI / 2), () => {
    g.lathe(
      'mach',
      [
        [0, -0.1],
        [0.055, -0.1],
        [0.055, -0.03],
        [0.05, -0.03],
        [0.05, 0],
        [0.03, 0],
        [0.03, -0.02],
        [0, -0.02],
      ],
      20,
    );
    g.cyl('blue', 0.062, -0.08, -0.05, 20);
  });
  g.box('panel', 0.32, 0.36, 0.14, 0, 0.04, -0.16, 0.012);
  if (!g.hi) return;
  P.label(g, 'umb', 0, 0.15, -0.088, 0.24);
  g.box('ledG', 0.02, 0.02, 0.006, 0.1, 0.0, -0.088, 0);
  g.c('red', 'z', 0.025, 0.03, -0.1, -0.07, -0.075, 14);
  g.at(T(0.1, -0.07, -0.09), () => {
    g.c('chrome', 'z', 0.03, 0.02, 0, 0, 0.01, 16);
    g.to(0, 0, 0.021, () => P.disc(g, 'gauge', 0.025));
  });
  P.handrail(g, [-0.2, -0.1, -0.08], [-0.2, 0.18, -0.08], Z, { off: 0.06, r: 0.014 });
}

function deployer(g, L, r, lights, o = {}) {
  return L2F.deployer(g, L, o, () => deployer_(g, L, r, lights, o));
}
function deployer_(g, L, r, lights, o = {}) {
  const D = L.deployer,
    R = D.rails,
    [x0, x1] = [...R.x].sort((a, b) => a - b),
    cx = (x0 + x1) / 2,
    top = R.y + (o.lift || 0),
    z0 = R.z0,
    z1 = R.z1,
    lim = o.lift ? top : top + 0.1;
  const by = top - 0.2;
  const posts = [z0 + 0.12, lerp(z0, z1, 0.36), lerp(z0, z1, 0.68), z1 - 0.45];
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ]) {
    l2keep(() => {
      g.bb('chrome', x - 0.025, top - 0.05, z0, x + 0.025, top, z1, 0.006);
      g.bb('machD', x - 0.015, top - 0.07, z0, x + 0.015, top - 0.05, z1, 0);
    });
    g.bb('grey', x - 0.06, by, z0, x + 0.06, by + 0.025, z1, 0.005);
    g.bb('grey', x - 0.06, top - 0.095, z0, x + 0.06, top - 0.07, z1, 0.005);
    g.bb('darkG', x - 0.012, by + 0.02, z0, x + 0.012, top - 0.09, z1, 0);
    for (let z = z0 + 0.02; z < z1; z += g.hi ? 0.3 : 1)
      g.bb('grey', x - 0.055, by + 0.02, z, x + 0.055, top - 0.09, z + 0.025, 0.003);
    if (g.hi) {
      for (let z = z0 + 0.1; z < z1; z += 0.2)
        for (const k of [-1, 1]) g.at(M(T(x + k * 0.043, top - 0.07, z), RX(-PI / 2)), () => P.bolt(g, 0, 0, 0, 0.006));
      g.bb('haz', x + s * 0.06, by + 0.002, z0 + 0.1, x + s * 0.063, by + 0.024, z1 - 0.1, 0);
      g.bb('machD', x - s * 0.06, top - 0.13, z0 + 0.1, x - s * 0.09, top - 0.1, z1 - 0.1, 0);
      if (s > 0)
        for (let z = z0 + 0.12; z < z1 - 0.1; z += 0.03)
          g.box('mach', 0.03, 0.012, 0.014, x - s * 0.075, top - 0.095, z, 0);
    }
    // end stops
    for (const z of [z0 + 0.03, z1 - 0.03]) {
      g.box('yellow', 0.14, 0.26, 0.06, x, lim - 0.18, z, 0.01);
      g.c('rubber', 'z', 0.03, 0.06, x, lim - 0.08, z + (z < 2 ? 0.05 : -0.05), 12);
    }
    for (const z of posts) {
      g.bb('grey', x - 0.05, 0.03, z - 0.05, x + 0.05, by, z + 0.05, 0.008);
      g.box('steelD', 0.26, 0.03, 0.26, x, 0.015, z, 0.006);
      if (g.hi) {
        g.at(M(T(x, 0.03, z), RX(-PI / 2)), () => P.bolts4(g, 0.19, 0.19, 0, 0.012));
        K.swap(
          g,
          'deployer',
          () => {
            for (let k = 0; k < 4; k++)
              g.at(M(T(x, 0.03, z), RY((k * PI) / 2), T(0.05, 0, 0)), () => P.gusset(g, 'grey', 0.07, 0.15, 0.012));
          },
          () => {},
        );
        K.swap(
          g,
          'deployer',
          () => {
            for (const k of [-1, 1])
              g.at(M(T(x, by, z + k * 0.05), RY((-k * PI) / 2), S(1, -1, 1)), () =>
                P.gusset(g, 'grey', 0.18, 0.18, 0.015),
              );
          },
          () => {},
        );
      }
    }
    g.bb('grey', x - 0.035, 0.25, posts[0], x + 0.035, 0.32, posts[3], 0.006);
    for (let i = 0; i < 3; i++)
      K.swap(
        g,
        'deployer',
        () =>
          g.beam(
            'anod',
            [x, i % 2 ? by - 0.05 : 0.32, posts[i] + 0.05],
            [x, i % 2 ? 0.32 : by - 0.05, posts[i + 1] - 0.05],
            0.04,
            0.05,
            X,
          ),
        () => {},
      );
    for (const z of [posts[0], posts[2]]) {
      const fx = x + s * 0.45;
      K.swap(
        g,
        'deployer',
        () => g.beam('grey', [x, 0.75, z], [fx, 0.03, z], 0.06, 0.06, Z),
        () => {},
      );
      g.box('steelD', 0.2, 0.03, 0.2, fx, 0.015, z, 0.005);
    }
  }
  for (const q of o.socks || []) {
    const s = q[0] < cx ? -1 : 1,
      x = s < 0 ? x0 : x1;
    if (Math.abs(q[0] - x) > 0.7 || q[2] < z0 || q[2] > z1 || q[1] > top + 0.3) continue;
    const cy = q[1] - 0.145,
      z = q[2];
    g.bb('grey', x - s * 0.045, 0.3, z - 0.12, x + s * 0.056, by, z + 0.12, 0.006);
    const uy = Math.max(0.5, cy - 0.62);
    g.at(M(T(x + s * 0.16, uy, z - 0.1), RY((s * PI) / 2)), () => {
      g.box('panelG', 0.3, 0.26, 0.14, 0, 0, -0.07, 0.01);
      if (g.hi) {
        P.label(g, 'umb', 0, 0.06, 0.002, 0.24);
        g.box('ledG', 0.02, 0.02, 0.006, 0.1, -0.07, 0.003, 0);
        g.c('red', 'z', 0.022, 0.025, -0.08, -0.06, 0.012, 12);
        P.bolts4(g, 0.26, 0.22, 0, 0.006);
      }
    });
  }
  for (const z of [...posts, z1 - 0.08])
    g.bb('grey', x0 + 0.05, by + 0.02, z - 0.04, x1 - 0.05, by + 0.1, z + 0.04, 0.006);
  for (const z of posts) g.bb('grey', x0 + 0.05, 0.25, z - 0.035, x1 - 0.05, 0.32, z + 0.035, 0.006);
  K.swap(
    g,
    'deployer',
    () => g.beam('anod', [x0 + 0.05, 0.32, posts[0]], [x1 - 0.05, by, posts[0]], 0.04, 0.05, Z),
    () => {},
  );
  K.swap(
    g,
    'deployer',
    () => g.beam('anod', [x1 - 0.05, 0.32, posts[0]], [x0 + 0.05, by, posts[0]], 0.04, 0.05, Z),
    () => {},
  );
  g.rod('chrome', [cx, by + 0.06, z0 + 0.3], [cx, by + 0.06, z1 - 0.1], 0.022, 14);
  for (const z of [z0 + 0.35, z1 - 0.12]) g.box('machD', 0.14, 0.12, 0.1, cx, by + 0.06, z, 0.01);
  g.box('darkG', 0.26, 0.24, 0.2, cx, by - 0.02, z0 + 0.2, 0.015);
  g.c('machD', 'y', 0.09, 0.36, cx, by - 0.32, z0 + 0.2, 20);
  if (g.hi)
    for (let i = 0; i < 7; i++) g.c('machD', 'y', 0.1, 0.01, cx, by - 0.46 + i * 0.045, z0 + 0.2, 20, { ch: 0 });
  g.bb('anod', x0 + 0.1, by - 0.06, z0 + 0.2, x0 + 0.26, by - 0.05, z1 - 0.5, 0);
  if (g.hi) {
    const zc = D.seat[2];
    for (let z = z0 + 0.4; z < zc + 0.6; z += 0.05) g.box('plasticD', 0.12, 0.04, 0.044, x0 + 0.18, by - 0.03, z, 0);
    for (let i = 0; i <= 6; i++) {
      const a = -PI / 2 + (i / 6) * PI;
      g.at(M(T(x0 + 0.18, by + 0.04 + Math.sin(a) * 0.07, zc + 0.6 + Math.cos(a) * 0.07), RX(-a)), () =>
        g.box('plasticD', 0.12, 0.04, 0.036, 0, 0, 0, 0),
      );
    }
    for (let z = zc; z < zc + 0.6; z += 0.05) g.box('plasticD', 0.12, 0.04, 0.044, x0 + 0.18, by + 0.11, z, 0);
  }
  g.box('perf', x1 - x0 - 0.1, 0.015, posts[2] - posts[0], cx, 0.33, (posts[0] + posts[2]) / 2, 0);
  g.at(M(T(cx + 0.2, 0.62, z0 + 0.45), RY(PI)), () => {
    P.unit(g, 0.6, 0.3, 0.4, { r, kind: 3, mat: 'darkG' });
    g.box('anod', 0.5, 0.14, 0.3, 0, -0.21, -0.2, 0.005);
  });
  g.at(M(T(x1 - 0.08, 0.72, (posts[1] + posts[2]) / 2), RY(PI / 2)), () =>
    P.unit(g, 0.7, 0.4, 0.35, { r, kind: 0, mat: 'panelG' }),
  );
  g.at(M(T(x0 - 0.07, 0.7, (posts[0] + posts[1]) / 2), RY(-PI / 2)), () =>
    P.unit(g, 0.6, 0.36, 0.3, { r, kind: 2, mat: 'panel' }),
  );
  g.to(cx - 0.25, 0.55, (posts[1] + posts[2]) / 2 + 0.0, () => P.hardCase(g, 0.5, 0.4, 0.6, 'plasticG'));
  const side = (x, s, a, b) => {
    let segs = [[a, b]];
    for (const q of o.socks || [])
      if (Math.abs(q[0] - x) < 0.6 && Math.abs(q[1] - by) < 0.6)
        segs = segs.flatMap(([u, v]) => [
          [u, Math.min(v, q[2] - 0.25)],
          [Math.max(u, q[2] + 0.25), v],
        ]);
    for (const [u, v] of segs)
      if (v - u > 0.35) {
        P.handrail(g, [x + s * 0.16, by - 0.02, u], [x + s * 0.16, by - 0.02, v], [s, 0, 0], { off: 0.1, r: 0.018 });
        K.detail(g, 'rails', () =>
          DT.railFeet(g, [x + s * 0.16, by - 0.02, u], [x + s * 0.16, by - 0.02, v], [s, 0, 0], {
            off: 0.1,
            r: 0.018,
            eyes: false,
          }),
        );
      }
  };
  side(x0, -1, z0 + 0.1, z0 + 0.85);
  side(x0, -1, 2.5, 3.4);
  side(x1, 1, z0 + 0.25, z0 + 1.2);
  side(x1, 1, z0 + 1.35, lerp(z0, z1, 0.56) - 0.12);
  if (g.hi) {
    g.at(M(T(cx - 0.35, by - 0.02, z0 + 0.06), RY(PI)), () => {
      g.box('yellow', 0.42, 0.15, 0.012, 0, 0, 0, 0.003);
      P.label(g, 'lift', 0, 0, 0.007, 0.4);
    });
    g.at(M(T(x1 + 0.04, 0.285, 1.3), RY(PI / 2)), () => {
      g.box('dark', 0.3, 0.1, 0.01, 0, 0, 0, 0);
      P.label(g, 'lift', 0, 0, 0.006, 0.28);
    });
    P.cables(
      g,
      [
        [cx, by - 0.5, z0 + 0.2],
        [cx + 0.1, 0.4, z0 + 0.3],
        [cx + 0.4, 0.36, z0 + 0.9],
        [x1 - 0.3, 0.6, 2.3],
      ],
      Y,
      { r, n: 6 },
    );
    P.cables(
      g,
      [
        [cx - 0.1, 0.36, z0 + 0.8],
        [cx - 0.2, 0.1, z0 + 0.2],
        [cx - 0.3, 0.02, z0 - 0.4],
        [-1.6, 0.02, -0.4],
        [-2.6, 0.02, -1.2],
        [-3.4, 0.02, -1.8],
      ],
      Y,
      { r, n: 8, rad: 0.012 },
    );
    for (const x of [x0, x1]) g.box('ledA', 0.04, 0.02, 0.01, x, top - 0.12, z0 - 0.005, 0);
  }
  K.detail(g, 'deployer', () => {
    const Q = { x0, x1, cx, top, z0, z1, lim, by, posts, socks: o.socks, zc: D.seat[2], seat: D.seat, sun: o.sun };
    DT.deployer(g, Q);
    DF.frame(g, Q);
  });
}
