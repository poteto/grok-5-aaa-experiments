import {
  VF,
  T,
  RY,
  RX,
  RZ,
  chain,
  xf,
  xfd,
  clamp,
  lerp,
  smooth,
  makeRng,
  scale3,
  mix3,
  toCol,
  norm,
  noise2,
} from '../../core/geo.js';
import { PAL, rectWalls } from '../../core/kit.js';
import { DM, enc } from './ids.js';
import { bedded, stones, stones3 } from '../hero/footing.js';
import { V2, V3 } from '../hero/looks.js';
import { poly, stone, sweep, rectP, alongX } from './shape.js';

const TONES = [
  [1, 1, 1],
  [1.16, 0.98, 0.88],
  [0.92, 0.98, 1.06],
  [1.1, 1.02, 0.88],
  [0.8, 0.8, 0.82],
  [1.22, 1.0, 0.9],
  [1.12, 1.1, 1.08],
  [0.95, 0.93, 0.9],
];
export function tint(g, col, R, amt = 0.22) {
  const t = TONES[Math.floor(R() * TONES.length)],
    k = 1 + R.jit(amt);
  g.col = [col[0] * t[0] * k, col[1] * t[1] * k, col[2] * t[2] * k];
  g.x1 = R();
}
const WOOD = [0.13, 0.115, 0.1];

function dampOf(g) {
  const H = g.house;
  if (!H || !H.ctx) return 0.35;
  const n = xfd(g.m, [0, 0, 1]),
    s = H.ctx.sun || [0, 1, 0],
    l = Math.hypot(s[0], s[2]) || 1;
  const face = (n[0] * s[0] + n[2] * s[2]) / l;
  const p = xf(g.m, [1, 0, 0.5]);
  const cv = H.ctx.cover ? H.ctx.cover(p[0], p[2]) || {} : {};
  const green = (cv.grass || 0) + (cv.shrub || 0) * 0.5 - (cv.rock || 0) * 0.3;
  return clamp(0.32 - face * 0.22 + green * 0.3 + (H.P ? H.P.age * 0.2 : 0), 0.08, 0.9);
}
function reset(g) {
  g.panel = 0;
  g.mode = 0;
  g.aux = enc(1);
  g.ext = 0;
  g.ao = 1;
  g.x2 = 0;
  g.uo = 0;
  g.vo = 0;
}

