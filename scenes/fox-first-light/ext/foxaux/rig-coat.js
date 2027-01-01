import { adopt } from './rig-grow.js';

const FILL = { lock: -1, open: 0.5 };
const grow = (A, len, fill = 0) => {
  const B = new A.constructor(len);
  if (fill) B.fill(fill, A.length);
  B.set(A);
  return B;
};

function thickness(ctx, want, reach) {
  const { m, n, part } = ctx,
    P = m.pos,
    N = m.nrm,
    cell = 0.012,
    G = new Map();
  const key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;
  for (let v = 0; v < n; v++) {
    if (part[v]) continue;
    const q = key(Math.floor(P[3 * v] / cell), Math.floor(P[3 * v + 1] / cell), Math.floor(P[3 * v + 2] / cell));
    let a = G.get(q);
    if (!a) G.set(q, (a = []));
    a.push(v);
  }
  const T = new Float32Array(n).fill(Infinity);
  for (let v = 0; v < n; v++) {
    if (!(want[v] > 0) || part[v]) continue;
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2],
      nx = N[3 * v],
      ny = N[3 * v + 1],
      nz = N[3 * v + 2],
      far = Math.min(reach, 2.6 * want[v]);
    let best = Infinity;
    for (let s = cell * 0.5; s <= far + cell && best === Infinity; s += cell) {
      const i = Math.floor((x - nx * s) / cell),
        j = Math.floor((y - ny * s) / cell),
        k = Math.floor((z - nz * s) / cell);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const L = G.get(key(i + a, j + b, k + c));
            if (!L) continue;
            for (const u of L) {
              const o = 3 * u;
              if (N[o] * nx + N[o + 1] * ny + N[o + 2] * nz > -0.3) continue;
              const dx = P[o] - x,
                dy = P[o + 1] - y,
                dz = P[o + 2] - z,
                t = -(dx * nx + dy * ny + dz * nz);
              if (t < 0.002 || t >= best) continue;
              if (dx * dx + dy * dy + dz * dz - t * t < 0.008 * 0.008) best = t;
            }
          }
    }
    T[v] = best;
  }
  return T;
}

export function guardCoat(ctx) {
  const F = ctx.fur;
  if (!F || F.__kept) return;
  F.__kept = true;
  const O = { sinkMax: 0.06, sinkShare: 0.45, sinkGuard: 1, ...(ctx.P?.rig || {}) };
  const info = (ctx.coatInfo = {});
  const note = (k, c = 1) => {
    info[k] = (info[k] || 0) + c;
  };
  const known = new Set(Object.keys(F.rec || {}));
  const stride = (ctx.keep.recC = {});
  let seen = ctx.C.count;
  const sync0 = F.sync;
  const sync = () => {
    const c = ctx.C.count,
      R = F.rec;
    if (!R) return R;
    for (const k in R) {
      let A = R[k];
      if (Array.isArray(A)) A = R[k] = Float32Array.from(A);
      if (!ArrayBuffer.isView(A)) continue;
      if (!known.has(k) && !(k in stride)) {
        const s = A.length / seen;
        stride[k] = Number.isInteger(s) && s >= 1 && s <= 16 ? s : Number.isInteger(A.length / c) ? A.length / c : 1;
      }
    }
    const had = R.zone ? R.zone.length : c;
    if (sync0)
      try {
        sync0();
      } catch {}
    for (const k in R) {
      const A = R[k];
      if (!ArrayBuffer.isView(A)) continue;
      const s = stride[k] || 1;
      if (A.length < s * c) R[k] = grow(A, s * c, FILL[k] || 0);
    }
    if (R.zone && F.zoneAt)
      for (let s = had; s < c; s++) {
        const v = ctx.m.index[3 * ctx.C.tri[s]];
        if (v !== undefined && !R.zone[s]) R.zone[s] = F.zoneAt(v, (Math.imul(s, 2654435761) >>> 0) / 4294967296) || 0;
      }
    seen = c;
    return R;
  };
  F.sync = sync;
  const add0 = ctx.addStrands;
  ctx.addStrands = (count, like) => {
    count = Math.max(0, Math.floor(+count || 0));
    if (!count) return ctx.C.count;
    if (like && typeof like !== 'number' && !like.length) like = null;
    sync();
    const s0 = add0(count, like);
    if (!inner) sync();
    return s0;
  };
  let inner = false;
  const grow0 = F.grow;
  if (grow0)
    F.grow = (count, like, z) => {
      count = Math.floor(+count || 0);
      if (!(count > 0)) return ctx.C.count;
      if (like && typeof like !== 'number' && !like.length) {
        note('growEmpty');
        return ctx.C.count;
      }
      sync();
      inner = true;
      try {
        return grow0(count, like, z);
      } finally {
        inner = false;
      }
    };
  const list0 = F.list;
  if (list0)
    F.list = (z) => {
      if (F.rec.zone.length < ctx.C.count) sync();
      return list0(z);
    };
  const sink0 = F.sink;
  if (sink0)
    F.sink = (d) => {
      adopt(ctx);
      const n = ctx.n,
        D = new Float32Array(n);
      let any = 0;
      if (typeof d === 'function') {
        const f = d;
        d = Float32Array.from({ length: n }, (_, v) => f(v));
      }
      if (!d) return;
      for (let v = 0; v < n; v++) {
        let x = d[v];
        if (x === undefined || x === 0) continue;
        if (!Number.isFinite(x)) {
          note('sinkBad');
          continue;
        }
        if (Math.abs(x) > O.sinkMax) {
          x = Math.sign(x) * O.sinkMax;
          note('sinkHeld');
        }
        D[v] = x;
        if (x > any) any = x;
      }
      if (O.sinkGuard && any > 0.003) {
        const T = thickness(ctx, D, 0.16),
          k = new Float32Array(n).fill(1);
        let hit = 0;
        for (let v = 0; v < n; v++) {
          const lim = O.sinkShare * T[v];
          if (D[v] > lim) {
            k[v] = lim / D[v];
            hit++;
          }
        }
        if (hit) {
          const S = ctx.smooth(k, 1, 4, 0.6);
          for (let v = 0; v < n; v++) if (D[v] > 0) D[v] *= Math.min(k[v], S[v]);
          note('sinkHeld', hit);
        }
      }
      if (F.sunk && F.sunk.length < n) F.sunk = grow(F.sunk, n);
      const M = (ctx.keep.sinkD =
        ctx.keep.sinkD && ctx.keep.sinkD.length >= 3 * n
          ? ctx.keep.sinkD
          : grow(ctx.keep.sinkD || new Float32Array(0), 3 * n));
      const P0 = ctx.m.pos.slice(),
        r = sink0(D),
        P1 = ctx.m.pos;
      for (let i = 0; i < 3 * n; i++) M[i] += P1[i] - P0[i];
      const kc = ctx.keep.carried;
      if (kc)
        for (let v = 0; v < n; v++)
          if (D[v]) for (let j = 3 * v; j < 3 * v + 3; j++) if (Math.abs(kc[j] - P1[j]) < 2e-6) kc[j] = P1[j];
      ctx.keep.grids && delete ctx.keep.grids.m;
      return r;
    };
}

