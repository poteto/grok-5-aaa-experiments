import * as __onpath from '../../core/eng/onpath.js';
//
//
import { V, SUN_DIR, rng, clamp, mix, sm, sub, norm, cross } from './site.js';
import { group, ubuf, sbuf, culler, COMMON } from './gpu.js';

//
function canopy(S, cx, cz, R) {
  const N = Math.ceil((2 * R) / 10),
    top = new Float32Array(N * N).fill(-1e9),
    x0 = cx - R,
    z0 = cz - R;
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / 10),
      j = Math.floor((z - z0) / 10);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  };
  const T = S.ctx.forest?.trees || [];
  let n = 0;
  for (const t of T) {
    if (!t) continue;
    const k = idx(t.x, t.z);
    if (k >= 0) {
      n++;
      top[k] = Math.max(top[k], (t.y ?? S.H(t.x, t.z)) + (t.height || 20));
    }
  }
  //
  if (n < 50 && S.T.forestAt)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = x0 + i * 10 + 5,
          z = z0 + j * 10 + 5;
        if (S.T.forestAt(x, z) > 0.45) top[j * N + i] = S.H(x, z) + 20;
      }
  const at = (x, z) => {
    const k = idx(x, z);
    return k < 0 ? -1e9 : top[k];
  };
  const cover = (x, z, r = 2) => {
    let n = 0;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (at(x + i * 10, z + j * 10) > -1e8) n++;
    return n / (2 * r + 1) ** 2;
  };
  const hidden = (cam, p) => {
    const v = sub(cam.o, p),
      L = Math.hypot(v[0], v[2]);
    let n = 0;
    for (let k = 10; k < 500; k += 10) {
      const u = k / L;
      if (at(p[0] + v[0] * u, p[2] + v[2] * u) > p[1] + v[1] * u) n++;
    }
    return n;
  };
  return { at, cover, hidden };
}

export function placeHamlet(S, cue, o = {}) {
  const val = S.T.valley,
    cam = S.close[1],
    span = o.span ?? 450;
  const rx = (z) => (val ? val.riverX(z) : V.riverX(z)),
    rh = (z) => (val ? val.riverHalf(z) : V.riverHalf(z)),
    ry = (z) => (val ? val.riverY(z) : V.valleyY(z));
  const C = canopy(S, cue.x, cue.z + 200, Math.max(span, 100) + 450);
  let best = null;
  const bare = (x, z) => (S.T.screeAt ? S.T.screeAt(x, z) || 0 : 0);
  const st = span < 200 ? 10 : 20;
  for (let z = cue.z - span; z <= cue.z + span; z += st)
    for (let x = cue.x - span; x <= cue.x + span; x += st) {
      const e = Math.abs(x - rx(z)) - rh(z);
      if (e < 50) continue;
      const y = S.H(x, z),
        p = [x, y + 6, z];
      if (y > ry(z) + 45) continue;
      const cr = C.cover(x, z, 3);
      if (cr > 0.6) continue;
      if (!S.close.every((c) => S.inFrame(c, p, 0.1))) continue;
      const g = S.grad(x, z, 25),
        sl = Math.hypot(g[0], g[1]);
      if (sl > 0.22) continue;
      //
      let sun = 0;
      for (const [a, b] of [
        [0, 0],
        [30, 0],
        [-30, 0],
        [0, 40],
        [0, -40],
      ])
        sun += S.sun([x + a, S.H(x + a, z + b) + 5, z + b], 0.06) / 5;
      if (sun < 0.6 || !S.sees(cam.o, p)) continue;
      const q = cam.proj(p);
      let sc =
        -cr * 8 -
        Math.min(C.hidden(cam, p), 6) * 1.2 +
        14 * sun -
        sl * 10 -
        5 * bare(x, z) -
        Math.hypot(x - cue.x, z - cue.z) / (o.pull || 200);
      if (o.aim) sc -= 20 * Math.hypot(q[0] - o.aim[0], q[1] - o.aim[1]);
      if (!best || sc > best.sc) best = { sc, x, y, z, side: Math.sign(x - rx(z)), crowd: +cr.toFixed(2), q };
    }
  if (!best) best = { x: cue.x, y: S.H(cue.x, cue.z), z: cue.z, side: Math.sign(cue.x - rx(cue.z)) || 1, crowd: 0 };
  best.canopy = C;
  return best;
}

