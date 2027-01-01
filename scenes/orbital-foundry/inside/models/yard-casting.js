//
//
//
import {
  T,
  RY,
  basis,
  cbox,
  box,
  rod,
  cyl,
  lathe,
  poly,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  lerp3,
  frameX,
  frameY,
  TAU,
  X,
  Y,
  Z,
  lerp,
} from './yard-geo.js';
import * as P from './yard-parts.js';
import { latticePier, taper, strut, tone, loft, secRect, pinJoint } from './yard-truss.js';
import { KEEL } from './yard-dock.js';
import { transferLayout, shearAt } from './yard-transfer.js';
import { hoodWorks } from '../layers/hull/drive-works.js';

const PI = Math.PI;
const HOT = 'fHot',
  DARK = 'fDark',
  COIL = 'fCoil',
  CER = 'fCeramic',
  SHELL = 'fShell',
  CORE = 'fGate',
  PAINT = 'fPaint';

//
function sector(g, r0, r1, y0, y1, a0, a1, segs, ch = 0.15) {
  const prof = [
    [r0 + ch, y0],
    [r1 - ch, y0],
    [r1, y0 + ch],
    [r1, y1 - ch],
    [r1 - ch, y1],
    [r0 + ch, y1],
    [r0, y1 - ch],
    [r0, y0 + ch],
    [r0 + ch, y0],
  ];
  lathe(g, prof, segs, { crease: 0.5, a0, a1 });
  if (a1 - a0 >= TAU - 1e-4) return;
  for (const [a, sg] of [
    [a0, -1],
    [a1, 1],
  ]) {
    const c = Math.cos(a),
      s = Math.sin(a);
    poly(
      g,
      prof.slice(0, 8).map(([r, y]) => [r * c, y, r * s]),
      [-s * sg, 0, c * sg],
    );
  }
}
const ring = (g, r0, r1, y0, y1, segs = 72, ch = 0.15) => sector(g, r0, r1, y0, y1, 0, TAU, segs, ch);
//
const chanF = (K) => basis(K.dir, K.up, K.side, K.o);
//
const latheF = (K, s = 0) => basis(K.up, K.dir, K.side, K.at(s));

export function buildCastingLine(ctx) {
  const K = transferLayout();
  ctx.movers = ctx.movers || [];
  //
  for (let i = 0; i < 10; i++) ctx.rand();
  buildNozzle(ctx, K);
  buildChannel(ctx, K);
  buildReceiver(ctx, K);
  buildSupports(ctx, K);
  buildRunout(ctx, K);
}

//
//
function buildNozzle(ctx, K) {
  const { kit } = ctx;
  const R = K.mouthR;
  kit.merge(
    frameY(X, K.mouth, Y),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gc = p.g(COIL),
        gr = p.g(CER);
      lathe(
        gd,
        [
          [R - 0.1, -3.0],
          [R + 3.6, -3.0],
          [R + 3.8, -1.8],
          [R + 2.6, 0.2],
          [R + 0.5, 0.5],
          [R, 0.1],
          [R, -3],
        ],
        72,
        { crease: 0.5 },
      );
      ring(gr, R - 0.1, R + 0.8, -0.6, 0.8, 72, 0.12);
      const rc = R + 1.8;
      ring(gh, rc, rc + 1.8, -0.6, 2.6, 72, 0.3);
      for (let j = 0; j < 4; j++) ring(gc, rc - 0.5, rc + 0.1, -0.3 + j * 0.7, 0.25 + j * 0.7, 72, 0.12);
      ring(gd, rc + 1.7, rc + 2.3, 0.4, 1.6, 72, 0.1);
      for (let k = 0; k < 8; k++)
        gd.with(RY(-(PI / 8 + (k * PI) / 4)), () => {
          taper(gd, [R + 6.5, -3.8, 0], [rc + 2.0, 1.0, 0], 1.3, 1.2, 1.1, 1.1, { up: Z });
          cbox(gd, 1.3, 3.6, 1.5, 0.2, [rc + 2.1, 1.0, 0]);
        });
    },
    { at: K.mouth },
  );
}

