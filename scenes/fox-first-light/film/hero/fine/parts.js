import { clamp, sat, ss, mix, n3, h3, rng } from './field.js';
import { VS, XS } from './prep.js';

function mark(O, o, r, f, sh, k = 0) {
  O.XF[o * 8] = r[0] - O.F[o * 10];
  O.XF[o * 8 + 1] = r[1] - O.F[o * 10 + 1];
  O.XF[o * 8 + 2] = r[2] - O.F[o * 10 + 2];
  O.XS[o * XS + 15] = Math.round((0.1 + 0.3 * sat(sh)) * 127);
  O.B[o * VS + 38] = (Math.round(sat(k) * 7) << 5) | Math.round(sat(f * 0.5 + 0.5) * 31);
}

const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const s8 = (x) => (x <= -1 ? -127 : x >= 1 ? 127 : Math.round(x * 127));
const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function stemMaps(G) {
  if (G.maps) return G.maps;
  const NS = 48;
  G.maps = G.stems.map((st, k) => {
    const s0 = -0.6,
      ds = 0.02,
      n = Math.ceil((st.len + 1.2) / ds) + 1,
      H = new Float32Array(n * NS),
      W = new Float32Array(n * NS),
      V = new Int32Array(n * NS).fill(-1),
      CR = new Float32Array(n * NS);
    const { I, wid, FR, SID, WM, Q, MS } = G;
    for (let t = 0; t < I.length; t += 3) {
      const a = wid[I[t]];
      if (SID[a] !== k || WM[a] !== 0 || MS[a * 6 + 5] < 0.5) continue;
      for (let e = 0; e < 3; e++) {
        const g = wid[I[t + e]],
          i = Math.round((FR[g * 8] - s0) / ds);
        if (i < 0 || i >= n) continue;
        const j = ((Math.floor((FR[g * 8 + 1] / 6.2831853 + 0.5) * NS) % NS) + NS) % NS,
          o = i * NS + j;
        H[o] += FR[g * 8 + 2];
        W[o]++;
        V[o] = I[t + e];
        if (!G.dead) CR[o] = Math.max(CR[o], MS[g * 6], G.B[I[t + e] * VS + 36] / 255);
      }
    }
    for (let o = 0; o < H.length; o++) if (W[o]) H[o] /= W[o];
    for (let it = 0; it < 12; it++) {
      const H2 = H.slice(),
        W2 = W.slice();
      for (let i = 0; i < n; i++)
        for (let j = 0; j < NS; j++) {
          const o = i * NS + j;
          if (W[o]) continue;
          let s = 0,
            c = 0,
            v = -1;
          for (const [di, dj] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const ii = i + di;
            if (ii < 0 || ii >= n) continue;
            const p = ii * NS + ((j + dj + NS) % NS);
            if (W[p]) {
              s += H[p];
              c++;
              v = V[p];
            }
          }
          if (c) {
            H2[o] = s / c;
            W2[o] = 1;
            V[o] = v;
          }
        }
      H.set(H2);
      W.set(W2);
    }
    const at = (s, ang) => {
      const fi = clamp((s - s0) / ds, 0, n - 1.001),
        fj = ((((ang / 6.2831853 + 0.5) * NS - 0.5) % NS) + NS) % NS,
        i = fi | 0,
        j = fj | 0,
        u = fi - i,
        v = fj - j,
        j1 = (j + 1) % NS;
      return (
        (H[i * NS + j] * (1 - v) + H[i * NS + j1] * v) * (1 - u) +
        (H[(i + 1) * NS + j] * (1 - v) + H[(i + 1) * NS + j1] * v) * u
      );
    };
    const centre = (s) => {
      const A = st.acc,
        L = st.line;
      let i = 0;
      while (i < L.length - 2 && A[i + 1] < s) i++;
      const t = (s - A[i]) / (A[i + 1] - A[i] || 1);
      return {
        c: [0, 1, 2].map((q) => L[i][q] + (L[i + 1][q] - L[i][q]) * t),
        d: nz([0, 1, 2].map((q) => L[i + 1][q] - L[i][q])),
      };
    };
    const dir = (ang) => {
      const c = Math.cos(ang),
        s = Math.sin(ang);
      return [st.u[0] * c + st.v[0] * s, st.u[1] * c + st.v[1] * s, st.u[2] * c + st.v[2] * s];
    };
    const crust = (s, ang, da, hw) => {
      let m = 0;
      for (let a = 0; a <= 8; a++)
        for (let b = -1; b <= 1; b++) {
          const i = clamp(Math.round((s + b * hw - s0) / ds), 0, n - 1),
            j = ((Math.floor(((ang + (da * a) / 8) / 6.2831853 + 0.5) * NS) % NS) + NS) % NS;
          m = Math.max(m, CR[i * NS + j]);
        }
      return m;
    };
    return { at, centre, dir, st, crust };
  });
  return G.maps;
}

