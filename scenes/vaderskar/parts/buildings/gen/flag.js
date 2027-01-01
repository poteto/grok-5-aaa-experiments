import { makeRng, clamp, lerp, smooth, mix3, noise3, T, RY, RX, chain } from '../core/geo.js';
import { TAU, grid, rod, blk, bolt, pol, onRing } from './lighthouse-util.js';
import { makeCloth } from './flag-cloth.js';
import { sharedGust } from './flag-wind.js';

const BLUE = [0.015, 0.12, 0.36],
  YELLOW = [0.92, 0.6, 0.0];

export function build(g, spec = {}, ctx = {}) {
  const lod = g.lod || 0,
    seed = (ctx.seed ?? 1) | 0;
  const R = makeRng(seed * 7 + 3);
  const kind = spec.flag === 'sweden' || spec.flag === 'flag' ? 'sweden' : 'pennant';
  const H = spec.h >= 3 && spec.h <= 30 ? spec.h : R.range(10, 12);
  const gilt = spec.finial ? spec.finial === 'gilt' || spec.finial === 'gold' : R() < 0.7;
  const fade = R.range(0, 0.12);
  const wind = ctx.wind || { dir: [1, 0], speed: 5.5 };
  const wd = wind.dir || [1, 0];
  const yaw = Math.atan2(-wd[1], wd[0]);
  const speed = wind.speed ?? 5.5;
  const ground = (x, z) => {
    const h = ctx.ground ? ctx.ground(x, z) : 0;
    return Number.isFinite(h) ? h : 0;
  };
  const cov = ctx.cover ? ctx.cover(0, 0) || {} : {};
  const onRock = (cov.rock || 0) > 0.6;
  const r0 = clamp(0.0068 * H, 0.05, 0.1),
    r1 = r0 * 0.45;
  const ballR = clamp(0.0085 * H, 0.06, 0.12);
  const top = H - ballR * 2 - 0.08;
  const rAt = (y) => lerp(r0, r1, Math.pow(clamp(y / top), 1.1));
  const WHITE = [0.86, 0.86, 0.84];
  g.push(RY(yaw));
  const cyw = Math.cos(yaw),
    syw = Math.sin(yaw);
  const gnd = (x, z) => ground(x * cyw + z * syw, -x * syw + z * cyw);
  let lo = 0;
  for (let i = 0; i < 8; i++) lo = Math.min(lo, gnd(Math.cos(i) * 0.3, Math.sin(i) * 0.3));
  lo = Math.max(lo, -1.5);
  const seg = [16, 10, 6][lod],
    rows = [14, 4, 1][lod];
  g.use('enamel', WHITE, 0.45, 0);
  g.age = 0.35;
  g.seed = R();
  g.ao = 1;
  g.wear = 0;
  const col = [0, 0, 0];
  grid(g, seg, rows, (s, t, o) => {
    const a = s * TAU,
      y = lerp(0.05, top, lod === 0 ? Math.pow(t, 1.6) : t),
      r = lod === 2 ? Math.max(rAt(y) * 1.2, 0.06) : rAt(y) * (lod ? 1.08 : 1);
    o.p[0] = Math.sin(a) * r;
    o.p[1] = y;
    o.p[2] = Math.cos(a) * r;
    o.n[0] = Math.sin(a);
    o.n[1] = 0.005;
    o.n[2] = Math.cos(a);
    o.u = a * r0;
    o.v = y;
    const dirt =
      (1 - smooth(0.1, 0.9, y)) * 0.35 + Math.exp(-((y - 1.5) ** 2) / 0.08) * 0.12 * (0.5 + 0.5 * Math.cos(a - 1.6));
    const k = 1 - dirt - 0.04 * noise3(a * 2, y, seed);
    col[0] = WHITE[0] * k;
    col[1] = WHITE[1] * k * (1 - dirt * 0.1);
    col[2] = WHITE[2] * k * (1 - dirt * 0.25);
    g.col = col;
  });
  g.use('enamel', WHITE, 0.4, 0);
  if (lod < 2)
    g.lathe(
      [
        [r1, top - 0.01],
        [r1 * 1.25, top],
        [r1 * 1.25, top + 0.05],
        [r1 * 0.6, top + 0.07],
        [r1 * 0.5, top + 0.1],
      ],
      seg,
    );
  if (gilt) g.use('plain', [0.9, 0.6, 0.18], 0.35, 0.6);
  else g.use('enamel', WHITE, 0.35, 0);
  const by = H - ballR;
  if (lod === 0) g.blobAt(0, by, 0, ballR, ballR, ballR, 16, 10);
  else if (lod === 1) g.blobAt(0, by, 0, ballR, ballR, ballR, 8, 5);
  else
    g.lathe(
      [
        [0, by - ballR],
        [ballR * 1.1, by],
        [0, by + ballR],
      ],
      4,
    );
  const zinc = () => {
    g.use('metal', [0.42, 0.43, 0.44], 0.45, 1);
    g.age = 0.45;
  };
  if (lod < 2) {
    g.use('concrete', [0.24, 0.23, 0.21], 0.9);
    g.age = 0.5;
    const fr = onRock ? 0.2 : 0.24;
    g.lathe(
      [
        [fr + (onRock ? 0.12 : 0.03), lo - 1.6],
        [fr + (onRock ? 0.06 : 0.01), -0.1],
        [fr, 0.06],
        [fr - 0.03, 0.09],
        [0, 0.09],
      ],
      lod ? 8 : 16,
    );
    zinc();
    const bh = 0.75;
    if (lod === 0) {
      blk(g, -0.14, 0.09, -0.14, 0.14, 0.105, 0.14, 0.004, 'y');
      for (const s of [-1, 1]) {
        g.bx(-0.07, 0.1, s * (r0 + 0.012) - 0.006, 0.07, bh, s * (r0 + 0.012) + 0.006, { skip: 'y' });
        g.bx(-0.11, 0.1, s * (r0 + 0.012) - 0.006, 0.11, 0.3, s * (r0 + 0.012) + 0.006, { skip: 'y' });
        for (const y of [0.22, bh - 0.1])
          g.in(chain(T(0, y, s * (r0 + 0.018)), RY(s > 0 ? 0 : Math.PI)), () => bolt(g, 0, 0, 0, 0.018));
        for (const x of [-0.11, 0.11])
          g.in(chain(T(x, 0.105, s * 0.115), RX(-Math.PI / 2)), () => bolt(g, 0, 0, 0, 0.014));
      }
      g.tube(
        [
          [0, bh - 0.1, r0 + 0.03],
          [0.02, bh - 0.1, r0 + 0.06],
          [0.12, bh - 0.2, r0 + 0.06],
        ],
        0.008,
        { seg: 5 },
      );
    } else
      for (const s of [-1, 1])
        g.bx(-0.07, 0.1, s * (r0 + 0.012) - 0.008, 0.07, bh, s * (r0 + 0.012) + 0.008, { skip: 'y' });
  } else {
    g.use('enamel', WHITE, 0.45, 0);
    g.bx(-0.07, lo - 1.6, -0.07, 0.07, 0.1, 0.07, { skip: 'y' });
  }
  const pen = kind === 'pennant';
  const L = pen ? clamp(H * 0.4, 1.5, 6) : clamp(H / 4, 1.2, 4.8);
  const CH = pen ? L / 8 : L / 1.6;
  const hx = r1 + (pen ? 0.12 : 0.045),
    hy = top - (pen ? 0.06 : 0.03);
  if (lod === 0) {
    const cleatY = 1.5,
      ca = 0.9;
    const cp = (d, y, a = ca) => pol(rAt(y) + d, a, y);
    const rope = () => {
      g.use('rope', [0.62, 0.6, 0.55], 0.9);
    };
    rope();
    const rr = 0.008,
      rs = 4;
    const hoistBot = hy - CH;
    g.tube(
      [
        [r1 + 0.01, top + 0.03, 0],
        [hx, hy + 0.01, 0],
      ],
      rr,
      { seg: rs, caps: false },
    );
    const n = 8,
      leg = (off, a1) => {
        const p = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const y = lerp(off ? top + 0.02 : hoistBot, cleatY + 0.05, t);
          const sx = off ? r1 + 0.015 : hx,
            sz = off ? 0.02 : 0;
          const e = cp(0.03, cleatY, a1);
          const bow = Math.sin(t * Math.PI) * 0.03;
          p.push([lerp(sx, e[0], t) + bow, y, lerp(sz, e[2], t)]);
        }
        return p;
      };
    g.tube(leg(0, ca), rr, { seg: rs, caps: false });
    g.tube(leg(1, ca + 0.5), rr, { seg: rs, caps: false });
    if (lod === 0) {
      g.use('metal', [0.6, 0.6, 0.6], 0.35, 1);
      g.age = 0.2;
      g.in(onRing(rAt(cleatY), ca + 0.25, cleatY), () => {
        g.bx(-0.012, -0.04, -0.005, 0.012, 0.04, 0.025, { skip: 'z' });
        g.tube(
          [
            [0, -0.1, 0.04],
            [0, -0.06, 0.03],
            [0, 0.06, 0.03],
            [0, 0.1, 0.04],
          ],
          (t) => 0.006 + 0.006 * Math.sin(t * Math.PI),
          { seg: 6 },
        );
        rope();
        for (let i = 0; i < 4; i++) {
          const s = i & 1 ? 1 : -1,
            z = 0.018 + i * 0.004;
          g.tube(
            [
              [0.02 * s, -0.06, z],
              [0, 0, z + 0.022],
              [-0.02 * s, 0.06, z],
            ],
            0.005,
            { seg: 4, caps: false },
          );
        }
        for (let i = 0; i < 3; i++) {
          const p = [];
          for (let k = 0; k <= 12; k++) {
            const a = (k / 12) * TAU;
            p.push([
              Math.sin(a) * (0.06 + i * 0.01) + i * 0.01,
              -0.2 - i * 0.02 + Math.cos(a) * 0.17,
              0.05 + i * 0.012 + Math.sin(a) * 0.01,
            ]);
          }
          g.tube(p, 0.005, { seg: 4, caps: false });
        }
      });
      g.use('plain', [0.7, 0.7, 0.68], 0.4);
      for (const y of [hy, hoistBot]) g.bx(hx - 0.012, y - 0.02, -0.008, hx + 0.012, y + 0.02, 0.008);
      if (pen) {
        g.use('metal', [0.55, 0.55, 0.56], 0.4, 1);
        rod(g, [r1, top - 0.02, 0], [hx, hy, 0], 0.006, 5);
        g.use('plain', [0.75, 0.75, 0.73], 0.4);
        rod(g, [hx, hy, 0], [hx, hoistBot, 0], 0.008, 6);
        g.tr(hx, hoistBot - 0.12, 0);
        g.lathe(
          [
            [0, -0.06],
            [0.025, -0.05],
            [0.025, 0.05],
            [0.008, 0.07],
            [0.008, 0.12],
          ],
          8,
        );
        g.pop();
      } else {
        g.use('plain', [0.7, 0.7, 0.68], 0.5);
        rod(g, [hx, hy, 0], [hx, hoistBot, 0], 0.007, 5);
      }
    }
  }
  g.pop();
  const nu = pen ? 56 : 44,
    nv = pen ? 7 : 26;
  let gust = null;
  if (ctx.toWorld) {
    const w0 = ctx.toWorld([0, hy, 0]),
      w1 = ctx.toWorld([wd[0], hy, wd[1]]);
    const field = sharedGust([w1[0] - w0[0], w1[2] - w0[2]], speed);
    gust = (t) => field(w0[0], w0[2], t);
  }
  const sample = makeCloth({
    nu,
    nv,
    len: L,
    hgt: CH,
    tip: pen ? 0.06 : CH,
    kind: pen ? 'pennant' : 'flag',
    speed,
    seed,
    origin: [hx, hy, 0],
    gust,
  });
  const fd = pen ? fade + 0.1 : fade;
  const blue = mix3(BLUE, [0.08, 0.17, 0.32], fd),
    yellow = mix3(YELLOW, [0.75, 0.6, 0.22], fd);
  g.push(RY(yaw));
  g.addCloth({
    nu,
    nv,
    pattern: pen ? 'pennant' : 'flag',
    col: blue,
    col2: yellow,
    len: L,
    hgt: CH,
    trans: 0.35,
    sample,
  });
  g.pop();
  return { lodDist: [25, 150], noVolume: true, noFine: true };
}
