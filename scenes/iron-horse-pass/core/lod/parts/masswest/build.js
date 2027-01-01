//
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
//
const jog = (x, s) => {
  const i = Math.floor(x),
    f = x - i;
  const a = hash(i, s) - 0.5,
    b = hash(i + 1, s) - 0.5;
  return a + (b - a) * cl((f - 0.55) / 0.45, 0, 1);
};

export function blur(a, w, h, r, passes = 2) {
  r = Math.max(1, Math.round(r));
  let A = a.slice(),
    B = new Float32Array(a.length);
  const k = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let x = -r; x <= r; x++) s += A[o + cl(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        B[o + x] = s * k;
        s += A[o + Math.min(w - 1, x + r + 1)] - A[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += B[cl(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        A[y * w + x] = s * k;
        s += B[Math.min(h - 1, y + r + 1) * w + x] - B[Math.max(0, y - r) * w + x];
      }
    }
  }
  return A;
}

export const GRID = { u0: -30, u1: 140, y0: -112, y1: -14, cell: 0.25 };
//
export const chartX = (u, y, d) => (u <= 76 ? u : u + 1.3 * sm(76, 90, u) * cl(10 - 0.35 * (y + 60) - d, 0, 30));

//
export function readWall(F, pieces, others, stones = []) {
  const { u0, u1, y0, y1, cell } = GRID,
    w = Math.round((u1 - u0) / cell),
    h = Math.round((y1 - y0) / cell),
    n = w * h;
  const D = new Float32Array(n).fill(-1e9),
    S = new Float32Array(n),
    Gr = new Float32Array(n);
  const { ox, oz, ux, uz, nx, nz } = F;
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx,
      uv = P.uv,
      A = P.atlas,
      nv = p.length / 3,
      Q = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = p[i * 3] - ox,
        z = p[i * 3 + 2] - oz;
      const dd = x * nx + z * nz;
      Q[i * 3] = (chartX(x * ux + z * uz, p[i * 3 + 1], dd) - u0) / cell - 0.5;
      Q[i * 3 + 1] = (p[i * 3 + 1] - y0) / cell - 0.5;
      Q[i * 3 + 2] = dd;
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        ax = Q[a * 3],
        ay = Q[a * 3 + 1],
        bx = Q[b * 3],
        by = Q[b * 3 + 1],
        cx = Q[c * 3],
        cy = Q[c * 3 + 1];
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
      if (i0 > i1) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      if (j0 > j1) continue;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-9) continue;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const wb = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / det,
            wc = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det,
            wa = 1 - wb - wc;
          if (wa < -0.001 || wb < -0.001 || wc < -0.001) continue;
          const d = Q[a * 3 + 2] * wa + Q[b * 3 + 2] * wb + Q[c * 3 + 2] * wc,
            k = j * w + i;
          if (d <= D[k]) continue;
          D[k] = d;
          if (A && uv) {
            const tu = uv[a * 2] * wa + uv[b * 2] * wb + uv[c * 2] * wc,
              tv = uv[a * 2 + 1] * wa + uv[b * 2 + 1] * wb + uv[c * 2 + 1] * wc;
            const q = (cl((tv * A.h) | 0, 0, A.h - 1) * A.w + cl((tu * A.w) | 0, 0, A.w - 1)) * 4;
            S[k] = A.lit ? A.lit[q + 2] / 255 : 1;
            Gr[k] = A.aux ? sm(0.4, 0.8, A.aux[q + 3] / 255) : 0;
          } else S[k] = 1;
        }
    }
  }
  //
  for (let pass = 0; pass < 3; pass++)
    for (let k = w + 1; k < n - w - 1; k++)
      if (D[k] < -1e8) {
        let c = 0,
          q = -1;
        for (const e of [k - 1, k + 1, k - w, k + w])
          if (D[e] > -1e8) {
            c++;
            q = e;
          }
        if (c >= 2) {
          D[k] = D[q];
          S[k] = S[q];
          Gr[k] = Gr[q];
        }
      }
  const on = new Float32Array(n),
    top = new Float32Array(w).fill(-1e9);
  for (let k = 0; k < n; k++)
    if (D[k] > -1e8) {
      on[k] = 1;
      top[k % w] = y0 + ((k / w) | 0) * cell;
    }
  //
  for (let i = 0; i < w; i++) {
    let last = -40;
    for (let j = 0; j < h; j++)
      if (on[j * w + i]) {
        last = D[j * w + i];
        break;
      }
    for (let j = 0; j < h; j++) {
      const k = j * w + i;
      if (on[k]) last = D[k];
      else D[k] = last;
    }
  }
  const mark = (list, A, near, wt) => {
    for (const P of list) {
      const p = P.pos,
        st = 3 * Math.max(1, (p.length / 3 / 60000) | 0);
      for (let i = 0; i < p.length; i += st) {
        const x = p[i] - ox,
          z = p[i + 2] - oz,
          a = Math.floor((chartX(x * ux + z * uz, p[i + 1], x * nx + z * nz) - u0) / cell),
          b = Math.floor((p[i + 1] - y0) / cell);
        if (a >= 0 && b >= 0 && a < w && b < h && Math.abs(x * nx + z * nz - D[b * w + a]) < near) A[b * w + a] = wt;
      }
    }
  };
  const Pl = new Float32Array(n),
    St = new Float32Array(n);
  mark(others, Pl, 5, 1);
  mark(stones, St, 5, 1);
  return { ...GRID, w, h, n, D, S, Gr, Pl, St, on, top };
}

