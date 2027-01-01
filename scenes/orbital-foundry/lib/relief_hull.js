//
import { cross, len, sub, norm, qbasis, qrot, clamp } from './math.js';
import { BOX, ROUND, PRISM, BALL, aim } from './relief_emit.js';
import { SLOT } from './relief_palette.js';
import { REC, girder, truss, pitchFor } from './relief_parts.js';
import { station } from './relief_space.js';

const SIDES = 51,
  Y = [0, 1, 0],
  mixn = (a, b, t) => a + (b - a) * t;
const QX = qbasis([0, 0, 1], [1, 0, 0], [0, 1, 0]); //
export const exponent = (r) => 2 + (1 - clamp(r, 0, 1)) * 8;

function meanRound(S) {
  let r = 0,
    w = 0;
  for (let i = 1; i < S.length; i++) {
    const L = S[i].x - S[i - 1].x + 1e-3;
    r += 0.5 * (S[i].r + S[i - 1].r) * L;
    w += L;
  }
  return r / w;
}

//
export function section(r, sides, role) {
  const d = Math.pow(0.5, 1 / exponent(r)); //
  if (sides <= 4) return { kind: PRISM, cut: 0.9, k: 0.98 }; //
  if (sides === 6) {
    const g = 2 / exponent(r);
    return { kind: PRISM, cut: clamp(1.1 - Math.pow(0.5, g), 0.3, 0.65), k: 0.93, kh: Math.pow(0.866, g) };
  }
  if (sides < 8) return { kind: PRISM, cut: 0.55, k: 0.95 };
  if (sides === 8) return { kind: PRISM, cut: clamp(2.4 * (1 - d) + 0.05, 0.3, 0.75), k: 0.975 };
  if (r >= 0.72) return { kind: ROUND, cut: 0, k: 1 + (1 - r) * 0.1 };
  return { kind: PRISM, cut: clamp(2.5 * (1 - d), 0.12, 0.62), k: 0.995 };
}

//
function thinOut(S, tol, minLen) {
  const n = S.length;
  if (n < 3) return S;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    if (j - i < 2) continue;
    const A = S[i],
      B = S[j],
      L = B.x - A.x;
    let worst = 0,
      at = -1;
    for (let k = i + 1; k < j; k++) {
      const q = S[k],
        t = L > 1e-6 ? (q.x - A.x) / L : 0.5;
      const err = Math.max(
        Math.abs(q.y - mixn(A.y, B.y, t)) + Math.abs(q.h - mixn(A.h, B.h, t)),
        Math.abs(q.z - mixn(A.z, B.z, t)) + Math.abs(q.w - mixn(A.w, B.w, t)),
      );
      //
      const lim = tol * (Math.min(q.x - A.x, B.x - q.x) < minLen ? 2.5 : 1);
      if (err / lim > worst) {
        worst = err / lim;
        at = k;
      }
    }
    if (worst > 1) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return S.filter((_, i) => keep[i]);
}

