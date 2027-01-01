import * as C from '../../sprays/top-core.js';
const { sub, madd, dot, cross, norm, clamp, mix, ss, dist, noise, noise3, TAU, anyPerp } = C;

const TILE = [0.6, 0.4, 0.64, 0.3, 1.2];

export function even(pts, step, max = 160) {
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i], pts[i - 1]));
  const L = S[S.length - 1],
    n = clamp(Math.round(L / step), 3, max),
    o = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < pts.length - 2 && S[j + 1] < s) j++;
    const u = clamp((s - S[j]) / (S[j + 1] - S[j] || 1));
    o.push(C.mix3(pts[j], pts[j + 1], u));
  }
  return o;
}

export function soften(pts, it = 3, k = 0.5) {
  let P = pts;
  for (let q = 0; q < it; q++)
    P = P.map((p, i) => (i === 0 || i === P.length - 1 ? p : C.mix3(p, C.mix3(P[i - 1], P[i + 1], 0.5), k)));
  return P;
}

export function carry(pts, ref) {
  const n = pts.length - 1,
    F = [];
  let A = ref || null,
    acc = 0;
  for (let i = 0; i <= n; i++) {
    let D = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    if (!isFinite(D[0]) || C.len(D) < 0.5) D = i ? F[i - 1].D : [0, 1, 0];
    let a = A ? madd(A, D, -dot(A, D)) : anyPerp(D);
    if (C.len(a) < 1e-4) a = anyPerp(D);
    A = norm(a);
    if (i) acc += dist(pts[i], pts[i - 1]);
    F.push({ p: pts[i], D, A, B: cross(D, A), s: acc, t: i / n });
  }
  return F;
}
export const angleOf = (f, d) => Math.atan2(dot(d, f.B), dot(d, f.A));
const wrapA = (a) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};

