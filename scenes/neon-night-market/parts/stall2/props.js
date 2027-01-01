import { loadBin } from './host.js';
import { decode, GW, octDec } from './codec.js';

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function half(x) {
  f32[0] = x;
  const b = u32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112,
    m = b & 0x7fffff;
  if (e <= 0) return s;
  if (e > 30) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}

export async function loadProps(P, got) {
  if (!P) return null;
  const D = P.url ? decode(await (got || loadBin(P.url))) : null;
  return {
    P,
    D,
    hide: new Set([...(P.hide || []), ...((D && D.H.hide) || [])]),
    clear: [].concat(P.clear || []),
    wgsl: P.wgsl ?? (D && D.H.wgsl) ?? '',
  };
}
const toL = (R, x, z) => {
  const dx = x - R.c[0],
    dz = z - R.c[2],
    cs = Math.cos(R.yaw || 0),
    sn = Math.sin(R.yaw || 0);
  return [dx * cs - dz * sn, dx * sn + dz * cs];
};
const toW = (R, u, v) => {
  const cs = Math.cos(R.yaw || 0),
    sn = Math.sin(R.yaw || 0);
  return [R.c[0] + u * cs + v * sn, R.c[1], R.c[2] - u * sn + v * cs];
};
const goneIn = (S, X) => {
  const L = S.H.loose || [],
    keep = new Set(X.P.keep || []);
  return L.map((o) => !keep.has(o.key) && ((o.spot && X.hide.has(o.spot)) || X.clear.some((R) => inside(R, o.p))));
};
const inside = (R, p, pad = 0) => {
  if (Math.abs(p[1] - R.c[1]) > (R.tol ?? 0.15)) return false;
  const [u, v] = toL(R, p[0], p[2]);
  return R.r !== undefined
    ? Math.hypot(u, v) <= R.r + pad
    : Math.abs(u) <= R.w / 2 + pad && Math.abs(v) <= R.d / 2 + pad;
};

