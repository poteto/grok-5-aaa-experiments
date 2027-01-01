const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function hsh(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
const rnd = (s, k) => hsh(Math.imul(s + 1, 0x9e3779b1) + k * 7919);
const RT = new Float32Array(65536);
for (let i = 0; i < 65536; i++) RT[i] = (hsh(i * 3 + 1) + hsh(i * 3 + 2) + hsh(i * 3 + 3) - 1.5) * 2;
const gau = (s, k) => RT[(Math.imul(s + 7 * k, 0x9e3779b1) ^ Math.imul(k, 0x85ebca6b)) >>> 16];
const PROF = [
  [0, 0.15, 0.45, 0.8, 1.0],
  [0, 0.05, 0.2, 0.6, 1.0],
  [0, -0.15, 0.1, 0.6, 0.9],
  [0, 0.2, 0.45, 0.6, 0.65],
  [0, 0.25, 0.6, 0.7, 0.45],
];
const EX = [0, 0.1, 0.4, 0.9, 1],
  SH = [0, 0.125, 0.354, 0.65, 1];
export const NX = 12,
  GS = 96;

function dq(o) {
  const { d, lo, sc, c } = o,
    n = d.length / c,
    r = new Float32Array(d.length);
  for (let k = 0; k < c; k++) {
    const l = lo[k],
      s = sc[k],
      b = k * n;
    for (let i = 0; i < n; i++) r[i * c + k] = l + d[b + i] * s;
  }
  return r;
}
export function decodeGroom(G) {
  const o = { ...G };
  for (const k in G) if (G[k] && G[k].d) o[k] = dq(G[k]);
  return o;
}
export function coatKey(Q, nc) {
  let h = nc;
  for (let i = 0; i < nc; i += 997) h = (h * 31 + Math.round(Q[15 * i] * 1e4) + 100000) % 1000000007;
  return h;
}

function assign(C, G) {
  const ng = G.ng,
    D = G.D,
    cell = 0.015,
    H = new Map(),
    key = (i, j, k) => (i + 300) * 360000 + (j + 300) * 600 + k + 300;
  for (let g = 0; g < ng; g++) {
    const d = g * GS;
    if (D[d] <= 0) continue;
    const k = key(Math.floor(D[d + 80] / cell), Math.floor(D[d + 81] / cell), Math.floor(D[d + 82] / cell));
    let a = H.get(k);
    if (!a) H.set(k, (a = []));
    a.push(g);
  }
  const out = new Uint16Array(C.count).fill(65535),
    Q = C.pos;
  for (let s = 0; s < C.count; s++) {
    const x = Q[15 * s],
      y = Q[15 * s + 1],
      z = Q[15 * s + 2],
      i = Math.floor(x / cell),
      j = Math.floor(y / cell),
      k = Math.floor(z / cell);
    let best = 0.0004,
      bi = 65535;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const L = H.get(key(i + a, j + b, k + c));
          if (!L) continue;
          for (const g of L) {
            const d = g * GS,
              dd = (D[d + 80] - x) ** 2 + (D[d + 81] - y) ** 2 + (D[d + 82] - z) ** 2;
            if (dd < best) {
              best = dd;
              bi = g;
            }
          }
        }
    out[s] = bi;
  }
  return out;
}