//
//
//
function buildChannel(ctx, K) {
  const { kit } = ctx;
  const rx = K.railX,
    s0 = K.ch0,
    s1 = K.ch1,
    fc = K.focus;
  const spans = [
    [s0, fc - 2.5],
    [fc + 2.5, s1],
  ];
  kit.merge(
    chanF(K),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gc = p.g(COIL),
        gr = p.g(CER),
        gk = p.g(CORE),
        gp = tone(p.g(PAINT)),
        gl = p.g('fRoll');
      const yokes = [];
      for (const [a, b] of spans) {
        const len = b - a,
          mid = (a + b) / 2;
        const nm = Math.max(2, Math.round(len / 7)),
          ml = len / nm;
        for (let i = 0; i <= nm; i++) if (a + i * ml < s1 - 4) yokes.push(a + i * ml);
        for (const e of [-1, 1]) {
          //
          const yc = K.railY,
            hb = 2.8;
          //
          cbox(gh, len + 1, hb * 0.6, 1.4, 0.2, [mid, yc, e * (rx + 3.2)]);
          cbox(gk, len + 1, 0.4, 2.0, 0.1, [mid, yc + hb * 0.3, e * (rx + 3.2)]);
          cbox(gd, len + 1, 0.4, 2.0, 0.1, [mid, yc - hb * 0.3, e * (rx + 3.2)]);
          for (let i = 0; i < nm; i++) {
            const x = a + (i + 0.5) * ml,
              l = ml - 1.0;
            //
            cbox(gk, l, hb, 1.2, 0.2, [x, yc, e * (rx + 1.9)]);
            for (let j = -1; j <= 1; j++) {
              const xx = x + (j * l) / 3;
              cbox(gk, (l / 3) * 0.45, hb - 0.5, 1.4, 0.1, [xx, yc, e * (rx + 0.8)]);
              cbox(gr, (l / 3) * 0.6, hb - 0.3, 0.35, 0.08, [xx, yc, e * (rx + 0.15)]);
              cbox(gc, (l / 3) * 0.8, hb - 1.1, 0.8, 0.2, [xx, yc, e * (rx + 1.0)]);
            }
            for (const q of [-1, 1]) cbox(gk, l, 0.4, 2.2, 0.1, [x, yc + q * (hb / 2 + 0.15), e * (rx + 1.5)]);
            //
            for (let j = 0; j < 6; j++)
              box(gh, 0.22, 0.35, 1.8, [x + ((j - 2.5) * l) / 6.5, yc + hb / 2 + 0.5, e * (rx + 1.6)]);
            //
            cbox(gp, 2.2, hb * 0.45, 0.9, 0.15, [x, yc, e * (rx + 4.3)]);
          }
          rod(gl, [a, yc - hb * 0.3 - 0.6, e * (rx + 3.4)], [b, yc - hb * 0.3 - 0.6, e * (rx + 3.4)], 0.35, 12, true);
        }
      }
      //
      for (const x of yokes) {
        const F = [],
          N = 16;
        for (let i = 0; i <= N; i++) {
          const th = lerp(PI + 0.1, TAU - 0.1, i / N);
          const c = Math.cos(th),
            s = Math.sin(th);
          const t = norm([0, c * 8.0, -s * (rx + 3.2)]);
          F.push({ p: [x, s * 8.0 - 0.8, c * (rx + 3.2)], t, s: X, n: cross(X, t), d: i, k: 1 });
        }
        loft(gd, F, secRect(1.5, 1.6, 0.3));
        cbox(gd, 2.4, 2.6, 4.4, 0.3, [x, -9.6, 0]);
      }
      //
      const sp0 = 3,
        sp1 = s1 - 4;
      cbox(gh, sp1 - sp0, 3.0, 4.6, 0.4, [(sp0 + sp1) / 2, -12.0, 0]);
      for (const e of [-1, 1]) {
        cbox(gd, sp1 - sp0, 0.5, 1.0, 0.1, [(sp0 + sp1) / 2, -10.7, e * 2.5]);
        cbox(gd, sp1 - sp0, 0.5, 1.0, 0.1, [(sp0 + sp1) / 2, -13.3, e * 2.5]);
        for (let x = sp0 + 2; x < sp1 - 1; x += 3.5) box(gd, 0.4, 2.6, 0.5, [x, -12.0, e * 2.4]);
      }
      cbox(gd, 2, 4.0, 6.0, 0.4, [sp1, -12.0, 0]);
      cbox(gd, 2, 4.0, 6.0, 0.4, [sp0, -12.0, 0]);
    },
    { at: K.at(K.L / 2) },
  );
  //
  kit.merge(
    latheF(K, fc),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gc = p.g(COIL),
        gr = p.g(CER),
        gk = p.g(CORE);
      const r = 6.0;
      ring(gr, r, r + 0.5, -1.3, 1.3, 96, 0.1);
      for (let j = 0; j < 3; j++) ring(gc, r + 0.4, r + 1.4, -1.2 + j * 0.82, -0.55 + j * 0.82, 96, 0.15);
      for (const e of [-1, 1]) ring(gk, r + 0.3, r + 2.6, e * 1.6 - 0.4, e * 1.6 + 0.4, 96, 0.2);
      ring(gh, r + 1.4, r + 2.2, -1.3, 1.3, 96, 0.1);
      for (let k = 0; k < 8; k++)
        gd.with(RY((k / 8) * TAU + PI / 8), () => cbox(gd, 1.0, 4.3, 1.3, 0.15, [r + 2.5, 0, 0]));
      taper(gd, [-(r + 2.0), 0, 0], [-11, 0, 0], 4.2, 3.4, 4.4, 3.8, { up: Y });
    },
    { at: K.at(fc) },
  );
}