export function merge(S, X) {
  if (!S.H.spots) console.warn('stall2 props: this stall has no spots');
  const L = S.H.loose || [],
    gone = goneIn(S, X);
  X.removed = L.filter((_, i) => gone[i]);
  let chunks = S.H.chunks.filter((c) => (c.obj !== undefined ? !gone[c.obj] : !(c.spot && X.hide.has(c.spot))));
  if (!X.D) return { ...S, H: { ...S.H, chunks } };
  const D = X.D,
    k0 = 3 + 2 * (X.slot || 0),
    kf = X.fold ? 0 : k0;
  const skins = D.H.skins || [],
    sk = [],
    smap = new Map(),
    sIdx = [],
    sChunks = [];
  let base = S.I;
  if (skins.length) {
    base = S.I.slice(0, S.ni);
    const F = S.F,
      lo = [0, 1, 2].map((a) => Math.min(...skins.map((s) => s.lo[a]))),
      hi = [0, 1, 2].map((a) => Math.max(...skins.map((s) => s.hi[a])));
    const per = skins.map(() => []);
    chunks = chunks
      .map((c) => {
        if (
          c.kind !== 0 ||
          (c.obj !== undefined && !skins.some((s) => s.loose)) ||
          [0, 1, 2].some((a) => c.hi[a] < lo[a] || c.o[a] > hi[a])
        )
          return c;
        let n = c.i0;
        for (let t = c.i0; t < c.i0 + c.ni; t += 3) {
          const A = S.I[t],
            B = S.I[t + 1],
            C = S.I[t + 2],
            m = S.U[A * GW + 6] >>> 24;
          const x = (F[A * GW] + F[B * GW] + F[C * GW]) / 3,
            y = (F[A * GW + 1] + F[B * GW + 1] + F[C * GW + 1]) / 3,
            z = (F[A * GW + 2] + F[B * GW + 2] + F[C * GW + 2]) / 3;
          let hit = -1;
          for (let s = 0; s < skins.length; s++) {
            const q = skins[s];
            if (
              x < q.lo[0] ||
              x > q.hi[0] ||
              y < q.lo[1] ||
              y > q.hi[1] ||
              z < q.lo[2] ||
              z > q.hi[2] ||
              (q.mats && !q.mats.includes(m)) ||
              (c.obj !== undefined && !q.loose)
            )
              continue;
            if (q.up) {
              const w = S.U[A * GW + 3],
                nn = octDec(Math.max(-1, ((w << 16) >> 16) / 32767), Math.max(-1, (w >> 16) / 32767));
              if (nn[1] < q.up) continue;
            }
            hit = s;
            break;
          }
          if (hit < 0) {
            base[n++] = A;
            base[n++] = B;
            base[n++] = C;
            continue;
          }
          if (skins[hit].drop) continue;
          for (const v of [A, B, C]) {
            const key = v * 64 + skins[hit].id;
            let j = smap.get(key);
            if (j === undefined) {
              j = sk.length;
              smap.set(key, j);
              sk.push([v, skins[hit].id]);
            }
            per[hit].push(j);
          }
        }
        return n === c.i0 + c.ni ? c : { ...c, ni: n - c.i0 };
      })
      .filter((c) => c.ni > 0);
    per.forEach((L, s) => {
      if (!L.length) return;
      sChunks.push({ i0: sIdx.length, ni: L.length, o: skins[s].lo, hi: skins[s].hi, kind: kf, far: 0 });
      for (const j of L) sIdx.push(j);
    });
  }
  const nv = S.nv + D.nv + sk.length,
    ni = S.ni + D.ni + sIdx.length,
    U = new Uint32Array(nv * GW),
    I = new Uint32Array(ni),
    F2 = new Float32Array(U.buffer);
  U.set(S.U.subarray(0, S.nv * GW));
  U.set(D.U.subarray(0, D.nv * GW), S.nv * GW);
  const s0 = S.nv + D.nv;
  sk.forEach(([v, id], j) => {
    const o = (s0 + j) * GW;
    U.set(S.U.subarray(v * GW, v * GW + GW), o);
    const m = U[o + 6] >>> 24;
    U[o + 6] = ((U[o + 6] & 0xffffff) | ((66 + id) << 24)) >>> 0;
    U[o + 13] = U[o + 9];
    F2[o + 9] = m + 100000;
  });
  I.set(base.subarray(0, S.ni));
  for (let i = 0; i < D.ni; i++) I[S.ni + i] = D.I[i] + S.nv;
  for (let i = 0; i < sIdx.length; i++) I[S.ni + D.ni + i] = sIdx[i] + s0;
  for (const c of D.H.chunks)
    chunks.push({ ...c, v0: c.v0 + S.nv, i0: c.i0 + S.ni, kind: X.fold ? c.kind : k0 + c.kind, spot: undefined });
  for (const c of sChunks) chunks.push({ ...c, i0: c.i0 + S.ni + D.ni });
  X.skinned = sIdx.length / 3;
  return { H: { ...S.H, chunks, nv, ni }, U, F: F2, I, nv, ni, tail: S.tail };
}

export function blank(d, rgba = [255, 255, 255, 255], format = 'rgba8unorm') {
  const t = d.createTexture({ size: [1, 1, 1], format, usage: 6 });
  d.queue.writeTexture(
    { texture: t },
    format === 'rgba16float' ? new Uint16Array(4) : new Uint8Array(rgba),
    {},
    [1, 1, 1],
  );
  return t.createView({ dimension: '2d-array' });
}

