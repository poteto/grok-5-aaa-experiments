import { makeRng, clamp, lerp, smooth, noise3 } from '../../core/geo.js';

const enc = (m) => clamp((m + 1) / 4);

function slab(g, R, a, b, top, bot, front, o) {
  const len = b - a,
    sd = R() * 40,
    fine = g.lod === 0,
    back = -0.4;
  const lean = R.jit(0.1),
    skew = R.range(0.0, 0.08),
    bulge = R.range(0.02, 0.06);
  const endA = R.range(0.1, 0.25),
    endB = R.range(0.1, 0.25),
    shA = R.range(0.03, 0.1),
    shB = R.range(0.03, 0.1);
  const fx = R.range(0.3, 0.7),
    fk = R.jit(0.12),
    fr = R.range(0.04, 0.08);
  const k = R.range(0.9, 1.1),
    warm = R.jit(0.05),
    c = o.col;
  g.use(64, [c[0] * k * (1 + warm), c[1] * k, c[2] * k * (1 - warm)], 1, 1);
  g.x1 = R();
  g.x2 = o.damp;
  const ns = fine ? Math.max(12, Math.round(len / 0.05)) : 6,
    nt = fine ? 16 : 6;
  const N = (x, y, f) => noise3(x * f + sd, y * f, sd * 0.7) - 0.5;
  g.surf(
    ns,
    nt,
    (s, t, p) => {
      const f = (0.5 - 0.5 * Math.cos(Math.PI * s)) * 0.5 + s * 0.5;
      const u = lerp(a, b, f),
        dA = u - a,
        dB = b - u;
      const eA = 1 - clamp(dA / endA),
        eB = 1 - clamp(dB / endB),
        e = Math.max(eA, eB);
      const yt = top(u) - shA * eA - shB * eB + N(u, 0, 2.5) * 0.03;
      const yb = bot(u),
        H = Math.max(yt - yb, 0.06),
        r = Math.min(fr, H * 0.35);
      const zf =
        front + lean * (f - 0.5) + bulge * Math.sin(Math.PI * f) + fk * Math.max(0, f - fx) + N(u, 1, 1.5) * 0.08;
      let y, z, along;
      const face = 0.6;
      if (t < face) {
        const q = t / face;
        y = lerp(yb, yt - r, q);
        z = zf + skew * (1 - q);
        along = y - yb;
      } else if (t < 0.8) {
        const q = (((t - face) / 0.2) * Math.PI) / 2;
        y = yt - r + r * Math.sin(q);
        z = zf - r * (1 - Math.cos(q));
        along = H - r + q * r;
      } else {
        const q = (t - 0.8) / 0.2;
        y = yt + 0.01 * q;
        z = lerp(zf - r, back, q);
        along = H + q * 0.4;
      }
      const d = N(u, along, 3) * 0.06 + N(u, along, 8) * 0.025;
      const onTop = smooth(0.6, 0.8, t);
      z += d * (1 - onTop);
      y += d * 0.5 * onTop;
      const over = y - (o.over(u) - 0.01);
      if (over > -0.04) z = Math.min(z, lerp(0.12, -0.03, smooth(-0.04, 0.03, over)));
      const turn = e * e * (1.5 - 0.5 * e);
      z = lerp(z, back + 0.05, turn * (1 - smooth(0.8, 1, t)));
      p[0] = u + (eA - eB) * 0.05 * t + N(y, 5, 4) * 0.04 * e;
      p[1] = y;
      p[2] = z;
      const up = y - o.gnd(u);
      g.aux = enc(up);
      g.rough = enc(o.over(u) - y);
      g.ao = (o.ao ?? 1) * lerp(0.75, 1, smooth(-0.02, 0.12, up)) * lerp(1, 0.6, turn);
      g.uo = u - s * len + sd;
      g.vo = along - t + sd;
    },
    { uvS: len, uvT: 1 },
  );
  g.ao = 1;
  g.uo = g.vo = 0;
}