export function buildHamlet(S, site, o = {}) {
  const R = rng(o.seed || 12),
    M = [],
    K = o.scale || 1.6,
    chim = [];
  const val = S.T.valley;
  const sunAt = (x, y, z) => S.sun([x, y, z], 0.03);
  const lit = Math.max(0.7, sunAt(site.x, site.y + 8, site.z));
  let cur = lit;
  //
  let mat = 0,
    seed = 0;
  const vert = (p, n, c, ao = 1, uv = [0, 0]) =>
    M.push(p[0], p[1], p[2], ao, n[0], n[1], n[2], cur, c[0], c[1], c[2], 0, uv[0], uv[1], mat, seed);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const quad = (a, b, c, d, col, ao = [1, 1, 1], up, uv) => {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (up && n[0] * up[0] + n[1] * up[1] + n[2] * up[2] < 0) n = n.map((v) => -v);
    const L = dist(a, b),
      H = dist(a, d),
      t = uv || [
        [0, 0],
        [L, 0],
        [L, H],
        [0, H],
      ];
    vert(a, n, col, ao[0], t[0]);
    vert(b, n, col, ao[1], t[1]);
    vert(c, n, col, ao[2], t[2]);
    vert(a, n, col, ao[0], t[0]);
    vert(c, n, col, ao[2], t[2]);
    vert(d, n, col, ao[3], t[3]);
  };
  const tri = (
    a,
    b,
    c,
    col,
    up,
    uv = [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  ) => {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (up && n[0] * up[0] + n[1] * up[1] + n[2] * up[2] < 0) n = n.map((v) => -v);
    vert(a, n, col, 1, uv[0]);
    vert(b, n, col, 1, uv[1]);
    vert(c, n, col, 1, uv[2]);
  };
  const frameAt = (x, z, yaw, k = K) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      y = S.H(x, z);
    return (a, h, b) => [x + (a * c - b * s) * k, y + h * k, z + (a * s + b * c) * k];
  };
  const box = (F, x0, x1, y0, y1, z0, z1, col, top = col) => {
    const P = (i, j, k) => F(i ? x1 : x0, j ? y1 : y0, k ? z1 : z0),
      C = F((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const face = (a, b, c, d, cl, ao) =>
      quad(
        a,
        b,
        c,
        d,
        cl,
        ao,
        sub(a, C).map((v, i) => v + sub(c, C)[i]),
      );
    const ao = [0.55, 0.55, 1, 1],
      lx = (x1 - x0) * K,
      lz = (z1 - z0) * K,
      uv = (l) => [
        [0, y0 * K],
        [l, y0 * K],
        [l, y1 * K],
        [0, y1 * K],
      ];
    const f2 = (a, b, c, d, l) =>
      quad(
        a,
        b,
        c,
        d,
        col,
        ao,
        sub(a, C).map((v, i) => v + sub(c, C)[i]),
        uv(l),
      );
    f2(P(0, 0, 0), P(1, 0, 0), P(1, 1, 0), P(0, 1, 0), lx);
    f2(P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1), lx);
    f2(P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0), lz);
    f2(P(1, 0, 0), P(1, 0, 1), P(1, 1, 1), P(1, 1, 0), lz);
    const m0 = mat;
    mat = 0;
    face(P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1), top);
    mat = m0;
  };
  const Q = rng(77),
    sc_ = (c, k, t = [1, 1, 1]) => c.map((v, i) => v * k * t[i]);
  const foot = []; //
  //
  const slope = (a, b, c, d, col) => {
    const L = dist(a, b),
      H = dist(a, d);
    mat = 1;
    seed = Math.floor(Q() * 97);
    quad(
      a,
      b,
      c,
      d,
      col,
      [0.85, 0.85, 1.05, 1.05],
      [0, 1, 0],
      [
        [0, 0],
        [L, 0],
        [L, H],
        [0, H],
      ],
    );
    mat = 0;
  };
  const walls_ = (F, ...a) => {
    mat = 2;
    seed = Math.floor(Q() * 97);
    box(F, ...a);
    mat = 0;
  };
  const house = (x, z, yaw, L, W, H, roof, wall, smoke) => {
    const F = frameAt(x, z, yaw),
      l = L / 2,
      w = W / 2,
      r = H + W * 0.5,
      e = 0.7,
      C = F(0, H / 2, 0);
    cur = Math.max(0.5, sunAt(x, S.H(x, z) + 8, z));
    foot.push([x, z, L * K * 0.6, (H + W * 0.3) * K]);
    walls_(F, -l, l, -3, H, -w, w, wall);
    for (const s of [-1, 1]) {
      slope(F(-l - e, H - 0.4, s * (w + e)), F(l + e, H - 0.4, s * (w + e)), F(l + e, r, 0), F(-l - e, r, 0), roof);
      mat = 2;
      tri(F(s * l, H, -w), F(s * l, H, w), F(s * l, r, 0), wall, sub(F(s * l, H, 0), C), [
        [0, H * K],
        [W * K, H * K],
        [w * K, r * K],
      ]);
      mat = 0;
      //
      const nb = Math.max(2, Math.round(L / 5));
      for (let i = 0; i < nb; i++) {
        const cx = -l + ((i + 0.5) * L) / nb,
          door = i === nb >> 1,
          hw = door ? 1.0 : 0.9,
          y0 = door ? 0 : 1.0,
          y1 = H - 0.8,
          o = s * (w + 0.08);
        quad(
          F(cx - hw, y0, o),
          F(cx + hw, y0, o),
          F(cx + hw, y1, o),
          F(cx - hw, y1, o),
          [0.02, 0.018, 0.016],
          undefined,
          sub(F(0, 0, s), F(0, 0, 0)),
        );
      }
    }
    box(F, -l - e, l + e, r - 0.35, r + 0.2, -0.4, 0.4, sc_(roof, 0.55));
    //
    const kind = Q(),
      s = Q() < 0.5 ? -1 : 1;
    if (kind < 0.5) {
      const x0 = s * l,
        x1 = s * (l + 3.6),
        ww = w * 0.8;
      walls_(F, Math.min(x0, x1), Math.max(x0, x1), -3, H * 0.6, -ww, ww, sc_(wall, 0.85));
      slope(
        F(x1 + s * 0.4, H * 0.55, -ww - 0.3),
        F(x1 + s * 0.4, H * 0.55, ww + 0.3),
        F(x0, H * 0.95, ww + 0.3),
        F(x0, H * 0.95, -ww - 0.3),
        sc_(roof, 0.75, [1.1, 0.95, 0.85]),
      );
    } else {
      slope(
        F(-l * 0.7, H * 0.62, s * (w + 2.8)),
        F(l * 0.5, H * 0.62, s * (w + 2.8)),
        F(l * 0.5, H * 0.92, s * w),
        F(-l * 0.7, H * 0.92, s * w),
        sc_(roof, 0.8),
      );
      box(
        F,
        -l * 0.7,
        l * 0.5,
        -3,
        H * 0.6,
        Math.min(s * w, s * (w + 2.4)),
        Math.max(s * w, s * (w + 2.4)),
        [0.04, 0.032, 0.028],
      );
    }
    //
    const g = kind < 0.5 ? -s : s;
    if (Q() < 0.7) {
      mat = 4;
      box(
        F,
        Math.min(g * l, g * (l + 1.4)),
        Math.max(g * l, g * (l + 1.4)),
        -2,
        2.0,
        -w * 0.7,
        w * 0.4,
        [0.42, 0.28, 0.15],
        [0.16, 0.11, 0.07],
      );
      mat = 0;
    }
    if (smoke) {
      box(F, l * 0.4, l * 0.4 + 1.2, H, r + 1.4, -0.2, 1.0, [0.16, 0.13, 0.12]);
      chim.push(F(l * 0.4 + 0.55, r + 1.4, 0.35));
    }
  };
  //
  const deck = (F, len, n, tiers) => {
    const R0 = 1.0;
    for (let j = 0; j < tiers; j++)
      for (let i = 0; i < n - j; i++) {
        const z = (i - (n - j - 1) / 2) * R0 * 2,
          y = R0 * 0.7 + j * R0 * 1.7,
          o = (Q() - 0.5) * 2,
          a = -len / 2 + o,
          b = len / 2 + o + (Q() - 0.5) * 1.5;
        const bark = sc_([0.2, 0.14, 0.09], 0.6 + 0.8 * Q()),
          end = sc_([0.62, 0.4, 0.2], 0.75 + 0.4 * Q());
        const ring = (xx, k) => {
          const an = (k / 6) * Math.PI * 2;
          return F(xx, y + Math.sin(an) * R0, z + Math.cos(an) * R0);
        };
        seed = Math.floor(Q() * 97);
        for (let k = 0; k < 6; k++) {
          const an = ((k + 0.5) / 6) * Math.PI * 2,
            out = sub(F(0, Math.sin(an), Math.cos(an)), F(0, 0, 0)),
            ao = 0.6 + 0.5 * Math.max(0, Math.sin(an));
          mat = 3;
          quad(ring(a, k), ring(b, k), ring(b, k + 1), ring(a, k + 1), bark, [ao, ao, ao, ao], out);
          mat = 0;
          tri(F(a, y, z), ring(a, k), ring(a, k + 1), end, sub(F(-1, 0, 0), F(0, 0, 0)));
          tri(F(b, y, z), ring(b, k), ring(b, k + 1), end, sub(F(1, 0, 0), F(0, 0, 0)));
        }
      }
  };
  const rx = (z) => (val ? val.riverX(z) : V.riverX(z)),
    rh = (z) => (val ? val.riverHalf(z) : V.riverHalf(z));
  const sd = site.side,
    off = Math.max(Math.abs(site.x - rx(site.z)), 40);
  const bare = (x, z) => (S.T.screeAt ? S.T.screeAt(x, z) || 0 : 0);
  const smx = [];
  for (let z = site.z - 400; z <= site.z + 400; z += 10)
    smx.push([
      mix(site.x, rx(z) + sd * off, 0.6 * sm(60, 400, Math.abs(z - site.z))) + sd * 10 * Math.sin((z - site.z) / 70),
      z,
    ]);
  for (let it = 0; it < 30; it++) {
    for (let i = 1; i < smx.length - 1; i++) smx[i][0] = (smx[i - 1][0] + 2 * smx[i][0] + smx[i + 1][0]) / 4;
    for (const q of smx) {
      const lim = rx(q[1]) + sd * (rh(q[1]) + 25);
      if ((q[0] - lim) * sd < 0) q[0] = lim;
    }
  }
  const trackX = (z) => smx[clamp(Math.round((z - site.z + 400) / 10), 0, smx.length - 1)][0];
  cur = lit;
  const roofs = [
    [0.33, 0.3, 0.26],
    [0.34, 0.14, 0.08],
    [0.28, 0.28, 0.29],
    [0.26, 0.19, 0.14],
    [0.36, 0.34, 0.31],
  ];
  const walls = [
    [0.13, 0.095, 0.07],
    [0.18, 0.13, 0.09],
    [0.3, 0.27, 0.23],
    [0.2, 0.09, 0.06],
  ];
  //
  const yaw0 = Math.atan2(SUN_DIR[2], SUN_DIR[0]) + Math.PI / 2 + 0.35;
  //
  const C = site.canopy,
    cam = S.close[2],
    spots = [];
  for (let a = -140; a <= 140; a += 10)
    for (let b = -140; b <= 140; b += 10) {
      const x = site.x + a + (R() - 0.5) * 6,
        z = site.z + b + (R() - 0.5) * 6;
      if ((x - rx(z)) * sd - rh(z) < 30) continue;
      const y = S.H(x, z);
      if (val && y < val.riverY(z) + 2) continue;
      const p = [x, y + 7, z],
        dt = Math.abs(x - trackX(z));
      if (dt < 8) continue;
      //
      const ac = a * cam.r[0] + b * cam.r[2],
        dp = a * cam.f[0] + b * cam.f[2];
      let sc =
        -Math.hypot(ac / 75, dp / 55) -
        dt / 100 -
        3 * bare(x, z) -
        (C
          ? C.cover(x, z, 1) * 6 + Math.min(C.hidden(cam, p), 4) * 1.5 + Math.min(C.hidden(S.close[1], p), 4) * 0.7
          : 0);
      if (sc < -6) continue;
      sc += 8 * sunAt(x, y + 4, z);
      spots.push({ x, z, sc, ac, dp });
    }
  spots.sort((p, q) => q.sc - p.sc);
  const sizes = [
    [20, 8, 4.5, 1],
    [11, 7, 3.6, 1],
    [12, 7, 3.6, 0],
    [10, 7, 3.4, 0],
    [14, 8, 4.2, 0],
    [9, 6, 3.2, 0],
    [10, 7, 3.4, 0],
    [9, 6, 3, 0],
    [11, 7, 3.4, 0],
    [8, 6, 3, 0],
  ];
  const put = [],
    free = (s, L, pad) => !put.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < (q.L + L) * 0.5 * K + pad);
  const apart = (s, L) => !put.some((q) => Math.abs(q.ac - s.ac) < (q.L + L) * 0.3 * K && Math.abs(q.dp - s.dp) < 50);
  for (const s of spots) {
    if (put.length >= sizes.length) break;
    const [L, W, H, sm_] = sizes[put.length];
    if (!free(s, L, 6) || !apart(s, L)) continue;
    const i = put.length;
    put.push({ ...s, L });
    house(s.x, s.z, yaw0 + (R() - 0.5) * 0.4 + (i % 4 === 2 ? 1.3 : 0), L, W, H, roofs[i % 5], walls[(i * 3) % 4], sm_);
  }
  //
  let decks = 0;
  const cy = Math.atan2(cam.r[2], cam.r[0]);
  for (const s of spots) {
    if (decks < 5 && free(s, 12, 4) && apart(s, 10) && Math.hypot(s.x - site.x, s.z - site.z) < 120) {
      decks++;
      put.push({ ...s, L: 12 });
      cur = Math.max(0.5, sunAt(s.x, S.H(s.x, s.z) + 4, s.z));
      deck(frameAt(s.x, s.z, cy + (decks % 2 ? 0.8 : -0.8) + (R() - 0.5) * 0.4), 10 + 3 * Q(), 4, 3);
      foot.push([s.x, s.z, 12, 7]);
    }
  }
  //
  let sheds = 0;
  for (const s of spots) {
    if (
      sheds < 7 &&
      free(s, 6, 1) &&
      Math.hypot(s.x - site.x, s.z - site.z) < 120 &&
      put.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 50)
    ) {
      sheds++;
      put.push({ ...s, L: 6 });
      cur = Math.max(0.5, sunAt(s.x, S.H(s.x, s.z) + 4, s.z));
      const F = frameAt(s.x, s.z, yaw0 + (Q() - 0.5) * 0.8),
        roof = roofs[(sheds * 2) % 5];
      walls_(F, -3, 3, -3, 2.6, -2.2, 2.2, walls[sheds % 2 ? 1 : 0]);
      slope(F(-3.4, 2.5, 2.7), F(3.4, 2.5, 2.7), F(3.4, 4.0, -2.6), F(-3.4, 4.0, -2.6), sc_(roof, 0.9));
      for (const g of [1, -1])
        quad(
          F(-2, 0, g * 2.28),
          F(2, 0, g * 2.28),
          F(2, 2.1, g * 2.28),
          F(-2, 2.1, g * 2.28),
          sheds % 2 ? [0.45, 0.3, 0.16] : [0.03, 0.025, 0.02],
          undefined,
          sub(F(0, 0, g), F(0, 0, 0)),
        );
      foot.push([s.x, s.z, 6, 5]);
    }
  }
  const cr = S.close[1].r;
  const ws = o.lean ?? -1;
  return {
    seen: seenIn(S, chim[0] || [site.x, site.y + 10, site.z]),
    mesh: new Float32Array(M),
    chim,
    lit,
    site,
    wind: [cr[0] * ws, cr[2] * ws],
    ground: ground(S, site, foot, trackX, (z) => (val ? val.riverY(z) : V.valleyY(z))),
  };
}

