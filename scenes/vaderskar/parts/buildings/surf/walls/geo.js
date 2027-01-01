import {
  Geo,
  MAT,
  T,
  RY,
  RZ,
  frame,
  chain,
  sub,
  len,
  norm,
  cross,
  clamp,
  lerp,
  makeRng,
  hash1,
  toCol,
} from '../../core/geo.js';
import { PAL, MODE, PANEL, interior, glazing } from '../../core/kit.js';
import { bh } from '../../core/boards.js';
import { hookState } from '../../core/hooks.js';
import { facadePlan } from './plan.js';
import { wxOf } from './weather.js';
import { plank, bbox, plate, stud } from './mesh.js';

const IRON = 32,
  DOOR = 32;
const timber = (m) => m === 1 || m === 2 || m === 3 || m === 22;
const opt = () => (hookState.options && hookState.options.walls) || {};

function wall(next, g, o) {
  const style = o.style || 'batten';
  if (!o.rough || style === 'horiz' || style === 'plain' || o.keepLayout || opt().layout === false) return next(g, o);
  const q = { ...o, rough: o.rough * 0.8 };
  q.was = { bw: o.batten ?? (style === 'board' ? 0.018 : 0), dep: o.depth ?? (style === 'board' ? 0.02 : 0.022) };
  if (style === 'board' && o.batten === undefined) q.batten = 0.007 + 0.0035 * Math.min(o.rough, 1.4);
  if (o.ragged2) q.ragged2 = o.ragged2 * 0.6;
  return next(g, q);
}
function cladding(next, g, I) {
  const o = I.o;
  chamfer(g);
  I.P.wx = {
    ragged: o.ragged ?? 0.015,
    ragged2: o.ragged2 || 0,
    battenFoot: o.battenFoot ?? 0,
    joint: o.joint || 0,
    was: o.was,
    wear: o.wear,
  };
  if (!I.irr || I.horiz || I.style === 'plain' || !I.P.misc) return next(g, I);
  const house = g.house && g.house.P;
  const L = facadePlan(I.P, house, wxOf(opt()));
  if (I.lod !== 0 || opt().geo === false) return next(g, I);
  const { w, H, nb, pitch, bw, dep, style, holes, top, cut } = I;
  const J = L.J,
    amt = L.amt,
    sev = L.sev,
    ao0 = g.ao;
  const fix = (v) => () => v;
  const pieces = (xa, xb, y0, y1, fn) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i <= 6; i++) {
      const y = (H * i) / 6;
      lo = Math.min(lo, xa(y));
      hi = Math.max(hi, xb(y));
    }
    for (const r of cut([lo, y0, hi, y1], holes)) {
      const A = r[0] > lo ? (y) => Math.max(r[0], xa(y)) : xa,
        B = r[2] < hi ? (y) => Math.min(r[2], xb(y)) : xb;
      if (B(r[1]) - A(r[1]) < 0.004 && B(r[3]) - A(r[3]) < 0.004) continue;
      fn(A, (y) => Math.max(B(y), A(y)), r, r[1] <= y0 + 1e-6);
    }
  };
  const rag = (m, R) => {
    const k = clamp(sev * (L.humble ? 1.2 : 0.6), 0, 1.2) * (o.ragged === 0 ? 0 : 1);
    if (k < 0.15) return null;
    const sl = R.jit(0.008) * k,
      c = R(),
      at = R.range(0.25, 0.75),
      d = R.range(0.008, 0.03) * k;
    if (c < 0.15) return (f) => Math.max(0, sl * (f - 0.5) + Math.abs(sl) / 2) + d * Math.max(0, 1 - f / 0.35);
    if (c < 0.3) return (f) => Math.max(0, sl * (f - 0.5) + Math.abs(sl) / 2) + d * Math.max(0, 1 - (1 - f) / 0.35);
    if (c < 0.45) return (f) => d * 1.3 * Math.max(0, 1 - Math.abs(f - at) / 0.25);
    return (f) => sl * (f - 0.5) + Math.abs(sl) / 2;
  };
  const member = (m, xa, xb, zf0, P) => {
    const R = makeRng(L.seed * 31 + m.i * 7 + 1);
    const foot = P.sides === false ? null : rag(m, R);
    const spans =
      m.splice > m.foot + 0.05
        ? [
            [m.foot, m.splice - 0.003, true],
            [m.splice + 0.003, H + 0.01, false],
          ]
        : [[m.foot, H + 0.01, false]];
    for (const [y0, y1, low] of spans) {
      const dz = low ? -0.004 - R() * 0.004 : 0,
        tw = low ? R.jit(0.006) : 0;
      const kick = (m.r > 0.6 ? (m.r - 0.6) * 0.03 : 0) * sev * (P.sides === false ? 0 : 1);
      const zf = (f, y) => zf0(f, y) + dz + tw * (f - 0.5) + kick * Math.max(0, 1 - (y - y0) / 0.8) ** 2;
      pieces(xa, xb, y0, y1, (A, B, r, first) =>
        plank(g, A, B, r[1], r[3], zf, {
          ...P,
          top,
          cx: m.cx,
          foot: first && y0 === m.foot ? foot : null,
          capB: P.sides !== false && first,
          capT: low && P.sides !== false,
        }),
      );
    }
  };
  for (let k = 0; k < nb; k++) {
    const a = J[k],
      b = J[k + 1],
      m = L.members[k],
      r1 = bh(k, 10, L.seed),
      r2 = bh(k, 11, L.seed);
    g.x1 = r1;
    if (style === 'board') {
      g.ext = (pitch - bw) / 2;
      const xa = k ? (y) => a.x(y) + a.hw(y) : fix(0),
        xb = k < nb - 1 ? (y) => b.x(y) - b.hw(y) : fix(w);
      const tw = (r2 - 0.5) * 0.012 * amt,
        cup = m.cup * 0.004 * amt;
      const zf = (f, y) =>
        dep +
        (r1 - 0.5) * 0.005 +
        (tw + 0.004 * amt * Math.sin(y * m.bow + m.ph)) * (f - 0.5) +
        0.004 * amt * Math.sin(y * 1.7 + r1 * 30) +
        cup * (1 - (2 * f - 1) ** 2);
      member(m, xa, xb, zf, { bev: 0.005, cols: 2, step: 0.6, aux: 0, auxS: 0.25, auxE: 0.5, aoS: 0.5 });
    } else {
      g.ext = pitch / 2;
      const xa = k ? (y) => a.x(y) - 0.004 : fix(0),
        xb = k < nb - 1 ? (y) => b.x(y) + 0.004 : fix(w);
      const z = (r2 - 0.5) * 0.004;
      member(m, xa, xb, (f, y) => z + 0.002 * Math.sin(y * m.bow + m.ph), {
        bev: 0,
        cols: 1,
        step: 0.9,
        sides: false,
        aux: 0,
      });
    }
  }
  if (style !== 'board')
    for (let k = 1; k < nb; k++) {
      const j = J[k],
        m = L.members[nb + k],
        tw = (j.h(7) - 0.5) * 0.014 * amt,
        cup = style === 'lap' ? m.cup * 0.004 * amt : 0;
      g.x1 = j.h(9);
      g.ext = bw / 2;
      const zf = (f, y) =>
        j.d(y) + (tw + 0.005 * amt * Math.sin(y * m.bow + m.ph)) * (f - 0.5) + cup * (1 - (2 * f - 1) ** 2);
      member(
        m,
        (y) => j.x(y) - j.hw(y),
        (y) => j.x(y) + j.hw(y),
        zf,
        {
          bev: style === 'lap' ? 0.0045 : 0.004,
          cols: style === 'lap' ? 2 : 1,
          step: 0.7,
          aux: 1,
          auxS: 0.75,
          auxE: 0.75,
          aoS: 0.8,
        },
      );
    }
  g.aux = 0;
  g.ext = 0;
  g.ao = ao0;
  if (style === 'board') {
    g.use('dark', [0.03, 0.022, 0.018]);
    I.fill(cut([0, 0, w, H], holes), -0.002);
    g.use(I.mat, I.col, 0.9, o.param || 0);
  }
}

