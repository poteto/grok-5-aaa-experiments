import { WAKE, STEM, FINE, CLASS } from './config.js';

export function makeWake(F, gain = 1) {
  const T = F.duration,
    open = F.open === true,
    nb = F.bodyCount();
  const n = Math.max(16, Math.round(T * 8)),
    dt = T / n;
  const rel = (a) => (open ? a : a - Math.round(a / T) * T);
  const idx = (j) => (open ? (j < 0 || j >= n ? -1 : j) : ((j % n) + n) % n);
  const tracks = Array.from({ length: nb }, (_, b) =>
    Array.from({ length: n }, (_, j) => {
      const B = F.bodyFrame(b, j * dt),
        sp = Math.hypot(B.v[0], B.v[2]),
        span = B.span || 3.6;
      return {
        p: B.p,
        f: B.f,
        r: B.r,
        R: span * 0.47,
        C: span * 0.2,
        sp: sp > 4 ? 0 : sp,
        vx: B.v[0] / (sp || 1),
        vz: B.v[2] / (sp || 1),
      };
    }),
  );
  const G = new Float32Array(n),
    AX = new Float32Array(n),
    AZ = new Float32Array(n),
    w = Math.max(1, Math.round(WAKE.apart / dt));
  function passes(pts) {
    const out = [];
    if (!(gain > 0) || !pts.length) return out;
    const q0 = pts[0];
    for (const tr of tracks) {
      let any = false;
      G.fill(99);
      for (let j = 0; j < n; j++) {
        const B = tr[j];
        if (!B.sp || Math.abs(B.p[0] - q0[0]) > 12 || Math.abs(B.p[2] - q0[2]) > 12 || Math.abs(B.p[1] - q0[1]) > 10)
          continue;
        for (const p of pts) {
          const x = p[0] - B.p[0],
            y = p[1] - B.p[1],
            z = p[2] - B.p[2];
          const s = Math.max(-B.R, Math.min(B.R, x * B.r[0] + y * B.r[1] + z * B.r[2])),
            c = Math.max(-B.C, Math.min(B.C, x * B.f[0] + y * B.f[1] + z * B.f[2]));
          const d = Math.hypot(x - B.r[0] * s - B.f[0] * c, y - B.r[1] * s - B.f[1] * c, z - B.r[2] * s - B.f[2] * c);
          if (d < G[j]) {
            G[j] = d;
            AX[j] = x;
            AZ[j] = z;
          }
        }
        if (G[j] < WAKE.far) any = true;
      }
      if (!any) continue;
      for (let j = 0; j < n; j++) {
        const g = G[j];
        if (g >= WAKE.far) continue;
        let low = true;
        for (let k = 1; k <= w && low; k++) {
          const a = idx(j - k),
            b = idx(j + k);
          if ((a >= 0 && G[a] <= g) || (b >= 0 && G[b] < g)) low = false;
        }
        if (!low) continue;
        if (open && (j === n - 1 || j === 0)) continue;
        const B = tr[j],
          u = Math.min(1, Math.max(0, (WAKE.far - g) / (WAKE.far - WAKE.near))),
          m = u * u * (3 - 2 * u) * Math.min(1, 0.4 + B.sp);
        if (m < WAKE.floor) continue;
        const al = AX[j] * B.vx + AZ[j] * B.vz,
          ox = AX[j] - al * B.vx,
          oz = AZ[j] - al * B.vz,
          ol = Math.max(1, Math.hypot(ox, oz));
        const dx = WAKE.along * B.vx + (WAKE.outward * ox) / ol,
          dz = WAKE.along * B.vz + (WAKE.outward * oz) / ol,
          dl = Math.hypot(dx, dz) || 1;
        out.push({ at: j * dt, t: j * dt + 0.35 + g / 5, m, dx: dx / dl, dz: dz / dl });
      }
    }
    return out;
  }
  const pulse = (a, rise, back) => {
    if (a <= -rise || a > back * 3.5) return 0;
    if (a < 0) {
      const u = 1 + a / rise;
      return Math.sin(u * 1.5708) * (0.6 + 0.4 * u) * Math.min(1, u * 4);
    }
    const x = a / back;
    return Math.exp(-1.9 * x) * (Math.cos(1.9 * x) + 0.75 * Math.sin(1.9 * x)) * (x > 2.5 ? 3.5 - x : 1);
  };
  const at = (P, [kr, kb, most], t, o) => {
    let x = 0,
      z = 0;
    for (const p of P) {
      const e = pulse(rel(t - p.t), WAKE.rise * kr, WAKE.back * kb) * most * gain * Math.min(1, p.m * 1.15);
      x += p.dx * e;
      z += p.dz * e;
    }
    const m = Math.hypot(x, z),
      lim = most * gain;
    if (m > lim) {
      x *= lim / m;
      z *= lim / m;
    }
    o[0] = x;
    o[1] = z;
    return o;
  };
  const few = (pts) => pts.filter((_, i) => i % Math.ceil(pts.length / 6) === 0);
  const top = (P) => P.reduce((a, b) => (b.m > a.m ? b : a));
  const events = [];
  function bake(kit, { table, slot, nC }, nT, SEG, names) {
    const N = kit.skel.nodes,
      size = nT * SEG * 4,
      extra = [],
      slots = Array.from(slot),
      o = [0, 0];
    let rows = slot.length / nC;
    for (const org of kit.orgs) {
      const a = org.nodeStart,
        b = a + org.nodeCount;
      if (org.disabled || !(b > a) || org.kind === 'anemone') continue;
      let hi = -1e9,
        delay = null;
      const used = new Map();
      for (let i = a; i < b; i++) {
        const e = N[i];
        if (e.p[1] > hi) hi = e.p[1];
        if (e.parent >= 0 && e.gain) {
          const k = CLASS[names[e.cls]];
          if (!STEM[k]) continue;
          const s = slot[e.probe * nC + e.cls],
            u = used.get(s) || used.set(s, { k, g: 0, c: 0 }).get(s);
          u.g += e.gain;
          u.c++;
          delay ??= e.delay || 0;
        }
      }
      if (!used.size) continue;
      const step = Math.max(1, Math.floor((b - a) / 200)),
        pts = [];
      for (let i = a; i < b; i += step) if (N[i].p[1] > (hi + org.pos[1]) / 2) pts.push(N[i].p);
      const P = passes(few(pts));
      if (!P.length) continue;
      const best = top(P);
      events.push({ kind: 'wake', of: org.kind, t: best.at, pos: Array.from(org.pos), strength: best.m });
      const row = Array.from(
          slot.slice(
            org.probe !== undefined ? N[a].probe * nC : 0,
            (org.probe !== undefined ? N[a].probe + 1 : 1) * nC,
          ),
        ),
        mine = new Map();
      for (const [s, u] of used) {
        const inv = 1 / Math.max(0.3, u.g / u.c),
          R = table.slice(s * size, (s + 1) * size);
        for (let k = 0; k < SEG; k++) {
          const q = k / (SEG - 1),
            f = q ** 0.9 * inv;
          for (let j = 0; j < nT; j++) {
            at(P, STEM[u.k], (j / nT) * T + delay - q * 0.2, o);
            const i = (j * SEG + k) * 4;
            R[i] += o[0] * f;
            R[i + 2] += o[1] * f;
            R[i + 3] = Math.hypot(R[i], R[i + 2]);
          }
        }
        mine.set(s, table.length / size + extra.length);
        extra.push(R);
      }
      for (let c = 0; c < nC; c++) row[c] = mine.get(row[c]) ?? row[c];
      slots.push(...row);
      for (let i = a; i < b; i++) N[i].probe = rows;
      rows++;
    }
    if (!extra.length) return { table, slot, nC };
    const all = new Float32Array(table.length + extra.length * size);
    all.set(table);
    extra.forEach((R, i) => all.set(R, table.length + i * size));
    return { table: all, slot: Int32Array.from(slots), nC };
  }
  function wrap(kind, rig, inner) {
    const spec = FINE[kind];
    if (!spec || !rig?.rest) return inner;
    const R = rig.rest,
      O = rig.origin,
      N = R.length / 3;
    let H = 0,
      tip = null;
    for (let i = 0; i < N; i++) {
      const r = Math.hypot(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]);
      if (r > H) {
        H = r;
        tip = [R[i * 3], R[i * 3 + 1], R[i * 3 + 2]];
      }
    }
    if (!(H > 0.05)) return inner;
    const step = Math.max(1, Math.floor(N / 60)),
      pts = [];
    for (let i = 0; i < N; i += step)
      if (Math.hypot(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]) > 0.6 * H)
        pts.push([O[0] + R[i * 3], O[1] + R[i * 3 + 1], O[2] + R[i * 3 + 2]]);
    const P = passes(few(pts));
    if (!P.length) return inner;
    const best = top(P);
    events.push({ kind: 'wake', of: kind, t: best.at, pos: Array.from(O).slice(0, 3), strength: best.m });
    const nz = rig.strands?.find?.((s) => s.normal)?.normal;
    if (nz) {
      const h = Math.hypot(nz[0], nz[2]) || 1,
        fx = nz[0] / h,
        fz = nz[2] / h;
      for (const p of P) {
        const d = p.dx * fx + p.dz * fz,
          k = (d < 0 ? -1 : 1) * Math.max(0.65, Math.abs(d));
        p.dx = fx * k;
        p.dz = fz * k;
      }
    }
    const ax = tip.map((v) => v / H),
      out = new Float32Array(N * 4),
      b = [0, 0];
    return {
      ...inner,
      sample(t) {
        const S = inner.sample(t),
          [bx, bz] = at(P, spec, t, b),
          an = Math.hypot(bx, bz);
        if (an < 1e-3) return S;
        let kx = ax[1] * bz,
          ky = ax[2] * bx - ax[0] * bz,
          kz = -ax[1] * bx;
        const kl = Math.hypot(kx, ky, kz) || 1;
        kx /= kl;
        ky /= kl;
        kz /= kl;
        const Q = S.strands;
        for (let q = 0; q < N; q++) {
          const x = Q[q * 4] - O[0],
            y = Q[q * 4 + 1] - O[1],
            z = Q[q * 4 + 2] - O[2],
            s = Math.max(0, (x * ax[0] + y * ax[1] + z * ax[2]) / H);
          const a = an * 0.8 * Math.min(1.2, s) ** 1.1,
            c = Math.cos(a),
            sn = Math.sin(a),
            dd = (kx * x + ky * y + kz * z) * (1 - c);
          out[q * 4] = O[0] + x * c + (ky * z - kz * y) * sn + kx * dd;
          out[q * 4 + 1] = O[1] + y * c + (kz * x - kx * z) * sn + ky * dd;
          out[q * 4 + 2] = O[2] + z * c + (kx * y - ky * x) * sn + kz * dd;
        }
        return { strands: out, mesh: S.mesh };
      },
    };
  }
  return { passes, at, bake, wrap, events };
}
