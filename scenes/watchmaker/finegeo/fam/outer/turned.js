import {
  SC,
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  hash,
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
  mm,
  DARK,
} from './lib.js';
import { read, refine, spin, rmaxOf, slotted, pt } from './turn.js';
import { fill, cap, bore } from './cut.js';
import { circle } from './lib.js';
import {
  split3,
  diamond,
  reeds,
  helix,
  coined,
  head,
  carve,
  vcut,
  bead,
  cove,
  grooves,
  rings,
  faceted,
  lathe,
  radAt,
} from './machined.js';
import { bristles, cord } from './soft.js';

const TOOL =
  /^(t\.(driverUp|pinViseUp|handle|toolUp|oilerUp|holder|micrometer|caliper|pliers|hammer)|h\.|x\.(depthingTool|poisingTool|stakingTool|stakingSet|latheMachine|benchBlock|shelfBottles)|s\.(loupe|brushUp|oilCup))/;
const HANDLE = /^(t\.handle|t\.toolUp|t\.hammer|s\.brushUp|s\.loupe|h\.oilerUp|h\.viceUp|h\.winder|x\.watchStand)$/;

export const segN = (O, c, prof, n = 24, o = {}) =>
  o.exact ? n : Math.max(o.min ?? 6, Math.round(n * Math.min(1.25, Math.max(0.45, c.lod))));

function ornament(O, P, kind) {
  const y0 = P[0].y,
    y1 = P[P.length - 1].y,
    L = y1 - y0,
    R = rmaxOf(P);
  if (L < 12) return P;
  const d = clamp(R * 0.1, 0.4, 1.4),
    w = clamp(R * 0.4, 1.6, 5);
  const at = (t) => y0 + L * t;
  const F =
    kind === 'post'
      ? [vcut(at(0.14), w, d), vcut(at(0.8), w, d)]
      : kind === 'knob'
        ? [vcut(at(0.2), w, d)]
        : [vcut(at(0.72), w, d), vcut(at(0.8), w, d)];
  O.dev(d * 0.4);
  O.loss(d * 0.15);
  return carve(O, P, F);
}

function banded(O, P0, N, o, f) {
  let k = -1,
    best = 0.8;
  for (let i = 0; i < P0.length - 1; i++) {
    const a = P0[i],
      b = P0[i + 1],
      l = b.y - a.y;
    if (Math.abs(b.r - a.r) < Math.max(0.2, l * 0.1) && l > best) {
      best = l;
      k = i;
    }
  }
  if (k < 0) return false;
  const a = P0[k],
    b = P0[k + 1];
  O.with(O.s.id === ID.knurl || O.s.id === ID.thread || O.s.id === ID.flute ? { id: ID.metal } : {}, () => {
    spin(O, P0.slice(0, k + 1), { ...o, n: N });
    spin(O, P0.slice(k + 1), { ...o, n: N });
  });
  f(a.r, a.y, b.y);
  return true;
}

export function knurlH(O, c, col, r, y0, y1, n = 24, id = ID.knurl) {
  O.s = c.st1;
  const L = y1 - y0,
    ch = Math.min(Math.max(0.4, r * 0.08), L / 4),
    who = up(c);
  const straight =
    id === ID.flute ||
    who === 'h.punch' ||
    r > 16 ||
    (L < r * 0.9 && r > 5 && who !== 'x.latheMachine' && who !== 'x.stakingTool' && who !== 'x.poisingTool');
  if (straight) {
    const P = read([
      [r * 0.94, y0, 0.6],
      [r, y0 + ch, 1],
      [r, y1 - ch, 1],
      [r * 0.94, y1, 0.6],
    ]);
    reeds(O, P, {
      pitch: clamp(r * 0.28, 1.0, 2.4),
      root: r > 8 ? 0.08 : 0,
      crest: 0.3,
      mask: (p, j) => (j === 0 || j === 3 ? 0.3 : 1),
      worn: true,
      occ: 0.1,
    });
    return;
  }
  diamond(
    O,
    r,
    y0,
    y1,
    who === 't.micrometer'
      ? { most: 1600, tone: 1.25 }
      : who === 'x.latheMachine' || who === 'x.stakingTool'
        ? { mult: 2, dep: 0.5 }
        : {},
  );
}

function crown(O, P0) {
  const R = rmaxOf(P0),
    P = refine(P0, { round: 0, step: 1.2, kmax: O.lo ? 1 : 2 });
  reeds(O, P, {
    count: O.lo ? 12 : 18,
    dep: R * 0.16,
    crest: 0.3,
    root: 0.06,
    hi: 1.06,
    lo: 0.82,
    occ: 0.3,
    mask: (p) => sstep(R * 0.45, R * 0.85, p.r),
  });
}

function cased(O, P0, r, N, ya, yb, seam) {
  let P = refine(P0, { round: 0.25, step: 2, kmax: O.lo ? 1 : 2, fk: 1 });
  if (seam) P = carve(O, P, [vcut(seam, 0.9, 0.5)]);
  coined(O, P, ya, yb, { n: N, rmax: r, dep: 0.55, pitch: 2.4 });
  O.dev(0.5);
}

