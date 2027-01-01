import { TAU, clamp, mix, sstep, hash, range, ID, sub, cross, norm, d3 } from './lib.js';
import { read, refine, spin, rmaxOf } from './turn.js';
import { along, stations, sweep, rsec } from './cut.js';
import { radAt } from './machined.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function frames(S, up) {
  let nx = null;
  return S.map((s, i) => {
    const t = norm(sub(S[Math.min(S.length - 1, i + 1)].p, S[Math.max(0, i - 1)].p));
    if (!nx) nx = norm(cross(t, up || (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])));
    else {
      const d = dot(nx, t);
      nx = norm([nx[0] - t[0] * d, nx[1] - t[1] * d, nx[2] - t[2] * d]);
    }
    return { t, x: nx, y: cross(t, nx) };
  });
}
const pathLen = (pts) => {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d3(pts[i], pts[i - 1]);
  return L;
};

export function pipe(O, pts, r, o = {}) {
  const R = typeof r === 'number' ? () => r : r,
    r0 = R(0.5),
    N = o.n || O.seg(r0, 6, 16);
  const S = o.S || along(pts, o.step || Math.max(1, r0 * 1.5), o.max || (O.lo ? 40 : 90)),
    F = frames(S, o.up);
  let prev = null;
  for (let i = 0; i < S.length; i++) {
    const s = S[i],
      f = F[i],
      q = o.mod ? o.mod(s.t, s.s) : null,
      rr = R(s.t) * (q ? q[0] : 1),
      ao = q ? q[1] : 1,
      tilt = q ? q[2] || 0 : 0;
    const cur = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * TAU,
        c = Math.cos(a),
        d = Math.sin(a) * (o.sy || 1);
      const nx = f.x[0] * c + f.y[0] * d,
        ny = f.x[1] * c + f.y[1] * d,
        nz = f.x[2] * c + f.y[2] * d;
      cur[k] = O.v(
        s.p[0] + nx * rr,
        s.p[1] + ny * rr,
        s.p[2] + nz * rr,
        nx + f.t[0] * tilt,
        ny + f.t[1] * tilt,
        nz + f.t[2] * tilt,
        s.s,
        a * r0,
        q ? q[3] || 0 : 0,
        ao,
      );
    }
    O.strip(prev, cur);
    prev = cur;
  }
  if (o.caps !== false)
    for (const [i, g] of [
      [0, -1],
      [S.length - 1, 1],
    ]) {
      const s = S[i],
        f = F[i],
        rr = R(s.t),
        n = f.t.map((v) => v * g);
      const c = O.v(s.p[0] + n[0] * rr * 0.4, s.p[1] + n[1] * rr * 0.4, s.p[2] + n[2] * rr * 0.4, ...n, 0, 0, 0.3);
      const ring = range(N, (k) => {
        const a = (k / N) * TAU,
          ca = Math.cos(a),
          sa = Math.sin(a) * (o.sy || 1),
          v = [0, 1, 2].map((e) => f.x[e] * ca + f.y[e] * sa);
        return O.v(
          s.p[0] + v[0] * rr,
          s.p[1] + v[1] * rr,
          s.p[2] + v[2] * rr,
          v[0] + n[0],
          v[1] + n[1],
          v[2] + n[2],
          ca * rr,
          sa * rr,
          0.5,
        );
      });
      for (let k = 0; k < N; k++) O.t(c, ring[k], ring[(k + 1) % N]);
    }
}

function relax(pts, n) {
  let P = pts;
  for (let k = 0; k < n; k++)
    P = P.map((p, i) =>
      i === 0 || i === P.length - 1
        ? p
        : [0, 1, 2].map((e) => {
            const v = (P[i - 1][e] + 2 * p[e] + P[i + 1][e]) / 4;
            return e === 1 ? Math.max(v, p[1] - 0.3) : v;
          }),
    );
  return P;
}

