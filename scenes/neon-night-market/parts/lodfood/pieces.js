const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);

const TAB = new Float32Array(4096);
{
  let s = 12345;
  for (let i = 0; i < 4096; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    TAB[i] = (s / 4294967296) * 2 - 1;
  }
}
const h2 = (i, j) => TAB[((Math.imul(i, 73) ^ Math.imul(j, 151)) + Math.imul(i, j * 7 + 3)) & 4095];
function n2(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let a = x - i,
    b = y - j;
  a = a * a * (3 - 2 * a);
  b = b * b * (3 - 2 * b);
  const p = h2(i, j),
    q = h2(i + 1, j),
    r = h2(i, j + 1),
    s = h2(i + 1, j + 1);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}

let cid = 0,
  cid2 = 0;
function cell(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d = 9;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const I = i + a,
        J = j + b,
        r1 = h2(I, J),
        r2 = h2(I + 517, J + 91);
      const dx = I + 0.5 + r1 * 0.4 - x,
        dy = J + 0.5 + r2 * 0.4 - y,
        e = dx * dx + dy * dy;
      if (e < d) {
        d = e;
        cid = r1 * 0.5 + 0.5;
        cid2 = r2 * 0.5 + 0.5;
      }
    }
  return Math.sqrt(d);
}
const ridge = (t) => {
  const s = Math.sin(t * Math.PI);
  return s * s;
};

const beefAngle = (sd, vr) => 0.6 + fract(sd * 7.31) * 1.2 + vr * 0.4;
const beefWarp = (a, b, sd) => 1.6 * Math.sin(a * 0.21 + sd * 40) + 0.9 * Math.sin(b * 0.33 + a * 0.1 + sd * 17);

