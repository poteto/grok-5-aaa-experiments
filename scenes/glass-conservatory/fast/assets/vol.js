import { Dec, probs, SLOTS } from './rc.js';

export function codeVol(C, nb, nk, H, src, E = false) {
  const [nsc, nsf, nd, nc, nfu, nh] = H;
  const oSc = nb,
    oSf = oSc + nsc,
    oM = oSf + nsf * 64,
    oCv = oM + nd * nk,
    oF = oCv + nc,
    oH = oF + nfu * 64;
  const out = E ? src : new Uint8Array(oH + nh * 8);
  const pK = probs(16),
    pM = probs(5 * 5 * 4),
    pC = probs(16 * 32),
    pF = probs(SLOTS * 4 * 16 * 16),
    pH = probs(SLOTS * 8 * 16 * 16);
  const I = (P, o, v) => C.int(P, o * SLOTS, v);
  let pk = 0;
  for (let i = 0; i < nb; i++) {
    pk = C.tree(pK, pk * 4, 2, out[i]);
    out[i] = pk;
  }
  let pc = 0;
  for (let i = 0; i < nsc; i++) {
    pc = C.tree(pC, pc * 16, 4, out[oSc + i]);
    out[oSc + i] = pc;
  }
  const prev = new Int16Array(64);
  const full = (o, hasPrev) => {
    let act = 0;
    for (let v = 0; v < 64; v++) {
      const x = v & 3,
        y = (v >> 2) & 3,
        z = v >> 4;
      let s = 0,
        n = 0,
        lo = 99,
        hi = -1,
        t,
        g = 0;
      if (x) {
        t = out[o + v - 1];
        s += t;
        n++;
        lo = hi = t;
        g += t - prev[v - 1];
      }
      if (y) {
        t = out[o + v - 4];
        s += t;
        n++;
        if (t < lo) lo = t;
        if (t > hi) hi = t;
        g += t - prev[v - 4];
      }
      if (z) {
        t = out[o + v - 16];
        s += t;
        n++;
        if (t < lo) lo = t;
        if (t > hi) hi = t;
        g += t - prev[v - 16];
      }
      const tp = hasPrev ? prev[v] : -1;
      let p, a;
      if (n) {
        if (hasPrev) {
          p = Math.round((s + (tp * n + g) * 0.5) / (n * (1 + 0.5)));
          if (p < 0) p = 0;
          else if (p > 15) p = 15;
          a = Math.min(3, hi - lo + Math.abs(tp - p));
        } else {
          p = ((s * 2 + n) / (2 * n)) | 0;
          a = Math.min(3, hi - lo);
        }
      } else {
        p = hasPrev ? tp : 4;
        a = 0;
      }
      const r = I(
        pF,
        ((n ? 1 : 0) * 2 + (hasPrev ? 1 : 0)) * 256 + a * 64 + Math.min(3, act) * 16 + p,
        E ? out[o + v] - p : 0,
      );
      out[o + v] = p + r;
      act = r < 0 ? -r : r;
    }
  };
  const half = (o, hasPrev) => {
    for (let v = 0; v < 8; v++) {
      let s = 0,
        n = 0,
        lo = 99,
        hi = -1,
        t;
      if (v & 1) {
        t = out[o + v - 1];
        s += t;
        n++;
        lo = hi = t;
      }
      if (v & 2) {
        t = out[o + v - 2];
        s += t;
        n++;
        if (t < lo) lo = t;
        if (t > hi) hi = t;
      }
      if (v & 4) {
        t = out[o + v - 4];
        s += t;
        n++;
        if (t < lo) lo = t;
        if (t > hi) hi = t;
      }
      const tp = prev[v];
      let p;
      if (n) {
        if (hasPrev) {
          s += tp;
          n++;
          if (tp < lo) lo = tp;
          if (tp > hi) hi = tp;
        }
        p = ((s * 2 + n) / (2 * n)) | 0;
      } else p = hasPrev ? tp : 4;
      const a = n > 1 ? Math.min(7, hi - lo) : 0;
      out[o + v] = p + I(pH, ((hasPrev ? 8 : 0) + a) * 16 + p, E ? out[o + v] - p : 0);
    }
  };
  for (let i = 0; i < nsf; i++) full(oSf + i * 64, false);
  const cur = new Int32Array(nd);
  let ci = 0,
    fi = 0,
    hi = 0;
  for (let k = 0; k < nk; k++)
    for (let j = 0; j < nd; j++) {
      const o = oM + k * nd + j,
        a = k ? out[o - nd] : 4,
        b = j ? out[o - 1] : 4;
      out[o] = C.tree(pM, (a * 5 + b) * 4, 2, out[o]);
    }
  const load = (e, want) => {
    const m = e >>> 28,
      p = e & 0xfffffff;
    if (want === 2) {
      if (m === 2) for (let v = 0; v < 64; v++) prev[v] = out[oF + p * 64 + v];
      else if (m === 3)
        for (let v = 0; v < 64; v++) prev[v] = out[oH + p * 8 + ((v >> 1) & 1) + ((v >> 2) & 2) + ((v >> 3) & 4)];
      else prev.fill(p);
    } else {
      if (m === 3) for (let v = 0; v < 8; v++) prev[v] = out[oH + p * 8 + v];
      else if (m === 2)
        for (let v = 0; v < 8; v++) {
          const b = oF + p * 64 + (v & 1) * 2 + (v & 2) * 4 + (v & 4) * 8;
          let s = 0;
          for (let u = 0; u < 8; u++) s += out[b + (u & 1) + (u & 2) * 2 + (u & 4) * 4];
          prev[v] = (s + 4) >> 3;
        }
      else prev.fill(p, 0, 8);
    }
  };
  for (let k = 0; k < nk; k++)
    for (let j = 0; j < nd; j++) {
      const m = out[oM + k * nd + j];
      if (m === 0) {
        const c = k ? 16 + (cur[j] >>> 28 === 0 ? cur[j] & 15 : 0) : 0;
        const v = C.tree(pC, c * 16, 4, out[oCv + ci]);
        out[oCv + ci++] = v;
        cur[j] = v;
      } else if (m === 2) {
        if (k) load(cur[j], 2);
        full(oF + fi * 64, k > 0);
        cur[j] = (2 << 28) | fi++;
      } else if (m === 3) {
        if (k) load(cur[j], 3);
        half(oH + hi * 8, k > 0);
        cur[j] = (3 << 28) | hi++;
      }
    }
  return out;
}
export const decodeVol = (u8, nb, nk, H) => codeVol(new Dec(u8), nb, nk, H, null);