function strip(g, w, top, gnd, z, o = {}) {
  const n = Math.max(1, Math.ceil(w / (o.step || 0.5))),
    a = o.a ?? 0,
    b = o.b ?? w,
    up = o.up || 0,
    dn = o.dn ?? 0.4;
  const base = g.nv,
    rows = o.rows || 1;
  for (let i = 0; i <= n; i++) {
    const u = lerp(a, b, i / n),
      t = top(u),
      gr = Math.min(gnd(u), t);
    for (let j = 0; j <= rows; j++) {
      const y = lerp(o.y0 ?? gr - dn, o.y1 ?? t + up, j / rows);
      g.aux = enc(y - gr);
      g.rough = enc(t - y);
      g.ao = o.ao ? o.ao(y - gr, t - y, j / rows) : 1;
      g.vert(u, y, z, 0, 0, 1, u + (o.uo || 0), y);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j++) {
      const v = base + i * (rows + 1) + j;
      g.quadI(v, v + rows + 1, v + rows + 2, v + 1);
    }
  g.ao = 1;
}

function put(g, R, u, y, hx, hy, hz, front, gr, t, o = {}) {
  g.push(
    chain(
      T(u, y, front - hz * 0.92),
      RY(R.jit(o.yaw ?? 0.06)),
      RZ((o.roll || 0) + R.jit(o.tilt ?? 0.03)),
      RX(R.jit(o.pitch ? 0.02 : 0.03) + (o.pitch || 0)),
    ),
  );
  stone(g, hx, hy, hz, R, {
    kind: o.kind,
    gnd: gr - y,
    top: t - y,
    back: o.back,
    deep: o.deep,
    coarse: o.coarse,
    shade: o.shade,
    rich: o.rich,
  });
  g.pop();
}
function useStone(g, col, R, kind, damp, amt) {
  g.use(DM.stone, col, 1, kind === 'field' ? 1 : 0);
  g.x2 = damp;
  tint(g, col, R, amt);
}

function sillLine(w, top) {
  const n = Math.max(2, Math.ceil(w / 0.25)),
    S = [];
  for (let i = 0; i <= n; i++) S.push([(w * i) / n, top((w * i) / n)]);
  const keep = [0, n];
  const split = (a, b) => {
    let m = 0,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs(S[i][1] - lerp(S[a][1], S[b][1], (i - a) / (b - a)));
      if (e > m) {
        m = e;
        k = i;
      }
    }
    if (m > 0.12 && S[k][0] - S[a][0] > 1.8 && S[b][0] - S[k][0] > 1.8) {
      keep.push(k);
      split(a, k);
      split(k, b);
    }
  };
  split(0, n);
  keep.sort((a, b) => a - b);
  const K = keep.map((k) => S[k].slice());
  for (let i = 0; i < K.length - 1; i++) {
    let lo = 0;
    for (let k = keep[i]; k <= keep[i + 1]; k++)
      lo = Math.min(lo, S[k][1] - lerp(K[i][1], K[i + 1][1], (k - keep[i]) / (keep[i + 1] - keep[i])));
    K[i].push(lo * 0.6);
  }
  for (let i = 0; i < K.length; i++) K[i][1] += Math.min(K[i][2] ?? 0, i ? K[i - 1][2] : 0);
  const at = (u) => {
    for (let i = 0; i < K.length - 1; i++)
      if (u <= K[i + 1][0] || i === K.length - 2)
        return lerp(K[i][1], K[i + 1][1], clamp((u - K[i][0]) / (K[i + 1][0] - K[i][0])));
  };
  return { K, at };
}
function sillBeam(g, w, top, R, col, drop = 0.08, z = -0.01, d = 0.14) {
  const L = sillLine(w, top);
  g.use('wood', col, 0.9);
  g.aux = 0;
  g.x2 = 0;
  const a0 = g.age;
  g.age = 0.8;
  for (let i = 0; i < L.K.length - 1; i++) {
    const [a, ya] = L.K[i],
      [b, yb] = L.K[i + 1];
    let up = 0.04;
    for (let k = 0; k <= 8; k++) {
      const u = lerp(a, b, k / 8);
      up = Math.max(up, top(u) - L.at(u) + 0.04);
    }
    const h = up + drop,
      m = (up - drop) / 2;
    g.x1 = R();
    g.col = scale3(col, 0.9 + 0.2 * R());
    g.ao = 0.85;
    g.beam(
      [a - (i ? 0.01 : 0), ya + m, z - d / 2],
      [b + (i < L.K.length - 2 ? 0.01 : 0), yb + m, z - d / 2],
      h,
      d,
      [0, 0, 1],
      { skip: 'z' },
    );
  }
  g.ao = 1;
  g.age = a0;
  return (u) => L.at(u) - drop;
}

function post(g, R, u, y0, y1, z, s, col, lean = 0.03) {
  g.use('wood', scale3(col, 0.8 + 0.4 * R()), 0.9);
  g.x1 = R();
  g.aux = 0;
  g.x2 = 0;
  const a0 = g.age;
  g.age = 0.85;
  const A = [u + R.jit(lean), y0, z + R.jit(lean)],
    B = [u, y1, z];
  if (g.lod === 0) {
    const P = rectP(-s / 2, s / 2, -s / 2, s / 2, s * 0.15);
    const L = y1 - y0;
    sweep(
      g,
      P,
      0,
      L,
      (m, a, b) => {
        const k = m / L;
        return [lerp(A[0], B[0], k) + a, lerp(A[1], B[1], k), lerp(A[2], B[2], k) + b];
      },
      { caps: false, segs: 2, aoAt: (m) => 0.75 + 0.25 * Math.sin((m / L) * 3.14) },
    );
  } else g.beam(A, B, s, s, [0, 0, 1], { skip: 'xX' });
  g.age = a0;
}

function crawl(g, w, top, gnd, depth, light = 0.3) {
  const ins = Math.min(depth, w * 0.4),
    dp = Math.min(depth, w * 0.4);
  g.use(DM.void, [0.07, 0.062, 0.054], 1, light);
  strip(g, w, top, gnd, -dp, { a: ins, b: w - ins, up: 0.2, dn: 0.4, step: 1, ao: (a, b, f) => lerp(1, 0.5, f) });
  g.x3 = light * 0.6;
  for (const [u, s] of [
    [ins, -1],
    [w - ins, 1],
  ]) {
    const t = top(u) + 0.2,
      b = Math.min(gnd(u), t) - 0.4;
    poly(
      g,
      [
        [u, b, -0.12],
        [u, b, -dp],
        [u, t, -dp],
        [u, t, -0.12],
      ],
      [s, 0, 0],
      (q) => [q[2], q[1]],
      [0.8, 0.6, 0.5, 0.6],
    );
  }
  g.x3 = light;
  const m = Math.max(1, Math.ceil(w / 1.0));
  for (let i = 0; i < m; i++) {
    const a = (w * i) / m,
      b = (w * (i + 1)) / m,
      ga = Math.min(gnd(a), top(a)),
      gb = Math.min(gnd(b), top(b));
    poly(
      g,
      [
        [a, ga + 0.03, -0.02],
        [b, gb + 0.03, -0.02],
        [b, gb + 0.05, -dp],
        [a, ga + 0.05, -dp],
      ],
      [0, 1, 0],
      (q) => [q[0], q[2]],
      [1, 1, 0.4, 0.4],
    );
  }
  g.x3 = 0.1;
  g.ao = 0.5;
  const n = Math.max(1, Math.ceil(w / 1.5));
  for (let i = 0; i < n; i++) {
    const a = (w * i) / n,
      b = (w * (i + 1)) / n;
    poly(
      g,
      [
        [a, top(a) + 0.06, -0.02],
        [b, top(b) + 0.06, -0.02],
        [b, top(b) + 0.06, -dp - 0.05],
        [a, top(a) + 0.06, -dp - 0.05],
      ],
      [0, -1, 0],
    );
  }
  g.ao = 1;
}

