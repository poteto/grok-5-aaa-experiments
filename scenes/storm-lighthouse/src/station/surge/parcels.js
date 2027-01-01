import { G9, LOOP, DT_D, ND, PROF, PN } from './coast.js';
import { FPS, NF } from './solve.js';
import { makeNoise } from '../../lib/noise.js';
import { makeRng } from '../../lib/rng.js';
import { clamp, smoothstep, mix } from '../../lib/math.js';

export const KEYS = 8;

export const STRIDE = (3 + KEYS) * 4;
export const THROW = 0,
  FALL = 1,
  JET = 2,
  MIST = 3,
  CLIMB = 4;
const WX = 0.94,
  WZ = 0.34,
  WIND = 14;

export const profAt = (s, r) => s.prof[clamp(Math.round(r / PROF) + 16, 0, PN - 1)];

export function faceAt(s, y) {
  let k = s.k0 - 12;
  if (k < 0) k = 0;
  while (k < PN - 1 && s.prof[k] < y) k++;
  return (k - 16) * PROF;
}

export function buildParcels(D, sites, R, spouts, sea, lod = 1, SH = null) {
  const rng = makeRng(4242),
    nz = makeNoise(77),
    jobs = [];
  const coh = (x, z, t, sc = 5, f = 1) => {
    const a = (t / LOOP) * 6.2832,
      r = (LOOP / 6.2832) * f;
    return nz.noise3(x / sc + Math.cos(a) * r, z / sc + Math.sin(a) * r, (x + z) / (sc * 3.1) + f) * 1.8;
  };
  const seaAt = (x, z, t) => sea.at(x, z, t);
  const STEP = 1 / 12;
  let totalW = 0;
  const siteW = [];
  for (const s of sites) {
    if (s.inc < 0.15) continue;
    for (let q = 0; q < ND; q++) {
      const t = q * DT_D,
        qq = (q + 7) % ND;
      const hit = s.hit[qq];
      if (hit < 0.25) continue;
      const rise = s.reach[qq] - s.eta[q];
      if (rise < 1 || s.top < s.eta[q] + 0.5) continue;
      const c = coh(s.x, s.z, t, 6, 0.8);
      const w =
        hit *
        hit *
        s.inc *
        s.inc *
        clamp(0.45 + 1.1 * c + 0.5 * s.vary, 0, 1.8) *
        (s.shelves.length ? smoothstep(0.3, 1.2, s.tongue) : 0) *
        clamp(rise / 4, 0.3, 1.3);
      let g = 1;
      if (SH) {
        g = 0;
        for (const k of SH.strikes) {
          let d = ((t + 0.3 - k.t + 36) % 24) - 12;
          if (Math.abs(d) > 1.2) continue;
          const r = Math.hypot(k.x - s.x, k.z - s.z) / (k.w * 1.1);
          g = Math.max(g, Math.exp(-r * r) * k.rel * (1 - smoothstep(0.4, 1.2, Math.abs(d))));
        }
        g = g < 0.15 ? 0 : g;
      }
      if (w * g > 0.03) {
        siteW.push([s, t, qq, w * g]);
        totalW += w * g;
      }
    }
  }
  const out = [];
  const path = new Float32Array(3 * 200);
  const emit = (kind, t0, x, y, z, vx, vy, vz, o) => {
    const dt = 1 / 30,
      maxN = Math.min(190, Math.round((o.max || 3) * 30));
    let n = 0,
      carry = o.carry || 0,
      ended = 0;
    const cd = o.cdx || 0,
      cz = o.cdz || 0,
      drag = o.drag ?? 0.15;
    path[0] = x;
    path[1] = y;
    path[2] = z;
    for (n = 1; n <= maxN; n++) {
      const t = t0 + n * dt;
      vy -= G9 * (o.g ?? 1) * dt;
      const dr = Math.min(1, drag * dt * (o.dragGrow ? 0.3 + n * dt : 1));
      vx += (WX * WIND * (o.wk ?? 0.6) - vx) * dr;
      vz += (WZ * WIND * (o.wk ?? 0.6) - vz) * dr;
      vy -= vy * dr * (o.vk ?? 0.5);
      let nx_ = x + vx * dt,
        ny = y + vy * dt,
        nz_ = z + vz * dt;
      let g = D.at(nx_, nz_);
      const clr = o.clr ?? 0.25;
      if (carry > 0) {
        const ahead = D.at(nx_ + cd * 0.5, nz_ + cz * 0.5);
        if (ahead < ny - 0.1) {
          vx += cd * carry;
          vz += cz * carry;
          carry = 0;
        } else carry *= 0.995;
        if (vy < -1) carry = 0;
      }
      if (ny < g + clr) {
        if (g - y > 0.6) {
          nx_ = x;
          nz_ = z;
          vx *= 0.3;
          vz *= 0.3;
          g = D.at(nx_, nz_);
        }
        if (ny < g + clr) {
          if (g < ISO_LOW && vy < 0) {
            ended = 1;
          } else if (o.stop && vy < 0 && n > 3) {
            ny = g + clr;
            ended = 2;
          } else {
            ny = g + clr;
            if (vy < 0) vy *= -0.05;
            vx *= o.slide ?? 0.97;
            vz *= o.slide ?? 0.97;
            if (o.push) {
              const e = 0.6;
              const gx = D.lin(nx_ + e, nz_) - D.lin(nx_ - e, nz_),
                gz = D.lin(nx_, nz_ + e) - D.lin(nx_, nz_ - e),
                l = Math.hypot(gx, gz) || 1;
              vx -= (gx / l) * o.push * dt;
              vz -= (gz / l) * o.push * dt;
            }
            if (g - y > 3 && kind !== MIST) {
              ended = 2;
              ny = y;
            }
          }
        }
      }
      if (!ended && vy < 0 && (n & 1) === 0 && ny < 7 && g < 1 && ny < seaAt(nx_, nz_, t)) ended = 1;
      path[n * 3] = nx_;
      path[n * 3 + 1] = ny;
      path[n * 3 + 2] = nz_;
      x = nx_;
      y = ny;
      z = nz_;
      if (ended) break;
    }
    n = Math.min(n, maxN);
    if (n < 5) return null;
    const rec = new Float32Array(STRIDE);
    for (let k = 0; k < KEYS; k++) {
      const f = (k / (KEYS - 1)) * n,
        i = Math.min(n - 1, f | 0),
        w = f - i;
      for (let a = 0; a < 3; a++) rec[12 + k * 4 + a] = path[i * 3 + a] * (1 - w) + path[i * 3 + 3 + a] * w;
    }
    rec.set(
      [
        ((t0 % LOOP) + LOOP) % LOOP,
        n * dt,
        o.size,
        o.mass,
        kind,
        rng.next(),
        o.spread ?? 0.5,
        o.air ?? 0.7,
        o.tx || 0,
        o.tz || 0,
        o.ph || 0,
        ended,
      ],
      0,
    );
    if (!rec.every(Number.isFinite)) return null;
    out.push(rec);
    return { x, y, z, t: t0 + n * dt, ended, vx, vy, vz };
  };
  const ISO_LOW = -1;
  const B1 = (SH ? 1200 : 13000) * lod;
  const count = (w) => {
    const f = Math.floor(w);
    return f + (rng.next() < w - f ? 1 : 0);
  };
  for (const [s, t, qq, w] of siteW) {
    const n = count((w / totalW) * B1);
    for (let i = 0; i < n; i++) {
      const tt = t + rng.next() * DT_D,
        q = Math.floor(t / DT_D) % ND;
      const l = (rng.next() - 0.5) * 1.1,
        tx = -s.dz,
        tz = s.dx;
      const eta = s.eta[q],
        reach = s.reach[qq],
        hit = s.hit[qq];
      const c1 = coh(s.x + tx * l, s.z + tz * l, tt, 3.5, 1.5),
        c2 = coh(s.x + 40, s.z, tt, 7, 1.1);
      const y0 = eta - 0.6 + rng.next() * 0.5;
      const r = faceAt(s, eta + 0.5) - 0.5 - rng.next() * 1.3;
      const tail = rng.next();
      const over =
        (reach - eta) * clamp(0.6 + 0.35 * c1, 0.4, 1.15) +
        0.2 +
        (tail > 0.88 ? (tail - 0.88) * 18 * hit : rng.next() * 0.8);
      const up = Math.sqrt(2 * G9 * clamp(over + 0.4, 0.5, 11)) * 1.04;
      const x = s.ox + s.dx * r + tx * l,
        z = s.oz + s.dz * r + tz * l;
      if (D.at(x, z) > y0 + 0.3) continue;
      const sp = s.speed[qq],
        heavy = 1 - smoothstep(0.5, 1, tail);
      const carry = sp * clamp(0.8 + 0.3 * c2, 0.35, 1.2) * (0.85 + 0.3 * rng.next());
      const dirx = s.dx * 0.8 + WX * 0.2,
        dirz = s.dz * 0.8 + WZ * 0.2;
      const side = c2 * 1.5 + rng.gauss() * 0.4;
      const big = clamp(0.8 + 0.5 * c1, 0.4, 1.4);
      const res = emit(THROW, tt, x, y0, z, dirx * carry * 0.45 + tx * side, up, dirz * carry * 0.45 + tz * side, {
        carry: carry * 0.75,
        cdx: dirx,
        cdz: dirz,
        drag: 0.12 + 0.4 * (1 - heavy),
        dragGrow: 1,
        vk: 0.4,
        size: (0.1 + 0.1 * heavy) * big * (0.8 + 0.4 * rng.next()),
        mass: 0.35,
        spread: 0.5 + 0.5 * (1 - heavy),
        air: 0.45 + 0.5 * (1 - heavy) + 0.2 * c1,
        max: 3.2,
        stop: true,
        clr: 0.3,
        tx,
        tz,
        ph: c1,
      });
      if (rng.next() < 0.06 * (s.shelves.length ? 1 : 1.5))
        emit(MIST, tt + 0.3, x, y0 + over * 0.6, z, dirx * carry * 0.6, up * 0.25, dirz * carry * 0.6, {
          g: 0.08,
          drag: 1.1,
          vk: 1,
          wk: 0.8,
          size: 2.2 + rng.next() * 1.8,
          mass: 0.5,
          max: 3.5 + rng.next() * 1.5,
          clr: 1.5,
          tx,
          tz,
        });
      if (res && res.ended === 2 && heavy > 0.5 && rng.next() < 0.3) {
        const a = Math.atan2(res.vz, res.vx) + rng.gauss() * 0.8,
          hs = Math.hypot(res.vx, res.vz) * 0.6 + 1;
        emit(
          CLIMB,
          res.t % LOOP,
          res.x,
          res.y + 0.1,
          res.z,
          Math.cos(a) * hs,
          1.5 + rng.next() * 2.5,
          Math.sin(a) * hs,
          { size: 0.25 * big, mass: 0.5, spread: 0.6, air: 0.95, stop: true, max: 1.2, clr: 0.2, drag: 0.5, tx, tz },
        );
      }
    }
  }
  if (SH) {
    let tot = 0;
    for (const C of SH.chains)
      for (const c of C.cols) for (const n of c.nodes) if (n.path && n.amt > 0.1) tot += n.amt * (C.kind ? 0.25 : 1.2);
    const rate = (9000 * lod) / Math.max(1, tot);
    for (const C of SH.chains)
      for (const c of C.cols)
        c.nodes.forEach((n, s) => {
          if (!n.path || n.amt < 0.1) return;
          if (C.kind) return;
          const k = count(n.amt * rate * 1.2),
            P = n.path.keys,
            t0 = s / 10,
            tx = -c.dz,
            tz = c.dx;
          for (let i = 0; i < k; i++) {
            const rec = new Float32Array(STRIDE),
              l = rng.next() * 0.8,
              o = (rng.next() - 0.3) * n.path.th,
              sq = 0.92 + rng.next() * 0.16;
            for (let q = 0; q < KEYS; q++) {
              const f = q / (KEYS - 1),
                g = 0.5 + f * 1.5;
              rec.set(
                [P[q * 3] + tx * l + c.dx * o * g, P[q * 3 + 1] + o * 0.6 * g, P[q * 3 + 2] + tz * l + c.dz * o * g, 0],
                12 + q * 4,
              );
            }
            rec.set(
              [
                t0,
                n.path.life * sq,
                0.08 + 0.2 * n.path.th * (0.6 + 0.6 * rng.next()),
                0.35 + 0.4 * n.amt,
                THROW,
                rng.next(),
                0.5,
                0.8,
                tx,
                tz,
                0,
                1,
              ],
              0,
            );
            out.push(rec);
          }
        });
  }
  out.sort((a, b) => a[0] - b[0]);
  const data = new Float32Array(Math.max(1, out.length) * STRIDE);
  out.forEach((r, i) => data.set(r, i * STRIDE));
  const nb = LOOP * 2,
    buckets = Array.from({ length: nb }, () => []);
  out.forEach((r, i) => {
    const a = Math.floor(r[0] * 2),
      b = Math.floor((r[0] + r[1]) * 2);
    for (let k = a; k <= b; k++) buckets[k % nb].push(i);
  });
  return { data, count: out.length, buckets, peak: Math.max(0, ...buckets.map((b) => b.length)) };
}