export function maps(d, X, S, max) {
  const n = 64,
    L = [];
  const H = X.D && X.D.H;
  for (const M of (H && H.maps) || []) {
    const F = new Float32Array(X.D.tail.buffer, X.D.tail.byteOffset + M.off, n * n * 9),
      o = new Float32Array(n * n * 8);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 8; c++) o[i * 8 + c] = F[i * 9 + c];
    L.push({ ...M, o });
  }
  if (S.H.tops && S.tail && X.P.bare !== false) {
    const done = new Set(L.map((m) => m.id));
    const regs = [...(S.H.spots || []).filter((s) => X.hide.has(s.id) && !done.has(s.id)), ...X.clear];
    const gone = goneIn(S, X),
      sh = [
        ...(X.P.shadows || []),
        ...(S.H.loose || [])
          .filter((o, i) => !gone[i] && o.r > 0.03)
          .map((o) => ({ c: o.p, r: o.r, k: 0.6, soft: 0.08 })),
      ];
    for (const R of regs) {
      const T = S.H.tops.find((t) => inside({ c: t.c, yaw: t.yaw, w: t.hw * 2, d: t.hd * 2 }, R.c, 0.1));
      if (!T) continue;
      const F = new Float32Array(S.tail.buffer, S.tail.byteOffset + T.off, T.nu * T.nv * 8);
      if (L.length >= max) break;
      const M = {
        id: R.id,
        c: [R.c[0], T.c[1], R.c[2]],
        yaw: R.yaw || 0,
        hw: (R.r ?? R.w / 2) + 0.06,
        hd: (R.r ?? R.d / 2) + 0.06,
        o: new Float32Array(n * n * 8),
      };
      const span = Math.hypot(M.hw, M.hd),
        near = [];
      for (const s of sh) {
        if (Math.abs(s.c[1] - M.c[1]) > 0.2) continue;
        const soft = s.soft ?? 0.05,
          k = s.k ?? 0.7,
          ext = s.r !== undefined ? s.r : Math.hypot(Math.max(s.w / 2, 0), Math.max(s.d / 2, 0));
        const far = soft > 0 && Number.isFinite(k) && ext >= 0 ? ext + soft + 0.01 : Infinity;
        if (Math.hypot(s.c[0] - M.c[0], s.c[2] - M.c[2]) > span + far) continue;
        near.push({ s, soft, k, far, cs: Math.cos(s.yaw || 0), sn: Math.sin(s.yaw || 0) });
      }
      const mc = Math.cos(M.yaw || 0),
        ms = Math.sin(M.yaw || 0),
        tc = Math.cos(T.yaw || 0),
        ts = Math.sin(T.yaw || 0),
        gain = X.P.bareGain ?? 0.85;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const mu = (((i + 0.5) / n) * 2 - 1) * M.hw,
            mv = (((j + 0.5) / n) * 2 - 1) * M.hd,
            px = M.c[0] + mu * mc + mv * ms,
            pz = M.c[2] - mu * ms + mv * mc;
          const dx = px - T.c[0],
            dz = pz - T.c[2],
            u = dx * tc - dz * ts,
            v = dx * ts + dz * tc;
          const x = Math.min(T.nu - 1.001, Math.max(0, ((u / T.hw) * 0.5 + 0.5) * T.nu - 0.5)),
            y = Math.min(T.nv - 1.001, Math.max(0, ((v / T.hd) * 0.5 + 0.5) * T.nv - 0.5));
          const x0 = x | 0,
            y0 = y | 0,
            fx = x - x0,
            fy = y - y0,
            q = (y0 * T.nu + x0) * 8,
            o = (j * n + i) * 8;
          let occ = 1;
          for (let m = 0; m < near.length; m++) {
            const { s, soft, k, far, cs, sn } = near[m],
              ex = px - s.c[0],
              ez = pz - s.c[2];
            if (ex > far || ex < -far || ez > far || ez < -far) continue;
            const a = ex * cs - ez * sn,
              b = ex * sn + ez * cs;
            const e =
              s.r !== undefined
                ? Math.hypot(a, b) - s.r
                : Math.hypot(Math.max(Math.abs(a) - s.w / 2, 0), Math.max(Math.abs(b) - s.d / 2, 0)) +
                  Math.min(0, Math.max(Math.abs(a) - s.w / 2, Math.abs(b) - s.d / 2));
            const t = Math.min(1, Math.max(0, (e + soft * 0.3) / (soft * 1.3)));
            occ *= 1 - k * (1 - t * t * (3 - 2 * t));
          }
          for (let c = 0; c < 8; c++) {
            const r0 = F[q + c] * (1 - fx) + F[q + 8 + c] * fx,
              r1 = F[q + T.nu * 8 + c] * (1 - fx) + F[q + T.nu * 8 + 8 + c] * fx;
            M.o[o + c] = (r0 * (1 - fy) + r1 * fy) * occ * (c === 3 ? 0.8 : c < 3 ? gain : 1);
          }
        }
      L.push(M);
    }
  }
  L.length = Math.min(L.length, max);
  if (!L.length) return null;
  const FV = H && H.fireVol,
    nl = L.length + (FV ? FV.layers : 0);
  const A = new Uint16Array(n * n * 4 * nl),
    B = new Uint8Array(n * n * 4 * L.length);
  L.forEach((M, l) => {
    for (let i = 0; i < n * n; i++) {
      const o = (l * n * n + i) * 4,
        q = i * 8;
      for (let c = 0; c < 4; c++) {
        A[o + c] = half(M.o[q + c]);
        B[o + c] = Math.round(Math.min(1, M.o[q + 4 + c]) * 255);
      }
    }
  });
  if (FV)
    A.set(
      new Uint16Array(
        X.D.tail.buffer.slice(X.D.tail.byteOffset + FV.off, X.D.tail.byteOffset + FV.off + FV.layers * n * n * 8),
      ),
      n * n * 4 * L.length,
    );
  const mk = (format, data, bpp, m = L.length) => {
    const t = d.createTexture({ size: [n, n, m], format, usage: 6 });
    d.queue.writeTexture({ texture: t }, data, { bytesPerRow: n * bpp, rowsPerImage: n }, [n, n, m]);
    return t.createView({ dimension: '2d-array' });
  };
  return {
    fireVol: FV ? { layer: L.length, tint: FV.tint } : null,
    L: L.map(({ o, ...m }) => m),
    A: mk('rgba16float', A, 8, nl),
    B: mk('rgba8unorm', B, 4),
  };
}

