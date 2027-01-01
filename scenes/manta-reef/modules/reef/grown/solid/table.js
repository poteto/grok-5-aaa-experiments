import { Geo, SKIN, ringAt, lobed, TAU, clamp, sat, mix, sstep, noise } from './geo.js';

function growNet(rng, R, rAt, pitch, ox, oz, pStop) {
  const step = pitch * 0.8,
    ext = R * 1.5,
    cs = pitch,
    G = Math.ceil((2 * ext) / cs) + 1;
  const cell = new Int32Array(G * G).fill(-1);
  const NX = [],
    NZ = [],
    NC = [],
    NI = [],
    NN = [];
  const key = (x, z) => {
    const i = clamp(((x + ext) / cs) | 0, 0, G - 1),
      j = clamp(((z + ext) / cs) | 0, 0, G - 1);
    return j * G + i;
  };
  const mark = (x, z, c, i) => {
    const k = key(x, z),
      n = NX.length;
    NX.push(x);
    NZ.push(z);
    NC.push(c);
    NI.push(i);
    NN.push(cell[k]);
    cell[k] = n;
    return n;
  };
  let hit = -1;
  const near = (x, z, rad, c, par, born) => {
    const i0 = ((x + ext) / cs) | 0,
      j0 = ((z + ext) / cs) | 0;
    let best = rad * rad;
    hit = -1;
    for (let j = Math.max(0, j0 - 1); j <= Math.min(G - 1, j0 + 1); j++)
      for (let i = Math.max(0, i0 - 1); i <= Math.min(G - 1, i0 + 1); i++)
        for (let n = cell[j * G + i]; n >= 0; n = NN[n]) {
          if (NC[n] === c) continue;
          if (NC[n] === par && NI[n] < born + 3) continue;
          const d = (NX[n] - x) ** 2 + (NZ[n] - z) ** 2;
          if (d < best) {
            best = d;
            hit = n;
          }
        }
    return hit;
  };
  const chains = [],
    live = [];
  const add = (x, z, a, gen, par, born, vig) => {
    const c = {
      p: [x, z],
      gen,
      par,
      born,
      a,
      x,
      z,
      end: 0,
      id: chains.length,
      vig,
      since: 0,
      kids: 0,
      side: rng.chance(0.5) ? 1 : -1,
      gap: rng.range(1, 3),
    };
    chains.push(c);
    live.push(c);
    return c;
  };
  const n0 = clamp(Math.round((TAU * 0.12 * Math.max(R, 0.6)) / pitch), 7, 16),
    a0 = rng.range(0, TAU);
  for (let k = 0; k < n0; k++) {
    const a = a0 + ((k + rng.sym(0.3)) / n0) * TAU,
      r = 0.05 * R + 0.02;
    add(ox + Math.cos(a) * r, oz + Math.sin(a) * r, a, 0, -1, 0, rng.range(0.85, 1.15));
  }
  const ph = rng.range(0, 50),
    maxIt = Math.ceil((R * 2.2) / step);
  for (let it = 0; it < maxIt && live.length; it++) {
    const cnt = live.length;
    for (let q = 0; q < cnt; q++) {
      const c = live[q];
      if (c.dead) continue;
      const rx = c.x - ox * 0.6,
        rz = c.z - oz * 0.6,
        rl = Math.hypot(rx, rz) || 1;
      let dx = Math.cos(c.a),
        dz = Math.sin(c.a);
      dx += (rx / rl) * 0.22 + 0.12 * noise(c.x * 5 + ph, c.z * 5, c.id * 0.37);
      dz += (rz / rl) * 0.22 + 0.12 * noise(c.x * 5, c.z * 5 + ph, c.id * 0.37 + 9);
      c.a = Math.atan2(dz, dx);
      dx = Math.cos(c.a);
      dz = Math.sin(c.a);
      const L = step * c.vig,
        nx = c.x + dx * L,
        nz = c.z + dz * L;
      const lim = rAt(Math.atan2(nz, nx)) * (0.99 + 0.08 * (c.vig - 1));
      const idx = c.p.length / 2;
      if (Math.hypot(nx, nz) > lim) {
        c.dead = true;
        c.end = 0;
        continue;
      }
      if (it > 2) {
        const h = near(nx + dx * step * 0.5, nz + dz * step * 0.5, pitch * 0.62, c.id, c.par, c.born);
        if (h >= 0 && !(chains[NC[h]].par === c.id && NI[h] < 3)) {
          c.dead = true;
          if (rng.chance(pStop)) c.end = 2;
          else {
            c.end = 1;
            c.p.push(NX[h], NZ[h]);
            c.to = NC[h];
          }
          continue;
        }
      }
      c.x = nx;
      c.z = nz;
      c.p.push(nx, nz);
      mark(nx, nz, c.id, idx);
      c.since++;
      if (c.since >= c.gap && chains.length < 900) {
        for (let s = 0; s < 2; s++) {
          const sd = s ? -c.side : c.side,
            ang = c.a + sd * rng.range(0.45, 0.7);
          const fx = nx + Math.cos(ang) * pitch * 1.3,
            fz = nz + Math.sin(ang) * pitch * 1.3;
          if (near(fx, fz, pitch * 0.95, c.id, -1, 0) < 0) {
            add(nx, nz, ang, c.gen + 1, c.id, idx, clamp(c.vig + rng.sym(0.08), 0.8, 1.2));
            c.a -= sd * 0.15;
            c.since = 0;
            c.side = -sd;
            c.kids++;
            c.gap = rng.range(1.5, 3.5);
            break;
          }
        }
      }
    }
    let w = 0;
    for (let q = 0; q < live.length; q++) if (!live[q].dead) live[w++] = live[q];
    live.length = w;
  }
  for (const c of chains) c.load = 1;
  for (let i = chains.length - 1; i >= 0; i--) {
    const c = chains[i];
    if (c.par >= 0) chains[c.par].load += c.load;
  }
  return chains;
}

