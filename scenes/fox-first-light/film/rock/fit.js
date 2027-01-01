import { rng, clamp, sstep, mix } from './util.js';

export const toWorld = (yaw, x, z) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [x * c + z * s, -x * s + z * c];
};
export const toLocal = (yaw, x, z) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [x * c - z * s, x * s + z * c];
};

export function sampleLocal(height, rock, o, yaw, R, n = 96, cz = 0) {
  const h = new Float32Array(n * n),
    m = rock ? new Float32Array(n * n) : null,
    x0 = -R,
    z0 = cz - R,
    st = (2 * R) / (n - 1);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [wx, wz] = toWorld(yaw, x0 + i * st, z0 + j * st);
      h[j * n + i] = height(o[0] + wx, o[2] + wz) - o[1];
      if (m) m[j * n + i] = rock(o[0] + wx, o[2] + wz);
    }
  return { h, m, n, x0, z0, st };
}
export function patchFn(P, A = P.h) {
  const { n, x0, z0, st } = P;
  return (x, z) => {
    const fx = clamp((x - x0) / st, 0, n - 1.001),
      fz = clamp((z - z0) / st, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      q = j * n + i;
    return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + n] * (1 - u) + A[q + n + 1] * u) * v;
  };
}

export function locateMass(height, rock, x, z, size, view) {
  let fx = view[0] - x,
    fz = view[1] - z;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl;
  fz /= fl;
  const R = size * 1.3,
    st = size / 12;
  let lo = 1e9,
    hi = -1e9,
    anyRock = 0;
  const S = [];
  for (let a = -R; a <= R; a += st)
    for (let b = -R; b <= R; b += st) {
      const px = x + a,
        pz = z + b,
        y = height(px, pz),
        k = rock(px, pz);
      S.push([px, y, pz, k]);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      anyRock = Math.max(anyRock, k);
    }
  if (hi - lo < size * 0.3) return null;
  let cx = 0,
    cz = 0,
    w = 0;
  const thr = lo + (hi - lo) * 0.45;
  for (const s of S)
    if (s[1] > thr && (anyRock < 0.3 || s[3] > 0.4)) {
      const q = s[1] - thr;
      cx += s[0] * q;
      cz += s[2] * q;
      w += q;
    }
  if (w <= 0) return null;
  cx /= w;
  cz /= w;
  const d = Math.hypot(cx - x, cz - z),
    lim = size * 0.5;
  if (d > lim) {
    cx = x + ((cx - x) / d) * lim;
    cz = z + ((cz - z) / d) * lim;
  }
  fx = view[0] - cx;
  fz = view[1] - cz;
  const l2 = Math.hypot(fx, fz) || 1;
  const yaw = Math.atan2(fx / l2, fz / l2);
  let base = 1e9;
  for (let t = 0.3; t <= 1.6; t += 0.1)
    for (const s of [-0.6, 0, 0.6]) {
      const [wx, wz] = toWorld(yaw, s * size, t * size);
      base = Math.min(base, height(cx + wx, cz + wz));
    }
  return { o: [cx, base, cz], yaw, R: size * 3.2 };
}

