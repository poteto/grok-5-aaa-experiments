import { clamp, ss, mix, blur, hash } from './util.js';
import { buildGround } from './ground.js';

export const HYB = {
  keepR: 0.7,
  deep: 1.25,
  rim: 0.045,
  prints: {},
  maxDepth: 0.3,
  heapL: 6,
  pitL: 20,
  clods: 1800,
  gridMax: 110,
  gridCells: 3600,
};
const H16 = (w) => ((w << 16) >> 16) / 20000;
const uc = (w) => ((w >>> 16) & 255) / 255,
  ul = (w) => (w >>> 24) / 255;
const pack = (h, c, l) =>
  ((Math.round(clamp(h, -1.5, 1.5) * 20000) & 0xffff) |
    (Math.round(clamp(c, 0, 1) * 255) << 16) |
    (Math.round(clamp(l, 0, 1) * 255) << 24)) >>>
  0;

function grow(B, pts, m, makeCache, K) {
  const TS = B.cell * 32;
  let l = 0,
    r = 0,
    t = 0,
    b = 0;
  for (const p of pts) {
    const L = Math.max(l, Math.ceil((B.x0 - (p.x - m)) / TS - 1e-6)),
      R = Math.max(r, Math.ceil((p.x + m - B.x0) / TS) - B.tnx);
    const T = Math.max(t, Math.ceil((B.z0 - (p.z - m)) / TS - 1e-6)),
      D = Math.max(b, Math.ceil((p.z + m - B.z0) / TS) - B.tnz);
    const w = B.tnx + L + R,
      h = B.tnz + T + D;
    if (
      w > Math.max(K.gridMax, B.tnx) ||
      h > Math.max(K.gridMax, B.tnz) ||
      w * h > Math.max(K.gridCells, B.tnx * B.tnz)
    )
      continue;
    l = L;
    r = R;
    t = T;
    b = D;
  }
  if (!(l || r || t || b)) return B;
  const tnx = B.tnx + l + r,
    tnz = B.tnz + t + b;
  const tileOff = new Uint32Array(tnx * tnz + 1),
    nx = tnx * 32,
    nz = tnz * 32,
    final = new Float32Array(nx * nz);
  let c = 0;
  for (let j = 0; j < tnz; j++)
    for (let i = 0; i < tnx; i++) {
      tileOff[j * tnx + i] = c;
      const a = i - l,
        q = j - t;
      if (a >= 0 && q >= 0 && a < B.tnx && q < B.tnz) c = B.tileOff[q * B.tnx + a + 1];
    }
  tileOff[tnx * tnz] = c;
  if (B.final)
    for (let j = 0; j < B.nz; j++) final.set(B.final.subarray(j * B.nx, j * B.nx + B.nx), (j + t * 32) * nx + l * 32);
  return makeCache({ ...B, x0: B.x0 - l * TS, z0: B.z0 - t * TS, nx, nz, tnx, tnz, tileOff, final });
}

function capClods(B, D, cap) {
  const C = B.clumps,
    n = B.count || 0,
    S = 20;
  if (!C || !n || !D || !(cap > 0)) return { clumps: C, count: n };
  const ev = (t) => (t < D.t - 0.3 ? 0 : t < D.t + Math.min(0.6, (D.clear - D.t) * 0.6) ? 1 : t < D.leave ? 2 : 3);
  const cnt = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) if (!(C[i * S + 17] > 0)) cnt[ev(C[i * S])]++;
  if (cnt.every((c) => c <= cap)) return { clumps: C, count: n };
  const out = new Float32Array(n * S);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const o = i * S,
      c = cnt[ev(C[o])];
    if (!(C[o + 17] > 0) && c > cap && hash(i, 7, 3) > cap / c) continue;
    out.set(C.subarray(o, o + S), m++ * S);
  }
  return { clumps: out.slice(0, m * S), count: m };
}

function dugAt(B, D) {
  const cs = B.cell,
    st = 4,
    R = 1.2,
    n = Math.ceil(R / (cs * st)),
    ci = Math.floor((D.x - B.x0) / cs),
    cj = Math.floor((D.z - B.z0) / cs);
  const t1 = mix(D.t, D.clear, 0.5);
  let w = 0,
    mx = 0,
    mz = 0;
  const P = [];
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const a = ci + i * st,
        b = cj + j * st,
        d = Math.min(0, B.cellAt(a, b, D.t - 0.2)) - B.cellAt(a, b, t1);
      if (d > 0.1) {
        const x = B.x0 + a * cs,
          z = B.z0 + b * cs;
        P.push([x, z]);
        w += d;
        mx += x * d;
        mz += z * d;
      }
    }
  if (P.length < 10) return null;
  mx /= w;
  mz /= w;
  const rs = P.map(([x, z]) => Math.hypot(x - mx, z - mz)).sort((a, b) => a - b);
  return { x: mx, z: mz, r: rs[Math.floor(rs.length * 0.95)] };
}

