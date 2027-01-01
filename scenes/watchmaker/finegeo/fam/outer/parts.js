import { box as coreBox, grid as coreGrid } from '../../core/forms.js';
import {
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  hash,
  noise,
  range,
  ID,
  isMetal,
  isRadial,
  has,
  up,
  all,
  nth,
  T,
  RY,
  RX,
  RZ,
  SC,
  mm,
  inv,
  xp,
  sub,
  cross,
  norm,
  d3,
  DARK,
  circle,
  G,
} from './lib.js';
import { read, refine, spin, rmaxOf, slotted } from './turn.js';
import {
  orient,
  norms,
  inside,
  edgeDist,
  soften,
  fill,
  cap,
  bore,
  mould,
  rows,
  ringOf,
  rrRing,
  plate,
  along,
  stations,
  sweep,
  rsec,
  ribbon,
} from './cut.js';
import { gear, crossing, pinion, head, screw, lathe, reeds, helix } from './machined.js';
import { pipe, cord, tufts, stitches, strap, pageRows } from './soft.js';
import { casework, tag, pillow } from './cases.js';
import { onFace, frameOn, curl, leaf, quadLeaf, PAPER } from './joinery.js';

export const H = {};

H['t.teeth'] = (O, c, r, n, th, ri, y0 = 0, o = {}) => {
  const who = up(c);
  let dep = Math.min(r * 0.12, ((TAU * r) / n) * 0.42),
    kind = o.ratchet ? 'wolf' : 'gear';
  const leaf = th > r * 0.8 && n <= 12;
  if (leaf) {
    kind = 'leaf';
    dep = Math.max(dep, r * 0.38);
  } else dep = Math.min(r * 0.14, dep * 1.3);
  const wheel = who === 't.wheel' && !leaf;
  if (wheel) {
    const k = all(c.up, 'lathe')[0];
    if (k && O.trisOf(k).length) {
      ri = r * 0.69;
      O.skip.add(k);
    }
  }
  const big = r * O.scale;
  gear(O, r, n, dep, ri, y0, y0 + th, {
    kind,
    inner: wheel || who === 't.calPart',
    ibv: wheel ? clamp(th * 0.3, 0.12, 0.5) : 0,
    recess: (o.ratchet && kind === 'wolf' && r > 4) || (!wheel && !leaf && ri < r * 0.4) ? th * 0.25 : 0,
    bv: big < 4 ? 0 : undefined,
    lvl: leaf ? (O.lo || big < 2 ? 2 : 1) : undefined,
  });
};

H['s.cog'] = (O, c, r, col, o = {}) => {
  const L = all(c, 'lathe');
  if (!L.length || (c.kids || []).some((k) => k.fn === 't.wheel')) return false;
  const th = o.th ?? clamp(r * 0.09, 0.5, 2),
    sp = o.spokes ?? (r > 12 ? 5 : 4);
  const n = clamp(Math.round(r * 3), 18, 60),
    dep = Math.min(r * 0.1, ((TAU * r) / n) * 0.55),
    ri = r * 0.72;
  O.use(L[0]);
  const small = r * O.scale * O.q < 8;
  gear(O, r, n, dep, ri, 0, th, {
    inner: true,
    ibv: clamp(th * 0.3, 0.12, 0.5),
    recess: r > 16 && !O.lo ? th * 0.22 : 0,
    lvl: small ? 2 : undefined,
  });
  const hub = r * 0.2;
  for (let i = 0; i < sp; i++)
    O.at(RY((-i * 360) / sp), () =>
      crossing(O, hub * 0.8, ri + r * 0.04, r * 0.1, r * 0.065, 0, th, 2.1, { k: small ? 4 : 7 }),
    );
  const b = clamp(th * 0.3, 0.12, 0.5),
    y = th * 1.4,
    pin = o.pinion !== false;
  lathe(
    O,
    [
      [hub, 0, 0, 0.7],
      [hub, y - b, 1],
      [hub - b, y, 0.8],
      ...(pin
        ? [[r * 0.1, y]]
        : [
            [r * 0.09, y, 0.6],
            [r * 0.07, y - b, 0, 0.5, 0.5],
            [r * 0.07, 0.1, 0, 0.3, 0.3],
            [0, 0.1, 0, 0.3, 0.3],
          ]),
    ],
    O.lo ? 10 : 20,
    { uv: 'flat' },
  );
  if (pin && L[1]) {
    O.use(L[1]);
    pinion(O, r * 0.13, th, th + r * 0.28, th + r * 0.5, r > 14 ? 12 : 8);
  }
  O.dev(Math.max(th, dep * 0.6));
  O.loss(Math.max(0.15, th * 0.2));
};

H['t.screw'] = (O, c, s = 1, col, upright = false) => {
  const L = all(c, 'lathe');
  if (L.length < 2 || s * O.scale < 0.9) return false;
  O.use(L[0]);
  screw(O, 0.5 * s, 0, 2.2 * s, s, 0.6 * s, { shank: !upright });
};
H['s.tack'] = (O, c, s = 1.3) => {
  const L = all(c, 'lathe');
  if (L.length !== 1 || s < 1.5) return false;
  O.use(L[0]);
  screw(O, 0.45 * s, -1.3 * s, s, s, 0.6 * s);
};
H['t.jewel'] = (O, c, x, y, z, r = 1.1) => {
  const L = all(c, 'lathe');
  if (O.lo || L.length < 2 || r * O.scale < 1.5) return false;
  const ro = r * 1.6;
  O.use(L[0]);
  lathe(
    O,
    [
      [ro, -0.1, 0, 0.6],
      [ro, 0.15, 1],
      [ro - (ro - r) * 0.25, 0.27, 0.8],
      [r + (ro - r) * 0.4, 0.27, 0.5],
      [r + (ro - r) * 0.2, 0.12, 0, 0.6, 0.7],
      [r, 0.16, 0.8],
    ],
    16,
    { uv: 'flat' },
  );
  O.use(L[1]);
  lathe(
    O,
    [
      [r, 0.05],
      [r * 0.88, 0.2],
      [r * 0.7, 0.23],
      [r * 0.45, 0.14],
      [r * 0.2, 0.05, 0, 0.6, 0.6],
      [0, 0.03, 0, 0.4, 0.4],
    ],
    16,
    { crease: 50 },
  );
  O.dev(0.15);
};
H['t.balance'] = (O, c, r = 8) => {
  const L = all(c, 'lathe'),
    S = all(c, 'prism'),
    tb = all(c, 'K.tube')[0];
  if (L.length < 2 || !S.length) return false;
  O.use(L[0]);
  lathe(
    O,
    [
      [r * 0.86, 0.6, 0, 0.6],
      [r, 0.6, 0, 0.6],
      [r, 1.7, 1],
      [r - 0.3, 2, 0.8],
      [r * 0.86 + 0.3, 2, 0.8],
      [r * 0.86, 1.7, 0.8],
      [r * 0.86, 0.6, 0, 0.6],
    ],
    O.lo ? 24 : 48,
    { uv: 'flat' },
  );
  for (const k of S) {
    O.use(k);
    crossing(O, 0.3, r * 0.9, 0.6, 0.42, k.a[1], k.a[2], 2);
  }
  if (tb) {
    O.use(tb);
    const m = O.lo ? 80 : 140;
    ribbon(
      O,
      range(m + 1, (i) => {
        const t = i / m,
          a = t * 8 * TAU,
          q = r * (0.15 + 0.5 * t);
        return [q * Math.cos(a), q * Math.sin(a)];
      }),
      0.22,
      2.2,
      2.6,
      { step: 0.1, max: m },
    );
  }
  for (const k of L.slice(1)) O.sub(k);
  O.dev(0.6);
  O.loss(0.2);
};
function coil(O, turns, f, w, h) {
  const m = Math.round(turns * (O.lo ? 24 : 32)),
    b = Math.min(w * 0.35, 0.25);
  let prev = null;
  for (let i = 0; i <= m; i++) {
    const u = i / m,
      a = u * turns * TAU,
      rr = f(u),
      x = Math.cos(a),
      z = Math.sin(a);
    const sec = O.lo
      ? [
          [rr, 0, 1, 0, 0.6],
          [rr, h, 0.6, 0.8, 1],
          [rr - w, h, -0.6, 0.8, 1],
          [rr - w, 0, -1, 0, 0.6],
        ]
      : [
          [rr, 0, 1, 0, 0.55],
          [rr, h - b, 1, 0.2, 0.95],
          [rr - b, h, 0.4, 1, 1],
          [rr - w + b, h, -0.4, 1, 1],
          [rr - w, h - b, -1, 0.2, 0.95],
          [rr - w, 0, -1, 0, 0.55],
        ];
    const cur = sec.map(([q, y, nh, ny, ao]) =>
      O.v(x * q, y, z * q, x * nh, ny, z * nh, (i / m) * turns * 12, y / h, ao > 0.9 ? 1 : 0, ao),
    );
    O.strip(prev, cur);
    prev = cur;
  }
  O.dev(0.5);
  O.loss(0.2);
}
H['h.coil'] = (O, c, r, h, turns = 4) => {
  O.s = c.st1;
  coil(O, turns, (u) => r * (0.35 + 0.65 * Math.sqrt(u)), r * 0.07, h);
};
H['t.mainspring'] = (O, c, r = 9, turns = 7) => {
  O.s = c.st1;
  coil(O, turns, (t) => r * (0.3 + 0.7 * t * t * 0.6 + 0.28 * t), Math.max(0.25, r * 0.02), 1.6);
};

const bbox = (P) => {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const [x, z] of P) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
};
const rectOf = (B, ins = 0) => {
  const [x0, z0, x1, z1] = B;
  return [
    [x1 - ins, z0 + ins],
    [x1 - ins, z1 - ins],
    [x0 + ins, z1 - ins],
    [x0 + ins, z0 + ins],
  ];
};
const grain =
  (swap, Hh = 0) =>
  (x, y, z) => [x + y * 0.5, z + y * 0.7];
const nicks =
  (seed, k = 1) =>
  (x, z) => {
    const v = noise(x * 0.09 + seed, z * 0.09 + seed * 0.3);
    return v > 0.8 ? (v - 0.8) * 6 * k : 0;
  };

