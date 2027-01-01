//
//

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wrapC = (x, C) => x - C * Math.round(x / C);
const mix2 = (a, b, t) => a + (b - a) * t;

export const TUNE = {
  texel: 0.0025,
  calm: 0.7,
  calmJoint: 0.8,
  crook: 0.3,
  folds: 1.5,
  seams: 0.9,
  tapes: 1.5,
  bend: 0.9,
  bands: 1.0,
  patch: 0.45,
  uneven: 1,
  //
  //
  root0: 0.04,
  root1: 0.15,
  legCalm: 0.3,
  legFolds: 1.5,
  legBend: 0.9,
  legSwell: 0.4,
  legSpread: 0.5,
};

export function blur(A, w, h, rx, ry = rx) {
  let a = Float32Array.from(A);
  if (Math.round(rx) < 1 && Math.round(ry) < 1) return a;
  const b = new Float32Array(A.length);
  const pass = (src, dst, r, horiz) => {
    r = Math.round(r);
    if (r < 1) {
      dst.set(src);
      return;
    }
    const n = horiz ? w : h,
      m = horiz ? h : w,
      st = horiz ? 1 : w;
    r = Math.min(r, n - 1);
    const inv = 1 / (2 * r + 1);
    for (let q = 0; q < m; q++) {
      const o = horiz ? q * w : q;
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[o + (horiz ? (k + n) % n : k < 0 ? 0 : k) * st];
      for (let k = 0; k < n; k++) {
        dst[o + k * st] = s * inv;
        let i = k + r + 1,
          j = k - r;
        if (horiz) {
          if (i >= n) i -= n;
          if (j < 0) j += n;
        } else {
          if (i >= n) i = n - 1;
          if (j < 0) j = 0;
        }
        s += src[o + i * st] - src[o + j * st];
      }
    }
  };
  for (let i = 0; i < 2; i++) {
    pass(a, b, rx, true);
    pass(b, a, ry, false);
  }
  return a;
}
function sampler(D, w, h, rect) {
  const [u0, v0, u1, v1] = rect,
    su = w / (u1 - u0),
    sv = h / (v1 - v0);
  return (u, v) => {
    const x = (u - u0) * su - 0.5,
      y = (v - v0) * sv - 0.5,
      xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi;
    const xa = ((xi % w) + w) % w,
      xb = (xa + 1) % w,
      ya = clamp(yi, 0, h - 1),
      yb = clamp(yi + 1, 0, h - 1);
    const a = D[ya * w + xa],
      b = D[ya * w + xb],
      c = D[yb * w + xa],
      d = D[yb * w + xb];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };
}
export const sample = (R, F) => sampler(F, R.w, R.h, R.rect);

/*                                                                                                      */
function calmAt(spec, T) {
  const { kind, C, v0, v1 } = spec,
    cr = spec.crook ?? 0,
    b0 = spec.seams?.[0] ?? 0.2,
    b1 = spec.seams?.[1] ?? 0.41;
  const L = spec.lay || {},
    hem = L.leg?.hem ?? 0.795;
  return (u, v) => {
    const a = (u / C) * TAU,
      ins = 0.5 + 0.5 * Math.cos(a - cr);
    if (kind === 'arm' || kind === 'leg') {
      const m =
        kind === 'arm'
          ? sm(T.root0, T.root1, v) * sm(v1, v1 - 0.03, v)
          : sm(-0.03, 0.05, v) * (1 - sm(hem, hem + 0.03, v));
      const jz = sm(b0 - 0.02, b0 + 0.02, v) * (1 - sm(b1 - 0.02, b1 + 0.02, v));
      return mix2(T.calm, T.calmJoint * (1 - T.crook * sm(0.6, 1, ins)), jz) * m * (kind === 'leg' ? T.legCalm : 1);
    }
    if (kind === 'brief') return T.calm * T.legCalm * sm(0, 0.03, v) * (1 - sm(0.25, 0.3, v));
    return 0;
  };
}

const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x) => {
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f);
  return mix2(hash(i), hash(i + 1), t) * 2 - 1;
};

/*                                                                                                             */
function uneven(B, w, h, rect, spec, amt) {
  const [u0, v0, u1, v1] = rect,
    C = spec.C,
    cr = ((spec.crook ?? 0) / TAU) * C,
    J = spec.joint ?? 0.3,
    f = sampler(B, w, h, rect);
  const out = new Float32Array(B.length),
    seed = 17.3 * (spec.side || 0) + 41.9 * (spec.who || 0) + 3.1;
  for (let j = 0; j < h; j++) {
    const v = v0 + ((j + 0.5) / h) * (v1 - v0);
    if (Math.abs(v - J) > 0.2) {
      out.set(B.subarray(j * w, j * w + w), j * w);
      continue;
    }
    const edge = 1 - sm(0.14, 0.2, Math.abs(v - J));
    for (let i = 0; i < w; i++) {
      const u = u0 + ((i + 0.5) / w) * C,
        s = wrapC(u - cr, C),
        side = s < 0 ? 50 : 0,
        r = Math.abs(s);
      //
      const dv =
        (0.007 * noise(v / 0.045 + seed) + 0.004 * noise(v / 0.03 + r / 0.05 + seed + side) * sm(0, 0.05, r)) *
        amt *
        edge;
      const q = v + dv,
        reach = 0.07 + 0.09 * (0.5 + 0.5 * noise(q / 0.022 + seed + side + 9));
      const depth = 0.55 + 0.75 * (0.5 + 0.5 * noise(q / 0.026 + seed + side * 0.3 + 21));
      const k = depth * (1 - sm(reach * 0.5, reach, r));
      out[j * w + i] = f(u, q) * mix2(1, k, Math.min(1, amt) * edge);
    }
  }
  return out;
}