export function planHull(S, sides, role, sec, bare) {
  let maxW = 0,
    maxH = 0,
    asp = 0,
    shear = 0,
    worst = 0;
  for (const q of S) {
    maxW = Math.max(maxW, q.w);
    maxH = Math.max(maxH, q.h);
  }
  const L = S[S.length - 1].x - S[0].x,
    r = meanRound(S);
  for (let i = 1; i < S.length; i++) {
    const A = S[i - 1],
      B = S[i],
      l = B.x - A.x;
    if (l < 0.05) continue;
    const dl = Math.hypot(B.y - A.y, B.z - A.z);
    asp += Math.abs(Math.log(B.w / B.h / (A.w / A.h)));
    shear += dl;
    if (Math.min(A.w, A.h, B.w, B.h) > 0.15 * Math.min(maxW, maxH)) worst = Math.max(worst, dl / l);
  }
  let { kind, cut, k, kh = 1 } = sec || section(r, sides, role);
  const thin = Math.min(maxW, maxH),
    wide = Math.max(maxW, maxH);
  const plate = thin * 5 < wide && thin < 6;
  if (plate) {
    kind = BOX;
    cut = 0;
    k = kh = 1;
  } else if (!sec && kind === PRISM && cut < 0.32 && asp > 0.45) {
    kind = BOX;
    cut = 0;
    k = 0.975;
  }
  //
  else if (!sec && kind === PRISM && cut < 0.4 && (bare ? wide > 12 : role === 'other' && wide > 30 && cut < 0.34)) {
    kind = BOX;
    k = 1 - cut * cut * 0.3;
    cut = 0;
  }
  //
  const swept = !plate && shear > L * 0.01 && worst < (S.length > 4 ? 1.2 : 0.6) && L > wide * (S.length > 4 ? 1.6 : 3);
  //
  if (plate && worst > 0.08 && shear > Math.max(1, 0.06 * wide)) return { skewed: true, pieces: [] };
  const pieces = [];
  const big = wide > 30,
    tol = Math.max(0.05, ((thin + wide) / 2) * (bare ? 0.05 : big ? 0.04 : 0.035));
  const T = thinOut(S, tol, Math.min(wide * (bare ? 0.4 : 0.3), L / 7));
  for (let i = 1; i < T.length; i++) {
    const A = T[i - 1],
      B = T[i],
      l = B.x - A.x;
    if (l < 0.05) continue;
    let n = 1;
    const da = Math.abs(Math.log(B.w / B.h / (A.w / A.h))),
      dl = Math.hypot(B.y - A.y, B.z - A.z);
    if (kind !== BOX) n = Math.min(big ? 2 : 3, Math.ceil(da / 0.2));
    if (!swept && dl > 0.01)
      n = Math.max(
        n,
        Math.ceil(
          dl /
            (plate
              ? Math.max(0.6, wide * 0.06)
              : Math.max(0.3, 0.12 * Math.max(Math.min(Math.max(A.w, B.w), Math.max(A.h, B.h)), thin * 0.5))),
        ),
      );
    n = clamp(n, 1, plate ? 8 : big ? 3 : 4);
    let a = A;
    for (let j = 1; j <= n; j++) {
      const t = j / n,
        b =
          j === n
            ? B
            : {
                x: mixn(A.x, B.x, t),
                y: mixn(A.y, B.y, t),
                z: mixn(A.z, B.z, t),
                w: mixn(A.w, B.w, t),
                h: mixn(A.h, B.h, t),
              };
      pieces.push({ a, b, l: l / n });
      a = b;
    }
  }
  return { S, sides, kind, cut, k, kh, pieces, L, maxW, maxH, r, e: sides <= 4 ? 1 : exponent(r), swept, plate, shear };
}

function poses(h) {
  const { pieces: P, swept, k, kind } = h;
  const ctr = (q) => [q.x, q.y, q.z];
  P.forEach((p, i) => {
    const A = ctr(p.a),
      B = ctr(p.b),
      c = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    let q = QX,
      kw = k,
      kh = k * h.kh,
      hy = p.l / 2,
      e0 = 0,
      e1 = 0,
      y = [1, 0, 0];
    if (swept) {
      const v = sub(B, A),
        l = len(v);
      y = [v[0] / l, v[1] / l, v[2] / l];
      const x = norm(cross(y, Y)),
        z = cross(x, y);
      q = qbasis(x, y, z);
      hy = l / 2;
      //
      kw *= Math.hypot(x[2], (x[1] * p.a.h) / p.a.w);
      kh *= Math.hypot(z[1], (z[2] * p.a.w) / p.a.h);
      const lap = (o) => {
        if (!o) return 0;
        const w = norm(sub(ctr(o.b), ctr(o.a))),
          dy = Math.abs(w[1] - y[1]),
          dz = Math.abs(w[2] - y[2]);
        return Math.min(0.5 * (dy * p.a.h + dz * p.a.w), l * 0.3);
      };
      e0 = lap(P[i - 1]);
      e1 = lap(P[i + 1]);
    }
    const sh = (e1 - e0) / 2;
    p.c = [c[0] + y[0] * sh, c[1] + y[1] * sh, c[2] + y[2] * sh];
    p.q = q;
    p.ax = y;
    p.half = hy + (e0 + e1) / 2;
    p.w0 = p.a.w * kw;
    p.h0 = p.a.h * kh;
    p.tw = p.b.w / p.a.w;
    p.th = p.b.h / p.a.h;
    if (kind !== BOX) {
      const t = Math.sqrt(p.tw * p.th),
        e = Math.sqrt(p.tw / t);
      p.w0 *= e;
      p.h0 /= e;
      p.tw = p.th = t;
    }
  });
}

