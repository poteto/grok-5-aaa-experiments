import { D2R, add, sub, madd, dot, cross, dist, norm, lerp, lerp3, clamp, Y, X, azp, frameZ, xp } from './geo.js';
import * as P0 from './props.js';
import { wrap as l2wrap } from './l2-frame-rec.js';
const P = l2wrap(P0);
import * as K from './structure-kit.js';
import { railFeet } from './structure-fix.js';
import * as DR from './structure-route.js';
const azOf = (p) => Math.atan2(p[0], p[2]) / D2R;
const inward = (p) => norm([-p[0], 0, -p[2]]);
const rad = (p) => Math.hypot(p[0], p[2]);
const atR = (p, r) => {
  const d = norm([p[0], 0, p[2]]);
  return [d[0] * r, p[1], d[2] * r];
};
export const ROUTE_R = 3.45;

export const legAz = (L, F) => {
  const R = F.rail || L.rail;
  return azOf(R.a[1] > R.b[1] ? R.b : R.a) - 1.5;
};
export const dropAz = (L) => L.door.az + L.door.half + 18;
export function routePoints(L, F) {
  const H = L.hatch.at,
    R = F.rail || L.rail,
    top = R.a[1] > R.b[1] ? R.a : R.b,
    bot = R.a[1] > R.b[1] ? R.b : R.a;
  const yc = L.bay.y1 - 0.14,
    down = [0, -1, 0];
  const toR = norm([top[0] - H[0], 0, top[2] - H[2]]);
  const h0 = madd([H[0], yc, H[2]], toR, L.hatch.r + 0.5);
  const h1 = [top[0], yc, top[2]];
  const a = legAz(L, F),
    b = dropAz(L),
    yl = 0.14,
    yr = Math.min(1.83, bot[1] - 0.6),
    r0 = clamp(rad(bot), 3.3, 3.6);
  const l0 = azp(a, r0, bot[1] - 0.2),
    l1 = azp(a, r0, yr);
  const n = Math.max(1, Math.round(Math.abs(a - b) / 13));
  const arc = Array.from({ length: n + 1 }, (_, i) => azp(lerp(a, b, i / n), lerp(r0, ROUTE_R, Math.min(1, i)), yr));
  const D = L.deployer.rails,
    rx = Math.max(...D.x);
  const taken = [
    ...(F.mastZ || []),
    ...['a', 'b']
      .map((k) => F.sockets?.[k])
      .map((q) => q?.at || q?.pos || q?.position || q)
      .filter((q) => q && q.length >= 3 && Math.abs(q[0] - rx) < 0.7)
      .map((q) => q[2]),
  ];
  const zs = [0.56, 0.62, 0.5, 0.44, 0.66, 0.12].map((t) => lerp(D.z0, D.z1, t));
  const k1 = azp(b, ROUTE_R, yl),
    k2 = [rx + 0.16, yl, zs.find((z) => taken.every((q) => Math.abs(q - z) > 0.3)) ?? zs[0]];
  const k3 = [k2[0], 1.0, k2[2]];
  return { upper: [h0, h1, add(top, [0, 0.12, 0])], top, bot, leg: [l0, l1], arc, deck: [k1, k2], rise: k3, rx, down };
}

