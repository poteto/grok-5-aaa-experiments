//
import { derive, extend } from './fields.js';
import { clamp, sat, ss, mix, toHalf, rng, vnoise, blur, smooth1 } from './util.js';
import { settleCascade } from './cascade.js';

export const AZ = 48,
  STATIONS = 64,
  LW = 8,
  LH = 256;

export function build(C, P, S, seed = 1) {
  const D = derive(C, P, S, seed);
  const { NX, NZ, dx, W, fr } = C,
    N = NX * NZ;
  const world = (a, s) => {
    //
    const f = clamp(s / dx - 0.5, 0, NZ - 1.001),
      j = f | 0,
      t = f - j,
      o = 4 * j,
      o2 = o + 4;
    const cx = mix(fr[o], fr[o2], t),
      cz = mix(fr[o + 1], fr[o2 + 1], t),
      fx = mix(fr[o + 2], fr[o2 + 2], t),
      fz = mix(fr[o + 3], fr[o2 + 3], t);
    return [cx + fz * a, cz - fx * a];
  };
  const wdir = (ax, al, j) => [fr[4 * j + 3] * ax + fr[4 * j + 2] * al, -fr[4 * j + 2] * ax + fr[4 * j + 3] * al];
  const A = (i) => (i + 0.5) * dx - W / 2,
    Z = (j) => (j + 0.5) * dx;
  settleCascade(C, D);
  const L = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(N * 4));
  const Y = new Float32Array(N),
    on = new Uint8Array(N);
  const unf = new Float32Array(NX * NZ);
  for (let i = 0; i < NX; i++) {
    let acc = 0,
      prev = C.level[0];
    for (let j = 1; j < NZ; j++) {
      const k = j * NX + i,
        y = C.level[j] + C.dl[k],
        dy = Math.min(Math.abs(y - prev), 4 * dx);
      acc += Math.hypot(dx, 1.3 * dy);
      prev = y;
      unf[k] = acc;
    }
  }
  blur(unf, NX, NZ, 6, 2);
  const nExt = Math.max(2, Math.round(1.6 / dx));
  const endR = Math.round(15 / dx);
  const fallW = new Float32Array(NZ);
  for (const f of C.falls) for (let j = Math.max(0, f.a - 8); j < Math.min(NZ, f.b + 8); j++) fallW[j] = 1;
  for (let k = 0; k < N; k++) Y[k] = C.level[(k / NX) | 0] + D.surf[k] + D.wave[k];
  const gx = new Float32Array(N),
    gz = new Float32Array(N),
    gw = new Float32Array(N);
  for (let k = NX + 1; k < N - NX - 1; k++)
    if (D.ext[k - 1] < 99 && D.ext[k + 1] < 99 && D.ext[k - NX] < 99 && D.ext[k + NX] < 99) {
      gx[k] = clamp((Y[k + 1] - Y[k - 1]) / (2 * dx), -1.5, 1.5);
      gz[k] = clamp((Y[k + NX] - Y[k - NX]) / (2 * dx), -1.8, 1);
      gw[k] = 1;
    }
  blur(gx, NX, NZ, 1, 1, gw, 2);
  blur(gz, NX, NZ, 1, 1, gw, 2);
  //
  if (D.calm) {
    const mz = blur(Float32Array.from(gz), NX, NZ, 8, 6, gw, 2);
    for (let k = 0; k < N; k++) {
      const c = 0.75 * D.calm[k] * (Math.hypot(gx[k], gz[k]) > 0.9 ? 0 : 1);
      if (c > 0) {
        gx[k] *= 1 - c;
        gz[k] += (mz[k] - gz[k]) * c;
      }
    }
  }
  //
  let mb = [0, 0, 0],
    nb = 0;
  for (let k = 0; k < N; k += 5)
    if (D.wet[k]) {
      for (let c = 0; c < 3; c++) mb[c] += C.alb[3 * k + c];
      nb++;
    }
  mb = mb.map((v) => v / Math.max(nb, 1));
  //
  const wetH = Float32Array.from(D.surf),
    wetE = Float32Array.from(D.turb, (v, k) => sat(0.5 * v + D.white[k] + D.hit[k]));
  const ext2 = extend(D.wet, [wetH, wetE], NX, NZ, Math.round(7 / dx));
  blur(wetE, NX, NZ, 3, 4, null, 2);
  const splash = new Float64Array(NZ);
  for (const f of C.falls)
    for (let j = f.a; j < Math.min(NZ, f.b + Math.round(14 / dx)); j++)
      splash[j] = Math.max(splash[j], j < f.b ? clamp(f.D * 0.35, 1, 3) : 1.8 * (1 - ((j - f.b) * dx) / 14));
  const splashS = smooth1(splash, Math.round(3 / dx));
  const wMean = blur(Float32Array.from(D.wave), NX, NZ, 4, 4, null, 1);
  const [L0, L1, L2, L3, L4, L5] = L,
    bl = [0.16, 0.145, 0.12];
  for (let j = 0; j < NZ; j++) {
    const endW = ss(0, endR, Math.min(j, NZ - 1 - j));
    const gr = (C.level[Math.min(NZ - 1, j + 2)] - C.level[Math.max(0, j - 2)]) / (4 * dx);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        e = D.ext[k],
        o = 4 * k;
      let y = C.level[j] + (D.surf[k] + D.wave[k]) * endW;
      let dep = y - C.bed[k];
      const cover = e < nExt;
      if (!cover) {
        y = C.level[j] + (ext2[k] < 99 ? wetH[k] : 0);
        dep = -2;
      } else if (e > 0 && dep > 0) {
        y -= dep * ss(1, nExt - 1, e) + 0.1 * ss(1, nExt - 1, e);
        dep = y - C.bed[k];
      }
      Y[k] = y;
      on[k] = cover ? 1 : 0;
      const a = Math.max(i - 1, 0) + j * NX,
        b = Math.min(i + 1, NX - 1) + j * NX,
        c = Math.max(j - 1, 0) * NX + i,
        d = Math.min(j + 1, NZ - 1) * NX + i;
      const ok = D.ext[a] < 99 && D.ext[b] < 99 && D.ext[c] < 99 && D.ext[d] < 99;
      const ga = ok ? clamp(gx[k], -1.5, 1.5) : 0,
        gl = ok ? clamp(gz[k], -1.8, 1.0) : gr,
        fx = fr[4 * j + 2],
        fz = fr[4 * j + 3];
      L0[o] = fz * D.su[k] + fx * D.sv[k];
      L0[o + 1] = -fx * D.su[k] + fz * D.sv[k];
      L0[o + 2] = clamp(dep, -2, 12);
      L0[o + 3] = D.wave[k];
      L1[o] = fz * ga + fx * gl;
      L1[o + 1] = -fx * ga + fz * gl;
      L1[o + 2] = sat(D.white[k]);
      L1[o + 3] = sat(D.turb[k]);
      L2[o] = sat(D.foam[k]);
      L2[o + 1] = sat(D.air[k]);
      L2[o + 2] = D.frameOk[k];
      L2[o + 3] = ext2[k] < 99 ? 1 - (ext2[k] * dx) / 7 : 0;
      //
      const apron = 0.35 + 1.0 * wetE[k] + splashS[j],
        sc = clamp(C.alb[3 * k + 1] / Math.max(mb[1], 0.01), 0.6, 1.5);
      for (let q = 0; q < 3; q++) L3[o + q] = mix(bl[q] * sc, clamp(C.alb[3 * k + q], 0.04, 0.4), 0.35);
      L[3][o + 3] = apron + 1.4 * D.rockM[k];
      //
      L5[o] = sat(D.quiet[k]);
      L5[o + 1] = sat(D.tongue[k]);
      L5[o + 2] = sat(D.back[k]);
      L5[o + 3] = sat(0.5 + 3 * (D.wave[k] - wMean[k]));
      //
      L4[o] = D.contact[k] * endW;
      L4[o + 1] = D.rockM[k];
      L4[o + 2] = fz * D.rockX[k] + fx * D.rockZ[k];
      L4[o + 3] = -fx * D.rockX[k] + fz * D.rockZ[k];
    }
  }
  //
  const ST = 12;
  let V = new Float32Array(ST * N),
    nv = 0,
    I = new Uint32Array(N * 12),
    ni = 0;
  const chunks = [],
    map = new Int32Array(N).fill(-1);
  const ang = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    let v = Math.atan2(fr[4 * j + 3], fr[4 * j + 2]);
    if (j) v += 2 * Math.PI * Math.round((ang[j - 1] - v) / (2 * Math.PI));
    ang[j] = v;
  }
  const room = () => {
    if ((nv + 1) * ST > V.length) {
      const n = new Float32Array(V.length * 2);
      n.set(V);
      V = n;
    }
  };
  const CH = 48;
  //
  for (const f of C.falls) {
    f.fit = null;
    const pad = Math.round(3 / dx),
      ja = Math.max(4, f.a - pad),
      jEnd = Math.min(NZ - 2, f.b + Math.round(1.5 / dx));
    let i0 = -1,
      i1 = -1;
    for (let i = 0; i < NX; i++)
      if (D.wet[ja * NX + i]) {
        if (i0 < 0) i0 = i;
        i1 = i;
      }
    if (i0 < 0 || (i1 - i0) * dx < 1.5) continue;
    const med = (j) => {
      const v = [];
      for (let i = i0; i <= i1; i++) v.push(C.level[j] + C.dl[j * NX + i]);
      v.sort((x, y) => x - y);
      return v[v.length >> 1];
    };
    const yTop = med(Math.max(0, f.a - Math.round(2 / dx))),
      yBot = med(jEnd),
      Hf = yTop - yBot;
    if (Hf < 1) continue;
    const crest = new Float64Array(NX).fill(NaN);
    let first = -1,
      last = -1;
    for (let i = i0; i <= i1; i++) {
      const L_ = (j) => C.level[j] + C.dl[j * NX + i];
      for (let j = Math.max(1, f.a - pad); j < Math.min(NZ - 2, f.b + pad); j++) {
        const th = yTop - 0.3 * Hf;
        if (L_(j + 1) < th) {
          crest[i] = j + sat((L_(j) - th) / Math.max(1e-3, L_(j) - L_(j + 1)));
          if (first < 0) first = i;
          last = i;
          break;
        }
      }
    }
    if (first < 0) {
      crest.fill(f.a + 1);
      first = 0;
      last = NX - 1;
    }
    for (let i = 0; i < NX; i++) if (isNaN(crest[i])) crest[i] = crest[clamp(i, first, last)];
    for (let i = 1; i < NX; i++) if (isNaN(crest[i])) crest[i] = crest[i - 1];
    f.fit = { ja, jEnd, yTop, yBot, i0, i1, crest };
  }
  //
  const cut = new Int8Array(N);
  for (const f of C.falls)
    if (!f.ramp && f.fit) {
      const { yTop: top, yBot: bot, crest } = f.fit,
        pad = Math.round(3 / dx);
      for (let j = Math.max(0, f.a - pad - 4); j < Math.min(NZ, f.b + pad); j++)
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          if (!on[k]) continue;
          if (j < crest[i]) {
            if (C.falls[0] === f) {
              L[1][4 * k + 2] *= 0.5;
              L[2][4 * k + 1] *= 1.2;
            }
            Y[k] = clamp(Y[k], top - 0.4, top + 0.5);
          } else if (Y[k] > bot + 0.5 || j < crest[i] + 4 || (j <= f.b && D.ext[k] < 99 && L[0][4 * k + 2] < 0.3)) {
            Y[k] = Math.min(C.level[j] + C.dl[k], bot + 0.1);
            if (j < crest[i] + 4) Y[k] = Math.min(Y[k], bot);
            cut[k] = 1;
            L[1][4 * k] = 0;
            L[1][4 * k + 1] = 0;
            L[1][4 * k + 2] = 1;
            L[0][4 * k + 2] = Math.max(L[0][4 * k + 2], 0.6);
          }
        }
    }
  const disp = blur(Float32Array.from(D.white), NX, NZ, 2, 2, null, 2);
  const vert = (k) => {
    if (map[k] >= 0) return map[k];
    room();
    const j = (k / NX) | 0,
      i = k % NX,
      [x, z] = world(A(i), Z(j)),
      o = nv * ST;
    map[k] = nv;
    const cov = D.ext[k] === 0 ? 1 : ss(nExt - 0.5, nExt - 3, D.ext[k]);
    V[o] = x;
    V[o + 1] = Y[k];
    V[o + 2] = z;
    V[o + 3] = ss(0.18, 0.8, disp[k]) * ss(1.2, 0.5, Math.hypot(gx[k], gz[k]) / 0.6);
    V[o + 4] = (i + 0.5) / NX;
    V[o + 5] = (j + 0.5) / NZ;
    V[o + 6] = D.lane[k];
    V[o + 7] = D.tauRow[j] + D.tau[k];
    V[o + 8] = A(i);
    V[o + 9] = unf[k];
    V[o + 10] = cov * ss(0, 6, Math.min(j, NZ - 1 - j) * dx);
    V[o + 11] = ang[j];
    return nv++;
  };
  const quad = (a, b, c, d) => {
    if (ni + 6 > I.length) {
      const n = new Uint32Array(I.length * 2);
      n.set(I);
      I = n;
    }
    I[ni++] = a;
    I[ni++] = c;
    I[ni++] = b;
    I[ni++] = b;
    I[ni++] = c;
    I[ni++] = d;
  };
  for (let r = CH; r < NZ - 1; r += CH)
    for (let i = 0; i < NX - 1; i += 4) {
      if (C.falls.some((f) => r > f.a - 14 && r < f.b + 14)) break;
      const a = r * NX + i,
        ib = Math.min(i + 4, NX - 1),
        b = r * NX + ib;
      for (let t = 1; t < ib - i; t++) {
        Y[a + t] = Y[a] + ((Y[b] - Y[a]) * t) / (ib - i);
        if (on[a] && on[b]) on[a + t] = 1;
      }
    }
  const sub = dx > 0.22 ? 2 : 1; //
  for (let r0 = 0; r0 < NZ - 1; r0 += CH) {
    const r1 = Math.min(NZ - 1, r0 + CH),
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
      lods = [];
    let steepC = false;
    for (let r = r0; r <= r1; r++) if (fallW[r]) steepC = true;
    const rampSlack = C.falls.some((f) => f.ramp && f.b + 4 > r0 && f.a - 4 < r1) ? 1e3 : 0;
    for (const st of [1, 2, 4]) {
      const s0 = ni,
        sz = steepC ? Math.min(st, 2) : st;
      for (let r = r0; r < r1; r += sz)
        for (let i = 0; i < NX - 1; i += st) {
          const rb = Math.min(r + sz, r1),
            ib = Math.min(i + st, NX - 1),
            A_ = r * NX + i,
            B_ = r * NX + ib,
            C_ = rb * NX + i,
            D_ = rb * NX + ib;
          if (!(on[A_] || on[B_] || on[C_] || on[D_] || (st > 1 && on[((r + rb) >> 1) * NX + ((i + ib) >> 1)])))
            continue;
          if (
            (cut[A_] || cut[B_] || cut[C_] || cut[D_] || steepC) &&
            Math.max(Y[A_], Y[B_], Y[C_], Y[D_]) - Math.min(Y[A_], Y[B_], Y[C_], Y[D_]) >
              (steepC && !(cut[A_] || cut[B_] || cut[C_] || cut[D_]) ? Math.max(1.6, 1.5 * sz * dx) + rampSlack : 1.0)
          )
            continue;
          const a = vert(A_),
            bb = vert(B_),
            c = vert(C_),
            d = vert(D_);
          quad(a, bb, c, d);
          if (!lods.length)
            for (const w of [a, d])
              for (let t = 0; t < 3; t++) {
                b[t] = Math.min(b[t], V[ST * w + t] - 1);
                b[t + 3] = Math.max(b[t + 3], V[ST * w + t] + 1);
              }
        }
      lods.push([s0, ni - s0]);
    }
    if (!lods[0][1]) continue;
    //
    const along0 = Z(r0) - C.mid;
    if (sub > 1 && along0 > -300 && along0 < 160) {
      const [s0, n0] = lods[0],
        f0 = ni,
        mids = new Map();
      const mid = (p, q) => {
        const key = p < q ? p * 4194304 + q : q * 4194304 + p;
        let m = mids.get(key);
        if (m === undefined) {
          room();
          m = nv++;
          for (let t = 0; t < ST; t++) V[m * ST + t] = 0.5 * (V[p * ST + t] + V[q * ST + t]);
          mids.set(key, m);
        }
        return m;
      };
      const act = (o) =>
        Math.max(V[I[o] * ST + 3], V[I[o + 1] * ST + 3], V[I[o + 2] * ST + 3], V[I[o + 5] * ST + 3]) > 0.04;
      //
      const hot = new Set();
      for (let o = s0; o < s0 + n0; o += 6) if (act(o)) for (const t of [0, 1, 2, 5]) hot.add(I[o + t]);
      for (let o = s0; o < s0 + n0; o += 6) {
        const a = I[o],
          c = I[o + 1],
          bb = I[o + 2],
          d = I[o + 5];
        if (hot.has(a) || hot.has(bb) || hot.has(c) || hot.has(d)) {
          const ab = mid(a, bb),
            cd = mid(c, d),
            ac = mid(a, c),
            bd = mid(bb, d),
            m = mid(a, d);
          quad(a, ab, ac, m);
          quad(ab, bb, m, bd);
          quad(ac, m, c, cd);
          quad(m, bd, cd, d);
        } else quad(a, bb, c, d);
      }
      lods.unshift([f0, ni - f0]);
    } else lods.unshift(lods[0]);
    chunks.push({ b, lods, r0, r1 });
  }
  //
  const heapK = new Float32Array(N).fill(-1),
    gone = new Float32Array(N),
    sink = new Float32Array(N),
    FV = [],
    FI = [],
    Rn = rng(seed + 77),
    SP = [],
    sch = [],
    fallInfo = [];
  const ci_ = (i) => clamp(Math.round(i), 0, NX - 1),
    rj = (j) => clamp(Math.round(j), 0, NZ - 1),
    cellOf = (x) => (x + W / 2) / dx - 0.5;
  const lvAt = (i, j) => C.level[rj(j)] + C.dl[rj(j) * NX + ci_(i)];
  const bil2 = (arr, i, j) => {
    const a = clamp(i, 0, NX - 1.001),
      b = clamp(j, 0, NZ - 1.001),
      i0 = a | 0,
      j0 = b | 0,
      k = j0 * NX + i0;
    return mix(mix(arr[k], arr[k + 1], a - i0), mix(arr[k + NX], arr[k + NX + 1], a - i0), b - j0);
  };
  const bedB = (x, s) => bil2(C.bed, cellOf(x), s / dx - 0.5);
  //
  const over = (arr, r) => {
    const m = Float64Array.from(arr, (_, i) => {
      let v = -1e9;
      for (let q = -r; q <= r; q++) v = Math.max(v, arr[clamp(i + q, 0, arr.length - 1)]);
      return v;
    });
    return smooth1(smooth1(m, r >> 1), r >> 1);
  };
  for (const f of C.falls) {
    const F_ = f.fit;
    if (!F_) continue;
    const { ja, jEnd, yTop, yBot, i0, i1, crest } = F_,
      Hf = yTop - yBot,
      landings = [];
    const [mx, mz] = world(A((i0 + i1) / 2), Z(f.a)),
      [bx, bz] = world(A((i0 + i1) / 2), Z(f.b)),
      width = (i1 - i0) * dx;
    fallInfo.push({
      top: [mx, yTop, mz],
      foot: [bx, yBot, bz],
      dir: [fr[4 * f.a + 2], fr[4 * f.a + 3]],
      drop: Hf,
      width,
    });
    const spans = [];
    let st0 = -1;
    const up = Math.round(1.5 / dx);
    for (let i = i0; i <= i1 + 1; i++) {
      const jc = clamp(Math.round(crest[clamp(i, 0, NX - 1)]), 4, NZ - 4),
        jt = Math.max(1, jc - up);
      let open = i <= i1 && (D.wet[(jt - 1) * NX + i] > 0 || D.wet[(jt - 3) * NX + i] > 0);
      for (let q = jt - 2; open && q <= jc + Math.round(0.6 / dx); q++)
        if (C.bed[q * NX + i] > yTop + 0.1) open = false;
      if (open && C.bed[clamp(jc + Math.round(clamp(Hf, 3, 8) / dx), 0, NZ - 1) * NX + i] > yTop - 0.5 * Hf)
        open = false;
      if (open && st0 < 0) st0 = i;
      if (!open && st0 >= 0) {
        if ((i - st0) * dx > 1.2) spans.push([A(st0), A(i - 1), st0, i - 1]);
        st0 = -1;
      }
    }
    //
    if (!f.ramp)
      for (let q = 0; q < spans.length; q++) {
        let [, , p0, p1] = spans[q];
        const o0 = p0,
          o1 = p1;
        const bank = (i) => C.bed[clamp(Math.round(crest[i] + 6 / dx), 0, NZ - 1) * NX + i] > yBot + 1.5;
        while ((p1 - p0) * dx > 2.5 && bank(p0) && (p0 - o0) * dx < 2.2) p0++;
        while ((p1 - p0) * dx > 2.5 && bank(p1) && (o1 - p1) * dx < 2.2) p1--;
        spans[q] = [A(p0), A(p1), p0, p1];
      }
    if (!spans.length) spans.push([A(i0) + 0.3, A(i1) - 0.3, i0, i1]);
    //
    if (!f.ramp) {
      const sLo = Math.min(...spans.map((s) => s[0])),
        sHi = Math.max(...spans.map((s) => s[1]));
      for (let i = 0; i < NX; i++) {
        const out = Math.max(sLo - A(i), A(i) - sHi);
        if (out < 0.6) continue;
        const jc = rj(crest[i]);
        for (let j = Math.max(4, jc - Math.round(8 / dx)); j <= Math.min(NZ - 5, jc + 5); j++) {
          const k = j * NX + i;
          if (cut[k] || Y[k] < yTop - 1) continue;
          const lim_ = (jc - j) * dx - (1.0 + 1.2 * (out - 0.6));
          gone[k] = Math.max(gone[k], 10 - lim_);
        }
      }
    }
    const U0s = clamp(2.3 + 0.14 * Hf, 2.5, 3.4);
    const flowOf = ([, , ia, ib]) => {
      let q = 0;
      for (let i = ia; i <= ib; i++) {
        const k = clamp(Math.round(crest[i]) - up - 1, 0, NZ - 1) * NX + i;
        q += Math.max(0, D.v[k]) * Math.min(D.h[k], 2.5);
      }
      return q;
    };
    const flows = spans.map(flowOf),
      fmax = Math.max(...flows, 0.1);
    for (const span of spans) {
      const [sl, sr, ia, ib] = span,
        spanBias = spans.length > 1 ? 0.5 * (flowOf(span) / fmax - 0.8) : 0;
      const tuck = f.ramp ? 1.0 : clamp((sr - sl) * 0.2 + 0.4, 0.7, 1.0),
        sw = sr - sl + 2 * tuck,
        lft = sl - tuck,
        feath = clamp((sr - sl) * 0.3 + 0.8, 1.3, 3.0);
      //
      const depR = new Float64Array(ib - ia + 1);
      for (let i = ia; i <= ib; i++) {
        const j = clamp(Math.round(crest[i]) - up, 1, NZ - 1);
        depR[i - ia] = yTop - C.bed[j * NX + i];
      }
      const depS = smooth1(depR, 2),
        depAt = (x) => depS[clamp(Math.round(cellOf(x)), ia, ib) - ia];
      let dm = 0,
        dmax = -1e9,
        dmin = 1e9;
      for (const d of depS) {
        dm += d / depS.length;
        dmax = Math.max(dmax, d);
        dmin = Math.min(dmin, d);
      }
      dmin = Math.max(dmin, dm - 0.8);
      const real = ss(0.3, 1.0, dmax - dmin);
      const nT = clamp(Math.round((sr - sl) / 3.6), 1, 5),
        tongues = [];
      let heavy = Math.floor(Rn() * nT);
      if (real > 0.5 && nT > 1) heavy = clamp(Math.floor(((A(ia + depS.indexOf(dmax)) - lft) / sw) * nT), 0, nT - 1);
      for (let g = 0; g < nT; g++)
        tongues.push({
          c: lft + (sw * (g + 0.5 + (Rn() - 0.5) * 0.4)) / nT,
          w: (sw / nT) * (nT === 1 ? 0.4 : 0.28 + 0.2 * Rn()),
          h: g === heavy ? 1 : 0.4 + 0.5 * Rn(),
        });
      const ph = Rn() * 60;
      const weight = (x) => {
        let e = 0;
        for (const T_ of tongues) e = Math.max(e, T_.h * Math.exp(-(((x - T_.c) / T_.w) ** 2)));
        return sat(
          0.25 +
            0.8 * mix(e, sat((depAt(x) - dmin) / (dmax - dmin + 1e-3)), 0.6 * real) +
            spanBias +
            0.16 * (vnoise(x / 1.4, ph, seed) - 0.5),
        );
      };
      const nc = clamp(Math.round(sw / 0.3), 8, 72),
        cs_ = sw / nc;
      const xs = [],
        wts = [],
        cr0 = [];
      for (let c = 0; c <= nc; c++) {
        const x = lft + (sw * c) / nc,
          e = Math.min(x - lft, lft + sw - x);
        xs.push(x);
        wts.push(weight(x) * (0.4 + 0.6 * ss(0.3, feath, e)));
        cr0.push(Z(crest[clamp(Math.round(cellOf(x)), ia, ib)]));
      }
      const r1 = Math.max(1, Math.round(1.0 / cs_)),
        crs = smooth1(smooth1(cr0, r1), r1),
        wtS = smooth1(wts, 1);
      const pre = 6,
        post = f.ramp ? 44 : 30,
        nR = pre + post;
      //
      const inset = Math.min(0.6, (ib - ia) * dx * 0.25),
        rock = (x, s) => bedB(clamp(x, A(ia) + inset, A(ib) - inset), s);
      const hMax = Hf + 0.8,
        h0 = 0.12; //
      const throwAt = (h, U) => U * (Math.sqrt((2 * (h + h0)) / 9.81) - Math.sqrt((2 * h0) / 9.81));
      const tAt = (h) => Math.sqrt((2 * (Math.max(h, 0) + h0)) / 9.81) - Math.sqrt((2 * h0) / 9.81);
      const Us = Array.from(wtS, (w) => U0s * (0.7 + 0.65 * w));
      let paths;
      const hs = Array.from({ length: post }, (_, n) => hMax * (n / (post - 1)) ** 1.5);
      if (!f.ramp) {
        //
        const need = xs.map((x, c) => {
          let s0 = crs[c] - 0.9 - 0.3 * wtS[c];
          for (let s = crs[c] - 1.5; s < crs[c] + 8; s += dx * 0.5) {
            const h = yTop - Math.max(rock(x, s), rock(x - 0.5, s), rock(x + 0.5, s));
            if (h > Hf - 1.0) break;
            s0 = Math.max(s0, s - (h < 0.1 ? 0.7 : throwAt(h - 0.1, Us[c]) - 0.5));
          }
          return Math.min(s0, crs[c] + 3);
        });
        const mid_ = need.slice().sort((x, y) => x - y)[nc >> 1],
          base = over(
            need.map((v) => Math.min(v, mid_ + 1.2)),
            r1 + 1,
          );
        paths = xs.map((x, c) => hs.map((h) => ({ s: base[c] + throwAt(h, Us[c]), h, t: tAt(h) })));
      } else {
        //
        const raw_ = xs.map((x, c) => {
          const o = [];
          let s = crs[c] - 1.0,
            h = 0,
            vh = 0.5,
            vs = Us[c],
            t = 0;
          o.push({ s, h, t });
          for (let n = 0; n < 600 && h < hMax && s < Z(f.b) + 25; n++) {
            const dt = 0.04;
            vh = Math.min(vh + 9.81 * dt, 12);
            vs = clamp(vs + 2 * dt, 2.5, 6);
            s += vs * dt;
            h += vh * dt;
            t += dt;
            const lim = yTop - rock(x, s) - 0.35 - 0.3 * wtS[c];
            if (lim < h && h < Hf - 0.5) {
              const nl = Math.max(0, lim);
              vh = Math.max(1, (nl - o[o.length - 1].h) / dt);
              h = Math.max(o[o.length - 1].h + 0.01, Math.min(h, nl));
            }
            o.push({ s, h, t });
          }
          return o;
        });
        const tot = Math.max(...raw_.map((o) => o[o.length - 1].t));
        paths = raw_.map((o) =>
          Array.from({ length: post }, (_, n) => {
            const fi = (n / (post - 1)) * (o.length - 1),
              a0 = Math.min(o.length - 2, fi | 0),
              r = fi - a0,
              P0 = o[a0],
              P1 = o[a0 + 1];
            return { s: mix(P0.s, P1.s, r), h: mix(P0.h, P1.h, r), t: (n / (post - 1)) * tot };
          }),
        );
        for (let it = 0; it < 10; it++)
          for (let n = 0; n < post; n++)
            for (let c = 0; c <= nc; c++)
              for (const key of ['s', 'h'])
                paths[c][n][key] =
                  0.5 * paths[c][n][key] +
                  0.25 * (paths[Math.max(0, c - 1)][n][key] + paths[Math.min(nc, c + 1)][n][key]);
      }
      //
      const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
        nz3 = (a) => {
          const l = Math.hypot(...a) || 1;
          return a.map((v) => v / l);
        };
      const cols = xs.map((x, c) => {
        const e = Math.min(x - lft, lft + sw - x),
          sg = x < lft + sw / 2 ? -1 : 1,
          ii = clamp(cellOf(x), ia, ib),
          s0 = paths[c][0].s,
          rows = [];
        const yc = yTop + 0.06 + 0.1 * wtS[c];
        const yt = clamp(bil2(Y, ii, (s0 - 3) / dx - 0.5), yTop - 0.25, yTop + 0.3);
        for (let n = 0; n < pre; n++) {
          const l = 3.0 * (1 - n / pre);
          rows.push({ s: s0 - l, y: mix(yc, yt + 0.08, ss(0, 2.5, l)), t: -l / U0s, u: -l });
        }
        for (const p of paths[c]) rows.push({ s: p.s, y: yc - p.h, t: p.t, u: Math.min(1.1, p.h / Math.max(Hf, 1)) });
        return { x, rows, g: wtS[c], cs: sg * sat(1 - e / feath), flare: (x - (lft + sw / 2)) / Math.max(sw, 2) };
      });
      //
      if (!f.ramp)
        for (let i = 0; i < NX; i++) {
          const inw = Math.min(A(i) - lft, lft + sw - A(i));
          if (inw < -8) continue;
          if (spans.some(([p, q, p0]) => p0 !== ia && Math.min(A(i) - p, q - A(i)) > inw)) continue;
          const s0 = paths[clamp(Math.round((A(i) - lft) / cs_), 0, nc)][0].s,
            stop = s0 - 1.2 * ss(feath * 0.9, -2.5, inw) + 0.3;
          for (let j = rj((s0 - 5) / dx); j <= rj(crest[i] + 5); j++)
            gone[j * NX + i] = Math.max(gone[j * NX + i], Z(j) - stop + 10);
        }
      for (let i = Math.max(0, ia - 4); i <= Math.min(NX - 1, ib + 4); i++) {
        const c = clamp(Math.round((A(i) - lft) / cs_), 0, nc),
          s0 = paths[c][0].s;
        for (let j = rj((s0 - 2.5) / dx); j <= rj(crest[i] + 2 / dx); j++) {
          const k = j * NX + i;
          if (cut[k] || f.ramp || Y[k] < yTop - 1.5) break;
          const s = Z(j);
          sink[k] = Math.max(
            sink[k],
            0.1 * ss(s0 - 2.4, s0 - 1.0, s) + Math.min(0.3, Math.max(0, Y[k] - yTop) * ss(s0 - 2.4, s0 - 1.0, s)),
          );
        }
      }
      const P3 = cols.map((C_) =>
        C_.rows.map((r) => {
          const uu = sat(r.u),
            [wx, wz] = world(C_.x + C_.flare * clamp(sw * 0.25, 1.5, 2.6) * (0.3 * uu + 0.7 * uu * uu), r.s);
          return [wx, r.y, wz];
        }),
      );
      const fd = wdir(0, 1, f.a);
      //
      const strip = (grid, seedv, spd0) => {
        const base = FV.length / 20,
          nr = grid.length,
          nw = grid[0].length;
        for (let n = 0; n < nr; n++)
          for (let c = 0; c < nw; c++) {
            const q = grid[n][c],
              r = q.r;
            const Tg = nz3(sub3(grid[Math.min(nr - 1, n + 1)][c].p, grid[Math.max(0, n - 1)][c].p)),
              Sd = nz3(sub3(grid[n][Math.min(nw - 1, c + 1)].p, grid[n][Math.max(0, c - 1)].p));
            const Nn = nz3([
              Tg[1] * Sd[2] - Tg[2] * Sd[1],
              Tg[2] * Sd[0] - Tg[0] * Sd[2],
              Tg[0] * Sd[1] - Tg[1] * Sd[0],
            ]);
            const spd = Math.min(11, Math.hypot(spd0, 9.81 * Math.max(0, r.t)));
            FV.push(
              q.p[0],
              q.p[1],
              q.p[2],
              r.u,
              Nn[0],
              Nn[1],
              Nn[2],
              seedv,
              q.x,
              r.t,
              Tg[0] * spd,
              Tg[1] * spd,
              Tg[2] * spd,
              q.m,
              q.g,
              clamp(r.s / dx, 0, NZ - 1) / NZ,
              ...q.e,
            );
            if (n && c) {
              const v4 = base + n * nw + c,
                v0 = v4 - nw - 1;
              FI.push(v0, v0 + nw, v0 + 1, v0 + 1, v0 + nw, v4);
            }
          }
      };
      const rowsIdx = Array.from({ length: nR }, (_, n) => n),
        colsIdx = Array.from({ length: nc + 1 }, (_, c) => c);
      if (f.ramp)
        strip(
          rowsIdx.map((n) =>
            colsIdx.map((c) => ({
              p: P3[c][n],
              x: cols[c].x,
              r: cols[c].rows[n],
              m: cols[c].cs,
              g: cols[c].g,
              e: [0, 0, 0, 1],
            })),
          ),
          ph,
          U0s,
        );
      else {
        //
        //
        const cuts = [];
        //
        let dom = 0;
        {
          const L0_ = sl - 0.2,
            R0_ = sr + 0.2,
            T_ = R0_ - L0_;
          let dc = mix(L0_, R0_, 0.35 + 0.3 * Rn());
          if (real > 0.5) dc = mix(dc, A(ia + depS.indexOf(dmax)), 0.7);
          const dw = clamp(T_ * 0.42 + 0.5, Math.min(T_ * 0.6, 2.5), Math.min(T_ * 0.6, 4.2));
          dc = mix(dc, mix(L0_, R0_, C.falls.indexOf(f) % 2 ? 0.3 : 0.7), 0.7);
          dc = clamp(dc, L0_ + dw / 2 + Math.min(1.2, T_ * 0.12), R0_ - dw / 2 - Math.min(1.2, T_ * 0.12));
          dom = dc;
          const a0 = dc - dw / 2,
            a1 = dc + dw / 2;
          cuts.push(L0_);
          for (let a = L0_; a0 - a > 2.6 && cuts.length < 6;) {
            a += 1.0 + 1.0 * Rn();
            cuts.push(a);
          }
          if (a0 - L0_ > 0.8) cuts.push(a0);
          if (R0_ - a1 > 0.8) {
            cuts.push(a1);
            for (let a = a1; R0_ - a > 2.6 && cuts.length < 12;) {
              a += 1.0 + 1.0 * Rn();
              cuts.push(a);
            }
          }
          cuts.push(R0_);
        }
        const scale = clamp(Hf / 5, 0.6, 1.5) * clamp((sr - sl) / 4, 0.6, 1);
        const swing = (Rn() - 0.5) * 0.4;
        const ropes = cuts.slice(1).map((b, k) => {
          const c = (cuts[k] + b) / 2,
            hw = (b - cuts[k]) / 2,
            last = k === cuts.length - 2;
          return {
            c,
            hw,
            w: clamp(0.2 + 0.35 * Rn() + 0.2 * (weight(c) - 0.5), 0.2, 0.55),
            dom: Math.abs(c - dom) < hw + 0.01,
            first: k === 0,
            last,
            ph: Rn() * 50,
            jit: Rn() - 0.5,
            lean: swing + (Rn() - 0.5) * 0.5 + ((c - (sl + sr) / 2) / Math.max(sr - sl, 2)) * 0.8,
            pinch: 0.25 + 0.2 * Rn(),
            inset: 0.2 + 0.5 * Rn(),
            gapL: 0,
            gapR: 0,
            skew: (Rn() - 0.5) * 0.7,
            lobes: Rn() < 0.5 ? 2 : 1,
          };
        });
        const heavyR = ropes.find((r) => r.dom) || ropes.reduce((a, b) => (b.hw > a.hw ? b : a));
        heavyR.w = spans.length > 1 && spanBias < -0.05 ? 0.4 : 1.0;
        heavyR.pinch = 0.04;
        heavyR.lobes = 2;
        heavyR.lean *= 0.5;
        for (const R_ of ropes) if (R_ !== heavyR) R_.lean = swing + (R_.c < heavyR.c ? -1 : 1) * (0.4 + 0.8 * Rn());
        for (const R_ of ropes) {
          R_.throw = clamp((R_.w - 0.55) * 1.4 + R_.jit * 0.5, -0.45, 0.8) * scale;
          R_.thick =
            clamp(R_.hw * (0.6 + 0.4 * R_.w), 0.45, 1.4) * clamp(Hf / 4.5, 0.6, 1.3) * (R_ === heavyR ? 1.3 : 0.8);
        }
        heavyR.throw += 1.4 * scale;
        const fallMain = heavyR.w > 0.8;
        const nDry = Math.floor((ropes.length - 1) * 0.5 + 0.2);
        for (const R_ of ropes
          .filter((r) => r !== heavyR && !r.first && !r.last)
          .sort((a, b) => a.w - b.w)
          .slice(0, nDry))
          R_.dry = true;
        for (const R_ of ropes) {
          R_.hump = R_ === heavyR ? (fallMain ? 1.0 : 0.6) : 0.1 + 0.8 * Rn();
          R_.push = R_ === heavyR ? 1.2 : Rn() * 1.6;
        }
        for (let k = 1; k < ropes.length; k++) {
          const A_ = ropes[k - 1],
            B_ = ropes[k];
          A_.gapR = B_.gapL = A_ === heavyR || B_ === heavyR || Rn() < 0.5 ? 0.9 + 0.1 * Rn() : 0.3;
          if (A_.dry || B_.dry || !fallMain) A_.gapR = B_.gapL = 1;
          if (A_.gapR < 0.5) {
            B_.lean = mix(B_.lean, A_.lean, 0.6);
            B_.throw = mix(B_.throw, A_.throw, 0.5);
          } else {
            A_.lean -= 0.05;
            B_.lean = Math.max(B_.lean, A_.lean) + 0.15 + 0.15 * Rn();
          }
        }
        const onSheet = (x, n) => {
          const fc = clamp((x - lft) / cs_, 0, nc - 1e-6),
            c = fc | 0,
            t = fc - c,
            a = cols[c].rows[n],
            b = cols[c + 1].rows[n];
          return {
            s: mix(a.s, b.s, t),
            y: mix(a.y, b.y, t),
            t: mix(a.t, b.t, t),
            u: mix(a.u, b.u, t),
            g: mix(wtS[c], wtS[c + 1], t),
          };
        };
        //
        for (const R_ of ropes) {
          const big = R_ === heavyR ? 1 : 0,
            bursts = R_.dry ? 0 : (big ? (fallMain ? 6 : 2) : 1) + (C.falls.indexOf(f) > 0 ? 1 : 0);
          for (let n = 0; n < bursts; n++) {
            const x = R_.c + (Rn() - 0.5) * R_.hw * 1.8,
              r = onSheet(x, pre),
              [wx, wz] = world(x, r.s - 2.5 * Rn() + 0.5);
            SP.push(
              wx,
              r.y - 0.15 - 0.6 * Rn(),
              wz,
              clamp(Math.round(r.s / dx), 0, NZ - 1) + Rn() * 0.99,
              fd[0] * 2.5,
              fd[1] * 2.5,
              (big ? 0.7 : 0.45) + 0.2 * Rn(),
              n % 3 === 0 ? 5 : 6,
            );
            //
            if (!R_.dry) {
              const uu = 0.15 + 0.7 * Rn(),
                r2 = onSheet(x, pre + Math.round(post * 0.8 * Math.pow(uu, 0.67))),
                [x2, z2] = world(x + R_.lean * scale * uu, r2.s + R_.throw + 0.8);
              SP.push(x2, r2.y, z2, f.b + Rn() * 0.99, fd[0] * 1.5, fd[1] * 1.5, 0.3 + 0.6 * R_.w, 6);
            }
          }
        }
        for (let q_ = ropes.length - 1; q_ >= 0; q_--) if (ropes[q_].dry) ropes.splice(q_, 1);
        for (const R_ of ropes) {
          const M_ = clamp(Math.round((R_.hw * 2) / 0.22), 10, 24);
          const raw = rowsIdx.map((n) =>
            Array.from({ length: M_ + 1 }, (_, c) => {
              const m = (c / M_) * 2 - 1,
                am = Math.abs(m),
                left = m < 0,
                outer = left ? R_.first : R_.last,
                gap = outer ? 1 : left ? R_.gapL : R_.gapR;
              const x0 = R_.c + m * (R_.hw + (outer ? tuck : 0));
              const r = onSheet(x0, n),
                u = sat(r.u),
                grow = ss(0.0, 0.6, u);
              //
              const neck = ss(0, 0.55, u) * (1 - 0.4 * ss(0.7, 1, u)),
                wan = vnoise(u * 2.4 + R_.ph, left ? 3 : 11, seed) - 0.5;
              const hw = Math.max(
                0.35,
                R_.hw * (1 - R_.pinch * gap * neck) +
                  (outer ? 0.95 * tuck - 0.35 * R_.inset * neck + 0.35 * u : 0.5 * (1 - gap)),
              );
              const x1 =
                R_.c +
                (R_.lean + 0.5 * (vnoise(u * 1.8 + R_.ph, 20, seed) - 0.5)) * u * scale +
                m * hw * (1 + 0.4 * u * u * R_.w) +
                am * wan * 1.2;
              //
              const mm = clamp(m - R_.skew * (1 - m * m), -1, 1),
                lobe = R_.lobes > 1 ? 0.22 * Math.exp(-(((mm - 0.25 * Math.sin(u * 4 + R_.ph)) / 0.22) ** 2)) : 0;
              const crown =
                  Math.sqrt(Math.max(0, 1 - 0.92 * mm * mm)) -
                  lobe +
                  0.35 * (vnoise(m * R_.hw * 1.6 + R_.ph, u * 4, seed + 3) - 0.5),
                off = R_.thick * (crown - 0.4) * ss(0, 0.45, u) + (R_.jit > 0 ? 0.03 : 0) * grow;
              const ra = onSheet(x0, Math.max(0, n - 1)),
                rb = onSheet(x0, Math.min(nR - 1, n + 1)),
                ds = rb.s - ra.s,
                dy = rb.y - ra.y,
                dl_ = Math.hypot(ds, dy) || 1;
              const lipE = Math.max(0, 1 - Math.min(x0 - lft, lft + sw - x0) / feath);
              const hp_ =
                (R_.hump * (1 - 0.6 * m * m) + 0.25 * (vnoise(x0 / 2.2 + ph, 4.5, seed + 5) - 0.3)) *
                ss(-2.5, 0, r.u < 0 ? r.u : 0.3) *
                (1 - ss(0, 0.6, u));
              return {
                ax: mix(x0, x1, Math.max(grow, 0.5 * ss(-1, 0.2, Math.min(r.u, 0.2) + (r.u >= 0 ? 0.2 : 0)) * gap)),
                as:
                  r.s + R_.push * ss(-2, 0, r.u) * scale + R_.throw * Math.sqrt(u) * ss(0, 0.35, u) - (dy / dl_) * off,
                ay: r.y + (ds / dl_) * off + hp_ * scale,
                x: mix(x0, R_.c + m * (R_.hw + (outer ? tuck : 0)), grow),
                r,
                m: lipE,
                g: sat(mix(r.g, R_.w, 0.6 + 0.4 * grow)),
                e: [m, outer ? 1 : gap, 1, Math.max(grow, 0.45 * ss(-1.2, 0.0, r.u))],
              };
            }),
          );
          //
          let land0 = pre;
          while (land0 < nR - 4 && raw[land0][M_ >> 1].r.u < 1) land0++;
          const foot = raw[land0],
            fs = foot[M_ >> 1].as,
            openAt = (x) => Math.max(bedB(x, fs + 0.6), bedB(x, fs + 1.5)) < yBot + 0.6;
          let oc = foot[M_ >> 1].ax,
            found = openAt(oc);
          for (let e = 0.3; !found && e < 4; e += 0.3)
            for (const sg of R_.c < (sl + sr) / 2 ? [1, -1] : [-1, 1])
              if (!found && openAt(oc + sg * e)) {
                oc += sg * e;
                found = true;
              }
          if (found) {
            let lo = oc,
              hi = oc;
            while (lo > foot[0].ax - 0.5 && openAt(lo - 0.3)) lo -= 0.3;
            while (hi < foot[M_].ax + 0.5 && openAt(hi + 0.3)) hi += 0.3;
            let x0_ = Math.max(foot[0].ax, lo - 0.3),
              x1_ = Math.min(foot[M_].ax, hi + 0.3);
            if (x1_ - x0_ < 1.2) {
              const cc = clamp((x0_ + x1_) / 2, lo + 0.5, Math.max(lo + 0.5, hi - 0.5));
              x0_ = cc - 0.6;
              x1_ = cc + 0.6;
            }
            const w0 = foot[M_].ax - foot[0].ax,
              sc_ = clamp((x1_ - x0_) / w0, 0.65, 1),
              mid0 = (foot[0].ax + foot[M_].ax) / 2,
              mv = clamp((x0_ + x1_) / 2 - mid0, -0.8, 0.8);
            const dxs = foot.map((q) => mv + (q.ax - mid0) * (sc_ - 1));
            for (let n = pre; n < nR; n++)
              for (let c = 0; c <= M_; c++) raw[n][c].ax += dxs[c] * ss(0.1, 0.95, sat(raw[n][c].r.u));
          }
          const push = raw.map((row) => row.map(() => 0)),
            acr = Array(M_ + 1).fill(0);
          for (let c = 0; c <= M_; c++)
            for (let n = pre + 2; n < nR; n++) {
              const q = raw[n][c],
                cm = raw[n][clamp(c, M_ >> 2, M_ - (M_ >> 2))];
              if (q.ay < yBot + 0.4) {
                push[n][c] = push[n - 1][c];
                continue;
              }
              let e = Math.max(0, acr[c] - 0.1);
              while (e < 1.4 && bedB(cm.ax, q.as + e) > q.ay - 0.2) e += 0.2;
              acr[c] = e;
              push[n][c] = e * ss(0.05, 0.4, sat(q.r.u));
            }
          for (let it = 0; it < 4; it++)
            for (let n = pre + 1; n < nR; n++)
              for (let c = 0; c <= M_; c++)
                push[n][c] =
                  0.4 * push[n][c] +
                  0.15 *
                    (push[n][Math.max(0, c - 1)] +
                      push[n][Math.min(M_, c + 1)] +
                      push[n - 1][c] +
                      push[Math.min(nR - 1, n + 1)][c]);
          const lq = raw[land0 + 2][M_ >> 1];
          R_.land = [lq.ax, lq.as + push[land0 + 2][M_ >> 1], mix(R_.hw, lq.ax - raw[land0 + 2][1].ax, 0.7)];
          const grid = raw.map((row, n) =>
            row.map((q, c) => {
              const [wx, wz] = world(q.ax, q.as + push[n][c]);
              q.p = [wx, q.ay, wz];
              return q;
            }),
          );
          strip(grid, R_.ph, U0s);
        }
        //
        for (const R_ of ropes) {
          const [la, ls, lw] = R_.land,
            n_ = Math.max(2, Math.round((lw * 2) / 0.6));
          for (let q = 0; q < n_; q++) {
            const m = ((q + 0.5) / n_) * 2 - 1,
              core = 1 - 0.6 * m * m,
              a = la + m * lw,
              s = ls + R_.thick * 0.3 * core;
            landings.push([a, s, 0.5 + 1.3 * R_.w * core, (0.35 + 0.75 * R_.w) * (0.7 + 0.3 * core)]);
            const [x, z] = world(a, s),
              str = sat((0.45 + Hf / 12) * (0.4 + 0.65 * R_.w) * (0.6 + 0.4 * core)),
              nsp = Math.round(3 + 7 * R_.w * core);
            for (let p_ = 0; p_ < nsp; p_++) {
              const kind =
                  (p_ === 0 && R_.w > 0.5) || (p_ === 5 && R_.w > 0.7) || (p_ === 2 && core > 0.7 && R_.w > 0.7)
                    ? 5
                    : p_ === 1 && q % 2 === 0 && R_.w > 0.7
                      ? 3
                      : p_ > 5 && R_.w > 0.7
                        ? 6
                        : 4,
                push =
                  kind === 5
                    ? 1.2 + (1 + 3 * R_.w) * Rn() * Rn() + 2.0 * vnoise(a / 4, f.b, seed)
                    : kind === 3
                      ? 0.5 + 3 * Rn()
                      : 0.3 + 1.8 * Rn();
              SP.push(
                x + (Rn() - 0.5) * 0.7 + fd[0] * push,
                yBot,
                z + (Rn() - 0.5) * 0.7 + fd[1] * push,
                Rn() * 0.99 + f.b,
                fd[0] * 4,
                fd[1] * 4,
                str,
                kind,
              );
            }
          }
        }
      }
      let land = post - 1;
      while (land > 1 && hs[land] > Hf) land--;
      land = f.ramp ? nR - 3 : pre + land;
      const every = Math.max(1, Math.round(0.6 / cs_));
      if (f.ramp)
        for (let c = 1; c <= nc - 1; c += every) {
          const C_ = cols[c];
          if (Math.abs(C_.cs) > 0.75) continue;
          const r = C_.rows[land],
            e = P3[c][land];
          landings.push([C_.x + C_.flare * clamp(sw * 0.25, 1.5, 2.6), r.s, 0.4 + 1.2 * C_.g, 0.55 + 0.45 * C_.g]);
          const nsp = Math.round(3 + 8 * C_.g);
          for (let q = 0; q < nsp; q++) {
            const push = q === 1 ? 1.0 : q === 2 ? 0.5 : 0.4 + 1.0 * Rn();
            SP.push(
              e[0] + (Rn() - 0.5) * 0.8 + fd[0] * push,
              yBot,
              e[2] + (Rn() - 0.5) * 0.8 + fd[1] * push,
              Rn() * 0.99 + f.b,
              fd[0] * 4,
              fd[1] * 4,
              sat((0.45 + Hf / 12) * (0.55 + 0.5 * C_.g)),
              q === 0 && C_.g > 0.5 ? 3 : q === 1 || (q === 2 && c % (2 * every) === 1) ? 5 : 4,
            );
          }
        }
    }
    //
    if (landings.length && !f.ramp) {
      const j1 = Math.min(NZ - 2, f.b + Math.round(14 / dx)),
        nz_ = j1 - f.a,
        E = new Float32Array(nz_ * NX),
        Wt = new Float32Array(nz_ * NX).fill(1);
      for (let q = 0; q < nz_; q++)
        for (let i = 0; i < NX; i++) {
          const k = (f.a + q) * NX + i,
            a = A(i),
            z = Z(f.a + q);
          if (D.ext[k] >= 99) continue;
          let e = 0;
          for (const [la, ls, lw, lg] of landings) {
            const dxx = a - la;
            if (Math.abs(dxx) > 9) continue;
            const dz = Math.max(z - ls - 0.5, 0),
              rr = lw * 0.9 + 1.2 + dz * 0.4;
            e = Math.max(e, lg * Math.exp((-dxx * dxx) / (rr * rr)) * (1 - 0.6 * ss(2, 10, dz)));
          }
          E[q * NX + i] =
            L1[4 * k + 2] *
            mix(
              mix(0.0, 1.2, ss(0.5, 1.0, e * (0.4 + 1.2 * vnoise(a / 4.5, z / 3, seed + 8)))),
              1,
              ss(nz_ - 6, nz_ - 1, q),
            );
        }
      for (let k = 0; k < E.length; k++) Wt[k] = D.ext[f.a * NX + k] < 99 ? 1 : 0;
      const E2 = blur(E, NX, nz_, 1, 1, Wt),
        E3 = blur(Float32Array.from(E2), NX, nz_, 2, 2, Wt, 2);
      for (let q = 0; q < nz_; q++)
        for (let i = 0; i < NX; i++) {
          const j = f.a + q,
            k = j * NX + i,
            fade = ss(0, 8 / dx, (j - crest[i]) * dx);
          if (j < crest[i]) continue;
          L1[4 * k + 2] = E2[q * NX + i];
          L2[4 * k + 1] *= mix(0.4 + 0.6 * sat(E3[q * NX + i]), 1, ss(nz_ - 6, nz_ - 1, q));
          L1[4 * k] *= fade;
          L1[4 * k + 1] *= fade;
          L0[4 * k + 3] *= fade;
          let near = 1e9;
          for (const l of landings) if (Math.abs(l[0] - A(i)) < 3) near = Math.min(near, Z(j) - l[1]);
          heapK[k] = mix(
            E3[q * NX + i] * 0.85 * (D.ext[k] > 1 ? 0 : 1) * ss(-0.3, 2.0, near === 1e9 ? 0 : near),
            disp[k],
            ss(nz_ - 8, nz_ - 1, q),
          );
        }
    }
  }
  if (C.falls.length)
    for (let v = 0; v < nv; v++) {
      const o = v * ST,
        i = V[o + 4] * NX - 0.5,
        j = V[o + 5] * NZ - 0.5,
        d = bil2(sink, i, j);
      if (d > 0.001) {
        V[o + 1] -= d;
        V[o + 3] *= sat(1 - d * 8);
      }
      const kk = rj(j) * NX + ci_(i);
      if (gone[kk] > 0 && !cut[kk]) {
        V[o + 10] *= ss(10.7, 9.8, gone[kk]);
        if (gone[kk] > 10.3) V[o + 1] -= 0.25;
      }
    }
  if (C.falls.length)
    for (let v = 0; v < nv; v++) {
      const o = v * ST,
        i = V[o + 4] * NX - 0.5,
        j = V[o + 5] * NZ - 0.5;
      if (heapK[rj(j) * NX + ci_(i)] >= 0) V[o + 3] = ss(0.15, 0.85, Math.max(0, bil2(heapK, i, j)));
    }
  //
  const emis = D.emis.slice();
  for (const e of emis) {
    const j = clamp(Math.floor(e.z / dx), 0, NZ - 1),
      [x, z] = world(e.x, e.z),
      [vx, vz] = wdir(e.vx, e.vz, j);
    const n = e.kind === 2 ? 2 : 2 + Math.round(4 * e.s);
    for (let t = 0; t < n; t++)
      SP.push(
        x + (Rn() - 0.5) * 1.1,
        e.y,
        z + (Rn() - 0.5) * 1.1,
        j + Rn() * 0.99,
        vx,
        vz,
        Math.min(1, e.s * 1.4 + 0.1),
        e.kind === 1 && t === 0 && e.s > 0.85 ? 3 : e.kind,
      );
  }
  for (let s0 = 0; s0 < SP.length / 8; s0 += 128) {
    const n = Math.min(128, SP.length / 8 - s0),
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let q = s0; q < s0 + n; q++)
      for (let t = 0; t < 3; t++) {
        b[t] = Math.min(b[t], SP[8 * q + t] - 6);
        b[t + 3] = Math.max(b[t + 3], SP[8 * q + t] + 6);
      }
    let far = false;
    for (let q = s0; q < s0 + n; q++)
      if (SP[8 * q + 7] > 2.5) {
        far = true;
        break;
      }
    sch.push({ s: s0, n, b, far });
  }
  //
  let gx0 = 1e9,
    gz0 = 1e9,
    gx1 = -1e9,
    gz1 = -1e9;
  for (let j = 0; j < NZ; j++) {
    gx0 = Math.min(gx0, fr[4 * j] - W);
    gx1 = Math.max(gx1, fr[4 * j] + W);
    gz0 = Math.min(gz0, fr[4 * j + 1] - W);
    gz1 = Math.max(gz1, fr[4 * j + 1] + W);
  }
  const gc = Math.max(6, Math.max(gx1 - gx0, gz1 - gz0) / 200),
    gn = Math.ceil((gx1 - gx0) / gc),
    gm = Math.ceil((gz1 - gz0) / gc);
  const rows = new Float32Array(NZ * 8 + Math.ceil((gn * gm) / 4) * 4),
    idx = rows.subarray(NZ * 8),
    idd = new Float32Array(gn * gm).fill(1e18);
  idx.fill(-1);
  const rr = Math.ceil((W / 2 + gc) / gc);
  for (let j = 0; j < NZ; j += 4) {
    const ci = Math.floor((fr[4 * j] - gx0) / gc),
      cj = Math.floor((fr[4 * j + 1] - gz0) / gc);
    for (let b = Math.max(0, cj - rr); b <= Math.min(gm - 1, cj + rr); b++)
      for (let a = Math.max(0, ci - rr); a <= Math.min(gn - 1, ci + rr); a++) {
        const d = (gx0 + (a + 0.5) * gc - fr[4 * j]) ** 2 + (gz0 + (b + 0.5) * gc - fr[4 * j + 1]) ** 2;
        if (d < idd[b * gn + a]) {
          idd[b * gn + a] = d;
          idx[b * gn + a] = j;
        }
      }
  }
  for (let j = 0; j < NZ; j++) {
    let m = 0,
      n = 0;
    for (let i = 0; i < NX; i++)
      if (D.wet[j * NX + i]) {
        m += D.surf[j * NX + i];
        n++;
      }
    rows.set([fr[4 * j], fr[4 * j + 1], fr[4 * j + 2], fr[4 * j + 3], C.level[j] + (n ? m / n : 0), 0, 0, 0], 8 * j);
  }
  //
  const cache = new Float32Array(LW * LH * 4);
  for (let b = 0; b < LH; b++) {
    const j = Math.round((b / (LH - 1)) * (NZ - 1));
    for (let a = 0; a < LW; a++) {
      const ii = clamp(((a + 0.5) / LW) * NX, C.lo[j] + 2, C.hi[j] - 2),
        [x, z] = world(A(ii), Z(j));
      cache.set([x, rows[8 * j + 4], z, 0], 4 * (b * LW + a));
    }
  }
  //
  const stations = [];
  for (let q = 0; q < STATIONS; q++) {
    const j = Math.floor(((q + 0.5) / STATIONS) * NZ),
      i = (C.lo[j] + C.hi[j]) / 2,
      [x, z] = world(A(i), Z(j));
    stations.push([x, C.level[j] + 0.4, z]);
  }
  let wsum = 0,
    wn = 0;
  for (let k = 0; k < N; k++)
    if (D.wet[k]) {
      wsum += Math.max(D.white[k], 0.9 * D.contact[k]);
      wn++;
    }
  const extra = new Float32Array(N * 4),
    grad = new Float32Array(N * 2),
    vel = new Float32Array(N * 2),
    white = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    extra[4 * k] = L0[4 * k + 2];
    extra[4 * k + 1] = L2[4 * k + 1];
    extra[4 * k + 2] = L2[4 * k];
    extra[4 * k + 3] = L1[4 * k + 3];
    grad[2 * k] = L1[4 * k];
    grad[2 * k + 1] = L1[4 * k + 1];
    vel[2 * k] = L0[4 * k];
    vel[2 * k + 1] = L0[4 * k + 1];
    white[k] = Math.max(L1[4 * k + 2], 0.9 * L[4][4 * k]);
  }
  return {
    cache,
    rows,
    layers: L.map(toHalf),
    V: V.slice(0, nv * ST),
    I: I.slice(0, ni),
    lookup: [gx0, gz0, gc, gn, gm],
    chunks: chunks.map(({ b, lods, r0, r1 }) => ({
      b,
      lods,
      tall: C.falls.some((f) => f.b + 60 > r0 && f.a - 20 < r1),
      v0: r0 / NZ,
      v1: r1 / NZ,
    })),
    FV: Float32Array.from(FV),
    FI: Uint32Array.from(FI),
    falls: fallInfo,
    spray: Float32Array.from(SP),
    sch,
    stations,
    whiteMean: wsum / Math.max(wn, 1),
    surface: Y,
    extra,
    grad,
    vel,
    white,
  };
}

