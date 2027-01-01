const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const H2 = (i, j, s) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return mix(mix(H2(i, j, s), H2(i + 1, j, s), a), mix(H2(i, j + 1, s), H2(i + 1, j + 1, s), a), b);
}
const fbm = (x, y, s = 0, o = 4) => {
  let t = 0,
    a = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * vn(x, y, s + k);
    n += a;
    const q = 1.7 * x - 1.1 * y + 5.3;
    y = 1.1 * x + 1.7 * y + 1.7;
    x = q;
    a *= 0.5;
  }
  return t / n;
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const arr = (v) => (v && v.length >= 3 && Number.isFinite(v[0]) ? [v[0], v[1], v[2]] : null);

export function bodySize(s) {
  const h = arr(s.head?.position || s.head),
    t = arr(s.tail);
  if (h && t) {
    const L = Math.hypot(h[0] - t[0], h[1] - t[1], h[2] - t[2]);
    if (L > 1) return (L / 22) * 12;
  }
  return s.radius || 12;
}

function bodyOf(s, R) {
  const P = arr(s.position);
  if (!P) return [];
  const k = R / 12,
    out = [[P, 4.0 * k, 2]];
  const line = (a, b, r0, r1, n = 4, part = 1) => {
    if (!a || !b) return;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      out.push([[mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], mix(r0, r1, t) * k, part]);
    }
  };
  const head = arr(s.head?.position || s.head),
    chest = arr(s.chest) || P,
    tail = arr(s.tail);
  line(chest, head, 3.0, 2.2, 3, 3);
  line(P, tail, 2.6, 0.9, 6, 0);
  for (const w of s.wingtips || [s.wingL, s.wingR]) line(chest, arr(w), 3.2, 1.6, 5, 1);
  for (const f of s.feet || []) line(P, arr(f.position), 1.8, 1.0, 2, 0);
  if (!head && !tail) {
    const f = arr(s.forward) || [1, 0, 0];
    line(P, [P[0] + f[0] * R * 0.6, P[1], P[2] + f[2] * R * 0.6], 3, 2);
    line(P, [P[0] - f[0] * R, P[1], P[2] - f[2] * R], 3, 1);
  }
  return out;
}

export function survey(film, state, duration) {
  const views = [],
    bodies = [];
  const shots = film.shots || [{ start: 0, end: duration }];
  shots.forEach((S, si) => {
    const n = Math.max(3, Math.ceil((S.end - S.start) / 0.4));
    for (let i = 0; i <= n; i++) {
      const t = clamp(S.start + ((S.end - S.start) * i) / n, S.start + 0.01, S.end - 0.01);
      let c;
      try {
        c = film.camera(t);
      } catch {
        continue;
      }
      if (!c?.position) continue;
      const e = arr(c.position),
        f = norm(sub(c.target, e)),
        r = norm(cross(f, [0, 1, 0])),
        u = cross(r, f);
      let fov = c.fovY || 30;
      if (fov < 3) fov *= 57.3;
      const ty = Math.tan((fov * Math.PI) / 360),
        tx = ty * (16 / 9);
      const s = state(t),
        R = bodySize(s),
        body = bodyOf(s, R);
      const V = { t, si, e, f, r, u, tx, ty, body, P: arr(s.position), R, grounded: s.grounded || 0 };
      V.proj = (p) => {
        const d = sub(p, e),
          z = dot(d, f);
        return [dot(d, r) / (z * tx), dot(d, u) / (z * ty), z];
      };
      V.sil = body
        .map(([p, rad, part]) => {
          const q = V.proj(p);
          return [q[0], q[1], rad / (q[2] * ty), q[2], part ?? 1];
        })
        .filter((q) => q[3] > 1);
      V.dist = V.P ? V.proj(V.P)[2] : 100;
      if (V.sil.length) {
        let x0 = 9,
          x1 = -9,
          y0 = 9,
          y1 = -9;
        for (const q of V.sil) {
          x0 = Math.min(x0, q[0] - q[2] * 0.5625);
          x1 = Math.max(x1, q[0] + q[2] * 0.5625);
          y0 = Math.min(y0, q[1] - q[2]);
          y1 = Math.max(y1, q[1] + q[2]);
        }
        V.box = [x0, y0, x1, y1];
      }
      views.push(V);
      bodies.push(V);
    }
  });
  return views;
}