export function cord(O, pts, r, o = {}) {
  const L = pathLen(pts);
  if (L < 0.5) return;
  if (o.relax)
    pts = relax(
      along(pts, Math.max(2, r * 3), 60).map((s) => s.p),
      o.relax,
    );
  const plies = o.plies || (r > 1.3 ? 3 : 2);
  let lay = Math.max(r * (plies === 3 ? 9 : 8) * (o.lay || 1), 6);
  const most = (o.most || 220) * (O.lo ? 0.45 : 1);
  const per = O.lo ? 4 : o.per || 6;
  let steps = (L / lay) * per;
  if (steps > most) {
    lay *= Math.min(1.6, steps / most);
    steps = Math.min(most * 1.25, (L / lay) * per);
  }
  const S = along(pts, L / Math.max(3, steps), Math.ceil(steps) + 4),
    F = frames(S);
  const off = (plies === 3 ? r * 0.45 : r * 0.42) * (o.tight || 1),
    pr = (plies === 3 ? r * 0.62 : r * 0.68) + (1 - (o.tight || 1)) * r * 0.4,
    K = O.lo ? 4 : 6,
    span = 2.2,
    con = o.con || 1;
  for (let p = 0; p < plies; p++) {
    let prev = null;
    for (let i = 0; i < S.length; i++) {
      const s = S[i],
        f = F[i],
        a = (s.s / lay) * TAU + (p / plies) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const ox = f.x[0] * ca + f.y[0] * sa,
        oy = f.x[1] * ca + f.y[1] * sa,
        oz = f.x[2] * ca + f.y[2] * sa;
      const tx = f.y[0] * ca - f.x[0] * sa,
        ty = f.y[1] * ca - f.x[1] * sa,
        tz = f.y[2] * ca - f.x[2] * sa;
      const cur = new Array(K);
      for (let k = 0; k < K; k++) {
        const b = (k / (K - 1) - 0.5) * 2 * span,
          cb = Math.cos(b),
          sb = Math.sin(b),
          w = (cb + 1) / 2;
        const nx = ox * cb + tx * sb,
          ny = oy * cb + ty * sb,
          nz = oz * cb + tz * sb;
        cur[k] = O.v(
          s.p[0] + ox * off + nx * pr,
          s.p[1] + oy * off + ny * pr,
          s.p[2] + oz * off + nz * pr,
          nx + ox * 0.4 - f.t[0] * sb * 0.5,
          ny + oy * 0.4 - f.t[1] * sb * 0.5,
          nz + oz * 0.4 - f.t[2] * sb * 0.5,
          s.s,
          b * pr + p * 3,
          0,
          1 - 0.3 * (1 - w) * con,
          (1 + (0.36 * w - 0.2) * con) * (p ? 0.95 : 1.05),
        );
      }
      O.strip(prev, cur);
      prev = cur;
    }
  }
  O.dev(r * 0.8);
  O.loss(r * 0.3);
}

function clump(O, P, w, n, tone, out, tip = 0.15, uv = [0, 0], spread = 0.45, L = 20) {
  let prev = null;
  const m = P.length;
  for (let i = 0; i < m; i++) {
    const t = i / (m - 1),
      p = P[i],
      d = norm(sub(P[Math.min(m - 1, i + 1)], P[Math.max(0, i - 1)]));
    let x = cross(d, out);
    if (Math.hypot(...x) < 1e-3) x = cross(d, [1, 0, 0]);
    x = norm(x);
    const y = cross(x, d);
    const ww = w * (i === m - 1 ? tip : 1 - 0.25 * t * t),
      ao = 0.95 + 0.05 * t,
      k = tone * (1 + 0.1 * t);
    const cur = range(n, (j) => {
      const a = (j / n) * TAU + 0.5,
        c = Math.cos(a),
        s = Math.sin(a),
        v = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s];
      return O.v(
        p[0] + v[0] * ww,
        p[1] + v[1] * ww,
        p[2] + v[2] * ww,
        v[0] * spread + out[0],
        v[1] * spread + out[1],
        v[2] * spread + out[2],
        uv[0] + t * L,
        uv[1] + c * ww,
        0,
        ao,
        k,
      );
    });
    O.strip(prev, cur, true);
    prev = cur;
  }
}

export function bristles(O, prof) {
  const P = read(
      prof.map((p) => p.slice(0, 2)),
      70,
    ),
    R = rmaxOf(P),
    y0 = P[0].y,
    y1 = P[P.length - 1].y,
    L = y1 - y0;
  const blunt = P[P.length - 2].y > y1 - L * 0.05;
  const env = (t) => radAt(P, y0 + clamp(t, 0.001, 0.999) * L) ?? 0;
  const seed = O.s.seed || 1;
  spin(
    O,
    P.map((p) => ({ ...p, e: 0, r: p.r * 0.95, y: y0 + (p.y - y0) * (blunt ? 0.96 : 0.98), ao: 1, k: 1.2 })),
    { n: 12, uv: 'axial', rmax: R },
  );
  const count = Math.round((O.lo ? 20 : 44) * clamp(O.q, 0.7, 1.2) * (O.wide || 1)),
    w = Math.min(((TAU * R) / count) * 1.2, R * 0.22),
    seg = O.lo ? 3 : 4;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + (i % 2) * 0.05,
      h1 = hash(i, seed),
      h2 = hash(i, seed + 3),
      h3 = hash(i, seed + 7);
    const inner = i % 4 === 0,
      shell = inner ? 0.7 : 0.96 + 0.04 * h1;
    const end = blunt ? 0.96 + 0.06 * h2 : inner ? 0.98 + 0.04 * h2 : 0.9 + 0.08 * h2;
    const tw = (h3 - 0.5) * 0.2,
      c = Math.cos(a),
      s = Math.sin(a);
    const Q = range(seg + 1, (j) => {
      const t = (j / seg) * end,
        r = Math.max(env(t) * shell, R * 0.06) + (t > 0.7 ? (t - 0.7) * R * 0.1 * h3 : 0),
        b = a + tw * t;
      return [Math.cos(b) * r, y0 + t * L, Math.sin(b) * r];
    });
    clump(O, Q, w, O.lo ? 3 : 4, 1.1 + 0.3 * h1, [c, blunt ? 0.15 : 0.35, s], blunt ? 0.6 : 0.2, [0, a * R], 0.3, L);
  }
  O.dev(R * 0.15);
  O.loss(R * 0.06);
}