const out = [0, 0];
function relief(kind, vr, face, a, b, u, v, sd, L, W) {
  const o = sd * 97 + face * 31;
  out[0] = 0;
  out[1] = 0;
  switch (kind) {
    case 4: {
      const an = beefAngle(sd, vr),
        c = Math.cos(an),
        s = Math.sin(an);
      const wa = beefWarp(a, b, sd);
      const p = a * c + b * s,
        q = -a * s + b * c + wa;
      const fq = q / 4.5 + n2(p * 0.12 + o, q * 0.2) * 0.6,
        fi = Math.floor(fq),
        ff = fq - fi;
      const seg = p / 11 + h2(fi, 23) * 3,
        si = Math.floor(seg),
        sf = seg - si;
      const amp = 0.6 + 0.4 * (h2(fi, si + 40) * 0.5 + 0.5);
      const endk = sm(0, 0.15, sf) * sm(1, 0.85, sf);
      const prof = Math.sqrt(Math.max(0, 1 - (ff * 2 - 1) ** 2));
      const fasc = prof * amp * (0.5 + 0.5 * endk);
      const crust = sm(-0.3, 0.5, n2(a * 0.12 + o + 70, b * 0.12));
      const d = cell(a / 3.6 + o, b / 3.6),
        nod = Math.sqrt(Math.max(0, 1 - (d / 0.62) ** 2)) * (0.5 + 0.6 * cid);
      const h = (fasc - 0.5) * 2.0 * (1 - 0.45 * crust) + (nod - 0.3) * 1.3 * crust;
      out[0] = clamp((1 - prof) * 1.0 * (1 - 0.45 * crust) + (1 - endk) * 0.4 + (1 - nod) * crust * 0.45);
      out[1] = clamp(crust);
      return h;
    }
    case 5: {
      if (face === 0) {
        const w = n2(a * 0.09 + o, b * 0.32),
          w2 = n2(a * 0.3 + o + 20, b * 0.5);
        const wr = clamp(1 - Math.abs(w) * 2.2);
        const d = cell(a / 8 + o, b / 6),
          bl = cid > 0.3 ? Math.sqrt(Math.max(0, 1 - (d / 0.55) ** 2)) * (0.7 + 0.5 * cid2) : 0;
        out[0] = wr * 0.9 * (1 - Math.min(1, bl));
        out[1] = Math.min(1, bl);
        return bl * 1.5 - wr * 0.8 + w2 * 0.15;
      }
      const r = ridge(b / 4.5 + n2(a * 0.1 + o, b * 0.2) * 0.6);
      out[0] = (1 - r) * 0.8;
      out[1] = r * 0.3;
      return (r - 0.5) * 1.3;
    }
    case 6: {
      if (vr >= 1) {
        const x = (u - 0.5) * 2,
          y = vr === 1 ? v * 0.5 + 0.5 : v,
          r = Math.hypot(x, y) + n2(a * 0.3 + o, b * 0.3) * 0.06;
        const core = 1 - sm(0.38, 0.5, r),
          ring = 1 - sm(0, 0.12, Math.abs(r - 0.53));
        const ray = ridge(Math.atan2(y, x) * 3.2 + n2(a * 0.2 + o, b * 0.2));
        out[0] = ring * 0.9 + (1 - ray) * 0.3 * (1 - core);
        out[1] = core;
        return core * 0.7 - ring * 0.7 + (ray - 0.5) * 0.45 * (1 - core);
      }
      const st = ridge(b / 2.4 + n2(a * 0.08 + o, b * 0.4) * 0.8),
        k = 0.6 + 0.4 * n2(a * 0.15 + o, b * 0.5 + 5);
      const fac = Math.abs(fract(a / 11 + b / 14 + sd * 3) - 0.5) * 2;
      out[0] = (1 - st) * 0.7 * k;
      out[1] = st * 0.5;
      return (st - 0.5) * 0.7 * k + (fac - 0.5) * 0.9;
    }
    case 3: {
      const ax = Math.abs(v),
        rib = 1 - sm(0.06, 0.3, ax + u * 0.12);
      const vv = u * 6 - ax * 2.2 + n2(a * 0.08 + o, b * 0.08) * 0.4,
        dv = Math.abs(fract(vv) - 0.5);
      const vein = (1 - sm(0.03, 0.16, dv)) * (1 - ax * 0.5);
      const puck = sm(0.1, 0.5, dv) * (0.6 + 0.4 * n2(a * 0.35 + o, b * 0.35));
      const fine = n2(a * 0.4 + o + 9, b * 0.4) * 0.25;
      out[0] = clamp((1 - sm(0.1, 0.3, dv)) * (1 - vein) * 0.8);
      out[1] = Math.max(rib, vein);
      return rib * 1.4 + vein * 1.3 + puck * 1.8 * (1 - rib) - 0.7 + fine * 2 * (1 - rib);
    }
    case 7: {
      const r = ridge(v * 4.5 + n2(a * 0.1 + o, b * 0.2) * 0.7),
        g = sm(0.6, 1, 1 - r) * (0.5 + 0.5 * n2(a * 0.2 + o, b * 0.3 + 8)),
        lump = n2(a * 0.15 + o + 3, b * 0.3);
      out[0] = g * 0.5;
      out[1] = r * 0.4;
      return (r - 0.5) * 0.4 + lump * 0.9;
    }
    case 2: {
      const r = ridge(b / 2.6 + n2(a * 0.08 + o, b * 0.3) * 0.7),
        cr = sm(0.2, 0.7, n2(a * 0.25 + o, b * 0.1 + 3));
      out[0] = (1 - r) * 0.45 + cr * 0.5;
      out[1] = r * 0.5;
      return (r - 0.5) * 0.5 - cr * 0.7;
    }
  }
  return 0;
}