export function latheH(O, c, prof, n = 24, o = {}) {
  if (prof.length < 2) return false;
  const id = c.st.id,
    R = rmaxOf(prof),
    S = R * O.scale,
    who = up(c),
    N0 = segN(O, c, prof, n, o);
  if (id === ID.print || S < 0.7) return false;
  if (O.lo && S < 2.2 && !O.keepSmall) return false;
  const uv = o.uv || 'around',
    a0 = (o.a0 || 0) * D2R,
    a1 = (o.a1 ?? 360) * D2R;
  let P0 = read(
    prof.map((p) => p.slice(0, 4)),
    o.crease ?? 35,
  );
  if (P0.length < 2) return false;
  const N = Math.max(N0, O.seg(R, 8, 64)),
    so = { n: N, uv, rmax: R, a0, a1 };
  const sag = R * (1 - Math.cos(Math.PI / N0));
  O.dev(sag);
  O.loss(sag * 0.3);
  const y0 = P0[0].y,
    yE = P0[P0.length - 1].y,
    L = yE - y0;
  if (o.flat) {
    if (who === 's.vessel' || R > 12) {
      faceted(O, prof, N0, { br: 0.06 });
      O.dev(R * 0.04);
      return;
    }
    faceted(O, prof, N0, { br: O.lo ? 0.08 : 0.1 });
    O.dev(R * 0.08);
    return;
  }
  if (id === ID.bristle) {
    const sx = Math.hypot(c.M[0], c.M[4], c.M[8]),
      sz = Math.hypot(c.M[2], c.M[6], c.M[10]);
    O.wide = clamp(Math.sqrt(sx / sz), 1, 1.8);
    bristles(O, prof);
    O.wide = 1;
    return;
  }
  if (o.lobes) {
    reeds(O, refine(P0, { round: 0, step: 1.5, kmax: 2 }), {
      count: o.lobes,
      dep: R * (o.amp || 0.07) * 1.8,
      crest: 0.3,
      mask: (p) => sstep(R * 0.5, R * 0.8, p.r),
    });
    return;
  }
  if (id === ID.flute) {
    const P = refine(P0, { round: 0.1, step: 3, fk: 1 });
    reeds(O, P, {
      count: O.lo ? 9 : 12,
      dep: R * 0.16,
      slit: (i, m) => (i % (m / 3) === 0 ? R * 0.3 : 0),
      mask: (p, j) => (j === 0 ? 0.3 : j === P.length - 1 ? 0 : 1),
    });
    return;
  }
  if (id === ID.knurl && banded(O, P0, N, so, (r, a, b) => diamond(O, r, a, b))) return;
  if (id === ID.thread) {
    if (banded(O, P0, N, so, (r, a, b) => helix(O, r, a, b, clamp(r * 0.4, 0.9, 2.2)))) return;
    const A = P0[0],
      B = P0[P0.length - 1],
      k = O.lo ? 3 : 5,
      Q = [];
    for (let i = 0; i <= k * 2; i++) {
      const t = i / (k * 2);
      Q.push([mix(A.r, B.r, t), mix(A.y, B.y, t) + (i % 2 ? 0.3 : -0.2), 0, i % 2 ? 1 : 0.6, i % 2 ? 1 : 0.7]);
    }
    O.with({ id: ID.metal }, () => lathe(O, Q, N, { crease: 80 }));
    O.dev(0.4);
    return;
  }
  const sp = SPECIAL[who];
  if (sp && sp(O, c, P0, { R, N, so, uv, prof, o, id, L, y0, yE }) !== false) return;
  const top = P0[P0.length - 1],
    rim = P0[P0.length - 2];
  if (top.r === 0 && Math.abs(rim.y - top.y) < 1e-3 && O.holes.length && !o.a1) {
    const holes = O.holesOn(top.y, (x, z, r) => Math.hypot(x, z) + r < rim.r - 0.2);
    if (holes.length) {
      let th = top.y - Math.min(...P0.map((p) => p.y));
      if (th < 0.5) th = 6;
      const hn = O.lo ? 10 : 16;
      const F = fill(
        circle(rim.r, N),
        holes.map((h) => ({ ...h, n: hn })),
      );
      cap(
        O,
        F,
        top.y,
        1,
        top.ao,
        0,
        uv === 'flat' ? (p) => p : (p) => [Math.atan2(p[1], p[0]) * R, top.s - Math.hypot(p[0], p[1])],
      );
      for (const h of F.holes) {
        bore(O, h.x, top.y, h.z, h.r, Math.min(th * 0.85, 5), { n: hn, step: h.r > 1.5 && isMetal(id) });
        h.ref.done = true;
      }
      P0 = P0.slice(0, -1);
      O.dev(1.5);
      O.loss(0.3);
      if (P0.length < 2) return;
    }
  }
  let P = P0;
  const round = clamp(R * 0.06, 0.08, 0.8),
    step = clamp(R * 0.22, 0.8, 6) / O.q;
  const torus =
    Math.abs(P0[0].r - top.r) < 1e-4 && Math.abs(L) < 1e-4 && P0.length >= 4 && P0[0].r > 0 && (o.crease ?? 35) >= 80;
  if (torus) {
    if (id === ID.weave) {
      if (who === 'f.twineBall') return 'skip';
      wound(O, P0);
      return;
    }
    const ys = P0.map((p) => p.y),
      rs = P0.map((p) => p.r),
      rr = (Math.max(...ys) - Math.min(...ys)) / 2,
      rc = (Math.max(...rs) + Math.min(...rs)) / 2,
      cy = Math.min(...ys) + rr,
      k = O.lo ? 6 : 10;
    lathe(
      O,
      range(k + 1, (i) => {
        const a = -Math.PI / 2 + (TAU * i) / k;
        return [rc + rr * Math.cos(a), cy + rr * Math.sin(a), 0];
      }),
      Math.max(N0, O.seg(R, 12, 48)),
      { ...so, n: Math.max(N0, O.seg(R, 12, 48)), crease: 80 },
    );
    O.dev(Math.max(sag, rr * 0.3));
    return;
  }
  if (
    (id === ID.wood || (id === ID.glaze && who === 's.brushUp')) &&
    HANDLE.test(who) &&
    L > 12 &&
    (o.crease ?? 35) >= 60
  ) {
    const kind = who === 'x.watchStand' ? 'post' : who === 'h.winder' ? 'knob' : 'handle';
    P = refine(P0, { round: 0, step: Math.max(step, L / (O.lo ? 6 : 10)), kmax: O.lo ? 2 : 3 });
    spin(O, ornament(O, P, kind), { ...so, n: Math.min(N, O.lo ? 12 : kind === 'post' ? 24 : 16) });
    return;
  }
  let cuts = null,
    dep = 0;
  const metal = isMetal(id);
  if (metal && TOOL.test(who) && S > 1.6) {
    dep = clamp(R * 0.11, 0.3, 1.2);
    const w = clamp(R * 0.3, 1.0, 3);
    const g = grooves(dep, w, w * 4, R > 5),
      rg = rings(dep * 0.8, w, [0.35], 6);
    cuts = (a, b, i, l) => g(a, b, i, l) || (R > 8 ? rg(a, b, i, l) : null);
  } else if (id === ID.wood && R > 8 && !o.a1) {
    dep = clamp(R * 0.06, 0.8, 1.8);
    cuts = grooves(dep, dep * 2.8, 6);
  } else if ((id === ID.cast || metal) && /^s\.(tin|gearNest|brushPot|vessel|fitting|stock)/.test(who) && R > 5) {
    dep = clamp(R * 0.045, 0.5, 1.3);
    cuts = grooves(dep, dep * 3, 5);
  } else if (id === ID.glaze && /vessel|brushPot|oilCup/.test(who) && R > 10) {
    dep = clamp(R * 0.035, 0.6, 1.5);
    cuts = grooves(dep, dep * 4, 12);
  }
  if (O.lo) P = cuts ? refine(P0, { round: 0, step: 1e9, cuts, ck: 0.8 }) : P0;
  else
    P = refine(P0, {
      round:
        metal || id === ID.wood || id === ID.cast || id === ID.glaze || id === ID.cork
          ? round * (id === ID.cork ? 2 : 1)
          : round * 0.5,
      step,
      fk: R > 10 ? 2 : 1,
      kmax: 3,
      cuts,
      ck: 0.8,
    });
  if (cuts && P.length > P0.length + (O.lo ? 0 : 2)) {
    O.dev(dep);
    O.loss(dep * 0.4);
  }
  if (O.lo && P === P0 && N <= N0 * 1.3) return false;
  spin(O, P, so);
}

function wound(O, P0) {
  const ys = P0.map((p) => p.y),
    rs = P0.map((p) => p.r),
    rr = (Math.max(...ys) - Math.min(...ys)) / 2,
    rc = (Math.max(...rs) + Math.min(...rs)) / 2,
    cy = Math.min(...ys) + rr;
  const pts = range(25, (i) => {
    const a = (i / 24) * TAU;
    return [Math.cos(a) * rc, cy, Math.sin(a) * rc];
  });
  cord(O, pts, rr * 1.05, { most: 70, plies: 3 });
}

function winding(O, P0, pitch, o = {}) {
  const a = P0[0].y,
    b = P0[P0.length - 1].y,
    R = rmaxOf(P0);
  const env = o.env || ((y) => radAt(P0, clamp(y, a + 1e-3, b - 1e-3)) ?? R);
  helix(O, R, a, b, pitch, {
    round: true,
    dep: pitch * (o.dep ?? 0.35),
    rad: env,
    n: o.n || (O.lo ? 10 : 18),
    tone: 1,
    cap: o.cap || 700,
  });
}

const flatO = (N, o) => ({ n: N, uv: 'flat', ...o });

