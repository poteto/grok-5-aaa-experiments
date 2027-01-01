//
//
//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  qrot,
  qslerp,
  qmul,
  qaxis,
  noise3,
  rng,
  reject,
} from './math.js';

/* 
                                                                                                       
                                                                                                                      
 */
function drawFolds(seg, def) {
  const { rows, cols } = def,
    N = rows * cols,
    L = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  const up = L.map(() => new Float32Array(N)),
    dn = L.map(() => new Float32Array(N));
  for (const f of def.folds) {
    const w = f.w,
      reach = Math.abs(f.slant || 0) * f.span + Math.abs(f.bow || 0) + 4 * w,
      fl = f.flip || 1,
      ly = f.layer || 0;
    for (let j = 0; j < rows; j++) {
      const s = seg.S[j];
      if (Math.abs(s - f.s) > reach) continue;
      for (let i = 0; i < cols; i++) {
        let da = (i / cols) * Math.PI * 2 + (def.a0 || 0) - f.a;
        da -= Math.PI * 2 * Math.round(da / (Math.PI * 2));
        const u = da / f.span;
        if (u <= -1 || u >= 1) continue;
        const t = (u + 1) / 2,
          e = smooth(0, f.lead ?? 0.3, t) * smooth(1, f.tail ?? 0.6, t);
        const A = f.h * e * lerp(1.1, 0.75, t);
        if (A <= 0) continue;
        const d = (s - (f.s + (f.slant || 0) * da + (f.bow || 0) * (1 - u * u))) * fl,
          ww = w * (0.6 + 0.4 * e);
        const q = d < 0 ? -d / (1.5 * ww) : d / (1.1 * ww);
        const crest = lerp(Math.exp(-q * q), Math.max(0, 1 - q / 1.9) ** 1.6, 0.25),
          crease = 0.55 * Math.exp(-(((d - 1.5 * ww) / (0.8 * ww)) ** 2));
        const k = j * cols + i;
        if (A * crest > up[ly][k]) up[ly][k] = A * crest;
        if (A * crease > dn[ly][k]) dn[ly][k] = A * crease;
      }
    }
  }
  const lim = def.lim || 0.012;
  for (let l = 0; l < 3; l++)
    for (let k = 0; k < N; k++) {
      let v = up[l][k] - dn[l][k];
      if (v > lim * 0.7) v = lim * 0.7 + lim * 0.3 * Math.tanh((v - lim * 0.7) / (lim * 0.3));
      if (v < -0.005) v = -0.005 - 0.003 * Math.tanh((-v - 0.005) / 0.003);
      L[l][k] = v;
    }
  return L;
}

