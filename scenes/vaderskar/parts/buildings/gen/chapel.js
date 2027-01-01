import {
  T,
  RY,
  RX,
  RZ,
  S,
  frame,
  chain,
  xf,
  sub,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  noise2,
  scale3,
  mix3,
} from '../core/geo.js';
import { PANEL, MODE, PAL, wallFrame, rectWalls, slopeFrame, glazing, faceN, cut } from '../core/kit.js';
import { C, TUNE, CHAPEL, rnd, timber, plank, cladding, tiles, stone, boardTint } from './chapel-geo.js';

const num = (v, d) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : d);

export function dims(spec = {}, ctx = {}) {
  let w = num(spec.w, 8.26),
    d = num(spec.d, 9.45);
  let yaw = 0;
  const front = spec.front || (spec.porch && spec.porch.side) || '+z';
  const yawOf = { '+z': 0, z: 0, '-z': Math.PI, '+x': Math.PI / 2, x: Math.PI / 2, '-x': -Math.PI / 2 };
  if (spec.ridge === 'x' || spec.ridge === 'z') {
    yaw = yawOf[front] ?? 0;
    const alongX = Math.abs(Math.sin(yaw)) > 0.5;
    if ((spec.ridge === 'x') !== alongX) {
      const v = ctx.views && ctx.views.v4;
      if (spec.ridge === 'x') yaw = v && v.pos[0] < 0 ? -Math.PI / 2 : Math.PI / 2;
      else yaw = 0;
    }
  } else if (w > d * 1.12) {
    const v = ctx.views && ctx.views.v4;
    yaw = v && v.pos[0] < 0 ? -Math.PI / 2 : Math.PI / 2;
  } else yaw = yawOf[front] ?? 0;
  if (Math.abs(Math.sin(yaw)) > 0.5) [w, d] = [d, w];
  const big = Math.max(w, d);
  if (big < 4.5 || big > 16) {
    const k = 9.45 / big;
    w *= k;
    d *= k;
  }
  w = clamp(w, 5, 12);
  d = clamp(d, w * 0.85, w * 2);
  const over = 0.3,
    overG = 0.25;
  const W = w - 2 * over,
    D = d - 2 * overG;
  let ridge = num(spec.ridgeH, num(spec.h, w * 0.615));
  if (ridge < w * 0.4 || ridge > w * 1.1) ridge = w * 0.615;
  let eave = num(spec.eaveH, 0);
  if (!eave || eave < 1.5 || eave > ridge - 1)
    eave = clamp(ridge - (w / 2) * Math.tan((num(spec.pitch, 34) * Math.PI) / 180), 1.9, 3.2);
  const k = clamp((ridge - eave) / (w / 2), 0.4, 1.0);
  const th = 0.1;
  const wallH = eave + over * k - th;
  const P = spec.porch || {};
  const pw = clamp(num(P.w, W * 0.37), 2.0, W * 0.6);
  const pd = clamp(num(P.d, pw * 1.05), 1.2, 4.5) + overG;
  let pEave = clamp(num(P.eaveH, 1.95), 1.6, Math.max(1.7, wallH));
  let pRidge = clamp(num(P.h, pEave + (pw / 2) * 0.8), pEave + pw * 0.25, Math.min(pEave + pw * 0.6, ridge - 0.8));
  if (!spec.exact) {
    const excess = pRidge - pEave - (pw / 2) * 0.82;
    if (excess > 0) {
      const e = Math.min(excess, 0.4);
      pRidge -= e * 0.5;
      pEave += e * 0.5;
    }
  }
  const pOver = 0.18,
    pOverG = 0.18;
  const pk = clamp((pRidge - pEave) / (pw / 2), 0.5, 1.1);
  const crossH = clamp(num(spec.cross && spec.cross.h, 1.2), 0.6, 2.0);
  return { yaw, w, d, W, D, over, overG, ridge, eave, k, th, wallH, pw, pd, pEave, pRidge, pOver, pOverG, pk, crossH };
}

function windows(M) {
  const { W, D, wallH } = M,
    k = (v) => (Math.abs(v - 1) < 1e-3 ? 1 : v),
    sx = k(W / 7.7),
    sz = k(D / 9.32);
  const fit = (y, h, top) => {
    if (y + h <= top) return { y, h };
    const y0 = Math.min(y, top - h * 0.8);
    return { y: y0, h: top - y0 };
  };
  const side = { cz: -0.15 * sz, w: 1.76 * sz, ...fit(1.3, 0.74, wallH - 0.25), cols: 6, rows: 2 };
  return [
    { id: 'east', side: 'N', cx: 0, cz: -D / 2, w: 2.4 * sx, y: 1.3, h: 0.82, cols: 8, rows: 3 },
    { id: 'south', side: 'E', cx: W / 2, ...side },
    { id: 'north', side: 'W', cx: -W / 2, ...side },
  ];
}

export function build(g, spec, ctx) {
  const M = dims(spec, ctx);
  const seed = 1707;
  const cs = Math.cos(M.yaw),
    sn = Math.sin(M.yaw);
  const ground = (x, z) => {
    const v = ctx.ground ? ctx.ground(x * cs + z * sn, -x * sn + z * cs) : -0.15;
    return isFinite(v) ? v : -0.15;
  };
  const sun = ctx.sun
    ? [ctx.sun[0] * cs - ctx.sun[2] * sn, ctx.sun[1], ctx.sun[0] * sn + ctx.sun[2] * cs]
    : [0.6, 0.6, 0.5];
  const v4 = ctx.views && ctx.views.v4,
    vx = v4 && v4.pos ? v4.pos[0] * cs - v4.pos[2] * sn : 1;
  g.in(RY(M.yaw), () => chapel(g, M, ground, sun, seed, spec, vx < 0 ? -1 : 1));
  return { hero: true, lodDist: [60, 160] };
}

