import { Geo, ringAt, TAU, clamp, mix, sstep, noise } from './geo.js';
import { growPlate } from './table.js';
import { Rng } from '../../corals/util.js';
import { plateHabit } from '../../monument/cover-plates.js';

function survey(stock, col, plates) {
  const F = new Float32Array(stock.mesh.v),
    S = new Int8Array(stock.mesh.v),
    W = new Uint32Array(stock.mesh.v),
    N = 24;
  const out = plates.map(() => ({ r: new Float32Array(N), n: 0 }));
  for (let i = 0; i < F.length; i += 8) {
    const k = (W[i + 7] & 0xffff) - col;
    if (k < 0 || k >= plates.length || S[i * 4 + 15] > 0) continue;
    const p = plates[k],
      o = out[k],
      x = F[i] - p.x,
      z = F[i + 2] - p.z,
      r = Math.hypot(x, z);
    if (r > p.R * 1.4) continue;
    const a = Math.floor(((Math.atan2(z, x) / TAU + 1) % 1) * N) % N;
    if (r > o.r[a]) o.r[a] = r;
    o.n++;
  }
  for (const o of out) {
    const t = o.r.slice();
    for (let i = 0; i < N; i++) o.r[i] = 0.5 * t[i] + 0.25 * (t[(i + N - 1) % N] + t[(i + 1) % N]);
    const u = o.r.slice();
    for (let i = 0; i < N; i++) o.r[i] = 0.5 * (u[i] + u[(i + N - 1) % N]);
  }
  return out;
}

const TINTS = [
  [1.0, 0.08, -0.08],
  [0.92, -0.1, -0.1],
  [1.04, 0.16, -0.12],
  [0.9, 0.04, -0.04],
  [0.97, -0.04, -0.14],
];

function shadeUnder(P, p) {
  const up = P.filter((q) => q.y > p.y + 0.15),
    n = up.length * 4,
    T = new Float64Array(n);
  up.forEach((q, i) => {
    const R = q.R * q.size;
    T[i * 4] = q.x;
    T[i * 4 + 1] = q.z;
    T[i * 4 + 2] = R;
    T[i * 4 + 3] = (R * 1.2 * 1.000001) ** 2;
  });
  return (x, z) => {
    let s = 1;
    for (let i = 0; i < n; i += 4) {
      const dx = x - T[i],
        dz = z - T[i + 1];
      if (dx * dx + dz * dz > T[i + 3]) continue;
      s = Math.min(s, mix(0.65, 1, sstep(0.75, 1.2, Math.hypot(dx, dz) / T[i + 2])));
    }
    return s;
  };
}