export function expand(C, m, at, G) {
  const nc = C.count;
  if (C.k !== 5 || !nc) return null;
  const O = G.O,
    D = G.D,
    Q = C.pos,
    CC = C.color,
    CN = C.nrm,
    ng = G.ng;
  const A = G.key === coatKey(Q, nc) ? G.asg : assign(C, G);
  const X = {
    on: new Uint8Array(nc),
    len: new Float32Array(nc),
    width: new Float32Array(nc),
    w: new Float32Array(nc),
    gw: new Float32Array(nc),
    rel: new Float32Array(nc),
    d: new Float32Array(nc * NX),
    O,
  };
  const lu = Math.log2(O.underC),
    lg = Math.log2(O.guardC),
    sp = Math.sqrt(O.share * O.share + (1 - O.share) * (1 - O.share));
  const gR = new Float32Array(ng),
    gB = new Float32Array(ng);
  for (let g = 0; g < ng; g++) {
    gR[g] = rnd(g, 77);
    gB[g] = rnd(g, 78);
  }
  const I = m.index,
    P = new Float32Array(15),
    NB = G.nb;
  for (let s = 0; s < nc; s++) {
    const g = A[s];
    if (g === 65535) continue;
    const d = g * GS,
      o = 15 * s;
    const w = D[d],
      man = D[d + 1],
      chest = D[d + 3],
      leg = D[d + 4],
      tail = D[d + 5];
    const x = Q[o],
      y = Q[o + 1],
      z = Q[o + 2],
      nx = CN[3 * s],
      ny = CN[3 * s + 1],
      nz = CN[3 * s + 2];
    const t3 = 3 * C.tri[s],
      b1 = C.bary[2 * s],
      b2 = C.bary[2 * s + 1];
    const pl = at.pale[I[t3]] * (1 - b1 - b2) + at.pale[I[t3 + 1]] * b1 + at.pale[I[t3 + 2]] * b2;
    const under = rnd(s, 4) < O.under;
    const M = d + 14,
      tx = D[d + 64],
      ty = D[d + 65],
      tz = D[d + 66],
      rad = D[d + 67];
    const kx = x + D[M + 9] * O.tipSpace - D[d + 68],
      ky = y + D[M + 10] * O.tipSpace - D[d + 69],
      kz = z + D[M + 11] * O.tipSpace - D[d + 70];
    const along = cl((kx * tx + ky * ty + kz * tz) / (rad * 1.3), -1, 1);
    const gw = D[d + 83];
    const ls = D[d + 84] * (under ? O.underLen : O.guardLen) * (1 + 0.07 * gau(s, 5)),
      hs = D[d + 85] * (under ? O.underH : O.guardH) * (1 + 0.1 * gau(s, 6));
    const yaw = D[d + 86] + O.jitter * gau(s, 7) * (under ? 2 : 1),
      cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const ex0 = D[M + 9],
      ey0 = D[M + 10],
      ez0 = D[M + 11],
      eh = ex0 * nx + ey0 * ny + ez0 * nz;
    let fx = ex0 - nx * eh,
      fy = ey0 - ny * eh,
      fz = ez0 - nz * eh;
    const tl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    fx /= tl;
    fy /= tl;
    fz /= tl;
    const bx = ny * fz - nz * fy,
      by = nz * fx - nx * fz,
      bz = nx * fy - ny * fx;
    const dev = (1 - O.align) * (under ? 1.2 : 0.8),
      pr = PROF[D[d + 87] | 0],
      pull = Math.min(0.92, D[d + 88] * (under ? 0.4 : 1) * (0.75 + 0.4 * rnd(s, 8)));
    const bk = under ? 0.5 : 1,
      sh = D[d + 89],
      bend = D[d + 90] * tl;
    let vx = -kx,
      vy = -ky,
      vz = -kz,
      dd = (vx * tx + vy * ty + vz * tz) * 0.6;
    vx -= tx * dd;
    vy -= ty * dd;
    vz -= tz * dd;
    dd = (vx * nx + vy * ny + vz * nz) * 0.7;
    vx -= nx * dd;
    vy -= ny * dd;
    vz -= nz * dd;
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz),
      lim = 0.4 * D[d + 26] + 0.002;
    if (vl > lim) {
      vx *= lim / vl;
      vy *= lim / vl;
      vz *= lim / vl;
    }
    const kh = D[d + 27],
      kr = D[d + 28];
    let L0 = 0;
    P[0] = x;
    P[1] = y;
    P[2] = z;
    for (let k = 1; k < 5; k++) {
      const j = 3 * k,
        u = k / 4,
        uu = u * u,
        mx = D[M + j - 3],
        my = D[M + j - 2],
        mz = D[M + j - 1],
        h = mx * nx + my * ny + mz * nz;
      let ax = mx - nx * h,
        ay = my - ny * h,
        az = mz - nz * h;
      const cx = ny * az - nz * ay,
        cyy = nz * ax - nx * az,
        cz = nx * ay - ny * ax,
        bb = bend * uu,
        hh = (h + (eh * SH[k] - h) * sh) * hs;
      const p = pr[k] * pull,
        pb = uu * bk;
      const hx = Q[o + j] - x,
        hy = Q[o + j + 1] - y,
        hz = Q[o + j + 2] - z;
      const sx = Q[o + j] - Q[o + j - 3],
        sy2 = Q[o + j + 1] - Q[o + j - 2],
        sz = Q[o + j + 2] - Q[o + j - 1];
      L0 += Math.sqrt(sx * sx + sy2 * sy2 + sz * sz);
      const qx =
        (ax * cy + cx * sy) * ls + bx * bb + nx * hh + D[d + 71] * uu + (hx - mx) * dev + vx * p + D[d + 60] * pb;
      const qy =
        (ay * cy + cyy * sy) * ls + by * bb + ny * hh + D[d + 72] * uu + (hy - my) * dev + vy * p + D[d + 61] * pb;
      const qz =
        (az * cy + cz * sy) * ls + bz * bb + nz * hh + D[d + 73] * uu + (hz - mz) * dev + vz * p + D[d + 62] * pb;
      const h2 = qx * nx + qy * ny + qz * nz,
        h3 = Math.max(h2 * kh, Math.min(h2, 0.0005 * k));
      P[j] = x + hx + ((qx - nx * h2) * kr + nx * h3 - hx) * gw;
      P[j + 1] = Math.max(Math.min(Q[o + j + 1], 0.001), y + hy + ((qy - ny * h2) * kr + ny * h3 - hy) * gw);
      P[j + 2] = z + hz + ((qz - nz * h2) * kr + nz * h3 - hz) * gw;
    }
    for (let k = 3; k < 15; k++) Q[o + k] = P[k];
    X.on[s] = 1;
    X.len[s] = L0;
    X.width[s] = C.width[s];
    X.w[s] = w;
    X.gw[s] = gw;
    C.width[s] *= (under ? O.underW : D[d + 91]) * D[d + 29];
    C.gloss[s] = mix(C.gloss[s], under ? 0.25 : 0.8 + 0.5 * rnd(s, 20), gw);
    const amp = D[d + 92],
      rel = D[d + 93],
      cw = D[d + 94],
      r10 = rnd(s, 10),
      r2 = rnd(s, 11),
      r3 = rnd(s, 12);
    const mm = Math.max(man, 0.6 * tail),
      pA = cl(mix(O.agoutiF, O.agouti, mm), 0, 0.9),
      pD = O.darkH * (0.4 + 1.2 * mm);
    let type0 = 0;
    if (!under) {
      const u1 = cl(0.5 + (mix(r10, gR[g], O.share) - 0.5) / sp);
      type0 = u1 < pA ? 1 : u1 > 1 - pD ? 2 : u1 > 1 - pD - O.lightH ? 3 : 0;
    }
    const hj = gau(s, 13),
      uk = under ? 0.6 : 1;
    const lockT = D[d + 95] * uk + D[d + 63];
    const base = O.hair * hj * uk + (under ? lu : lg),
      lay = O.layer * amp * (under ? 0.5 : 1);
    const white = Math.max(chest, ss(0.5, 0.9, pl) * (1 - tail));
    const hu = O.hue * (D[d + 2] + 0.5 * gau(s, 14)) * (1 - white);
    const bandAt = mix(r2, gB[g], 0.5) < 0.38 ? 2 : 3,
      bandK = O.band * (0.7 + 0.5 * r3),
      tipK = O.tip * (0.7 + 0.5 * rnd(s, 15));
    const Cm = d + 30,
      Sc = d + 45,
      ml = Math.max(lum(D[Cm + 9], D[Cm + 10], D[Cm + 11]), 1e-3);
    let fr = 0,
      fg = 0,
      fb = 0,
      fk = 0;
    if (D[d + 74] > 0 && pl > 0.04 && pl < 0.96) {
      const e = d + (cl(0.5 + 0.22 * D[d + 13] + 0.6 * (rnd(s, 16) - 0.5)) < pl ? 74 : 77);
      fr = D[e];
      fg = D[e + 1];
      fb = D[e + 2];
      fk = O.feather * (1 - Math.abs(2 * pl - 1));
    }
    const tw0 = G.tw[g],
      tw = tw0 + 0.06 * hj + (under ? -0.12 : 0.08);
    const l0 = lum(CC[o + 6], CC[o + 7], CC[o + 8]),
      gm = O.greyM * man * w,
      swap = !under && rnd(s, 33) < O.surf;
    const gr = D[d + 6],
      ggn = D[d + 7],
      gb = D[d + 8];
    for (let k = 0; k < 5; k++) {
      const j = 3 * k,
        e = EX[k],
        mr = D[Cm + j],
        mg = D[Cm + j + 1],
        mb = D[Cm + j + 2];
      let lockK = lockT,
        lyK = 0.6 * along,
        type = type0,
        twK = tw;
      if (O.surf > 0 && k >= 2 && k <= 3) {
        const h2 = NB[4 * g + (k - 2) * 2 + (s & 1)],
          e2 = h2 * GS;
        const al2 = cl(
          ((P[j] - D[e2 + 68]) * D[e2 + 64] +
            (P[j + 1] - D[e2 + 69]) * D[e2 + 65] +
            (P[j + 2] - D[e2 + 70]) * D[e2 + 66]) /
            (D[e2 + 67] * 1.3),
          -1,
          1,
        );
        lockK = mix(lockT, D[e2 + 95] * uk + D[e2 + 63], O.surf);
        lyK = mix(lyK, 0.8 * al2, O.surf);
        twK = mix(tw, G.tw[h2] + 0.06 * hj, O.surf);
        if (swap) {
          const u2 = cl(0.5 + (mix(r10, gR[h2], O.share) - 0.5) / sp);
          type = u2 < pA ? 1 : u2 > 1 - pD ? 2 : u2 > 1 - pD - O.lightH ? 3 : 0;
        }
      }
      const kp = O.keep * (0.4 + 0.6 * e),
        hr = CC[o + j],
        hg = CC[o + j + 1],
        hb = CC[o + j + 2];
      let r = mr + (hr - mr) * kp,
        gg = mg + (hg - mg) * kp,
        b = mb + (hb - mb) * kp;
      if (fk > 0) {
        const sc = lum(mr, mg, mb) / ml;
        r = mix(r, fr * sc, fk);
        gg = mix(gg, fg * sc, fk);
        b = mix(b, fb * sc, fk);
      }
      const ly = lay * (lyK + (k - 2.8) * 0.35) * e;
      let t = (base + lockK) * (under ? 0.5 + 0.5 * e : 0.3 + 0.7 * e) + ly,
        ds = 0;
      if (type === 1) {
        if (k === bandAt) {
          t += 0.8 * bandK;
          ds = O.bandDs * Math.min(1, bandK);
        } else if (k === bandAt - 1) t -= 0.2 * bandK;
        else if (k > bandAt) {
          t -= 1.4 * tipK * (k === 4 ? 1 : 0.6);
          ds = 0.45 * Math.min(1, tipK);
        }
      } else if (type === 2) {
        t -= 1.2 * e * (0.6 + 0.5 * r3);
        ds = 0.4 * e;
      } else if (type === 3) {
        t += 0.55 * e;
        ds = 0.35 * e;
      }
      ds += 0.2 * cl(t, -1, 1) * (type ? 0.5 : 1);
      if (white > 0) {
        t = mix(t, twK * (0.5 + 0.5 * e) + 0.5 * ly, white);
        ds *= 1 - white;
      }
      const m2 = Math.exp(t * 0.6931);
      r *= m2;
      gg *= m2 * (1 + hu);
      b *= m2 * (1 + 1.3 * hu);
      const l = lum(r, gg, b);
      r = (hr + (Math.max(0, mix(r, l * 1.1, ds)) * D[Sc + j] - hr) * cw) * gr;
      gg = (hg + (Math.max(0, mix(gg, l, ds)) * D[Sc + j + 1] - hg) * cw) * ggn;
      b = (hb + (Math.max(0, mix(b, l * 0.88, ds)) * D[Sc + j + 2] - hb) * cw) * gb;
      const l2 = lum(r, gg, b);
      CC[o + j] = Math.min(0.97, mix(r, l2 * 1.25, gm));
      CC[o + j + 1] = Math.min(0.97, mix(gg, l2 * 0.95, gm));
      CC[o + j + 2] = Math.min(0.97, mix(b, l2 * 0.75, gm));
    }
    X.rel[s] = rel * O.relief * w;
    const q = NX * s,
      XD = X.d;
    XD[q] = D[d + 9] - nx;
    XD[q + 1] = D[d + 10] - ny;
    XD[q + 2] = D[d + 11] - nz;
    XD[q + 3] = D[d + 12];
    XD[q + 4] = chest * (-O.chestDim + O.chestPost * tw0);
    if (leg > 0) XD[q + 5] = leg * (1 - ss(0.05, 0.14, l0)) * cl(G.lg[g] + 0.2 * gau(s, 21), 0.05, 1);
    XD[q + 6] = mix(1, O.hostVar, w);
    XD[q + 7] = w * (1 - 0.5 * leg) * (1 - 0.6 * chest);
    XD[q + 8] = chest * O.chestWarm;
    XD[q + 9] = rel * w;
  }
  if (G.skin && G.skin.length === m.color.length)
    for (let i = 0; i < G.skin.length; i++) m.color[i] = Math.min(1, m.color[i] * (G.skin[i] / 128));
  C.groom = X;
  return X;
}
