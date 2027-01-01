//
//
//

export const VERSION = 3;
export const HULL = {
  x0: -26,
  x1: 26,
  r: 4.5,
  noseX: 12.4,
  noseArc: 24.8,
  tipR: 0.8,
  ring: 1.83,
  tileFrom: 85,
  tileTo: 275,
};
const D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

//
const RHO = HULL.noseArc,
  CAP = HULL.tipR,
  DC = Math.sqrt((RHO - CAP) ** 2 - (RHO - HULL.r) ** 2);
const NX = HULL.x1 - (DC + CAP),
  CAPX = NX + DC,
  JOINX = NX + (DC * RHO) / (RHO - CAP);
/*                      */
export const TIP = HULL.x1;
export const OGIVE = { x0: NX, rho: RHO, cap: CAP, capX: CAPX, joinX: JOINX, tip: TIP };

/*                                 */
export function radius(x) {
  if (x <= NX) return HULL.r;
  if (x >= TIP) return 0;
  if (x > JOINX) return Math.sqrt(Math.max(0, CAP * CAP - (x - CAPX) ** 2));
  const d = x - NX;
  return Math.sqrt(RHO * RHO - d * d) + HULL.r - RHO;
}
/*                                                                    */
export function normalAt(x, th) {
  const a = th * D2R;
  let nx = 0,
    nr = 1;
  if (x > JOINX) {
    nx = clamp((x - CAPX) / CAP, 0, 1);
    nr = Math.sqrt(1 - nx * nx);
  } else if (x > NX) {
    nx = (x - NX) / RHO;
    nr = Math.sqrt(1 - nx * nx);
  }
  return [nx, nr * Math.cos(a), nr * Math.sin(a)];
}
/*                                                */
export function point(x, th, h = 0) {
  const a = th * D2R,
    r = radius(x),
    p = [x, r * Math.cos(a), r * Math.sin(a)];
  if (!h) return p;
  const n = normalAt(x, th);
  return [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h];
}
/*                                         */
export function arc(x) {
  if (x <= NX) return x - HULL.x0;
  const s0 = NX - HULL.x0,
    aj = Math.asin((JOINX - NX) / RHO);
  if (x <= JOINX) return s0 + RHO * Math.asin((x - NX) / RHO);
  return s0 + RHO * aj + CAP * (Math.asin(clamp((x - CAPX) / CAP, 0, 1)) - aj);
}
/*                    */
export function xAtArc(s) {
  const s0 = NX - HULL.x0;
  if (s <= s0) return HULL.x0 + s;
  const aj = Math.asin((JOINX - NX) / RHO),
    sj = s0 + RHO * aj;
  if (s <= sj) return NX + RHO * Math.sin((s - s0) / RHO);
  return CAPX + CAP * Math.sin(Math.min(Math.PI / 2, aj + (s - sj) / CAP));
}
/*                                                           */
export const PROFILE = (() => {
  const o = [
      [HULL.x0, HULL.r],
      [NX, HULL.r],
    ],
    s0 = arc(NX),
    s1 = arc(JOINX),
    s2 = arc(TIP);
  for (let i = 1; i <= 48; i++) {
    const x = xAtArc(lerp(s0, s1, i / 48));
    o.push([x, radius(x)]);
  }
  for (let i = 1; i <= 8; i++) {
    const x = i === 8 ? TIP : xAtArc(lerp(s1, s2, i / 8));
    o.push([x, i === 8 ? 0 : radius(x)]);
  }
  return o;
})();

/*                                                                                                             */
export const RINGS = (() => {
  const o = [];
  for (let x = HULL.x0 + HULL.ring; x < HULL.noseX + 0.1; x += HULL.ring) o.push(+x.toFixed(3));
  return o;
})();

/*                                                              */
export const STATIONS = {
  skirt: [-26, -22.3], //
  aftDome: [-26, -18.68], //
  lox: [-22.3, -5.9], //
  commonDome: [-5.9, -0.4], //
  methane: [-5.9, 5.0], //
  fwdDome: [-0.4, 5.0], //
  equipment: [5.0, 8.8], //
  payload: [8.8, 23.8], //
  header: [23.8, TIP], //
};

