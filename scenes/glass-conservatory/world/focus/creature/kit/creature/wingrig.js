const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lp = (a, b, t) => a + (b - a) * t;

const soft = (x, m) => m * Math.tanh(x / m);

export const NX = 14,
  NY = 18,
  NLAT = NX * NY,
  LATI = Math.ceil(NLAT / 4);

function cover(M, w, g, nx, ny) {
  const m = new Float32Array(nx * ny),
    [v0, nv] = w.verts;
  for (let k = v0; k < v0 + nv; k++) {
    const i = Math.round((M.v[k * 3] - g.x0) / g.dx),
      j = Math.round((M.v[k * 3 + 1] - g.y0) / g.dy);
    if (i >= 0 && j >= 0 && i < nx && j < ny) m[j * nx + i] = 1;
  }
  const [t0, nt] = w.tris;
  for (let t = t0; t < t0 + nt; t++) {
    let x = 0,
      y = 0;
    for (let q = 0; q < 3; q++) {
      const k = M.i[t * 3 + q] * 3;
      x += M.v[k] / 3;
      y += M.v[k + 1] / 3;
    }
    const i = Math.round((x - g.x0) / g.dx),
      j = Math.round((y - g.y0) / g.dy);
    if (i >= 0 && j >= 0 && i < nx && j < ny) m[j * nx + i] = 1;
  }
  return m;
}

function eigenmodes(nx, ny, mass, stiff, pin, count) {
  const n = nx * ny,
    nb = [],
    dg = new Float64Array(n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        e = [];
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ii = i + a,
          jj = j + b;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const q = jj * nx + ii,
          w = 0.5 * (stiff[k] + stiff[q]);
        e.push(q, w);
        dg[k] += w;
      }
      nb.push(e);
    }
  const modes = [];
  for (let m = 0; m < count; m++) {
    let x = new Float64Array(n),
      b = new Float64Array(n);
    for (let k = 0; k < n; k++)
      x[k] = pin[k] ? 0 : 1 + Math.sin(k * (1.7 + m)) * 0.5 + (m ? (k % nx) / nx - Math.floor(k / nx) / ny : 0);
    const orth = (v) => {
      for (const u of modes) {
        let d = 0;
        for (let k = 0; k < n; k++) d += u[k] * v[k] * mass[k];
        for (let k = 0; k < n; k++) v[k] -= d * u[k];
      }
      let d = 0;
      for (let k = 0; k < n; k++) d += v[k] * v[k] * mass[k];
      d = 1 / Math.sqrt(d || 1);
      for (let k = 0; k < n; k++) v[k] *= d;
    };
    orth(x);
    for (let it = 0; it < 16; it++) {
      for (let k = 0; k < n; k++) b[k] = mass[k] * x[k];
      for (let s = 0; s < 30; s++)
        for (let k = 0; k < n; k++) {
          if (pin[k]) {
            x[k] = 0;
            continue;
          }
          let r = b[k];
          const e = nb[k];
          for (let q = 0; q < e.length; q += 2) r += e[q + 1] * x[e[q]];
          x[k] += 1.6 * (r / dg[k] - x[k]);
        }
      orth(x);
    }
    modes.push(x);
  }
  return modes.map((u) => {
    let mx = 0;
    for (let k = 0; k < n; k++) if (mass[k] > 0.5 && Math.abs(u[k]) > Math.abs(mx)) mx = u[k];
    return Float32Array.from(u, (v) => cl(v / (mx || 1), -1.3, 1.3));
  });
}