export function tufts(O, w, d, h, wire) {
  const nx = Math.max(5, Math.round(w / (wire ? 4.5 : 6.5))),
    nz = Math.max(2, Math.round(d / (wire ? 4.5 : 7))),
    px = w / nx,
    pz = d / nz;
  const per = O.lo ? 3 : clamp(Math.round(420 / (nx * nz)), 4, 8),
    a = px * (wire ? 0.3 : 0.42),
    b = pz * (wire ? 0.3 : 0.42),
    e = wire ? 1.25 : 1.2;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = (i + 0.5) * px - w / 2,
        z = (j + 0.5) * pz - d / 2,
        hh = h * (0.92 + 0.08 * (((i * 7 + j * 13) % 5) / 4)),
        tone = (i + j) % 2 ? 1.12 : 0.9;
      for (let k = 0; k < per; k++) {
        const an = k * 2.4 + i + j * 3,
          rr = k ? 0.75 : 0,
          u = Math.cos(an) * a * rr,
          v = Math.sin(an) * b * rr,
          q = hash(i * 7 + k, j);
        const H = hh * (0.9 + 0.12 * q),
          sp = e * (1.1 + 0.3 * q);
        const P = range(O.lo ? 3 : 4, (s) => {
          const t = s / (O.lo ? 2 : 3),
            g = mix(0.8, sp, t);
          return [x + u * g + (x / w) * 3 * t, H * t, z + v * g + (z / d) * 2 * t];
        });
        clump(
          O,
          P,
          ((Math.min(a, b) * 1.7) / Math.sqrt(per)) * (wire ? 0.8 : 1.15),
          3,
          tone * (0.85 + 0.15 * q),
          [Math.cos(an) * 0.7, 0.4, Math.sin(an) * 0.7],
          0.4,
        );
      }
    }
  O.dev(Math.min(a, b) * 0.5);
  O.loss(0.4);
}

export function stitch(O, p, t, n, L, w) {
  const s = cross(t, n),
    h = w * 0.9;
  const V = (a, b, c, na, nb, ao, k) =>
    O.v(
      p[0] + t[0] * a + s[0] * b + n[0] * c,
      p[1] + t[1] * a + s[1] * b + n[1] * c,
      p[2] + t[2] * a + s[2] * b + n[2] * c,
      t[0] * na + s[0] * nb + n[0],
      t[1] * na + s[1] * nb + n[1],
      t[2] * na + s[2] * nb + n[2],
      a,
      b,
      0,
      ao,
      k,
    );
  const sk = w * 0.5;
  const A = V(-L / 2, -sk, -0.05, -1, 0, 0.6, 0.7),
    B = V(L / 2, sk, -0.05, 1, 0, 0.6, 0.7);
  const l = V(0, -w, h * 0.4, 0, -1.2, 0.85, 0.9),
    r = V(0, w, h * 0.4, 0, 1.2, 0.85, 0.9),
    m = V(0, 0, h, 0, 0, 1, 1.1);
  O.t(A, l, m);
  O.t(l, B, m);
  O.t(B, r, m);
  O.t(r, A, m);
}
export const THREAD = { id: ID.weave, c: [0.3, 0.26, 0.2], x: 0.9, pol: 0.2, wear: 0.5, ao: 1, cav: 0 };

export function stitches(O, pts, o = {}) {
  if (O.lo && !o.keep) return;
  const pitch = (o.pitch || 4) * (O.lo ? 1.6 : 1),
    w = o.w || 0.4;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d3(pts[i].p, pts[i - 1].p);
  const n = Math.min(o.most || 160, Math.floor(L / pitch));
  if (n < 1) return;
  const step = L / n;
  O.with({ ...THREAD, c: o.c || THREAD.c }, () => {
    let i = 0,
      acc = 0;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * step;
      while (i < pts.length - 2 && acc + d3(pts[i].p, pts[i + 1].p) < s) {
        acc += d3(pts[i].p, pts[i + 1].p);
        i++;
      }
      const A = pts[i],
        B = pts[i + 1],
        l = d3(A.p, B.p) || 1,
        f = clamp((s - acc) / l);
      stitch(
        O,
        [mix(A.p[0], B.p[0], f), mix(A.p[1], B.p[1], f), mix(A.p[2], B.p[2], f)],
        norm(sub(B.p, A.p)),
        A.n,
        step * 0.72,
        w,
      );
    }
  });
}

