import { cl, ss, mix, gs, hyp, layer, followNormals, ones } from './util.js';
import { HEAD, EYE } from './params.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function eyeFrame(e) {
  let up = cross(e.open.axis, e.tangent);
  if (dot(up, e.up) < 0) up = up.map((v) => -v);
  return { e, c: e.center, ax: e.open.axis, tg: e.tangent, up, r: e.radius, sg: Math.sign(e.center[2]) };
}

export function headLayer(X) {
  const { n, P, nc, K, C, spec, part, B, BI } = X,
    Q = HEAD,
    L = layer(X, 'lkHead');
  const mouth = spec.marks.mouth,
    nose = spec.marks.nose;
  const eyes = spec.eyes.map(eyeFrame),
    eyeOf = (z) => (eyes[0].sg * z >= 0 ? eyes[0] : eyes[1]);
  const legW = X.weight(/^[FH][RL]_(hum|rad|mc|toe)/);
  const piv = [0.25, 0.325];
  const grow = (x, y, z, o) => {
    const f = ss(0.2, 0.29, x) * ss(0.27, 0.335, y);
    const g = Q.grow * f;
    const fwd = Q.muzzle * cl((x - 0.355) / 0.04);
    o[0] = Math.max(0, x - piv[0]) * g * 0.6 + fwd;
    o[1] = Math.max(0, y - piv[1]) * g;
    o[2] = z * g;
    return o;
  };
  const shape = (x, y, z, o) => {
    const az = Math.abs(z),
      sg = z < 0 ? -1 : 1;
    const rf = gs(x, 0.295, 0.035) * gs(y, 0.36, 0.025) * ss(0.02, 0.055, az);
    let dz = Q.ruff * rf;
    dz += az * Q.skullW * gs(x, 0.29, 0.04) * ss(0.37, 0.41, y);
    dz += az * Q.muzzleW * gs(x, 0.37, 0.02) * ss(0.39, 0.36, y);
    dz += az * Q.neckW * gs(x, 0.215, 0.05) * ss(0.2, 0.27, y);
    o[2] += sg * dz;
    return o;
  };
  for (const E of eyes) E.d = grow(...E.c, [0, 0, 0]);
  const nd = grow(nose[0] - 0.006, nose[1], 0, [0, 0, 0]);
  const warp = (x, y, z, o) => {
    grow(x, y, z, o);
    shape(x, y, z, o);
    const E = eyeOf(z),
      er = hyp(x - E.c[0], y - E.c[1], z - E.c[2]);
    if (er < 0.036) {
      const t = (1 - ss(E.r + 0.006, 0.036, er)) * ss(0, 0.01, Math.abs(z));
      for (let c = 0; c < 3; c++) o[c] = mix(o[c], E.d[c], t);
    }
    return o;
  };
  const ears = [1, -1].map((sg) => {
    const b1 = B[BI[sg > 0 ? 'earR1' : 'earL1']],
      b2 = B[BI[sg > 0 ? 'earR2' : 'earL2']];
    const a = b1.head,
      t = b2.tail,
      ax = [t[0] - a[0], t[1] - a[1], t[2] - a[2]],
      len = hyp(...ax);
    const d = warp(...a, [0, 0, 0]);
    d[2] += sg * Q.earOut;
    return { a, ax: ax.map((v) => v / len), len, d };
  });
  const earD = (A, x, y, z, o) => {
    const r = [x - A.a[0], y - A.a[1], z - A.a[2]],
      h = dot(r, A.ax),
      t = h / A.len;
    const wk = Q.earW * ss(-0.1, 0.3, t) * (1 - 0.5 * ss(0.6, 1.05, t)),
      hk = Q.earH * ss(0, 0.3, t);
    for (let c = 0; c < 3; c++) o[c] = A.d[c] + (r[c] - A.ax[c] * h) * wk + A.ax[c] * h * hk;
    return o;
  };
  const o = [0, 0, 0],
    o2 = [0, 0, 0];
  const inR = (x, y) => x > 0.12 && y > 0.19;
  for (let v = 0; v < n; v++) {
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = P[3 * v + 2];
    if (!inR(x, y)) continue;
    const k = part[v];
    if (k === 3) {
      L.D.set(nd, 3 * v);
      continue;
    }
    if (k === 1 || k === 2) {
      L.D.set(eyeOf(z).d, 3 * v);
      continue;
    }
    if (k === 5) {
      L.D.set(earD(ears[z < 0 ? 1 : 0], x, y, z, o), 3 * v);
      continue;
    }
    warp(x, y, z, o);
    const w = 1 - ss(0.2, 0.6, legW[v]);
    for (let c = 0; c < 3; c++) L.D[3 * v + c] = o[c] * w;
  }
  L.sW = ones(nc);
  for (let s = 0; s < nc; s++) {
    const r = 3 * K * s,
      x = C.pos[r],
      y = C.pos[r + 1],
      z = C.pos[r + 2],
      v = X.sv[s];
    if (!inR(x, y) || X.len[s] < 0.006) continue;
    const k = part[v];
    if (k === 1 || k === 2) continue;
    const az = Math.abs(z),
      sg = z < 0 ? -1 : 1;
    if (k === 5) {
      const A = ears[z < 0 ? 1 : 0];
      earD(A, x, y, z, o);
      for (let i = 1; i < K; i++) {
        const q = r + 3 * i;
        earD(A, C.pos[q], C.pos[q + 1], C.pos[q + 2], o2);
        for (let c = 0; c < 3; c++) L.sD[q + c] = o2[c] - o[c];
      }
      continue;
    }
    const w = 1 - ss(0.2, 0.6, legW[v]);
    if (w <= 0) continue;
    const rf = gs(x, 0.3, 0.03) * gs(y, 0.362, 0.022) * ss(0.03, 0.055, az);
    const nk = gs(x, 0.215, 0.04) * ss(0.24, 0.3, y);
    const sc = (Q.ruffFur * rf + Q.neckFur * nk) * w,
      len = X.len[s];
    warp(x, y, z, o);
    const e = r + 3 * (K - 1);
    warp(C.pos[e], C.pos[e + 1], C.pos[e + 2], o2);
    for (let i = 1; i < K; i++) {
      const q = r + 3 * i,
        t = i / (K - 1);
      for (let c = 0; c < 3; c++) L.sD[q + c] = (C.pos[q + c] - C.pos[r + c]) * sc + (o2[c] - o[c]) * t * w;
      L.sD[q + 2] += sg * Q.ruffFur * rf * 0.6 * len * t;
    }
    if (sc > 0) L.sW[s] = 1 + 0.3 * sc;
  }
  followNormals(X, L);
  L.eyes = eyes.map((E) => ({ d: E.d }));
  L.marks = { nose: nd, mouth: grow(...mouth, [0, 0, 0]) };
  return L;
}