//
//
function seenIn(S, p) {
  const L = S.ctx.layout,
    C = V.CROSSING,
    deck = [];
  if (L?.trackPos && C) for (let s = C.s0 - 60; s <= C.s1 + 20; s += 8) deck.push(L.trackPos(s));
  const T = S.ctx.forest?.trees || [];
  const wooded = (c) => {
    const v = sub(p, c.o),
      L2 = v[0] * v[0] + v[2] * v[2],
      L = Math.sqrt(L2);
    let n = 0;
    if (T.length > 50) {
      for (const t of T) {
        if (!t) continue;
        const dx = t.x - c.o[0],
          dz = t.z - c.o[2],
          u = (dx * v[0] + dz * v[2]) / L2;
        if (
          u > 0 &&
          u < 0.97 &&
          Math.abs(dx * v[2] - dz * v[0]) / L < 6 &&
          (t.y ?? S.H(t.x, t.z)) + (t.height || 20) > c.o[1] + v[1] * u &&
          ++n > 3
        )
          return true;
      }
    } else if (S.T.forestAt)
      for (let u = 0.05; u < 0.95; u += 0.02) {
        const x = c.o[0] + v[0] * u,
          z = c.o[2] + v[2] * u;
        if (S.H(x, z) + 20 > c.o[1] + v[1] * u && S.T.forestAt(x, z) > 0.45 && ++n > 3) return true;
      }
    return false;
  };
  const clear = (c) => {
    if (!S.inFrame(c, p, 0.08) || !S.sees(c.o, [p[0], p[1] + 4, p[2]]) || wooded(c)) return false;
    const q = c.proj(p);
    return !deck.some((k) => {
      const e = c.proj(k);
      return (
        e[2] > 5 && e[2] < q[2] && Math.abs(e[0] - q[0]) < 0.03 && q[1] > e[1] - 12 / e[2] / c.ty && q[1] < e[1] + 0.3
      );
    });
  };
  return S.shots.filter((sh) => [0.1, 0.5, 0.9].filter((u) => clear(S.cam(mix(sh.t0, sh.t1, u)))).length >= 2);
}

