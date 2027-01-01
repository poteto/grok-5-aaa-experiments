import { unbin } from '../../fast/assets/bin.js';

export const FAM = { frond: 0, heavy: 1, hang: 2, quick: 3, pad: 4 };
export const NFAM = 5,
  CH_FLOW = 5,
  CH_DRIFT = 6,
  NCH = 7;

export const RG = { o: [-6, 0.4, -28.5], d: [1, 1.8, 1], n: [13, 3, 39], t0: -4, fps: 12, frames: 372 };
export const NODES = RG.n[0] * RG.n[1] * RG.n[2];

export const FAMILIES = [
  { name: 'frond', f: 0.8, z: 0.34, lag: 0.06, lift: 0.8, cross: 0.35, expo: 1.2, back: 0.55, brake: 0.6 },
  { name: 'heavy', f: 0.62, z: 0.38, lag: 0.12, lift: 0.5, cross: 0.25, expo: 1.25, back: 0.5, brake: 0.7 },
  { name: 'hang', f: 0.58, z: 0.22, lag: 0.35, lift: 0.15, cross: 0.4, expo: 1.2, back: 0.3, brake: 0.6 },
  { name: 'quick', f: 1.15, z: 0.34, lag: 0.02, lift: 0.9, cross: 0.45, expo: 1.2, back: 0.65, brake: 0.5 },
  { name: 'pad', f: 0.25, z: 0.7, lag: 0.6, lift: 0.0, cross: 0.2, expo: 1.2 },
];

export const DRAFT = {
  on: true,
  gain: 1,
  ready: false,
  t0: RG.t0,
  t1: RG.t0 + (RG.frames - 1) / RG.fps,
  data: null,
  stats: {},
};

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function readFlow(H, buf) {
  const B = new Int8Array(buf),
    d = new Float32Array(B.length),
    k = H.scale / 127 / (H.full || 1);
  for (let i = 0; i < B.length; i += 4) {
    d[i] = B[i] * k;
    d[i + 1] = B[i + 1] * k;
    d[i + 2] = B[i + 2] * k;
    d[i + 3] = B[i + 3] / 127;
  }
  return { ...H, data: d };
}

export function readGrid(H, buf) {
  if (JSON.stringify(H.grid) !== JSON.stringify(RG)) return null;
  const B = new Int8Array(unbin(buf)),
    n = NODES * RG.frames,
    d = new Float32Array(n * 4),
    k = H.scale / 127;
  for (let i = 0; i < n; i++) {
    d[i * 4] = B[i] * k;
    d[i * 4 + 1] = B[n + i] * k;
    d[i * 4 + 2] = B[2 * n + i] * k;
    d[i * 4 + 3] = B[3 * n + i] / 127;
  }
  return { ...H, onGrid: true, data: d };
}

export function resampler(F) {
  if (F.onGrid)
    return (t, out) => {
      const f = Math.min(RG.frames - 1, Math.max(0, Math.round((t - RG.t0) * RG.fps)));
      out.set(F.data.subarray(f * NODES * 4, (f + 1) * NODES * 4));
    };
  const [nx, ny, nz] = F.n,
    N = nx * ny * nz,
    A = F.data,
    [rx, ry, rz] = RG.n;
  const idx = new Int32Array(NODES * 8),
    wt = new Float32Array(NODES * 8);
  for (let k = 0, q = 0; k < rz; k++)
    for (let j = 0; j < ry; j++)
      for (let i = 0; i < rx; i++, q++) {
        const p = [i, j, k].map((c, a) =>
          Math.min(F.n[a] - 1.001, Math.max(0, (RG.o[a] + c * RG.d[a] - F.lo[a]) / F.cell[a] - 0.5)),
        );
        const b = p.map(Math.floor),
          u = p.map((v, a) => v - b[a]);
        for (let c = 0; c < 8; c++) {
          const x = c & 1,
            y = (c >> 1) & 1,
            z = c >> 2;
          idx[q * 8 + c] = (b[0] + x + nx * (b[1] + y + ny * (b[2] + z))) * 4;
          wt[q * 8 + c] = (x ? u[0] : 1 - u[0]) * (y ? u[1] : 1 - u[1]) * (z ? u[2] : 1 - u[2]);
        }
      }
  return (t, out) => {
    const ff = Math.min(F.frames - 1.001, Math.max(0, (t - F.t0) * F.fps)),
      f = Math.floor(ff),
      u = ff - f,
      o0 = f * N * 4,
      o1 = o0 + N * 4;
    for (let q = 0; q < NODES; q++) {
      let a = 0,
        b = 0,
        c = 0,
        d = 0;
      for (let m = q * 8; m < q * 8 + 8; m++) {
        const w = wt[m],
          i = idx[m] + o0,
          j = idx[m] + o1;
        a += w * (A[i] + (A[j] - A[i]) * u);
        b += w * (A[i + 1] + (A[j + 1] - A[i + 1]) * u);
        c += w * (A[i + 2] + (A[j + 2] - A[i + 2]) * u);
        d += w * (A[i + 3] + (A[j + 3] - A[i + 3]) * u);
      }
      out[q * 4] = a;
      out[q * 4 + 1] = b;
      out[q * 4 + 2] = c;
      out[q * 4 + 3] = d;
    }
  };
}

