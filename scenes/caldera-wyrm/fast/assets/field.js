const ACT = new Uint8Array(8192);
for (let i = 0; i < 8192; i++) ACT[i] = i < 8 ? i : Math.min(27, 8 + Math.floor(Math.log2(i / 8) * 2.5));
export const FCTX = 28 * 2 + 1;

export const NB = [
  [0, -1],
  [-1, -1],
  [1, -1],
  [-2, 0],
  [0, -2],
  [-1, -2],
  [1, -2],
  [-2, -1],
];
const med = (a, b, d) => {
  const lo = a < b ? a : b,
    hi = a < b ? b : a;
  return d >= hi ? lo : d <= lo ? hi : a + b - d;
};
const edge = (a, b, d, m) => (m === 1 || m === 3 ? a + b - d : m === 2 ? (a + b + 1) >> 1 : m === 4 ? a : med(a, b, d));

export function field(C, Q, w, h, P, ctx, j0 = 0, j1 = h, out = null, o = 0, wide = 0, oh = o + w * h) {
  const E = C.enc,
    R = new Int32Array(w + 1),
    S = new Int8Array(w + 1),
    m = P.m,
    sg = !!P.g,
    sh = P.sh || 0,
    runs = !!P.r;
  const W = P.w || [0, 0, 0, 0, 0, 0, 0, 0],
    [w0, w1, w2, w3, w4, w5, w6, w7] = W,
    wa = w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7;
  const fit = m === 3;
  let run = 0,
    armed = false;
  for (let j = j0, k = j0 * w; j < j1; j++) {
    let rl = 0,
      rl2 = 0,
      sl = 0;
    const inner = fit && j > 1;
    for (let i = 0; i < w; i++, k++) {
      let a, b, d;
      if (j > 0) {
        b = Q[k - w];
        if (i > 0) {
          a = Q[k - 1];
          d = Q[k - w - 1];
        } else {
          a = b;
          d = b;
        }
      } else {
        a = i > 0 ? Q[k - 1] : 0;
        b = a;
        d = a;
      }
      let act = (2 * (rl + R[i]) + R[i + 1] + rl2) >> sh;
      if (act === 0 && a !== b) act = 1;
      if (runs && act === 0 && d === a) {
        if (run === 0 && !armed) {
          let n = 0;
          if (E) {
            let q = k,
              ii = i,
              jj = j,
              l1 = rl,
              l2 = rl2;
            const lim = Math.min(w * j1, k + 4096);
            const save = [];
            while (q < lim) {
              if (ii === w) {
                ii = 0;
                jj++;
                l1 = 0;
                l2 = 0;
              }
              let aa, bb, dd;
              if (jj > 0) {
                bb = Q[q - w];
                if (ii > 0) {
                  aa = Q[q - 1];
                  dd = Q[q - w - 1];
                } else {
                  aa = bb;
                  dd = bb;
                }
              } else {
                aa = ii > 0 ? Q[q - 1] : 0;
                bb = aa;
                dd = aa;
              }
              if (aa !== bb || dd !== aa || (2 * (l1 + R[ii]) + R[ii + 1] + l2) >> sh !== 0 || Q[q] !== aa) break;
              save.push(ii, R[ii]);
              R[ii] = 0;
              l2 = l1;
              l1 = 0;
              n++;
              q++;
              ii++;
            }
            for (let z = save.length - 2; z >= 0; z -= 2) R[save[z]] = save[z + 1];
          }
          n = C.u(ctx + 56, n);
          armed = true;
          run = n;
        }
        if (run > 0) {
          run--;
          Q[k] = a;
          rl2 = rl;
          rl = 0;
          R[i] = 0;
          sl = 0;
          S[i] = 0;
          if (out !== null && j === 0 && i === 0) {
            const z = (a << 1) ^ (a >> 31);
            out[o + k] = z & 255;
            if (wide) out[oh + k] = z >> 8;
          }
          continue;
        }
        armed = false;
      }
      let p;
      if (inner && i > 1 && i < w - 1) {
        const u = k - w,
          v = u - w;
        p =
          a +
          ((w0 * b +
            w1 * d +
            w2 * Q[u + 1] +
            w3 * Q[k - 2] +
            w4 * Q[v] +
            w5 * Q[v - 1] +
            w6 * Q[v + 1] +
            w7 * Q[u - 2] -
            wa * a +
            512) >>
            10);
      } else p = edge(a, b, d, m);
      let c = ctx + ACT[act < 8192 ? act : 8191],
        r;
      if (sg) {
        const t = sl + S[i];
        if (t !== 0) c += 28;
        r = C.s(c, E ? (t < 0 ? p - Q[k] : Q[k] - p) : 0);
        if (t < 0) r = -r;
        sl = r > 0 ? 1 : r < 0 ? -1 : 0;
        S[i] = sl;
      } else r = C.s(c, E ? Q[k] - p : 0);
      const q = p + r;
      Q[k] = q;
      rl2 = rl;
      rl = r < 0 ? -r : r;
      R[i] = rl;
      if (out !== null) {
        let e;
        if (i > 0 && j > 0) {
          const lo = a < b ? a : b,
            hi = a < b ? b : a;
          e = q - (d >= hi ? lo : d <= lo ? hi : a + b - d);
        } else e = q - (i > 0 ? a : j > 0 ? b : 0);
        e = (e << 1) ^ (e >> 31);
        out[o + k] = e & 255;
        if (wide) out[oh + k] = e >> 8;
      }
    }
  }
  return Q;
}

