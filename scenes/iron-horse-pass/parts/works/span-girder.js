//
//
//
//
import { CL, sub, mul, mad, cross, nrm, mix, lerp, UP } from './kit.js';
import { CHEAP, CUT, ironwork } from './span-kit.js';

const ERAS = ['main', 'worn', 'main', 'brown', 'worn', 'main', 'mend', 'brown', 'pale', 'main', 'dark', 'worn'];

export function closeGirder(K, Fr, S, o) {
  const { M, J, W, D } = K,
    { P, H, R } = Fr,
    { TOP, NP, pw, TG } = S;
  const BOT = o.bot ?? S.BOT,
    cd = o.cd,
    cw = o.cw,
    I = ironwork(K);
  const yT = TOP - cd / 2,
    yB = BOT + cd / 2,
    in0 = BOT + cd,
    in1 = TOP - cd,
    half = NP / 2;
  K.env = { hw: () => TG, top: TOP, truss: 1 };
  W.flex = [-1e3, 1];
  const ov = 0.8,
    f = cw / 2,
    every = 2;
  for (const sd of [-1, 1]) {
    const seen = sd > 0,
      N = mul(R, sd),
      Q = (x, y, d = 0) => P(x, sd * (TG + d), y);
    const Rc = K.at(o.tag + 'g' + sd, Fr.s0 + Fr.Ln / 2);
    K.detail = 0;
    let ei = sd > 0 ? 0 : 3;
    const look = (g = 1) => {
      const e = ERAS[(ei++ * 3 + Rc.i(3)) % ERAS.length];
      return {
        skip: 1,
        era: e,
        gain: g * (e === 'dark' ? 1.35 : e === 'mend' ? 0.92 : e === 'worn' ? 0.97 : Rc.r(0.95, 1.15)),
        sv: D.gsv ?? 0.05,
      };
    };
    const q = seen ? { gain: 1.05, pri: 1, skip: 1 } : { ...CHEAP, gain: 0.7, skip: 1 };
    const close = (x) => seen && x < 40;
    const hosts = { chord: [], tie: [] };
    const hostAt = (role, x) => (hosts[role].find((h) => x >= h[0] && x <= h[1]) || hosts[role][0] || [])[2];
    //
    for (const [y, role] of [
      [yT, 'chord'],
      [yB, 'tie'],
    ]) {
      if (seen) {
        const gap = 0.04,
          wd = (cd - gap) / 2,
          wa = 0.45;
        for (let l = 0; l < 2; l++) {
          const yy = y + (l - 0.5) * (wd + gap);
          let a = -ov,
            n = ov + pw * (l ? 1.5 : 2.5) + (role === 'tie' ? pw : 0);
          while (a < Fr.Ln + ov - 0.1) {
            let b = Math.min(Fr.Ln + ov, a + n);
            if (Fr.Ln + ov - b < pw) b = Fr.Ln + ov;
            const s = Fr.s0 + (a + b) / 2;
            const m = M(
              role,
              Q(a + 0.012, yy, f - wa / 2 + (l ? 0.03 : 0)),
              Q(b - 0.012, yy, f - wa / 2 + (l ? 0.03 : 0)),
              wa,
              wd,
              N,
              { ...q, ...look(1.08), s, ply3: 1 },
            );
            if (l) hosts[role].push([a, b, m]);
            if (b < Fr.Ln && close(b))
              I.plate(Q(b, yy, f + (l ? 0.03 : 0)), H, N, 1.4, wd * 0.5, m, Fr.s0 + b, 4, 1, 0.055);
            a = b;
            n = pw * 2;
          }
        }
        //
        for (let x = 0.9; x < 40; x += pw / 2)
          if (Math.abs(x / pw - Math.round(x / pw)) > 0.1)
            M('block', Q(x - 0.14, y, f - 0.2), Q(x + 0.14, y, f - 0.2), 0.44, 0.13, N, {
              s: Fr.s0 + x,
              skip: 1,
              gain: 0.85,
              era: 'dark',
              cl: CL.MID,
              keep: K.KEEP2,
            });
        for (let i = 0; i < 8; i++) {
          const a = lerp(-ov, Fr.Ln + ov, i / 8),
            b = lerp(-ov, Fr.Ln + ov, (i + 1) / 8);
          M(role, Q(a, y, -wa / 2), Q(b, y, -wa / 2), cw - wa - 0.02, cd - 0.04, N, {
            ...q,
            ...CHEAP,
            inner: 1,
            ply: [2, 2],
            gap: 0.04,
            gain: 0.85,
            s: Fr.s0 + (a + b) / 2,
          });
        }
      } else
        for (let i = 0; i < 8; i++) {
          const a = lerp(-ov, Fr.Ln + ov, i / 8),
            b = lerp(-ov, Fr.Ln + ov, (i + 1) / 8);
          J.pack(role, Q(a, y), Q(b, y), N, cw, cd, { ...q, nd: 2, na: 2, gap: 0.05, s: Fr.s0 + (a + b) / 2 });
        }
    }
    //
    const postW = (j) => (j === 0 || j === NP ? 1.15 : j % every === 0 ? (o.post ?? 1.05) : 0);
    for (let j = 0; j <= NP; j += every) {
      const x = j * pw,
        s = Fr.s0 + x,
        w = postW(j),
        cl = close(x);
      if (!seen) {
        J.pack('endpost', Q(x, BOT - 0.2), Q(x, TOP), N, cw, w, { ...q, s, na: 2, nd: 2 });
        continue;
      }
      //
      J.pack('endpost', Q(x, in0), Q(x, in1), N, cw * 0.8, w * 0.9, {
        ...q,
        ...look(1.0),
        s,
        real: 1,
        nd: 2,
        na: 2,
        gap: 0.04,
      });
      let m;
      for (const e of [-1, 1])
        m =
          M(
            'endpost',
            Q(x + (e * w) / 4, BOT - 0.3 - (e > 0 ? 0.06 : 0), f + 0.13),
            Q(x + (e * w) / 4, TOP - 0.02, f + 0.13),
            0.26,
            w / 2 - 0.05,
            N,
            { ...q, ...look(1.08), s, open: 1 },
          ) || m;
      for (const [y, role] of [
        [yT, 'chord'],
        [yB, 'tie'],
      ]) {
        if (cl)
          I.plate(
            Q(x, y + (role === 'chord' ? -0.12 : 0.12), f + 0.26),
            H,
            N,
            w + 0.24,
            0.3,
            hostAt(role, x),
            s,
            4,
            2,
            0.05,
          );
        else
          J.box(Q(x, y, f + 0.28), H, N, w + 0.3, 0.05, cd * 0.4, {
            s,
            shadow: false,
            vis1: 1,
            still: 1,
            quiet: 1,
            cl: CL.MID,
            keep: K.KEEP2,
          });
      }
      if (cl)
        for (const t of [0.55]) I.plate(Q(x, lerp(in0, in1, t), f + 0.26), H, N, w + 0.02, 0.12, m, s, 2, 1, 0.05);
      if (j && j < NP) {
        M('bolster', Q(x - 1.6, BOT - 0.22), Q(x + 1.6, BOT - 0.22), cw * 0.9, 0.44, N, {
          ...look(1.0),
          pri: 1,
          s,
          open: 3,
        });
        //
        M('strain', P(x, -TG - f - 0.3, BOT - 0.72), P(x, TG + f + 0.75 + Rc.s(0.1), BOT - 0.72), 0.5, 0.65, UP, {
          ...look(1.0),
          s,
          open: 3,
          floor3: 1,
          pri: 1,
        });
      }
    }
    for (let j = 0; j < NP; j += every) {
      const xa = j * pw,
        xb = (j + every) * pw,
        xm = (xa + xb) / 2,
        s = Fr.s0 + xm,
        cl = close(xa);
      const gr = 1 - Math.min(j, NP - every - j) / Math.max(1, half - every);
      const sz = lerp(o.dg[0], o.dg[1], gr);
      const a0 = xa + postW(j) / 2,
        b0 = xb - postW(j + every) / 2;
      const hh = in1 - in0,
        run = hh * (D.grun ?? 0.9),
        sb = 0.4; //
      const fa = a0 + sz * 0.55,
        fb = b0 - sz * 0.55,
        ha = fa + run,
        hb = fb - run;
      const d = seen ? f - 0.22 : 0;
      const L = (g) => (seen ? { ...look(g), pri: 1, s } : { ...q, s });
      //
      M('strain', Q(ha - sz * 0.2, in1 - sb / 2, d), Q(hb + sz * 0.2, in1 - sb / 2, d), 0.4, sb, N, L(1.05));
      for (const [fx, hx] of [
        [fa, ha],
        [fb, hb],
      ]) {
        const A3 = Q(fx, in0 + 0.05, d),
          B3 = Q(hx, in1 - sb * 0.5, d),
          ax = nrm(sub(B3, A3));
        const m = M('diagonal', A3, B3, 0.4, sz, N, { ...L(1.18), ...CUT });
        if (seen) {
          M('diagonal', Q(fx, in0, -0.32), Q(hx, in1 - sb * 0.5, -0.32), 0.4, sz * 0.9, N, {
            ...CHEAP,
            ...CUT,
            s,
            skip: 1,
            inner: 1,
          });
          //
          const sg = hx > fx ? 1 : -1,
            px = sg > 0 ? a0 : b0;
          M('chock', Q(px, in0 + 0.18, d), Q(px + sg * 1.05, in0 + 0.18, d), 0.5, 0.36, N, {
            ...look(0.95),
            era: 'dark',
            gain: 1.2,
            s,
            open: 3,
            main1: 1,
          });
          if (cl) {
            I.plate(mad(mix(A3, B3, 0.5), N, 0.2), nrm(cross(N, ax)), N, sz + 0.03, 0.12, m, s, 2, 1, 0.05);
            //
            I.plate(Q(hx + sg * 0.1, in1 - sb / 2, d + 0.2), H, N, 1.0, 0.16, m, s, 3, 1, 0.05);
          }
        }
      }
      if (seen) {
        const c = { ...CUT, sec: 1, main1: 1, s };
        //
        M('endpost', Q(xm, in0, d - 0.06), Q(xm, in1 - sb, d - 0.06), 0.36, 0.4, N, { ...look(1.15), main1: 1, s });
        for (const e of [-1, 1])
          I.tie(Q(xm + e * 0.38, BOT - 0.4, f + 0.0), Q(xm + e * 0.38, TOP + 0.2, f + 0.0), 0.065, H, s, cl ? 1 : 0);
        J.box(Q(xm, BOT - 0.1, 0), H, UP, 1.1, 0.2, cw + 0.1, { s, shadow: false });
        if (cl)
          for (const [y, role] of [
            [yT, 'chord'],
            [yB, 'tie'],
          ])
            I.plate(
              Q(xm, y + (role === 'chord' ? -0.22 : 0.22), f + 0.03),
              H,
              N,
              1.1,
              0.18,
              hostAt(role, xm),
              s,
              4,
              1,
              0.05,
            );
        //
        for (const sg of [-1, 1])
          M('counter', Q(xm + sg * 0.3, in0, -0.1), Q((sg < 0 ? a0 : b0) - sg * 0.35, in1, -0.1), 0.24, 0.38, N, {
            ...look(1.3),
            ...c,
          });
      } else M('counter', Q(a0 + 0.5, in1, -0.1), Q(b0 - 0.5, in0, -0.1), 0.3, 0.4, N, { ...q, ...CUT, s });
    }
  }
  W.flex = null;
}
