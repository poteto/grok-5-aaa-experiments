import { Dec, probs, SLOTS } from './rc.js';

const predict = (p0, p1, da, db, gq) => p1 + Math.round(((p1 - p0) / da) * db - 0.5 * gq * db * (da + db));
const SEGB = Uint8Array.from({ length: 32 }, (_, d) => (d < 3 ? Math.max(0, d - 1) : d < 5 ? 2 : 3));
const RESB = Uint8Array.from({ length: 256 }, (_, v) =>
  v < 2 ? 0 : v < 4 ? 1 : v < 7 ? 2 : v < 11 ? 3 : v < 17 ? 4 : v < 26 ? 5 : v < 40 ? 6 : v < 64 ? 7 : 8,
);
const resB = (v) => RESB[v > 255 ? 255 : v];
const sgn = (v) => (v < 0 ? 0 : v > 0 ? 2 : 1);
const G = 24,
  gc = (v) => (v < 0 ? 0 : v >> 6 >= G ? G - 1 : v >> 6);

export function allocKnots(n, nk) {
  return {
    n,
    b0: new Int32Array(n),
    len: new Int32Array(n),
    off: new Int32Array(n),
    id: new Float32Array(n),
    pos: new Int32Array(nk * 3),
    f: new Int32Array(nk),
    mode: new Uint8Array(nk),
    aer: new Uint8Array(nk),
    cls: new Uint8Array(n),
  };
}