export function strap(O, st, o = {}) {
  const S = stations(st, O.lo ? 8 : o.step || 4);
  const side = st[0].w < st[0].h;
  const up = o.up || [0, 1, 0];
  const sec = (s) => {
    const W = (side ? s.h : s.w) / 2,
      H = (side ? s.w : s.h) / 2,
      g = Math.min(2.2, W * 0.28),
      c = Math.min(H * 0.9, 1);
    const pad = Math.min(0.5, H * 0.4);
    let q = O.lo
      ? [
          [W, -H * 0.6, 0, 0.5, 0.7],
          [W, H * 0.3, 0, 0.8],
          [W - c, H, 0, 0.6],
          [0, H + pad, 0, 0.1],
          [-W + c, H, 0, 0.6],
          [-W, H * 0.3, 0, 0.8],
          [-W, -H * 0.6, 0, 0.5, 0.7],
        ]
      : [
          [W - c * 0.5, -H, 0, 0.3, 0.6],
          [W, -H * 0.3, 0, 0.7, 0.85],
          [W - c * 0.2, H * 0.5, 0, 0.9],
          [W - c, H * 0.95, 0, 0.7],
          [W - g, H * 0.8, 1, 0, 0.7, 0.8],
          [W - g - 0.7, H + pad * 0.5, 0, 0.1, 1],
          [0, H + pad, 0, 0.1],
          [-(W - g - 0.7), H + pad * 0.5, 0, 0.1, 1],
          [-(W - g), H * 0.8, 1, 0, 0.7, 0.8],
          [-W + c, H * 0.95, 0, 0.7],
          [-W + c * 0.2, H * 0.5, 0, 0.9],
          [-W, -H * 0.3, 0, 0.7, 0.85],
          [-W + c * 0.5, -H, 0, 0.3, 0.6],
        ];
    if (side) {
      const sg = o.sg || 1;
      q = q.map((v) => [v[1] * sg, -v[0] * sg, ...v.slice(2)]);
    }
    return q;
  };
  sweep(O, S, sec, { up });
  if (o.stitch !== false && !O.lo) {
    for (const e of [-1, 1]) {
      const line = S.map((s, i) => {
        const t = norm(sub(S[Math.min(S.length - 1, i + 1)].p, S[Math.max(0, i - 1)].p)),
          sd = norm(cross(t, s.up || up)),
          u = cross(sd, t);
        const W = (side ? s.h : s.w) / 2,
          H = (side ? s.w : s.h) / 2,
          g = (W - Math.min(2.2, W * 0.28)) * e,
          hh = H * 0.8;
        const sg = o.sg || 1,
          n = side ? sd.map((v) => v * sg) : u,
          a = side ? u.map((v) => -v * sg) : sd;
        return { p: [0, 1, 2].map((k) => s.p[k] + a[k] * g + n[k] * hh), n };
      });
      stitches(O, line, { pitch: o.pitch || 4, most: o.most || 90 });
    }
  }
  O.dev(0.6);
  O.loss(0.25);
}

export function pageRows(th, seed, lo, o = {}) {
  const n = clamp(Math.round(th / (lo ? 3 : 1.8)), 2, lo ? 5 : 10),
    amp = Math.min(o.amp ?? 0.5, th * 0.12),
    bow = o.bow || 0;
  const rows = [[0, amp, 0.7, 0, 0.85]];
  for (let i = 0; i < n; i++) {
    const t0 = i / n,
      t1 = (i + 1) / n,
      mid = (t0 + t1) / 2,
      d = amp * (0.2 + 0.8 * hash(seed, i)) + bow * (1 - (2 * mid - 1) ** 2);
    const k = 0.94 + 0.1 * hash(seed, i + 40);
    if (lo) rows.push([mid, d * 0.6, 1, 0, k], [t1, d + amp * 0.6, 0.75, 0, 0.85]);
    else
      rows.push(
        [t0 + 0.15 / n, d, 1, 0.1, k * 1.04],
        [t1 - 0.2 / n, d + amp * 0.1, 1, 0.1, k * 1.04],
        [t1, d + amp * 0.7, 0.7, 0, 0.8],
      );
  }
  return rows;
}
