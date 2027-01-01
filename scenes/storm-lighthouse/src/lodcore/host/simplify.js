const newF = (n) => new Float32Array(n);

export function simplifyLevels(mesh, opts) {
  const { nv, pos, nrm, attr } = mesh,
    src = mesh.idx;
  const na = attr ? mesh.na : 0,
    cls = mesh.cls || null,
    levels = opts.levels;
  const wN = (opts.normalWeight ?? 0.4) ** 2,
    wA = attr ? (opts.attrWeight ?? 0.6) ** 2 : 0;
  const wB = (opts.borderWeight ?? 6) ** 2,
    K2 = (opts.errScale ?? 1.6) ** 2,
    maxVal = opts.maxValence ?? 20;
  const prune = opts.prune || 0,
    reg = opts.reg ?? 0.02,
    fold2 = (opts.fold ?? 0.2) ** 2,
    slack = opts.slack ?? 0.6;
  let hs = 64;
  while (hs < Math.min(nv, src.length) * 2) hs <<= 1;
  const table = new Int32Array(hs).fill(-1),
    mask = hs - 1,
    bits = new Int32Array(pos.buffer, pos.byteOffset, nv * 3);
  const weld = new Int32Array(nv).fill(-1);
  const rep = new Int32Array(Math.min(nv, src.length));
  const wnext = new Int32Array(nv);
  let nw = 0;
  for (let c = 0; c < src.length; c++) {
    const v = src[c];
    if (weld[v] >= 0) continue;
    const o = v * 3,
      k = cls ? cls[v] : 0,
      x = pos[o],
      y = pos[o + 1],
      z = pos[o + 2];
    let h =
      Math.imul(x === 0 ? 0 : bits[o], 73856093) ^
      Math.imul(y === 0 ? 0 : bits[o + 1], 19349663) ^
      Math.imul(z === 0 ? 0 : bits[o + 2], 83492791) ^
      Math.imul(k, -1640531535);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const w = table[h];
      if (w < 0) {
        table[h] = nw;
        rep[nw] = v;
        weld[v] = nw++;
        wnext[v] = -1;
        break;
      }
      const r = rep[w],
        q = r * 3;
      if (pos[q] === x && pos[q + 1] === y && pos[q + 2] === z && (!cls || cls[r] === k)) {
        weld[v] = w;
        wnext[v] = wnext[r];
        wnext[r] = v;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  const f0 = src[0] * 3,
    ox = pos[f0],
    oy = pos[f0 + 1],
    oz = pos[f0 + 2];
  const P = newF(nw * 3),
    lock = new Uint8Array(nw);
  for (let w = 0; w < nw; w++) {
    const o = rep[w] * 3;
    P[w * 3] = pos[o] - ox;
    P[w * 3 + 1] = pos[o + 1] - oy;
    P[w * 3 + 2] = pos[o + 2] - oz;
  }
  if (opts.lock)
    for (let c = 0; c < src.length; c++) {
      const v = src[c];
      if (opts.lock[v]) lock[weld[v]] = 1;
    }
  const idx = opts.stitch > 0 ? stitch(src, weld, P, rep, wnext, nw, nrm, cls, opts.stitch) : src;
  const ni = idx.length;
  const T = new Int32Array(ni),
    W = new Int32Array(ni),
    next = new Int32Array(ni),
    base = new Int32Array(ni),
    N1 = new Int32Array(ni),
    N2 = new Int32Array(ni);
  for (let t = 0; t < ni; t += 3) {
    base[t] = base[t + 1] = base[t + 2] = t;
    N1[t] = t + 1;
    N1[t + 1] = t + 2;
    N1[t + 2] = t;
    N2[t] = t + 2;
    N2[t + 1] = t;
    N2[t + 2] = t + 1;
  }
  const head = new Int32Array(nw).fill(-1),
    val = new Int32Array(nw),
    Q = new Float64Array(nw * 11);
  const frozen = [];
  let live = 0;
  const QS = 11;
  function addQ(w, a, b, c, d, s) {
    const o = w * QS;
    Q[o] += a * a * s;
    Q[o + 1] += a * b * s;
    Q[o + 2] += a * c * s;
    Q[o + 3] += a * d * s;
    Q[o + 4] += b * b * s;
    Q[o + 5] += b * c * s;
    Q[o + 6] += b * d * s;
    Q[o + 7] += c * c * s;
    Q[o + 8] += c * d * s;
    Q[o + 9] += d * d * s;
  }
  const link = (w, c) => {
    next[c] = head[w];
    head[w] = c;
    val[w]++;
  };
  for (let t = 0; t < ni; t += 3) {
    const A = idx[t],
      B = idx[t + 1],
      C = idx[t + 2],
      a = weld[A],
      b = weld[B],
      c = weld[C];
    W[t] = W[t + 1] = W[t + 2] = -1;
    if (a === b || b === c || a === c) continue;
    if (cls && (cls[A] !== cls[B] || cls[A] !== cls[C])) {
      lock[a] = lock[b] = lock[c] = 1;
      frozen.push(A, B, C);
      continue;
    }
    const pa = a * 3,
      pb = b * 3,
      pc = c * 3;
    const ux = P[pb] - P[pa],
      uy = P[pb + 1] - P[pa + 1],
      uz = P[pb + 2] - P[pa + 2],
      vx = P[pc] - P[pa],
      vy = P[pc + 1] - P[pa + 1],
      vz = P[pc + 2] - P[pa + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l > 0) {
      nx /= l;
      ny /= l;
      nz /= l;
      const d = -(nx * P[pa] + ny * P[pa + 1] + nz * P[pa + 2]),
        ar = l * 0.5;
      const q0 = nx * nx * ar,
        q1 = nx * ny * ar,
        q2 = nx * nz * ar,
        q3 = nx * d * ar,
        q4 = ny * ny * ar,
        q5 = ny * nz * ar,
        q6 = ny * d * ar,
        q7 = nz * nz * ar,
        q8 = nz * d * ar,
        q9 = d * d * ar;
      for (let k = 0; k < 3; k++) {
        const o = (k === 0 ? a : k === 1 ? b : c) * QS;
        Q[o] += q0;
        Q[o + 1] += q1;
        Q[o + 2] += q2;
        Q[o + 3] += q3;
        Q[o + 4] += q4;
        Q[o + 5] += q5;
        Q[o + 6] += q6;
        Q[o + 7] += q7;
        Q[o + 8] += q8;
        Q[o + 9] += q9;
        Q[o + 10] += ar;
      }
    }
    T[t] = A;
    T[t + 1] = B;
    T[t + 2] = C;
    W[t] = a;
    W[t + 1] = b;
    W[t + 2] = c;
    link(a, t);
    link(b, t + 1);
    link(c, t + 2);
    live++;
  }
  const NB = new Int32Array(512),
    NC = new Int32Array(512);
  let nN = 0;
  const slot = new Int32Array(nw).fill(-1);
  function gather(u) {
    for (let i = 0; i < nN; i++) slot[NB[i]] = -1;
    nN = 0;
    let n = 0;
    for (let c = head[u]; c >= 0 && n < 508; c = next[c]) {
      const t = base[c],
        k1 = c === t ? t + 1 : t,
        k2 = c === t + 2 ? t + 1 : t + 2;
      let o = W[k1],
        s = slot[o];
      if (s < 0) {
        slot[o] = n;
        NB[n] = o;
        NC[n++] = 1;
      } else NC[s]++;
      o = W[k2];
      s = slot[o];
      if (s < 0) {
        slot[o] = n;
        NB[n] = o;
        NC[n++] = 1;
      } else NC[s]++;
    }
    nN = n;
  }
  const kind = new Uint8Array(nw);
  for (let u = 0; u < nw; u++) {
    if (!val[u]) continue;
    if (val[u] > 60) {
      kind[u] = 2;
      continue;
    }
    gather(u);
    for (let i = 0; i < nN; i++) if (NC[i] !== 2) kind[u] = Math.max(kind[u], NC[i] === 1 ? 1 : 2);
    if (!kind[u]) continue;
    for (let c = head[u]; c >= 0; c = next[c]) {
      const t = base[c],
        c1 = c === t + 2 ? t : c + 1,
        c2 = c === t ? t + 2 : c - 1;
      for (let s = 0; s < 2; s++) {
        const v = W[s ? c2 : c1];
        if (NC[slot[v]] === 2) continue;
        const o = W[s ? c1 : c2];
        const ex = P[v * 3] - P[u * 3],
          ey = P[v * 3 + 1] - P[u * 3 + 1],
          ez = P[v * 3 + 2] - P[u * 3 + 2];
        const fx = P[o * 3] - P[u * 3],
          fy = P[o * 3 + 1] - P[u * 3 + 1],
          fz = P[o * 3 + 2] - P[u * 3 + 2];
        const e2 = ex * ex + ey * ey + ez * ez;
        if (e2 <= 0) continue;
        const k = (fx * ex + fy * ey + fz * ez) / e2;
        let mx = fx - k * ex,
          my = fy - k * ey,
          mz = fz - k * ez;
        const l = Math.sqrt(mx * mx + my * my + mz * mz);
        if (l <= 0) continue;
        mx /= l;
        my /= l;
        mz /= l;
        addQ(u, mx, my, mz, -(mx * P[u * 3] + my * P[u * 3 + 1] + mz * P[u * 3 + 2]), e2 * wB);
      }
    }
  }
  let comp = null,
    crad = null;
  if (prune > 0) {
    comp = new Int32Array(nw);
    for (let w = 0; w < nw; w++) comp[w] = w;
    const find = (a) => {
      while (comp[a] !== a) {
        comp[a] = comp[comp[a]];
        a = comp[a];
      }
      return a;
    };
    for (let t = 0; t < ni; t += 3)
      if (W[t] >= 0) {
        const a = find(W[t]);
        comp[find(W[t + 1])] = a;
        comp[find(W[t + 2])] = a;
      }
    const bb = newF(nw * 6).fill(Infinity);
    crad = newF(nw);
    for (let w = 0; w < nw; w++) {
      const r = (comp[w] = find(w)),
        o = r * 6;
      for (let k = 0; k < 3; k++) {
        const x = P[w * 3 + k];
        if (x < bb[o + k]) bb[o + k] = x;
        if (-x < bb[o + 3 + k]) bb[o + 3 + k] = -x;
      }
      if (lock[w]) crad[r] = Infinity;
    }
    for (let w = 0; w < nw; w++)
      if (comp[w] === w && crad[w] === 0) {
        const o = w * 6;
        crad[w] = 0.5 * Math.hypot(bb[o] + bb[o + 3], bb[o + 1] + bb[o + 4], bb[o + 2] + bb[o + 5]);
      }
  }
  const ns = 3 + na,
    SV = newF(nv * ns),
    swN = Math.sqrt(wN),
    swA = Math.sqrt(wA);
  const shd = mesh.shade;
  if (wN + wA > 0)
    for (let v = 0; v < nv; v++) {
      if (weld[v] < 0) continue;
      const g = shd ? 1 / shd[v] : 1;
      for (let k = 0; k < 3; k++) SV[v * ns + k] = nrm[v * 3 + k] * swN * g;
      for (let k = 0; k < na; k++) SV[v * ns + 3 + k] = attr[v * na + k] * swA * g;
    }
  const EX = new Float64Array(512),
    EY = new Float64Array(512),
    EZ = new Float64Array(512),
    E2 = new Float64Array(512),
    SJ = new Int32Array(512);
  let nS = 0,
    SA = 0;
  function prepShade(u) {
    const ux = P[u * 3],
      uy = P[u * 3 + 1],
      uz = P[u * 3 + 2],
      rim = kind[u] === 1;
    SA = rep[u] * ns;
    nS = 0;
    for (let j = 0; j < nN; j++) {
      const w = NB[j],
        ex = P[w * 3] - ux,
        ey = P[w * 3 + 1] - uy,
        ez = P[w * 3 + 2] - uz,
        e2 = ex * ex + ey * ey + ez * ez || 1e-20;
      EX[j] = ex;
      EY[j] = ey;
      EZ[j] = ez;
      E2[j] = e2;
      if (!rim || NC[j] === 1) SJ[nS++] = j;
    }
  }
  function shade2(jv, v) {
    const dx = EX[jv],
      dy = EY[jv],
      dz = EZ[jv],
      l2 = E2[jv];
    let o = -1,
      oc = 0;
    for (let i = 0; i < nS; i++) {
      const j = SJ[i];
      const c = EX[j] * dx + EY[j] * dy + EZ[j] * dz;
      if (c < 0) {
        const cc = (c * c) / E2[j];
        if (cc > oc) {
          oc = cc;
          o = j;
        }
      }
    }
    const A = SA,
      B = rep[v] * ns;
    let s = 0;
    if (o >= 0) {
      const C = rep[NB[o]] * ns,
        l = Math.sqrt(l2),
        f = l / (l + Math.sqrt(E2[o]));
      for (let k = 0; k < ns; k++) {
        const g = SV[A + k] - (SV[B + k] + (SV[C + k] - SV[B + k]) * f);
        s += g * g;
      }
      return s * Math.sqrt(l2 * E2[o]);
    }
    for (let k = 0; k < ns; k++) {
      const g = SV[A + k] - SV[B + k];
      s += g * g;
    }
    return s * l2;
  }
  const GK = shd ? newF(nw) : null;
  if (GK) for (let w = 0; w < nw; w++) GK[w] = K2 / shd[rep[w]];
  const shaded = wN + wA > 0;
  const fromW = new Int32Array(32),
    toW = new Int32Array(32);
  let nMap = 0;
  function pick(A, v) {
    const r = rep[v];
    if (wnext[r] < 0) return r;
    for (let i = 0; i < nMap; i++) if (fromW[i] === A) return toW[i];
    let best = r,
      bd = -Infinity;
    const a = A * 3;
    for (let B = r; B >= 0; B = wnext[B]) {
      let d = nrm[a] * nrm[B * 3] + nrm[a + 1] * nrm[B * 3 + 1] + nrm[a + 2] * nrm[B * 3 + 2];
      for (let k = 0; k < na; k++) d -= 0.5 * Math.abs(attr[A * na + k] - attr[B * na + k]);
      if (d > bd) {
        bd = d;
        best = B;
      }
    }
    return best;
  }
  function unlink(w, c) {
    let p = -1;
    for (let k = head[w]; k >= 0; p = k, k = next[k])
      if (k === c) {
        if (p < 0) head[w] = next[k];
        else next[p] = next[k];
        val[w]--;
        return;
      }
  }
  let tol2 = 0;
  function admissible(u, v, shared) {
    if (val[v] > 40) return false;
    if (kind[u] !== 2 && kind[v] !== 2) {
      let common = 0;
      if (kind[v]) {
        for (let c = head[v]; c >= 0 && common <= shared; c = next[c]) {
          let s = slot[W[N1[c]]];
          if (s >= 0 && NC[s] < 100) {
            NC[s] += 100;
            common++;
          }
          s = slot[W[N2[c]]];
          if (s >= 0 && NC[s] < 100) {
            NC[s] += 100;
            common++;
          }
        }
        for (let i = 0; i < nN; i++) if (NC[i] >= 100) NC[i] -= 100;
      } else
        for (let c = head[v]; c >= 0; c = next[c]) {
          const o = W[N1[c]];
          if (o !== u && slot[o] >= 0 && ++common > shared) return false;
        }
      if (common > shared) return false;
    }
    const px = P[v * 3],
      py = P[v * 3 + 1],
      pz = P[v * 3 + 2],
      qx = P[u * 3],
      qy = P[u * 3 + 1],
      qz = P[u * 3 + 2];
    for (let c = head[u]; c >= 0; c = next[c]) {
      const w1 = W[N1[c]],
        w2 = W[N2[c]];
      if (w1 === v || w2 === v) continue;
      const x1 = P[w1 * 3],
        y1 = P[w1 * 3 + 1],
        z1 = P[w1 * 3 + 2],
        bx = P[w2 * 3] - x1,
        by = P[w2 * 3 + 1] - y1,
        bz = P[w2 * 3 + 2] - z1;
      let ax = qx - x1,
        ay = qy - y1,
        az = qz - z1;
      const m0x = ay * bz - az * by,
        m0y = az * bx - ax * bz,
        m0z = ax * by - ay * bx;
      ax = px - x1;
      ay = py - y1;
      az = pz - z1;
      const m1x = ay * bz - az * by,
        m1y = az * bx - ax * bz,
        m1z = ax * by - ay * bx;
      const d = m0x * m1x + m0y * m1y + m0z * m1z,
        a0 = m0x * m0x + m0y * m0y + m0z * m0z,
        a1 = m1x * m1x + m1y * m1y + m1z * m1z;
      if (d > 0 && d * d >= fold2 * a0 * a1) continue;
      const cx = ax - bx,
        cy = ay - by,
        cz = az - bz;
      const L1 = Math.max(bx * bx + by * by + bz * bz, ax * ax + ay * ay + az * az, cx * cx + cy * cy + cz * cz);
      if (a1 < tol2 * L1 && a0 < tol2 * L1) continue;
      return false;
    }
    return true;
  }
  function collapse(u, v) {
    const r = rep[v],
      seam = wnext[r] >= 0;
    nMap = 0;
    if (seam)
      for (let c = head[u]; c >= 0; c = next[c]) {
        const t = base[c];
        for (let k = t; k < t + 3; k++)
          if (W[k] === v && nMap < 32) {
            fromW[nMap] = T[c];
            toW[nMap++] = T[k];
          }
      }
    let c = head[u];
    head[u] = -1;
    val[u] = 0;
    while (c >= 0) {
      const nx = next[c],
        t = base[c],
        c1 = N1[c],
        c2 = N2[c],
        w1 = W[c1],
        w2 = W[c2];
      if (w1 === v || w2 === v) {
        unlink(w1, c1);
        unlink(w2, c2);
        W[t] = W[t + 1] = W[t + 2] = -1;
        live--;
      } else {
        T[c] = seam ? pick(T[c], v) : r;
        W[c] = v;
        link(v, c);
      }
      c = nx;
    }
    const a = u * QS,
      b = v * QS;
    for (let k = 0; k < QS; k++) Q[b + k] += Q[a + k];
  }
  const order = new Int32Array(nw);
  let nOrder = 0;
  for (let w = 0; w < nw; w++) if (val[w] && !lock[w]) order[nOrder++] = w;
  let rnd = 12345;
  for (let i = 0; i < nOrder; i++) {
    rnd = (Math.imul(rnd, 1664525) + 1013904223) | 0;
    const j = Math.min(nOrder - 1, i + ((rnd >>> 8) & 1023));
    const x = order[i];
    order[i] = order[j];
    order[j] = x;
  }
  const floor = newF(nw),
    C2 = new Float64Array(512),
    out = [];
  let maxErr = 0,
    prev = 0;
  const nfrozen = frozen.length / 3;
  for (let L = 0; L < levels.length; L++) {
    const goal = levels[L];
    let thr = L === 0 ? goal / 4 : Math.max(prev * 1.45, goal / 2.2);
    for (let step = 0; step < 8; step++) {
      if (thr * 1.3 > goal || step === 7) thr = goal;
      const thr2 = thr * thr;
      tol2 = thr2 * slack * slack;
      if (comp)
        for (let t = 0; t < ni; t += 3)
          if (W[t] >= 0) {
            const r = crad[comp[W[t]]] / prune;
            if (r < thr) {
              for (let k = 0; k < 3; k++) {
                unlink(W[t + k], t + k);
                W[t + k] = -1;
              }
              live--;
              if (r > maxErr) maxErr = r;
            }
          }
      for (let pass = 0; pass < 4; pass++) {
        let done = 0,
          m = 0;
        for (let i = 0; i < nOrder; i++) {
          const u = order[i],
            vu = val[u];
          if (vu === 0) continue;
          order[m++] = u;
          if (floor[u] > thr || vu > maxVal) continue;
          gather(u);
          const ku = kind[u],
            qa = u * QS,
            gk = GK ? GK[u] : K2;
          let best = -1,
            br = Infinity,
            low = Infinity,
            ready = false;
          const g0 = Q[qa],
            g1 = Q[qa + 1],
            g2 = Q[qa + 2],
            g3 = Q[qa + 3],
            g4 = Q[qa + 4],
            g5 = Q[qa + 5],
            g6 = Q[qa + 6],
            g7 = Q[qa + 7],
            g8 = Q[qa + 8],
            g9 = Q[qa + 9],
            g10 = Q[qa + 10];
          for (let j = 0; j < nN; j++) {
            const v = NB[j];
            C2[j] = Infinity;
            if (ku === 1 && (!kind[v] || NC[j] !== 1)) continue;
            if (NC[j] > 2) continue;
            const qb = v * QS,
              x = P[v * 3],
              y = P[v * 3 + 1],
              z = P[v * 3 + 2];
            let c2 =
              (g0 + Q[qb]) * x * x +
              (g4 + Q[qb + 4]) * y * y +
              (g7 + Q[qb + 7]) * z * z +
              g9 +
              Q[qb + 9] +
              2 *
                ((g1 + Q[qb + 1]) * x * y +
                  (g2 + Q[qb + 2]) * x * z +
                  (g3 + Q[qb + 3]) * x +
                  (g5 + Q[qb + 5]) * y * z +
                  (g6 + Q[qb + 6]) * y +
                  (g8 + Q[qb + 8]) * z);
            const wt = g10 + Q[qb + 10];
            c2 = c2 > 0 && wt > 0 ? (c2 / wt) * gk : 0;
            if (!(c2 > thr2) && shaded) {
              if (!ready) {
                prepShade(u);
                ready = true;
              }
              c2 = c2 + shade2(j, v);
            }
            C2[j] = c2;
            if (c2 < low) low = c2;
            if (c2 > thr2) continue;
            const dx = P[v * 3] - P[u * 3],
              dy = P[v * 3 + 1] - P[u * 3 + 1],
              dz = P[v * 3 + 2] - P[u * 3 + 2];
            const rk = c2 + reg * reg * (dx * dx + dy * dy + dz * dz);
            if (rk < br) {
              br = rk;
              best = j;
            }
          }
          if (low === Infinity) {
            floor[u] = 1e30;
            continue;
          }
          if (best < 0) {
            floor[u] = Math.sqrt(low);
            continue;
          }
          let tries = 0;
          while (best >= 0 && !admissible(u, NB[best], NC[best])) {
            C2[best] = Infinity;
            best = -1;
            br = thr2;
            if (++tries > 2) break;
            for (let j = 0; j < nN; j++)
              if (C2[j] <= br) {
                br = C2[j];
                best = j;
              }
          }
          if (best < 0) {
            floor[u] = thr * 1.6;
            continue;
          }
          const v = NB[best],
            e = Math.sqrt(C2[best]);
          collapse(u, v);
          done++;
          if (e > maxErr) maxErr = e;
          floor[v] = 0;
        }
        nOrder = m;
        if (done <= m * 0.01) break;
      }
      for (let i = 0; i < nN; i++) slot[NB[i]] = -1;
      nN = 0;
      if (thr >= goal) break;
      thr *= 1.8;
    }
    prev = goal;
    if (opts.accept && !opts.accept(live + nfrozen, L)) {
      out.push(null);
      continue;
    }
    const halt = opts.stop && opts.stop(live + nfrozen, L);
    const I = new Uint32Array((live + nfrozen) * 3);
    let o = 0;
    for (let t = 0; t < ni; t += 3)
      if (W[t] >= 0) {
        I[o++] = T[t];
        I[o++] = T[t + 1];
        I[o++] = T[t + 2];
      }
    for (let i = 0; i < frozen.length; i++) I[o++] = frozen[i];
    out.push({ error: Math.min(goal, maxErr), threshold: goal, idx: I });
    if (halt) break;
  }
  return out;
}

function stitch(src, weld, P, rep, wnext, nw, nrm, cls, tol) {
  const ni = src.length;
  const E0 = new Int32Array(nw + 1),
    EB = new Int32Array(ni),
    WS = new Int32Array(ni);
  for (let c = 0; c < ni; c++) {
    const a = (WS[c] = weld[src[c]]);
    E0[a + 1]++;
  }
  for (let w = 0; w < nw; w++) E0[w + 1] += E0[w];
  const fill = E0.slice(0, nw);
  for (let t = 0; t < ni; t += 3) {
    const a = WS[t],
      b = WS[t + 1],
      c = WS[t + 2];
    EB[fill[a]++] = b;
    EB[fill[b]++] = c;
    EB[fill[c]++] = a;
  }
  const has = (a, b) => {
    for (let h = E0[a], e = E0[a + 1]; h < e; h++) if (EB[h] === b) return true;
    return false;
  };
  const open = [];
  const onB = new Uint8Array(nw);
  let sum = 0;
  for (let t = 0; t < ni; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = WS[t + k],
        b = WS[t + (k === 2 ? 0 : k + 1)];
      if (a === b || has(b, a)) continue;
      open.push(t + k);
      onB[a] = onB[b] = 1;
      sum += Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    }
  if (!open.length) return src;
  let nb = 0;
  for (let w = 0; w < nw; w++) nb += onB[w];
  const cell = Math.max(tol * 8, (sum / open.length) * 2),
    inv = 1 / cell;
  let gs = 64;
  while (gs < nb * 2) gs <<= 1;
  const G = new Int32Array(gs + 1),
    gm = gs - 1,
    GW = new Int32Array(nb),
    GP = newF(nb * 3),
    gseen = new Int32Array(gs).fill(-1);
  const GH = (i, j, k) => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 7) & gm;
  const bucket = (w) => GH(Math.floor(P[w * 3] * inv), Math.floor(P[w * 3 + 1] * inv), Math.floor(P[w * 3 + 2] * inv));
  for (let w = 0; w < nw; w++) if (onB[w]) G[bucket(w) + 1]++;
  for (let h = 0; h < gs; h++) G[h + 1] += G[h];
  const gfill = G.slice(0, gs);
  for (let w = nw - 1; w >= 0; w--)
    if (onB[w]) {
      const m = gfill[bucket(w)]++;
      GW[m] = w;
      GP[m * 3] = P[w * 3];
      GP[m * 3 + 1] = P[w * 3 + 1];
      GP[m * 3 + 2] = P[w * 3 + 2];
    }
  const splitAt = new Map();
  const hits = [];
  for (let e = 0; e < open.length; e++) {
    const c = open[e],
      t = c - (c % 3),
      k = c - t,
      c1 = t + ((k + 1) % 3),
      c2 = t + ((k + 2) % 3);
    if (splitAt.has(t)) continue;
    const a = weld[src[c]],
      b = weld[src[c1]],
      o = weld[src[c2]];
    const ax = P[a * 3],
      ay = P[a * 3 + 1],
      az = P[a * 3 + 2],
      ex = P[b * 3] - ax,
      ey = P[b * 3 + 1] - ay,
      ez = P[b * 3 + 2] - az,
      l2 = ex * ex + ey * ey + ez * ez;
    if (l2 < tol * tol * 16) continue;
    const L = Math.sqrt(l2),
      steps = Math.ceil(L * inv * 2);
    if (steps > 64) continue;
    hits.length = 0;
    const mg = tol * 2 + L * 1e-3;
    const x0 = Math.min(0, ex) - mg,
      x1 = Math.max(0, ex) + mg,
      y0 = Math.min(0, ey) - mg,
      y1 = Math.max(0, ey) + mg,
      z0 = Math.min(0, ez) - mg,
      z1 = Math.max(0, ez) + mg;
    let pi = NaN,
      pj = NaN,
      pk = NaN;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps,
        x = (ax + ex * f) * inv,
        y = (ay + ey * f) * inv,
        z = (az + ez * f) * inv;
      const i0 = Math.floor(x - 0.3),
        j0 = Math.floor(y - 0.3),
        k0 = Math.floor(z - 0.3);
      if (i0 === pi && j0 === pj && k0 === pk) continue;
      pi = i0;
      pj = j0;
      pk = k0;
      for (let q = 0; q < 8; q++) {
        const h = GH(i0 + (q & 1), j0 + ((q >> 1) & 1), k0 + (q >> 2));
        if (gseen[h] === e) continue;
        gseen[h] = e;
        for (let m = G[h], me = G[h + 1]; m < me; m++) {
          const dx = GP[m * 3] - ax;
          if (dx < x0 || dx > x1) continue;
          const dy = GP[m * 3 + 1] - ay;
          if (dy < y0 || dy > y1) continue;
          const dz = GP[m * 3 + 2] - az;
          if (dz < z0 || dz > z1) continue;
          const w = GW[m];
          if (w === a || w === b || w === o) continue;
          const u = (dx * ex + dy * ey + dz * ez) / l2;
          if (u * L < tol || (1 - u) * L < tol) continue;
          const rx = dx - u * ex,
            ry = dy - u * ey,
            rz = dz - u * ez;
          if (rx * rx + ry * ry + rz * rz > tol * tol) continue;
          if (cls && cls[rep[w]] !== cls[src[c]]) continue;
          if (has(a, w) || has(w, a)) continue;
          hits.push([u, w]);
        }
      }
    }
    if (!hits.length) continue;
    hits.sort((p, q) => p[0] - q[0]);
    const A = src[c];
    splitAt.set(t, [
      A,
      src[c1],
      src[c2],
      hits.map((h) => {
        let best = rep[h[1]],
          bd = -9;
        for (let B = best; B >= 0; B = wnext[B]) {
          const d = nrm[A * 3] * nrm[B * 3] + nrm[A * 3 + 1] * nrm[B * 3 + 1] + nrm[A * 3 + 2] * nrm[B * 3 + 2];
          if (d > bd) {
            bd = d;
            best = B;
          }
        }
        return best;
      }),
    ]);
  }
  if (!splitAt.size) return src;
  let n = ni;
  for (const s of splitAt.values()) n += s[3].length * 3;
  const out = new Uint32Array(n);
  let m = 0;
  for (let t = 0; t < ni; t += 3) {
    const s = splitAt.get(t);
    if (!s) {
      out[m++] = src[t];
      out[m++] = src[t + 1];
      out[m++] = src[t + 2];
      continue;
    }
    let p = s[0];
    for (const w of s[3]) {
      out[m++] = p;
      out[m++] = w;
      out[m++] = s[2];
      p = w;
    }
    out[m++] = p;
    out[m++] = s[1];
    out[m++] = s[2];
  }
  return out;
}