function moulded(th, d, o = {}) {
  const t = (y) => y / th,
    lo = o.lo;
  const a = Math.min(th * 0.3, o.foot || 5),
    b = th - Math.min(th * 0.3, o.top || 4);
  const R = [
    [0, 0, 0.8],
    [t(a), 0, 1, 0.6],
    [t(a + d), d, 0.7, 0, 0.85],
    [t(b - d), d, 0.9, 0, 0.95],
    [t(b), d * 0.2, 1, 0.6],
    [1, d * 0.2, 1, 0.4],
  ];
  if (!lo && b - a > 8) {
    const m = (a + b) / 2;
    R.splice(3, 0, [t(m - 0.8), d, 1, 0.4, 0.95], [t(m), d * 1.8, 0.6, 0, 0.75], [t(m + 0.8), d, 1, 0.4, 0.95]);
  }
  return R;
}
const quirk = (th, y, d, w = d * 2.4) => [
  [0, 0],
  [(y - w / 2) / th, 0, 1, 0.5],
  [y / th, d, 0.55, 0, 0.75],
  [(y + w / 2) / th, 0, 1, 0.5],
  [1, 0, 1, 0.2],
];

function border(O, B, y, ins, w, o = {}) {
  const [x0, z0, x1, z1] = B,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    hw = (x1 - x0) / 2 - ins,
    hd = (z1 - z0) / 2 - ins;
  if (hw < 4 || hd < 4) return;
  const ring = rrRing(cx, cz, hw, hd, Math.max(0.5, o.r || 2), 2);
  const h = (o.h ?? w * 0.35) * 0.6;
  mould(
    O,
    ring,
    [
      [-w, y + 0.01, 0.8, 0.6, 0.9, 0.3, 0.95],
      [0, y + h, 0, 1, 1, 0.6, 1.05],
      [w, y + 0.01, -0.8, 0.6, 0.9, 0, 0.93],
    ],
    { out: 1 },
  );
}
function seam(O, B, y, ins, o = {}) {
  const [x0, z0, x1, z1] = B,
    ring = rrRing(
      (x0 + x1) / 2,
      (z0 + z1) / 2,
      (x1 - x0) / 2 - ins,
      (z1 - z0) / 2 - ins,
      Math.max(1, (o.r || 6) - ins * 0.5),
      3,
    )(0);
  const pts = [...ring, ring[0]].map(([x, z]) => ({ p: [x, y, z], n: [0, 1, 0] }));
  stitches(O, pts, { pitch: o.pitch || 5, w: o.w || 0.5, most: o.most || 140, c: o.c });
}

function spine(O, x, z0, z1, y0, y1, bulge, o = {}) {
  const t = y1 - y0,
    L = z1 - z0,
    nb = o.bands ?? (t > 14 ? 5 : 4),
    bh = clamp(t * 0.07, 0.6, 1.5),
    bw = clamp(t * 0.26, 3, 6.5);
  const k = O.lo ? 4 : 8,
    S = [];
  const add = (z, e) => S.push([z, e]);
  add(z0, -0.3);
  add(z0 + 1.2, 0);
  for (let i = 0; i < nb; i++) {
    const z = z0 + (L * (i + 0.75)) / (nb + 0.5);
    if (O.lo) {
      add(z - bw / 2, 0);
      add(z, 1);
      add(z + bw / 2, 0);
    } else {
      add(z - bw / 2 - 0.4, -0.15);
      add(z - bw / 2 + 0.3, 0.6);
      add(z - bw * 0.2, 1);
      add(z + bw * 0.2, 1);
      add(z + bw / 2 - 0.3, 0.6);
      add(z + bw / 2 + 0.4, -0.15);
    }
  }
  add(z1 - 1.2, 0);
  add(z1, -0.3);
  let prev = null,
    pe = 0;
  S.forEach(([z, e], i) => {
    const nx = S[Math.min(S.length - 1, i + 1)][1],
      pv = S[Math.max(0, i - 1)][1],
      dz = S[Math.min(S.length - 1, i + 1)][0] - S[Math.max(0, i - 1)][0] || 1,
      sl = (-(nx - pv) * bh) / dz;
    const cur = range(k + 1, (j) => {
      const a = -Math.PI / 2 + (Math.PI * j) / k,
        ca = Math.cos(a),
        sa = Math.sin(a),
        g = e * bh * (0.4 + 0.6 * ca);
      return O.v(
        x - (bulge + g) * ca,
        (y0 + y1) / 2 + (t / 2 + g * 0.3) * sa,
        z,
        -ca * (t / 2),
        sa * Math.max(bulge, 1),
        sl * (t / 2),
        z,
        a * t * 0.5,
        e > 0.5 ? 0.9 : 0.2,
        e < 0 ? 0.75 : 1,
        e > 0.5 ? 1.05 : e < 0 ? 0.93 : 1,
      );
    });
    O.strip(prev, cur);
    prev = cur;
    pe = e;
  });
  O.dev(Math.max(bh, bulge * 0.6));
  O.loss(bh * 0.4);
}

const BOOKS = /^(x\.book|s\.catalogue|f\.books)$/;

