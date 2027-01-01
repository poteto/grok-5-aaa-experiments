//
//
import { META } from '../../hero/freightMeta.js';
import { decode, haveCovers } from '../../model/cars/covers.js';
import {
  tint,
  tag,
  blocks,
  line,
  K,
  MOVE,
  C,
  S,
  L,
  B,
  PI,
  sat,
  sstep,
  noise2,
  fbm,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  len,
  lerp,
  lerp3,
  clamp,
  shade,
  mixc,
  rng,
  timber,
  crate,
  chain,
  tieDown,
  tail,
  strap,
  torus,
  hull2,
  sideDecal,
  endDecal,
  rod,
  skid,
} from './loads-kit.js';
import { foldField, canvasCol } from './loads-tarp.js';

const F = 1.27;
export const DUCK = [0.6, 0.555, 0.48];
//
const FIT = [
  [-11.297, 1.55, -0.154, -9.755, 1.958, 1.115],
  [-10.958, 1.55, -1.028, -9.825, 2.383, -0.205],
  [-10.557, 2.0, -0.764, -9.828, 2.756, 0.345],
  [-10.945, 2.0, 0.305, -10.305, 2.395, 0.845],
];

export function rearCover(g, R, D) {
  if (!haveCovers) return;
  const lod = g.lod,
    m = META.sheets[1],
    Cv = decode(m),
    { nu, nv } = m,
    fw = m.free[0] - 1,
    fh = nv - m.free[1];
  const P0 = (i, j) => {
    const k = (j * nu + i) * 3;
    return [Cv.P[k], Cv.P[k + 1], Cv.P[k + 2]];
  };
  const cu = (i) => (Cv.U[i] - Cv.U[fw]) * m.Lu,
    cv = (j) => (Cv.V[j] - Cv.V[fh]) * m.Lv;
  const SX = -9.52,
    SZ = -0.1;
  //
  const TOP = 3.22,
    XF = 1.08,
    XR = -1.55,
    ZP = 1.12,
    ZN = -1.08,
    rc = 0.06;
  const topAt = (a, b) => {
    //
    const step = sstep(-0.75, -1.0, a);
    return lerp(TOP, 2.72, step);
  };
  const ties = [-1.25, 0.0, 0.62],
    tiesE = [-0.55, 0.6];
  const FS = [
    foldField(21, ties, { amp: 0.06, drop: 1.2, a0: -3, a1: 3 }),
    foldField(22, ties, { amp: 0.06, drop: 1.2, a0: -3, a1: 3 }),
  ];
  const FE = [
    foldField(23, tiesE, { amp: 0.07, drop: 1.2, a0: -3, a1: 3 }),
    foldField(24, tiesE, { amp: 0.07, drop: 1.2, a0: -3, a1: 3 }),
  ];
  const stretchA = 1.0,
    stretchB = 1.04;
  const target = (a0, b0) => {
    const a = a0 * stretchA,
      b = b0 * stretchB;
    const ex = a > XF ? 1 : a < XR ? -1 : 0,
      es = ex > 0 ? a - XF : ex < 0 ? XR - a : 0;
    const ez = b > ZP ? 1 : b < ZN ? -1 : 0,
      et = ez > 0 ? b - ZP : ez < 0 ? ZN - b : 0;
    const x = clamp(a, XR, XF),
      z = clamp(b, ZN, ZP),
      down = Math.max(es, et),
      corner = Math.min(es, et);
    let ox = es,
      oz = et;
    const ol = Math.hypot(ox, oz) || 1;
    ox = (ox / ol) * ex;
    oz = (oz / ol) * ez;
    const arcL = (rc * PI) / 2,
      ang = Math.min(down, arcL) / rc,
      fall = Math.max(0, down - arcL);
    let d = 0.03 + 0.02 * fbm(x * 1.5, z * 1.5),
      fold = 0,
      lift = 0;
    if (down > 0) {
      const wE = es / (es + et),
        A = et > 0 ? FS[ez > 0 ? 1 : 0](x, down) : null,
        Bq = es > 0 ? FE[ex > 0 ? 1 : 0](z, down) : null;
      fold = (A ? A.h * (1 - wE) : 0) + (Bq ? Bq.h * wE : 0);
      lift = (A ? A.lift * (1 - wE) : 0) + (Bq ? Bq.lift * wE : 0);
      const sl = (A ? A.slack * (1 - wE) : 0) + (Bq ? Bq.slack * wE : 0);
      let dd = 0.035 + Math.max(-0.02, fold + 0.02 * sl);
      if (corner > 0) dd += Math.min(corner, 0.6) * 0.16 * (0.6 + 0.4 * Math.sin(Math.atan2(et, es) * 16));
      d = lerp(d, dd, sstep(0, 0.2, down));
    } else {
      let td = 9;
      for (const t of ties) td = Math.min(td, Math.abs(x - t));
      d += 0.035 * sstep(0.05, 0.4, td) * noise2(x * 1.7 + 3, z * 1.7);
    }
    const ca = Math.cos(ang),
      sa = Math.sin(ang),
      n = [ox * sa, ca, oz * sa];
    const y = topAt(x, z) + 0.02 - rc * (1 - ca) - fall + 0.08 * lift * sstep(0.5, 1.2, down);
    return { p: [SX + x + ox * rc * sa + n[0] * d, y + n[1] * d, SZ + z + oz * rc * sa + n[2] * d], fold, down };
  };
  //
  const off = (i, j) => sub(P0(i, j), target(cu(i), cv(j)).p);
  const colOff = [],
    rowOff = [];
  for (let j = 0; j < nv; j++) colOff.push(j >= fh ? off(fw, j) : null);
  for (let i = 0; i <= fw; i++) rowOff.push(off(i, fh));
  //
  const st = [1.5, 3, 5][lod];
  const pick = (n, keep) => {
    const o = [];
    for (let f = 0; f < n - 1; f += st) o.push(Math.round(f));
    if (o.length > 1 && n - 1 - o[o.length - 1] < st / 2) o.pop();
    o.push(n - 1);
    return [...new Set([...o, keep])].sort((p, q) => p - q);
  };
  const I = pick(nu, fw),
    J = pick(nv, fh),
    W = I.length;
  const G = new Array(nu * nv),
    info = new Array(nu * nv),
    used = [];
  for (const j of J)
    for (const i of I) {
      const k = j * nu + i,
        a = cu(i),
        b = cv(j),
        T = target(a, b);
      info[k] = T;
      used.push(k);
      if (i <= fw && j >= fh) {
        G[k] = P0(i, j);
        continue;
      }
      const da = Math.max(0, a),
        db = Math.max(0, -b);
      const o = j >= fh ? colOff[j] : i <= fw ? rowOff[i] : colOff[fh];
      const dist = Math.hypot(da, db),
        w = Math.exp(-dist / 0.22) * (1 - sstep(0.35, 0.7, dist));
      let p = madd(T.p, o, w);
      //
      if (i < fw) {
        const q = P0(i, j),
          keep = 0.55 * (1 - sstep(0.2, 1.2, db));
        p = lerp3(p, q, keep);
      }
      G[k] = p;
    }
  const at = (i, j) =>
    G[clamp(j, 0, nv - 1) * nu + clamp(i, 0, nu - 1)] || P0(clamp(i, 0, nu - 1), clamp(j, 0, nv - 1));
  const N = new Array(nu * nv),
    gp = (a, b) => G[J[clamp(b, 0, J.length - 1)] * nu + I[clamp(a, 0, W - 1)]];
  J.forEach((j, b) =>
    I.forEach((i, a) => {
      N[j * nu + i] = norm(cross(sub(gp(a, b + 1), gp(a, b - 1)), sub(gp(a + 1, b), gp(a - 1, b))));
    }),
  );
  S(g, K.CANVAS, DUCK, 0.45);
  const CC = used.map((k) => {
    const i = k % nu,
      j = (k / nu) | 0,
      T = info[k],
      u = Cv.U[i] * m.Lu,
      v = Cv.V[j] * m.Lv;
    const edge = Math.min(u, m.Lu - u, v, m.Lv - v),
      q = T.down > 0.1 ? sat(0.5 + T.fold / 0.1) : 0.8;
    return [shade(canvasCol(DUCK, u, v, T.down / 1.4, edge, 5), 0.82 + 0.24 * q), 0.6 + 0.4 * q, u, v];
  });
  for (const back of lod < 2 ? [0, 1] : [0]) {
    const b0 = g.nv;
    used.forEach((k, n) => {
      const [c, ao, u, v] = CC[n];
      tint(g, back ? shade(c, 0.7) : c, ao);
      g.v(G[k], back ? mul(N[k], -1) : N[k], u, v);
    });
    for (let j = 0; j < J.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        if (I[i] < fw && J[j] >= fh) continue;
        const k = b0 + j * W + i;
        g.quad(k, k + W, k + W + 1, k + 1);
      }
  }
  //
  const wood = [0.6, 0.51, 0.41],
    old = [0.5, 0.41, 0.32];
  blocks('cover skid', () => {
    for (const z of [-0.8, 0.8]) skid(g, R, -11.4, -8.3, F, z, 0.24, 0.14, old);
    for (const x of [-11.0, -10.1, -9.35, -8.7])
      timber(g, R, x - 0.13, F + 0.14, -1.22, x + 0.13, 1.55, x === -9.35 ? 1.0 : 1.2, old);
  });
  tag(g, 'load', 'cover cases', () =>
    FIT.forEach((f, n) => {
      if (lod === 2 && n) return;
      crate(g, R, ...f, n ? [0.56, 0.46, 0.36] : [0.57, 0.49, 0.4], { brace: f[4] - f[1] > 0.45, plain: n > 0 });
    }),
  );
  blocks('cover skid', () => {
    timber(g, R, -11.32, F, 0.94, -9.8, 1.55, 1.115, old, { ends: false });
    timber(g, R, -11.345, F, -0.2, -11.17, 1.55, 0.94, old, { ends: false });
  });
  //
  const cx0 = -9.72,
    cx1 = SX + XF - 0.03,
    cz0 = SZ + ZN + 0.03,
    cz1 = SZ + ZP - 0.03;
  tag(g, 'load', 'cover cases', () => {
    crate(g, R, cx0, 1.55, cz0 + 0.04, cx1, 2.25, cz1 - 0.05, wood, { brace: false });
    S(g, K.WOOD, shade(wood, 0.6), 0.4, 0.6);
    B(g, -9.15, 2.2, cz0 + 0.1, cx1 - 0.08, TOP - 0.08, cz1 - 0.1, 0, { skip: '-y' });
    B(g, -9.75, 2.2, cz0 + 0.3, -9.1, TOP - 0.16, 0.45, 0, { skip: '-y' });
    B(g, -9.45, 2.2, 0.45, -9.1, 2.6, 0.7, 0, { skip: '-y' });
  });
  if (lod < 2) {
    sideDecal(D, 1, -9.25, 1.8, 0.5, 0.25, cz1 - 0.072, 'laCrate', [0.14, 0.11, 0.09], false, 0.006);
    sideDecal(D, -1, -9.25, 1.8, 0.5, 0.25, -(cz0 + 0.062), 'laCrate', [0.14, 0.11, 0.09], false, 0.006);
    endDecal(D, 1, cx1 - 0.022, 1.8, -0.1, 0.6, 0.3, 'laCrate2', [0.14, 0.11, 0.09], false, 0.006);
  }
  //
  const hullOver = (x, sk = 0, lift = 0.025) => {
    const c = [
      [-1.46, F - 0.1, 0.01],
      [1.46, F - 0.1, 0.01],
    ];
    for (const k of used) {
      const p = G[k];
      if (Math.abs(p[0] - (x + sk * p[2])) < 0.07 * Math.max(1, st * 0.8)) c.push([p[2], p[1], lift]);
    }
    const H = hull2(c, 8); //
    let s0 = 0;
    H.forEach((p, i) => {
      if (p[1] < F && p[0] > H[s0][0]) s0 = i;
    });
    const out = [];
    for (let q = 0; q < H.length; q++) {
      const p = H[(s0 + q) % H.length];
      out.push([x + sk * p[0], p[1], p[0]]);
      if (q > 2 && p[1] < F) break;
    }
    return out;
  };
  const ropeC = [0.5, 0.4, 0.27];
  //
  const seam = [];
  for (let b = J.length - 1; b >= 0 && J[b] >= fh; b -= 2) seam.push(madd(at(fw, J[b]), N[J[b] * nu + fw], 0.02));
  const over = hullOver(SX + 0.02, 0, 0.03).filter((p) => p[2] < SZ - 0.05);
  S(g, K.ROPE, ropeC);
  const rr = L(g, 0.026, 0.04, 0.05);
  g.tube(line(g, 'cover seam', [[SX, F - 0.1, 1.46], ...seam, ...over], { skip: ['cover'] }), rr, 5, {
    minSeg: 3,
    caps: false,
  });
  if (lod < 2) {
    const ridge = [];
    for (let a = I.indexOf(fw); a >= 0; a -= 2) ridge.push(madd(at(I[a], fh), N[fh * nu + I[a]], 0.02));
    g.tube(line(g, 'cover ridge', [...ridge, [-11.75, F + 0.02, -0.3]], { skip: ['cover'] }), rr * 0.85, 5, {
      minSeg: 3,
      caps: false,
    });
  }
  //
  const bx = SX + 0.62;
  S(g, K.IRON, [0.22, 0.2, 0.18], 0.5);
  const CP = hullOver(bx, 0.0, 0.045);
  chain(g, line(g, 'cover chain', CP, { skip: ['cover'] }), 0.18, { up: [1, 0, 0] });
  const zAt = (P, y, s) => {
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1],
        b = P[i];
      if (a[2] * s > 0.5 && b[2] * s > 0.5 && (a[1] - y) * (b[1] - y) <= 0)
        return lerp(a[2], b[2], (y - a[1]) / (b[1] - a[1] || 1));
    }
    return s * 1.2;
  };
  if (lod < 2) {
    S(g, K.ROPE, ropeC);
    g.tube(line(g, 'cover rope', hullOver(SX + 0.32, 0.2, 0.025), { skip: ['cover'] }), rr * 0.85, 5, {
      minSeg: 3,
      caps: false,
    });
    g.tube(
      line(
        g,
        'cover rope',
        hullOver(SX - 1.25, 0.0, 0.025).filter((p) => p[2] < SZ),
        { skip: ['cover'] },
      ),
      rr * 0.85,
      5,
      { minSeg: 3, caps: false },
    );
    for (const s of [-1, 1]) {
      S(g, K.PAINT, [0.3, 0.26, 0.22], 0.9);
      const z0 = zAt(CP, 2.0, s),
        z1 = zAt(CP, 2.6, s);
      g.beam([bx, 1.95, z0], [bx, 2.3, zAt(CP, 2.3, s)], 0.12, 0.1, 0.01, { up: [0, 0, s] });
      rod(g, [bx, 2.0, z0 + s * 0.06], [bx + 0.04, 2.65, z1 + s * 0.08], 0.03, 6);
    }
    const c = [
      [-11.9, F, 0.01],
      [-8.25, F, 0.01],
    ];
    for (const k of used) {
      const p = G[k];
      if (Math.abs(p[2] + 0.65) < 0.07 * Math.max(1, st * 0.8)) c.push([p[0], p[1], 0.025]);
    }
    const H = hull2(c, 8);
    let s0 = 0;
    H.forEach((p, i) => {
      if (p[1] <= F + 0.02 && p[0] > H[s0][0]) s0 = i;
    });
    const out = [];
    for (let q = 0; q < H.length; q++) {
      const p = H[(s0 + q) % H.length];
      out.push([p[0], p[1], -0.65]);
      if (q > 2 && p[1] <= F + 0.02) break;
    }
    S(g, K.ROPE, ropeC);
    g.tube(line(g, 'cover rope', out, { skip: ['cover'] }), rr * 0.85, 5, { minSeg: 3, caps: false });
  }
  tail(g, [bx, 2.0, Math.min(1.42, zAt(CP, 2.0, 1) + 0.08)], 0.95, { size: 0.16, phase: 0.35, dz: 0.06 });
  tail(g, [SX, 1.9, -1.3], 0.8, { rope: true, phase: 0.8, dz: -0.14, col: ropeC });
}