function mips(d, w, h, n, src, format) {
  const levels = Math.floor(Math.log2(Math.max(w, h))) + 1,
    t = d.createTexture({ size: [w, h, n], mipLevelCount: levels, format, usage: 6 });
  for (let l = 0; l < n; l++) {
    let a = src.subarray(l * w * h * 4, (l + 1) * w * h * 4),
      W = w,
      H = h;
    for (let m = 0; m < levels; m++) {
      d.queue.writeTexture({ texture: t, mipLevel: m, origin: [0, 0, l] }, a, { bytesPerRow: W * 4 }, [W, H, 1]);
      const w2 = Math.max(1, W >> 1),
        h2 = Math.max(1, H >> 1),
        b = new Uint8Array(w2 * h2 * 4);
      for (let y = 0; y < h2; y++)
        for (let x = 0; x < w2; x++) {
          const x0 = Math.min(W - 1, x * 2),
            x1 = Math.min(W - 1, x * 2 + 1),
            y0 = Math.min(H - 1, y * 2) * W,
            y1 = Math.min(H - 1, y * 2 + 1) * W;
          for (let c = 0; c < 4; c++)
            b[(y * w2 + x) * 4 + c] =
              (a[(y0 + x0) * 4 + c] + a[(y0 + x1) * 4 + c] + a[(y1 + x0) * 4 + c] + a[(y1 + x1) * 4 + c] + 2) >> 2;
        }
      a = b;
      W = w2;
      H = h2;
    }
  }
  return t.createView({ dimension: '2d-array' });
}

export async function textures(d, X) {
  const H = X.D.H,
    T = X.D.tail,
    get = (t, f) => t && mips(d, t.w, t.h, t.n, T.subarray(t.off, t.off + t.w * t.h * 4 * t.n), f);
  let C = get(H.tex, 'rgba8unorm-srgb'),
    D = get(H.data, 'rgba8unorm');
  if (X.P.textures) {
    const r = (await X.P.textures(d)) || {},
      v = (t) => (t && t.createView ? t.createView({ dimension: '2d-array' }) : t);
    C = v(r.col) || C;
    D = v(r.data) || D;
  }
  return { C: C || blank(d), D: D || blank(d, [128, 128, 255, 255]) };
}