//
//
export const GN = 80,
  GCELL = 4;
function ground(S, site, foot, trackX, ry) {
  const x0 = site.x - (GN * GCELL) / 2,
    z0 = site.z - (GN * GCELL) / 2,
    G = new Float32Array(GN * GN * 4);
  const ways = [];
  foot.forEach((p, i) => {
    let nb = null,
      bd = 1e9;
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(foot[j][0] - p[0], foot[j][1] - p[1]);
      if (d < bd) {
        bd = d;
        nb = foot[j];
      }
    }
    if (nb && bd < 110) ways.push([p, nb, p[2] > 8 ? 4.5 : 3]);
    if (p[2] > 8 && i % 2 === 0) ways.push([p, [trackX(p[1] + 10), p[1] + 10], 4]);
  });
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    sx = -SUN_DIR[0] / hl,
    sz = -SUN_DIR[2] / hl,
    rise = SUN_DIR[1] / hl;
  const seg = (x, z, a, b) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u);
  };
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const x = x0 + (i + 0.5) * GCELL,
        z = z0 + (j + 0.5) * GCELL,
        k = (j * GN + i) * 4;
      let w = 0,
        sh = 0;
      for (const f of foot) {
        const dx = x - f[0],
          dz = z - f[1],
          d = Math.hypot(dx, dz);
        if (d > 80) continue;
        w = Math.max(w, 1 - sm(f[2] * 0.6, f[2] + 8, d));
        const al = dx * sx + dz * sz,
          ac = Math.abs(dx * sz - dz * sx),
          len = Math.min(f[3] / rise, 40);
        if (al > -f[2]) sh = Math.max(sh, (1 - sm(f[2] * 0.5, f[2] * 0.9, ac)) * (1 - sm(len * 0.6, len, al)));
      }
      for (const [a, b, hw] of ways) w = Math.max(w, 0.9 * (1 - sm(hw * 0.5, hw + 4, seg(x, z, a, b))));
      //
      w = Math.max(w, (1 - sm(3, 8, Math.abs(x - trackX(z)))) * (1 - sm(80, 150, Math.abs(z - site.z))));
      const h = S.H(x, z),
        dry = sm(1.2, 2.5, h - ry(z));
      G[k] = w * dry;
      G[k + 1] = sh * dry;
      G[k + 2] = h;
    }
  for (let j = 0; j < GN; j += 4)
    for (let i = 0; i < GN; i += 4) {
      const v = S.sun([x0 + (i + 2) * GCELL, G[(j * GN + i) * 4 + 2] + 4, z0 + (j + 2) * GCELL], 0.04);
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) G[((j + b) * GN + i + a) * 4 + 3] = v;
    }
  return { x0, z0, G };
}