function setCol(O, o, r, g, b) {
  O.B[o * VS + 24] = u8(Math.sqrt(r));
  O.B[o * VS + 25] = u8(Math.sqrt(g));
  O.B[o * VS + 26] = u8(Math.sqrt(b));
}
function setX(O, o, a, b, c, d) {
  O.B[o * VS + 28] = u8(a);
  O.B[o * VS + 29] = u8(b);
  O.B[o * VS + 30] = u8(c);
  O.B[o * VS + 31] = u8(d);
}
function setT(O, o, t, w = 1) {
  O.S[o * VS + 32] = s8(t[0]);
  O.S[o * VS + 33] = s8(t[1]);
  O.S[o * VS + 34] = s8(t[2]);
  O.S[o * VS + 35] = s8(w);
}

function sheet(O, G, src, P, nu, nv, attr, skip, twoSided, thick = 0) {
  const W = nv + 1,
    nrm = new Array(P.length);
  const get = (i, j) => P[clamp(i, 0, nu) * W + clamp(j, 0, nv)];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const a = get(i - 1, j),
        b = get(i + 1, j),
        c = get(i, j - 1),
        d = get(i, j + 1);
      nrm[i * W + j] = nz(cr([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]));
    }
  for (let side = 0; side < (twoSided ? 2 : 1); side++) {
    const v0 = O.n,
      sg = side ? -1 : 1;
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const p = P[i * W + j],
          n = nrm[i * W + j],
          o = O.copy(G, src),
          off = thick * 0.5 * sg;
        O.pos(o, p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off);
        O.nrm(o, n[0] * sg, n[1] * sg, n[2] * sg);
        attr(o, i / nu, j / nv, side, i, j);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        if (skip && skip(i, j)) continue;
        const a = v0 + i * W + j,
          b = a + W,
          c = b + 1,
          d = a + 1;
        if (side) {
          O.tri(a, c, b);
          O.tri(a, d, c);
        } else {
          O.tri(a, b, c);
          O.tri(a, c, d);
        }
      }
  }
  return nrm;
}

const at3 = (M, s, ang, r) => {
  const { c } = M.centre(s),
    n = M.dir(ang);
  return [c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r];
};