function chapel(g, M, ground, sun, seed, spec, hero) {
  const lod = g.lod;
  const { W, D, k, th, wallH, eave, ridge, over, overG, pw, pd, pEave, pRidge, pk, pOver, pOverG } = M;
  const hw = W / 2,
    hd = D / 2,
    hp = pw / 2;
  const red = C.red,
    age = 0.45;
  const foot = -0.04;
  const R = makeRng(seed);
  const paint = (s = 1, r = 0.5) => {
    g.use('siding', scale3(C.redTrim, s), 0.9);
    g.age = age;
    g.x1 = r;
    g.x2 = 0;
    g.panel = 0;
    g.mode = 0;
    g.aux = 0;
    g.ao = 1;
    g.ext = 0;
  };
  const roofTop = (x) => ridge - Math.abs(x) * k;
  const under = (x) => roofTop(x) - th;
  const pTop = (x) => pRidge - Math.abs(x) * pk;
  const pth = 0.08;
  const pUnder = (x) => pTop(x) - pth;
  const pWallH = pUnder(hp);
  const walls = rectWalls(-hw, -hd, hw, hd, foot);
  const knut = TUNE.knut;
  walls.forEach((Wl, wi) =>
    g.in(Wl.m, () => {
      const w = Wl.w,
        H = wallH - foot;
      const gable = Wl.side === 'S' || Wl.side === 'N';
      const top = gable
        ? [
            [0, H + 0.03],
            [w / 2, H + hw * k + 0.03],
            [w, H + 0.03],
          ]
        : [
            [0, H + 0.03],
            [w, H + 0.03],
          ];
      const ops = [],
        holes = [];
      for (const o of windows(M)) {
        if (o.side !== Wl.side) continue;
        const x = (o.cx - Wl.a[0]) * Wl.m[0] + (o.cz - Wl.a[1]) * Wl.m[2],
          y = o.y - foot;
        ops.push({
          id: o.id,
          kind: 'window',
          x,
          y,
          w: o.w,
          h: o.h,
          casing: 0.09,
          cols: o.cols,
          rows: o.rows,
          x0: x - o.w / 2,
          x1: x + o.w / 2,
          y0: y,
          y1: y + o.h,
        });
        holes.push([x - o.w / 2, y, x + o.w / 2, y + o.h]);
      }
      const marks = [];
      let hide = null;
      if (Wl.side === 'S') {
        hide = (x) => (Math.abs(x - w / 2) < hp - 0.15 ? pUnder(x - w / 2) - foot - 0.25 : -1);
        for (const s of [-1, 1])
          marks.push({ x: w / 2 + s * (hp + pOver), y: pTop(hp + pOver) - foot, len: 1.6, r: 0.12, k: 0.6 });
      }
      const special =
        Wl.side === 'S'
          ? [{ x: hero > 0 ? w - 0.42 : 0.42, tone: [red[0], red[1] * 1.5 + 0.008, red[2] * 2.2 + 0.01], wear: 0.4 }]
          : [];
      const cl = cladding(g, {
        batten: 0.02,
        w,
        top,
        pitch: TUNE.wpitch,
        gap: TUNE.wgap,
        col: gable ? red : [red[0] * 0.88, red[1] * 0.72, red[2] * 0.6],
        age,
        seed: seed + wi * 17,
        holes,
        ops,
        eave: 0.3,
        marks,
        hide,
        special,
        over: gable ? overG : over,
        corners: Wl.side === 'S' ? [-1, 1].map((s) => ({ x: w / 2 + s * hp, h: pWallH, len: 1.5 })) : [],
        fine: Wl.side === 'S' || Wl.n[0] * hero > 0.5,
        rows: Wl.side === 'S' || Wl.n[0] * hero > 0.5 ? 0.2 : 0.35,
      });
      Wl.panel = cl.id;
      for (const o of ops) window_(g, o, cl.id, seed + wi);
      if (lod < 2) {
        paint(0.8, 0.3);
        g.ao = 0.85;
        plank(g, 0, -0.05, -0.14, w, 0.04, 0.012, { back: false, seg: 3 });
        g.ao = 1;
      }
    }),
  );
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * hw,
        z = sz * hd;
      const x0 = x - sx * 0.14,
        x1 = x + sx * 0.17,
        z0 = z - sz * 0.14,
        z1 = z + sz * knut;
      const topAt = (xx) => under(xx) + 0.01;
      paint(1, rnd(sx + 2, sz + 2, 9));
      g.col = boardTint(red, rnd(sx + 5, sz + 5, 3), 0.6, 0.5);
      const top = topAt(x1);
      if (lod >= 1) {
        g.panel = walls.find((W_) => W_.n[2] * sz > 0.5).panel;
        g.mode = MODE.GEO;
        g.aux = 1;
        g.x3 = 0;
        g.bx(x0, foot, z0, x1, top, z1, { grain: 1, skip: 'yY' });
        g.panel = 0;
        g.aux = 0;
        continue;
      }
      g.bx(
        Math.min(x0, x1) + 0.02,
        foot - 0.012,
        Math.min(z0, z1) + 0.02,
        Math.max(x0, x1) - 0.02,
        top,
        Math.max(z0, z1) - 0.02,
        { grain: 1, skip: 'yY' },
      );
      const t = 0.028;
      const faces = [
        [x0, z1, x1, z1, 0, sz],
        [x1, z0, x1, z1, sx, 0],
        [x0, z, x0, z1, -sx, 0],
        [x, z0, x1, z0, 0, -sz],
      ];
      faces.forEach((f, i) => {
        const [ax, az, bx, bz, nx, nz] = f,
          L = Math.hypot(bx - ax, bz - az),
          n = L > 0.26 ? 2 : 1;
        for (let q = 0; q < n; q++) {
          const fm = (q + 0.5) / n;
          const cx = lerp(ax, bx, fm) - (nx * t) / 2,
            cz = lerp(az, bz, fm) - (nz * t) / 2;
          const r = rnd(i * 3 + q, sx * 7 + sz, 21);
          g.x1 = r;
          g.col = boardTint(red, r, rnd(q, i, 5), r * 0.9);
          const X = [0, 1, 0],
            Y = cross([nx, 0, nz], X);
          const sh = nz ? -k * sx * Y[0] : 0;
          const Wl = walls.find((W_) => W_.n[0] * nx + W_.n[2] * nz > 0.5);
          g.panel = Wl.panel;
          g.mode = MODE.GEO;
          g.aux = 1;
          g.x3 = 0;
          g.col = boardTint(red, 0.35 + 0.4 * r, rnd(q, i, 5), 0.2 + r * 0.6, 1.3);
          timber(g, [cx, foot - r * 0.015, cz], [cx, topAt(cx), cz], L / n - 0.003, t, [nx, 0, nz], {
            back: false,
            seg: 0.3,
            wob: 0.004,
            shearB: sh,
            fn: (g, s, nn) => {
              g.aux = nn[1] > 0.9 ? 1 : 0.5;
              g.x2 = (1 - smooth(0, 0.2, s)) * 0.4 + 0.1;
            },
          });
          g.panel = 0;
          g.aux = 0;
        }
      });
    }
  const roof = (o) => {
    const run = o.half,
      L = run * Math.hypot(1, o.k),
      len_ = o.z1 - o.z0;
    const res = [];
    for (const s of [1, -1]) {
      const a = s > 0 ? [run, o.yE, o.z1] : [-run, o.yE, o.z0],
        b = s > 0 ? [run, o.yE, o.z0] : [-run, o.yE, o.z1];
      const m = slopeFrame(a, b, [-s, o.k, 0]);
      const sunny = clamp(0.5 + s * sun[0]);
      g.push(m);
      const r = tiles(g, {
        w: len_,
        h: L,
        seed: o.seed + (s > 0 ? 1 : 2),
        pat: s === hero ? o.pat : undefined,
        placed: o.placed && s === hero,
        hero: s === hero,
        age: 0.6,
        lich: lerp(0.08, 0, sunny),
        sag: o.sag,
        detail: o.detail(s, len_),
        thick: 0.05,
        under: scale3(red, 0.85),
      });
      paint(0.9, 0.4 + s * 0.1);
      const fd = o.fascia || 0.14;
      if (lod < 2) plank(g, 0, 0.0, -fd, len_, 0.028, -0.025, { seg: 2.5, thin: 1 });
      else g.bx(0, 0.0, -fd, len_, 0.028, -0.004, { skip: 'yYxX' });
      if (lod === 0 && o.rafters) {
        const n = Math.round(len_ / 1.1),
          ol = o.over * Math.hypot(1, o.k);
        g.ao = 0.7;
        for (let i = 0; i <= n; i++) {
          const x = o.overG + 0.5 + ((len_ - 2 * o.overG - 1) * i) / n;
          g.x1 = rnd(i, s + 3, 4);
          plank(g, x - 0.04, 0.03, -0.17, x + 0.04, ol + 0.05, -0.05, { grain: 1, thin: 0, seg: 2 });
        }
        g.ao = 1;
      }
      g.pop();
      res.push({ m, ...r, L, len: len_ });
    }
    return res;
  };
  const barge = (half, yE, kk, og, depth, sd) => {
    const cs_ = 1 / Math.hypot(1, kk),
      sn_ = kk * cs_;
    const main = half > 3;
    for (const s of [-1, 1]) {
      const dir = [s * cs_, -sn_, 0],
        up = [s * sn_, cs_, 0];
      const apex = [0, yE + half * kk, og],
        L = half / cs_ + 0.03;
      const at = (u, v, z) => [apex[0] + dir[0] * u + up[0] * v, apex[1] + dir[1] * u + up[1] * v, apex[2] + z];
      const top = 0.075;
      const layers =
        lod >= 2
          ? [[0, depth, 0.03, 0]]
          : main
            ? [
                [0, depth * 0.7, 0.032, 0.03],
                [depth * 0.45, depth, 0.028, 0],
              ]
            : [
                [0, depth * 0.56, 0.032, 0.045],
                [depth * 0.4, depth, 0.028, 0],
              ];
      const Y = cross([0, 0, 1], dir);
      const sh = -Y[0] / dir[0];
      layers.forEach(([v0, v1, t, z], i) => {
        const vm = top - (v0 + v1) / 2,
          wd = v1 - v0;
        paint(1, rnd(sd, i, s + 2));
        const c0 = main ? C.barge : C.bargeP;
        g.col = i ? (main ? mix3(c0, [c0[0] * 0.7, c0[0] * 0.3, c0[0] * 0.25], 0.3) : scale3(c0, 0.85)) : c0;
        g.age = 0.5;
        const end = L - (top - vm) * kk * 0.5 - i * 0.02;
        const a = at(0, vm, z),
          b = at(end, vm, z);
        timber(g, a, b, wd, t, [0, 0, 1], {
          shearA: sh,
          shearB: sh * 0.6,
          seg: 0.35,
          wob: 0.004,
          bev: 0.006,
          edgeWear: 0.25,
          fn: (g, q, n, c1) => {
            const nz = noise2(q * L * 2.2 + sd * 7 + s, i * 3.3);
            g.col = scale3(c1, 0.9 + 0.2 * nz);
            g.x2 = n[0] * (dot(Y, up) > 0 ? 1 : -1) > 0.5 ? 0.35 : 0.05 + 0.3 * smooth(0.85, 1, q);
          },
        });
      });
      if (lod < 2) {
        paint(0.85, 0.6);
        g.ao = 0.75;
        for (const f of half > 3 ? [0.36, 0.7] : []) {
          const p = at(L * f, 0.07 - depth + 0.0, 0);
          plank(g, p[0] - 0.05, p[1] - 0.06, -0.05, p[0] + 0.05, p[1] + 0.1, og - 0.02, {
            grain: 2,
            thin: 0,
            seg: 1,
            capA: false,
          });
        }
        g.ao = 1;
      }
    }
    if (lod < 2) {
      paint(0.85, 0.2);
      g.ao = 0.75;
      const y = yE + half * kk;
      plank(g, -0.06, y - depth - 0.04, -0.05, 0.06, y - 0.12, og - 0.02, { grain: 2, thin: 0, capA: false });
      g.ao = 1;
    }
  };
  const z0r = -hd - overG,
    z1r = hd + overG;
  roof({
    half: hw + over,
    yE: eave,
    k,
    z0: z0r,
    z1: z1r,
    seed: seed + 100,
    pat: TUNE.pat2,
    sag: 0.07,
    detail: (s, L) => () => 1,
    rafters: true,
    over,
    overG,
  });
  g.in(T(0, 0, hd), () => barge(hw + over, eave, k, overG, 0.33, 1));
  g.in(chain(T(0, 0, -hd), RY(Math.PI)), () => barge(hw + over, eave, k, overG, 0.33, 2));
  {
    const cs_ = 1 / Math.hypot(1, k),
      sn_ = k * cs_,
      n = lod === 0 ? 3 : 1,
      L = z1r - z0r;
    const sagAt = (z) => -0.07 * Math.sin(Math.PI * clamp((z - z0r) / L));
    for (const s of [-1, 1]) {
      const up = [s * sn_, cs_, 0],
        dir = [s * cs_, -sn_, 0];
      const at = (u, v, z) => [dir[0] * u + up[0] * v, ridge + sagAt(z) + dir[1] * u + up[1] * v, z];
      for (let i = 0; i < n; i++) {
        paint(0.9, rnd(i, s + 3, 77));
        g.col = scale3(C.barge, 0.85 + 0.2 * rnd(i, s + 5, 78));
        g.age = 0.7;
        const a = z0r + (L * i) / n,
          b = z0r + (L * (i + 1)) / n;
        timber(g, at(0.07, 0.07, a), at(0.07, 0.07, b), 0.2, 0.05, up, {
          seg: 1.2,
          edgeWear: 0.5,
          wob: 0.003,
          capA: i === 0,
          capB: i === n - 1,
        });
      }
    }
  }
  const pz0 = hd,
    pz1 = hd + pd;
  const doorW = clamp(pw * 0.345, 0.9, 1.1);
  const E = entry(pz1, doorW + 0.26, ground, Math.min(pWallH + 0.2, pUnder(doorW / 2 + 0.15) - 0.3));
  const { doorY, doorH } = E;
  const pwalls = [
    { side: 'S', a: [-hp, pz1], b: [hp, pz1] },
    { side: 'E', a: [hp, pz1], b: [hp, pz0] },
    { side: 'W', a: [-hp, pz0], b: [-hp, pz1] },
  ];
  pwalls.forEach((Wl, wi) =>
    g.in(wallFrame(Wl.a, Wl.b, foot), () => {
      const w = Math.hypot(Wl.b[0] - Wl.a[0], Wl.b[1] - Wl.a[1]),
        H = pWallH - foot;
      const gable = Wl.side === 'S';
      const top = gable
        ? [
            [0, H + 0.03],
            [w / 2, H + hp * pk + 0.03],
            [w, H + 0.03],
          ]
        : [
            [0, H + 0.03],
            [w, H + 0.03],
          ];
      const ops = [],
        holes = [];
      if (gable) {
        const o = { kind: 'door', x: w / 2, y: doorY - foot, w: doorW, h: doorH, casing: 0.08 };
        o.x0 = o.x - doorW / 2;
        o.x1 = o.x + doorW / 2;
        o.y0 = o.y;
        o.y1 = o.y + doorH;
        ops.push(o);
        holes.push([o.x0, o.y0, o.x1, o.y1]);
      }
      const cl = cladding(g, {
        batten: 0.02,
        w,
        top,
        pitch: gable ? TUNE.ppitch : 0.24,
        gap: gable ? 0.025 : 0.08,
        dark: gable ? TUNE.gdark * 0.6 : 1,
        col: gable ? red : [red[0] * 0.88, red[1] * 0.72, red[2] * 0.6],
        age,
        seed: seed + 200 + wi * 13,
        holes,
        ops,
        eave: 0.25,
        rows: 0.15,
        fine: true,
        over: pOver,
        corners: gable ? [] : [{ x: Wl.side === 'E' ? w : 0, h: H, len: 1.5 }],
      });
      for (const o of ops) door(g, o, cl.id, E.top - foot);
      paint(1, 0.5);
      const cs2 = gable ? [0, 1] : Wl.side === 'E' ? [0] : [1];
      if (lod < 2)
        for (const c of cs2) {
          const xa = c ? w - 0.12 : -0.045,
            xb = c ? w + 0.045 : 0.12;
          g.x1 = rnd(wi, c, 8);
          g.col = boardTint(red, g.x1, 0.5, 0.4);
          plank(g, xa, -0.01, 0.0, xb, H, 0.065, { grain: 1, thin: 2, back: false, seg: 0.5, edgeWear: 0.35 });
        }
      if (lod < 2) {
        paint(0.7, 0.3);
        g.ao = 0.75;
        plank(g, 0, -0.06, -0.16, w, 0.03, -0.01, { back: false, seg: 3 });
        g.ao = 1;
      }
    }),
  );
  const pRun = hp + pOver,
    pYE = pTop(pRun);
  roof({
    half: pRun,
    yE: pYE,
    k: pk,
    z0: pz0 - 0.02,
    z1: pz1 + pOverG,
    seed: seed + 300,
    pat: TUNE.pat,
    placed: true,
    sag: 0.025,
    detail: () => () => 1,
    rafters: false,
    fascia: 0.13,
    over: pOver,
    overG: pOverG,
  });
  g.in(T(0, 0, pz1), () => barge(pRun, pYE, pk, pOverG, 0.28, 3));
  for (const s of [-1, 1]) {
    const cs_ = 1 / Math.hypot(1, pk),
      sn_ = pk * cs_,
      up = [s * sn_, cs_, 0],
      dir = [s * cs_, -sn_, 0];
    const at = (u, v, z) => [dir[0] * u + up[0] * v, pRidge + dir[1] * u + up[1] * v, z];
    paint(0.95, 0.3 + s * 0.1);
    g.col = scale3(C.bargeP, 0.95);
    g.age = 0.6;
    timber(g, at(0.055, 0.07, pz0), at(0.055, 0.07, pz1 + pOverG + 0.05), 0.16, 0.05, up, {
      seg: 0.5,
      edgeWear: 0.4,
      wob: 0.003,
    });
    if (lod < 2) {
      const L = pRun / cs_;
      paint(0.9, 0.7);
      g.col = C.bargeP;
      timber(g, at(0.05, 0.08, pz0 + 0.085), at(L, 0.08, pz0 + 0.085), 0.11, 0.022, up, { seg: 0.6 });
      timber(g, at(0.0, 0.11, pz0 + 0.045), at(L, 0.11, pz0 + 0.045), 0.09, 0.025, [0, 0, 1], {
        seg: 0.6,
        back: false,
      });
    }
  }
  crossOn(g, [0, ridge, z1r + 0.08], M.crossH);
  steps(g, 0, pz1, E);
  footing(g, -hw, -hd, hw, hd, foot - 0.02, ground, seed + 400, 'SENW');
  footing(g, -hp, pz0, hp, pz1, foot - 0.05, ground, seed + 500, 'SEW');
  if (lod < 2) {
    const Rc = makeRng(seed + 600);
    g.panel = 0;
    g.mode = 0;
    g.aux = 0;
    g.use('stone', C.stone, 0.9);
    g.age = 0.6;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = sx * (hw + 0.01),
          z = sz * (hd + 0.02),
          gb = ground(x, z),
          hh = Math.max(0.2, foot - gb + 0.1);
        g.col = scale3(mix3(C.stone, PAL.granitePink, 0.3 * Rc()), 0.8 + 0.25 * Rc());
        const turn = sx > 0 ? (sz > 0 ? 0 : 1) : sz < 0 ? 2 : 3;
        stone(g, x, foot - hh / 2 - 0.008, z, 0.215, hh / 2, 0.215, Rc, {
          yaw: (turn * Math.PI) / 2 + (Rc() - 0.5) * 0.2,
          corner: true,
        });
      }
  }
  if (lod < 2) {
    g.solid(-hw + 0.2, 0, -hd + 0.2, hw - 0.2, wallH, hd - 0.2);
    g.solid(-hp + 0.12, 0, pz0 - 0.2, hp - 0.12, pWallH, pz1 - 0.12);
  }
  g.anchor('door', [0, doorY, pz1], [0, 0, 1], { w: doorW });
  g.anchor('cross', [0, ridge + M.crossH, z1r], [0, 0, 1]);
}