function tuck(g, v0, w, top, z0 = -0.025, lift = 0) {
  const m = g.m,
    V = g.v;
  for (let k = v0; k < g.nv; k++) {
    const o = k * VF;
    if (V[o + 11] !== DM.stone) continue;
    const dx = V[o] - m[12],
      dy = V[o + 1] - m[13],
      dz = V[o + 2] - m[14];
    const z = dx * m[8] + dy * m[9] + dz * m[10];
    if (z <= z0) continue;
    const u = dx * m[0] + dy * m[1] + dz * m[2],
      y = dx * m[4] + dy * m[5] + dz * m[6];
    const over = y - top(clamp(u, 0, w)) - lift;
    const lim = z0 - over * 0.8 + Math.max(-u, u - w, 0) * 0.5;
    if (z > lim) {
      const d = z - Math.max(lim, z0 - 0.03);
      V[o] -= m[8] * d;
      V[o + 1] -= m[9] * d;
      V[o + 2] -= m[10] * d;
    }
  }
}

function pier(g, R, u, gr, y1, hw, front, col, kind = 'field', o = {}) {
  const H = y1 - gr;
  if (H < 0.03) return;
  const n = clamp(Math.round(H / (o.course || 0.3)), 1, 5);
  const hs = Array.from({ length: n }, (_, i) => (1.35 - (0.6 * i) / n) * R.range(0.8, 1.2)),
    tot = hs.reduce((a, b) => a + b);
  let y = gr;
  for (let i = 0; i < n; i++) {
    const h = (H * hs[i]) / tot,
      ext = i === 0 ? 0.14 : 0.03;
    const w = hw * (n > 1 ? 1.25 - (0.3 * i) / (n - 1) : 1.15) * R.range(0.9, 1.12);
    const k = i && R() < 0.6 ? 'split' : kind,
      grow = k === 'field' ? 1.12 : 1.06,
      gy = k === 'field' ? 1.06 : 1.03;
    useStone(g, col, R, k, o.damp ?? 0.3, 0.25);
    put(
      g,
      R,
      u + R.jit(0.03),
      y + (h - ext) / 2,
      w * grow,
      ((h + ext) / 2 + 0.015) * gy,
      Math.max(0.17, w * 0.85),
      front + R.jit(0.02) - i * 0.015,
      gr,
      y1,
      {
        kind: k,
        back: true,
        yaw: o.pitch ? 0.12 : 0.2,
        tilt: 0.04,
        roll: o.roll,
        pitch: o.pitch,
        shade: o.shade,
        rich: o.rich,
      },
    );
    y += h;
  }
}