function strap(g, x, y, sg, L, z, R) {
  const h = 0.024,
    e = R() < 0.5;
  const X = (pts) => pts.map(([u, v]) => [x + sg * u, y + v]);
  plate(
    g,
    X([
      [0, -h],
      [L * 0.78, -h * 0.6],
      [L * 0.78, h * 0.6],
      [0, h],
    ]),
    z - 0.004,
    z + 0.007,
  );
  plate(
    g,
    X(
      e
        ? [
            [L * 0.76, -h * 0.6],
            [L * 0.83, -h * 1.15],
            [L, 0],
            [L * 0.83, h * 1.15],
            [L * 0.76, h * 0.6],
          ]
        : [
            [L * 0.76, -h * 0.6],
            [L * 0.94, -h * 0.5],
            [L, 0],
            [L * 0.94, h * 0.5],
            [L * 0.76, h * 0.6],
          ],
    ),
    z - 0.004,
    z + 0.0065,
  );
  for (let i = 0; i < 4; i++)
    stud(g, x + sg * L * (0.15 + i * 0.22), y + (i % 2 ? 0.006 : -0.006) * (1 - i / 4), z + 0.007, 0.008, 0.005);
  g.in(T(x + sg * 0.004, y, z + 0.006), () =>
    g.lathe(
      [
        [0, -0.045],
        [0.013, -0.045],
        [0.014, -0.04],
        [0.014, 0.04],
        [0.013, 0.045],
        [0, 0.045],
      ],
      8,
    ),
  );
}
function pull(g, x, y, z) {
  for (const s of [-1, 1]) {
    plate(
      g,
      [
        [x - 0.018, y + s * 0.1 - 0.03],
        [x + 0.018, y + s * 0.1 - 0.03],
        [x + 0.018, y + s * 0.1 + 0.03],
        [x - 0.018, y + s * 0.1 + 0.03],
      ],
      z - 0.004,
      z + 0.006,
    );
    stud(g, x, y + s * 0.115, z + 0.006, 0.007, 0.004);
  }
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([x, y - 0.09 + 0.18 * t, z + 0.004 + 0.045 * Math.sin(Math.PI * t) ** 0.6]);
  }
  g.x3 = 1;
  g.tube(pts, 0.009, { seg: 6, caps: false });
  g.x3 = 0;
}
function hasp(g, x, y, sg, z) {
  plate(
    g,
    [
      [x - sg * 0.16, y - 0.016],
      [x + sg * 0.03, y - 0.02],
      [x + sg * 0.03, y + 0.02],
      [x - sg * 0.16, y + 0.016],
    ],
    z - 0.004,
    z + 0.008,
  );
  stud(g, x - sg * 0.13, y, z + 0.008);
  stud(g, x - sg * 0.07, y, z + 0.008);
  const px = x + sg * 0.01;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const a = (Math.PI * i) / 8;
    pts.push([px + Math.cos(a) * 0.016, y - 0.03 + Math.sin(a) * 0.03 + 0.01, z + 0.02]);
  }
  g.tube([[px + 0.016, y - 0.045, z + 0.02], ...pts, [px - 0.016, y - 0.045, z + 0.02]], 0.005, {
    seg: 5,
    caps: false,
  });
  bbox(g, px - 0.026, y - 0.095, z + 0.01, px + 0.026, y - 0.042, z + 0.032, { grain: 0 }, 0.005);
}
function lever(g, x, y, sg, z) {
  plate(
    g,
    [
      [x - 0.022, y - 0.13],
      [x + 0.022, y - 0.13],
      [x + 0.026, y - 0.12],
      [x + 0.026, y + 0.05],
      [x + 0.022, y + 0.06],
      [x - 0.022, y + 0.06],
      [x - 0.026, y + 0.05],
      [x - 0.026, y - 0.12],
    ],
    z - 0.002,
    z + 0.008,
  );
  g.x3 = 1;
  g.tube(
    [
      [x, y + 0.01, z + 0.005],
      [x, y + 0.01, z + 0.05],
      [x + sg * 0.015, y + 0.01, z + 0.062],
      [x + sg * 0.11, y + 0.008, z + 0.062],
      [x + sg * 0.125, y + 0.008, z + 0.05],
    ],
    (t) => 0.011 - 0.002 * t,
    { seg: 8 },
  );
  g.x3 = 0;
  const c = g.col;
  g.col = [0.005, 0.005, 0.005];
  plate(
    g,
    [
      [x - 0.005, y - 0.09],
      [x + 0.005, y - 0.09],
      [x + 0.005, y - 0.065],
      [x - 0.005, y - 0.065],
    ],
    z + 0.008,
    z + 0.0095,
    0.0005,
  );
  g.col = c;
}

