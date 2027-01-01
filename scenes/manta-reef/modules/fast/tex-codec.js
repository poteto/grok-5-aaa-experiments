export const PAD = 3;
export const CAUSAL = [
  [-1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [-2, 0],
  [0, -2],
  [2, -1],
  [-2, -1],
  [-1, -2],
  [1, -2],
  [3, -1],
  [0, -3],
  [2, -2],
  [-2, -2],
];
export const NCTX = 12,
  NSYM = 1024;
export const AQ = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) AQ[i] = Math.min(NCTX - 1, Math.floor(Math.log2(1 + i) * 1.6));

export function arena(n, w, h) {
  const st = w + 2 * PAD,
    ps = st * (h + 2 * PAD);
  return { w, h, st, ps, n, buf: new Int16Array(ps * n), org: PAD * st + PAD };
}
export function fillPad(A, k, wrap) {
  const { w, h, st, buf } = A,
    o = k * A.ps + A.org;
  for (let y = 0; y < h; y++) {
    const r = o + y * st;
    for (let i = 1; i <= PAD; i++) {
      buf[r - i] = wrap ? buf[r + w - i] : buf[r];
      buf[r + w - 1 + i] = wrap ? buf[r + i - 1] : buf[r + w - 1];
    }
  }
  for (let i = 1; i <= PAD; i++) {
    const t = o + (wrap ? h - i : 0) * st - PAD,
      b = o + (wrap ? i - 1 : h - 1) * st - PAD;
    buf.copyWithin(o - i * st - PAD, t, t + st);
    buf.copyWithin(o + (h - 1 + i) * st - PAD, b, b + st);
  }
}

export function prepass(A, d, pre) {
  const { w, h, st, buf } = A,
    o = d.k * A.ps + A.org,
    T = d.t || [],
    bias = d.b + 512;
  if (!T.length) {
    pre.fill(bias);
    return pre;
  }
  const n = T.length >> 2,
    O = [],
    Wt = [];
  for (let t = 0; t < n; t++) {
    O.push(o + (T[4 * t] - d.k) * A.ps + T[4 * t + 2] * st + T[4 * t + 1]);
    Wt.push(T[4 * t + 3]);
  }
  while (O.length & 3) {
    O.push(o);
    Wt.push(0);
  }
  for (let y = 0, j = 0; y < h; y++, j += w) {
    const r = y * st;
    for (let t = 0; t < O.length; t += 4) {
      const a = O[t] + r,
        b = O[t + 1] + r,
        c = O[t + 2] + r,
        e = O[t + 3] + r,
        wa = Wt[t],
        wb = Wt[t + 1],
        wc = Wt[t + 2],
        we = Wt[t + 3];
      if (t === 0)
        for (let x = 0; x < w; x++)
          pre[j + x] = (bias + wa * buf[a + x] + wb * buf[b + x] + wc * buf[c + x] + we * buf[e + x]) | 0;
      else
        for (let x = 0; x < w; x++)
          pre[j + x] = (pre[j + x] + wa * buf[a + x] + wb * buf[b + x] + wc * buf[c + x] + we * buf[e + x]) | 0;
    }
  }
  return pre;
}

export function scratch(w, h) {
  return {
    pre: new Int32Array(w * h),
    R: new Int16Array(w * h),
    M: new Uint16Array(w * h + 2 * w + 8),
    tab: new Int32Array(NCTX * 2048),
    val: new Int16Array(NSYM),
    mag: new Uint16Array(NSYM),
  };
}

export function symTables(d, S) {
  const q = d.q || 1;
  for (let z = 0; z < NSYM; z++) {
    const m = (z + 1) >> 1,
      e = z & 1 ? m : -m;
    S.val[z] = d.mod ? ((e % d.mod) + d.mod) % d.mod : e * q;
    S.mag[z] = Math.min(m, 255);
  }
}

function buildTables(F, tab) {
  for (let c = 0; c < NCTX; c++) {
    const f = F[c];
    if (!f) continue;
    let s = c << 11;
    for (let i = 0; i < f.length; i += 2) {
      const z = f[i],
        n = f[i + 1],
        base = z | ((n - 1) << 10);
      for (let k = 0; k < n; k++) tab[s + k] = base | (k << 21);
      s += n;
    }
  }
}