export function footing(next, g, w, top, gnd, o = {}) {
  const H = g.house,
    P = H && H.P;
  const st = g.state(),
    R = makeRng((o.seed ?? 5) * 3 + 1),
    lod = g.lod;
  const col = toCol(o.col || [0.2, 0.185, 0.165]);
  reset(g);
  g.age = Math.max(o.age ?? 0.7, 0.6);
  const damp = dampOf(g);
  let gmax = 0,
    gsum = 0;
  for (let i = 0; i <= 10; i++) {
    const u = (w * i) / 10,
      d = top(u) - gnd(u);
    gmax = Math.max(gmax, d);
    gsum += d;
  }
  const gavg = gsum / 11;
  const kind = P ? P.kind : 'shed';
  const style = o.style || (o.kind === 'posts' ? 'posts' : kind === 'cottage' ? 'plinth' : 'bearing');
  const wood = o.wood || WOOD;
  if (style === 'posts') {
    crawl(g, w, top, gnd, 1.2);
    const under = sillBeam(g, w, top, R, wood, 0.13, -0.02, 0.15);
    const np = Math.max(1, Math.round(w / 1.5)),
      U = [];
    for (let i = 0; i <= np; i++) U.push(lerp(0.1, w - 0.1, i / np) + (i && i < np ? R.jit(0.15) : 0));
    for (let i = 0; i < np; i++) {
      const u = U[i],
        t = under(u),
        b = gnd(u),
        s = 0.12 + R() * 0.04;
      if (t - b > 0.1) post(g, R, u, b - 0.3, t + 0.03, -0.1, s, wood);
      const u2 = U[i + 1],
        t2 = under(u2),
        b2 = gnd(u2),
        hh = Math.min(t - b, t2 - b2);
      if (lod < 2 && hh > 0.7 && (i % 2 === 0 || hh > 1.4)) {
        g.use('wood', scale3(wood, 0.9), 0.9);
        g.x1 = R();
        g.age = 0.85;
        g.aux = 0;
        g.x2 = 0;
        const f = i % 2;
        g.beam(
          [f ? u2 : u, (f ? b2 : b) + 0.2, -0.03],
          [f ? u : u2, (f ? t : t2) - 0.05, -0.03],
          0.11,
          0.04,
          [0, 0, 1],
        );
        if (hh > 1.3) {
          g.x1 = R();
          g.beam([u, lerp(b, t, 0.5), -0.17], [u2, lerp(b2, t2, 0.5), -0.17], 0.12, 0.05, [0, 0, 1]);
        }
      }
      if (lod < 2 && t - b > 0.1) {
        g.age = 0.8;
        useStone(g, col, R, 'field', damp);
        put(g, R, u, b, 0.22 + R() * 0.08, 0.15, 0.22, 0.1, b, t, { kind: 'field', back: true, yaw: 0.5 });
      }
    }
    g.restore(st);
    return;
  }
  if (style === 'plinth') {
    plinth(g, w, top, gnd, R, col, damp, { open: false, vent: o.loose !== 0 });
    g.restore(st);
    return;
  }
  if (P && P.id === 'boathouse-red' && lod < 2) {
    crawl(g, w, top, gnd, 0.4, 0.25);
    if (V2 && lod === 0) {
      (V3 ? stones3 : stones)(g, w, top, gnd, o.seed ?? 5, [col[0] * 0.93, col[1] * 0.95, col[2] * 1.0], damp * 0.5, {
        useStone,
        put,
      });
      g.restore(st);
      return;
    }
    bedded(g, w, top, gnd, o.seed ?? 5, [col[0] * 0.95, col[1] * 0.93, col[2] * 0.95], damp * 0.6);
    g.restore(st);
    return;
  }
  const big = clamp(o.size || 1, 0.8, 1.25);
  if (lod >= 2) {
    g.use(DM.rubble, scale3(col, 0.45), 1, 0);
    g.x1 = R();
    g.x2 = damp;
    strip(g, w, top, gnd, -0.06, { up: 0.05, step: 1.2, ao: () => 0.6 });
    g.restore(st);
    return;
  }
  crawl(g, w, top, gnd, 0.4, 0.3);
  let tlo = 1e9,
    thi = -1e9;
  for (let i = 0; i <= 10; i++) {
    const t = top((w * i) / 10);
    tlo = Math.min(tlo, t);
    thi = Math.max(thi, t);
  }
  const level = thi - tlo < 0.1;
  const lowG = gavg < 0.27,
    sillOn = level && !lowG;
  const drop = sillOn ? clamp(gavg * 0.18, 0.03, 0.08) : 0;
  const under = sillOn ? sillBeam(g, w, top, R, wood, drop, -0.01, 0.15) : (u) => top(u) + (lowG ? 0.05 : 0.01);
  const rich = lod === 0 && (!P || (P.dist ?? 0) < 50);
  if (gmax > 0.2) {
    g.use('wood', scale3(wood, 0.6), 0.9);
    g.aux = 0;
    g.x2 = 0;
    g.ao = 0.45;
    const nj = Math.max(2, Math.round(w / 0.7));
    for (let i = 1; i < nj; i++) {
      const u = (w * i) / nj,
        t = top(u);
      if (t - gnd(u) < 0.22) continue;
      g.x1 = (i * 0.37) % 1;
      g.bx(u - 0.03, t - 0.1, -0.42, u + 0.03, t + 0.06, -0.06, { skip: 'Yz' });
    }
    g.ao = 1;
  }
  const v0 = g.nv;
  const slopeAt = (u) => Math.atan2(gnd(u + 0.3) - gnd(u - 0.3), 0.6) * 0.6;
  const U = [0.26];
  while (U[U.length - 1] < w - 0.26) {
    let s = R.range(1.1, 1.8);
    const rem = w - 0.26 - U[U.length - 1];
    if (rem - s < 0.7) s = rem > 2.1 ? rem / 2 : rem;
    U.push(U[U.length - 1] + s);
  }
  const loose = o.loose === false ? 0 : (o.loose ?? 0.5);
  const W8 = U.map((u, i) => (i === 0 || i === U.length - 1 ? 0.25 : lowG ? 0.22 : 0.26) * big * R.range(0.85, 1.15));
  U.forEach((u, i) => {
    const corner = i === 0 || i === U.length - 1,
      gr = Math.min(gnd(u - 0.2), gnd(u + 0.2)),
      y1 = under(u) + 0.01,
      gap = y1 - gr;
    const r1 = R(),
      r2 = R(),
      fill = R(),
      Q = makeRng(Math.floor(R() * 1e9));
    if (gap > 0.02) {
      if (!corner && gap > 0.36 && r1 < 0.35) {
        const pad = Math.min(0.12, gap * 0.3);
        pier(g, Q, u, gr, gr + pad, 0.2, 0.03, col, 'field', { damp, course: 0.3, rich });
        post(g, Q, u, gr + pad - 0.03, y1 + 0.03, -0.09, 0.12 + r2 * 0.04, wood);
        W8[i] = 0.1;
      } else
        pier(
          g,
          Q,
          u,
          gr,
          y1,
          W8[i],
          (corner ? 0.03 : 0.02) + (sillOn ? 0.02 : lowG ? 0.04 : 0.02),
          col,
          r2 < 0.7 ? 'field' : 'split',
          {
            damp,
            course: 0.42 * big,
            rich,
            pitch: sillOn ? 0 : -0.14,
            roll: level ? 0 : Math.atan2(top(u + 0.25) - top(u - 0.25), 0.5) * 0.8,
          },
        );
    }
    if (i === U.length - 1) return;
    const a = u + W8[i] * 0.9,
      b = U[i + 1] - W8[i + 1] * 0.9,
      mid = (a + b) / 2,
      bg = under(mid) - gnd(mid);
    if (b - a < 0.15 || bg < 0.03) return;
    const full = clamp(1.4 - bg * 2.8 + (fill - 0.5) * 1.1 + (loose - 0.3) * 0.3 - (i % 2 && !lowG ? 0.25 : 0), 0, 1);
    if (full < 0.12) {
      if (Q() < 0.5) {
        const c = lerp(a, b, Q.range(0.3, 0.7)),
          g0 = gnd(c),
          hh = Math.min(0.13, bg * 0.3);
        useStone(g, scale3(col, 0.8), Q, 'field', damp);
        put(g, Q, c, g0 + hh * 0.4, 0.2, hh, 0.18, -0.15, g0, under(c), {
          kind: 'field',
          back: true,
          yaw: 0.6,
          tilt: 0.2,
          shade: () => 0.75,
        });
      }
      return;
    }
    let x = a - 0.03;
    while (x < b - 0.08) {
      let len = Math.max(Q.range(0.3, 0.6) * big, Math.min(bg, 0.4) * Q.range(1.1, 1.7));
      if (b - (x + len) < 0.15) len = b - x + 0.03;
      const c = x + len / 2;
      x += len * Q.range(0.8, 1.0);
      const g0 = Math.min(gnd(c - len / 3), gnd(c + len / 3)),
        t0 = under(c),
        gp = t0 - g0;
      const skip = Q(),
        hgt = Q.range(0.55, 1.05),
        k = Q() < 0.55 ? 'field' : 'split',
        out = (sillOn ? 0.01 : lowG ? 0.05 : 0.0) - Q() * (lowG ? 0.06 : 0.08) + (Q() < 0.2 ? 0.03 : 0);
      if (gp < 0.03 || skip > (lowG ? 0.85 : 0.3 + full)) continue;
      const hh = lowG ? gp : Math.min(gp * lerp(0.55, 1.15, full) * hgt + 0.03, gp - 0.01, 0.4);
      const grow = k === 'field' ? 1.12 : 1.08,
        ext = 0.1;
      useStone(g, scale3(col, 0.95), Q, k, damp, 0.28);
      const sh = 0.75 + 0.25 * clamp(0.7 + out * 5);
      put(
        g,
        Q,
        c,
        g0 + (hh - ext) / 2,
        (len / 2) * grow,
        ((hh + ext) / 2) * grow,
        Math.max(0.14, len * 0.45),
        out,
        g0,
        t0,
        {
          kind: k,
          back: full < 0.7,
          deep: 0.45,
          yaw: 0.2,
          tilt: 0.12,
          roll: slopeAt(c),
          pitch: -0.15,
          shade: () => sh,
          rich: rich && len > 0.4,
        },
      );
      if (gp - hh > 0.06 && gp - hh < 0.16 && Q() < full * 0.8) {
        useStone(g, col, Q, 'split', damp * 0.5);
        put(
          g,
          Q,
          c + Q.jit(0.05),
          g0 + hh + (gp - hh) / 2 - 0.01,
          len * 0.3,
          (gp - hh) / 2 + 0.02,
          0.12,
          out - 0.03,
          g0,
          t0,
          { kind: 'split', tilt: 0.2, yaw: 0.3, deep: 0.4 },
        );
      }
    }
  });
  tuck(g, v0, w, top, lowG ? 0.0 : -0.025, lowG ? 0.03 : 0);
  g.restore(st);
}