const GROUND = /*wgsl*/ `
${COMMON}
struct GU { o: vec4f, c: vec4f };
@group(1) @binding(0) var<uniform> gu: GU;
@group(1) @binding(1) var<storage, read> GG: array<vec4f>;
const GN = ${GN};
fn gAt(xz: vec2f) -> vec4f {
  let g = clamp((xz - gu.o.xy) / ${GCELL}.0 - 0.5, vec2f(0.0), vec2f(${(80 - 1.001).toFixed(3)}));
  let i = vec2i(g); let u = g - vec2f(i); let k = i.y * GN + i.x;
  return mix(mix(GG[k], GG[k + 1], u.x), mix(GG[k + GN], GG[k + GN + 1], u.x), u.y);
}
struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) fg: vec4f, @location(1) @interpolate(flat) amb: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO {
  var lo = vec2f(1e9); var hi = vec2f(-1e9); var behind = false;
  for (var c = 0u; c < 8u; c++) {
    let q = frame.viewProj * vec4f(gu.o.x + f32(c & 1u) * ${GN * GCELL}.0, gu.c.y + select(-30.0, 30.0, (c & 4u) != 0u), gu.o.y + f32((c >> 1u) & 1u) * ${GN * GCELL}.0, 1.0);
    if (q.w < 1.0) { behind = true; }
    let n = q.xy / max(q.w, 1.0); lo = min(lo, n); hi = max(hi, n);
  }
  if (behind) { lo = vec2f(-1.0); hi = vec2f(1.0); }
  var o: VO; o.pos = vec4f(mix(clamp(lo, vec2f(-1.0), vec2f(1.0)), clamp(hi, vec2f(-1.0), vec2f(1.0)), cqCorner(vi) * 0.5 + 0.5), 1.0, 1.0);
  o.fg = cqFog(gu.c.xyz); o.amb = ambient(gu.c.xyz + vec3f(0.0, 4.0, 0.0), vec3f(0.0, 1.0, 0.0));
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let dz = textureLoad(tDepth, vec2i(i.pos.xy), 0);
  if (dz <= 0.0) { discard; }
  let p = worldAt(i.pos.xy * frame.res.zw, dz);
  let q = (p.xz - gu.o.xy) / ${GN * GCELL}.0;
  if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { discard; }
  let g = gAt(p.xz);
  if (g.x + g.y < 0.01) { discard; }
  let on = 1.0 - smoothstep(0.6, 1.6, p.y - g.z);
  // grass holds on in tufts where fewer feet pass
  let px = cqPx(distance(p, frame.camPos.xyz));
  let n = noise3(vec3f(p.xz / 90.0, 0.3)); let m = noise3(vec3f(p.xz / 40.0, 0.7));
  let tuft = (n.r - 0.5) * 1.2 + (m.r - 0.5) * 0.8 * cqLod(6.0, px);
  let wear = smoothstep(0.25, 0.7, g.x + tuft * (1.0 - g.x * 0.6)) * 0.75;
  let sh = g.y * g.w;
  let se = mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, 0.7);
  // packed, dusty earth is palest in the middle of the way and darker at its margins
  let alb = mix(vec3f(0.17, 0.13, 0.085), vec3f(0.3, 0.23, 0.15), saturate(g.x + (m.g - 0.5) * 1.5));
  let col = alb * (i.amb * 1.3 + se * (max(frame.sunDir.y, 0.0) + 0.2) * g.w * (1.0 - 0.85 * sh));
  let sa = sh * 0.7 * (1.0 - wear);
  let a = (wear + sa) * on * gu.o.z;
  if (a < 0.004) { discard; }
  let c = ((col * i.fg.a + i.fg.rgb) * wear + (i.fg.rgb * 0.8 + vec3f(0.004, 0.005, 0.008)) * sa) * on * gu.o.z;
  return vec4f(c, a);
}`;

