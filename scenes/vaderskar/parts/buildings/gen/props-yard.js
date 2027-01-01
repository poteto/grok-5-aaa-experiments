import {
  MAT,
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  chain,
  mul,
  xf,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  hash1,
  noise2,
  noise3,
  fbm2,
  scale3,
  mix3,
  spline,
} from '../core/geo.js';
import {
  TAU,
  rngFor,
  tint,
  vlerp,
  WOOD,
  ROPE,
  mat,
  face,
  faceAuto,
  beam,
  box,
  log,
  rope,
  sagLine,
  coil,
  torus,
  lathe,
  swapUV,
  stone,
  stoneCol,
  ring,
  deckPanel,
} from './jetty-timber.js';
import { fin, fitGround, restFrame, localG, finish, footFn, padStone } from './props-util.js';

const dim = (v, d, lo, hi) => clamp(fin(v, d) > 0 ? fin(v, d) : d, lo, hi);
const small = (maxDist = 150) => ({ maxDist, lodDist: [18, 60] });
const mid = (maxDist = 250) => ({ maxDist, lodDist: [24, 80] });

export function woodLook(R, age) {
  const fresh = mix3([0.52, 0.4, 0.26], [0.46, 0.33, 0.2], R());
  const end = scale3(mix3(fresh, [0.24, 0.225, 0.2], clamp(age + R.jit(0.2))), R.range(0.75, 1.15));
  const birch = R() < 0.6;
  const bark = birch ? scale3([0.5, 0.48, 0.44], R.range(0.6, 1.1)) : scale3([0.16, 0.11, 0.08], R.range(0.7, 1.3));
  return { end, bark: mix3(bark, [0.2, 0.19, 0.18], age * 0.4) };
}

export function billet(g, r, L, R, look, o = {}) {
  const kind = R(),
    n = [];
  let pith;
  const rot = R() * TAU;
  if (kind < 0.15) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      n.push([Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, 1]);
    }
    pith = [0, 0];
  } else {
    const span = kind < 0.5 ? Math.PI * R.range(0.85, 1.1) : Math.PI * R.range(0.5, 0.7),
      rr = r * (kind < 0.5 ? 1.1 : 1.45);
    const seg = kind < 0.45 ? 3 : 2;
    const cx = -rr * (kind < 0.5 ? 0.45 : 0.6);
    n.push([cx, 0, 0]);
    for (let i = 0; i <= seg; i++) {
      const a = -span / 2 + (span * i) / seg;
      n.push([cx + Math.cos(a) * rr, Math.sin(a) * rr, i < seg ? 1 : 0]);
    }
    pith = [cx, 0];
  }
  const c = Math.cos(rot),
    s = Math.sin(rot),
    P = n.map((p) => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]),
    pp = [pith[0] * c - pith[1] * s, pith[0] * s + pith[1] * c];
  const z1 = L / 2,
    z0 = o.depth ? z1 - o.depth : -L / 2,
    sk = R.jit(0.15);
  const zf = (p) => z1 + p[0] * sk;
  mat(g, 'endgrain', look.end, { age: o.age ?? 0.5, seed: R(), ao: o.ao ?? 1 });
  if (o.flat) {
    R();
    const b = g.nv,
      k = 1.12;
    for (const p of P) g.vert(p[0] * k, p[1] * k, zf(p), sk, 0, 1, p[0] - pp[0], p[1] - pp[1]);
    for (let i = 1; i < P.length - 1; i++) g.tri(b, b + i, b + i + 1);
    return;
  }
  const b = g.nv;
  for (const p of P) g.vert(p[0], p[1], zf(p), sk, 0, 1, p[0] - pp[0], p[1] - pp[1]);
  for (let i = 1; i < P.length - 1; i++) g.tri(b, b + i, b + i + 1);
  if (o.back) {
    const b2 = g.nv;
    for (const p of P) g.vert(p[0], p[1], z0, 0, 0, -1, p[0] - pp[0], p[1] - pp[1]);
    for (let i = 1; i < P.length - 1; i++) g.tri(b2, b2 + i + 1, b2 + i);
  }
  const sd = R();
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length],
      ex = q[0] - p[0],
      ey = q[1] - p[1],
      l = Math.hypot(ex, ey) || 1,
      nx = ey / l,
      ny = -ex / l;
    if (p[2]) {
      g.mat = MAT.bark;
      g.col = look.bark;
    } else {
      g.mat = MAT.wood;
      g.col = scale3(look.end, 0.9);
    }
    g.seed = sd;
    const ao = o.ao ?? 1;
    g.ao = ao;
    const v = g.vert(p[0], p[1], zf(p), nx, ny, 0, 0, 0);
    g.vert(q[0], q[1], zf(q), nx, ny, 0, 0, l);
    g.ao = o.depth ? 0.35 : ao * 0.9;
    g.vert(q[0], q[1], z0, nx, ny, 0, z1 - z0, l);
    g.vert(p[0], p[1], z0, nx, ny, 0, z1 - z0, 0);
    g.quadI(v, v + 3, v + 2, v + 1);
  }
  g.ao = 1;
}