function growRows(rng, R, rAt, P, ox, oz) {
  const rows = [],
    step = P * 0.9,
    ph = rng.range(0, 50);
  let live = [];
  const n0 = Math.max(8, Math.round((TAU * 0.15 * Math.max(0.6, R)) / P));
  const mk = (a, r, par) => {
    const w = {
      a,
      r,
      p: [],
      par,
      end: rng.range(-1, 1),
      h: rng.range(0.9, 1.1),
      grp: par ? par.grp : rng.range(-1, 1),
      age: 0,
    };
    rows.push(w);
    return w;
  };
  for (let k = 0; k < n0; k++) live.push(mk(((k + rng.sym(0.2)) / n0) * TAU, 0.08, null));
  for (let it = 0; it < 200 && live.length; it++) {
    const next = [];
    for (let k = 0; k < live.length; k++) {
      const w = live[k],
        q = live[(k + 1) % live.length];
      w.a += 0.25 * (P / Math.max(0.2, w.r)) * noise(Math.cos(w.a) * w.r * 3 + ph, Math.sin(w.a) * w.r * 3, 1.5) * 0.5;
      w.r += step;
      const x = ox + Math.cos(w.a) * w.r,
        z = oz + Math.sin(w.a) * w.r;
      const lim = rAt(Math.atan2(z, x));
      if (Math.hypot(x, z) > lim - P * 0.3) continue;
      w.p.push(x, z);
      w.age++;
      next.push(w);
      let gap = q.a - w.a;
      if (gap <= 0) gap += TAU;
      if (live.length > 1 && gap * w.r > P * rng.range(1.45, 1.8) && w.age > 1) {
        const c = mk(w.a + gap * 0.5, w.r, w);
        c.p.push(x, z);
        w.a -= gap * 0.08;
        c.grp = clamp(w.grp + rng.sym(0.5), -1, 1);
        next.push(c);
      }
    }
    live = next;
  }
  return rows;
}

