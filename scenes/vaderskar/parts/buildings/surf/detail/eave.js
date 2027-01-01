import {
  T,
  RY,
  RX,
  chain,
  clamp,
  lerp,
  makeRng,
  scale3,
  toCol,
  norm,
  sub,
  add,
  mad,
  len,
  spline,
} from '../../core/geo.js';
import { PAL } from '../../core/kit.js';
import { DM, enc } from './ids.js';
import { poly, sweep, extrude, rectP, alongX, alongY, alongZ } from './shape.js';

const RAW = [0.16, 0.12, 0.09];

function bargeP(w, top, t, fine, dbl) {
  const lo = top - w;
  if (!fine)
    return [
      [0, lo],
      [t, lo],
      [t, top],
      [0, top],
    ];
  const c = 0.006;
  return [
    [0, lo + c],
    [c, lo],
    [t - c, lo],
    [t, lo + c],
    [t, top - c],
    [t - c, top],
    [0, top],
  ];
}

export function eave(next, g, I) {
  const { o, r, s, W, L, k, th, over, x0, x1, xa, xb, lod, ends } = I;
  const H = g.house,
    P = H && H.P,
    D = (H && H.dt) || {};
  const R = makeRng((o.seed ?? 7) * 13 + (s > 0 ? 1 : 2));
  const fine = lod === 0,
    kind = o.kind || 'tile';
  const cottage = !P || P.kind === 'cottage';
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.x2 = 0;
  g.ao = 1;
  const hyp = Math.hypot(1, k),
    ol = over * hyp;
  const sag = r.sag || (() => 0);
  const bg = o.barge === null ? null : { mat: 'trim', col: PAL.white, w: 0.2, ...(o.barge || {}) };
  if (bg) {
    g.use(bg.mat, bg.col, 0.55);
    g.age = bg.age ?? o.age ?? g.age;
    for (const e of [0, 1]) {
      if (ends[e]) continue;
      const xe = e ? W : 0,
        sg = e ? 1 : -1,
        top = r.dep + 0.025;
      const at = (y, a, z) => [xe + sg * a, y, z];
      const A = (y0) => (a, z) => y0 + z * k,
        B = (a, z) => L + z * k,
        cap = I.mono ? undefined : 0;
      const bw = bg.w;
      g.x1 = R();
      if (lod >= 2) {
        sweep(g, bargeP(bw, top, 0.03, false), A(-0.04), B, at, { caps: 0, skip: [3] });
        continue;
      }
      const shaped = D.tail && fine;
      const main = bargeP(bw, top, 0.03, fine);
      if (shaped) {
        const y0 = -0.04,
          lo = top - bw,
          cutL = 0.16;
        sweep(g, main, A(y0 + cutL), B, at, { caps: false, skip: [6] });
        const out = [
          [y0 + cutL + 0.001, lo],
          [y0 + cutL + 0.001, top],
          [y0 + top * k, top],
          [y0 + (top - bw * 0.45) * k, top - bw * 0.45],
        ];
        for (let i = 1; i <= 5; i++) {
          const t = ((i / 5) * Math.PI) / 2;
          const zz = top - bw * 0.45 - Math.sin(t) * bw * 0.55;
          out.push([y0 + zz * k + (1 - Math.cos(t)) * cutL * 0.8 + 0.02, zz]);
        }
        extrude(g, out, 0, 0.03, (a, y, z) => [xe + sg * a, y, z], { grain: 0 });
      } else sweep(g, main, A(-0.04), B, at, { caps: cap, skip: [main.length - 1] });
      if (top - bw < -th)
        poly(
          g,
          [
            [xe, -0.04 + (top - bw) * k, top - bw],
            [xe, L + (top - bw) * k, top - bw],
            [xe, L - th * k, -th],
            [xe, -0.04 - th * k, -th],
          ],
          [-sg, 0, 0],
          (q) => [q[1], q[2]],
          [0.8, 0.8, 0.6, 0.6],
        );
      if (bg.double) {
        g.x1 = R();
        const w2 = bw * 0.5,
          t2 = top + 0.012;
        const S2 = fine
          ? [
              [0.03, t2 - w2],
              [0.048, t2 - w2],
              [0.056, t2 - w2 + 0.01],
              [0.056, t2 - 0.006],
              [0.05, t2],
              [0.0, t2],
              [0.0, top],
              [0.03, top],
            ]
          : [
              [0.03, t2 - w2],
              [0.055, t2 - w2],
              [0.055, t2],
              [0.0, t2],
            ];
        sweep(g, S2, A(-0.05), B, at, { caps: cap, ao: fine ? [0.6, 0.9, 1, 1, 1, 1, 1, 0.6] : [0.65, 1, 1, 1] });
      } else if (fine && D.mould) {
        g.x1 = R();
        sweep(
          g,
          [
            [0.03, top - 0.05],
            [0.04, top - 0.045],
            [0.046, top - 0.03],
            [0.046, top],
            [0.03, top],
          ],
          A(-0.04),
          B,
          at,
          { caps: 0, skip: [4], ao: [0.6, 0.9, 1, 1] },
        );
      }
      if (fine && kind !== 'tile') {
        g.x1 = R();
        sweep(g, rectP(-0.1, 0.045, top, top + 0.022, 0.005), A(-0.05), B, at, { caps: 0 });
      }
      if (D.apex && s > 0 && fine && cottage && !I.mono) {
        const zA = top - bw,
          yA = L + zA * k;
        const dn = [0, (-1 / hyp) * k, -1 / hyp];
        const hz = [1 / hyp, -k / hyp];
        const Q = (h, d) => [yA + hz[0] * h + dn[1] * d, zA + hz[1] * h + dn[2] * d];
        const span = 0.16,
          rise = span * k;
        const out = [
          Q(-span, rise - 0.02),
          Q(0, -0.03),
          Q(span, rise - 0.02),
          Q(span * 0.75, rise * 0.75 + 0.05),
          Q(0.04, 0.1),
          Q(0, 0.06),
          Q(-0.04, 0.1),
          Q(-span * 0.75, rise * 0.75 + 0.05),
        ];
        g.x1 = R();
        extrude(g, out, 0.004, 0.026, (a, y, z) => [xe + sg * a, y, z], { grain: 0 });
      }
    }
  }
  const fa = o.fascia === undefined ? bg : o.fascia;
  const segs = o.sag && lod < 2 ? Math.max(1, Math.ceil(W / 1.5)) : 1;
  const atF = (x, y, z) => [x, y, z + sag(x, 0)];
  if (fa) {
    g.use(fa.mat || 'trim', fa.col || PAL.white, 0.55);
    g.x1 = R();
    const lo = -th - 0.06;
    const S = fine
      ? [
          [0.005, lo],
          [-0.02, lo],
          [-0.027, lo + 0.007],
          [-0.027, -0.035],
          [-0.04, -0.028],
          [-0.04, 0.0],
          [0.005, 0.0],
        ]
      : [
          [0.005, lo],
          [-0.027, lo],
          [-0.027, 0],
          [0.005, 0],
        ];
    sweep(g, S, 0, W, atF, { segs, skip: [S.length - 1], ao: fine ? [0.6, 0.9, 1, 0.7, 1, 1] : [0.65, 1, 1] });
  } else {
    g.use('wood', [0.14, 0.11, 0.08], 0.85);
    g.x1 = R();
    sweep(
      g,
      [
        [0.01, -th],
        [-0.012, -th],
        [-0.012, 0],
        [0.01, 0],
      ],
      0,
      W,
      atF,
      { segs, skip: [3] },
    );
  }
  if (lod >= 2) return;
  const un = o.under || {},
    um = un.mat || 'wood',
    uc = toCol(un.col || RAW);
  g.use(um, uc, 0.85);
  g.age = o.age ?? g.age;
  const nb = Math.max(1, Math.round(ol / 0.12)),
    bp = ol / nb;
  if (over > 0.08) {
    const nS = fine ? nb : 1,
      pp = ol / nS;
    for (let i = 0; i < nS; i++) {
      const a = i * pp,
        b = a + pp;
      g.x1 = R();
      const aoA = lerp(0.75, 0.4, a / ol),
        aoB = lerp(0.75, 0.4, b / ol),
        zz = -th - 0.006 - (fine ? R() * 0.004 : 0);
      g.ext = pp / 2;
      const base = g.nv;
      for (let j = 0; j <= segs; j++) {
        const x = (W * j) / segs,
          d = sag(x, 0);
        g.ao = aoA;
        g.vert(x, a + 0.004, zz + d, 0, 0, -1, x, -pp / 2);
        g.ao = aoB;
        g.vert(x, b - 0.004 + (i === nS - 1 ? 0.06 : 0), zz + d, 0, 0, -1, x, pp / 2);
      }
      for (let j = 0; j < segs; j++) g.quadI(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2);
    }
    g.ext = 0;
    g.ao = 1;
  }
  const gl = [s > 0 ? x0 - xa : xb - x1, s > 0 ? xb - x1 : x0 - xa];
  for (const e of [0, 1]) {
    if (ends[e] || gl[e] < 0.08 || gl[e] > 1.2) continue;
    const n = fine ? Math.max(1, Math.round(gl[e] / 0.12)) : 1,
      pp = gl[e] / n;
    for (let i = 0; i < n; i++) {
      const a = e ? W - (i + 1) * pp : i * pp,
        b = a + pp;
      g.x1 = R();
      const f0 = lerp(0.75, 0.45, i / n),
        f1 = lerp(0.75, 0.45, (i + 1) / n),
        zz = -th - 0.005;
      g.ext = pp / 2;
      const [l0, l1] = e ? [f1, f0] : [f0, f1];
      poly(
        g,
        [
          [a + 0.003, ol, zz],
          [b - 0.003, ol, zz],
          [b - 0.003, L, zz],
          [a + 0.003, L, zz],
        ],
        [0, 0, -1],
        (q) => [q[1], q[0] - (a + b) / 2],
        [l0, l1, l1, l0],
      );
    }
    g.ext = 0;
    if (fine && D.purlins && gl[e] > 0.2) {
      for (const f of [0.45]) {
        const y = lerp(ol, L, f),
          xo = e ? W - 0.01 : 0.01,
          xi = e ? W - gl[e] - 0.05 : gl[e] + 0.05;
        g.x1 = R();
        g.ao = 0.6;
        extrude(
          g,
          [
            [0, -th],
            [0, -th - 0.07],
            [0.08, -th - 0.14],
            [Math.abs(xi - xo), -th - 0.14],
            [Math.abs(xi - xo), -th],
          ],
          y - 0.04,
          y + 0.04,
          (yy, d, z) => [lerp(xo, xi, d / Math.abs(xi - xo)), yy, z],
        );
        g.ao = 1;
      }
    }
  }
  if (o.rafters !== false && over > 0.15 && fine) {
    g.use(o.rafterMat || um, o.rafterCol || uc, 0.8);
    const n = Math.max(2, Math.round((x1 - x0) / (D.raft || 0.9))),
      off = s > 0 ? x0 - xa : xb - x1;
    const dep = 0.13,
      z0 = -th - 0.004,
      ya = fa ? 0.01 : 0.04,
      yb = ol + 0.05;
    let out;
    const sty = D.rafter ?? 1;
    if (!fine || sty === 0)
      out = [
        [ya, z0],
        [ya, z0 - dep * 0.6],
        [ya + 0.1, z0 - dep],
        [yb, z0 - dep],
        [yb, z0],
      ];
    else if (sty === 1) {
      out = [
        [ya, z0],
        [ya, z0 - 0.05],
      ];
      for (let i = 1; i <= 6; i++) {
        const t = i / 6,
          c = t * t * (3 - 2 * t);
        out.push([ya + 0.02 + t * 0.16, z0 - 0.05 - c * (dep - 0.05)]);
      }
      out.push([yb, z0 - dep], [yb, z0]);
    } else {
      out = [
        [ya, z0],
        [ya, z0 - 0.045],
        [ya + 0.03, z0 - 0.045],
      ];
      for (let i = 1; i <= 5; i++) {
        const t = ((i / 5) * Math.PI) / 2;
        out.push([ya + 0.03 + Math.sin(t) * 0.12, z0 - dep + Math.cos(t) * (dep - 0.045)]);
      }
      out.push([yb, z0 - dep], [yb, z0]);
    }
    for (let i = 0; i <= n; i++) {
      const x = off + 0.1 + ((x1 - x0 - 0.2) * i) / n,
        d = sag(x, 0);
      g.x1 = R();
      if (fine)
        extrude(g, out, x - 0.028, x + 0.028, (xx, y, z) => [xx, y, z + d], {
          skip: [out.length - 1, out.length - 2],
          aoAt: (xx, q) => lerp(0.8, 0.45, clamp(q[0] / ol)) * (q[1] > z0 - 0.01 ? 0.8 : 1),
        });
      else {
        g.ao = 0.6;
        g.bx(x - 0.028, ya, z0 - dep + d, x + 0.028, yb, z0 + d, { grain: 1, skip: 'ZY' });
        g.ao = 1;
      }
    }
  }
}

