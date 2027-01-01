//
//
import { clamp, sat, mix, ss, vn, rng, gauss } from './noise.js';
import { K } from './shapes.js';

//
const FEATURED = [0, 3, 6];

//
export const patches = { mat: 0, tuft: 0, stone: 0 };
export function patchAt(x, z, gx, gz, moist = 0.45, sw = 0.5) {
  //
  const wx = x + 3 * vn(x / 13, z / 13, 601),
    wz = z + 3 * vn(x / 13, z / 13, 602);
  const fine = vn(x / 2.0, z / 2.0, 603) * 0.4;
  const a = 0.8 * vn(wx / 6, wz / 6, 604) + 0.9 * vn(wx / 3 + 9, wz / 3, 605) + 0.3 * vn(x / 31, z / 31, 606);
  const b = 0.8 * vn(wx / 7 + 40, wz / 7, 607) + 0.9 * vn(wz / 2.8, wx / 2.8, 608);
  patches.mat = ss(0.3, 0.48, a + fine + 0.7 * (sw - 0.5));
  patches.tuft = ss(-0.4, 0.1, b + 0.9 * (sw - 0.5) + fine + 0.2 * (moist - 0.45));
  patches.stone = ss(0.35, 0.7, 0.5 * (0.5 - sw) + vn(wx / 17, wz / 17, 609) + 0.5 * vn(x / 6, z / 6, 610));
  return patches;
}

//
export function seenGround(cams, H, { M, MC, X0, Z0, REF_T }) {
  const seen = new Float32Array(M * M).fill(1e9);
  const per = new Map();
  for (const c of cams) if (FEATURED.includes(c.si)) (per.get(c.si) || per.set(c.si, []).get(c.si)).push(c);
  for (const list of per.values())
    for (const c of list.filter((_, i) => i % Math.max(1, Math.ceil(list.length / 5)) === 0 || i === list.length - 1)) {
      for (let j = 0; j < 40; j++)
        for (let i = 0; i < 72; i++) {
          const u = ((i + 0.5) / 36 - 1) * 1.1 * c.th * 1.78,
            v = ((j + 0.5) / 20 - 1.05) * 1.05 * c.th;
          const dx = c.f[0] + c.r[0] * u + c.u[0] * v,
            dy = c.f[1] + c.r[1] * u + c.u[1] * v,
            dz = c.f[2] + c.r[2] * u + c.u[2] * v;
          if (dy > 0.05) continue;
          for (let t = 2; t < 260; t += 0.4 + t * 0.04) {
            const x = c.p[0] + dx * t,
              z = c.p[2] + dz * t,
              ci = Math.floor((x - X0) / MC),
              cj = Math.floor((z - Z0) / MC);
            if (ci < 1 || cj < 1 || ci > M - 2 || cj > M - 2) {
              if (t > 20) break;
              continue;
            }
            if (c.p[1] + dy * t > H(x, z)) continue;
            const d = (t * Math.hypot(dx, dy, dz) * c.th) / REF_T;
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const k = (cj + b) * M + ci + a;
                if (d < seen[k]) seen[k] = d;
              }
            break;
          }
        }
    }
  return seen;
}

