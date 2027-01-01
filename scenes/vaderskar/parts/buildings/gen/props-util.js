import {
  MAT,
  T,
  RY,
  RX,
  RZ,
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
  noise2,
  scale3,
  mix3,
} from '../core/geo.js';
import { TAU, tint, WOOD, mat, face, beam, box, log, lathe, stone, stoneCol } from './jetty-timber.js';

export const fin = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

export function fitGround(G, hx, hz) {
  let y = 0,
    sx = 0,
    sz = 0,
    n = 0,
    lo = 1e9,
    hi = -1e9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const h = G(i * hx, j * hz);
      y += h;
      sx += h * i;
      sz += h * j;
      n++;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return { y: y / n, sx: sx / (6 * hx), sz: sz / (6 * hz), lo, hi };
}

export function restFrame(G, x, z, hx, hz, yaw = 0, follow = 1, maxTilt = 0.35) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const g2 = (a, b) => G(x + a * c + b * s, z - a * s + b * c);
  const f = fitGround(g2, hx, hz);
  const sx = clamp(f.sx * follow, -maxTilt, maxTilt),
    sz = clamp(f.sz * follow, -maxTilt, maxTilt);
  const X = norm([1, sx, 0]),
    Z0 = norm([0, sz, 1]),
    Y = norm(cross(Z0, X)),
    Z = cross(X, Y);
  return { m: mul(chain(T(x, 0, z), RY(yaw)), frame([0, f.y, 0], X, Y, Z)), f, g2 };
}

export const localG = (G, x, z, yaw, y0 = 0) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return (a, b) => G(x + a * c + b * s, z - a * s + b * c) - y0;
};

export function finish(g, R, kind, o = {}) {
  const age = o.age ?? R.range(0.5, 0.9);
  let m = 'wood',
    col = WOOD.grey,
    param = 0;
  if (kind === 'grey') col = tint(WOOD.silver, R.range(0.58, 0.75), 0.05 + R.jit(0.04));
  else if (kind === 'brown') col = tint(mix3(WOOD.oiled, WOOD.grey, 0.4), R.range(0.7, 0.9));
  else if (kind === 'white') {
    m = 'trim';
    col = [0.56, 0.55, 0.51];
  } else if (kind === 'green') {
    m = 'trim';
    col = [0.07, 0.14, 0.09];
  } else if (kind === 'blue') {
    m = 'trim';
    col = [0.1, 0.17, 0.26];
  } else if (kind === 'red') {
    m = 'siding';
    col = [0.22, 0.045, 0.025];
  } else if (kind === 'tar') {
    col = [0.12, 0.09, 0.07];
    param = 0.7;
  }
  if (o.col) col = o.col;
  const f = (k = 1, wear = 0) => {
    mat(g, m, tint(col, k * R.range(0.82, 1.15), m === 'wood' ? R.jit(0.06) : 0), {
      age: clamp(age + R.jit(0.1)),
      seed: R(),
      param,
      wear: wear + (m === 'trim' ? 0.25 : 0),
      rough: 0.7,
    });
    return f;
  };
  f.age = age;
  f.col = col;
  f.m = m;
  return f();
}

export const footFn = (g, k = 0.7) => {
  const c = g.col;
  return (f) => {
    g.col = scale3(c, lerp(k, 1, smooth(0, 0.5, f)));
    g.ao = lerp(0.7, 1, smooth(0, 0.4, f));
  };
};

export function padStone(g, x, y, z, R, s = 0.12) {
  if (g.lod) return;
  const st = g.state();
  mat(g, 'stone', stoneCol(R), { age: 0.7, seed: R() });
  stone(g, [x, y, z], [s, s * 0.45, s * 0.9], R, { boxy: 0.6, ns: 7, nt: 3 });
  g.restore(st);
}