H.prism = (O, c, poly, y0, y1, ch = 0.3, o = {}) => {
  const id = c.st.id,
    th = y1 - y0,
    who = up(c);
  if (poly.length < 3 || th <= 0 || id === ID.print) return false;
  const B = bbox(poly),
    W = B[2] - B[0],
    D = B[3] - B[1],
    size = Math.max(W, D),
    thin = Math.min(W, D),
    S = size * O.scale;
  if (S < 2 || (O.lo && S < 8)) return false;
  const metal = isMetal(id),
    wood = id === ID.wood,
    rect =
      poly.length <= 24 &&
      poly.every(
        ([x, z]) =>
          Math.min(Math.abs(x - B[0]), Math.abs(x - B[2])) < thin * 0.3 + 0.01 ||
          Math.min(Math.abs(z - B[1]), Math.abs(z - B[3])) < thin * 0.3 + 0.01,
      );
  const seed = c.st.seed;
  if (casework(O, c, poly, y0, y1, ch, o, B, rect)) return;
  if (who === 't.wheel') {
    const r = c.up.a[0];
    crossing(O, r * 0.18, r * 0.74, r * 0.08, r * 0.058, y0, y1, 2.1, { k: r < 8 ? 4 : 7 });
    O.dev(r * 0.04);
    return;
  }
  if (who === 't.hand' || (who === 'h.taggedWatch' && metal)) {
    if (O.lo) return false;
    const L = B[2] > -B[0] ? [B[0], B[2]] : [B[2], B[0]],
      w = D / 2;
    const st = range(7, (i) => {
      const t = i / 6,
        x = mix(L[0], L[1], t);
      let hw = 0;
      for (const [px, pz] of poly) if (Math.abs(px - x) < W * 0.2) hw = Math.max(hw, Math.abs(pz));
      return { p: [x, (y0 + y1) / 2, 0], s: t * W, a: Math.max(0.08, i === 6 ? 0.08 : hw || w * 0.6) };
    });
    sweep(
      O,
      st,
      ({ a }) => [
        [a, -th / 2, 1, 0.3, 0.7],
        [a, 0, 1, 0.8],
        [0, th * 0.7, 1, 1, 1, 1.1],
        [-a, 0, 1, 0.8],
        [-a, -th / 2, 1, 0.3, 0.7],
      ],
      { open: true, caps: false },
    );
    O.dev(th * 0.4);
    return;
  }
  if (BOOKS.test(who) && rect) {
    if (id === ID.paper && th > 2.5 && thin > 20) {
      plate(O, rectOf(B), y0, y1, {
        ch: 0,
        wall: pageRows(th, seed, O.lo, { amp: clamp(th * 0.08, 0.5, 1.5), bow: who === 'x.book' ? th * 0.08 : 0 }),
        aoB: o.aoB,
      });
      O.dev(0.6);
      O.loss(0.25);
      return;
    }
    if (W < 4 && D > 30 && th > 3) {
      plate(O, rectOf(B), y0, y1, { ch: 0.3, k: 1 });
      spine(O, B[0] + 0.3, B[1], B[3], y0, y1, clamp(th * 0.22, 1, 3));
      return;
    }
    if (id !== ID.paper || who === 's.catalogue') {
      const top = y0 > 1;
      if (top && id === ID.paper && who === 's.catalogue') {
        const pile = up(c.up) === 's.pile',
          last = !pile || c.up.kids[c.up.kids.length - 1] === c.up,
          amp = last ? 2.5 : 1;
        const [x0, z0, x1, z1] = B;
        leaf(
          O,
          O.lo ? 8 : 14,
          O.lo ? 10 : 16,
          (u, v) => {
            const a = Math.max(0, (u + v - 1.68) / 0.32),
              b = Math.max(0, (u - v - 0.72) / 0.28);
            return [mix(x0, x1, u), y1 + amp * (a * a + 0.6 * b * b), mix(z0, z1, v)];
          },
          { th, back: !O.lo, su: W, sv: D },
        );
        O.dev(amp * 0.6);
        O.loss(0.5);
        return;
      }
      plate(O, soften(rectOf(B), { rad: 2, k: O.lo ? 1 : 3 }), y0, y1, {
        ch: Math.min(th * 0.4, 0.8),
        k: 2,
        bottom: o.bottom || top,
        both: o.both,
      });
      if (top && (id === ID.leather || id === ID.weave)) {
        const ins = clamp(thin * 0.05, 4, 9);
        border(O, B, y1, ins, 1.1);
      }
      O.dev(0.5);
      O.loss(0.2);
      return;
    }
  }
  if ((id === ID.leather || id === ID.felt) && rect && size > 30) {
    const P = soften(poly, { rad: 1.5, step: 3, k: 3 });
    plate(O, P, y0, y1, { ch: Math.min(th * 0.45, 1.2), k: 2, ao: o.ao, aoB: o.aoB, bottom: o.bottom });
    if (who === 'f.strop') {
      if (th > 1) border(O, B, y1, 2.5, 0.6, { h: 0.15 });
    } else if (id === ID.leather) {
      seam(O, B, y1, who === 'x.ledger' ? 2.5 : 5, {
        pitch: 6,
        w: 0.5,
        r: 10,
        most: 150,
        c: c.st.c.map((v) => v * 1.5 + 0.06),
      });
      if (who === 's.workMat' && !O.lo) border(O, B, y1, 9, 0.8, { r: 5, h: 0.2 });
    } else if (who === 's.workMat') {
      border(O, B, y1, 4, 1.6, { r: 6, h: 0.5 });
      seam(O, B, y1 + 0.3, 4, { pitch: 7, w: 0.5, r: 8, most: 110, c: c.st.c.map((v) => v * 1.6 + 0.03) });
    }
    O.dev(0.5);
    O.loss(0.2);
    return;
  }
  if (id === ID.weave && who === 'f.linen') {
    const [x0, z0, x1, z1] = B,
      ring = rrRing((x0 + x1) / 2, (z0 + z1) / 2, W / 2, D / 2, 4, O.lo ? 2 : 4, O.lo ? 2 : 6, O.lo ? 2 : 5);
    const k = O.lo ? 3 : 5,
      prof = range(k + 1, (i) => {
        const a = -Math.PI / 2 + (Math.PI * i) / k;
        return [
          th * 0.5 * (1 - Math.cos(a)),
          y0 + th / 2 + (th / 2) * Math.sin(a),
          Math.cos(a),
          Math.sin(a),
          0.6 + 0.4 * (i / k),
          0.1,
        ];
      });
    const R = mould(O, ring, prof, { out: 1, mod: (x, z) => [0.5 * Math.sin(x * 0.11 + z * 0.07 + seed), 0] });
    const m = O.v((x0 + x1) / 2, y1, (z0 + z1) / 2, 0, 1, 0, 0, 0, 0, o.ao ?? 1);
    R.forEach((v, i) => O.t(m, v, R[(i + 1) % R.length]));
    O.dev(th * 0.4);
    return;
  }
  if (id === ID.paper && rect && th >= 1.4 && thin > 15 && /f\.packet/.test(who)) {
    plate(O, poly, y0, y1, {
      ch: Math.min(ch, 0.2),
      k: 1,
      wall: pageRows(th, seed, true, { amp: 0.4 }),
      aoB: o.aoB,
      ao: o.ao,
      swap: o.swap,
    });
    O.dev(0.4);
    return;
  }
  if (id === ID.paper && th < 1.5) return false;
  if (who === 's.tufts') {
    plate(O, rectOf(B, 2.5), y0, y1 * 0.8, { ch: 0, ao: 0.6, aoB: 0.5 });
    O.dev(1);
    return;
  }
  const edge = o.ch ? O.last(c) : null;
  const soft =
    wood ||
    id === ID.cast ||
    id === ID.rubber ||
    id === ID.stone ||
    id === ID.cork ||
    id === ID.weave ||
    id === ID.leather;
  let bev = Math.min(
    Math.max(ch, metal ? clamp(th * 0.15, 0.15, 0.6) : soft ? clamp(th * 0.12, 0.3, 1.5) : 0.15) * (metal ? 1.2 : 1.15),
    th * 0.4,
    thin * 0.25,
  );
  const big = wood && size > 40 && !O.lo;
  const P = O.lo
    ? poly.length > 8
      ? poly
      : soften(poly, { rad: wood ? 1 : 0.4, k: 1, step: 1e9 })
    : soften(poly, {
        crease: o.crease ?? 40,
        rad: soft ? clamp(thin * 0.08, 0.5, 2.5) : 0.4,
        step: clamp(size / 24, 1, 6) / O.q,
        long: big ? 8 : 0,
        k: 2,
      });
  const holes = O.holes.length ? O.holesOn(y1, (x, z, r) => inside(P, x, z) && edgeDist(P, x, z) > r + bev + 0.1) : [];
  let wall = null,
    dev = bev * 0.45;
  if (rect && wood && th >= 8 && thin > 20) {
    if (/x\.(latheMachine|watchStand|shelfBottles)/.test(who) && y0 === 0) {
      wall = moulded(th - bev, clamp(th * 0.12, 1, 2), { lo: O.lo });
      dev = 1.8;
    } else if (who === 'h.punchBlock' && th > 8) {
      wall = quirk(th - bev, 5.5, 0.6);
      dev = 0.6;
    } else if (who === 'h.slab' && th >= 10) {
      wall = quirk(th - bev, th * 0.5, 0.5);
      dev = 0.5;
      if (has(c, /winder/)) wall = quirk(th - bev, 1.3, 0.4, 0.8);
    } else if (who === 'x.watchStand') {
      wall = quirk(th - bev * 2, (th - bev * 2) * 0.5, 0.8);
      dev = 0.8;
    } else if (who === 'x.stakingSet' && o.bottom) {
      wall = [
        [0, 0],
        [0.35, 0, 1, 0.3],
        [0.45, 1.2, 0.8, 0, 0.9],
        [0.55, 1.2, 0.8, 0, 0.9],
        [0.65, 0, 1, 0.4],
        [1, 0, 1, 0.2],
      ];
      dev = 1.2;
    }
  }
  if (rect && id === ID.cast && th >= 10 && thin > 20) {
    wall = quirk(th - bev * (o.both ? 2 : 1), (th - bev * 2) * 0.35, 0.8);
    dev = 0.8;
  }
  if (rect && metal && th >= 6 && thin > 10 && /x\.|h\./.test(who)) {
    wall = quirk(th - bev * (o.both ? 2 : 1), (th - bev) * 0.4, 0.5);
    dev = 0.5;
  }
  const hn = O.lo ? 10 : 16;
  const go = () =>
    plate(O, P, y0, y1, {
      ch: bev,
      k: size > 12 ? (soft ? 3 : 2) : 1,
      flat: metal,
      both: o.both,
      bottom: o.bottom,
      swap: o.swap,
      ao: o.ao,
      aoB: o.aoB,
      edge,
      wall,
      chip: big ? nicks(seed, 1) : null,
      holes: holes.map((h) => ({
        ...h,
        n: hn,
        dep: Math.min(th * 0.85, wood ? 6 : 3),
        step: h.r > 1.2 && metal,
        sink: Math.min(h.r * 0.25, wood ? 0.7 : 0.4),
      })),
    });
  const F = go();
  for (const h of F.holes) h.ref.done = true;
  if (F.holes.length) dev = Math.max(dev, 1.5);
  O.dev(dev);
  O.loss(dev * 0.35);
};

H.bar = (O, c, st, o = {}) => {
  if (st.length < 2) return false;
  const id = c.st.id,
    who = up(c),
    s0 = st[0],
    thick = Math.min(s0.w, s0.h),
    ch = o.ch ?? 0.25;
  let L = 0;
  for (let i = 1; i < st.length; i++) L += d3(st[i].p, st[i - 1].p);
  if (L * O.scale < 6) return false;
  if (id === ID.leather) {
    strap(O, st, { up: o.up, stitch: !has(c, /offcuts/) && L > 20 });
    return;
  }
  if (who === 't.tweezers') return tweezer(O, c, st, L);
  const metal = isMetal(id),
    curved = st.length > 2;
  const S = curved ? stations(st, O.lo ? Math.max(6, L / 12) : clamp(L / 30, 2, 6)) : stations(st, (l) => [0, l]);
  if (who === 'x.stakingTool') {
    const F = stations(st, O.lo ? 8 : 4);
    for (const s of F) s.up = [1, 0, 0];
    sweep(
      O,
      F,
      (s) => {
        const w = s.w / 2,
          h = s.h / 2,
          f = 2.8,
          d = 1.8,
          c2 = 1.6;
        return [
          [w, -h + c2, 0, 0.6],
          [w, -h + f, 1, 0.6],
          [w - d, -h + f + 0.8, 1, 0, 0.85, 1.05],
          [w - d, h - f - 0.8, 1, 0, 0.85, 1.05],
          [w, h - f, 1, 0.6],
          [w, h - c2, 0, 0.6],
          [w - c2, h, 0, 0.8],
          [-w + c2, h, 0, 0.8],
          [-w, h - c2, 0, 0.6],
          [-w, h - f, 1, 0.6],
          [-w + d, h - f - 0.8, 1, 0, 0.85, 1.05],
          [-w + d, -h + f + 0.8, 1, 0, 0.85, 1.05],
          [-w, -h + f, 1, 0.6],
          [-w, -h + c2, 0, 0.6],
          [-w + c2, -h, 0, 0.8],
          [w - c2, -h, 0, 0.8],
        ].map((v) => [v[1], -v[0], ...v.slice(2)]);
      },
      { up: o.up },
    );
    O.dev(2.4);
    O.loss(0.4);
    return;
  }
  if (who === 'x.latheMachine' || (metal && who === 'x.depthingTool')) {
    const F = stations(st, (l) => [0, l * 0.08, l * 0.14, l * 0.86, l * 0.92, l]);
    sweep(
      O,
      F,
      (s, i) => {
        const w = s.w / 2,
          h = s.h / 2,
          c2 = Math.min(ch * 1.2, w * 0.5, h * 0.5),
          d = i === 2 || i === 3 ? (metal ? 0.6 : Math.min(1.8, thick * 0.12)) : 0,
          g = metal ? 0.35 : 0.5,
          ao = d ? (metal ? 0.85 : 0.7) : 1,
          k = d ? (metal ? 0.95 : 0.88) : 1;
        return [
          [w, -h + c2, 1, 0.5],
          [w, -h * g, 1, 0.4],
          [w - d, -h * g + d, 1, 0, ao, k],
          [w - d, h * g - d, 1, 0, ao, k],
          [w, h * g, 1, 0.4],
          [w, h - c2, 1, 0.5],
          [w - c2, h, 1, 0.8],
          [w * g, h, 1, 0.4],
          [w * g - d, h - d, 1, 0, ao, k],
          [-w * g + d, h - d, 1, 0, ao, k],
          [-w * g, h, 1, 0.4],
          [-w + c2, h, 1, 0.8],
          [-w, h - c2, 1, 0.5],
          [-w, h * g, 1, 0.4],
          [-w + d, h * g - d, 1, 0, ao, k],
          [-w + d, -h * g + d, 1, 0, ao, k],
          [-w, -h * g, 1, 0.4],
          [-w, -h + c2, 1, 0.5],
          [-w + c2, -h, 1, 0.8],
          [-w * g, -h, 1, 0.4],
          [-w * g + d, -h + d, 1, 0, ao, k],
          [w * g - d, -h + d, 1, 0, ao, k],
          [w * g, -h, 1, 0.4],
          [w - c2, -h, 1, 0.8],
        ];
      },
      { up: o.up },
    );
    O.dev(Math.min(1.8, thick * 0.12));
    O.loss(0.3);
    return;
  }
  if (id === ID.file && !O.lo) {
    const pitch = 3,
      at = [],
      cut = [];
    for (let s = 0; s < L - pitch; s += pitch) {
      at.push(s, s + pitch * 0.8);
      cut.push(0, 1);
    }
    at.push(L);
    cut.push(0);
    const F = stations(st, () => at);
    F.forEach((s, i) => (s.cut = true));
    sweep(
      O,
      F,
      (s, i) => {
        const d = cut[i] * 0.35,
          w = s.w / 2 - d,
          h = Math.max(0.1, s.h / 2 - d),
          k = cut[i] ? 0.85 : 1.08,
          ao = cut[i] ? 0.75 : 1;
        return [
          [w, -h, 1, 0.3, ao, k],
          [w, h, 1, 0.3, ao, k],
          [-w, h, 1, 0.3, ao, k],
          [-w, -h, 1, 0.3, ao, k],
        ];
      },
      { up: o.up },
    );
    O.dev(0.3);
    O.loss(0.25);
    return;
  }
  if (O.lo && !curved && thick < 6) return false;
  const r = Math.max(ch, metal ? 0.2 : 0.4) * (metal ? 1.3 : 1.5) + (thick > 6 ? (metal ? 0.3 : 0.8) : 0);
  sweep(O, S, (s) => rsec(s.w / 2, s.h / 2, r, O.lo ? 1 : thick > 6 ? 3 : 2, s.e ?? 0.05), { up: o.up });
  O.dev(r * 0.4);
  O.loss(r * 0.15);
};