export const BK = 12;
export function fieldZ(C, Q, w, h, P, j0 = 0, j1 = h, out = null, o = 0, wide = 0, oh = o + w * h) {
  const E = C.enc,
    m = P.m,
    fit = m === 3,
    W = P.w || [0, 0, 0, 0, 0, 0, 0, 0],
    [w0, w1, w2, w3, w4, w5, w6, w7] = W,
    wa = w0 + w1 + w2 + w3 + w4 + w5 + w6 + w7;
  const nb = (w + 15) >> 4,
    en = new Int32Array(nb + 1),
    B = C.b,
    O = C.o,
    H = C.h;
  for (let j = j0; j < j1; j++) {
    const inner = fit && j > 1;
    let l = en[0];
    for (let bk = 0; bk < nb; bk++) {
      const i0 = bk << 4,
        i1 = i0 + 16 < w ? i0 + 16 : w,
        s = (2 * l + 2 * en[bk] + en[bk + 1]) / 5;
      const c = s === 0 ? 0 : Math.min(11, Math.max(1, Math.floor(Math.log2(s + 2) * 1.1)));
      let ss = 0;
      for (let i = i0, k = j * w + i0; i < i1; i++, k++) {
        let a, b, d;
        if (j > 0) {
          b = Q[k - w];
          if (i > 0) {
            a = Q[k - 1];
            d = Q[k - w - 1];
          } else {
            a = b;
            d = b;
          }
        } else {
          a = i > 0 ? Q[k - 1] : 0;
          b = a;
          d = a;
        }
        let p;
        if (inner && i > 1 && i < w - 1) {
          const u = k - w,
            v = u - w;
          p =
            a +
            ((w0 * b +
              w1 * d +
              w2 * Q[u + 1] +
              w3 * Q[k - 2] +
              w4 * Q[v] +
              w5 * Q[v - 1] +
              w6 * Q[v + 1] +
              w7 * Q[u - 2] -
              wa * a +
              512) >>
              10);
        } else p = edge(a, b, d, m);
        let r;
        if (E) {
          r = Q[k] - p;
          C.z(c, r);
        } else {
          let z = B[O[c]++];
          if (H[c] >= 0) z |= B[H[c]++] << 8;
          r = (z >>> 1) ^ -(z & 1);
          Q[k] = p + r;
        }
        ss += r < 0 ? -r : r;
        if (out !== null) {
          const q = p + r;
          let e;
          if (i > 0 && j > 0) {
            const lo = a < b ? a : b,
              hi = a < b ? b : a;
            e = q - (d >= hi ? lo : d <= lo ? hi : a + b - d);
          } else e = q - (i > 0 ? a : j > 0 ? b : 0);
          e = (e << 1) ^ (e >> 31);
          out[o + k] = e & 255;
          if (wide) out[oh + k] = e >> 8;
        }
      }
      en[bk] = ss;
      l = ss;
    }
  }
  return Q;
}