function woodpile(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const W = dim(spec.w, R.range(1.8, 2.8), 0.8, 6),
    D = 0.36,
    Ht = dim(spec.h, R.range(1.1, 1.5), 0.5, 2);
  const age = spec.age ?? R.range(0.2, 0.8),
    hw = W / 2,
    zf = D / 2;
  const cut = R.range(-0.6, 0.6) * hw,
    dip = R() < 0.6 ? R.range(0.2, 0.6) : 0,
    slopeT = R.jit(0.15);
  const base = (x) => G(x, 0) + 0.1;
  const top = (x) =>
    base(x) +
    Ht * (0.92 + (slopeT * x) / hw) -
    dip * smooth(0.2, 0.9, 1 - Math.abs(x - cut) / (hw * 0.9)) * (cut > 0 ? smooth(-hw, hw, x) + 0.3 : 1) * 0.8 +
    (noise2(x * 2, C.seed % 100) - 0.5) * 0.08;
  const Rw = rngFor(C.seed, 4);
  const avg = mix3([0.42, 0.32, 0.21], [0.22, 0.205, 0.185], age);
  const n = lod === 2 ? 3 : 8;
  mat(g, lod ? 'wood' : 'dark', lod === 2 ? scale3(avg, 0.85) : lod ? scale3(avg, 0.62) : [0.03, 0.025, 0.02], {
    age,
    ao: lod === 2 ? 0.9 : lod ? 0.75 : 1,
  });
  const zc = lod === 2 ? zf - 0.02 : lod ? zf - 0.07 : zf - 0.14;
  for (let i = 0; i < n; i++) {
    const a = lerp(-hw, hw, i / n),
      b = lerp(-hw, hw, (i + 1) / n);
    face(
      g,
      [
        [a, base(a) - 0.1, zc],
        [b, base(b) - 0.1, zc],
        [b, top(b) - 0.04, zc],
        [a, top(a) - 0.04, zc],
      ],
      [0, 0, 1],
    );
    const st = g.state();
    if (lod < 2) mat(g, 'wood', scale3(avg, lod ? 0.75 : 0.6), { age, ao: lod ? 0.8 : 0.6 });
    else g.col = scale3(mix3(avg, [0.3, 0.28, 0.25], 0.5), 0.9);
    face(
      g,
      [
        [a, top(a) - 0.05, zc],
        [b, top(b) - 0.05, zc],
        [b, top(b) - 0.05, -zf],
        [a, top(a) - 0.05, -zf],
      ],
      [0, 1, 0],
      [
        [0, a],
        [0, b],
        [D, b],
        [D, a],
      ],
    );
    face(
      g,
      [
        [a, base(a) - 0.1, -zf],
        [b, base(b) - 0.1, -zf],
        [b, top(b) - 0.04, -zf],
        [a, top(a) - 0.04, -zf],
      ],
      [0, 0, -1],
    );
    g.restore(st);
  }
  for (const s of [-1, 1]) {
    const x = s * hw;
    mat(g, 'wood', scale3(avg, 0.7), { age, ao: 0.8 });
    face(
      g,
      [
        [x, base(x) - 0.1, zc],
        [x, base(x) - 0.1, -zf],
        [x, top(x) - 0.05, -zf],
        [x, top(x) - 0.05, zc],
      ],
      [s, 0, 0],
      [
        [0, 0],
        [D, 0],
        [D, Ht],
        [0, Ht],
      ],
    );
  }
  const F = finish(g, rngFor(C.seed, 3), 'grey', { age: 0.85 });
  const cover = R() < 0.5;
  if (lod === 2) {
    if (cover) {
      F(0.95);
      const ya = top(-hw) + 0.09,
        yb = top(hw) + 0.09;
      beam(g, [-hw - 0.12, ya, 0.07], [hw + 0.12, yb, 0.07], 0.54, 0.05, [0, 1, 0], { bottom: false, thin: true });
    }
    return mid();
  }
  for (const z of [-0.1, 0.1]) {
    F(0.8);
    beam(g, [-hw - 0.05, base(-hw) - 0.05, z], [hw + 0.05, base(hw) - 0.05, z], 0.08, 0.1, [0, 1, 0], {
      bev: 0,
      n: 3,
      path: (f) => {
        const x = lerp(-hw - 0.05, hw + 0.05, f);
        return [x, base(x) - 0.05, z];
      },
    });
  }
  for (const s of [-1, 1]) {
    F(0.9);
    const x = s * (hw + 0.04);
    beam(g, [x, G(x, 0) - 0.1, 0.02], [x + s * 0.04, top(s * hw) + 0.1, 0.02], 0.06, 0.06, [0, 0, 1], {
      bev: 0.008,
      caps: 1,
    });
  }
  {
    const area = W * Ht,
      r0 = clamp(Math.sqrt(area / 190) * 0.6, 0.055, 0.1);
    let y = 0.0,
      row = 0;
    const maxH = Ht * 1.2;
    while (y < maxH) {
      const rh = r0 * Rw.range(1.45, 1.7);
      let x = -hw + r0 * (row % 2 ? 1.3 : 0.9);
      while (x < hw - r0 * 0.6) {
        const r = r0 * Rw.range(0.8, 1.2),
          yy = base(x) + y + rh / 2,
          isTop = yy + rh > top(x);
        if (yy < top(x) - r * 0.3) {
          const look = woodLook(Rw, age + (y < 0.3 ? 0.15 : 0));
          g.push(chain(T(x, yy + Rw.jit(0.01), Rw.jit(0.035) - 0.01), RY(Rw.jit(0.08)), RX(Rw.jit(0.06))));
          const outer = isTop || Math.abs(x) > hw - 0.15;
          billet(g, r, D, Rw, look, {
            depth: outer ? D : 0.16,
            flat: lod === 1 && !(isTop && row % 2 === 0),
            age,
            ao: lerp(0.8, 1, y / Ht),
          });
          g.pop();
        }
        x += r * 1.5;
      }
      y += rh * 0.85;
      row++;
    }
    const nf = Rw.int(1, 4);
    for (let i = 0; i < nf; i++) {
      const x = Rw.jit(hw),
        z = zf + Rw.range(0.15, 0.5);
      g.push(chain(T(x, G(x, z) + 0.04, z), RY(Rw() * TAU)));
      billet(g, 0.065, D, Rw, woodLook(Rw, age), { back: true, age });
      g.pop();
    }
  }
  if (cover) {
    for (let i = 0; i < 3; i++) {
      F(1);
      const z = -zf + 0.08 + i * 0.17,
        lift = 0.06 + (2 - i) * 0.03;
      beam(g, [-hw - 0.12, top(-hw) + lift, z], [hw + 0.12, top(hw) + lift, z], 0.2, 0.022, [0, 1, -0.15], {
        bev: 0,
        n: 4,
        nLod: 3,
        path: (f) => {
          const x = lerp(-hw - 0.12, hw + 0.12, f);
          return [x, Math.max(top(clamp(x, -hw, hw)), lerp(top(-hw), top(hw), f) - 0.1) + lift, z];
        },
      });
    }
  }
  return mid();
}

function choppingBlock(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    r = R.range(0.2, 0.27),
    h = dim(spec.h, R.range(0.45, 0.6), 0.3, 0.8);
  const f = fitGround(G, r, r),
    y0 = f.lo - 0.08,
    y1 = f.y + h;
  const age = spec.age ?? R.range(0.4, 0.9);
  mat(g, 'bark', [0.13, 0.105, 0.085], { age, seed: R() });
  log(g, [0, y0, 0], [0.01, y1, 0], r * 1.15, r, {
    seg: 14,
    seg1: 7,
    n: 4,
    wob: 0.12,
    caps: 1,
    endCol: mix3([0.36, 0.28, 0.19], [0.2, 0.18, 0.16], age),
    fn: (t) => {
      g.ao = lerp(0.6, 1, t);
    },
  });
  if (lod === 2) return small(120);
  if (R() < 0.8) {
    g.push(chain(T(0, y1 + 0.01, 0), RY(R.jit(0.6) + (R() < 0.5 ? 0 : Math.PI)), T(-0.08, -0.02, 0), RZ(0.35)));
    mat(g, 'iron', [0.06, 0.06, 0.06], { age: 0.4 });
    g.prism(
      [
        [-0.06, -0.05],
        [0.06, -0.05],
        [0.03, 0.06],
        [0.028, 0.11],
        [-0.028, 0.11],
        [-0.03, 0.06],
      ],
      -0.011,
      0.011,
    );
    mat(g, 'wood', [0.42, 0.3, 0.18], { age: 0.3, seed: 0.3 });
    log(g, [-0.035, 0.085, 0], [0.6, 0.1, 0], 0.017, 0.016, { seg: 6, n: 3, bend: 0.012, wob: 0, sq: 0.75 });
    g.pop();
  }
  {
    const n = R.int(4, 8);
    for (let i = 0; i < n; i++) {
      const a = R() * TAU,
        d = r + R.range(0.15, 0.6),
        x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      g.push(chain(T(x, G(x, z) + 0.04 + (i > 5 ? 0.08 : 0), z), RY(R() * TAU), RX(R.jit(0.1))));
      billet(g, 0.07, 0.33, R, woodLook(R, age * 0.5), { back: true, age: 0.3 });
      g.pop();
    }
    mat(g, 'wood', [0.4, 0.31, 0.2], { age: 0.3 });
    if (!lod)
      for (let i = 0; i < 24; i++) {
        const a = R() * TAU,
          d = r + R() * 0.6,
          x = Math.cos(a) * d,
          z = Math.sin(a) * d,
          y = G(x, z) + 0.012,
          s = R.range(0.015, 0.04),
          b = R() * 3;
        g.seed = R();
        face(
          g,
          [
            [x + Math.cos(b) * s, y, z + Math.sin(b) * s],
            [x + Math.cos(b + 2) * s * 0.6, y + 0.005, z + Math.sin(b + 2) * s * 0.6],
            [x + Math.cos(b + 3.5) * s, y, z + Math.sin(b + 3.5) * s],
          ],
          [0, 1, 0],
        );
      }
  }
  return small(120);
}