//
//
//
function buildReceiver(ctx, K) {
  const { kit } = ctx;
  const { c, r: R, y0, y1 } = K.recv,
    ri = K.intakeR,
    N = 96;
  const floor = KEEL.top - c[1];
  kit.merge(
    T(...c),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gc = p.g(COIL),
        gs = tone(p.g(SHELL)),
        gp = tone(p.g(PAINT)),
        gf = tone(p.g('fFrame'));
      // body
      lathe(
        gs,
        [
          [0, y0 - 2.5],
          [R * 0.6, y0 - 2.2],
          [R * 0.85, y0 - 1.4],
          [R - 0.4, y0 - 0.3],
          [R, y0 + 0.8],
          [R, y1],
          [R - 0.6, y1 + 1.2],
          [R - 2.5, y1 + 2.2],
          [0, y1 + 2.6],
        ],
        N,
        { crease: 0.6 },
      );
      //
      for (const y of [y0 + 1.2, y1 - 0.6]) {
        ring(gd, R - 0.3, R + 1.2, y - 1.0, y + 1.0, N, 0.3);
        ring(gh, R + 1.1, R + 1.5, y - 0.4, y + 0.4, N, 0.1);
      }
      //
      for (let j = 0; j < 5; j++) ring(gc, R - 0.1, R + 0.6, -4.4 + j * 0.95, -3.7 + j * 0.95, N, 0.2);
      for (let k = 0; k < 16; k++)
        gd.with(RY((k / 16) * TAU + 0.2), () =>
          cbox(gh, 1.0, y1 - y0 - 2, 1.0, 0.15, [R + 0.9, (y0 + y1) / 2 + 0.3, 0]),
        );
      //
      lathe(
        gf,
        [
          [R + 4, floor - 1],
          [R + 4, floor + 1.5],
          [R + 3, floor + 2.5],
          [R - 4, floor + 2.5],
          [R - 5.5, y0 - 1],
        ],
        N,
        { crease: 0.5 },
      );
      for (const y of [floor + 6, (floor + y0) / 2 + 2]) ring(gd, R - 6, R - 3.4, y, y + 1.2, N, 0.2);
      ring(gd, R - 6, R + 0.5, y0 - 2.8, y0 - 0.6, N, 0.3);
      ring(gf, R - 5, R + 2.4, (floor + y0) / 2 + 2, (floor + y0) / 2 + 3.4, N, 0.25);
      for (let k = 0; k < 8; k++)
        gf.with(RY((k / 8) * TAU + PI / 8), () => {
          taper(gf, [R + 2.6, floor + 1.5, 0], [R + 0.9, y0 + 1.5, 0], 2.6, 3.2, 2.0, 1.8, { up: X });
          cbox(gd, 3.4, 1.2, 3.4, 0.2, [R + 2.6, floor + 2.6, 0]);
        });
      //
      for (const e of [-1, 1]) pinJoint(gd, gh, [0, -1.5, e * (R + 1.8)], Z, 2.8, 1.4, { segs: 40 });
      //
      for (const e of [-1, 1])
        gp.with(RY(e * 1.95), () => {
          cbox(gp, 3.4, 5, 5.5, 0.4, [R + 2.4, y0 + 3.5, 0]);
          cbox(gd, 3.9, 0.8, 6, 0.15, [R + 2.4, y0 + 6.2, 0]);
          for (let j = 0; j < 4; j++) box(gd, 0.3, 0.4, 4, [R + 4.15, y0 + 2 + j, 0]);
        });
    },
    { at: c },
  );
  //
  const inward = mul(K.inN, -1);
  kit.merge(
    frameY(inward, K.intake, K.side),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gc = p.g(COIL),
        gr = p.g(CER),
        gs = tone(p.g(SHELL));
      lathe(
        gr,
        [
          [0, 1.5],
          [ri, 1.5],
          [ri, -0.4],
          [ri + 0.5, -1.2],
          [ri + 1.2, -1.4],
        ],
        N,
        { crease: 0.5 },
      );
      lathe(
        gh,
        [
          [ri + 1.2, -1.4],
          [ri + 2.2, -1.4],
          [ri + 2.6, -1.0],
          [ri + 2.6, 1.6],
          [ri + 2.0, 2.2],
        ],
        N,
        { crease: 0.5 },
      );
      for (let j = 0; j < 2; j++) ring(gc, ri + 2.5, ri + 3.1, -0.8 + j * 1.0, -0.1 + j * 1.0, N, 0.15);
      lathe(
        gs,
        [
          [ri + 2.0, 2.0],
          [ri + 2.0, 5.5],
          [ri + 1.6, 9],
          [ri - 1.5, 14],
          [ri - 5, 17],
          [0, 17.5],
        ],
        N,
        { crease: 0.7 },
      );
      ring(gd, ri + 1.5, ri + 2.6, 5.0, 6.0, N, 0.2);
      for (let k = 0; k < 12; k++)
        gh.with(RY(((k + 0.5) / 12) * TAU), () => {
          taper(gh, [ri + 2.1, 3, 0], [ri + 2.1, 5.5, 0], 0.9, 0.8, 0.9, 0.8, { side: Z });
          taper(gh, [ri + 2.1, 5.5, 0], [ri + 1.7, 9, 0], 0.9, 0.8, 0.9, 0.8, { side: Z });
          taper(gh, [ri + 1.7, 9, 0], [ri - 1.4, 14, 0], 0.9, 0.8, 0.9, 0.8, { side: Z });
        });
      ring(gd, ri + 1.5, ri + 2.8, 2.2, 3.4, N, 0.25);
      for (let k = 0; k < 12; k++) gd.with(RY((k / 12) * TAU), () => cbox(gd, 1.2, 3.6, 1.0, 0.15, [ri + 3.0, 0.6, 0]));
    },
    { at: c },
  );
}

