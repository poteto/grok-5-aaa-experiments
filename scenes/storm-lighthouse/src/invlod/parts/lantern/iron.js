import {
  MAT,
  TAU,
  clamp,
  mix,
  ss,
  h1,
  vnoise,
  surf,
  quad,
  tri,
  fan,
  lathe,
  sweep,
  rect,
  ball,
  box,
  simplify,
  sub,
  mul,
  nrm,
  lerp3,
} from './mesh.js';

const frame = (TW, a, r, y) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    ox = TW.cx + c * r,
    oz = TW.cz + s * r;
  return (x, yy, z) => [ox + s * x + c * z, y + yy, oz - c * x + s * z];
};
const radial = (TW) => (i, p) => nrm([p[0] - TW.cx, 0, p[2] - TW.cz]);
const arc = (TW, r, y, a0, a1, n) => Array.from({ length: n + 1 }, (_, k) => TW.at(mix(a0, a1, k / n), r, y));
const segs = (len, e, lv, min = 1) => Math.max(min, Math.round(len / (e * [1, 2, 4, 8][lv])));

function barSec(w, d, lv) {
  if (lv === 0) return rect(w, d, Math.min(w, d) * 0.22);
  if (lv === 1)
    return [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d * 0.25],
      [w * 0.3, d / 2],
      [-w * 0.3, d / 2],
      [-w / 2, d * 0.25],
    ];
  if (lv === 2) return rect(w, d);
  return [
    [-w * 0.5, -d * 0.4],
    [w * 0.5, -d * 0.4],
    [0, d * 0.6],
  ];
}
const barAttr =
  (k = 1) =>
  (t, i, q, s) => ({ k: k * (s[1] > 0 ? 1.08 : 0.9), ao: s[1] > 0 ? 1 : 0.85 });

export function buildRail(E) {
  const { TW, P, piece } = E;
  const r = TW.deckR - 0.12,
    y = E.kerbTop,
    h = 1.1 - (E.kerbTop - TW.deck - 0.31),
    n = P.posts;
  const tint = P.railTint;
  const G = 10;
  E.ring(
    'rail',
    G,
    r,
    y + h / 2,
    2.6,
    { free: true, hide: E.hideRing(['tw-iron'], ['tw-post-main', 'tw-bal-main'], G) },
    (g, lv, e, a0, a1, gi) => {
      g.mat_(MAT.PAINTED, { tint, wear: 0.35, seed: 0.45 });
      const per = n / G,
        span = (a1 - a0) / per,
        L = (a1 - a0) * r;
      const merge = lv >= 3 && per % 2 === 0;
      const pw = P.postW * (merge ? 2.3 : 1);
      const ns = lv === 0 ? segs(L, e * 2.5, 0, 4) : [0, 4, 2, 2][lv];
      const out = radial(TW);
      const rh = P.railH,
        rd = rh * 1.15;
      const cap =
        lv === 0
          ? [
              [rh / 2, -rd / 2],
              [-rh * 0.2, -rd / 2],
              [-rh / 2, -rd * 0.3],
              [-rh / 2, rd * 0.3],
              [-rh * 0.2, rd / 2],
              [rh / 2, rd / 2],
            ]
          : barSec(rh, rd, lv);
      sweep(g, arc(TW, r, y + h - rh / 2, a0, a1, ns), cap, {
        out,
        attr: (t, i, q, s) => ({ k: s[0] < 0 ? 1.2 : 0.9, ao: s[0] < 0 ? 1 : 0.85 }),
        crease: 0.6,
      });
      sweep(
        g,
        arc(TW, r, y + h * 0.5, a0, a1, ns),
        barSec(P.midH, P.midH * 0.8, Math.min(3, lv + (lv === 0 ? 0 : 1))),
        { out, attr: (t, i, q, s) => ({ k: s[0] < 0 ? 1.12 : 0.92 }), crease: 0.6 },
      );
      for (let k = 0; k < per; k++) {
        const idx = gi * per + k;
        if (merge && idx % 2) continue;
        const a = a0 + span * (k + (merge ? 1 : 0.5)),
          F = frame(TW, a, r, y);
        g.mat_(MAT.PAINTED, { tint, wear: 0.35, seed: 0.3 + 0.4 * h1(idx, 3) });
        const prof =
          lv === 0
            ? [
                [0, 1.7],
                [0.1, 1.6],
                [0.16, 1.15],
                [0.3, 1.0],
                [h - rh - 0.08, 0.9],
                [h - rh - 0.04, 1.25],
                [h, 1.25],
                [h + 0.04, 0.6],
              ]
            : lv === 1
              ? [
                  [0, 1.6],
                  [0.18, 1.05],
                  [h - rh, 0.95],
                  [h + 0.03, 1.0],
                ]
              : [
                  [0, 1.25],
                  [h + (lv === 3 ? 0.12 : 0.03), 1.0],
                ];
        const path = prof.map(([yy]) => F(0, yy - 0.02, 0));
        sweep(g, path, barSec(pw, pw, lv), {
          out: out(0, path[0]),
          scale: (t, i) => prof[i][1],
          attr: (t) => ({ k: mix(0.85, 1.1, t), ao: mix(0.8, 1, t) }),
          crease: 0.6,
        });
        if (lv < 3)
          ball(g, F(0, h + P.knob * 0.9, 0), P.knob, [10, 6, 4][lv], { attr: (s) => ({ k: 1.1 + 0.15 * s }) });
      }
    },
  );
}