export function buildHull(E, m, h) {
  const { S, kind, cut, pieces: P, L, maxW, maxH } = h;
  const A0 = S[0],
    B0 = S[S.length - 1],
    thin = Math.min(maxW, maxH),
    wide = Math.max(maxW, maxH);
  const taperAll = Math.abs(Math.log((B0.w * B0.h) / (A0.w * A0.h))) / 2;
  //
  if (
    !m.zoned &&
    !h.plate &&
    kind !== ROUND &&
    thin > 1.1 &&
    m.extra >= 6 &&
    m.style !== 'plain' &&
    !m.marks.length &&
    (m.style === 'truss' || m.style === 'girder' || (S.length <= 3 && L > 7 * wide && wide < 16 && taperAll < 0.6))
  ) {
    let bulge = 0;
    for (const q of S) {
      const t = (q.x - A0.x) / L;
      bulge = Math.max(
        bulge,
        Math.abs(q.w / mixn(A0.w, B0.w, t) - 1),
        Math.abs(q.y - mixn(A0.y, B0.y, t)) / thin,
        Math.abs(q.z - mixn(A0.z, B0.z, t)) / thin,
      );
    }
    if (bulge < 0.15) {
      const v = [L, B0.y - A0.y, B0.z - A0.z];
      m.shaped = true;
      E.frame([(A0.x + B0.x) / 2, (A0.y + B0.y) / 2, (A0.z + B0.z) / 2], aim(norm(v), Y));
      const kk = 0.97,
        hx = ((A0.w + B0.w) / 2) * kk,
        hz = ((A0.h + B0.h) / 2) * kk,
        hy = len(v) / 2;
      const open =
        m.style === 'truss' ||
        (!m.style &&
          !m.moving &&
          taperAll < 0.2 &&
          (m.role === 'berth' || m.role === 'foundry' || m.role === 'other') &&
          thin >= 2.2 &&
          wide < 2.2 * thin &&
          L > 50 &&
          L > 10 * wide &&
          ![-0.5, 0, 0.5].some((t) => m.hidden(E.out([0, t * hy, 0]), 0)));
      if (open) truss(E, m, hx, hy, hz);
      else girder(E, m, A0.w * kk, hy, A0.h * kk, B0.w / A0.w, B0.h / A0.h);
      E.frame();
      return;
    }
  }
  poses(h);
  E.body = P.length;
  let nb = 0;
  let pitch = m.bare && !m.fixedPitch ? Math.round(m.pitch) : pitchFor(m, 2 * wide * 0.8, 2 * thin);
  let rec = m.rec;
  const asp = wide / thin;
  if (thin < 3 && !h.plate) rec = 0;
  const short = L < pitch * 1.5;
  if (short && !m.exact && thin > 20 && L > 10) pitch = clamp(Math.round(L / 2.2), 6, Math.max(6, pitch));
  else if (short) rec = 0;
  if (h.sleeve) rec = 0;
  if (kind === ROUND && asp > 5) rec = 0;
  if (!m.exact && kind === ROUND && rec === REC.YARD) rec = REC.PLATE;
  if (!m.exact && m.marks.length > 3 && rec) rec = REC.PLATE;
  const P2 = m.marks.length > 3 && !m.fixedPitch ? Math.min(pitch, 8) : pitch;
  if (h.plate) return plate(E, m, h);
  {
    for (const p of P) {
      const slope = Math.max(Math.abs(p.b.w - p.a.w), Math.abs(p.b.h - p.a.h)) / p.l;
      const ok = rec && slope < 0.9 && (kind !== ROUND || p.w0 / p.h0 < 5.5);
      let r1 = ok ? rec : 0,
        mask = SIDES;
      if (m.covered(cover(p, kind, cut))) continue;
      nb++;
      if (r1 && !m.moving && kind !== ROUND) {
        mask = openSides(m, p);
        if (!mask) r1 = 0;
      }
      if (kind === BOX)
        E.put(BOX, p.c, [p.w0, p.half, p.h0], p.q, m.mat, {
          tx: p.tw,
          tz: p.th,
          rec: r1,
          pitch: P2,
          seed: m.seed,
          faces: mask,
        });
      else
        E.put(kind, p.c, [p.w0, p.half, p.h0], p.q, m.mat, {
          tx: p.tw,
          tz: kind === PRISM ? cut : p.tw,
          rec: r1,
          pitch: P2,
          seed: m.seed,
          faces: mask,
        });
    }
    E.body = nb;
  }
  const live = rec && !m.moving;
  if (E.left < 2 || m.style === 'plain' || h.sleeve || thin < 3 || L < 16) return;
  //
  let cur = 0;
  const at = (x) => {
    cur = clamp(cur, 0, P.length - 1);
    while (cur < P.length - 1 && P[cur].b.x < x) cur++;
    while (cur > 0 && P[cur].a.x > x) cur--;
    const p = P[cur],
      u = clamp((x - p.a.x) / p.l, 0, 1);
    return {
      c: [x, mixn(p.a.y, p.b.y, u), mixn(p.a.z, p.b.z, u)],
      w: p.w0 * mixn(1, p.tw, u),
      h: p.h0 * mixn(1, p.th, u),
      q: p.q,
      ax: p.ax,
      slope: Math.max(Math.abs(p.b.w - p.a.w), Math.abs(p.b.h - p.a.h)) / p.l,
      p,
    };
  };
  //
  const off = (Q, u, v, e = 0) => {
    const d = qrot(Q.q, [u, 0, v]);
    return [Q.c[0] + d[0] + Q.ax[0] * e, Q.c[1] + d[1] + Q.ax[1] * e, Q.c[2] + d[2] + Q.ax[2] * e];
  };
  const relief = live ? clamp(P2 * 0.035, 0.25, 0.8) : 0;
  const g = clamp(thin * 0.025, 0.12, 0.8) + relief,
    bh = clamp(thin * 0.04 + L * 0.002, 0.3, 1.6);
  const open = [];
  const calm = (x, half) => {
    const a = at(x - half),
      b = at(x + half),
      c = at(x);
    return (
      a.slope < 0.3 &&
      b.slope < 0.3 &&
      c.slope < 0.3 &&
      Math.min(c.w, c.h) > thin * 0.45 &&
      !m.marks.some((k) => Math.abs(k[0] - x) < half + 2)
    );
  };
  const band = (x, half, gg, mat) => {
    if (E.left < 1) return false;
    const a = at(x - half),
      b = at(x + half),
      c = at(x);
    if (kind === BOX) E.put(BOX, c.c, [a.w + gg, half, a.h + gg], c.q, mat, { tx: b.w / a.w, tz: b.h / a.h });
    else {
      const t = Math.sqrt((b.w / a.w) * (b.h / a.h)),
        i = 1 / Math.sqrt(t);
      E.put(kind, c.c, [c.w * i + gg, half, c.h * i + gg], c.q, mat, { tx: t, tz: kind === PRISM ? cut : t });
    }
    return true;
  };
  //
  const find = (x, half, reach) => {
    for (let i = 0; i < 9; i++) {
      const xx = x + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * reach) / 4;
      if (xx - half > A0.x + 0.5 && xx + half < B0.x - 0.5 && calm(xx, half)) return xx;
    }
    return null;
  };
  const role = m.role,
    x0 = A0.x,
    member = L > 10 * wide;
  if (role === 'arm') {
    //
    for (const t of [0.12, 0.88]) {
      const x = find(x0 + L * t, bh * 3, L * 0.06);
      if (x != null) {
        band(x, bh * 1.6, g, m.trim);
        band(x + bh * 2.6, bh * 0.5, g * 0.7, m.mat);
      }
    }
    const mid = clamp(Math.floor(L / 25), 0, 4);
    for (let i = 1; i < mid + 1 && E.left > 6; i++) {
      const x = find(x0 + L * mixn(0.2, 0.8, i / (mid + 1)), bh, 3);
      if (x != null) band(x, bh * 0.6, g * 0.7, m.mat);
    }
    if (kind !== ROUND && L > 30 && thin > 5)
      for (const s of [-1, 1]) ram(E, m, at, off, x0 + L * 0.25, x0 + L * 0.75, s, thin);
  } else if (m.bare) {
    /*                                               */
  } else if (member || role === 'foundry' || role === 'berth' || role === 'habitat') {
    const sp = clamp(wide * (member ? 4 : 2.6), 14, 90),
      n = Math.min(Math.round(L / sp), wide > 30 ? 5 : 10, Math.floor(E.left * 0.5));
    for (let j = 0; j < n; j++) {
      const x = find(x0 + (L * (j + 0.5)) / n, bh * 2, sp * 0.25);
      if (x == null) continue;
      const major = j % 3 === 1;
      band(x, major ? bh * 1.3 : bh * 0.7, major ? g : g * 0.8, major ? m.trim : m.mat);
      open.push(x);
    }
  } else if (role === 'vessel' && L > 60 && !m.marks.length) {
    //
    for (const t of L > 300 ? [0.3, 0.62] : [mixn(0.3, 0.45, m.r())]) {
      const x = find(x0 + L * t, bh * 4, L * 0.08);
      if (x == null) continue;
      band(x, bh, g, m.trim);
      band(x + bh * 2.8, bh * 0.4, g * 0.8, m.trim);
      open.push(x);
    }
  }
  //
  const surf = (Q, flank, s, across, lift) => {
    let u, v, nu, nv;
    if (kind === ROUND) {
      const t = flank ? Math.asin(clamp(across / Q.h, -0.95, 0.95)) : Math.asin(clamp(across / Q.w, -0.95, 0.95));
      u = (flank ? Math.cos(t) * s : Math.sin(t)) * Q.w;
      v = (flank ? Math.sin(t) : Math.cos(t) * s) * Q.h;
      const a = u / (Q.w * Q.w),
        b = v / (Q.h * Q.h),
        l = Math.hypot(a, b);
      nu = a / l;
      nv = b / l;
    } else if (flank) {
      u = s * Q.w;
      v = across;
      nu = s;
      nv = 0;
    } else {
      u = across;
      v = s * Q.h;
      nu = 0;
      nv = s;
    }
    const p = Q.p,
      sl = flank ? (p.b.w - p.a.w) / p.l : (p.b.h - p.a.h) / p.l;
    const N = norm(qrot(Q.q, [nu, -sl, nv])),
      T = norm(cross(qrot(Q.q, [-nv, 0, nu]), N));
    const c = off(Q, u, v),
      Zz = cross(N, T);
    return { c: [c[0] + N[0] * lift, c[1] + N[1] * lift, c[2] + N[2] * lift], q: qbasis(N, T, Zz) };
  };
  const clearOf = (a, b) =>
    !open.some((x) => x > a - 4 && x < b + 4) && !m.marks.some((k) => k[0] > a - 10 && k[0] < b + 10);
  //
  if (m.win && L > 40 && E.left > 16) {
    const groups = clamp(Math.round(L / 160), 1, 3),
      rows = role === 'habitat' ? 2 : 1,
      cnt = role === 'habitat' ? 9 : 6,
      step = 3.2,
      run = cnt * step + 2;
    for (let gi = 0; gi < groups; gi++) {
      let x = find(x0 + L * (groups === 1 ? 0.58 : mixn(0.72, 0.35, gi / (groups - 1))), run / 2, L * 0.1);
      if (x == null) continue;
      if (!clearOf(x - run / 2, x + run / 2)) {
        x = find(x + run, run / 2, L * 0.05);
        if (x == null || !clearOf(x - run / 2, x + run / 2)) continue;
      }
      const C = at(x),
        room = C.h * (kind === ROUND ? 0.4 : 1 - cut);
      if (C.slope > 0.12 || room < 2.5) continue;
      open.push(x);
      for (const s of [-1, 1]) {
        if (m.hidden(surf(C, true, s, 0, 2).c, 2)) continue;
        for (let r = 0; r < rows; r++) {
          const v = rows === 2 ? (r ? -1 : 1) * Math.min(2.4, room - 1) : room * 0.25;
          if (E.left < cnt + 1) break;
          const D = surf(C, true, s, v, 0);
          E.put(BOX, D.c, [relief + 0.35, run / 2 + 0.5, 1.05], D.q, SLOT.BLACK);
          for (let j = 0; j < cnt; j++) {
            if (j > 2 && (j + gi + r) % 5 === 4) continue;
            const W = surf(at(x - run / 2 + (j + 0.5) * step + (j >= 3 ? 1.5 : 0) + 0.25), true, s, v, relief + 0.3);
            E.put(BOX, W.c, [0.15, step * 0.36, 0.5], W.q, SLOT.WIN);
          }
        }
      }
    }
  }
  //
  if (
    (role === 'foundry' || (role === 'berth' && member)) &&
    L > 60 &&
    thin > 6 &&
    E.left > 14 &&
    Math.abs(m.up[1]) > 0.6
  ) {
    const s = m.up[1] > 0 ? 1 : -1,
      a = find(x0 + L * 0.2, 2, L * 0.1),
      b = find(x0 + L * 0.8, 2, L * 0.1),
      pr = clamp(thin * 0.04, 0.4, 1.4);
    if (a != null && b != null && b - a > 30 && at(a).w > 3) {
      for (const o of [-1, 1]) {
        const n = clamp(Math.round((b - a) / 25), 2, 5),
          u = o * pr * 1.8,
          pts = [];
        for (let i = 0; i <= n; i++) pts.push(surf(at(mixn(a, b, i / n)), false, s, u, g + pr * 1.2).c);
        for (let i = 0; i < n; i++) E.bar(pts[i], pts[i + 1], pr, pr, m.trim, Y, { round: 1, ext: pr * 0.2 });
        for (const [i, xx] of [
          [0, a],
          [n, b],
        ]) {
          E.put(BALL, pts[i], [pr, pr, pr], null, m.trim);
          E.bar(pts[i], surf(at(xx), false, s, u, -1).c, pr, pr, m.trim, [1, 0, 0], { round: 1 });
          if (o > 0)
            E.put(
              BOX,
              surf(at(xx), false, s, 0, 0).c,
              [g + 0.6, pr * 2.2, pr * 4],
              surf(at(xx), false, s, 0, 0).q,
              m.mat,
            );
        }
      }
      for (let i = 1; i < 6; i++) {
        const F = surf(at(mixn(a, b, i / 6)), false, s, 0, 0);
        E.put(BOX, F.c, [g + pr * 1.5, 0.5, pr * 3.2], F.q, m.mat);
      }
    }
  }
  //
  if (!live && kind !== ROUND && role !== 'other' && E.left > 6 && thin > 2.5) {
    const seg = P.map((p) => ({ p, l: p.l }))
      .sort((a, b) => b.l - a.l)
      .slice(0, 2);
    const lift = clamp(thin * 0.02, 0.06, 0.4);
    for (const { p, l } of seg) {
      if (l < 6 || Math.max(Math.abs(p.b.w - p.a.w), Math.abs(p.b.h - p.a.h)) / l > 0.35) continue;
      const n = clamp(Math.round(l / 12), 1, 4),
        mid = station(S, (p.a.x + p.b.x) / 2);
      for (const flank of [true, false])
        for (const s of [-1, 1]) {
          const half = (flank ? mid.h : mid.w) * (1 - cut) * 0.8;
          if (half < 1.2) continue;
          const split = half > 4 ? 2 : 1;
          for (let i = 0; i < n; i++)
            for (let j = 0; j < split && E.left > 0; j++) {
              const Q = at(p.a.x + (l * (i + 0.5)) / n),
                F = surf(Q, flank, s, split === 2 ? (j ? 0.5 : -0.5) * half : 0, 0);
              if (m.hidden(surf(Q, flank, s, 0, 1).c, 1)) continue;
              E.put(
                BOX,
                F.c,
                [lift, l / n / 2 - Math.max(0.15, l * 0.01) - 0.2, half / split - Math.max(0.08, half * 0.05)],
                F.q,
                (i + j) % 3 === 2 ? m.trim : m.mat,
              );
            }
        }
    }
  }
}