export function bakeField(F, opt = {}) {
  const T0 = performance.now(),
    NF = RG.frames,
    dt = 1 / RG.fps,
    [rx, ry, rz] = RG.n;
  const O = {
    onset: 0.08,
    even: 0.25,
    norm: 0.85,
    pct: 0.88,
    soft: 0.3,
    back: 0.45,
    quiet: 0.3,
    vmax: 2.6,
    hold: 0.25,
    ease: 0.25,
    drift: 1.6,
    ...opt,
  };
  const fams = FAMILIES.map((f, i) => ({ ...f, ...(opt.fam?.[i] || {}) }));
  const get = resampler(F),
    tmp = new Float32Array(NODES * 4);
  const V = new Float32Array(NODES * NF * 4);
  for (let f = 0; f < NF; f++) {
    get(RG.t0 + f * dt, tmp);
    for (let q = 0; q < NODES; q++) {
      const o = (q * NF + f) * 4,
        i = q * 4;
      V[o] = tmp[i];
      V[o + 1] = tmp[i + 1];
      V[o + 2] = tmp[i + 2];
      V[o + 3] = tmp[i + 3];
    }
  }
  const peak = new Float32Array(NODES);
  for (let q = 0; q < NODES; q++) {
    let m = 0;
    for (let f = 0; f < NF; f++) {
      const o = (q * NF + f) * 4,
        s = Math.hypot(V[o], V[o + 1], V[o + 2]);
      if (s > m) m = s;
    }
    peak[q] = m;
  }
  const sorted = Array.from(peak)
      .filter((v) => v > 0.02)
      .sort((a, b) => a - b),
    ref = (sorted[Math.floor(sorted.length * 0.9)] || 1) / O.norm;
  const blur = new Float32Array(NODES);
  for (let k = 0, q = 0; k < rz; k++)
    for (let j = 0; j < ry; j++)
      for (let i = 0; i < rx; i++, q++) {
        let s = 0,
          c = 0;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const ii = i + a,
              kk = k + b;
            if (ii < 0 || kk < 0 || ii >= rx || kk >= rz) continue;
            s += peak[ii + rx * (j + ry * kk)];
            c++;
          }
        blur[q] = s / c;
      }
  const data = new Float32Array(NCH * NODES * NF * 4);
  const fo = CH_FLOW * NODES * NF * 4,
    dof = CH_DRIFT * NODES * NF * 4;
  for (let q = 0; q < NODES; q++) {
    const g = Math.min(2.2, Math.max(0.7, Math.pow(ref / Math.max(blur[q], 0.15 * ref), O.even))) / ref;
    let dx = 0,
      dy = 0,
      dz = 0;
    for (let f = 0; f < NF; f++) {
      const o = (q * NF + f) * 4;
      let x = V[o] * g,
        y = V[o + 1] * g,
        z = V[o + 2] * g;
      const s = Math.hypot(x, y, z);
      const k = s > 1e-6 ? Math.max(0, s - O.onset) / s / (1 - O.onset) : 0;
      x *= k;
      y *= k;
      z *= k;
      data[fo + o] = x;
      data[fo + o + 1] = y;
      data[fo + o + 2] = z;
      data[fo + o + 3] = Math.min(1.5, s * k);
      dx += x * dt * O.drift;
      dy += y * dt * O.drift;
      dz += z * dt * O.drift;
      data[dof + o] = dx;
      data[dof + o + 1] = dy;
      data[dof + o + 2] = dz;
      data[dof + o + 3] = V[o + 3];
    }
  }
  let D = data.subarray(fo, fo + NODES * NF * 4);
  if (O.hold > 0 || O.ease > 0) {
    const S = new Float32Array(D.length),
      hn = Math.round(O.hold * RG.fps),
      en = Math.round(O.ease * RG.fps);
    const T = new Float32Array(NF * 3),
      M = new Float32Array(NF);
    for (let q = 0; q < NODES; q++) {
      if (peak[q] < 1e-3) continue;
      const b = q * NF * 4;
      for (let f = 0; f < NF; f++) {
        const o = b + f * 4;
        M[f] = D[o] * D[o] + D[o + 1] * D[o + 1] + D[o + 2] * D[o + 2];
      }
      for (let f = 0; f < NF; f++) {
        let best = f,
          bm = M[f];
        for (let k = 1; k <= hn && f - k >= 0; k++) {
          const m = M[f - k] * (1 - (0.5 * k) / (hn + 1));
          if (m > bm) {
            bm = m;
            best = f - k;
          }
        }
        const o = b + best * 4,
          w = best === f ? 1 : Math.sqrt(bm / M[best]);
        T[f * 3] = D[o] * w;
        T[f * 3 + 1] = D[o + 1] * w;
        T[f * 3 + 2] = D[o + 2] * w;
      }
      for (let f = 0; f < NF; f++) {
        let x = 0,
          y = 0,
          z = 0,
          n = 0;
        for (let k = -en; k <= en; k++) {
          const g = Math.min(NF - 1, Math.max(0, f + k)),
            w = en + 1 - Math.abs(k);
          x += T[g * 3] * w;
          y += T[g * 3 + 1] * w;
          z += T[g * 3 + 2] * w;
          n += w;
        }
        const o = b + f * 4;
        S[o] = x / n;
        S[o + 1] = y / n;
        S[o + 2] = z / n;
      }
    }
    D = S;
  }
  const sub = 4,
    h = dt / sub,
    stats = { ref };
  fams.forEach((F1, c) => {
    const base = c * NODES * NF * 4,
      w = 2 * Math.PI * F1.f,
      w2 = w * w,
      cz = 2 * F1.z * w,
      lagF = F1.lag * RG.fps,
      pk = [];
    const wc = w * 0.83,
      wc2 = wc * wc,
      cc = 2 * F1.z * wc;
    for (let q = 0; q < NODES; q++) {
      if (peak[q] < 1e-3) continue;
      if (c === FAM.pad && Math.floor(q / rx) % ry > 0) continue;
      let x = 0,
        y = 0,
        z = 0,
        vx = 0,
        vy = 0,
        vz = 0,
        s = 0,
        vs = 0,
        s2 = 0,
        vs2 = 0,
        act = 0,
        m = 0;
      const ph = ((q * 0.6180339) % 1) * 6.283,
        ph2 = q * 1.7;
      const o0 = q * NF * 4;
      let age = 0,
        sx = 0,
        sy = 0,
        sz = 0;
      const back = c === FAM.pad ? 0 : (F1.back ?? O.back),
        dn = Math.exp((-dt * F1.f) / 1.4),
        brake = F1.brake ?? 0.5;
      for (let f = 0; f < NF; f++) {
        const g = Math.max(0, f - lagF),
          gi = Math.floor(g),
          u = g - gi,
          a = o0 + gi * 4,
          b = a + (gi < NF - 1 ? 4 : 0);
        const fx = D[a] + (D[b] - D[a]) * u,
          fy = D[a + 1] + (D[b + 1] - D[a + 1]) * u,
          fz = D[a + 2] + (D[b + 2] - D[a + 2]) * u;
        const sp = Math.sqrt(fx * fx + fy * fy + fz * fz);
        if (sp < 1e-4 && m === 0) continue;
        const L0 = sp > 1e-5 ? Math.pow(sp, F1.expo) : 0,
          L = L0 / Math.sqrt(1 + L0 * L0 * O.soft),
          kk = sp > 1e-5 ? L / sp : 0;
        const t = f * dt,
          wob = Math.sin(t * w * 0.9 + ph) * 0.6 + Math.sin(t * w * 1.37 + ph2) * 0.4;
        let tx = fx * kk,
          ty = fy * kk * F1.lift,
          tz = fz * kk;
        let damp = cz;
        if (back > 0) {
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz),
            sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
          if (tl >= sl) {
            sx = tx;
            sy = ty;
            sz = tz;
            age = 0;
          } else {
            sx *= dn;
            sy *= dn;
            sz *= dn;
          }
          const along = sl > 1e-4 ? (tx * sx + ty * sy + tz * sz) / (sl * sl) : 1;
          const keep = sm(0.1, 0.9, along),
            k2 = 0.6 + 0.4 * keep;
          if (keep < 0.6) age += dt;
          else if (tl > 0.9 * sl) age = 0;
          const pulse = back * (1 - keep) * (1 - sm(0.15, 0.8, age * F1.f));
          if (sl > 0.05) {
            const al = (x * sx + y * sy + z * sz) / (sl * sl),
              out = x * vx + y * vy + z * vz;
            if (al < 0 && out > 0) damp = cz + 2 * w * brake * Math.min(1, -al / 0.25);
          }
          tx = tx * k2 - pulse * sx;
          ty = ty * k2 - pulse * sy;
          tz = tz * k2 - pulse * sz;
        }
        const ts = wob * F1.cross * 1.6 * kk,
          cs = -fz * ts,
          cs2 = fx * ts;
        for (let i = 0; i < sub; i++) {
          vx += (w2 * (tx - x) - damp * vx) * h;
          vy += (w2 * (ty - y) - damp * vy) * h;
          vz += (w2 * (tz - z) - damp * vz) * h;
          x += vx * h;
          y += vy * h;
          z += vz * h;
          vs += (wc2 * (cs - s) - cc * vs) * h;
          s += vs * h;
          vs2 += (wc2 * (cs2 - s2) - cc * vs2) * h;
          s2 += vs2 * h;
        }
        const o = base + (q * NF + f) * 4,
          X = x + s,
          Z = z + s2;
        data[o] = X;
        data[o + 1] = y;
        data[o + 2] = Z;
        const mag = Math.sqrt(X * X + y * y + Z * Z),
          vel = Math.sqrt(vx * vx + vy * vy + vz * vz) / w;
        const e = Math.max(L, 0.6 * mag + 0.8 * vel);
        act += (e - act) * (e > act ? 0.4 : 0.1);
        data[o + 3] = act;
        if (mag > m) m = mag;
        if (m === 0) m = 1e-9;
      }
      if (m > 0.02) pk.push(m);
    }
    pk.sort((a, b) => a - b);
    const r = pk[Math.floor(pk.length * (O.pct ?? 0.8))] || 1;
    stats[F1.name] = +r.toFixed(3);
    const inv = 1 / r;
    for (let o = base; o < base + NODES * NF * 4; o += 4) {
      if (data[o + 3] === 0 && data[o] === 0) continue;
      let x = data[o] * inv,
        y = data[o + 1] * inv,
        z = data[o + 2] * inv;
      const l = Math.sqrt(x * x + y * y + z * z);
      const k = l > 1.0 ? (1.0 + 0.6 * (1 - Math.exp((1.0 - l) / 0.6))) / l : 1;
      data[o] = x * k;
      data[o + 1] = y * k;
      data[o + 2] = z * k;
      data[o + 3] = Math.min(1.3, data[o + 3] * inv);
    }
    if (O.quiet > 0 && c !== FAM.pad) {
      const E = new Float32Array(NF),
        Fw = new Float32Array(NF),
        Sp = new Float32Array(NF),
        Sv = new Float32Array(NF);
      for (let q = 0; q < NODES; q++) {
        if (peak[q] < 1e-3) continue;
        const b = base + q * NF * 4;
        for (let f = 0; f < NF; f++) {
          const o = b + f * 4;
          E[f] = Math.sqrt(data[o] * data[o] + data[o + 1] * data[o + 1] + data[o + 2] * data[o + 2]);
        }
        let run = 0;
        for (let f = 0; f < NF; f++) {
          run = Math.max(E[f], run * 0.95);
          Fw[f] = run;
        }
        let top = 0;
        for (let f = 1; f < NF; f++) {
          const o = b + f * 4,
            dx = data[o] - data[o - 4],
            dy = data[o + 1] - data[o - 3],
            dz = data[o + 2] - data[o - 2];
          Sp[f] = Math.sqrt(dx * dx + dy * dy + dz * dz) * RG.fps;
          if (Sp[f] > top) top = Sp[f];
        }
        const vmax = O.vmax * Math.sqrt(F1.f / 0.8);
        if (top > vmax) {
          run = 0;
          for (let f = 1; f < NF; f++) {
            run = Math.max(Sp[f], run * 0.93);
            Sv[f] = run;
          }
          run = 0;
          for (let f = NF - 1; f >= 0; f--) {
            run = Math.max(Sp[f], run * 0.93);
            const v = Math.max(Sv[f], run);
            if (v > vmax) {
              const k = (vmax + (v - vmax) * 0.35) / v,
                o = b + f * 4;
              data[o] *= k;
              data[o + 1] *= k;
              data[o + 2] *= k;
            }
          }
        }
        for (let n = 0; n < (O.smooth || 1); n++)
          for (let c3 = 0; c3 < 3; c3++) {
            let p = data[b + c3];
            for (let f = 1; f < NF - 1; f++) {
              const o = b + f * 4 + c3,
                v = data[o];
              data[o] = 0.25 * p + 0.5 * v + 0.25 * data[o + 4];
              p = v;
            }
          }
        run = 0;
        for (let f = NF - 1; f >= 0; f--) {
          run = Math.max(E[f], run * 0.9);
          const env = Math.max(Fw[f], run);
          const k = 0.3 + 0.7 * sm(O.quiet * 0.4, O.quiet * 1.4, env),
            o = b + f * 4,
            kk = k * 1.04 * (O.keep || 1);
          data[o] *= kk;
          data[o + 1] *= kk;
          data[o + 2] *= kk;
          data[o + 3] *= 0.5 + 0.5 * k;
        }
      }
    }
  });
  const pb = FAM.pad * NODES * NF * 4,
    len = NF * 4;
  for (let k = 0; k < rz; k++)
    for (let j = 1; j < ry; j++) {
      const s = pb + rx * ry * k * len;
      data.copyWithin(s + j * rx * len, s, s + rx * len);
    }
  stats.ms = Math.round(performance.now() - T0);
  DRAFT.data = data;
  DRAFT.ready = true;
  DRAFT.stats = stats;
  DRAFT.pushes = F.pushes || [];
  return DRAFT;
}