function reshape(kind, P, W, k, F = 1) {
  const sd = P.seed,
    vr = P.variant,
    L = P.L,
    o = sd * 131 + 7;
  const R = (i) => h2(Math.floor(sd * 9973) + i * 17, i * 31 + kind),
    S = (i) => (R(i) < 0 ? -1 : 1),
    A = (i) => R(i) * 0.5 + 0.5;
  const sc = clamp(L / 0.045, 0.5, 1.3) * 0.001 * k,
    hw = W / 2;
  const n1 = (t, i) => n2(t + o + i * 13.1, i * 7.3 + 0.37);
  let bend = 0,
    bow = 0,
    twist = 0,
    curl = 0,
    wave = 0,
    rag = 0,
    ragF = 3,
    round = 0,
    thick = 0,
    taper = 0,
    fold = 0,
    ruffle = 0,
    slant = 0,
    wedge = 0,
    lobes = 0;
  switch (kind) {
    case 4:
      bend = S(1) * (2 + 1.5 * A(2));
      bow = S(3) * (1.5 + 1.5 * A(4));
      twist = S(5) * (0.3 + 0.3 * A(6));
      curl = S(7) * (2.5 + 2 * A(8));
      wave = 1.6;
      rag = 0.2;
      ragF = 4;
      round = 0.5;
      thick = 0.4;
      taper = 0.35;
      fold = 2.6;
      ruffle = 1.4;
      lobes = 0.25;
      slant = 2;
      break;
    case 5:
      bend = S(1) * (2 + 1.5 * A(2));
      bow = S(3) * (1.5 + 1.2 * A(4));
      twist = S(5) * (0.3 + 0.3 * A(6));
      curl = S(7) * (1.0 + 1.0 * A(8));
      wave = 0.8;
      rag = 0.12;
      ragF = 2.5;
      round = 0.3;
      thick = 0.2;
      taper = 0.15;
      fold = 0.8;
      ruffle = 0.3;
      slant = 3;
      wedge = 0.25 * S(9);
      break;
    case 6:
      if (vr >= 1) {
        bend = S(1) * (1.5 + 1.5 * A(2));
        twist = S(5) * 0.25;
        curl = S(7) * 1.2;
        wave = 0.7;
        rag = 0.1;
        ragF = 4;
        thick = 0.3;
        taper = 0.2;
        wedge = 0.3 * S(9);
      } else {
        bend = S(1) * (1.8 + 1.5 * A(2));
        bow = S(3) * (1.2 + 1.2 * A(4));
        twist = S(5) * (0.4 + 0.4 * A(6));
        wave = 0.5;
        rag = 0.16;
        ragF = 2.5;
        round = 0.2;
        thick = 0.25;
        taper = 0.15;
        slant = 2;
        wedge = 0.3 * S(9);
      }
      break;
    case 2:
      bend = S(1) * (2 + 1.5 * A(2));
      bow = S(3) * (1.5 + 1.5 * A(4));
      twist = S(5) * (0.6 + 0.5 * A(6));
      curl = 1.2;
      wave = 1.0;
      rag = 0.18;
      ragF = 3.5;
      round = 0.25;
      thick = 0.25;
      taper = 0.25;
      ruffle = 0.6;
      slant = 2.5;
      break;
    case 7:
      bend = S(1) * (2 + 1.5 * A(2));
      twist = S(5) * (0.4 + 0.4 * A(6));
      curl = 1.5;
      wave = 1.2;
      rag = 0.12;
      ragF = 3.5;
      thick = 0.25;
      ruffle = 0.8;
      fold = 1.2;
      break;
    case 3:
      bend = S(1) * 2.5;
      twist = S(5) * 0.4;
      wave = 2.2;
      rag = 0.15;
      ragF = 5;
      fold = 3;
      ruffle = 2.2;
      lobes = 0.12;
      break;
  }
  if (F !== 1) {
    bend *= F;
    bow *= F;
    curl *= F;
    wave *= F;
    fold *= F;
    ruffle *= 1 + (F - 1) * 0.6;
    twist *= 1 + (F - 1) * 0.7;
  }
  const fu = 0.3 + 0.4 * A(10),
    fs = S(11),
    ph = A(12) * TAU,
    ph2 = A(13) * TAU,
    lu = 0.25 + 0.5 * A(14),
    lside = S(15);
  const tw = twist * k,
    tq = (0.5 + 0.5 * A(16)) * 1.0;
  return (u, v, x, y, z, h) => {
    const e = u * 2 - 1,
      e2 = Math.abs(e),
      side = v < 0 ? 0 : 1,
      av = Math.abs(v);
    let wk = 1 + rag * k * (n1(u * ragF, side) * 1.2 + n1(u * ragF * 2.7, side + 2) * (kind === 4 ? 0.45 : 0.25));
    wk *= 1 - round * k * sm(0.55, 1.0, e2) * (0.7 + 0.6 * A(e < 0 ? 17 : 18)) * 0.8;
    if (lobes && v * lside > 0) wk *= 1 - lobes * k * Math.exp(-(((u - lu) / 0.09) ** 2));
    wk *= 1 + (0.12 + (kind === 4 ? 0.08 : kind === 5 ? 0.06 : 0)) * Math.min(1, k);
    let X = x * wk,
      Y = y,
      Z = z;
    const endw = sm(0.5, 1, e2);
    Z +=
      (e < 0 ? -1 : 1) *
        endw *
        (n1(v * 1.8 + 3, e < 0 ? 5 : 6) * rag * (kind === 4 ? 14 : 8) - av * av * round * 5 + round * 2) *
        sc +
      v * slant * sc * (e < 0 ? S(19) : S(20)) * 0.5;
    let H = h * (1 + thick * k * n2(u * 3 + o, v * 1.2 + 5) * 1.3) * (1 + wedge * k * e);
    H *= 1 - taper * k * Math.max(sm(0.45, 1, av), sm(0.7, 1, e2));
    H = Math.max(H * (1 + 0.12 * Math.min(1, k)), h * 0.5);
    const cu = curl * sc * (0.6 + 0.6 * (n1(u * 2.5, 8) + 0.5));
    Y += cu * (v * v - 0.35);
    X *= 1 - Math.min(0.25, (Math.abs(cu) / Math.max(hw, 0.004)) * 0.25) * v * v;
    Y += bend * sc * (e * e - 0.4) * 1.3;
    X += bow * sc * (0.6 - e * e) * 1.2;
    Y += wave * sc * (Math.sin(u * 7 + ph + v * 1.3) * 0.7 + n2(u * 3.5 + o, v * 1.5 + 11) * 0.8);
    if (fold) Y += fold * sc * fs * (Math.exp(-(((u - fu + v * 0.12) / (kind === 4 ? 0.15 : 0.2)) ** 2)) - 0.28);
    if (ruffle) Y += ruffle * sc * av * av * (Math.sin(u * 13 + ph2 + side * 2) * 0.6 + n1(u * 9, side + 9) * 0.8);
    const an = tw * (e * (0.4 + 0.6 * tq) + 0.2 * n1(u * 2, 12)),
      c = Math.cos(an),
      s = Math.sin(an);
    const rx = X * c - Y * s,
      ry = X * s + Y * c;
    return [rx, ry, Z, H];
  };
}