//
function buildSupports(ctx, K) {
  const { kit } = ctx;
  const fwd = norm([K.dir[0], 0, K.dir[2]]),
    lat = cross(fwd, Y);
  const c = K.recv.c;
  kit.merge(
    T(0, 0, 0),
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gj = p.g('dJoint'),
        gk = tone(p.g('dKeel')),
        gs = tone(p.g('fFrame'));
      //
      const top = K.at(K.focus, 0, -14.4);
      gj.with(chanF(K), () => cbox(gj, 7, 2.6, 7.5, 0.3, [K.focus, -14.6, 0]));
      const foot = [top[0] - 1, KEEL.top - 1, top[2]];
      latticePier(p, foot, top, 13, 12, 6.5, 6.5, {
        bay: 5,
        x: true,
        chord: 'fFrame',
        brace: 'fBrace',
        core: 'dJoint',
        coreK: 0.14,
        rc: 0.65,
      });
      for (const e of [-1, 1]) strut(gs, gj, [foot[0] + e * 15, KEEL.top, foot[2] - 1], lerp3(foot, top, 0.6), 0.6);
      //
      for (const e of [-1, 1]) strut(gs, gj, [-426, -34, e * 8], K.at(4, e * 2, -13.2), 1.0);
      for (const e of [-1, 1]) strut(gs, gj, add(K.mouth, [1, -9.5, e * 4]), K.at(3.5, e * 2.5, -11), 0.6);
      //
      const tail = K.at(K.ch1 - 4, 0, -12.0);
      for (const e of [-1, 1])
        strut(gs, gj, madd(tail, lat, e * 2.5), madd(madd(add(c, [0, -6, 0]), fwd, -K.recv.r - 1), lat, e * 5), 0.9);
      //
      for (const e of [-1, 1]) {
        const a = K.at(K.ch1, e * (K.railX + 3.2), K.railY);
        const q = sub(a, K.intake),
          r = norm(madd(q, K.inN, -(q[0] * K.inN[0] + q[1] * K.inN[1] + q[2] * K.inN[2])));
        strut(gs, gj, a, madd(madd(K.intake, r, K.intakeR + 2.6), K.inN, -2.8), 0.8);
      }
      //
      const kz = KEEL.z + KEEL.hw;
      for (const e of [-8, 0, 8]) {
        const x = c[0] + e,
          zo = c[2] + K.recv.r + 2 - Math.abs(e) * 0.3;
        taper(gk, [x, KEEL.top - 4, kz - 5], [x, KEEL.top - 2.5, zo], 3, 6, 3, 3, { ch: 0.4 });
        strut(gs, gj, [x, KEEL.top - 22, kz - 3], [x, KEEL.top - 4, zo - 2], 1.0);
      }
      //
      const D = K.cast;
      gh.with(frameX(D.dir, Y, D.o), () => {
        const w = D.w / 2,
          h = D.h / 2;
        taper(gh, [-8, 0, 0], [-3, 0, 0], D.w + 6, 8.5, D.w + 4.4, 7, { ch: 0.8 });
        cbox(gd, 1.4, 8.4, D.w + 5.6, 0.3, [-3, 0, 0]);
        for (const e of [-1, 1]) {
          cbox(gh, 3.4, 2.2, D.w + 4.4, 0.3, [-1.2, e * (h + 1.2), 0]);
          cbox(gh, 3.4, D.h + 0.4, 2.0, 0.2, [-1.2, 0, e * (w + 1.2)]);
          cbox(p.g(COIL), 0.8, 0.7, D.w + 1.6, 0.1, [0.8, e * (h + 0.45), 0]);
          cbox(p.g(COIL), 0.8, D.h + 0.2, 0.7, 0.1, [0.8, 0, e * (w + 0.45)]);
        }
      });
    },
    { at: c },
  );
}