function window_(g, o, panel, sd) {
  const st = g.state(),
    lod = g.lod,
    { x0, x1, y0, y1, cols, rows } = o,
    R = makeRng(sd);
  const rec = 0.06,
    cw = o.casing,
    nc = cols / 2;
  g.panel = panel;
  g.mode = MODE.TRIM;
  g.aux = 0;
  g.age = 0.42;
  const white = () => {
    g.use('trim', C.sash, 0.5);
    g.age = 0.4;
    g.x1 = R();
  };
  const red = () => {
    g.use('siding', C.redTrim, 0.9);
    g.age = 0.42;
    g.x1 = R();
  };
  const glz = (z, drawn) => {
    g.age = 0.1;
    const id = glazing(g, x0, y0, x1, y1, z, {
      cols: drawn ? cols : nc,
      rows: drawn ? rows : 1,
      sash: C.sash,
      seed: 0.37 + (sd % 7) * 0.05,
      room: 4,
      depth: 6,
      sill: o.y,
      drawn,
      recess: rec,
    });
    g.panels[id - 1].grid = [cols, rows];
    g.panels[id - 1].winId = o.id;
  };
  if (lod >= 2) {
    glz(0.04, true);
    g.restore(st);
    return;
  }
  white();
  g.mode = MODE.REVEAL;
  g.ao = 0.75;
  faceN(
    g,
    [
      [x0, y0, 0.03],
      [x0, y0, -rec],
      [x0, y1, -rec],
      [x0, y1, 0.03],
    ],
    [1, 0, 0],
  );
  faceN(
    g,
    [
      [x1, y0, 0.03],
      [x1, y0, -rec],
      [x1, y1, -rec],
      [x1, y1, 0.03],
    ],
    [-1, 0, 0],
  );
  faceN(
    g,
    [
      [x0, y1, 0.03],
      [x1, y1, 0.03],
      [x1, y1, -rec],
      [x0, y1, -rec],
    ],
    [0, -1, 0],
  );
  faceN(
    g,
    [
      [x0, y0, 0.03],
      [x1, y0, 0.03],
      [x1, y0, -rec],
      [x0, y0, -rec],
    ],
    [0, 1, 0],
  );
  g.mode = MODE.TRIM;
  g.ao = 1;
  const B = (a, b, c, d, z0, z1, ex = {}) => {
    g.x1 = R();
    plank(g, a, b, z0, c, d, z1, { thin: 2, back: false, wob: 0.001, ...ex });
  };
  B(x0 - cw, y0, x0, y1, 0, 0.06);
  B(x1, y0, x1 + cw, y1, 0, 0.06);
  B(x0 - cw, y1, x1 + cw, y1 + cw, 0, 0.062);
  timber(g, [x0 - cw - 0.04, y1 + cw + 0.012, 0.06], [x1 + cw + 0.04, y1 + cw + 0.012, 0.06], 0.12, 0.028, [0, 1, 0.3]);
  timber(g, [x0 - cw - 0.03, y0 - 0.03, 0.075], [x1 + cw + 0.03, y0 - 0.03, 0.075], 0.15, 0.05, [0, 1, 0.1]);
  B(x0, y0 - 0.03, x1, y0, 0, 0.07);
  red();
  B(x0 - cw, y0 - 0.15, x1 + cw, y0 - 0.055, 0, 0.06);
  glz(-rec, lod >= 1);
  if (lod === 0) {
    white();
    const s = 0.05,
      m = 0.011,
      z0 = -rec - 0.01,
      z1 = -rec + 0.035;
    const F = (a, b, c, d, e = z1) => plank(g, a, b, z0, c, d, e, { thin: 2, back: false, bev: 0.006, wob: 0, seg: 3 });
    F(x0, y0, x0 + s, y1);
    F(x1 - s, y0, x1, y1);
    F(x0 + s, y0, x1 - s, y0 + s * 1.15);
    F(x0 + s, y1 - s, x1 - s, y1);
    for (let i = 1; i < cols; i++) {
      const x = lerp(x0, x1, i / cols),
        t = i % 2 === 0 ? 0.04 : m;
      F(x - t, y0 + s, x + t, y1 - s, i % 2 === 0 ? z1 + 0.005 : z1 - 0.012);
    }
    for (let j = 1; j < rows; j++) {
      const y = lerp(y0, y1, j / rows);
      F(x0 + s, y - m, x1 - s, y + m, z1 - 0.013);
    }
  }
  g.restore(st);
}