export function wingRig(W, M, hinge) {
  const fb = W.fore.box,
    hb = W.hind.box;
  const xmax = Math.max(fb[2], hb[2]),
    ymin = Math.min(fb[1], hb[1]),
    ymax = Math.max(fb[3], hb[3]);
  const g = { x0: -0.12, y0: ymin - 0.16 };
  g.dx = (xmax + 0.14 - g.x0) / (NX - 1);
  g.dy = (ymax + 0.14 - g.y0) / (NY - 1);
  const F = cover(M, W.fore, g, NX, NY),
    H = cover(M, W.hind, g, NX, NY);
  const scan = (w, f) => {
    const [v0, nv] = w.verts;
    for (let k = v0; k < v0 + nv; k++) f(M.v[k * 3], M.v[k * 3 + 1]);
  };
  let lead = -9,
    ftr = 9,
    hlo = 9,
    tip = [0, 9];
  scan(W.fore, (x, y) => {
    if (x > 0.3 && x < 0.7) {
      lead = Math.max(lead, y);
      ftr = Math.min(ftr, y);
    }
  });
  scan(W.hind, (x, y) => {
    hlo = Math.min(hlo, y);
    if (y < tip[1]) tip = [x, y];
  });
  if (lead < ftr) {
    lead = 0.15;
    ftr = -0.35;
  }
  const rows = 40,
    lo = new Float32Array(rows).fill(9),
    hi = new Float32Array(rows).fill(-9),
    rh = (hb[3] - hb[1]) / rows;
  scan(W.hind, (x, y) => {
    const r = cl(Math.floor((y - hb[1]) / rh), 0, rows - 1);
    lo[r] = Math.min(lo[r], x);
    hi[r] = Math.max(hi[r], x);
  });
  let tailY = hlo + 0.12,
    tailX = tip[0],
    inner = 0,
    ni = 0;
  for (let r = 0; r < rows; r++) {
    if (hi[r] - lo[r] > 0.16) {
      tailY = hb[1] + r * rh;
      break;
    }
    if (hi[r] > lo[r]) tailX = (hi[r] + lo[r]) / 2;
  }
  for (let r = 0; r < rows; r++) {
    const y = hb[1] + (r + 0.5) * rh;
    if (y < tailY + 0.35 && y > tailY + 0.05 && lo[r] < 9) {
      inner += lo[r];
      ni++;
    }
  }
  inner = ni ? inner / ni : 0.03;
  const hasTail = tailY - hlo > 0.08;
  if (!hasTail) tailY = hlo + 0.1;
  const mass = new Float64Array(NLAT),
    stiff = new Float64Array(NLAT),
    pin = new Uint8Array(NLAT);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = g.x0 + i * g.dx,
        y = g.y0 + j * g.dy,
        r = Math.hypot(x - hinge[0], y);
      const on = F[k] || H[k];
      mass[k] = on ? 1 : 0;
      const front = ss(ftr - 0.1, lead, y),
        back = ss(tailY + 0.3, tailY - 0.1, y);
      stiff[k] = on
        ? (0.35 + 2.5 * Math.exp(-r * 3.5) + 1.6 * front * F[k] + 0.5 * (F[k] && H[k] ? 1 : 0)) * (1 - 0.6 * back)
        : 0.25;
      if (r < 0.13 || (x < hinge[0] + 0.02 && y > -0.12)) pin[k] = 1;
    }
  const [m1, m2] = eigenmodes(NX, NY, mass, stiff, pin, 2);
  const at = (m, x, y) =>
    m[cl(Math.round((y - g.y0) / g.dy), 0, NY - 1) * NX + cl(Math.round((x - g.x0) / g.dx), 0, NX - 1)];
  if (at(m1, 0.8, -0.15) + at(m1, 0.35, tailY + 0.1) < 0) m1.forEach((v, k) => (m1[k] = -v));
  if (at(m2, 0.85, -0.15) < at(m2, 0.3, tailY + 0.1)) m2.forEach((v, k) => (m2[k] = -v));
  const L = Math.max(0.5, lead - tailY),
    T = {
      tw: new Float32Array(NLAT),
      cam: new Float32Array(NLAT),
      lag: new Float32Array(NLAT),
      tor: new Float32Array(NLAT),
      tail: new Float32Array(NLAT),
      env: new Float32Array(NLAT),
      row: new Float32Array(NLAT),
      s: new Float32Array(NLAT),
      on: new Uint8Array(NLAT),
      fl: new Float32Array(NLAT),
      cup: new Float32Array(NLAT),
      rest: new Float32Array(NLAT),
      arch: new Float32Array(NLAT),
      hit: new Uint8Array(NLAT),
    };
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        s = g.x0 + i * g.dx - hinge[0],
        sp = Math.max(0, s),
        sn = Math.min(sp, 1.15),
        y = g.y0 + j * g.dy,
        u = (lead - y) / L,
        grow = ss(0, 0.45, sp),
        e1 = cl(m1[k]);
      T.arch[k] = 0.2 * (1 - ss(0.05, 0.8, sp)) * ss(-0.02, 0.15, sp) - 0.25 * ss(0.3, 1.1, sp);
      T.s[k] = s;
      T.on[k] = (F[k] || H[k]) && s > 0.1 ? 1 : 0;
      T.tw[k] = -Math.pow(Math.min(sp, 1.1), 1.1);
      T.cam[k] = grow * (1 - 2 * cl(u, -0.2, 1)) * (1 - 0.7 * ss(1, 1.35, u));
      T.lag[k] = (0.55 + 0.45 * ss(0, 0.7, sp)) * (0.65 * ss(0.15, 1.05, u) + 0.5 * e1 * ss(0.1, 0.5, u));
      T.tor[k] = -0.15 * m2[k] * grow;
      T.tail[k] = ss(0.08, -0.2, y - tailY) * (0.7 + 0.3 * ss(0, 0.3, sp));
      T.env[k] = sn * (0.35 + 0.65 * sn) * (1.15 - 0.15 * sn) * (0.85 + 0.4 * e1);
      T.row[k] = ss(0.2, 1.2, u) * ss(0, 0.8, sn);
      T.rest[k] = 0.33 * T.cam[k] + 0.08 * T.tw[k] - 0.12 * ss(0.6, 1.2, u) * ss(0, 0.6, sp);
      T.hit[k] = F[k] || H[k] ? 1 : 0;
      T.fl[k] = hinge[0] * 0.7 * (1 - ss(-0.02, 0.22, s));
      T.cup[k] =
        0.06 * Math.sin(Math.PI * cl(u)) * Math.sin(Math.PI * cl(sp / 1.1)) +
        0.04 * ss(0.55, 1.1, u) * ss(0.05, 0.35, sp);
    }
  const j0 = cl(Math.round((lead - 0.22 * L - g.y0) / g.dy), 1, NY - 2),
    jm = cl(Math.round((lead - 0.5 * L - g.y0) / g.dy), 0, NY - 1);
  return {
    g,
    hinge,
    lead,
    ftr,
    tailY,
    tailX,
    hlo,
    hasTail,
    inner,
    m1,
    m2,
    F,
    H,
    T,
    j0,
    jm,
    C: new Float32Array(NLAT),
    Hh: new Float32Array(NLAT),
    Ph: new Float32Array(NLAT),
    O: new Float32Array(NLAT * 3),
    D: new Float32Array(NLAT),
    D2: new Float32Array(NLAT),
    Q: new Float32Array(NLAT * 3),
    A: new Float32Array(NY),
    E: new Float32Array(NY),
  };
}

