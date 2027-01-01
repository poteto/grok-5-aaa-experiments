import * as __ll from '../lod/land/index.js';
import { norm } from '../engine/math.js';
const MAIN = 7168;
const popc = (m) => {
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
};
const len = (a) => Math.hypot(...a);
export function makePatches(g, W, ground, H = ground) {
  const dev = g.d;
  const PG = 32,
    SB = 8,
    NS = PG / SB,
    W1 = PG + 1,
    idx = new Uint16Array(PG * PG * 18);
  const quad = (k, i, j, o, flip) => {
    const a = j * W1 + i + o,
      b = a + 1,
      c = a + W1,
      d = c + 1;
    idx.set(flip ? [a, c, d, a, d, b] : [a, c, b, b, c, d], k);
    return k + 6;
  };
  let k = 0;
  for (const fl of [0, 1]) for (let j = 0; j < PG; j++) for (let i = 0; i < PG; i++) k = quad(k, i, j, 0, fl);
  const sub0 = k;
  for (let j = 0; j < SB; j++) for (let i = 0; i < SB; i++) k = quad(k, i, j, 0, 0);
  for (let j = 0; j < SB; j++) for (let i = 0; i < SB; i++) k = quad(k, i, j, 0, 1);
  const FULL = PG * PG * 6,
    PART = SB * SB * 6,
    IB = g.buf(k * 2, GPUBufferUsage.INDEX, idx.subarray(0, k));
  const MAXP = 131072,
    patchData = new Float32Array(MAXP * 4),
    PB = g.sbo(MAXP * 16);
  const memo = new Map();
  const choice = (x, z, q) => {
    const key = (Math.log2(q * 4) * 16384 + Math.floor(x / q / PG)) * 16384 + Math.floor(z / q / PG);
    let m = memo.get(key);
    if (m !== undefined) return m;
    m = 0;
    const st = 2,
      R = PG / st,
      V = new Float32Array((R + 1) * (R + 1)),
      r = R + 1;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) V[j * r + i] = H(x + i * st * q, z + j * st * q);
    const bs = SB / st;
    for (let bj = 0; bj < NS; bj++)
      for (let bi = 0; bi < NS; bi++) {
        let v = 0;
        for (let j = bj * bs; j < bj * bs + bs; j++)
          for (let i = bi * bs; i < bi * bs + bs; i++) {
            const o = j * r + i,
              ad = Math.abs(V[o] - V[o + r + 1]),
              bc = Math.abs(V[o + 1] - V[o + r]);
            v += bc - ad;
          }
        if (v > 0) m |= 1 << (bj * NS + bi);
      }
    if (memo.size > 20000) memo.clear();
    memo.set(key, m);
    return m;
  };
  const lists = [[], [], [], []],
    NBIN = 16,
    NV = 4,
    bins = Array.from({ length: NBIN * NV * 4 }, () => []),
    runs = [];
  let bedBin = -1,
    cls = null;
  const binOf = (d) => Math.min(NBIN - 1, Math.max(0, Math.floor(Math.log2(d / 16 + 1) * 1.4)));
  const edge = Float64Array.from({ length: NBIN }, (_, i) => (2 ** (i / 1.4) - 1) * 16);
  const binFast = (d) => {
    let i = 0;
    while (i < NBIN - 1 && d >= edge[i + 1]) i++;
    return (i > 0 && d < edge[i] * 1.0001) || (i < NBIN - 1 && d > edge[i + 1] * 0.9999) || d !== d ? binOf(d) : i;
  };
  const used = [];
  const MM = 64,
    mmLo = new Float32Array(MM * MM).fill(1e9),
    mmHi = new Float32Array(MM * MM).fill(-1e9);
  for (let c = 0; c < W.n * W.n; c++) {
    const k = Math.floor((((c / W.n) | 0) * MM) / W.n) * MM + Math.floor(((c % W.n) * MM) / W.n);
    mmLo[k] = Math.min(mmLo[k], W.h[c] - 30);
    mmHi[k] = Math.max(mmHi[k], W.h[c] + 30);
  }
  let RANGE = 128;
  let nodes = 0;
  const nodeAt = (x, z, s) => {
    let lo = -900,
      hi = 3500;
    nodes++;
    if (x >= -MAIN / 2 && z >= -MAIN / 2 && x + s <= MAIN / 2 && z + s <= MAIN / 2 && s <= MAIN / 8) {
      const cs = MAIN / MM;
      const i0 = Math.floor((x + MAIN / 2) / cs),
        i1 = Math.min(MM - 1, Math.floor((x + s + MAIN / 2 - 1e-3) / cs)),
        j0 = Math.floor((z + MAIN / 2) / cs),
        j1 = Math.min(MM - 1, Math.floor((z + s + MAIN / 2 - 1e-3) / cs));
      lo = 1e9;
      hi = -1e9;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          lo = Math.min(lo, mmLo[j * MM + i]);
          hi = Math.max(hi, mmHi[j * MM + i]);
        }
    }
    return {
      x,
      z,
      s,
      lo,
      hi,
      R: Math.hypot(s * 0.71, (hi - lo) / 2),
      m: -1,
      kids: null,
      cx: x + s / 2,
      cy: (lo + hi) / 2,
      cz: z + s / 2,
    };
  };
  let top = nodeAt(-32768, -32768, 65536);
  function selectPatches(cam, tiles) {
    if (nodes > 60000) {
      nodes = 0;
      top = nodeAt(-32768, -32768, 65536);
    }
    let np = 0;
    for (const l of lists) l.length = 0;
    __ll.begin(cam, RANGE);
    const e = cam.eye,
      f = cam.f;
    const cr = norm(cam.r),
      cu = norm(cam.u);
    const tx = len(cam.r) * 1.05,
      ty = len(cam.u) * 1.05;
    const sx = Math.hypot(1, tx),
      sy = Math.hypot(1, ty);
    const alt = Math.max(0, e[1] - ground(e[0], e[2]));
    const qmin = Math.max(0.25, 2 ** Math.floor(Math.log2(Math.max(alt - 20, 1) / RANGE)));
    const ex = e[0],
      ey = e[1],
      ez = e[2],
      fx = f[0],
      fy = f[1],
      fz = f[2],
      rx = cr[0],
      ry = cr[1],
      rz = cr[2],
      ux = cu[0],
      uy = cu[1],
      uz = cu[2];
    const vis = (x, z, s, lo, hi, R = Math.hypot(s * 0.71, (hi - lo) / 2)) => {
      const cx = x + s / 2 - ex,
        cy = (lo + hi) / 2 - ey,
        cz = z + s / 2 - ez;
      const zc = cx * fx + cy * fy + cz * fz;
      if (zc < -R) return false;
      if (Math.abs(cx * rx + cy * ry + cz * rz) - zc * tx > R * sx) return false;
      if (Math.abs(cx * ux + cy * uy + cz * uz) - zc * ty > R * sy) return false;
      return true;
    };
    const rec = (N) => {
      const x = N.x,
        z = N.z,
        s = N.s,
        R = N.R,
        cx = N.cx - ex,
        cy = N.cy - ey,
        cz = N.cz - ez,
        zc = cx * fx + cy * fy + cz * fz;
      if (
        zc < -R ||
        Math.abs(cx * rx + cy * ry + cz * rz) - zc * tx > R * sx ||
        Math.abs(cx * ux + cy * uy + cz * uz) - zc * ty > R * sy
      )
        return;
      const dx = Math.max(0, x - ex, ex - x - s),
        dz = Math.max(0, z - ez, ez - z - s);
      const d = Math.max(dx, dz),
        q = s / PG;
      if (q > qmin && d < q * 0.5 * RANGE) {
        const h = s / 2,
          K = N.kids || (N.kids = [nodeAt(x, z, h), nodeAt(x + h, z, h), nodeAt(x, z + h, h), nodeAt(x + h, z + h, h)]);
        rec(K[0]);
        rec(K[1]);
        rec(K[2]);
        rec(K[3]);
        return;
      }
      if (np < 7900) {
        np++;
        const m = N.m >= 0 ? N.m : (N.m = Math.abs(x) < 4000 && Math.abs(z) < 4000 && q <= 16 ? choice(x, z, q) : 0);
        if (
          __ll.take(
            x,
            z,
            q,
            m === 0 || m === 0xffff || lists[2].length + lists[3].length <= 16 * 3 * 1200
              ? m
              : popc(m) > 8
                ? 0xffff
                : 0,
            lists,
            cls,
          )
        )
          return;
        if (m === 0) lists[0].push(x, z, q);
        else if (m === 0xffff || lists[2].length + lists[3].length > 16 * 3 * 1200)
          lists[m === 0xffff || popc(m) > 8 ? 1 : 0].push(x, z, q);
        else
          for (let b = 0; b < 16; b++)
            lists[2 + ((m >> b) & 1)].push(x + (b % NS) * SB * q, z + ((b / NS) | 0) * SB * q, q);
      }
    };
    rec(top);
    const add = (l, x, z, q, v) => {
      const w = q * (l < 2 ? PG : SB),
        d = Math.max(x - ex, ex - x - w, z - ez, ez - z - w, 0),
        k = (binFast(d) * NV + v + 1) * 4 + l,
        L = bins[k];
      if (!L.length) used.push(k);
      L.push(x, z, q);
    };
    let spare = MAXP - 256 - lists.reduce((a, L) => a + L.length / 3, 0);
    for (let l = 0; l < 4; l++) {
      const L = lists[l],
        h = l < 2 ? PG : SB;
      for (let i = 0; i < L.length; i += 3) {
        const x = L[i],
          z = L[i + 1],
          q = L[i + 2],
          w = q * h;
        if (!cls) {
          add(l, x, z, q, -1);
          continue;
        }
        const need = cls.need(x, z, w, q);
        if (l < 2 && need && spare > 16) {
          spare -= 16;
          const t = q * SB;
          for (let b = 0; b < 16; b++) {
            const X = x + (b % NS) * t,
              Z = z + ((b / NS) | 0) * t;
            add(l + 2, X, Z, q, cls.pick(cls.need(X, Z, t, q)));
          }
        } else add(l, x, z, q, cls.pick(need));
      }
    }
    bedBin =
      tiles &&
      tiles.length &&
      vis(tiles[0][0] - 40, tiles[0][1] - 40, 80, W.perch.position[1] - 30, W.perch.position[1] + 30)
        ? Math.max(0, binOf(Math.max(Math.abs(e[0] - tiles[0][0]) - 80, Math.abs(e[2] - tiles[0][2]) - 80, 0)) - 1)
        : -1;
    let n = 0;
    runs.length = 0;
    if (bedBin >= 0 && !bins[bedBin * NV * 4].length) used.push(bedBin * NV * 4);
    used.sort((a, b) => a - b);
    for (let u = 0; u < used.length; u++) {
      const k = used[u],
        L = bins[k],
        s0 = n,
        l = k & 3,
        v = ((k >> 2) % NV) - 1;
      if (k === bedBin * NV * 4)
        for (const t of tiles) {
          patchData.set(t, n++ * 4);
          np++;
        }
      for (let i = 0; i < L.length; i += 3) {
        const o = n++ * 4;
        patchData[o] = L[i];
        patchData[o + 1] = L[i + 1];
        patchData[o + 2] = L[i + 2];
        patchData[o + 3] = RANGE;
      }
      L.length = 0;
      if (n === s0) continue;
      const r = runs.length;
      if (r && runs[r - 4] === l && runs[r - 1] === v) runs[r - 2] += n - s0;
      else runs.push(l, s0, n - s0, v);
    }
    used.length = 0;
    n = __ll.emit(patchData, n, MAXP);
    dev.queue.writeBuffer(PB, 0, patchData, 0, n * 4);
    return np;
  }
  const RG = [
    [FULL, 0],
    [FULL, FULL],
    [PART, sub0],
    [PART, sub0 + PART],
  ];
  return {
    PG,
    IB,
    PB,
    count: FULL,
    select(cam, r, tiles) {
      RANGE = r;
      return selectPatches(cam, tiles);
    },
    classify(c) {
      cls = c;
    },
    draw(rp, use) {
      rp.setIndexBuffer(IB, 'uint16');
      let cur = -2;
      for (let r = 0; r < runs.length; r += 4) {
        const R = RG[runs[r]];
        if (use && runs[r + 3] !== cur) use(rp, (cur = runs[r + 3]));
        rp.drawIndexed(R[0], runs[r + 2], R[1], 0, runs[r + 1]);
      }
      __ll.draw(rp, use, PART, sub0);
    },
    dispose() {
      IB.destroy();
      PB.destroy();
    },
  };
}