function run(g, a, b, up, o = {}) {
  const L = dist(a, b);
  if (L < 0.15) return;
  const n = Math.max(1, Math.round(L / 0.85)),
    gap = Math.min(0.12, L * 0.1) / L;
  for (let i = 0; i < n; i++) {
    const p = lerp3(a, b, i / n + gap / 2),
      q = lerp3(a, b, (i + 1) / n - gap / 2);
    P.handrail(g, p, q, up, { off: o.off ?? 0.1, r: 0.018, mat: 'railY', span: 1.2 });
    if (K.near(g, p, 6.5))
      K.detail(g, 'rails', () => railFeet(g, p, q, up, { off: o.off ?? 0.1, r: 0.018, span: 1.2, eyes: false }));
  }
}
export function route(g, L, F) {
  const W = routePoints(L, F),
    [h0, h1, h2] = W.upper;
  run(g, h0, h1, W.down, { off: 0.14 });
  const inw = inward(h1);
  g.beam('machD', madd(add(h1, [0, 0.14, 0]), inw, -0.14), madd(W.top, inw, -0.14), 0.05, 0.05, inw);
  g.beam('steelD', madd(h2, inw, -0.14), atR(h2, 4.3), 0.04, 0.04);
  run(g, add(h1, [0, -0.08, 0]), h2, inw, { off: 0.12 });
  const B = L.berth,
    BM = frameZ(B.out, Y, B.at),
    c = B.cavity || [0.55, 0.58, 0.5];
  const mid = lerp3(W.top, W.bot, 0.5),
    side = dot(sub(mid, B.at), [BM[0], BM[1], BM[2]]) < 0 ? -1 : 1;
  const edge = xp(BM, [side * (c[0] + 0.12), -0.2, c[2] - 0.12]);
  const from = [mid[0], edge[1], mid[2]];
  if (dist(from, edge) > 0.3) {
    const up = inward(lerp3(from, edge, 0.5));
    g.beam('machD', madd(from, up, -0.13), madd(edge, up, -0.13), 0.045, 0.045, up);
    g.beam('machD', madd(edge, up, -0.13), xp(BM, [side * (c[0] + 0.05), -0.2, c[2] - 0.25]), 0.045, 0.045);
    run(g, lerp3(from, edge, 0.12), edge, up, { off: 0.11 });
  }
  const OFF = 0.13,
    back = (p) => madd(p, inward(p), -OFF);
  const brace = (p, spread = 0.15, r = 4.32) => {
    const q = back(p),
      sd = norm(cross(Y, inward(p)));
    for (const s of [-1, 1]) g.beam('steelD', q, madd(atR(q, r), sd, s * spread), 0.03, 0.03, Y);
  };
  const [l0, l1] = W.leg,
    u0 = inward(l0);
  g.beam('machD', madd(W.bot, inward(W.bot), -0.15), back(l0), 0.05, 0.05, u0);
  P.ext(g, back(l0), back(l1), 0.05, u0, 'machD');
  const n = Math.max(2, Math.round(dist(l0, l1) / 1.1));
  for (let i = 0; i <= n; i++) brace(lerp3(l0, l1, i / n));
  run(g, l0, l1, u0, { off: 0.11 });
  for (let i = 0; i < W.arc.length - 1; i++) {
    const p = W.arc[i],
      q = W.arc[i + 1],
      u = inward(lerp3(p, q, 0.5));
    P.ext(g, back(p), back(q), 0.05, u, 'machD');
    g.beam('steelD', back(q), atR(q, 4.0), 0.04, 0.04);
    g.box('anod', 0.07, 0.07, 0.07, ...back(q), 0.008);
    run(g, p, q, u, { off: 0.11 });
  }
  const d0 = W.arc[W.arc.length - 1],
    [k1, k2] = W.deck,
    u1 = inward(d0);
  const foot = back(k1);
  P.ext(g, back(d0), [foot[0], 0.02, foot[2]], 0.05, u1, 'machD');
  brace(lerp3(d0, k1, 0.5));
  g.box('steelD', 0.18, 0.03, 0.18, foot[0], 0.015, foot[2], 0.005);
  run(g, d0, add(k1, [0, 0.08, 0]), u1, { off: 0.11 });
  g.beam('track', [k1[0], 0.02, k1[2]], [k2[0], 0.02, k2[2]], 0.1, 0.03, Y);
  run(g, lerp3(k1, k2, 0.05), lerp3(k1, k2, 0.95), Y, { off: 0.12 });
  const px = W.rx + 0.04;
  g.beam('worn', [px, 0.02, k2[2]], [px, 1.2, k2[2]], 0.05, 0.06, X);
  run(g, add(k2, [0, 0.12, 0]), W.rise, X, { off: 0.1 });
  K.detail(g, 'rails', () => DR.route(g, L, W, { from, edge, side, BM, c }));
  F.route = W;
  return W;
}
