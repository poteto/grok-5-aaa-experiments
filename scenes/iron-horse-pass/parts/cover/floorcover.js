//
import { clamp, sat, mix, ss, vn, rng, gauss } from './noise.js';
import { K } from './shapes.js';

export const GROW = { dense: 1.0, tall: 1.0, stones: 1.3, shrubs: 1.0, reach: 250 };

//
export function layerOf(f) {
  const t = f.tussock + 0.25,
    s = f.shrub + 0.12,
    d = f.soil + 0.05,
    l = f.litter * 1.25 - 0.1,
    top = Math.max(t, s, d, l);
  return { t: t - top, s: s - top, d: d - top, l: l - top };
}

export function growFloor(A) {
  const {
    floor: FL,
    H,
    seen,
    imp,
    M,
    MC,
    X0,
    Z0,
    emit,
    okGround,
    at,
    tr,
    toe,
    limit,
    slipW,
    bridge,
    block,
    lay,
    scale,
    sun,
  } = A;
  let n = 0;
  const off = (y) => (bridge(tr.s, y - tr.y) || Math.abs(y - tr.y) > 4 ? 99 : tr.d);
  const seat = (x, z, r) => {
    const e = at(x, z);
    if (!e) return;
    e.gx = (H(x + r, z) - H(x - r, z)) / (2 * r);
    e.gz = (H(x, z + r) - H(x, z - r)) / (2 * r);
  };
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  const shade = (x, z, r, a) => {
    FL.shade(x, z, r, a * 0.6);
    FL.shade(x - sx * r * 1.1, z - sz * r * 1.1, r, a);
  };
  for (let c = 0; c < M * M; c++) {
    const D = Math.min(seen[c], imp[c] < 40 ? imp[c] * 1.5 : 1e9);
    if (D > GROW.reach) continue;
    const R = rng(c * 7907 + 777),
      x0 = X0 + (c % M) * MC,
      z0 = Z0 + ((c / M) | 0) * MC;
    if (!FL.inside(x0 + 2, z0 + 2)) continue;
    const grow = clamp(0.55 + D / 50, 0.7, 1.7),
      farK = ss(60, 130, D);
    //
    {
      const gx = x0 + R() * MC,
        gz = z0 + R() * MC,
        q = R(),
        f = FL.at(gx, gz),
        L = layerOf(f);
      const p = (0.16 + 0.6 * ss(-0.3, 0, L.d)) * (1 - f.wear) * GROW.stones * mix(1, 0.12, farK);
      if (q < p)
        for (let i = 0, m = 2 + ((R() * 4) | 0); i < m; i++) {
          const x = i ? gx + gauss(R) * 1.3 * grow : gx,
            z = i ? gz + gauss(R) * 1.3 * grow : gz,
            b = Math.min(1.2, (i ? 0.1 + 0.25 * R() ** 1.5 : 0.3 + 0.35 * R()) * Math.min(1.8, grow * 1.2)),
            r = R();
          const e = okGround(x, z, R);
          if (
            !e ||
            off(e.y) < toe + 2 + b ||
            (slipW(tr.s) > 0 && tr.d < 10) ||
            b * 0.5 > limit(x, e.y, z) ||
            e.rock > 0.8
          )
            continue;
          emit(K.stone, x, e.y - b * 0.3, z, b * 1.25, 0.7 + 0.3 * r, r * 6.283, R, R());
          block(x, z, b * 0.9);
          shade(x, z, 0.6 + b, 0.5);
          n++;
        }
      if (R() < 0.12 && D < 80) {
        const g = at(gx, gz);
        if (g && g.can < 0.6)
          lay(
            R() < 0.4 ? K.bole : K.limb,
            gx,
            gz,
            3 + 3 * R(),
            Math.atan2(-g.gx, -g.gz) + (R() - 0.5) * 1.4,
            0,
            R,
            0.2,
            0.7,
            0.2,
          );
      }
    }
    const step = mix(0.72, 1.3, farK) * grow,
      cnt = Math.floor((MC / step) ** 2 * scale * GROW.dense + R());
    //
    const cen = [0, 1].map(() => [x0 + R() * MC, z0 + R() * MC, 0.6 + 0.8 * R()]);
    for (let i = 0; i < cnt; i++) {
      const C = cen[i & 1],
        free = R() < mix(0.7, 0.5, farK);
      const x = free ? x0 + R() * MC : C[0] + gauss(R) * 1.3 * grow * C[2],
        z = free ? z0 + R() * MC : C[1] + gauss(R) * 1.3 * grow * C[2];
      const q = R(),
        q2 = R(),
        q3 = R(),
        q4 = R(),
        yaw = R() * 6.283;
      if (!FL.inside(x, z)) continue;
      const f = FL.at(x, z),
        L = layerOf(f),
        red = f.red,
        wear = f.wear;
      //
      const wT = Math.exp(L.t * 6) + 0.08,
        wS = Math.exp(L.s * 6) * 1.3 * mix(1, 0.6, farK) * GROW.shrubs + 0.06,
        wD = Math.exp(L.d * 6.5) * 0.7 + Math.exp(L.l * 7);
      const pick = q * (wT + wS + wD),
        isS = pick < wS,
        isT = !isS && pick < wS + wT;
      if (!isS && !isT) continue;
      if (wear > 0.6) continue;
      //
      const gap = vn(x / (6 * grow), z / (6 * grow), 803) * 0.7 + vn(x / (2.2 * grow), z / (2.2 * grow), 804) * 0.5;
      if (q4 > mix(1.0, 0.9, farK) + mix(0.6, 0.8, farK) * gap) continue;
      const e = okGround(x, z, R);
      if (!e) continue;
      const sl = Math.hypot(e.gx, e.gz),
        y = e.y,
        d = off(y);
      if (sl > mix(1.4, 1.3, farK) || d < toe + 0.4 || e.rock > 0.55 + 0.3 * q3) continue;
      if (slipW(tr.s) * ss(5, 3.5, d) > q3) continue;
      const lim = limit(x, y, z),
        s = Math.min(grow * (0.55 + 0.9 * q3 * (0.4 + 0.6 * q3)), 0.3 + (d - toe) * 0.7);
      const cl = vn(x / (4 * grow), z / (4 * grow), 801);
      if (isS) {
        const tint = ss(0.35, 0.65, red + (q3 - 0.5) * 0.3) * mix(1, 0.6, farK);
        const h = Math.min(s * (0.9 + 1.0 * q2) * (1 + 0.4 * cl), lim / 0.3, mix(1.8, 2.0, farK));
        if (h < 0.3) continue;
        if (s > 1.1) seat(x, z, s);
        emit(K.heath, x, y - 0.03 * s, z, s * 1.2, h / (s * 1.2), yaw, R, tint);
        shade(x, z, s * 0.7, mix(0.2, 0.4, farK));
        n++;
        if (q2 < 0.1 && lim > 0.5 && D < 50)
          emit(K.berry, x + 0.3, y - 0.03, z, Math.min(lim, 0.4 + 0.35 * q3), 0.9, yaw, R, 1 - tint);
      } else {
        const edge = ss(-0.25, 0, L.t);
        const h = Math.min(
          s * (0.85 + 1.0 * q2) * (1 + 0.45 * cl) * (0.7 + 0.35 * edge) * GROW.tall,
          lim / 0.6,
          mix(1.7, 1.9, farK),
        );
        if (h < 0.2) continue;
        if (s > 1.1) seat(x, z, s);
        const tint = ss(
          0.15,
          0.85,
          0.45 + 0.15 * farK + 0.8 * (e.sw - 0.5) + 0.5 * vn(x / 8, z / 8, 106) + (q4 - 0.5) * 0.5,
        );
        emit(
          K.hummock,
          x,
          y - 0.03 * s,
          z,
          s * mix(1.0, 1.25, farK),
          h / (s * mix(1.0, 1.25, farK)),
          yaw,
          R,
          sat(tint),
        );
        shade(x, z, s * 0.7, mix(0.15, 0.4, farK));
        n++;
      }
    }
  }
  return n;
}