function field(g, x0, y0, x1, y1, z, R) {
  const m = Math.min(0.05, (x1 - x0) * 0.18, (y1 - y0) * 0.18),
    b = 0.012,
    h = 0.012;
  const cx = (x0 + x1) / 2;
  g.ext = (x1 - x0) / 2;
  g.x1 = R();
  const O = [
      [x0 + b, y0 + b],
      [x1 - b, y0 + b],
      [x1 - b, y1 - b],
      [x0 + b, y1 - b],
    ],
    I = [
      [x0 + b + m, y0 + b + m],
      [x1 - b - m, y0 + b + m],
      [x1 - b - m, y1 - b - m],
      [x0 + b + m, y1 - b - m],
    ];
  const V = (p, zz, n) => g.vert(p[0], p[1], zz, n[0], n[1], n[2], p[1] - y0, p[0] - cx);
  const N = [
    [0, -h, m],
    [h, 0, m],
    [0, h, m],
    [-h, 0, m],
  ];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const a = V(O[i], z, N[i]),
      c = V(O[j], z, N[i]),
      d = V(I[j], z + h, N[i]),
      e = V(I[i], z + h, N[i]);
    g.quadI(a, c, d, e);
  }
  const a = V(I[0], z + h, [0, 0, 1]);
  for (let i = 1; i < 4; i++) V(I[i], z + h, [0, 0, 1]);
  g.quadI(a, a + 1, a + 2, a + 3);
  g.ext = 0;
}