function peel(O, G, M, src, s, ang, R, E, o) {
  const len = o.len,
    wid = o.wid,
    sg = o.sg,
    r0 = Math.max(0.05, M.at(s, ang));
  const hug = o.hug,
    nu = hug ? o.minU || 22 : clamp(Math.round(len / (E * 1.3)), o.minU || 6, 28),
    nv = hug ? o.minV || 7 : clamp(Math.round(wid / (E * 1.1)), 2, 14);
  const seed = R() * 100,
    ph = R() * 6,
    tongues = hug ? 3 + Math.floor(R() * 3) : wid > 0.035 ? 2 + Math.floor(R() * 3) : 1;
  const tl = [];
  for (let k = 0; k < tongues; k++) tl.push(k === 0 ? 1 : R.r(hug ? 0.8 : 0.55, 1));
  const reach = [],
    skew = R.r(-0.6, 0.6);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      f = Math.min(tongues - 1e-3, v * tongues),
      k = Math.floor(f),
      q = f - k;
    const notch = tongues > 1 && f > 0.3 && f < tongues - 0.3 ? 0.7 + 0.3 * ss(0, 0.25, Math.min(q, 1 - q)) : 1;
    if (hug) {
      reach.push(
        clamp(
          tl[k] * (0.93 + 0.07 * notch) -
            0.08 * Math.abs(v - 0.5 - skew * 0.5) +
            (h3(j, (seed * 10) | 0, 3) - 0.5) * 0.1,
          0.7,
          1.05,
        ),
      );
      continue;
    }
    reach.push(
      clamp(
        tl[k] * notch * (1 - 0.3 * Math.abs(v - 0.5 - skew * 0.5)) +
          0.07 * n3(v * 17, seed, 1) +
          0.04 * n3(v * 43, seed, 4),
        0.3,
        1.1,
      ),
    );
  }
  const rollLen = hug ? Math.min(len * 0.65, hug.rad * hug.turn * 0.8) : 0,
    flat = len - rollLen;
  const P = new Array((nu + 1) * (nv + 1)),
    ROOT = new Array(P.length);
  const { d: ax } = M.centre(s);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      rk = 0.8 + 0.4 * (0.5 + 0.5 * n3(v * 2.5, seed, 9));
    let x = 0,
      h = -0.0015;
    const dl = (len * reach[j]) / nu,
      nf = Math.round(nu * 0.45),
      L = len * reach[j];
    const along = (i) =>
      !hug
        ? i * dl
        : i <= nf
          ? (i / nf) * Math.min(flat, L)
          : Math.min(flat, L) + ((i - nf) / (nu - nf)) * Math.max(0, L - flat);
    let b0 = 0;
    for (let i = 0; i <= nu; i++) {
      const t = along(i) / len;
      if (hug) {
        const u = along(i);
        if (u <= flat) {
          x = u;
          h = -0.0015 + hug.rise * ss(0.0, 1, u / flat);
        } else {
          const q = (u - flat) / rollLen,
            kk = 0.75 + 0.5 * (hug.lean ? v : 1 - v),
            th = q * hug.turn * (1.15 - 0.3 * (kk - 0.75) * 2),
            r1 = hug.rad * kk,
            rr = r1 * (1 - 0.35 * q);
          x = flat + Math.sin(th) * rr;
          h = hug.rise - 0.0015 + r1 - Math.cos(th) * rr;
        }
      }
      const narrow = mix(1, o.taper ?? 0.45, ss(0.2, 1, t));
      const rag = 1 + 0.25 * n3(t * 9, j < nv / 2 ? 1 : 5, seed) + 0.12 * n3(t * 31, j < nv / 2 ? 3 : 8, seed);
      const off = (v - 0.5) * wid * narrow * rag + (o.skewS || 0) * x + 0.004 * Math.sin(t * 5 + ph);
      const a2 = ang + (sg * x) / r0,
        s2 = s + off;
      let base = mix(M.at(s2, a2), r0, 0.6 * ss(0, 0.6, t));
      if (hug) {
        if (along(i) <= flat) b0 = Math.max(M.at(s2, a2), M.at(s, a2));
        base = b0;
      }
      const cup = (o.cup || 0) * ((v - 0.5) * 2) ** 2 * ss(0, 0.5, t);
      const wave = 0.0015 * n3(t * 7, v * 3, seed) * t + (o.twist || 0) * (v - 0.5) * t;
      const p = at3(M, s2, a2, base + h + cup + wave + 0.0025);
      p[1] -= (o.droop || 0) * t * t * len;
      P[i * (nv + 1) + j] = p;
      ROOT[i * (nv + 1) + j] = at3(M, s2, ang + (sg * x * 0.5) / r0, M.at(s2, ang + (sg * x * 0.5) / r0) - 0.004);
      if (hug) continue;
      const th = o.lift * ss(0.0, 0.35, t) + o.roll * rk * Math.pow(ss(o.rollAt ?? 0.45, 1.05, t), 1.5);
      x += Math.cos(th) * dl;
      h += Math.sin(th) * dl;
    }
  }
  emitSheet(O, G, M, src, P, ROOT, nu, nv, ang, ax, R, (i, j) => [(i / nu) * reach[j], j / nv], len, wid, sg, o);
}

function flap(O, G, M, src, s, ang, R, E, o) {
  const len = o.len,
    wid = o.wid,
    dir = o.dir,
    r0 = Math.max(0.05, M.at(s, ang));
  const nu = clamp(Math.round(wid / E), 3, 10),
    nv = clamp(Math.round(len / (E * 1.2)), 6, 28),
    seed = R() * 100;
  const P = new Array((nu + 1) * (nv + 1)),
    ROOT = new Array(P.length),
    reach = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      env = Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * v)), 0.7);
    reach.push(clamp(env * (0.75 + 0.45 * n3(v * 6, seed, 2)) + 0.18 * n3(v * 25, seed, 6), 0.08, 1.2));
  }
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      a2 = ang + ((v - 0.5) * len) / r0,
      base = M.at(s, a2),
      dl = (wid * reach[j]) / nu;
    let y = 0,
      h = -0.001;
    const rk = 0.7 + 0.6 * (0.5 + 0.5 * n3(v * 4, seed, 11));
    for (let i = 0; i <= nu; i++) {
      const t = (i * dl) / wid,
        s2 = s + dir * y,
        b2 = mix(M.at(s2, a2), base, 0.5);
      P[i * (nv + 1) + j] = at3(M, s2, a2, b2 + h + 0.002);
      ROOT[i * (nv + 1) + j] = at3(M, s2, a2, b2 - 0.004);
      const th = o.lift + o.roll * rk * t * t;
      y += Math.cos(th) * dl;
      h += Math.sin(th) * dl;
    }
  }
  emitSheet(
    O,
    G,
    M,
    src,
    P,
    ROOT,
    nu,
    nv,
    ang,
    M.centre(s).d,
    R,
    (i, j) => [(i / nu) * reach[j], j / nv],
    wid,
    len,
    dir,
    { ...o, flap: true },
  );
}