function tweezer(O, c, st, len) {
  const o = c.up.a[2] || {},
    bi = nth(c),
    flat = !!o.flat,
    pitch = O.lo ? 3.6 : 2.6,
    cut = 0.3;
  const at = [],
    cutAt = [],
    add = (s, d = 0, f = 0) => {
      at.push(s);
      cutAt.push(Math.max(d, f * 0.7));
    };
  const a = len * 0.3,
    nc = Math.floor((len * 0.24) / pitch),
    f0 = len * 0.16,
    f1 = a - 2.5;
  add(0);
  add(f0 - 0.8);
  add(f0, 0, 1);
  add(f1, 0, 1);
  add(f1 + 0.8);
  for (let j = 0; j < nc; j++) {
    const s = a + j * pitch;
    add(s);
    add(s + pitch * 0.3, 1);
    if (!O.lo) add(s + pitch * 0.6, 1);
    add(s + pitch * 0.9);
  }
  for (let s = a + nc * pitch; s < len - 1; s += O.lo ? 12 : 5) add(s);
  add(len);
  const S = stations(st, () => at);
  S.forEach((s, j) => (s.cut = cutAt[j] !== cutAt[j - 1] || cutAt[j] !== cutAt[j + 1]));
  sweep(O, S, (s, j) => {
    const w = (flat ? s.h : s.w) / 2,
      h = (flat ? s.w : s.h) / 2,
      d = Math.min(cut, w * 0.8) * cutAt[j];
    const f = mix(0.6, Math.min(1.8, h * 0.7), sstep(0.56, 0.85, s.t)),
      fw = Math.min(w * 0.9, 0.4 + f * 0.3);
    const g = Math.max(0.05, Math.min(h - f - 0.2, h * 0.65)),
      ao = d ? 0.85 : 1,
      kk = d ? 0.9 : 1.02;
    const q = [
      [w - d, -g - 0.2, 1, 0.05, ao, kk],
      [w - d, g, 1, 0.05, ao, kk],
      [w, g + 0.2, 1, 0.1],
      [w, h - f, 1, 0.3],
      [w - fw, h, 1, 0.9],
      [-w + 0.2, h, 1, 0.9],
      [-w, h - 0.2, 1, 0.2, 0.8],
      [-w, -h, 1, 0.05, 0.6],
      [w, -h, 1, 0.3, 0.7],
    ];
    if (flat) return bi ? q.map((v) => [-v[1], v[0], ...v.slice(2)]) : q.map((v) => [v[1], -v[0], ...v.slice(2)]);
    return bi ? q : q.map((v) => [-v[0], ...v.slice(1)]).reverse();
  });
  O.dev(cut);
  O.loss(0.2);
}

H['f.ribbon'] = (O, c, st) => {
  if (st.length < 2) return false;
  const side = st[0].w < st[0].h;
  let sg = 1;
  if (side) {
    const t = norm(sub(st[1].p, st[0].p)),
      sd = norm(cross(t, [0, 1, 0]));
    sg = sd[0] * st[0].p[0] + sd[2] * st[0].p[2] < 0 ? -1 : 1;
  }
  strap(O, st, { sg, stitch: !has(c, /offcuts/), step: side ? 6 : 4, most: side ? 60 : 80 });
};

function overBooks(stack, M, ax, off, h, rr) {
  const I = inv(M),
    gap = rr * 0.9,
    e = ax ? 2 : 0,
    f = ax ? 0 : 2,
    top = h + rr * 0.8 + (ax ? rr * 0.6 : 0);
  const books = [];
  for (const k of stack.kids || []) {
    if (k.fn !== 'prism' || k.st.id !== ID.weave) continue;
    const B = bbox(k.a[0]);
    if (B[2] - B[0] < 10) continue;
    const A = mm(I, k.M),
      J = inv(A),
      y = k.a[2];
    const reach = (s) => {
      let lo = 0,
        hi = 400;
      for (let n = 0; n < 18; n++) {
        const m = (lo + hi) / 2,
          p = [0, y, 0];
        p[e] = s * m;
        p[f] = off;
        const q = xp(J, ...p);
        if (q[0] > B[0] - 2 && q[0] < B[2] && q[2] > B[1] && q[2] < B[3]) lo = m;
        else hi = m;
      }
      return lo;
    };
    books.push({ y: xp(A, 0, y, 0)[1], r: [reach(-1), reach(1)] });
  }
  if (!books.length) return null;
  books.sort((a, b) => b.y - a.y);
  const side = (j) => {
    const s = j ? 1 : -1,
      out = [
        [books[0].r[j] - 1, top],
        [books[0].r[j] + gap * 0.7, top - gap * 0.5],
      ];
    let far = books[0].r[j];
    books.forEach((b, n) => {
      far = Math.max(far, b.r[j]);
      if (n && b.r[j] >= far) out.push([far + gap, b.y + gap * 0.3]);
    });
    out.push([far + gap, 0.8]);
    const dense = [out[0]];
    for (let n = 1; n < out.length; n++) {
      const a = out[n - 1],
        b = out[n],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.3) continue;
      const m = Math.ceil(l / 5);
      for (let q = 1; q <= m; q++) dense.push([mix(a[0], b[0], q / m), mix(a[1], b[1], q / m)]);
    }
    return dense.map(([x, y]) => [s * x, y]);
  };
  const a = side(0).reverse(),
    b = side(1),
    mid = [],
    m = Math.ceil((b[0][0] - a[a.length - 1][0]) / 6);
  for (let n = 1; n < m; n++) mid.push([mix(a[a.length - 1][0], b[0][0], n / m), top]);
  return [...a, ...mid, ...b].map(([x, y]) => (ax ? [off, y, x] : [x, y, off]));
}

function taut(c, pts, rr) {
  const [w, d, h, , , twice = false] = c.up.a,
    owner = up(c.up),
    i = nth(c);
  if (i >= (twice ? 4 : 2)) return null;
  const ax = i % 2,
    off = pts[0][ax ? 0 : 2];
  if (owner === 'f.books') return overBooks(c.up.up, c.M, ax, off, h, rr);
  const L = (ax ? d : w) / 2,
    bend = owner === 'f.parcel' ? Math.min(3.5, h * 0.12) : 0.8;
  const gap = rr * 0.85 + (owner === 'f.packet' ? 1.6 : 0.3),
    top = h + rr * 0.8 + (owner === 'f.packet' ? 0.6 : 0) + (ax ? rr * 0.6 : 0);
  const R = bend + gap,
    cx = L - bend,
    cy = Math.max(1, top - R);
  const half = [[cx + R, 0.8]];
  for (let y = 0.8 + 6; y < cy - 2; y += 6) half.push([cx + R, y]);
  for (let k = 0; k <= 4; k++) {
    const a = ((k / 4) * Math.PI) / 2;
    half.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }
  for (let x = cx - 6; x > 2; x -= 6) half.push([x, top]);
  const Q = [...half.map(([x, y]) => [-x, y]), [0, top], ...half.reverse()];
  return Q.map(([a, y]) => (ax ? [off, y, a] : [a, y, off]));
}

