export const AW = 20,
  AH = 14,
  BS = 9,
  TW = AW * BS,
  TH = AH * BS,
  EMAX = 16;

export function atlasLayout(meta) {
  const per = AW * AH,
    [BX, BY, BZ] = meta.bricks,
    dep = (r) => Math.ceil(meta.rigs[r].bricks / per) * BS;
  const f1 = dep(0),
    c0 = f1 + dep(1),
    c1 = c0 + BY,
    env = c1 + BY;
  return {
    fine: [0, f1],
    coarse: [c0, c1],
    env,
    dim: [TW, TH, env + 8],
    ind: [0, BY],
    dir: [2 * BY, 3 * BY],
    vis: [4 * BY, 5 * BY],
    dimB: [TW, TH, 6 * BY],
    BX,
    BY,
    BZ,
  };
}
const plane = TW * TH;
const at = (L, id) => (id % L.BX) + TW * ((id / (L.BX * L.BY)) | 0) + plane * (((id / L.BX) | 0) % L.BY);
const own = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const u8 = (a) => new Uint8Array(a.buffer);

export function expandRig(meta, rig, bytes) {
  const L = atlasLayout(meta),
    { BX, BY, BZ } = L,
    buf = own(bytes);
  const [nb, nc, ncoarse] = new Uint32Array(buf, 0, 4);
  let o = 16;
  const ids = new Uint32Array(buf, o, nb);
  o += nb * 4;
  const mask = new Uint8Array(buf, o, nb * 64);
  o += nb * 64;
  const cells = new Uint8Array(buf, o, nc * 4);
  o += nc * 4;
  const cid = new Uint32Array(buf.slice(o, o + ncoarse * 4));
  o += ncoarse * 4;
  const cval = new Uint8Array(buf, o, ncoarse * 8);
  const NB = BX * BY * BZ,
    fill = new Uint32Array(Uint8Array.from(meta.rigs[rig].fill).buffer);
  const cA = new Uint32Array(plane * BY).fill(fill[0]),
    cB = new Uint32Array(plane * BY).fill(fill[1]),
    ind = new Uint32Array(plane * BY);
  const a8 = u8(cA),
    b8 = u8(cB);
  for (let i = 0; i < ncoarse; i++) {
    const k = at(L, cid[i]) * 4;
    for (let j = 0; j < 4; j++) {
      a8[k + j] = cval[j * ncoarse + i];
      b8[k + j] = cval[(4 + j) * ncoarse + i];
    }
  }
  const dense = new Uint8Array(nb * 512 * 4),
    full = new Uint8Array(nb * 512),
    slot = new Int32Array(NB).fill(-1);
  for (let i = 0, k = 0; i < nb; i++) {
    slot[ids[i]] = i;
    for (let l = 0; l < 512; l++)
      if (mask[i * 64 + (l >> 3)] & (1 << (l & 7))) {
        const d = (i * 512 + l) * 4;
        full[i * 512 + l] = 1;
        for (let j = 0; j < 4; j++) dense[d + j] = cells[j * nc + k];
        k++;
      }
  }
  const Dp = Math.ceil(nb / (AW * AH)) * BS,
    A = new Uint8Array(plane * Dp * 4);
  const S = 12,
    N = S * S * S,
    blk = new Float32Array(N * 4),
    has = new Uint8Array(N),
    tmp = new Float32Array(N * 4),
    todo = new Int32Array(1000),
    mean = new Float32Array(4);
  const nb6 = [1, -1, S, -S, S * S, -S * S],
    inner = new Int32Array(1000);
  for (let z = 0, n = 0; z < 10; z++)
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) inner[n++] = x + 1 + S * (y + 1 + S * (z + 1));
  for (let i = 0; i < nb; i++) {
    const id = ids[i],
      bx = id % BX,
      by = ((id / BX) | 0) % BY,
      bz = (id / (BX * BY)) | 0;
    has.fill(0);
    mean.fill(0);
    let n = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = bx + dx,
            y = by + dy,
            z = bz + dz;
          if (x < 0 || y < 0 || z < 0 || x >= BX || y >= BY || z >= BZ) continue;
          const s = slot[x + BX * (y + BY * z)];
          if (s < 0) continue;
          const z0 = dz < 0 ? 7 : 0,
            z1 = dz > 0 ? 1 : 8,
            y0 = dy < 0 ? 7 : 0,
            y1 = dy > 0 ? 1 : 8,
            x0 = dx < 0 ? 7 : 0,
            x1 = dx > 0 ? 1 : 8;
          for (let lz = z0; lz < z1; lz++)
            for (let ly = y0; ly < y1; ly++)
              for (let lx = x0; lx < x1; lx++) {
                const c = s * 512 + lx + ly * 8 + lz * 64;
                if (!full[c]) continue;
                const t = lx + dx * 8 + 2 + S * (ly + dy * 8 + 2 + S * (lz + dz * 8 + 2));
                has[t] = 1;
                n++;
                for (let j = 0; j < 4; j++) {
                  const v = dense[c * 4 + j];
                  blk[t * 4 + j] = v;
                  mean[j] += v;
                }
              }
        }
    for (let it = 0; it < 3; it++) {
      let k = 0;
      for (let e0 = 0; e0 < 1000; e0++) {
        const t = inner[e0];
        if (has[t]) continue;
        let w = 0,
          p = 0,
          q = 0,
          r = 0,
          u4 = 0;
        for (let e = 0; e < 6; e++) {
          const u = t + nb6[e];
          if (has[u]) {
            w++;
            p += blk[u * 4];
            q += blk[u * 4 + 1];
            r += blk[u * 4 + 2];
            u4 += blk[u * 4 + 3];
          }
        }
        if (w) {
          tmp[t * 4] = p / w;
          tmp[t * 4 + 1] = q / w;
          tmp[t * 4 + 2] = r / w;
          tmp[t * 4 + 3] = u4 / w;
          todo[k++] = t;
        }
      }
      if (!k) break;
      for (let e = 0; e < k; e++) {
        const t = todo[e] * 4;
        has[todo[e]] = 1;
        blk[t] = tmp[t];
        blk[t + 1] = tmp[t + 1];
        blk[t + 2] = tmp[t + 2];
        blk[t + 3] = tmp[t + 3];
      }
    }
    const ck = at(L, id);
    for (let j = 0; j < 4; j++) mean[j] = n ? mean[j] / n : a8[ck * 4 + j];
    const ax = i % AW,
      ay = ((i / AW) | 0) % AH,
      az = (i / (AW * AH)) | 0;
    ind[ck] = (ax | (ay << 8) | (az << 16) | (255 << 24)) >>> 0;
    for (let z = 0; z < BS; z++)
      for (let y = 0; y < BS; y++)
        for (let x = 0; x < BS; x++) {
          const t = x + 2 + S * (y + 2 + S * (z + 2)),
            d = (ax * BS + x + TW * (ay * BS + y) + plane * (az * BS + z)) * 4;
          if (has[t]) for (let j = 0; j < 4; j++) A[d + j] = blk[t * 4 + j] + 0.5;
          else for (let j = 0; j < 4; j++) A[d + j] = mean[j];
        }
  }
  return { A, ind: u8(ind), cA: a8, cB: b8, depth: Dp };
}