function emitSheet(O, G, M, src, P, ROOT, nu, nv, ang, ax, R, tv, len, wid, sg, o) {
  const W = nv + 1,
    k0 = nv >> 1,
    pa = P[k0],
    pb = P[W + k0],
    pc = P[k0 + 1];
  const fn = cr([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]);
  const outer = dt(fn, M.dir(ang)) > 0 ? 0 : 1;
  const gu = G.UV[src * 4 + 2],
    gv = G.UV[src * 4 + 3],
    u0 = R() * 10,
    v0 = R() * 10,
    tone = o.tone ?? R.r(0.9, 1.05);
  const tan = nz(cr(ax, M.dir(ang))),
    dead = G.dead;
  const inner = dead ? [0.34, 0.27, 0.21] : [0.6, 0.5, 0.43],
    outc = dead ? [0.42, 0.39, 0.35] : [0.74, 0.71, 0.67];
  sheet(
    O,
    G,
    src,
    P,
    nu,
    nv,
    (q, u, v, side, i, j) => {
      const [t, vv] = tv(i, j),
        inn = side !== outer;
      const du = o.flap ? (vv - 0.5) * wid : sg * t * len,
        dv = o.flap ? sg * t * len : (vv - 0.5) * wid;
      O.F[q * 10 + 4] = u0 + du * 1.2;
      O.F[q * 10 + 5] = v0 + dv * 1.2;
      O.B[q * VS + 27] = u8(mix(0.7, 1, ss(0, 0.4, t)) * (inn ? 0.9 : 1));
      setT(O, q, tan, 1);
      const sh = (inn ? 0.2 : 0) + 0.3 * (1 - ss(0, 0.3, t));
      mark(O, q, ROOT[i * W + j], mix(-0.3, 0.25, ss(0, 0.6, t)), sh, !inn && !dead ? 0.6 : 0);
      if (!inn && o.bark !== false) {
        O.XF[q * 8 + 6] = gu + du;
        O.XF[q * 8 + 7] = gv + dv;
        O.B[q * VS + 28] = 0;
        O.B[q * VS + 29] = 0;
        O.B[q * VS + 30] = 0;
        if (dead) {
          O.XB[q * XS + 20] = u8(0.6);
          O.XB[q * XS + 16] = 0;
        } else {
          O.B[q * VS + 36] = 0;
          O.XB[q * XS + 16] = u8(0.55);
          O.XB[q * XS + 19] = u8(0.55);
          setT(O, q, tan, 0.6);
        }
        O.XB[q * XS + 23] = 0;
        return;
      }
      O.B[q * VS + 15] = 5;
      const c = inn ? inner : outc;
      setCol(O, q, c[0] * tone, c[1] * tone, c[2] * tone);
      setX(O, q, inn ? 0.8 : 0, t, vv, 0);
      O.B[q * VS + 36] = u8(0.6);
      O.B[q * VS + 37] = 0;
      if (dead) {
        O.XF[q * 8 + 6] = (t - 0.4) * 0.5;
        O.XF[q * 8 + 7] = 0;
      } else {
        O.XF[q * 8 + 6] = 544;
        O.XF[q * 8 + 7] = 0.2;
        O.XB[q * XS + 18] = u8(1);
        O.XB[q * XS + 19] = u8(0.55);
      }
      O.XB[q * XS + 23] = 0;
    },
    null,
    true,
    o.thick || 0.0006,
  );
}