/*                          */
export class Soft {
  constructor() {
    this.P = [];
    this.U = [];
    this.E = [];
    this.A = [];
    this.I = [];
    this.parts = [];
    this.segs = [];
    this.seams = [];
  }
  get n() {
    return this.P.length / 3;
  }
  /* 
                                              
                                                                          
   */
  tube(def) {
    if (this.hook) def = this.hook(def);
    const { rows, cols } = def,
      base = this.n,
      W = cols + 1;
    const seg = {
      ...def,
      base,
      W,
      off: new Float32Array(rows * cols * 3),
      fold: new Float32Array(rows * cols),
      gain: new Float32Array(rows * cols),
      S: new Float32Array(rows),
    };
    const R = rng(def.seed || 1),
      so = R() * 50;
    if (def.folds) {
      for (let j = 0; j < rows; j++) seg.S[j] = def.S ? def.S[j] : def.s0 + (def.s1 - def.s0) * (j / (rows - 1));
      seg.L = drawFolds(seg, def);
    }
    const pitch = def.pitch || 0.035;
    for (let j = 0; j < rows; j++) {
      const s = def.S ? def.S[j] : def.s0 + (def.s1 - def.s0) * (j / (rows - 1));
      seg.S[j] = s;
      for (let i = 0; i <= cols; i++) {
        const a = (i / cols) * Math.PI * 2 + (def.a0 || 0);
        //
        const cx = Math.sin(a),
          cz = Math.cos(a);
        if (i < cols) {
          const k = j * cols + i;
          const [rx, rz, ox = 0, oz = 0] = def.radius(s, a, cx, cz);
          const ex = def.expo || 1;
          let px = rx * (ex === 1 ? cx : Math.sign(cx) * Math.abs(cx) ** ex),
            pz = rz * (ex === 1 ? cz : Math.sign(cz) * Math.abs(cz) ** ex);
          seg.off[k * 3] = px + ox;
          seg.off[k * 3 + 1] = pz + oz;
          seg.off[k * 3 + 2] = def.lift ? def.lift(s, a, cx, cz) : 0;
          if (seg.L) {
            seg.fold[k] = seg.L[0][k] + seg.L[1][k] * 0.6 + seg.L[2][k] * 0.4;
            seg.gain[k] = noise3(cx * 0.8 + so + 40, s * 3, cz * 0.8);
          } else {
            //
            const w1 = noise3(cx * 1.1 + so, s * 7, cz * 1.1),
              w2 = noise3(cx * 2.3 + so, s * 16 + 9, cz * 2.3);
            const ph = (s + w1 * pitch * 0.7 + w2 * pitch * 0.15 + (def.skew || 0) * cx * pitch) / pitch;
            const f = ph - Math.floor(ph);
            //
            const crest = Math.pow(Math.sin(f * Math.PI), 0.7);
            const m = clamp(0.6 + 0.8 * noise3(cx * 1.2 + so + 20, s * 9, cz * 1.2), 0.15, 1.1);
            const big = noise3(cx * 0.9 + so + 40, s * 4, cz * 0.9);
            seg.fold[k] = (crest - 0.62) * m;
            seg.gain[k] = big;
            (seg.ph ||= new Float32Array(rows * cols))[k] = ph;
          }
        }
        this.P.push(0, 0, 0);
        this.U.push((i / cols) * def.circ, s);
        this.E.push(def.grime ? def.grime(s, a) : 0);
        const kk = j * cols + (i % cols);
        const cav = seg.L
          ? 1 + Math.min(0, seg.fold[kk]) * 60
          : 1 + Math.min(0, seg.fold[kk]) * (def.creaseAO ?? 0.35) * (def.zone ? def.zone(s) : 1);
        this.A.push(clamp((def.ao ? def.ao(s, a, cx, cz) : 1) * cav, 0, 1));
      }
    }
    //
    let cur = null;
    for (let j = 0; j < rows - 1; j++) {
      const f = def.finish ? def.finish((seg.S[j] + seg.S[j + 1]) / 2) : def.f;
      if (!cur || cur.f !== f) {
        cur = { f, zone: def.piece, start: this.I.length, count: 0 };
        this.parts.push(cur);
      }
      for (let i = 0; i < cols; i++) {
        const a = base + j * W + i,
          b = a + 1,
          c = a + W + 1,
          d = a + W;
        //
        if (def.flip) this.I.push(a, b, c, a, c, d);
        else this.I.push(a, c, b, a, d, c);
        cur.count += 6;
      }
    }
    this.seams.push(seg);
    this.segs.push(seg);
    return seg;
  }
  /*                                     */
  pose(seg, pose, O) {
    const { rows, cols, W, base, off, fold, gain, S } = seg;
    const F = (seg.F ||= {
      c: [0, 0, 0],
      x: [1, 0, 0],
      z: [0, 0, 1],
      y: [0, 1, 0],
      comp: 0,
      dir: [0, 0],
      amp: 0,
      scale: 1,
      flat: 0,
      bulge: 0,
      shift: 0,
    });
    const st = seg.prep ? seg.prep(pose, seg) : null;
    const rest = seg.rest ?? 0.003,
      depth = seg.depth ?? 0.012;
    if (seg.L) {
      const [L0, L1, L2] = seg.L,
        w1 = st.w1 ?? 0,
        w2 = st.w2 ?? 0,
        sw = seg.swell ?? 0.002;
      for (let j = 0; j < rows; j++) {
        F.comp = 0;
        F.amp = 1;
        F.scale = 1;
        F.bulge = 0;
        F.sx = 1;
        F.sz = 1;
        F.shear = 0;
        F.taut = 0;
        F.stretch = 0;
        seg.frame(pose, S[j], F, st, j);
        const [cx, cy, cz] = F.c,
          [xx, xy, xz] = F.x,
          [zx, zy, zz] = F.z,
          [yx, yy, yz] = F.y;
        const dx = F.dir[0],
          dz = F.dir[1];
        let o = (base + j * W) * 3;
        const o0 = o;
        for (let i = 0; i < cols; i++, o += 3) {
          const k = j * cols + i;
          let px = off[k * 3],
            pz = off[k * 3 + 1];
          const r = Math.sqrt(px * px + pz * pz) || 1e-6,
            side = (px * dx + pz * dz) / r;
          let d = (L0[k] + L1[k] * w1 + L2[k] * w2) * F.amp + gain[k] * sw + off[k * 3 + 2];
          d += F.bulge * (1 - Math.abs(side)) * r + F.stretch * Math.abs(side) * r;
          const rr = (r * F.scale + d) / r;
          px *= rr * F.sx;
          pz *= rr * F.sz;
          O[o] = cx + xx * px + zx * pz;
          O[o + 1] = cy + xy * px + zy * pz;
          O[o + 2] = cz + xz * px + zz * pz;
        }
        O[o] = O[o0];
        O[o + 1] = O[o0 + 1];
        O[o + 2] = O[o0 + 2];
        if (seg.post) seg.post(pose, O, o0, F, st, j);
      }
      return;
    }
    for (let j = 0; j < rows; j++) {
      F.comp = 0;
      F.amp = 1;
      F.scale = 1;
      F.bulge = 0;
      F.sx = 1;
      F.sz = 1;
      F.shear = 0;
      F.taut = 0;
      seg.frame(pose, S[j], F, st, j);
      const [cx, cy, cz] = F.c,
        [xx, xy, xz] = F.x,
        [zx, zy, zz] = F.z,
        [yx, yy, yz] = F.y;
      const dx = F.dir[0],
        dz = F.dir[1];
      let o = (base + j * W) * 3;
      const o0 = o;
      for (let i = 0; i < cols; i++, o += 3) {
        const k = j * cols + i;
        let px = off[k * 3],
          pz = off[k * 3 + 1];
        const r = Math.sqrt(px * px + pz * pz) || 1e-6,
          nx = px / r,
          nz = pz / r;
        //
        const side = nx * dx + nz * dz;
        const c = F.comp * (side > 0 ? side : 0);
        const t = F.comp * (side < 0 ? -side : 0);
        const amp = (rest * (1 - 0.7 * Math.min(1, t * 1.5)) + depth * c + depth * 0.25 * F.comp) * F.amp;
        let d = fold[k] * amp * 1.6 + gain[k] * (seg.swell ?? rest * 0.8) + off[k * 3 + 2];
        //
        d += F.bulge * (1 - Math.abs(side)) * r;
        const rr = (r * F.scale + d) / r;
        px *= rr * F.sx;
        pz *= rr * F.sz;
        const sh = F.shear ? F.shear * side * r : 0;
        O[o] = cx + xx * px + zx * pz + yx * sh;
        O[o + 1] = cy + xy * px + zy * pz + yy * sh;
        O[o + 2] = cz + xz * px + zz * pz + yz * sh;
      }
      O[o] = O[o0];
      O[o + 1] = O[o0 + 1];
      O[o + 2] = O[o0 + 2];
      if (seg.post) seg.post(pose, O, o0, F, st, j);
    }
  }
  normals(O, N) {
    N.fill(0);
    const I = this.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = O[b] - O[a],
        uy = O[b + 1] - O[a + 1],
        uz = O[b + 2] - O[a + 2],
        vx = O[c] - O[a],
        vy = O[c + 1] - O[a + 1],
        vz = O[c + 2] - O[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
    }
    for (const g of this.segs)
      for (let j = 0; j < g.rows; j++) {
        const a = (g.base + j * g.W) * 3,
          b = a + g.cols * 3;
        for (let m = 0; m < 3; m++) {
          const v = N[a + m] + N[b + m];
          N[a + m] = v;
          N[b + m] = v;
        }
      }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
  run(pose, O) {
    for (const g of this.segs) this.pose(g, pose, O);
  }
}

export function setF(F, q, c) {
  F.c = c;
  F.x = qrot(q, [1, 0, 0]);
  F.y = qrot(q, [0, 1, 0]);
  F.z = qrot(q, [0, 0, 1]);
}

/* 
                                                                                             
                                                   
 */
export function hingeChain(a, b, c, q1, q2, w) {
  const l1 = len(sub(b, a)),
    d1 = norm(sub(b, a)),
    d2 = norm(sub(c, b));
  const bend = Math.acos(clamp(dot(d1, d2), -1, 1));
  const ww = Math.min(w, l1 * 0.45) * (0.6 + 0.6 * Math.min(1, bend / 1.6));
  return { a, b, c, d1, d2, l1, q1, q2, bend, w: ww, p0: mad(b, d1, -ww), p1: mad(b, d2, ww) };
}
export function chainAt(H, s, F, q2 = H.q2) {
  const u = (s - (H.l1 - H.w)) / (2 * H.w);
  let c, t;
  if (u <= 0) {
    c = mad(H.a, H.d1, s);
    t = 0;
  } else if (u >= 1) {
    c = mad(H.b, H.d2, s - H.l1);
    t = 1;
  } else {
    const v = 1 - u;
    c = [0, 1, 2].map((k) => v * v * H.p0[k] + 2 * u * v * H.b[k] + u * u * H.p1[k]);
    t = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
  }
  setF(F, t <= 0 ? H.q1 : t >= 1 ? q2 : qslerp(H.q1, q2, t), c);
  return t;
}

/* 
                                                                                            
                                                                                              
 */
export function rootBend(at, r0, d1, q1, back, fwd, n = 4) {
  const ang = Math.acos(clamp(dot(r0, d1), -1, 1));
  let ax = cross(r0, d1);
  ax = len(ax) > 1e-5 ? norm(ax) : qrot(q1, [1, 0, 0]);
  const J = [];
  for (let i = 0; i <= n; i++) {
    const q = qaxis(ax, -ang * (1 - i / n));
    J.push({ q: qmul(q, q1), d: qrot(q, d1) });
  }
  //
  const M = 16,
    pts = [[0, 0, 0]],
    span = back + fwd,
    step = span / M;
  const share = (u) => u * u * (3 - 2 * u);
  for (let i = 0; i < M; i++) pts.push(mad(pts[i], qrot(qaxis(ax, -ang * (1 - share((i + 0.5) / M))), d1), step));
  //
  const off = sub(mad(at, d1, fwd), pts[M]);
  return { at, r0, d1, q1, ang, ax, J, n, back, fwd, pts: pts.map((p) => add(p, off)), M, share };
}
export function rootAt(B, s, F) {
  if (s >= B.fwd) {
    setF(F, B.q1, mad(B.at, B.d1, s));
    return 1;
  }
  if (s <= -B.back) {
    setF(F, B.J[0].q, mad(B.pts[0], B.r0, s + B.back));
    return 0;
  }
  const u = (s + B.back) / (B.back + B.fwd),
    x = u * B.M,
    i = Math.min(B.M - 1, Math.floor(x));
  const t = B.share(u) * B.n,
    k = Math.min(B.n - 1, Math.floor(t));
  setF(F, qslerp(B.J[k].q, B.J[k + 1].q, t - k), mix(B.pts[i], B.pts[i + 1], x - i));
  return t / B.n;
}