function eased(c, pts) {
  const [, d, h, r = 1, , twice = false] = c.up.a,
    owner = up(c.up),
    i = nth(c) - (twice ? 4 : 2);
  const lift = owner === 'f.parcel' ? 1.3 : owner === 'f.packet' ? 0.7 : 0.3,
    out = owner === 'f.packet' ? 1.2 : 0.5,
    k0 = pts[0];
  return pts.map(([x, y, z]) => {
    const f = sstep(0, r * 5, Math.hypot(x - k0[0], z - k0[2]));
    const over = sstep(h - 4, h, y),
      side = i < 2 ? 0 : sstep(d / 2 - 6, d / 2, z) * (1 - over * 0.5) * sstep(1, 5, y);
    return [x, y + lift * f * over, z + out * side];
  });
}
H['K.tube'] = (O, c, pts, r, n = 8, o = {}) => {
  if (pts.length < 2) return false;
  const id = c.st.id,
    who = up(c),
    R = typeof r === 'number' ? r : r(0.5);
  if (o.sec && o.sec.length === 4) {
    const w = Math.abs(o.sec[1][0] - o.sec[0][0]) * R,
      h = Math.abs(o.sec[2][1] - o.sec[1][1]) * R,
      st = pts.map((p) => ({ p, w, h }));
    if (id === ID.leather) {
      strap(O, st);
      return;
    }
    sweep(O, stations(st, O.lo ? 8 : 3), () => [
      [w / 2, -h / 2, 0, 0, 0.8],
      [w / 2, h / 2, 0, 0.3],
      [w * 0.3, h / 2 + 0.15, 0, 0],
      [-w * 0.3, h / 2 + 0.15, 0, 0],
      [-w / 2, h / 2, 0, 0.3],
      [-w / 2, -h / 2, 0, 0, 0.8],
    ]);
    O.dev(0.3);
    return;
  }
  const r1 = o.sec ? R / 1.15 : R;
  if (id === ID.weave) {
    const slack = who === 'f.slack',
      rr = Math.max(r1 * 1.15, 0.72);
    if (who === 'f.tie') {
      const q = clamp(r1, 0.72, 1.15),
        T2 = taut(c, pts, q);
      cord(O, T2 || eased(c, pts), q, { most: 300, plies: 3, lay: 1.15, per: 8, tight: 0.85, con: 0.8 });
      return;
    }
    cord(O, slack ? pts.map((p) => [p[0], p[1] + rr * 0.5, p[2]]) : pts, rr, {
      most: slack ? 70 : 180,
      relax: slack || who === 'f.cord' ? 2 : 0,
    });
    return;
  }
  if (who === 't.balance') return false;
  if (who === 'g.under') {
    pipe(O, pts, r, {
      n: O.lo ? 8 : 14,
      step: O.lo ? 12 : 5,
      mod: (t) => {
        const m = Math.sin(Math.PI * t);
        const ring = Math.abs(t - 0.3) < 0.03 || Math.abs(t - 0.7) < 0.03;
        return [0.9 + 0.25 * m * m + (ring ? 0.1 : 0), 1, 0, ring ? 1 : 0.3];
      },
    });
    O.dev(1.5);
    O.loss(0.4);
    return;
  }
  if (id === ID.rubber && who === 't.pliers') {
    const L = 60,
      k = O.lo ? 8 : 14,
      S = along(pts, L / (k * 3), 80);
    pipe(O, pts, r, {
      S,
      n: O.lo ? 8 : 12,
      mod: (t) => {
        const ph = (t * k) % 1,
          on = t > 0.15 && t < 0.9,
          g = on && ph < 0.34;
        return [g ? 0.94 : 1, g ? 0.85 : 1, 0];
      },
    });
    O.dev(0.5);
    return;
  }
  const long = pts.length > 40;
  pipe(O, pts, o.sec ? r1 : r, {
    n: clamp(O.seg(r1, 8, 16), O.lo ? 6 : 8, long ? 8 : 16),
    step: Math.max(1.5, r1 * 2),
    max: long ? (O.lo ? 140 : 220) : O.lo ? 20 : 40,
    caps: o.caps !== false || !!o.sec,
    up: o.up,
  });
  O.dev(r1 * 0.25);
  O.loss(r1 * 0.1);
};

H['s.tufts'] = (O, c, w, d, h, col, at, wire) => {
  const g = O.orig(c);
  if (!g.n) return false;
  const F = findFrame(O, c, g, w, d, h, wire);
  if (!F) return false;
  const k = all(c, 'prism')[0];
  if (k) {
    O.use(k);
    H.prism(O, k, ...k.a);
  }
  const i = g.src[g.src.length - 1];
  O.s = { ...O.stateAt(i, c.st), c: col, uo: c.st.uo, vo: c.st.vo };
  O.at(F, () => tufts(O, w, d, h, wire));
};
function findFrame(O, c, g, w, d, h, wire) {
  const p = c.up;
  if (!p || p.fn !== 's.brush') return null;
  const [v = 0, L = 130] = p.a,
    k = v % 6;
  return k === 3
    ? mm(T(0, 13, -3), RX(90))
    : k === 4
      ? T(L * 0.34, 8.5, 0)
      : k === 5
        ? mm(T(L * 0.3, 8, 9), RX(96))
        : null;
}

H['x.skirt'] = (O, c, P, prof) => {
  if (prof.length < 3) return false;
  const id = c.st.id,
    wood = id === ID.wood,
    who = up(c),
    Hh = Math.max(...prof.map((p) => p[1]));
  let Q = prof.map((p) => [p[0], p[1], p[2] ?? 0, p[3] ?? 1, 1]);
  const i = Q.findIndex((p, j) => j && p[0] === 0 && Q[j - 1][0] === 0 && p[1] - Q[j - 1][1] > 5);
  let dep = 0;
  if (i > 0 && wood && !has(c, /barrelBox/)) {
    const a = Q[i - 1][1],
      b = Q[i][1],
      l = b - a;
    dep = clamp(l * 0.04, 0.4, 0.9);
    const g = (y) => [
      [0, y - dep * 1.3, 0.6, 1, 1],
      [dep, y, 0, 0.8, 0.9],
      [0, y + dep * 1.3, 0.6, 1, 1],
    ];
    const ins =
      l > 16
        ? [
            [-1.4, a + 0.5, 0.6, 0.9, 1],
            [-1.4, a + l * 0.22, 0.8, 1, 1],
            [0, a + l * 0.22 + 1.6, 0.3, 0.8, 0.9],
            ...g(a + l * 0.72),
          ]
        : g(a + l * 0.45);
    Q.splice(i, 0, ...ins);
  }
  if (i > 0 && wood && has(c, /barrelBox/)) {
    const a = Q[i - 1][1],
      b = Q[i][1];
    dep = 0.8;
    Q.splice(
      i,
      0,
      [-0.8, a, 0.3, 0.8, 1],
      [-0.8, a + 1.6, 0.8, 1, 1],
      [0, a + 2.3, 0.2, 0.85, 0.95],
      [0, b - 1.8, 0.2, 0.9, 0.97],
      [-0.7, b - 1.1, 0.8, 1, 1],
    );
    Q[i + 5] = [-0.7, b, 0.9, 1, 1];
  }
  if (i > 0 && !wood && (id === ID.cast || isMetal(id))) {
    const h = Q[i][1],
      t = Q[i + 1] ? Q[i + 1][0] : 1;
    Q.splice(
      i,
      1,
      [0, h - 1.6, 0.3, 0.8, 1],
      [-0.6, h - 1.1, 1, 1, 1],
      [-0.6, h - 0.3, 1, 1, 1],
      [0, h + 0.2, 1, 1, 1],
    );
    dep = 0.6;
  }
  const raw = Q.map((p) => [-p[0], p[1], p[2], p[3], p[4]]);
  const R0 = read(raw, 40),
    R1 = refine(R0, { round: wood ? 1.4 : 0.6, step: 1e9, fk: O.lo ? 1 : 3, share: 0.45 });
  const rowsF = rows(
    R1.map((p) => [-p.r, p.y, p.e, p.ao, p.k]),
    50,
  );
  const ring = ringOf(soften(P, { step: O.lo ? 8 : 3, long: O.lo || !wood ? 0 : 10, rad: 0 }));
  const nk = nicks(c.st.seed, 1.3);
  mould(O, ring, rowsF, {
    out: 1,
    acc: true,
    mod:
      O.lo || !wood
        ? null
        : (x, z, j, d, y) => {
            const v = nk(x, z) * sstep(Hh - 4, Hh - 0.5, y) * (1 - sstep(2, 3.5, d));
            return [v, -v * 0.6];
          },
  });
  O.dev(Math.max(dep, 0.6));
  O.loss(0.25);
};

function well(O, ring, Hh, dep, cv, lip, lining, inner, cx, cz) {
  const fy = Hh - dep,
    K = O.lo ? 1 : 3,
    top = [
      [-lip * 1.6, Hh, 0.3],
      [-lip, Hh, 0.85],
    ];
  for (let i = 1; i <= K; i++) {
    const a = (i / K) * (Math.PI / 2);
    top.push([-lip + lip * Math.sin(a), Hh - lip + lip * Math.cos(a), 0.8 - (0.3 * i) / K, 0.95]);
  }
  top.push([0, fy + cv, 0, 0.7]);
  const bot = range(K + 2, (i) => {
    const a = (i / (K + 1)) * (Math.PI / 2);
    return [cv * (1 - Math.cos(a)), fy + cv * (1 - Math.sin(a)), (0.2 * i) / (K + 1), 0.65 + (0.07 * i) / (K + 1)];
  });
  bot.push([inner, fy, 0.7, 0.92]);
  mould(O, ring, rows(top, 60), { out: 1 });
  O.with(lining || {}, () => {
    const R = mould(O, ring, rows(bot, 80), { out: 1 }),
      m = O.v(cx, fy, cz, 0, 1, 0, cx, cz, 0.8, 0.95);
    R.forEach((v, i) => O.t(m, v, R[(i + 1) % R.length]));
  });
}
H.pocketTile = (O, c, t, Hh, o = {}) => {
  const { x0, z0, x1, z1 } = t,
    cx = t.cx ?? (x0 + x1) / 2,
    cz = t.cz ?? (z0 + z1) / 2,
    m = o.wall ?? 2.2;
  const hw = t.hw ?? (x1 - x0) / 2 - m,
    hd = t.hd ?? (z1 - z0) / 2 - m,
    r = Math.min(t.r ?? Math.min(hw, hd) * 0.6, hw, hd),
    dep = t.depth ?? Hh * 0.6;
  const lip = Math.min(1, m / 1.7),
    ring = rrRing(cx, cz, hw, hd, r, O.lo ? 3 : 6, 1, 1),
    cv = Math.min(o.cove ?? 2.5, dep * 0.8, r * 0.9);
  const lining = o.lining ? O.last(c) : null;
  O.uv(grain(0, Hh), () => {
    cap(
      O,
      fill(
        [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ],
        [{ ring: ring(-lip * 1.6) }],
      ),
      Hh,
      1,
      1,
      0.2,
    );
    well(O, ring, Hh, dep, cv, lip, lining, cv + 1.5, cx, cz);
  });
  O.dev(0.6);
  O.loss(0.2);
};
H['x.roundTray'] = (O, c, R = 62, Hh = 12, n = 7, o = {}) => {
  const k = all(c, 'lathe')[0],
    cells = c.out;
  if (!k || !cells) return false;
  O.sub(k);
  O.use(k);
  const rin = R - 7,
    dep = Hh - 3.5,
    m = O.lo ? 24 : 40,
    lining = o.lining ? O.last(c) : null;
  O.uv(
    (x, y, z) => [x, z + (y < Hh ? y * 0.3 : 0)],
    () => {
      cap(
        O,
        fill(
          circle(rin + 0.3, O.lo ? 48 : 96),
          cells.map((q) => ({ ring: circle(q.r + 1.6, m, q.cx, q.cz) })),
        ),
        Hh,
        1,
        1,
        0.2,
      );
      for (const q of cells)
        well(
          O,
          (d) =>
            range(m, (i) => {
              const a = (i / m) * TAU,
                x = Math.cos(a),
                z = Math.sin(a);
              return [q.cx + x * (q.r - d), q.cz + z * (q.r - d), x, z];
            }),
          Hh,
          dep,
          3,
          1,
          lining,
          4.5,
          q.cx,
          q.cz,
        );
    },
  );
  O.dev(0.8);
};