const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023,
    v = e === 0 ? m / 16777216 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15);
  return h & 0x8000 ? -v : v;
};

export function expandEnv(bytes) {
  const env = new Uint16Array(own(bytes)),
    out = new Uint8Array(plane * 8 * 4);
  let eo = 0;
  for (let i = 0; i < 12; i++) {
    const l = i % 6,
      m = Math.min(l, 3),
      s = ((i / 6) | 0) * 4 + m,
      x0 = l > 3 ? 32 + (l - 4) * 40 : 0,
      w = l > 3 ? 32 : 128 >> m,
      h = w / 2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = (x0 + x + 1 + TW * y + plane * s) * 4;
        for (let j = 0; j < 3; j++)
          out[d + j] = Math.round(Math.sqrt(Math.min(1, Math.max(0, half(env[eo++]) / EMAX))) * 255);
        out[d + 3] = 255;
      }
    for (let y = 0; y < h; y++) {
      const r = (x0 + TW * y + plane * s) * 4;
      out.copyWithin(r, r + w * 4, r + w * 4 + 4);
      out.copyWithin(r + (w + 1) * 4, r + 4, r + 8);
    }
  }
  return out;
}

export function expandVis(meta, bytes) {
  const L = atlasLayout(meta),
    buf = own(bytes);
  const n = new Uint32Array(buf, 0, 1)[0],
    id = new Uint32Array(buf, 4, n),
    val = new Uint32Array(buf, 4 + n * 4, n * 2);
  const A = new Uint32Array(plane * L.BY).fill(0xffffffff),
    B = new Uint32Array(plane * L.BY).fill(0xffffffff);
  for (let i = 0; i < n; i++) {
    const k = at(L, id[i]);
    A[k] = val[i * 2];
    B[k] = val[i * 2 + 1];
  }
  return [u8(A), u8(B)];
}

export function expandDepth(meta, rig, bytes) {
  const W = meta.sm[0],
    H = meta.rigs[rig].sm[15],
    r = new Uint16Array(own(bytes)),
    d = new Int32Array(W * H),
    out = new Float32Array(W * meta.sm[1]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x,
        p = y ? (x ? d[i - 1] + d[i - W] - d[i - W - 1] : d[i - W]) : x ? d[i - 1] : 0;
      d[i] = (p + r[i]) & 0xffff;
      out[i] = d[i] / 16383.75;
    }
  return out;
}