export function buildHybrid(A, B, impact, { seed = 1, makeCache, params = {}, stances, route }) {
  const K = { ...HYB, ...params },
    T0 = performance.now();
  const D = A.dive,
    tI = D ? D.t : 1e9;
  const plan = K.grid || buildGround(A, { seed, route, makeCache, stances, params: K.prints, plan: true });
  B = grow(
    B,
    D ? plan.slice().sort((a, b) => Math.abs((a.t0 ?? 0) - tI) - Math.abs((b.t0 ?? 0) - tI)) : plan,
    0.3,
    makeCache,
    K,
  );
  const { nx, nz, cell: cs, x0, z0, tnx, tnz } = B,
    NT = tnx * tnz;
  let I = D ? [D.x, D.y, D.z] : null,
    KR = K.keepR;
  const G = D && dugAt(B, D);
  if (G) {
    const off = Math.hypot(G.x - D.x, G.z - D.z),
      k = ss(0.15, 0.3, off) * Math.min(1, 0.6 / Math.max(off, 1e-3));
    I = [mix(D.x, G.x, k), D.y, mix(D.z, G.z, k)];
    KR = clamp(Math.max(K.keepR, G.r + 0.4), K.keepR, K.keepR * 1.4);
  }
  const zone = (x, z) => (I ? 1 - ss(KR * 0.7, KR, Math.hypot(x - I[0], z - I[2])) : 0);
  let capS = null;
  let fix = null;
  if (I && (K.deep !== 1 || K.rim < 1)) {
    const n = Math.ceil((2 * KR) / cs),
      i0 = Math.floor((I[0] - KR - x0) / cs),
      j0 = Math.floor((I[2] - KR - z0) / cs);
    const M = new Float32Array(n * n),
      tS = Math.min(A.duration, clamp(D.leave - 0.5, D.clear + 0.8, D.clear + 3));
    let hv = 0,
      pv = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const d = (M[j * n + i] = -B.cellAt(i0 + i, j0 + j, tS));
        if (d > 0) pv += d;
        else hv -= d;
      }
    hv *= cs * cs * 1000;
    pv *= cs * cs * 1000;
    const hg = hv > K.heapL ? K.heapL / hv : 1,
      dg = (K.deep - 1) * clamp((K.pitL - pv) / Math.max(1, pv * (K.deep - 1) * 0.5), 0, 1);
    capS = { heapL: +hv.toFixed(2), pitL: +pv.toFixed(1), heapGain: +hg.toFixed(2), deep: +dg.toFixed(2) };
    blur(M, n, n, 6);
    blur(M, n, n, 6);
    for (let q = 0; q < n * n; q++) M[q] = dg * ss(0.03, 0.08, M[q]);
    fix = (i, j, h) => {
      if (h > 0) {
        h *= hg;
        return h > K.rim ? K.rim + (h - K.rim) * 0.5 : h;
      }
      if (h === 0) return h;
      const a = i - i0,
        b = j - j0;
      if (a < 0 || b < 0 || a >= n || b >= n) return h;
      return Math.max(Math.min(h, -K.maxDepth), h - Math.min(-h, 0.2) * M[b * n + a]);
    };
  }
  const P = buildGround(A, {
    seed,
    route,
    makeCache,
    stances,
    params: K.prints,
    fixed: B,
    skip: (x, z) => zone(x, z) > 0.5,
  });
  const out = [new Uint32Array(1024)],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [],
    fin = new Float32Array(nx * nz);
  const mapB = new Map([[0, 0]]),
    mapP = new Map([[0, 0]]);
  const copy = (C, m, i) => {
    let r = m.get(i);
    if (r === undefined) {
      r = out.length;
      out.push(C.data.subarray(i * 1024, i * 1024 + 1024));
      m.set(i, r);
    }
    return r;
  };
  const zw = new Float32Array(1024);
  for (let ti = 0; ti < NT; ti++) {
    tileOff[ti] = KT.length;
    const i0 = (ti % tnx) * 32,
      j0 = ((ti / tnx) | 0) * 32;
    const b0 = B.tileOff[ti],
      b1 = B.tileOff[ti + 1],
      p0 = P.tileOff[ti],
      p1 = P.tileOff[ti + 1];
    if (b0 === b1 && p0 === p1) continue;
    let zmin = 1,
      zmax = 0;
    if (!I || Math.hypot(x0 + (i0 + 16) * cs - I[0], z0 + (j0 + 16) * cs - I[2]) > KR + cs * 24) zmin = 0;
    else
      for (let o = 0; o < 1024; o++) {
        const z = (zw[o] = zone(x0 + (i0 + (o & 31) + 0.5) * cs, z0 + (j0 + (o >> 5) + 0.5) * cs));
        if (z < zmin) zmin = z;
        if (z > zmax) zmax = z;
      }
    const start = KT.length;
    if (zmax === 0) {
      for (let q = p0; q < p1; q++) {
        KT.push(P.keyT[q]);
        KI.push(copy(P, mapP, P.keyI[q]));
      }
    } else if (zmin === 1 && !fix) {
      for (let q = b0; q < b1; q++) {
        KT.push(B.keyT[q]);
        KI.push(copy(B, mapB, B.keyI[q]));
      }
    } else {
      const T = [];
      for (let q = b0; q < b1; q++) T.push(B.keyT[q]);
      if (zmin < 1) for (let q = p0; q < p1; q++) T.push(P.keyT[q]);
      T.sort((a, b) => a - b);
      let lt = -1e9,
        prev = null;
      for (let qi = 0; qi < T.length; qi++) {
        const t = T[qi];
        if (t - lt < 0.008 && qi < T.length - 1) continue;
        lt = t;
        const sb = b1 > b0 ? B.seek(ti, t) : null,
          sp = p1 > p0 ? P.seek(ti, t) : null,
          s = new Uint32Array(1024);
        for (let o = 0; o < 1024; o++) {
          const z = zw[o];
          let h = 0,
            c = 0,
            l = 0;
          if (sb && z > 0) {
            const u = B.data[sb[0] * 1024 + o],
              w = B.data[sb[1] * 1024 + o],
              f = sb[2];
            h = mix(H16(u), H16(w), f);
            c = mix(uc(u), uc(w), f);
            l = mix(ul(u), ul(w), f);
            if (fix && t > tI - 0.3) h = fix(i0 + (o & 31), j0 + (o >> 5), h);
          }
          if (z < 1) {
            let h2 = 0,
              c2 = 0,
              l2 = 0;
            if (sp) {
              const u = P.data[sp[0] * 1024 + o],
                w = P.data[sp[1] * 1024 + o],
                f = sp[2];
              h2 = mix(H16(u), H16(w), f);
              c2 = mix(uc(u), uc(w), f);
              l2 = mix(ul(u), ul(w), f);
            }
            h = mix(h2, h, z);
            c = mix(c2, c, z);
            l = mix(l2, l, z);
          }
          s[o] = pack(h, c, l);
        }
        if (prev) {
          let same = true;
          for (let o = 0; o < 1024; o++)
            if (s[o] !== prev[o]) {
              same = false;
              break;
            }
          if (same) {
            KT.push(t);
            KI.push(KI[KI.length - 1]);
            continue;
          }
        }
        KT.push(t);
        KI.push(out.length);
        out.push(s);
        prev = s;
      }
    }
    if (KT.length > start) {
      const s = out[KI[KI.length - 1]];
      for (let o = 0; o < 1024; o++) fin[(j0 + (o >> 5)) * nx + i0 + (o & 31)] = H16(s[o]);
    }
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array(out.length * 1024);
  out.forEach((s, i) => data.set(s, i * 1024));
  const cl = capClods(B, D, K.clods),
    r2 = (v) => +v.toFixed(2);
  const c = makeCache({
    x0,
    z0,
    cell: cs,
    nx,
    nz,
    tnx,
    tnz,
    tileOff,
    keyT: Float32Array.from(KT.length ? KT : [0]),
    keyI: Uint32Array.from(KI.length ? KI : [0]),
    data,
    final: fin,
    clumps: cl.clumps,
    count: cl.count,
    swells: P.swells,
    zone: I ? { x: I[0], z: I[2], r: KR } : { x: 0, z: 0, r: 0 },
    stats: {
      ...P.stats,
      snaps: out.length,
      bytes: data.byteLength,
      ms: Math.round(performance.now() - T0),
      grid: [tnx, tnz],
      clods: cl.count,
      crater: capS,
      zone: I && [I[0], I[2], KR].map(r2),
      take: D && {
        launch: r2(D.launch),
        impact: r2(D.t),
        clear: r2(D.clear),
        leave: r2(D.leave),
        leap: r2(D.leap),
        edit: [r2(A.edit.t0), r2(A.edit.t1)],
      },
    },
  });
  return c;
}