export function growPlate(g, rng, o) {
  const { x: cx, y: cy, z: cz, R, dist } = o;
  const ph = rng.range(0, 90);
  const NO = 128,
    out = lobed(rng, NO, Math.round(4 + R * 1.5), 0.14, 0.1);
  const bites = rng.int(1, 3);
  for (let b = 0; b < bites; b++) {
    const ba = rng.range(0, TAU),
      bw = rng.range(0.12, 0.3),
      bd = rng.range(0.05, 0.1);
    for (let i = 0; i < NO; i++) {
      const a = (i / NO) * TAU,
        d = Math.atan2(Math.sin(a - ba), Math.cos(a - ba));
      out[i] *= 1 - bd * Math.exp(-((d / bw) ** 2));
    }
  }
  const rr = new Float32Array(NO);
  for (let i = 0; i < NO; i++) rr[i] = o.lim((i / NO) * TAU, out[i]);
  for (let p = 0; p < 2; p++) {
    const t = rr.slice();
    for (let i = 0; i < NO; i++) rr[i] = 0.5 * t[i] + 0.25 * (t[(i + NO - 1) % NO] + t[(i + 1) % NO]);
  }
  const rAt = (a) => ringAt(rr, a);
  let area = 0;
  for (let i = 0; i < NO; i++) area += (Math.PI * rr[i] * rr[i]) / NO;
  const rx = o.root[0] - cx,
    rz = o.root[2] - cz,
    ry = o.root[1] - cy;
  let ox = rx * 0.4,
    oz = rz * 0.4;
  {
    const l = Math.hypot(ox, oz),
      k = Math.min(1, (R * 0.25) / (l || 1));
    ox *= k;
    oz *= k;
  }
  const budget = o.budget || 6000;
  const nShoot = Math.max(120, budget / 3);
  const P = Math.max(0.035 + dist * 0.003, Math.sqrt(area / nShoot) * 0.95);
  const rows = growRows(rng, R, rAt, P, ox, oz);
  const net = growNet(rng, R, rAt, Math.max(P * 1.6, 0.12), ox, oz, 0.4);
  const nF = Math.max(10, Math.round((TAU * R * 0.7) / Math.max(0.16, P * 2.6)));
  const furrow = (x, z) => {
    const dx = x - ox,
      dz = z - oz,
      r = Math.hypot(dx, dz),
      a = Math.atan2(dz, dx);
    const w = 3.0 * noise(dx * 1.6 + ph, dz * 1.6, 2.0) + 1.4 * noise(dx * 4, dz * 4 + ph, 5);
    const f1 = Math.sin(a * nF + w),
      f2 = Math.sin(a * nF * 0.5 + w * 0.7 + 1.3);
    const brk = sat(0.6 + 1.2 * noise(dx * 2.5 + ph, dz * 2.5, 9));
    return mix(f2, f1, sstep(0.25 * R, 0.6 * R, r)) * sstep(0.15 * R, 0.5 * R, r) * brk;
  };
  const clumpF = clamp(1 / (P * 3.5), 2.5, 6);
  const clump = (x, z) => 0.3 * furrow(x, z) + 0.45 * noise(x * clumpF + ph, z * clumpF, 1.7);
  const wear = o.wear || 0,
    scarA = rng.range(0, TAU),
    scarOn = wear > 0.05;
  const sx = Math.cos(scarA),
    sz = Math.sin(scarA),
    sr = R * (0.12 + 0.25 * wear);
  const deadAt = (x, z) => {
    if (!scarOn) return 0;
    const u = (x - ox) * sx + (z - oz) * sz,
      v = -(x - ox) * sz + (z - oz) * sx;
    const d = Math.hypot((u - sr * 0.6) / (sr * 1.5), v / (sr * 0.7));
    return sat(0.5 + (1 - d + 0.35 * noise(x * 4 + ph, z * 4, 7)) * sr * 12);
  };
  const mid = (x, z, f) => o.mid(x, z, f);
  const th = clamp(0.014 + R * 0.015, 0.02, 0.04);
  const br = P * 0.36;
  const hmax = br * (o.tall || 1.9);
  const topAt = (x, z, f) =>
    mid(x, z, f) +
    th * (1.1 - 0.6 * f * f) +
    0.03 * R * (1 - f) +
    (0.012 + 0.008 * R) * clump(x, z) * (1 - 0.5 * f * f);
  const shade = o.shade || (() => 1);
  const margin = (a) =>
    0.7 +
    0.3 * sstep(-0.4, 0.1, noise(Math.cos(a) * 5 * Math.max(0.6, R) + ph, Math.sin(a) * 5 * Math.max(0.6, R), 6.5));
  const band = clamp(0.025 + R * 0.02, 0.03, 0.06);
  const e = clamp(Math.max(dist * 0.007, P * 1.1), 0.045, 0.14);
  const na = clamp(Math.round((TAU * R) / e / 4) * 4, 40, 128),
    nt = clamp(Math.round(R / (e * 1.5)), 5, 14),
    nu = dist < 16 ? 6 : 4;
  const core = new Float32Array(na);
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU;
    core[i] = Math.max(rAt(a) * 0.6, rAt(a) - band);
  }
  const foot = o.foot,
    deep = o.deep;
  const underAt = (w, x, z) =>
    mid(x, z, 1 - w) - th * (0.5 + 1.0 * sstep(0, 0.5, w)) - 0.015 * sstep(0, 0.4, w) - deep * Math.pow(w, 2.3);
  const aoT = o.aoTop ?? 0.7,
    aoU = o.aoUnder ?? 0.6;
  g.skin(SKIN.lattice, o.texK || 1.2, 1, 1);
  const nrib = Math.min(Math.round(10 + R * 6), na >> 3);
  g.grid(
    na,
    nt + 1 + nu,
    (i, j) => {
      const a = (i / na) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        r1 = rAt(a),
        rc = core[i];
      if (j <= nt) {
        const f = j === nt ? 1 : (1 - Math.pow(1 - j / (nt - 1), 1.3)) * (1 - Math.min(0.3, 0.12 / rc)),
          r = rc * f,
          x = ca * r,
          z = sa * r,
          ff = r / r1,
          dm = r1 - r;
        const k = clump(x, z),
          d = deadAt(x, z),
          sh = shade(cx + x, cz + z);
        const brk = margin(a),
          edge = sstep(band + 0.12 + 0.07 * R, band + 0.02, dm) * brk;
        g.p(
          cx + x,
          cy + topAt(x, z, ff) - d * 0.01,
          cz + z,
          clamp(aoT + 0.12 * k + 0.16 * edge, 0.3, 1) * sh,
          0.85 * edge * (1 - d),
          d,
          sat(0.5 + 0.3 * k),
          sat(1 - (dm - band * 0.8) / 0.7) * mix(0.85, 1, brk) * (1 - d),
        );
      } else if (j === nt + 1) {
        const r = rc + 0.01,
          x = ca * r,
          z = sa * r,
          d = deadAt(x, z);
        const brk = margin(a);
        g.p(
          cx + x,
          cy + mid(x, z, r / r1),
          cz + z,
          0.92 * mix(1, shade(cx + x, cz + z), 0.6),
          0.85 * brk * (1 - d),
          d,
          0.6,
          mix(0.75, 1, brk) * (1 - d),
        );
      } else {
        const t = (j - nt - 1) / nu,
          w = Math.min(1, t / 0.68),
          v = sat((t - 0.68) / 0.32);
        const rib = Math.cos(a * nrib + 2.5 * noise(ca * 2 + ph, sa * 2, 1));
        const kink = 1 + 0.22 * noise(ca * 1.6 + ph, sa * 1.6, t * 3) + 0.06 * rib;
        const r = mix(rc, foot * kink * (1 + 0.4 * v * v), w);
        const x = ca * r + rx * (w * 0.6 + v * 0.4),
          z = sa * r + rz * (w * 0.6 + v * 0.4);
        const yu = underAt(w, x, z) - 0.015 * R * Math.max(0, rib) * Math.sin(Math.PI * w);
        const y = mix(yu, Math.min(ry, yu - 0.08), v);
        g.p(
          cx + x,
          cy + y,
          cz + z,
          clamp(mix(aoU + 0.06, aoU - 0.14, sstep(0, 0.7, t)) + 0.06 * rib * (1 - v), 0.2, 1),
          0,
          0.55 * sstep(0.55, 1, t),
          sat(0.5 + 0.2 * rib * (1 - v)),
          0.5 * (1 - sstep(0, 0.2, t)),
        );
      }
    },
    { closed: true, pole: true },
  );
  const PP = new Float32Array(3 * 16),
    RR = new Float32Array(16);
  if (dist < 22) {
    g.skin(SKIN.lattice, 1.2, 2, 0);
    const prim = net
      .filter((c) => c.gen <= 1 && c.load > 3)
      .sort((a, b) => b.load - a.load)
      .slice(0, Math.round(6 + R * 3));
    for (const c of prim) {
      const n = c.p.length / 2;
      if (n < 4) continue;
      const m = 5,
        rad = clamp(0.015 + 0.01 * c.load ** 0.3, 0.02, 0.05) * (0.6 + 0.4 * Math.min(1.5, R));
      for (let k = 0; k < m; k++) {
        const q = Math.min(n - 1, Math.round((k / (m - 1)) * (n - 1) * 0.8));
        let x = c.p[q * 2],
          z = c.p[q * 2 + 1];
        const r = Math.hypot(x, z),
          rc = rAt(Math.atan2(z, x)) - band;
        const w = sat((rc - r) / Math.max(0.05, rc - foot));
        x += rx * w * 0.6;
        z += rz * w * 0.6;
        PP[k * 3] = cx + x;
        PP[k * 3 + 1] = cy + underAt(w, x, z) + (k === m - 1 ? rad : -rad * 0.2);
        PP[k * 3 + 2] = cz + z;
        RR[k] = rad * (1.2 - 0.18 * k);
      }
      g.tube(
        PP,
        RR,
        m,
        4,
        (k, A) => {
          A[0] = aoU - 0.05 + 0.04 * k;
          A[1] = 0;
          A[2] = k < 1 ? 0.5 : 0.15;
          A[3] = 0.55;
          A[4] = 0;
        },
        { cap: 0, flat: 1.3, twist: 0.78 },
      );
    }
  }
  const M = g.M;
  g.limb(SKIN.scale, 0.8, 0.75, 0);
  const tipK = o.tipK ?? 1;
  let total = 0;
  for (const w of rows) total += w.p.length / 2;
  const keep = Math.min(1, (nShoot * 1.1) / Math.max(1, total));
  for (const w of rows) {
    const n = w.p.length / 2;
    if (n < 1) continue;
    for (let i = w.par ? 1 : 0; i < n; i++) {
      if (keep < 1 && rng.next() > keep) continue;
      const x = w.p[i * 2] + rng.sym(P * 0.25),
        z = w.p[i * 2 + 1] + rng.sym(P * 0.25),
        a = Math.atan2(z, x),
        r1 = rAt(a),
        r = Math.hypot(x, z),
        f = r / r1,
        dm = r1 - r;
      const sh = shade(cx + x, cz + z);
      if (sh < 0.75) continue;
      if (deadAt(x, z) > 0.4) continue;
      const k = clump(x, z);
      const edge = sstep(0.22, 0, dm);
      const len = hmax * w.h * rng.range(0.85, 1.15) * clamp(1 + 0.25 * k + 0.08 * w.grp, 0.8, 1.2) * (1 + 0.2 * edge);
      const ln = 0.15 + 1.2 * edge;
      const y = topAt(x, z, Math.min(1, f)) - 0.01;
      const ra = Math.atan2(z - oz, x - ox);
      g.shoot(
        cx + x,
        cy + y,
        cz + z,
        Math.cos(ra) * ln + rng.sym(0.25),
        1,
        Math.sin(ra) * ln + rng.sym(0.25),
        len,
        br * rng.range(0.85, 1.15),
        clamp(aoT - 0.1 + 0.1 * k, 0.3, 1) * sh,
        clamp(aoT + 0.18 + 0.1 * k, 0.4, 1) * sh,
        (0.05 + 0.8 * edge * margin(a)) * tipK,
        0.4,
        0.7 + 0.3 * edge,
        (0.64 + 0.06 * k) * sh,
        (0.81 + 0.05 * k) * sh,
        sat(0.5 + 0.3 * k),
        0,
        1,
        rng.range(0, 6),
      );
    }
    if (n >= 2 && rng.chance(0.6)) {
      const x = w.p[(n - 1) * 2],
        z = w.p[(n - 1) * 2 + 1],
        x0 = w.p[(n - 2) * 2],
        z0 = w.p[(n - 2) * 2 + 1];
      const sh = shade(cx + x, cz + z);
      if (sh < 0.72 || deadAt(x, z) > 0.4) continue;
      let dx = x - x0,
        dz = z - z0;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const tw = rng.sym(0.2),
        ex = dx - dz * tw,
        ez = dz + dx * tw;
      const grpL = 0.5 + 0.5 * furrow(x, z);
      const L = (band * 0.5 + P * 0.4) * (0.6 + 0.5 * rng.next() * (0.7 + 0.5 * grpL));
      const y = mid(x, z, 1) + th * 0.1;
      const bx = x - dx * P * 0.6,
        bz = z - dz * P * 0.6;
      g.shoot(
        cx + bx,
        cy + y,
        cz + bz,
        ex,
        rng.range(0.3, 0.6),
        ez,
        L + P * 0.6,
        br * rng.range(0.8, 1.1),
        aoT * sh,
        0.95 * sh,
        (0.3 + 0.5 * rng.next()) * tipK,
        0.6,
        0.85 + 0.15 * rng.next(),
        0.7 * sh,
        0.9 * sh,
        0.55,
        0,
        1,
        rng.range(0, 6),
      );
    }
  }
  M.canopy = 0;
  return { rAt };
}
