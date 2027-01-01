import { rng, clamp, sstep, mix } from './util.js';
import { patchFn } from './fit.js';

export function measureMass(P, H) {
  const T = patchFn(P),
    Mk = P.m ? patchFn(P, P.m) : null,
    n = P.n;
  let any = 0;
  if (P.m) for (const v of P.m) any = Math.max(any, v);
  let hi = -1e9;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = P.x0 + i * P.st,
        z = P.z0 + j * P.st;
      if (Math.hypot(x, z) < H) hi = Math.max(hi, P.h[j * n + i]);
    }
  const inside = (x, z) => (any > 0.3 ? Mk(x, z) > 0.35 : T(x, z) > hi - H * 0.6);
  const seen = new Uint8Array(n * n),
    S = [];
  let s0 = -1,
    bd = 1e9;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = P.x0 + i * P.st,
        z = P.z0 + j * P.st,
        d = Math.hypot(x, z);
      if (d < bd && inside(x, z)) {
        bd = d;
        s0 = j * n + i;
      }
    }
  if (s0 < 0) return null;
  const st = [s0];
  seen[s0] = 1;
  while (st.length) {
    const q = st.pop(),
      i = q % n,
      j = (q / n) | 0,
      x = P.x0 + i * P.st,
      z = P.z0 + j * P.st;
    S.push([x, P.h[q], z]);
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const ii = i + a,
        jj = j + b;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const w = jj * n + ii;
      if (seen[w]) continue;
      const X = P.x0 + ii * P.st,
        Z = P.z0 + jj * P.st;
      if (Math.hypot(X, Z) < H * 2.6 && inside(X, Z)) {
        seen[w] = 1;
        st.push(w);
      }
    }
  }
  let cx = 0,
    cz = 0,
    top = -1e9;
  for (const s of S) {
    cx += s[0];
    cz += s[2];
    top = Math.max(top, s[1]);
  }
  cx /= S.length;
  cz /= S.length;
  let xx = 0,
    xz = 0,
    zz = 0;
  for (const s of S) {
    const a = s[0] - cx,
      b = s[2] - cz;
    xx += a * a;
    xz += a * b;
    zz += b * b;
  }
  const ang = 0.5 * Math.atan2(2 * xz, xx - zz);
  return { S, cx, cz, top, ax: Math.cos(ang), az: Math.sin(ang), T, area: S.length * P.st * P.st };
}