H.printDisc = (O, c, name, R, y = 0, n = 40, o = {}) => {
  if (O.lo || !/^dial/.test(name)) return false;
  const q = G.AT && G.AT[name];
  if (!q) return false;
  O.s = c.st1;
  const cu = (q[0] + q[2]) / 2,
    cv = (q[1] + q[3]) / 2,
    su = (q[2] - q[0]) / 2 / R,
    sv = (q[3] - q[1]) / 2 / R,
    dome = o.dome || 0.25,
    N = 48;
  const V = (x, z, d = 0, ao = 1) => {
    const t = Math.hypot(x, z) / R;
    return O.v(x, y + dome * (1 - t * t) - d, z, (x / R) * 0.1, 1, (z / R) * 0.1, cu + x * su, cv + z * sv, 0, ao);
  };
  let prev = null;
  for (const [t, d, ao] of [
    [1, 0, 0.8],
    [0.97, 0, 1],
    [0.8, 0, 1],
    [0.78, 0.2, 0.85],
    [0.5, 0.2, 1],
    [0.2, 0.2, 1],
  ]) {
    const cur = circle(R * t, N).map(([x, z]) => V(x, z, d, ao));
    O.strip(prev, cur, true);
    prev = cur;
  }
  const m = V(0, 0, 0.2);
  prev.forEach((v, i) => O.t(m, v, prev[(i + 1) % N]));
  O.dev(0.25);
};

function frame(O, hw, hd, prof, o = {}) {
  const ring = rrRing(0, 0, hw, hd, o.r ?? 0.6, 1);
  const R = mould(O, ring, rows(prof, 35), { out: 1 });
  if (o.fill) {
    const y = prof[prof.length - 1][1],
      d = prof[prof.length - 1][0];
    const q = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([a, b]) => O.v(a * (hw - d), y, b * (hd - d), 0, 1, 0, a * hw, b * hd, 0, 1));
    O.quad(...q);
  }
  return R;
}
const FRONT = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0];
const onFront = (x, y, z) => mm(T(x, y, z), FRONT);

H['K.box'] = (O, c, cx, cy, cz, sx, sy, sz, bev = 1, o = {}) => {
  const id = c.st.id,
    who = up(c);
  if (o.pull || id === ID.plain || id === ID.felt || Math.min(sx, sy, sz) < 0.5) return false;
  const z1 = cz + sz / 2,
    seg = O.lo ? 1 : 2;
  if (who === 'x.cabinet') {
    if (id === ID.wood && Math.abs(sz - 8) < 0.01) {
      coreBox(O, cx, cy, cz, sx, sy, sz, 1.4, { seg, skip: '-z' });
      const ins = clamp(Math.min(sx, sy) * 0.08, 2.2, 4.5),
        w = 1.5,
        h = 1.6;
      O.at(onFront(cx, cy, z1), () =>
        O.uv(
          (x, y, z) => [x, z],
          () =>
            frame(
              O,
              sx / 2 - ins,
              sy / 2 - ins,
              O.lo
                ? [
                    [0, 0, 0.3, 0.8],
                    [w, h, 1],
                    [w * 2, 0, 0.3, 0.8],
                  ]
                : [
                    [-0.6, 0, 0, 0.6, 0.8],
                    [0, h * 0.3, 0.5, 0.9],
                    [w * 0.5, h, 1],
                    [w, h, 1],
                    [w * 1.5, h * 0.3, 0.5, 0.9],
                    [w * 2, 0, 0, 0.65, 0.8],
                  ],
            ),
        ),
      );
      O.dev(1.6);
      O.loss(0.4);
      return;
    }
    if (isMetal(id)) {
      coreBox(O, cx, cy, cz, sx, sy, sz, 0.3, { seg: 1, skip: '-z', bands: false });
      O.at(onFront(cx, cy, z1), () => {
        frame(
          O,
          sx / 2,
          sy / 2,
          O.lo
            ? [
                [0, 0, 0.5],
                [0.6, 0.9, 1],
                [1.9, 0.9, 1],
                [2.1, 0, 0, 0.7],
              ]
            : [
                [0, 0, 0.5],
                [0.2, 0.6, 1],
                [0.8, 1, 1],
                [1.6, 0.9, 1],
                [2, 0.4, 0.5, 0.8],
                [2.1, 0.05, 0, 0.6, 0.8],
              ],
          { r: 1 },
        );
      });
      O.dev(1);
      O.loss(0.3);
      return;
    }
    if (id === ID.wood && Math.abs(sx - 10) < 0.01 && sy > 40) {
      const s = Math.sign(cx);
      coreBox(O, cx, cy, cz, sx, sy, sz, 2, { seg });
      O.at(onFace([cx + (s * sx) / 2, cy, cz], [s, 0, 0], [0, 0, -s]), () =>
        O.uv(
          (x, y, z) => [x, z + y],
          () => frameOn(O, sz / 2 - 10, sy / 2 - 10, 5, 2.6, { field: 1.6, gap: 4 }),
        ),
      );
      O.dev(2.6);
      O.loss(0.6);
      return;
    }
    if (id === ID.wood && Math.abs(sy - 8) < 0.01 && cy < 10) {
      const x = sx / 2 - 2,
        z = z1 - 2;
      coreBox(O, cx, cy, cz - 1, sx - 4, sy, sz - 2, 0.5, { seg: 1 });
      mouldRun(
        O,
        [
          [-x, cz - sz / 2],
          [-x, z],
          [x, z],
          [x, cz - sz / 2],
        ],
        0,
        [
          [3.5, 0, 0.3, 0.7],
          [3.5, 3, 0.7],
          [2.5, 4.5, 0.6],
          [1, 6, 0.3, 0.85],
          [0.5, 8, 0.6],
          [-0.5, 8, 0.3],
        ],
      );
      O.dev(2.5);
      O.loss(0.5);
      return;
    }
    if (id === ID.wood && Math.abs(sy - 10) < 0.01 && cy > 20) {
      coreBox(O, cx, cy, cz - 3, sx - 10, sy, sz - 6, 1, { seg: 1 });
      const y = cy - sy / 2,
        x = sx / 2 - 5,
        z = z1 - 6;
      mouldRun(
        O,
        [
          [-x, cz - sz / 2],
          [-x, z],
          [x, z],
          [x, cz - sz / 2],
        ],
        y,
        [
          [0, 0, 0, 0.7],
          [1.5, 0.3, 0.5, 0.85],
          [2, 2, 0.6],
          [1.6, 2.8, 0, 0.7],
          [3.5, 4.5, 0.4],
          [5, 6, 0.8],
          [5.3, 7.5, 1],
          [4.6, 9.2, 1],
          [3, 10, 0.7],
          [-0.5, 10, 0.3],
        ],
      );
      O.dev(3);
      O.loss(0.5);
      return;
    }
  }
  if (who === 'g.under' && id === ID.wood) {
    if (Math.abs(sz - 5) < 0.01 && sy > 30) {
      const hw = sx / 2,
        hd = sy / 2,
        f = clamp(Math.min(hw, hd) * 0.45, 10, 28);
      O.at(onFront(cx, cy, z1 - 5), () =>
        O.uv(
          (x, y, z) => [x, z + y],
          () =>
            frame(
              O,
              hw + 4,
              hd + 4,
              O.lo
                ? [
                    [0, 0, 0.3, 0.7],
                    [1.5, 4, 1],
                    [4, 4, 1],
                    [5, 1.5, 0, 0.6, 0.8],
                    [8, 1.5, 0, 0.7, 0.85],
                    [f, 6, 0.8],
                  ]
                : [
                    [0, 0, 0.3, 0.7],
                    [0.5, 2.5, 0.8],
                    [2, 4.2, 1],
                    [3.5, 4.2, 1],
                    [4.8, 2.5, 0.4, 0.8],
                    [5.2, 1.2, 0, 0.55, 0.75],
                    [8, 1.2, 0, 0.7, 0.85],
                    [f, 5, 0.8],
                    [f + 1, 6, 0.8],
                  ],
              { fill: true },
            ),
        ),
      );
      O.dev(4);
      O.loss(0.8);
      return;
    }
    if (Math.abs(sz - 20) < 0.01) {
      coreBox(O, cx, cy, cz, sx, sy, sz, 4, { seg, skip: '-z' });
      O.dev(1.5);
      return;
    }
    if (Math.abs(sx - 8) < 0.01) {
      coreBox(O, cx, cy, cz, sx, sy, sz, 3, { seg: 2 });
      O.dev(1);
      return;
    }
    if (O.lo || cy < -500) return false;
  }
  if (bev <= 0 && !isMetal(id)) return false;
  const b = Math.min(Math.max(bev, 0.3) * 1.3, Math.min(sx, sy, sz) * 0.45);
  if (O.lo) return false;
  coreBox(O, cx, cy, cz, sx, sy, sz, b, { ...o, seg: 3 });
  O.dev(b * 0.4);
  O.loss(b * 0.15);
};

