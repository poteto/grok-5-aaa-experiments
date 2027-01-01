//
//
//
//
//
//
//
import { rng, toHalf, clamp } from './util.js';
export const DN = 256;
function fft1(re, im, n, inv) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang),
      h = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < h; k++) {
        const a = i + k,
          b = a + h,
          xr = re[b] * cr - im[b] * ci,
          xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
function fft2(re, im, n, inv = true) {
  const r = new Float64Array(n),
    m = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      r[x] = re[y * n + x];
      m[x] = im[y * n + x];
    }
    fft1(r, m, n, inv);
    for (let x = 0; x < n; x++) {
      re[y * n + x] = r[x];
      im[y * n + x] = m[x];
    }
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      r[y] = re[y * n + x];
      m[y] = im[y * n + x];
    }
    fft1(r, m, n, inv);
    for (let y = 0; y < n; y++) {
      re[y * n + x] = r[y];
      im[y * n + x] = m[y];
    }
  }
}
//
function spectral(R, amp, n = DN) {
  const re = new Float64Array(n * n),
    im = new Float64Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const kx = x < n / 2 ? x : x - n,
        ky = y < n / 2 ? y : y - n;
      const a = kx || ky ? amp(kx, ky) : 0;
      if (a > 0) {
        re[y * n + x] = a * R.gauss();
        im[y * n + x] = a * R.gauss();
      }
    }
  fft2(re, im, n);
  return normalize(Float32Array.from(re));
}
function normalize(f) {
  let m = 0,
    s = 0;
  for (const v of f) m += v;
  m /= f.length;
  for (const v of f) s += (v - m) ** 2;
  s = 1 / Math.sqrt(s / f.length || 1);
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - m) * s;
  return f;
}
function samp(f, x, y, n = DN) {
  const M = n - 1,
    i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const i0 = i & M,
    i1 = (i + 1) & M,
    j0 = (j & M) * n,
    j1 = ((j + 1) & M) * n;
  return (f[j0 + i0] * (1 - u) + f[j0 + i1] * u) * (1 - v) + (f[j1 + i0] * (1 - u) + f[j1 + i1] * u) * v;
}
//
function swirl(f, wx, wy, amt, steps = 4, n = DN) {
  const o = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let px = x,
        py = y;
      for (let s = 0; s < steps; s++) {
        const a = samp(wx, px, py),
          b = samp(wy, px, py);
        px += (a * amt) / steps;
        py += (b * amt) / steps;
      }
      o[y * n + x] = samp(f, px, py);
    }
  return o;
}
function grad(f, n = DN) {
  const M = n - 1,
    gx = new Float32Array(n * n),
    gy = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      gx[y * n + x] = 0.5 * (f[y * n + ((x + 1) & M)] - f[y * n + ((x - 1) & M)]);
      gy[y * n + x] = 0.5 * (f[((y + 1) & M) * n + x] - f[((y - 1) & M) * n + x]);
    }
  return [gx, gy];
}
function curl(R, k0, k1) {
  const p = spectral(R, (a, b) => {
    const k = Math.hypot(a, b);
    return k >= k0 && k <= k1 ? 1 / (k * k) : 0;
  });
  const [gx, gy] = grad(p);
  normalize(gx);
  normalize(gy);
  return [gy, gx.map((v) => -v)];
}
function waveLayer(h, sharpen) {
  const n = DN,
    f = new Float32Array(n * n);
  //
  for (let i = 0; i < f.length; i++) f[i] = h[i] + sharpen * (h[i] * h[i] - 1) * 0.5;
  normalize(f);
  const [gx, gy] = grad(f);
  let s = 0;
  for (let i = 0; i < f.length; i++) s += gx[i] ** 2 + gy[i] ** 2;
  const k = 1 / Math.sqrt(s / f.length / 2); //
  const o = new Float32Array(n * n * 4);
  for (let i = 0; i < f.length; i++) {
    const a = gx[i] * k,
      b = gy[i] * k;
    o[i * 4] = a;
    o[i * 4 + 1] = b;
    o[i * 4 + 2] = a * a + b * b;
    o[i * 4 + 3] = f[i];
  }
  return o;
}