const SOLID = /*wgsl*/ `
${COMMON}
@group(1) @binding(0) var<storage, read> HV: array<vec4f>;
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) a: vec3f, @location(4) uv: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> VO {
  let a = HV[vi * 4u]; let b = HV[vi * 4u + 1u]; let c = HV[vi * 4u + 2u];
  var o: VO; o.pos = frame.viewProj * vec4f(a.xyz, 1.0); o.w = a.xyz; o.n = b; o.c = vec4f(c.rgb, a.w); o.a = ambient(a.xyz + vec3f(0.0, 4.0, 0.0), b.xyz); o.uv = HV[vi * 4u + 3u]; return o;
}
// filtered square wave: share of the pixel inside the first f of each period
fn hBand(x: f32, f: f32, w: f32) -> f32 {
  let a = x - w * 0.5; let b = x + w * 0.5;
  let ia = floor(a) * f + min(fract(a), f); let ib = floor(b) * f + min(fract(b), f);
  return (ib - ia) / max(w, 1e-4);
}
fn hSurf(c: vec3f, uv: vec4f, n: vec3f, px: f32) -> vec3f {
  let k = i32(uv.z + 0.5); let u = uv.x; let v = uv.y; let sd = uv.w;
  if (k == 1) {
    // Roof. Rain runs down the slope in runs, so each run weathers on its own; a few were patched with new shakes.
    let P = 4.6; let ci = floor(u / P); let r = cqH2(vec2f(ci, sd)); let lod = cqLod(P, px);
    var run = 0.7 + 0.6 * r.x; var tint = vec3f(1.0);
    if (r.y > 0.75) { run = 1.35; tint = vec3f(1.15, 1.0, 0.8); } else if (r.y < 0.2) { run = 0.55; }
    var o = c * mix(vec3f(1.0), run * tint, lod);
    // courses lap one over the next and throw shade below each lap
    let C = 4.0; let lap = hBand(v / C + r.z * 0.1, 0.35, px / C);
    o *= 1.0 - 0.7 * (lap - 0.35) * cqLod(C, px);
    // the eave stays damp and grows moss, most on the slope turned from the sun; the ridge bleaches
    let shade = 1.0 - saturate(dot(n, frame.sunDir.xyz) * 2.0);
    let damp = (1.0 - smoothstep(0.0, 4.0 + 3.0 * r.z, v)) * (0.5 + 0.5 * shade);
    o = mix(o, o * vec3f(0.6, 0.72, 0.45), damp * 0.8);
    o *= 0.95 + 0.25 * smoothstep(2.0, 8.0, v);
    return o;
  }
  if (k == 2) {
    // Wall. Bays of boards between posts; mud splashes the foot and the eave keeps the top dry and darker.
    let P = 5.0; let r = cqH2(vec2f(floor(u / P), sd));
    var o = c * mix(1.0, 0.75 + 0.5 * r.x, cqLod(P, px));
    o *= 1.0 - 0.5 * (hBand(u / P, 0.15, px / P) - 0.15) * cqLod(P, px);
    return mix(o, vec3f(0.08, 0.065, 0.05), (1.0 - smoothstep(0.0, 1.8, v)) * 0.7);
  }
  if (k == 3) {
    // bark scraped pale in places by hauling
    let r = cqH2(vec2f(floor(u / 5.0), sd));
    return mix(c, c * vec3f(1.8, 1.7, 1.5), step(0.7, r.x) * 0.6 * cqLod(5.0, px));
  }
  if (k == 4) {
    let r = cqH2(floor(vec2f(u, v) / 4.5) + sd);
    return c * mix(1.0, 0.7 + 0.6 * r.x, cqLod(4.5, px));
  }
  return c;
}
@fragment fn fs(i: VO) -> GOut {
  var n = normalize(i.n.xyz); let v = normalize(frame.camPos.xyz - i.w); if (dot(n, v) < -0.2) { n = -n; }
  let g = 0.85 + 0.3 * noise3(i.w / 40.0).r;
  let alb = hSurf(i.c.rgb, i.uv, n, cqPx(i.pos.w));
  let se = mix(vec3f(lum(frame.sunE.rgb)), frame.sunE.rgb, 0.7);
  let col = alb * g * (i.a * i.c.a * 1.3 + se * (max(dot(n, frame.sunDir.xyz), 0.0) + 0.2 * max(n.y, 0.0)) * i.n.w);
  return makeOut(col, i.w, i.w);
}`;

