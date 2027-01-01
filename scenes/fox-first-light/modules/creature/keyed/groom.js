import { add, sub, mul, mad, dot, cross, len, norm, mix, mix3, clamp, sstep, perp, noise, rng, ihash } from './v3.js';

export function strandSet(count, k, taper) {
  return {
    count,
    k,
    taper,
    pos: new Float32Array(3 * k * count),
    color: new Float32Array(3 * k * count),
    ao: new Float32Array(k * count),
    nrm: new Float32Array(3 * count),
    tri: new Uint32Array(count),
    bary: new Float32Array(2 * count),
    width: new Float32Array(count),
    opacity: new Float32Array(count),
    gloss: new Float32Array(count),
  };
}

export function growCoat(G, C, mesh, at, grid, count, seed) {
  const g = G.groom,
    M = G.mark,
    K = 5,
    S = strandSet(count, K, 0.3),
    R = rng(seed * 7919 + 13);
  if (!count) return S;
  const { pos: P, nrm: N, index: I, comb: CB } = mesh,
    nt = I.length / 3;
  const area = new Float64Array(nt),
    wsum = new Float64Array(nt);
  let tot = 0,
    totA = 0,
    totCover = 0;
  for (let t = 0; t < nt; t++) {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2],
      d = (at.dens[a] + at.dens[b] + at.dens[c]) / 3;
    if (d > 0.15) {
      const ux = P[3 * b] - P[3 * a],
        uy = P[3 * b + 1] - P[3 * a + 1],
        uz = P[3 * b + 2] - P[3 * a + 2],
        vx = P[3 * c] - P[3 * a],
        vy = P[3 * c + 1] - P[3 * a + 1],
        vz = P[3 * c + 2] - P[3 * a + 2];
      const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      area[t] = ar;
      tot += ar * d;
      totA += ar;
      totCover += (ar * d) / ((at.len[a] + at.len[b] + at.len[c]) / 3);
    }
    wsum[t] = tot;
  }
  const dens = count / tot;
  const cover = 2.2 * g.thick;
  const pts = new Float64Array(3 * K),
    RG = g.rough,
    IM = M.intermix;
  const curve = (o, px, py, pz, nx, ny, nz, tx, ty, tz, L, lift, grav, bend, jx, jy, jz, collide) => {
    let st = L / (K - 1);
    o[0] = px;
    o[1] = py;
    o[2] = pz;
    for (let i = 1; i < K; i++) {
      const u = (i - 0.5) / (K - 1),
        el = lift * (1.25 - 1.25 * bend * u),
        ce = Math.cos(el),
        se = Math.sin(el);
      let dx = tx * ce + nx * se + jx * u,
        dy = ty * ce + ny * se - grav * u * u * 1.6 + jy * u,
        dz = tz * ce + nz * se + jz * u;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      px += (dx / l) * st;
      py += (dy / l) * st;
      pz += (dz / l) * st;
      if (collide && i > 1) {
        const d = grid.sample(px, py, pz),
          want = 0.004 + L * Math.sin(lift) * 0.5 * u;
        if (d < want) {
          const e = 0.004;
          let gx = grid.sample(px + e, py, pz) - d,
            gy = grid.sample(px, py + e, pz) - d,
            gz = grid.sample(px, py, pz + e) - d;
          const gl = Math.hypot(gx, gy, gz) || 1,
            push = Math.min(want - d, st * 0.8) / gl;
          px += gx * push;
          py += gy * push;
          pz += gz * push;
        }
      }
      o[3 * i] = px;
      o[3 * i + 1] = py;
      o[3 * i + 2] = pz;
    }
  };
  const cp = new Float64Array(3 * K);
  const h3 = (x, y, z, s) => (ihash(x + s * 131, y - s * 71, z + s * 17) & 0xffff) / 65536;
  for (let s = 0; s < count; s++) {
    const x = R() * tot;
    let lo = 0,
      hi = nt - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (wsum[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    const a = I[3 * lo],
      b = I[3 * lo + 1],
      c = I[3 * lo + 2];
    let b1 = R(),
      b2 = R();
    if (b1 + b2 > 1) {
      b1 = 1 - b1;
      b2 = 1 - b2;
    }
    const b0 = 1 - b1 - b2;
    const f = (A) => A[a] * b0 + A[b] * b1 + A[c] * b2,
      f3 = (A, q) => A[3 * a + q] * b0 + A[3 * b + q] * b1 + A[3 * c + q] * b2;
    let px = f3(P, 0),
      py = f3(P, 1),
      pz = f3(P, 2),
      nx = f3(N, 0),
      ny = f3(N, 1),
      nz = f3(N, 2);
    let l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let L0 = f(at.len),
      lift = f(at.lift),
      grav = f(at.grav),
      cl = f(at.clump),
      ao = f(at.ao),
      de = f(at.dens);
    const isBody = a < at.nBody;
    const wv = g.wave * 2.2 * (0.4 + 0.6 * sstep(0.01, 0.04, L0)),
      fr = 38;
    let tx = f3(CB, 0),
      ty = f3(CB, 1),
      tz = f3(CB, 2);
    const w1 = noise(px * fr, py * fr, pz * fr),
      w2 = noise(px * fr + 31, py * fr, pz * fr + 7);
    tx += w1 * wv * 0.6;
    ty += w2 * wv;
    tz += (w1 - w2) * wv * 0.6;
    let d = tx * nx + ty * ny + tz * nz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    l = Math.hypot(tx, ty, tz);
    if (l < 1e-3) {
      [tx, ty, tz] = perp([0.3, -1, 0.2], [nx, ny, nz]);
    } else {
      tx /= l;
      ty /= l;
      tz /= l;
    }
    const under = R() < g.underAmt,
      fly = !under && R() < g.fly * sstep(0.015, 0.035, L0);
    const lk = RG ? RG * sstep(0.012, 0.04, L0) : 0,
      n1 = lk ? clamp(2 * noise(px * 45 + 11, py * 55, pz * 45), -1, 1) : 0,
      n2 = lk ? clamp(2 * noise(px * 110, py * 110 + 5, pz * 110), -1, 1) : 0;
    L0 *= 1 + lk * 0.18 * n1;
    lift *= 1 + lk * (0.5 * n2 + 0.3 * n1);
    let L = L0 * (1 + (R() - 0.5) * 2 * g.lenVar) * (under ? g.under : 1) * (fly ? 1.25 : 1);
    let lf =
      lift *
      (under ? mix(1.05, 1.2, sstep(0.01, 0.03, L0)) : 0.9) *
      (0.75 + 0.5 * R()) *
      (fly ? 1.5 : 1) *
      (1 + lk * (R() - 0.5) * 0.6);
    const ms = g.messy * (under ? 1.5 : 1) * (fly ? 2.5 : 1) * mix(0.6, 1, sstep(0.008, 0.03, L0)),
      jx = (R() - 0.5) * 2 * ms,
      jy = (R() - 0.5) * 2 * ms,
      jz = (R() - 0.5) * 2 * ms;
    const sc = (R() - 0.5) * (ms * 1.2 + lk * 0.35 * (under ? 2 : 1)),
      bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx;
    let ux = tx + bx * sc,
      uy = ty + by * sc,
      uz = tz + bz * sc;
    l = Math.hypot(ux, uy, uz);
    ux /= l;
    uy /= l;
    uz /= l;
    curve(
      pts,
      px,
      py,
      pz,
      nx,
      ny,
      nz,
      ux,
      uy,
      uz,
      L,
      lf,
      grav,
      g.bend * (1 + lk * 0.5 * (R() - 0.5)),
      jx,
      jy,
      jz,
      isBody && L > 0.025,
    );
    let cv = 1;
    if (cl > 0.02 && !fly) {
      const oct = Math.round(Math.log2(L0 * g.clumpSz * (L0 > 0.06 && px < -0.25 ? 3 : 2)) * 1),
        cs = 2 ** oct;
      const sub2 = R() < 0.5 ? 1 : 0.5;
      const cz = cs * sub2;
      let best = 1e9,
        qx = 0,
        qy = 0,
        qz = 0,
        id = 0;
      const ix = Math.floor(px / cz),
        iy = Math.floor(py / cz),
        iz = Math.floor(pz / cz);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            const hh = ihash(ix + i, iy + j + oct * 1000, iz + k),
              X = (ix + i + (hh & 255) / 255) * cz,
              Y = (iy + j + ((hh >> 8) & 255) / 255) * cz,
              Z = (iz + k + ((hh >> 16) & 255) / 255) * cz;
            let dd =
              ((X - px) ** 2 + (Y - py) ** 2 + (Z - pz) ** 2) *
              (0.6 + 0.8 * g.clumpVar * ((hh >>> 24) / 255) + 0.4 * (1 - g.clumpVar));
            if (dd < best) {
              best = dd;
              qx = X;
              qy = Y;
              qz = Z;
              id = hh;
            }
          }
      const r1 = (((id * 2654435761) >>> 0) & 1023) / 1023,
        r2f = ((Math.imul(id, 40503) >>> 8) & 1023) / 1023,
        r3 = ((Math.imul(id, 9973) >>> 12) & 1023) / 1023;
      const off = (qx - px) * nx + (qy - py) * ny + (qz - pz) * nz;
      qx -= nx * off;
      qy -= ny * off;
      qz -= nz * off;
      const cL = L0 * (under ? g.under : 1) * (0.85 + 0.3 * r1) * 1.05;
      curve(
        cp,
        qx,
        qy,
        qz,
        nx,
        ny,
        nz,
        tx,
        ty,
        tz,
        cL,
        lift * (under ? 1.2 : 0.9) * (0.8 + 0.4 * r2f),
        grav,
        g.bend,
        (r3 - 0.5) * (0.6 + lk * 0.5),
        (r2f - 0.5) * (0.3 + lk * 0.4),
        (r1 - 0.5) * (0.38 + lk * 0.6),
        isBody && cL > 0.025,
      );
      const strength = cl * (under ? 0.5 : 1) * mix(1, 0.3 + 1.4 * r3, g.clumpVar);
      for (let i = 1; i < K; i++) {
        const u = i / (K - 1),
          kk = Math.min(0.92, strength * 1.3 * u ** 1.3);
        for (let q = 0; q < 3; q++) pts[3 * i + q] += (cp[3 * i + q] - pts[3 * i + q]) * kk * (0.6 + 0.4 * (L / cL));
      }
      cv = 1 + (r2f - 0.5) * (0.32 + 0.2 * lk) * g.clumpVar;
    }
    if (lk) {
      const ph = R() * 6.3,
        am = L * 0.05 * lk * (under ? 1.6 : 0.7) * R();
      for (let i = 1; i < K; i++) {
        const u = i / (K - 1),
          c1 = Math.sin(ph + u * 7) * am * u,
          c2 = Math.cos(ph + u * 6) * am * u;
        pts[3 * i] += bx * c1 + nx * c2;
        pts[3 * i + 1] += by * c1 + ny * c2;
        pts[3 * i + 2] += bz * c1 + nz * c2;
      }
    }
    if (at.eyes)
      for (const e of at.eyes) {
        const qx = px - e.c[0],
          qy = py - e.c[1],
          qz = pz - e.c[2];
        if (qx * qx + qy * qy + qz * qz > 0.0016) continue;
        let cut = 1;
        for (let i = 1; i < K; i++) {
          const x = pts[3 * i] - e.c[0],
            y = pts[3 * i + 1] - e.c[1],
            z = pts[3 * i + 2] - e.c[2],
            X = (x * e.t[0] + y * e.t[1] + z * e.t[2]) / e.hw,
            Y = x * e.u[0] + y * e.u[1] + z * e.u[2];
          const w = e.r * 0.8 * Math.sqrt(Math.max(0, 1 - X * X));
          if (Math.abs(Y) < w * e.hh) {
            cut = Math.max(0.25, (i - 0.7) / (K - 1));
            break;
          }
        }
        if (cut < 1) for (let i = 1; i < 3 * K; i++) pts[i] = pts[i % 3] + (pts[i] - pts[i % 3]) * cut;
      }
    let cr = f3(at.col, 0),
      cg = f3(at.col, 1),
      cbl = f3(at.col, 2);
    const pale = f(at.pale),
      dark = f(at.dark);
    const rb = R();
    let edgeTint = null;
    const mot = 1 + M.mottle * 1.5 * noise(px * 14 + 5, py * 14, pz * 14);
    const v = cv * mot * (1 + 0.12 * lk * n2) * (1 + (R() - 0.5) * 2 * M.vary);
    cr *= v;
    cg *= v;
    cbl *= v;
    if (!under && pale > 0.05 && pale < 0.95 && dark < 0.3) {
      const pick = rb < pale ? 1 : 0,
        amt = Math.min(0.85, 0.35 * IM);
      if (pick) {
        cr = mix(cr, C.cream[0], amt);
        cg = mix(cg, C.cream[1], amt);
        cbl = mix(cbl, C.cream[2], amt);
      } else {
        cr = mix(cr, C.pale[0], amt);
        cg = mix(cg, C.pale[1], amt);
        cbl = mix(cbl, C.pale[2], amt);
      }
    }
    if (dark > 0.1 && dark < 0.9 && rb < dark) {
      cr = mix(cr, C.black[0] * 1.2, 0.4 * IM);
      cg = mix(cg, C.black[1] * 1.2, 0.4 * IM);
      cbl = mix(cbl, C.black[2] * 1.2, 0.4 * IM);
    } else if (IM > 1 && dark > 0.1 && dark < 0.9) {
      const q = 0.4 * (IM - 1) * 1.5;
      cr = mix(cr, C.red[0], q);
      cg = mix(cg, C.red[1], q);
      cbl = mix(cbl, C.red[2], q);
    }
    const gz = !under && R() < f(at.griz) * (1.5 + 1.0 * noise(px * 50, py * 50, pz * 50 + 3)),
      bd = !under && R() < f(at.band) * 1.2;
    const hue = 1 + (R() - 0.5) * 0.12 * (1 - pale);
    cg *= hue;
    const base = pale > 0.5 ? [0.5, 0.48, 0.46] : [0.16, 0.14, 0.13],
      baseMix = mix(0.55, 0.1, dark) * sstep(0.006, 0.03, L0);
    const aoK = G.look.ao;
    const rootAO = mix(0.75, 0.42, sstep(0.008, 0.05, L0));
    for (let i = 0; i < K; i++) {
      const u = i / (K - 1),
        o = (s * K + i) * 3;
      pts[3 * i + 1] = Math.max(pts[3 * i + 1], i ? 0.001 : -1);
      S.pos[o] = pts[3 * i];
      S.pos[o + 1] = pts[3 * i + 1];
      S.pos[o + 2] = pts[3 * i + 2];
      let r = cr,
        gg = cg,
        bb = cbl;
      const bm = baseMix * (1 - sstep(0.1, 0.6, u));
      r = mix(r, base[0], bm);
      gg = mix(gg, base[1], bm);
      bb = mix(bb, base[2], bm);
      if (under) {
        const lum = 0.3 * r + 0.6 * gg + 0.1 * bb,
          k = mix(1, M.under * 1.25, 0.6 + 0.4 * u);
        const kk = mix(k, 0.92, pale);
        r = mix(r, lum, 0.15) * kk;
        gg = mix(gg, lum, 0.15) * kk;
        bb = mix(bb, lum, 0.15) * kk;
      } else if (bd && i === 3) {
        r = mix(r, C.band[0], 0.7);
        gg = mix(gg, C.band[1], 0.7);
        bb = mix(bb, C.band[2], 0.7);
      }
      if (gz && i >= 3) {
        const k = i === 4 ? 0.95 : bd ? 0.15 : 0.55;
        r = mix(r, C.black[0], k);
        gg = mix(gg, C.black[1], k);
        bb = mix(bb, C.black[2], k);
      }
      S.color[o] = Math.min(0.95, r);
      S.color[o + 1] = Math.min(0.95, gg);
      S.color[o + 2] = Math.min(0.95, bb);
      const hgt = under ? u * g.under : u;
      S.ao[s * K + i] = clamp(ao ** aoK * (1 - (1 - rootAO * (1 + 0.35 * lk * n1)) * aoK * (1 - hgt) ** 1.2), 0.04, 1);
    }
    S.nrm[3 * s] = nx;
    S.nrm[3 * s + 1] = ny;
    S.nrm[3 * s + 2] = nz;
    S.tri[s] = lo;
    S.bary[2 * s] = b1;
    S.bary[2 * s + 1] = b2;
    S.width[s] = clamp(
      ((cover * mix(0.7, 1.25, sstep(0.006, 0.03, L0))) / (dens * Math.max(de, 0.6) * L0)) *
        (under ? 1.25 : 0.85) *
        (fly ? 0.6 : 1),
      0.00012,
      0.003,
    );
    S.opacity[s] = 1;
    S.gloss[s] = under ? 0.25 : 0.7 + 0.6 * R();
  }
  return S;
}