export function eyeLayer(X) {
  const { n, P, m, part, spec } = X,
    Q = EYE,
    L = layer(X, 'lkEye');
  const eyes = spec.eyes.map(eyeFrame),
    eyeOf = (z) => (eyes[0].sg * z >= 0 ? eyes[0] : eyes[1]);
  L.dB = new Float32Array(3 * n);
  for (let v = 0; v < n; v++) {
    const k = part[v];
    if (k === 3 || k === 5 || k === 4) continue;
    const E = eyeOf(P[3 * v + 2]),
      q = [P[3 * v] - E.c[0], P[3 * v + 1] - E.c[1], P[3 * v + 2] - E.c[2]],
      d = hyp(...q);
    if (k === 0 && d > 0.03) continue;
    const sc = Q.size * (k === 0 ? (1 - ss(E.r + 0.004, 0.03, d)) * ss(0.004, 0.014, Math.abs(P[3 * v + 2])) : 1);
    for (let c = 0; c < 3; c++) L.D[3 * v + c] = (q[c] - E.ax[c] * E.r * Q.sink) * sc;
    if (k !== 2 || !m.blink) continue;
    const bl = [m.blink[3 * v], m.blink[3 * v + 1], m.blink[3 * v + 2]];
    const hw = E.r * Math.sin(E.e.open.halfW),
      X_ = dot(q, E.tg) / hw,
      upper = dot(bl, E.up) < 0;
    const corner = ss(0.3, 0.95, Math.abs(X_));
    const shut = cl((upper ? Q.lidUp : Q.lidDown) + Q.taper * corner, 0, 0.6);
    for (let c = 0; c < 3; c++) {
      L.D[3 * v + c] += bl[c] * shut * (1 + sc);
      L.dB[3 * v + c] = bl[c] * ((1 - shut) * (1 + sc) - 1);
    }
  }
  L.eyes = eyes.map((E) => ({
    d: E.ax.map((a) => -a * E.r * Q.sink * Q.size),
    size: 1 + Q.size,
    up: 1 - Q.lidUp,
    down: 1 - Q.lidDown * 0.4,
    pupil: 1 + Q.pupil,
    iris: 1 + Q.iris,
    gain: Q.gain,
    hue: Q.hue,
  }));
  return L;
}

export function throatLayer(X) {
  const { nc, K, C, part, dom, B } = X,
    Q = HEAD,
    L = layer(X, 'lkThroat');
  const ok = B.map((b) => /^(head|jaw|neck)/.test(b.name));
  for (let s = 0; s < nc; s++) {
    const r = 3 * K * s,
      x = C.pos[r],
      y = C.pos[r + 1],
      z = C.pos[r + 2],
      v = X.sv[s];
    if (x < 0.2 || x > 0.36 || y > 0.36 || y < 0.26 || part[v] || !ok[dom[v]]) continue;
    const ny = C.nrm[3 * s + 1];
    const w = gs(x, 0.275, 0.035) * gs(y, 0.322, 0.018) * ss(-0.2, -0.7, ny) * (1 - ss(0.03, 0.055, Math.abs(z)));
    if (w < 0.02) continue;
    const e = r + 3 * (K - 1),
      dx = C.pos[e] - x,
      dy = C.pos[e + 1] - y,
      dz = C.pos[e + 2] - z,
      l = hyp(dx, dy, dz) || 1e-3;
    const tl = Math.max(l, Q.throatLen * (0.8 + 0.4 * (((s * 2654435761) >>> 0) / 4294967296)));
    const tx = -0.75 * tl,
      ty = -0.66 * tl,
      tz = (dz / l) * tl * 0.5;
    for (let i = 1; i < K; i++) {
      const q = r + 3 * i,
        t = i / (K - 1);
      L.sD[q] = (tx - dx) * t * w;
      L.sD[q + 1] = (ty - dy) * t * t * w;
      L.sD[q + 2] = (tz - dz) * t * w;
    }
  }
  return L;
}
