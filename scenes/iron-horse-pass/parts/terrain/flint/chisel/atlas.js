//
//
import { V } from './vec.js';
import { sat, ss, mix, h3 } from './noise.js';
import { fracture, shade as fshade } from './fracture.js';
import { tg, fbm, blur, coarse } from './fnoise.js';
import { enrich } from './rich.js';
import { stain, HR } from './relief.js';
import { GEO } from '../kit.js';
import { castFaces, prepare, apply } from './patina.js';
import { CROWN } from './flint-crown-knobs.js';
import { wearCast, wearBase, wearRelief, wearSoil, wearChart, wearShadow } from './chasm-wear.js';

function frameFor(n) {
  const up = Math.abs(n[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
  const u = V.norm(V.cross(up, n));
  return { n, u, v: V.cross(n, u) };
}

//
export const faceSeed = (s) =>
  s.seed !== undefined
    ? s.seed
    : Math.floor(
        h3(
          Math.round(s.ox * 4) * 31 + Math.round(s.nx * 20),
          Math.round(s.oy * 4) * 31 + Math.round(s.ny * 20),
          Math.round(s.oz * 4) * 31 + Math.round(s.nz * 20),
        ) * 1e6,
      );

//
export function chartMesh(M, B, o = {}) {
  const { P, nv, quad, qf, nq, qn } = M;
  const FN = new Float32Array(nq * 3);
  const groups = new Map();
  const tile = 20,
    maxA = 150;
  for (let q = 0; q < nq; q++) {
    const a = quad[q * 4] * 3,
      b = quad[q * 4 + 1] * 3,
      c = quad[q * 4 + 2] * 3,
      d = quad[q * 4 + 3] * 3;
    const ux = P[c] - P[a],
      uy = P[c + 1] - P[a + 1],
      uz = P[c + 2] - P[a + 2],
      vx = P[d] - P[b],
      vy = P[d + 1] - P[b + 1],
      vz = P[d + 2] - P[b + 2];
    FN[q * 3] = uy * vz - uz * vy;
    FN[q * 3 + 1] = uz * vx - ux * vz;
    FN[q * 3 + 2] = ux * vy - uy * vx;
    const s = B.S[qf[q]];
    const hid = o.seen && !o.seen[q] ? 1 : 0;
    let g = s.grp * 2 + hid;
    let G = groups.get(g);
    if (!G) {
      G = { id: groups.size, s, n: [0, 0, 0], quads: [], hid };
      groups.set(g, G);
    }
    G.quads.push(q);
    G.n[0] += FN[q * 3];
    G.n[1] += FN[q * 3 + 1];
    G.n[2] += FN[q * 3 + 2];
  }
  //
  const charts = [];
  for (const G of groups.values()) {
    const s = G.s;
    let n = s.kind === 0 ? [s.nx, s.ny, s.nz] : V.norm(G.n);
    const F = frameFor(n);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    const cu = new Float32Array(G.quads.length * 2);
    G.quads.forEach((q, i) => {
      const a = quad[q * 4] * 3;
      const U = P[a] * F.u[0] + P[a + 1] * F.u[1] + P[a + 2] * F.u[2],
        W = P[a] * F.v[0] + P[a + 1] * F.v[1] + P[a + 2] * F.v[2];
      cu[i * 2] = U;
      cu[i * 2 + 1] = W;
      u0 = Math.min(u0, U);
      u1 = Math.max(u1, U);
      v0 = Math.min(v0, W);
      v1 = Math.max(v1, W);
    });
    //
    const qa = M.h * M.h * 0.7,
      tl = G.hid ? 14 : tile;
    const fs = faceSeed(s);
    const emit = (ids, sub) => {
      const C = { id: charts.length, s, F, quads: ids.map((i) => G.quads[i]), gid: fs, sub, hid: G.hid, sg: s.grp };
      charts.push(C);
    };
    const part = (ids, depth, sub = 0) => {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9;
      for (const i of ids) {
        const U = cu[i * 2],
          W = cu[i * 2 + 1];
        if (U < a0) a0 = U;
        if (U > a1) a1 = U;
        if (W < b0) b0 = W;
        if (W > b1) b1 = W;
      }
      const ea = a1 - a0,
        eb = b1 - b0,
        occ = (ids.length * qa) / Math.max(1e-6, ea * eb);
      const calmF = s.calm > 0.3,
        over = !G.hid && ea * eb > (calmF ? 200 : maxA);
      if (
        depth > 6 ||
        ids.length < 50 ||
        (!over && Math.max(ea, eb) <= (calmF ? 26 : tl) && (occ > 0.5 || ea * eb < 12 || G.hid || calmF))
      )
        return emit(ids, sub);
      const ax = ea > eb * 0.8 ? 0 : 1;
      const sorted = ids.slice().sort((i, j) => cu[i * 2 + ax] - cu[j * 2 + ax]);
      //
      let cut = sorted.length >> 1,
        gap = 0;
      for (let i = (sorted.length * 0.15) | 0; i < sorted.length * 0.85; i++) {
        const g = cu[sorted[i] * 2 + ax] - cu[sorted[i - 1] * 2 + ax];
        if (g > gap && g > M.h * 3) {
          gap = g;
          cut = i;
        }
      }
      if (cut < 1) return emit(ids, sub);
      if (!gap && !over && !G.hid && Math.max(ea, eb) <= tl && occ > 0.25) return emit(ids, sub);
      //
      const at = (i) => 1 + Math.floor(h3(Math.floor(cu[i * 2] / 6), Math.floor(cu[i * 2 + 1] / 6), depth) * 9999);
      part(sorted.slice(0, cut), depth + 1, at(sorted[cut >> 1]));
      part(sorted.slice(cut), depth + 1, at(sorted[(cut + sorted.length) >> 1]));
    };
    part(
      G.quads.map((_, i) => i),
      0,
    );
  }
  //
  const map = new Map();
  const src = [],
    face = [],
    ch = [],
    N = [];
  const out = new Int32Array(nq * 4);
  for (const C of charts) {
    map.clear();
    C.v0 = src.length;
    for (const q of C.quads)
      for (let k = 0; k < 4; k++) {
        const v = quad[q * 4 + k];
        let w = map.get(v);
        if (w === undefined) {
          w = src.length;
          map.set(v, w);
          src.push(v);
          face.push(qf[q]);
          ch.push(C.id);
          N.push(0, 0, 0);
        }
        out[q * 4 + k] = w;
        N[w * 3] += FN[q * 3];
        N[w * 3 + 1] += FN[q * 3 + 1];
        N[w * 3 + 2] += FN[q * 3 + 2];
      }
    C.v1 = src.length;
  }
  const n = src.length,
    pos = new Float32Array(n * 3),
    nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = src[i] * 3;
    pos[i * 3] = P[v];
    pos[i * 3 + 1] = P[v + 1];
    pos[i * 3 + 2] = P[v + 2];
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    const f = charts[ch[i]].F.n;
    if (l < 1e-12) {
      nrm[i * 3] = f[0];
      nrm[i * 3 + 1] = f[1];
      nrm[i * 3 + 2] = f[2];
    } else {
      nrm[i * 3] = N[i * 3] / l;
      nrm[i * 3 + 1] = N[i * 3 + 1] / l;
      nrm[i * 3 + 2] = N[i * 3 + 2] / l;
    }
  }
  const idx = new Uint32Array(nq * 6);
  for (let q = 0; q < nq; q++) {
    const a = out[q * 4],
      b = out[q * 4 + 1],
      c = out[q * 4 + 2],
      d = out[q * 4 + 3],
      k = q * 6;
    idx[k] = a;
    idx[k + 1] = b;
    idx[k + 2] = c;
    idx[k + 3] = a;
    idx[k + 4] = c;
    idx[k + 5] = d;
  }
  return { pos, nrm, idx, src: Int32Array.from(src), face: Int32Array.from(face), n, charts, out };
}

//
//
export function bakeAtlas(B, L, M, S, A, o = {}) {
  const sun = GEO.sun,
    { pos, nrm, charts, out } = S;
  const texel0 = o.texel || 0.02,
    PAD = 4;
  //
  const UV = new Float32Array(S.n * 2);
  let area = 0;
  for (const C of charts) {
    const { u, v } = C.F;
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9,
      cx = 0,
      cy = 0,
      cz = 0;
    for (let i = C.v0; i < C.v1; i++) {
      const x = pos[i * 3],
        y = pos[i * 3 + 1],
        z = pos[i * 3 + 2];
      const a = x * u[0] + y * u[1] + z * u[2],
        b = x * v[0] + y * v[1] + z * v[2];
      UV[i * 2] = a;
      UV[i * 2 + 1] = b;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
      cx += x;
      cy += y;
      cz += z;
    }
    //
    if (a1 - a0 > 2 && b1 - b0 > 2) {
      a0 = Math.floor(a0 * 4) / 4;
      b0 = Math.floor(b0 * 4) / 4;
      a1 = Math.ceil(a1 * 4) / 4;
      b1 = Math.ceil(b1 * 4) / 4;
    }
    const m = C.v1 - C.v0;
    C.c = [cx / m, cy / m, cz / m];
    C.a0 = a0;
    C.b0 = b0;
    C.ea = a1 - a0;
    C.eb = b1 - b0;
    C.scale = o.density ? o.density(C) : 1;
    if (o.allot && !C.hid) {
      C.scale = o.allot[C.id * 2] / 50;
      C.sub2 = o.allot[C.id * 2 + 1];
    }
    if (o.crownFar && o.crownFar[C.id]) C.scale = o.crownFar[C.id];
    C.area = C.quads.length * M.h * M.h;
    area += (C.ea * C.eb) / (C.scale * C.scale);
  }
  let texel = texel0;
  const budget = o.budget || 9e6;
  if (area / (texel * texel) > budget) texel = Math.sqrt(area / budget);
  for (const C of charts) {
    C.tx = texel * C.scale;
    C.w = Math.max(8, Math.ceil(C.ea / C.tx) + 1) + PAD * 2;
    C.h = Math.max(8, Math.ceil(C.eb / C.tx) + 1) + PAD * 2;
  }
  const cast = castFaces(charts);
  for (const C of charts) C.cast = cast.get(C.gid);
  wearCast(cast, S);
  //
  const W = Math.min(
    8192,
    Math.max(2048, Math.ceil((Math.sqrt(charts.reduce((q, C) => q + C.w * C.h, 0)) * 1.15) / 256) * 256),
  );
  const order = charts.slice().sort((p, q) => q.h - p.h);
  let x = 0,
    y = 0,
    rowh = 0;
  for (const C of order) {
    if (x + C.w > W) {
      x = 0;
      y += rowh;
      rowh = 0;
    }
    C.x = x;
    C.y = y;
    x += C.w;
    rowh = Math.max(rowh, C.h);
  }
  const H = Math.ceil((y + rowh) / 4) * 4;
  if (o.part && o.part.local) {
    //
    const res = [];
    for (const C of charts) {
      if (!o.part.want(C)) continue;
      {
        let m = 0,
          sv = 0;
        for (let i = C.v0; i < C.v1; i++) {
          m += A.raw[i * 8 + 1];
          sv += A.col[i * 4 + 3];
        }
        const n = C.v1 - C.v0;
        C.mean = m / n || 0.15;
        C.sunv = o.key ? sv / n / 255 : 1;
        C.tk = 1 + (h3(C.gid, 11, 5) - 0.5) * 0.08;
      }
      const n4 = C.w * C.h * 4,
        X = {
          B,
          L,
          S,
          A,
          UV,
          sun,
          W: C.w,
          col: new Uint8Array(n4),
          lit: new Uint8Array(n4),
          nr: new Uint8Array(n4),
          PAD,
          o,
          disp: new Float32Array(C.v1 - C.v0),
          mh: M.h,
        };
      bakeChart({ ...C, x: 0, y: 0 }, X);
      res.push(X);
    }
    return res;
  }
  const col = new Uint8Array(W * H * 4),
    lit = new Uint8Array(W * H * 4).fill(255),
    nr = new Uint8Array(W * H * 4);
  for (let i = 3; i < lit.length; i += 4) lit[i] = 0;
  const uv = new Float32Array(S.n * 2);
  const disp = new Float32Array(S.n);
  const st = { W, H, charts, col, lit, nr, per: [disp] };
  for (const C of charts) {
    for (let i = C.v0; i < C.v1; i++) {
      uv[i * 2] = (C.x + PAD + 0.5 + (UV[i * 2] - C.a0) / C.tx) / W;
      uv[i * 2 + 1] = (C.y + PAD + 0.5 + (UV[i * 2 + 1] - C.b0) / C.tx) / H;
    }
    {
      let m = 0,
        sv = 0;
      for (let i = C.v0; i < C.v1; i++) {
        m += A.raw[i * 8 + 1];
        sv += A.col[i * 4 + 3];
      }
      const n = C.v1 - C.v0;
      C.mean = m / n || 0.15;
      C.sunv = o.key ? sv / n / 255 : 1;
      C.tk = 1 + (h3(C.gid, 11, 5) - 0.5) * 0.08;
    }
    if (o.part && !o.part.want(C)) continue;
    bakeChart(C, { B, L, S, A, UV, sun, W, col, lit, nr, PAD, o, disp, mh: M.h });
  }
  if (o.part && o.part.take) return st;
  if (o.part && o.part.give) o.part.give(st);
  //
  const nv = M.nv,
    D = new Float32Array(nv * 3),
    Wt = new Float32Array(nv);
  const gidOf = new Int32Array(nv).fill(-1),
    seam = new Uint8Array(nv);
  for (const C of charts)
    for (let i = C.v0; i < C.v1; i++) {
      const v = S.src[i],
        n = C.F.n;
      D[v * 3] += n[0] * disp[i];
      D[v * 3 + 1] += n[1] * disp[i];
      D[v * 3 + 2] += n[2] * disp[i];
      Wt[v]++;
      if (gidOf[v] < 0) gidOf[v] = C.sg;
      else if (gidOf[v] !== C.sg) seam[v] = 1;
      if (A.raw[i * 8 + 6] < M.h * 1.2) seam[v] = 1;
    }
  //
  const fade = new Float32Array(nv).fill(1);
  for (let v = 0; v < nv; v++) if (seam[v]) fade[v] = 0;
  const rings = Math.max(3, Math.round(0.8 / M.h)),
    Qd = M.quad;
  for (let it = 0; it < rings; it++) {
    const st = 1.0 / rings;
    const f2 = fade.slice();
    for (let q = 0; q < Qd.length; q += 4)
      for (let k = 0; k < 4; k++) {
        const a = Qd[q + k],
          b = Qd[q + ((k + 1) & 3)];
        if (fade[a] + st < f2[b]) f2[b] = fade[a] + st;
        if (fade[b] + st < f2[a]) f2[a] = fade[b] + st;
      }
    fade.set(f2);
  }
  const P2 = new Float32Array(pos.length);
  for (let i = 0; i < S.n; i++) {
    const v = S.src[i],
      k = (fade[v] * fade[v]) / (Wt[v] || 1);
    for (let c = 0; c < 3; c++) P2[i * 3 + c] = pos[i * 3 + c] + D[v * 3 + c] * k;
  }
  let fd = null;
  if (o.allot) {
    //
    const own = new Int32Array(nv).fill(-1);
    fd = new Float32Array(nv).fill(1);
    for (const C of charts)
      for (let i = C.v0; i < C.v1; i++) {
        const v = S.src[i];
        if (own[v] < 0) own[v] = C.id;
        else if (own[v] !== C.id) fd[v] = 0;
        if (C.sub2 < 2) fd[v] = 0;
      }
    const rg = 5,
      stp = 1 / rg;
    for (let it = 0; it < rg; it++) {
      const f2 = fd.slice();
      for (let q = 0; q < Qd.length; q += 4)
        for (let k = 0; k < 4; k++) {
          const a = Qd[q + k],
            b = Qd[q + ((k + 1) & 3)];
          if (fd[a] + stp < f2[b]) f2[b] = fd[a] + stp;
          if (fd[b] + stp < f2[a]) f2[a] = fd[b] + stp;
        }
      fd.set(f2);
    }
    for (let v = 0; v < nv; v++) fd[v] = fd[v] * fd[v] * (3 - 2 * fd[v]);
  }
  return { atlas: { w: W, h: H, col, lit, nrm: nr }, uv, texel, charts: charts.length, pos: P2, fade: fd };
}

const NA = 17; //

function bakeChart(C, X) {
  const { B, L, S, A, UV, sun, PAD } = X,
    { pos, nrm, out } = S;
  const w = C.w,
    h = C.h,
    tx = C.tx,
    N = w * h;
  const G = new Float32Array(N * NA),
    mask = new Uint8Array(N);
  const va = new Float32Array(NA * 3);
  const fn = C.F.n,
    gw = C.s.ground || C.s.kind !== 0 ? 1 : C.s.jog || C.s.traced ? 0.6 : 0.7;
  const load = (i, o) => {
    va[o] = pos[i * 3];
    va[o + 1] = pos[i * 3 + 1];
    va[o + 2] = pos[i * 3 + 2];
    va[o + 3] = nrm[i * 3] * gw + fn[0] * (1 - gw);
    va[o + 4] = nrm[i * 3 + 1] * gw + fn[1] * (1 - gw);
    va[o + 5] = nrm[i * 3 + 2] * gw + fn[2] * (1 - gw);
    for (let k = 0; k < 8; k++) va[o + 6 + k] = A.raw[i * 8 + k];
    va[o + 14] = A.lit[i * 4] / 255;
    va[o + 15] = A.lit[i * 4 + 1] / 255;
    va[o + 16] = A.col[i * 4 + 3] / 255;
  };
  const tri = (i0, i1, i2) => {
    const ax = (UV[i0 * 2] - C.a0) / tx + PAD,
      ay = (UV[i0 * 2 + 1] - C.b0) / tx + PAD,
      bx = (UV[i1 * 2] - C.a0) / tx + PAD,
      by = (UV[i1 * 2 + 1] - C.b0) / tx + PAD,
      cx = (UV[i2 * 2] - C.a0) / tx + PAD,
      cy = (UV[i2 * 2 + 1] - C.b0) / tx + PAD;
    load(i0, 0);
    load(i1, NA);
    load(i2, NA * 2);
    const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    //
    for (let k = 0; k < 3; k++) {
      const px = Math.round(k === 0 ? ax : k === 1 ? bx : cx),
        py = Math.round(k === 0 ? ay : k === 1 ? by : cy),
        t = py * w + px;
      if (t >= 0 && t < N && !mask[t]) {
        mask[t] = 1;
        for (let c = 0; c < NA; c++) G[t * NA + c] = va[k * NA + c];
      }
    }
    if (Math.abs(ar) < 1e-8) return;
    const ia = 1 / ar;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))),
      y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    const eps = -0.02;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let w1 = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) * ia,
          w2 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) * ia,
          w0 = 1 - w1 - w2;
        if (w0 < eps || w1 < eps || w2 < eps) continue;
        const t = y * w + x;
        mask[t] = 2;
        const o = t * NA;
        for (let c = 0; c < NA; c++) G[o + c] = va[c] * w0 + va[NA + c] * w1 + va[NA * 2 + c] * w2;
      }
  };
  for (const q of C.quads) {
    const a = out[q * 4],
      b = out[q * 4 + 1],
      c = out[q * 4 + 2],
      d = out[q * 4 + 3];
    tri(a, b, c);
    tri(a, c, d);
  }
  //
  let front = [];
  for (let t = 0; t < N; t++)
    if (mask[t] && (!mask[t - 1] || !mask[t + 1] || !mask[t - w] || !mask[t + w])) front.push(t);
  const filled = mask.slice();
  for (let it = 0; it < PAD + 1; it++) {
    const nf = [];
    for (const t of front) {
      const x = t % w;
      for (let k = 0; k < 4; k++) {
        const s = k === 0 ? (x > 0 ? t - 1 : -1) : k === 1 ? (x < w - 1 ? t + 1 : -1) : k === 2 ? t - w : t + w;
        if (s < 0 || s >= N || filled[s]) continue;
        filled[s] = 1;
        G.copyWithin(s * NA, t * NA, t * NA + NA);
        nf.push(s);
      }
    }
    front = nf;
  }
  //
  for (let y = 0; y < h; y++) {
    let last = -1;
    for (let x = 0; x < w; x++) {
      const t = y * w + x;
      if (filled[t]) last = t;
      else if (last >= 0) {
        G.copyWithin(t * NA, last * NA, last * NA + NA);
        filled[t] = 3;
      }
    }
    last = -1;
    for (let x = w - 1; x >= 0; x--) {
      const t = y * w + x;
      if (filled[t] && filled[t] !== 3) last = t;
      else if (!filled[t] && last >= 0) {
        G.copyWithin(t * NA, last * NA, last * NA + NA);
        filled[t] = 3;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let last = -1;
    for (let y = 0; y < h; y++) {
      const t = y * w + x;
      if (filled[t]) last = t;
      else if (last >= 0) {
        G.copyWithin(t * NA, last * NA, last * NA + NA);
        filled[t] = 3;
      }
    }
    last = -1;
    for (let y = h - 1; y >= 0; y--) {
      const t = y * w + x;
      if (filled[t]) last = t;
      else if (last >= 0) {
        G.copyWithin(t * NA, last * NA, last * NA + NA);
        filled[t] = 3;
      }
    }
  }
  const WK = wearBase(C, X, G, NA, mask, filled);
  wearChart(C, S, sun);
  //
  const zc = WK ? WK.zc : 1,
    wk = (a, b) => mix(a, b, zc),
    more = WK ? mix(1, CROWN.wear.more, zc) : 1;
  const s = C.s,
    F = C.F,
    o = X.o,
    gid = C.gid;
  const seed = 1000 + gid * 7 + C.sub * 7919 + C.hid * 104729 + L.seed;
  //
  const shK = o.key ? 1 - ss(0.15, 0.6, C.sunv) : 0,
    shaded = shK > 0.5,
    under = ss(-0.25, -0.55, F.n[1]);
  const sunny = V.dot(F.n, sun),
    headOn = s.ground ? 0 : ss(0.6, 0.85, sunny) * (1 - shK) * wk(0.5, 1);
  let age = Math.min(0.95, Math.max(0.12, s.age * 0.85 + 0.2)),
    dmg = s.dmg !== undefined ? s.dmg : 0.3;
  //
  age = mix(age, 0.66, shK);
  dmg = mix(dmg, 0.25, shK) + 0.3 * under;
  const calm = s.calm || 0;
  const fk = V.dot(F.n, B.FR.a.N) > V.dot(F.n, B.FR.e.N) ? 'a' : 'e';
  const J = L.joints[fk];
  const isTop = F.n[1] > 0.7;
  const angA = ((90 - J.A) * Math.PI) / 180,
    angB = (J.B * Math.PI) / 180;
  const jit = (h3(gid, 1, 9) - 0.5) * 0.1;
  const sets = isTop
    ? [
        [0.4 + jit, 1],
        [1.9, 0.8],
      ]
    : [
        [angA + jit, 1.0],
        [angB + (h3(gid, 2, 9) - 0.5) * 0.15, 0.5 - 0.15 * shK],
        [angB - 0.6 + (h3(gid, 4, 9) - 0.5) * 0.2, 0.08],
      ];
  const at = (x, y, c) =>
    G[(Math.min(h - 1, Math.max(0, (y / tx) | 0)) * w + Math.min(w - 1, Math.max(0, (x / tx) | 0))) * NA + c];
  const base = 0.2 + dmg * 0.55 + (h3(gid, 3, 3) - 0.5) * 0.3 * (1 - 0.5 * shK);
  const ph = h3(gid, 7, 7) * 100;
  const Wm = w * tx,
    Hm = h * tx,
    big = Math.min(C.ea, C.eb);
  //
  const cd = 0.25,
    cw = Math.ceil(Wm / cd) + 2,
    CD = coarse(cw, Math.ceil(Hm / cd) + 2, 1, (i, j) => {
      const x = i * cd,
        y = j * cd,
        e = at(x, y, 12);
      return calm
        ? sat(
            0.26 * (1.3 - calm) +
              (0.6 - 0.15 * shK) * ss(0.15, 0.65, fbm(x * 0.22 + ph, y * 0.2, 2)) +
              0.25 * ss(1.2, 0, e),
          )
        : sat(base + 0.8 * fbm(x * 0.12 + ph, y * 0.09, 2) + 0.2 * ss(1.2, 0, e));
    });
  if (WK && zc > 0.01) {
    const ch = CD.length / cw;
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const k = Math.min(h - 1, ((j * cd) / tx) | 0) * w + Math.min(w - 1, ((i * cd) / tx) | 0);
        CD[j * cw + i] = sat(CD[j * cw + i] + CROWN.wear.dens * WK.zf[k]);
      }
  }
  const dens = (x, y) => CD[Math.min(CD.length - 1, Math.round(y / cd) * cw + Math.round(x / cd))];
  const coarse_ = tx > 0.07;
  //
  const KW = (o.key && CROWN.light.key) || o.key || [0, 1, 0],
    kd = CROWN.light.dir;
  let Kc = [V.dot(KW, F.u), V.dot(KW, F.v), V.dot(KW, F.n)];
  {
    let kl = Math.hypot(Kc[0], Kc[1]);
    if (kl < 0.2) {
      Kc = [-0.6, 0.8, Kc[2]];
      kl = 1;
    }
    const el = Math.max(0.4, Math.min(0.6, Kc[2])),
      hz = Math.sqrt(1 - el * el);
    Kc = [(Kc[0] / kl) * hz, (Kc[1] / kl) * hz, el];
  }
  const kb = 0.08 * shK,
    bias = shK > 0.05 ? [-Kc[0] * kb, -Kc[1] * kb] : null;
  const rich = !coarse_ && !C.hid && !s.ground && big > 0.9,
    fk2 = h3(gid, 51, 8);
  const inside = (x, y) => mask[Math.min(h - 1, (y / tx) | 0) * w + Math.min(w - 1, (x / tx) | 0)] > 0;
  const hero = C.sub2 > 1;
  //
  const onChart = (p, reach = 1.2) => {
    const x = V.dot(p, F.u) - C.a0 + PAD * tx,
      y = V.dot(p, F.v) - C.b0 + PAD * tx;
    if (x < 0 || y < 0 || x > Wm || y > Hm || !inside(x, y)) return null;
    return Math.hypot(at(x, y, 0) - p[0], at(x, y, 1) - p[1], at(x, y, 2) - p[2]) < reach ? [x, y] : null;
  };
  const broad = calm > 0.3 && rich && !isTop;
  const seeds = [];
  if (broad)
    for (const q of o.falls) {
      const p = onChart(q.at, 2);
      if (p) seeds.push([p[0], p[1], q.size]);
    }
  const cl = s.zone === 'cleft' ? 1 : 0,
    sm = C.area < 5 && !isTop && !s.ground && headOn > 0.3 ? 1 : 0;
  const extra = rich
    ? (Q) =>
        enrich(Q, {
          seed,
          sets,
          inside,
          area: C.area,
          joints: big > 2 ? 0.6 * (1 - 0.3 * shK) * (1 - 0.25 * calm) : 0,
          flakes: (0.9 + 1.2 * fk2) * wk(0.7, 1) * more,
          falls: broad ? 1.3 * (1.3 - calm) * (1 - 0.4 * shK) : 0,
          seeds,
          spalls: (cl || headOn > 0.3 ? 5.5 : 3.5) * (1 - 0.7 * shK) * wk(0.6, 1) * more,
          deep: 1 + 0.2 * shK + 0.25 * zc * (WK ? 1 : 0),
          calm,
          dens,
          long: broad ? 1 : 0,
        })
    : null;
  const Fc = fracture({
    keep: broad ? 0.7 : 0.5,
    extra,
    calm: calm > 0.3,
    chips: (0.75 - 0.35 * shK) * wk(0.5, 1) * more,
    open: 0.35 * (1 - 0.4 * calm),
    elong: 1.05 - 0.15 * calm,
    cap: 0.12 + 0.04 * shK,
    tcap: 0.13 + 0.02 * shK,
    W: Wm,
    H: Hm,
    t: tx,
    seed,
    sets,
    dens,
    amp: 0.05 + 0.013 * shK + 0.018 * under - 0.006 * calm,
    tilt: 0.04 + 0.025 * shK,
    bias: bias && bias.map((v) => v * (1 - 0.6 * calm)),
    age,
    min: Math.max(0.18 + 0.06 * shK, tx * 6),
    max: 3.4 + 0.4 * shK + 2.5 * calm,
    openW: 1.1 + 0.2 * shK,
    hair: 0.7 - 0.2 * shK - 0.4 * calm,
    wav: 1.6 * mix(0.8 + 0.4 * h3(gid, 71, 1), 0.75, shK),
    scale: coarse_ ? Math.max(1, tx / 0.04) : broad ? 1.25 : 1,
  });
  if (Fc.w !== w || Fc.h !== h) throw new Error('chart size');
  let Mf = null;
  const mt = Math.max(0.08, tx);
  if (big > 2.5 && !s.ground)
    Mf = fracture({
      W: Wm + mt * 2,
      H: Hm + mt * 2,
      t: mt,
      scale: 2.5,
      seed: seed + 1,
      sets: calm > 0.5 ? [sets[0], [sets[1][0], 0.25]] : sets,
      calm: calm > 0.5,
      amp: 0.06 * (0.6 + dmg) * (1.0 + 0.3 * shK) * (1 - 0.3 * calm),
      tilt: 0.035 * (1 - 0.3 * calm),
      min: 0.35,
      max: 2.6,
      keep: 0.4,
      cap: 0.1 + 0.07 * shK,
      tcap: 0.1 + 0.04 * shK,
      elong: 1.2,
      chips: 0,
      hair: 0.7,
      wav: 0,
      open: 0.2,
      dens,
      age,
    });
  //
  if (Mf) {
    const H0 = Mf.hgt,
      H1 = H0.slice(),
      mw = Mf.w,
      up = (k, d) => Math.max(H0[k + 2 * d], H0[k + 4 * d]);
    for (let k = 4 * mw; k < H0.length - 4 * mw; k++)
      H1[k] = Math.max(H0[k], Math.max(Math.min(up(k, -1), up(k, 1)), Math.min(up(k, -mw), up(k, mw))) - 0.03);
    Mf.hgt = H1;
  }
  const smp = (Q, Arr, x, y) => {
    const fi = Math.min(Q.w - 1.001, Math.max(0, x / Q.t)),
      fj = Math.min(Q.h - 1.001, Math.max(0, y / Q.t)),
      i = fi | 0,
      j = fj | 0,
      u = fi - i,
      v = fj - j,
      k = j * Q.w + i;
    return (Arr[k] * (1 - u) + Arr[k + 1] * u) * (1 - v) + (Arr[k + Q.w] * (1 - u) + Arr[k + Q.w + 1] * u) * v;
  };
  const lim = Math.max(0.02, Math.min(0.32 + 0.15 * shK, big * (0.075 + 0.02 * shK + 0.04 * sm)));
  const tint = new Float32Array(N);
  const geoK = s.ground ? 0.6 : 1,
    tk = mix(C.tk, 1, shK),
    mean = C.mean;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x,
        q = k * NA;
      let r = Fc.hgt[k] * (1 + 0.3 * cl + 0.5 * sm + 0.2 * calm);
      if (Mf) {
        const X0 = x * tx,
          Y0 = y * tx;
        r += smp(Mf, Mf.hgt, X0, Y0);
        Fc.age[k] = Math.min(Fc.age[k], smp(Mf, Mf.age, X0, Y0) + 0.08);
        Fc.tone[k] += smp(Mf, Mf.tone, X0, Y0) * 1.5;
      }
      r = lim * Math.tanh(r / lim);
      Fc.hgt[k] = r * geoK * (s.jog || s.traced ? 1 : 0.7 + 0.3 * ss(0, 0.6, G[q + 12]));
      Fc.tone[k] *= 1 + 0.5 * shK;
      tint[k] = Math.max(0.75, Math.min(1.25, Math.pow(G[q + 7] / mean, 0.7))) * tk;
    }
  wearRelief(Fc, tint, C, WK, seed);
  //
  const hv = (h3(gid, 41, 3) - 0.5) * 2 * wk(0.025, 0.06) * (1 - shK) + (s.chr === 2 ? 0.04 : 0) * (1 - shK);
  const cv = ((h3(gid, 43, 3) - 0.5) * 0.16 + (s.chr === 1 ? 0.1 : s.chr === 4 ? -0.08 : 0)) * (1 - shK);
  const fr = [0.295, 0.328, 0.4],
    frs = [0.3, 0.282, 0.256];
  const freshL = [0, 1, 2].map((i) => fr[i] * (i === 0 ? 1 + hv : i === 2 ? 1 - hv : 1)),
    fresh = [0, 1, 2].map((i) => mix(freshL[i], frs[i], shK));
  //
  const blend = o.key && !C.hid;
  //
  let bold = null;
  if (!coarse_ && !isTop)
    for (const q of o.stains) {
      const x = V.dot(q.at, F.u) - C.a0 + PAD * tx,
        y = V.dot(q.at, F.v) - C.b0 + PAD * tx,
        dz = Math.abs(V.dot(q.at, F.n) - V.dot(C.c, F.n));
      if (dz > q.reach || x < -q.w * 3 || x > Wm + q.w * 3 || y < 0 || y - q.len * 1.3 > Hm || V.dot(F.n, q.n) < 0.6)
        continue;
      (bold = bold || []).push({ x, y, w: q.w, len: q.len, k: q.k, seed: q.seed });
    }
  let col2 = null;
  if (!coarse_)
    for (const q of o.colonies) {
      const x = V.dot(q.at, F.u) - C.a0 + PAD * tx,
        y = V.dot(q.at, F.v) - C.b0 + PAD * tx,
        dz = Math.abs(V.dot(q.at, F.n) - V.dot(C.c, F.n));
      if (dz > 3 || x < -q.r || x > Wm + q.r || y < -q.r || y > Hm + q.r) continue;
      col2 = col2 || new Float32Array(N);
      for (let j = Math.max(0, ((y - q.r * 1.3) / tx) | 0); j < Math.min(h, (y + q.r * 1.3) / tx); j++)
        for (let i = Math.max(0, ((x - q.r * 1.3) / tx) | 0); i < Math.min(w, (x + q.r * 1.3) / tx); i++) {
          const k = j * w + i,
            g = k * NA,
            d =
              Math.hypot(i * tx - x, (j * tx - y) * 0.8) / q.r + 0.35 * tg(G[g] * 0.9 + G[g + 2] * 0.7, G[g + 1] * 0.9);
          const v = q.k * ss(1, 0.3, d);
          if (v > col2[k]) col2[k] = v;
        }
    }
  const live = new Uint8Array(N);
  for (let k = 0; k < N; k++) live[k] = filled[k] === 1 || filled[k] === 2 ? 1 : 0;
  let PX = null,
    E = null,
    gk = null;
  if (C.cast && !coarse_ && !C.hid && !s.ground) {
    PX = {
      calm: calm > 0.3,
      bold: !!bold,
      G,
      NA,
      mask,
      F: C.cast,
      shK,
      live,
      fresh,
      col2,
      isTop,
      falls: F.v[1] > 0.6 && big > 0.8,
      area: C.area,
      seed,
      ph: ph * 0.37,
      ox: C.a0,
      oy: C.b0,
      hb: blur(Fc.hgt, w, h, Math.max(2, 0.6 / tx), 1),
    };
    E = prepare(Fc, PX);
    gk = new Float32Array(N);
    const hi = mix(1.12, 0.85, shK);
    for (let k = 0; k < N; k++) {
      if (cl || sm) E.grain[k] = mix(0.4 + 0.2 * sm, 1, E.grain[k]);
      gk[k] = mix(0.7, hi, E.grain[k]);
    }
  }
  const D = fshade(Fc, {
    live,
    bold:
      bold &&
      ((fl) => {
        for (const q of bold) stain(Fc, fl, q, q.seed);
      }),
    gk,
    hp2: E && PX.hb,
    speck: E ? mix(0.27, 0.14, shK) : 0,
    grain: 0.32 - 0.04 * shK,
    edge: 1.5 + 0.3 * shK + 0.3 * cl,
    crackK: 0.3 - 0.04 * shK,
    tint,
    fresh,
    coat: 0.45 + cv,
    deep: !C.hid && (shK > 0.05 || (o.key && C.sunv < (!s.ground ? wk(0.92, 0.75) : 0.75))),
    ...(shaded ? { ph: 13, ox: C.a0, oy: C.b0 } : {}),
  });
  if (E) apply(Fc, PX, E, D);
  wearSoil(Fc, D, C, WK, live, E);
  const Lc = [V.dot(sun, F.u), V.dot(sun, F.v), V.dot(sun, F.n)];
  const geo = blur(Fc.hgt, w, h, Math.max(1, X.mh / tx), 2);
  const geo2 = hero ? blur(Fc.hgt, w, h, Math.max(1, ((X.mh / C.sub2) * 0.8) / tx), 2) : null;
  const d0 = X.disp.length === S.n ? 0 : C.v0;
  for (let i = C.v0; i < C.v1; i++)
    X.disp[i - d0] = smp(Fc, geo, UV[i * 2] - C.a0 + PAD * tx, UV[i * 2 + 1] - C.b0 + PAD * tx);
  const SH = D.shadow(o.key && (C.hid || C.sunv < 0.03) ? [0, 0, -1] : [Lc[0], Lc[1], Lc[2] * (1 - 0.3 * headOn)], 1.5);
  wearShadow(SH, WK);
  const KS = D.cav1 || headOn > 0.05 ? D.soft(Kc, 1.8, 2) : null,
    keyK = wk(0.6, 0.8);
  const topK = ss(0.7, 0.9, F.n[1]),
    lift = s.lift || wk(1 - 0.1 * sm, (cl ? 1.1 : 1) - 0.3 * sm);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x,
        q = k * NA,
        oo = ((C.y + y) * X.W + C.x + x) * 4;
      if (!live[k]) {
        X.col[oo] = X.col[oo + 1] = X.col[oo + 2] = 100;
        X.col[oo + 3] = 140;
        X.lit[oo] = X.lit[oo + 1] = X.lit[oo + 2] = 255;
        X.nr[oo] = u8(0.5 + 0.5 * F.n[0]);
        X.nr[oo + 1] = u8(0.5 + 0.5 * F.n[1]);
        X.nr[oo + 2] = u8(0.5 + 0.5 * F.n[2]);
        X.nr[oo + 3] = 128;
        continue;
      }
      let r = D.alb[k * 3],
        g = D.alb[k * 3 + 1],
        b = D.alb[k * 3 + 2];
      const sw0 = blend ? mix(shK, 1 - ss(0.15, 0.6, G[q + 16]), 0.7) : shK;
      if (blend) {
        r *= mix(freshL[0], frs[0], sw0) / fresh[0];
        g *= mix(freshL[1], frs[1], sw0) / fresh[1];
        b *= mix(freshL[2], frs[2], sw0) / fresh[2];
      }
      const soil = Math.max(G[q + 11] * ss(0.4, 0.75, G[q + 4]), topK * (s.cap ? 0.55 : 0.3));
      if (soil > 0.05) {
        const X0 = x * tx + ph,
          Y0 = y * tx,
          m =
            ss(0.45, 0.7, soil + fbm(X0 * 0.5, Y0 * 0.5, 3) * 0.6 + tg(X0 * 10, Y0 * 10) * 0.12) *
            ss(0.1, 1.0, G[q + 12] + (s.cap ? 0.5 : 0));
        if (m > 0) {
          const v = 0.8 + 0.5 * tg(X0 * 14, Y0 * 14);
          r = mix(r, 0.1 * v, m * 0.85);
          g = mix(g, 0.09 * v, m * 0.85);
          b = mix(b, 0.045 * v, m * 0.85);
        }
      }
      let skyv = 0.55 + 0.5 * D.sky[k],
        cavv = D.cav[k] * 1.1;
      if (o.key && (!isTop || WK)) {
        const m = mix(0.5 + 0.5 * ss(0.25, 0.62, G[q + 8]), 0.7 + 0.3 * ss(0.25, 0.65, G[q + 8]), sw0) * lift;
        r *= m;
        g *= m;
        b *= m;
      }
      if (KS) {
        const na = D.nrm[k * 3],
          nc = D.nrm[k * 3 + 1],
          ne = D.nrm[k * 3 + 2],
          nk = 1.4 + 0.2 * shK + 0.4 * cl + 0.5 * headOn;
        const nl = Math.min(
          2,
          Math.max(0, (na * nk * Kc[0] + nc * nk * Kc[1] + ne * Kc[2]) / Math.sqrt(1 + (na * na + nc * nc))) / Kc[2],
        );
        const sw = D.cav1 ? (1 - ss(0.15, 0.6, G[q + 16])) * keyK : 0;
        if (sw > 0) {
          //
          const face = 0.7 + 0.6 * sat(G[q + 3] * KW[0] + G[q + 4] * KW[1] + G[q + 5] * KW[2] + 0.3);
          const ao =
            Math.pow(sat(D.cav[k]), 1.3) *
            Math.pow(sat(D.cav1[k]), 1.6) *
            sat(D.sky[k]) *
            (0.7 + 0.45 * ss(0.4, 0.95, G[q + 8])) *
            (1 - 0.15 * ss(1.2, 0, G[q + 13]));
          const dir = 0.7 * nl * (0.3 + 0.7 * KS[k]) * (0.5 + 0.5 * G[q + 6]) * face * (0.6 + 0.4 * ao);
          const m = mix(1, Math.max(0.5, 0.85 * ao * 1.25 + dir * kd + (1 - kd) * 0.45 * (0.5 + 0.7 * ao)), sw);
          r *= m;
          g *= m;
          b *= m;
          skyv = mix(skyv, 0.75 + 0.25 * D.sky[k], sw);
          cavv = mix(cavv, 1.1 - (1 - D.cav[k]) * 0.6, sw);
        }
        if (headOn > 0.05) {
          const m = mix(1, (0.72 + 0.32 * nl * (0.45 + 0.55 * KS[k])) * (0.68 + 0.35 * D.cav[k]), headOn * 0.9);
          r *= m;
          g *= m;
          b *= m;
        }
      }
      X.col[oo] = enc(r);
      X.col[oo + 1] = enc(g);
      X.col[oo + 2] = enc(b);
      X.col[oo + 3] = E ? (0.2 + 0.75 * sat(E.grain[k] * 1 - 0.4 * shK)) * 255 : 0.6 * 255;
      X.lit[oo] = u8(skyv);
      X.lit[oo + 1] = u8(cavv);
      X.lit[oo + 2] = u8(SH[k]);
      X.lit[oo + 3] = 0;
      const a = D.nrm[k * 3],
        c = D.nrm[k * 3 + 1],
        e = D.nrm[k * 3 + 2];
      let nx = G[q + 3] * e + F.u[0] * a + F.v[0] * c,
        ny = G[q + 4] * e + F.u[1] * a + F.v[1] * c,
        nz = G[q + 5] * e + F.u[2] * a + F.v[2] * c;
      const l = 1 / (Math.hypot(nx, ny, nz) || 1);
      X.nr[oo] = u8(0.5 + 0.5 * nx * l);
      X.nr[oo + 1] = u8(0.5 + 0.5 * ny * l);
      X.nr[oo + 2] = u8(0.5 + 0.5 * nz * l);
      X.nr[oo + 3] = geo2 ? u8(0.5 + geo2[k] / (2 * HR)) : 128;
    }
}
const enc = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (Math.sqrt(v) * 255 + 0.5) | 0);
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