//
export const SMOKE_PATH = { life: 22, rise: 95, tau: 12, climb: 1.2, drift: 3.2, bend: 12 };
const SP_ = SMOKE_PATH,
  f1 = (v) => v.toFixed(3);
export function smokeAt(src, wind, t) {
  const u = clamp(t / SP_.bend, 0, 1),
    m = u * u * (3 - 2 * u);
  return [
    src[0] + wind[0] * t * SP_.drift * m,
    src[1] + SP_.rise * (1 - Math.exp(-t / SP_.tau)) + t * SP_.climb,
    src[2] + wind[1] * t * SP_.drift * m,
  ];
}
//
//
const NTH = 36,
  NLB = 3,
  PER = NTH * NLB;
const SMOKE = /*wgsl*/ `
${COMMON}
struct SU { k: vec4f, wind: vec4f, src: array<vec4f, 4> };
@group(1) @binding(0) var<uniform> su: SU;
fn sPath(S: vec4f, s: f32, t: f32) -> vec3f {
  let born = frame.camPos.w - t;
  let rise = ${f1(SP_.rise)} * (1.0 - exp(-t / ${f1(SP_.tau)})) + t * ${f1(SP_.climb)};
  let sway = vec3f(sin(born * 0.5 + s * 2.0) + 0.5 * sin(born * 0.83 + s), 0.0, cos(born * 0.41 + s * 1.3)) * t * 0.5;
  return S.xyz + vec3f(0.0, rise, 0.0) + su.wind.xyz * t * ${f1(SP_.drift)} * smoothstep(0.0, ${f1(SP_.bend)}, t) + sway;
}
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) c: vec4f, @location(2) fg: vec4f, @location(3) e: vec4f, @location(4) l: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let s = ii / ${PER}u; let S = su.src[s]; let cn = cqCorner(vi); let fs_ = f32(s);
  let th = (ii % ${PER}u) / ${NLB}u; let lb = ii % ${NLB}u;
  let ph = frame.camPos.w / ${f1(SP_.life)} + (f32(th) + 0.3 * cqR(th + s * 97u)) / ${NTH}.0; let a = fract(ph); let t = a * ${f1(SP_.life)};
  let born = frame.camPos.w - t; let id = th * 31u + s * 7919u + u32(ph) * 977u;
  let g = cqR3(id); let r = cqR3(id + lb * 5u + 1u);
  // the fire draws unevenly
  let puff = 0.5 + 0.3 * sin(born * 1.1 + fs_ * 2.0) + 0.2 * sin(born * 0.63 + 1.0);
  let rad = (1.8 + t * 0.62) * (0.7 + 0.6 * puff) * (0.9 + 0.2 * g.x);
  // lobes roll outward around the core of the thermal
  let an = f32(lb) * 2.6 + g.y * 6.28 + t * 0.35;
  let off = select(vec3f(cos(an), (r.y - 0.3) * 1.2, sin(an)) * rad * (0.55 + 0.6 * a), vec3f(0.0), lb == 0u);
  let c = sPath(S, fs_, t) + (g - 0.5) * rad * (0.2 + 0.8 * a) + off;
  let v = normalize(c - frame.camPos.xyz); let rt = normalize(cross(v, vec3f(0, 1, 0))); let up = cross(rt, v);
  let cw = (frame.viewProj * vec4f(c, 1.0)).w; let px = cqPx(cw);
  let r0 = rad * select(1.0 + 0.4 * r.z, 1.5, lb == 0u); let R = max(r0, px * 1.5);
  // older smoke is drawn out along the wind
  let st = 1.0 + 0.5 * a; let wd = normalize(vec2f(dot(rt, su.wind.xyz), 0.3));
  let qq = cn + wd * dot(cn, wd) * (st - 1.0);
  let w = c + (rt * qq.x + up * qq.y) * R;
  let al = 0.36 * (0.5 + 1.0 * puff) * (0.8 + 0.4 * g.z) * smoothstep(0.0, 0.03, a) * pow(1.0 - a, 1.25) * su.k.x * S.w * min(1.0, r0 / R * 1.4) * select(0.8, 1.0, lb == 0u);
  let col = vec3f(0.78, 0.82, 0.9) * (ambientAvg(c) * 1.6 + cqWhite(0.5) * 0.26 * su.k.y * clamp(cqSun(dot(v, frame.sunDir.xyz)), 0.7, 2.0));
  var o: VO; o.pos = frame.viewProj * vec4f(w, 1.0); o.q = vec4f(cn, r.x * 5.0, a); o.c = vec4f(col, al); o.fg = cqFog(c);
  o.e = vec4f(distance(w, frame.camPos.xyz), R, cqLod(R * 0.6, px), r.y * 6.28 + t * 0.25);
  o.l = vec4f(dot(rt, frame.sunDir.xyz), 0.5 + dot(up, frame.sunDir.xyz), dot(off, rt) / rad, off.y / rad);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let q = i.q.xy; let a0 = i.q.w; let cs = vec2f(cos(i.e.w), sin(i.e.w));
  let p = vec2f(q.x * cs.x - q.y * cs.y, q.x * cs.y + q.y * cs.x);
  let n = noise3(vec3f(p * 0.13 + i.q.z, i.q.z + a0 * 0.4));
  let r = length(q);
  // rounded billows while young; with age dry air eats in from the edge and leaves shreds
  let bil = (n.a - 0.55) * 1.6 + (n.r - 0.5) * 1.6;
  let rag = mix(bil, (n.g - 0.5) * 2.4 + (n.r - 0.5) * 1.2, smoothstep(0.3, 0.9, a0)) * mix(0.4, 1.0, i.e.z);
  let d = (0.95 - r * 1.2) + rag * (0.5 + 0.6 * a0) - 0.2 * a0;
  let a = saturate(i.c.a * smoothstep(0.0, mix(0.45, 0.7, a0), d) * (1.0 - smoothstep(0.75, 1.0, r)) * saturate((sceneDist(i.pos.xy * frame.res.zw) - i.e.x) / i.e.y));
  // each lobe is lit on its sunward side and shaded beneath
  let lit = saturate(0.55 + 0.6 * dot(q + i.l.zw * 0.6, i.l.xy) + (n.a - 0.55) * 1.0 * i.e.z);
  let col = i.c.rgb * mix(vec3f(0.66, 0.71, 0.82), vec3f(1.22, 1.2, 1.16), lit);
  return vec4f((col * i.fg.a + i.fg.rgb) * a, a);
}`;