export function buildMurette(E) {
  const { TW, P, D } = E,
    { lr, deck, cx, cz } = TW,
    { yS, bays } = D;
  const G = bays,
    tint = P.murTint;
  const doorA = TW.door + TAU / 18 / 2;
  E.ring(
    'murette',
    G,
    lr,
    deck + 0.65,
    1.4,
    { hide: E.hideRing(['murette'], ['tw-murette'], G), phase: 0 },
    (g, lv, e, a0, a1, i) => {
      const seed = 0.2 + 0.6 * h1(i, 11);
      g.mat_(MAT.PAINTED, { tint, wear: 0.3, seed });
      const ns = [segs((a1 - a0) * lr, e * 2.5, 0, 3), 3, 2, 1][lv];
      const q = (dr, y, k, ao = 1, keep) => [lr + dr, y, { k, ao, keep }];
      const pk = P.k;
      let prof = [
        q(0.32, deck - 0.02, 0.8, 0.8),
        q(0.32, deck + 0.2, 1.0),
        q(0.2, deck + 0.26, 1.15, 1, 1),
        q(0.0, deck + 0.3, 0.85, 0.9, 1),
        q(0.0, yS - 0.36, 0.85, 0.9),
        q(0.16, yS - 0.3, 0.7, 0.7),
        q(0.26 + 0.06 * pk, yS - 0.24, 1.25, 1, 1),
        q(0.26 + 0.06 * pk, yS - 0.04, 1.3, 1),
        q(0.2, yS + 0.02, 1.35, 1, 1),
        q(-0.2, yS + 0.02, 1.1),
        q(-0.2, deck + 0.1, 0.6, 0.6),
      ];
      if (lv) prof = simplify(prof, [0, 0.05, 0.08, 0.16][lv], (p) => p[2].keep && lv < 3);
      lathe(g, cx, cz, prof, ns, { a0, a1, crease: 0.8 });
      const am = (a0 + a1) / 2,
        F = frame(TW, am, lr, deck),
        w = ((a1 - a0) * lr) / 2;
      const isDoor = Math.abs(Math.atan2(Math.sin(am - doorA), Math.cos(am - doorA))) < (a1 - a0) / 2;
      const H = yS - deck;
      const Fp = frame(TW, a0, lr, deck),
        pw = 0.13 + 0.04 * pk;
      if (lv < 3) box(g, Fp, -pw, 0.25, -0.05, pw, H - 0.3, 0.16, 4 | 8 | 16, { k: 1.2 });
      else box(g, Fp, -pw * 1.2, 0.25, -0.05, pw * 1.2, H - 0.3, 0.12, 4 | 8 | 16, { k: 1.15 });
      if (lv >= 2 && isDoor) box(g, F, -0.55, 0.1, -0.05, 0.55, H - 0.1, 0.22, 16 | 4, { k: 0.8 });
      if (lv === 2 && !isDoor) {
        const x0 = w - pw - 0.14;
        quad(
          g,
          F(-x0, 0.42, 0.06),
          F(x0, 0.42, 0.06),
          F(x0, H - 0.46, 0.06),
          F(-x0, H - 0.46, 0.06),
          sub(F(0, 0, 1), F(0, 0, 0)),
          { k: 1.0 },
        );
      }
      if (lv < 2) {
        if (isDoor) {
          box(g, F, -0.55, 0.1, -0.05, 0.55, H - 0.1, 0.22, 16 | 4, { k: 0.8 });
          g.mat_(MAT.IRON, { wear: 0.5 });
          for (const yy of [0.45, 0.85]) box(g, F, -0.5, yy, 0.2, 0.25, yy + 0.14, 0.27, 16);
        } else {
          const x0 = w - pw - 0.14,
            y0 = 0.42,
            y1 = H - 0.46;
          if (lv === 0) {
            const A = [F(-x0, y0, 0), F(x0, y0, 0), F(x0, y1, 0), F(-x0, y1, 0)],
              b = 0.08,
              B = [
                F(-x0 + b, y0 + b, 0.08),
                F(x0 - b, y0 + b, 0.08),
                F(x0 - b, y1 - b, 0.08),
                F(-x0 + b, y1 - b, 0.08),
              ];
            const c = F(0, (y0 + y1) / 2, -0.5);
            for (let k = 0; k < 4; k++)
              quad(g, A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k], sub(lerp3(A[k], B[(k + 1) % 4], 0.5), c), {
                k: k === 2 ? 1.25 : 0.9,
              });
            quad(g, B[0], B[1], B[2], B[3], sub(F(0, 0, 1), F(0, 0, 0)), { k: 1.0 });
          } else box(g, F, -x0, y0, 0, x0, y1, 0.07, 16, { k: 1.0 });
        }
      }
    },
  );
}