//
function buildRunout(ctx, K) {
  const { kit } = ctx;
  const C = K.cast,
    L = C.len;
  const hw = C.w / 2 + 0.6,
    yb = -C.h / 2;
  const F = frameX(C.dir, Y, C.o);
  const sh1 = C.shear + C.pitch * 0.4;
  kit.merge(
    F,
    (p) => {
      const gh = tone(p.g(HOT)),
        gd = p.g(DARK),
        gr = p.g('fRoll'),
        gk = tone(p.g('dKeel')),
        gp = tone(p.g(PAINT));
      const len = L + 8,
        mid = len / 2;
      for (const e of [-1, 1]) {
        cbox(gh, len, 2.8, 0.7, 0.12, [mid, yb - 1.0, e * (hw + 0.35)]);
        cbox(gd, len, 0.4, 1.4, 0.08, [mid, yb + 0.5, e * (hw + 0.4)]);
        cbox(gd, len, 0.4, 1.4, 0.08, [mid, yb - 2.5, e * (hw + 0.35)]);
        cbox(gd, L - sh1 - 3, 0.4, 1.0, 0.08, [(L + sh1 + 3) / 2, -yb + 0.8, e * (hw - 0.4)]);
      }
      for (let x = 1.5; x < len; x += 1.8)
        P.cylAlong(gr, [x, yb - 0.45, -hw], [x, yb - 0.45, hw], 0.42, 12, { caps: false });
      for (let x = sh1 + 3.5; x < L; x += 4)
        for (const e of [-1, 1]) {
          cbox(gd, 0.6, 4.2, 0.6, 0.08, [x, yb + 2.4, e * (hw + 0.6)]);
          cbox(gd, 0.6, 0.5, 1.6, 0.08, [x, -yb + 0.8, e * hw]);
        }
      //
      for (const e of [-1, 1]) {
        cbox(gh, 3.2, 8, 1.6, 0.25, [4.5, 0.3, e * (hw + 1.4)]);
        cbox(gd, 2.2, 2.4, 1.2, 0.2, [4.5, 1.8, e * (hw + 2.7)]);
        gd.with(T(4.5, 0, e * 2), () => cyl(gd, 0.6, 5.4, 7, 16, { ch: 0.1 }));
      }
      cbox(gh, 2.8, 1.4, 2 * hw + 4.4, 0.25, [4.5, 4.8, 0]);
      cbox(gd, 2.8, 1.2, 2 * hw + 4.4, 0.2, [4.5, -4.0, 0]);
      P.cylAlong(gr, [4.5, -yb + 0.75, -hw], [4.5, -yb + 0.75, hw], 0.72, 20);
      cbox(gk, len + 4, 3.4, 5, 0.4, [mid + 2, yb - 4.4, 0]);
      //
      const w = hw + 1.8;
      hoodWorks(p, L, w);
    },
    { at: C.at(L / 2) },
  );
  //
  kit.merge(
    T(0, 0, 0),
    (p) => {
      const gj = p.g('dJoint'),
        gs = tone(p.g('fFrame')),
        gk = tone(p.g('dKeel'));
      const kz = KEEL.z + KEEL.hw,
        y = KEEL.top - 1.5;
      const xs = [6, 20, 34];
      for (const x of xs) {
        const q = C.at(x, 0, yb - 5.5),
          zo = q[2] + 6;
        taper(gk, [q[0], y - 1.5, kz - 8], [q[0], y - 0.5, zo], 2.6, 5, 2.6, 3, { ch: 0.3 });
        strut(gs, gj, [q[0], KEEL.top - 20, kz - 3], [q[0], y - 2, zo - 1.5], 0.8);
        cbox(gj, 5, 2.4, 5, 0.3, [q[0], q[1] - 1, q[2]]);
        latticePier(p, [q[0], y, q[2]], [q[0], q[1] - 1.5, q[2]], 7, 7, 4.5, 4.5, {
          bay: 5,
          chord: 'fFrame',
          brace: 'fBrace',
        });
        cbox(gj, 8, 2, 8, 0.3, [q[0], y + 0.8, q[2]]);
      }
      const a = C.at(xs[0], 0, 0),
        b = C.at(xs[2], 0, 0);
      taper(gk, [a[0] - 1.5, y - 0.5, a[2] + 4.5], [b[0] + 1.5, y - 0.5, b[2] + 4.5], 2.2, 2.6, 2.2, 2.6, { ch: 0.3 });
    },
    { at: C.at(L / 2) },
  );
  kit.define('fShear', (p) => {
    const gm = p.g('dMech'),
      gd = p.g(DARK),
      gr = p.g('dRam');
    for (const e of [-1, 1]) {
      cbox(gm, 3.0, 9, 1.5, 0.25, [0, 0.6, e * (hw + 2.0)]);
      cbox(gd, 4.2, 1.4, 2.0, 0.2, [0, -3.6, e * (hw + 2.0)]);
      gd.with(T(0, 0, e * 1.8), () => cyl(gd, 0.7, 5.8, 8, 16, { ch: 0.1 }));
      rod(gr, [0, 4.6, e * 1.8], [0, 3.2, e * 1.8], 0.35, 10);
    }
    cbox(gm, 2.6, 1.6, 2 * hw + 5.6, 0.25, [0, 5.2, 0]);
    cbox(gd, 1.4, 1.2, C.w + 1, 0.15, [0, 3.0, 0]);
    cbox(gd, 2.4, 1.2, 2 * hw + 5, 0.2, [0, -4.2, 0]);
  });
  const grp = kit.group('fShear');
  kit.place('fShear', T(0, 0, 0), { seed: 0.3, group: grp.index });
  ctx.movers.push({ group: grp, at: (t) => frameX(C.dir, Y, C.at(shearAt(t).s)) });
}
