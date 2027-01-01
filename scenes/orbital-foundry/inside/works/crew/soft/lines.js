import * as __fm from '../../../join-fast/motion/setup.js';
//
//
import { L } from '../layout.js';
import { solve, MARKS, RADII, BIND, qrot } from '../skel.js';
import {
  TAU,
  clamp,
  mix,
  smooth,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  mix3,
  perp,
  rot,
  Mesh,
  softMesh,
  hash,
} from './core.js';
import { ALL } from './mats.js';
import { SPEC } from './spec.js';
import { take } from './perf.js';
import { clearLine, rawTake } from './x13clip-in-body-lines.js';
import { model, G as GG, T as TT, M as MM, RX, RY, RZ } from './hard.js';

const HZ = 30,
  SUB = 6;

//
const pt = (S, j, p) => S.point(j, p);
function bodyCaps(S, out, own) {
  const J = (n) => S.joint[n].pos,
    c = (a, b, r, tag) => out.push([a[0], a[1], a[2], b[0], b[1], b[2], r, tag]);
  c(pt(S, 'pelvis', [0, 0.98, 0]), pt(S, 'chest', [0, 1.38, 0]), 0.17, own ? 1 : 0);
  c(pt(S, 'head', [0, 1.68, 0]), pt(S, 'head', [0, 1.74, 0]), 0.17, 0);
  for (const s of ['L', 'R']) {
    c(J('thigh' + s), J('shin' + s), RADII.thigh + 0.03, own && s === 'R' ? 2 : 0);
    c(J('shin' + s), J('foot' + s), RADII.shin + 0.03, 0);
    c(J('foot' + s), J('toe' + s), 0.07, 0);
    c(J('arm' + s), J('fore' + s), RADII.arm + 0.03, 0);
    c(J('fore' + s), S.at('grip' + s), RADII.fore + 0.03, 0);
  }
  return out;
}
function satBox(sat) {
  if (!sat?.pos) return null;
  const q = sat.quat || [0, 0, 0, 1];
  return { c: sat.pos, X: qrot(q, [1, 0, 0]), Y: qrot(q, [0, 1, 0]), Z: qrot(q, [0, 0, 1]), h: [0.33, 0.33, 0.3] };
}
const D = SPEC.deployer;
//
const RX0 = Math.min(...D.rails.x),
  RX1 = Math.max(...D.rails.x);
const KEEP = [
  { lo: [RX0 - 0.14, 0, D.rails.z0], hi: [RX1 + 0.14, 1.7, 6] },
  { lo: [D.seat[0] - 0.5, 1.4, D.seat[2] - 0.5], hi: [D.seat[0] + 0.5, 2.3, D.seat[2] + 0.6] },
];

/*                                                                                                                       */
export const SOCKETS = {
  a: [+(RX1 + 0.34).toFixed(3), +(D.rails.y - 0.12).toFixed(3), +(D.seat[2] - 0.45).toFixed(3)],
  b: [+(RX0 - 0.34).toFixed(3), +(D.rails.y - 0.2).toFixed(3), +(D.seat[2] + 0.55).toFixed(3)],
};
const SOCK_DIR = { a: norm([0.45, 1, 0]), b: norm([-0.5, 1, 0.1]) };

