import { Dec } from './rc.js';
import { field, fieldZ, FCTX } from './field.js';
import { column, CCTX } from './col.js';
import { indices, predictors, positions, attribute, MCTX } from './mesh.js';

export const inflate = async (u8) =>
  new Uint8Array(
    await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
  );

class Out {
  constructor(n) {
    this.b = new Uint8Array(n);
    this.o = 0;
  }
  v(x) {
    const b = this.b;
    while (x >= 128) {
      b[this.o++] = (x & 127) | 128;
      x >>>= 7;
    }
    b[this.o++] = x;
  }
}
const zz = (e) => (e << 1) ^ (e >> 31);

export function putCol(out, o, A, n, fmt) {
  switch (fmt) {
    case 'u8':
      for (let i = 0; i < n; i++) out[o + i] = A[i];
      return n;
    case 'i16':
      for (let i = 0; i < n; i++) {
        out[o + 2 * i] = A[i] & 255;
        out[o + 2 * i + 1] = (A[i] >> 8) & 255;
      }
      return 2 * n;
    case 's16': {
      let p = 0;
      for (let i = 0; i < n; i++) {
        const d = A[i] - p;
        p = A[i];
        out[o + i] = d & 255;
        out[o + n + i] = (d >> 8) & 255;
      }
      return 2 * n;
    }
  }
  throw new Error('diet: ' + fmt);
}

function putLine(out, o, Q, n) {
  let v = 0;
  for (let k = 0; k < n; k++) {
    const z = zz(Q[k] - v);
    v = Q[k];
    out[o + k] = z & 255;
    out[o + n + k] = z >> 8;
  }
}

export function meshSet(C, D, ctx, src) {
  const st = { acc: 0 },
    res = [];
  for (let m = 0; m < D.l.length; m += 2) {
    const nv = D.l[m],
      ni = D.l[m + 1],
      s = src ? src[m >> 1] : null;
    const I = indices(C, s ? s.I : new Int32Array(ni), nv, ctx),
      P = predictors(I, nv);
    const pos = s ? s.pos : [new Int32Array(nv), new Int32Array(nv), new Int32Array(nv)];
    positions(C, pos, P, nv, ctx, D.pm, st);
    const at = [];
    for (let c = 0; c < D.na; c++) {
      const A = s ? s.at[c] : new Int32Array(nv);
      if (D.am[c] >= 0) attribute(C, A, P, nv, ctx, c, D.am[c]);
      at.push(A);
    }
    if (!s) res.push({ nv, ni, I, pos, at });
  }
  return res;
}

function putIdx(R, out, oi, ox, wide) {
  const dv = new DataView(out.buffer);
  for (const { I, ni } of R) {
    let top = 0;
    for (let k = 0; k < ni; k++) {
      const v = I[k],
        r = v === top ? (top++, 0) : top - v;
      if (r < 255) out[oi++] = r;
      else {
        out[oi++] = 255;
        if (wide) {
          dv.setUint32(ox, r, true);
          ox += 4;
        } else {
          dv.setUint16(ox, r, true);
          ox += 2;
        }
      }
    }
  }
}

function putMeshes(D, R, out) {
  const NV = D.nv,
    off = D.off;
  if (D.kind === 'loose') {
    let v0 = 0;
    for (const m of R) {
      for (let c = 0; c < 3; c++) {
        let p = 0;
        const Q = m.pos[c],
          o = off[c];
        for (let i = 0; i < m.nv; i++) {
          const z = zz(Q[i] - p);
          p = Q[i];
          out[o + v0 + i] = z & 255;
          out[o + NV + v0 + i] = z >> 8;
        }
      }
      for (let c = 0; c < 3; c++) {
        const A = m.at[c],
          o = off[3 + c] + v0;
        for (let i = 0; i < m.nv; i++) out[o + i] = A[i];
      }
      v0 += m.nv;
    }
    putIdx(R, out, off[6], off[7], true);
  } else if (D.kind === 'basalt') {
    let v0 = 0;
    const p = [0, 0, 0];
    for (const m of R) {
      for (let c = 0; c < 3; c++) {
        const Q = m.pos[c],
          o = off[c];
        for (let i = 0; i < m.nv; i++) {
          const d = Q[i] - p[c];
          p[c] = Q[i];
          out[o + v0 + i] = d & 255;
          out[o + NV + v0 + i] = (d >> 8) & 255;
        }
      }
      for (let c = 0; c < D.na; c++) {
        const A = m.at[c],
          o = off[3] + c * NV + v0;
        for (let i = 0; i < m.nv; i++) out[o + i] = A[i];
      }
      v0 += m.nv;
    }
    putIdx(R, out, off[4], off[5], true);
  } else if (D.kind === 'rocks') {
    for (let c = 0; c < 3; c++) {
      const Q = new Int32Array(NV);
      let v0 = 0;
      for (const m of R) {
        Q.set(m.pos[c], v0);
        v0 += m.nv;
      }
      if (v0 < NV) Q.fill(Q[v0 - 1], v0);
      putLine(out, off[c], Q, NV);
    }
    let v0 = 0;
    for (const m of R) {
      for (let c = 0; c < 4; c++) {
        const A = m.at[c],
          o = off[3 + c] + v0;
        for (let i = 0; i < m.nv; i++) out[o + i] = A[i];
      }
      v0 += m.nv;
    }
    putIdx(R, out, off[7], off[8], false);
  }
}