function residuals(w, h, aw, U, pos, S) {
  const { R, M, tab, val, mag } = S,
    mo = w + 4,
    H = (w * h) >> 1;
  M.fill(0, 0, mo);
  M.fill(0, mo + H - mo, mo + H);
  let x = (U[pos] | (U[pos + 1] << 16)) >>> 0,
    y = (U[pos + 2] | (U[pos + 3] << 16)) >>> 0;
  pos += 4;
  for (let i = 0; i < H; i++) {
    const e = i + mo,
      g = e + H;
    let a = ((M[e - 1] + M[e - w] + M[e - w + 1] + M[e - w - 1]) * aw) >> 4;
    let a2 = ((M[g - 1] + M[g - w] + M[g - w + 1] + M[g - w - 1]) * aw) >> 4;
    if (a > 4095) a = 4095;
    if (a2 > 4095) a2 = 4095;
    const t = tab[(AQ[a] << 11) | (x & 2047)],
      t2 = tab[(AQ[a2] << 11) | (y & 2047)];
    x = (Math.imul(((t >>> 10) & 2047) + 1, x >>> 11) + (t >>> 21)) >>> 0;
    y = (Math.imul(((t2 >>> 10) & 2047) + 1, y >>> 11) + (t2 >>> 21)) >>> 0;
    if (x < 65536) x = ((x << 16) | U[pos++]) >>> 0;
    if (y < 65536) y = ((y << 16) | U[pos++]) >>> 0;
    const z = t & 1023,
      z2 = t2 & 1023;
    M[e] = mag[z];
    R[i] = val[z];
    M[g] = mag[z2];
    R[i + H] = val[z2];
  }
  return pos;
}

function rmed0(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const U = b[i - st],
          Q = b[i - st - 1],
          L = L0,
          mx = L > U ? L : U,
          mn = L > U ? U : L;
        let v = (Q >= mx ? mn : Q <= mn ? mx : L + U - Q) + R[j];
        v = v < 0 ? 0 : v > hi ? hi : v;
        b[i] = L0 = v;
      }
      {
        const U = b[k - st],
          Q = b[k - st - 1],
          L = L1,
          mx = L > U ? L : U,
          mn = L > U ? U : L;
        let v = (Q >= mx ? mn : Q <= mn ? mx : L + U - Q) + R[jj];
        v = v < 0 ? 0 : v > hi ? hi : v;
        b[k] = L1 = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}
function rmed1(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const U = b[i - st],
          Q = b[i - st - 1],
          L = L0,
          mx = L > U ? L : U,
          mn = L > U ? U : L;
        let v = (Q >= mx ? mn : Q <= mn ? mx : L + U - Q) + R[j];
        v &= mod;
        b[i] = L0 = v;
      }
      {
        const U = b[k - st],
          Q = b[k - st - 1],
          L = L1,
          mx = L > U ? L : U,
          mn = L > U ? U : L;
        let v = (Q >= mx ? mn : Q <= mn ? mx : L + U - Q) + R[jj];
        v &= mod;
        b[k] = L1 = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}
function rlin0(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  const c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    c3 = c[3],
    c4 = c[4],
    c5 = c[5];
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init,
      W0 = L0,
      W1 = L1;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const u = i - st;
        let p = ((pre[j] + c1 * b[u] + c2 * b[u - 1] + c3 * b[u + 1] + c5 * b[u - st] + c4 * W0 + c0 * L0) | 0) >> 10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[j];
        v = v < 0 ? 0 : v > hi ? hi : v;
        W0 = L0;
        L0 = v;
        b[i] = v;
      }
      {
        const u = k - st;
        let p = ((pre[jj] + c1 * b[u] + c2 * b[u - 1] + c3 * b[u + 1] + c5 * b[u - st] + c4 * W1 + c0 * L1) | 0) >> 10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[jj];
        v = v < 0 ? 0 : v > hi ? hi : v;
        W1 = L1;
        L1 = v;
        b[k] = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}
