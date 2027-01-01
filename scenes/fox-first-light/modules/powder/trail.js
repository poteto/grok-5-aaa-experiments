import { rng, clamp, ss, vn, fbm, gauss } from './noise.js';

export const TRAIL = {
  depth: 0.95,
  maxDepth: 0.11,
  half: 0.024,
  len: 0.012,
  wall: 0.05,
  funnel: 0.01,
  funnelR: 0.06,
  hug: 0.12,
  groove: 0.018,
  grooveW: 0.018,
  heap: 0.018,
  heapR: 0.07,
  ragged: 0.4,
  vary: 1,
  collar: 0.012,
  collarR: 0.07,
  bend: 0.12,
  lead: 3.0,
  keepR: 0.75,
};

const H16 = (w) => ((w << 16) >> 16) / 20000;
const pack = (h, c, l) =>
  ((Math.round(clamp(h, -1.5, 1.5) * 20000) & 0xffff) |
    (Math.round(clamp(c, 0, 1) * 255) << 16) |
    (Math.round(clamp(l, 0, 1) * 255) << 24)) >>>
  0;

export function stances(feet, height, t0, t1, hz = 30) {
  const n = Math.ceil((t1 - t0) * hz),
    tr = [[], [], [], []],
    out = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + i / hz,
      F = feet(t);
    for (let j = 0; j < 4; j++) {
      const s = F[j].sole;
      tr[j].push({ t, x: s[0], z: s[2], d: height(s[0], s[2]) - s[1], leg: F[j].leg });
    }
  }
  for (const T of tr) {
    const slow = (i) => {
      const a = T[Math.max(0, i - 1)],
        b = T[Math.min(n, i + 1)];
      return T[i].d > 0.02 && Math.hypot(a.x - b.x, a.z - b.z) / Math.max(1e-6, b.t - a.t) < 0.45;
    };
    let last = null;
    for (let i = 0; i <= n; i++) {
      if (!slow(i)) continue;
      let j = i;
      while (j < n && slow(j + 1) && Math.hypot(T[j + 1].x - T[i].x, T[j + 1].z - T[i].z) < 0.08) j++;
      if (j - i >= 2 || j === n || i === 0) {
        let x = 0,
          z = 0,
          d = 0;
        for (let k = i; k <= j; k++) {
          x += T[k].x;
          z += T[k].z;
          d = Math.max(d, T[k].d);
        }
        const m = { leg: T[i].leg, t0: T[i].t, t1: T[j].t, x: x / (j - i + 1), z: z / (j - i + 1), d, end: j === n };
        if (last) {
          let low = true;
          for (let k = last.j; k <= i; k++) if (T[k].d < -0.15) low = false;
          if (low) {
            last.next = m;
            m.prev = last;
          }
        }
        m.j = j;
        last = m;
        out.push(m);
      }
      i = j;
    }
  }
  return out.sort((a, b) => a.t0 - b.t0);
}