function door(g, o, panel, sillY) {
  const st = g.state(),
    lod = g.lod,
    { x0, x1, y0, y1 } = o,
    R = makeRng(4242);
  const rec = 0.0,
    z = -rec,
    cx = (x0 + x1) / 2,
    H = y1 - y0,
    Wd = x1 - x0;
  g.panel = panel;
  g.mode = MODE.TRIM;
  g.aux = 0;
  g.x2 = 0;
  const red = (s = 1) => {
    g.use('siding', scale3(C.red, s), 0.9);
    g.age = 0.42;
    g.x1 = R();
  };
  const wy = y1 - 0.17,
    wr = 0.07;
  if (lod >= 2) {
    g.use('wood', C.door, 0.9);
    g.age = 0.5;
    faceN(
      g,
      [
        [x0, y0, 0.04],
        [x1, y0, 0.04],
        [x1, y1, 0.04],
        [x0, y1, 0.04],
      ],
      [0, 0, 1],
    );
    g.restore(st);
    return;
  }
  red();
  g.mode = MODE.REVEAL;
  g.ao = 0.8;
  faceN(
    g,
    [
      [x0, y0, 0.06],
      [x0, y0, z - 0.04],
      [x0, y1, z - 0.04],
      [x0, y1, 0.06],
    ],
    [1, 0, 0],
    [
      [y0, 0],
      [y0, 0.1],
      [y1, 0.1],
      [y1, 0],
    ],
  );
  faceN(
    g,
    [
      [x1, y0, 0.06],
      [x1, y0, z - 0.04],
      [x1, y1, z - 0.04],
      [x1, y1, 0.06],
    ],
    [-1, 0, 0],
    [
      [y0, 0],
      [y0, 0.1],
      [y1, 0.1],
      [y1, 0],
    ],
  );
  faceN(
    g,
    [
      [x0, y1, 0.06],
      [x1, y1, 0.06],
      [x1, y1, z - 0.04],
      [x0, y1, z - 0.04],
    ],
    [0, -1, 0],
  );
  g.mode = MODE.TRIM;
  g.ao = 1;
  const jw = 0.14;
  for (const [a, b] of [
    [x0 - jw, x0],
    [x1, x1 + jw],
  ]) {
    red();
    g.col = scale3(C.red, a < x0 ? 1.12 : 1.0);
    g.mode = MODE.GEO;
    g.aux = 1;
    g.x3 = 0;
    plank(g, a, -0.01, 0, b, y1, 0.055, {
      grain: 1,
      thin: 2,
      back: false,
      seg: 0.2,
      fn: (g, s, nn) => {
        g.aux = nn[1] > 0.9 ? 1 : 0.5;
        g.x2 = 0.3 * Math.exp(-((s - 0.55) ** 2) / 0.008) + 0.3 * (1 - smooth(0, 0.15, s));
      },
    });
    g.mode = MODE.TRIM;
    g.aux = 0;
  }
  red(1.05);
  timber(g, [x0 - jw - 0.06, y1 + 0.025, 0.05], [x1 + jw + 0.03, y1 + 0.022, 0.05], 0.1, 0.045, [0, 1, 0.2], {
    seg: 0.3,
    edgeWear: 0.3,
    wob: 0.003,
  });
  red(1.1);
  plank(g, x0 - 0.01, y0 - 0.08, z - 0.02, x1 + 0.01, y0 + 0.005, 0.1, {
    grain: 0,
    thin: 1,
    seg: 0.15,
    wob: 0.004,
    fn: (g, s) => {
      g.x2 = 0.5 * Math.exp(-((s - 0.5) ** 2) / 0.05);
    },
  });
  const sillTop = y0 - 0.095,
    sillN = Math.max(1, Math.round((sillTop - Math.min(sillY, sillTop - 0.01)) / 0.1));
  g.use('dark', [0.03, 0.01, 0.01]);
  faceN(
    g,
    [
      [x0, -0.03, 0.03],
      [x1, -0.03, 0.03],
      [x1, y0, 0.03],
      [x0, y0, 0.03],
    ],
    [0, 0, 1],
  );
  for (let i = 0; i < sillN; i++) {
    const a = lerp(-0.03, sillTop, i / sillN),
      b = lerp(-0.03, sillTop, (i + 1) / sillN);
    red(1.0 + 0.1 * R());
    plank(g, x0 - 0.01, a + 0.006, 0, x1 + 0.01, b - 0.004, 0.075, { grain: 0, thin: 2, back: false, seg: 0.3 });
  }
  g.panel = 0;
  g.mode = 0;
  g.use('wood', [0.02, 0.02, 0.025], 0.9);
  faceN(
    g,
    [
      [x0, y0, z - 0.04],
      [x1, y0, z - 0.04],
      [x1, y1, z - 0.04],
      [x0, y1, z - 0.04],
    ],
    [0, 0, 1],
  );
  const n = 8;
  const hs = [];
  let tot = 0;
  for (let i = 0; i < n; i++) {
    const v = 0.88 + 0.24 * R();
    hs.push(v);
    tot += v;
  }
  g.panel = g.addPanel({
    kind: PANEL.PLAIN,
    x0,
    y0,
    z0: z,
    w: Wd,
    h: H,
    prof: [1, 1, 0, 0],
    seed: 0.4,
    dx0: x0,
    col: C.doorWorn,
    misc: [TUNE.dwear, TUNE.dgain, 0, CHAPEL],
  });
  const J = [y0];
  for (let i = 0; i < n; i++) J.push(J[i] + (hs[i] / tot) * H);
  const joint = (i, u) =>
    i === 0 || i === n
      ? J[i]
      : J[i] + (rnd(i, 1, 77) - 0.5) * 0.008 * (u - 0.5) + (noise2(u * 3 + i * 5.3, 2.2) - 0.5) * 0.004;
  const gapAt = (i, u) => 0.005 + 0.006 * noise2(u * 2.5 + i * 3.7, 8.1) ** 2 + 0.003 * rnd(i, 2, 77);
  g.use('wood', C.door, 0.85);
  g.age = 0.4;
  for (let i = 0; i < n; i++) {
    const ph = J[i + 1] - J[i];
    const r = R(),
      r2 = R(),
      r3 = R();
    g.x1 = r;
    g.ext = ph / 2;
    const base = scale3(C.door, 0.88 + 0.26 * r);
    const nx = lod ? 4 : 16,
      rowsF = lod ? [0, 0.5, 1] : [0, 0.05, 0.26, 0.5, 0.74, 0.95, 1];
    const b = g.nv,
      K = rowsF.length,
      dz = (r - 0.5) * 0.005,
      tilt = 0.003 + (r2 - 0.5) * 0.006,
      cup = (r3 - 0.4) * 0.004;
    const Zp = (u, f) =>
      z +
      dz +
      (noise2(u * 2 + i * 7, f) - 0.5) * 0.001 +
      cup * (1 - (2 * f - 1) ** 2) +
      tilt * (f - 0.5) +
      (r2 - 0.5) * 0.005 * (u - 0.5);
    g.col = base;
    for (let q = 0; q <= nx; q++) {
      const u = q / nx,
        x = lerp(x0 + 0.004, x1 - 0.004, u);
      const ya = joint(i, u) + (i ? gapAt(i, u) / 2 : 0),
        yb = joint(i + 1, u) - (i < n - 1 ? gapAt(i + 1, u) / 2 : 0);
      for (let k = 0; k < K; k++) {
        const f = rowsF[k],
          rim = !lod && (k === 0 || k === K - 1);
        g.ao = rim ? 0.7 : 1;
        const ny = rim ? (k ? 0.5 : -0.5) : -(Zp(u, f + 0.05) - Zp(u, f - 0.05)) / (0.1 * ph);
        const nx_ = -(Zp(u + 0.02, f) - Zp(u - 0.02, f)) / (0.04 * Wd);
        g.vert(x, lerp(ya, yb, f), Zp(u, f) - (rim ? 0.005 : 0), nx_, ny, 1, x + i * 3, (f - 0.5) * ph);
      }
    }
    for (let q = 0; q < nx; q++)
      for (let k = 0; k < K - 1; k++) {
        const a = b + q * K + k;
        g.quadI(a, a + K, a + K + 1, a + 1);
      }
    if (lod) continue;
    const keep = g.state();
    g.use('iron', C.iron, 0.6);
    g.ext = 0;
    g.age = 0.25;
    g.panel = 0;
    g.x2 = 0;
    g.ao = 1;
    for (const fx of [0.08, 0.92])
      for (const fy of [0.3, 0.7]) {
        const px = lerp(x0, x1, fx) + (R() - 0.5) * 0.01,
          py = lerp(J[i], J[i + 1], fy),
          pz = Zp(fx, fy);
        g.bx(px - 0.005, py - 0.005, pz - 0.006, px + 0.005, py + 0.005, pz + 0.005, { skip: 'z' });
      }
    g.restore(keep);
  }
  g.ext = 0;
  g.ao = 1;
  g.panel = 0;
  g.x2 = 0;
  g.push(chain(T(cx, wy, z + 0.016), RX(Math.PI / 2)));
  g.use('wood', scale3(C.door, 1.3), 0.8);
  g.age = 0.4;
  g.lathe(
    [
      [wr + 0.012, -0.02],
      [wr + 0.01, 0.007],
      [wr, 0.005],
    ],
    lod ? 12 : 32,
  );
  g.use('glass', [0.22, 0.215, 0.245], 0.1, 0.8);
  g.lathe(
    [
      [wr + 0.002, 0.005],
      [0, 0.005],
    ],
    lod ? 12 : 32,
  );
  g.pop();
  if (lod === 0) {
    g.use('iron', C.iron, 0.6);
    g.age = 0.2;
    const hx = x1 - 0.1,
      hy = y0 + 0.92;
    g.push(chain(T(hx, hy, z + 0.012), RX(Math.PI / 2)));
    g.lathe(
      [
        [0.03, -0.02],
        [0.03, 0.004],
        [0.009, 0.007],
        [0.009, 0.022],
        [0, 0.024],
      ],
      12,
    );
    g.pop();
    const ring = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ring.push([hx + Math.sin(a) * 0.036, hy - 0.033 + Math.cos(a) * 0.036, z + 0.032 - (1 - Math.cos(a)) * 0.005]);
    }
    g.tube(ring, 0.0055, { seg: 6, caps: false, up: [0, 0, 1] });
    plank(g, hx - 0.022, hy - 0.2, z - 0.01, hx + 0.022, hy - 0.12, z + 0.018, {
      thin: 2,
      back: false,
      bev: 0.004,
      wob: 0,
    });
  }
  g.restore(st);
}