function collide(X, i, caps, box, pad, skip) {
  let x = X[i * 3],
    y = X[i * 3 + 1],
    z = X[i * 3 + 2];
  for (const c of caps) {
    if (c[7] && skip) continue;
    const ax = c[0],
      ay = c[1],
      az = c[2],
      bx = c[3] - ax,
      by = c[4] - ay,
      bz = c[5] - az;
    let t = ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - ax - bx * t,
      dy = y - ay - by * t,
      dz = z - az - bz * t,
      R = c[6] + pad,
      d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < R * R && d2 > 1e-10) {
      const d = Math.sqrt(d2),
        k = (R - d) / d;
      x += dx * k;
      y += dy * k;
      z += dz * k;
    }
  }
  if (box && !skip) {
    const rx = x - box.c[0],
      ry = y - box.c[1],
      rz = z - box.c[2];
    const l = [
      rx * box.X[0] + ry * box.X[1] + rz * box.X[2],
      rx * box.Y[0] + ry * box.Y[1] + rz * box.Y[2],
      rx * box.Z[0] + ry * box.Z[1] + rz * box.Z[2],
    ];
    let best = 1e9,
      bk = -1;
    for (let k = 0; k < 3; k++) {
      const pen = box.h[k] + pad - Math.abs(l[k]);
      if (pen <= 0) {
        bk = -1;
        break;
      }
      if (pen < best) {
        best = pen;
        bk = k;
      }
    }
    if (bk >= 0) {
      const A = [box.X, box.Y, box.Z][bk],
        s = Math.sign(l[bk] || 1) * best;
      x += A[0] * s;
      y += A[1] * s;
      z += A[2] * s;
    }
  }
  if (pad > 0.03) {
    for (const K of KEEP) {
      if (x > K.lo[0] && x < K.hi[0] && y > K.lo[1] && y < K.hi[1] && z > K.lo[2] && z < K.hi[2]) {
        const o = [x - K.lo[0], K.hi[0] - x, K.hi[1] - y, z - K.lo[2]],
          m = Math.min(...o);
        if (m === o[0]) x = K.lo[0];
        else if (m === o[1]) x = K.hi[0];
        else if (m === o[2]) y = K.hi[1];
        else z = K.lo[2];
      }
    }
    const r = Math.hypot(x, z),
      R = (L.bay?.stowage || 3.4) + 0.05;
    if (r > R && !skip) {
      x *= R / r;
      z *= R / r;
    }
    if (y < 0.1) y = 0.1;
  }
  X[i * 3] = x;
  X[i * 3 + 1] = y;
  X[i * 3 + 2] = z;
}

//
//
function guide(A, dA, B, dB, n, length, side, curl, out, phase = 0) {
  const e = sub(B, A),
    d = len(e) || 1e-3,
    u = mul(e, 1 / d);
  let s1 = sub(side, mul(u, dot(side, u)));
  if (len(s1) < 1e-3) s1 = cross(u, [0.3, 0.8, 0.5]);
  s1 = norm(s1);
  const s2 = cross(u, s1);
  const slack = Math.max(0, length - d);
  //
  const amp = Math.min(0.32 * length, 0.55 * Math.sqrt(length * slack) * (curl.k || 1));
  const lead = Math.min(0.5, d * 0.3);
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1),
      w = Math.sin(Math.PI * s);
    const a1 = amp * w * (curl.a * Math.sin(Math.PI * s * curl.f1 + phase)),
      a2 = amp * w * curl.b * Math.sin(Math.PI * s * curl.f2 + 1.3 + phase);
    let p = madd(madd(madd(A, e, s), s1, a1), s2, a2);
    const ka = (1 - s) ** 4 * s * 4,
      kb = s ** 4 * (1 - s) * 4;
    p = madd(madd(p, dA, lead * ka * 1.5), dB, lead * kb * 1.5);
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  return out;
}

//
function route(E, n, length, side, phase, out) {
  const { A, dA, B, dB } = E,
    d = dist(A, B) || 1e-3;
  const la = Math.min(0.7, d * 0.4),
    lb = Math.min(0.5, d * 0.35);
  const P1 = madd(madd(A, dA, la), E.low, la * 0.6),
    P2 = madd(B, dB, lb);
  const bez = (s) => {
    const u = 1 - s;
    return [0, 1, 2].map((c) => u * u * u * A[c] + 3 * u * u * s * P1[c] + 3 * u * s * s * P2[c] + s * s * s * B[c]);
  };
  const pts = [];
  let base = 0;
  for (let i = 0; i < n; i++) {
    pts.push(bez(i / (n - 1)));
    if (i) base += dist(pts[i], pts[i - 1]);
  }
  const u = norm(sub(B, A));
  let s1 = sub(side, mul(u, dot(side, u)));
  if (len(s1) < 1e-3) s1 = cross(u, [0.3, 0.8, 0.5]);
  s1 = norm(s1);
  const s2 = cross(u, s1);
  const waves = clamp(base / 2.2, 0.8, 2.6),
    loose = smooth(1.8, 4.5, base);
  const shape = (amp) =>
    pts.map((p, i) => {
      const s = i / (n - 1),
        w = Math.sin(Math.PI * s) ** mix(1.2, 0.7, loose);
      let a1 = amp * w * (0.6 + 0.4 * Math.sin(TAU * waves * s * 0.7 + phase)),
        a2 = amp * w * 0.5 * Math.sin(TAU * waves * s * 0.8 + phase * 1.7 + 1);
      if (loose > 0) {
        //
        const th = TAU * (1 + waves * 0.45) * s + phase + 0.7 * Math.sin(s * 5 + phase),
          g = w * smooth(0.03, 0.2, s) * (0.85 + 0.3 * Math.sin(s * 7.3 + 1));
        a1 = mix(a1, amp * (0.3 * w + 1.0 * g * Math.cos(th)), loose);
        a2 = mix(a2, amp * 0.8 * g * Math.sin(th), loose);
      }
      return madd(madd(p, s1, a1), s2, a2);
    });
  const L_ = (q) => {
    let l = 0;
    for (let i = 1; i < n; i++) l += dist(q[i], q[i - 1]);
    return l;
  };
  let lo = 0,
    hi = 0.35 * base + 0.1,
    q = pts;
  for (let it = 0; it < 9; it++) {
    const mid = (lo + hi) / 2;
    q = shape(mid);
    if (L_(q) < length) lo = mid;
    else hi = mid;
  }
  //
  const acc = [0];
  for (let i = 1; i < n; i++) acc.push(acc[i - 1] + dist(q[i], q[i - 1]));
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = (acc[n - 1] * i) / (n - 1);
    while (j < n - 2 && acc[j + 1] < t) j++;
    const p = mix3(q[j], q[j + 1], clamp((t - acc[j]) / (acc[j + 1] - acc[j] || 1)));
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  return acc[n - 1];
}