function chair(g, F, R, G) {
  const lod = g.lod,
    s = 0.21,
    y = 0.44;
  if (lod === 2) {
    F();
    g.bx(-s, y - 0.04, -s, s, y, s, { skip: 'y' });
    g.bx(-s, y, -s - 0.03, s, y + 0.42, s * -1 + 0.01, { skip: 'y' });
    return;
  }
  const n = lod ? 1 : 4;
  for (let i = 0; i < n; i++) {
    F(1.05, 0.5);
    const z = lerp(-s, s, (i + 0.5) / n);
    beam(g, [-s, y, z], [s, y, z], (2 * s) / n - 0.01, 0.022, [0, 1, 0], { bev: 0.005 });
  }
  for (const k of [-1, 1]) {
    F(0.95);
    beam(g, [k * (s - 0.03), G(k * s, s) - 0.03, s - 0.03], [k * (s - 0.03), y, s - 0.03], 0.038, 0.038, [0, 0, 1], {
      bev: 0.005,
      caps: 0,
    });
    beam(g, [k * (s - 0.03), G(k * s, -s) - 0.03, -s - 0.06], [k * (s - 0.03), y, -s + 0.02], 0.038, 0.038, [0, 0, 1], {
      bev: 0.005,
      caps: 0,
    });
    beam(g, [k * (s - 0.03), y - 0.01, -s + 0.02], [k * (s - 0.03), y + 0.44, -s - 0.08], 0.038, 0.035, [0, 0, 1], {
      bev: 0.005,
      caps: 1,
    });
    if (!lod) {
      beam(g, [k * (s - 0.03), y - 0.04, -s + 0.02], [k * (s - 0.03), y - 0.04, s - 0.03], 0.025, 0.06, [0, 1, 0], {
        bev: 0,
        caps: 0,
      });
      beam(g, [k * (s - 0.03), 0.16, -s - 0.03], [k * (s - 0.03), 0.16, s - 0.03], 0.025, 0.03, [0, 1, 0], {
        bev: 0,
        caps: 0,
      });
    }
  }
  const up = norm([0, 0.22, 1]);
  for (let i = 0; i < (lod ? 1 : 3); i++) {
    const t = lod ? 0.3 : 0.16 + i * 0.12;
    F(1, 0.3);
    beam(
      g,
      [-s + 0.02, y + t, -s + 0.04 - t * 0.22],
      [s - 0.02, y + t, -s + 0.04 - t * 0.22],
      lod ? 0.25 : 0.085,
      0.02,
      up,
      { bev: 0.005 },
    );
  }
}

function table(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const picnic = spec.style ? spec.style === 'picnic' : R() < 0.6;
  const kind =
    spec.finish || (picnic ? R.pick(['grey', 'grey', 'brown']) : R.pick(['white', 'white', 'grey', 'green']));
  const F = finish(g, rngFor(C.seed, 3), kind, { age: spec.age });
  const L = dim(spec.w, picnic ? 1.8 : 1.5, 0.9, 3),
    hl = L / 2;
  const f = fitGround(G, hl, 0.6),
    y0 = lerp(f.y, f.hi, 0.4),
    ty = y0 + 0.73,
    hd = 0.38;
  const nb = lod === 2 ? 1 : 5;
  for (let i = 0; i < nb; i++) {
    F(1.05, 0.5);
    const z = lerp(-hd, hd, (i + 0.5) / nb);
    beam(
      g,
      [-hl + R.jit(0.008), ty, z],
      [hl + R.jit(0.008), ty + R.jit(0.002), z],
      (2 * hd) / nb - 0.01,
      0.04,
      [0, 1, 0],
      { bev: 0.006, n: 3, bow: -0.005 },
    );
  }
  if (picnic) {
    const lx = hl - 0.3,
      sy = y0 + 0.44;
    for (const s of [-1, 1]) {
      const x = s * lx;
      F(0.9);
      if (lod < 2) {
        beam(g, [x + s * 0.045, ty - 0.07, -hd + 0.03], [x + s * 0.045, ty - 0.07, hd - 0.03], 0.045, 0.1, [0, 1, 0], {
          bev: 0.005,
        });
        beam(g, [x + s * 0.045, sy - 0.08, -0.78], [x + s * 0.045, sy - 0.08, 0.78], 0.045, 0.11, [0, 1, 0], {
          bev: 0.005,
        });
      }
      for (const k of [-1, 1]) {
        F(0.9);
        const fz = k * 0.68;
        beam(g, [x, G(x, fz) - 0.05, fz], [x, ty - 0.03, k * 0.2], 0.11, 0.045, [1, 0, 0], {
          bev: 0.006,
          caps: 0,
          n: 2,
          fn: footFn(g),
        });
      }
      if (lod < 2) {
        F(0.85);
        beam(g, [x, sy - 0.08, 0], [x * 0.25, ty - 0.04, 0], 0.09, 0.04, [0, 0, 1], { bev: 0.004 });
      }
    }
    for (const k of [-1, 1])
      for (let i = 0; i < (lod === 2 ? 1 : 2); i++) {
        F(1.05, 0.5);
        const z = k * (lod === 2 ? 0.64 : 0.57 + i * 0.145);
        beam(
          g,
          [-hl + R.jit(0.01), sy - 0.005, z],
          [hl + R.jit(0.01), sy - 0.005, z],
          lod === 2 ? 0.28 : 0.135,
          0.04,
          [0, 1, 0],
          { bev: 0.006, n: 3, bow: -0.008 },
        );
      }
  } else {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        F(0.95);
        const x = sx * (hl - 0.1),
          z = sz * (hd - 0.08);
        beam(g, [x, G(x, z) - 0.04, z], [x, ty - 0.02, z], 0.06, 0.06, [0, 0, 1], {
          bev: 0.006,
          caps: 0,
          n: 2,
          fn: footFn(g),
        });
      }
    if (lod < 2) {
      F(0.95);
      for (const s of [-1, 1]) {
        beam(
          g,
          [-hl + 0.1, ty - 0.07, s * (hd - 0.08)],
          [hl - 0.1, ty - 0.07, s * (hd - 0.08)],
          0.025,
          0.1,
          [0, 1, 0],
          { caps: 0, bev: 0 },
        );
        beam(
          g,
          [s * (hl - 0.1), ty - 0.07, -hd + 0.08],
          [s * (hl - 0.1), ty - 0.07, hd - 0.08],
          0.025,
          0.1,
          [0, 1, 0],
          { caps: 0, bev: 0 },
        );
      }
    }
    const tight = spec.compact || spec.ends,
      q = Math.min(0.38, hl - 0.25);
    const spots = spec.ends
      ? [
          [hl + 0.25, 0, -Math.PI / 2],
          [-hl - 0.25, 0, Math.PI / 2],
        ]
      : spec.compact
        ? [
            [-0.1, 0.55, Math.PI],
            [0.1, -0.55, 0],
          ]
        : [
            [-q, 0.62, Math.PI],
            [q, 0.62, Math.PI],
            [-q, -0.62, 0],
            [q, -0.62, 0],
            [hl + 0.3, 0, -Math.PI / 2],
          ];
    const n = tight ? 2 : R.int(3, 5);
    for (let i = 0; i < n; i++) {
      const [x, z, yaw] = spots[i],
        out = tight ? R.range(-0.08, 0.02) : R.range(-0.08, 0.25),
        a = yaw + R.jit(tight ? 0.15 : 0.35);
      const px = x - Math.sin(yaw) * out,
        pz = z - Math.cos(yaw) * out,
        py = G(px, pz);
      g.push(chain(T(px, py, pz), RY(a)));
      chair(g, F, R, localG(G, px, pz, a, py));
      g.pop();
    }
  }
  return mid(220);
}