export function sampleAt(ch, x, y, z, t, o = [0, 0, 0, 0]) {
  o[0] = o[1] = o[2] = o[3] = 0;
  const A = DRAFT.data;
  if (!A || !DRAFT.on) return o;
  const [rx, ry, rz] = RG.n,
    NF = RG.frames;
  const gx = Math.min(rx - 1.001, Math.max(0, (x - RG.o[0]) / RG.d[0])),
    gy = Math.min(ry - 1.001, Math.max(0, (y - RG.o[1]) / RG.d[1])),
    gz = Math.min(rz - 1.001, Math.max(0, (z - RG.o[2]) / RG.d[2]));
  const ff = Math.min(NF - 1.001, Math.max(0, (t - RG.t0) * RG.fps));
  const i = Math.floor(gx),
    j = Math.floor(gy),
    k = Math.floor(gz),
    f = Math.floor(ff),
    u = gx - i,
    v = gy - j,
    w = gz - k,
    s = ff - f;
  for (let c = 0; c < 8; c++) {
    const a = c & 1,
      b = (c >> 1) & 1,
      d = c >> 2,
      wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    const p = ((ch * NODES + i + a + rx * (j + b + ry * (k + d))) * NF + f) * 4;
    for (let e = 0; e < 4; e++) o[e] += wt * (A[p + e] + (A[p + 4 + e] - A[p + e]) * s);
  }
  const g = DRAFT.gain;
  o[0] *= g;
  o[1] *= g;
  o[2] *= g;
  if (ch !== CH_DRIFT) o[3] *= g;
  return o;
}
export const flowAt = (x, y, z, t, o) => sampleAt(CH_FLOW, x, y, z, t, o);
export const bendAt = (x, y, z, t, fam = 0, o) => sampleAt(Math.min(NFAM - 1, Math.max(0, fam | 0)), x, y, z, t, o);
export const driftAt = (x, y, z, t, o) => sampleAt(CH_DRIFT, x, y, z, t, o);