function rlin1(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  const c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    c3 = c[3],
    c4 = c[4],
    c5 = c[5];
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init,
      W0 = L0,
      W1 = L1;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const u = i - st;
        let p = ((pre[j] + c1 * b[u] + c2 * b[u - 1] + c3 * b[u + 1] + c5 * b[u - st] + c4 * W0 + c0 * L0) | 0) >> 10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[j];
        v &= mod;
        W0 = L0;
        L0 = v;
        b[i] = v;
      }
      {
        const u = k - st;
        let p = ((pre[jj] + c1 * b[u] + c2 * b[u - 1] + c3 * b[u + 1] + c5 * b[u - st] + c4 * W1 + c0 * L1) | 0) >> 10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[jj];
        v &= mod;
        W1 = L1;
        L1 = v;
        b[k] = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}
function rw0(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  const c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    c3 = c[3],
    c4 = c[4],
    c5 = c[5],
    c6 = c[6],
    c7 = c[7],
    c8 = c[8],
    c9 = c[9],
    c10 = c[10],
    c11 = c[11],
    c12 = c[12],
    c13 = c[13];
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init,
      W0 = L0,
      W1 = L1;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const u = i - st;
        let p =
          ((pre[j] +
            c1 * b[u] +
            c2 * b[u - 1] +
            c3 * b[u + 1] +
            c5 * b[u - st] +
            c6 * b[u + 2] +
            c7 * b[u - 2] +
            c8 * b[u - st - 1] +
            c9 * b[u - st + 1] +
            c10 * b[u + 3] +
            c11 * b[u - 2 * st] +
            c12 * b[u - st + 2] +
            c13 * b[u - st - 2] +
            c4 * W0 +
            c0 * L0) |
            0) >>
          10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[j];
        v = v < 0 ? 0 : v > hi ? hi : v;
        W0 = L0;
        L0 = v;
        b[i] = v;
      }
      {
        const u = k - st;
        let p =
          ((pre[jj] +
            c1 * b[u] +
            c2 * b[u - 1] +
            c3 * b[u + 1] +
            c5 * b[u - st] +
            c6 * b[u + 2] +
            c7 * b[u - 2] +
            c8 * b[u - st - 1] +
            c9 * b[u - st + 1] +
            c10 * b[u + 3] +
            c11 * b[u - 2 * st] +
            c12 * b[u - st + 2] +
            c13 * b[u - st - 2] +
            c4 * W1 +
            c0 * L1) |
            0) >>
          10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[jj];
        v = v < 0 ? 0 : v > hi ? hi : v;
        W1 = L1;
        L1 = v;
        b[k] = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}
function rw1(b, pre, R, o, w, hh, st, hi, init, mod, c) {
  const so = hh * st,
    jo = hh * w;
  const c0 = c[0],
    c1 = c[1],
    c2 = c[2],
    c3 = c[3],
    c4 = c[4],
    c5 = c[5],
    c6 = c[6],
    c7 = c[7],
    c8 = c[8],
    c9 = c[9],
    c10 = c[10],
    c11 = c[11],
    c12 = c[12],
    c13 = c[13];
  for (let y = 0; y < hh; y++) {
    let i = o + y * st,
      j = y * w,
      k = i + so,
      jj = j + jo,
      L0 = y ? b[i - st] : init,
      L1 = y ? b[k - st] : init,
      W0 = L0,
      W1 = L1;
    b[i - 1] = b[i - 2] = L0;
    b[k - 1] = b[k - 2] = L1;
    for (const end = i + w; i < end; i++, j++, k++, jj++) {
      {
        const u = i - st;
        let p =
          ((pre[j] +
            c1 * b[u] +
            c2 * b[u - 1] +
            c3 * b[u + 1] +
            c5 * b[u - st] +
            c6 * b[u + 2] +
            c7 * b[u - 2] +
            c8 * b[u - st - 1] +
            c9 * b[u - st + 1] +
            c10 * b[u + 3] +
            c11 * b[u - 2 * st] +
            c12 * b[u - st + 2] +
            c13 * b[u - st - 2] +
            c4 * W0 +
            c0 * L0) |
            0) >>
          10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[j];
        v &= mod;
        W0 = L0;
        L0 = v;
        b[i] = v;
      }
      {
        const u = k - st;
        let p =
          ((pre[jj] +
            c1 * b[u] +
            c2 * b[u - 1] +
            c3 * b[u + 1] +
            c5 * b[u - st] +
            c6 * b[u + 2] +
            c7 * b[u - 2] +
            c8 * b[u - st - 1] +
            c9 * b[u - st + 1] +
            c10 * b[u + 3] +
            c11 * b[u - 2 * st] +
            c12 * b[u - st + 2] +
            c13 * b[u - st - 2] +
            c4 * W1 +
            c0 * L1) |
            0) >>
          10;
        p = p < 0 ? 0 : p > hi ? hi : p;
        let v = p + R[jj];
        v &= mod;
        W1 = L1;
        L1 = v;
        b[k] = v;
      }
    }
    b[i] = b[i + 1] = b[i + 2] = L0;
    b[k] = b[k + 1] = b[k + 2] = L1;
  }
}