function netRack(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const L = dim(spec.w, R.range(5, 7), 2.5, 14),
    H = dim(spec.h, 2.2, 1.5, 2.8);
  const n = Math.max(1, Math.round(L / 3.4)),
    F = finish(g, rngFor(C.seed, 3), 'grey', { age: spec.age ?? 0.9, col: [0.15, 0.135, 0.12] });
  const tops = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(-L / 2, L / 2, i / n) + R.jit(0.15),
      gy = G(x, 0),
      t = [x + R.jit(0.12), gy + H + R.jit(0.08), R.jit(0.1)];
    tops.push(t);
    F(0.9);
    log(g, [x, gy - 0.3, 0], add(t, [0, 0.04, 0]), lod === 2 ? 0.07 : 0.05, lod === 2 ? 0.06 : 0.038, {
      seg: 7,
      n: 4,
      bend: 0.05,
      wob: 0.12,
      caps: 1,
      fn: footFn(g, 0.6),
    });
    if (!lod) {
      const Rs = rngFor(C.seed, 40 + i);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + Rs();
        mat(g, 'stone', stoneCol(Rs), { age: 0.8, seed: Rs() });
        stone(g, [x + Math.cos(a) * 0.13, gy + 0.02, Math.sin(a) * 0.13], [0.12, 0.09, 0.1], Rs, { ns: 6, nt: 3 });
      }
    }
  }
  const rail = (i, f) => {
    const p = vlerp(tops[i], tops[i + 1], f);
    p[1] += 0.06 - 0.05 * Math.sin(Math.PI * f);
    return p;
  };
  for (let i = 0; i < n; i++) {
    F(1.15);
    const a = rail(i, i ? -0.04 : -0.1),
      b = rail(i + 1 - 1, i < n - 1 ? 1.04 : 1.1);
    log(g, a, b, lod === 2 ? 0.05 : 0.035, lod === 2 ? 0.05 : 0.03, {
      seg: 6,
      n: 4,
      path: (f) => rail(i, lerp(i ? -0.04 : -0.1, i < n - 1 ? 1.04 : 1.1, f)),
    });
  }
  const netC = R.pick([
    [0.09, 0.13, 0.1],
    [0.17, 0.09, 0.06],
    [0.1, 0.11, 0.13],
    [0.2, 0.17, 0.13],
  ]);
  const floatC = R.pick([
    [0.55, 0.5, 0.4],
    [0.55, 0.2, 0.04],
    [0.5, 0.42, 0.12],
  ]);
  const wind = ctx.wind && ctx.wind.dir ? clamp(ctx.wind.dir[1], -1, 1) * 0.15 : 0.05;
  const skip = n > 1 && R() < 0.6 ? R.int(0, n - 1) : -1;
  for (let i = 0; i < n; i++) {
    const f0 = R.range(0.05, 0.2),
      f1 = R.range(0.7, 0.95),
      drop = R.range(1.2, 1.7),
      ph = R() * 10;
    if (i === skip) continue;
    const span = (f1 - f0) * (tops[i + 1][0] - tops[i][0]),
      folds = Math.max(2, Math.round(span / 0.6));
    const P = (s, t, side, dr) => {
      const p = rail(i, lerp(f0, f1, s)),
        u = s * folds,
        k = Math.floor(Math.min(u, folds - 1e-3)),
        w = u - k;
      const bunch = -Math.sin(TAU * w) * (span / folds) * 0.13 * (1 - t);
      const sw = Math.abs(Math.cos(Math.PI * w));
      const fold = (Math.sin(u * TAU * 3 + ph) * 0.045 + Math.sin(u * 11 + ph * 2) * 0.02) * (0.4 + t);
      const len_ = dr * (0.82 + 0.18 * Math.sin(Math.PI * s)) * (0.92 + 0.12 * hash1(k, (ph * 100) | 0)) + 0.12 * sw;
      p[0] += bunch;
      p[1] += 0.03 - t * len_ - 0.08 * sw * (1 - t * 0.5);
      p[2] += side * (0.035 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.3)) + 0.03 * t) + fold + wind * t * t;
      p[1] = Math.max(p[1], G(p[0], p[2]) + 0.04);
      return p;
    };
    const Rn = rngFor(C.seed, 60 + i);
    for (const side of lod === 2 ? [1] : [1, -1]) {
      const dr = side > 0 ? drop : drop * 0.65;
      mat(g, 'net', scale3(netC, side > 0 ? 1 : 0.85), { seed: Rn() });
      const ns = lod === 0 ? folds * 6 : lod === 1 ? folds * 2 : 2,
        nt = lod === 0 ? 5 : lod === 1 ? 2 : 1;
      const layers = lod === 0 ? 3 : 3;
      for (let k = 0; k < layers; k++)
        g.surf(
          ns,
          nt,
          (s, t, o) => {
            const p = P(s, t * (1 - k * 0.13), side, dr);
            o[0] = p[0] + k * 0.013;
            o[1] = p[1];
            o[2] = p[2] + k * 0.025 * side;
          },
          { uvS: span * (1.3 + k * 0.37), uvT: dr * (1.1 + k * 0.21) },
        );
      if (side > 0 && lod < 2) {
        const top = [],
          bot = [],
          m = lod ? 5 : folds * 4;
        for (let j = 0; j <= m; j++) {
          top.push(P(j / m, 0.01, 1, dr));
          bot.push(P(j / m, 1, 1, dr));
        }
        rope(g, top, 0.011, [0.28, 0.25, 0.19], { seg: 3 });
        rope(g, bot, 0.009, [0.1, 0.1, 0.09], { seg: 3 });
        if (!lod) {
          mat(g, 'plain', floatC, { rough: 0.6 });
          for (let j = 0; j < folds * 2; j++) {
            const p = P((j + 0.5) / (folds * 2), 0.02, 1, dr);
            g.push(chain(T(p[0], p[1] - 0.03, p[2] + 0.015), RZ(Math.PI / 2 + Rn.jit(0.5))));
            g.lathe(
              [
                [0, -0.045],
                [0.028, -0.025],
                [0.028, 0.025],
                [0, 0.045],
              ],
              5,
            );
            g.pop();
          }
        }
      }
    }
    if (lod < 2) {
      mat(g, 'cloth', scale3(netC, 1.2), { age: 0.5 });
      for (let k = 0; k < folds; k++) {
        const p = rail(i, lerp(f0, f1, (k + 0.5) / folds));
        g.blobAt(p[0], p[1] - 0.02, p[2], 0.12, 0.06, 0.065, lod ? 4 : 7, lod ? 3 : 4, { lump: 0.35 });
      }
    }
  }
  return mid(220);
}