export function gutter(next, g, I) {
  const { o, s, zc, run, half, yE, xa, xb, x0, x1, lod } = I;
  if (lod >= 2) return;
  const H = g.house,
    R = makeRng((o.seed ?? 7) * 17 + (s > 0 ? 3 : 4));
  const bare = o.gutter === true,
    col = bare ? [0.36, 0.37, 0.38] : toCol(o.gutter);
  const st = g.state();
  g.panel = 0;
  g.mode = 0;
  g.aux = 0.5;
  g.ext = 0;
  g.age = clamp((o.age ?? 0.5) + 0.15, 0.3, 0.9);
  const use = (w = 0.1) => {
    g.use(DM.metal, col, 1, bare ? 0.85 : 0);
    g.x2 = w;
    g.x1 = 0.37;
  };
  use();
  const fine = lod === 0;
  const gy = yE - 0.07,
    gz = zc + s * (run + 0.065),
    rr = 0.062;
  const ga = xa + (o.noBarge0 ? (o.ext0 || 0) + 0.3 : 0.02),
    gb = xb - (o.noBarge1 ? (o.ext1 || 0) + 0.3 : 0.02);
  const right = (o.downpipe ?? 1) > 0;
  const fall = (x) => -0.025 * (right ? (x - ga) / (gb - ga) : (gb - x) / (gb - ga));
  const seg = fine ? 8 : 4;
  const sec = (rad, n = seg) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (Math.PI * i) / n;
      return [Math.cos(a) * rad, -Math.sin(a) * rad];
    });
  const at = (x, a, b) => [x, gy + b + fall(x), gz + s * a];
  const S = sec(rr);
  sweepOpen(g, S, ga, gb, at, false);
  g.ao = 0.55;
  sweepOpen(g, sec(rr - 0.004), ga, gb, at, true);
  g.ao = 1;
  for (const [x, d] of [
    [ga, -1],
    [gb, 1],
  ]) {
    const Q = S.map((q) => at(x, q[0], q[1]));
    poly(g, Q, [d, 0, 0], (q) => [q[2], q[1]]);
    poly(g, Q, [-d, 0, 0], (q) => [q[2], q[1]]);
  }
  if (fine) {
    g.tube(
      [
        [ga, gy + fall(ga), gz + s * (rr + 0.004)],
        [gb, gy + fall(gb), gz + s * (rr + 0.004)],
      ],
      0.009,
      { seg: 5, caps: false },
    );
    g.use(DM.metal, [0.05, 0.05, 0.05], 1, 0.3);
    g.x2 = 0.3;
    const nb = Math.max(2, Math.round((gb - ga) / 0.8)),
      SB = sec(rr + 0.005, 6);
    for (let i = 0; i <= nb; i++) {
      const x = lerp(ga + 0.15, gb - 0.15, i / nb);
      sweepOpen(g, SB, x - 0.014, x + 0.014, at, false);
      g.bx(
        x - 0.014,
        gy + fall(x) - 0.02,
        gz - s * (rr + 0.006),
        x + 0.014,
        gy + fall(x) + 0.06,
        gz - s * (rr - 0.002),
        { keepUV: true },
      );
    }
    use();
  }
  if (o.downpipe !== false) {
    const px = right ? x1 - 0.22 : x0 + 0.22,
      wz = zc + s * (half + 0.1),
      pr = 0.04,
      n2 = fine ? 10 : 6;
    let foot = o.foot ?? 0;
    if (H && H.ground && g.m === H.m) foot = Math.min(foot, H.ground(px, wz));
    const y0 = gy + fall(px) - rr + 0.01,
      back = Math.abs(gz - wz);
    const yA = y0 - 0.1,
      yB = yA - back * 0.9,
      yC = foot + 0.3;
    if (yB > yC + 0.2) {
      const pts = [
        [px, y0, gz],
        [px, yA, gz],
        [px, yB, wz],
        [px, yC, wz],
        [px, yC - 0.14, wz + s * 0.13],
      ];
      const path = fine ? roundPath(pts, 0.06) : pts;
      g.tube(path, pr, { seg: n2, caps: false });
      g.tube(
        [
          [px, y0 + 0.01, gz],
          [px, y0 - 0.06, gz],
        ],
        (t) => lerp(0.055, pr, t),
        { seg: n2, caps: false },
      );
      const e = pts[4],
        d = norm(sub(e, pts[3]));
      g.use(DM.void, [0.03, 0.03, 0.03], 1, 0);
      g.tube([mad(e, d, -0.03), mad(e, d, -0.025)], pr * 0.95, { seg: n2 });
      if (fine) {
        use(0.25);
        for (let y = yB - 0.15; y > yC + 0.2; y -= 1.6) {
          g.tube(
            [
              [px, y - 0.03, wz],
              [px, y + 0.03, wz],
            ],
            pr + 0.005,
            { seg: n2, caps: false },
          );
          g.use(DM.metal, [0.05, 0.05, 0.05], 1, 0.3);
          g.x2 = 0.3;
          g.tube(
            [
              [px, y - 0.2, wz],
              [px, y - 0.17, wz],
            ],
            pr + 0.007,
            { seg: n2, caps: false },
          );
          g.bx(px - 0.01, y - 0.195, wz, px + 0.01, y - 0.175, zc + s * half, { keepUV: true });
          use(0.25);
        }
      }
    }
  }
  g.restore(st);
}
function roundPath(P, r) {
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = sub(P[i], P[i - 1]),
      b = sub(P[i + 1], P[i]),
      la = len(a),
      lb = len(b),
      k = Math.min(r, la / 2, lb / 2);
    const A = mad(P[i], a, -k / la),
      B = mad(P[i], b, k / lb);
    for (let j = 0; j <= 3; j++) {
      const t = j / 3,
        u = 1 - t;
      out.push([0, 1, 2].map((c) => u * u * A[c] + 2 * u * t * P[i][c] + t * t * B[c]));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

function sweepOpen(g, S, x0, x1, at, inward) {
  const b = g.nv,
    n = S.length,
    sg = inward ? -1 : 1;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    if (i) acc += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
    const [a, c] = S[i];
    for (const x of [x0, x1]) {
      const P = at(x, a, c),
        O = at(x, 0, 0),
        N = norm(sub(P, O));
      g.vert(P[0], P[1], P[2], N[0] * sg, N[1] * sg, N[2] * sg, x, acc);
    }
  }
  const A = at(x0, ...S[0]),
    B = at(x1, ...S[0]),
    C = at(x0, ...S[1]),
    O = at(x0, 0, 0);
  const u = sub(B, A),
    v = sub(C, A),
    cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    N = sub(A, O);
  const fw = (cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2]) * sg > 0;
  for (let i = 0; i < n - 1; i++) {
    const q = b + i * 2;
    fw ? g.quadI(q, q + 1, q + 3, q + 2) : g.quadI(q, q + 2, q + 3, q + 1);
  }
}

export function shed(next, g, x0, z0, x1, z1, yHigh, yLow, o = {}) {
  const bg = o.barge === null ? null : { mat: 'trim', col: PAL.white, ...(o.barge || {}) };
  if (!bg || g.lod >= 2) return next(g, x0, z0, x1, z1, yHigh, yLow, o);
  const res = next(g, x0, z0, x1, z1, yHigh, yLow, { ...o, barge: null, edge: bg });
  const k = (yHigh - yLow) / (z1 - z0),
    over = o.over ?? 0.25,
    og = o.overG ?? 0.2,
    th = o.thick ?? 0.08;
  const st = g.state();
  g.push(res.m);
  eave(null, g, {
    o: { ...o, barge: { w: th + 0.1, ...bg }, fascia: o.fascia === undefined ? bg : o.fascia, sag: 0 },
    r: { ...res, dep: Math.min(res.dep, 0.03) },
    s: 1,
    W: res.w,
    L: res.h,
    k: Math.max(k, 0),
    th,
    over,
    x0,
    x1,
    xa: x0 - og,
    xb: x1 + og,
    lod: g.lod,
    ends: [false, false],
    mono: true,
  });
  g.pop();
  g.restore(st);
  return res;
}