//
//
//
//
//
export const TILE = {
  from: HULL.tileFrom,
  to: HULL.tileTo,
  site: 74,
  siteTo: 286,
  siteX0: 3.6,
  siteX1: 5.0,
  wrapX0: 13.6,
  wrapX1: 15.2,
  nose: 70,
  capX0: 20.5,
  capX: 20.5,
  thick: 0.035,
  size: 0.25,
  //
  edge: [
    [-26, 85],
    [3.6, 85],
    [5.0, 74],
    [13.6, 74],
    [15.2, 70],
    [20.5, 70],
  ],
};
//
//
export const ABLATIVE = { x0: -13.5, x1: 13.2, th0: 85, th1: 93 };
/*                                                                          */
export function tileSpan(x) {
  if (x >= TILE.capX) return [0, 360];
  const f = lerp(
    lerp(TILE.from, TILE.site, smooth(TILE.siteX0, TILE.siteX1, x)),
    TILE.nose,
    smooth(TILE.wrapX0, TILE.wrapX1, x),
  );
  return [f, 360 - f];
}
export const wrap = (th) => ((th % 360) + 360) % 360;
export function isTiled(x, th) {
  const [a, b] = tileSpan(x),
    t = wrap(th);
  return t >= a && t <= b;
}
/*                                                                            */
export function tileDist(x, th) {
  const [a, b] = tileSpan(x);
  if (a <= 0) {
    const t = wrap(th),
      e = Math.abs(t > 180 ? 360 - t : t);
    return e >= TILE.nose ? 10 : Math.min(10, Math.max(x - TILE.capX, (e - TILE.nose) * D2R * radius(x)));
  }
  const t = wrap(th),
    d = Math.min(t - a, b - t) * D2R * radius(x);
  return d < 0 ? Math.max(d, x - TILE.capX) : d;
}

//
export const OPENINGS = [
  { id: 'hatch', x: 12.5, th: 50, len: 1.5, w: 1.2, corner: 0.25, depth: 2.6 },
  { id: 'bay', x: 6.5, th: 55, len: 1.8, w: 1.4, corner: 0.12, depth: 0.5 },
];
//
//
export const WINDOWS = (() => {
  const o = [],
    n = 10;
  for (let j = 0; j < n; j++)
    o.push({
      id: `win${j}`,
      row: 0,
      x: 17.5,
      th: lerp(-45, 45, j / (n - 1)),
      len: 0.56,
      w: 0.36,
      corner: 0.12,
      frame: 0.09,
      depth: 0.08,
    });
  return o;
})();
/*                                                                        */
export function openingDist(o, x, th) {
  let d = wrap(th - o.th);
  if (d > 180) d -= 360;
  const u = Math.abs(x - o.x) - (o.len / 2 - o.corner),
    v = Math.abs(d * D2R * radius(o.x)) - (o.w / 2 - o.corner);
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - o.corner;
}
export const inOpening = (x, th, pad = 0) =>
  OPENINGS.some((o) => openingDist(o, x, th) < pad) || WINDOWS.some((o) => openingDist(o, x, th) < pad);

//
//
//
//
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]],
  dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const nrm = (p) => {
  const l = Math.hypot(...p) || 1;
  return p.map((v) => v / l);
};
const mad = (p, q, k) => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k];
const radial = (th) => [0, Math.cos(th * D2R), Math.sin(th * D2R)];