export function buildCage(E) {
  const { TW, P, D } = E,
    { lr, cx, cz } = TW,
    { yS, yE } = D;
  const H = yE - yS,
    n = P.bars,
    twist = (TAU / n) * P.twist;
  const G = n;
  const out = radial(TW);
  E.ring(
    'cage',
    G,
    lr,
    yS + H / 2,
    3.4,
    { free: true, whole: true, hide: E.hideRing(['tw-cage'], [], G), shadow: 'none' },
    (g, lv, e, a0, a1, i) => {
      g.mat_(MAT.PAINTED, { tint: P.barTint, wear: 0.3, seed: 0.5 });
      const merge = lv >= 3 && P.mergeBars && n % 2 === 0;
      const w = P.barW * (merge ? 1.9 : lv === 1 ? 0.95 : lv >= 2 ? 1.12 : 1),
        d = P.barW * 0.9;
      const len = Math.hypot(H, twist * lr),
        ns = lv === 0 ? segs(len, e * 2, 0, 8) : [0, 8, 5, 3][lv];
      const sec =
        lv === 0
          ? [
              [-w / 2, -d / 2],
              [w / 2, -d / 2],
              [w / 2, d * 0.1],
              [w * 0.28, d / 2],
              [-w * 0.28, d / 2],
              [-w / 2, d * 0.1],
            ]
          : lv === 1
            ? [
                [-w / 2, -d / 2],
                [w / 2, -d / 2],
                [w * 0.4, d / 2],
                [-w * 0.4, d / 2],
              ]
            : barSec(w, d, 3);
      if (!(merge && i % 2))
        for (const s of [-1, 1]) {
          const b = a0 + (merge ? (a1 - a0) / 2 : 0);
          const path = Array.from({ length: ns + 1 }, (_, k) => {
            const t = k / ns;
            return TW.at(b + s * twist * t, lr + s * 0.03, yS + H * t);
          });
          sweep(g, path, sec, { out, attr: barAttr(1), crease: 0.5 });
        }
      if (lv < 2 && P.boss > 0) {
        g.mat_(MAT.BRONZE, { tint: [1.4, 1.0, 0.6], wear: 0.6 });
        const nc = Math.round(P.twist * 2);
        for (let k = 1; k < nc; k++) {
          const t = k / nc,
            a = a0 + twist * t,
            F = frame(TW, a, lr, yS + H * t),
            q = P.boss;
          const c = F(0, 0, d / 2 + 0.08),
            pts = [F(0, -q * 1.3, 0.02), F(q, 0, 0.02), F(0, q * 1.3, 0.02), F(-q, 0, 0.02)];
          for (let m = 0; m < 4; m++) tri(g, pts[m], pts[(m + 1) % 4], c, sub(c, F(0, 0, -1)), { k: 1 });
        }
        g.mat_(MAT.PAINTED, { tint: P.barTint, wear: 0.3, seed: 0.5 });
      }
      const nr = [4, 2, 1, 1][lv];
      for (const [y, hh] of [
        [yS + 0.06, 0.16],
        [yE - 0.12, 0.2],
      ]) {
        const prof =
          lv < 2
            ? [
                [lr - 0.12, y - hh / 2],
                [lr + 0.14, y - hh / 2],
                [lr + 0.14, y + hh / 2],
                [lr - 0.12, y + hh / 2],
                [lr - 0.12, y - hh / 2],
              ]
            : [
                [lr + 0.1, y - hh / 2],
                [lr + 0.1, y + hh / 2],
              ];
        lathe(g, cx, cz, prof, nr, { a0, a1, crease: 0.5 });
        if (lv >= 2) lathe(g, cx, cz, prof, nr, { a0, a1, inside: true });
      }
    },
  );
}