//
function simulate(spec, frames) {
  return __fm.memo('line|' + [spec.n, spec.length, spec.phase, spec.side, frames.length].join('|'), () =>
    __fmSim(spec, frames),
  );
}
function __fmSim(spec, frames) {
  const n = spec.n,
    F = frames.length,
    track = new Float32Array(F * n * 3),
    on = new Uint8Array(F);
  const X = new Float64Array(n * 3),
    P = new Float64Array(n * 3),
    Gd = new Float64Array(n * 3),
    G0 = new Float64Array(n * 3);
  let live = false,
    prev = null,
    side = spec.side.slice(),
    reel = 0;
  const h = 1 / (HZ * SUB);
  for (let f = 0; f < F; f++) {
    const fr = frames[f],
      E = spec.ends(fr, f / HZ);
    if (!E) {
      live = false;
      continue;
    }
    const caps = spec.caps(fr),
      box = spec.box === false ? null : fr.box;
    const d = dist(E.A, E.B);
    let length = Math.max(spec.length, d * 1.04 + 0.05),
      seg = length / (n - 1);
    //
    const want = spec.sideAt ? spec.sideAt(E, fr) : spec.side;
    side = norm(mix3(side, want, live ? 0.04 : 1));
    G0.set(Gd);
    if (spec.reel) {
      //
      const want = d * (1.08 + 0.2 * smooth(1.8, 4.5, d)) + spec.slack;
      reel = live ? mix(reel, want, want > reel ? 0.3 : 0.15) : want;
      reel = Math.min(reel, want + 0.12);
      reel = Math.max(reel, d * 1.05 + 0.05);
      length = route(E, n, reel, side, (spec.phase || 0) + (f / HZ) * 0.35, Gd);
      seg = length / (n - 1);
    } else guide(E.A, E.dA, E.B, E.dB, n, length, side, spec.curl, Gd, spec.phase || 0);
    if (!live || (prev && dist(prev.A, E.A) > 1.5)) {
      X.set(Gd);
      P.set(Gd);
      G0.set(Gd);
      live = true;
      prev = E;
      for (let it = 0; it < 60; it++) relax(X, n, seg, E, caps, box, spec, 1);
      P.set(X);
    }
    const pull = 1 - Math.exp(-h * spec.follow),
      damp = Math.exp(-h * spec.damp);
    for (let k = 1; k <= SUB; k++) {
      const u = k / SUB;
      const Ei = {
        A: mix3(prev.A, E.A, u),
        B: mix3(prev.B, E.B, u),
        dA: norm(mix3(prev.dA, E.dA, u)),
        dB: norm(mix3(prev.dB, E.dB, u)),
      };
      for (let i = 1; i < n - 1; i++)
        for (let c = 0; c < 3; c++) {
          const j = i * 3 + c,
            g = G0[j] + (Gd[j] - G0[j]) * u,
            gv = (Gd[j] - G0[j]) / SUB;
          const v = gv + (X[j] - P[j] - gv) * damp;
          P[j] = X[j];
          X[j] += v + (g - X[j]) * pull;
        }
      relax(X, n, seg, Ei, caps, box, spec, 1);
    }
    prev = E;
    on[f] = 1;
    track.set(X, f * n * 3);
  }
  return { n, F, track, on };
}