export function growWhiskers(G, S, f, mesh, BI, seed) {
  const W = G.whisk,
    R = rng(seed + 99),
    list = [],
    D = Math.PI / 180;
  const surf = (u, v, dir) => {
    const a = S.U(u, v, 0);
    let t = 0;
    while (t < 0.08 && f(...mad(a, dir, t)) < 0) t += 0.0007;
    return mad(a, dir, t);
  };
  const n = Math.round(W.n);
  for (const k of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const row = i % 4,
        colN = Math.floor(i / 4),
        cols = Math.ceil(n / 4),
        cf = cols > 1 ? colN / (cols - 1) : 0.5;
      const u = S.hl - 38 + cf * 22 + row * 1.5 + R() * 2,
        v = S.lipV(u) + 3 + row * 2.8 + R();
      const p = surf(u, v, [0, 0, k]);
      const el = (-28 + row * 14 + (R() - 0.5) * 12) * D,
        az = (mix(28, -18, cf) + (R() - 0.5) * 14) * D * (0.5 + W.sweep) + W.sweep * 8 * D;
      list.push({
        p,
        d: S.UD(-Math.sin(az) * Math.cos(el), Math.sin(el), k * Math.cos(az) * Math.cos(el)),
        L: (W.len / 1000) * mix(1.1, 0.5, cf) * (0.85 + 0.3 * R()) * (row === 0 ? 0.85 : 1),
        pale: R() < W.pale * (row < 2 ? 1.5 : 0.6),
      });
    }
    const eq = S.toH(S.eye.c);
    for (let i = 0; i < Math.round(W.brow); i++)
      list.push({
        p: surf(eq[0] - 2 + i * 2.5, eq[1] + 11 + R() * 2, [0, 0, k]),
        d: S.UD(0.3 - i * 0.2, 0.8 - i * 0.1, k * 0.7),
        L: (W.len / 1000) * (0.45 + 0.2 * R()),
        pale: false,
      });
    for (let i = 0; i < 3; i++)
      list.push({
        p: surf(eq[0] - 16 + i * 3, S.lipV(eq[0]) + 2 + i * 2, [0, 0, k]),
        d: S.UD(-0.5, -0.3 + i * 0.1, k),
        L: (W.len / 1000) * 0.6,
        pale: i === 0,
      });
  }
  for (let i = 0; i < 5; i++)
    list.push({
      p: surf(S.hl - 45 + R() * 8, -2, S.UD(0, -1, (R() - 0.5) * 0.4)),
      d: S.UD(-0.5, -1, (R() - 0.5) * 1.2),
      L: 0.025 + R() * 0.015,
      pale: true,
    });
  const I = mesh.index,
    P = mesh.pos;
  let tri = 0;
  for (let t = 0; t < I.length / 3; t++)
    if (mesh.mat[4 * I[3 * t]] === 1) {
      tri = t;
      break;
    }
  const K = 8,
    O = strandSet(list.length, K, 0.2),
    back = S.UD(-1, 0);
  list.forEach((w, s) => {
    let p = w.p,
      d = w.d;
    const cv = 0.6 + 0.8 * R();
    for (let i = 0; i < K; i++) {
      O.pos.set(p, 3 * (s * K + i));
      O.color.set(w.pale ? [0.6, 0.57, 0.52] : [0.03, 0.025, 0.022], 3 * (s * K + i));
      O.ao[s * K + i] = 1;
      p = mad(p, d, w.L / (K - 1));
      d = norm(add(mad(d, back, 0.07 * cv), [0, -0.2 * W.droop * cv, 0]));
    }
    O.nrm.set(w.d, 3 * s);
    O.tri[s] = tri;
    O.width[s] = W.w / 1000;
    O.opacity[s] = 1;
    O.gloss[s] = 1.2;
  });
  return O;
}