//
function cover(p, kind, cut) {
  const e = kind === ROUND ? 0.68 : kind === PRISM ? 0.97 - cut * 0.47 : 0.97,
    o = [],
    w1 = p.w0 * p.tw,
    h1 = p.h0 * p.th;
  for (const [t, w, hh] of [
    [0, p.w0, p.h0],
    [0.5, (p.w0 + w1) / 2, (p.h0 + h1) / 2],
    [1, w1, h1],
  ])
    for (const [a, b] of RING) {
      const s = a && b ? e : 0.97,
        d = qrot(p.q, [a * w * s, (t * 2 - 1) * p.half * 0.97, b * hh * s]);
      o.push([p.c[0] + d[0], p.c[1] + d[1], p.c[2] + d[2]]);
    }
  return o;
}
//
function openSides(m, p) {
  let mask = SIDES;
  const w = (p.w0 * (1 + p.tw)) / 2,
    hh = (p.h0 * (1 + p.th)) / 2;
  for (const f of [0, 1, 4, 5]) {
    const s = f & 1 ? -1 : 1;
    let c = 0,
      none = 0;
    for (const [a, b] of [
      [0, 0],
      [0.6, 0.5],
      [-0.6, 0.5],
      [0.6, -0.5],
      [-0.6, -0.5],
      [0, 0.8],
      [0, -0.8],
    ]) {
      const d = qrot(p.q, f < 2 ? [s * (w + 1), b * p.half, a * hh] : [a * w, b * p.half, s * (hh + 1)]);
      if (m.hidden([p.c[0] + d[0], p.c[1] + d[1], p.c[2] + d[2]], Math.min(w, hh))) c++;
      else if (++none > 1) break;
    }
    if (c >= 6) mask &= ~(1 << f);
  }
  return mask;
}
const RING = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