function splinter(O, G, src, a, b, w, th, side, R, E, o = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = Math.hypot(...d),
    f = nz(d);
  let sx = cr(f, cr(side, f));
  if (Math.hypot(...sx) < 1e-4) sx = cr(f, [0.3, 1, 0.2]);
  sx = nz(sx);
  const up = nz(cr(sx, f));
  const ns = clamp(Math.round((L / E) * 0.4), 2, 8),
    K = 6,
    seed = R() * 50,
    tip = o.tip ?? R.r(0.3, 0.7),
    bend = o.bend || [0, 0, 0];
  const prof = [],
    jag = [];
  for (let k = 0; k < K; k++) {
    prof.push(R.r(0.75, 1.2));
    jag.push(R.r(-0.25, 0.1));
  }
  const gu = G.UV[src * 4 + 2],
    gv = G.UV[src * 4 + 3],
    tone = o.tone ?? R.r(0.8, 1.15),
    col = o.col || [0.28, 0.235, 0.19];
  const ring = [];
  for (let i = 0; i <= ns; i++) {
    const t = i / ns,
      sc = mix(1, tip, Math.pow(t, o.pow || 2)) * (1 + 0.1 * n3(t * 6, seed, 0));
    const c = [0, 1, 2].map((q) => a[q] + d[q] * t + bend[q] * t * t),
      row = [];
    for (let k = 0; k < K; k++) {
      const an = ((k + 0.5) / K) * 6.2832,
        cx = Math.cos(an),
        cy = Math.sin(an),
        pr = prof[k] * (1 + 0.12 * n3(t * 8, k, seed)),
        ex = jag[k] * L * t * t * t;
      row.push(
        [0, 1, 2].map(
          (q) => c[q] + sx[q] * cx * w * sc * pr + up[q] * cy * th * mix(1, Math.max(tip, 0.4), t) * pr + f[q] * ex,
        ),
      );
    }
    ring.push({ row, c });
  }
  const vert = (p, n, t, uu, k) => {
    const v = O.copy(G, src);
    O.pos(v, p[0], p[1], p[2]);
    O.nrm(v, n[0], n[1], n[2]);
    O.B[v * VS + 15] = 1;
    setCol(O, v, col[0] * tone, col[1] * tone, col[2] * tone);
    O.B[v * VS + 27] = u8(mix(o.ao0 ?? 0.6, 1, ss(0, 0.6, t)));
    setX(O, v, o.rot ?? 0.4, 0, 0, 0);
    setT(O, v, sx, 1);
    O.B[v * VS + 36] = u8(0.88);
    O.B[v * VS + 37] = 0;
    O.F[v * 10 + 4] = seed + uu;
    O.F[v * 10 + 5] = t * L;
    O.XF[v * 8 + 6] = gu + uu;
    O.XF[v * 8 + 7] = gv + t * L;
    if (G.dead) {
      O.XB[v * XS + 20] = u8(0.55);
      O.XB[v * XS + 16] = 0;
    }
    O.XB[v * XS + 23] = 0;
    mark(O, v, a, mix(-0.5, 0.35, ss(0, 0.7, t)) + (k % 2) * 0.1, 0.4 * (1 - ss(0, 0.4, t)), 0.7);
    return v;
  };
  for (let k = 0; k < K; k++) {
    const k1 = (k + 1) % K,
      v0 = O.n;
    let fl = false;
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        p = ring[i].row[k],
        q = ring[i].row[k1],
        r2 = ring[Math.min(ns, i + 1)].row[k],
        r1 = ring[Math.max(0, i - 1)].row[k];
      let n = nz(cr([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r2[0] - r1[0], r2[1] - r1[1], r2[2] - r1[2]]));
      const out = [0, 1, 2].map((e) => p[e] + q[e] - 2 * ring[i].c[e]);
      const f2 = dt(n, out) < 0;
      if (i === 0) fl = f2;
      if (f2) n = n.map((v) => -v);
      vert(p, n, t, (k / K) * w * 5, k);
      vert(q, n, t, ((k + 1) / K) * w * 5, k);
    }
    for (let i = 0; i < ns; i++) {
      const p = v0 + i * 2;
      if (fl) {
        O.tri(p, p + 3, p + 1);
        O.tri(p, p + 2, p + 3);
      } else {
        O.tri(p, p + 1, p + 3);
        O.tri(p, p + 3, p + 2);
      }
    }
  }
  const last = ring[ns],
    cv = vert(last.c, f, 1, 0, 0),
    rv = last.row.map((p, k) => vert(p, f, 1, k * 0.005, k));
  for (let k = 0; k < K; k++) {
    const p = last.row[k],
      q = last.row[(k + 1) % K],
      c = last.c;
    const n = cr([p[0] - c[0], p[1] - c[1], p[2] - c[2]], [q[0] - c[0], q[1] - c[1], q[2] - c[2]]);
    if (dt(n, f) > 0) O.tri(cv, rv[k], rv[(k + 1) % K]);
    else O.tri(cv, rv[(k + 1) % K], rv[k]);
  }
}