export function crate(g, R, o) {
  const lod = g.lod,
    hx = 0.36,
    hz = 0.24,
    h = 0.2;
  if (o.plastic) {
    const sd = R(),
      dirtC = [0.16, 0.145, 0.12],
      col = mix3(scale3(o.col, 0.92 + 0.16 * sd), dirtC, 0.12 + 0.12 * sd);
    mat(g, 'enamel', col, { rough: 0.65, age: 0.8, seed: sd });
    if (lod) {
      g.bx(-hx, 0, -hz, hx, h, hz, { skip: 'yY' });
      g.ao = 0.7;
      face(
        g,
        [
          [-hx, h - 0.01, -hz],
          [-hx, h - 0.01, hz],
          [hx, h - 0.01, hz],
          [hx, h - 0.01, -hz],
        ],
        [0, 1, 0],
      );
      g.ao = 1;
      return;
    }
    const rc = 0.05,
      ringP = (d, y) => {
        const P = [],
          r = Math.max(0.015, rc - d * 0.5),
          ax = hx - d - r,
          az = hz - d - r;
        for (let c = 0; c < 4; c++)
          for (let k = 0; k <= 2; k++) {
            const a = ((c + k / 2) * TAU) / 4,
              sx = c === 0 || c === 3 ? 1 : -1,
              sz = c < 2 ? -1 : 1;
            P.push([sx * ax + Math.cos(a) * r, y, sz * az - Math.sin(a) * r]);
          }
        return P;
      };
    const band = (A, Bq, ca, cb, aoa = 1, aob = 1) => {
      const n = A.length,
        base = g.nv,
        i0 = g.ni;
      for (let i = 0; i <= n; i++) {
        const p = A[i % n];
        g.col = ca;
        g.ao = aoa;
        g.vert(p[0], p[1], p[2], 0, 1, 0, i * 0.2, p[1]);
      }
      for (let i = 0; i <= n; i++) {
        const p = Bq[i % n];
        g.col = cb;
        g.ao = aob;
        g.vert(p[0], p[1], p[2], 0, 1, 0, i * 0.2, p[1] + 0.01);
      }
      for (let i = 0; i < n; i++) g.quadI(base + i, base + i + 1, base + n + 2 + i, base + n + 1 + i);
      g.smoothNormals(base, g.nv, i0, g.ni);
    };
    const low = mix3(col, dirtC, 0.35),
      mid_ = mix3(col, dirtC, 0.1),
      rim = scale3(col, 1.08);
    const W0 = ringP(0.035, 0),
      W1 = ringP(0.028, 0.07),
      W2 = ringP(0.018, h - 0.045),
      L0 = ringP(0.004, h - 0.04),
      L1 = ringP(0, h - 0.008),
      L2 = ringP(0.008, h),
      L3 = ringP(0.026, h),
      I1 = ringP(0.045, 0.02);
    band(W0, W1, low, mid_, 0.8, 1);
    band(W1, W2, mid_, col, 1, 0.7);
    band(W2, L0, col, col, 0.6, 0.8);
    band(L0, L1, col, rim);
    band(L1, L2, rim, rim);
    band(L2, L3, rim, rim);
    band(L3, I1, scale3(col, 0.95), low, 0.9, 0.6);
    g.col = low;
    g.ao = 0.6;
    face(
      g,
      I1,
      [0, 1, 0],
      I1.map((p) => [p[0], p[2]]),
    );
    g.ao = 1;
    g.col = mid_;
    for (const s of [-1, 1]) {
      for (const x of [-0.2, 0, 0.2])
        beam(g, [x, 0.03, s * (hz - 0.03)], [x, h - 0.045, s * (hz - 0.016)], 0.018, 0.012, [0, 0, s], {
          bev: 0,
          caps: 0,
          bottom: false,
        });
      g.col = scale3(col, 0.18);
      g.ao = 0.5;
      const x = s * (hx - 0.019);
      face(
        g,
        [
          [x, h - 0.1, -0.06],
          [x, h - 0.1, 0.06],
          [x + s * 0.003, h - 0.06, 0.065],
          [x + s * 0.003, h - 0.06, -0.065],
        ],
        [s, 0, 0],
      );
      g.ao = 1;
      g.col = mid_;
    }
    return;
  }
  const col = o.col,
    age = o.age;
  const pc = () => mat(g, 'wood', tint(col, R.range(0.85, 1.15), R.jit(0.04)), { age: age + R.jit(0.1), seed: R() });
  pc();
  if (lod) {
    const c = g.col;
    g.col = scale3(c, 0.9);
    g.bx(-hx, 0.01, -hz, hx, h, hz, { skip: 'yY', grain: 0 });
    g.col = c;
    g.ao = 0.7;
    const fy = o.top === false ? h - 0.02 : 0.03;
    face(
      g,
      [
        [-hx, fy, -hz],
        [-hx, fy, hz],
        [hx, fy, hz],
        [hx, fy, -hz],
      ],
      [0, 1, 0],
      [
        [0, 0],
        [0, 0.5],
        [0.7, 0.5],
        [0.7, 0],
      ],
    );
    g.ao = 1;
    return;
  }
  for (let i = 0; i < 3; i++) {
    pc();
    g.ao = 0.75;
    const z = lerp(-hz, hz, (i + 0.5) / 3);
    g.bx(-hx, 0, z - 0.075, hx, 0.015, z + 0.075, { grain: 0, skip: 'y' });
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      pc();
      const y = 0.055 + i * 0.1;
      beam(g, [-hx, y, s * (hz - 0.008)], [hx, y + R.jit(0.004), s * (hz - 0.008)], 0.09, 0.016, [0, 0, s], {
        bev: 0.003,
      });
    }
    pc();
    beam(g, [s * (hx - 0.012), 0.07, -hz + 0.016], [s * (hx - 0.012), 0.07, hz - 0.016], 0.12, 0.022, [s, 0, 0], {
      bev: 0.003,
      caps: 0,
    });
    beam(g, [s * (hx - 0.012), 0.18, -hz + 0.016], [s * (hx - 0.012), 0.18, hz - 0.016], 0.04, 0.022, [s, 0, 0], {
      bev: 0.003,
      caps: 0,
    });
    for (const k of [-1, 1]) {
      beam(
        g,
        [s * (hx - 0.012), 0.13, k * (hz - 0.06)],
        [s * (hx - 0.012), 0.16, k * (hz - 0.06)],
        0.09,
        0.022,
        [s, 0, 0],
        { bev: 0, caps: 0 },
      );
      g.bx(
        s * (hx - 0.04) - 0.018,
        0.015,
        k * (hz - 0.035) - 0.018,
        s * (hx - 0.04) + 0.018,
        h,
        k * (hz - 0.035) + 0.018,
        { skip: 'y' },
      );
    }
  }
}
function crates(g, spec, ctx, C) {
  const { R, G } = C;
  const pl0 = R() < 0.25,
    plastic = spec.style ? spec.style === 'plastic' : pl0;
  const o = plastic
    ? {
        plastic,
        col: R.pick([
          [0.1, 0.16, 0.26],
          [0.3, 0.3, 0.28],
          [0.3, 0.1, 0.07],
          [0.1, 0.18, 0.12],
        ]),
      }
    : { col: tint(WOOD.silver, R.range(0.8, 1.1)), age: R.range(0.5, 0.9) };
  const { m } = restFrame(G, 0, 0, 0.5, 0.3, 0, 0.8, 0.25);
  g.push(m);
  const st0 = R() < 0.6 ? 2 : 1,
    stacks = spec.w && spec.w < 1.2 ? 1 : st0;
  for (let s = 0; s < stacks; s++) {
    const n = s ? R.int(1, 2) : R.int(2, 4),
      x = stacks === 1 ? 0 : s ? 0.42 : -0.4;
    for (let i = 0; i < n; i++) {
      g.push(chain(T(x + R.jit(0.03), i * 0.2 - 0.01, R.jit(0.03)), RY(R.jit(0.12) + (s ? 0.3 : 0))));
      crate(g, R.fork(), { ...o, top: i === n - 1 });
      g.pop();
    }
  }
  g.pop();
  return small(150);
}