function mouldRun(O, path, y, prof) {
  const n = path.length,
    N = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(n - 1, i + 1)];
      const d1 = i ? [p[0] - a[0], p[1] - a[1]] : [b[0] - p[0], b[1] - p[1]],
        d2 = i < n - 1 ? [b[0] - p[0], b[1] - p[1]] : d1;
      const l1 = Math.hypot(...d1),
        l2 = Math.hypot(...d2);
      return [
        -(d1[1] / l1 + d2[1] / l2) / (i && i < n - 1 ? 1 : 2),
        (d1[0] / l1 + d2[0] / l2) / (i && i < n - 1 ? 1 : 2),
      ];
    });
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    const A = path[i],
      B = path[i + 1],
      L = Math.hypot(B[0] - A[0], B[1] - A[1]),
      nx = -(B[1] - A[1]) / L,
      nz = (B[0] - A[0]) / L;
    for (let j = 0; j < prof.length - 1; j++) {
      const p = prof[j],
        q = prof[j + 1],
        dd = q[0] - p[0],
        dy = q[1] - p[1],
        l = Math.hypot(dd, dy) || 1;
      const V = (k, P, r, u) =>
        O.v(
          P[0] + N[k][0] * r[0],
          y + r[1],
          P[1] + N[k][1] * r[0],
          (nx * dy) / l,
          -dd / l,
          (nz * dy) / l,
          u,
          r[1],
          r[2] || 0,
          r[3] ?? 1,
        );
      O.quad(V(i, A, p, acc), V(i + 1, B, p, acc + L), V(i + 1, B, q, acc + L), V(i, A, q, acc));
    }
    acc += L;
  }
}

function sheet(O, nu, nv, f, o, mod) {
  const su = o.su ?? d3(f(1, 0), f(0, 0)),
    sv = o.sv ?? d3(f(0, 1), f(0, 0));
  coreGrid(
    O,
    nu,
    nv,
    mod
      ? (u, v) => {
          const p = f(u, v),
            m = mod(u, v, p);
          return [p[0] + (m[0] || 0), p[1] + (m[1] || 0), p[2] + (m[2] || 0), m[3] ?? 1, m[4] ?? 1];
        }
      : f,
    { ...o, su, sv, n: mod && o.n && o.bend ? undefined : o.n },
  );
}

function leaves(O, f, nrm, seed, thick, nu, soft) {
  const R = soft
    ? [
        [0, 0.3, 0.65, 0, 0.92],
        [0.35, 0, 0.85, 0, 1],
        [0.5, 0.5, 0.7, 0, 0.88],
        [0.65, 0, 0.95, 0, 1.02],
        [1, 0, 1, 0, 1],
      ]
    : pageRows(thick, seed, O.lo, { amp: 0.9 });
  let prev = null;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu,
      a = f(u, 0),
      b = f(u, 1),
      fade = sstep(0, 1.5, b[1] - a[1]);
    const cur = R.map(([t, d, ao, e, k]) =>
      O.v(
        a[0] - nrm[0] * d * fade,
        mix(a[1], b[1], t),
        a[2] - nrm[2] * d * fade,
        nrm[0],
        0.15,
        nrm[2],
        u * 100,
        t * thick,
        e,
        ao,
        k,
      ),
    );
    O.strip(prev, cur);
    prev = cur;
  }
  O.dev(0.7);
  O.loss(0.3);
}
H['K.grid'] = (O, c, nu, nv, f, o = {}) => {
  const who = up(c),
    id = c.st.id,
    k = O.lo ? 1.5 : 3;
  const U = (m, hi = 64) => clamp(Math.round(m * k), m, Math.max(m, hi));
  if (who === 'x.ledger' || who === 's.openBook') {
    if (o.n) {
      const n = o.n(0, 0),
        th = f(0.5, 1)[1] - f(0.5, 0)[1];
      leaves(O, f, n, c.st.seed, th, O.lo ? 10 : 20);
      return;
    }
    sheet(O, O.lo ? 16 : 32, O.lo ? 3 : 8, f, o);
    O.dev(0.5);
    O.loss(0.15);
    return;
  }
  if (who === 'x.toolRoll') {
    const [n = 8, pitch = 18] = c.up.a;
    if (nv === 6) {
      const hem = (v) => (v < 0.08 ? Math.sin((v / 0.08) * Math.PI) : 0);
      sheet(O, n * (O.lo ? 6 : 12), O.lo ? 10 : 24, f, o, (u, v) => {
        const b = Math.abs(Math.sin(u * n * Math.PI)),
          h = hem(v) * b;
        const cr = Math.sin(v * 14 + Math.floor(u * n) * 2) * 0.5 * b * sstep(0.15, 0.4, v);
        return [0, h * 1.8 + cr, 0, v > 0.07 && v < 0.11 ? 0.75 : 1 - Math.max(0, -cr) * 0.2, 1 + h * 0.08];
      });
      for (let i = 1; i < n; i++)
        stitches(
          O,
          range(7, (j) => {
            const p = f(i / n, 0.05 + (j / 6) * 0.9);
            return { p: [p[0], p[1] + 0.5, p[2]], n: [0, 1, 0] };
          }),
          { pitch: 4.5, w: 0.55, c: [0.36, 0.31, 0.22] },
        );
      O.dev(1.2);
      O.loss(0.4);
      return;
    }
    sheet(O, U(nu, 48), U(nv, 30), f, o);
    const edge = [];
    for (let i = 0; i <= 20; i++) edge.push([i / 20, 0.03]);
    for (let i = 0; i <= 20; i++) edge.push([0.97, i / 20]);
    for (let i = 20; i >= 0; i--) edge.push([i / 20, 0.97]);
    for (let i = 20; i >= 0; i--) edge.push([0.03, i / 20]);
    stitches(
      O,
      edge.map(([u, v]) => {
        const p = f(clamp(u, 0.03, 0.97), clamp(v, 0.03, 0.97));
        return { p: [p[0], p[1] + 0.1, p[2]], n: [0, 1, 0] };
      }),
      { pitch: 6, w: 0.6, c: [0.36, 0.31, 0.22] },
    );
    O.dev(0.6);
    return;
  }
  if (o.uvr && o.n && nv === 1) {
    if (O.lo) return false;
    sheet(O, nu * 3, 1, f, o);
    O.dev(0.3);
    return;
  }
  if (who === 'f.pillow') {
    if (o.n) {
      const n = o.n(0, 0);
      leaves(O, f, n, c.st.seed, 5, O.lo ? 4 : 8, true);
      return;
    }
    sheet(O, O.lo ? 8 : 16, O.lo ? 5 : 11, f, o);
    O.dev(0.6);
    O.loss(0.2);
    return;
  }
  if (who === 's.onLedger' || who === 's.leaf') {
    const i = nth(c),
      amp = who === 's.leaf' ? 3 : 3 + i * 1.5,
      lift = curl(c.st.seed + i, amp, {
        corner: i % 2 ? [0, 1] : [1, 1],
        corner2: i % 2 ? [1, 0] : [0, 0],
        reach: 0.4,
      });
    leaf(
      O,
      O.lo ? 10 : 18,
      O.lo ? 10 : 20,
      (u, v) => {
        const p = f(u, v);
        return [p[0], p[1] + lift(u, v), p[2]];
      },
      { uvr: o.uvr, flip: o.flip, th: 0.35, back: !O.lo, edgeMat: o.uvr ? PAPER : null },
    );
    O.dev(amp * 0.6);
    O.loss(0.5);
    return;
  }
  if (who === 'f.envelope') {
    leaf(
      O,
      O.lo ? 6 : 12,
      O.lo ? 4 : 8,
      (u, v) => {
        const p = f(u, v);
        return [p[0], p[1] + 1.0 * v * v * (0.6 + Math.abs(u - 0.5)), p[2]];
      },
      { flip: o.flip, th: 0.35, back: !O.lo },
    );
    O.dev(1.2);
    return;
  }
  if (who === 'f.parcel') {
    const [w, d, h] = c.up.a;
    if (o.uvr) {
      const lift = curl(3, 2.5, { corner: [1, 1], second: 0, edge: 0, reach: 0.5 });
      leaf(
        O,
        8,
        6,
        (u, v) => {
          const p = f(u, v);
          return [p[0], p[1] + lift(u, v), p[2]];
        },
        { uvr: o.uvr, flip: o.flip, th: 0.3, edgeMat: PAPER },
      );
      O.dev(1.2);
      return;
    }
    if (nu === 4 && nv === 3) {
      const s = Math.sign(f(0.5, 0.5)[0]);
      leaf(
        O,
        O.lo ? 6 : 12,
        O.lo ? 4 : 8,
        (u, v) => {
          const p = f(u, v);
          return [p[0] + s * (0.3 + 1.2 * v * v * sstep(5, 14, Math.abs(p[2]))), p[1], p[2]];
        },
        { flip: o.flip, th: 0.4, back: !O.lo },
      );
      O.dev(1.5);
      return;
    }
    const seed = c.st.seed;
    sheet(O, O.lo ? nu + 4 : nu * 3, O.lo ? nv + 3 : nv * 3, f, o, (u, v, p) => {
      const cu = Math.min(u, 1 - u),
        cv = Math.min(v, 1 - v),
        near = 1 - sstep(0.05, 0.35, Math.hypot(cu, cv));
      const ang = Math.atan2(cv, cu),
        cr = Math.pow(Math.abs(Math.sin(ang * 6 + seed)), 6) * near;
      const l = Math.hypot(p[0] / w, (p[1] - h / 2) / h, p[2] / d) || 1,
        a = -1.8 * cr;
      return [(p[0] / w / l) * a, ((p[1] - h / 2) / h / l) * a, (p[2] / d / l) * a, 1 - 0.2 * cr, 1 - 0.08 * cr];
    });
    O.dev(0.9);
    O.loss(0.3);
    return;
  }
  if (who === 'f.tag') {
    const flat = c.up.a[4],
      amp = flat ? 0.6 : 1.3 + 0.8 * hash(c.st.seed, 4),
      sd = hash(c.st.seed, 8) < 0.5 ? 1 : -1;
    leaf(
      O,
      O.lo ? 6 : 10,
      O.lo ? 2 : 4,
      (u, v) => {
        const p = f(u, v),
          t = Math.max(0, (u - 0.25) / 0.75);
        return [p[0], p[1] + amp * t * t * (1 + (v - 0.5) * sd), p[2]];
      },
      { uvr: o.uvr, flip: o.flip, th: 0.35, back: !O.lo, edgeMat: PAPER },
    );
    O.dev(amp * 0.6);
    O.loss(0.4);
    return;
  }
  if (O.lo && nu * nv > 30) return false;
  if (nu * nv > 200) return false;
  sheet(O, U(nu, 32), U(nv, 16), f, o);
  O.dev(0.4);
  O.loss(0.15);
};
H['K.face'] = (O, c, p0, p1, p2, p3, o = {}) => {
  const who = up(c);
  if ((who === 'x.ledger' || who === 's.openBook') && c.st.id === ID.paper && o.n) {
    const f = (u, t) => [p0[0], mix(p0[1], p2[1], t), mix(p0[2], p1[2], u)];
    leaves(O, f, o.n, c.st.seed, p2[1] - p0[1], O.lo ? 2 : 6);
    O.dev(0.8);
    return;
  }
  if (c.st.id === ID.paper && o.n && who === 's.catalogue' && d3(p0, p1) > 30 && d3(p0, p3) > 25) {
    const lift = curl(c.st.seed, 3, { corner: [1, 0], corner2: [0, 0], reach: 0.6, second: 0.5 });
    quadLeaf(O, O.lo ? 5 : 10, O.lo ? 4 : 8, [p0, p1, p2, p3], o.uv, lift, { n: o.n, th: 0.3, back: true });
    O.dev(1.5);
    return;
  }
  if (c.st.id === ID.print && o.n && who === 's.papers') {
    const lift = curl(2, 5, { corner: [1, 0], corner2: [0, 0], reach: 0.45, second: 0.4, edge: 0 });
    quadLeaf(O, O.lo ? 8 : 14, O.lo ? 10 : 16, [p0, p1, p2, p3], o.uv, lift, { n: o.n, th: 0.3, edgeMat: PAPER });
    O.dev(2.5);
    return;
  }
  if (c.st.id === ID.plain && o.n && (who === 'f.strap' || who === 'f.strapTray')) {
    const x = (p0[0] + p2[0]) / 2,
      y = p0[1],
      z = (p0[2] + p2[2]) / 2,
      rx = Math.abs(p2[0] - p0[0]) / 2,
      rz = Math.abs(p2[2] - p0[2]) / 2;
    O.at(mm(T(x, y + 0.45, z), SC(rx, 1, rz)), () =>
      lathe(
        O,
        [
          [1.1, 0],
          [0, 0.05],
        ],
        O.lo ? 8 : 12,
      ),
    );
    O.dev(0.3);
    return;
  }
  return false;
};