//
export function bakeHorizon(st, G, sun) {
  const H = (x, z) => {
    for (const g of G) {
      if ((Math.abs(x) < g.half && Math.abs(z) < g.half) || g === G[G.length - 1]) {
        const fx = clamp(((x + g.half) / (2 * g.half)) * g.n - 0.5, 0, g.n - 1.001),
          fz = clamp(((z + g.half) / (2 * g.half)) * g.n - 0.5, 0, g.n - 1.001),
          i = fx | 0,
          j = fz | 0,
          k = j * g.n + i,
          u = fx - i,
          v = fz - j,
          h = g.h;
        return mix(mix(h[k], h[k + 1], u), mix(h[k + g.n], h[k + g.n + 1], u), v);
      }
    }
  };
  const out = new Float32Array(AZ * STATIONS * 4),
    prof = [],
    T = [];
  for (let d = 5; d < 3000; d *= 1.2) prof.push(d);
  st.forEach(([x, y, z], s) => {
    for (let a = 0; a < AZ; a++) {
      const th = ((a + 0.5) / AZ) * 2 * Math.PI,
        dx = Math.cos(th),
        dz = Math.sin(th);
      let hi = 0.01,
        ti = 0;
      for (let i = 0; i < prof.length; i++) {
        T[i] = (H(x + dx * prof[i], z + dz * prof[i]) - y) / prof[i];
        if (T[i] > hi) {
          hi = T[i];
          ti = i;
        }
      }
      let i = 0;
      const el = Math.atan(hi),
        want = Math.tan(el * 0.45);
      while (i < ti && T[i] < want) i++;
      const d = prof[i],
        px = x + dx * d,
        pz = z + dz * d,
        py = H(px, pz);
      const gx = (H(px + 3, pz) - H(px - 3, pz)) / 6,
        gz = (H(px, pz + 3) - H(px, pz - 3)) / 6;
      let lit = sat((-gx * sun[0] + sun[1] - gz * sun[2]) / Math.hypot(gx, 1, gz));
      for (let r = 8; r < 1500 && lit > 0; r *= 1.6)
        lit = Math.min(lit, sat(0.5 + (py + 2 + r * sun[1] - H(px + sun[0] * r, pz + sun[2] * r)) / (1 + r * 0.05)));
      out.set([el, d, lit, 1], 4 * (s * AZ + a));
    }
  });
  return toHalf(out);
}

