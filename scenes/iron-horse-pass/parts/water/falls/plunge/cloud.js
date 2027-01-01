import { layoutOf, wallsOf, mainOf, tierOf } from './layout.js';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
export const NP = 4;
export async function loadPlumes(H) {
  try {
    const cache = (globalThis.__cwfxCache ||= new WeakMap());
    const key = H.dev || H;
    if (cache.has(key)) return cache.get(key);
    const job = (async () => {
      let raw = await H.load('water-chasm-fx.bin', true);
      if (!raw || raw.byteLength < 16) return null;
      const dv0 = new DataView(raw);
      if (dv0.getUint32(0, true) === 0x58465743) {
        const hl = dv0.getUint32(4, true),
          J = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, hl)));
        const dec = async (r, w, h) => {
          const b = new Uint8Array(raw, 8 + hl + r[0], r[1]);
          const ty = b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
          const im = await createImageBitmap(new Blob([b], { type: ty }), {
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none',
          });
          const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0);
          im.close();
          return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
        };
        const [mPx, vPx] = await Promise.all([dec(J.mist.b, J.mist.tw, J.mist.th), dec(J.vol.b, J.vol.tw, J.vol.th)]);
        const { nx, ny, nz, nk, tw, cols } = J.mist,
          slices = nz * nk,
          mData = new Uint8Array(nx * ny * slices);
        for (let s = 0; s < slices; s++) {
          const ti = (s / 3) | 0,
            ch = s % 3,
            tx = (ti % cols) * nx,
            ty = ((ti / cols) | 0) * ny,
            baseS = s * nx * ny;
          for (let y = 0; y < ny; y++) {
            const sRow = baseS + y * nx,
              dRow = (ty + y) * tw + tx;
            for (let x = 0; x < nx; x++) mData[sRow + x] = mPx[(dRow + x) * 4 + ch];
          }
        }
        const vn = J.vol.n,
          vData = new Uint8Array(vn * vn * vn * 2);
        for (let z = 0; z < vn; z++) {
          const tx = (z % 8) * vn,
            ty = ((z / 8) | 0) * vn;
          for (let y = 0; y < vn; y++)
            for (let x = 0; x < vn; x++) {
              const di = ((z * vn + y) * vn + x) * 2,
                o = ((ty + y) * J.vol.tw + (tx + x)) * 4;
              vData[di] = vPx[o];
              vData[di + 1] = vPx[o + 1];
            }
        }
        return {
          mist: { ...J.mist, len: mData.length, data: mData },
          vol: { ...J.vol, len: vData.length, data: vData },
        };
      }
      raw = __fsv(raw);
      const hd = new Uint8Array(raw, 0, 2);
      if (hd[0] === 0x1f && hd[1] === 0x8b)
        raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      const hl = new DataView(raw).getUint32(0, true),
        J = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, hl)));
      const get = (k) =>
        J[k] && J[k].off + J[k].len + 4 + hl <= raw.byteLength
          ? { ...J[k], data: new Uint8Array(raw, 4 + hl + J[k].off, J[k].len).slice() }
          : null;
      const mist = get('mist'),
        vol = get('vol');
      if (
        !mist ||
        !vol ||
        mist.len !== mist.nx * mist.ny * mist.nz * mist.nk ||
        vol.len !== 2 * vol.n ** 3 ||
        mist.nz * mist.nk > 2048
      )
        return null;
      return { mist, vol };
    })();
    cache.set(key, job);
    return await job;
  } catch (e) {
    console.warn('plunge: no plume volume', e);
    return null;
  }
}
export const flowOf = (M) => M.plan?.flow ?? Math.min(1.8, Math.max(0.35, (M.stats?.Q ?? 190) / 190));