export function buildHabitatGrid(W, cfg = {}) {
  const has = (k) => !!(W.layers && W.layers[k]);
  const qAge = has('age') ? (x, z) => W.sample('age', x, z) : () => 1;
  const H = (x, z) => W.height(x, z);
  const ext = W.extent || 7000,
    lim = ext / 2 - 40;
  const C = cfg.cell || 16,
    N = Math.ceil((2 * lim) / C),
    X0 = -lim;
  const gx = (i) => X0 + (i + 0.5) * C,
    gi = (x) => clamp(Math.floor((x - X0) / C), 0, N - 1);
  const hgt = new Float32Array(N * N),
    lava = new Float32Array(N * N).fill(1e4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hgt[j * N + i] = H(gx(i), gx(j));
  const chamfer = (D) => {
    const a = C,
      b = C * 1.414;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        let v = D[k];
        if (i > 0) v = Math.min(v, D[k - 1] + a);
        if (j > 0) {
          v = Math.min(v, D[k - N] + a);
          if (i > 0) v = Math.min(v, D[k - N - 1] + b);
          if (i < N - 1) v = Math.min(v, D[k - N + 1] + b);
        }
        D[k] = v;
      }
    for (let j = N - 1; j >= 0; j--)
      for (let i = N - 1; i >= 0; i--) {
        const k = j * N + i;
        let v = D[k];
        if (i < N - 1) v = Math.min(v, D[k + 1] + a);
        if (j < N - 1) {
          v = Math.min(v, D[k + N] + a);
          if (i < N - 1) v = Math.min(v, D[k + N + 1] + b);
          if (i > 0) v = Math.min(v, D[k + N - 1] + b);
        }
        D[k] = v;
      }
  };
  if (has('lavaDist')) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) lava[j * N + i] = W.sample('lavaDist', gx(i), gx(j));
  } else {
    if (has('lava'))
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) if (W.sample('lava', gx(i), gx(j)) > 0.3) lava[j * N + i] = 0;
    for (const p of W.flow || []) {
      const q = p.position || p;
      if (q && q.length >= 3) lava[gi(q[2]) * N + gi(q[0])] = 0;
    }
    chamfer(lava);
  }
  const gAux = W.groundAux && W.groundAux[3],
    gAuxN = gAux ? Math.round(Math.sqrt(gAux.length)) : 0;
  const auxYoung = (x, z) =>
    gAux
      ? gAux[
          clamp(Math.floor((z / ext + 0.5) * gAuxN), 0, gAuxN - 1) * gAuxN +
            clamp(Math.floor((x / ext + 0.5) * gAuxN), 0, gAuxN - 1)
        ]
      : 0;
  const age = new Float32Array(N * N),
    toYoung = new Float32Array(N * N).fill(1e4),
    slope = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = gx(i),
        z = gx(j);
      let a = qAge(x, z);
      const yAux = auxYoung(x, z);
      if (yAux > 0.3) a = Math.min(a, 0.6 - 0.5 * yAux);
      age[k] = a;
      if (a < 0.4 || lava[k] < 20) toYoung[k] = 0;
      const i0 = Math.max(i - 1, 0),
        i1 = Math.min(i + 1, N - 1),
        j0 = Math.max(j - 1, 0),
        j1 = Math.min(j + 1, N - 1);
      slope[k] = Math.hypot(
        (hgt[j * N + i1] - hgt[j * N + i0]) / ((i1 - i0) * C),
        (hgt[j1 * N + i] - hgt[j0 * N + i]) / ((j1 - j0) * C),
      );
    }
  chamfer(toYoung);
  return { C, N, X0, lim, hgt, lava, age, toYoung, slope };
}