//
export function farMesh(runs = []) {
  const V = [],
    I = [],
    chunks = [],
    M = 6;
  let n = 0;
  for (const rows of runs)
    for (let r0 = 0; r0 < rows.length - 1; r0 += 24) {
      const r1 = Math.min(rows.length - 1, r0 + 24),
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
        s = I.length;
      for (let r = r0; r <= r1; r++) {
        let g = 0;
        for (let q = -2; q <= 2; q++) g += rows[clamp(r + q, 0, rows.length - 1)].g / 5;
        for (let m = 0; m < M; m++, n++) {
          const p = rows[r].p.slice(3 * m, 3 * m + 3);
          V.push(
            ...p,
            ss(0.02, 0.12, g),
            [0, 0.6, 1, 1, 0.6, 0][m],
            rows[r].d,
            ((m - 2.5) * 0.4 * Math.hypot(rows[r].p[15] - rows[r].p[0], rows[r].p[17] - rows[r].p[2])) / 20,
            0,
          );
          for (let t = 0; t < 3; t++) {
            b[t] = Math.min(b[t], p[t] - 2);
            b[t + 3] = Math.max(b[t + 3], p[t] + 2);
          }
          if (r > r0 && m) I.push(n - M - 1, n - 1, n - M, n - M, n - 1, n);
        }
      }
      chunks.push({ b, l: [s, I.length - s], v0: 0, v1: 0, far: true });
    }
  return { V: Float32Array.from(V), I: Uint32Array.from(I), chunks };
}