function door(g, I) {
  const { p, C, rec, lod } = I,
    { x0, x1, y0, y1 } = p;
  const gate = p.kind === 'gate';
  const dcol = toCol(p.col || (gate ? C.col : PAL.green)),
    dmat = p.mat || (gate ? C.mat : 'trim');
  const age = p.age ?? C.age;
  I.useT();
  I.reveal(rec);
  I.casing(false);
  const z = lod >= 2 ? 0.02 : -rec;
  let style = p.style || (gate ? 'plank' : 'panel');
  if (style === 'glazed' && p.h < 1.5) style = 'panel';
  const full = !!p.full;
  const leaves = p.leaves || (gate || p.w > 1.3 ? 2 : 1),
    lw = p.w / leaves;
  if (p.open && lod < 2) interior(g, x0, y0, x1, y1, p.depth || 3);
  const rough = C.rough ? Math.min(1, C.rough) : 0.3;
  const house = g.house && g.house.P,
    humble = !house || house.kind !== 'cottage';
  for (let l = 0; l < leaves; l++) {
    const a = x0 + l * lw,
      b = a + lw,
      right = (l > 0 && l === leaves - 1) || (leaves > 2 && l % 2 === 1);
    const swing = p.open ? (Array.isArray(p.open) ? p.open[l] || 0 : p.open) : 0;
    let pushed = false;
    if (swing && lod < 2) {
      const hx = !right ? a : b;
      g.push(chain(T(hx, 0, z + 0.03), RY(!right ? -swing : swing), T(-hx, 0, -(z + 0.03))));
      pushed = true;
    }
    const dseed = p.seed ?? hash1(Math.round(x0 * 100) + l, 77);
    const R = makeRng(Math.floor(dseed * 1e5) + 7 + Math.round(y0 * 10));
    const isPlank = style === 'plank' || style === 'hplank',
      hz = style === 'hplank';
    const n = Math.max(3, Math.round((hz ? p.h : lw) / (p.plank || 0.14)));
    const strapL = isPlank ? Math.min(0.55, lw * 0.55) : 0;
    const handle = l === 0 && p.h > 1.3;
    g.panel = g.addPanel({
      kind: DOOR,
      x0: a,
      y0,
      z0: z,
      w: lw,
      h: p.h,
      seed: dseed,
      col: dcol,
      age,
      prof: [isPlank ? (hz ? p.h : lw) / n : 0, hz ? 1 : 0, isPlank ? 1 : 0, 0],
      misc: [right ? 1 : 0, handle ? 1 : 0, strapL, pushed || lod >= 2 ? 0 : 1],
    });
    g.mode = MODE.TRIM;
    g.aux = 0;
    g.x2 = 0;
    const use = () => {
      g.use(dmat, dcol, 0.55);
      g.age = age;
    };
    use();
    g.x1 = R();
    const s = full && leaves > 1 ? 0.09 : 0.12;
    const gy0 = full ? y0 + 0.22 : y0 + 1.1;
    const gopt = full
      ? {
          cols: p.cols || (leaves > 1 ? 1 : 2),
          rows: p.rows || 4,
          sash: dcol,
          seed: dseed,
          depth: 3,
          sill: 0.22,
          drawn: true,
          recess: 0.02,
          room: 1,
          curtain: p.curtain ?? 3.6,
        }
      : { cols: 2, rows: 3, sash: dcol, seed: dseed, depth: 3, sill: 1.1, drawn: true, recess: 0.02 };
    const quad = (zz, drawn) => {
      g.mode = drawn ? MODE.DRAWN : MODE.TRIM;
      g.ext = lw / 2;
      const c = (a + b) / 2;
      const q = g.vert(a, y0, zz, 0, 0, 1, 0, a - c);
      g.vert(b, y0, zz, 0, 0, 1, 0, b - c);
      g.vert(b, y1, zz, 0, 0, 1, y1 - y0, b - c);
      g.vert(a, y1, zz, 0, 0, 1, y1 - y0, a - c);
      g.quadI(q, q + 1, q + 2, q + 3);
      g.ext = 0;
      g.mode = MODE.TRIM;
    };
    const brace = isPlank && !hz && (p.brace ?? (gate || (dseed * 7.31) % 1 < 0.35));
    const [u, v] = !right ? [a + 0.12, b - 0.12] : [b - 0.12, a + 0.12];
    if (lod >= 2) {
      quad(z, isPlank);
      if (style === 'glazed') glazing(g, a + s, gy0, b - s, y1 - 0.12, z + 0.01, gopt);
    } else if (isPlank) {
      if (lod === 0) {
        const ws = Array.from({ length: n }, () => 0.85 + 0.3 * R()),
          tot = ws.reduce((q, w) => q + w, 0);
        const span = hz ? p.h : lw,
          run = hz ? lw : p.h;
        if (hz) g.push(chain(T(a, y1, 0), RZ(-Math.PI / 2)));
        let x = hz ? 0 : a;
        const ya = hz ? 0 : y0,
          yb = ya + run;
        for (let i = 0; i < n; i++) {
          const w = (span * ws[i]) / tot,
            gp = (0.002 + 0.004 * R()) * (0.5 + 0.6 * rough),
            c0 = x + gp / 2,
            c1 = x + w - gp / 2;
          x += w;
          g.x1 = R();
          g.ext = (c1 - c0) / 2;
          const dz = R.jit(0.005) * rough,
            tw = R.jit(0.007) * rough,
            lean = R.jit(0.004) * rough,
            ph = R() * 20,
            cup = R.range(-0.002, 0.004) * rough;
          const sh = (y) => lean * ((y - ya) / run - 0.5);
          const cut0 = hz ? 0 : R() * 0.012 * rough,
            sl = R.jit(0.006) * rough;
          plank(
            g,
            (y) => c0 + sh(y),
            (y) => c1 + sh(y),
            ya + cut0,
            yb,
            (f, y) => z + dz + tw * (f - 0.5) + cup * Math.sin(f * Math.PI) + 0.003 * rough * Math.sin(y * 2.3 + ph),
            {
              bev: 0.0035,
              back: z - 0.04,
              cols: 2,
              step: 0.45,
              u0: ya,
              aoS: 0.5,
              capB: true,
              capT: true,
              backFace: pushed,
              foot: hz ? null : (f) => Math.abs(sl) + sl * (f - 0.5) * 2,
              smooth: true,
            },
          );
        }
        g.ext = 0;
        if (hz) g.pop();
        g.use('dark', [0.02, 0.02, 0.02]);
        I.q4(g, a, y0, b, y1, z - 0.03);
        use();
      } else {
        quad(z, true);
        if (pushed) g.bx(a, y0, z - 0.04, b, y1, z, { skip: 'Z', grain: 1 });
      }
      if (brace && (lod === 0 || gate)) {
        for (const y of [y0 + 0.3, y1 - 0.4]) {
          g.x1 = R();
          g.bx(a + 0.04, y, z - 0.005, b - 0.04, y + 0.12, z + 0.03, { skip: 'z', grain: 0 });
        }
        g.x1 = R();
        if (y1 - y0 > 1.1)
          g.beam([u, y0 + 0.42, z + 0.012], [v, y1 - 0.4, z + 0.012], 0.11, 0.028, [0, 0, 1], { skip: 'z' });
      }
      if (p.stile) {
        g.use('trim', p.stile, 0.55);
        if (lod === 0) {
          g.x1 = R();
          g.bx(a, y0, z, a + 0.06, y1, z + 0.035, { skip: 'z' });
          g.x1 = R();
          g.bx(b - 0.06, y0, z, b, y1, z + 0.035, { skip: 'z' });
          g.x1 = R();
          g.bx(a + 0.06, y1 - 0.06, z, b - 0.06, y1, z + 0.035, { skip: 'z' });
        } else {
          g.ext = 0.03;
          I.q4(g, a, y0, a + 0.06, y1, z + 0.035);
          I.q4(g, b - 0.06, y0, b, y1, z + 0.035);
          I.q4(g, a + 0.06, y1 - 0.06, b - 0.06, y1, z + 0.035, false);
          g.ext = 0;
        }
      }
    } else {
      if (lod === 1) {
        g.bx(a, y0, z - 0.04, b, y1, z, { skip: pushed ? '' : 'z', grain: 1 });
        if (style === 'glazed') glazing(g, a + s, gy0, b - s, y1 - 0.12, z + 0.006, gopt);
      } else {
        const e = z + 0.02;
        g.ao = 0.85;
        g.bx(a, y0, z - 0.04, b, y1, z, { skip: pushed ? '' : 'z', grain: 1 });
        g.ao = 1;
        const B = (c, d, f, h, gr) => {
          g.x1 = R();
          g.bx(c, d, z, f, h, e, { skip: 'z', grain: gr });
        };
        B(a, y0, a + s, y1, 1);
        B(b - s, y0, b, y1, 1);
        B(a + s, y0, b - s, y0 + 0.22, 0);
        B(a + s, y1 - s, b - s, y1, 0);
        if (!full) B(a + s, y0 + 0.95, b - s, y0 + 1.1, 0);
        if (style === 'glazed') {
          glazing(g, a + s, gy0, b - s, y1 - s, z + 0.004, { ...gopt, drawn: false });
          const m = 0.013;
          for (let i = 1; i < gopt.cols; i++) {
            const x = lerp(a + s, b - s, i / gopt.cols);
            g.bx(x - m, gy0, z, x + m, y1 - s, e - 0.004, { skip: 'z', grain: 1 });
          }
          for (let j = 1; j < gopt.rows; j++) {
            const y = lerp(gy0, y1 - s, j / gopt.rows);
            g.bx(a + s, y - m, z, b - s, y + m, e - 0.006, { skip: 'z', grain: 0 });
          }
          if (!full) field(g, a + s, y0 + 0.22, b - s, y0 + 0.95, z, R);
        } else {
          B(a + s, y0 + 0.55, b - s, y0 + 0.65, 0);
          const mx = (a + b) / 2;
          B(mx - 0.04, y0 + 1.1, mx + 0.04, y1 - s, 1);
          field(g, a + s, y0 + 0.22, b - s, y0 + 0.55, z, R);
          field(g, a + s, y0 + 0.65, b - s, y0 + 0.95, z, R);
          field(g, a + s, y0 + 1.1, mx - 0.04, y1 - s, z, R);
          field(g, mx + 0.04, y0 + 1.1, b - s, y1 - s, z, R);
        }
      }
    }
    const hx = !right ? b - 0.1 : a + 0.1,
      sg = !right ? 1 : -1,
      sx = !right ? a : b,
      hy = y0 + Math.min(1.03, p.h * 0.55);
    const zi = z + (brace ? 0.03 : 0.006),
      ys = p.h > 1.1 ? [y0 + 0.36, y1 - 0.34] : [y0 + p.h * 0.2, y1 - p.h * 0.2];
    if (lod === 0) {
      g.use(IRON, [0.045, 0.043, 0.042], 0.5);
      g.age = clamp(age + 0.1);
      g.x1 = R();
      if (isPlank) {
        for (const y of ys) strap(g, sx, y, sg, strapL, zi, R);
        if (handle) {
          pull(g, hx - sg * 0.02, hy, z + 0.006);
          if (humble && !swing && R() < 0.6) hasp(g, !right ? b : a, hy + 0.22, sg, z + 0.008);
        }
      } else {
        if (handle) lever(g, !right ? b - s / 2 : a + s / 2, hy, -sg, z + 0.02);
        for (const y of [y0 + 0.25, y1 - 0.25])
          g.in(T(sx + sg * 0.004, y, z + 0.022), () =>
            g.lathe(
              [
                [0, -0.05],
                [0.009, -0.05],
                [0.009, 0.05],
                [0, 0.05],
              ],
              6,
            ),
          );
      }
    } else if (lod === 1 && isPlank) {
      g.use(IRON, [0.045, 0.043, 0.042], 0.5);
      g.age = clamp(age + 0.1);
      const zz = brace && gate ? zi + 0.006 : z + 0.008;
      for (const y of ys)
        I.q4(g, Math.min(sx, sx + sg * strapL), y - 0.02, Math.max(sx, sx + sg * strapL), y + 0.02, zz, false);
      if (handle) I.q4(g, hx - 0.015, hy - 0.11, hx + 0.015, hy + 0.11, z + 0.01);
    }
    if (pushed) g.pop();
    g.mode = MODE.TRIM;
    g.panel = C.wallId;
  }
  if (lod < 2) {
    g.use(
      'wood',
      PAL.greyWood.map((v) => v * 0.8),
      0.8,
    );
    g.age = age;
    g.x2 = 0.2;
    g.bx(x0 - 0.02, y0 - 0.05, -rec, x1 + 0.02, y0 + 0.01, C.tz + 0.03, { skip: 'z', grain: 0 });
    g.x2 = 0;
  }
  g.anchor(gate ? 'gate' : 'door', [p.x, y0, 0], [0, 0, 1], { w: p.w });
}

