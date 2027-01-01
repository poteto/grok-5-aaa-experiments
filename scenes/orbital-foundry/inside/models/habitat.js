//
import * as C from './core.js';
import { kit, lin } from './habitat-kit.js';
import { layout } from './habitat-layout.js';
import { rim, at, dirOf, tanOf } from './habitat-rim.js';
const { add, sub, mul, madd, dot, cross, norm, mix, clamp, smooth, dist, TAU } = C;

export const PARAMS = {
  radius: 170, //
  tube: 24, //
  spokes: 3, //
  stub: 16, //
};
export const demo = (t) => ({ spin: clamp(0.035 * t, -1e6, 1e6) });

export function build({ lod = 0, seed = 1, params = {} } = {}) {
  const P = { ...PARAMS, ...params };
  const R = clamp(P.radius, 60, 600),
    r = clamp(P.tube / 2, 3, R * 0.16),
    ns = clamp(Math.round(P.spokes), 3, 8),
    stub = clamp(P.stub, 2, 200);
  const b = new C.Builder('habitat', { lod, seed, size: 2 * R, minFeature: 0 });
  const K = kit(b),
    { on } = K,
    Q = K.L;
  const warm = [1, 0.74, 0.46],
    warm2 = [1, 0.86, 0.68],
    cool = [1, 0.66, 0.38];
  const lit = (key, c, g, name = 'windows') => K.def(key, 'paint-black', name, { role: 'window', emit: mul(c, g) });
  K.def('shell', 'paint-white', 'pressure-hull', { flags: 0, age: 0.25 });
  K.def('shellG', 'paint-white', 'secondary-hull', { tint: [0.55, 0.58, 0.62], age: 0.3 });
  K.def('shield', 'paint-grey', 'store-shielding', { age: 0.4, contact: 0.2 });
  K.def('shield2', 'paint-grey', 'store-shielding-replaced', { tint: [1.5, 1.5, 1.45], age: 0.1 });
  K.def('under', 'steel', 'inner-hull', { age: 0.4 });
  K.def('alloy', 'anodised', 'frames', { age: 0.3, contact: 0.15 });
  K.def('collar', 'steel', 'collars', { tint: [1.2, 1.2, 1.2], age: 0.35, contact: 0.4 });
  K.def('steel', 'steel', 'structure', { age: 0.35, contact: 0.2 });
  K.def('truss', 'paint-grey', 'truss', { tint: [1.35, 1.35, 1.35], age: 0.3 });
  K.def('cable', 'brushed', 'stays', { tint: [0.7, 0.7, 0.7], age: 0.3 });
  K.def('dark', 'carbon', 'housings', { age: 0.4, contact: 0.3 });
  K.def('safety', 'paint-safety', 'markings', { age: 0.3 });
  K.def('mli', 'mli-cloth', 'blankets', { age: 0.35 });
  K.def('mliG', 'mli-gold', 'tank-foil', { age: 0.3 });
  K.def('mliS', 'mli-silver', 'tank-foil-silver', { age: 0.3 });
  K.def('rad', 'radiator', 'radiators', { age: 0.2 });
  K.def('rad2', 'paint-white', 'radiator-tubes', { tint: [0.55, 0.57, 0.6], age: 0.25 });
  K.def('recess', 'paint-black', 'window-recess');
  K.def('glass', 'paint-black', 'glazing', { role: 'glass' });
  lit('win', warm, 4);
  lit('win2', warm2, 3.2);
  lit('win3', cool, 2);
  lit('winm', warm, 3.2);
  lit('win2m', warm2, 2.6);
  lit('win3m', cool, 1.8);
  lit('winFar', warm, 5);
  lit('winFar3', cool, 3.5);
  lit('gal', [1, 0.74, 0.46], Q(2.4, 2.0, 2.6), 'gallery-glazing');
  lit('gal2', [1, 0.66, 0.38], Q(0.8, 0.8, 1.6), 'gallery-glazing-dim');
  K.def('lamp', 'paint-white', 'lamps', { role: 'lamp', emit: [6, 5.6, 5] });
  K.def('beacon', 'paint-white', 'beacons', { role: 'lamp', emit: [8, 1.2, 0.5] });
  const lay = layout(R, r, ns, seed),
    mods = lay.mods;
  const G = { R, r, mods, lightsAt: [], zonesAt: [], thr: [] };
  const k = r / 12;
  //
  const h = Math.sqrt(R / 170) * 0.5 + 0.5 * k;
  const HR = Math.max(20, 8 + 4 * ns) * h,
    UPY = 1.0 * Math.max(0.8, Math.min(1.25, 0.5 + 0.5 * h));
  //
  const yTop = 36 * UPY,
    yBrg = -28 * UPY,
    yUp = 23 * UPY,
    yDn = -23 * UPY;
  const NH = Q(96, 32, 16);
  const span = TAU / ns;
  const tr = 3.6 * Math.sqrt(k * h); //
  b.joint('spin', [0, 0, 0], [0, 1, 0], { type: 'hinge', limits: [-1e6, 1e6] }, () => {
    rim(K, G);
    //
    const Y = (y) => y * UPY,
      X = (x) => (x * HR) / 20;
    const prof = (a) => a.map(([x, y]) => [X(x), Y(y)]);
    //
    const turn = (key, P, n = NH) => on(key, () => K.lathe(prof(P), n, { crease: 0.45 }));
    const flange = (key, ri, ro, y0, y1) =>
      turn(key, [
        [ri, y0],
        [ro - 0.25, y0],
        [ro, y0 + 0.25],
        [ro, y1 - 0.25],
        [ro - 0.25, y1],
        [ri, y1],
      ]);
    //
    turn('shell', [
      [0, -14],
      [20.5, -14],
      [20.5, 14],
      [0, 14],
    ]);
    for (const sy of [1, -1]) {
      const M = (P) => (sy > 0 ? P : P.map(([x, y]) => [x, -y]).reverse());
      turn(
        'alloy',
        M([
          [0, 12],
          [23, 12],
          [23.4, 12.4],
          [23.4, 15],
          [23, 15.4],
          [0, 15.4],
        ]),
      );
      turn(
        'shellG',
        M([
          [0, 15],
          [18.5, 15],
          [18.5, 16.6],
          [18, 17.1],
          [15, 17.1],
          [15, 18.4],
          [0, 18.4],
        ]),
      );
    }
    flange('alloy', 20, 21.1, -0.5, 0.5);
    //
    turn('shellG', [
      [0, -25.5],
      [11, -25.5],
      [11, -17],
      [0, -17],
    ]);
    turn('alloy', [
      [0, -26.4],
      [14.2, -26.4],
      [14.2, -25],
      [12, -25],
      [12, -24.6],
      [0, -24.6],
    ]);
    turn('dark', [
      [0, -27.7],
      [12.5, -27.7],
      [12.5, -26.2],
      [0, -26.2],
    ]);
    if (lod < 2) flange('steel', 12, 13.6, -27.5, -26.8);
    //
    flange('steel', 10, 14, -23.7, -22.3);
    flange('steel', 9, 13.5, 22.3, 23.7);
    //
    turn('shellG', [
      [0, 17],
      [10.5, 17],
      [10.5, 25.5],
      [0, 25.5],
    ]);
    flange('alloy', 0, 11.3, 25, 26.2);
    const dockR = 6.2 * h,
      dv = yTop - 6 * h;
    const hard = (key, P) => on(key, () => K.lathe(P, NH, { crease: 0.45 }));
    hard('shell', [
      [0, Y(26)],
      [8 * h, Y(26)],
      [8 * h, dv],
      [dockR, dv],
      [dockR, yTop - 1.6],
      [dockR * 0.55, yTop - 1.6],
      [dockR * 0.55, yTop - 2.6],
      [0, yTop - 2.6],
    ]);
    hard('dark', [
      [0, yTop - 2.7],
      [dockR * 0.5, yTop - 2.7],
      [dockR * 0.5, yTop - 2.45],
      [0, yTop - 2.45],
    ]);
    hard('alloy', [
      [dockR * 0.6, yTop - 1.7],
      [dockR * 1.12, yTop - 1.9],
      [dockR * 1.12, yTop - 0.3],
      [dockR * 1.07, yTop],
      [dockR * 0.7, yTop],
      [dockR * 0.6, yTop - 0.5],
    ]);
    hard('alloy', [
      [7.5 * h, dv - 1],
      [8.6 * h, dv - 1],
      [8.6 * h, dv + 0.1],
      [dockR, dv + 0.1],
    ]);
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) / 4) * TAU,
        d = dirOf(a),
        t = tanOf(a);
      on('safety', () => K.obox(at(a, dockR * 1.12, yTop - 1.4), mul(t, 1.0 * h), [0, 1.0, 0], mul(d, 0.35 * h + 0.1)));
      if (lod < 2)
        on('steel', () =>
          K.obox(
            at(a + 0.3, dockR * 1.05, (dv + yTop - 1.8) / 2),
            mul(tanOf(a + 0.3), 0.4 * h),
            [0, Math.max(0.2, (yTop - 1.8 - dv) / 2), 0],
            mul(dirOf(a + 0.3), 0.5 * h),
          ),
        );
      on('lamp', () =>
        K.rod(
          at(a + TAU / 8, 7.6 * h, Y(27.6)),
          at(a + TAU / 8, 8.3 * h + 0.2, Y(27.6)),
          lod === 2 ? 1 : 0.45,
          lod === 2 ? 1 : 0.45,
          6,
          true,
        ),
      );
    }
    if (lod === 0)
      on('steel', () => {
        //
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * TAU;
          for (const sy of [1, -1])
            K.rod(at(a, X(21.6), sy * Y(15.3)), at(a, X(21.6), sy * (Y(15.4) + 0.4)), 0.4, 0.4, 6);
          if (i % 2 === 0) K.rod(at(a, X(13.2), Y(-25.1)), at(a, X(13.2), Y(-25) + 0.4), 0.35, 0.35, 6);
        }
      });
    //
    const hubWins = (y, rr, a0, cnt) => {
      if (lod === 2) {
        const L = Math.min(cnt * 0.75, rr * 0.35);
        on('winFar', () => K.obox(at(a0, rr + 0.1, y), mul(tanOf(a0), L), [0, 1.2, 0], mul(dirOf(a0), 0.5)));
        return;
      }
      for (let i = 0; i < cnt; i += lod ? 3 : 1) {
        const a = a0 + ((i - (cnt - 1) / 2) * 1.5) / rr,
          c = at(a, rr + 0.08 + lod * 0.1),
          t = mul(tanOf(a), lod ? 1.8 : 0.38),
          u = [0, 0.55, 0];
        on((i * 7 + Math.round(y)) % 6 === 0 ? 'glass' : lod ? 'winm' : 'win', () =>
          K.quad(
            [
              madd(madd(c, t, -1), u, -1),
              madd(madd(c, t, 1), u, -1),
              madd(madd(c, t, 1), u, 1),
              madd(madd(c, t, -1), u, 1),
            ],
            dirOf(a),
          ),
        );
      }
    };
    const between = X(20.5) * span - 34 * h,
      ncw = clamp(Math.floor(between / 1.5), 0, 9);
    for (let s = 0; s < ns; s++) {
      const am = (s + 0.5) * span;
      if (ncw >= 3)
        for (const y of lod === 2 ? [-4, 4] : [-6.6, -3.4, 3.4, 6.6]) hubWins(y * Math.max(1, UPY), X(20.5), am, ncw);
      if (s % 2 === 0 || lod < 2) hubWins(Y(20.4), X(10.5), am, 5);
    }
    //
    for (let s = 0; s < ns; s++) {
      const a = s * span,
        d = dirOf(a),
        t = tanOf(a),
        hy = Math.max(Y(12.2), 11.5 * h),
        hz = 13.5 * h;
      const sec8 = (x, sc) =>
        C.PROFILE.chamfer(2 * hz * sc, 2 * hy * sc, 3 * h).map(([u, v]) => add(add(mul(d, x), mul(t, u)), [0, v, 0]));
      on('shellG', () => b.loft([sec8(X(13), 1), sec8(X(20) + 3.5 * h, 1), sec8(X(20) + 5 * h, 0.9)], { crease: 0.4 }));
      if (lod < 2) on('alloy', () => b.loft([sec8(X(20) + 1 * h, 1.04), sec8(X(20) + 2.2 * h, 1.04)], { crease: 0.4 }));
    }
    //
    for (let i = 0; i < 2 * ns && lod < 2; i++) {
      const a = ((i + 0.5) / (2 * ns)) * TAU;
      on('dark', () =>
        K.obox(at(a, X(12), Y(-20.2)), mul(tanOf(a), 1.8 * h), [0, 1.4 * UPY, 0], mul(dirOf(a), 1.5 * h)),
      );
    }
    //
    const stay = (a, c, rad, key = 'cable') => {
      const d = norm(sub(c, a));
      on(key, () => K.rod(a, c, rad, rad, Q(6, 5, 4)));
      if (lod < 2)
        on('steel', () => {
          K.rod(a, madd(a, d, 7 * h), rad * 2.4, rad * 1.5, Q(8, 5, 4), lod === 0);
          K.rod(madd(c, d, -7 * h), c, rad * 1.5, rad * 2.4, Q(8, 5, 4), lod === 0);
        });
    };
    const cableR = Q(0.42, 0.55, 0.8) * h;
    for (let s = 0; s < ns; s++) {
      const a = s * span,
        d = dirOf(a),
        t = tanOf(a),
        m = mods.find((q) => q.type === 'node' && q.span === s);
      const rimIn = Math.hypot(...[m.F.f(m.F.L / 2, -m.hu, 0)].map((p) => Math.abs(dot(p, d))));
      const W = (x, y, z) => [d[0] * x + t[0] * z, y, d[2] * x + t[2] * z];
      const x0 = X(20),
        x1 = rimIn + 2 * k;
      K.scope('p' + s);
      on('shell', () => K.rod(W(x0, 0, 0), W(x1, 0, 0), tr, tr, Q(20, 12, 8)));
      //
      const rootL = 12 * h;
      on('shellG', () => {
        K.rev(
          W(x0, 0, 0),
          d,
          [
            [0, tr * 1.6],
            [6.5 * h, tr * 1.6],
            [6.5 * h, tr * 1.25],
            [rootL, tr * 1.25],
            [rootL, 0],
          ],
          Q(28, 16, 8),
          { crease: 0.45 },
        );
      });
      on('shellG', () =>
        K.rev(
          W(x1 + 1, 0, 0),
          mul(d, -1),
          [
            [0, 0],
            [0, 8.5 * k],
            [4 * k, 8.5 * k],
            [11 * k, tr * 1.5],
            [14 * k, tr * 1.1],
            [14 * k, tr * 0.9],
          ],
          Q(28, 16, 8),
        ),
      );
      if (lod < 2)
        on('steel', () =>
          K.rev(
            W(x0, 0, 0),
            d,
            [
              [rootL - 1, 0],
              [rootL - 1, tr * 1.45],
              [rootL + 0.3, tr * 1.45],
              [rootL + 0.3, 0],
            ],
            Q(24, 12, 8),
          ),
        );
      //
      const ta = x0 + 2 * h,
        tb = rimIn + 1.5 * k;
      const nbay = Math.max(5, Math.round((tb - ta) / (15 * h)));
      const sec = (q) => {
        const wide = Math.min(
            mix(11.5, 6.2, smooth(0, 0.55, q)) * h + 5 * k * smooth(0.8, 1, q),
            q > 0.7 ? Math.max(m.F.L / 2 - 8 * k, 7 * h) : 1e9,
          ),
          deep = mix(10, 5.8, smooth(0, 0.5, q)) * h + 3.2 * k * smooth(0.8, 1, q);
        return [Math.max(deep, tr + 1.5), Math.max(wide, tr + 1.5)];
      };
      const C4 = (i, c) => {
        const q = i / nbay,
          [dp, wd] = sec(q);
        return W(mix(ta, tb, q), (c < 2 ? 1 : -1) * dp, (c === 1 || c === 2 ? 1 : -1) * wd);
      };
      const cw = Q(1.6, 1.7, 2.0) * h,
        dw = Q(0.85, 0.95, 1.3) * h;
      on('truss', () => {
        for (let c = 0; c < 4; c++) {
          const path = lin(nbay, (_, i) => C4(i, c));
          b.sweep(
            path,
            lod
              ? [
                  [cw / 2, -cw / 2],
                  [cw / 2, cw / 2],
                  [-cw / 2, cw / 2],
                  [-cw / 2, -cw / 2],
                ]
              : C.PROFILE.chamfer(cw, cw, cw * 0.2),
            { up: [0, 1, 0], crease: 0.5 },
          );
        }
        for (let i = 0; i < nbay; i++)
          for (let c = 0; c < 4; c++) {
            const c2 = (c + 1) % 4,
              fl = (i + c) % 2;
            if (lod === 2 && c % 2 === 1) continue;
            K.beam(C4(fl ? i + 1 : i, c), C4(fl ? i : i + 1, c2), dw, dw, c % 2 ? [0, 1, 0] : t, false);
            if (lod < 2 || i % 2 === 0) if (i > 0) K.beam(C4(i, c), C4(i, c2), dw * 1.1, dw * 1.1, d, false);
          }
      });
      if (lod < 2)
        on('steel', () => {
          for (let i = 1; i < nbay; i++) {
            if (!lod)
              for (let c = 0; c < 4; c++) K.obox(C4(i, c), mul(d, cw * 0.9), [0, cw * 0.65, 0], mul(t, cw * 0.65));
            if (i % 2 === 0) {
              const x = mix(ta, tb, i / nbay);
              K.rod(W(x - 0.5, 0, 0), W(x + 0.5, 0, 0), tr * 1.12, tr * 1.12, Q(20, 12, 8));
              if (!lod)
                for (let c = 0; c < 4; c++) {
                  const p = C4(i, c);
                  K.beam(mix(W(x, 0, 0), p, 0.3), p, dw * 0.7, dw * 0.7, d, false);
                }
            }
          }
        });
      //
      on('steel', () => {
        for (let c = 0; c < 4; c++) {
          const p = C4(0, c),
            e = C4(nbay, c);
          K.beam(madd(p, d, -3 * h), madd(p, d, 3.5 * h), cw * 1.8, cw * 1.8);
          K.beam(madd(e, d, -4 * h), madd(e, d, 3 * h), cw * 1.9, cw * 1.9);
          if (!lod) {
            K.rod(madd(p, t, -cw * 1.4), madd(p, t, cw * 1.4), cw * 0.55, cw * 0.55, 10, true);
          }
        }
      });
      if (lod < 2)
        on('alloy', () => {
          for (const z of [1, -1])
            K.rod(
              W(x0 + rootL * 0.6, tr * 0.75 * z, tr * 0.95),
              W(rimIn - 8 * k, tr * 0.75 * z, tr * 0.95),
              0.42 * h,
              0.42 * h,
              Q(8, 5, 4),
              true,
            );
        });
      K.scope('');
      //
      for (const fq of ns <= 4 ? [0.5, 0.84] : [0.66])
        for (const sy of [1, -1]) {
          const iMid = Math.round(nbay * fq),
            yy = sy > 0 ? yUp : yDn,
            rr = X(sy > 0 ? 13 : 13.5);
          const tgt = mix(C4(iMid, sy > 0 ? 0 : 3), C4(iMid, sy > 0 ? 1 : 2), 0.5);
          on('steel', () => K.beam(C4(iMid, sy > 0 ? 0 : 3), C4(iMid, sy > 0 ? 1 : 2), cw * 1.4, cw * 1.4));
          stay(at(a, rr, yy), tgt, cableR * 1.25);
        }
      b.colCapsule(W(x0, 0, 0), W(x1, 0, 0), 7 * h);
    }
    //
    const clear = (i) => {
      const m = mods[i],
        n2 = mods[(i + 1) % mods.length];
      return n2.type !== 'node' && m.type !== 'node' && !n2.chained;
    };
    const offs = ns <= 3 ? [0.3] : [0.45];
    const used = new Set();
    for (let s = 0; s < ns; s++)
      for (const sd of [1, -1])
        offs.forEach((o) => {
          if (ns > 3 && sd < 0) return;
          const want = s * span + sd * o * span;
          let bi = -1,
            be = 0.2 * span;
          mods.forEach((m, i) => {
            const e =
              Math.abs(Math.atan2(Math.sin(m.a1 - want), Math.cos(m.a1 - want))) +
              (m.type === 'thermal' || mods[(i + 1) % mods.length].type === 'thermal' ? 0.06 * span : 0);
            if (e < be && !used.has(i) && clear(i)) {
              bi = i;
              be = e;
            }
          });
          if (bi < 0) return;
          used.add(bi);
          const m = mods[bi],
            n2 = mods[(bi + 1) % mods.length];
          const c = mix(m.F.f(m.F.L, 0, 0), n2.F.f(0, 0, 0), 0.5),
            aj = Math.atan2(-c[2], c[0]),
            d = dirOf(aj),
            t = tanOf(aj);
          const reach =
            r +
            (m.type === 'thermal' || n2.type === 'thermal'
              ? 12
              : (m.type === 'store' && m.seed < 0.55) || (n2.type === 'store' && n2.seed < 0.55)
                ? 10
                : 4.5) *
              k;
          on('steel', () => {
            K.rev(
              madd(c, t, -1.3 * k),
              t,
              [
                [0, 0],
                [0, 8.4 * k],
                [2.6 * k, 8.4 * k],
                [2.6 * k, 0],
              ],
              Q(24, 14, 8),
            );
            for (const sy of [1, -1])
              K.beam(
                madd(madd(c, d, -5 * k), [0, sy, 0], 5.5 * k),
                madd(madd(c, d, -reach), [0, sy, 0], 4 * k),
                1.8 * k,
                2.4 * k,
              );
            K.rod(
              madd(madd(c, d, -reach), [0, 1, 0], -5.6 * k),
              madd(madd(c, d, -reach), [0, 1, 0], 5.6 * k),
              1.3 * k,
              1.3 * k,
              Q(10, 6, 5),
              true,
            );
          });
          const root = s * span + sd * 0.16 * Math.min(1, 3.5 / ns) * 1.6;
          for (const sy of [1, -1])
            stay(
              at(root, X(sy > 0 ? 13 : 13.5), sy > 0 ? yUp : yDn),
              madd(madd(c, d, -reach), [0, sy, 0], 4 * k),
              cableR,
            );
        });
    //
    b.socket('dock', 'dock', [0, yTop, 0], [0, 1, 0], [1, 0, 0], dockR);
    b.zone('handling', [0, yTop, 0], 14 * h, 0.8, [0, -1, 0], 1.8);
    b.zone('heat', [0, yBrg, 0], 16 * h, 0.4);
    b.light(at(0, 9 * h, yTop + 2), [60, 56, 50], 50, 2);
    G.thr.forEach(([p, d, up], i) => b.socket('spin-thruster-' + (i + 1), 'thruster', p, d, up, 1.15 * k));
    mods
      .filter((m) => m.type === 'node')
      .forEach((m, i) => {
        const p = m.F.f(m.F.L / 2, -m.hu - 12 * k, 0);
        b.socket('spoke-' + (i + 1), 'work', p, mul(m.F.D(0), -1), [0, 1, 0], 4 * k);
        b.socket('tender-' + (i + 1), 'grapple', m.F.f(m.F.L / 2, m.hu + 2.8 * k, 0), m.F.D(0), m.F.T(0), 2 * k);
      });
    for (const z of G.zonesAt) b.zone(...z);
    let nl = 0;
    for (const l of G.lightsAt)
      if (l.big || nl < 3) {
        if (nl++ < 8) b.light(l.p, [220, 170, 110], 70, 8);
      }
    const nseg = Math.round(clamp((TAU * R) / (4 * r), 16, 36));
    for (let i = 0; i < nseg; i++) b.colCapsule(at((i / nseg) * TAU, R), at(((i + 1) / nseg) * TAU, R), r * 1.05);
    for (const m of mods)
      if (m.type === 'thermal' || m.type === 'node') {
        const c = (m.a0 + m.a1) / 2,
          rc = R * Math.cos((m.a1 - m.a0) / 2),
          L = m.F.L * 0.8;
        b.with(() => {
          b.m = [...dirOf(c), 0, 1, 0, ...cross(dirOf(c), [0, 1, 0]), 0, 0, 0];
          if (m.type === 'thermal') b.colBox([rc - 4.5 * k, 0, 0], [m.hu + r + 10 * k, 2 * (m.hv + 3.5 * k), L]);
          else b.colBox([rc, 0, 0], [10 * k, 2 * (m.hv + 7.5 * k), L]);
        });
      }
    b.colCapsule([0, yBrg + X(20), 0], [0, yTop - (20 * h) / 2, 0], X(14));
    b.colHull([...lin(23, (t) => at(t * TAU, X(22), Y(-12))), ...lin(23, (t) => at(t * TAU, X(22), Y(12)))]);
  });
  //
  const X = (x) => (x * HR) / 20,
    y0 = yBrg - stub;
  const sr = X(10.5);
  K.def('stubH', 'paint-grey', 'axle-stub', { age: 0.45, contact: 0.3 });
  K.def('stubS', 'steel', 'bearing-stator', { age: 0.45, contact: 0.6 });
  const bh = Math.min(4, stub * 0.4);
  on('stubS', () =>
    K.lathe(
      [
        [0, yBrg - bh],
        [X(13), yBrg - bh],
        [X(13), yBrg - bh * 0.55],
        [X(15.5), yBrg - bh * 0.55],
        [X(15.5), yBrg - 0.3],
        [X(15.2), yBrg],
        [0, yBrg],
      ],
      NH,
      { crease: 0.45 },
    ),
  );
  const fl = Math.min(2.2, stub * 0.25);
  on('stubH', () =>
    K.lathe(
      [
        [0, y0],
        [X(14), y0],
        [X(14), y0 + fl - 0.3 * Math.min(1, fl)],
        [X(13.7), y0 + fl],
        [sr, y0 + fl],
        [sr, yBrg - 1],
        [0, yBrg - 1],
      ],
      NH,
      { crease: 0.45 },
    ),
  );
  if (lod < 2)
    on('stubS', () => {
      const ng = 8;
      for (let i = 0; i < ng; i++) {
        const a = (i / ng) * TAU,
          t = tanOf(a),
          top = yBrg - Math.min(3, stub * 0.3),
          th = 0.5 * h;
        const side = (o) => [
          madd(at(a, sr - 0.5, y0 + fl - 0.1), t, o),
          madd(at(a, X(13.4), y0 + fl - 0.1), t, o),
          madd(at(a, X(11.3), top), t, o),
          madd(at(a, sr - 0.5, top), t, o),
        ];
        K.hex(side(-th), side(th));
      }
      if (!lod)
        for (let i = 0; i < 24; i++) {
          const a = ((i + 0.5) / 24) * TAU;
          K.rod(at(a, X(13.4), y0 + fl), at(a, X(13.4), y0 + fl + 0.5), 0.4, 0.4, 6, true);
        }
    });
  b.socket('mount', 'mount', [0, y0, 0], [0, -1, 0], [1, 0, 0], X(14));
  b.zone('heat', [0, yBrg, 0], 15 * h, 0.35);
  b.zone('handling', [0, y0, 0], X(16), 0.5);
  b.colHull([...lin(15, (t) => at(t * TAU, X(14), y0)), ...lin(15, (t) => at(t * TAU, X(14), yBrg))]);
  K.flush();
  //
  const spokeMass = ns * 18e3 * R * h * h,
    hubMass = 3.2e6 * h * h * UPY;
  b.body('spin', { mass: lay.mass + spokeMass + hubMass, material: 'assembly' });
  b.body('root', { mass: 9e5 * h * h * (0.5 + stub / 32), material: 'steel' });
  //
  const pick = (type, f = () => 0) => mods.filter((m) => m.type === type).sort((p, q) => f(q) - f(p))[0];
  const mid = (m) => (m.a0 + m.a1) / 2;
  const open = (m) => {
      const i = m.i,
        n = mods.length;
      return [mods[(i + 1) % n], mods[(i + n - 1) % n]].filter((q) => q.type === 'gallery' || q.type === 'quarters')
        .length;
    },
    nd = mid(pick('node', open)),
    gl = pick('gallery', (m) => m.a1 - m.a0 + 0.1 * open(m)),
    th = pick('thermal', (m) => m.a1 - m.a0);
  const v = 1.25 * k;
  b.view('spoke-node', at(nd - (70 * v) / R, R + 35 * v, 75 * v), at(nd, R - 20 * k, 0), 42);
  b.view('gallery', at(mid(gl) - (50 * v) / R, R - 60 * v, 80 * v), at(mid(gl), R, 0), 44);
  b.view('dock-hub', at(span / 2 - 0.25, 115 * h, yTop - 10 * h), [0, yTop - 38 * UPY, 0], 44);
  b.view(
    'radiators-and-stores',
    at(mid(th) + (20 * v) / R, R + 70 * v, -62 * v),
    at(mid(th) + (12 * k) / R, R - 5 * k, 0),
    42,
  );
  b.meta = {
    radius: R,
    tube: 2 * r,
    spokes: ns,
    modules: mods.length,
    spinRate: 0.035,
    gravityG: +((0.035 * 0.035 * R) / 9.81).toFixed(3),
    trimBeforeBalanceM: +lay.rawOffset.toFixed(2),
    ballastKg: mods.filter((m) => m.ballast).map((m) => Math.round(m.ballast)),
    centre: [0, 0, 0],
  };
  return b.build({ demo });
}