const SPECIAL = {
  's.vessel'(O, c, P, q) {
    const k = (c.up.a[0] ?? 0) % 3,
      i = nth(c),
      N = O.lo ? 24 : 48;
    if (k === 2 && i === 0) {
      const Q = refine(
        read(
          [
            [33, 0, 0, 0.7],
            [35, 1, 0.5],
            [35.5, 5, 0.5],
            [37, 9],
            [41, 22],
            [42, 34],
            [41.5, 52],
            [40, 68],
            [36, 77],
            [30.5, 84],
            [31, 87],
            [33, 89.5, 0.8],
            [32.5, 92, 1],
            [29.5, 93, 0.8],
            [27, 91.5, 0.5],
            [26, 40, 0, 0.5],
            [0, 40, 0, 0.4],
          ],
          55,
        ),
        { round: 0, step: 5, kmax: O.lo ? 1 : 3 },
      );
      const F = [
        vcut(7, 2.4, 1.2),
        bead(60, 6, 1.4, O.lo),
        vcut(66, 2.4, 1.1),
        ...(O.lo
          ? []
          : [22, 34, 46].map((y) => ({
              y0: y - 5,
              y1: y + 5,
              rows: [
                [0, 0],
                [0.5, -0.35, 0.97],
                [1, 0],
              ],
            }))),
      ];
      spin(O, carve(O, Q, F), { n: N, rmax: 42 });
      O.dev(1.4);
      O.loss(0.4);
      return;
    }
    if (k === 1 && i === 0) {
      const Q = read(
        [
          [30, 0, 0, 0.7],
          [32, 0, 0.5],
          [33, 3, 0.5],
          [35.5, 5],
          [36.3, 12],
          [36.6, 40],
          [37, 80, 0.6],
          [36.4, 82.3, 0.8],
          [35.2, 82.5, 0.8],
          [34, 81.5, 0.5],
          [33, 10, 0, 0.6],
        ],
        55,
      );
      spin(
        O,
        carve(O, Q, [
          vcut(14, 2.5, 1),
          vcut(70, 2.5, 1),
          ...(O.lo
            ? []
            : [28, 42, 56].map((y) => ({
                y0: y - 6,
                y1: y + 6,
                rows: [
                  [0, 0],
                  [0.5, -0.35, 0.97],
                  [1, 0],
                ],
              }))),
        ]),
        { n: N, rmax: 37 },
      );
      O.dev(1);
      return;
    }
    if (k === 0 && i === 1) {
      reeds(
        O,
        read([
          [12, 38],
          [12.3, 39, 1],
          [12.3, 45.5, 1],
          [11.5, 46.5, 0.6],
        ]),
        { pitch: 2, dep: 0.6, mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
      );
      lathe(
        O,
        [
          [11.5, 46.5, 0.6],
          [5, 50],
          [4.6, 52, 0.6],
          [5.2, 53, 1],
          [4.4, 54, 0, 0.7],
          [4, 59.5, 1],
          [3.6, 60],
          [0, 60],
        ],
        O.lo ? 12 : 20,
      );
      return;
    }
    return false;
  },
  's.brushPot'(O, c, P, q) {
    const N = O.lo ? 24 : 48,
      painted = q.id === ID.cast;
    const Q = read(
      [
        [28, 0, 0, 0.7],
        [30, 2, 0.6],
        [30.2, 6],
        [30.4, 30],
        [30.8, 60],
        [31, 66],
        [32, 68, 0.8],
        [31.8, 70.3, 1],
        [30, 71, 0.8],
        [28.3, 70, 0.6],
        [27, 20, 0, 0.5],
        [0, 20, 0, 0.4],
      ],
      55,
    );
    spin(
      O,
      carve(
        O,
        Q,
        painted ? [vcut(10, 2.4, 1), vcut(61, 2.4, 1)] : [vcut(10, 2.4, 1), bead(58, 5, 1.1, O.lo), vcut(63, 2, 0.9)],
      ),
      { n: N, rmax: 31 },
    );
    O.dev(1);
  },
  's.loupe'(O, c, P, q) {
    const i = nth(c);
    if (q.id === ID.glaze && P.length > 8) {
      spin(
        O,
        carve(O, refine(P, { round: 0.3, step: 3, kmax: O.lo ? 1 : 3, fk: 1 }), [
          vcut(9, 1.4, 0.7),
          bead(13, 3.2, 0.7, O.lo),
          vcut(17, 1.4, 0.7),
          vcut(22.5, 1.2, 0.6),
        ]),
        { n: q.N, rmax: q.R },
      );
      O.dev(0.7);
      return;
    }
    if (isMetal(q.id) && (P.length === 3 || P.length === 5) && q.R > 10) {
      const r = q.R,
        a = P[0].y,
        b = P[P.length - 2].y,
        ri = P[P.length - 1].r;
      reeds(
        O,
        read([
          [r - 0.4, a],
          [r + 0.1, a + 0.5, 1],
          [r + 0.1, b - 0.5, 1],
          [r - 0.5, b, 0.8],
        ]),
        { pitch: 1.5, dep: 0.35, mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
      );
      lathe(
        O,
        [
          [r - 0.5, b, 0.8],
          [ri + 0.4, b, 0.6],
          [ri, b - 0.4, 0.4, 0.8],
          [ri, Math.min(a, b - 1.5), 0, 0.6],
        ],
        q.N,
      );
      return;
    }
    return false;
  },
  's.oilBottle'(O, c, P, q) {
    if (P.length >= 5 && q.R > 5 && q.R < 7 && q.L < 12 && q.y0 > 20) {
      const r = q.R,
        a = q.y0,
        b = q.yE;
      reeds(
        O,
        read([
          [r * 0.95, a],
          [r, a + 0.7, 1],
          [r, b - 0.8, 1],
          [r - 0.8, b, 0.6],
        ]),
        { pitch: 1.6, dep: 0.5, mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
      );
      lathe(
        O,
        [
          [r - 0.8, b, 0.6],
          [0, b],
        ],
        16,
      );
      return;
    }
    return false;
  },
  'h.press'(O, c, P, q) {
    if (q.id === ID.glaze && q.R > 15 && q.y0 >= 40) {
      reeds(
        O,
        read([
          [14, 40],
          [16.2, 43, 0.6],
          [16.2, 50, 0.6],
          [14.5, 50.6],
        ]),
        { count: O.lo ? 12 : 16, dep: 1.2, crest: 0.4, root: 0.1, mask: (p, j) => (j === 0 || j === 3 ? 0.2 : 1) },
      );
      lathe(
        O,
        [
          [0, 40],
          [14, 40],
        ],
        24,
      );
      lathe(
        O,
        [
          [14.5, 50.6],
          [6, 52],
        ],
        24,
      );
      return;
    }
    if (q.id === ID.metal && Math.abs(q.R - 7) < 0.1 && q.y0 < 1) {
      lathe(
        O,
        [
          [6, 0, 0.5],
          [7, 1, 1],
          [7, 64, 0.8],
          [6.6, 64.5, 0.3, 0.85],
          [7, 65, 0.8],
          [7, 99, 1],
          [6, 100, 0.9],
          [0, 100],
        ],
        q.N,
      );
      O.dev(2);
      return;
    }
    return false;
  },
  't.pocketWatch'(O, c, P, q) {
    const r = c.up.a[0] ?? 24,
      i = nth(c);
    if (i === 0) {
      cased(O, P, r, q.N, 4.2, 6.8, 7.9);
      return;
    }
    if (P.length === 5 && Math.abs(P[0].y - 7) < 1e-3 && P[4].r === 0) {
      crown(O, P);
      return;
    }
    return false;
  },
  'h.taggedWatch'(O, c, P, q) {
    const r = c.up.a[1] ?? 21,
      i = nth(c);
    if (i === 0) {
      cased(O, P, r, q.N, 4.0, 6.8, 7.9);
      return;
    }
    if (P.length === 5 && Math.abs(P[0].y - 7) < 1e-3 && P[4].r === 0) {
      crown(O, P);
      return;
    }
    return false;
  },
  'h.middle'(O, c, P, q) {
    const [r, , h = 7] = c.up.a;
    if (nth(c) === 0) {
      cased(O, P, r, q.N, h * 0.3, h * 0.7);
      return;
    }
    return false;
  },
  'h.bezel'(O, c, P, q) {
    const r = c.up.a[0],
      N = q.N,
      d = 0.3;
    lathe(
      O,
      [
        [r * 0.86, 0],
        [r * 0.99, 0],
      ],
      N,
      flatO(N),
    );
    reeds(
      O,
      read([
        [r * 0.99, 0],
        [r + 0.1, 0.3, 0.8],
        [r + 0.1, 1.5, 1],
        [r * 0.985, 1.8, 0.8],
      ]),
      { pitch: 2.2, dep: 0.5, uv: 'flat', crest: 0.3, mask: (p, j) => (j === 0 || j === 3 ? 0.2 : 1) },
    );
    const m = r * 0.94;
    lathe(
      O,
      O.lo
        ? [
            [r * 0.985, 1.8, 0.8],
            [r * 0.93, 2.8, 0.8],
            [r * 0.86, 2.4, 0.5],
            [r * 0.86, 0, 0, 0.7],
          ]
        : [
            [r * 0.985, 1.8, 0.8],
            [m + 0.4, 2.6, 0.8],
            [m, 2.75 - d, 0, 0.6, 0.75],
            [m - 0.4, 2.85, 0.8],
            [r * 0.875, 2.6, 0.6],
            [r * 0.86, 2.3, 0.5],
            [r * 0.86, 1.6, 0, 0.8],
            [r * 0.85, 1.5, 0.4, 0.8],
            [r * 0.86, 0, 0, 0.7],
          ],
      N,
      flatO(N, { crease: 40 }),
    );
    O.dev(0.4);
  },
  'h.back'(O, c, P, q) {
    if (nth(c) !== 1) return false;
    spin(
      O,
      refine(P, {
        round: 0,
        step: 3,
        kmax: 3,
        cuts: (a, b, i, L) => (i === 0 ? [[0.45, 0.35, 1.4]] : [[0.5, 0.3, 1.2]]),
        ck: 0.8,
      }),
      q.so,
    );
    O.dev(0.35);
  },
  'h.cover'(O, c, P, q) {
    const r = q.R;
    lathe(
      O,
      [
        [r, 0],
        [r, 0.6, 1],
        [r * 0.96, 0.8, 0.8],
        [r * 0.8, 0.8, 0.6],
        [r * 0.77, 0.55, 0, 0.7, 0.8],
        [r * 0.74, 0.8, 0.6],
        [r * 0.3, 0.8, 0.6],
        [r * 0.27, 0.95, 0.8],
        [r * 0.2, 0.95, 0.6],
        [r * 0.18, 0.4, 0, 0.4, 0.4],
        [0, 0.4, 0, 0.4, 0.4],
      ],
      q.N,
      flatO(q.N),
    );
    O.dev(0.3);
  },
  'h.barrel'(O, c, P, q) {
    const [r, open] = c.up.a,
      h = r * 0.42,
      i = nth(c),
      N = q.N,
      d = clamp(r * 0.03, 0.2, 0.5);
    if (i === 0 && open) {
      lathe(
        O,
        [
          [r * 0.9, 0],
          [r * 0.9, h * 0.5],
          [r * 0.9 - d, h * 0.58, 0, 0.6, 0.8],
          [r * 0.9, h * 0.66, 0.6],
          [r * 0.9, h - d, 1],
          [r * 0.9 - d, h, 0.8],
          [r * 0.78 + d, h, 0.8],
          [r * 0.78, h - d, 0.5, 0.9],
          [r * 0.78, h * 0.2, 0, 0.7],
          [0, h * 0.2, 0, 0.8],
        ],
        N,
        flatO(N),
      );
      O.dev(d);
      return;
    }
    if (i === 0) {
      lathe(
        O,
        [
          [r * 0.9, 0],
          [r * 0.9, h * 0.5],
          [r * 0.9 - d, h * 0.58, 0, 0.6, 0.8],
          [r * 0.9, h * 0.66, 0.6],
          [r * 0.9, h - d * 0.5, 1],
          [r * 0.88, h + 0.25, 0.8],
          [r * 0.83, h + 0.25, 0.6],
          [r * 0.82, h - 0.1, 0, 0.5, 0.7],
        ],
        N,
      );
      O.dev(d);
      return;
    }
    if (i === 1 && !open) {
      const y = h + 0.2;
      lathe(
        O,
        [
          [r * 0.83, y - d, 0, 0.6, 0.8],
          [r * 0.8, y, 0.8],
          [r * 0.55, y, 0.5],
          [r * 0.52, y - d, 0, 0.7, 0.8],
          [r * 0.49, y - d, 0, 0.7, 0.8],
          [r * 0.46, y + 0.1, 0.8],
          [0, y + 0.1],
        ],
        N,
        flatO(N),
      );
      O.dev(d);
      return;
    }
    return false;
  },
  't.barrel'(O, c, P, q) {
    const r = c.up.a[0] ?? 8,
      h = r * 0.38,
      i = nth(c),
      N = q.N,
      d = clamp(r * 0.025, 0.15, 0.5),
      y = h - 0.2;
    if (i === 0) {
      lathe(
        O,
        [
          [r * 0.9, 0],
          [r * 0.9, h * 0.5],
          [r * 0.9 - d, h * 0.56, 0, 0.6, 0.8],
          [r * 0.9, h * 0.62, 0.6],
          [r * 0.9, h - d * 0.5, 1],
          [r * 0.9 - d * 1.5, h + 0.2, 0.8],
          [r * 0.8 + d, h + 0.2, 0.6],
          [r * 0.8, h + 0.2 - d, 0.5],
          [r * 0.8, h - 0.2 - d, 0, 0.5, 0.7],
        ],
        N,
      );
      O.dev(d);
      return;
    }
    if (i === 1) {
      lathe(
        O,
        [
          [r * 0.8, y - d, 0, 0.6, 0.8],
          [r * 0.77, y, 0.8],
          [r * 0.45, y, 0.5],
          [r * 0.43, y - d, 0, 0.7, 0.8],
          [r * 0.4, y - d, 0, 0.7, 0.8],
          [r * 0.38, y + 0.1, 0.8],
          [0, y + 0.1],
        ],
        N,
        flatO(N),
      );
      O.dev(d);
      return;
    }
    return false;
  },
  'h.binding'(O, c, P) {
    const [r, y0, y1, , tape] = c.up.a;
    if (tape) {
      const k = Math.max(2, Math.round((y1 - y0) / 3)),
        Q = [];
      for (let i = 0; i <= k; i++) {
        const y = mix(y0, y1, i / k);
        Q.push([r + 0.3, y, 0, 0.75, 0.85]);
        if (i < k) Q.push([r + 0.5, y + ((y1 - y0) / k) * 0.8, 0.3, 1, 1.05]);
      }
      lathe(O, Q, O.lo ? 10 : 16, { crease: 50 });
      O.dev(0.25);
      return;
    }
    winding(O, P, 1.3, { env: () => r + 0.3, n: O.lo ? 10 : r > 8 ? 24 : 14 });
  },
  'h.strap'(O, c) {
    head(O, 1.4, 0, 0.8, { n: 12 });
    O.dev(0.4);
  },
  'h.head'(O, c, P, q) {
    head(O, q.R, 0, q.R * 0.55);
    O.dev(q.R * 0.3);
  },
  'h.punch'(O, c, P, q) {
    const [L, r, kind] = c.up.a,
      tip = kind % 4,
      n = O.lo ? 8 : 14,
      y = L * 0.72;
    const g = (t, d = 0.3) => [
      [r, t - 0.4, 0.6],
      [r - d, t, 0, 0.8, 0.9],
      [r, t + 0.4, 0.6],
    ];
    const body = O.lo
      ? [
          [r, 0],
          [r, y, 0.4],
        ]
      : [[r, 0, 0, 0.5], ...g(L * 0.6, 0.15), [r, y, 0.6]];
    const end = [
      [
        [r * 0.8, L * 0.78],
        [r * 0.55, L * 0.82],
        [r * 0.45, L * 0.86],
        [r * 0.42, L - 0.15, 1],
        [r * 0.36, L, 0.8],
        [r * 0.15, L],
        [0, L - 0.3, 0, 0.4, 0.5],
      ],
      [
        [r * 0.75, L * 0.79],
        [r * 0.7, L * 0.81],
        [r * 0.7, L - 0.2, 1],
        [r * 0.62, L, 0.8],
        [r * 0.4, L, 0.5],
        [r * 0.35, L - 0.2, 0, 0.6, 0.6],
        [r * 0.35, L - 1.2, 0, 0.3, 0.3],
        [0, L - 1.2, 0, 0.3, 0.3],
      ],
      [
        [r * 1.02, L * 0.8],
        [r * 1.25, L * 0.9, 0.8],
        [r * 1.25, L * 0.94],
        [r * 1.15, L * 0.95, 0, 0.6],
        [r * 1.25, L * 0.96],
        [r * 1.25, L - 0.3, 1],
        [r * 1.1, L, 0.8],
        [r * 0.5, L],
        [r * 0.4, L - 0.25, 0, 0.7],
        [0, L - 0.25, 0, 0.8],
      ],
      [
        [r * 0.75, L * 0.8],
        [r * 0.45, L * 0.9],
        [0.3, L, 0.8],
        [0, L],
      ],
    ][tip];
    lathe(O, [...body, ...(O.lo ? q.prof.slice(2) : end)], n, { crease: 50 });
    O.dev(0.4);
  },
  'h.collets'(O, c, P, q) {
    if (q.R > 10) return false;
    const b = P[P.length - 1].r,
      n = O.lo ? 12 : 24;
    lathe(
      O,
      [
        [4, 0],
        [4, 5.5],
        [3.6, 5.8, 0, 0.6, 0.8],
        [4, 6.2],
      ],
      n,
    );
    split3(
      O,
      read([
        [4, 6.2],
        [6, 12, 1],
        [6, 14, 1],
        [4.5, 16, 0.6],
        [b, 16, 0.4],
      ]),
      3,
      0.7,
      1.2,
      { mask: (p, j) => (j === 0 ? 0.05 : 1) },
    );
    O.with(DARK, () =>
      lathe(
        O,
        [
          [b, 16],
          [b, 14.5],
          [0, 14.5],
        ],
        12,
      ),
    );
    for (const h of O.holesOn(16, (x, z) => Math.hypot(x, z) < 0.5, 0.5)) h.ref.done = true;
    O.dev(1.2);
    O.loss(0.3);
  },
  'h.partsTins'(O, c, P, q) {
    if (P.length === 2) {
      lathe(
        O,
        [
          [17.6, 11, 0.6],
          [15.5, 11, 0.6],
          [14.8, 10.5, 0, 0.7, 0.8],
          [13.5, 10.5, 0, 0.75, 0.85],
          [12.8, 11, 0.6],
          [0, 11],
        ],
        q.N,
        flatO(q.N),
      );
      O.dev(0.5);
      return;
    }
    lathe(
      O,
      [
        [17, 0],
        [17.5, 1],
        [17.5, 6.6],
        [17.2, 7, 0, 0.5, 0.7],
      ],
      q.N,
    );
    reeds(
      O,
      read([
        [17.2, 7],
        [18.4, 7.4, 1],
        [18.4, 10.3, 1],
        [17.5, 11, 0.6],
      ]),
      { pitch: 2.2, dep: 0.45, most: O.lo ? 32 : 52, mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
    );
  },
  'x.stakingSet'(O, c, P, q) {
    if (P.length !== 6 || Math.abs(q.yE - 38) > 0.01) return false;
    const i = nth(c) % 4,
      n = O.lo ? 10 : 16,
      r = 2.4;
    O.s = { ...O.s, x: O.s.x + 0.05, c: O.s.c.map((v) => v * 1.3) };
    const g = (y) => [
      [r, y - 0.45, 0.5],
      [r - 0.25, y, 0.3, 0.9, 0.95],
      [r, y + 0.45, 0.5],
    ];
    lathe(
      O,
      O.lo
        ? [
            [r, 5, 0, 0.6],
            [r, 30, 0.5],
          ]
        : [[r, 5, 0, 0.6], [r, 12, 0.3], ...g(20), ...g(23), [r, 30, 0.5]],
      n,
    );
    reeds(
      O,
      read([
        [r, 30, 0.5],
        [2.9, 31, 1],
        [2.9, 35.5, 1],
        [2.5, 36.4, 0.6],
      ]),
      {
        count: O.lo ? 8 : 12,
        dep: 0.35,
        crest: 0.3,
        tilt: 0.35,
        occ: 0.08,
        tone: 1.1,
        mask: (p, j) => (j === 0 || j === 3 ? 0.2 : 1),
      },
    );
    const tip = [
      [
        [2.5, 36.4, 0.6],
        [2, 37.5, 0.3],
        [1.1, 38],
        [0, 38.2],
      ],
      [
        [2.5, 36.4, 0.6],
        [2.2, 37.4, 0.4],
        [1.6, 38],
        [1, 37.9, 0, 0.8, 0.85],
        [0.8, 37.2, 0, 0.6, 0.7],
        [0, 37.2, 0, 0.6, 0.7],
      ],
      [
        [2.5, 36.4, 0.6],
        [1.5, 37, 0.3],
        [1.2, 38.6, 0.4],
        [0.8, 39.2],
        [0, 39.4],
      ],
      [
        [2.5, 36.4, 0.6],
        [2.6, 37, 0.6],
        [2.1, 37.7, 0.3],
        [1.2, 38.1],
        [0, 38.3],
      ],
    ][i];
    lathe(O, tip, n, { crease: 50 });
    O.dev(0.6);
  },
  'x.stakingTool'(O, c, P, q) {
    const i = nth(c);
    if (i === 0) {
      lathe(
        O,
        [
          [30, 0, 0, 0.6],
          [31, 1.5, 1],
          [31, 5, 0.6],
          [30, 5.6, 0, 0.6, 0.8],
          [31, 6.2, 0.8],
          [31, 9.5, 1],
          [30.4, 10.8, 0.8],
          [28.5, 12.6, 0.6],
          [27, 13, 0.5],
          [25, 13, 0.5],
          [24.3, 12.4, 0, 0.7, 0.8],
          [23.6, 13, 0.5],
          [0, 13],
        ],
        q.N,
      );
      O.dev(1);
      return;
    }
    if (i === 1) {
      const holes = O.holesOn(5, (x, z, r) => Math.hypot(x, z) + r < 19);
      reeds(
        O,
        read([
          [19.4, 0],
          [20.1, 0.6, 1],
          [20.1, 4.2, 1],
          [19.4, 5, 0.6],
        ]),
        { pitch: 2, dep: 0.5, uv: 'flat', mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
      );
      const hn = O.lo ? 10 : 14,
        F = fill(
          circle(19.4, 48),
          holes.map((h) => ({ ...h, n: hn })),
        );
      cap(O, F, 5, 1, 1, 0.3);
      for (const h of F.holes) {
        bore(O, h.x, 5, h.z, h.r, 4, { n: hn });
        h.ref.done = true;
      }
      O.dev(1.5);
      return;
    }
    if (i === 2) {
      lathe(
        O,
        [
          [2.4, 78],
          [7.2, 78, 0.5],
          [8, 78.8, 1],
          [8, 82, 0.6],
          [7.5, 82.6, 0.3, 0.85, 0.95],
          [8, 83.2, 0.8],
          [8, 103, 0.6],
          [7.5, 103.6, 0.3, 0.85, 0.95],
          [8, 104.2, 0.8],
          [8, 107.2, 1],
          [7.2, 108, 0.5],
        ],
        q.N,
      );
      O.dev(0.7);
      return;
    }
    if (i === 3) {
      lathe(
        O,
        [
          [0, 40],
          [1.5, 44],
          [2.4, 50, 0.2],
          [2.4, 70, 0.4],
          [2.15, 70.4, 0.2, 0.85],
          [2.4, 70.8, 0.5],
          [2.4, 127, 0.6],
          [3, 128],
          [3.6, 129, 1],
          [3.6, 131],
          [3.2, 131.5, 0, 0.6, 0.8],
          [3.6, 132, 1],
          [3.6, 134, 1],
          [2.6, 135, 0.6],
          [0, 135.3],
        ],
        O.lo ? 10 : 16,
      );
      O.dev(0.4);
      return;
    }
    return false;
  },
  'x.latheMachine'(O, c, P, q) {
    const i = nth(c),
      N = Math.max(q.N, O.lo ? 20 : 40),
      lo = O.lo;
    if (i === 0) {
      const Q = [
        [50, 0, 0, 0.6],
        [51, 2, 0.6],
        [51, 5, 0.8],
        [49.5, 6.5, 0.8],
        [47, 7, 0.2, 0.8],
        [46, 10],
        [40, 13.5],
        [32, 16],
        [26, 18.5, 0, 0.9],
        [24, 21],
        [26.5, 22.5, 0.8],
        [26.5, 25.5, 0.8],
        [22.5, 27.5, 0, 0.6, 0.8],
        [20, 36],
        [18.5, 47],
        [19, 51, 0, 0.7],
        [22.5, 53, 0.8],
        [22.5, 56.5, 0.8],
        [19.5, 58, 0, 0.6, 0.8],
        [22, 62, 0.5],
        [0, 64],
      ];
      spin(O, lo ? read(Q, 40) : refine(read(Q, 40), { round: 0.6, step: 4, kmax: 3, fk: 2 }), { n: N, rmax: 51 });
      O.dev(2);
      O.loss(0.5);
      return;
    }
    if (i === 1) {
      lathe(
        O,
        [
          [0, 0],
          [6, 0, 0, 0.6, 0.7],
          [7, 0.8, 0, 0.6],
          [8, 0, 0.6],
          [12, 0, 0.5],
          [13, 1.5, 0.8],
          [13, 318, 0.8],
          [12, 320, 0.8],
          [8, 320, 0.6],
          [7, 319, 0, 0.6],
          [6, 320, 0, 0.6, 0.7],
          [0, 320, 0, 0.6, 0.7],
        ],
        N,
      );
      return;
    }
    if (q.id === ID.cast && P.length === 6) {
      const r = q.R,
        a = q.y0,
        b = q.yE,
        l = b - a;
      lathe(
        O,
        [
          [0, a],
          [r - 2, a, 0.5],
          [r, a + 2, 1],
          [r, a + l * 0.3, 0.6],
          [r - 1.5, a + l * 0.34, 0, 0.6, 0.8],
          [r - 1.5, b - l * 0.34, 0, 0.7, 0.85],
          [r, b - l * 0.3, 0.6],
          [r, b - 2, 1],
          [r - 2, b, 0.5],
          [0, b],
        ],
        N,
        { crease: 30 },
      );
      O.dev(1);
      return;
    }
    if (P.length > 15) {
      const Q = P.map((p) => ({ ...p }));
      const A = Q[0],
        B = Q[Q.length - 1];
      const face = (r0, r1, y, s, rev) => {
        const m0 = mix(r0, r1, 0.3),
          m1 = mix(r0, r1, 0.75);
        const f = [
          [m0, y, 0.5],
          [m0 + 1.2, y - s * 4, 0, 0.55, 0.75],
          [m1 - 1.2, y - s * 4, 0, 0.55, 0.75],
          [m1, y, 0.6],
        ];
        return rev ? f.reverse() : f;
      };
      const mid = q.prof.slice(1, -1).map((p) => p.slice(0, 4));
      const full = read(
        [
          [A.r, A.y, 0, 0.7],
          ...face(A.r, mid[0][0], A.y, -1),
          ...mid,
          ...face(B.r, mid[mid.length - 1][0], B.y, 1, true),
          [B.r, B.y, 0, 0.7],
        ],
        30,
      );
      spin(O, lo ? full : refine(full, { round: 0.7, step: 1e9, fk: 2 }), { n: lo ? 24 : 56, rmax: q.R });
      O.dev(3);
      O.loss(0.5);
      return;
    }
    if (P.length === 5 && Math.abs(q.y0 - 46) < 0.01) {
      lathe(
        O,
        [
          [13, 46],
          [13.4, 47, 1],
          [13.4, 48.5, 1],
          [12.6, 49],
        ],
        N,
      );
      helix(O, 13.2, 49, 54, 1.6, { n: lo ? 12 : 24 });
      split3(
        O,
        read([
          [12.6, 54, 0.6],
          [8, 63],
          [4, 67, 0.6],
          [1.5, 67],
        ]),
        3,
        1.2,
        1.8,
        { mask: (p, j) => (j === 0 ? 0.1 : 1) },
      );
      O.dev(1.2);
      return;
    }
    if (P.length === 2 && Math.abs(q.y0 + 78) < 0.01) {
      lathe(
        O,
        [
          [0, -78.5],
          [4, -78.5, 0.6],
          [4.8, -77.6, 0, 0.6, 0.8],
          [7.5, -77.6, 0, 0.7, 0.85],
          [8.3, -78.2, 0.8],
          [10.4, -78, 0.6],
        ],
        N,
      );
      O.dev(0.8);
      return;
    }
    if (P.length === 2 && Math.abs(q.y0 - 58) < 0.01) {
      lathe(
        O,
        [
          [8.5, 58, 0.6],
          [7.4, 58.2, 0.8],
          [6.8, 57.5, 0, 0.7, 0.85],
          [3.6, 57.5, 0, 0.7, 0.85],
          [3, 58.6, 0.8],
          [0, 58.8],
        ],
        N,
      );
      O.dev(0.8);
      return;
    }
    if (P.length === 3 && Math.abs(q.y0 + 76) < 0.01) {
      lathe(
        O,
        [
          [0, -76],
          [5.5, -62, 0.6],
          [5.5, -60],
          [5, -59.5, 0, 0.6],
          [5.5, -59, 0.6],
          [5.5, 36, 0.6],
          [5, 36.5],
        ],
        lo ? 12 : 20,
      );
      helix(O, 5.6, 36.5, 50, 1.8, { n: lo ? 10 : 16 });
      O.dev(0.9);
      return;
    }
    if (q.id === ID.glaze && P.length === 6) {
      spin(
        O,
        refine(
          read(
            [
              [2.2, 0],
              [2, 3],
              [2.9, 8],
              [2.7, 11],
              [1.5, 12.2],
              [0, 12.4],
            ],
            70,
          ),
          { round: 0, step: 2, kmax: 3 },
        ),
        { n: lo ? 10 : 16 },
      );
      O.dev(0.6);
      return;
    }
    return false;
  },
  'x.cabinet'(O, c, P, q) {
    const n = O.lo ? 10 : 14;
    lathe(
      O,
      O.lo
        ? [
            [5.5, 0],
            [5, 1, 0.8],
            [2.5, 2.5, 0, 0.7],
            [2.5, 6, 0, 0.8],
            [6, 9, 1],
            [5.5, 11.5, 0.6],
            [0, 13],
          ]
        : [
            [5.6, 0, 0, 0.7],
            [5.6, 0.8, 1],
            [4.8, 1.4, 0.6],
            [3.2, 1.8, 0, 0.7, 0.85],
            [2.4, 3.5, 0, 0.75],
            [2.4, 5, 0, 0.8],
            [3.2, 5.6, 0.8],
            [2.8, 6.3, 0, 0.7],
            [5, 7.8],
            [6, 9, 1],
            [6, 10, 1],
            [5.4, 10.5, 0, 0.7, 0.85],
            [5.4, 11.4, 0.8],
            [4, 12.5, 0.5],
            [2, 12.9],
            [0, 13],
          ],
      n,
      { crease: 50 },
    );
    O.dev(0.8);
    O.loss(0.3);
  },
  'g.under'(O, c, P, q) {
    const n = O.lo ? 12 : 20;
    if (q.R < 9) return false;
    lathe(
      O,
      [
        [11, 0, 0, 0.7],
        [11, 1.5, 1],
        [9, 2.5, 0.5],
        [5.5, 4, 0, 0.7, 0.85],
        [4.8, 8, 0, 0.8],
        [6.5, 9, 0.8],
        [6, 10, 0, 0.8],
        [10, 12],
        [11, 13.5, 1],
        [10, 14.5, 0, 0.7, 0.85],
        [10.2, 15.5, 0.8],
        [8, 17.2, 0.5],
        [0, 18],
      ],
      n,
      { crease: 50 },
    );
    O.dev(2);
  },
  'x.bottle'(O, c, P, q) {
    const [r = 16, h = 70] = c.up.a;
    if (q.id === ID.glaze && nth(c) === 1) {
      const R = r * 0.48;
      reeds(
        O,
        read([
          [R * 0.95, h - 6],
          [R * 1.02, h - 5, 1],
          [R * 1.02, h + 6.8, 1],
          [R - 1, h + 8, 0.6],
        ]),
        { pitch: 1.8, dep: 0.6, mask: (p, j) => (j === 0 || j === 3 ? 0 : 1) },
      );
      lathe(
        O,
        [
          [R - 1, h + 8, 0.6],
          [R * 0.6, h + 8],
          [R * 0.55, h + 7.5, 0, 0.7],
          [0, h + 7.5],
        ],
        O.lo ? 12 : 20,
      );
      return;
    }
    if (nth(c) === 0) {
      const Q = [
        [r - 2, 0],
        [r - 0.4, 1],
        [r + 0.3, 3, 0.5],
        [r + 0.3, 5],
        [r, 6.5],
        [r, h * 0.57],
        [r + 0.35, h * 0.585, 0.4],
        [r, h * 0.62],
        [r * 0.93, h * 0.69],
        [r * 0.8, h * 0.74],
        [r * 0.58, h * 0.79],
        [r * 0.4, h * 0.82],
        [r * 0.38, h * 0.9],
        [r * 0.46, h * 0.915, 0.6],
        [r * 0.46, h * 0.94, 0.6],
        [r * 0.39, h * 0.955],
        [r * 0.45, h * 0.98, 0.6],
        [r * 0.45, h, 0.6],
        [0, h],
      ];
      spin(O, O.lo ? read(Q, 45) : refine(read(Q, 45), { round: 0, step: 3, kmax: 2 }), { n: O.lo ? 16 : 28, rmax: r });
      O.dev(0.6);
      return;
    }
    return false;
  },
  'x.dish'(O, c, P, q) {
    const [r = 16, h = 6, , kind = 'glaze'] = c.up.a,
      f = h * 0.25;
    if (kind === 'wood') {
      const Q = read(
        [
          [r * 0.7, 0, 0, 0.7],
          [r * 0.78, 0, 0.5],
          [r * 0.8, h * 0.15],
          [r * 0.9, h * 0.45],
          [r * 0.97, h * 0.75],
          [r, h * 0.9, 0.8],
          [r * 0.985, h, 1],
          [r * 0.94, h + 0.2, 0.8],
          [r * 0.9, h * 0.97, 0.6],
          [r * 0.83, h * 0.65],
          [r * 0.75, h * 0.35, 0, 0.8],
          [r * 0.6, f, 0, 0.85],
          [0, f, 0, 0.95],
        ],
        60,
      );
      spin(
        O,
        carve(O, refine(Q, { round: 0, step: 2.5, kmax: 3 }), [vcut(h * 0.55, 1.2, 0.6), vcut(h * 0.72, 1, 0.5)]),
        { n: q.N, rmax: r },
      );
      O.dev(0.6);
      return;
    }
    if (kind === 'metal') {
      const l = clamp(r * 0.045, 0.5, 1);
      const roll = range(O.lo ? 4 : 7, (i) => {
        const a = -1.5 + (i / (O.lo ? 3 : 6)) * 4.6;
        return [r - l + l * Math.cos(a), h - l + l * Math.sin(a), 0.9];
      });
      spin(
        O,
        refine(
          read(
            [
              [r * 0.8, 0],
              [r * 0.92, h * 0.2],
              [r * 0.96, h * 0.5],
              ...roll,
              [r * 0.9, h * 0.65, 0, 0.9],
              [r * 0.86, h * 0.4, 0, 0.8],
              [r * 0.72, f, 0, 0.85],
              [0, f, 0, 0.95],
            ],
            70,
          ),
          { round: 0, step: 3, kmax: O.lo ? 1 : 3 },
        ),
        flatO(q.N, { rmax: r }),
      );
      O.dev(l);
      return;
    }
    return false;
  },
  'x.roundTray'(O, c, P, q) {
    const [R = 62, H = 12] = c.up.a,
      rin = R - 7;
    const Q = read(
      [
        [R - 3, 0, 0, 0.6],
        [R - 0.5, 1.2, 0.3, 0.8],
        [R + 0.3, H * 0.3],
        [R + 0.5, H * 0.55],
        [R + 0.2, H - 2.5, 0.6],
        [R - 0.8, H - 0.7, 1],
        [R - 2.2, H, 1],
        [rin, H, 0.4],
      ],
      60,
    );
    spin(
      O,
      carve(O, refine(Q, { round: 0, step: 2, kmax: 3 }), [cove(H * 0.42, 2.4, 0.9, O.lo), vcut(H * 0.68, 1.2, 0.6)]),
      flatO(O.lo ? 48 : 96, { rmax: R }),
    );
    O.dev(0.9);
  },
  'x.toolRoll'(O, c, P, q) {
    const D = 150,
      n = O.lo ? 16 : 28;
    lathe(
      O,
      [
        [12, 0],
        [13.5, 1.5],
        [14, 4],
        [14.2, D * 0.3],
        [13.8, D * 0.6],
        [14, D - 4],
        [13.5, D - 1.5],
        [12, D],
      ],
      n,
      { crease: 70 },
    );
    for (const s of [0, 1])
      O.at(s ? T(0, D, 0) : mm(T(0, 0, 0), RX(180)), () => {
        const k = O.lo ? 40 : 90,
          turns = 5;
        let prev = null;
        for (let i = 0; i <= k; i++) {
          const t = i / k,
            a = t * turns * TAU,
            r = 2 + 10.5 * t,
            w = 10.5 / turns,
            ca = Math.cos(a),
            sa = Math.sin(a),
            y = -2 * (1 - t);
          const cur = [
            [r - w * 0.5, y - 1.2, -0.8, 0.5, 0.7],
            [r, y + 0.3, 0, 1, 1.05],
            [r + w * 0.5, y - 1.2, 0.8, 0.5, 0.7],
          ].map(([rr, yy, nn, ao, kk]) => O.v(ca * rr, yy, sa * rr, ca * nn, 1, sa * nn, t * 200, rr, 0, ao, kk));
          O.strip(prev, cur);
          prev = cur;
        }
        lathe(
          O,
          [
            [12.5, -1.5, 0, 0.5, 0.7],
            [0, -3, 0, 0.4, 0.6],
          ],
          16,
        );
      });
    O.dev(1.5);
    O.loss(0.5);
  },
  'f.spool'(O, c, P, q) {
    const [r, h, , fill = 0.8] = c.up.a,
      f = h * 0.12,
      core = r * 0.42,
      wr = mix(core, r * 0.92, fill);
    if (q.id === ID.weave) {
      const a = f * 1.3,
        b = h - f * 1.3;
      winding(O, P, 1.1, {
        env: (y) => wr * (0.93 + 0.07 * Math.sqrt(Math.max(0, Math.sin(((y - a) / (b - a)) * Math.PI)))) + 0.25,
        n: O.lo ? 12 : 24,
        dep: 0.25,
        cap: 600,
      });
      return;
    }
    if (q.id === ID.wood) {
      const topF = nth(c) === 1,
        n = O.lo ? 14 : 28;
      let Q = [
        [r * 0.2, f * 0.8, 0, 0.4, 0.5],
        [r * 0.2, 0.3, 0.3, 0.7],
        [r * 0.25, 0, 0.6],
        [r - 0.6, 0, 0.6],
        [r, 0.6, 1],
        [r, f * 0.45, 0.6],
        [r - 0.5, f * 0.55, 0, 0.7, 0.8],
        [r, f * 0.65, 0.6],
        [r, f - 0.5, 1],
        [r - 0.5, f, 0.8],
        [core, f * 1.5, 0, 0.7],
      ];
      if (topF) Q = Q.map((p) => [p[0], h - p[1], ...p.slice(2)]).reverse();
      lathe(O, Q, n);
      O.dev(0.5);
      return;
    }
    return false;
  },
  'f.sticks'(O, c, P, q) {
    winding(O, P, 1.5, { env: () => q.R, n: O.lo ? 10 : 16 });
  },
  'f.twineBall'(O, c, P, q) {
    if (P[0].r !== 0) return false;
    const r = c.up.a[0],
      tr = r * (O.lo ? 0.08 : 0.055),
      m = O.lo ? 3 : 4;
    const course = (rc, o, n, tone) => {
      const rr = Math.sqrt(Math.max(1, rc * rc - o * o));
      lathe(
        O,
        range(m + 1, (i) => {
          const a = -1.6 + (3.2 * i) / m;
          return [
            rr + tr * Math.cos(a),
            o + tr * Math.sin(a),
            0,
            0.75 + 0.25 * Math.max(0, Math.cos(a)),
            tone + 0.1 * Math.cos(a),
          ];
        }),
        n,
        { crease: 80 },
      );
    };
    O.at(SC(1, 0.9, 1), () => {
      O.at(mm(RY(30), RX(60)), () => {
        const rc = r * 0.9,
          k = Math.floor((rc * 1.9) / (tr * 1.9));
        for (let j = 0; j <= k; j++) course(rc, mix(-0.95, 0.95, j / k) * rc, O.lo ? 14 : 28, 1.2);
      });
      for (let b = 0; b < 3; b++)
        O.at(mm(RY(b * 70 + 100), RX([40, 85, 15][b])), () => {
          const per = O.lo ? 3 : 4;
          for (let j = 0; j < per; j++)
            course(r * 0.9 + tr * (1.5 + b * 0.5) - tr * 0.6, (j - (per - 1) / 2) * tr * 1.9, O.lo ? 16 : 32, 1.4);
        });
    });
    O.dev(1.2);
  },
  's.brushUp'(O, c, P, q) {
    if (q.id === ID.weave) {
      winding(O, P, 1.4, { env: () => q.R, n: O.lo ? 8 : 12 });
      return;
    }
    if (isMetal(q.id) && P.length === 2) {
      const a = P[0],
        b = P[1],
        at = (t, d = 0) => [
          mix(a.r, b.r, t) + d,
          mix(a.y, b.y, t),
          mix(a.e, b.e, t),
          d < 0 ? 0.85 : 1,
          d < 0 ? 0.92 : 1.06,
        ];
      lathe(
        O,
        [
          at(0),
          at(0.2, 0, 0.3),
          at(0.24, -0.3),
          at(0.28, 0, 0.3),
          at(0.36, 0, 0.3),
          at(0.4, -0.3),
          at(0.44, 0, 0.3),
          at(1, 0, 1),
        ],
        O.lo ? 12 : 20,
        { crease: 30 },
      );
      O.dev(0.45);
      return;
    }
    return false;
  },
  's.tin'(O, c, P, q) {
    const r = c.up.a[1] ?? 28;
    if (q.id === ID.cast && P.length === 6 && Math.abs(P[0].r - (r + 1)) < 0.01) {
      const lh = P[2].y,
        rr = r + 1;
      spin(
        O,
        read(
          [
            [rr - 0.4, 0, 0.5],
            [rr + 0.4, 0.5, 1],
            [rr + 0.4, 1.1, 1],
            [rr, 1.6, 0.3, 0.8],
            [rr, lh - 1.2, 1],
            [rr - 0.4, lh - 0.3, 1],
            [r, lh, 0.8],
            [r * 0.8, lh],
            [r * 0.78, lh + 0.5, 0.6],
            [r * 0.75, lh + 0.8, 0.5],
            [0, lh + 0.8],
          ],
          50,
        ),
        { n: q.N, rmax: rr },
      );
      O.dev(0.5);
      return;
    }
    if (isMetal(q.id) && P.length === 4 && Math.abs(P[0].r - r) < 0.01) {
      const h = P[0].y;
      lathe(
        O,
        [
          [r, h - 0.8],
          [r + 0.4, h - 0.3, 1],
          [r, h + 0.2, 1],
          [r - 0.7, h + 0.1, 0.8],
          [r - 1, h - 0.5, 0.3, 0.9],
          [r - 1, 2.5, 0, 0.6],
          [r - 2, 1.5, 0, 0.65],
          [0, 1.5, 0, 0.75],
        ],
        q.N,
        { crease: 60 },
      );
      O.dev(0.4);
      return;
    }
    return false;
  },
  's.gearNest'(O, c, P, q) {
    if (isMetal(q.id) && P.length === 4) {
      const r = P[0].r,
        h = P[0].y;
      lathe(
        O,
        [
          [r, h - 0.8],
          [r + 0.4, h - 0.3, 1],
          [r, h + 0.2, 1],
          [r - 0.7, h + 0.1, 0.8],
          [r - 1, h - 0.5, 0.3, 0.9],
          [r - 1, 2.5, 0, 0.6],
          [r - 2, 1.5, 0, 0.65],
          [0, 1.5, 0, 0.75],
        ],
        q.N,
        { crease: 60 },
      );
      O.dev(0.4);
      return;
    }
    return false;
  },
  't.driverUp'(O, c, P, q) {
    const i = nth(c);
    if (i === 1) {
      helix(O, q.R, 4, 8.2, 0.9, { n: O.lo ? 8 : 12 });
      return;
    }
    if (i === 3) {
      const r = q.R / 1.04;
      lathe(
        O,
        [
          [r * 0.98, 11, 0, 0.7],
          [r * 1.05, 11.6, 0.5],
          [r * 1.05, 13.3],
          [r * 0.95, 13.7, 0, 0.6, 0.8],
          [r * 1.05, 14.1],
          [r * 1.05, 15.8, 0.5],
          [r * 0.98, 16.4, 0, 0.7],
        ],
        O.lo ? 10 : 18,
        { crease: 50 },
      );
      O.dev(0.3);
      return;
    }
    return false;
  },
  't.handle'(O, c, P, q) {
    if (!isMetal(q.id) || P.length < 8) return false;
    const a = P[3],
      b = P[4],
      l = b.y - a.y;
    if (l < 4) return false;
    const g = (t) => {
      const y = a.y + l * t,
        r = mix(a.r, b.r, t);
      return [
        [r, y - 0.45, 0.6],
        [r - 0.2, y, 0, 0.8, 0.9],
        [r, y + 0.45, 0.6],
      ];
    };
    const Q = [...q.prof.slice(0, 4), ...g(0.3), ...(O.lo ? [] : g(0.55)), ...q.prof.slice(4)];
    lathe(O, Q, O.lo ? 10 : 18);
    O.dev(0.4);
  },
  'h.oilerCup'(O, c, P, q) {
    const Q = refine(P, { round: 0.4, step: 4, kmax: O.lo ? 1 : 3, fk: 1 });
    spin(O, carve(O, Q, [vcut(3.5, 1.2, 0.6), vcut(9.5, 1.4, 0.7)]), { n: q.N, rmax: q.R });
    O.dev(0.7);
  },
  'x.poisingTool'(O, c, P, q) {
    if (nth(c) !== 0) return false;
    spin(
      O,
      carve(O, refine(P, { round: 0.4, step: 3, kmax: O.lo ? 1 : 3, fk: 1 }), [
        vcut(5, 1.8, 0.8),
        bead(18, 5, 1, O.lo),
      ]),
      { n: q.N, rmax: q.R },
    );
    O.dev(0.9);
  },
  't.wheel'(O, c, P, q) {
    if (P.length === 7 && isRadial(q.id)) {
      const r = c.up.a[0],
        ri = P[0].r,
        ro = P[1].r,
        y1 = P[3].y,
        b = clamp(y1 * 0.3, 0.12, 0.5);
      if (ro - ri > 1.5 && r > 6) {
        lathe(
          O,
          [
            [ro, 0, 0, 0.7],
            [ro, y1 - b, 1],
            [ro - b, y1, 0.8],
            [(ro + ri) / 2 + 0.2, y1, 0.5],
            [(ro + ri) / 2, y1 - b * 0.6, 0, 0.7, 0.8],
            [(ro + ri) / 2 - 0.2, y1, 0.5],
            [ri + b, y1, 0.8],
            [ri, y1 - b, 0.6],
            [ri, 0, 0, 0.6],
          ],
          O.lo ? 12 : 24,
          flatO(0),
        );
        return;
      }
    }
    return false;
  },
};