function deckBoards(next, g, x0, z0, x1, z1, y, R = makeRng(1), alongZ = false, bw = 0.145, worn = 0) {
  if (opt().geo === false) return next(g, x0, z0, x1, z1, y, R, alongZ, bw, worn);
  const st = g.state();
  if (g.mat !== MAT.deck && g.mat !== MAT.wood) g.use('deck', PAL.greyWood, 0.85);
  const span = alongZ ? x1 - x0 : z1 - z0,
    n = Math.max(1, Math.round(span / bw)),
    p = span / n;
  const mm = alongZ
    ? frame([x1, y, z1], [0, 0, -1], [-1, 0, 0], [0, 1, 0])
    : frame([x0, y, z1], [1, 0, 0], [0, 0, -1], [0, 1, 0]);
  const L = alongZ ? z1 - z0 : x1 - x0;
  const seed = R();
  g.push(mm);
  g.panel = g.addPanel({
    kind: PANEL.DECK,
    w: L,
    h: span,
    prof: [p, 0.008, 0.03, 0],
    seed,
    col: g.col,
    age: g.age,
    marks: [],
  });
  if (g.lod >= 1) {
    g.mode = MODE.DRAWN;
    g.ext = 0;
    const b = g.vert(0, 0, 0, 0, 0, 1, 0, 0);
    g.vert(L, 0, 0, 0, 0, 1, L, 0);
    g.vert(L, span, 0, 0, 0, 1, L, span);
    g.vert(0, span, 0, 0, 0, 1, 0, span);
    g.quadI(b, b + 1, b + 2, b + 3);
  } else {
    g.mode = MODE.GEO;
    g.push(chain(T(0, span, 0), RZ(-Math.PI / 2)));
    const Q = makeRng(Math.floor(seed * 1e6) + 3),
      k = 0.4 + worn;
    for (let i = 0; i < n; i++) {
      const gp = 0.004 + (worn ? worn * 0.006 * Q() : 0),
        a = i * p + gp,
        b = (i + 1) * p - gp;
      const e0 = Q() * (0.015 + worn * 0.05),
        e1 = Q() * (0.015 + worn * 0.05);
      const cuts = [e0];
      if (L > 4.2) {
        let c = 1.2 + 0.6 * Math.floor(hash1(i, Math.floor(seed * 999)) * 6);
        while (c < L - 1.0) {
          cuts.push(c);
          c += 2.4 + 0.6 * Math.floor(Q() * 4);
        }
      }
      cuts.push(L - e1);
      for (let c = 0; c < cuts.length - 1; c++) {
        g.x1 = Q();
        g.ext = (b - a) / 2;
        const j = Q.jit(0.003 + worn * 0.006),
          tw = Q.jit(0.005) * k,
          cup = Q.range(-0.003, 0.004) * k,
          ph = Q() * 9,
          bow = Q.range(0.002, 0.006) * k,
          wob = Q.jit(0.004) * k;
        const s0 = cuts[c] + (c ? 0.004 : 0),
          s1 = cuts[c + 1] - (c < cuts.length - 2 ? 0.004 : 0);
        const off = (t) => wob * Math.sin(t * 1.3 + ph);
        plank(
          g,
          (t) => a + off(t),
          (t) => b + off(t),
          s0,
          s1,
          (f, t) => j + tw * (f - 0.5) + cup * (1 - (2 * f - 1) ** 2) + bow * Math.sin(t * 2.1 + ph),
          { bev: 0.006, back: -0.035, cols: 2, step: 0.8, aoS: 0.6, capB: true, capT: true, smooth: true },
        );
      }
    }
    g.pop();
  }
  g.pop();
  g.restore(st);
}