const BUOYC = [
  [0.62, 0.13, 0.02],
  [0.62, 0.13, 0.02],
  [0.55, 0.05, 0.03],
  [0.62, 0.6, 0.55],
  [0.6, 0.42, 0.05],
  [0.5, 0.2, 0.12],
];
function buoy(g, r, col, kind, R) {
  mat(g, 'enamel', col, { rough: 0.55, age: R.range(0.4, 0.8), seed: R() });
  const lod = g.lod;
  if (kind === 0)
    lathe(
      g,
      lod
        ? [
            [0, -r],
            [r, -r * 0.3],
            [r, r * 0.3],
            [0, r],
          ]
        : [
            [0, -r * 1.15],
            [r * 0.2, -r * 1.1],
            [r * 0.25, -r * 0.95],
            [r * 0.7, -r * 0.7],
            [r * 0.95, -r * 0.3],
            [r, 0],
            [r * 0.95, r * 0.3],
            [r * 0.7, r * 0.7],
            [r * 0.25, r * 0.95],
            [r * 0.2, r * 1.1],
            [0, r * 1.15],
          ],
      12,
    );
  else
    lathe(
      g,
      lod
        ? [
            [0, -r * 2.4],
            [r, -r * 1.5],
            [r, r * 1.5],
            [0, r * 2.4],
          ]
        : [
            [0, -r * 2.6],
            [r * 0.25, -r * 2.5],
            [r * 0.3, -r * 2.2],
            [r * 0.8, -r * 1.9],
            [r, -r * 1.4],
            [r, r * 1.4],
            [r * 0.8, r * 1.9],
            [r * 0.3, r * 2.2],
            [r * 0.25, r * 2.5],
            [0, r * 2.6],
          ],
      10,
    );
}
function buoys(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    n = R.int(2, 4),
    m0 = R.pick(BUOYC),
    main = spec.accent || m0;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const kind = R() < 0.55 ? 0 : 1,
      r = kind ? R.range(0.08, 0.11) : R.range(0.14, 0.2);
    const a = (i / n) * TAU + R(),
      d = i ? 0.38 : 0.05,
      x = Math.cos(a) * d * 1.3,
      z = Math.sin(a) * d * 0.8,
      yaw = R() * TAU;
    const alt = R.pick(BUOYC),
      col = R() < 0.6 ? main : spec.accent ? BUOYC[3] : alt;
    g.push(chain(T(x, G(x, z) + r * 0.93, z), RY(yaw), RZ(Math.PI / 2 + R.jit(0.12))));
    buoy(g, r, col, kind, R);
    pts.push(xf(chain(T(x, G(x, z) + r * 0.93, z), RY(yaw), RZ(Math.PI / 2)), [0, kind ? r * 2.6 : r * 1.15, 0]));
    g.pop();
  }
  if (lod === 0) {
    const rc = R.pick([ROPE.white, ROPE.blue, ROPE.hemp]);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        m = vlerp(a, b, 0.5);
      m[0] += R.jit(0.4);
      m[2] += R.jit(0.4);
      m[1] = G(m[0], m[2]);
      rope(
        g,
        spline([a, m, b], 10).map((p) => [p[0], Math.max(p[1], G(p[0], p[2]) + 0.01), p[2]]),
        0.009,
        rc,
      );
    }
    if (R() < 0.25 && !spec.deck) {
      const y = G(0, 0.5);
      mat(g, 'wood', WOOD.grey, { age: 0.7 });
      log(g, [-0.9, G(-0.9, 0.5) + 0.02, 0.5], [0.9, G(0.9, 0.6) + 0.03, 0.6], 0.018, 0.014, { seg: 5, n: 1 });
      mat(g, 'cloth', [0.3, 0.08, 0.05], { age: 0.8 });
      const yy = G(0.75, 0.7) + 0.03;
      face(
        g,
        [
          [0.6, yy, 0.58],
          [0.88, yy, 0.6],
          [0.86, G(0.86, 0.85) + 0.02, 0.85],
          [0.62, G(0.62, 0.82) + 0.02, 0.82],
        ],
        [0, 1, 0],
      );
    }
  }
  return small(150);
}
function buoyAfloat(g, spec, ctx, C) {
  const { R } = C,
    wy = ctx.y !== undefined ? -ctx.y : 0,
    r = R.range(0.18, 0.28);
  g.push(chain(T(0, wy + r * 0.3, 0), RZ(R.jit(0.25)), RX(R.jit(0.25))));
  buoy(g, r, R.pick(BUOYC), 0, R);
  if (!g.lod) {
    mat(g, 'iron', [0.05, 0.05, 0.05], { age: 0.6 });
    g.push(chain(T(0, r * 1.2, 0), RX(Math.PI / 2)));
    torus(g, 0.04, 0.008, 8, 4);
    g.pop();
  }
  g.pop();
  return small(200);
}
function ropeCoil(g, spec, ctx, C) {
  const { R, G } = C,
    col = R.pick([ROPE.hemp, ROPE.hemp, ROPE.white, ROPE.blue, ROPE.grey, ROPE.green]);
  const r = R.range(0.2, 0.3),
    y = G(0, 0);
  if (g.lod === 2) {
    mat(g, 'rope', col);
    g.tr(0, y, 0);
    g.lathe(
      [
        [r, 0],
        [r * 0.9, 0.06],
        [0, 0.06],
      ],
      6,
    );
    g.pop();
    return small(80);
  }
  const a = R() * TAU;
  coil(g, [0, y, 0], r, R, col, {
    r: 0.013,
    turns: 9,
    per: 14,
    seg: 5,
    stack: 1.8,
    loose: 0.1,
    floor: G,
    tail: [Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9],
  });
  return small(80);
}

function fence(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod;
  const L = dim(spec.w ?? spec.len, 5, 1.5, 30),
    H = dim(spec.h, 1.15, 0.7, 1.6),
    x0 = -L / 2;
  const F = finish(g, rngFor(C.seed, 3), 'grey', { age: spec.age ?? R.range(0.75, 1) });
  const curve = R.jit(0.25) * Math.min(1, L / 5),
    zAt = (x) => curve * (1 - Math.pow((2 * x) / L, 2));
  const gy = (x) => G(x, zAt(x));
  const sp = 0.65,
    nP = Math.max(2, Math.round(L / sp));
  const cheap = L > 10;
  const ang = 0.36,
    rl = (H / Math.sin(ang)) * 1.05,
    run = rl * Math.cos(ang),
    step = lod === 0 ? (cheap ? 0.42 : 0.32) : lod === 1 ? 0.65 : 1.2;
  if (lod === 2) {
    F(0.8);
    const n = Math.max(1, Math.round(L / 4));
    for (let i = 0; i < n; i++) {
      const a = x0 + (L * i) / n,
        b = x0 + (L * (i + 1)) / n;
      for (const [f0, f1] of [
        [0.15, 0.5],
        [0.6, 0.95],
      ])
        face(
          g,
          [
            [a, gy(a) + H * f0, zAt(a)],
            [b, gy(b) + H * f0, zAt(b)],
            [b, gy(b) + H * f1, zAt(b)],
            [a, gy(a) + H * f1, zAt(a)],
          ],
          [0, 0, 1],
          [
            [a, 0],
            [b, 0],
            [b, 0.4],
            [a, 0.4],
          ],
        );
    }
    return mid(250);
  }
  for (let x = x0 - run + step * 0.5; x < x0 + L - 0.2; x += step * R.range(0.85, 1.15)) {
    let fa = 0,
      fb = R.range(0.92, 1.08);
    if (x < x0) fa = (x0 - x - R() * 0.3) / run;
    if (x + run * fb > x0 + L) fb = (x0 + L + R() * 0.3 - x) / run;
    fa = Math.max(0, fa);
    if (fb - fa < 0.12) continue;
    const P = (f) => {
      const xx = x + run * f;
      return [xx, gy(clamp(xx, x0, x0 + L)) + 0.08 + f * (H - 0.05), zAt(xx)];
    };
    const a = P(fa),
      b = P(fb);
    b[1] += R.jit(0.05);
    a[2] += R.jit(0.015);
    F(R.range(0.8, 1.1));
    const r = R.range(0.04, 0.055) * (lod ? 1.7 : 1);
    log(g, a, b, r, r * 0.75, {
      seg: cheap ? 4 : 5,
      seg1: 3,
      n: cheap ? 1 : 2,
      bend: 0.03,
      wob: 0.1,
      sq: 0.7,
      caps: cheap ? 0 : 1,
      fn: footFn(g, 0.7),
    });
  }
  for (let i = 0; i <= nP; i++) {
    if (lod && i % 2) continue;
    const x = x0 + (L * i) / nP + R.jit(0.04),
      z = zAt(x),
      y = gy(x),
      h = H + R.range(0.15, 0.4),
      lx = R.jit(0.06),
      lz = R.jit(0.06);
    for (const s of lod ? [1] : [-1, 1]) {
      F(0.85);
      log(
        g,
        [x, y - 0.2, z + s * 0.065],
        [x + lx + R.jit(0.03), y + h - (s > 0 ? R() * 0.15 : 0), z + lz + s * 0.06],
        0.03,
        0.022,
        { seg: cheap ? 4 : 5, seg1: 3, n: 1, caps: 1, wob: 0.1 },
      );
    }
    if (!lod && !cheap) {
      mat(g, 'bark', [0.12, 0.09, 0.07], { seed: R() });
      for (const f of [0.3, 0.62, 0.92]) {
        g.push(chain(T(x + lx * f * 0.8, y + H * f, z + lz * f * 0.8), S(0.6, 1, 1.25), RZ(0.2)));
        torus(g, 0.075, 0.014, 6, 3);
        g.pop();
      }
    }
    if (i % 5 === 2) {
      const s = i % 10 === 2 ? 1 : -1;
      F(0.8);
      log(g, [x + 0.2, G(x + 0.2, z + s * 0.7) - 0.1, z + s * 0.7], [x, y + H * 0.8, z], 0.03, 0.025, {
        seg: 4,
        n: 1,
        caps: 0,
      });
    }
  }
  return mid(250);
}