//
function ram(E, m, at, off, a, b, s, thin) {
  if (E.left < 5) return;
  const pr = clamp(thin * 0.1, 0.4, 1.6),
    A = at(a),
    B = at(b),
    M = at(mixn(a, b, 0.6)),
    lift = pr * 1.6;
  const pa = off(A, s * (A.w + lift), 0),
    pb = off(B, s * (B.w + lift), 0);
  const pm = [0, 1, 2].map((i) => mixn(pa[i], pb[i], (M.c[0] - A.c[0]) / Math.max(1e-6, B.c[0] - A.c[0])));
  if (m.hidden(pm, 0)) return;
  E.bar(pa, pm, pr, pr, m.trim, Y, { round: 1 });
  E.bar(pm, pb, pr * 0.55, pr * 0.55, SLOT.ALU, Y, { round: 1 });
  E.put(BOX, off(A, s * A.w, 0), [lift + pr, pr * 1.6, pr * 1.3], A.q, m.mat);
  E.put(BOX, off(B, s * B.w, 0), [lift + pr, pr * 1.4, pr * 1.1], B.q, m.mat);
}

//
function plate(E, m, h) {
  const { S, pieces: P, maxW, maxH } = h,
    vert = maxH > maxW; //
  const wide = Math.max(maxW, maxH),
    mask = vert ? 3 : 48;
  const rec = wide > 8 && m.rec && !m.marks.length ? m.exact || REC.PLATE : 0,
    pitch = m.fixedPitch || clamp(Math.round(wide * 0.25), 6, 9);
  const pos = (x, v, q) => (vert ? [x, v, q.z] : [x, q.y, v]);
  for (const p of P)
    E.put(BOX, p.c, [p.w0, p.half, p.h0], p.q, m.mat, { tx: p.tw, tz: p.th, rec, pitch, faces: mask, seed: m.seed });
  if (E.left < 4 || m.style === 'plain' || wide < 6) return;
  const T = (q) => Math.max(vert ? q.w : q.h, 0.1),
    C = (q) => (vert ? q.y : q.z),
    W = (q) => (vert ? q.h : q.w);
  const N = vert ? [0, 0, 1] : [0, 1, 0],
    ew = clamp(wide * 0.015, 0.25, 1.0);
  for (let i = 1; i < S.length; i++)
    for (const s of [-1, 1]) {
      const A = S[i - 1],
        B = S[i];
      if (B.x - A.x < 1) continue;
      const w2 = ew,
        dx = Math.min(w2 * 0.5, (B.x - A.x) * 0.1),
        f = dx / (B.x - A.x);
      const v0 = C(A) + s * Math.max(0, W(A) - w2),
        v1 = C(B) + s * Math.max(0, W(B) - w2);
      E.bar(
        pos(A.x + dx, mixn(v0, v1, f), A),
        pos(B.x - dx, mixn(v1, v0, f), B),
        w2,
        Math.min(T(A), T(B)) + 0.12,
        m.trim,
        N,
      );
    }
  //
  const n = Math.min(E.left, clamp(Math.floor(h.L / clamp(wide * 0.6, 8, 24)), 0, 10));
  for (let i = 1; i <= n; i++) {
    const x = mixn(S[0].x, S[S.length - 1].x, i / (n + 1)),
      q = station(S, x);
    E.bar(
      pos(x, C(q) - W(q) + ew, q),
      pos(x, C(q) + W(q) - ew, q),
      ew * 0.5,
      T(q) + (rec && !m.moving ? 0.35 : 0.15),
      m.mat,
      N,
    );
  }
}