const band = (R, k0, k1, p = 1, aniso = 1) =>
  spectral(R, (a, b) => {
    const k = Math.hypot(a, b * aniso);
    return k >= k0 && k <= k1 ? Math.pow(k, -p) : 0;
  });
//
function equalize(f) {
  let lo = 1e9,
    hi = -1e9;
  for (const v of f) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const B = 4096,
    H = new Float32Array(B),
    sc = (B - 1) / (hi - lo || 1);
  for (const v of f) H[((v - lo) * sc) | 0]++;
  let acc = 0;
  for (let i = 0; i < B; i++) {
    const c = H[i];
    H[i] = (acc + c / 2) / f.length;
    acc += c;
  }
  return f.map((v) => H[((v - lo) * sc) | 0]);
}
//
function cells(R, g, gy = g, n = DN) {
  const pts = new Float32Array(g * gy * 2).map(() => 0.05 + 0.9 * R());
  const e = new Float32Array(n * n),
    d1o = new Float32Array(n * n),
    id = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * g,
        fy = (y / n) * gy,
        ci = fx | 0,
        cj = fy | 0;
      let d1 = 9,
        d2 = 9,
        w = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const I = ci + a,
            J = cj + b,
            q = (((J + gy) % gy) * g + ((I + g) % g)) * 2;
          const ex = I + pts[q] - fx,
            ey = J + pts[q + 1] - fy,
            d = ex * ex + ey * ey;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            w = q;
          } else if (d < d2) d2 = d;
        }
      d1 = Math.sqrt(d1);
      e[y * n + x] = Math.sqrt(d2) - d1;
      d1o[y * n + x] = d1;
      id[y * n + x] = (w * 0.618034) % 1;
    }
  return { e, d: d1o, id };
}
const map = (f) => {
  const o = new Float32Array(DN * DN);
  for (let i = 0; i < o.length; i++) o[i] = f(i);
  return o;
};