export function bedded(g, w, top, gnd, seed, col, damp) {
  const R = makeRng(seed * 7 + 3);
  const T = (u) => top(clamp(u, 0, w)),
    G = (u) => gnd(clamp(u, 0, w));
  const bed = (a, b) => {
    const ya = T(a),
      yb = T(b);
    let lift = 0;
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      lift = Math.max(lift, T(lerp(a, b, f)) - lerp(ya, yb, f));
    }
    return (u) => lerp(ya, yb, (u - a) / (b - a)) + lift + 0.06;
  };
  let x = -0.06,
    i = 0;
  const pattern = [1.3, 0.75, 1.6, 1.0, 0.6, 1.4, 0.9];
  const off = Math.floor(R() * pattern.length);
  while (x < w - 0.05) {
    let len = pattern[(i + off) % pattern.length] * R.range(0.85, 1.15);
    if (w + 0.06 - (x + len) < 0.75) len = w + 0.06 - x;
    const a = x,
      b = x + len,
      last = b >= w,
      c = (a + b) / 2;
    const B = bed(a, b),
      gap = B(c) - Math.min(G(c), G(a + len * 0.2), G(b - len * 0.2));
    if (gap > 0.04) {
      const bear = i === 0 || last || R() < 0.75;
      const bot = (u) => Math.min(G(u), G(c)) - 0.35;
      const front = bear ? R.range(0.04, 0.08) : R.range(0.0, 0.04);
      const O = { col, damp, gnd: G, over: T };
      if (bear && gap > 0.45) {
        const m = R.range(0.5, 0.65),
          tilt = R.jit(0.06),
          mid = (u) => lerp(G(c), B(c), m) + tilt * (u - c);
        slab(g, R, a - 0.03, b + 0.03, mid, bot, front + 0.05, O);
        const ins = len * R.range(0.05, 0.2),
          ins2 = len * R.range(0.02, 0.15);
        slab(g, R, a + (i === 0 ? 0.03 : ins), b - (last ? 0.03 : ins2), B, (u) => mid(u) - 0.05, front, O);
      } else if (bear) slab(g, R, a, b, B, bot, front, O);
      else {
        const h = R.range(0.6, 0.8),
          tilt = R.jit(0.1);
        slab(g, R, a, b, (u) => G(c) + gap * h + tilt * (u - c), bot, front, { ...O, ao: 0.85 });
      }
    }
    if (last) break;
    x = b + (R() < 0.5 ? R.range(0.1, 0.3) : R.range(-0.03, 0.04));
    i++;
    if (w - x < 0.45) x = Math.max(b - 0.03, w - 0.5);
  }
}

export function stones(g, w, top, gnd, seed, col, damp, kit) {
  const R = makeRng(seed * 7 + 3),
    rich = g.lod === 0;
  const T = (u) => top(clamp(u, 0, w)),
    G = (u) => gnd(clamp(u, 0, w));
  const one = (c, y0, y1, len, front, kind, o = {}) => {
    const gr = o.gr ?? G(c),
      t = T(c),
      grow = kind === 'field' ? 1.12 : 1.06;
    kit.useStone(g, col, R, kind, damp, 0.16);
    kit.put(
      g,
      R,
      c,
      (y0 + y1) / 2,
      (len / 2) * grow,
      ((y1 - y0) / 2) * 1.04,
      Math.max(0.2, Math.min(0.34, len * 0.4)),
      front,
      gr,
      t,
      {
        kind,
        back: true,
        yaw: o.yaw ?? 0.14,
        tilt: o.tilt ?? 0.04,
        roll: o.roll || 0,
        pitch: o.pitch ?? -0.05,
        shade: o.shade,
        rich,
      },
    );
  };
  let x = -0.05,
    i = 0;
  const pattern = [1.25, 0.65, 1.5, 0.85, 0.55, 1.3, 0.95];
  const off = Math.floor(R() * pattern.length);
  while (x < w - 0.05) {
    let len = pattern[(i + off) % pattern.length] * R.range(0.9, 1.1);
    if (w + 0.05 - (x + len) < 0.6) len = w + 0.05 - x;
    const a = x,
      b = x + len,
      last = b >= w,
      c = (a + b) / 2;
    const gr = Math.min(G(c), G(a + len * 0.2), G(b - len * 0.2)),
      t = Math.min(T(c), T(a + len * 0.25), T(b - len * 0.25)) + 0.015,
      gap = t - gr;
    const roll = Math.atan2(T(b - 0.1) - T(a + 0.1), Math.max(len - 0.2, 0.1)) * 0.6;
    if (gap > 0.05) {
      const bear = i === 0 || last || R() < 0.65,
        kind = R() < 0.7 ? 'split' : 'field';
      const front = bear ? R.range(0.02, 0.06) : R.range(-0.03, 0.02);
      if (bear && gap > 0.5) {
        const mid = lerp(gr, t, R.range(0.5, 0.62));
        one(c, gr - 0.25, mid + 0.02, len * 1.05, front + 0.04, 'field', { gr });
        one(c + R.jit(0.06), mid - 0.03, t, len * R.range(0.7, 0.9), front, 'split', { gr, roll });
      } else if (bear) one(c, gr - 0.25, t, len, front, kind, { gr, roll });
      else {
        one(c, gr - 0.2, gr + gap * R.range(0.55, 0.8), len, front, 'field', {
          gr,
          yaw: 0.3,
          tilt: 0.1,
          shade: () => 0.88,
        });
        if (R() < 0.4)
          one(c + R.jit(len * 0.2), gr + gap * 0.6, t, len * 0.5, front - 0.05, 'split', {
            gr,
            tilt: 0.12,
            shade: () => 0.8,
          });
      }
    }
    if (last) break;
    x = b + (R() < 0.5 ? R.range(0.12, 0.3) : R.range(-0.04, 0.03));
    i++;
    if (w - x < 0.45) x = Math.max(b - 0.03, w - 0.5);
  }
}