/*                                                                                             */
export function fromFabric(spec, tune = {}) {
  const T = { ...TUNE, ...tune };
  const { kind, C, given } = spec,
    [u0, v0, u1, v1] = given.rect;
  const tex = T.texel * (kind === 'arm' ? 1 : kind === 'leg' ? 1.25 : 1.5);
  const w = Math.round(C / tex),
    h = Math.round((v1 - v0) / tex),
    n = w * h,
    dx = C / w,
    dy = (v1 - v0) / h;
  const get = (layers) => given.map({ width: w, height: h, layers }).data;
  const limb = kind === 'arm' || kind === 'leg';
  let H;
  if (kind === 'arm') {
    //
    const Fo = get({ folds: T.folds }),
      Se = get({ seams: T.seams }),
      Ta = get({ tapes: T.tapes });
    const bl = (given.features || []).filter((f) => f.kind === 'band').map((f) => f.path[0][1]);
    const lo = bl.length ? Math.min(...bl) : 1,
      hi = bl.length ? Math.max(...bl) : 0,
      pitch = bl.length > 1 ? (hi - lo) / (bl.length - 1) : 0.03;
    const pr = given.patches?.[0]?.rect,
      pc = pr ? [(pr[0] + pr[2]) / 2, (pr[1] + pr[3]) / 2, (pr[2] - pr[0]) / 2, (pr[3] - pr[1]) / 2] : null;
    H = new Float32Array(n);
    const cr = ((spec.crook ?? 0) / TAU) * C,
      ph = (spec.side || 0) * 2.1 + (spec.who || 0) * 1.3;
    for (let j = 0; j < h; j++) {
      const v = v0 + (j + 0.5) * dy,
        inb = sm(lo - pitch * 0.5, lo - pitch * 0.2, v) * (1 - sm(hi + pitch * 0.2, hi + pitch * 0.5, v)),
        q = Math.round((v - lo) / pitch);
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          u = (i + 0.5) * dx,
          a = (u / C) * TAU;
        let kf = 1,
          ks = 1;
        if (inb > 0) {
          const vary =
            0.75 +
            0.25 * Math.sin(q * 2.4 + ph) +
            0.3 * Math.sin(2 * a + q * 1.7 + ph) +
            0.15 * Math.sin(5 * a + q * 3.1);
          //
          const off = (Math.abs(wrapC(u - cr, C)) / C) * 2,
            sd = wrapC(u - cr, C) < 0 ? 31 : 0,
            h1 = hash(q * 7.1 + sd + ph * 13),
            h2 = hash(q * 3.7 + sd + ph * 5 + 2);
          const fan = mix2(0.15 + 0.9 * h1, 1, sm(0.1 + 0.3 * h2, 0.35 + 0.4 * h2, off));
          ks = mix2(1, T.bands * clamp(vary, 0.35, 1.3) * mix2(1, fan, Math.min(1, T.uneven)), inb);
        }
        if (pc && v < pc[1] + pc[3] + 0.06) {
          const ex = Math.max(0, Math.abs(wrapC(u - pc[0], C)) - pc[2]),
            ey = Math.max(0, Math.abs(v - pc[1]) - pc[3]),
            far = sm(0.01, 0.06, Math.hypot(ex, ey));
          kf = mix2(T.patch, 1, far);
          ks *= mix2(mix2(T.patch, 1, 0.3), 1, far);
        }
        H[k] = (Fo[k] * kf + Se[k] * ks + Ta[k]) * sm(T.root0 - 0.04, T.root1 - 0.04, v);
      }
    }
  } else H = get({ folds: T.legFolds, seams: T.seams, tapes: T.tapes });
  let B = limb ? get({ bend: kind === 'leg' ? T.legBend : T.bend }) : new Float32Array(n);
  if (kind === 'arm' && T.uneven > 0) B = uneven(B, w, h, [u0, v0, u1, v1], spec, T.uneven);
  const lines = { u: [], v: [] };
  for (const f of given.features || []) {
    const P = f.path;
    if (!P || P.length < 2 || f.kind === 'band' || f.rect) continue;
    const centred = f.kind === 'tape' || f.kind === 'velcro',
      W = (f.width || 0.02) / 2;
    let lo = 1e9,
      hi = -1e9;
    const ring = f.closed && Math.abs(P[P.length - 1][0] - P[0][0]) > C * 0.9,
      ax = ring ? 1 : 0;
    for (const p of P) {
      lo = Math.min(lo, p[ax]);
      hi = Math.max(hi, p[ax]);
    }
    if (hi - lo > 0.004) continue;
    const m = (lo + hi) / 2,
      out = ring ? lines.v : lines.u,
      at = ring ? m : ((m % C) + C) % C;
    if (centred) out.push(at - W, at + W);
    else out.push(at);
  }
  const du = new Float32Array(w),
    dv = new Float32Array(h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        gx = H[j * w + ((i + 1) % w)] - H[j * w + ((i + w - 1) % w)],
        gy = H[k + w] - H[k - w];
      du[i] += gx * gx;
      dv[j] += gy * gy;
    }
  const keep = kind === 'arm' ? { root: [T.root0, T.root1] } : { swell: T.legSwell, spread: T.legSpread };
  return {
    w,
    h,
    rect: [u0, v0, u1, v1],
    dx,
    dy,
    H,
    B,
    du,
    dv,
    keep,
    calmAt: calmAt(spec, T),
    lines,
    unlift: kind === 'arm' ? (v) => 0.5 * sm(0.155, 0.165, v) * (1 - sm(0.44, 0.46, v)) : null,
  };
}