export function body(C, D, ctx, s) {
  const { n, ni } = D,
    I = indices(C, s ? s.I : new Int32Array(ni), n, ctx),
    P = predictors(I, n);
  const pos = s ? s.pos : [new Int32Array(n), new Int32Array(n), new Int32Array(n)];
  positions(C, pos, P, n, ctx, 0, { acc: 0 });
  const cols = [];
  for (let c = 0; c < 21; c++) {
    const A = s ? s.cols[c] : new Int32Array(n);
    attribute(C, A, P, n, ctx, c, D.am[c]);
    cols.push(A);
  }
  return { I, pos, cols };
}
function putBody(D, B, W) {
  const { n, ni } = D,
    { I, pos, cols } = B,
    out = W.b;
  for (let i = 0, next = 0; i < ni; i++) {
    const d = next - I[i];
    W.v(d);
    if (d === 0) next++;
  }
  const lo = W.o,
    hi = lo + n * 3;
  W.o += n * 6;
  for (let i = 0; i < n; i++) {
    out[W.o++] = 0;
    for (let k = 0; k < 3; k++) {
      const z = zz(pos[k][i] - (i ? pos[k][i - 1] : 0));
      out[lo + k * n + i] = z & 255;
      out[hi + k * n + i] = z >> 8;
    }
  }
  for (const A of cols) {
    let p = 0;
    for (let i = 0; i < n; i++) {
      out[W.o++] = (A[i] - p) & 255;
      p = A[i];
    }
  }
}

export function cragTable(C, nc, ctx, s) {
  const cnt = s ? s.cnt : new Int32Array(nc),
    own = s ? s.own : new Int32Array(nc),
    par = s ? s.par : new Int32Array(nc),
    E = C.enc;
  let po = 0,
    pp = 0;
  for (let i = 0; i < nc; i++) {
    cnt[i] = 3 * C.u(ctx, E ? cnt[i] / 3 : 0);
    own[i] = po + C.s(ctx + 1, E ? own[i] - po : 0);
    po = own[i];
    par[i] = pp + C.s(ctx + 2, E ? par[i] - pp : 0);
    pp = par[i];
  }
  return { cnt, own, par };
}

export async function readHead(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength),
    total = dv.getUint32(4, true),
    ml = dv.getUint32(8, true),
    cl = dv.getUint32(12, true);
  const meta = await inflate(u8.subarray(16, 16 + ml)),
    jl = new DataView(meta.buffer).getUint32(0, true);
  const J = JSON.parse(new TextDecoder().decode(meta.subarray(4, 4 + jl)));
  return { total, ml, cl, meta, jl, J };
}

export async function chunksOf(buf) {
  const u8 = new Uint8Array(buf),
    { total, ml, J } = await readHead(u8);
  if (!J.ch) return null;
  let o = 16 + ml;
  const list = J.ch.map(([n, ...w]) => {
    const r = { o, n, w };
    o += n;
    return r;
  });
  return { total, list };
}