export function makeHamlet(ctx, Hm, K) {
  if (!Hm) return null;
  const vb = sbuf(ctx, Hm.mesh),
    nv = Hm.mesh.length / 16;
  let shown = true;
  const on1 = () => shown && K.on > 0 && K.hamlet > 0,
    on2 = () => shown && K.on > 0 && K.smoke > 0,
    s = Hm.site;
  const d1 = ctx.addDrawable({
    label: 'cues.hamlet',
    code: SOLID,
    ...group(ctx, [{ s: vb }]),
    draw: (p) => {
      if (on1()) p.draw(nv);
    },
  });
  const U = new Float32Array(24),
    ub = ubuf(ctx, U),
    wd = Hm.wind;
  const write = () => {
    U.set([K.smoke, Math.max(Hm.lit, 0.6), 0, 1.0, wd[0], 0, wd[1], 0]);
    for (let i = 0; i < 4; i++) {
      const c = Hm.chim[i];
      U.set(c ? [...c, i ? 0.6 : 1] : [0, -9999, 0, 0], 8 + i * 4);
    }
    ctx.device.queue.writeBuffer(ub, 0, U);
  };
  write();
  const d2 = ctx.addDrawable({
    label: 'cues.smoke',
    layer: 'transparent',
    code: SMOKE,
    ...group(ctx, [{ u: ub }]),
    draw: (p) => {
      if (on2()) p.draw(6, Math.min(4, Hm.chim.length) * PER);
    },
  });
  const gu = ubuf(ctx, new Float32Array([Hm.ground.x0, Hm.ground.z0, 1, 0, s.x, s.y, s.z, 0])),
    gb = sbuf(ctx, Hm.ground.G);
  const d3 = ctx.addDrawable({
    label: 'cues.yard',
    layer: 'transparent',
    code: GROUND,
    ...group(ctx, [{ u: gu }, { s: gb }]),
    draw: (p) => {
      if (on1()) p.draw(6);
    },
  });
  const cull = culler([
    [d1, [[s.x, s.y, s.z, 230]], on1],
    [d3, [[s.x, s.y, s.z, 230]], on1],
    [d2, Hm.chim.map((c) => [...smokeAt(c, wd, 11), 120]), on2],
  ]);
  return {
    write,
    update: (t, fr) => {
      shown =
        !fr?.cam ||
        (!!fr.cam.override
          ? __onpath.inShot(fr, Hm.seen, t, true, ctx)
          : Hm.seen.some((sh) => t >= sh.t0 && t <= sh.t1));
      cull(fr);
    },
    dispose() {
      for (const b of [vb, ub, gu, gb]) b.destroy();
    },
  };
}