function plinth(g, w, top, gnd, R, col, damp, o = {}) {
  const lod = g.lod;
  let lo = 1e9,
    hi = -1e9,
    gmax = 0;
  for (let i = 0; i <= 12; i++) {
    const u = (w * i) / 12;
    lo = Math.min(lo, gnd(u));
    hi = Math.max(hi, top(u));
    gmax = Math.max(gmax, top(u) - gnd(u));
  }
  if (gmax < 0.02) return;
  const front = o.front ?? 0.0;
  if (lod >= 2) {
    g.use(DM.rubble, scale3(col, 0.95), 1, 0);
    g.x1 = R();
    g.x2 = damp;
    strip(g, w, top, gnd, front - 0.01, { up: 0.02, step: 1.5 });
    return;
  }
  g.use(DM.rubble, scale3(col, 0.4), 1, 0);
  g.x1 = R();
  g.x2 = damp;
  strip(g, w, top, gnd, front - 0.1, { a: 0.08, b: w - 0.08, up: 0.03, step: 1, ao: () => 0.45 });
  g.use(DM.stone, col, 1, 0);
  const coarse = lod === 1 && gmax > 0.6;
  const lay = (a, b, y0, y1, kind) => {
    const c = (a + b) / 2,
      gr = Math.min(gnd(a), gnd(b)),
      t = top(c);
    const r1 = R(),
      r2 = R(),
      r3 = R();
    if (y1 < gr - 0.03 || b - a < 0.06) return;
    g.use(DM.stone, col, 1, kind === 'field' ? 1 : 0);
    g.x2 = clamp(damp * (0.5 + r1));
    tint(g, col, R, 0.24);
    const hy = (y1 - y0) / 2,
      hz = 0.16 + 0.1 * r2;
    const grow = kind === 'field' ? 1.1 : 1.04;
    put(g, R, c, (y0 + y1) / 2, ((b - a) / 2) * grow, hy * grow, hz, front + (r3 - 0.5) * 0.06, gr, t, {
      kind,
      deep: 0.35,
      coarse,
      tilt: 0.025,
      yaw: 0.05,
      back: a < 0.05 || b > w - 0.05,
    });
  };
  const single = gmax < 0.5;
  let y = hi,
    row = 0;
  const vent = o.vent !== false && w > 3 && gmax > 0.22 ? R.range(0.3, 0.7) * w : -9;
  while (y > lo - 0.1 && row < 10) {
    const ch = single ? gmax + 0.15 : R.range(0.26, 0.42) * (1 + row * 0.12);
    let u = row % 2 ? -R.range(0.0, 0.3) : -0.02;
    let first = true;
    while (u < w) {
      let l = single ? R.range(0.55, 1.25) : ch * R.range(1.3, 2.8);
      if (first && !single) l = row % 2 ? 0.35 : 0.8;
      first = false;
      if (w - (u + l) < 0.3) l = w - u + 0.02;
      const a = Math.max(u, -0.02),
        b = Math.min(u + l, w + 0.02);
      u += l;
      const c = (a + b) / 2,
        t = Math.max(top(a), top(b)),
        gr = Math.min(gnd(a), gnd(b));
      const y1 = row === 0 ? t + 0.01 : y,
        y0 = single ? gr - 0.15 : y - ch;
      const r = R(),
        kind = r < 0.18 ? 'field' : 'split';
      if (row === 0 && vent > a && vent < b && t - gr > 0.2) {
        const vw = 0.22;
        lay(a, c - vw / 2, y0, y1, 'split');
        lay(c + vw / 2, b, y0, y1, 'split');
        lay(c - vw / 2, c + vw / 2, y0, Math.max(gr, y1 - 0.2) + 0.02, 'split');
        continue;
      }
      if (r > 0.8 && b - a > 0.5 && y1 - y0 > 0.3) {
        const ym = lerp(Math.max(y0, gr - 0.05), y1, R.range(0.4, 0.65));
        lay(a, b, ym, y1, 'split');
        lay(a + 0.02, b - 0.03, y0, ym, R() < 0.5 ? 'field' : 'split');
      } else lay(a, b, y0 + (row ? R.jit(0.015) : 0), y1 + (row ? R.jit(0.015) : 0), kind);
      if (lod === 0 && R() < 0.5 && b < w - 0.1) {
        const yc = lerp(Math.max(y0, gr), y1, R.range(0.2, 0.8));
        g.use(DM.stone, col, 1, 0);
        tint(g, col, R);
        put(g, R, b, yc, 0.07, 0.045, 0.1, front - 0.02, gr, t, { kind: 'split', tilt: 0.4 });
      }
    }
    y -= ch;
    row++;
    if (single) break;
  }
}