function hewn(g, a, b, w, t, sd, shade) {
  if (g.lod >= 1) {
    timber(g, a, b, w, t, [0, 0, 1]);
    return;
  }
  const v = sub(b, a),
    L = len(v),
    X = scale(v, 1 / L),
    Z = [0, 0, 1],
    Y = cross(Z, X);
  g.push(frame(a, X, Y, Z));
  const c0 = g.col,
    n = Math.ceil(L / 0.045);
  const sides = [
    [
      [1, 0],
      [0, 1],
    ],
    [
      [0, 1],
      [-1, 0],
    ],
    [
      [-1, 0],
      [0, -1],
    ],
    [
      [0, -1],
      [1, 0],
    ],
  ];
  const half = (d) => (d[0] ? w : t) / 2;
  const fr = [-1, -0.86, -0.5, -0.12, 0, 0.12, 0.5, 0.86, 1];
  sides.forEach(([N, Tn], si) => {
    const hn = half(N),
      ht = half(Tn),
      base = g.nv,
      K = fr.length;
    const chk = 0.3 + 0.4 * rnd(si, sd, 1),
      chkAt = (rnd(si, sd, 2) - 0.5) * 0.8;
    g.ext = ht;
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        x = s * L;
      const open = smooth(chk - 0.25, chk, s) * (1 - smooth(chk + 0.1, chk + 0.3, s));
      const wob = (noise2(x * 4 + sd, si * 3.1) - 0.5) * 0.012 + (noise2(x * 17 + sd, si * 5.1) - 0.5) * 0.005;
      for (let k = 0; k < K; k++) {
        let f = fr[k];
        if (k >= 3 && k <= 5) f = chkAt + f * 0.5 + (noise2(x * 6, si + sd) - 0.5) * 0.1;
        const rim = Math.abs(fr[k]) === 1;
        let dn = hn + wob - (rim ? 0.012 : 0) - (k === 4 ? 0.012 * open : 0);
        const dt = f * (ht - (rim ? 0.012 : 0.012)) * (rim ? 1 : 1);
        const dt2 = rim ? Math.sign(f) * (ht - 0.006) : dt;
        if (rim) dn = hn - 0.006 + wob * 0.5;
        const py = N[0] * dn + Tn[0] * dt2,
          pz = N[1] * dn + Tn[1] * dt2;
        const ny = N[0] + (rim ? Tn[0] * f : 0),
          nz = N[1] + (rim ? Tn[1] * f : 0);
        let c = shade(s, N, c0, noise2(x * 5 + si * 9 + sd, f * 2.5) * 0.6 + noise2(x * 13 + si * 4, f * 5 + sd) * 0.4);
        if (k === 4) c = scale3(c, 1 - 0.7 * open);
        g.col = c;
        g.vert(x, py, pz, 0, ny, nz, x + sd * 3 + si, dt2);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < K - 1; k++) {
        const q = base + i * K + k;
        g.quadI(q, q + 1, q + K + 1, q + K);
      }
  });
  g.col = scale3(c0, 0.8);
  g.ext = 0;
  for (const [x, sg] of [
    [0, -1],
    [L, 1],
  ])
    faceN(
      g,
      [
        [x, -w / 2 + 0.006, -t / 2 + 0.006],
        [x, w / 2 - 0.006, -t / 2 + 0.006],
        [x, w / 2 - 0.006, t / 2 - 0.006],
        [x, -w / 2 + 0.006, t / 2 - 0.006],
      ],
      [sg, 0, 0],
    );
  g.col = c0;
  g.pop();
}