export function domeShape(TW, D) {
  const yD = D.yE + 0.6,
    rD = TW.lr + 0.25,
    hD = 3.1;
  const f = (t) => {
    const th = t * 1.42,
      c1 = Math.cos(1.42);
    return [
      0.78 + ((rD - 0.95) * (Math.cos(th) - c1)) / (1 - c1) + 0.17 * Math.max(0, 1 - t * 10) ** 2,
      yD + 0.3 + (hD * Math.sin(th)) / Math.sin(1.42),
    ];
  };
  const nrmAt = (t) => {
    const a = f(Math.max(0, t - 0.01)),
      b = f(Math.min(1, t + 0.01)),
      dr = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dr, dy);
    return [dy / l, -dr / l];
  };
  return { yD, rD, hD, f, nrmAt, yt: f(1)[1] };
}

export function buildRoof(E) {
  const { TW, P, D } = E,
    { lr, cx, cz } = TW,
    { yE } = D,
    S = D.dome,
    n = P.ribs;
  const hideE = E.hideRing(['eave'], ['tw-eave'], n),
    hideD = E.hideRing(['dome'], [], n);
  E.ring(
    'roof',
    n,
    lr,
    yE + 1.5,
    3.0,
    { hide: (i) => [...hideE(i), ...hideD(i)], fine: 0.6, bias: 0.7 },
    (g, lv, e, a0, a1, i) => {
      const ns = [segs((a1 - a0) * lr, e * 2, 0, 4), 4, 2, 1][lv];
      g.mat_(MAT.PAINTED, { tint: P.eaveTint, wear: 0.35, seed: 0.5 });
      const q = (dr, y, k, ao = 1, keep) => [lr + dr, yE + y, { k, ao, keep }];
      const o = 0.12 * P.k + 0.1 * (P.B || 0);
      let prof = [
        q(-0.25, -0.12, 0.6, 0.6),
        q(0.12, -0.12, 0.6, 0.6),
        q(0.14, 0.14, 0.7, 0.7, 1),
        q(0.3, 0.24, 0.6, 0.6),
        q(0.5 + o, 0.36, 0.75, 0.8),
        q(0.66 + o, 0.44, P.lipK, 1, 1),
        q(0.7 + o, 0.56, P.lipK, 1),
        q(0.7 + o, 0.72, P.lipK, 1),
        q(0.76 + o, 0.76, P.lipK * 1.05, 1, 1),
        q(0.72 + o, 0.82, P.lipK),
        q(0.56, 0.82, 0.6, 0.6),
        q(0.5, 0.66, 0.5, 0.5),
        q(0.15, 0.64, 0.5, 0.5),
      ];
      if (lv) prof = simplify(prof, [0, 0.05, 0.12, 0.25][lv], (p) => p[2].keep && lv < 3);
      lathe(g, cx, cz, prof, ns, { a0, a1, crease: 0.8 });
      if (lv < 3 && P.brackets)
        for (const [a, bw] of lv < 2 && P.brackets > 1
          ? [
              [a0, 0.2],
              [(a0 + a1) / 2, 0.14],
            ]
          : [[a0, 0.2]]) {
          const F = frame(TW, a, lr, yE);
          const side = [
            [0.05, -0.22],
            [0.2, -0.22],
            [0.3, 0.0],
            [0.52 + o, 0.3],
            [0.58 + o, 0.42],
            [0.05, 0.42],
          ];
          const sd =
            lv === 0
              ? side
              : [
                  [0.05, -0.22],
                  [0.22, -0.22],
                  [0.58 + o, 0.4],
                  [0.05, 0.4],
                ];
          const c = F(0, 0.15, 0.2);
          for (const sx of [-1, 1])
            fan(
              g,
              sd.map(([z, y]) => F(sx * bw, y, z)),
              sub(F(sx, 0.15, 0.2), c),
              { k: P.brkK * 0.85, ao: 0.85 },
            );
          for (let k = 0; k < sd.length - 2; k++) {
            const A = sd[k],
              B = sd[k + 1];
            quad(
              g,
              F(-bw, A[1], A[0]),
              F(bw, A[1], A[0]),
              F(bw, B[1], B[0]),
              F(-bw, B[1], B[0]),
              sub(F(0, (A[1] + B[1]) / 2, (A[0] + B[0]) / 2), c),
              { k: P.brkK },
            );
          }
        }
      const tone = 0.92 + 0.16 * h1(i, 21);
      g.mat_(MAT.BRONZE, { wear: 0.5, seed: h1(i, 22), tint: P.goreTint.map((v) => v * tone) });
      lathe(
        g,
        cx,
        cz,
        [
          [S.rD - 0.08, S.yD - 0.05, { ao: 0.6 }],
          [S.rD - 0.08, S.yD + 0.34, { ao: 0.8 }],
        ],
        ns,
        { a0, a1 },
      );
      const nu = [Math.max(6, Math.round(((a1 - a0) * S.rD) / (e * 1.3))), 6, 3, 2][lv];
      const nv = [Math.max(10, Math.round(5.5 / (e * 1.5))), 10, 5, 3][lv];
      const dish = P.dish,
        laps = 3;
      const rows = [];
      if (lv === 0) {
        for (let c = 0; c < laps; c++) {
          const m = Math.max(3, Math.round(nv / laps));
          for (let k = 0; k <= m; k++) rows.push({ t: (c + k / m) / laps, lap: k / m, c });
        }
      } else for (let k = 0; k <= nv; k++) rows.push({ t: k / nv, lap: 0.5, c: 0 });
      const P3 = (a, t, d) => {
        const [r, y] = S.f(t),
          [nr, ny] = S.nrmAt(t);
        return TW.at(a, r + nr * d, y + ny * d);
      };
      surf(
        g,
        nu,
        rows.length - 1,
        (ci, rj) => {
          const u = ci / nu,
            R_ = rows[rj],
            t = R_.t,
            [r] = S.f(t),
            sc = clamp(r / S.rD, 0.25, 1);
          const bell = Math.sin(Math.PI * u),
            edge = Math.min(u, 1 - u);
          const lap = lv === 0 ? 0.04 * P.k * (1 - R_.lap) * sc : 0;
          const d = -dish * Math.pow(bell, 0.8) * (0.4 + 0.6 * sc) + lap;
          const near = ss(0.02, 0.3, edge);
          const streak = lv < 2 ? 0.9 + 0.2 * vnoise(i * 3.1 + u * 3, t * 1.5, 4.2) : 1;
          const ao = mix(P.goreAO, 1, near) * streak * (lv === 0 ? mix(1.0, 0.92, R_.lap) : 0.96);
          const k = mix(0.6, 1.15, near) * tone * mix(0.9, 1.15, t);
          return {
            p: P3(mix(a0, a1, u), t, d),
            ao,
            k: k / tone,
            cav: (1 - near) * 0.15,
            wear: 0.3 + 0.5 * t,
            u: u * 2.5 + i * 3,
            v: t * 6,
          };
        },
        { flip: true, crease: lv === 0 ? 0.85 : 0.5 },
      );
      g.mat_(P.ribMat, { wear: 0.4, seed: 0.6, tint: P.ribTint });
      const nr = [Math.max(10, Math.round(5.5 / (e * 1.5))), 10, 5, 3][lv];
      const rw = P.ribW,
        rh = P.ribH;
      const path = [],
        outs = [];
      if (lv < 3) {
        path.push(TW.at(a0, S.rD + 0.02, S.yD + 0.1));
        outs.push([Math.cos(a0), 0.2, Math.sin(a0)]);
      }
      for (let k = 0; k <= nr; k++) {
        const t = k / nr,
          [a, b] = S.nrmAt(t);
        path.push(P3(a0, t, 0));
        outs.push([Math.cos(a0) * a, b, Math.sin(a0) * a]);
      }
      const sec =
        lv === 0
          ? [
              [-rw / 2, -0.12],
              [-rw / 2, rh * 0.45],
              [-rw * 0.36, rh * 0.85],
              [-rw * 0.12, rh],
              [rw * 0.12, rh],
              [rw * 0.36, rh * 0.85],
              [rw / 2, rh * 0.45],
              [rw / 2, -0.12],
            ]
          : lv === 1
            ? [
                [-rw / 2, -0.12],
                [-rw * 0.45, rh * 0.6],
                [-rw * 0.15, rh],
                [rw * 0.15, rh],
                [rw * 0.45, rh * 0.6],
                [rw / 2, -0.12],
              ]
            : lv === 2
              ? [
                  [-rw / 2, -0.12],
                  [-rw * 0.3, rh],
                  [rw * 0.3, rh],
                  [rw / 2, -0.12],
                ]
              : [
                  [-rw * 0.65, -0.12],
                  [-rw * 0.25, rh],
                  [rw * 0.25, rh],
                  [rw * 0.65, -0.12],
                ];
      sweep(g, path, sec, {
        closed: false,
        out: (k) => outs[k],
        scale: (t) => [mix(1.15, 0.55, t), mix(1.1, 0.6, t)],
        attr: (t, k, m, s) => ({ ao: s[1] > rh * 0.5 ? 1 : 0.7, k: s[1] > rh * 0.5 ? 1.1 : 0.8 }),
        crease: 0.5,
      });
    },
  );
}