export function foundation(next, g, x0, z0, x1, z1, top, ground, o = {}) {
  const H = g.house,
    P = H && H.P;
  const st = g.state(),
    R = makeRng((o.seed ?? 11) * 5 + 3),
    lod = g.lod,
    kind = o.kind || 'stone';
  const ins = o.inset ?? 0.03;
  const col = toCol(o.col || (kind === 'concrete' ? PAL.concrete : (P && P.foundCol) || [0.19, 0.172, 0.152]));
  reset(g);
  g.age = o.age ?? 0.6;
  const walls = rectWalls(x0 + ins, z0 + ins, x1 - ins, z1 - ins, 0);
  const shed = P && P.kind !== 'cottage';
  for (const W of walls) {
    const n = Math.max(2, Math.ceil(W.w / 0.5)),
      gs = [];
    let gmax = 0;
    for (let i = 0; i <= n; i++) {
      const p = xf(W.m, [(W.w * i) / n, 0, 0.1]);
      const v = ground(p[0], p[2]);
      gs.push(v);
      gmax = Math.max(gmax, top - v);
    }
    const gnd = (u) => {
      const f = clamp(u / W.w) * n,
        i = Math.min(n - 1, Math.floor(f));
      return lerp(gs[i], gs[i + 1], f - i);
    };
    const tp = () => top;
    const WR = makeRng(Math.floor(R() * 1e9));
    if (H && H.E && g.m === H.m) {
      let hid = true;
      for (const f of [0.1, 0.5, 0.9]) {
        const p = xf(W.m, [W.w * f, 0, 0.5]);
        if (!H.E.joined(p[0], p[2])) hid = false;
      }
      if (hid) continue;
    }
    if (gmax < 0.01) continue;
    g.push(W.m);
    const damp = dampOf(g);
    if (kind === 'concrete') concrete(g, W.w, tp, gnd, WR, col, damp, o, gmax);
    else if (kind === 'piers') {
      if (lod >= 2) {
        g.use(DM.rubble, scale3(col, 0.5), 1, 0);
        strip(g, W.w, tp, gnd, -0.1, { step: 2, ao: () => 0.6 });
      } else {
        crawl(g, W.w, tp, gnd, 0.5);
        const drop = gmax > 0.3 ? top - sillBeam(g, W.w, tp, WR, WOOD, 0.1, 0.0, 0.14)(0) : 0;
        const np = Math.max(1, Math.round(W.w / 1.8));
        for (let i = 0; i < np; i++) {
          const u = 0.2 + ((W.w - 0.4) * i) / np,
            gr = gnd(u);
          if (o.pierMat === 'concrete') {
            g.use(DM.concrete, col, 1, 0);
            g.x1 = WR();
            cbox(g, u - 0.15, gr - 0.3, -0.32, u + 0.15, top - drop, -0.02, gr, top);
          } else pier(g, WR, u, gr, top - drop + 0.01, 0.22, 0.04, col, WR() < 0.6 ? 'field' : 'split', { damp });
        }
      }
    } else if (shed && gmax > 0.12 && gmax < 0.9 && !(P && P.barn)) {
      if (lod >= 2) plinth(g, W.w, tp, gnd, WR, col, damp);
      else {
        crawl(g, W.w, tp, gnd, 0.45);
        const drop = top - sillBeam(g, W.w, tp, WR, WOOD, clamp(gmax * 0.25, 0.03, 0.07), 0.02, 0.12)(0);
        const np = Math.max(1, Math.round(W.w / 1.6));
        for (let i = 0; i < np; i++) {
          const u = 0.2 + ((W.w - 0.4) * i) / np + (i ? WR.jit(0.15) : 0);
          pier(g, WR, u, gnd(u), top - drop + 0.01, 0.22 + WR() * 0.08, 0.06, col, WR() < 0.7 ? 'field' : 'split', {
            damp,
          });
          const c = u + ((W.w - 0.4) / np) * WR.range(0.4, 0.6),
            g0 = gnd(c),
            hh = (top - drop - g0) * WR.range(0.4, 0.8);
          if (WR() < 0.6 && hh > 0.05) {
            useStone(g, scale3(col, 0.9), WR, 'field', damp);
            put(g, WR, c, g0 + (hh - 0.1) / 2, 0.2 + WR() * 0.1, (hh + 0.1) / 2, 0.18, -0.05, g0, top, {
              kind: 'field',
              back: true,
              yaw: 0.5,
              tilt: 0.2,
              shade: () => 0.8,
            });
          }
        }
      }
    } else plinth(g, W.w, tp, gnd, WR, col, damp, { front: 0.015 });
    g.pop();
  }
  g.restore(st);
}