export function giantTables(M, S, rng, res, stock) {
  const T = stock.tools,
    plates = stock.plates;
  if (!plates || !plates.length) return false;
  const L1 = plates[0],
    wild = S.o.wild || 0,
    SV = survey(stock, S.col, plates),
    k0 = S.o.habit ?? (S.seed >>> 3) % 4;
  const P = plates.map((p, k) => {
    const r = new Rng(S.seed + 131 * k + 7);
    const q = { ...p, r, sv: SV[k] };
    q.away = k ? Math.atan2(p.z - L1.z, p.x - L1.x) : p.face;
    q.hb = plateHabit(r, p.R, q.away, k ? 1 : 0.8, (k0 + k) % 4);
    q.size = k ? [1, 0.86, 0.72, 0.95, 0.78][k % 5] * r.range(0.94, 1.06) : 0.97;
    q.lean = p.lean * [1.1, 0.7, 1.4, 0.85][(k0 + k) % 4];
    q.spread = p.spread + (k & 1 ? 1 : -1) * r.range(0.03, 0.09);
    if (k) {
      const side = (k & 1 ? 1 : -1) * r.range(0.08, 0.2) * p.R,
        out = r.range(0, 0.1) * p.R;
      const ca = Math.cos(q.away),
        sa = Math.sin(q.away);
      q.x += -sa * side + ca * out;
      q.z += ca * side + sa * out;
      q.y += r.range(-0.08, 0.04);
      q.floor = [
        mix(p.floor[0], p.floor[0] + q.x - p.x, 0.5),
        p.floor[1],
        mix(p.floor[2], p.floor[2] + q.z - p.z, 0.5),
      ];
    }
    return q;
  });
  P.forEach((p, k) => {
    const r = p.r,
      part = T.rec(res, [mix(p.x, L1.x, 0.5), mix(p.y, L1.y, 0.5), mix(p.z, L1.z, 0.5)], p.R + S.R * 0.5, [0, 1, 0]);
    M.col = S.col + part;
    const [gain, warm, cool] = TINTS[(k0 + k) % TINTS.length];
    res.look(part, { gain, warm, cool, tip: 0.9, relief: 1.25, extra: [7.25, 0, 0, 0] });
    const fx = Math.cos(p.face),
      fz = Math.sin(p.face),
      R = p.R * p.size,
      ph = r.range(0, 90);
    const sv = p.sv,
      fit = sv.n > 50,
      hb = p.hb;
    const g = new Geo(M, null);
    const mid = (x, z, f) =>
      -(x * fx + z * fz) * p.lean +
      (x * fz - z * fx) * p.spread +
      clamp(hb.lift(x, z, f), -0.14 * R, 0.2 * R) +
      0.03 * R * noise(x * 0.9 + ph, z * 0.9, 1) * (0.4 + f);
    growPlate(g, r, {
      x: p.x,
      y: p.y,
      z: p.z,
      R,
      dist: S.d,
      root: p.floor,
      foot: clamp(R * (wild ? 0.27 : 0.22), 0.14, 0.48),
      deep: (S.o.deep || 0.25) * R,
      texK: 1.4,
      budget: Math.min(
        5400,
        3 * 1.35 * ((Math.PI * R * R) / Math.max(0.04 + S.d * 0.003, Math.sqrt((Math.PI * R * R) / 1400)) ** 2),
      ),
      tall: hb.tall,
      tipK: 0.55,
      aoTop: 0.8,
      aoUnder: 0.5,
      lim: (a, m) => {
        const ca = Math.cos(a),
          sa = Math.sin(a);
        let rad = (fit ? ringAt(sv.r, a) * p.size * (0.96 + 0.6 * (m - 0.9)) + 0.03 : R * m) * hb.shape(a);
        rad = Math.min(rad, (fit ? ringAt(sv.r, a) : p.R) * 1.15 + 0.05);
        const lim = rad;
        for (let f = 0.3; f <= 1.001; f += 0.1) {
          const s = lim * f,
            px = p.x + ca * s,
            pz = p.z + sa * s;
          if (S.gy(px, pz) > p.y - (ca * fx + sa * fz) * s * p.lean + 0.12 || S.free(px, pz) < -0.2) {
            rad = Math.max(0.35 * R, s);
            break;
          }
        }
        return rad;
      },
      mid,
      shade: shadeUnder(P, p),
    });
  });
  M.canopy = 0;
  M.fade = 0;
  M.soft = 0;
  M.extra = 0;
  if (wild && S.o.bed) {
    const r2 = { recs: stock.recs, mixed: stock.mesh.mixed || [] },
      nP = plates.length,
      bed = S.o.bed;
    for (let k = nP; k < r2.recs.length / 12; k++) {
      const sp = r2.mixed[k];
      if (!sp) continue;
      const o = k * 12,
        A = [r2.recs[o + 4], r2.recs[o + 5], r2.recs[o + 6]],
        rad = r2.recs[o + 3];
      const dw = r2.recs[o + 11];
      let rr = rad / 1.45,
        hh = 0.3;
      for (let it = 0; it < 12; it++) {
        hh = Math.max(0.02, (dw - 0.7 * rr) / 0.35);
        rr = Math.sqrt(Math.max(1e-4, (rad * rad - hh * hh * 0.25) / 2));
      }
      const c = [r2.recs[o] - A[0] * hh * 0.5, r2.recs[o + 1] - A[1] * hh * 0.5, r2.recs[o + 2] - A[2] * hh * 0.5];
      const b = k - nP < bed.length ? bed[k - nP] : null;
      const part = res.recs.length / 12;
      let ok;
      if (b) ok = T.companion(M, S, res, sp, c, A, b[3], b[4], S.seed + 977 + (k - nP) * 13, () => -0.05, null);
      else {
        let q = L1,
          bd = 1e9;
        for (const pl of plates) {
          const d = Math.hypot(pl.x - c[0], pl.z - c[2]) / pl.R;
          if (d < bd) {
            bd = d;
            q = pl;
          }
        }
        ok = T.companion(M, S, res, sp, c, A, rr, hh * 1.1, S.seed + 31 * k + 7, (u, v, w) => (S.gy(u, w) - v) * A[1], [
          q.x,
          q.y + 0.2,
          q.z,
          q.R * 0.5,
          0.4,
        ]);
      }
      if (ok) res.look(part, { gain: 1.0, extra: [7.25, 0, 0, 0] });
    }
  }
  if (!(wild && S.o.bed)) {
    const r = new Rng(S.seed + 4242),
      placed = [],
      c0 = r.int(0, 5);
    for (let q = 0; q < 120 && placed.length < 9; q++) {
      const p = P[q % P.length],
        [sp, r0, h0] = T.COMPANIONS[(c0 + placed.length) % T.COMPANIONS.length],
        rr = r0 * r.range(0.7, 1.1);
      const a = r.range(0, TAU),
        d = p.R * p.size * r.range(0.4, 1.15),
        x = p.x + Math.cos(a) * d,
        z = p.z + Math.sin(a) * d,
        g = S.gy(x, z);
      let h = Math.min(h0 * 1.3, S.ceil(x, z) - g);
      for (const o of P) {
        const dd = Math.hypot(o.x - x, o.z - z),
          orr = o.R * o.size;
        if (dd < orr + rr * 0.5) h = Math.min(h, o.y - g - 0.15 - 0.3 * orr * (1 - Math.min(1, dd / orr)));
      }
      if (h < 0.16 || S.free(x, z) < 0.1 || placed.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[2] + rr) * 0.8))
        continue;
      const gx = (S.gy(x + 0.3, z) - S.gy(x - 0.3, z)) / 0.6,
        gz = (S.gy(x, z + 0.3) - S.gy(x, z - 0.3)) / 0.6;
      if (Math.hypot(gx, gz) > 1.8) continue;
      const A = T.norm([-gx * 0.4, 1, -gz * 0.4]),
        part = res.recs.length / 12;
      if (
        T.companion(
          M,
          S,
          res,
          sp,
          [x, g - 0.04, z],
          A,
          rr,
          h,
          S.seed + 31 * q + 7,
          (u, v, w) => (S.gy(u, w) - v) * A[1],
          [p.x, p.y + 0.2, p.z, p.R * 0.5, 0.4],
          11,
        )
      ) {
        placed.push([x, z, rr]);
        res.look(part, { gain: 1.0, extra: [7.25, 0, 0, 0] });
      }
    }
  }
  res.H = stock.H;
  for (const d of stock.discs) res.discs.push(d);
  return true;
}