export function layTrail(A, { feet, height, t0, t1, seed = 1, impact, route, fwdAt, makeCache, params = {} }) {
  const K = { ...TRAIL, ...params },
    R = rng(seed * 4241 + 9),
    T0 = Date.now();
  if (!A?.data || !A.tileOff || !feet) return A;
  const all = stances(feet, height, t0, t1);
  if (!all.length) return A;
  for (const p of all) {
    const f = fwdAt ? fwdAt(clamp(p.t0, 0, t1)) : [1, 0, 0];
    let dx = f[0],
      dz = f[2];
    const q = p.next && Math.hypot(p.next.x - p.x, p.next.z - p.z) > 0.1 ? p.next : null;
    if (q) {
      dx = q.x - p.x;
      dz = q.z - p.z;
    }
    const l = Math.hypot(dx, dz) || 1;
    p.dir = [dx / l, dz / l];
  }
  const lead = [],
    first = all.slice(0, 8);
  if (K.lead > 0 && first.length >= 6) {
    let cx = 0,
      cz = 0;
    for (const p of first.slice(0, 6)) {
      cx += p.x / 6;
      cz += p.z / 6;
    }
    const [dx, dz] = first[2].dir,
      along = (p) => (p.x - cx) * dx + (p.z - cz) * dz,
      s0 = Math.min(...first.map(along));
    let px = cx + dx * s0,
      pz = cz + dz * s0,
      h = Math.atan2(-dz, -dx),
      prev = null;
    const aim = route && route.length > 1 ? route[0] : null;
    for (let s = 0, k = 0; s < K.lead; k++) {
      const step = 0.17 + 0.12 * R();
      s += step;
      if (aim && !K.bend) {
        const want = Math.atan2(aim[1] - pz, aim[0] - px);
        if (Math.hypot(aim[0] - px, aim[1] - pz) > 0.5) h += Math.atan2(Math.sin(want - h), Math.cos(want - h)) * 0.15;
      }
      h += gauss(R) * 0.03 + K.bend * step;
      px += Math.cos(h) * step;
      pz += Math.sin(h) * step;
      const off = (k & 1 ? 1 : -1) * (0.005 + 0.06 * R()),
        m = {
          x: px - Math.sin(h) * off,
          z: pz + Math.cos(h) * off,
          d: first[k % 6].d,
          dir: [-Math.cos(h), -Math.sin(h)],
          t0: t0 - 3,
          t1: t0 - 3,
          pre: true,
        };
      if (prev) {
        m.next = prev;
        prev.prev = m;
      }
      prev = m;
      lead.push(m);
    }
  }
  const imp = impact?.position,
    zone = (x, z) => (imp ? 1 - ss(K.keepR * 0.7, K.keepR, Math.hypot(x - imp[0], z - imp[2])) : 0);
  const list = [...lead, ...all].filter(
    (p) =>
      p.pre ||
      !(
        imp &&
        Math.hypot(p.x - imp[0], p.z - imp[2]) < K.keepR * 0.8 &&
        p.t0 > impact.t - 0.2 &&
        (p.d > 0.16 || p.t1 < impact.t + 4.5)
      ),
  );
  const cs = A.cell,
    TS = cs * 32;
  let xa = A.x0,
    xb = A.x0 + A.tnx * TS,
    za = A.z0,
    zb = A.z0 + A.tnz * TS;
  for (const p of lead) {
    xa = Math.min(xa, p.x - 0.4);
    xb = Math.max(xb, p.x + 0.4);
    za = Math.min(za, p.z - 0.4);
    zb = Math.max(zb, p.z + 0.4);
  }
  const ox = Math.ceil((A.x0 - xa) / TS),
    oz = Math.ceil((A.z0 - za) / TS);
  xa = A.x0 - ox * TS;
  za = A.z0 - oz * TS;
  const tnx = Math.max(A.tnx + ox, Math.ceil((xb - xa) / TS)),
    tnz = Math.max(A.tnz + oz, Math.ceil((zb - za) / TS)),
    nx = tnx * 32,
    nz = tnz * 32,
    NT = tnx * tnz;
  const D = new Float32Array(nx * nz),
    U = new Float32Array(nx * nz),
    S = new Float32Array(nx * nz);
  const ops = [],
    dirty = new Uint8Array(NT);
  const op = (t, dur, run) => ops.push({ t, dur, run });
  const mark = (k) => {
    dirty[(((k / nx) | 0) >> 5) * tnx + ((k % nx) >> 5)] = 1;
  };
  const each = (x0, z0, x1, z1, f) => {
    const i0 = Math.max(0, Math.floor((x0 - xa) / cs)),
      i1 = Math.min(nx - 1, Math.floor((x1 - xa) / cs)),
      j0 = Math.max(0, Math.floor((z0 - za) / cs)),
      j1 = Math.min(nz - 1, Math.floor((z1 - za) / cs));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = xa + (i + 0.5) * cs,
          z = za + (j + 0.5) * cs;
        f(j * nx + i, x, z);
      }
  };
  function hollow(ax, az, bx, bz, dA, dB, wA, wB, wall, fun, bend = 0) {
    const len = Math.hypot(bx - ax, bz - az) || 1e-4,
      ux = (bx - ax) / len,
      uz = (bz - az) / len,
      sd = (R() * 500) | 0;
    const ext = (Math.max(wA, wB) + wall * 1.6 + (fun ? K.funnelR : 0)) * (1 + K.ragged) + Math.abs(bend) + 0.01,
      ks = [],
      ds = [];
    each(Math.min(ax, bx) - ext, Math.min(az, bz) - ext, Math.max(ax, bx) + ext, Math.max(az, bz) + ext, (k, x, z) => {
      const s = (x - ax) * ux + (z - az) * uz,
        uc = clamp(s / len, 0, 1),
        b = bend * Math.sin(uc * Math.PI);
      const w = wA + (wB - wA) * uc,
        d = dA + (dB - dA) * uc;
      if (d <= 0) return;
      const r =
        Math.hypot(s - len * uc, -(x - ax) * uz + (z - az) * ux - b) *
        (1 + K.ragged * (fbm(x * 9 + sd, z * 9, 3) - 0.5) * 2);
      const e = r - w,
        wl = wall * (0.5 + 6 * d + 0.2) * (s < 0 ? 1.3 : 1);
      if (e > wl + K.funnelR) return;
      const core = d * (1 - ss(-w * 0.6, wl, e));
      const f = fun ? fun * (1 - ss(0, wl + K.funnelR, e)) : 0;
      const v = Math.max(core, f);
      if (v > 0.0004) {
        ks.push(k);
        ds.push(v);
      }
    });
    return { ks, ds };
  }
  const dig = (t, dur, o, a = 0, b = 1, T = D) =>
    op(t, dur, (f) => {
      const g = a + (b - a) * f * f * (3 - 2 * f);
      for (let q = 0; q < o.ks.length; q++) {
        const k = o.ks[q],
          v = o.ds[q] * g;
        if (v > T[k] + 1e-5) {
          T[k] = v;
          mark(k);
        }
      }
    });
  function heap(t, dur, x, z, r, h, ang, el) {
    const c = Math.cos(ang),
      s = Math.sin(ang),
      ks = [],
      hs = [],
      R2 = r * el;
    each(x - R2, z - R2, x + R2, z + R2, (k, px, pz) => {
      const a = ((px - x) * c + (pz - z) * s) / el,
        b = -(px - x) * s + (pz - z) * c,
        e = 1 - (a * a + b * b) / (r * r);
      if (e > 0) {
        ks.push(k);
        hs.push(h * e * e * (0.6 + 0.8 * vn(px * 16, pz * 16, 8)));
      }
    });
    dig(t, dur, { ks, ds: hs }, 0, 1, U);
  }
  const cover = (x, z, r) =>
    each(x - r, z - r, x + r, z + r, (k, px, pz) => {
      const v = 1 - ss(r * 0.6, r, Math.hypot(px - x, pz - z));
      if (v > S[k]) S[k] = v;
    });
  const placed = [];
  for (const p of list) {
    const v = K.vary,
      sc = 1 + v * (0.35 * R() - 0.17),
      d = Math.min(K.maxDepth, p.d) * K.depth * (1 + v * (0.3 * R() - 0.15));
    const dup = placed.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.05 && p.pre === o.pre);
    let a = Math.atan2(p.dir[1], p.dir[0]) + gauss(R) * 0.2 * v;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    cover(p.x, p.z, 0.26);
    const tOn = p.pre ? t0 - 3 : p.t0 - 0.08,
      tOff = p.pre ? t0 - 3 : p.t1 + 0.02;
    if (!dup) {
      placed.push(p);
      const w = K.half * sc,
        l = K.len * (0.3 + 1.4 * R());
      const o = hollow(
        p.x - dx * l,
        p.z - dz * l,
        p.x + dx * l,
        p.z + dz * l,
        d * (0.7 + 0.3 * R()),
        d,
        w * (0.75 + 0.3 * R()),
        w,
        K.wall * (0.75 + 0.6 * R()),
        K.funnel * (0.5 + R()),
      );
      if (!p.pre && !p.end) {
        dig(tOn, 0.12, o, 0, K.hug);
        dig(tOff, 0.16, o, K.hug, 1);
      } else if (!p.pre) dig(tOn, 0.12, o, 0, K.hug);
      else dig(tOn, 0.1, o);
      if (R() < 0.5 && !p.end) {
        const b = a + gauss(R) * 1.8,
          q = w * 1.1;
        dig(
          tOff + 0.04,
          0.2,
          hollow(
            p.x + Math.cos(b) * q * 0.5,
            p.z + Math.sin(b) * q * 0.5,
            p.x + Math.cos(b) * q * 1.3,
            p.z + Math.sin(b) * q * 1.3,
            d * 0.5,
            d * 0.3,
            w * 0.6,
            w * 0.5,
            K.wall,
            0,
          ),
        );
      }
    }
    if (!dup && K.collar > 0)
      for (let i = 0; i < 2; i++) {
        const b = a + [1.57, -1.57][i] + gauss(R) * 0.5,
          o = K.collarR * (0.3 + 0.3 * R());
        heap(
          tOn,
          0.15,
          p.x + Math.cos(b) * o,
          p.z + Math.sin(b) * o,
          K.collarR,
          K.collar * (0.6 + 0.8 * R()),
          b + 1.57,
          1.3,
        );
      }
    if (p.end) continue;
    const n = p.next;
    if (n && K.groove > 0) {
      const L = Math.hypot(n.x - p.x, n.z - p.z);
      if (L > 0.06 && L < 0.9) {
        const g = Math.min(d * 0.5, K.groove * (0.4 + 1.1 * R())),
          gw = K.grooveW * (0.8 + 0.5 * R()),
          dur = p.pre ? 0.1 : clamp(n.t0 - p.t1, 0.08, 0.4);
        const mx = (p.x + n.x) / 2 + gauss(R) * 0.008,
          mz = (p.z + n.z) / 2 + gauss(R) * 0.008;
        dig(tOff, dur * 0.6, hollow(p.x, p.z, mx, mz, g * 1.5, g * 0.3, gw * 1.2, gw * 0.7, K.wall * 0.8, 0));
        dig(
          tOff + dur * 0.4,
          dur * 0.6,
          hollow(mx, mz, n.x, n.z, g * 0.3, g * 1.1, gw * 0.7, gw * 1.1, K.wall * 0.8, 0),
        );
        cover(mx, mz, 0.22);
      }
    }
    if (!dup && K.heap > 0) {
      const m = R() < 0.5 ? 2 : 1;
      for (let i = 0; i < m; i++) {
        const b = a + (R() < 0.5 ? 1 : -1) * (0.3 + 1.5 * R()),
          o = K.half + K.wall + 0.04 * R();
        heap(
          tOff + 0.05,
          0.15,
          p.x + Math.cos(b) * o,
          p.z + Math.sin(b) * o,
          K.heapR * (0.7 + 0.6 * R()),
          K.heap * (0.5 + 1.0 * R()),
          b + 1.57,
          1.3 + 0.8 * R(),
        );
      }
    }
  }
  ops.sort((a, b) => a.t - b.t);
  const hostAt = (ti) => {
    const i = (ti % tnx) - ox,
      j = ((ti / tnx) | 0) - oz;
    return i >= 0 && j >= 0 && i < A.tnx && j < A.tnz ? j * A.tnx + i : -1;
  };
  const M = new Float32Array(nx * nz);
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, k++) if (S[k] > 0) M[k] = S[k] * (1 - zone(xa + (i + 0.5) * cs, za + (j + 0.5) * cs));
  const mine = new Array(NT).fill(null);
  const snap = (ti, t) => {
    const i0 = (ti % tnx) * 32,
      j0 = ((ti / tnx) | 0) * 32,
      s = new Float32Array(1024);
    for (let o = 0; o < 1024; o++) {
      const k = (j0 + (o >> 5)) * nx + i0 + (o & 31);
      s[o] = U[k] - D[k];
    }
    (mine[ti] ||= []).push([t, s]);
  };
  const flush = (t) => {
    for (let i = 0; i < NT; i++)
      if (dirty[i]) {
        dirty[i] = 0;
        snap(i, t);
      }
  };
  const HZ = 12;
  let oi = 0,
    act = [];
  while (oi < ops.length && ops[oi].t < t0) ops[oi++].run(1);
  flush(t0 - 1);
  for (let t = t0; t < t1 + 0.3; t += 1 / HZ) {
    while (oi < ops.length && ops[oi].t <= t) act.push(ops[oi++]);
    if (!act.length) {
      if (oi >= ops.length) break;
      continue;
    }
    for (const o of act) o.run(clamp((t - o.t) / o.dur, 0, 1));
    act = act.filter((o) => t < o.t + o.dur);
    flush(t);
  }
  const out = [new Uint32Array(1024)],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [],
    final = new Float32Array(nx * nz),
    zero = new Float32Array(1024);
  const remap = new Map([[0, 0]]);
  const copyA = (i) => {
    let r = remap.get(i);
    if (r === undefined) {
      r = out.length;
      out.push(A.data.subarray(i * 1024, i * 1024 + 1024));
      remap.set(i, r);
    }
    return r;
  };
  for (let ti = 0; ti < NT; ti++) {
    tileOff[ti] = KT.length;
    const ha = hostAt(ti),
      B = mine[ti],
      i0 = (ti % tnx) * 32,
      j0 = ((ti / tnx) | 0) * 32;
    let any = false;
    for (let o = 0; o < 1024 && !any; o++) any = M[(j0 + (o >> 5)) * nx + i0 + (o & 31)] > 0;
    const a0 = ha >= 0 ? A.tileOff[ha] : 0,
      a1 = ha >= 0 ? A.tileOff[ha + 1] : 0;
    if (!any || (!B && a0 === a1)) {
      for (let q = a0; q < a1; q++) {
        KT.push(A.keyT[q]);
        KI.push(copyA(A.keyI[q]));
        const s = out[KI[KI.length - 1]];
        if (q === a1 - 1) for (let o = 0; o < 1024; o++) final[(j0 + (o >> 5)) * nx + i0 + (o & 31)] = H16(s[o]);
      }
      continue;
    }
    let partial = false;
    for (let o = 0; o < 1024; o++)
      if (M[(j0 + (o >> 5)) * nx + i0 + (o & 31)] < 1) {
        partial = true;
        break;
      }
    const T = [];
    if (B)
      for (let q = 0; q < B.length; q++) {
        if (q === 0 ? B[q][0] > t0 : B[q][0] - B[q - 1][0] > 1.5 / HZ) T.push([B[q][0] - 0.5 / HZ, 1]);
        T.push([B[q][0], 1]);
      }
    if (partial) for (let q = a0; q < a1; q++) T.push([A.keyT[q], 2]);
    T.sort((x, y) => x[0] - y[0]);
    let bi = -1,
      lastT = -1e9,
      prevS = null;
    const emit = (t) => {
      while (B && bi + 1 < B.length && B[bi + 1][0] <= t + 1e-6) bi++;
      const b = bi >= 0 ? B[bi][1] : zero,
        s = new Uint32Array(1024),
        sk = a1 > a0 ? A.seek(ha, t) : null;
      for (let o = 0; o < 1024; o++) {
        const k = (j0 + (o >> 5)) * nx + i0 + (o & 31),
          m = M[k];
        let h = 0,
          c = 0,
          l = 0;
        if (sk && m < 1) {
          const u = A.data[sk[0] * 1024 + o],
            w = A.data[sk[1] * 1024 + o],
            f = sk[2];
          h = H16(u) + (H16(w) - H16(u)) * f;
          c = (((u >>> 16) & 255) * (1 - f) + ((w >>> 16) & 255) * f) / 255;
          l = ((u >>> 24) * (1 - f) + (w >>> 24) * f) / 255;
        }
        const hb = b[o],
          g = ss(0.002, 0.03, -hb);
        h += (hb - h) * m;
        c += (g * 0.75 - c) * m;
        l *= 1 - m;
        s[o] = pack(h, c, l);
        final[k] = h;
      }
      let idx = out.length;
      const pv = prevS;
      if (pv) {
        let same = true;
        for (let o = 0; o < 1024; o++)
          if (pv[o] !== s[o]) {
            same = false;
            break;
          }
        if (same) idx = KI[KI.length - 1];
      }
      if (idx === out.length) {
        out.push(s);
        prevS = s;
      }
      KT.push(t);
      KI.push(idx);
      lastT = t;
    };
    for (let q = 0; q < T.length; q++)
      if (T[q][0] - lastT > (T[q][1] === 2 ? 1e-4 : 0.03) || (q === T.length - 1 && T[q][0] > lastT + 1e-3))
        emit(T[q][0]);
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array(out.length * 1024);
  out.forEach((s, i) => data.set(s, i * 1024));
  return makeCache({
    ...A,
    x0: xa,
    z0: za,
    nx,
    nz,
    tnx,
    tnz,
    tileOff,
    keyT: Float32Array.from(KT.length ? KT : [0]),
    keyI: Uint32Array.from(KI.length ? KI : [0]),
    data,
    final,
    trail: { stances: all, zone },
    stats: {
      ...A.stats,
      snaps: out.length,
      keys: KT.length,
      bytes: data.byteLength,
      trailMs: Date.now() - T0,
      prints: list.length,
    },
  });
}