function crossOn(g, p, h) {
  const st = g.state(),
    lod = g.lod;
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.x2 = 0;
  g.use('wood', lod ? scale3(C.cross, 0.95) : C.cross, 0.9);
  g.age = 0.9;
  g.x1 = 0.37;
  const t = 0.11 * clamp(h / 1.2, 0.85, 1.15),
    span = h * 0.74,
    armY = h * 0.7;
  g.push(chain(T(p[0], p[1], p[2] + t / 2), RZ(0.012)));
  const aged = (c0, k, nz) =>
    scale3(mix3(c0, [c0[0] * 0.95, c0[0] * 0.82, c0[0] * 0.7], k), (1.2 - 0.6 * k) * (0.55 + 0.9 * nz));
  hewn(g, [0, -0.36, 0], [0, h, 0], t, t * 0.85, 3, (s, N, c0, nz) =>
    aged(c0, clamp(1 - smooth(0.15, 0.75, s + (nz - 0.5) * 0.5)), nz),
  );
  g.x1 = 0.71;
  hewn(g, [-span / 2, armY, 0.006], [span / 2, armY + 0.006, 0.006], t * 0.9, t * 0.82, 8, (s, N, c0, nz) =>
    scale3(aged(c0, clamp(0.75 - s * 0.8 + (nz - 0.5)), nz), N[0] > 0 ? 1.15 : N[0] < 0 ? 0.7 : 1),
  );
  if (lod === 0) {
    g.use('iron', C.iron, 0.6);
    g.age = 0.7;
    for (const y of [-0.24, -0.08, armY]) {
      g.push(chain(T(0, y, t * 0.43), RX(Math.PI / 2)));
      g.lathe(
        [
          [0.013, -0.005],
          [0.013, 0.01],
          [0, 0.014],
        ],
        8,
      );
      g.pop();
    }
  }
  g.pop();
  g.restore(st);
}

