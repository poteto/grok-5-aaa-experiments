import { ss, cl, mix, mix3, gs, noise, fbm, curve } from './v3.js';

export const STROKES = [
  [0.21, 0.42, 0.0, -1, -0.35, 0.15, 0.05, 1.4],
  [0.15, 0.4, 0.0, -1, -0.1, 0.2, 0.05, 1.2],
  [0.22, 0.37, 0.06, -1, -0.5, 0.1, 0.045, 1.3],
  [0.2, 0.33, 0.065, -0.55, -1, 0.1, 0.04, 1.3],
  [0.25, 0.31, 0.0, -0.15, -1, 0.1, 0.045, 1.8],
  [0.215, 0.27, 0.01, -0.15, -1, 0.12, 0.045, 1.8],
  [0.19, 0.235, 0.0, -0.25, -1, 0.1, 0.045, 1.6],
  [0.14, 0.21, 0.0, -0.8, -0.8, 0.0, 0.04, 1.2],
  [0.1, 0.39, 0.03, -1, -0.25, 0.45, 0.045, 1.0],
  [0.13, 0.34, 0.07, -0.35, -1, 0, 0.055, 2.0],
  [0.09, 0.31, 0.075, -0.4, -1, 0, 0.045, 1.6],
  [0.15, 0.28, 0.075, -0.2, -1, 0, 0.05, 2.0],
  [0.12, 0.23, 0.075, -0.25, -1, 0, 0.045, 1.6],
  [0.075, 0.215, 0.06, -0.8, -0.8, 0, 0.03, 1.3],
  [0.11, 0.17, 0.06, 0.0, -1, 0, 0.035, 1.5],
  [0.02, 0.39, 0.0, -1, 0, 0.25, 0.06, 1.2],
  [-0.08, 0.385, 0.0, -1, -0.05, 0.3, 0.06, 1.2],
  [-0.17, 0.375, 0.0, -1, -0.25, 0.3, 0.055, 1.2],
  [0.04, 0.35, 0.065, -1, -0.5, 0, 0.05, 1.1],
  [0.03, 0.29, 0.078, -0.7, -0.9, 0, 0.05, 1.2],
  [-0.04, 0.33, 0.07, -1, -0.6, 0, 0.05, 1.1],
  [-0.04, 0.27, 0.065, -0.7, -0.9, 0, 0.045, 1.1],
  [0.02, 0.215, 0.02, -1, -0.35, 0, 0.05, 1.2],
  [-0.06, 0.23, 0.02, -1, -0.4, 0, 0.04, 1.1],
  [-0.13, 0.34, 0.06, -1, -0.6, 0.1, 0.05, 1.2],
  [-0.15, 0.29, 0.08, -0.55, -1, 0, 0.05, 1.3],
  [-0.1, 0.26, 0.075, -0.35, -1, 0, 0.04, 1.2],
  [-0.2, 0.28, 0.065, -0.45, -1, 0, 0.04, 1.4],
  [-0.19, 0.22, 0.065, -0.4, -1, 0, 0.04, 1.4],
  [-0.14, 0.2, 0.07, -0.6, -1, 0, 0.04, 1.3],
  [-0.16, 0.16, 0.06, -0.75, -0.8, 0, 0.035, 1.4],
  [-0.225, 0.34, 0.0, -1, -0.6, 0.1, 0.04, 1.5],
];

export const REGIONS = {
  nape: { len: 62, depth: 21, dens: 1.25, lock: 5.5, pull: 0.55, loose: 0.55, body: 1.0, out: 0 },
  ruff: { len: 64, depth: 21, dens: 1.2, lock: 6, pull: 0.58, loose: 0.6, body: 1.1, out: 3 },
  chest: { len: 66, depth: 23, dens: 1.3, lock: 6, pull: 0.65, loose: 0.8, body: 0.6, out: 2 },
  shoulder: { len: 46, depth: 18, dens: 1.25, lock: 4.8, pull: 0.5, loose: 0.55, body: 0.9, out: 0 },
  back: { len: 48, depth: 19, dens: 1.5, lock: 4.2, pull: 0.45, loose: 0.95, body: 0.55, out: 0 },
  flank: { len: 52, depth: 19, dens: 1.2, lock: 5.5, pull: 0.55, loose: 1.1, body: 1.0, out: 0 },
  belly: { len: 60, depth: 19, dens: 0.8, lock: 6.5, pull: 0.6, loose: 1.4, body: 1.1, out: 4 },
  haunch: { len: 58, depth: 20, dens: 1.2, lock: 6.5, pull: 0.55, loose: 1.6, body: 0.95, out: 2 },
  breech: { len: 64, depth: 21, dens: 1.0, lock: 7, pull: 0.62, loose: 1.5, body: 1.2, out: 5 },
  arm: { len: 28, depth: 9, dens: 0.8, lock: 3.5, pull: 0.35, loose: 0.8, body: 0.4, out: 0 },
  shank: { len: 32, depth: 11, dens: 0.8, lock: 4, pull: 0.4, loose: 1.0, body: 0.5, out: 0 },
  inner: { len: 28, depth: 9, dens: 0.45, lock: 4, pull: 0.3, loose: 0.8, body: 0.4, out: 0 },
};

