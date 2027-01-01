const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
export const rot = (p, a, c) => {
  const cx = c ? c[0] : 0,
    cy = c ? c[1] : 0;
  const x = p[0] - cx,
    y = p[1] - cy,
    co = Math.cos(a),
    s = Math.sin(a);
  return [cx + co * x - s * y, cy + s * x + co * y];
};
const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
function bez(p0, p1, p2, p3, n = 8) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    const a = u * u * u,
      b = 3 * u * u * t,
      c = 3 * u * t * t,
      d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return out;
}
export function clubTooth(R, o = {}) {
  const wt = (o.wt ?? 5.5) * D2R,
    dh = o.dh ?? 0.085;
  const root = o.root ?? R - 0.82;
  const T = [R, 0];
  const H = pol(R + dh, wt);
  const under = (o.under ?? 12) * D2R;
  const lf = o.lf ?? 0.13;
  const A = [T[0] - lf * Math.cos(under), T[1] + lf * Math.sin(under)];
  const sw = o.stemW ?? 0.11,
    sc = o.stemC ?? 0.15,
    lean = o.lean ?? -0.02;
  const neckR = o.neckR ?? R - 0.36;
  const f0 = sc - sw / 2,
    b0 = sc + sw / 2,
    f1 = f0 + lean,
    b1 = b0 + lean;
  const fr = o.rootFillet ?? 0.1;
  const pts = [];
  pts.push(...bez([root, f0 - fr], [root, f0 - fr * 0.3], [root + fr * 0.3, f0], [root + fr, f0], 5));
  pts.push(...bez([root + fr, f0], [root + 0.25, f0], [neckR - 0.1, f1], [neckR, f1], 5).slice(1));
  pts.push(...bez([neckR, f1], [neckR + 0.1, f1], [A[0] - 0.1, A[1] + 0.005], A, 8).slice(1));
  pts.push(T);
  const im = o.impulseBow ?? 0.006;
  for (let i = 1; i <= 6; i++) {
    const s = i / 6;
    pts.push(pol(R + dh * s + im * Math.sin(Math.PI * s), wt * s));
  }
  const heelBack = o.heelBack ?? 0.05;
  const Hk = [H[0] - heelBack, H[1] + 0.004];
  pts.push(...bez(H, [H[0] - heelBack * 0.2, H[1] + 0.012], [Hk[0] + 0.01, Hk[1] + 0.004], Hk, 3).slice(1));
  const tuck = o.tuck ?? 0;
  pts.push(
    ...bez(
      Hk,
      [Hk[0] - 0.1 - tuck * 0.3, Hk[1] - 0.01 - tuck],
      [neckR + 0.06 + tuck * 0.6, b1 + 0.02 - tuck * 0.2],
      [neckR - 0.02, b1],
      8,
    ).slice(1),
  );
  pts.push(...bez([neckR - 0.02, b1], [neckR - 0.15, b1], [root + 0.25, b0], [root + fr, b0], 5).slice(1));
  pts.push(...bez([root + fr, b0], [root + fr * 0.3, b0], [root, b0 + fr * 0.3], [root, b0 + fr], 5).slice(1));
  return { pts, T, H, A, root, wt, dh };
}
function lockTorque(R, EP, lam, f) {
  const m = [Math.sin(lam), -Math.cos(lam)];
  let n = [-f[1], f[0]];
  if (n[0] * m[0] + n[1] * m[1] < 0) n = [-n[0], -n[1]];
  const T = pol(R, lam);
  return cross([T[0] - EP, T[1]], n);
}
export function stoneLocked(R, EP, side, o = {}) {
  const lam = (side * 30 + (o.lamShift ?? 0)) * D2R;
  const draw = (o.draw ?? 12) * D2R;
  let best = null;
  for (const sg of [1, -1]) {
    const f = pol(1, lam + sg * draw);
    const tq = lockTorque(R, EP, lam, f) * side;
    if (!best || tq > best.tq) best = { f, tq, sg };
  }
  const f = best.f;
  const T = pol(R, lam);
  const C = add(T, f, -(o.lockDepth ?? 0.045));
  const D = pol(R - (o.lift ?? 0.1), lam - (o.wp ?? 5) * D2R);
  const len = o.len ?? 0.8;
  const C2 = add(C, f, len);
  const dAlong = (D[0] - C[0]) * f[0] + (D[1] - C[1]) * f[1];
  const D2 = add(D, f, len - dAlong);
  const width = Math.abs(cross(f, [D[0] - C[0], D[1] - C[1]]));
  return { pts: [C, D, D2, C2], C, D, C2, D2, T, f, lam, drawSign: best.sg, drawTorque: best.tq, width };
}
function pip(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i],
      b = p[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function dSeg2(x, y, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = x - a[0] - dx * t,
    qy = y - a[1] - dy * t;
  return qx * qx + qy * qy;
}
function segsCross(a, b, c, d) {
  const rx = b[0] - a[0],
    ry = b[1] - a[1],
    sx = d[0] - c[0],
    sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-18) return false;
  const qx = c[0] - a[0],
    qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den,
    u = (qx * ry - qy * rx) / den;
  return t > 0 && t < 1 && u > 0 && u < 1;
}
function bbox(p) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const q of p) {
    if (q[0] < x0) x0 = q[0];
    if (q[1] < y0) y0 = q[1];
    if (q[0] > x1) x1 = q[0];
    if (q[1] > y1) y1 = q[1];
  }
  return [x0, y0, x1, y1];
}
export function signedDist(A, B, step = 0.01, ba = bbox(A), bb = bbox(B)) {
  const gx = Math.max(ba[0] - bb[2], bb[0] - ba[2]),
    gy = Math.max(ba[1] - bb[3], bb[1] - ba[3]);
  if (gx > 0.25 || gy > 0.25) return Math.max(gx, gy);
  let pen = 0,
    clr2 = Infinity,
    overlap = false;
  for (let pass = 0; pass < 2; pass++) {
    const P = pass ? B : A,
      Q = pass ? A : B,
      qb = pass ? ba : bb;
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length];
      if (
        Math.max(a[0], b[0]) < qb[0] - 0.25 ||
        Math.min(a[0], b[0]) > qb[2] + 0.25 ||
        Math.max(a[1], b[1]) < qb[1] - 0.25 ||
        Math.min(a[1], b[1]) > qb[3] + 0.25
      )
        continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(l / step));
      for (let s = 0; s < n; s++) {
        const x = a[0] + ((b[0] - a[0]) * s) / n,
          y = a[1] + ((b[1] - a[1]) * s) / n;
        let d2 = Infinity;
        for (let j = 0; j < Q.length; j++) {
          const e = dSeg2(x, y, Q[j], Q[(j + 1) % Q.length]);
          if (e < d2) d2 = e;
        }
        if (x > qb[0] && x < qb[2] && y > qb[1] && y < qb[3] && pip(x, y, Q)) {
          overlap = true;
          const d = Math.sqrt(d2);
          if (d > pen) pen = d;
        } else if (d2 < clr2) clr2 = d2;
      }
    }
  }
  if (!overlap && clr2 < step * step * 4) {
    outer: for (let i = 0; i < A.length; i++)
      for (let j = 0; j < B.length; j++) {
        if (segsCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) {
          overlap = true;
          pen = Math.max(pen, 1e-6);
          break outer;
        }
      }
  }
  return overlap ? -pen : Math.sqrt(clr2);
}
export function buildModel(L) {
  const R = L.R,
    Z = L.teeth,
    EP = L.EP;
  const pitch = TAU / Z;
  const tooth = clubTooth(R, L.tooth);
  const bank = L.bankDeg * D2R;
  const P = [EP, 0];
  const se = stoneLocked(R, EP, 1, L.entry);
  const sx = stoneLocked(R, EP, -1, L.exit);
  const toLocal = (pts, psi) =>
    pts.map((p) => {
      const q = rot(p, -psi, P);
      return [q[0] - EP, q[1]];
    });
  const stones = [toLocal(se.pts, bank), toLocal(sx.pts, -bank)];
  const toothPoly = tooth.pts.slice();
  const model = { R, Z, EP, P, pitch, tooth, toothPoly, bank, stones, stoneInfo: [se, sx], L };
  model.contact = makeContact(model);
  return model;
}
function makeContact(m) {
  const { toothPoly, pitch, Z, EP, stones } = m;
  const tp = toothPoly.map((p) => [p[0], p[1]]);
  const tbb0 = bbox(tp);
  const stoneBB = stones.map(bbox);
  const tCenterAng = tp.reduce((s, p) => s + Math.atan2(p[1], p[0]), 0) / tp.length;
  void tbb0;
  void stoneBB;
  const rotPoly = (p, a, out) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    for (let i = 0; i < p.length; i++) {
      out[i][0] = c * p[i][0] - s * p[i][1];
      out[i][1] = s * p[i][0] + c * p[i][1];
    }
    return out;
  };
  const tmpT = tp.map(() => [0, 0]);
  const stonesW = stones.map((s) => s.map(() => [0, 0]));
  function placeStones(psi) {
    const c = Math.cos(psi),
      s = Math.sin(psi);
    stones.forEach((st, k) =>
      st.forEach((p, i) => {
        stonesW[k][i][0] = EP + c * p[0] - s * p[1];
        stonesW[k][i][1] = s * p[0] + c * p[1];
      }),
    );
    return stonesW;
  }
  function clearance(psi, a, step = 0.01, which = -1) {
    const S = placeStones(psi);
    let best = Infinity;
    for (let k = 0; k < S.length; k++) {
      if (which >= 0 && k !== which) continue;
      const sb = bbox(S[k]);
      const sc = Math.atan2((sb[1] + sb[3]) / 2, (sb[0] + sb[2]) / 2);
      for (let t = 0; t < Z; t++) {
        const ang = t * pitch - a;
        let d = ang + tCenterAng - sc;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > pitch * 0.75) continue;
        rotPoly(tp, ang, tmpT);
        const v = signedDist(tmpT, S[k], step, bbox(tmpT), sb);
        if (v < best) best = v;
      }
    }
    return best;
  }
  return { clearance, placeStones };
}
export { D2R };
export function forkFromBalance(theta, ri, D) {
  return Math.atan2(-ri * Math.sin(theta), D - ri * Math.cos(theta));
}
export function balanceFromFork(psi, ri, D) {
  return psi - Math.asin(Math.max(-1, Math.min(1, (D * Math.sin(psi)) / ri)));
}
export const ESC_GEOM = {
  R: 2.25,
  teeth: 15,
  EP: 2.25 / Math.cos(30 * D2R),
  bankDeg: 6,
  tooth: { tuck: 0.09, heelBack: 0.07, stemW: 0.09, stemC: 0.13, neckR: 1.86, root: 1.47 },
  entry: { lift: 0.13, wp: 5, draw: 12, lockDepth: 0.045, len: 0.62 },
  exit: { lift: 0.2, wp: 5, draw: 12, lockDepth: 0.045, len: 0.62 },
  aStart: -33 * D2R,
};
export function tablePhases(T, N) {
  let iMin = 0;
  for (let i = 1; i <= N; i++) {
    if (T[i] < T[iMin]) iMin = i;
    else if (T[i] > T[iMin] + 1e-4) break;
  }
  let iDrop = N,
    jump = 0;
  for (let i = 1; i <= N; i++) {
    const d = T[i] - T[i - 1];
    if (d > jump) {
      jump = d;
      iDrop = i;
    }
  }
  return { unlock: iMin / N, dropStart: (iDrop - 1) / N, dropEnd: iDrop / N, dropJump: jump };
}
export function smoothDrop(T, N, width = 0.035) {
  const ph = tablePhases(T, N);
  const i0 = Math.round(ph.dropStart * N),
    i1 = Math.min(N, i0 + Math.max(2, Math.round(width * N)));
  const out = Float64Array.from(T);
  if (i1 >= N || ph.dropJump < 0.004) return { T: out, ph };
  const a = T[i0];
  for (let i = i0 + 1; i < i1; i++) {
    const s = (i - i0) / (i1 - i0);
    const e = 1 - (1 - s) * (1 - s);
    const target = T[i1];
    out[i] = Math.min(T[i], a + (target - a) * e);
  }
  return { T: out, ph: { ...ph, dropEnd: i1 / N } };
}
export function makeKinematics(tables, o) {
  const N = tables.N;
  const sA = smoothDrop(tables.A, N, o.dropSpread),
    sB = smoothDrop(tables.B, N, o.dropSpread);
  const bank = o.bank,
    ri = o.ri,
    D = o.D,
    half = Math.PI / o.teeth;
  const thetaLift = Math.abs(balanceFromFork(-bank, ri, D));
  const look = (T, u) => {
    const x = Math.max(0, Math.min(1, u)) * N;
    const i = Math.min(N - 1, Math.floor(x)),
      f = x - i;
    return T[i] + (T[i + 1] - T[i]) * f;
  };
  const phaseOf = (ph, u) =>
    u <= 0
      ? 'lock'
      : u < ph.unlock
        ? 'unlock'
        : u < ph.dropStart
          ? 'impulse'
          : u < ph.dropEnd
            ? 'drop'
            : u < 1
              ? 'run'
              : 'lock';
  function state(beats, theta, engaged = true) {
    let k = Math.round(beats);
    let even = ((k % 2) + 2) % 2 === 0;
    let tb = even ? sA : sB;
    const dir = even ? 1 : -1;
    let psi,
      u,
      locked = false;
    if (!engaged) {
      const f = beats - k;
      const held = Math.abs(f) < 1e-9 ? 0 : Math.sign(f) * dir * Math.min(1, Math.abs(f) * 8) * thetaLift * 1.5;
      return { ...state(beats, held, true), engaged: false };
    } else {
      const fb = forkFromBalance(theta, ri, D);
      if (Math.abs(theta) >= thetaLift || Math.abs(fb) >= bank) {
        u = theta * dir > 0 ? 1 : 0;
        locked = true;
      } else {
        u = even ? (bank - fb) / (2 * bank) : (fb + bank) / (2 * bank);
      }
    }
    if (locked) psi = (even ? 1 : -1) * (u === 0 ? bank : -bank);
    else psi = even ? bank - 2 * bank * u : -bank + 2 * bank * u;
    const advBeat = locked ? (u === 0 ? 0 : tb.T[N]) : look(tb.T, u);
    const total = k * half + advBeat;
    return {
      beat: k,
      u,
      forkAngle: psi,
      advance: total,
      escapeAngle: -(tables.a0 + total),
      engaged: engaged && !locked,
      locked,
      phase: locked ? 'lock' : phaseOf(tb.ph, u),
    };
  }
  function fromFork(k, psi) {
    const even = ((k % 2) + 2) % 2 === 0,
      tb = even ? sA : sB;
    const u = Math.max(0, Math.min(1, (even ? bank - psi : psi + bank) / (2 * bank)));
    const total = k * half + look(tb.T, u);
    return {
      beat: k,
      u,
      forkAngle: psi,
      advance: total,
      escapeAngle: -(tables.a0 + total),
      engaged: u > 0 && u < 1,
      locked: u <= 0 || u >= 1,
      phase: phaseOf(tb.ph, u),
    };
  }
  return {
    state,
    fromFork,
    a0: tables.a0,
    half,
    thetaLift,
    bank,
    phases: { A: sA.ph, B: sB.ph },
    tables: { A: sA.T, B: sB.T },
  };
}
export function makeFreeRun(kin, o = {}) {
  const bank = kin.bank,
    half = Math.PI / (o.teeth ?? 15);
  const ease = (s) => {
    s = Math.max(0, Math.min(1, s));
    return s * s * (3 - 2 * s);
  };
  const beats = ['A', 'B'].map((key) => {
    const T = kin.tables[key],
      N = T.length - 1;
    const ph = kin.phases[key];
    let i0 = Math.round(ph.unlock * N);
    while (i0 < N && T[i0] < 0) i0++;
    const xs = [0],
      us = [];
    const tPrev = T[i0 - 1],
      tCur = T[i0];
    us.push((i0 - 1 + (0 - tPrev) / Math.max(1e-12, tCur - tPrev)) / N);
    for (let i = i0; i <= N; i++) {
      if (T[i] > xs[xs.length - 1] + 1e-9) {
        xs.push(T[i]);
        us.push(i / N);
      }
    }
    const inv = (x) => {
      if (x <= 0) return us[0];
      let lo = 0,
        hi = xs.length - 1;
      if (x >= xs[hi]) return us[hi];
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (xs[mid] <= x) lo = mid;
        else hi = mid;
      }
      return us[lo] + ((us[hi] - us[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]);
    };
    return { inv, u0: us[0], dropStart: T[Math.round(ph.dropStart * N)] };
  });
  const toBank = o.toBank ?? 0.075,
    hold = o.hold ?? 0.012,
    flickEnd = o.flickEnd ?? 0.012;
  function travel(bi, x) {
    const b = beats[bi],
      nb = beats[1 - bi];
    const xBank = half * (1 - toBank);
    const xFlick = xBank + half * hold;
    const xDone = half * (1 - flickEnd);
    const x1 = Math.min(b.dropStart, xBank - half * 0.05);
    if (x <= x1) return b.inv(x);
    if (x <= xBank) {
      const u1 = b.inv(x1);
      return u1 + (1 - u1) * ease((x - x1) / (xBank - x1));
    }
    if (x <= xFlick) return 1;
    return 1 - nb.u0 * ease((x - xFlick) / (xDone - xFlick));
  }
  function forkAngle(adv) {
    const k = Math.floor(adv / half);
    const bi = ((k % 2) + 2) % 2;
    const u = travel(bi, adv - k * half);
    return bi === 0 ? bank - 2 * bank * u : -bank + 2 * bank * u;
  }
  return { forkAngle, half };
}