export { reshape, relief, out, n2, h2, cell };
export const cellId = () => cid;
export function dense(kind, emit, G, o) {
  const E = o.edge || 0.0012,
    G1 = o.gain ?? 1,
    gain = G1 * 0.001,
    X = o.extra,
    K = Math.min(1.5, G1) * (o.shape ?? 1);
  const put = (P, x, y, z, n, u, v, al, ac, face, cav, feat, ht, dx = 0, dy = 0, dz = 0) => {
    const i = emit(P, x, y, z, n, u, v, al, ac, face);
    X.push(i, cav, feat, ht, dx * P.cr - dy * P.sr, dx * P.sr + dy * P.cr, dz);
  };
  const grid = (P, pts, face, flip, wrap = false) => {
    const ni = pts.length,
      nj = pts[0].length,
      v0 = G.nv;
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const p = pts[i][j];
        let j0 = j - 1,
          j1 = j + 1;
        if (wrap) {
          if (j0 < 0) j0 = nj - 2;
          if (j1 > nj - 1) j1 = 1;
        } else {
          j0 = Math.max(0, j0);
          j1 = Math.min(nj - 1, j1);
        }
        const a = pts[i][j0],
          c = pts[i][j1],
          d = pts[Math.max(0, i - 1)][j],
          e = pts[Math.min(ni - 1, i + 1)][j];
        const ux = c[0] - a[0],
          uy = c[1] - a[1],
          uz = c[2] - a[2],
          vx = e[0] - d[0],
          vy = e[1] - d[1],
          vz = e[2] - d[2];
        let nx = (uy * vz - uz * vy) * flip,
          ny = (uz * vx - ux * vz) * flip,
          nz = (ux * vy - uy * vx) * flip;
        const l = Math.hypot(nx, ny, nz);
        const n = l < 1e-14 ? [0, 1, 0] : [nx / l, ny / l, nz / l];
        put(P, p[0], p[1], p[2], n, p[3], p[4], p[5], p[6], face, p[7], p[8], p[9], p[10], p[11], p[12]);
      }
    for (let i = 0; i < ni - 1; i++)
      for (let j = 0; j < nj - 1; j++) {
        const a = v0 + i * nj + j;
        if (flip > 0) G.quad(a, a + 1, a + nj + 1, a + nj);
        else G.quad(a, a + nj, a + nj + 1, a + 1);
      }
  };
  const slab = (P, nu0, nv0, f, soft = false) => {
    const m0 = f(0.5, -1),
      m1 = f(0.5, 1),
      W = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]),
      L = P.L,
      th = f(0.5, 0)[3] * 2;
    const ek = kind === 4 ? E * 0.85 : kind === 3 ? E * 1.3 : E * 1.1;
    const nu = clamp(Math.round(L / ek), Math.max(Math.min(nu0, 8), 8), 44),
      nv = clamp(Math.round(W / ek), E > 0.004 ? 3 : Math.max(nv0, 5), 28);
    const sd = P.seed,
      vr = P.variant,
      o2 = sd * 53;
    const shape = reshape(kind, P, W, K, o.further || 1);
    const bev = soft ? 0 : Math.min(0.0012, th * 0.38);
    const axis = (n, e) => {
      const A = [];
      if (e > 0) {
        A.push(0);
        for (let i = 0; i <= n; i++) A.push(e + ((1 - 2 * e) * i) / n);
        A.push(1);
      } else for (let i = 0; i <= n; i++) A.push(i / n);
      return A;
    };
    const bv = E > 0.004 ? 0 : bev;
    const us = axis(nu, Math.min(0.1, bv / L)),
      vs = axis(nv, Math.min(0.16, bv / Math.max(W, 1e-3))).map((t) => t * 2 - 1);
    const NI = us.length - 1,
      NJ = vs.length - 1,
      top = [],
      bot = [],
      mid = [],
      old = [];
    for (let i = 0; i <= NI; i++) {
      const M = [],
        O = [];
      for (let j = 0; j <= NJ; j++) {
        const q = f(us[i], vs[j]);
        O.push(q);
        M.push(shape(us[i], vs[j], q[0], q[1], q[2], q[3]));
      }
      mid.push(M);
      old.push(O);
    }
    for (let i = 0; i <= NI; i++) {
      const u = us[i],
        T = [],
        B = [];
      for (let j = 0; j <= NJ; j++) {
        const v = vs[j],
          [x0, y0, z0, h0] = old[i][j],
          [x, y, z, h] = mid[i][j];
        const l = mid[i][Math.max(0, j - 1)],
          r = mid[i][Math.min(NJ, j + 1)],
          d0 = mid[Math.max(0, i - 1)][j],
          d1 = mid[Math.min(NI, i + 1)][j];
        const ux = r[0] - l[0],
          uy = r[1] - l[1],
          uz = r[2] - l[2],
          vx = d1[0] - d0[0],
          vy = d1[1] - d0[1],
          vz = d1[2] - d0[2];
        let nx = -(uy * vz - uz * vy),
          ny = -(uz * vx - ux * vz),
          nz = -(ux * vy - uy * vx);
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-14) {
          nx = 0;
          ny = 1;
          nz = 0;
        } else {
          nx /= nl;
          ny /= nl;
          nz /= nl;
        }
        const a = (z0 - P.z0) * 1000,
          b = x0 * 1000;
        const du = Math.min(u, 1 - u) * L,
          dv = (1 - Math.abs(v)) * W * 0.5,
          de = Math.min(du, dv);
        const rim = i === 0 || i === NI || j === 0 || j === NJ;
        let hh = h;
        if (soft) hh = h * (0.4 + 0.6 * sm(0, 0.0035, de));
        else if (rim && bv > 0) hh = Math.max(h * 0.4, h - bev);
        const fade = sm(0, soft ? 0.0015 : 0.001, de),
          cap = Math.max(h * (kind === 4 ? 0.8 : 0.75), kind === 3 ? 0.002 : kind === 2 ? 0.0007 : 0);
        for (let s = 0; s < 2; s++) {
          const rl = relief(kind, vr, s, a, b, u, v, sd, L, W);
          let d = rl * gain * fade;
          d = clamp(d, -cap, cap * 1.3);
          const sg = s ? -1 : 1,
            t = sg * (hh + d),
            px = x + nx * t,
            py = y + ny * t,
            pz = z + nz * t;
          (s ? B : T).push([
            px,
            py,
            pz,
            z0 - P.z0,
            x0,
            u,
            v,
            out[0] * fade,
            out[1] * fade,
            clamp(rl, -1, 1) * fade,
            px - x0,
            py - (y0 + sg * h0),
            pz - z0,
          ]);
        }
      }
      top.push(T);
      bot.push(B);
    }
    grid(P, top, 0, -1);
    grid(P, bot, 1, 1);
    const nw = clamp(Math.round(th / (E * 0.9)), E > 0.004 ? 1 : 2, 6);
    const wall = (A, B, face, flip) => {
      const rows = [];
      for (let w = 0; w <= nw; w++) {
        const t = w / nw,
          row = [],
          bulge = Math.sin(t * Math.PI);
        for (let k = 0; k < A.length; k++) {
          const p = A[k],
            q = B[k],
            a = A[Math.max(0, k - 1)],
            c = A[Math.min(A.length - 1, k + 1)];
          const ex = c[0] - a[0],
            ey = c[1] - a[1],
            ez = c[2] - a[2],
            tx = p[0] - q[0],
            ty = p[1] - q[1],
            tz = p[2] - q[2],
            d = Math.hypot(tx, ty, tz);
          let ox = ty * ez - tz * ey,
            oy = tz * ex - tx * ez,
            oz = tx * ey - ty * ex;
          const l = Math.hypot(ox, oy, oz) || 1;
          const end = k === 0 || k === A.length - 1 ? 0 : 1;
          const along = (face === 3 ? p[4] : p[3]) * 1000;
          let off = 0,
            cav = 0,
            feat = 0;
          if (soft) {
            const g = ridge(along / 3.4 + n2(along * 0.15 + o2, t * 2) * 0.6),
              g2 = n2(along * 0.3 + o2, t * 1.5 + face);
            off = (d * 0.4 + (g - 0.5) * 0.0009 * G1 + g2 * 0.0006 * G1) * bulge * end;
            cav = (1 - g) * 0.7 * bulge;
            feat = 0.5 * bulge;
          } else if (kind === 5) {
            off = d * 0.25 * bulge * end;
            feat = bulge * 0.3;
          } else if (kind === 6) {
            const g = ridge(along / 2.8 + n2(along * 0.2 + o2, 4));
            off = (d * 0.18 + (g - 0.5) * 0.0004 * G1) * bulge * end;
            cav = (1 - g) * 0.5 * bulge;
          } else {
            off = d * 0.25 * bulge * end;
          }
          ox *= (off * flip) / l;
          oy *= (off * flip) / l;
          oz *= (off * flip) / l;
          const mx = (A1, A2) => A1 + (A2 - A1) * t;
          row.push([
            mx(p[0], q[0]) + ox,
            mx(p[1], q[1]) + oy,
            mx(p[2], q[2]) + oz,
            face === 3 ? p[3] + d * t : p[3],
            face === 3 ? p[4] : p[4] + d * t,
            p[5],
            p[6],
            cav,
            feat,
            0,
            mx(p[10], q[10]) + ox,
            mx(p[11], q[11]) + oy,
            mx(p[12], q[12]) + oz,
          ]);
        }
        rows.push(row);
      }
      grid(P, rows, face, flip);
    };
    const col = (A, j) => A.map((r) => r[j]);
    wall(col(top, 0), col(bot, 0), 2, -1);
    wall(col(top, NJ), col(bot, NJ), 2, 1);
    wall(top[0], bot[0], 3, 1);
    wall(top[NI], bot[NI], 3, -1);
  };
  const tube = (P, nu0, ns0, f, cap = true, inner = 0) => {
    const sd = P.seed,
      o2 = sd * 71,
      g = G1,
      head = kind === 1 && P.variant === 1;
    const nu = clamp(Math.round(P.L / (E * (head ? 0.8 : 1.5))), Math.max(Math.min(nu0, 8), 8), 36),
      ns = clamp(Math.round((TAU * P.r) / (E * 0.85) / 2) * 2, E > 0.004 ? 6 : Math.max(ns0, 8), 20);
    const R = (i) => h2(Math.floor(sd * 7919) + i * 13, i * 29 + kind),
      sc = clamp(P.L / 0.04, 0.5, 1.3) * 0.001 * (head ? 0 : K);
    const fu = o.further || 1,
      bx = R(1) * 3 * sc * fu,
      by = R(2) * 3 * sc * fu,
      tw = (R(3) < 0 ? -1 : 1) * (0.5 + 0.6 * Math.abs(R(4))) * K,
      ph = R(5) * 3;
    const pts = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu,
        row = [],
        e = u * 2 - 1;
      let cx = 0,
        cy = 0;
      const raw = [];
      for (let j = 0; j < ns; j++) {
        const q = f(u, (j / ns) * TAU);
        raw.push(q);
        cx += q[0] / ns;
        cy += q[1] / ns;
      }
      const a = u * P.L * 1000;
      const wilt = sm(-0.2, 0.6, n2(a * 0.09 + o2, 1.5)),
        wax = sd * TAU + a * 0.05,
        crease = sm(0.35, 0.75, n2(a * 0.4 + o2, 8.5));
      const mx = bx * (0.6 - e * e) + Math.sin(u * 6 + ph) * 1.2 * sc,
        my = by * (e * e - 0.4) + n2(a * 0.07 + o2, 4.4) * 2 * sc;
      const rot = head ? 0 : tw * e,
        cr = Math.cos(rot),
        sr = Math.sin(rot);
      const swell = 1 + (head ? 0 : 0.18 * n2(a * 0.12 + o2, 6.6) * K),
        flare = kind === 2 ? 1 + 0.22 * K * sm(0.7, 1, Math.abs(e)) : 1;
      for (let j = 0; j <= ns; j++) {
        const an = (j / ns) * TAU,
          q = raw[j % ns],
          rx = q[0] - cx,
          ry = q[1] - cy;
        let k = 0,
          cav = 0,
          feat = 0,
          dz = 0;
        if (kind === 2) {
          const rib = ridge(
            (an / TAU) * Math.max(5, Math.round((TAU * P.r) / 0.0032)) + n2(a * 0.1 + o2, Math.cos(an)) * 0.3,
          );
          const sq = Math.cos(2 * (an - wax));
          const fold = Math.exp(-((Math.sin((an - wax) / 2) / 0.32) ** 2)) * (0.4 + 0.6 * wilt);
          k = (rib - 0.5) * 0.2 + sq * 0.2 * wilt - crease * 0.15 - fold * 0.32 + 0.08;
          cav = (1 - rib) * 0.4 + crease * 0.6 + fold * 0.9;
          feat = rib * 0.7 * (1 - fold);
          dz = n2(Math.cos(an) * 1.5 + o2 + (e > 0 ? 9 : 0), Math.sin(an) * 1.5) * 0.0018 * K * sm(0.6, 1, Math.abs(e));
        } else if (head) {
          const sp = Math.exp(-((Math.sin(an) / 0.25) ** 2));
          k = -sp * 0.3;
          cav = sp * 0.8;
          feat = 0.3;
        } else {
          const gr = Math.exp(-((Math.sin((an - wax) / 2) / 0.2) ** 2)),
            wr = ridge(a / 3 + n2(a * 0.2 + o2, an) * 1.5);
          k = -gr * 0.25 + Math.cos(2 * (an - wax)) * 0.18 * wilt + (wr - 0.5) * 0.1 * crease;
          cav = gr * 0.7 + (1 - wr) * crease * 0.5;
          feat = 0.2;
        }
        k = (1 + k * g) * swell * flare;
        const X1 = (rx * cr - ry * sr) * k,
          Y1 = (rx * sr + ry * cr) * k;
        const px = cx + mx + X1,
          py = cy + my + Y1;
        row.push([
          px,
          py,
          q[2] + dz,
          q[2] - P.z0,
          an * P.r,
          u,
          j / ns,
          clamp(cav) * Math.min(1, g),
          feat,
          k - 1,
          px - q[0],
          py - q[1],
          dz,
        ]);
      }
      pts.push(row);
    }
    grid(P, pts, 0, 1, true);
    if (!cap) return;
    for (const e of [0, 1]) {
      const ring = pts[e ? nu : 0],
        c = [0, 0, 0],
        c0 = [0, 0, 0],
        sg = e ? 1 : -1;
      for (let j = 0; j < ns; j++)
        for (let k = 0; k < 3; k++) {
          c[k] += ring[j][k] / ns;
          c0[k] += (ring[j][k] - ring[j][10 + k]) / ns;
        }
      const mk = (k, dz, cav, feat) =>
        ring.map((p, j) => {
          const P1 = [0, 1, 2].map((t) => c[t] + (p[t] - c[t]) * k + (t === 2 ? dz : 0)),
            P0 = [0, 1, 2].map((t) => c0[t] + (p[t] - p[10 + t] - c0[t]) * k);
          return [
            P1[0],
            P1[1],
            P1[2],
            p[3] + dz,
            (j / ns) * TAU * P.r * k,
            e,
            j / ns,
            cav,
            feat,
            0,
            P1[0] - P0[0],
            P1[1] - P0[1],
            P1[2] - P0[2],
          ];
        });
      if (inner > 0) {
        const depth = -sg * P.r * 3,
          inn = inner + 0.12;
        grid(P, [mk(1, 0, 0, 0.5), mk(0.9, sg * P.r * 0.08, 0, 0.8), mk(inn + 0.03, 0, 0.2, 0.5)], 3, sg, true);
        grid(
          P,
          [
            mk(inn + 0.03, 0, 0.5, 0),
            mk(inn - 0.04, depth * 0.3, 0.9, 0),
            mk(inn * 0.8, depth, 1, 0),
            mk(0.05, depth * 1.2, 1, 0),
          ],
          1,
          sg,
          true,
        );
      } else grid(P, [mk(1, 0, 0, 0), mk(0.02, 0, 0, 0)], 3, sg, true);
    }
  };
  return { slab, tube };
}