export function codeKnots(C, gq, D, i0, i1, k, id0, E = false, mark = null) {
  const { b0, len, off, id, pos, f, mode, aer } = D;
  const pId = probs(SLOTS * 2),
    pB = probs(SLOTS * 8),
    pEnd = probs(48 * 8 * 4),
    pS = probs(16 * 16 * 4 * 4),
    pM = probs(3 * 16 * 8 * 4);
  const pP = probs(SLOTS * 3 * 12),
    pV = probs(SLOTS * 3 * 4 * 4 * 2),
    pR = probs(SLOTS * 3 * 480 * 5),
    pSg = probs(3 * 4 * 3 * 3 * 4);
  const pA0 = probs(8 * 8 * 4),
    pA = probs(16 * 8 * 4 * 4 * 2);
  const mem = new Float32Array(G * G * G * 4),
    pp = [0, 0, 0],
    pv = [0, 0, 0],
    pd = [0, 0, 0],
    prs = [0, 0, 0];
  let pid = id0 - 1,
    pb = 0,
    pgap = 0,
    pa = 0,
    pdur = 0;
  for (let i = i0; i < i1; i++) {
    const gap = C.uint(pId, pgap ? SLOTS : 0, E ? id[i] - pid - 1 : 0);
    pid += gap + 1;
    id[i] = pid;
    pgap = gap;
    pb += C.int(pB, (gap < 7 ? gap : 7) * SLOTS, b0[i] - pb);
    b0[i] = pb;
    off[i] = k;
    f[k] = pb;
    for (let c = 0; c < 3; c++) {
      const x = c ? pd[0] : pd[c],
        cx = (gap ? 6 : 0) + (x < 8 ? 0 : x < 24 ? 1 : x < 64 ? 2 : x < 160 ? 3 : x < 400 ? 4 : 5);
      const d = C.int(pP, (c * 12 + cx) * SLOTS, pos[k * 3 + c] - pp[c]);
      pp[c] += d;
      pos[k * 3 + c] = pp[c];
      pd[c] = d < 0 ? -d : d;
    }
    pa = C.tree(pA0, (pa * 4 + (pp[1] >> 9 > 3 ? 3 : pp[1] >> 9)) * 8, 3, aer[k]);
    aer[k] = pa;
    if (mark) mark(0);
    const db0 = pdur < 8 ? 0 : pdur < 16 ? 1 : pdur < 26 ? 2 : 3;
    let ps = 0,
      pm = 2,
      pr = 0,
      pda = 0,
      q = 1;
    prs[0] = prs[1] = prs[2] = 0;
    for (; ; q++) {
      const a = k + q,
        y = pos[a * 3 - 2],
        yq = y >> 8 > 7 ? 7 : y >> 8,
        el = f[a - 1] - pb;
      if (q > 1 && C.bit(pEnd, ((el > 47 ? 47 : el) * 8 + yq) * 4 + db0, E && q === len[i] ? 1 : 0)) break;
      const d =
        1 +
        C.tree(
          pS,
          ((ps * 4 + (q < 4 ? q : 0)) * 4 + (el < 6 ? 0 : el < 14 ? 1 : el < 20 ? 2 : 3)) * 16,
          4,
          E ? f[a] - f[a - 1] - 1 : 0,
        );
      f[a] = f[a - 1] + d;
      const md = C.bit(pM, ((pm * 16 + d) * 8 + yq) * 4 + (q < 4 ? q : 0), mode[a - 1]);
      mode[a - 1] = md;
      if (mark) mark(1);
      const o3 = a * 3;
      if (q === 1) {
        const g = 4 * (gc(pp[0]) + G * (gc(pp[1]) + G * gc(pp[2]))),
          have = mem[g + 3] > 0;
        for (let c = 0; c < 3; c++) {
          const near = have && Math.abs(pv[c] - mem[g + c]) < 6 + Math.abs(mem[g + c]) * 0.15;
          const p = Math.round((!have ? pv[c] : near ? 0.5 * (pv[c] + mem[g + c]) : mem[g + c]) * d);
          const dd =
            p +
            C.int(
              pV,
              (((c * 4 + SEGB[d]) * 4 + (have ? 1 + (near ? 1 : 0) : 0)) * 2 + md) * SLOTS,
              E ? pos[o3 + c] - pp[c] - p : 0,
            );
          pos[o3 + c] = pp[c] + dd;
          pv[c] = dd / d;
          mem[g + c] = have ? mem[g + c] * 0.8 + 0.2 * pv[c] : pv[c];
        }
        mem[g + 3] = 1;
        if (mark) mark(2);
      } else {
        const da = ps,
          m4 = md * 2 + pm;
        const sp =
          (Math.abs(pos[o3 - 3] - pos[o3 - 6]) +
            Math.abs(pos[o3 - 2] - pos[o3 - 5]) +
            Math.abs(pos[o3 - 1] - pos[o3 - 4])) /
          da;
        const base = ((SEGB[d] * 3 + (da < 3 ? da - 1 : 2)) * 4 + m4) * 10 + (q === 2 ? 9 : resB(pr));
        let cur = 0,
          cur1 = 0;
        for (let c = 0; c < 3; c++) {
          const cb = c ? resB(((cur * 2) / c) | 0) >> 1 : sp < 15 ? 0 : sp < 40 ? 1 : sp < 80 ? 2 : sp < 120 ? 3 : 4;
          const p = predict(pos[o3 - 6 + c], pos[o3 - 3 + c], da, d, c === 1 && md ? gq : 0);
          const o = ((c * 480 + base) * 5 + cb) * SLOTS,
            r0 = E ? pos[o3 + c] - p : 0;
          let r = 0;
          if (C.bit(pR, o, r0 ? 1 : 0)) {
            const sg = C.bit(pSg, (((c * 4 + m4) * 3 + sgn(prs[c])) * 3 + sgn(cur1)) * 4 + SEGB[d], r0 < 0 ? 1 : 0);
            const mg = C.mag(pR, o, r0 < 0 ? -r0 : r0);
            r = sg ? -mg : mg;
            cur += mg;
          }
          pos[o3 + c] = p + r;
          prs[c] = r;
          cur1 = r;
        }
        pr = cur;
        if (mark) mark(3);
      }
      const av = aer[a - 1];
      const ad = C.tree(pA, (((av * 4 + pda) * 4 + SEGB[d]) * 2 + md) * 16, 4, E ? (aer[a] - av) & 15 : 0);
      const dd = ad > 7 ? ad - 16 : ad;
      aer[a] = av + dd;
      pda = dd < 0 ? 0 : dd === 0 ? 1 : dd === 1 ? 2 : 3;
      if (mark) mark(4);
      ps = d;
      pm = md;
    }
    len[i] = q;
    pdur = f[k + q - 1] - pb;
    mode[k + q - 1] = 0;
    k += q;
  }
  return D;
}

export function decodeChunk(u8, T, c) {
  const [, , ni, nk, id0] = T.rc[c];
  return codeKnots(new Dec(u8), T.gq, allocKnots(ni, nk), 0, ni, 0, id0);
}
export function joinChunks(parts, T) {
  const D = allocKnots(T.count, T.knots);
  let i = 0,
    k = 0;
  parts.forEach((P, c) => {
    const ni = T.rc[c][2],
      nk = T.rc[c][3];
    for (const n of ['b0', 'len', 'id']) D[n].set(P[n], i);
    for (let j = 0; j < ni; j++) D.off[i + j] = P.off[j] + k;
    D.pos.set(P.pos, k * 3);
    for (const n of ['f', 'mode', 'aer']) D[n].set(P[n], k);
    i += ni;
    k += nk;
  });
  return D;
}