function barrel(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    kind = spec.style || R.pick(['wood', 'wood', 'steel', 'plastic']);
  const f = fitGround(G, 0.3, 0.3),
    y0 = f.hi + (kind === 'wood' ? 0.08 : 0.0);
  if (kind === 'wood' || f.hi - f.lo > 0.08) {
    if (lod < 2)
      for (const s of [-1, 1]) {
        mat(g, 'wood', WOOD.dark, { age: 0.9, seed: R() });
        beam(g, [-0.32, y0 - 0.05, s * 0.15], [0.32, y0 - 0.05, s * 0.15], 0.1, 0.1 + (f.hi - f.lo), [0, 1, 0], {
          bev: 0.008,
        });
      }
  }
  g.push(chain(T(0, y0 - 0.01, 0), RY(R() * TAU)));
  const water = (r, y) => {
    if (lod === 2) return;
    mat(g, 'glass', [0.05, 0.05, 0.03], { param: 0.2 });
    g.lathe(
      [
        [r, y],
        [0, y],
      ],
      lod ? 6 : 14,
    );
  };
  if (kind === 'wood') {
    const H = 0.85,
      r = 0.27,
      bulge = (t) => r * (0.86 + 0.14 * Math.sin(Math.PI * t));
    const col = tint(R.pick([WOOD.grey, WOOD.brown, [0.2, 0.15, 0.1]]), R.range(0.8, 1.1));
    if (lod === 0) {
      const n = 18;
      for (let i = 0; i < n; i++) {
        mat(g, 'wood', tint(col, R.range(0.8, 1.15)), { age: R.range(0.6, 0.95), seed: R() });
        const a0 = (i / n) * TAU + 0.006,
          a1 = ((i + 1) / n) * TAU - 0.006,
          hh = H + R.jit(0.008),
          v0 = g.nv;
        const prof = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [bulge(t), t * hh]);
        prof.push([bulge(1) - 0.025, hh], [bulge(0.7) - 0.025, hh * 0.7]);
        g.lathe(
          prof,
          1,
          (rr, y, a, o, k) => {
            g.ao = k > 6 ? 0.6 : lerp(0.75, 1, y / 0.4 + 0.2 > 1 ? 1 : y / 0.4);
          },
          a0,
          a1,
        );
        swapUV(g, v0);
      }
    } else {
      mat(g, 'wood', col, { age: 0.8 });
      const v0 = g.nv;
      lathe(
        g,
        [
          [bulge(0), 0],
          [bulge(0.5), H / 2],
          [bulge(1), H],
          [bulge(1) - 0.03, H],
          [bulge(1) - 0.03, H - 0.15],
        ],
        16,
      );
      swapUV(g, v0);
    }
    if (lod < 2) {
      mat(g, 'iron', [0.06, 0.05, 0.045], { age: 0.75 });
      for (const t of [0.1, 0.3, 0.7, 0.9]) {
        const a = bulge(t - 0.025) + 0.006,
          b = bulge(t + 0.025) + 0.006;
        lathe(
          g,
          [
            [a - 0.006, (t - 0.025) * H],
            [a, (t - 0.025) * H],
            [b, (t + 0.025) * H],
            [b - 0.006, (t + 0.025) * H],
          ],
          18,
        );
      }
    }
    water(bulge(0.85) - 0.02, H * R.range(0.75, 0.88));
  } else if (kind === 'steel') {
    const col = R.pick([
      [0.08, 0.16, 0.1],
      [0.25, 0.06, 0.04],
      [0.08, 0.12, 0.2],
      [0.1, 0.1, 0.1],
    ]);
    mat(g, 'enamel', col, { rough: 0.6, age: 0.85, param: 1, wear: 0.3, seed: R() });
    const r = 0.285,
      H = 0.88;
    lathe(
      g,
      lod
        ? [
            [r, 0],
            [r, H],
            [r - 0.02, H],
            [r - 0.02, H - 0.15],
          ]
        : [
            [r, 0],
            [r + 0.008, 0.01],
            [r, 0.03],
            [r, 0.28],
            [r + 0.012, 0.3],
            [r, 0.32],
            [r, 0.56],
            [r + 0.012, 0.58],
            [r, 0.6],
            [r, H - 0.03],
            [r + 0.008, H - 0.01],
            [r - 0.01, H],
            [r - 0.01, H - 0.25],
          ],
      18,
    );
    water(r - 0.01, H - R.range(0.08, 0.2));
  } else {
    mat(
      g,
      'enamel',
      R.pick([
        [0.05, 0.14, 0.35],
        [0.06, 0.16, 0.09],
        [0.05, 0.05, 0.05],
      ]),
      { rough: 0.6, age: 0.7, seed: R() },
    );
    const r = 0.29,
      H = 0.92;
    lathe(
      g,
      lod
        ? [
            [r, 0],
            [r, H],
            [0, H],
          ]
        : [
            [r * 0.9, 0],
            [r, 0.06],
            [r, 0.3],
            [r * 1.03, 0.32],
            [r, 0.34],
            [r, 0.6],
            [r * 1.03, 0.62],
            [r, 0.64],
            [r, H - 0.1],
            [r * 0.9, H - 0.02],
            [r * 0.8, H],
            [0, H],
          ],
      18,
    );
  }
  g.pop();
  return small(150);
}