export async function decodeChunk(u8) {
  const { total, ml, cl, meta, jl, J } = await readHead(u8);
  const C = new Dec(meta.subarray(4 + jl), u8.subarray(16 + ml, 16 + ml + cl));
  const side = u8.length > 16 + ml + cl ? await inflate(u8.subarray(16 + ml + cl)) : null;
  const W = new Out(total),
    out = W.b;
  let so = 0,
    ctx = 0;
  const keep = {};
  for (const op of J.ops) {
    switch (op[0]) {
      case 'b':
        out.set(side.subarray(so, so + op[1]), W.o);
        so += op[1];
        W.o += op[1];
        break;
      case 'z':
        W.o += op[1];
        break;
      case 'f':
      case 'g': {
        const [, w, h, fmt, P, j0, j1, bk] = op,
          N = w * h,
          wide = fmt === 'p16' ? 1 : 0;
        const strip = j0 !== undefined && j0 !== null,
          r0 = strip ? j0 : 0,
          r1 = strip ? j1 : h,
          Q = new Int32Array(r1 * w);
        if (r0 > 0)
          for (let i = 0, n = 2 * w, k = (r0 - 2) * w; i < n; i++) Q[k + i] = side[so + i] | (side[so + n + i] << 8);
        if (r0 > 0) so += 4 * w;
        const at = strip ? W.o - r0 * w : W.o,
          ah = strip ? W.o + (r1 - 2 * r0) * w : W.o + N;
        if (op[0] === 'f') {
          field(C, Q, w, h, P, ctx, r0, r1, out, at, wide, ah);
          ctx += FCTX;
        } else {
          const O = new Int32Array(bk.length),
            H = new Int32Array(bk.length);
          for (let c = 0; c < bk.length; c++) {
            const n = bk[c];
            O[c] = so;
            if (n < 0) {
              H[c] = so - n;
              so -= 2 * n;
            } else {
              H[c] = -1;
              so += n;
            }
          }
          fieldZ({ enc: false, b: side, o: O, h: H }, Q, w, h, P, r0, r1, out, at, wide, ah);
        }
        W.o += strip ? (r1 - r0) * w * (wide + 1) : (N * (wide + 1) + 3) & ~3;
        break;
      }
      case 'c': {
        const [, n, fmt, mode, id, ref] = op;
        const A = column(C, new Int32Array(n), n, mode, ctx, ref !== undefined ? keep[ref] : null);
        ctx += CCTX;
        if (id !== undefined && id !== null) keep[id] = A;
        W.o += putCol(out, W.o, A, n, fmt);
        break;
      }
      case 'm': {
        const D = op[1];
        putMeshes(D, meshSet(C, D, ctx, null), out);
        ctx += MCTX;
        W.o = D.end;
        break;
      }
      case 'body':
        putBody(op[1], body(C, op[1], ctx, null), W);
        ctx += MCTX;
        break;
      case 'cragp': {
        const D = op[1],
          { crag, CRAG_CTX } = await import('./crag.js'),
          T = cragTable(C, D.nc, ctx, null);
        ctx += 3 + CRAG_CTX;
        const of = new Uint8Array(D.nc),
          whole = new Uint8Array(D.ng + 2).fill(1);
        for (let i = 0, c = 0; i < D.of.length; i += 2) {
          of.fill(D.of[i], c, c + D.of[i + 1]);
          c += D.of[i + 1];
        }
        for (const g of D.cut) whole[g] = 0;
        const [n0, n1, n2] = D.n,
          S = {
            idx: out.subarray(W.o, W.o + n0),
            refs: out.subarray(W.o + n0, W.o + n0 + n1),
            locs: out.subarray(W.o + n0 + n1, W.o + n0 + n1 + n2),
          };
        crag(C, { nv: D.nv, nc: D.nc, ni: D.ni, ng: D.ng, ...T, part: { of, id: D.id, top: D.top, whole } }, S, null);
        W.o += n0 + n1 + n2;
        break;
      }
      default:
        throw new Error('diet: unknown op ' + op[0]);
    }
  }
  return out;
}

export function place(out, w, b) {
  let o = 0;
  for (let i = 0; i < w.length; i += 2) {
    out.set(b.subarray(o, o + w[i + 1]), w[i]);
    o += w[i + 1];
  }
}

export async function decode(buf) {
  const u8 = new Uint8Array(buf),
    ch = await chunksOf(buf);
  if (!ch) return (await decodeChunk(u8)).buffer;
  const out = new Uint8Array(ch.total);
  for (const c of ch.list) place(out, c.w, await decodeChunk(u8.subarray(c.o, c.o + c.n)));
  return out.buffer;
}