export function fitSpec(seed, H, geo, P, o = {}) {
  const r = rng(seed * 7717 + 3),
    T = patchFn(P),
    Mk = P.m ? patchFn(P, P.m) : () => 1;
  let anyRock = 0;
  if (P.m) for (const v of P.m) anyRock = Math.max(anyRock, v);
  const span = o.span || 2.5,
    NA = 96,
    Rmax = Math.min(-P.x0, P.z0 + (P.n - 1) * P.st) * 0.95,
    st = Math.max(P.st * 0.7, H / 60);
  const NL = 24;
  const crest = new Float32Array(NA + 1),
    foot = new Float32Array(NA + 1),
    rEnd = new Float32Array(NA + 1),
    rCrest = new Float32Array(NA + 1);
  const prof = [];
  for (let a = 0; a <= NA; a++) {
    const th = mix(-span, span, a / NA),
      dx = Math.sin(th),
      dz = Math.cos(th),
      L = [];
    let top = -1e9,
      end = Rmax,
      out = 0;
    for (let t = 0; t <= Rmax; t += st) {
      const y = T(dx * t, dz * t);
      L.push(y);
      if (t < H * 1.1) top = Math.max(top, y);
      const inMass = anyRock > 0.3 ? Mk(dx * t, dz * t) > 0.3 : y > H * 0.25;
      if (!inMass && t > H * 0.2) {
        out += st;
        if (out > H * 0.15) {
          end = t;
          break;
        }
      } else out = 0;
    }
    end = Math.min(end, H * (o.reach || 1.7));
    let low = 1e9;
    for (let t = end * 0.7; t <= Math.min(Rmax, end + H * 0.3); t += st) low = Math.min(low, T(dx * t, dz * t));
    crest[a] = top;
    foot[a] = low;
    rEnd[a] = end;
    prof.push(L);
  }
  const sm = (A, it, keepMax) => {
    for (let t = 0; t < it; t++) {
      const B = A.slice();
      for (let i = 1; i < NA; i++) {
        const v = (B[i - 1] + 2 * B[i] + B[i + 1]) / 4;
        A[i] = keepMax ? Math.max(v, B[i] * 0.5 + v * 0.5) : v;
      }
    }
    return A;
  };
  sm(crest, 6, true);
  sm(foot, 12);
  sm(rEnd, 8);
  const env = new Float32Array((NA + 1) * (NL + 1));
  for (let a = 0; a <= NA; a++) {
    const L = prof[a],
      n = Math.min(L.length - 1, Math.floor((rEnd[a] + H * 0.2) / st));
    for (let l = 0; l <= NL; l++) {
      const y = mix(foot[a], crest[a], l / NL);
      let rr = 0;
      for (let i = n; i >= 0; i--)
        if (L[i] >= y) {
          rr = i * st;
          break;
        }
      env[a * (NL + 1) + l] = rr;
    }
  }
  const env2 = env.slice();
  for (let a = 0; a <= NA; a++)
    for (let l = 0; l <= NL; l++) {
      let mx = 0;
      for (let d = -2; d <= 2; d++) {
        const b = clamp(a + d, 0, NA);
        mx = Math.max(mx, env[b * (NL + 1) + l]);
      }
      env2[a * (NL + 1) + l] = mx;
    }
  for (let it = 0; it < 3; it++) {
    const B = env2.slice();
    for (let a = 1; a < NA; a++)
      for (let l = 0; l <= NL; l++) {
        const q = a * (NL + 1) + l;
        env2[q] = (B[q - NL - 1] + 2 * B[q] + B[q + NL + 1]) / 4;
      }
  }
  const E = (u, f) => {
    const fa = clamp(u) * (NA - 0.001),
      fl = clamp(f) * (NL - 0.001),
      a = fa | 0,
      l = fl | 0,
      ta = fa - a,
      tl = fl - l,
      q = a * (NL + 1) + l;
    return mix(mix(env2[q], env2[q + 1], tl), mix(env2[q + NL + 1], env2[q + NL + 2], tl), ta);
  };
  const A1 = (A, u) => {
    const fa = clamp(u) * (NA - 0.001),
      a = fa | 0;
    return mix(A[a], A[a + 1], fa - a);
  };
  let rMean = 0,
    hMean = 0;
  for (let a = 0; a <= NA; a++) {
    rMean += env2[a * (NL + 1) + (NL >> 1)];
    hMean += crest[a] - foot[a];
  }
  rMean /= NA + 1;
  hMean /= NA + 1;
  rMean = Math.max(rMean, H * 0.2);
  const arc = 2 * span * rMean;
  const nb = o.n || clamp(Math.round(arc / (H * 0.26)), 4, 20);
  const edges = [0];
  {
    const w = Array.from({ length: nb }, () => r.range(0.55, 1.6)),
      tot = w.reduce((a, b) => a + b);
    let s = 0;
    for (const x of w) {
      s += x / tot;
      edges.push(s);
    }
    edges[nb] = 1;
  }
  const B = [];
  for (let i = 0; i < nb; i++) {
    const u0 = edges[i],
      u1 = edges[i + 1];
    const tiers = r.int(1, 3),
      cuts = [0];
    for (let t = 1; t < tiers; t++) cuts.push((t + r.range(-0.35, 0.35)) / tiers);
    cuts.push(1);
    const chord = [];
    for (let t = 0; t < tiers; t++) {
      const f0 = cuts[t],
        f1 = cuts[t + 1];
      let a0 = E(u0, f0),
        a1 = E(u1, f0),
        b0 = E(u0, f1 * 0.97),
        b1 = E(u1, f1 * 0.97);
      const steep = r.range(0.2, 0.5);
      b0 = mix(b0, a0, steep);
      b1 = mix(b1, a1, steep);
      let ex = 0;
      for (let k = 0; k <= 6; k++)
        for (let j = 0; j <= 4; j++) {
          const s = k / 6,
            f = j / 4;
          ex = Math.max(ex, E(mix(u0, u1, s), mix(f0, f1, f) * 0.97) - mix(mix(a0, a1, s), mix(b0, b1, s), f));
        }
      const push = ex * 0.8 + H * r.range(0.0, 0.04);
      chord.push({
        f0,
        f1,
        a0: a0 + push,
        a1: a1 + push,
        b0: b0 + push,
        b1: b1 + push,
        prow: H * r.range(0.04, 0.13),
        at: r.range(0.25, 0.75),
        skew: H * r.range(-0.08, 0.08),
        tilt: r.range(-0.12, 0.12),
      });
    }
    let top = -1e9;
    for (let k = 0; k <= 6; k++) top = Math.max(top, A1(crest, mix(u0, u1, k / 6)));
    B.push({
      u0,
      u1,
      chord,
      top: top + H * r.range(0.0, 0.12),
      tilt: H * (geo.dip > 0.8 ? r.range(0.0, 0.22) : r.range(-0.15, 0.15)),
      notch: r() < 0.6 ? r.range(0.3, 0.7) : -1,
    });
  }
  const G = [];
  for (let i = 1; i < nb; i++)
    G.push({
      u: edges[i],
      w: (H * r.range(0.04, 0.1)) / arc,
      k: r() < 0.75 ? H * r.range(0.06, 0.16) : 0,
      tw: (r.range(-0.5, 0.5) * H * 0.2) / arc,
    });
  const jag = Array.from({ length: 60 }, () => r.range(-1, 1));
  const jagAt = (u) => {
    const f = clamp(u) * 58.99,
      i = f | 0;
    return mix(jag[i], jag[i + 1], f - i);
  };
  const lean = ((geo.dip > 0.8 ? 0.25 : 0.06) * H) / arc;
  const find = (u) => {
    for (let i = 0; i < nb; i++) if (u <= B[i].u1) return B[i];
    return B[nb - 1];
  };
  const radOf = (b, u, f) => {
    const s = clamp((u - b.u0) / (b.u1 - b.u0));
    let c = b.chord[b.chord.length - 1];
    f = clamp(f + b.chord[0].tilt * (s - 0.5));
    for (const q of b.chord)
      if (f <= q.f1) {
        c = q;
        break;
      }
    const t = clamp((f - c.f0) / (c.f1 - c.f0)),
      pr = s < c.at ? s / c.at : (1 - s) / (1 - c.at);
    return mix(mix(c.a0, c.a1, s), mix(c.b0, c.b1, s), t) + c.prow * pr + c.skew * (s - 0.5);
  };
  const topOf = (b, u) => {
    const s = clamp((u - b.u0) / (b.u1 - b.u0));
    let y = b.top + b.tilt * (s - 0.5);
    if (b.notch > 0) y -= H * 0.06 * Math.max(0, 1 - Math.abs(s - b.notch) * 6);
    return y;
  };
  const S0 = (o.S0 || clamp(H * 0.05, 0.5, 4.5)) * Math.sqrt(geo.layerK);
  const wall = 0.7,
    margin = H * 0.03 + S0 * 0.5;
  return {
    kind: 'cliff',
    size: H,
    width: rMean * 2,
    depth: rMean * 2,
    wrap: true,
    G: geo.frame,
    S0,
    S1: S0 * 3.3,
    amp1: o.amp1 ?? 1.1,
    amp: o.amp ?? 1.1,
    seed: seed * 13 + 5,
    dmg: 0.5,
    dmgS: H * 0.35,
    grid: (e) => ({ nu: Math.ceil((arc * 1.1) / e), nv: Math.ceil((hMean + rMean * 0.8) / e), closed: false }),
    surf(u, v, Q) {
      const th = mix(-span, span, u),
        f = Math.min(v / wall, 1),
        dx = Math.sin(th),
        dz = Math.cos(th);
      const uw = clamp(u + lean * (f - 0.5));
      const b = find(uw),
        seam = (H * 0.025) / arc;
      let rad = radOf(b, uw, f),
        top = topOf(b, uw);
      const bi = B.indexOf(b);
      if (bi > 0 && uw - b.u0 < seam) {
        const c = B[bi - 1],
          w = 0.5 + (0.5 * (uw - b.u0)) / seam;
        rad = mix(radOf(c, uw, f), rad, w);
        top = mix(topOf(c, uw), top, w);
      } else if (bi < nb - 1 && b.u1 - uw < seam) {
        const c = B[bi + 1],
          w = 0.5 + (0.5 * (b.u1 - uw)) / seam;
        rad = mix(radOf(c, uw, f), rad, w);
        top = mix(topOf(c, uw), top, w);
      }
      let gul = 0;
      for (const g of G) {
        if (!g.k) continue;
        const q = Math.abs(u - g.u - g.tw * f) / (g.w * (0.7 + 0.8 * f));
        if (q < 1) {
          const c = 1 - q;
          rad -= g.k * c;
          top -= g.k * 0.6 * c;
          gul = Math.max(gul, c);
        }
      }
      top += jagAt(u) * H * 0.035;
      const base = A1(foot, u),
        end = sstep(0.86, 1, Math.abs(u * 2 - 1));
      const e0 = E(u, f);
      rad = Math.max(rad + margin, e0 + margin * 0.8);
      top = Math.max(top, A1(crest, u) + margin * 0.5);
      rad = mix(rad, e0 - H * 0.12, end);
      top = mix(top, A1(crest, u) - H * 0.1, end);
      let x, y, z, up;
      if (v <= wall) {
        x = dx * rad;
        z = dz * rad;
        y = mix(base - H * 0.12, top, f);
        up = mix(0.15, 0.3, sstep(0.85, 1, f));
      } else {
        const q = (v - wall) / (1 - wall),
          rr = rad * (1 - q * 0.97);
        x = dx * rr;
        z = dz * rr;
        const ty = T(x, z);
        const plat = mix(top, Math.max(ty + margin, top - H * 0.15), sstep(0, 0.5, q));
        y = Math.max(plat, ty + margin * (1 - end));
        y = mix(y, ty - H * 0.04, Math.max(end, sstep(0.75, 1, q)));
        up = mix(0.3, 1, sstep(0, 0.2, q));
      }
      const ex = dx * (1 - up * 0.85),
        ez = dz * (1 - up * 0.85),
        l = Math.hypot(ex, up, ez);
      Q[0] = x;
      Q[1] = y;
      Q[2] = z;
      Q[3] = ex / l;
      Q[4] = up / l;
      Q[5] = ez / l;
      Q[6] = (1 - end * 0.8) * (v > wall ? 1 - 0.6 * sstep(0.5, 1, (v - wall) / (1 - wall)) : 1);
      Q[7] = gul * 0.5;
    },
  };
}