function railing(next, g, a, b, h = 0.9, o = {}) {
  if (g.lod !== 0 || opt().geo === false) return next(g, a, b, h, o);
  const d = sub(b, a),
    L = len(d);
  if (L < 0.1) return;
  const st = g.state();
  const R = makeRng(Math.floor(Math.abs(a[0] * 131 + a[2] * 71 + b[0] * 17 + b[2] * 29) * 10) + 1);
  const X = norm([d[0], 0, d[2]]),
    Z = cross(X, [0, 1, 0]);
  const at = (t, up, off = 0) => [a[0] + d[0] * t + Z[0] * off, a[1] + d[1] * t + up, a[2] + d[2] * t + Z[2] * off];
  g.x1 = R();
  g.x2 = 0.25;
  g.beam(at(-0.03 / L, h + 0.03), at(1 + 0.03 / L, h + 0.03), 0.12, 0.035, [0, 1, 0]);
  g.x2 = 0;
  g.x1 = R();
  g.beam(at(0, h - 0.03), at(1, h - 0.03), 0.09, 0.045, Z);
  g.x1 = R();
  g.beam(at(0, 0.12), at(1, 0.12), 0.09, 0.045, Z);
  const np = Math.max(1, Math.round(L / 1.8));
  for (let i = 0; i <= np; i++) {
    const p = at(i / np, 0);
    g.x1 = R();
    g.in(frame(p, X, [0, 1, 0], Z), () => g.bx(-0.045, 0, -0.045, 0.045, h + 0.015, 0.045, { skip: 'yY', grain: 1 }));
  }
  if (o.balusters !== false) {
    const n = Math.floor(L / (o.gap || 0.13));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if ((Math.abs(t * np - Math.round(t * np)) * L) / np < 0.07) continue;
      const p = at(t, 0.12, 0.032);
      g.x1 = R();
      g.in(chain(frame(p, X, [0, 1, 0], Z), RZ(R.jit(0.012))), () =>
        g.bx(-0.022, -0.03, -0.011, 0.022, h - 0.12, 0.011, { skip: 'Y', grain: 1 }),
      );
    }
  }
  g.restore(st);
}

