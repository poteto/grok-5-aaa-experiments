import { FONT_PTS, groundH, L } from '../layout.js';
import { Mesh, MATS, X } from './kit.js';
import { Geo, clamp, mix, ss, V, nz3, fb3 } from './ground-font-geo.js';
import { body, D, APSE, apseZ, CPOS } from './ground-font-body.js';
import {
  B,
  waterR,
  basinSpan,
  angles,
  bowlInside,
  kerb,
  outline,
  waterDepth,
  FOCUS,
  brackets,
} from './ground-font-basin.js';
import {
  OVERFLOW,
  WEEPS,
  overflowSpan,
  WEEP_SHAPE,
  overflowSpecimens,
  buildOverflow,
  notchW,
} from './ground-font-overflow.js';
import { mask, nozzle, MOUTH } from './ground-font-mask.js';
import { weather, comb } from './ground-font-weather.js';
const O0 = FONT_PTS.at(0, 0, 0),
  F1 = V.sub(FONT_PTS.at(1, 0, 0), O0),
  S1 = V.sub(FONT_PTS.at(0, 0, 1), O0);
const XF = X.basis(V.mul(S1, -1), [0, 1, 0], F1, O0);
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const W3 = (p) => X.apply(XF, p).map(r4),
  Wd = (p) => X.applyDir(XF, p).map(r4);