function well(g, spec, ctx, C) {
  const { R, G } = C,
    lod = g.lod,
    f = fitGround(G, 0.6, 0.6),
    y = f.y + 0.55,
    r = 0.55;
  const pump = spec.style ? spec.style === 'pump' : R() < 0.6;
  mat(g, 'concrete', [0.3, 0.29, 0.27], { age: 0.85, seed: R(), wear: 0.3 });
  lathe(
    g,
    [
      [r, f.lo - 0.3],
      [r, y],
      [r - 0.08, y],
      [r - 0.08, y - 0.3],
    ],
    18,
  );
  if (lod === 0)
    lathe(
      g,
      [
        [r + 0.004, y - 0.32],
        [r + 0.006, y - 0.31],
        [r + 0.004, y - 0.3],
      ],
      18,
    );
  const F = finish(g, rngFor(C.seed, 3), R.pick(['grey', 'grey', 'green', 'brown']), { age: spec.age ?? 0.75 });
  const s = 0.66,
    n = lod ? 1 : 7;
  g.push(RY(R.jit(0.2)));
  for (let i = 0; i < n; i++) {
    F(1, 0.3);
    const z = lerp(-s, s, (i + 0.5) / n);
    beam(g, [-s + R.jit(0.01), y + 0.02, z], [s + R.jit(0.01), y + 0.02, z], (2 * s) / n - 0.008, 0.04, [0, 1, 0], {
      bev: 0.006,
    });
  }
  if (lod < 2) {
    F(0.9);
    for (const k of [-1, 1]) {
      beam(g, [-s, y - 0.05, k * s], [s, y - 0.05, k * s], 0.12, 0.025, [0, 0, k], { bev: 0.004 });
      beam(g, [k * s, y - 0.05, -s], [k * s, y - 0.05, s], 0.12, 0.025, [k, 0, 0], { bev: 0.004 });
    }
    for (const k of [-0.4, 0.4]) {
      F();
      beam(g, [k, y + 0.055, -s + 0.05], [k, y + 0.055, s - 0.05], 0.1, 0.03, [0, 1, 0], { bev: 0.006 });
    }
  }
  if (pump) {
    const pc = R.pick([
      [0.05, 0.13, 0.08],
      [0.05, 0.13, 0.08],
      [0.04, 0.04, 0.04],
      [0.25, 0.05, 0.03],
    ]);
    g.push(chain(T(0, y + 0.04, -0.15), RY(R.jit(0.5))));
    mat(g, 'enamel', pc, { rough: 0.55, age: 0.7, param: 1, wear: 0.2 });
    if (lod === 2) {
      g.bx(-0.07, 0, -0.07, 0.07, 1.0, 0.07, { skip: 'y' });
    } else {
      lathe(
        g,
        [
          [0.13, 0],
          [0.13, 0.03],
          [0.08, 0.06],
          [0.06, 0.2],
          [0.055, 0.55],
          [0.075, 0.58],
          [0.075, 0.9],
          [0.09, 0.92],
          [0.09, 0.95],
          [0.05, 1.0],
          [0.02, 1.06],
          [0, 1.07],
        ],
        12,
      );
      g.tube(
        spline(
          [
            [0, 0.72, 0.05],
            [0, 0.74, 0.18],
            [0, 0.68, 0.28],
            [0, 0.6, 0.31],
          ],
          lod ? 3 : 8,
        ),
        (t) => 0.035 - 0.012 * t,
        { seg: lod ? 4 : 7 },
      );
      g.tube(
        spline(
          [
            [0, 0.98, 0.02],
            [0, 1.08, -0.12],
            [0, 1.0, -0.3],
            [0, 0.75, -0.45],
            [0, 0.5, -0.52],
          ],
          lod ? 4 : 10,
        ),
        (t) => 0.018 + (t > 0.85 ? 0.01 : 0),
        { seg: lod ? 3 : 6 },
      );
      if (!lod) {
        g.bx(-0.02, 0.9, -0.14, 0.02, 1.06, -0.08);
        mat(g, 'metal', [0.42, 0.43, 0.44], { param: 1, age: 0.5 });
        g.tr(0.02, 0, 0.36);
        g.lathe(
          [
            [0, 0],
            [0.11, 0],
            [0.15, 0.27],
            [0.14, 0.27],
            [0.105, 0.02],
            [0, 0.02],
          ],
          12,
        );
        g.pop();
      }
    }
    g.pop();
  } else if (lod < 2) {
    for (let i = 0; i < (lod ? 1 : 3); i++) {
      F(1.05);
      const x = lod ? 0 : (i - 1) * 0.15;
      beam(g, [x, y + 0.06, -0.22], [x, y + 0.06, 0.22], lod ? 0.45 : 0.145, 0.035, [0, 1, 0], { bev: 0.006 });
    }
    if (!lod) {
      mat(g, 'iron', [0.05, 0.05, 0.05], { age: 0.7 });
      g.tube(
        [
          [-0.07, y + 0.075, 0.15],
          [-0.06, y + 0.12, 0.15],
          [0.06, y + 0.12, 0.15],
          [0.07, y + 0.075, 0.15],
        ],
        0.008,
        { seg: 4 },
      );
      for (const k of [-0.13, 0.13]) g.bx(k - 0.02, y + 0.075, -0.3, k + 0.02, y + 0.082, -0.05, { skip: 'y' });
    }
  }
  g.pop();
  return mid(200);
}

export const REG = {
  woodpile: { f: woodpile, w: 2.4, d: 0.4, h: 1.3 },
  table: { f: table, w: 1.8, d: 1.6, h: 0.75 },
  'net-rack': { f: netRack, w: 6.5, d: 0.6, h: 2.2 },
  crates: { f: crates, w: 1.5, d: 0.6, h: 0.6 },
  buoys: { f: buoys, w: 1.2, d: 0.8, h: 0.4 },
  'buoy-afloat': { f: buoyAfloat, w: 0.5, d: 0.5, h: 0.4 },
  rope: { f: ropeCoil, w: 0.6, d: 0.6, h: 0.1 },
  fence: { f: fence, w: 6, d: 0.3, h: 1.2 },
  barrel: { f: barrel, w: 0.6, d: 0.6, h: 0.9 },
  'chopping-block': { f: choppingBlock, w: 0.6, d: 0.6, h: 0.5 },
  well: { f: well, w: 1.3, d: 1.3, h: 1.6 },
};
export const AFLOAT = ['buoy-afloat'];
export const AGAINST_WALL = ['woodpile'];
export const ALIASES = {
  woodpile:
    'wood-pile firewood firewood-pile logpile log-pile woodstack wood-stack logs vedtrave ved vedstapel firewood-stack',
  table:
    'picnic-table table-chairs table-and-chairs table-with-chairs outdoor-table garden-table picnic-bench outdoor-furniture garden-furniture furniture bord uteplats',
  'net-rack': 'netrack net-drying-rack drying-rack fishnet fishing-net net nets gistvall net-dryer netdryer',
  crates: 'crate fish-crate fish-crates fishcrate fishcrates fish-box fish-boxes boxes box fisklada',
  buoys: 'buoy fenders fender floats buoy-pile bojar',
  'buoy-afloat': 'mooring-buoy buoy-floating floating-buoy mooring boj',
  rope: 'rope-coil coiled-rope coil ropes line mooring-line rep',
  fence: 'roundpole-fence round-pole-fence gardesgard gärdesgård gaerdesgaard wooden-fence pole-fence staket fence-run',
  barrel: 'rain-barrel rainbarrel water-barrel barrels tunna cask drum water-butt',
  'chopping-block': 'choppingblock chop-block chopping-stump stump axe huggkubbe block',
  well: 'water-well pump water-pump hand-pump brunn well-pump',
};