export function buildCrown(E) {
  const { TW, P, D, piece } = E,
    { cx, cz } = TW,
    S = D.dome,
    yt = S.yt;
  const hide = E.hideAll(['vent']);
  piece({ name: 'crown', c: [cx, yt + 2.2, cz], r: 3.2, hide }, (g, lv, e) => {
    const seg = [Math.max(16, Math.round((TAU * 0.9) / e)), 16, 10, 6][lv];
    const tol = [0, 0.04, 0.1, 0.2][lv];
    const grow = (s) => (s >= 16 ? 1 : 1 + 0.6 * (1 / Math.cos(Math.PI / s) - 1));
    const L = (prof, s = seg) =>
      lathe(
        g,
        cx,
        cz,
        (lv ? simplify(prof, tol, (p) => p[2] && p[2].keep && lv < 3) : prof).map((p) => [p[0] * grow(s), p[1], p[2]]),
        s,
        { crease: 0.7 },
      );
    const q = (r, y, ao = 1, keep) => [r, yt + y, { ao, keep }];
    const br = P.ballR,
      by = yt + P.ballY;
    g.mat_(MAT.BRONZE, { wear: 0.5, tint: [1.2, 1.2, 1.2] });
    L([q(1.05, -0.25, 0.8), q(1.15, -0.05, 1, 1), q(1.15, 0.12), q(0.95, 0.22), q(0.6, 0.3, 0.8, 1)]);
    const nr = P.neckR,
      nTop = P.ballY - br * 0.75;
    g.mat_(MAT.IRON, { wear: 0.4, tint: [0.8, 0.8, 0.8] });
    L([q(nr, 0.25, 0.5), q(nr, nTop, 0.6)], Math.max(6, seg >> 1));
    g.mat_(MAT.BRONZE, { wear: 0.6, tint: [1.3, 1.05, 0.8] });
    L([
      q(nr - 0.02, nTop - 0.12, 0.6),
      q(nr + 0.2, nTop - 0.02, 1, 1),
      q(nr + 0.2, nTop + 0.08),
      q(0.3, nTop + 0.25, 0.7),
    ]);
    g.mat_(P.ballMat, { wear: 0.5, tint: P.ballTint, seed: 0.4 });
    const rings = [Math.max(8, seg >> 1), 8, 6, 4][lv],
      prof = [];
    for (let i = 0; i <= rings; i++) {
      const t = -Math.PI / 2 + (i / rings) * Math.PI,
        s = Math.sin(t);
      prof.push([
        Math.max(0.003, Math.cos(t) * br * grow(seg)),
        by + s * br * (lv > 1 ? 1.05 : 1),
        { ao: mix(0.55, 1, ss(-0.8, 0.5, s)), k: mix(0.75, 1.15, ss(-0.8, 0.6, s)) },
      ]);
    }
    lathe(g, cx, cz, prof, seg, { crease: 0.2 });
    g.mat_(MAT.IRON, { wear: 0.4, tint: [1, 1, 1] });
    const fs = [10, 6, 4, 3][lv],
      fr = P.finR,
      top = by + br;
    const yTop = yt + 4.8;
    const fp = [
      [fr * 2.2, top - 0.15],
      [fr * 2.3, top + 0.06, { keep: 1 }],
      [fr * 1.25, top + 0.25],
      [fr * 0.95, yt + P.vaneY],
      [fr * 0.85, yt + 4.0],
      [fr * 1.7, yt + 4.12, { keep: 1 }],
      [fr * 1.7, yt + 4.26, { keep: 1 }],
      [fr * 0.8, yt + 4.4],
      [fr * 0.35, yTop + 0.1],
    ];
    lathe(
      g,
      cx,
      cz,
      (lv > 1 ? simplify(fp, 0.06) : fp).map((p) => [p[0] * grow(fs), p[1]]),
      fs,
      { crease: 0.5 },
    );
    const wa = Math.atan2(0.34, 0.94),
      c = Math.cos(wa),
      s = Math.sin(wa),
      vy = yt + P.vaneY;
    const V = (x, y, z) => [cx + c * x - s * z, vy + y, cz + s * x + c * z];
    sweep(g, [V(-1.5, 0, 0), V(1.5, 0, 0)], barSec(fr * 1.3, fr * 1.3, Math.min(3, lv + 1)), { out: [0, 1, 0] });
    g.mat_(MAT.BRONZE, { wear: 0.8, tint: [1.6, 1.1, 0.6] });
    const plate = (pts, th) => {
      const N = [-s, 0, c];
      for (const k of [-1, 1])
        fan(
          g,
          pts.map(([x, y]) => V(x, y, k * th)),
          mul(N, k),
          { k: 1 },
        );
      if (lv < 2) {
        const cc = pts.reduce((m, p) => [m[0] + p[0] / pts.length, m[1] + p[1] / pts.length], [0, 0]);
        for (let i = 0; i < pts.length; i++) {
          const A = pts[i],
            B = pts[(i + 1) % pts.length];
          quad(
            g,
            V(A[0], A[1], -th),
            V(B[0], B[1], -th),
            V(B[0], B[1], th),
            V(A[0], A[1], th),
            sub(V((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0), V(cc[0], cc[1], 0)),
          );
        }
      }
    };
    const vs = 1.25 + 0.2 * (P.k - 0.5) + 0.3 * (P.B || 0);
    plate(
      [
        [-2.0, 0],
        [-1.25, 0.32 * vs],
        [-1.4, 0],
        [-1.25, -0.32 * vs],
      ],
      0.06,
    );
    plate(
      lv < 2
        ? [
            [0.55, -0.1],
            [1.0, -0.42 * vs],
            [2.05, -0.5 * vs],
            [1.8, 0],
            [2.05, 0.5 * vs],
            [1.0, 0.42 * vs],
            [0.55, 0.1],
          ]
        : [
            [0.55, -0.15],
            [2.0, -0.5 * vs],
            [2.0, 0.5 * vs],
            [0.55, 0.15],
          ],
      0.06,
    );
  });
}