export function layout(G) {
  if (G.pieces) return G.pieces;
  const maps = stemMaps(G),
    { I, wid, Q, MS, FR, WM, SID, SN } = G,
    y0 = G.src.seat.y,
    R = rng((G.src.seed || 1) * 31 + 7);
  const nt = I.length / 3,
    tileOf = new Int32Array(nt);
  for (const T of G.tiles) for (const t of T.tris) tileOf[t] = T.id;
  const cand = [],
    cum = [];
  let tot = 0;
  for (let t = 0; t < nt; t++) {
    const a = wid[I[t * 3]],
      b = wid[I[t * 3 + 1]],
      c = wid[I[t * 3 + 2]];
    if (WM[a] > 1 || MS[a * 6 + 4] < 0.6) continue;
    const u = [Q[b * 3] - Q[a * 3], Q[b * 3 + 1] - Q[a * 3 + 1], Q[b * 3 + 2] - Q[a * 3 + 2]],
      v = [Q[c * 3] - Q[a * 3], Q[c * 3 + 1] - Q[a * 3 + 1], Q[c * 3 + 2] - Q[a * 3 + 2]];
    tot += 0.5 * Math.hypot(...cr(u, v));
    cand.push(t);
    cum.push(tot);
  }
  const pick = () => {
    const x = R() * tot;
    let lo = 0,
      hi = cum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < x) lo = m + 1;
      else hi = m;
    }
    return cand[lo];
  };
  const info = (t) => {
    const ia = I[t * 3],
      a = wid[ia],
      b = wid[I[t * 3 + 1]],
      c = wid[I[t * 3 + 2]];
    return {
      t,
      ia,
      a,
      m: WM[a],
      M: maps[SID[a]],
      sid: SID[a],
      s: FR[a * 8],
      ang: FR[a * 8 + 1],
      crust: MS[a * 6],
      bare: MS[a * 6 + 1],
      cover: MS[a * 6 + 2],
      p: [0, 1, 2].map((k) => (Q[a * 3 + k] + Q[b * 3 + k] + Q[c * 3 + k]) / 3),
      n: [SN[a * 3], SN[a * 3 + 1], SN[a * 3 + 2]],
    };
  };
  const out = G.tiles.map(() => []);
  G.pieces = out;
  if (!cand.length) return out;
  const add = (q, kind, o) => {
    out[tileOf[q.t]].push({ kind, q, o, seed: (R() * 1e9) | 0 });
  };
  const groups = [];
  const clear = (p, d) => groups.every((g) => Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]) > d);
  if (!G.dead) {
    const byS = G.stems.map(() => []);
    for (let i = 0; i < cand.length; i += 3) byS[SID[wid[I[cand[i] * 3]]]].push(cand[i]);
    byS.forEach((C, k) => {
      if (C.length < 50) return;
      let a0 = R() * 6.28;
      for (let y = 0.7 + R() * 0.1, n = 0; y < 3.4; y += R.r(0.05, 0.09), n++) {
        const ang = a0 + n * 2.4 + R.r(-0.4, 0.4);
        let best = null,
          bd = 1e9;
        for (let tr = 0; tr < 400; tr++) {
          const t = C[(R() * C.length) | 0],
            a = wid[I[t * 3]];
          if (WM[a] !== 0 || MS[a * 6] > 0.15) continue;
          let da = FR[a * 8 + 1] - ang;
          da -= 6.2832 * Math.round(da / 6.2832);
          const d = Math.abs(Q[a * 3 + 1] - y0 - y) * 3 + Math.abs(da) * 0.15;
          if (d < bd) {
            bd = d;
            best = t;
          }
        }
        if (best === null || bd > 0.5) continue;
        const q = info(best),
          r0 = q.M.at(q.s, q.ang);
        if (G.UV[q.ia * 4 + 2] < 400 || r0 < 0.07 || !clear(q.p, 0.08)) continue;
        const sc = clamp(r0 / 0.15, 0.7, 1.3),
          len = R.r(0.2, 0.3) * sc,
          w = R.r(0.028, 0.055) * sc;
        let sg = R() < 0.5 ? 1 : -1;
        if (q.M.crust(q.s, q.ang, (sg * len * 0.7) / r0, w * 0.5) > 0.3) {
          sg = -sg;
          if (q.M.crust(q.s, q.ang, (sg * len * 0.7) / r0, w * 0.5) > 0.3) continue;
        }
        groups.push(q.p);
        add(q, 'peel', {
          s: q.s,
          ang: q.ang,
          len,
          wid: w,
          sg,
          hug: { rise: R.r(0.012, 0.02), rad: R.r(0.016, 0.024), turn: R.r(2.6, 5), lean: R() < 0.5 },
          taper: R.r(0.65, 0.95),
          cup: R.r(0.002, 0.005),
          skewS: R.g() * 0.1,
          droop: R.r(0, 0.08),
          twist: R.g() * 0.012,
        });
        if (R() < 0.4)
          add(q, 'peel', {
            s: q.s + (R() < 0.5 ? -1 : 1) * R.r(0.03, 0.05) * sc,
            ang: q.ang + sg * R.r(0, 0.3),
            len: R.r(0.09, 0.15) * sc,
            wid: R.r(0.01, 0.016) * sc,
            sg,
            hug: { rise: R.r(0.006, 0.012), rad: R.r(0.009, 0.014), turn: R.r(2.5, 5) },
            taper: 0.6,
            minU: 14,
            minV: 3,
          });
      }
    });
    const want = Math.round(tot * 4);
    const pw = (a, b, e = 1.8) => a + (b - a) * Math.pow(R(), e);
    for (let tries = 0, n = 0; n < want && tries < want * 30; tries++) {
      const q = info(pick());
      if (
        q.m !== 0 ||
        G.UV[q.ia * 4 + 2] < 400 ||
        q.p[1] - y0 < 0.55 ||
        q.crust > 0.2 ||
        q.M.crust(q.s, q.ang - 0.5, 1.0, 0.03) > 0.35
      )
        continue;
      if (!clear(q.p, R.r(0.16, 0.26))) continue;
      groups.push(q.p);
      n++;
      const sc = clamp(q.M.at(q.s, q.ang) / 0.16, 0.65, 1.25),
        sg = R() < 0.5 ? 1 : -1,
        style = R(),
        k = 1 + Math.floor(R() * 3.4);
      let s = q.s;
      const strip = (ds, da, len, wid, g = sg) =>
        add(q, 'peel', {
          s: s + ds,
          ang: q.ang + da,
          len: len * sc,
          wid: wid * sc,
          sg: g,
          lift: R.r(0.15, 0.45),
          roll: pw(1.5, 5.5, 1.2),
          rollAt: R.r(0.2, 0.7),
          taper: R.r(0.2, 0.85),
          cup: R.r(0, 0.004),
          skewS: R.g() * 0.1,
          droop: pw(0, 0.2),
          twist: R.g() * 0.012,
        });
      if (style < 0.3) {
        strip(0, 0, R.r(0.12, 0.26), pw(0.025, 0.06, 1.3));
        for (let i = 0; i < k - 1; i++)
          strip((i ? 1 : -1) * R.r(0.03, 0.08) * sc, sg * R.r(-0.2, 0.4), pw(0.05, 0.16), pw(0.005, 0.012));
      } else if (style < 0.72) {
        for (let i = 0; i < k + 1; i++) {
          const w = i === 0 ? pw(0.014, 0.035, 1.2) : pw(0.005, 0.018);
          s -= (w + pw(0.006, 0.06)) * sc;
          strip(0, R.r(-0.3, 0.3), i === 0 ? R.r(0.1, 0.24) : pw(0.04, 0.2, 1.4), w, R() < 0.85 ? sg : -sg);
        }
      } else {
        const dir = R() < 0.7 ? -1 : 1;
        for (let i = 0; i < 1 + (k >> 1); i++)
          add(q, 'flap', {
            s: s - dir * i * R.r(0.03, 0.08),
            ang: q.ang + R.r(-0.3, 0.3),
            len: pw(0.07, 0.22, 1.2) * sc,
            wid: pw(0.014, 0.04, 1.3) * sc,
            dir,
            lift: R.r(0.15, 0.45),
            roll: R.r(0.8, 2.8),
          });
      }
    }
    return out;
  }
  const want = Math.round(tot * 2.2);
  for (let tries = 0, n = 0; n < want && tries < want * 40; tries++) {
    const q = info(pick());
    if (q.m !== 0 || q.cover > 0.3 || q.bare > 0.55 || (G.lying && q.n[1] < -0.5) || !clear(q.p, 0.25)) continue;
    groups.push(q.p);
    n++;
    const down = q.M.dir(q.ang + 0.1)[1] < q.M.dir(q.ang)[1] ? 1 : -1,
      sg = G.lying && R() < 0.75 ? down : R() < 0.5 ? 1 : -1,
      k = 1 + Math.floor(R() * 3);
    for (let i = 0; i < k; i++)
      add(q, 'peel', {
        s: q.s + i * R.r(0.05, 0.1) * (i % 2 ? 1 : -1),
        ang: q.ang + R.r(-0.1, 0.1),
        len: R.r(0.08, 0.18) * (i ? 0.7 : 1),
        wid: i ? R.r(0.01, 0.03) : R.r(0.03, 0.07),
        sg,
        lift: R.r(0.2, 0.4),
        roll: R.r(1.2, 3.5),
        rollAt: 0.3,
        taper: R.r(0.5, 0.85),
        thick: 0.002,
        droop: R.r(0.05, 0.2),
        skewS: R.r(-0.15, 0.15),
      });
  }
  const nS = Math.round(tot * 95);
  let made = 0;
  for (let tries = 0; tries < nS * 6 && made < nS; tries++) {
    const q = info(pick()),
      st = q.M.st;
    if (q.m === 0) {
      if (
        (G.keepBark && q.bare < 0.45) ||
        (q.bare < 0.3 && R() < 0.5) ||
        q.cover > 0.85 ||
        R() < 0.2 ||
        (G.lying && q.n[1] < -0.6)
      )
        continue;
      const { d } = q.M.centre(q.s),
        dir = R() < 0.5 ? 1 : -1,
        L = 0.08 + 0.2 * R() * R(),
        w = 0.004 + 0.011 * R() * R(),
        tip = R.r(0.1, 0.45),
        lift = R.r(0.012, 0.04);
      add(q, 'splinter', {
        a: q.p.map((v, e) => v - q.n[e] * 0.008),
        b: q.p.map((v, e) => v + d[e] * dir * L + q.n[e] * lift),
        w,
        th: w * 0.45,
        side: cr(d, q.n),
        tone: R.r(0.8, 1.4),
        tip,
      });
      made++;
    } else if (q.m === 1) {
      const end = q.s < st.len * 0.5 ? -1 : 1,
        nearEnd = Math.min(q.s, st.len - q.s) < 0.45;
      if (R() < (nearEnd ? 0.7 : 0.85)) continue;
      const { c: cc, d } = q.M.centre(q.s),
        o_ = nearEnd ? d.map((v) => v * end) : q.n,
        rad = nz([0, 1, 2].map((e) => q.p[e] - cc[e]));
      const sc = clamp(st.R / 0.16, 0.6, 1.3),
        col = [0, 1, 2].map((e) => (G.B[q.ia * VS + 24 + e] / 255) ** 2);
      const lean = nz([0, 1, 2].map((e) => o_[e] + q.n[e] * 0.25 + rad[e] * R.r(-0.08, 0.12) + R.g() * 0.05)),
        side = cr(lean, rad),
        nb = 1 + Math.floor(R() * 3);
      for (let i = 0; i < nb; i++) {
        const L = (i ? R.r(0.04, 0.1) : R.r(0.07, 0.16)) * sc * (nearEnd ? 1 : 0.6),
          w = (i ? R.r(0.004, 0.01) : R.r(0.012, 0.028)) * sc;
        const jit = [R.g() * 0.015, R.g() * 0.015, R.g() * 0.015],
          dir = nz(lean.map((v) => v + R.g() * 0.05));
        add(q, 'splinter', {
          a: q.p.map((v, e) => v + jit[e] * (i ? 1 : 0) - dir[e] * 0.04),
          b: q.p.map((v, e) => v + jit[e] * (i ? 1 : 0) + dir[e] * L),
          w,
          th: w * R.r(0.25, 0.45),
          side,
          col,
          tone: R.r(0.85, 1.2),
          tip: R.r(0.3, 0.75),
        });
        made++;
      }
    }
  }
  return out;
}

export function dress(G, T, O, E) {
  const list = layout(G)[T.id];
  for (const pc of list) {
    const R = rng(pc.seed),
      q = pc.q,
      o = pc.o;
    if (pc.kind === 'peel') peel(O, G, q.M, q.ia, o.s, o.ang, R, E, o);
    else if (pc.kind === 'flap') flap(O, G, q.M, q.ia, o.s, o.ang, R, E, o);
    else splinter(O, G, q.ia, o.a, o.b, o.w, o.th, o.side, R, E, o);
  }
}