export function cbox(g, x0, y0, z0, x1, y1, z1, gr, tp, skip = 'y') {
  const F = (P, n, ax) => {
    const b = g.nv;
    for (const p of P) {
      g.aux = enc(p[1] - gr);
      g.rough = enc(tp - p[1]);
      g.vert(p[0], p[1], p[2], n[0], n[1], n[2], ax === 0 ? p[2] * -n[0] : p[0] * (n[2] || 1), ax === 1 ? -p[2] : p[1]);
    }
    g.quadI(b, b + 1, b + 2, b + 3);
  };
  if (!skip.includes('Z'))
    F(
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [0, 0, 1],
      2,
    );
  if (!skip.includes('z'))
    F(
      [
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
      ],
      [0, 0, -1],
      2,
    );
  if (!skip.includes('X'))
    F(
      [
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
      [1, 0, 0],
      0,
    );
  if (!skip.includes('x'))
    F(
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      [-1, 0, 0],
      0,
    );
  if (!skip.includes('Y'))
    F(
      [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
      [0, 1, 0],
      1,
    );
  if (!skip.includes('y'))
    F(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      [0, -1, 0],
      1,
    );
}

function concrete(g, w, top, gnd, R, col, damp, o, gmax) {
  const lod = g.lod,
    t = top(0),
    seed = R();
  const vents = [];
  if (o.vents !== false && lod < 2)
    for (let u = 1.0 + R(); u < w - 1; u += 2.5 + R() * 1.5) if (t - gnd(u) > 0.38) vents.push(u);
  const use = () => {
    g.use(DM.concrete, col, 1, 0);
    g.x1 = seed;
    g.x2 = damp * 0.8;
  };
  use();
  const uo = R() * 4;
  if (!vents.length) {
    strip(g, w, top, gnd, 0, { uo, step: lod ? 1.5 : 0.75 });
    return;
  }
  let a = 0;
  const vy0 = t - 0.3,
    vy1 = t - 0.14,
    vw = 0.22;
  for (const u of vents) {
    use();
    strip(g, w, top, gnd, 0, { a, b: u, uo, step: 1 });
    strip(g, w, top, gnd, 0, { a: u, b: u + vw, uo, y0: vy1, step: 1 });
    strip(g, w, top, gnd, 0, { a: u, b: u + vw, uo, y1: vy0, step: 1 });
    const d = -0.12;
    g.ao = 0.5;
    poly(
      g,
      [
        [u, vy0, 0],
        [u, vy0, d],
        [u, vy1, d],
        [u, vy1, 0],
      ],
      [1, 0, 0],
      (p) => [p[2], p[1]],
    );
    poly(
      g,
      [
        [u + vw, vy0, 0],
        [u + vw, vy0, d],
        [u + vw, vy1, d],
        [u + vw, vy1, 0],
      ],
      [-1, 0, 0],
      (p) => [p[2], p[1]],
    );
    poly(
      g,
      [
        [u, vy1, 0],
        [u + vw, vy1, 0],
        [u + vw, vy1, d],
        [u, vy1, d],
      ],
      [0, -1, 0],
      (p) => [p[0], p[2]],
    );
    poly(
      g,
      [
        [u, vy0, 0],
        [u + vw, vy0, 0],
        [u + vw, vy0, d],
        [u, vy0, d],
      ],
      [0, 1, 0],
      (p) => [p[0], p[2]],
    );
    g.ao = 1;
    g.use(DM.void, [0.04, 0.035, 0.03], 1, 0);
    poly(
      g,
      [
        [u, vy0, d],
        [u + vw, vy0, d],
        [u + vw, vy1, d],
        [u, vy1, d],
      ],
      [0, 0, 1],
    );
    if (lod === 0) {
      g.use(DM.metal, [0.05, 0.048, 0.045], 1, 0.2);
      g.x2 = 0.4;
      for (let k = 1; k < 6; k++) {
        const x = u + (vw * k) / 6;
        g.bx(x - 0.006, vy0, -0.03, x + 0.006, vy1, -0.02, { skip: 'zyY', keepUV: true });
      }
    }
    a = u + vw;
  }
  use();
  strip(g, w, top, gnd, 0, { a, b: w, uo, step: 1 });
}