function pin(X, n, seg, E) {
  X[0] = E.A[0];
  X[1] = E.A[1];
  X[2] = E.A[2];
  const l = (n - 1) * 3;
  X[l] = E.B[0];
  X[l + 1] = E.B[1];
  X[l + 2] = E.B[2];
  for (let c = 0; c < 3; c++) {
    X[3 + c] += (E.A[c] + E.dA[c] * seg - X[3 + c]) * 0.5;
    X[l - 3 + c] += (E.B[c] + E.dB[c] * seg - X[l - 3 + c]) * 0.3;
  }
}
function link(X, i, j, rest, k, n, minOnly) {
  const a = i * 3,
    b = j * 3,
    dx = X[b] - X[a],
    dy = X[b + 1] - X[a + 1],
    dz = X[b + 2] - X[a + 2],
    d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
  if (minOnly && d >= rest) return;
  const wa = i === 0 || i === n - 1 ? 0 : 1,
    wb = j === 0 || j === n - 1 ? 0 : 1,
    w = wa + wb;
  if (!w) return;
  const s = (((d - rest) / d) * k) / w;
  X[a] += dx * s * wa;
  X[a + 1] += dy * s * wa;
  X[a + 2] += dz * s * wa;
  X[b] -= dx * s * wb;
  X[b + 1] -= dy * s * wb;
  X[b + 2] -= dz * s * wb;
}
function relax(X, n, seg, E, caps, box, spec) {
  pin(X, n, seg, E);
  for (let i = 1; i < n - 1; i++) link(X, i - 1, i + 1, 2 * seg, spec.stiff, n, true);
  for (let i = 2; i < n - 2; i++) link(X, i - 2, i + 2, 4 * seg * 0.93, spec.stiff * 0.5, n, true);
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < n - 1; i++) link(X, i, i + 1, seg, 1, n);
    for (let i = n - 2; i >= 0; i--) link(X, i, i + 1, seg, 1, n);
  }
  for (let i = 1; i < n - 1; i++) {
    if (spec.reel) {
      if (i > n - 3) continue;
      collide(X, i, caps, box, spec.pad, i < 2);
    } else collide(X, i, caps, box, spec.pad, i < 3 || (spec.skipB && i > n - 4));
  }
}