export function plumePlan(M, H, views = []) {
  const P = M.plan,
    L = layoutOf(M),
    FH = M.H || 32,
    k = Math.min(1.3, Math.max(0.6, FH / 30));
  const [x0, x1] = P.x,
    mid = 0.5 * (x0 + x1),
    hw = 0.5 * (x1 - x0) * 0.92,
    zl = M.land[1];
  const cl = (x, a, b) => Math.min(b, Math.max(a, x));
  let [wx, wz] = P.wind;
  const wl = Math.hypot(wx, wz);
  if (wl > 1.6) {
    wx *= 1.6 / wl;
    wz *= 1.6 / wl;
  }
  const WL = wallsOf(M, H, L);
  const wall = (sd, z) => {
    let w = 1e9;
    for (let d = -2; d <= 4; d += 3) w = Math.min(w, (WL.at(sd, z + d * k) - mid) * sd);
    return w;
  };
  const keep = (x, z, gap) => {
    const sd = x < 0 ? -1 : 1;
    return sd * Math.max(0, Math.min(Math.abs(x), Math.max(wall(sd, zl + z) - gap, 0.8 * hw)));
  };
  const flow = flowOf(M),
    gain = Math.pow(flow, 0.7),
    grow = Math.pow(flow, 0.25);
  const s1 = wx < 0 ? -1 : 1,
    s0 = -s1;
  const list = [];
  const MM = mainOf(L),
    TR = tierOf(M, H);
  const zMax = TR.lip ? TR.lip - zl - 0.45 * (TR.lip - zl) : 1e9;
  const path = (r, z0, h, push, side, carry, gap, s = 1, tuck = 0) => {
    const [x, z] = r,
      sd = x < mid ? -1 : 1,
      a = [x - mid, -5 * k, z - zl + z0 * k];
    const pt = (u, w) => {
      let dz = (push * k * (1 - (1 - u) ** 2) + wz * carry * w) * mix(0.7, 1, s) * (1 - tuck);
      const room = Math.max(zMax - a[2], 2 * k);
      if (dz > 0 && room < 1e8) dz = room * Math.tanh(dz / room);
      const zz = a[2] + dz;
      return [keep(a[0] + (sd * side * k * u + wx * carry * w) * s, zz, gap * k * (1 - 0.5 * u)), a[1] + h * k * u, zz];
    };
    return { A: a, B: pt(0.45, 0.3), C: pt(1, 1) };
  };
  const W_ = (q) => [q[0] + mid, q[1], q[2] + zl];
  const V = views.filter((v, i) => i % 2 === 0);
  const merit = (q, sd, rad) => {
    let s = 0,
      n = 0;
    for (const v of V)
      for (const u of [0.3, 0.45, 0.6])
        for (const d of [-0.4, 0, 0.4]) {
          const p = W_(
            u < 0.45
              ? q.A.map((c, i) => mix(c, q.B[i], u / 0.45))
              : q.B.map((c, i) => mix(c, q.C[i], (u - 0.45) / 0.55)),
          );
          p[0] += d * rad;
          n++;
          const free = (WL.at(sd, p[2]) - p[0]) * sd;
          if (free < 0 || v.p[2] - p[2] < 10 || !WL.clear(p, v.p)) continue;
          const t = (L.fAt(p[0]) - v.p[2]) / (p[2] - v.p[2]),
            x = v.p[0] + (p[0] - v.p[0]) * t,
            o = ((x - L.mid) * sd) / L.hw;
          s +=
            (TR.low
              ? ss(0.95, 1.15, o) - 0.8 * (1 - ss(0.8, 1.0, o))
              : ss(0.7, 0.9, o) - 0.8 * (1 - ss(0.55, 0.75, o))) *
            (1 - ss(1.4, 1.8, o)) *
            ss(0, 6 * k, free);
        }
    return n ? s / n : 1;
  };
  const hk = (x) => cl(L.topAt(x) / FH, 0.9, 1.1);
  const flank = (sd, base, o) => {
    const rad = o.rad * k * grow * cl(L.hw / (23 * k), 0.92, 1.1);
    let best = null,
      bs = -1e9,
      seen = 0;
    for (const dm of TR.low ? [0, 0.06] : [0, -0.03, 0.03])
      for (const dz of [0, -3])
        for (const ds of TR.low ? [0, 1.5] : [0, -2, 2]) {
          const x = L.mid + sd * (base.m + dm) * L.hw;
          let z = 0;
          for (let j = 0; j < 5; j++) z += L.zAt(L.mid + sd * (L.hw - j * 1.5)) / 5;
          const q = path(
            [x, z],
            base.z0 + dz,
            base.h * grow * hk(x),
            base.push,
            base.side + ds,
            base.carry,
            base.gap,
            1,
            base.tuck,
          );
          const v = merit(q, sd, rad),
            s = v - 0.6 * Math.abs(dm) - 0.01 * Math.abs(dz) - 0.01 * Math.abs(ds);
          if (s > bs) {
            bs = s;
            best = q;
            seen = v;
          }
        }
    return { ...best, ...o, seen, rad };
  };
  if (TR.low) {
    const base = { m: 0.95, z0: 4, h: 30, push: 4, side: 6, carry: 1.5, gap: 3, tuck: 0.5 },
      opt = (sd) => ({ dens: 2.0, clock: 3.1, rad: 11, mirror: sd, grp: 0, core: 0.04 });
    const qa = flank(s1, base, opt(s1)),
      qb = flank(s0, base, opt(s0));
    const q = qb.seen > qa.seen + 0.05 ? qb : qa,
      sd = q.mirror;
    [
      ['A', 2, 1],
      ['B', 4.5, 2],
      ['C', 9.5, 3],
    ].forEach(([n, x, z]) => {
      q[n] = [q[n][0] - sd * x * k, q[n][1], q[n][2] + z * k];
    });
    list.push(q);
  } else {
    list.push(
      flank(
        s1,
        { m: 0.45, z0: 5, h: 24, push: 8, side: 3, carry: 3, gap: 3, tuck: 0.2 },
        { dens: 2.0, clock: 5.3, rad: 20, mirror: -1, grp: 0, core: 0.06, high: 0 },
      ),
    );
    list.push(
      flank(
        s0,
        { m: 0.5, z0: 5, h: 20, push: 8, side: 2, carry: 3, gap: 3, tuck: 0.2 },
        { dens: 1.1, clock: 2, rad: 16, mirror: 1, grp: 0, core: 0.02, ref: 11, high: 0 },
      ),
    );
  }
  const lim = [-1, 1].map((sd) => mid + sd * Math.max(hw * 1.6, Math.min(wall(sd, zl + 10 * k) + 6 * k, hw + 20 * k)));
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const q of list)
    for (const p of [q.A, q.B, q.C]) {
      const w = [p[0] + mid, p[1], p[2] + zl];
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], w[i] - q.rad * 1.4);
        hi[i] = Math.max(hi[i], w[i] + q.rad * 1.4);
      }
    }
  const out = new Float32Array(NP * 16);
  for (const q of list) {
    const ref = (TR.low ? 11 : q.ref || 13.5) * k,
      A = W_(q.A),
      sd = A[0] < mid ? -1 : 1;
    const room = cl((wall(sd, A[2]) - Math.abs(q.A[0])) / q.rad + 0.6, 0.6, 1.2);
    q.fit = cl(Math.pow((ref * grow) / q.rad, 0.8) * (q.grp ? 1 : cl(1 / Math.sqrt(room), 0.9, 1.2)), 0.75, 1.3);
  }
  const SG = L.surge;
  return {
    lo,
    hi,
    list,
    lim,
    s0,
    walls: WL,
    main: MM,
    shared: list
      .filter((q) => !q.grp)
      .map((q) => {
        const A = W_(q.A);
        return {
          x: +A[0].toFixed(2),
          z: +A[2].toFixed(2),
          h: +Math.min(q.C[1], (TR.low ? 0.65 : q.ref ? 0.8 : 1.1) * L.topAt(A[0])).toFixed(2),
          r: +(q.rad * 0.6).toFixed(2),
        };
      }),
    fill(K, cam, t = 0) {
      out.fill(0);
      const L = list
        .map((q) => {
          const mk = Math.min(1.25, Math.max(0.7, Math.pow(Math.max(K.mist, 0.05), 0.3))),
            g = (v) => [mid + v[0], q.A[1] + (v[1] - q.A[1]) * K.mrise * mk, zl + v[2]];
          const A = g(q.A),
            B = g(q.B),
            C = g(q.C),
            M_ = A.map((v, i) => (v + C[i]) / 2);
          return {
            q,
            A,
            ch: C.map((v, i) => v - A[i]),
            pull: B.map((v, i) => (v - M_[i]) / 2),
            d: cam ? (M_[0] - cam[0]) ** 2 + (M_[1] - cam[1]) ** 2 + (M_[2] - cam[2]) ** 2 : 0,
          };
        })
        .sort((a, b) => a.d - b.d);
      L.slice(0, NP).forEach((e, i) => {
        let sw = Math.sin((t / M.loop) * 6.2832 * 2 + e.q.clock);
        const ms = SG ? Math.min(1.5, (K.msurge ?? 0) * (K.solved ?? 0)) : 0;
        if (ms > 0) {
          const x = e.A[0],
            sd = x < mid ? -1 : 1,
            u = (t - 1.0) / M.loop;
          let a = 0;
          for (let j = 0; j < 4; j++)
            a += SG.over(x - (sd > 0 ? 14 : 4) * k, x + (sd > 0 ? 4 : 14) * k, u - (j * 0.4) / M.loop) / 4;
          sw = mix(sw, 1.6 * Math.tanh(1.5 * a), Math.min(1, ms)) * Math.max(1, ms);
        }
        const fit = mix(1, e.q.fit, K.mfit ?? 0);
        out.set(
          [
            ...e.A,
            e.q.dens * gain * fit * (e.q.grp ? K.mbase * (0.9 + 0.25 * sw) : K.mplume * (0.95 + 0.1 * sw)),
            ...e.ch,
            e.q.rad * K.msize * Math.min(1.2, Math.max(0.8, Math.pow(Math.max(K.mist, 0.05), 0.25))) * e.q.mirror,
            ...e.pull,
            e.q.clock,
            e.q.clock * 1.7,
            e.q.grp,
            e.q.high ?? 0,
            e.q.core ?? 0,
          ],
          i * 16,
        );
      });
      return out;
    },
  };
}
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