export function buildDetail(seed = 1) {
  const R = rng(seed * 31 + 7);
  R.gauss = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.2832 * R());
  const N = DN * DN;
  const [cx, cy] = curl(R, 1, 5),
    [ex, ey] = curl(R, 3, 9);
  const fold = (f, a, b) => swirl(swirl(f, cx, cy, a, 3), ex, ey, b, 2);
  const rip = spectral(R, (a, b) => {
    const k = Math.hypot(a * 1.2, b);
    return k < 5 || k > 90
      ? 0
      : Math.pow(k, -1.7) * (0.6 + (0.4 * b * b) / (a * a + b * b)) * Math.exp(-((k / 65) ** 2));
  });
  const chop = spectral(R, (a, b) => {
    const k = Math.hypot(a, b);
    if (k < 4 || k > 48) return 0;
    const c = Math.abs(b) / k;
    return (
      (Math.exp(-(Math.log(k / 9) ** 2) / 0.5) * (0.3 + c ** 3) +
        0.7 * Math.exp(-(Math.log(k / 14) ** 2) / 0.5) * Math.exp(-(((c - 0.65) / 0.3) ** 2))) /
      k ** 1.5
    );
  });
  const L0 = waveLayer(normalize(fold(rip, 3, 0)), 0.2),
    L1 = waveLayer(normalize(fold(chop, 4, 0)), 0.35);
  const c1 = cells(R, 7),
    c2 = cells(R, 14),
    c3 = cells(R, 28),
    c5 = cells(R, 56);
  const fine = band(R, 20, 110, 0.7),
    mid = band(R, 3, 30, 1.3),
    big = band(R, 1.5, 6, 1.0),
    big2 = band(R, 3, 14, 1.2),
    rag = band(R, 6, 60, 1.2);
  const grain = normalize(map((i) => Math.exp(-c5.d[i] * c5.d[i] * 3) * (0.4 + c5.id[i]) + 0.5 * fine[i]));
  //
  const net = normalize(
    fold(
      map(
        (i) =>
          Math.exp(-c1.e[i] * 3.5) * (0.8 + 0.4 * c1.id[i]) +
          0.8 * Math.exp(-c2.e[i] * 3.2) +
          0.55 * Math.exp(-c3.e[i] * 2.8) +
          0.35 * mid[i],
      ),
      5,
      1.5,
    ),
  );
  const lace = equalize(map((i) => net[i] + 0.3 * grain[i] + 0.3 * rag[i]));
  const rafts = equalize(
    fold(
      map((i) => big[i] + 0.6 * big2[i] + 0.3 * rag[i]),
      6,
      1.5,
    ).map((v, i) => v + 0.6 * (lace[i] - 0.5) + 0.12 * grain[i]),
  );
  const speck = equalize(map((i) => -c3.d[i] + 0.35 * grain[i] + 0.3 * mid[i]));
  //
  const c4 = cells(R, 8),
    bn = band(R, 3, 48, 1.5);
  const dome = (d) => Math.max(0, 1 - d * d * 1.3);
  const bil0 = normalize(
    fold(
      map((i) => dome(c4.d[i]) + 0.6 * dome(c2.d[i]) + 0.3 * dome(c3.d[i]) + 0.7 * bn[i]),
      6,
      2,
    ),
  );
  const bil = normalize(tblur(bil0, 2));
  const bilE = equalize(map((i) => bil0[i] + 0.25 * grain[i] + 0.25 * rag[i])),
    [bx, by] = grad(bil);
  let s = 0;
  for (let i = 0; i < N; i++) s += bx[i] ** 2 + by[i] ** 2;
  s = 1 / Math.sqrt(s / N / 2);
  const low = band(R, 1, 4, 1);
  //
  const [fx, fy] = curl(R, 1, 4);
  const k1 = cells(R, 11, 6),
    k2 = cells(R, 24, 14);
  const st1 = band(R, 5, 70, 1.2, 2.2),
    st2 = band(R, 2.5, 12, 1.1, 2.2),
    st3 = band(R, 10, 100, 1.0, 3);
  //
  const bub = (c, k = 2.2) => map((i) => Math.exp(-c.d[i] * c.d[i] * k) * (0.5 + c.id[i]));
  const b1 = normalize(bub(k1)),
    b2 = normalize(bub(k2)),
    b3 = normalize(bub(c3, 3));
  const st4 = band(R, 3, 40, 1.5, 1.5);
  const wisp0 = normalize(
    swirl(
      map((i) => st4[i] + 0.7 * b1[i] + 0.5 * b2[i] + 0.3 * st2[i] + 0.3 * Math.exp(-k2.e[i] * 4)),
      fx,
      fy,
      11,
      4,
    ),
  );
  const wisp = equalize(map((i) => wisp0[i] + 0.28 * b3[i] + 0.22 * st3[i]));
  const clump = equalize(
    tblur(
      tblur(
        normalize(
          swirl(
            map((i) => st2[i] + 0.5 * big2[i] + 0.6 * wisp0[i]),
            fx,
            fy,
            5,
            2,
          ),
        ),
        3,
      ),
      3,
    ),
  );
  const fibre = equalize(map((i) => 0.8 * b2[i] + 0.6 * b3[i] + 0.4 * grain[i] + 0.4 * rag[i]));
  //
  const sw1 = band(R, 3, 20, 1.8, 1.7),
    sw2 = spectral(R, (a, b) => {
      const k = Math.hypot(a * 1.6, b);
      return k < 4 || k > 22 ? 0 : Math.exp(-(Math.log(k / 8) ** 2) / 0.4) / k / k;
    });
  const L5 = waveLayer(
    normalize(
      swirl(
        map((i) => sw1[i] + 0.8 * sw2[i]),
        fx,
        fy,
        3,
        2,
      ),
    ),
    0.15,
  );
  const tr2 = band(R, 2, 12, 1.2, 2);
  const slickE = equalize(
    swirl(
      map((i) => tr2[i] + 0.2 * mid[i]),
      cx,
      cy,
      4,
      2,
    ),
  );
  for (let i = 0; i < N; i++) L5[4 * i + 3] = slickE[i];
  const pack = (a, b, c, d) => {
    const o = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      o[4 * i] = a[i];
      o[4 * i + 1] = b[i];
      o[4 * i + 2] = c[i];
      o[4 * i + 3] = d[i];
    }
    return o;
  };
  const L2 = pack(
    lace,
    lace.map((v) => v * v),
    rafts,
    speck,
  );
  //
  const RL = rng(seed * 7 + 555);
  RL.gauss = () => Math.sqrt(-2 * Math.log(RL() + 1e-9)) * Math.cos(6.2832 * RL());
  const [lx, ly] = curl(RL, 2, 7),
    k6 = cells(RL, 9, 7),
    k7 = cells(RL, 18, 14);
  const marble = equalize(
    swirl(
      swirl(
        normalize(
          map(
            (i) =>
              Math.exp(-k6.e[i] * 3.0) +
              0.7 * Math.exp(-k7.e[i] * 2.6) +
              0.8 * st1[i] +
              0.5 * big2[i] +
              0.2 * grain[i] +
              0.4 * (1 - Math.abs(mid[i])),
          ),
        ),
        cx,
        cy,
        8,
        3,
      ),
      lx,
      ly,
      4,
      2,
    ),
  );
  const L3 = pack(
    bilE,
    bx.map((v) => clamp(v * s, -4, 4)),
    by.map((v) => clamp(v * s, -4, 4)),
    marble,
  );
  const L4 = pack(
    wisp,
    wisp.map((v) => v * v),
    clump,
    fibre,
  );
  //
  const pk = new Float32Array(N),
    M = DN - 1;
  const stamp = (field, cx0, cy0, rx, up, dn, amp) => {
    up = Math.min(up, DN * 0.8);
    for (let y = Math.floor(cy0 - up); y <= cy0 + dn * 1.3; y++) {
      const dy = y - cy0,
        f = dy < 0 ? Math.pow(Math.max(0, 1 + dy / up), 1.5) : Math.exp(-((dy / dn) ** 2) * 2.2),
        rr = dy < 0 ? rx * (1 - (0.55 * -dy) / up) : rx;
      for (let x = Math.floor(cx0 - 2 * rx); x <= cx0 + 2 * rx; x++) {
        const v = amp * f * Math.exp(-(((x - cx0) / rr) ** 2) * 1.5),
          o = (y & M) * DN + (x & M);
        field[o] = Math.max(field[o], v) + 0.3 * Math.min(field[o], v);
      }
    }
  };
  for (let i = 0; i < 46; i++) {
    const r = 7 + 10 * R();
    stamp(pk, R() * DN, R() * DN, r, r * (5 + 4 * R()), r * 1.5, 0.5 + 0.5 * R());
  }
  for (let i = 0; i < 200; i++) {
    const r = 3 + 4 * R();
    stamp(pk, R() * DN, R() * DN, r, r * (7 + 7 * R()), r * 2.0, 0.25 + 0.5 * R());
  }
  const fib = band(R, 10, 70, 1.35, 6),
    slw = band(R, 3, 12, 1.1, 3.5);
  const [wx6, wy6] = curl(R, 1, 3);
  const pkS = normalize(map((i) => pk[i] * 2.4 + 0.5 * slw[i]));
  const pkb = normalize(
    tblur(
      tblur(
        map((i) => pkS[i] + 0.25 * fib[i]),
        2,
      ),
      2,
    ),
  );
  const [px6, py6] = grad(pkb);
  let s6 = 0;
  for (let i = 0; i < N; i++) s6 += px6[i] ** 2 + py6[i] ** 2;
  s6 = 1 / Math.sqrt(s6 / N / 2);
  const fibE = equalize(
    swirl(
      map((i) => fib[i] + 0.3 * pkS[i]),
      wx6,
      wy6,
      2,
      2,
    ),
  );
  const L6 = pack(
    equalize(map((i) => pkS[i] + 0.4 * fib[i])),
    px6.map((v) => clamp(v * s6, -3, 3)),
    py6.map((v) => clamp(v * s6, -3, 3)),
    fibE,
  );
  //
  const t1 = band(R, 5, 50, 1.3, 2.6),
    t2 = band(R, 2.5, 9, 1.1, 2.6),
    t4 = band(R, 14, 80, 1.2, 3.5);
  const k3 = cells(R, 14, 6),
    k4 = cells(R, 30, 14);
  const torn0 = normalize(
    swirl(
      map(
        (i) =>
          0.9 * t1[i] +
          0.7 * Math.exp(-k3.e[i] * 3.6) +
          0.5 * Math.exp(-k4.e[i] * 3.2) +
          0.3 * (0.8 - Math.abs(t1[i])) +
          0.4 * t4[i],
      ),
      fx,
      fy,
      5,
      3,
    ),
  );
  const torn = equalize(map((i) => torn0[i] + 0.18 * grain[i]));
  const clot = equalize(swirl(normalize(map((i) => t2[i] + 0.3 * mid[i] + 0.2 * torn0[i])), fx, fy, 5, 2));
  const puff = equalize(
    normalize(
      tblur(
        map((i) => 0.8 * mid[i] - 1.2 * c1.d[i] - 0.6 * c2.d[i]),
        3,
      ),
    ),
  );
  //
  const RF = rng(seed * 31 + 77);
  RF.gauss = () => Math.sqrt(-2 * Math.log(RF() + 1e-9)) * Math.cos(6.2832 * RF());
  const [wx7, wy7] = curl(RF, 2, 6);
  const f1 = band(RF, 8, 40, 1.0, 4),
    f2 = band(RF, 18, 90, 0.9, 4.5),
    f3 = band(RF, 5, 16, 1.0, 3.5),
    kf = cells(RF, 22, 7);
  const thread = equalize(
    swirl(
      normalize(
        map(
          (i) =>
            0.9 * (0.9 - Math.abs(f1[i])) +
            0.6 * (0.9 - Math.abs(f2[i])) +
            0.5 * f3[i] +
            0.6 * Math.exp(-kf.e[i] * 3.5) +
            0.35 * torn0[i],
        ),
      ),
      wx7,
      wy7,
      7,
      3,
    ),
  );
  const ribbon = equalize(tblur(swirl(normalize(map((i) => f3[i] + 0.4 * f1[i] + 0.25 * t2[i])), fx, fy, 5, 2), 1));
  const L7 = pack(
    thread,
    ribbon,
    thread.map((v) => v * v),
    puff,
  );
  //
  const Q = rng(seed * 17 + 101);
  Q.gauss = () => Math.sqrt(-2 * Math.log(Q() + 1e-9)) * Math.cos(6.2832 * Q());
  const lobes = (count, r0, r1, where, ratio = 1.3, bias = 1) => {
    const o = new Float32Array(N);
    for (let n = 0, tries = 0; n < count && tries < count * 20; tries++) {
      const cx0 = Q() * DN,
        cy0 = Q() * DN;
      if (where && Q() > where[(cy0 | 0) * DN + (cx0 | 0)] * bias) continue;
      n++;
      const r = r0 + (r1 - r0) * Math.pow(Q(), 1.5),
        amp = 0.6 + 0.5 * Q(),
        ang = (Q() - 0.5) * 0.9,
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const rx = r * ratio,
        lim = Math.ceil(rx * 1.1);
      for (let y = -lim; y <= lim; y++)
        for (let x = -lim; x <= lim; x++) {
          const u = (x * ca + y * sa) / rx,
            v = (-x * sa + y * ca) / r,
            d2 = u * u + v * v;
          if (d2 >= 1) continue;
          const k = (((cy0 | 0) + y) & M) * DN + (((cx0 | 0) + x) & M),
            val = amp * Math.sqrt(1 - d2) * (1 - 0.35 * d2);
          //
          const a = o[k],
            hh = Math.max(0.18 - Math.abs(a - val), 0) / 0.18;
          o[k] = Math.max(a, val) + hh * hh * 0.045;
        }
    }
    return o;
  };
  const L8 = L7;
  //
  const up9 = tblur(lobes(60, 7, 20, null, 1.2), 3),
    sw9 = spectral(Q, (a, b) => {
      const k = Math.hypot(a * 1.25, b);
      return k < 5 || k > 40 ? 0 : Math.exp(-(Math.log(k / 11) ** 2) / 2.4) / k ** 2.0;
    });
  const sw9b = spectral(Q, (a, b) => {
    const k = Math.hypot(a, b);
    const c = Math.abs(Math.abs(a) * 0.7 + b * 0.7) / Math.max(k, 1e-3);
    return k < 8 || k > 40 ? 0 : ((0.5 + 0.4 * c ** 4) * Math.exp(-(Math.log(k / 16) ** 2) / 1.2)) / k ** 2.0;
  });
  const L9 = waveLayer(
    normalize(
      swirl(
        tblur(
          map((i) => 1.0 * up9[i] + 0.45 * sw9[i] + 0.35 * sw9b[i]),
          1,
        ),
        cx,
        cy,
        7,
        2,
      ),
    ),
    0.25,
  );
  //
  //
  const Z = rng(seed * 13 + 2027);
  Z.gauss = () => Math.sqrt(-2 * Math.log(Z() + 1e-9)) * Math.cos(6.2832 * Z());
  const dot = (c, k) => normalize(map((i) => Math.exp(-c.d[i] * c.d[i] * k) * (0.3 + 1.4 * c.id[i])));
  const q1 = cells(Z, 10, 8),
    q2 = cells(Z, 22, 18),
    q3 = cells(Z, 44, 38);
  const d1 = dot(q1, 2.4),
    d2 = dot(q2, 2.8),
    d3 = dot(q3, 3.2);
  const f10 = band(Z, 3, 90, 1.35, 1.25),
    g10 = band(Z, 16, 110, 1.0, 1.2),
    [wx, wy] = curl(Z, 4, 14);
  const c10 = normalize(
    swirl(
      map((i) => f10[i] + 0.45 * d1[i] + 0.4 * d2[i] + 0.25 * d3[i]),
      wx,
      wy,
      2.5,
      2,
    ),
  );
  const [gx10, gy10] = grad(tblur(tblur(c10, 3), 2));
  let s10 = 0;
  for (let i = 0; i < N; i++) s10 += gx10[i] ** 2 + gy10[i] ** 2;
  s10 = 1 / Math.sqrt(s10 / N / 2);
  const L10 = pack(
    equalize(map((i) => c10[i] + 0.3 * g10[i])),
    gx10.map((v) => clamp(v * s10, -3, 3)),
    gy10.map((v) => clamp(v * s10, -3, 3)),
    equalize(map((i) => 0.6 * d2[i] + 0.7 * d3[i] + 0.6 * g10[i])),
  );
  //
  //
  const f11 = band(Z, 3, 70, 1.4, 1.7),
    m11 = band(Z, 2, 10, 1.2, 1.6),
    g11 = band(Z, 10, 100, 1.15, 1.5);
  const k11 = cells(Z, 16, 11),
    k12 = cells(Z, 36, 26),
    e1 = dot(k11, 2.6),
    e2 = dot(k12, 3.0);
  const s11 = normalize(
    swirl(
      map((i) => f11[i] + 0.5 * m11[i] + 0.45 * e1[i] + 0.3 * e2[i]),
      fx,
      fy,
      3,
      2,
    ),
  );
  const fine11 = equalize(map((i) => 0.8 * g11[i] + 0.6 * e2[i] + 0.4 * e1[i]));
  const mass11 = equalize(map((i) => s11[i] + 0.5 * (fine11[i] - 0.5)));
  const L11 = pack(
    mass11,
    mass11.map((v) => v * v),
    fine11,
    equalize(
      tblur(
        tblur(
          map((i) => s11[i] + 0.6 * m11[i]),
          6,
        ),
        6,
      ),
    ),
  );
  return [L0, L1, L2, L3, L4, L5, L6, L7, L8, L9, L10, L11].map(mipChain);
}
function tblur(f, r, n = DN) {
  const M = n - 1,
    t = new Float32Array(n * n),
    o = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let a = 0;
      for (let k = -r; k <= r; k++) a += f[y * n + ((x + k) & M)];
      t[y * n + x] = a / (2 * r + 1);
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let a = 0;
      for (let k = -r; k <= r; k++) a += t[((y + k) & M) * n + x];
      o[y * n + x] = a / (2 * r + 1);
    }
  return o;
}
function mipChain(src) {
  const out = [];
  let cur = src,
    n = DN;
  for (;;) {
    out.push(toHalf(cur));
    if (n === 1) break;
    const m = n >> 1,
      nx = new Float32Array(m * m * 4);
    for (let y = 0; y < m; y++)
      for (let x = 0; x < m; x++)
        for (let c = 0; c < 4; c++) {
          const k = (2 * y * n + 2 * x) * 4 + c;
          nx[(y * m + x) * 4 + c] = 0.25 * (cur[k] + cur[k + 4] + cur[k + n * 4] + cur[k + n * 4 + 4]);
        }
    cur = nx;
    n = m;
  }
  return out;
}