const BASE = Geo.prototype.bx;
function bx(x0, y0, z0, x1, y1, z1, o) {
  const g = this,
    next = (g, ...a) => BASE.apply(g, a);
  if (g.lod !== 0 || !g.house || !timber(g.mat) || (o && o.keepUV) || opt().geo === false)
    return next(g, x0, y0, z0, x1, y1, z1, o);
  const sx = Math.abs(x1 - x0),
    sy = Math.abs(y1 - y0),
    sz = Math.abs(z1 - z0);
  const mn = Math.min(sx, sy, sz),
    mx = Math.max(sx, sy, sz);
  if (mn < 0.012 || mx < 0.08) return next(g, x0, y0, z0, x1, y1, z1, o);
  const s0 = g.x1;
  g.x1 = (s0 + hash1(Math.round((x0 + x1) * 50) + Math.round((y0 + y1) * 37) * 131, Math.round((z0 + z1) * 41))) % 1;
  bbox(g, x0, y0, z0, x1, y1, z1, o || {}, clamp(mn * 0.18, 0.003, 0.008));
  g.x1 = s0;
}

export const around = {
  wall,
  cladding,
  opening(next, g, I) {
    const k = I.p.kind;
    if ((k !== 'door' && k !== 'gate') || opt().geo === false) return next(g, I);
    const st = I.p.style;
    if (st && !['plank', 'hplank', 'panel', 'glazed'].includes(st)) return next(g, I);
    door(g, I);
  },
  deckBoards,
  railing,
};

const chamfer = (g) => {
  if (g.lod === 0 && !Object.prototype.hasOwnProperty.call(g, 'bx')) g.bx = bx;
};
export function houseBegin(g) {
  chamfer(g);
}