H['x.tag'] = tag;
H['h.ticket'] = tag;
H['f.pillow'] = pillow;

H['f.mesh'] = (O, c, m) => {
  const s = m.up || 1,
    nu = m.nu * s,
    nv = m.nv * s,
    W = nu + 1,
    i0 = O.first(c),
    b = O.src;
  if (!(nu > 0)) return false;
  O.s = { ...O.stateAt(i0, c.st), ao: 1, cav: 0, wear: 0, uo: 0, vo: 0, ground: null };
  O.raw = true;
  const I = inv(O.M),
    P = range(W * (nv + 1), (k) => xp(I, b.P[(i0 + k) * 3], b.P[(i0 + k) * 3 + 1], b.P[(i0 + k) * 3 + 2]));
  const cr = (a, p, q, d, t) => p + 0.5 * t * (q - a + t * (2 * a - 5 * p + 4 * q - d + t * (3 * (p - q) + d - a)));
  const at = (u, v) => {
    const x = u * nu,
      y = v * nv,
      i = Math.min(nu - 1, Math.floor(x)),
      j = Math.min(nv - 1, Math.floor(y)),
      g = (a, e) => P[clamp(e, 0, nv) * W + clamp(a, 0, nu)];
    return [0, 1, 2].map((k) =>
      cr(
        ...[-1, 0, 1, 2].map((e) =>
          cr(g(i - 1, j + e)[k], g(i, j + e)[k], g(i + 1, j + e)[k], g(i + 2, j + e)[k], x - i),
        ),
        y - j,
      ),
    );
  };
  const uvAt = (u, v) => {
    const x = u * nu,
      y = v * nv,
      i = Math.min(nu - 1, Math.floor(x)),
      j = Math.min(nv - 1, Math.floor(y)),
      g = (a, e, k) => b.U[(i0 + e * W + a) * 2 + k];
    return [0, 1].map((k) =>
      mix(mix(g(i, j, k), g(i + 1, j, k), x - i), mix(g(i, j + 1, k), g(i + 1, j + 1, k), x - i), y - j),
    );
  };
  const amp = 2,
    lift = curl(m.seed || 1, amp, { reach: 0.25, edge: 0.1 });
  const k = O.lo ? 1.5 : 3;
  leaf(
    O,
    Math.round(nu * k),
    Math.round(nv * k),
    (u, v) => {
      const p = at(u, v);
      return [p[0], p[1] + lift(u, v), p[2]];
    },
    {
      uv: uvAt,
      flip: m.flip !== 0,
      th: Math.max(0.35, m.th || 0),
      back: !O.lo,
      edgeMat: { ...PAPER, c: [0.26, 0.23, 0.19] },
      su: m.W,
      sv: m.D,
    },
  );
  O.dev(amp * 0.6);
  O.loss(0.5);
};

H['x.book'] = (O, c, w, d, t) => {
  const k = all(c, 'lathe')[0];
  if (!k) return false;
  O.use(k);
  O.M = mm(O.W, c.M);
  spine(O, -w / 2 + 0.5, -d / 2, d / 2, 0, t, t / 4);
  O.skip.add(k);
  for (const q of c.kids) O.sub(q);
};

H['f.woven'] = (O, c, w, d, f, W, o = {}) => {
  if (!W || !W.a) return false;
  O.s = { ...c.st1 };
  const chk = W.pat === 'check',
    bor = W.pat === 'border';
  const cuts = (L, on) => {
    const cs = [0];
    if (bor || !on) {
      if (bor) {
        for (const e of [5, 9, 12, 14]) cs.push(e);
        const m = Math.max(1, Math.round((L - 28) / 14));
        for (let i = 1; i < m; i++) cs.push(14 + ((L - 28) * i) / m);
        for (const e of [14, 12, 9, 5]) cs.push(L - e);
      } else {
        const m = Math.max(2, Math.round(L / 12));
        for (let i = 1; i < m; i++) cs.push((L * i) / m);
      }
    } else {
      const m = Math.max(2, Math.round(L / W.p)),
        p = L / m;
      for (let i = 0; i < m; i++) cs.push(i * p + p * 0.3, i * p + p * 0.62);
    }
    cs.push(L);
    return cs;
  };
  const band = (x, L, on) => {
    if (bor) {
      const e = Math.min(x, L - x);
      return (e > 5 && e < 9) || (e > 12 && e < 14) ? 1 : 0;
    }
    if (!on) return 0;
    const m = Math.max(2, Math.round(L / W.p)),
      p = L / m,
      t = (x % p) / p;
    return t > 0.3 && t < 0.62 ? 1 : 0;
  };
  const U = cuts(w, true),
    V = cuts(d, chk),
    ph = (c.st1.seed || 1) % 9,
    main = w > 60;
  const tone = (u, v) =>
    0.9 + 0.1 * Math.sin(u * 0.07 + ph) * Math.sin(v * 0.09 + ph * 2) + 0.05 * Math.sin(u * 0.31 + v * 0.2 + ph);
  const hem = (u, v) => {
    if (!main) return 0;
    const e = Math.min(u, w - u, v, d - v);
    const fold = sstep(4, 16, e) * 0.9 * Math.max(0, Math.sin((u * 0.8 + v * 0.5) * 0.16 + ph)) ** 3;
    return (e < 5 ? 1.1 * Math.sin((e / 5) * Math.PI) : 0) + fold;
  };
  const sub = O.lo ? 8 : 5;
  const keep = O.s;
  for (let j = 0; j < V.length - 1; j++)
    for (let i = 0; i < U.length - 1; i++) {
      const kb = band((U[i] + U[i + 1]) / 2, w, true) + band((V[j] + V[j + 1]) / 2, d, chk),
        t = chk ? [0, 0.55, 1][kb] : kb ? 1 : 0;
      O.s = { ...keep, c: W.a.map((q, e) => mix(q, W.b[e], t) * (o.k ?? 1)) };
      const du = U[i + 1] - U[i],
        dv = V[j + 1] - V[j],
        mu = clamp(Math.ceil(du / sub), 1, 6),
        mv = clamp(Math.ceil(dv / sub), 1, 6),
        lift = t * 0.25;
      let prev = null;
      for (let b = 0; b <= mv; b++) {
        const cur = [];
        for (let a = 0; a <= mu; a++) {
          const u = U[i] + (du * a) / mu,
            v = V[j] + (dv * b) / mv,
            p = f(u / w, v / d),
            e = 0.01;
          const A = f(Math.max(0, u / w - e), v / d),
            Bq = f(Math.min(1, u / w + e), v / d),
            C = f(u / w, Math.max(0, v / d - e)),
            Dq = f(u / w, Math.min(1, v / d + e));
          let n = cross(sub3(Bq, A), sub3(Dq, C));
          if (n[1] < 0) n = n.map((q) => -q);
          const inner = a > 0 && a < mu && b > 0 && b < mv ? 1 : 0.3;
          cur.push(O.v(p[0], p[1] + hem(u, v) + lift * inner, p[2], n[0], n[1], n[2], u, v, 0, o.ao ?? 1, tone(u, v)));
        }
        O.strip(prev, cur);
        prev = cur;
      }
    }
  O.s = keep;
  if (main && !O.lo) {
    const e = 6 / w,
      g = 6 / d;
    for (const [a, b, cc, dd] of [
      [e, g, 1 - e, g],
      [1 - e, g, 1 - e, 0.6],
      [0.6, 1 - g, e, 1 - g],
      [e, 1 - g, e, g],
    ])
      for (let i = 0; i < 10; i++) {
        const p = f(mix(a, cc, i / 10), mix(b, dd, i / 10)),
          q = f(mix(a, cc, (i + 1) / 10), mix(b, dd, (i + 1) / 10));
        stitches(
          O,
          [
            { p, n: [0, 1, 0] },
            { p: q, n: [0, 1, 0] },
          ],
          { pitch: 4, w: 0.4, c: W.b },
        );
      }
  }
  O.dev(0.7);
  O.loss(0.3);
};
const sub3 = sub;