export const GAIN = {
  bend: 0.6,
  drag: 0.62,
  lag: 0.32,
  trail: 0.5,
  tail: 0.95,
  twist: 0.6,
  camber: 0.6,
  loadCamber: 0.38,
  rest: 1,
  row: 0.2,
  budget: 1.9,
};

export function solveWing(R, q, out) {
  const { g, hinge, C, Hh, Ph, T, j0, jm } = R,
    G = GAIN;
  const shut = q.shut,
    open = 1 - shut;
  let a = lp(q.a, 1.5708, shut);
  const air = q.air || 0,
    sat = lp(1, 0, air),
    lift = (v, g) => Math.tanh(v * g) / Math.tanh(g);
  const L0 = lift(q.load, 1.5),
    D0 = lift(q.drag, 1.5),
    T0 = q.twist * lp(1, 0.85, air),
    C0 = q.camber;
  const sum = Math.abs(L0) + 0.8 * Math.abs(D0) + 0.6 * Math.abs(T0) + 0.6 * Math.abs(C0),
    bud = G.budget,
    kb = sum > bud ? (bud + 0.35 * Math.tanh((sum - bud) / 1.2)) / sum : 1;
  const ld = L0 * kb,
    dr = D0 * kb;
  let bend = soft((G.bend * ld + G.drag * dr) * (1.2 + 0.15 * air), 1 + 0.1 * air) * open;
  const rest =
    G.rest * open * (1 - 0.4 * Math.min(1, Math.abs(ld) + Math.abs(dr))) * (q.side ? 1.08 : 0.97) * (1 + 0.4 * sat);
  const up = Math.max(0.04, 1.62 - a),
    dn = Math.max(0.1, a + 1.3);
  bend = bend > 0 ? soft(bend, up) : -soft(-bend, dn);
  const lag = soft((G.lag * ld + G.trail * dr) * (1 + 0.2 * sat), 0.62) * open;
  const tail = G.tail * soft(dr * 0.9 + ld * 0.5, 1.1) * lp(1, 0.3, shut);
  const tw = G.twist * T0 * kb * open,
    tor = soft(dr + 0.5 * ld, 1.2) * open * 0.7;
  const cam = soft(G.loadCamber * ld * (ld > 0 ? 1 : 0.7) * open + G.camber * C0 * kb * open, 1.0);
  const rowK = soft(G.row * (ld + 1.2 * dr), 0.14) * open,
    ws = 1 + 0.08 * q.ws,
    wc = 1 - 0.03 * q.ws;
  for (let k = 0; k < NLAT; k++)
    Ph[k] = soft(
      rest * T.rest[k] + tw * T.tw[k] + cam * T.cam[k] + lag * T.lag[k] + tor * T.tor[k] + tail * T.tail[k],
      1.05,
    );
  const y0 = g.y0 + j0 * g.dy;
  for (let i = 0; i < NX; i++) {
    let c = y0,
      h = 0;
    C[j0 * NX + i] = c;
    Hh[j0 * NX + i] = 0;
    for (let k = (j0 - 1) * NX + i; k >= 0; k -= NX) {
      const f = 0.5 * (Ph[k] + Ph[k + NX]);
      c -= g.dy * wc * Math.cos(f);
      h += g.dy * wc * Math.sin(f);
      C[k] = c;
      Hh[k] = h;
    }
    c = y0;
    h = 0;
    for (let k = (j0 + 1) * NX + i; k < NLAT; k += NX) {
      const f = 0.5 * (Ph[k] + Ph[k - NX]);
      c += g.dy * wc * Math.cos(f);
      h -= g.dy * wc * Math.sin(f);
      C[k] = c;
      Hh[k] = h;
    }
    const sh = 0.5 * Hh[jm * NX + i] * (1 - Math.min(1, Math.abs(tw * T.tw[i]) * 2));
    for (let k = i; k < NLAT; k += NX) Hh[k] -= sh;
  }
  const cp = Math.cos(q.plane),
    spn = Math.sin(q.plane),
    upM = up + 0.1,
    dnM = dn + 0.1;
  const lay = (kh, kt) => {
    let worst = 0;
    for (let j = 0; j < NY; j++) {
      const y = g.y0 + j * g.dy;
      let o = 0,
        z = 0,
        prev = 0,
        th0 = a;
      for (let i = 0, k = j * NX; i < NX; i++, k++) {
        const s = T.s[k];
        let th = (bend * T.env[k] + rowK * T.row[k] + rest * T.arch[k]) * kt;
        th = a + (th > 0 ? soft(th, upM) : -soft(-th, dnM));
        const sl = s > 0 ? s * ws : s;
        if (i === 0) {
          o = sl * Math.cos(a);
          z = sl * Math.sin(a);
        } else {
          const d = sl - prev,
            tm = 0.5 * (th + th0);
          o += d * Math.cos(tm);
          z += d * Math.sin(tm);
        }
        prev = sl;
        th0 = th;
        const h = Hh[k] * kh,
          cc = y + (C[k] - y) * kh;
        let oo = hinge[0] + o - h * Math.sin(th);
        const uu = z + h * Math.cos(th);
        if (T.on[k] && 0.01 - oo > worst) worst = 0.01 - oo;
        if (shut > 0) oo = lp(oo, 0.008 + T.fl[k] + T.cup[k] + 0.3 * Math.abs(h), shut);
        out[k * 3] = cc * cp + uu * spn;
        out[k * 3 + 1] = uu * cp - cc * spn + hinge[1];
        out[k * 3 + 2] = oo;
      }
    }
    return worst;
  };
  const d0 = lay(1, 1);
  let kh0 = 1,
    kt0 = 1;
  if (d0 > 0.03 && shut < 1) {
    const room = d0 - lay(0, 1),
      kh = room > 1e-4 ? cl(1 - (d0 - 0.03) / room, 0.15, 1) : 1,
      d2 = lay(kh, 1);
    if (d2 > 0.05) {
      const d3 = lay(kh, 0.3);
      kt0 = lp(0.3, 1, cl((0.05 - d3) / Math.max(1e-4, d2 - d3)));
      lay(kh, kt0);
    }
    kh0 = kh;
  }
  const B = q.bloom;
  if (B) {
    if (shut < 1) {
      let need = 0;
      for (let k = 0; k < NLAT; k++)
        if (T.hit[k] && T.s[k] > 0.25) {
          const d = sink(B, out, k);
          if (d > 0) need = Math.max(need, (d / T.s[k]) * ss(0.25, 0.6, T.s[k]));
        }
      if (need > 0) {
        a = Math.min(Math.max(a, 1.2), a + soft(need * 1.3, 0.6) * B.w * open);
        lay(kh0, kt0);
      }
    }
    clearWing(R, out, B);
  }
  return out;
}