//
function spline(src, o, n, m, out) {
  for (let k = 0; k < m; k++) {
    const x = (k / (m - 1)) * (n - 1),
      i = Math.min(n - 2, Math.floor(x)),
      t = x - i;
    const i0 = Math.max(0, i - 1),
      i3 = Math.min(n - 1, i + 2);
    for (let c = 0; c < 3; c++) {
      const p0 = src[o + i0 * 3 + c],
        p1 = src[o + i * 3 + c],
        p2 = src[o + (i + 1) * 3 + c],
        p3 = src[o + i3 * 3 + c];
      out[k * 3 + c] =
        0.5 *
        (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    }
  }
  return out;
}
function frames(C, m, up, Fr) {
  let ux = up[0],
    uy = up[1],
    uz = up[2];
  for (let j = 0; j < m; j++) {
    const a = Math.max(0, j - 1) * 3,
      b = Math.min(m - 1, j + 1) * 3;
    let tx = C[b] - C[a],
      ty = C[b + 1] - C[a + 1],
      tz = C[b + 2] - C[a + 2],
      l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    let d = ux * tx + uy * ty + uz * tz;
    ux -= tx * d;
    uy -= ty * d;
    uz -= tz * d;
    l = Math.hypot(ux, uy, uz);
    if (l < 1e-4) {
      ux = -ty;
      uy = tx;
      uz = 0.2;
      d = ux * tx + uy * ty + uz * tz;
      ux -= tx * d;
      uy -= ty * d;
      uz -= tz * d;
      l = Math.hypot(ux, uy, uz) || 1;
    }
    ux /= l;
    uy /= l;
    uz /= l;
    const o = j * 9;
    Fr[o] = tx;
    Fr[o + 1] = ty;
    Fr[o + 2] = tz;
    Fr[o + 3] = ux;
    Fr[o + 4] = uy;
    Fr[o + 5] = uz;
    Fr[o + 6] = ty * uz - tz * uy;
    Fr[o + 7] = tz * ux - tx * uz;
    Fr[o + 8] = tx * uy - ty * ux;
  }
}

/*                                                                                                        */
function bundle(name, m, length, strands, collars, sample, up) {
  const M = new Mesh({ q: 4, nn: 2 });
  const ring = (j, s, cu, cv, ru, rv, sides, mat, twist = 0) => {
    const base = M.n;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const ct = Math.cos(twist),
        st = Math.sin(twist);
      const ou = cu * ct - cv * st,
        ov = cu * st + cv * ct;
      let nu = ca / ru,
        nv = sa / rv;
      const l = Math.hypot(nu, nv);
      nu /= l;
      nv /= l;
      M.v(0, 0, 0, a * Math.max(ru, rv), s, 1, { q: [j, ou + ca * ru, ov + sa * rv, 0], nn: [nu, nv] });
    }
    return base;
  };
  const strip = (b0, b1, sides, mat) => {
    for (let k = 0; k < sides; k++) M.quad(mat, b0 + k, b0 + k + 1, b1 + k + 1, b1 + k);
  };
  for (const S of strands) {
    let prev = -1;
    for (let j = 0; j < m; j++) {
      const s = (j / (m - 1)) * length,
        b = ring(j, s, S.off[0], S.off[1], S.r, S.rv || S.r, S.sides, null, (S.twist || 0) * s);
      if (prev >= 0) strip(prev, b, S.sides, typeof S.mat === 'function' ? S.mat(s, j) : S.mat);
      prev = b;
    }
  }
  for (const C of collars) {
    //
    const j = clamp(Math.round((C.at / length) * (m - 1)), 0, m - 1);
    let prev = -1;
    C.prof.forEach(([ds, r], i) => {
      const b = M.n;
      for (let k = 0; k <= C.sides; k++) {
        const a = (k / C.sides) * TAU,
          ca = Math.cos(a),
          sa = Math.sin(a);
        M.v(0, 0, 0, a * r, C.at + ds, 1, { q: [j, ca * r, sa * r * (C.flat || 1), ds], nn: [ca, sa] });
      }
      if (prev >= 0) strip(prev, b, C.sides, C.mat);
      prev = b;
    });
  }
  const mesh = M.build(),
    { q, nn } = mesh.at,
    Fr = new Float32Array(m * 9);
  const write = (C, U, P, N) => {
    frames(C, m, U, Fr);
    for (let v = 0; v < mesh.n; v++) {
      const j = q[v * 4],
        o = j * 9,
        a = q[v * 4 + 1],
        b = q[v * 4 + 2],
        c = q[v * 4 + 3];
      P[v * 3] = C[j * 3] + Fr[o + 3] * a + Fr[o + 6] * b + Fr[o] * c;
      P[v * 3 + 1] = C[j * 3 + 1] + Fr[o + 4] * a + Fr[o + 7] * b + Fr[o + 1] * c;
      P[v * 3 + 2] = C[j * 3 + 2] + Fr[o + 5] * a + Fr[o + 8] * b + Fr[o + 2] * c;
      if (N) {
        const na = nn[v * 2],
          nb = nn[v * 2 + 1];
        N[v * 3] = Fr[o + 3] * na + Fr[o + 6] * nb;
        N[v * 3 + 1] = Fr[o + 4] * na + Fr[o + 7] * nb;
        N[v * 3 + 2] = Fr[o + 5] * na + Fr[o + 8] * nb;
      }
    }
  };
  //
  const R = new Float32Array(m * 3);
  for (let j = 0; j < m; j++) {
    R[j * 3] = up[0] + (j / (m - 1)) * length * 0.5;
    R[j * 3 + 1] = up[1] + Math.sin((j / m) * 3) * 0.3;
    R[j * 3 + 2] = up[2];
  }
  write(R, [0, 1, 0], mesh.P, null);
  const out = softMesh({
    name,
    mesh,
    mats: ALL,
    space: 'world',
    key: (st) => st.t,
    evaluate: (st, P, N) => {
      const r = sample(st);
      write(r.C, r.up, P, N);
      return true;
    },
  });
  const pose = out.pose;
  out.pose = (st, P, N) => (sample(st) ? pose(st, P, N) : false);
  return out;
}