function entry(z, w, ground, maxTop) {
  const hw = w / 2,
    tread = 0.3;
  const span = (d0, d1, half) => {
    let hi = -1e9,
      lo = 1e9;
    for (const fx of [-1, -0.5, 0, 0.5, 1])
      for (const fz of [0, 0.5, 1]) {
        const v = ground(fx * half, z + lerp(d0, d1, fz));
        hi = Math.max(hi, v);
        lo = Math.min(lo, v);
      }
    return [hi, lo];
  };
  const climb = ground(0, z + 1.2) - ground(0, z + 0.1);
  const land = lerp(0.95, 0.55, smooth(0.03, 0.2, climb));
  const [gL, gLo] = span(0.1, land + 0.07, hw);
  const [gF] = span(land + 0.07, land + 0.07 + tread, hw + 0.15);
  const doorMax = Math.max(0.3, Math.min(0.62, maxTop - 1.56));
  const doorY = clamp(Math.max(gL + 0.42, gF + 0.3), 0.24, doorMax);
  const doorH = clamp(maxTop - doorY, 1.45, 1.66);
  const top = Math.min(doorY - 0.02, Math.max(doorY - 0.15, gL + 0.1));
  const tiers = [{ top, d0: 0.07, d1: land + 0.07, l: hw + 0.04, r: hw - 0.04 }];
  let drop = top - gF;
  if (drop > 0.2) {
    let n = clamp(Math.round(drop / 0.15), 2, 6);
    const [gE] = span(land + 0.07 + (n - 2) * tread, land + 0.07 + (n - 1) * tread, hw + 0.15);
    drop = top - gE;
    n = clamp(Math.round(drop / 0.15), 2, 6);
    const rise = clamp(drop / (n + 0.6), 0.1, 0.2);
    let y = top - (n === 2 ? clamp(drop * 0.55, 0.12, 0.2) : rise * 1.3);
    for (let i = 1; i < n; i++) {
      const d0 = land + 0.07 + (i - 1) * tread,
        d1 = d0 + tread,
        l = hw + 0.04 + i * 0.1,
        r = hw - 0.04 + i * 0.03;
      const [gi] = span(d0, d1, hw + i * 0.15);
      if (y < gi + 0.04) break;
      tiers.push({ top: y, d0, d1, l, r });
      y -= rise;
    }
  }
  const [, low] = span(0.1, tiers[tiers.length - 1].d1, hw + 0.3);
  return { doorY, doorH, top, tiers, low: Math.min(low, gLo) };
}