export function bloomOf(L) {
  if (L === false) return [];
  if (!L) return null;
  return (Array.isArray(L) ? L : [L])
    .filter((b) => b?.pos)
    .map((b) => {
      const n = b.normal || [0, 1, 0],
        l = Math.hypot(n[0], n[1], n[2]) || 1;
      return { pos: [...b.pos], n: [n[0] / l, n[1] / l, n[2] / l], rad: b.radius || 0.039 };
    });
}

export const crown = (u) => 0.06 - 0.26 * u * u * u;

function sinkAt(B, x, y, z) {
  x -= B.c[0];
  y -= B.c[1];
  z -= B.c[2];
  const n = B.n,
    h = x * n[0] + y * n[1] + z * n[2];
  const r = Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)),
    u = r / B.rad;
  const d = B.rad * crown(Math.min(u, 1)) + B.gap - Math.max(0, r - B.rad) * 0.9 - h,
    e = 0.05;
  return d <= -e ? 0 : d >= e ? d : ((d + e) * (d + e)) / (4 * e);
}
const sink = (B, o, k) => sinkAt(B, o[k * 3], o[k * 3 + 1], o[k * 3 + 2]);

function clearWing(R, o, B) {
  const { T, D, D2, j0, g, A: A_, E: E_ } = R,
    [nx, ny, nz] = B.n;
  let deep = 0;
  for (let k = 0; k < NLAT; k++) if (T.hit[k]) deep = Math.max(deep, sink(B, o, k));
  if (deep <= 0) return;
  const ic = cl(Math.round((0.12 - g.x0) / g.dx), 0, NX - 1);
  const walk = (solveIt) => {
    let dx = 0,
      dy = 0,
      dz = 0,
      lift = 0;
    for (let j = j0 - 1; j >= 0; j--) {
      const a = ((j + 1) * NX + ic) * 3,
        b = (j * NX + ic) * 3,
        ex = o[b] - o[a],
        ey = o[b + 1] - o[a + 1],
        ez = o[b + 2] - o[a + 2];
      const l = Math.hypot(ex, ey, ez) || 1e-6,
        up = ex * nx + ey * ny + ez * nz,
        tx = ex - nx * up,
        ty = ey - ny * up,
        tz = ez - nz * up,
        t = Math.hypot(tx, ty, tz);
      let d = 0;
      if (solveIt) {
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          if (T.hit[k]) d = Math.max(d, sinkAt(B, o[k * 3] + dx, o[k * 3 + 1] + dy, o[k * 3 + 2] + dz));
        }
        A_[j] = d = Math.min(d, 0.5 * l);
      } else d = E_[j];
      if (d < 0.1 * l && lift > 0) {
        let m = 0;
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          if (T.hit[k])
            m = Math.max(
              m,
              sinkAt(
                B,
                o[k * 3] + dx - nx * 0.2 * l,
                o[k * 3 + 1] + dy - ny * 0.2 * l,
                o[k * 3 + 2] + dz - nz * 0.2 * l,
              ),
            );
        }
        d -= Math.min(lift, Math.max(0, 0.2 * l - m)) * (1 - d / (0.1 * l));
      }
      if (d !== 0 && t > 1e-5) {
        const u2 = cl(up + d, Math.min(up, -0.9 * l), Math.max(up, 0.55 * l)),
          f = Math.sqrt(Math.max(0, l * l - u2 * u2)) / t - 1,
          e = u2 - up;
        dx += tx * f + nx * e;
        dy += ty * f + ny * e;
        dz += tz * f + nz * e;
        lift += e;
      }
      if (!solveIt)
        for (let i = 0; i < NX; i++) {
          const k = (j * NX + i) * 3;
          R.Q[k] = dx;
          R.Q[k + 1] = dy;
          R.Q[k + 2] = dz;
        }
    }
  };
  walk(true);
  for (let j = 0; j < j0; j++) {
    let s = 0;
    for (let q = -1; q <= 5; q++) {
      const m = j - q;
      if (m >= 0 && m < j0) s += A_[m] * [0.12, 0.22, 0.2, 0.17, 0.13, 0.1, 0.06][q + 1];
    }
    E_[j] = s * 1.15 * B.w;
  }
  walk(false);
  for (let k = 0; k < j0 * NX * 3; k++) o[k] += R.Q[k];
  let any = 0;
  for (let k = 0; k < NLAT; k++) {
    D[k] = T.hit[k] ? Math.min(0.15, sink(B, o, k)) * B.w : 0;
    any = Math.max(any, D[k]);
  }
  if (any <= 0) return;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      let m = 0;
      for (let b = -2; b <= 2; b++)
        for (let c = -2; c <= 2; c++) {
          const ii = i + c,
            jj = j + b;
          if (ii >= 0 && jj >= 0 && ii < NX && jj < NY) m = Math.max(m, D[jj * NX + ii] * (1 - 0.13 * (b * b + c * c)));
        }
      D2[j * NX + i] = m;
    }
  for (let k = 0; k < NLAT; k++) {
    const d = D2[k];
    o[k * 3] += nx * d;
    o[k * 3 + 1] += ny * d;
    o[k * 3 + 2] += nz * d;
  }
}