export function keepCoat(ctx) {
  const F = ctx.fur;
  if (!F) return;
  guardCoat(ctx);
  if (F.rec) F.sync();
}

export function checkCoat(ctx) {
  const F = ctx.fur;
  if (!F) return;
  keepCoat(ctx);
  const { C, K, m } = ctx,
    R = F.rec || {},
    info = ctx.coatInfo,
    I = m.index,
    nt = I.length / 3;
  const note = (k, c = 1) => {
    info[k] = (info[k] || 0) + c;
  };
  for (const k in R) {
    const A = R[k];
    if (!(A instanceof Float32Array || A instanceof Float64Array)) continue;
    const f = FILL[k] || 0;
    let bad = 0;
    for (let i = 0; i < A.length; i++)
      if (!Number.isFinite(A[i])) {
        A[i] = f;
        bad++;
      }
    if (bad) note('rec.' + k, bad);
  }
  const P = C.pos,
    S3 = 3 * K;
  for (let s = 0; s < C.count; s++) {
    const t = C.tri[s];
    if (t >= nt) continue;
    let b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    if (s >= ctx.nc0 && (b1 < -0.01 || b2 < -0.01 || b1 + b2 > 1.01)) {
      b1 = Math.max(0, b1);
      b2 = Math.max(0, b2);
      const q = b1 + b2;
      if (q > 1) {
        b1 /= q;
        b2 /= q;
      }
      C.bary[2 * s] = b1;
      C.bary[2 * s + 1] = b2;
      note('bary');
    }
    if (!(C.width[s] > 0)) continue;
    if (R.on && !R.on[s] && s < ctx.nc0) continue;
    const o = S3 * s,
      a = 3 * I[3 * t];
    let far = false;
    for (let i = 0; i < S3; i += 3)
      if (
        Math.abs(P[o + i] - m.pos[a]) + Math.abs(P[o + i + 1] - m.pos[a + 1]) + Math.abs(P[o + i + 2] - m.pos[a + 2]) >
        0.6
      ) {
        far = true;
        break;
      }
    if (far) {
      for (let i = 0; i < S3; i++) P[o + i] = m.pos[a + (i % 3)];
      C.width[s] = 0;
      if (C.opacity) C.opacity[s] = 0;
      note('stray');
      continue;
    }
    if (C.width[s] > 0.01) {
      C.width[s] = 0.01;
      note('wide');
    }
    const e = o + S3 - 3;
    if (Math.abs(P[e] - P[o]) + Math.abs(P[e + 1] - P[o + 1]) + Math.abs(P[e + 2] - P[o + 2]) < 1e-6) {
      C.width[s] = 0;
      if (C.opacity) C.opacity[s] = 0;
      note('empty');
      continue;
    }
    if (R.on?.[s] && R.len && !(R.len[s] > 0)) R.len[s] = ctx.len(s);
  }
  if (F.sunk) {
    let mx = 0,
      c = 0;
    for (let v = 0; v < F.sunk.length; v++) {
      const d = F.sunk[v];
      if (d) {
        c++;
        if (d > mx) mx = d;
      }
    }
    if (c) {
      info.sunk = c;
      info.sunkMm = +(mx * 1000).toFixed(1);
    }
  }
  if (C.count > 1048576) note('overMillion');
  if (Object.keys(info).length) ctx.fx.info.coat = info;
}