export function prowSpec(seed, H, geo, P, o = {}) {
  const r = rng(seed * 4421 + 9),
    M = measureMass(P, H),
    T = patchFn(P);
  const sun = o.sun || [1, 0.15, 0];
  let { S, cx, cz, top, ax, az } = M;
  let endOn = false;
  {
    let zmax = -1e9;
    for (const s of S) zmax = Math.max(zmax, s[2]);
    const wid = (z) => {
      let a = 1e9,
        b = -1e9;
      for (const s of S)
        if (Math.abs(s[2] - z) < P.st * 1.5) {
          a = Math.min(a, s[0]);
          b = Math.max(b, s[0]);
        }
      return [a, b];
    };
    const w1 = wid(zmax - H * 0.4),
      w2 = wid(zmax - H * 1.6);
    endOn = o.endOn ?? (Math.abs(az) > 0.8 || (w2[1] - w2[0] > 1.5 * (w1[1] - w1[0]) && zmax - cz > H));
    if (endOn) {
      let tx = 0,
        n = 0;
      for (const s of S)
        if (s[2] > zmax - H * 0.3) {
          tx += s[0];
          n++;
        }
      tx /= n;
      const mid = (w2[0] + w2[1]) / 2;
      let dx = tx - mid,
        dz = H * 1.4;
      const l = Math.hypot(dx, dz);
      dx /= l;
      dz /= l;
      const depth = H * 1.1;
      cx = tx - dx * depth;
      cz = zmax - dz * depth;
      var eF = [dx, dz],
        eW = Math.max(H * 0.6, (w2[1] - w2[0]) / 2);
    }
  }
  if (ax * sun[0] + az * sun[2] < 0) {
    ax = -ax;
    az = -az;
  }
  let fx = -az,
    fz = ax;
  if (fz < 0) {
    fx = -fx;
    fz = -fz;
  }
  if (endOn) {
    [fx, fz] = eF;
    ax = fz;
    az = -fx;
    if (ax * sun[0] + az * sun[2] < 0) {
      ax = -ax;
      az = -az;
    }
  }
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const s of S) {
    const u = (s[0] - cx) * ax + (s[2] - cz) * az,
      v = (s[0] - cx) * fx + (s[2] - cz) * fz;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  let halfW = (v1 - v0) / 2;
  const um = (u0 + u1) / 2,
    vm = (v0 + v1) / 2;
  let spine = Math.max(0, (u1 - u0) / 2 - halfW * 0.9);
  if (endOn) {
    halfW = Math.min(eW, H * 1.4);
    spine = 0;
    u0 = -halfW;
    u1 = halfW;
    v0 = -H;
    v1 = H;
  } else {
    cx += ax * um + fx * vm;
    cz += az * um + fz * vm;
  }
  const back = o.back ?? (endOn ? 0.5 : 0.9);
  const per = 2 * spine + (Math.PI + 2 * back) * halfW;
  const station = (s) => {
    const d = s * per,
      arcL = (Math.PI / 2 + back) * halfW;
    let su, th;
    if (d < arcL) {
      su = -spine;
      th = -(Math.PI / 2 + back) + d / halfW;
    } else if (d < arcL + 2 * spine) {
      su = -spine + (d - arcL);
      th = 0;
    } else {
      su = spine;
      th = (d - arcL - 2 * spine) / halfW;
    }
    const cu = Math.sin(th),
      cv = Math.cos(th);
    return { ox: cx + ax * su, oz: cz + az * su, dx: ax * cu + fx * cv, dz: az * cu + fz * cv, th, su };
  };
  const NS = 128,
    NL = 20,
    st = Math.max(P.st * 0.6, H / 70),
    Rmax = halfW + H * (endOn ? 1.6 : 1.2);
  const Mk = P.m ? patchFn(P, P.m) : null;
  let any = 0;
  if (P.m) for (const v of P.m) any = Math.max(any, v);
  const inM = (x, z) => (any > 0.3 ? Mk(x, z) > 0.3 : T(x, z) > top - H * 0.65);
  const ST = [],
    crest = new Float32Array(NS + 1),
    foot = new Float32Array(NS + 1),
    prof = [];
  for (let i = 0; i <= NS; i++) {
    const q = station(i / NS);
    ST.push(q);
    const L = [];
    let end = 0,
      c = -1e9;
    for (let t = 0; t <= Rmax; t += st) {
      const x = q.ox + q.dx * t,
        z = q.oz + q.dz * t,
        y = T(x, z);
      L.push(y);
      if (inM(x, z) && t < end + H * 0.3) end = t;
    }
    const n = Math.min(L.length - 1, Math.ceil((end + H * 0.1) / st));
    for (let k = 0; k <= n; k++) c = Math.max(c, L[k]);
    let lo = 1e9;
    for (let k = Math.floor(n * 0.8); k < Math.min(L.length, n + (H * 0.4) / st); k++) lo = Math.min(lo, L[k]);
    crest[i] = c;
    foot[i] = lo;
    prof.push({ L, n: Math.min(L.length - 1, n + Math.ceil((H * 0.3) / st)) });
  }
  const filt = (A, w, fn) => {
    const B = A.slice();
    for (let i = 0; i <= NS; i++) {
      let acc = fn === 'max' ? -1e9 : fn === 'min' ? 1e9 : 0,
        k = 0;
      for (let d = -w; d <= w; d++) {
        const v = B[clamp(i + d, 0, NS)];
        if (fn === 'max') acc = Math.max(acc, v);
        else if (fn === 'min') acc = Math.min(acc, v);
        else {
          acc += v;
          k++;
        }
      }
      A[i] = fn ? acc : acc / k;
    }
    return A;
  };
  filt(crest, 4, 'max');
  filt(crest, 4);
  filt(foot, 6, 'min');
  filt(foot, 8);
  let yLo = 1e9,
    yHi = -1e9;
  for (let i = 0; i <= NS; i++) {
    yLo = Math.min(yLo, foot[i]);
    yHi = Math.max(yHi, crest[i]);
  }
  const env = new Float32Array((NS + 1) * (NL + 1));
  for (let i = 0; i <= NS; i++)
    for (let l = 0; l <= NL; l++) {
      const y = mix(yLo, yHi, l / NL),
        { L, n } = prof[i];
      let rr = 0;
      for (let k = n; k >= 0; k--)
        if (L[k] >= y) {
          rr = k * st;
          break;
        }
      env[i * (NL + 1) + l] = rr;
    }
  const envAt = (s, y) => {
    const fi = clamp(s) * (NS - 0.001),
      fl = clamp((y - yLo) / (yHi - yLo)) * (NL - 0.001),
      i = fi | 0,
      l = fl | 0,
      a = fi - i,
      b = fl - l,
      q = i * (NL + 1) + l;
    return mix(mix(env[q], env[q + 1], b), mix(env[q + NL + 1], env[q + NL + 2], b), a);
  };
  const A1 = (A, s) => {
    const f = clamp(s) * (NS - 0.001),
      i = f | 0;
    return mix(A[i], A[i + 1], f - i);
  };
  const pos = (s, rad) => {
    const q = station(s);
    return [q.ox + q.dx * rad, q.oz + q.dz * rad];
  };
  const arcL = (Math.PI / 2 + back) * halfW;
  let sNose = o.at ?? (arcL + 2 * spine * r.range(0.2, 0.4) - (spine < halfW * 0.3 ? halfW * 0.45 : 0)) / per;
  if (endOn && o.at == null) sNose = 0.5 - ((o.swing ?? 0.55) * halfW) / per;
  const sN = clamp(sNose, 0.25, 0.7);
  let front = 0,
    cnt = 0;
  for (let i = 0; i <= NS; i++)
    if (Math.abs(ST[i].th) < 1.2) {
      front += foot[i];
      cnt++;
    }
  front /= cnt || 1;
  const Hm = endOn ? clamp(yHi - front, H * 0.6, H * 1.5) : Math.max(H * 0.6, yHi - front);
  const yMid = front + Hm * 0.35,
    yUp = front + Hm * 0.8;
  const knots = [0, sN, 1];
  const split = (a, b, target) => {
    const n = Math.max(1, Math.round(((b - a) * per) / target));
    for (let i = 1; i < n; i++) knots.push(mix(a, b, (i + r.range(-0.3, 0.3)) / n));
  };
  split(0, sN, H * 0.6);
  split(sN, 1, H * 0.7);
  knots.sort((a, b) => a - b);
  const nk = knots.length,
    iN = knots.indexOf(sN);
  const push = (o.prow ?? (endOn ? 0.75 : 0.6)) * H,
    rise = (o.rise ?? 0.2) * H;
  const iS = iN >= 3 ? iN - 2 : -1;
  const K = knots.map((s, i) => {
    const d = (Math.abs(s - sN) * per) / H;
    const sunSide = s > sN;
    const extra =
      push * Math.max(0, 1 - d / (sunSide ? 2.4 : 1.1)) +
      (i === iS ? push * 0.5 : 0) +
      (sunSide && i > iN ? H * r.range(-0.08, 0.12) : 0);
    const lift = rise * Math.max(0, 1 - Math.max(0, d - 0.25) / 1.3) + H * 0.04;
    if (endOn) {
      const cr = A1(crest, s),
        q = station(s);
      let rad = envAt(s, yMid) + H * 0.08;
      if (i === iN) rad += push;
      else if (sunSide) {
        const N0 = pos(sN, envAt(sN, yMid) + H * 0.08 + push);
        const sl = Math.hypot(sun[0], sun[2]) || 1;
        let nx = (sun[0] / sl) * 1.0,
          nz = sun[2] / sl + 0.95;
        const nl = Math.hypot(nx, nz);
        nx /= nl;
        nz /= nl;
        const den = q.dx * nx + q.dz * nz,
          t = ((N0[0] - q.ox) * nx + (N0[1] - q.oz) * nz) / den;
        if (den > 0.15 && t > rad) rad = Math.min(t, rad + push * 1.3) + H * r.range(-0.05, 0.08);
      } else rad += push * Math.max(0, 1 - d / 0.9) + (i === iS ? push * 0.4 : 0);
      return {
        s,
        lo: rad,
        hi: Math.max(envAt(s, yUp) + H * 0.06, rad - Hm * 0.12),
        top: Math.max(cr + H * 0.08, yHi + rise * 0.6 - H * 0.14 * Math.max(0, d - 0.5) + (i === iS ? H * 0.08 : 0)),
      };
    }
    return {
      s,
      lo: envAt(s, yMid) + extra + H * 0.06,
      hi: envAt(s, yUp) + extra * 0.85 + H * 0.05,
      top: Math.max(
        A1(crest, s) + H * 0.05,
        yHi + lift - H * 0.25 * Math.min(d, 2.5) * (sunSide ? 1.0 : 1.2) + (i === iS ? H * 0.1 : 0),
      ),
    };
  });
  for (const k of K) k.hi = Math.max(k.hi, k.lo - Hm * (endOn ? 0.16 : 0.22));
  const chordR = (i, s, key) => {
    const a = K[i],
      b = K[i + 1],
      A = pos(a.s, a[key]),
      B = pos(b.s, b[key]),
      q = station(s);
    const ex = B[0] - A[0],
      ez = B[1] - A[1],
      den = q.dx * ez - q.dz * ex;
    if (Math.abs(den) < 1e-6) return mix(a[key], b[key], 0.5);
    return ((A[0] - q.ox) * ez - (A[1] - q.oz) * ex) / den;
  };
  for (let it = 0; it < 3; it++)
    for (let i = 0; i + 1 < nk; i++) {
      let dl = 0,
        dh = 0,
        dt = 0;
      for (let j = 0; j <= 10; j++) {
        const f = j / 10,
          s = mix(K[i].s, K[i + 1].s, f);
        dl = Math.max(dl, envAt(s, yMid) + H * 0.05 - chordR(i, s, 'lo'));
        dh = Math.max(dh, envAt(s, yUp) + H * 0.04 - chordR(i, s, 'hi'));
        dt = Math.max(dt, A1(crest, s) + H * 0.04 - mix(K[i].top, K[i + 1].top, f));
      }
      for (const k of [K[i], K[i + 1]]) {
        k.lo += dl * 0.7;
        k.hi += dh * 0.7;
        k.top += dt * 0.7;
      }
    }
  for (const k of K) {
    k.hi = Math.min(k.hi, k.lo);
    if (endOn) k.hi = Math.max(k.hi, k.lo - Hm * 0.25);
  }
  const F = [];
  for (let i = 0; i + 1 < nk; i++) {
    const w = (K[i + 1].s - K[i].s) * per,
      np = clamp(Math.round(w / (H * r.range(0.3, 0.55))), 1, 5);
    const cuts = [0];
    {
      const ws = Array.from({ length: np }, () => r.range(0.4, 1.8)),
        tot = ws.reduce((a, b) => a + b);
      let c = 0;
      for (const x of ws) {
        c += x / tot;
        cuts.push(c);
      }
      cuts[np] = 1;
    }
    const faceDrop = i === iN || i === iN - 1 ? 0 : H * r.range(0.03, 0.2);
    const panels = [];
    for (let j = 0; j < np; j++) {
      const nose = (i === iN && j === 0) || (i === iN - 1 && j === np - 1);
      const tiers = [];
      const nt = endOn ? (r() < 0.3 ? 1 : r() < 0.7 ? 2 : 3) : r() < 0.6 ? 1 : 2;
      let f0 = 0;
      for (let t = 0; t < nt; t++) {
        const f1 = t === nt - 1 ? 1 : (t + 1 + r.range(-0.3, 0.3)) / nt;
        tiers.push({ f0, f1, off: H * ((endOn ? 0.14 : 0.1) * (1 - (t + 1) / nt) * r.range(0.6, 1.3)) });
        f0 = f1;
      }
      panels.push({
        a: cuts[j],
        b: cuts[j + 1],
        off: nose ? H * 0.03 : H * (endOn && i >= iN ? 0.08 : 0.14) * r() ** 1.5,
        skew: -H * r.range(0.08, i < iN ? 0.3 : 0.22),
        ridge: H * r.range(0.0, 0.05),
        at: r.range(0.2, 0.5),
        tiers,
        tilt: r.range(-0.2, 0.2),
        drop: nose ? 0 : faceDrop + H * r.range(0, 0.12),
        slope: H * r.range(0.08, 0.25) * (i < iN ? 1 : -1) * (nose && endOn ? 0.5 : 1),
      });
    }
    F.push({
      i,
      panels,
      gul: r() < 0.7 && i !== iN && i !== iS ? H * r.range(0.08, 0.18) : 0,
      gw: (H * r.range(0.08, 0.16)) / per,
    });
  }
  const jag = Array.from({ length: 90 }, () => r.range(-1, 1));
  const jagAt = (s) => {
    const f = clamp(s) * 88.99,
      i = f | 0;
    return mix(jag[i], jag[i + 1], f - i);
  };
  const S0 = (o.S0 || clamp(H * 0.06, 0.5, 4.5)) * Math.sqrt(geo.layerK);
  const lean = ((geo.dip > 0.8 ? 0.22 : 0.05) * H) / per;
  const faceOf = (s) => {
    let i = 0;
    while (i < F.length - 1 && s > K[i + 1].s) i++;
    return i;
  };
  const tab = (key) => {
    const A = new Float32Array(NS * 2 + 1);
    for (let j = 0; j <= NS * 2; j++) {
      const s = j / (NS * 2);
      A[j] = chordR(faceOf(s), s, key);
    }
    return (s) => {
      const f = clamp(s) * (NS * 2 - 0.001),
        j = f | 0;
      return mix(A[j], A[j + 1], f - j);
    };
  };
  const Rlo = tab('lo'),
    Rhi = tab('hi');
  const panelAt = (s) => {
    const i = faceOf(s),
      f = (s - K[i].s) / (K[i + 1].s - K[i].s),
      Ps = F[i].panels;
    let p = Ps[Ps.length - 1];
    for (const q of Ps)
      if (f <= q.b) {
        p = q;
        break;
      }
    return [i, f, p, clamp((f - p.a) / (p.b - p.a))];
  };
  const offAt = (s, h) => {
    const [, , p, t] = panelAt(s);
    const hh = clamp(h + p.tilt * (t - 0.5));
    let T_ = p.tiers[p.tiers.length - 1];
    for (const q of p.tiers)
      if (hh <= q.f1) {
        T_ = q;
        break;
      }
    return p.off + T_.off + Math.abs(p.skew) * (1 - t) + p.ridge * (t < p.at ? t / p.at : (1 - t) / (1 - p.at));
  };
  const topAt = (s) => {
    const [i, f, p, t] = panelAt(s);
    return Math.max(mix(K[i].top, K[i + 1].top, f) - p.drop + p.slope * (t - 0.5), A1(crest, s) + H * 0.03);
  };
  const wall = 0.72,
    seam = (H * 0.012) / per;
  const spineTop = yHi + rise * 0.2;
  return {
    kind: 'cliff',
    size: H,
    width: u1 - u0,
    depth: v1 - v0 + push,
    wrap: true,
    G: geo.frame,
    S0,
    S1: S0 * 3.2,
    amp1: o.amp1 ?? 1.1,
    amp: o.amp ?? 1.1,
    seed: seed * 13 + 5,
    dmg: 0.5,
    dmgS: H * 0.35,
    grid: (e) => {
      const A = per * 1.15 * (Hm * 1.4 + halfW),
        ee = Math.max(e, Math.sqrt(A / ((o.maxQuads || 40000) * (endOn ? 0.75 : 1))));
      return { nu: Math.ceil((per * 1.15) / ee), nv: Math.ceil((Hm * 1.4 + halfW) / ee), closed: false };
    },
    surf(u, v, Q) {
      const q = station(u),
        h = Math.min(v / wall, 1);
      const base = (endOn ? A1(foot, u) : Math.min(A1(foot, u), front)) - H * 0.1;
      const sw = clamp(u + lean * (h - 0.5));
      let off = (offAt(sw - seam, h) + offAt(sw, h) * 2 + offAt(sw + seam, h)) / 4;
      let top = (topAt(u - seam) + topAt(u) * 2 + topAt(u + seam)) / 4 + jagAt(u) * H * 0.025;
      let gul = 0;
      for (const f of F)
        if (f.gul) {
          const d = Math.abs(sw - K[f.i].s) / (f.gw * (0.6 + 0.8 * h));
          if (d < 1) {
            const c = 1 - d;
            off -= f.gul * c;
            top -= f.gul * 0.7 * c;
            gul = Math.max(gul, c);
          }
        }
      const y = mix(base, top, h);
      const g = clamp((y - yMid) / (yUp - yMid), -1.2, 1.4);
      let rad = mix(Rlo(u), Rhi(u), g) + off + H * 0.1 * Math.max(0, -g) ** 1.5;
      rad = Math.max(rad, envAt(u, y) + H * 0.03);
      const end = sstep(endOn ? 0.8 : 0.9, 1, Math.abs(u * 2 - 1));
      if (end > 0) {
        rad = mix(rad, envAt(u, y) - H * 0.15, end);
        top = mix(top, A1(crest, u) - H * 0.15, end);
      }
      let x, yy, z, up;
      if (v <= wall) {
        x = q.ox + q.dx * rad;
        z = q.oz + q.dz * rad;
        yy = mix(base, top, h);
        up = 0.2;
      } else {
        const w = (v - wall) / (1 - wall),
          rr = rad * (1 - w);
        x = q.ox + q.dx * rr;
        z = q.oz + q.dz * rr;
        const ty = T(x, z),
          along = Math.abs(q.su / (spine + 1e-3));
        const ridge = Math.max(spineTop - H * 0.25 * along * (q.su > 0 ? 0.3 : 1), ty + H * 0.08);
        yy = Math.max(mix(top, Math.max(ridge, top - H * 0.2), w), ty + H * 0.06);
        yy = mix(yy, ty - H * 0.05, end);
        up = mix(0.2, 1, sstep(0, 0.15, w));
      }
      const ex = q.dx * (1 - up * 0.85),
        ez = q.dz * (1 - up * 0.85),
        l = Math.hypot(ex, up, ez);
      Q[0] = x;
      Q[1] = yy;
      Q[2] = z;
      Q[3] = ex / l;
      Q[4] = up / l;
      Q[5] = ez / l;
      Q[6] = 1 - end * 0.8;
      Q[7] = gul * 0.6;
    },
  };
}