export function sculpt(T, path, rf, sp, o = {}) {
  if (!path || path.length < 2) return null;
  const m = T.bark,
    r = T.rng,
    R0 = rf(0),
    Rm = Math.max(R0, rf(0.3));
  const step = o.step || clamp(Rm * 1.6, 0.08, 0.2),
    pts = even(path, step, o.max || 110),
    n = pts.length - 1;
  const seg = o.seg || clamp(Math.round((Rm * TAU) / 0.04), 6, 40);
  const F = carry(pts, o.ref),
    L = F[n].s || 1;
  const style = o.style ?? sp.style ?? 4,
    col = o.col || sp.bark,
    ph = r() * 50,
    rnd = r();
  const gnarl = o.gnarl ?? 1,
    flute = (o.flute ?? 0.12) * gnarl,
    nf = o.nf || clamp(Math.round(3 + Rm * 14), 3, 8),
    twist = o.twist ?? (r() - 0.5) * 0.8;
  const wr = (o.wrinkle ?? (style === 4 ? 1 : 0.3)) * gnarl;
  const fl = Array.from({ length: nf }, (_, i) => ({
    a: ((i + (r() - 0.5) * 0.6) / nf) * TAU,
    w: ((0.55 + 0.5 * r()) * Math.PI) / nf,
    k: 0.5 + r(),
    f: 0.5 + r(),
    p: r() * 9,
  }));
  const burls = (o.burls || []).slice();
  const nb = o.knots ?? Math.round(L * (Rm > 0.06 ? 0.7 : 0.2) * gnarl);
  for (let i = 0; i < nb; i++) {
    const s = L * (0.1 + 0.75 * r()),
      R = rf(s / L);
    burls.push({ s, a: r() * TAU, r: R * (0.45 + 0.5 * r()), h: 0.1 + 0.22 * r(), eye: r() < 0.5 });
  }
  const ridges = o.ridges || [],
    swell = o.swell || [];
  const fine = seg >= 16,
    mid = seg >= 10;
  const st = seg + 1,
    Q = new Float32Array((n + 1) * st),
    H = new Float32Array((n + 1) * st),
    E = new Float32Array((n + 1) * st);
  const b0 = m.n,
    i0 = m.ni;
  const ca = new Float32Array(st),
    sa = new Float32Array(st);
  for (let k = 0; k <= seg; k++) {
    const a = ((k % seg) / seg) * TAU;
    ca[k] = Math.cos(a);
    sa[k] = Math.sin(a);
  }
  const flat = o.flat ?? 0;
  for (let i = 0; i <= n; i++) {
    const f = F[i],
      s = f.s,
      t = f.t;
    let R = rf(t);
    if (o.collar) R *= 1 + o.collar * Math.exp(-s / (Rm * 1.6));
    for (const [ss0, k] of swell) {
      const d = (s - ss0) / (Rm * 1.8);
      R *= 1 + k * Math.exp(-d * d);
    }
    const lump =
      1 + gnarl * 0.16 * (noise(s * 1.3 + ph, 3.3, 21) - 0.5) + gnarl * 0.07 * (noise(s * 4 + ph, 7.1, 22) - 0.5);
    R *= lump;
    const fade = o.fadeEnd ? 1 - 0.7 * ss(0.6, 1, t) : 1;
    const act = burls.filter((b) => Math.abs(b.s - s) < b.r * 2.2);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU;
      let h = 0,
        eye = 0;
      for (const q of fl) {
        const c = q.a + twist * s + 0.35 * Math.sin(s * q.f * 1.4 + q.p),
          d = wrapA(a - c) / q.w;
        if (d > -2.5 && d < 2.5) h += q.k * (0.6 + 0.4 * Math.sin(s * q.f + q.p)) * Math.exp(-d * d * 2.0);
      }
      h = (Math.min(h, 1.4) - 0.45) * flute * fade;
      let fin = 0;
      for (const q of ridges) {
        const along = (s - q.s) * (q.dir ?? -1);
        if (q.fin) {
          const u = Math.max(0, along) / q.len;
          if (u > 1) continue;
          const env = (1 - u) ** 2.2,
            d = wrapA(a - q.a - (q.tw || 0) * along) / (q.w * (0.55 + 0.45 * env));
          if (d > -3 && d < 3) fin = Math.max(fin, q.h * env * Math.exp(-d * d * 1.8));
          continue;
        }
        if (along < -R * 3.5) continue;
        const env = along < 0 ? Math.exp(-(along * along) / (R * R * 1.5)) : Math.exp(-along / q.len);
        const d = wrapA(a - q.a - (q.tw || 0) * along) / q.w;
        if (d > -3 && d < 3) h += q.h * env * Math.exp(-d * d * 1.5);
      }
      h += fin;
      for (const b of act) {
        const dx = wrapA(a - b.a) * R,
          dy = (s - b.s) * 0.8,
          d2 = (dx * dx + dy * dy) / (b.r * b.r);
        if (d2 < 5) {
          h += b.h * Math.exp(-d2 * 1.3);
          if (b.eye) {
            const e = Math.exp(-d2 * 7);
            h -= b.h * 0.9 * e;
            eye = Math.max(eye, e);
          }
        }
      }
      if (mid) {
        const u = ca[k] * R,
          v = sa[k] * R;
        h += gnarl * 0.2 * (noise3(u * 3 + ph, v * 3, s * 1.6, 31) - 0.5);
        if (fine) {
          const cr = 1 - Math.abs(noise3(u * 7 + ph, v * 7, s * 1.8, 32) * 2 - 1);
          h += gnarl * (0.1 * (noise3(u * 11 + ph, v * 11, s * 6, 36) - 0.5) - 0.06 * cr * cr * cr);
          eye = Math.max(eye, 0.5 * cr ** 6);
          const patch = ss(0.55, 0.75, noise3(u * 2.5 + ph, v * 2.5, s * 2, 33));
          if (patch > 0 && wr > 0 && step < 0.06) {
            const w = Math.sin(s * 30 + 5 * noise(u * 4 + ph, v * 4, 34) + 2 * noise(s * 3, u * 2, 35));
            h += wr * patch * 0.02 * w * clamp(0.25 / R, 0.5, 1.5);
            eye = Math.max(eye, wr * patch * Math.max(0, -w) * 0.2);
          }
        }
      }
      const j = i * st + k;
      Q[j] = R * Math.max(0.45, 1 + h);
      H[j] = h;
      E[j] = eye;
    }
    Q[i * st + seg] = Q[i * st];
    H[i * st + seg] = H[i * st];
    E[i * st + seg] = E[i * st];
  }
  const tile = (TILE[style] || 0.6) * (o.uvk ?? sp.uvk ?? 1),
    acc = new Float32Array(st);
  let cnt = 0;
  const girth = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let g = 0;
    const row = new Float32Array(st);
    for (let k = 1; k <= seg; k++) {
      const a = Q[i * st + k - 1],
        b = Q[i * st + k];
      g += Math.hypot(ca[k] * b - ca[k - 1] * a, sa[k] * b - sa[k - 1] * a);
      row[k] = g;
    }
    girth[i] = g;
    if (i <= n * 0.6 || !cnt) {
      for (let k = 0; k <= seg; k++) acc[k] += row[k] / (g || 1);
      cnt++;
    }
  }
  for (let k = 0; k <= seg; k++) acc[k] /= cnt;
  const med = Array.from(girth.subarray(0, Math.max(1, (n * 0.6) | 0))).sort((a, b) => a - b)[(n * 0.3) | 0] || 0.1;
  const reps = Math.max(1, Math.round(med / tile)),
    G0 = med > tile * 0.6 ? reps * tile : med,
    uk = o.uvk ?? sp.uvk ?? 1,
    hold = o.holdUV ? 0 : 1;
  const mossK = o.moss ?? sp.moss ?? 0.2,
    aoK = o.ao ?? 0.95,
    wet = o.wet ?? 0.12,
    gy = o.ground;
  const ex = [style, 0, wet, rnd],
    cc = [0, 0, 0];
  m.ex = ex;
  m.col = cc;
  for (let i = 0; i <= n; i++) {
    const f = F[i],
      s = f.s,
      t = f.t,
      p = f.p,
      A = f.A,
      B = f.B;
    let g = 0,
      c = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) {
      g += girth[j];
      c++;
    }
    const G = (G0 * mix(1, clamp(g / c / med, 0.3, 2.5), hold)) / uk;
    const end = o.cap !== false && i === n ? 0.15 : 1;
    for (let k = 0; k <= seg; k++) {
      const j = i * st + k,
        q = Q[j] * end;
      const dx = A[0] * ca[k] + B[0] * sa[k],
        dy = A[1] * ca[k] + B[1] * sa[k],
        dz = A[2] * ca[k] + B[2] * sa[k];
      let ox = dx * q,
        oy = dy * q,
        oz = dz * q;
      if (flat) {
        oy *= 1 + flat;
        const w = 1 - flat * 0.35 * (1 - Math.abs(f.D[1]));
        ox *= w;
        oz *= w;
      }
      const x = p[0] + ox,
        y = p[1] + oy,
        z = p[2] + oz;
      const kk = k % seg,
        l1 = i * st + ((kk + seg - 2) % seg),
        r1 = i * st + ((kk + 2) % seg),
        u1 = Math.max(0, i - 2) * st + kk,
        d1 = Math.min(n, i + 2) * st + kk;
      const cav = clamp((H[l1] + H[r1] + H[u1] + H[d1]) * 0.25 - H[j], -0.2, 0.3) * 5 + clamp(-H[j] * 3, -0.3, 0.8);
      const mot = noise3(x * 2.2 + ph, y * 1.7, z * 2.2, 41),
        mot2 = fine ? noise3(x * 8 + ph, y * 6, z * 8, 42) : 0.5;
      const streak = mid ? noise3(ca[k] * 3 + ph, sa[k] * 3, s * 0.7, 43) : 0.5;
      let tone = 0.72 + 0.5 * mot + 0.3 * (mot2 - 0.5) + 0.3 * (streak - 0.5);
      tone *= 1 - 0.38 * clamp(cav, -0.4, 1.2) - 0.35 * E[j];
      const pale = fine ? ss(0.62, 0.75, noise3(x * 4 + 9, y * 4, z * 4 + ph, 44)) * clamp(0.6 - cav) : 0;
      tone *= 1 + 0.35 * pale;
      let warm = (mot - 0.5) * 0.25 + 0.1 * clamp(cav);
      let ao = aoK * clamp(1 - 0.4 * cav, 0.45, 1.05) * (1 - 0.3 * E[j]) * mix(0.82, 1, ss(-0.8, 0.4, dy));
      let moss =
        mossK * (0.3 + 1.2 * ss(0.1, 0.8, dy)) * (0.4 + 1.2 * noise3(x * 1.3, y * 1.3 + ph, z * 1.3, 45)) +
        mossK * 0.5 * clamp(cav);
      let w = wet;
      if (gy != null) {
        const hgt = y - gy,
          lo = 1 - ss(0, 1.3, hgt + (mot - 0.5) * 0.8);
        moss = Math.max(moss, lo * (0.25 + 0.6 * mot2 + 0.4 * clamp(cav)) * (o.foot ?? 1));
        tone *= mix(1, 0.72, lo);
        ao *= mix(1, 0.75, lo);
        w += 0.25 * lo;
      }
      if (o.shade) ao *= o.shade(t);
      cc[0] = col[0] * tone * (1 + warm);
      cc[1] = col[1] * tone * (1 + pale * 0.03);
      cc[2] = col[2] * tone * (1 - warm * 1.2 + pale * 0.08);
      m.ao = clamp(ao, 0.3, 1);
      ex[1] = clamp(moss);
      ex[2] = clamp(w);
      m.v(x, y, z, dx, dy, dz, acc[k] * G, s / uk);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = b0 + i * st + k;
      m.quad(a, a + 1, a + st + 1, a + st);
    }
  m.smooth(b0, i0);
  for (let i = 0; i <= n; i++) {
    const a = (b0 + i * st) * 20 + 3,
      b = a + seg * 20;
    for (let j = 0; j < 3; j++) m.d[a + j] = m.d[b + j] = (m.d[a + j] + m.d[b + j]) / 2;
  }
  m.col = col.slice();
  m.ex = ex.slice();
  return {
    F,
    L,
    seg,
    pts,
    surf(t, a, off = 0) {
      const fi = clamp(t) * n,
        i = Math.min(n - 1, fi | 0),
        u = fi - i,
        fk = ((((a / TAU) % 1) + 1) % 1) * seg,
        k = Math.min(seg - 1, fk | 0),
        v = fk - k;
      const q =
          mix(mix(Q[i * st + k], Q[i * st + k + 1], v), mix(Q[(i + 1) * st + k], Q[(i + 1) * st + k + 1], v), u) + off,
        f = F[i],
        c = Math.cos(a),
        sn = Math.sin(a);
      const p = C.mix3(f.p, F[i + 1].p, u);
      return [
        p[0] + (f.A[0] * c + f.B[0] * sn) * q,
        p[1] + (f.A[1] * c + f.B[1] * sn) * q,
        p[2] + (f.A[2] * c + f.B[2] * sn) * q,
      ];
    },
    frame: (t) => F[Math.round(clamp(t) * n)],
  };
}