export function place(W, film, state, models, cfg) {
  const R0 = rng(cfg.seed || 5);
  let swapR = null;
  const R = () => (swapR || R0)(),
    G = () => (R() + R() + R() - 1.5) * 1.4;
  const scale = cfg.scale || 1,
    dur = cfg.duration || 30;
  const has = (k) => !!(W.layers && W.layers[k]);
  const Q = (k, d = 0) => (has(k) ? (x, z) => W.sample(k, x, z) : () => d);
  const qAge = Q('age', 1),
    qOld = Q('oldFlow'),
    qSc = Q('scoria'),
    qDeb = Q('debris'),
    qAsh = Q('ash'),
    qDr = Q('drain'),
    qSh = Q('shelter', 0.5),
    qSnow = Q('snow'),
    qSed = Q('sediment'),
    qLi = Q('lichen'),
    qCav = Q('cavity');
  const H = (x, z) => W.height(x, z),
    Hg = W.ground || W.height;
  const ext = W.extent || 7000,
    lim = ext / 2 - 40;
  const views = cfg._views || survey(film, state, dur);
  const perch =
    cfg._perch || arr(film?.perch?.position) || arr(W.perch?.position) || arr(W.perch) || (views[0]?.P ?? [0, 0, 0]);
  const bodyR = views.length ? views.map((v) => v.R).sort((a, b) => a - b)[views.length >> 1] : 12,
    bk = bodyR / 12;
  const floor = (W.pond && W.pond[1]) ?? perch[1] - 50;
  const vent = W.vent || [1e9, 0, 1e9];
  const HG = cfg._preGrid && cfg._preGrid.C === (cfg.cell || 16) ? cfg._preGrid : buildHabitatGrid(W, cfg);
  const { C, N, X0, hgt, lava, age, toYoung, slope } = HG;
  const gx = (i) => X0 + (i + 0.5) * C,
    gi = (x) => clamp(Math.floor((x - X0) / C), 0, N - 1);
  const lavaD = has('lavaDist') ? (x, z) => W.sample('lavaDist', x, z) : (x, z) => lava[gi(z) * N + gi(x)];
  const gAux = W.groundAux && W.groundAux[3],
    gAuxN = gAux ? Math.round(Math.sqrt(gAux.length)) : 0;
  const auxYoung = (x, z) =>
    gAux
      ? gAux[
          clamp(Math.floor((z / ext + 0.5) * gAuxN), 0, gAuxN - 1) * gAuxN +
            clamp(Math.floor((x / ext + 0.5) * gAuxN), 0, gAuxN - 1)
        ]
      : 0;
  const bil = (A, x, z) => {
    const fx = clamp((x - X0) / C - 0.5, 0, N - 1.001),
      fz = clamp((z - X0) / C - 0.5, 0, N - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * N + i;
    return mix(mix(A[k], A[k + 1], u), mix(A[k + N], A[k + N + 1], u), v);
  };
  const seen = new Float32Array(N * N).fill(1e9);
  const keyViews = views.filter((v, i) => i % 3 === 0);
  const seenReach = cfg.reach || 4200;
  for (const V of keyViews) {
    const ex = V.e[0],
      ey = V.e[1],
      ez = V.e[2];
    const f0 = V.f[0],
      f1 = V.f[1],
      f2 = V.f[2];
    const r0 = V.r[0],
      r1 = V.r[1],
      r2 = V.r[2];
    const u0 = V.u[0],
      u1 = V.u[1],
      u2 = V.u[2];
    const vtx = V.tx,
      vty = V.ty,
      fpScale = (vty * 2) / 1080;
    const i0 = gi(ex - seenReach),
      i1 = gi(ex + seenReach),
      j0 = gi(ez - seenReach),
      j1 = gi(ez + seenReach);
    for (let j = j0; j <= j1; j++) {
      const dz = X0 + (j + 0.5) * C - ez,
        row = j * N;
      const zdz = dz * f2,
        rdz = dz * r2,
        udz = dz * u2;
      for (let i = i0; i <= i1; i++) {
        const k = row + i,
          dx = X0 + (i + 0.5) * C - ex,
          dy = hgt[k] + 8 - ey;
        const z = dx * f0 + dy * f1 + zdz;
        if (z < -30 || z > seenReach) continue;
        const m = 40 + z * 0.12,
          zz = z > 1 ? z : 1;
        if (Math.abs(dx * r0 + dy * r1 + rdz) > zz * vtx + m || Math.abs(dx * u0 + dy * u1 + udz) > zz * vty + m)
          continue;
        const fp = zz * fpScale;
        if (fp < seen[k]) seen[k] = fp;
      }
    }
  }
  const line = floor + (cfg.treeLine ?? 430);
  const cones = (W.cones || []).filter((c) => c.position);
  const coneN = cones.length,
    coneX = new Float64Array(coneN),
    coneZ = new Float64Array(coneN),
    coneR = new Float64Array(coneN),
    coneA = new Float64Array(coneN);
  for (let i = 0; i < coneN; i++) {
    coneX[i] = cones[i].position[0];
    coneZ[i] = cones[i].position[2];
    coneR[i] = cones[i].radius || 250;
    coneA[i] = ss(0.25, 0.75, cones[i].age ?? 0.5) * 0.8;
  }
  const ventX = vent[0],
    ventZ = vent[2];
  const hab = (x, z, h) => {
    const k = gi(z) * N + gi(x),
      a = bil(age, x, z),
      sl = bil(slope, x, z),
      ld = lava[k] < 400 ? lavaD(x, z) : lava[k];
    const n1 = fbm(x / 420, z / 420, 1),
      n2 = fbm(x / 110, z / 110, 7, 3),
      n3 = vn(x / 28, z / 28, 3);
    const deb = qDeb(x, z),
      sc = qSc(x, z),
      ash = qAsh(x, z),
      old = qOld(x, z),
      dr = qDr(x, z),
      sh = qSh(x, z);
    const tl = line + (n1 - 0.5) * 260 + (sh - 0.5) * 120 + (n2 - 0.5) * 80;
    const alt = ss(tl + 60, tl - 140, h);
    const slMax = (cfg.maxSlope ?? 0.95) + (n2 - 0.5) * 0.4;
    let soil = ss(slMax + 0.05, slMax - 0.3, sl) * (1 - 0.5 * ss(0.6, 1.0, deb)) * (1 - ss(0.05, 0.3, qSnow(x, z)));
    soil *= 0.75 + 0.5 * ss(0.3, 0.8, sh) + 0.6 * ss(0.02, 0.2, dr) + 0.3 * qSed(x, z);
    const succ = ss(0.25, 0.7, a + (n2 - 0.5) * 0.25);
    let d = succ * (1 - 0.8 * ss(0.3, 0.9, sc) * (1 - ss(0.6, 0.9, a)));
    for (let ci = 0; ci < coneN; ci++) {
      const r = Math.hypot(x - coneX[ci], z - coneZ[ci]) / coneR[ci];
      if (r < 1.3) d *= mix(coneA[ci], 1, ss(0.8, 1.3, r));
    }
    const dv = Math.hypot(x - ventX, z - ventZ);
    const burn = Math.max(
      ss(cfg.lavaGap ?? 260, 180, ld + (n2 - 0.5) * 60),
      ss(480, 300, dv + (n1 - 0.5) * 200),
      ss(0.8, 1.0, ash) * 0.5,
    );
    const stand = ss(0.4, 0.52, n1 * 0.6 + n2 * 0.4 + (cfg.cover ?? 0) + 0.06 * (sh - 0.5));
    const clump = ss(0.2, 0.55, n3);
    let dens = clamp(soil * 1.15) * alt * d * stand * (0.45 + 0.55 * clump) * (1 - burn);
    const edge = Math.max(
      ss(60, 15, bil(toYoung, x, z)) * ss(0.4, 0.6, a),
      ss(280, 200, ld) * ss(110, 150, ld) * ss(0.2, 0.45, a),
    );
    const dead = clamp(edge) * ss(0.8, 0.5, sl) * alt * ss(0.5, 0.65, n2 * 0.5 + n3 * 0.5);
    const scrub =
      clamp(soil * 1.2) *
      ss(tl + 160, tl - 60, h) *
      ss(0.2, 0.6, a) *
      (1 - burn * 0.8) *
      ss(0.35, 0.65, n2 * 0.5 + n3 * 0.5);
    return {
      dens,
      dead,
      scrub,
      alt,
      a,
      sl,
      ld,
      succ,
      stand,
      n1,
      n2,
      old,
      burn,
      moist: clamp(sh * 0.7 + dr * 3 + (n1 - 0.5)),
    };
  };
  const near = views.filter((v, i) => v.P);
  const r60 = 60 * bk,
    r60sq = r60 * r60,
    behindLim = (cfg.behind ?? 160) * bk,
    overlapLim = cfg.overlap ?? 4;
  const blocked = (x, y, z, h, r, low) => {
    let hits = 0;
    const ym = y + h * 0.5;
    for (let i = 0; i < near.length; i++) {
      const V = near[i],
        dx = x - V.P[0],
        dz = z - V.P[2],
        dh2 = dx * dx + dz * dz,
        st = V.grounded > 0.5;
      if (dh2 < r60sq) {
        const dh = Math.sqrt(dh2),
          clear = (st ? 1.5 : 3) * bk;
        if (!low || st)
          for (const [p, rad, part] of V.body) {
            if (!st && part === 1) continue;
            const d = Math.hypot(x - p[0], z - p[2]);
            if (
              d < rad + r * 0.7 + (low ? 1.5 * bk : clear) &&
              y + h > p[1] - rad - (low ? 3 : (st ? 2 : 3) * bk) &&
              y < p[1] + rad + 4
            )
              return st ? 2 : 3;
          }
        if (!low && dh < (st ? 8 : 7) * bk + r * 0.7 && y + h > V.P[1] - 8 * bk) return 4;
      }
      const cx = x - V.e[0],
        cz = z - V.e[2],
        cd2 = cx * cx + cz * cz;
      if (cd2 > 490000) continue;
      const cd = Math.sqrt(cd2);
      if (cd < 10 + r && y + h > V.e[1] - 6) return 1;
      const box = V.box;
      if (!box) continue;
      const cy = ym - V.e[1],
        q2 = cx * V.f[0] + cy * V.f[1] + cz * V.f[2];
      if (q2 < 1) continue;
      const behind = q2 - V.dist;
      if (behind > behindLim) continue;
      if (low && behind > -4) continue;
      const q0 = (cx * V.r[0] + cy * V.r[1] + cz * V.r[2]) / (q2 * V.tx);
      const q1 = (cx * V.u[0] + cy * V.u[1] + cz * V.u[2]) / (q2 * V.ty);
      const ry = (h * 0.5) / (q2 * V.ty),
        rx = (r / (q2 * V.ty)) * 0.5625,
        mg = 0.03;
      if (q0 + rx < box[0] - mg || q0 - rx > box[2] + mg || q1 + ry < box[1] - mg || q1 - ry > box[3] + mg) continue;
      let hit = -1;
      for (const s of V.sil) {
        const up = clamp((s[1] - q1) / Math.max(ry, 1e-4), -1, 1),
          wk = 0.75 - 0.5 * Math.max(0, up);
        const ex = Math.max(0, Math.abs(s[0] - q0) - rx * wk) / 0.5625,
          ey = Math.max(0, Math.abs(s[1] - q1) - ry * 0.95);
        if (Math.hypot(ex, ey) < s[2] * (behind < 2 ? 1.0 : 0.85) + (low ? -0.02 : behind < 2 ? 0.03 : 0.0))
          hit = Math.max(hit, s[4]);
      }
      if (hit < 0) continue;
      if (low) {
        if (hit >= 2 && st) return 5;
        continue;
      }
      if (behind < 2) {
        if (hit >= 1 || st) return 5;
        hits += 2.5;
      } else {
        if (hit >= 3 && st) return 6;
        hits += hit >= 3 ? 1.5 : hit >= 2 ? 1 : 0.4;
      }
      if (hits > overlapLim) return 7;
    }
    return 0;
  };
  const by = {};
  models.forEach((m, i) => (by[m.kind] ||= []).push(i));
  const any = by.fir || by.pine || [0];
  const pick = (k) => {
    const L = by[k] || any;
    return L[Math.floor(R() * L.length)];
  };
  const named = (k, re) => {
    const L = (by[k] || []).filter((i) => re.test(models[i].name || ''));
    return L.length ? L[Math.floor(R() * L.length)] : pick(k);
  };
  const hpick = (k) => {
    const L = (by[k] || any).filter((i) => !/flag|wind|krumm|flat|ragged/i.test(models[i].name || ''));
    return L.length ? L[Math.floor(R() * L.length)] : pick(k);
  };
  const out = [];
  const add = (mi, x, z, h, o = {}) => {
    const m = models[mi],
      w = o.w || 0.85 + 0.3 * R();
    const r = Math.max(0.5, m.radius * h * w * 0.7);
    let y = Hg(x, z);
    const e = Math.min(r, 1.5 * scale) * 0.6;
    y = Math.min(y, Hg(x + e, z), Hg(x - e, z), Hg(x, z + e), Hg(x, z - e)) - 0.02 * h - 0.1;
    const t = {
      x,
      y,
      z,
      h,
      w,
      m: mi,
      r,
      turn: Math.floor(R() * 4),
      jit: (R() - 0.5) * 0.5,
      tint: R(),
      lean: [(R() - 0.5) * 0.06, (R() - 0.5) * 0.06],
      shade: 0,
      dry: o.dry || 0,
      hero: !!o.hero,
      kind: m.kind,
    };
    out.push(t);
    return t;
  };
  const choose = (b) => {
    if (b.alt < 0.45 && R() < 0.6) return R() < 0.4 ? [pick('krummholz'), 1.3] : [pick('young'), 0.8];
    if (b.succ < 0.6 && R() < 0.55) return [pick('young'), 1.2];
    if (R() < 0.15) return [pick('young'), 1.1];
    const fir = 0.15 + 0.7 * ss(0.3, 0.75, b.moist + (b.alt < 0.8 ? 0.15 : -0.05));
    return [pick(R() < fir ? 'fir' : 'pine'), 1];
  };
  const sizeOf = (mi, b, k = 1) =>
    models[mi].height *
    scale *
    k *
    (0.65 + 0.6 * R()) *
    mix(0.55, 1, b.alt) *
    mix(0.7, 1.05, b.succ) *
    mix(0.8, 1.1, b.dens);
  const base = (cfg.spacing || 6.5) * scale,
    maxN = cfg.maxTrees || 90000;
  const cand = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (seen[k] > 1e8) continue;
      if (slope[k] > 1.5 || hgt[k] > line + 300 || lava[k] < 0) continue;
      const cx = gx(i),
        cz = gx(j);
      if (Math.hypot(cx - perch[0], cz - perch[2]) < (cfg.stageR || 70) * bk) continue;
      const lod = clamp(seen[k] / (0.45 * scale), 1, 2.2),
        sp = base * lod,
        n = (C * C) / (sp * sp);
      const cnt = Math.floor(n + R());
      for (let c = 0; c < cnt; c++) {
        const x = cx + (R() - 0.5) * C,
          z = cz + (R() - 0.5) * C,
          h = H(x, z),
          b = hab(x, z, h),
          u = R();
        if (u < b.dens * (cfg.density ?? 1)) {
          const e = 6,
            ls = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
          if (ls < (cfg.maxSlope ?? 0.95) + 0.2) cand.push([x, z, b, lod, 0, R()]);
        } else if (R() < b.dead * 0.3) cand.push([x, z, b, lod, 1, R()]);
        else if (seen[k] < 0.12 && R() < b.scrub * 0.5) cand.push([x, z, b, lod, 2, R()]);
      }
    }
  if (cand.length > maxN) {
    cand.sort((a, b) => a[5] * a[3] - b[5] * b[3]);
    cand.length = maxN;
  }
  const stageSq = ((cfg.stageR || 110) * bk) ** 2,
    px0 = perch[0],
    pz0 = perch[2];
  for (const [x, z, b, lod, type] of cand) {
    let mi,
      h,
      dry = 0;
    if (type === 0) {
      const [m, k] = choose(b);
      mi = m;
      h = sizeOf(mi, b, k) * (1 + (lod - 1) * 0.35);
      dry = clamp(b.dead * 0.5) * (R() < 0.5 ? 1 : 0);
    } else if (type === 1) {
      mi = b.ld < 70 ? named('snag', /char|burn|black/i) : pick('snag');
      h = models[mi].height * scale * (0.6 + 0.7 * R());
    } else {
      mi = pick('shrub');
      h = models[mi].height * scale * (0.8 + 0.8 * R());
    }
    const w = (1.0 + 0.35 * R()) * (1 + (lod - 1) * 0.6),
      r = models[mi].radius * h * w * 0.7;
    const sv = seen[gi(z) * N + gi(x)];
    let yCache = NaN;
    if (sv < 0.4) {
      yCache = H(x, z);
      if (blocked(x, yCache, z, h, r, type === 2)) continue;
    }
    if (type < 2 && sv < 0.1) {
      if (yCache !== yCache) yCache = H(x, z);
      const ym = yCache + h / 2;
      let skip = false;
      for (let vi = 0; vi < keyViews.length; vi++) {
        const V = keyViews[vi],
          dx = x - V.e[0],
          dy = ym - V.e[1],
          dz = z - V.e[2];
        const q2 = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
        if (
          q2 > 0 &&
          q2 < V.dist * 1.3 &&
          h / (q2 * V.ty * 2) > 0.12 &&
          Math.abs((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (q2 * V.tx)) < 1.3 &&
          Math.abs((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (q2 * V.ty)) < 1.5
        ) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
    }
    if (cfg.forestOnly) {
      if (type === 2 || (x - px0) * (x - px0) + (z - pz0) * (z - pz0) < stageSq) continue;
      const y = yCache === yCache ? yCache : H(x, z),
        ym = y + h / 2;
      let skip = false;
      for (let vi = 0; vi < keyViews.length; vi++) {
        const V = keyViews[vi],
          dx = x - V.e[0],
          dy = ym - V.e[1],
          dz = z - V.e[2];
        const q2 = dx * V.f[0] + dy * V.f[1] + dz * V.f[2];
        if (
          q2 > 0 &&
          h / (q2 * V.ty * 2) > 0.08 &&
          Math.abs((dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (q2 * V.tx)) < 1.2 &&
          Math.abs((dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (q2 * V.ty)) < 1.4
        ) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
    }
    add(mi, x, z, h, { w, dry });
  }
  if (cfg.offPath) {
    const Q2 = rng((cfg.seed || 5) + 911),
      far = [],
      lim2 = cfg.offPath;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        if (seen[k] < 1e8) continue;
        if (slope[k] > 1.5 || hgt[k] > line + 300 || lava[k] < 0) continue;
        const cx = gx(i),
          cz = gx(j),
          dp = Math.hypot(cx - perch[0], cz - perch[2]);
        if (dp < 150 * bk || dp > lim2) continue;
        const lod = clamp(dp / 900, 1.3, 2.2),
          sp = base * lod,
          cnt = Math.floor((C * C) / (sp * sp) + Q2());
        for (let c = 0; c < cnt; c++) {
          const x = cx + (Q2() - 0.5) * C,
            z = cz + (Q2() - 0.5) * C,
            b = hab(x, z, hgt[k]),
            u = Q2();
          if (u < b.dens * (cfg.density ?? 1)) far.push([x, z, b, lod, 0, Q2()]);
          else if (Q2() < b.dead * 0.3) far.push([x, z, b, lod, 1, Q2()]);
        }
      }
    const cap = cfg.offMax || 40000;
    if (far.length > cap) {
      far.sort((a, b) => a[5] * a[3] - b[5] * b[3]);
      far.length = cap;
    }
    swapR = Q2;
    for (const [x, z, b, lod, type] of far) {
      let mi,
        h,
        dry = 0;
      if (type === 0) {
        const [m, k] = choose(b);
        mi = m;
        h = sizeOf(mi, b, k) * (1 + (lod - 1) * 0.35);
        dry = clamp(b.dead * 0.5) * (R() < 0.5 ? 1 : 0);
      } else {
        mi = b.ld < 70 ? named('snag', /char|burn|black/i) : pick('snag');
        h = models[mi].height * scale * (0.6 + 0.7 * R());
      }
      add(mi, x, z, h, { w: (1.0 + 0.35 * R()) * (1 + (lod - 1) * 0.6), dry });
    }
    swapR = null;
  }
  const stage = views.filter((v) => v.P && Math.hypot(v.P[0] - perch[0], v.P[2] - perch[2]) < 50 * bk);
  const SR = (cfg.stageR || 70) * bk,
    spots = [];
  const H0 = (cfg.heroH || 6.5) * scale;
  const rate = (x, y, z, h, occ) => {
    let merit = 0;
    const per = {};
    for (let i = 0; i < stage.length; i += 2) {
      const V = stage[i],
        q = V.proj([x, y + h * 0.5, z]);
      if (q[2] < 15) continue;
      const px = h / (q[2] * V.ty * 2);
      if (Math.abs(q[0]) > 0.9 || q[1] + px < -0.55 || q[1] > 0.5) continue;
      const rel = Math.abs(q[2] - V.dist) / V.dist,
        vis = clamp((Math.min(1, q[1] + px) - Math.max(-1, q[1] - px)) / (2 * px));
      let s =
        ss(0.06, 0.16, px) *
        ss(0.6, 0.36, px) *
        ss(1.0, 0.25, rel) *
        ss(0.35, 0.8, vis) *
        ss(-0.6, -0.1, q[1] + px) *
        (V.grounded > 0.5 ? 2 : 1) *
        (q[2] < V.dist * 0.8 ? 0.5 : 1);
      if (V.box) {
        const gap = Math.max(V.box[0] - q[0], q[0] - V.box[2], 0);
        s *= gap > 0 ? 0.6 + ss(0.7, 0.05, gap) : 0.25;
      }
      if (occ && s > 0.05 && occluded(V.e, [x, y + h * 0.7, z])) s = 0;
      merit += s;
      per[V.si] = (per[V.si] || 0) + s;
    }
    return { merit, per };
  };
  if (stage.length && cfg.groves !== 0) {
    const step = 2.5 * bk;
    for (let dz = -SR; dz <= SR; dz += step)
      for (let dx = -SR; dx <= SR; dx += step) {
        const x = perch[0] + dx + (R() - 0.5) * step,
          z = perch[2] + dz + (R() - 0.5) * step,
          d = Math.hypot(dx, dz);
        if (d > SR || d < 10 * bk) continue;
        const y = Hg(x, z);
        if (lavaD(x, z) < 28) continue;
        const e = 6,
          sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
        if (sl > 1.4) continue;
        const h = H0 * clamp(1 + (perch[1] - y) / (H0 * 2.0), 0.9, 1.5);
        const { merit, per } = rate(x, y, z, h, false);
        if (merit <= 0) continue;
        const k = (1.6 - sl * 0.6) * (0.8 + 0.4 * vn(x / 15, z / 15, 9));
        spots.push({ x, y, z, h, merit: merit * k, sl, per, k });
      }
    spots.sort((a, b) => b.merit - a.merit);
  }
  function occluded(e, p) {
    const d = sub(p, e),
      L = Math.hypot(...d),
      n = Math.min(40, Math.ceil(L / 3));
    for (let i = 2; i < n - 1; i++) {
      const t = i / n,
        q = [e[0] + d[0] * t, e[1] + d[1] * t, e[2] + d[2] * t];
      if (H(q[0], q[2]) > q[1]) return true;
    }
    return false;
  }
  const groves = [],
    maxG = cfg.groves ?? 5;
  const order = [],
    taken = (s) => order.some((g) => Math.hypot(g.x - s.x, g.z - s.z) < 12 * bk);
  const fits = (s) => {
    if (s.fit === undefined) {
      s.fit = 0;
      for (const k of [1, 0.85, 1.15, 0.7]) {
        const h = s.h * k;
        if (!blocked(s.x, s.y, s.z, h, h * 0.2, false)) {
          s.fit = h;
          Object.assign(s, rate(s.x, s.y, s.z, h, true));
          break;
        }
      }
    }
    return s.fit;
  };
  const ids = [...new Set(stage.map((v) => v.si))];
  for (let round = 0; round < 2; round++)
    for (const id of ids) {
      if (order.length >= maxG) break;
      if (round === 0 && order.some((g) => (g.per[id] || 0) > 2)) continue;
      const L = spots.filter((s) => (s.per[id] || 0) > 0.3).sort((a, b) => b.per[id] * b.k - a.per[id] * a.k);
      let n = 0,
        best = null;
      for (const s of L) {
        if (n++ > 400) break;
        if (taken(s) || !fits(s)) continue;
        const v = (s.per[id] || 0) * s.k;
        if (v > 0.3 && (!best || v > best.v)) best = { s, v };
        if (best && n > 40) break;
      }
      if (best) order.push(best.s);
    }
  for (const s of spots) {
    if (order.length >= maxG) break;
    if (!taken(s) && fits(s) && s.merit > 0.3) order.push(s);
  }
  for (const s of order) {
    const h = s.fit;
    groves.push(s);
    const kind = groves.length % 2 === 0 ? 'pine' : 'fir';
    const scorch = lavaD(s.x, s.z) < 45;
    const lead = add(hpick(kind), s.x, s.z, h * (0.9 + 0.25 * R()), { hero: true, w: 1.35, dry: scorch ? 0.25 : 0 });
    const members = [lead];
    let tries = 0;
    const want = 6 + Math.floor(R() * 4);
    while (members.length < want && tries++ < 120) {
      const a = R() * 6.283,
        d = (0.25 + 0.7 * R()) * h,
        x = s.x + Math.cos(a) * d,
        z = s.z + Math.sin(a) * d,
        y = Hg(x, z);
      if (members.some((m) => Math.hypot(m.x - x, m.z - z) < 0.22 * h) || lavaD(x, z) < 26) continue;
      const u = R(),
        mi = (scorch ? u > 0.8 : u > 0.93)
          ? named('snag', /char|burn/i)
          : u < 0.5
            ? hpick(kind)
            : u < 0.62
              ? hpick(kind === 'fir' ? 'pine' : 'fir')
              : hpick('young');
      const hh =
        h *
        (models[mi].kind === kind || u < 0.62 || models[mi].kind === 'snag'
          ? 0.6 + 0.35 * R()
          : models[mi].kind === 'krummholz'
            ? 0.3
            : 0.3 + 0.35 * R()) *
        (1.1 - d / (1.8 * h));
      if (blocked(x, y, z, hh, models[mi].radius * hh * 0.7, false)) continue;
      members.push(add(mi, x, z, hh, { hero: true, w: 1.15 + 0.3 * R(), dry: scorch ? 0.4 * R() : 0 }));
    }
    if (members.length < 2) {
      out.splice(out.indexOf(lead), members.length);
      groves.pop();
    }
  }
  const heroes = cfg.forestOnly
    ? []
    : out.filter((t) => t.hero || (t.kind !== 'shrub' && seen[gi(t.z) * N + gi(t.x)] < 0.06));
  let under = 0;
  for (const t of heroes) {
    const n = t.kind === 'snag' ? 1 : t.hero ? 7 : 2;
    for (let i = 0; i < n && under < 3000; i++) {
      const a = R() * 6.283,
        d = t.r * (0.5 + 2.2 * R()) + 0.5,
        x = t.x + Math.cos(a) * d,
        z = t.z + Math.sin(a) * d;
      const mi = pick('shrub'),
        h = models[mi].height * scale * (0.6 + 0.8 * R());
      if (lavaD(x, z) < 26 || blocked(x, Hg(x, z), z, h, h * 0.6, true)) continue;
      add(mi, x, z, h, { hero: t.hero });
      under++;
    }
  }
  if (stage.length && !cfg.forestOnly)
    for (let i = 0; i < 2500 && under < 3600; i++) {
      const a = R() * 6.283,
        d = SR * Math.sqrt(R()),
        x = perch[0] + Math.cos(a) * d,
        z = perch[2] + Math.sin(a) * d;
      if (fbm(x / 14, z / 14, 21, 3) < 0.56 || lavaD(x, z) < 26) continue;
      const e = 2;
      if (Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / 4 > 0.7) continue;
      const mi = pick('shrub'),
        h = models[mi].height * scale * (0.5 + 0.7 * R());
      if (blocked(x, Hg(x, z), z, h, h * 0.6, true)) continue;
      add(mi, x, z, h, { hero: true });
      under++;
    }
  const sun = cfg.sun || [-0.9, 0.3, -0.2],
    sh = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sh,
    sz = sun[2] / sh,
    rise = sun[1] / sh;
  const GC = 4 * scale,
    nT = out.length,
    T = new Float64Array(nT * 5);
  let gi0 = Infinity,
    gj0 = Infinity,
    gi1 = -Infinity,
    gj1 = -Infinity;
  for (let n = 0; n < nT; n++) {
    const t = out[n],
      o = n * 5;
    T[o] = t.x;
    T[o + 1] = t.y;
    T[o + 2] = t.z;
    T[o + 3] = t.h;
    T[o + 4] = t.r * 1.1 + 0.5;
    const i = Math.floor(t.x / GC),
      j = Math.floor(t.z / GC);
    if (i < gi0) gi0 = i;
    if (i > gi1) gi1 = i;
    if (j < gj0) gj0 = j;
    if (j > gj1) gj1 = j;
  }
  const GW = nT ? gi1 - gi0 + 1 : 0,
    GH = nT ? gj1 - gj0 + 1 : 0,
    head = new Int32Array(GW * GH).fill(-1),
    next = new Int32Array(nT);
  for (let n = nT - 1; n >= 0; n--) {
    const t = out[n];
    if (t.kind === 'shrub' || t.kind === 'snag') continue;
    const k = (Math.floor(t.z / GC) - gj0) * GW + Math.floor(t.x / GC) - gi0;
    next[n] = head[k];
    head[k] = n;
  }
  const cellAt = (i, j) => {
    i -= gi0;
    j -= gj0;
    return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : head[j * GW + i];
  };
  const reach = Math.min(60 * scale, (14 * scale) / Math.max(rise, 0.15));
  for (let n = 0; n < nT; n++) {
    const t = out[n],
      tx = T[n * 5],
      ty = T[n * 5 + 1],
      tz = T[n * 5 + 2],
      th = T[n * 5 + 3];
    let top = -1e9,
      crowd = 0;
    for (let s = GC * 0.75; s < reach; s += GC * 0.75) {
      for (let q = cellAt(Math.floor((tx + sx * s) / GC), Math.floor((tz + sz * s) / GC)); q >= 0; q = next[q]) {
        if (q === n) continue;
        const o = q * 5,
          dx = T[o] - tx,
          dz = T[o + 2] - tz,
          al = dx * sx + dz * sz;
        if (al < 0.5) continue;
        const pe = Math.abs(dx * sz - dz * sx),
          rr = T[o + 4];
        if (pe > rr) continue;
        top = Math.max(top, T[o + 1] + T[o + 3] * (0.95 - 0.4 * (pe / rr)) - al * rise);
      }
    }
    const ci = Math.floor(tx / GC),
      cj = Math.floor(tz / GC);
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let q = cellAt(ci + a, cj + b); q >= 0; q = next[q])
          if (q !== n) crowd += clamp((T[q * 5 + 1] + T[q * 5 + 3] - ty) / (th + 1));
    t.shade = clamp((top - ty) / th, 0, 1.2);
    t.crowd = clamp(crowd / 10);
  }
  const ctx = {
    toYoung,
    lava,
    perch,
    bk,
    ok(x, z, h, r, fresh) {
      if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
      const k = gi(z) * N + gi(x);
      if (Math.hypot(x - perch[0], z - perch[2]) < Math.max(cfg.stageR || 110, 110) * bk + 10) return false;
      if (lava[k] < 400 && lavaD(x, z) < 150) return false;
      if (auxYoung(x, z) > 0.3) return false;
      const y = H(x, z);
      if (fresh) {
        const b = hab(x, z, y);
        if (
          b.a < 0.5 ||
          b.burn > 0.05 ||
          b.sl > (cfg.maxSlope ?? 0.95) ||
          b.alt < 0.3 ||
          lavaD(x, z) < (cfg.lavaGap ?? 260)
        )
          return false;
      }
      if (seen[k] < 0.4 && blocked(x, y, z, h, r, false)) return false;
      if (
        seen[k] < 1e8 &&
        keyViews.some((V) => {
          const q = V.proj([x, y + h / 2, z]);
          return q[2] > 0 && Math.abs(q[0]) < 1.2 && Math.abs(q[1]) < 1.4 && h / (q[2] * V.ty * 2) > 0.08;
        })
      )
        return false;
      return true;
    },
  };
  return { trees: out, groves, views, hab, ctx, grid: { N, C, X0, seen, hgt, age, slope } };
}
