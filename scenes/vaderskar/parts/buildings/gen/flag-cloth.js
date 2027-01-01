import { makeRng, clamp, lerp, smooth } from '../core/geo.js';
import { SIM, simAt, makeDetail } from './flag-sim.js';

function hsh(i, s) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(s | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

function nz(x, s) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hsh(i, s) * f,
    b = hsh(i + 1, s) * (f - 1);
  return clamp((a + (b - a) * u) * 2.6, -1, 1);
}
const TAU = Math.PI * 2;

export function makeCloth(o) {
  const { nu, nv, len: L, hgt: H } = o;
  const pen = o.kind === 'pennant';
  const tip = o.tip ?? H;
  const U0 = clamp(Number.isFinite(o.speed) ? o.speed : 5.5, 0, 25);
  const R = makeRng((o.seed ?? 1) * 13 + 101);
  const S = Math.floor(R() * 100000);
  const tOff = R() * 400;
  const ph = [R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU, R() * TAU];
  const [ox, oy, oz] = o.origin || [0, 0, 0];
  const Uw = clamp(U0, 1.5, 16);
  const jit = R.range(0.93, 1.07);
  const fHz = pen
    ? 1.1 * Math.pow(Uw / 3.5, 0.5) * Math.pow(3.33 / L, 0.3)
    : 1.3 * Math.pow(Uw / 5, 0.5) * Math.pow(2.5 / L, 0.3);
  const lam = (pen ? 0.9 : 0.95) * L * jit;
  const c = fHz * lam;
  const k1 = TAU / lam,
    w1 = TAU * fHz;
  const r2 = pen ? 1.8 : 2.2,
    k2 = k1 * r2,
    w2 = w1 * r2;
  const slant = 0.75 * R.range(0.85, 1.15);
  const ds = L / (nu - 1);
  const Uc = pen ? 2.9 : 2.1;
  const droopOf = (U) => Math.atan2(Uc * Uc, Math.max(U, 0.05) ** 2);
  const own = (t) => 1 + 0.22 * (nz(t * 0.21 + tOff, S) * 0.8 + nz(t * 0.63 + 17.3, S + 1) * 0.5);
  const field = o.gust || own;
  const gustAt = (t) => 0.25 * field(t) + 0.35 * field(t - 0.2) + 0.25 * field(t - 0.45) + 0.15 * field(t - 0.8);
  const veer = (t) => nz(t * 0.16 + 40.5, S + 3) * 0.25 + nz(t * 0.55 + 3.3, S + 4) * 0.12;
  const N = nu * nv;
  const P = new Float32Array(N * 3);
  const F = () => new Float32Array(nu);
  const cA = F(),
    cW = F(),
    cT = F(),
    cB = F(),
    cG = F(),
    cL = F();
  const sx = F(),
    sy = F(),
    sz = F();
  const nx = F(),
    nzz = F();
  const ux = F(),
    uy = F(),
    uz = F();
  const hAt = F(),
    env = F(),
    env2 = F();
  for (let i = 0; i < nu; i++) {
    const s = i / (nu - 1);
    hAt[i] = pen ? lerp(H, tip, s) : H;
    env[i] = pen ? smooth(0, 0.15, s) * (0.35 + 0.65 * s) : 0.2 * smooth(0, 0.25, s) + 0.8 * Math.pow(s, 1.1);
    env2[i] = smooth(0.25, 1, s);
  }
  const amp = (pen ? 0.06 : 0.17) * L;
  const calm = 1 - smooth(0.8, 4, U0);
  const dv = H / (nv - 1),
    G = 6,
    gs = new Float32Array(G + 1);
  const gGain = 0.6,
    heaveA = pen ? 0.22 : 0.12,
    fSlow = pen ? 0.6 : 0.5;
  const gatherA = 0.45,
    a2 = 0.6,
    wavA = 0.15,
    keep = pen ? 0.2 : 0.5;
  const cu = new Float32Array(nv),
    cn = new Float32Array(nv);
  const useSim = !pen && U0 >= 3 && o.sim !== false;
  const run = useSim ? playSim : solve;
  const rate = Math.pow(clamp(U0, 3, 14) / SIM.speed, 0.5) * Math.pow(SIM.len / L, 0.3);
  const kx = L / SIM.len,
    ky = H / SIM.hgt,
    kz = (R() < 0.5 ? -1 : 1) * kx,
    t0 = R() * SIM.period;
  const dRef = droopOf(SIM.speed);
  const rc = F(),
    rs = F(),
    yc = F(),
    ys = F(),
    op = F();
  const B = useSim ? new Float32Array(SIM.nu * SIM.nv * 3) : null;
  const detail = useSim ? makeDetail(nu, nv, S, o.detail || {}) : null;
  const crease = clamp(Math.pow(U0 / SIM.speed, 0.6), 0.6, 1.3);
  function playSim(tIn, out) {
    const tb = t0 + tIn * rate;
    simAt(tb, B);
    for (let g = 0; g <= G; g++) gs[g] = gustAt(tIn - (0.3 * g) / G);
    const t = tIn + tOff;
    detail(B, P, tb, crease * clamp(1 + 0.5 * (gs[3] - 1), 0.7, 1.3));
    for (let i = 1; i < nu; i++) {
      const s = i / (nu - 1),
        gq = s * G,
        gi = Math.min(G - 1, Math.floor(gq));
      const gf = lerp(gs[gi], gs[gi + 1], gq - gi);
      const U = Math.max(1.5, U0 * (1 + 0.75 * (gf - 1)));
      const w = smooth(0, 0.35, s),
        a = clamp(droopOf(U) - dRef, -0.12, 0.6) * w,
        y = veer(t - s * 0.3) * 0.6 * smooth(0, 0.6, s);
      rc[i] = Math.cos(a);
      rs[i] = Math.sin(a);
      yc[i] = Math.cos(y);
      ys[i] = Math.sin(y);
      op[i] = 1 + clamp(-a * 0.9, -0.15, 0) * s;
    }
    for (let j = 0; j < nv; j++) {
      let k = j * nu * 3,
        x = 0,
        y = P[k + 1] * ky,
        z = 0;
      out[k] = ox;
      out[k + 1] = oy + y;
      out[k + 2] = oz;
      for (let i = 1; i < nu; i++) {
        k += 3;
        const ex = (P[k] - P[k - 3]) * kx,
          ey = (P[k + 1] - P[k - 2]) * ky,
          ez = (P[k + 2] - P[k - 1]) * kz;
        const px = ex * rc[i] + ey * rs[i];
        y += ey * rc[i] - ex * rs[i];
        x += px * yc[i] - ez * ys[i];
        z += px * ys[i] + ez * yc[i];
        out[k] = ox + x;
        out[k + 1] = oy + y;
        out[k + 2] = oz + z;
      }
    }
    const mid = (nv >> 1) * nu * 3;
    for (let i = 1; i < nu; i++) {
      const m = mid + i * 3,
        f = op[i] - 1,
        my = out[m + 1];
      for (let j = 0; j < nv; j++) {
        const k = (j * nu + i) * 3 + 1;
        out[k] += (out[k] - my) * f;
      }
    }
    hold(out);
  }
  const row = nu * 3,
    hu = ds * 1.04,
    hv = dv * 1.04;
  function hold(A) {
    for (let i = 1; i < nu; i++) {
      const m = (nv >> 1) * row + i * 3;
      {
        const x = A[m] - A[m - 3],
          y = A[m + 1] - A[m - 2],
          z = A[m + 2] - A[m - 1],
          l2 = x * x + y * y + z * z;
        if (l2 > hu * hu) {
          const f = hu / Math.sqrt(l2);
          A[m] = A[m - 3] + x * f;
          A[m + 1] = A[m - 2] + y * f;
          A[m + 2] = A[m - 1] + z * f;
        }
      }
      for (let dir = -1; dir <= 1; dir += 2)
        for (let j = (nv >> 1) + dir; j >= 0 && j < nv; j += dir) {
          const b = j * row + i * 3,
            a = b - dir * row,
            p = b - 3;
          let dx = A[b] - A[a],
            dy = A[b + 1] - A[a + 1],
            dz = A[b + 2] - A[a + 2];
          const l2 = dx * dx + dy * dy + dz * dz;
          let qx = A[b] - A[p],
            qy = A[b + 1] - A[p + 1],
            qz = A[b + 2] - A[p + 2];
          if (l2 <= hv * hv && qx * qx + qy * qy + qz * qz <= hu * hu) continue;
          const l = Math.sqrt(l2) || 1e-6,
            r = l > hv ? hv : l;
          dx /= l;
          dy /= l;
          dz /= l;
          const ex = A[p] - A[a],
            ey = A[p + 1] - A[a + 1],
            ez = A[p + 2] - A[a + 2];
          qx = dx * r - ex;
          qy = dy * r - ey;
          qz = dz * r - ez;
          if (qx * qx + qy * qy + qz * qz > hu * hu) {
            const e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6,
              ax = ex / e,
              ay = ey / e,
              az = ez / e;
            const cs = clamp((r * r + e * e - hu * hu) / (2 * r * e), -1, 1),
              dp = dx * ax + dy * ay + dz * az;
            if (dp < cs) {
              const tx = dx - ax * dp,
                ty = dy - ay * dp,
                tz = dz - az * dp,
                sn = Math.sqrt(1 - cs * cs) / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-6);
              dx = ax * cs + tx * sn;
              dy = ay * cs + ty * sn;
              dz = az * cs + tz * sn;
            }
          }
          A[b] = A[a] + dx * r;
          A[b + 1] = A[a + 1] + dy * r;
          A[b + 2] = A[a + 2] + dz * r;
        }
    }
  }
  const last = new Float32Array(N * 3);
  let lastT = NaN;
  return function sample(tIn, out) {
    if (tIn !== lastT) {
      run(tIn, last);
      lastT = tIn;
    }
    out.set(last);
    return out;
  };
  function solve(tIn, out) {
    const t = tIn + tOff;
    const span = pen ? 0.65 : 0.3;
    for (let g = 0; g <= G; g++) gs[g] = gustAt(tIn - (span * g) / G);
    let x = 0,
      y = -H / 2,
      z = 0;
    for (let i = 0; i < nu; i++) {
      const s = i / (nu - 1),
        xm = i * ds,
        tl = t - s * span;
      const gq = s * G,
        gi = Math.min(G - 1, Math.floor(gq));
      const gf = lerp(gs[gi], gs[gi + 1], gq - gi),
        g = clamp((gf - 1) * 2.5, -1.2, 1.2);
      const U = Math.max(0.15, U0 * (1 + gGain * (gf - 1)));
      const adv = t * c - xm;
      const live = smooth(0.5, 3.5, U);
      const burst = clamp(1 + 0.6 * nz(adv / (lam * 1.3), S + 5), 0.45, 1.5);
      cA[i] = amp * burst * (0.3 + 0.7 * live) * (1 + 0.15 * g);
      cB[i] = clamp(0.8 + 0.9 * nz(adv / (lam * 0.9) + 50.5, S + 9), 0.1, 1.6) * live;
      cW[i] = nz(adv / (lam * 1.6) + 9.5, S + 6) * 2.6 + 0.5 * g;
      cT[i] = nz(tl * 0.45 + 70.5, S + 7) * 0.8 + nz(adv / (lam * 1.5) + 21.5, S + 10) * 0.6;
      cL[i] = nz(adv / (lam * 1.2) + 61.5, S + 11);
      const d0 = droopOf(U);
      const heave =
        0.6 * Math.sin(TAU * fSlow * tl + ph[3] + 1.5 * nz(tl * 0.2, S + 12)) +
        0.8 * nz(tl * fSlow * 1.3 + 30.5, S + 8);
      cG[i] = clamp(gatherA * (1 + 0.7 * heave - 0.5 * g + 1.5 * (d0 - 0.25)) + 0.3 * calm, 0.03, 0.6);
      let dr;
      if (pen) {
        const bend = Math.sin(k1 * xm - w1 * t + ph[2] + cW[i] * 0.6) * cA[i] * k1;
        dr = d0 * (0.9 + 0.2 * s) + heaveA * heave * env[i] * (0.4 + 0.6 * live) + bend * env[i];
        const tail = smooth(0.55, 1, s),
          hook = 1 - smooth(3.5, 7, U);
        dr +=
          tail *
          (0.75 * Math.sin(k2 * xm - w2 * t + ph[1] + cW[i]) * (0.5 + 0.6 * cB[i]) +
            (0.15 + 0.6 * hook) * (0.6 + 0.6 * nz(t * 1.1 + 5.5, S + 13))) *
          (0.5 + 0.5 * live);
      } else dr = d0 * (0.8 + 0.4 * s) + heaveA * heave * env[i] * (0.4 + 0.6 * live);
      dr = clamp(dr, -0.6, 1.5);
      let yw = veer(tl) * smooth(0, 0.6, s);
      if (pen)
        yw +=
          Math.sin(k1 * xm - w1 * t + ph[0] + cW[i] * 0.6) * cA[i] * k1 * 1.5 * env[i] +
          0.5 * veer(tl) +
          0.8 * smooth(0.7, 1, s) * nz(t * 0.9 + 15.5, S + 14) +
          0.3 * env2[i] * cB[i] * Math.sin(k2 * xm - w2 * t + ph[5]);
      const cd = Math.cos(dr),
        tx = cd * Math.cos(yw),
        ty = -Math.sin(dr),
        tz = cd * Math.sin(yw);
      if (i > 0) {
        x += tx * ds;
        y += ty * ds;
        z += tz * ds;
      }
      sx[i] = x;
      sy[i] = y;
      sz[i] = z;
      const ax = -Math.sin(yw),
        az = Math.cos(yw);
      nx[i] = ax;
      nzz[i] = az;
      let vx = -az * ty,
        vy = az * tx - ax * tz,
        vz = ax * ty;
      const hb = smooth(0, pen ? 0.12 : 0.5, s) * (pen ? 1 : 0.5);
      vx *= hb;
      vy = lerp(1, vy, hb);
      vz *= hb;
      const il = 1 / (Math.hypot(vx, vy, vz) || 1);
      ux[i] = vx * il;
      uy[i] = vy * il;
      uz[i] = vz * il;
    }
    for (let i = 0; i < nu; i++) {
      const s = i / (nu - 1),
        xm = i * ds,
        A = cA[i] * env[i],
        h = hAt[i],
        seg = h / (nv - 1);
      if (pen) {
        const tw =
          (cT[i] * 2.6 + 0.8 * Math.sin(k1 * 0.7 * xm - w1 * 0.7 * t + ph[4])) * smooth(0.03, 0.6, s) +
          0.5 * Math.sin(k2 * xm - w2 * t + ph[1]) * env2[i];
        const cup = 0.9 * Math.sin(k2 * xm - w2 * t + ph[5]) * env[i];
        const d = 0.25 * A * Math.sin(k2 * xm - w2 * t + ph[1] + cW[i]) * env2[i];
        let a = 0,
          b = 0;
        cu[0] = 0;
        cn[0] = 0;
        for (let j = 1; j < nv; j++) {
          const an = tw + cup * ((j - 0.5) / (nv - 1) - 0.5);
          a -= Math.cos(an) * seg;
          b += Math.sin(an) * seg;
          cu[j] = a;
          cn[j] = b;
        }
        const m = nv >> 1,
          mu = cu[m],
          mn = cn[m];
        const fold = 0.07 * H * smooth(0.02, 0.15, s) * (1 - smooth(0.4, 0.8, s)) * (0.5 + 0.6 * cB[i]);
        for (let j = 0; j < nv; j++) {
          cu[j] -= mu;
          cn[j] += d - mn + fold * Math.sin(k2 * 1.6 * xm - w2 * 1.6 * t + (j / (nv - 1)) * 2.5 + cW[i]);
        }
      } else {
        const gth = cG[i] * smooth(0.05, 0.95, s);
        const fold = Math.acos(clamp(1 - gth, 0.3, 1)) * 1.25;
        const tw = cT[i] * 0.45 * smooth(0.1, 1, s);
        const fp0 = ph[4] + 0.8 * cW[i] + k1 * xm - w1 * t;
        let a = 0,
          b = 0;
        cu[nv - 1] = 0;
        cn[nv - 1] = 0;
        for (let j = nv - 1; j > 0; j--) {
          const v = (j - 0.5) / (nv - 1);
          const an =
            tw +
            fold * Math.sin(v * TAU * 1.25 + fp0) +
            0.35 * env2[i] * cB[i] * Math.sin(v * TAU * 1.1 + cL[i] * 1.8 + k2 * xm - w2 * t);
          a += Math.cos(an) * seg;
          b += Math.sin(an) * seg;
          cu[j - 1] = a;
          cn[j - 1] = b;
        }
        let mb = 0;
        for (let j = 0; j < nv; j++) mb += cn[j] / nv;
        const shift = -H / 2 + 0.06 * H * s;
        for (let j = 0; j < nv; j++) {
          const v = j / (nv - 1);
          const bend = -slant * k1 * v * H;
          const p1 = k1 * xm - w1 * t + ph[0] + cW[i] + bend;
          const p2 = k2 * xm - w2 * t + ph[1] + cW[i] * 1.3 + bend * 2.2 * 0.8;
          const edge = 1.25 - 0.5 * v;
          const p3 = 0.72 * k1 * xm - 0.72 * w1 * t + ph[5] + bend * 0.7;
          const d =
            A * edge * (0.85 * Math.sin(p1 + 0.5 * Math.sin(p1 + 0.6)) + 0.5 * Math.sin(p3)) +
            A * a2 * (0.3 + 0.7 * env2[i]) * cB[i] * Math.sin(p2);
          cu[j] += shift + wavA * H * env[i] * (1 - 0.6 * v) * Math.sin(p1 + 1.2) * (0.6 + 0.4 * cB[i]);
          cn[j] += d - mb;
        }
      }
      for (let j = 0; j < nv; j++) {
        const k = (j * nu + i) * 3,
          a1 = cu[j],
          b1 = cn[j];
        P[k] = sx[i] + ux[i] * a1 + nx[i] * b1;
        P[k + 1] = sy[i] + uy[i] * a1;
        P[k + 2] = sz[i] + uz[i] * a1 + nzz[i] * b1;
      }
    }
    for (let j = 0; j < nv; j++) {
      let k = j * nu * 3,
        px = P[k],
        py = P[k + 1],
        pz = P[k + 2],
        qx = px,
        qy = py,
        qz = pz;
      for (let i = 1; i < nu; i++) {
        k += 3;
        const X = P[k],
          Y = P[k + 1],
          Z = P[k + 2];
        const dx = (X - px) * (1 - keep) + (X - qx) * keep,
          dy = (Y - py) * (1 - keep) + (Y - qy) * keep,
          dz = (Z - pz) * (1 - keep) + (Z - qz) * keep;
        const f = ds / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6);
        qx += dx * f;
        qy += dy * f;
        qz += dz * f;
        px = X;
        py = Y;
        pz = Z;
        P[k] = qx;
        P[k + 1] = qy;
        P[k + 2] = qz;
      }
    }
    const row = nu * 3,
      mid = nv >> 1;
    for (let i = 1; i < nu; i++) {
      const rest = pen ? hAt[i] / (nv - 1) : dv,
        hi = rest * 1.02,
        lw = rest * (pen ? 0.8 : 0.45);
      for (let it = 0; it < 4; it++) {
        for (let dir = -1; dir <= 1; dir += 2)
          for (let j = mid + dir; j >= 0 && j < nv; j += dir) {
            const b = j * row + i * 3,
              a = b - dir * row;
            let dx = P[b] - P[a],
              dy = P[b + 1] - P[a + 1],
              dz = P[b + 2] - P[a + 2],
              l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const goal = l > hi ? hi : l < lw ? lw : l;
            if (goal !== l) {
              const f = goal / l;
              P[b] = P[a] + dx * f;
              P[b + 1] = P[a + 1] + dy * f;
              P[b + 2] = P[a + 2] + dz * f;
            }
            const p = b - 3;
            dx = P[b] - P[p];
            dy = P[b + 1] - P[p + 1];
            dz = P[b + 2] - P[p + 2];
            l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            if (l > ds * 1.02) {
              const f = (ds * 1.02) / l;
              P[b] = P[p] + dx * f;
              P[b + 1] = P[p + 1] + dy * f;
              P[b + 2] = P[p + 2] + dz * f;
            }
          }
      }
      if (pen) {
        const hu = ds * 1.02;
        for (let dir = -1; dir <= 1; dir += 2)
          for (let j = mid + dir; j >= 0 && j < nv; j += dir) {
            const b = j * row + i * 3,
              a = b - dir * row,
              p = b - 3;
            let dx = P[b] - P[a],
              dy = P[b + 1] - P[a + 1],
              dz = P[b + 2] - P[a + 2],
              l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const r = l > hi ? hi : l < lw ? lw : l;
            dx /= l;
            dy /= l;
            dz /= l;
            const ex = P[p] - P[a],
              ey = P[p + 1] - P[a + 1],
              ez = P[p + 2] - P[a + 2];
            const qx = dx * r - ex,
              qy = dy * r - ey,
              qz = dz * r - ez;
            if (qx * qx + qy * qy + qz * qz > hu * hu) {
              const e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6,
                nx_ = ex / e,
                ny_ = ey / e,
                nz_ = ez / e;
              const cs = Math.max(-1, Math.min(1, (r * r + e * e - hu * hu) / (2 * r * e)));
              const dp = dx * nx_ + dy * ny_ + dz * nz_;
              if (dp < cs) {
                let tx = dx - nx_ * dp,
                  ty = dy - ny_ * dp,
                  tz = dz - nz_ * dp;
                const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-6,
                  sn = Math.sqrt(1 - cs * cs) / tl;
                dx = nx_ * cs + tx * sn;
                dy = ny_ * cs + ty * sn;
                dz = nz_ * cs + tz * sn;
              }
            }
            P[b] = P[a] + dx * r;
            P[b + 1] = P[a + 1] + dy * r;
            P[b + 2] = P[a + 2] + dz * r;
          }
      }
    }
    for (let k = 0; k < N * 3; k += 3) {
      let X = P[k];
      if (X < 0.0) X *= 0.2;
      out[k] = ox + X;
      out[k + 1] = oy + P[k + 1];
      out[k + 2] = oz + P[k + 2];
    }
  }
}