export function dressGround(A) {
  const { F, H, seen, M, MC, X0, Z0, emit, okGround, at, tr, toe, limit, slipW, bridge, block, lay, scale } = A;
  const out = { n: 0 };
  //
  const seat = (x, y, z, r) => {
    const e = at(x, z);
    if (!e) return;
    e.gx = (H(x + r, z) - H(x - r, z)) / (2 * r);
    e.gz = (H(x, z + r) - H(x, z - r)) / (2 * r);
  };
  //
  const off = (y) => (bridge(tr.s, y - tr.y) || Math.abs(y - tr.y) > 4 ? 99 : tr.d);
  for (let c = 0; c < M * M; c++) {
    const D = seen[c];
    if (D > 240) continue;
    const R = rng(c * 7907 + 4242),
      x0 = X0 + (c % M) * MC,
      z0 = Z0 + ((c / M) | 0) * MC;
    const grow = clamp(0.6 + D / 40, 0.75, 3.2);
    //
    const gx = x0 + R() * MC,
      gz = z0 + R() * MC,
      q = R(),
      qw = R();
    let e = at(gx, gz);
    if (e && e.can <= 0.5) {
      const st = Math.max(patchAt(gx, gz, e.gx, e.gz, e.moist, e.sw).stone, ss(0.15, 0.5, e.rock) * 0.8);
      if (q < (D < 30 ? 0.3 : 0) + (D > 50 ? 0 : 1) * (0.12 + 0.7 * st))
        for (let i = 0, m = 2 + ((R() * 4) | 0); i < m; i++) {
          const x = i ? gx + gauss(R) * 1.6 * grow : gx,
            z = i ? gz + gauss(R) * 1.6 * grow : gz,
            b = Math.min(1.2, (i ? 0.1 + 0.28 * R() ** 1.5 : 0.28 + 0.3 * R()) * Math.min(1.6, grow)),
            r = R();
          e = okGround(x, z, R);
          if (
            !e ||
            off(e.y) < toe + 2.5 + b ||
            (slipW(tr.s) > 0 && tr.d < 10) ||
            b * 0.7 > limit(x, e.y, z) ||
            e.rock > 0.8
          )
            continue;
          emit(K.stone, x, e.y - b * 0.35, z, b * 1.2, 0.8 + 0.3 * r, r * 6.283, R, R());
          block(x, z, b);
        }
      const close = D < 30,
        wx = x0 + R() * MC,
        wz = z0 + R() * MC;
      if (qw < (close ? 0.75 : D < 45 ? 0.3 : 0.14) && D < 160) {
        //
        const g = at(wx, wz),
          yaw = close && g ? Math.atan2(-g.gx, -g.gz) + (R() - 0.5) * 1.4 : R() * 6.28,
          bole = R() < (close ? 0.9 : 0.6),
          l0 = bole ? 4 + 3 * R() : 2.5 + 2 * R(),
          rx = D < 45 ? 0.3 : 0,
          sag = 0.2;
        if (
          !lay(bole ? K.bole : K.limb, wx, wz, l0, yaw, qw < 0.07 ? 0.6 : 0, R, sag, 0.7, rx) &&
          bole &&
          !(rx && lay(K.bole, gx, gz, l0 * 0.75, yaw + 1.2, 0, R, sag, 0.7, rx))
        )
          lay(K.limb, wx, wz, 3, yaw + 1, 0, R, sag, 0.7, rx);
      }
    }
    //
    const step = 1.1 * grow,
      farK = ss(40, 90, D);
    //
    let drift = 0,
      ax = 1,
      az = 0;
    if (farK > 0) {
      const mx = x0 + MC / 2,
        mz = z0 + MC / 2,
        r6 = 7,
        hc = H(mx, mz);
      const hx0 = H(mx - r6, mz),
        hx1 = H(mx + r6, mz),
        hz0 = H(mx, mz - r6),
        hz1 = H(mx, mz + r6);
      const cave = ((hx0 + hx1 + hz0 + hz1) / 4 - hc) / r6,
        ux = hx1 - hx0,
        uz = hz1 - hz0,
        ul = Math.hypot(ux, uz) || 1;
      const band = 1 - Math.abs(vn(mx / 22 + (ux / ul) * 0.1, mz / 22, 614) + 0.5 * vn(mx / 8, mz / 8, 615)) * 2.4;
      const e0 = A.turf ? at(mx, mz) : null,
        sw0 = e0 ? e0.sw : 0.5;
      drift = ss(
        0.25,
        0.6,
        band + 0.5 * (sw0 - 0.5) + clamp(cave * 5, -0.5, 0.6) + (A.gully ? 0.5 * sat(A.gully(mx, mz)) : 0),
      );
      //
      const down = cave > 0.03 ? 1 : 0;
      ax = down ? ux / ul : -uz / ul;
      az = down ? uz / ul : ux / ul;
    }
    const cnt = (MC / step) ** 2 * scale,
      n = Math.floor(cnt + R());
    for (let i = 0; i < n; i++) {
      const x = x0 + R() * MC,
        z = z0 + R() * MC,
        q = R(),
        q2 = R(),
        q3 = R(),
        yaw = R() * 6.283;
      const e = okGround(x, z, R);
      if (!e) continue;
      const sl = Math.hypot(e.gx, e.gz),
        y = e.y,
        d = off(y);
      if (sl > 1.6 || d < toe + 0.5) continue;
      if (e.rock > 0.5 + 0.3 * q2 && !(D < 60 && vn(x / 3, z / 3, 612) > (A.turf ? 0.1 : 0.35) && sl < 1)) continue;
      const slip = slipW(tr.s) * ss(5, 3.5, d);
      if (q3 < (e.can - 0.4) * 1.5 || q2 < slip * 0.7) continue;
      //
      if (D > 50 && (sl > 1.0 || vn(x / 12, z / 12, 613) < -0.6 + 1.6 * ss(0.45, 0.8, sl))) continue;
      const p = patchAt(x, z, e.gx, e.gz, e.moist, e.sw),
        s = Math.min(grow * (0.75 + 0.5 * q3), 0.25 + (d - toe) * 0.7);
      const lim = limit(x, y, z);
      const matP = mix(ss(0.2, 0.8, p.mat), drift * (0.8 + 0.3 * ss(-0.3, 0.3, vn(x / 3, z / 3, 616))), farK);
      if (q < matP && d > toe + 0.8) {
        const h = Math.min(
          Math.min(s, 1.1 * grow) * (0.9 + 0.5 * q2),
          lim / 0.3,
          mix(1.2, 2.0, ss(20, 120, D)) * mix(1, 0.6, ss(0.7, 1.3, sl)),
        );
        if (h < 0.3) continue;
        const along = Math.atan2(-az, ax) + (q3 - 0.5) * 0.8,
          tint = sat(0.4 + 0.8 * vn(x / 8, z / 8, 611) + (q3 - 0.5) * 0.4);
        if (farK > 0.5)
          for (let j = -1; j <= (q2 < 0.4 ? 0 : 1); j++) {
            const rr = s * 1.15,
              px = x + ax * j * rr * 1.3 + (R() - 0.5) * rr,
              pz = z + az * j * rr * 1.3 + (R() - 0.5) * rr,
              e2 = okGround(px, pz, R);
            if (!e2 || off(e2.y) < toe + 1.5 || Math.abs(e2.y - y) > rr * 2) continue;
            const sc = rr * (j ? 0.7 + 0.4 * R() : 1.1);
            seat(px, e2.y, pz, sc);
            emit(K.heath, px, e2.y + 0.05, pz, sc, Math.min(h, lim / 0.3) / sc, along + (R() - 0.5) * 0.6, R, tint);
            out.n++;
          }
        else {
          emit(K.heath, x, y - 0.05 * s, z, s * 1.05, h / (s * 1.05), yaw, R, tint);
          out.n++;
        }
      } else if (
        q2 < (farK > 0.5 ? p.tuft : (A.turf ? 0.1 + 0.3 * ss(0.2, 0.45, e.rock) : 0.2) + 0.85 * p.tuft) * 0.95 &&
        sl < 1.4
      ) {
        const h = Math.min(
          s * (0.85 + 0.5 * q) * (0.55 + 0.55 * p.tuft) * (1 - 0.6 * slip),
          lim / 0.65,
          mix(1.25, 2.0, ss(25, 120, D)) * mix(1, 0.6, ss(0.7, 1.3, sl)),
        );
        if (h < 0.22) continue;
        if (s > 1.3) seat(x, y, z, s);
        emit(
          K.hummock,
          x,
          y - 0.03 * s,
          z,
          s * mix(1.1, 1, farK),
          h / (s * mix(1.1, 1, farK)),
          yaw,
          R,
          ss(0.2, 0.8, 0.35 + 0.9 * vn(x / 7, z / 7, 106) + (q3 - 0.5) * 0.5 + (e.moist - 0.45) + 0.8 * (e.sw - 0.5)),
        );
        out.n++;
      }
    }
  }
  //
  const R = rng(8181);
  for (const o of F.ledges || []) {
    if (Math.abs(o.x - X0 - (M * MC) / 2) > (M * MC) / 2 - 8 || Math.abs(o.z - Z0 - (M * MC) / 2) > (M * MC) / 2 - 8)
      continue;
    const D = A.imp[(((o.z - Z0) / MC) | 0) * M + (((o.x - X0) / MC) | 0)];
    if (D > 260) continue;
    const g = clamp(D / 60, 0.8, 2.4);
    for (let i = 0; i < 16; i++) {
      const al = gauss(R) * 6,
        up = 0.8 + Math.abs(gauss(R)) * 1.6,
        x = o.x - o.uz * al + o.ux * up,
        z = o.z + o.ux * al + o.uz * up,
        q = R(),
        s = g * (0.7 + 0.6 * R());
      const e = okGround(x, z, R);
      if (!e || Math.abs(e.y - o.y) > 5 || Math.hypot(e.gx, e.gz) > 1.3) continue;
      if (s > 1.3) seat(x, e.y, z, s);
      emit(
        q < 0.6 ? K.heath : K.hummock,
        x,
        e.y - 0.04 * s,
        z,
        s,
        clamp(limit(x, e.y, z) / (0.6 * s), 0.4, q < 0.6 ? 0.7 : 0.55),
        Math.atan2(-o.ux, -o.uz) + (q - 0.5),
        R,
        R(),
      );
    }
  }
  return out.n;
}