const seg = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax,
    dy = by - ay,
    t = cl(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return [Math.hypot(x - ax - t * dx, y - ay - t * dy), t];
};

export function layout(ctx, F, O) {
  const { m, n } = ctx,
    V = F.v,
    P = m.pos,
    N = m.nrm,
    pal = F.pal,
    nv = Math.min(n, V.h.length);
  const bone = (nm) => ctx.spec.bones.find((b) => b.name === nm);
  const hip = bone('HR_fem').head,
    knee = bone('HR_fem').tail,
    hock = bone('HR_tib').tail;
  const shj = bone('FR_hum').head,
    elb = bone('FR_hum').tail,
    wrist = bone('FR_rad').tail,
    scapT = bone('FR_scap').head;
  const tailR = bone('tail1').head,
    neckB = bone('neck1').head,
    skull = bone('head').head;
  const R = {};
  for (const k in REGIONS) R[k] = { ...REGIONS[k], ...(O.reg?.[k] || {}) };
  const KEYS = ['len', 'depth', 'dens', 'lock', 'pull', 'loose', 'body', 'out'];
  const M = { nv };
  for (const k of [
    ...KEYS,
    'share',
    'white',
    'griz',
    'dark',
    'chest',
    'toHead',
    'toTail',
    'toLeg',
    'curv',
    'hang',
    'limb',
    'saddle',
  ])
    M[k] = new Float32Array(n);
  M.col = new Float32Array(3 * n);
  M.flow = new Float32Array(3 * n);
  const C = O.col;
  const top = curve([
    [-0.25, 0.337],
    [-0.2, 0.37],
    [-0.1, 0.384],
    [0, 0.387],
    [0.1, 0.392],
    [0.15, 0.398],
    [0.2, 0.416],
    [0.25, 0.431],
  ]);
  const bot = curve([
    [-0.25, 0.232],
    [-0.2, 0.244],
    [-0.1, 0.233],
    [0, 0.209],
    [0.1, 0.206],
    [0.15, 0.215],
    [0.2, 0.251],
    [0.25, 0.308],
  ]);
  const white0 = ctx.smooth(V.white, 1, 4, 0.6);
  for (let v = 0; v < nv; v++) {
    if (ctx.part[v]) continue;
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2];
    if (x < -0.32 || y < 0.08) continue;
    const nx = N[3 * v],
      ny = N[3 * v + 1],
      nz = N[3 * v + 2],
      sd = z >= 0 ? 1 : -1,
      az = Math.abs(z),
      out = nz * sd;
    const sh = F.share(v, 2);
    M.share[v] = sh;
    const h = cl((y - bot(x)) / (top(x) - bot(x)));
    const fore = cl(V.fore[v]),
      hind = cl(V.hind[v]);
    const isF = fore >= hind;
    const wob = fbm(x * 14 + 3.1, y * 14, z * 14 + 1.7);
    const [dThigh, tThigh] = seg(x, y, hip[0], hip[1], knee[0], knee[1]);
    const [dShin, tShin] = seg(x, y, knee[0], knee[1], hock[0], hock[1]);
    const [dArm, tArm] = seg(x, y, shj[0], shj[1], elb[0], elb[1]);
    const [dFore, tFore] = seg(x, y, elb[0], elb[1], wrist[0], wrist[1]);
    const [dScap] = seg(x, y, scapT[0], scapT[1], shj[0], shj[1]);
    const [dNeck, tNeck] = seg(x, y, neckB[0], neckB[1], skull[0], skull[1]);
    const nax = skull[0] - neckB[0],
      nay = skull[1] - neckB[1],
      nl = Math.hypot(nax, nay);
    const nUp = (-(x - neckB[0]) * nay + (y - neckB[1]) * nax) / nl;
    const below = ss(0.02, -0.05, y - bot(x));
    const wNeck = ss(0.13, 0.19, x) * ss(0.2, 0.26, y) * (1 - ss(0.3, 0.7, fore) * ss(0.3, 0.25, y));
    const wChest = ss(0.13, 0.18, x) * ss(-0.02, -0.06, nUp) * ss(0.065, 0.035, az) * (1 - ss(0.45, 0.8, fore));
    const wNape = wNeck * ss(0.0, 0.04, nUp);
    const wRuff = wNeck * (1 - ss(0.0, 0.04, nUp)) * (1 - wChest);
    const wArm = ss(0.35, 0.75, fore) * ss(0.27, 0.2, y);
    const wShank = ss(0.5, 0.85, hind) * ss(0.23, 0.17, y);
    const wInner = Math.max(ss(0.4, 0.8, fore), ss(0.5, 0.85, hind)) * ss(-0.1, -0.6, out) * ss(0.29, 0.23, y);
    const wShoulder =
      Math.max(ss(0.07, 0.03, dScap), ss(0.06, 0.025, dArm) * ss(0.9, 0.4, tArm)) * ss(0.015, 0.04, az) * (1 - wChest);
    const wBack = ss(0.6, 0.88, h) * ss(0.2, 0.12, x) * (1 - ss(0.5, 0.9, hind));
    const wBelly = ss(0.3, 0.05, h) * ss(0.0, -0.6, ny) * (1 - ss(0.3, 0.7, Math.max(fore, hind))) * ss(0.17, 0.12, x);
    const wHaunch = Math.max(ss(0.3, 0.65, hind), ss(0.075, 0.04, dThigh) * ss(0.03, 0.055, az)) * (1 - wShank);
    const wBreech = ss(-0.16, -0.2, x) * ss(0.33, 0.27, y) * ss(0.14, 0.19, y) * ss(0.3, -0.3, nx) * ss(0.02, 0.04, az);
    const wFlank = 0.25 + ss(0.15, 0.4, h) * ss(0.85, 0.6, h) * 0.5;
    const W = [
      ['nape', wNape * 1.5],
      ['ruff', wRuff * 1.3],
      ['chest', wChest * 2.2],
      ['shoulder', wShoulder * 1.4 * (1 - wArm)],
      ['back', wBack * 1.6],
      ['flank', wFlank * (1 - wArm) * (1 - wShank) * (1 - 0.7 * wHaunch)],
      ['belly', wBelly * 1.8],
      ['haunch', wHaunch * 1.4],
      ['breech', wBreech * 1.6],
      ['arm', wArm * 3],
      ['shank', wShank * 3],
      ['inner', wInner * 3],
    ];
    let tot = 0;
    for (const w of W) tot += w[1];
    for (const k of KEYS) {
      let a = 0;
      for (const [r, w] of W) if (w > 0) a += (k === 'len' || k === 'depth' ? Math.log(R[r][k]) : R[r][k]) * w;
      a /= tot;
      M[k][v] = k === 'len' || k === 'depth' ? Math.exp(a) * 0.001 : a;
    }
    M.chest[v] = wChest;
    M.limb[v] = Math.max(wArm, wShank, wInner);
    M.hang[v] = cl(wChest + 0.6 * wBelly + 0.6 * wBreech + 0.3 * wRuff);
    let fx = -1,
      fy = -0.15 - 0.9 * (1 - h),
      fz = 0.25 * ss(0.6, 1, h) * ss(0, 0.03, az);
    if (isF && fore > 0.3) {
      const k = ss(0.3, 0.8, fore) * ss(0.28, 0.2, y);
      fx = mix(fx, -0.15, k);
      fy = mix(fy, -1, k);
    }
    if (!isF && hind > 0.3) {
      const k = ss(0.3, 0.8, hind) * ss(0.3, 0.22, y);
      fx = mix(fx, -0.6, k);
      fy = mix(fy, -1, k);
    }
    let sx = fx * 0.35,
      sy = fy * 0.35,
      sz = fz * 0.35;
    for (const s of STROKES) {
      const d2 = ((x - s[0]) ** 2 + (y - s[1]) ** 2 + (az - s[2]) ** 2) / (s[6] * s[6]);
      if (d2 > 4) continue;
      const w = Math.exp(-d2 * 1.5) * s[7],
        l = Math.hypot(s[3], s[4], s[5]);
      sx += (w * s[3]) / l;
      sy += (w * s[4]) / l;
      sz += ((w * s[5]) / l) * ss(0, 0.02, az);
    }
    {
      const k =
        O.hangK * Math.max(ss(0.1, 0.6, white0[v]) * ss(0.1, 0.16, x), wChest * 0.8) * (1 - 0.5 * ss(0.16, 0.12, x));
      if (k > 0) {
        const l0 = Math.hypot(sx, sy, sz) || 1,
          under = O.throat * ss(0.2, 0.24, x) * ss(-0.4, -0.8, ny);
        sx = mix(sx / l0, mix(-0.15, -1, under), k);
        sy = mix(sy / l0, mix(-1, -0.5, under), k);
        sz = mix(sz / l0, 0.1 * (1 - under), k);
      }
    }
    const wv = O.wander * noise(x * 22 + 9, y * 22, z * 22 + 4);
    let gx = sx,
      gy = sy,
      gz = sz * sd;
    {
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
    }
    let d = gx * nx + gy * ny + gz * nz;
    gx -= nx * d;
    gy -= ny * d;
    gz -= nz * d;
    let l = Math.hypot(gx, gy, gz);
    if (l < 0.15) {
      gx = V.flow0[3 * v];
      gy = V.flow0[3 * v + 1];
      gz = V.flow0[3 * v + 2];
      d = gx * nx + gy * ny + gz * nz;
      gx -= nx * d;
      gy -= ny * d;
      gz -= nz * d;
      l = Math.hypot(gx, gy, gz) || 1;
    }
    gx /= l;
    gy /= l;
    gz /= l;
    const bx = ny * gz - nz * gy,
      by = nz * gx - nx * gz,
      bz = nx * gy - ny * gx;
    M.flow[3 * v] = gx + bx * wv;
    M.flow[3 * v + 1] = gy + by * wv;
    M.flow[3 * v + 2] = gz + bz * wv;
    const along = (x - tailR[0]) / (neckB[0] - tailR[0]);
    const drop = top(x) - y + 0.025 * wob * O.saddleWob,
      sf = O.saddleSoft;
    const reach = mix(O.saddleRear, O.saddleFront, ss(0.1, 0.8, along));
    let saddle =
      ss(reach + sf * 0.8, reach - sf, drop) *
      ss(O.saddleEnd + 0.12 + sf, O.saddleEnd - 0.15 - sf, along + 0.08 * wob * O.saddleWob);
    const haunchG =
      Math.max(ss(0.25, 0.6, hind), ss(0.09, 0.05, dThigh)) *
      ss(0.17, 0.25, y) *
      ss(-0.04 + O.haunchX + (sf - 0.04) * 0.5, -0.1 + O.haunchX - (sf - 0.04) * 0.5, x + 0.03 * wob * O.saddleWob);
    const thighFront = ss(-0.13, -0.08, x) * ss(0.3, 0.24, y);
    const gH = haunchG * O.grizHaunch * (1 - O.thighWarm * thighFront);
    const shld =
      Math.max(ss(0.08, 0.03, dScap), ss(0.07, 0.03, dArm), ss(0.05, 0.13, x) * ss(0.9, 0.6, h)) * (1 - saddle * 0.8);
    let griz = Math.max(saddle * O.grizBack, gH, O.grizFlank * (1 - 0.6 * shld) * (1 - wArm));
    griz = Math.max(griz, O.grizNape * wNape);
    griz *= 1 - 0.8 * Math.max(wArm, wInner * 0.7);
    let c = C.flank;
    const lowF = ss(0.5, 0.12, h) * (1 - ss(0.4, 0.8, fore)) * (1 - 0.6 * ss(0.5, 0.9, hind));
    c = mix3(c, C.low, lowF * O.lowK);
    c = mix3(c, C.shoulder, cl(shld) * (1 - 0.5 * lowF));
    c = mix3(c, C.arm, wArm);
    const patch = gs(x, 0.065 + 0.3 * (0.33 - y), 0.028) * gs(y, 0.315, 0.045) * ss(0.03, 0.06, az);
    c = mix3(c, C.patch, patch * O.patch);
    c = mix3(c, C.haunch, cl(haunchG * (1 - O.thighWarm * thighFront)));
    c = mix3(c, C.back, saddle);
    const lowH = ss(0.5, 0.85, hind) * ss(0.25, 0.19, y);
    c = mix3(c, C.shank, lowH * 0.85);
    const cross = gs(x, 0.11, 0.035) * ss(0.1, 0.02, drop);
    c = mix3(c, C.cross, cross * O.cross);
    c = mix3(c, C.neck, wNeck * (1 - wChest) * 0.9 * (1 - saddle));
    c = mix3(c, C.nape, wNape * O.napeK);
    c = mix3(c, C.inner, wInner * 0.7);
    c = mix3(c, C.belly, wBelly * O.bellyK);
    let wh = white0[v];
    wh = ss(0.1, 0.16, x) * ss(0.05, 0.95, wh);
    if (O.bibDrop > 0)
      wh *=
        1 -
        ss(0.2, 0.23, x) *
          ss(0.03, 0.05, az) *
          ss(0.35 - O.bibDrop - 0.015, 0.35 - O.bibDrop + 0.01, y + 0.3 * (x - 0.22));
    wh = cl(wh + O.bib * 4 * wh * (1 - wh));
    wh = Math.max(wh, wBelly * O.bellyWhite * ss(0.05, 0.0, az - 0.02));
    const fringe = 4 * wh * (1 - wh);
    c = mix3(c, C.fringe, fringe * 0.4);
    let dark = 0;
    if (fore > 0.3) {
      const front = ss(-0.2, 0.7, nx + 0.3 * out);
      const topY = mix(O.sockBack, O.sockFront, front) + 0.02 * wob;
      dark =
        ss(topY + 0.025 + O.sockSoft, topY - 0.02, y + O.sockSoft * 1.2 * noise(x * 260, y * 30, z * 260)) *
        ss(0.4, 0.8, fore) *
        O.sock;
    } else if (hind > 0.5) {
      const front = ss(0.0, 0.7, nx + 0.5 * ny * -1 + 0.2);
      dark = ss(O.sockHind + 0.03, O.sockHind - 0.02, y + 0.015 * wob) * front * O.sock * 0.7;
    }
    const toHead = ss(0.0, 0.6, ctx.w[v]),
      toTail = ss(0.05, 0.5, V.tail[v]),
      toLeg = ss(0.0, 0.7, V.brush[v]);
    M.toHead[v] = toHead;
    M.toTail[v] = toTail;
    M.toLeg[v] = toLeg;
    c = mix3(c, pal.tail, toTail * 0.8);
    M.col[3 * v] = c[0];
    M.col[3 * v + 1] = c[1];
    M.col[3 * v + 2] = c[2];
    M.white[v] = wh;
    M.griz[v] = cl(griz) * (1 - wh);
    M.dark[v] = cl(dark);
    M.saddle[v] = saddle;
    M.len[v] *= O.len * (1 + 0.06 * wob);
    M.depth[v] *= O.depth;
    M.lock[v] *= 0.001 * O.lock;
    M.pull[v] *= O.pull;
    M.loose[v] *= O.loose;
    M.len[v] = mix(M.len[v], 0.062, toTail);
    M.depth[v] = mix(M.depth[v], Math.max(0.016, Math.min(0.024, V.depth0[v] || 0.018)), toTail);
    M.len[v] = mix(M.len[v], 0.022, toLeg);
    M.depth[v] = mix(M.depth[v], 0.007, toLeg);
  }
  for (const k of [...KEYS, 'griz', 'dark', 'chest', 'hang', 'limb']) {
    const A = ctx.smooth(M[k], 1, 5, 0.5);
    M[k] = A;
  }
  M.col = ctx.smooth(M.col, 3, 6, 0.5);
  M.flow = ctx.smooth(M.flow, 3, 8, 0.5);
  M.white = ctx.smooth(M.white, 1, 6, 0.6);
  for (let v = 0; v < nv; v++) {
    const i = 3 * v,
      A = M.flow;
    let gx = A[i],
      gy = A[i + 1],
      gz = A[i + 2];
    const d = gx * N[i] + gy * N[i + 1] + gz * N[i + 2];
    gx -= N[i] * d;
    gy -= N[i + 1] * d;
    gz -= N[i + 2] * d;
    const l = Math.hypot(gx, gy, gz);
    if (l > 1e-5) {
      A[i] = gx / l;
      A[i + 1] = gy / l;
      A[i + 2] = gz / l;
    } else {
      A[i] = -1;
      A[i + 1] = 0;
      A[i + 2] = 0;
    }
  }
  const { off, A: adj } = ctx.getAdj();
  const curv = new Float32Array(n);
  for (let v = 0; v < nv; v++) {
    if (ctx.part[v] || !M.len[v]) continue;
    const i = 3 * v;
    let num = 0,
      den = 0;
    for (let e = off[v]; e < off[v + 1]; e++) {
      const j = 3 * adj[e],
        ex = P[j] - P[i],
        ey = P[j + 1] - P[i + 1],
        ez = P[j + 2] - P[i + 2];
      const a = ex * M.flow[i] + ey * M.flow[i + 1] + ez * M.flow[i + 2],
        b = (N[j] - N[i]) * M.flow[i] + (N[j + 1] - N[i + 1]) * M.flow[i + 1] + (N[j + 2] - N[i + 2]) * M.flow[i + 2];
      num += a * b;
      den += a * a;
    }
    curv[v] = den > 1e-10 ? cl(num / den, -4, 25) : 0;
  }
  M.curv = ctx.smooth(curv, 1, 8, 0.5);
  return M;
}