//
const CACHE = new Map();
const dirOf = (S, j, d) => norm(qrot(S.joint[j].quat, d));
const UMB_DIR = norm([-1, -0.25, 0.2]);

function frameOf(r) {
  const f = { r, a: r.a ? solve(r.a) : null, b: r.b ? solve(r.b) : null, sat: r.sat?.pos ? r.sat : null };
  f.box = satBox(f.sat);
  f.caps = {};
  return f;
}
const capsFor = (f, w) =>
  (f.caps[w] ||= [...(f.a ? bodyCaps(f.a, [], w === 'a') : []), ...(f.b ? bodyCaps(f.b, [], w === 'b') : [])]);

function build(T, o) {
  const F = Math.round((T.t1 - T.t0) * HZ) + 1,
    frames = [];
  for (let i = 0; i < F; i++) frames.push(frameOf(T.at(T.t0 + i / HZ)));
  const lines = [];
  const U = { ...SOCKETS, ...(o.fixtures?.umbilical || {}) };
  for (const w of ['a', 'b']) {
    const sock = U[w];
    if (!sock || !frames.some((f) => f[w])) continue;
    let far = 0;
    for (const f of frames) if (f[w]) far = Math.max(far, dist(f[w].at('umbilical'), sock));
    if (far > 7.5 || (w === 'b' && far > 3)) continue;
    const dB = SOCK_DIR[w],
      out = [w === 'a' ? 1 : -1, 0, 0];
    //
    const side = norm([out[0], -0.6, w === 'a' ? 0.5 : 0.3]);
    const spec = {
      n: w === 'a' ? 48 : 20,
      length: far * 1.3 + 0.3,
      reel: true,
      slack: w === 'a' ? 0.25 : 0.15,
      side,
      stiff: w === 'a' ? 0.12 : 0.3,
      follow: 6,
      damp: 4,
      pad: 0.05,
      skipB: true,
      phase: w === 'a' ? 0.3 : 1.1,
      caps: (f) => {
        const c = capsFor(f, w).slice();
        //
        if (f.sat && f[w]) {
          const ch = f[w].joint.chest.pos;
          if (dist(ch, f.sat.pos) < 2.2) c.push([...madd(ch, sub(f.sat.pos, ch), 0.35), ...f.sat.pos, 0.3, 0]);
        }
        return c;
      },
      ends: (f) => {
        const S = f[w];
        if (!S) return null;
        const dA = dirOf(S, 'thighR', UMB_DIR);
        return {
          A: madd(S.at('umbilical'), dA, 0.03),
          dA,
          B: sock,
          dB,
          low: norm(add(mul(dirOf(S, 'thighR', [0, -1, -0.3]), 0.5), [out[0] * 0.6, -0.8, 0])),
        };
      },
    };
    lines.push({ name: 'umbilical-' + w, kind: 'umbilical', who: w, spec, sim: simulate(spec, frames) });
  }
  //
  const satEnd = (f) => {
    const q = f.sat.quat || [0, 0, 0, 1];
    return { B: add(f.sat.pos, qrot(q, SPEC.tether)), dB: qrot(q, [0, -0.3, 1]) };
  };
  const waist = (S) => ({ A: S.at('tether'), dA: dirOf(S, 'pelvis', [0, -0.2, 1]) });
  const explicit = frames.some((f) => f.sat && f.sat.tether !== undefined);
  const named = (f) => {
    const v = f.sat?.tether;
    return (v === true ? ['a'] : Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map((w) =>
      String(w).toLowerCase(),
    );
  };
  let owner = null;
  if (explicit) {
    const live = frames.filter((f) => f.sat);
    owner = ['a', 'b'].find((w) => live.every((f) => f[w] && named(f).includes(w))) || null;
  } else if (o.shot !== 'wide') {
    const f0 = frames.find((f) => f.a && f.sat);
    if (f0 && dist(f0.a.at('tether'), satEnd(f0).B) < 2) owner = 'a';
  }
  if (owner) {
    const w = owner;
    let far = 0;
    for (const f of frames) if (f[w] && f.sat) far = Math.max(far, dist(f[w].at('tether'), satEnd(f).B));
    if (far > 0 && far < 3.2) {
      const spec = {
        n: 16,
        length: Math.max(0.9, far * 1.05 + 0.08),
        side: [0.3, -0.5, 0.8],
        stiff: 0.15,
        follow: 3,
        damp: 3,
        pad: 0.02,
        skipB: true,
        phase: 0.5,
        curl: { a: 0.8, b: 0.6, f1: 1, f2: 2, k: 0.8 },
        caps: (f) => capsFor(f, w),
        sideAt: (E, f) => norm(add(dirOf(f[w], 'pelvis', [0.3, -0.8, 0.3]), [0, -0.6, 0])),
        ends: (f) => (f[w] && f.sat ? { ...waist(f[w]), ...satEnd(f) } : null),
      };
      lines.push({ name: 'tether-' + w, kind: 'tether', who: w, spec, sim: simulate(spec, frames) });
    }
  }
  //
  if (frames.some((f) => f.b) && L.feet) {
    const anchor = o.fixtures?.tetherB || add(o.fixtures?.feet?.at || L.feet.at, [-0.25, 0.15, -0.3]);
    let far = 0;
    for (const f of frames) if (f.b) far = Math.max(far, dist(f.b.at('tether'), anchor));
    if (far < 2.2) {
      const spec = {
        n: 14,
        length: far * 1.12 + 0.1,
        side: [-0.5, 0, -0.8],
        stiff: 0.2,
        follow: 2.5,
        damp: 3,
        pad: 0.02,
        skipB: true,
        phase: 0.2,
        curl: { a: 1, b: 0.5, f1: 1, f2: 2, k: 0.9 },
        caps: (f) => capsFor(f, 'b'),
        sideAt: (E, f) => dirOf(f.b, 'pelvis', [0.8, -0.3, 0.5]),
        ends: (f) => (f.b ? { ...waist(f.b), B: anchor, dB: [0, 1, 0] } : null),
      };
      lines.push({ name: 'safety-b', kind: 'tether', who: 'b', spec, sim: simulate(spec, frames) });
    }
  }
  return lines;
}

export async function lines(o = {}) {
  const T = await take(o);
  let L_ = T.key && CACHE.get(T.key);
  if (!L_) {
    L_ = build(rawTake(T, o), o);
    if (T.key) CACHE.set(T.key, L_);
  }
  const hi = !o.lod;
  const meshes = L_.map((ln) => {
    const { n, F, on } = ln.sim,
      track = (ln.clear ||= clearLine(ln, T)),
      length = ln.spec.length,
      umb = ln.kind === 'umbilical';
    const m = umb ? (hi ? (ln.who === 'a' ? 140 : 60) : 30) : hi ? 32 : 12;
    const tmp = new Float32Array(n * 3),
      C = new Float32Array(m * 3);
    let lastT = NaN,
      last = null;
    const sample = (st) => {
      const t = (st.t || 0) + T.off;
      if (t === lastT) return last;
      lastT = t;
      const x = clamp(t * HZ, 0, F - 1),
        i = Math.min(F - 2, Math.floor(x)),
        u = x - i;
      if (!on[i] || !st[ln.who]) return (last = null);
      const i1 = on[i + 1] ? i + 1 : i;
      for (let k = 0; k < n * 3; k++)
        tmp[k] = track[i * n * 3 + k] + (track[i1 * n * 3 + k] - track[i * n * 3 + k]) * u;
      //
      const f = { [ln.who]: st[ln.who], sat: st.sat, r: {} };
      const E = ln.spec.ends(f, i / HZ);
      if (E)
        for (let k = 0; k < 6; k++) {
          const w = (1 - k / 6) ** 2;
          for (let c = 0; c < 3; c++) {
            tmp[k * 3 + c] +=
              (E.A[c] - (track[i * n * 3 + c] + (track[i1 * n * 3 + c] - track[i * n * 3 + c]) * u)) * w;
            const b = (n - 1) * 3 + c;
            tmp[(n - 1 - k) * 3 + c] +=
              (E.B[c] - (track[i * n * 3 + b] + (track[i1 * n * 3 + b] - track[i * n * 3 + b]) * u)) * w;
          }
        }
      spline(tmp, 0, n, m, C);
      return (last = { C, up: dirOf(st[ln.who], umb ? 'thighR' : 'pelvis', umb ? [0, 1, 0] : [0, 1, 0]) });
    };
    const first = on.indexOf(1),
      at = first >= 0 ? Array.from(track.subarray(first * n * 3, first * n * 3 + 3)) : [0, 2, 0];
    let strands,
      collars = [];
    if (umb) {
      strands = [{ off: [0, 0], r: 0.015, sides: hi ? 10 : 6, mat: 'umbJacket' }];
      collars.push({
        at: 0,
        sides: hi ? 12 : 6,
        mat: 'lineBand',
        prof: [
          [-0.03, 0.0],
          [-0.03, 0.022],
          [0.0, 0.022],
          [0.005, 0.018],
        ],
      });
      collars.push({
        at: 0,
        sides: hi ? 12 : 6,
        mat: 'umbBoot',
        prof: [
          [0.0, 0.02],
          [0.04, 0.019],
          [0.1, 0.0155],
          [0.1, 0.0],
        ],
      });
    } else {
      strands = [
        {
          off: [0, 0],
          r: 0.003,
          rv: 0.01,
          sides: 6,
          mat: (s) => (Math.abs(s - length / 2) < 0.06 ? 'tetherDark' : 'tetherWeb'),
        },
      ];
      for (const [a, sg] of [
        [0, 1],
        [length, -1],
      ])
        collars.push({
          at: a,
          sides: 8,
          mat: 'lineBand',
          prof:
            sg > 0
              ? [
                  [-0.01, 0],
                  [-0.01, 0.01],
                  [0.06, 0.012],
                  [0.08, 0.008],
                  [0.08, 0],
                ]
              : [
                  [-0.08, 0],
                  [-0.08, 0.008],
                  [-0.06, 0.012],
                  [0.01, 0.01],
                  [0.01, 0],
                ],
        });
    }
    return bundle(ln.name, m, length, strands, collars, sample, at);
  });
  if (!L.deployer) return meshes;
  const U = { ...SOCKETS, ...(o.fixtures?.umbilical || {}) };
  const fit = model('soft-sockets', hi ? 0 : 1, (k) => {
    for (const w of ['a', 'b']) if (U[w]) socket(k, U[w], SOCK_DIR[w], w === 'a' ? 1 : -1);
  });
  return {
    space: 'world',
    meshes,
    models: { 'soft-sockets': fit },
    instances: [{ id: 'soft-sockets', model: 'soft-sockets', position: [0, 0, 0], quat: [0, 0, 0, 1] }],
  };
}

//
function socket(k, p, d, s) {
  const rail = s > 0 ? RX1 : RX0,
    c = madd(p, d, -0.16);
  k.on(p, d, () => {
    k.lathe(
      'hAluD',
      'y',
      [
        [0.03, -0.1],
        [0.03, -0.03],
        [0.026, 0],
        [0.017, 0],
        [0.017, -0.02],
      ],
      0,
      0,
      0,
      20,
    );
    k.c('hGun', 'y', 0.036, 0.02, 0, -0.06, 0, 20);
  });
  k.to(c[0], c[1], c[2], () => {
    k.c('hCable', 'z', 0.075, 0.09, 0, 0, 0, 28);
    for (const e of [-1, 1]) k.c('hAluD', 'z', 0.1, 0.01, 0, 0, e * 0.05, 28);
    k.c('hGun', 'z', 0.03, 0.14, 0, 0, 0, 16);
    k.b('hGun', 0.07, 0.07, 0.05, 0, 0, -0.08, 0.008);
    k.c('hLampG', 'y', 0.008, 0.01, 0, 0.04, -0.08, 8);
  });
  for (const e of [-1, 1])
    k.beam('hAluD', [rail + s * 0.05, c[1], c[2] + e * 0.065], [c[0], c[1], c[2] + e * 0.065], 0.015, 0.05);
  k.b('hGun', 0.03, 0.12, 0.2, rail + s * 0.07, c[1], c[2], 0.005);
  k.rod('hTi', [rail + s * 0.05, c[1] - 0.3, c[2] + 0.065], [c[0], c[1] - 0.02, c[2] + 0.065], 0.012);
  k.tube(
    'hCable',
    [
      [c[0], c[1], c[2] - 0.1],
      [c[0] - s * 0.1, c[1] - 0.15, c[2] - 0.12],
      [rail + s * 0.07, c[1] - 0.5, c[2] - 0.12],
    ],
    0.012,
    8,
    0.08,
  );
}