const SEEPS = [
  [0.0, MOUTH[1] - 0.33, apseZ(0), 0.07, 1.0, 'spout', 0.7, 1.0],
  [0.72, 0.92, 0.49, 0.07, 0.85, 'leak', 0.85, 0.9],
  [-0.25, 0.66, 0.48, 0.06, 0.6, 'leak', 0.6, 0.0],
  [-0.93, 1.0, 0.2, 0.05, 0.45, 'seep', 0.6, 0.0],
  [-0.22, 1.3, apseZ(0.22), 0.04, 0.45, 'seep', 0.45, 0.3],
  [0.55, 2.5, 0.42, 0.08, 0.35, 'drip', 0.4, 0],
  [-0.6, 2.5, 0.45, 0.07, 0.4, 'drip', 0.5, 0],
];
const LEAN = -0.016;
function lean(x, y, z, kind, out) {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  if (kind === 3 || kind === 4 || kind === 5 || y < D.YS) return;
  const k = ss(D.YS, D.YS + 0.08, y) * LEAN,
    h = y - D.YS;
  out[0] = x + h * k;
  out[1] = y - x * k;
  out[2] = z + h * k * -0.3;
}
const norm3 = V.norm;
function assemble() {
  const g = new Geo(1871);
  const top = body(g);
  mask(g);
  g.mark('basin');
  g.kind = 4;
  g.stone();
  const [a0, a1] = overflowSpan();
  basinSpan(g, angles(-B.end, a0), WEEP_SHAPE);
  basinSpan(g, angles(a1, B.end), WEEP_SHAPE);
  buildOverflow(g);
  bowlInside(g, APSE);
  g.kind = 7;
  kerb(g, APSE, D.YP);
  brackets(g);
  g.mark('');
  {
    const d = g.m.d;
    for (let i = 0; i < g.m.n; i++) {
      const o = i * 20;
      if (d[o + 10] !== 4 || d[o + 1] < 0.9) continue;
      const a = Math.atan2(d[o], d[o + 2] - B.zc);
      let w = notchW(a, OVERFLOW);
      for (const N of WEEPS) w = Math.max(w, notchW(a, N));
      d[o + 16] = Math.min(1, w * 3);
    }
  }
  const GN = 20,
    gl = new Float32Array((GN + 1) ** 2);
  for (let j = 0; j <= GN; j++)
    for (let i = 0; i <= GN; i++) {
      const p = X.apply(XF, [(i / GN) * 3 - 1.5, 0, (j / GN) * 3 - 1.5]);
      gl[j * (GN + 1) + i] = groundH(p[0], p[2]);
    }
  const ground = (x, z) =>
    gl[clamp(Math.round(((z + 1.5) / 3) * GN), 0, GN) * (GN + 1) + clamp(Math.round(((x + 1.5) / 3) * GN), 0, GN)];
  const pp = V.sub(FONT_PTS.poolHit, O0),
    PX = -V.dot(pp, S1),
    PZ = V.dot(pp, F1);
  const brk = (p, n, r, depth, ax, el = 1) => {
    n = norm3(n);
    const d = g.m.d;
    let best = -1e9,
      at = p;
    for (let i = 0; i < g.m.n; i++) {
      const o = i * 20,
        dx = d[o] - p[0],
        dy = d[o + 1] - p[1],
        dz = d[o + 2] - p[2],
        l2 = dx * dx + dy * dy + dz * dz;
      if (l2 > 0.008 || d[o + 16] > 0.1) continue;
      const s = dx * n[0] + dy * n[1] + dz * n[2] - 6 * l2;
      if (s > best) {
        best = s;
        at = [d[o], d[o + 1], d[o + 2]];
      }
    }
    return { p: at, n, r, depth, ax, el };
  };
  const rimP = (a, dr, y) => {
      const r = waterR(a) + dr;
      return [Math.sin(a) * r, y, B.zc + Math.cos(a) * r];
    },
    tan = (a) => [Math.cos(a), 0, -Math.sin(a)];
  const breaks = [
    brk(rimP(0.3, 0.07, 0.97), [0.25, 0.75, 0.6], 0.06, 0.028, tan(0.3), 1.5),
    brk(rimP(-0.75, 0.07, 0.97), [-0.55, 0.75, 0.55], 0.06, 0.03, tan(-0.75), 1.5),
    brk([-0.2, top - 0.02, 0.57], [-0.15, 0.5, 0.85], 0.05, 0.035, [1, -0.15, 0], 2.0),
    brk([0.22, top - 0.02, 0.57], [0.1, 0.5, 0.85], 0.045, 0.03, [1, 0.15, 0], 2.2),
    brk([0.84, D.YW, 0.34], [0.2, 0.65, 0.75], 0.05, 0.028, [1, 0, 0], 1.8),
    brk([-0.7, D.YW, 0.34], [-0.1, 0.65, 0.75], 0.05, 0.028, [1, 0.2, 0], 1.8),
    brk([-0.975, 0.97, 0.37], [-0.7, 0.55, 0.45], 0.06, 0.03, [0.5, 0, 0.8], 1.5),
  ];
  const zones = [
    ...breaks.map((b) => ({ p: b.p, r: b.r * b.el * 1.05, h: 0.017 })),
    { p: [-0.94, 0.7, 0.2], r: 0.1, sy: 0.4, h: 0.04 },
    ...[1, -1].map((s) => ({ p: [s * 0.36, D.YS - 0.22, D.ZN], r: 0.05, sy: 0.3, h: 0.025 })),
  ];
  const UNDER = [0, MOUTH[1] - 0.22, apseZ(0), 0.065, 1.0, 'spout', 0.7, 1.0];
  const LEDGES = [
    [D.YE + 0.015, 0.42, 1],
    [D.YS - 0.065, 0.36, 0.9],
    [1.245, 0.16, 0.7],
    [D.YW - 0.08, 0.15, 0.75],
    [0.905, 0.5, 0.6],
  ];
  const env = {
    chips: 170,
    rough: { 0: 1, 1: 2.0, 2: 0.55, 3: 0.3, 4: 0.6, 5: 0.55, 6: 0.4, 7: 0.7, 8: 0.2, 9: 0.4 },
    crustDepth: 0.016,
    ground,
    lean,
    breaks,
    zones,
    wild: (x, y, z) => 0.45 + 0.7 * ss(0.4, -0.8, x) + 0.3 * ss(0.2, -0.5, z),
    ledge(x, y, z, u, kind) {
      if (kind === 3 || kind === 4 || kind === 6) return 0;
      let o = 0;
      const ax = Math.abs(x);
      const cx = ax - CPOS[0],
        cz = z - CPOS[1];
      if (y > 1.6 && y < D.YE && cx * cx + cz * cz < 0.0056)
        return 0.85 * comb(Math.atan2(cx, cz) * 0.06, D.YE - 0.15 - y, 0.05, 0.34, 0.55, x > 0 ? 6 : 7);
      for (let i = 0; i < LEDGES.length; i++) {
        const [h, len, k] = LEDGES[i],
          drop = h - y;
        if (drop < -0.03 || drop > len) continue;
        if (
          (i < 2 && ax > 0.6) ||
          (i === 2 && (ax < 0.4 || ax > 0.65 || z < 0.28)) ||
          (i === 3 && ax < 0.62) ||
          (kind === 2 && i !== 1)
        )
          continue;
        o = Math.max(
          o,
          k *
            Math.max(
              comb(
                u,
                drop,
                kind === 2 || (ax < 0.43 && z > 0.42 && i === 1) ? 0.05 : z < 0 ? 0.25 : i === 0 ? 0.09 : 0.11,
                len,
                0.65,
                i + 1,
              ),
              0.4 * ss(0.14, 0, drop) * ss(-0.03, 0, drop),
            ),
        );
      }
      return o;
    },
    water(x, y, z, nx, ny, nz, kind, F) {
      F.touch = ss(0.8, 0.95, y) * ss(1.5, 1.2, y) * ss(-0.1, 0.35, z);
      if (kind === 4) {
        const a = Math.atan2(x, z - B.zc);
        if (F.water > 1.5) {
          F.water = 0.8;
          F.alg = 0.4;
          F.stain = 0.45;
          F.touch = 0;
          return;
        }
        if (y > B.wy - 0.04 && notchW(a, OVERFLOW) > 0.5) F.polish = 1;
        F.crust *= ss(0.64, 0.72, y) * (y > 0.86 ? 0.5 : 0.8);
        const drop = B.wy - y,
          arc = a * 0.75;
        let st = 0.55 * comb(arc, drop - 0.07, 0.16, 0.28, 0.4, 9);
        for (const N of [OVERFLOW, ...WEEPS]) {
          const off = Math.abs(a - N.angle) * 0.75 - N.width / 2,
            big = N === OVERFLOW,
            reach = (big ? 0.12 : 0.05) + drop * (big ? 0.7 : 0.3);
          if (off > reach) continue;
          const s = comb(arc, drop, 0.045, big ? 0.36 : 0.26, 0.85, big ? 11 : 13);
          st = Math.max(
            st,
            (big ? 1.1 : 0.9) *
              (1 - ss(reach * 0.3, reach, off)) *
              Math.max(s, off < 0 ? 0.9 - 0.35 * ss(0.05, big ? 0.34 : 0.22, drop) : 0, 0.4 * F.water),
          );
        }
        st = Math.min(1, st);
        F.water = Math.max(F.water, st * 0.8 * ss(0.5, 0.8, st));
        F.stain = st;
        F.alg = 0.5 * ss(0.3, 0.8, st) * (1 - 0.7 * F.polish);
        return;
      }
      for (const s0 of SEEPS) {
        const s = s0[5] === 'spout' ? UNDER : s0,
          drop = s[1] - y;
        if (drop < -0.08 || drop > s[6]) continue;
        const dx = x - s[0],
          dz = z - s[2];
        if (Math.abs(dx) > 0.4 || Math.abs(dz) > 0.4) continue;
        const sp = s[5] === 'spout',
          wob = 0.1 * (0.3 + drop) * (nz3(y * 3.5, s[0] * 9 + 4, 1.3) - 0.5) + (sp ? 0.06 * drop : 0),
          w = s[3] * (0.7 + drop * 1.5),
          u = drop / s[6];
        const fl = Math.abs(s[0]) > 0.9,
          side = (fl ? dz : dx - (s[0] > 0.7 ? dz * 0.5 : 0)) + wob,
          off = sp ? 0 : Math.abs(fl ? dx : dz);
        if ((sp && (kind === 3 || dz > 0.14)) || off > 0.2) continue;
        const dh = Math.abs(side),
          halo = (1 - ss(w * 0.6, w * 2.6, dh)) * ss(-0.08, 0.05, drop) * (1 - ss(0.7, 1, u));
        let core = 0,
          dep = 0.7 * (1 - ss(0, w, dh)) * ss(0.02, 0.15, drop) * (1 - ss(0.55, 0.9, u));
        for (let k = 0; k < 4; k++) {
          const h = ((k + 1) * 0.618 + Math.abs(s[0]) * 3.7 + s[1]) % 1,
            len = k ? s[6] * (0.45 + 0.6 * h) : s[6] * 1.1,
            t = drop / len;
          if (t > 1) continue;
          const c = (k - 1.5) * s[3] * (0.3 + 1.0 * drop) + s[3] * 0.5 * (nz3(y * 5, k * 7.1, s[0] * 5) - 0.5),
            tw =
              s[3] *
              (k ? 0.55 + 0.3 * h : 0.95) *
              (0.55 + 0.9 * t) *
              Math.sqrt(Math.max(0, 1 - Math.max(0, t - 0.75) ** 2 / 0.0625));
          core = Math.max(core, 1 - ss(tw * 0.2, tw * 1.5 + 1e-4, Math.abs(side - c)));
          dep = Math.max(
            dep,
            (1 - ss(0, tw * 1.5 + 1e-4, Math.abs(side - c))) * ss(0.08 + 0.2 * h, 0.35 + 0.3 * h, t + (k ? 0 : 0.25)),
          );
        }
        core *= ss(-0.02, 0.05, drop);
        F.water = Math.max(F.water, s[4] * core * (1.3 - 0.8 * ss(0.0, 0.3, drop)));
        const st =
          halo > 0
            ? comb(side, drop, sp ? 0.045 : 0.075, s[6] * 1.3, 0.8, 20 + Math.round(s[1] * 7)) *
              Math.min(1, halo * 2.2) *
              (1 - 0.3 * u) *
              (1 - ss(0.85, 1, u))
            : 0;
        F.stain = Math.max(F.stain, Math.min(1, 0.4 + s[4]) * Math.max(halo * 0.25, sp ? 0 : core * 0.6, st));
        F.crust = Math.max(
          F.crust,
          (sp ? 1.1 : kind === 8 ? 0 : 1.5) * s[7] * dep * (sp ? ss(0.12, 0.07, Math.abs(x)) : 1),
        );
        F.alg = Math.max(F.alg, s[4] * Math.max(0.2 * core, 0.6 * st) * ss(0.05, 0.25, drop));
      }
      if (kind === 3 && y < MOUTH[1] - 0.05) {
        const dr = MOUTH[1] - 0.06 - y;
        F.stain =
          Math.max(ss(0.03, 0.01, Math.abs(x)), comb(x, dr, 0.035, 0.4, 1, 31) * ss(0.1, 0.04, Math.abs(x))) *
          ss(-0.01, 0.03, dr);
        F.water = 0.8 * F.stain;
      }
      if (kind === 2 && y < 1.2) {
        F.water = Math.max(F.water, 0.7 * ss(B.wy + 0.06, B.wy, y));
        F.stain = Math.max(F.stain, 0.6 * ss(B.wy + 0.16, B.wy, y));
      }
      if (kind === 7) F.stain = Math.max(F.stain, 0.6 * ss(B.wy + 0.05, B.wy, y));
      if (kind === 8 && z > 0.44 && y < 0.9 && Math.abs(x) < 0.6)
        F.stain = Math.max(F.stain, ss(0.5, 0.15, Math.abs(x - PX)) * 0.5 * comb(x, 0.5 - y, 0.12, 0.3, 0.5, 41));
    },
  };
  weather(g, env);
  const toW = (m) => {
    const w = new Mesh(m.n);
    w.add(m, XF);
    return w.build();
  };
  const w = new Mesh(1400);
  w.col = MATS.water;
  w.xf = XF;
  const O = outline(APSE),
    NR = 7,
    NA = O.length;
  const c = w.v(FOCUS[0], B.wy, FOCUS[1], 0, 1, 0),
    dep = [waterDepth(FOCUS[0], FOCUS[1])];
  for (let j = 1; j <= NR; j++)
    for (let i = 0; i < NA; i++) {
      const t = j / NR,
        p = O[i];
      let x = mix(FOCUS[0], p[0], t),
        z = mix(FOCUS[1], p[1], t);
      dep.push(j === NR ? 0 : waterDepth(x, z));
      if (j === NR) {
        const a = Math.atan2(x, z - B.zc);
        if (i < 96 && z > B.zc) {
          let r = waterR(a) + 0.004 + notchW(a, OVERFLOW) * 0.035;
          for (const N of WEEPS) r += notchW(a, N) * 0.025;
          x = Math.sin(a) * r;
          z = B.zc + Math.cos(a) * r;
        } else {
          const a = O[(i + NA - 1) % NA],
            b = O[(i + 1) % NA],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            l = Math.hypot(dx, dz) || 1;
          x -= (dz / l) * 0.006;
          z += (dx / l) * 0.006;
        }
      }
      w.v(x, B.wy, z, 0, 1, 0);
    }
  const I = (i, j) => 1 + (j - 1) * NA + (i % NA);
  for (let i = 0; i < NA; i++) {
    w.tri(c, I(i, 1), I(i + 1, 1));
    for (let j = 1; j < NR; j++) w.quad(I(i, j), I(i, j + 1), I(i + 1, j + 1), I(i + 1, j));
  }
  const wg = w.build();
  for (let i = 0; i < w.n; i++) {
    wg.uv[i * 2] = wg.position[i * 3];
    wg.uv[i * 2 + 1] = wg.position[i * 3 + 2];
    wg.extra[i * 4] = dep[i];
  }
  const n = spoutMesh();
  return [
    { name: 'ground-fountain', mat: 'stone', geometry: toW(g.m) },
    { name: 'ground-spout', mat: 'metal', geometry: toW(n.m) },
    { name: 'ground-bowl', mat: 'water', geometry: wg, castShadow: false },
  ];
}
function spoutMesh() {
  const n = new Geo(3, 1024);
  nozzle(n);
  n.m.smooth(0, 0);
  const d = n.m.d;
  for (let i = 0; i < n.m.n; i++) {
    const o = i * 20,
      hole = d[o + 8],
      wr = d[o + 9],
      pat = clamp(fb3(d[o] * 40, d[o + 1] * 40, d[o + 2] * 30) * 1.5 - 0.2 - wr * 0.5, 0, 1),
      k = hole ? 0.2 : 1;
    d[o + 8] = mix(0.32, 0.13, pat) * k;
    d[o + 9] = mix(0.22, 0.2, pat) * k;
    d[o + 10] = mix(0.1, 0.15, pat) * k;
    d[o + 11] = hole ? 0.3 : mix(0.7, 1, 1 - pat * 0.5);
    d[o + 13] = hole ? -1 : wr;
    d[o + 15] = hole;
    d[o + 16] = wr;
    d[o + 17] = 0;
    d[o + 18] = hole ? 1 : 0.6;
  }
  return n;
}
const toL = (p) => {
  const q = V.sub(p, O0);
  return [-V.dot(q, S1), p[1], V.dot(q, F1)];
};
function describe(lips, n) {
  let zf = -9;
  const P = [];
  for (let i = 0; i < n.m.n; i++) {
    const p = n.pos(i);
    P.push(p);
    zf = Math.max(zf, p[2]);
  }
  const F = P.filter((p) => p[2] > zf - 1e-5),
    cx = (Math.min(...F.map((p) => p[0])) + Math.max(...F.map((p) => p[0]))) / 2,
    cy = (Math.min(...F.map((p) => p[1])) + Math.max(...F.map((p) => p[1]))) / 2;
  const bore = Math.min(...F.map((p) => Math.hypot(p[0] - cx, p[1] - cy))),
    at = [Math.abs(cx) < 1e-5 ? 0 : cx, cy, zf],
    hit = toL(FONT_PTS.bowlHit),
    ph = toL(FONT_PTS.poolHit);
  const vy = 0.05,
    T = (vy + Math.sqrt(vy * vy + 2 * 9.81 * (cy - B.wy))) / 9.81,
    dir = V.norm([(hit[0] - cx) / T, vy, (hit[2] - zf) / T]);
  const out = outline(APSE)
    .filter((_, i) => i % 2 == 0)
    .map((q) => {
      const p = W3([q[0], B.wy, q[1]]);
      return [p[0], p[2]];
    });
  const main = lips[0],
    drips = [main.drip[0], main.drip[main.drip.length - 1], ...lips.slice(1).map((l) => l.drip[l.drip.length >> 1])];
  const flow = {
    spouts: [{ id: 'spout', at: W3(at), dir: Wd(dir), radius: r4(bore), flow: 1 }],
    basins: [{ id: 'bowl', y: B.wy, outline: out, depth: B.depth }],
    lips: lips.map((l) => ({
      id: l.id,
      kind: l.kind,
      pts: l.pts.map(W3),
      out: l.out.map(Wd),
      depth: l.depth.map(r4),
      flow: l.flow,
    })),
    drips: drips.map(W3),
  };
  const leaks = SEEPS.map((s) => ({ p: W3(s), r: r4(s[3] * 1.5), strength: s[4], kind: s[5] }));
  lips.forEach((l, i) =>
    leaks.push({ p: W3(l.pts[l.pts.length >> 1]), r: i ? 0.06 : 0.15, strength: i ? 0.6 : 1, kind: 'overflow' }),
  );
  leaks.push(
    { p: W3(hit), r: 0.3, strength: 0.8, kind: 'splash' },
    { p: W3([ph[0], L.water, ph[2]]), r: 0.8, strength: 0.8, kind: 'splash' },
  );
  return { flow, leaks, sf: [r4(at[2]), r4(at[1]), r4(-at[0]) + 0] };
}
const DESC = describe(overflowSpecimens(new Geo(1, 16384)), spoutMesh());
export function buildFountain(rng) {
  return assemble();
}
export const FONT_FLOW = DESC.flow;
export { OVERFLOW };