function flap(id, side, D) {
  const {
    xa,
    xb,
    th,
    off,
    offB = off,
    spread = th,
    span,
    sweep,
    trail,
    rake = 0,
    thick,
    tipK,
    fold,
    cover,
    wrapW,
    corner = 0.3,
  } = D;
  const t = side * th;
  const a = point(xa, t, off),
    b = point(xb, t, offB),
    axis = nrm(sub(b, a)),
    len = Math.hypot(...sub(b, a));
  const out = radial(side * spread),
    lee = radial(side * (spread - 90));
  const f = fold * D2R,
    dir = nrm(
      mad(
        out.map((v) => v * Math.cos(f)),
        lee,
        Math.sin(f),
      ),
    );
  const up = nrm(
    mad(
      lee.map((v) => v * Math.cos(f)),
      out,
      -Math.sin(f),
    ),
  );
  const ab = sub(b, a),
    L = ab[0],
    cB = dot(ab, dir),
    wB = dot(ab, up);
  //
  const A = [0, 0],
    B = [L, cB],
    C = [L - sweep, span + rake],
    Dd = [trail, span];
  const F = {
    id,
    side,
    th: t,
    xa,
    xb,
    a,
    b,
    axis,
    len,
    along: [1, 0, 0],
    dir,
    up,
    span,
    sweep,
    trail,
    thick,
    tipK,
    fold,
    cover,
    wrapW,
    corner,
    outline: [A, B, C, Dd],
    ...D.fair,
  };
  const l2 = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  //
  const edge = (p, q, inside) => {
    const ex = q[0] - p[0],
      ey = q[1] - p[1],
      l = Math.hypot(ex, ey);
    let nx = -ey / l,
      ny = ex / l;
    if ((inside[0] - p[0]) * nx + (inside[1] - p[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return (s, c) => (s - p[0]) * nx + (c - p[1]) * ny;
  };
  const dLE = edge(B, C, A),
    dTip = edge(C, Dd, A),
    dTE = edge(Dd, A, B),
    dRoot = edge(A, B, C);
  //
  const n1 = [dLE(1, 0) - dLE(0, 0), dLE(0, 1) - dLE(0, 0)],
    n2 = [dTip(1, 0) - dTip(0, 0), dTip(0, 1) - dTip(0, 0)];
  const bis = 1 + n1[0] * n2[0] + n1[1] * n2[1],
    O = [C[0] + ((n1[0] + n2[0]) * corner) / bis, C[1] + ((n1[1] + n2[1]) * corner) / bis];
  const sg = Math.sign(n1[0] * n2[1] - n1[1] * n2[0]);
  //
  const inCorner = (s, c) => {
    const x = O[0] - s,
      y = O[1] - c;
    return (n1[0] * y - n1[1] * x) * sg > 0 && (x * n2[1] - y * n2[0]) * sg > 0;
  };
  /*                                                                                             */
  F.sc = (u, v) => {
    const p = l2(l2(A, Dd, v), l2(B, C, v), u);
    if (!inCorner(p[0], p[1])) return p;
    //
    const x = p[0] - O[0],
      y = p[1] - O[1],
      a = -(x * n1[0] + y * n1[1]) / corner,
      b = -(x * n2[0] + y * n2[1]) / corner;
    const m = Math.max(a, b),
      l = Math.hypot(x, y);
    if (l < 1e-9 || m <= 0) return p;
    const k = (m * corner) / l;
    return [O[0] + x * k, O[1] + y * k];
  };
  /*                                                    */
  F.chord = (v) => [lerp(A[0], Dd[0], v), lerp(B[0], C[0], v)];
  /*                                                     */
  F.fromRoot = dRoot;
  /*                                           */
  F.fromEdge = (s, c) => (inCorner(s, c) ? corner - Math.hypot(s - O[0], c - O[1]) : Math.min(dLE(s, c), dTip(s, c)));
  F.fromTrail = dTE;
  const reach = dRoot(...Dd);
  F.reach = reach;
  /*                                                                                     */
  F.slab = (s, c) => (thick / 2) * lerp(1, tipK, clamp(dRoot(s, c) / reach, 0, 1));
  F.halfSC = (s, c) => {
    const T = F.slab(s, c),
      d = Math.max(0, F.fromEdge(s, c)),
      r = T * 1.15;
    let h = d < r ? T * Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)) : T;
    const e = Math.max(0, dTE(s, c)),
      re = 0.07; //
    if (e < re) h -= Math.min(h, re - Math.sqrt(Math.max(0, re * re - (re - e) ** 2)));
    return h;
  };
  /*                                                                                    */
  F.half = (u, v) => F.halfSC(...F.sc(u, v));
  /*                                                        */
  F.pos = (s, c, w = 0) => mad(mad([a[0] + s, a[1], a[2]], dir, c), up, w + wB * clamp(s / L, 0, 1));
  F.atSC = (s, c, face = -1, h = 0) => F.pos(s, c, face * (F.halfSC(s, c) + h));
  /*                                                                                                               */
  F.at = (u, v, face = -1, h = 0) => F.atSC(...F.sc(u, v), face, h);
  F.normalSC = (s, c, face = -1) => {
    const e = 0.01,
      hs = (F.halfSC(s + e, c) - F.halfSC(s - e, c)) / (2 * e),
      hc = (F.halfSC(s, c + e) - F.halfSC(s, c - e)) / (2 * e);
    return nrm(
      mad(
        mad(
          up.map((q) => q * face),
          [1, 0, 0],
          -hs,
        ),
        dir,
        -hc,
      ),
    );
  };
  F.normal = (u, v, face = -1) => F.normalSC(...F.sc(u, v), face);
  /*                                                                                                               */
  F.tiled = (u, v, face) => face < 0 || F.fromEdge(...F.sc(u, v)) < wrapW;
  /*                                        */
  F.hinge = (x) => mad(a, ab, (x - xa) / (xb - xa));
  return F;
}
//
const AFT = {
  xa: -25.85,
  xb: -13.85,
  th: 90,
  off: 0.4,
  spread: 90,
  span: 3.3,
  sweep: 4.5,
  trail: 0,
  thick: 0.56,
  tipK: 0.75,
  fold: 8,
  cover: 1.1,
  wrapW: 0.42,
  corner: 0.35,
  fair: { fore: 1.6, aft: 0.12, lee: 0.9 },
};
//
//
//
const FWD = {
  xa: 15.0,
  xb: 21.5,
  th: 70,
  off: 0.42,
  offB: 0.32,
  spread: 70,
  span: 2.6,
  sweep: 5.5,
  trail: -1.0,
  rake: 0.4,
  thick: 0.46,
  tipK: 0.65,
  fold: 0,
  cover: 0.7,
  wrapW: 0.3,
  corner: 0.35,
  fair: { fore: 0.8, aft: 0.06, lee: 0.42, rimTile: 0.15, seams: 0.7 },
};
export const FLAPS = [flap('aftR', 1, AFT), flap('aftL', -1, AFT), flap('fwdR', 1, FWD), flap('fwdL', -1, FWD)];

//
//
//
const both = (f) => [...f(1, 'R'), ...f(-1, 'L')];
export const FITTINGS = [
  { id: 'racewayR', kind: 'raceway', x0: -25.5, x1: 4.4, th: 36, w: 0.42 },
  { id: 'racewayL', kind: 'raceway', x0: -25.5, x1: 4.4, th: -36, w: 0.42 },
  { id: 'catchR', kind: 'catch', x: 13.9, th: 92, len: 0.9, w: 0.6 },
  { id: 'catchL', kind: 'catch', x: 13.9, th: -92, len: 0.9, w: 0.6 },
  { id: 'drogueFR', kind: 'drogue', x: 3.6, th: 26, len: 0.9, w: 0.6 },
  { id: 'drogueFL', kind: 'drogue', x: 3.6, th: -26, len: 0.9, w: 0.6 },
  { id: 'drogueAR', kind: 'drogue', x: -23.4, th: 26, len: 0.9, w: 0.6 },
  { id: 'drogueAL', kind: 'drogue', x: -23.4, th: -26, len: 0.9, w: 0.6 },
  { id: 'qd', kind: 'qd', x: -24.8, th: 0, len: 1.2, w: 1.5 },
  { id: 'gap', kind: 'site', x: 9.7, th: 65, len: 1.2, w: 1.0 }, //
  { id: 'bayDoor', kind: 'door', x: 6.5, th: 35, len: 2.0, w: 1.7 }, //
  ...both((s, S) => [
    //
    //
    ...[[15.6, 58, 0.9, 1], [19.4, 32, 0.9], null, null, [-23.8, 58, 1.2], [-21.6, 14, 1]]
      .map((q, i) => q && [i, ...q])
      .filter(Boolean)
      .map(([i, x, t, scale, pair]) => ({
        id: `rcs${i}${S}`,
        kind: 'thruster',
        x,
        th: s * t,
        scale,
        pair: !!pair,
        len: (pair ? 0.62 : 0.9) * scale,
        w: (pair ? 0.3 : 0.6) * scale,
        k: 0.8,
      })),
    ...[[-6.6, 50, 0.12, 1], [-6.6, 54, 0.08, 0.5], null, null, [-20.4, 50, 0.1, 0.6], [20.0, 10, 0.09, 0.5]]
      .map((q, i) => q && [i, ...q])
      .filter(Boolean)
      .map(([i, x, t, r, k]) => ({ id: `vent${i}${S}`, kind: 'vent', x, th: s * t, r, len: r * 3, w: r * 3, k })),
    //
    { id: `antF${S}`, kind: 'antenna', x: 13.0, th: s * 20, len: 0.8, w: 0.7 },
    { id: `antA${S}`, kind: 'antenna', x: -10.5, th: s * 14, len: 0.8, w: 0.7 },
  ]),
];

/* 
                                                                                                            
                                                                                      
                                                                                           
                                                                                 
                 
                                                                                               
                                                          
                                                                                                            
                                  
                                                                                                          
                                                                                      
      
                                                                                                
                                                                                                     
                                                                                                                               
                                                                                                                         
                                                                                                               
 */
export const REGIONS = ['hullSteel', 'hullTile', 'flapSteel', 'flapTile', 'coverSteel', 'coverTile', 'door'];