function steps(g, x, z, E) {
  const st = g.state(),
    lod = g.lod,
    R = makeRng(909);
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.x2 = 0;
  g.x3 = 0;
  const sp = g.addPanel({
    kind: PANEL.PLAIN,
    x0: x,
    y0: E.top,
    z0: z,
    w: 2,
    h: 2,
    prof: [1, 1, 0, 0],
    seed: 0.7,
    col: C.step,
    misc: [1, TUNE.sgain, 1, CHAPEL],
  });
  const tone = (k = 1, t = C.step) => {
    const r = R();
    g.x1 = r;
    g.col = scale3(t, (0.92 + 0.16 * r) * k);
  };
  const zb = z + 0.07,
    n = E.tiers.length;
  g.push(chain(T(x, E.top, z), RZ(0.012), T(-x, -E.top, -z)));
  E.tiers.forEach((T_, i) => {
    const top = T_.top,
      xa = x - T_.l,
      xb = x + T_.r,
      zf = z + T_.d1,
      last = i === n - 1;
    const bot = last ? Math.min(top - 0.12, E.low) - 0.15 : E.tiers[i + 1].top - 0.02;
    const th = i ? 0.06 : 0.05;
    g.use('deck', C.step, 0.85);
    g.age = 0.45;
    g.panel = sp;
    if (lod >= 2) {
      g.bx(xa, bot, zb, xb, top, zf, { skip: 'yz' });
      return;
    }
    const zStart = i === 0 ? zb : z + T_.d0 - 0.03;
    const nb = Math.max(1, Math.round((zf - zStart) / 0.16)),
      bw = (zf - zStart) / nb;
    const worn = (g, s, nn, c0) => {
      const m = Math.exp(-((s - 0.5) ** 2) / 0.05);
      g.x2 = m;
      g.col = scale3(c0, 0.92 + 0.16 * noise2(s * 6, g.x1 * 40));
    };
    for (let q = 0; q < nb; q++) {
      tone(i ? 0.9 : 1);
      const a = zStart + q * bw + 0.004,
        b = zStart + (q + 1) * bw - 0.004 + (q === nb - 1 ? 0.015 : 0),
        j = (R() - 0.5) * 0.008,
        j2 = (R() - 0.5) * 0.008;
      const zc = (a + b) / 2,
        e0 = R() * 0.04,
        e1 = R() * 0.04;
      timber(
        g,
        [xa - 0.03 + e0, top - th / 2 + j, zc],
        [xb + 0.03 - e1, top - th / 2 + j2, zc + (R() - 0.5) * 0.012],
        b - a,
        th,
        [0, 1, (R() - 0.5) * 0.03],
        { seg: 0.12, wob: 0.006, bev: 0.01, bow: -0.008, fn: worn },
      );
    }
    if (i > 0)
      for (const [e, s, wd] of [
        [xa, -1, T_.l - E.tiers[i - 1].l],
        [xb, 1, T_.r - E.tiers[i - 1].r],
      ]) {
        if (wd < 0.05) continue;
        tone(0.9);
        plank(g, e - s * (wd + 0.02), top - th, zb, e + s * 0.02, top - 0.006, zStart, {
          grain: 2,
          thin: 1,
          seg: 0.2,
          wob: 0.006,
          bev: 0.012,
        });
      }
    g.use('wood', C.step, 0.9);
    g.age = 0.65;
    g.x2 = 0;
    const rt = top - th + 0.004,
      rows = rt - bot > 0.3 && lod === 0 ? [rt, rt - 0.17, bot] : [rt, bot];
    const rough = (g, s, nn, c0) => {
      g.col = scale3(c0, 0.8 + 0.4 * noise2(s * 7, g.x1 * 30));
    };
    for (let q = 0; q < rows.length - 1; q++) {
      const y1 = rows[q] - (q ? 0.008 : 0),
        y0 = rows[q + 1];
      tone(1, C.riser);
      const notch = i === 0 && lod === 0 ? 0.05 : 0.01;
      plank(g, xa + 0.01, y0, zf - 0.045, xb - notch, y1, zf, {
        grain: 0,
        thin: 2,
        back: false,
        seg: 0.12,
        wob: 0.008,
        bev: 0.008,
        fn: rough,
      });
      for (const [e, s] of [
        [xa, -1],
        [xb, 1],
      ]) {
        tone(1.05, C.riser);
        const ze = i === 0 && lod === 0 ? zf - 0.13 : zf - 0.04;
        plank(g, e, y0, zb, e - s * 0.045, y1, ze, { grain: 2, thin: 0, seg: 0.2, wob: 0.007, fn: rough });
      }
    }
    if (lod === 0) {
      g.panel = 0;
      g.use('wood', scale3(C.step, 0.15), 0.9);
      g.ao = 0.4;
      g.bx(xa + 0.04, bot, zb, xb - 0.04, top - th + 0.012, zf - 0.04, { skip: 'yz' });
      g.ao = 1;
    }
  });
  g.pop();
  g.restore(st);
}

function footing(g, x0, z0, x1, z1, top, ground, seed, sides) {
  const st = g.state(),
    lod = g.lod,
    R = makeRng(seed);
  g.panel = 0;
  g.mode = 0;
  g.aux = 0;
  g.age = 0.6;
  for (const Wl of rectWalls(x0, z0, x1, z1, 0)) {
    if (!sides.includes(Wl.side)) continue;
    const gAt = (u) => {
      const p = xf(Wl.m, [u, 0, 0.1]);
      return ground(p[0], p[2]);
    };
    g.push(Wl.m);
    const porch = sides === 'SEW';
    if (porch && lod < 2) g.use('dark', [0.025, 0.022, 0.02]);
    else {
      g.use('stone', scale3(C.stone, lod >= 2 ? 0.6 : 0.4), 0.9);
      g.ao = 0.6;
    }
    const n = Math.max(1, Math.ceil(Wl.w / 1.5));
    for (let i = 0; i < n; i++) {
      const a = (Wl.w * i) / n,
        b = (Wl.w * (i + 1)) / n;
      const zb = lod >= 2 ? -0.05 : porch ? -0.4 : -0.1;
      faceN(
        g,
        [
          [a + (i ? 0 : lod >= 2 || !porch ? 0 : 0.15), Math.min(gAt(a), top) - 0.4, zb],
          [b - (i < n - 1 ? 0 : lod >= 2 || !porch ? 0 : 0.15), Math.min(gAt(b), top) - 0.4, zb],
          [b - (i < n - 1 ? 0 : lod >= 2 || !porch ? 0 : 0.15), top + 0.05, zb],
          [a + (i ? 0 : lod >= 2 || !porch ? 0 : 0.15), top + 0.05, zb],
        ],
        [0, 0, 1],
      );
    }
    g.ao = 1;
    if (lod < 2) {
      g.use('stone', C.stone, 0.9);
      const Rs = makeRng(seed + Wl.side.charCodeAt(0) * 7);
      let u = porch ? -0.05 : 0.06;
      while (u < Wl.w - (porch ? 0 : 0.2)) {
        const corner = u < 0.1 || u > Wl.w - (porch ? 0.6 : 0.9);
        const len_ = Math.min(
            corner ? (porch ? 0.45 : 0.55) + Rs() * 0.25 : 0.28 + Rs() * Rs() * 0.9,
            porch ? 9 : Math.max(0.3, Wl.w - 0.06 - u),
          ),
          c = clamp(u + len_ / 2, 0.2, Wl.w - 0.2),
          gb = gAt(c);
        const r = Rs(),
          skipIt = !corner && porch && r < 0.6 && top - gb < 0.5;
        let y = top + 0.03,
          row = 0;
        const tall = Math.max(0.4, (top - gb) / 3);
        if (!skipIt)
          while (y > gb - 0.05 && row < 4) {
            const hh = clamp(y - gb + 0.12, 0.2, tall) * (0.85 + 0.3 * Rs());
            g.col = scale3(mix3(C.stone, PAL.granitePink, Rs() * 0.6), 0.65 + 0.5 * Rs());
            g.age = 0.5 + 0.4 * Rs();
            stone(
              g,
              c + (Rs() - 0.5) * 0.03,
              y - hh / 2,
              -0.13 + Rs() * 0.09,
              (len_ / 2) * (row ? 1.05 : 1.02),
              hh / 2 + 0.01,
              0.2,
              Rs,
              { yaw: (Rs() - 0.5) * 0.2 },
            );
            y -= hh * 0.92;
            row++;
          }
        if (!skipIt && lod === 0 && Rs() < 0.5 && top - gb < 0.8) {
          g.col = scale3(C.stone, 0.7 + 0.4 * Rs());
          stone(g, c + len_ / 2, Math.max(gb, top - 0.3) + 0.03, -0.06, 0.09, 0.07, 0.1, Rs);
        }
        u += len_ * (0.95 + Rs() * 0.08 + (porch ? 0.3 : 0));
      }
    }
    g.pop();
  }
  if (lod < 2) {
    g.use('dark', [0.02, 0.02, 0.02]);
    faceN(
      g,
      [
        [x0, top, z0],
        [x1, top, z0],
        [x1, top, z1],
        [x0, top, z1],
      ],
      [0, -1, 0],
    );
  }
  g.restore(st);
}