export function recon(A, d, S) {
  const { w, h, st, buf: b } = A,
    o = d.k * A.ps + A.org,
    hh = h >> 1,
    so = hh * st,
    init = d.i;
  b.fill(init, o - 3 * st - PAD, o - PAD);
  b.fill(init, o + so - 3 * st - PAD, o + so - PAD);
  const f = d.med ? (d.mod ? rmed1 : rmed0) : d.c.length > 6 ? (d.mod ? rw1 : rw0) : d.mod ? rlin1 : rlin0;
  f(b, S.pre, S.R, o, w, hh, st, d.hi, init, (d.mod | 0) - 1, d.c);
  fillPad(A, d.k, d.wr);
}

function grad(A, d) {
  const { w, h, st, buf } = A,
    o = d.k * A.ps + A.org,
    s = d.src * A.ps + A.org,
    kd = d.kd,
    ks = d.ks,
    R = Math.max(kd.length, ks.length - 1);
  const pw = w + 2 * R,
    src = new Int32Array(pw * (h + 2 * R)),
    tmp = new Int32Array(pw * (h + 2 * R));
  const ix = (v, n) => (d.wr ? ((v % n) + n) % n : v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let y = -R; y < h + R; y++) {
    const r = s + ix(y, h) * st,
      q = (y + R) * pw + R;
    for (let x = 0; x < w; x++) src[q + x] = buf[r + x];
    for (let i = 1; i <= R; i++) {
      src[q - i] = buf[r + ix(-i, w)];
      src[q + w - 1 + i] = buf[r + ix(w - 1 + i, w)];
    }
  }
  const along = d.ax ? pw : 1,
    across = d.ax ? 1 : pw,
    y0 = d.ax ? 0 : -R,
    y1 = d.ax ? h : h + R,
    x0 = d.ax ? -R : 0,
    x1 = d.ax ? w + R : w;
  if (kd.length > 4 || ks.length > 5) throw new Error('tex: bad kernel');
  const k1 = kd[0],
    k2 = kd[1] | 0,
    k3 = kd[2] | 0,
    k4 = kd[3] | 0,
    s0 = ks[0],
    s1 = ks[1] | 0,
    s2 = ks[2] | 0,
    s3 = ks[3] | 0,
    s4 = ks[4] | 0,
    one = R === 1;
  const a2 = 2 * along,
    a3 = 3 * along,
    a4 = 4 * along,
    b2 = 2 * across,
    b3 = 3 * across,
    b4 = 4 * across;
  for (let y = y0; y < y1; y++) {
    let i = (y + R) * pw + R + x0;
    const end = i + x1 - x0;
    if (one) for (; i < end; i++) tmp[i] = (k1 * (src[i + along] - src[i - along]) + 128) >> 8;
    else
      for (; i < end; i++)
        tmp[i] =
          (k1 * (src[i + along] - src[i - along]) +
            k2 * (src[i + a2] - src[i - a2]) +
            k3 * (src[i + a3] - src[i - a3]) +
            k4 * (src[i + a4] - src[i - a4]) +
            128) >>
          8;
  }
  const bias = d.b + 32768,
    hi = d.hi;
  for (let y = 0; y < h; y++) {
    const r = o + y * st;
    for (let x = 0, i = (y + R) * pw + R; x < w; x++, i++) {
      const a = one
        ? s0 * tmp[i]
        : s0 * tmp[i] +
          s1 * (tmp[i + across] + tmp[i - across]) +
          s2 * (tmp[i + b2] + tmp[i - b2]) +
          s3 * (tmp[i + b3] + tmp[i - b3]) +
          s4 * (tmp[i + b4] + tmp[i - b4]);
      const v = (bias + a) >> 16;
      buf[r + x] = v < 0 ? 0 : v > hi ? hi : v;
    }
  }
}