const pl = (K, x) => {
  if (x <= K[0][0]) return K[0][1] + ((x - K[0][0]) * (K[1][1] - K[0][1])) / (K[1][0] - K[0][0]);
  for (let i = 1; i < K.length; i++)
    if (x <= K[i][0]) {
      const a = K[i - 1],
        b = K[i];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  const a = K[K.length - 2],
    b = K[K.length - 1];
  return b[1] + ((x - b[0]) * (b[1] - a[1])) / (b[0] - a[0]);
};

//
//
//
//
export function carve(G, L, o = {}) {
  const { w, h, n, cell, u0, y0, D } = G,
    z = () => new Float32Array(n);
  const H = z(),
    Tn = z(),
    Cl = z();
  if (!G.Db) {
    G.Db = blur(D, w, h, 7 / cell, 2);
    G.Dm = blur(D, w, h, 2.5 / cell, 2);
    const Ds = blur(D, w, h, 0.5 / cell, 1);
    G.Rl = Float32Array.from(Ds, (v, k) => cl(v - G.Dm[k], -2, 2));
  }
  const J = L.JOINTS,
    C = L.COLUMNS,
    nj = J.length,
    ja = o.jog ?? 0.8;
  //
  const JU = new Float32Array(nj * h);
  for (let a = 0; a < nj; a++)
    for (let j = 0; j < h; j++) {
      const y = y0 + (j + 0.5) * cell;
      JU[a * h + j] = pl(J[a], y) + ja * (jog(y / 7 + a * 3.1, 11 + a) + 0.35 * jog(y / 2.2, 51 + a));
    }
  const flat = o.flat ?? 0.6,
    gain = o.gain ?? 1;
  for (let c = 0; c < C.length; c++) {
    const col = C[c],
      cuts = col.cuts,
      faces = col.faces,
      nf = cuts.length + 1;
    //
    const mid = [];
    for (let f = 0; f < nf; f++) {
      const yt = f ? cuts[f - 1][0] : cuts[0][0] + 16,
        yb = f < cuts.length ? cuts[f][0] : cuts[cuts.length - 1][0] - 16,
        ym = (yt + yb) / 2;
      mid.push([(pl(J[c], ym) + pl(J[c + 1], ym)) / 2, ym, (pl(J[c + 1], ym) - pl(J[c], ym)) / 2]);
    }
    const cu = mid[nf >> 1][0];
    const cutY = cuts.map((q, ci) => {
      const A = new Float32Array(w);
      for (let i = 0; i < w; i++) {
        const u = u0 + (i + 0.5) * cell;
        A[i] =
          q[0] -
          (q[1] ?? 0.35) * (u - cu) +
          ja * (jog(u / 5 + ci * 1.7, 100 + c * 13 + ci) + 0.3 * jog(u / 1.8, 300 + c * 13 + ci));
      }
      return A;
    });
    for (let j = 0; j < h; j++) {
      const y = y0 + (j + 0.5) * cell,
        l = JU[c * h + j],
        r = JU[(c + 1) * h + j];
      for (let i = Math.max(0, Math.ceil((l - u0) / cell - 0.5)); i < w; i++) {
        const u = u0 + (i + 0.5) * cell;
        if (u >= r) break;
        let f = 0;
        while (f < cuts.length && y < cutY[f][i]) f++;
        const F = faces[f] || faces[faces.length - 1],
          k = j * w + i,
          [mu, my] = mid[f],
          du = cl(u - mu, -14, 14),
          dy = cl(y - my, -14, 14);
        const out = F[0],
          gu = F[2] ?? 0.12 * Math.sign(F[1] || 1),
          gy = F[3] ?? -0.1 * Math.max(0, F[1]),
          cw = F[4] ?? 0;
        let tn = F[1],
          dv = 0;
        //
        if (F[5]) {
          const [ang, off, t2, o2] = F[5],
            ca = Math.cos(ang),
            sa = Math.sin(ang),
            e = du * ca + dy * sa - off + 0.4 * jog((dy * ca - du * sa) / 4, 900 + c * 7 + f);
          if (e > 0) {
            tn = t2;
            dv = (o2 ?? -1) - 0.15 * e;
          }
        }
        let v = (out + dv + gu * du + gy * dy) * gain + flat * cl(G.Db[k] - G.Dm[k], -3, 3);
        let t = tn + (o.grad ?? 0.15) * cl(-dy / 12, -1, 1) * Math.max(0, tn);
        //
        if (cw) {
          const e = cw > 0 ? r - u : u - l,
            ww = Math.abs(cw) * (0.7 + 0.6 * (jog(y / 6, 700 + c) + 0.5));
          if (e < ww) {
            Cl[k] = 1;
            v -= 1.2;
          }
        }
        //
        if (f > 0 && cuts[f - 1][2]) {
          const e = cutY[f - 1][i] - y;
          if (e < cuts[f - 1][2] * (0.7 + 0.6 * (jog(u / 5, 800 + c) + 0.5))) {
            Cl[k] = 1;
            v -= 1.2;
          }
        }
        H[k] = v;
        Tn[k] = t;
      }
    }
  }
  return { H, Tn, Cl };
}

//
export function bake(G, C, keep, o = {}) {
  const { w, h, n, cell, u0, y0 } = G;
  if (!G.R) {
    const room = new Float32Array(n),
      hold = new Float32Array(n),
      pl_ = blur(G.Pl, w, h, 1.5 / cell, 1),
      st = blur(G.St, w, h, 2 / cell, 1);
    const topS = blur(G.top, w, 1, 2 / cell, 1);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i,
          u = u0 + (i + 0.5) * cell,
          y = y0 + (j + 0.5) * cell;
        const [kp, ks, kg] = keep(u, y, G.D[k], topS[i] - y);
        hold[k] = ks * sm(u0 + 2, u0 + 14, u) * sm(y0, y0 + 4, y);
        room[k] = kp * kg * (1 - 0.4 * sm(0.03, 0.3, pl_[k])) * (1 - 0.7 * sm(0.02, 0.2, st[k]));
      }
    G.R = blur(room, w, h, 1.5 / cell, 2);
    const onD = blur(G.on, w, h, 2 / cell, 1);
    for (let k = 0; k < n; k++) hold[k] *= onD[k] > 0.01 ? 1 : 0;
    G.Hd = blur(hold, w, h, 1 / cell, 2);
    G.lit = blur(G.S, w, h, 3 / cell, 2);
  }
  const { R, Hd, lit } = G,
    lim = o.lim ?? 6,
    mv = o.move ?? 0.7;
  const H0 = new Float32Array(n);
  for (let k = 0; k < n; k++) H0[k] = cl(C.H[k], -lim, lim) * Hd[k];
  const H = blur(H0, w, h, 2, 1);
  //
  const slope = o.slope ?? 0.85,
    rise = o.rise ?? 0.65,
    rk = o.rk ?? 0.4;
  const top = new Float32Array(n),
    S = new Float32Array(n),
    Hc = blur(H0, w, h, 1, 1),
    Z = Float32Array.from(Hc, (v, k) => v + G.Rl[k] * rk);
  const sh = (k, t) => {
    top[k] = Math.max(t, Z[k]);
    S[k] = cl((t - Z[k] - 0.2 - rk * 0.5) / 0.5, 0, 1);
  };
  if (slope <= 1) {
    const fall = rise * cell * Math.hypot(1, slope);
    for (let i = 0; i < w; i++)
      for (let j = h - 1; j >= 0; j--) {
        let t = -1e9;
        if (i > 0) {
          const f = Math.min(h - 1.001, j + slope),
            jj = f | 0,
            a = f - jj,
            q = jj * w + i - 1;
          t = top[q] * (1 - a) + top[q + w] * a - fall;
        }
        sh(j * w + i, t);
      }
  } else {
    const sl = 1 / slope,
      fall = rise * cell * Math.hypot(1, sl);
    for (let j = h - 1; j >= 0; j--)
      for (let i = 0; i < w; i++) {
        let t = -1e9;
        if (j < h - 1) {
          const f = Math.max(0, i - sl),
            ii = f | 0,
            a = f - ii,
            q = (j + 1) * w + ii;
          t = top[q] * (1 - a) + top[q + 1] * a - fall;
        }
        sh(j * w + i, t);
      }
  }
  const Hb = blur(H, w, h, 2.5 / cell, 2),
    Hg = blur(H0, w, h, 3, 2),
    Sa = blur(S, w, h, 1, 1);
  const A = new Float32Array(n * 4),
    B = new Uint8Array(n * 4),
    M = new Float32Array(n),
    Q = new Float32Array(n),
    E = new Float32Array(n),
    b8 = (v) => cl(Math.round(v), 0, 255);
  //
  const upL = o.upL ?? 0.75,
    dnL = o.dnL ?? 1.7,
    shL = o.shL ?? 2.1,
    upS = o.upS ?? 1.5,
    dnS = o.dnS ?? 2.2,
    shS = o.shS ?? 2.0,
    clS = o.cleft ?? 2.2,
    away = o.away ?? 0.7,
    sunK = o.sunK ?? 0.4;
  const LW = new Float32Array(n),
    O = new Float32Array(n),
    gr = blur(G.Gr, w, h, 1, 1);
  for (let k = 0; k < n; k++) {
    const lw = sm(0.15, 0.6, lit[k]);
    LW[k] = lw;
    const t = cl(C.Tn[k], -1.2, 1.2);
    const up = upS + (upL - upS) * lw,
      dn = dnS + (dnL - dnS) * lw,
      sd = shS + (shL - shS) * lw;
    let e = t > 0 ? t * up : t * dn;
    e = Math.min(e, e + (-sd - e) * Sa[k] * (o.cast ?? 1));
    let oc = Math.max(Sa[k], Math.max(0, -t) * away);
    if (C.Cl[k]) {
      e = Math.min(e, -clS);
      oc = 1;
    }
    e *= 1 - 0.5 * gr[k];
    oc *= lw;
    //
    const fl = -(1.6 + 0.6 * lw) * (1 - 0.3 * oc) * (0.75 + 0.25 * sm(0, 0.5, G.S[k]));
    if (e < fl * 0.7) e = fl * 0.7 + fl * 0.3 * (1 - Math.exp((e - fl * 0.7) / (-fl * 0.3)));
    E[k] = e;
    O[k] = oc;
  }
  //
  const fit = (want, bias) => {
    let lo = -1,
      hi = 1.5,
      b = 0;
    for (let it = 0; it < 12; it++) {
      b = (lo + hi) / 2;
      let s = 0,
        m = 0;
      for (let j = 0; j < h; j += 4)
        for (let i = ((-5 - u0) / cell) | 0; i < w; i += 4) {
          const k = j * w + i,
            wt = Hd[k] * G.on[k] * (want ? LW[k] : 1 - LW[k]);
          if (wt < 0.01) continue;
          s += wt * 2 ** (E[k] + b) * (1 - sunK * O[k]);
          m += wt;
        }
      if (!m) return 0;
      if (s / m > 1) hi = b;
      else lo = b;
    }
    return b + bias;
  };
  const bL = fit(1, o.balL ?? 0.22),
    bS = fit(0, o.balS ?? 0.3);
  const Ea = blur(E, w, h, 1, 1),
    Oa = blur(O, w, h, 1, 1);
  const mvE = o.moveE ?? 0.8;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        q = k * 4,
        f = Hd[k],
        lw = LW[k];
      const gx = i > 0 && i < w - 1 ? (H[k + 1] - H[k - 1]) / (2 * cell) : 0,
        gy = j > 0 && j < h - 1 ? (H[k + w] - H[k - w]) / (2 * cell) : 0;
      const gl = Math.hypot(gx, gy),
        br = sm(1.5, 4, gl),
        t = cl(C.Tn[k], -1, 1) * f * lw;
      //
      let e = Ea[k] + (bS + (bL - bS) * lw) * (1 - 0.5 * gr[k]);
      if (i > 2 && i < w - 3 && j > 2 && j < h - 3) {
        const sx = (Hg[k + 2] - Hg[k - 2]) / (4 * cell),
          sy = (Hg[k + 2 * w] - Hg[k - 2 * w]) / (4 * cell),
          dk = sm(0.4, 1.6, sy * 0.7 - sx * 0.7);
        if (dk > 0) e = Math.min(e, e + (-1.4 - e) * dk);
      }
      e *= f;
      const u = u0 + i * cell;
      A[q] = Hg[k] * mv * (1 + (mvE - 1) * sm(76, 86, u)) * R[k];
      A[q + 1] = -t * 0.3;
      A[q + 2] = t * 0.2;
      A[q + 3] = f * (o.form ?? 0.65) * (1 - 0.3 * sm(0.5, 1.5, -e));
      const cav = cl(1 + (H[k] - Hb[k]) * 0.08, 0.7, 1.1);
      B[q] = b8(255 * (1 - Oa[k] * f));
      B[q + 1] = b8(128 * cav);
      B[q + 2] = b8(128 + 40 * e);
      B[q + 3] = b8(255 * br);
      if (f > 0.02) M[k] = 1;
      if (br > 0.3 && R[k] > 0.2) Q[k] = 1;
    }
  return { A, B, H, S, M: blur(M, w, h, 3 / cell, 1), Q: blur(Q, w, h, 0.6 / cell, 1), bal: [bL, bS] };
}