const SEATS = [
  [1.35, 'block', 0.07, 0.08, 0.03, 0.1],
  [0.5, 'upright', 0.01, 0.25, -0.08, 0.02],
  [0.7, 'low', 0.06, 0.25, 0.1, 0.14],
  [1.1, 'stack', 0.05, 0.12, -0.04, 0.06],
  [0.6, 'upright', 0.07, 0.15, 0.07, 0.08],
  [1.0, 'block', 0.04, 0.1, 0.03, 0.14],
  [0.6, 'low', 0.0, 0.25, -0.1, 0.04],
  [0.8, 'stack', 0.06, 0.15, 0.05, 0.1],
];
export function stones3(g, w, top, gnd, seed, col, damp, kit) {
  const R = makeRng(seed * 7 + 11),
    rich = g.lod === 0;
  const T = (u) => top(clamp(u, 0, w)),
    G = (u) => gnd(clamp(u, 0, w));
  const one = (c, y0, y1, len, front, kind, o = {}) => {
    const gr = o.gr ?? G(c),
      t = T(c),
      grow = kind === 'field' ? 1.12 : 1.06,
      sh = o.sh ?? 1;
    kit.useStone(g, col, R, kind, damp, 0.18);
    kit.put(
      g,
      R,
      c,
      (y0 + y1) / 2,
      (len / 2) * grow,
      ((y1 - y0) / 2) * 1.04,
      Math.max(0.2, Math.min(0.34, len * 0.4)),
      front,
      gr,
      t,
      {
        kind,
        back: true,
        yaw: o.yaw ?? 0.1,
        tilt: 0.02,
        roll: o.roll || 0,
        pitch: o.pitch ?? -0.05,
        shade: sh < 1 ? () => sh : undefined,
        rich,
      },
    );
  };
  let i = g.m[8] > 0.9 ? 0 : 1 + Math.floor(R() * 6);
  let x = -0.05,
    first = true;
  while (x < w - 0.05) {
    let [len, kind, front, yaw, lean, after] = SEATS[i % SEATS.length];
    if (first) {
      kind = 'block';
      len = Math.max(len, 1.0);
      yaw = 0.08;
      lean *= 0.5;
    }
    len *= R.range(0.95, 1.05);
    let last = false;
    if (w + 0.05 - (x + len) < 0.6) {
      len = w + 0.05 - x;
      last = true;
      kind = 'block';
      yaw = 0.08;
      lean *= 0.5;
      front = 0.05;
    }
    const a = x,
      b = x + len,
      c = (a + b) / 2;
    const gr = Math.min(G(c), G(a + len * 0.2), G(b - len * 0.2)),
      t = Math.min(T(c), T(a + len * 0.25), T(b - len * 0.25)) + 0.015,
      gap = t - gr;
    const roll = Math.atan2(T(b - 0.1) - T(a + 0.1), Math.max(len - 0.2, 0.1)) * 0.6;
    if (gap > 0.05) {
      if (first && gap > 0.5) kind = 'stack';
      const end = first;
      if (kind === 'block') one(c, gr - 0.25, t, len, front, 'split', { gr, yaw, roll: roll + lean });
      else if (kind === 'upright')
        one(c, gr - 0.2, t, len, front, 'split', { gr, yaw, roll: roll + lean, pitch: -0.1 });
      else if (kind === 'stack') {
        const mid = lerp(gr, t, R.range(0.55, 0.65));
        one(c, gr - 0.22, mid + 0.02, len * (end ? 0.98 : 1.04), front + 0.04, end ? 'split' : 'field', {
          gr,
          yaw,
          roll: roll + lean,
        });
        one(
          c + len * (first ? -0.06 : R() < 0.5 ? -0.08 : 0.08),
          mid - 0.03,
          t,
          len * (end ? 0.85 : R.range(0.7, 0.8)),
          front - 0.01,
          'split',
          { gr, yaw, roll: roll - lean },
        );
      } else {
        const h = gap * R.range(0.62, 0.75);
        one(c, gr - 0.2, gr + h, len, front, 'field', {
          gr,
          yaw,
          roll: roll + lean,
          pitch: -0.1,
          sh: front < 0.02 ? 0.88 : 1,
        });
        one(c + R.jit(len * 0.15), gr + h - 0.03, t, len * 0.6, front - 0.07, 'split', {
          gr,
          yaw,
          roll: roll - lean * 0.5,
          sh: 0.8,
        });
      }
    }
    if (last) break;
    x = b + after;
    i++;
    first = false;
  }
}