export function derive(A, d, S) {
  const { w, h, st, buf } = A,
    o = d.k * A.ps + A.org;
  if (d.kd) grad(A, d);
  else if (d.map) {
    const s = d.src * A.ps + A.org,
      M = Int16Array.from(d.map);
    for (let y = 0; y < h; y++) {
      const r = y * st;
      for (let x = 0; x < w; x++) buf[o + r + x] = M[buf[s + r + x]];
    }
  } else {
    const pre = prepass(A, d, S.pre),
      lo = d.lo,
      hi = d.hi;
    for (let y = 0, j = 0; y < h; y++, j += w) {
      const r = o + y * st;
      for (let x = 0; x < w; x++) {
        const v = pre[j + x] >> 10;
        buf[r + x] = v < lo ? lo : v > hi ? hi : v;
      }
    }
  }
  fillPad(A, d.k, d.wr);
}

export function decodePlane(A, d, U, pos, S) {
  if (!d.f) {
    derive(A, d, S);
    return pos;
  }
  if (!d.med) prepass(A, d, S.pre);
  buildTables(d.f, S.tab);
  symTables(d, S);
  pos = residuals(A.w, A.h, d.aw, U, pos, S);
  recon(A, d, S);
  return pos;
}

export function emit(A, d, out, ch) {
  const { w, h, st, buf } = A,
    o = d.k * A.ps + A.org,
    N = w * h;
  let j = ((d.o / ch) | 0) * N * ch + (d.o % ch);
  const lut = d.lut ? Uint8Array.from(d.lut) : null,
    sh = d.sh | 0,
    rnd = sh ? 1 << (sh - 1) : 0;
  for (let y = 0; y < h; y++) {
    const r = o + y * st;
    if (lut) for (let x = 0; x < w; x++, j += ch) out[j] = lut[buf[r + x]];
    else if (sh)
      for (let x = 0; x < w; x++, j += ch) {
        const v = (buf[r + x] + rnd) >> sh;
        out[j] = v > 255 ? 255 : v;
      }
    else for (let x = 0; x < w; x++, j += ch) out[j] = buf[r + x];
  }
}

export async function decodeTex(ab) {
  const u8 = new Uint8Array(ab),
    hl = new DataView(ab).getUint32(0, true);
  const H = await new Response(
    new Blob([u8.subarray(4, 4 + hl)]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
  ).json();
  const start = (4 + hl + 1) & ~1,
    n16 = (ab.byteLength - start) >> 1;
  const U = new Uint16Array(n16 + 4);
  U.set(new Uint16Array(ab, start, n16));
  const { w, h, ch, layers } = H;
  if (!H.p || !w || !h) throw new Error('tex: bad header');
  const out = new Uint8Array(w * h * ch * layers);
  const slot = new Map(),
    at = (k) => {
      if (!slot.has(k)) slot.set(k, slot.size);
      return slot.get(k);
    };
  for (const d of H.p) {
    d.k = at(d.k);
    if (d.src !== undefined) d.src = at(d.src);
    if (d.t) for (let t = 0; t < d.t.length; t += 4) d.t[t] = at(d.t[t]);
  }
  const A = arena(slot.size, w, h),
    S = scratch(w, h);
  let pos = 0;
  for (const d of H.p) {
    pos = decodePlane(A, d, U, pos, S);
    if (d.o !== undefined) emit(A, d, out, ch);
  }
  if (pos !== n16) throw new Error('tex: corrupt data');
  return { w, h: h * layers, data: out };
}
