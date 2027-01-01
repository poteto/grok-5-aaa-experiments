//
import * as L from '../../layout.js';
import { MAT, SHAPE, CL, clamp, lerp, sub, add, mul, mad, nrm, cross, dot, len, rng } from './kit.js';
import { buildTemplates, weld } from './shapes.js';
import { probeWGSL } from './shader.js';
import { eyes } from './site.js';

const SW = 32; //

class Grow {
  constructor(n = 1 << 16) {
    this.a = new Float32Array(n);
    this.u = new Uint32Array(this.a.buffer);
    this.n = 0;
  }
  take(k) {
    if (this.n + k > this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
      this.u = new Uint32Array(b.buffer);
    }
    const o = this.n;
    this.n += k;
    return o;
  }
  out() {
    return this.a.slice(0, this.n);
  }
}

//
function nearness() {
  const E = eyes();
  return (x, y, z) => {
    let b = 1e9;
    for (const e of E) {
      const d = Math.hypot(x - e[0], y - e[1], z - e[2]) * e[3];
      if (d < b) b = d;
    }
    return b;
  };
}

export async function traceMeshes(ctx, W, R, P) {
  const dev = ctx.device,
    near = nearness(),
    cap = ctx.param('workstrace', 1);
  const pos = new Grow(1 << 20),
    nor = new Grow(1 << 20),
    S = new Grow(1 << 20);
  //
  const quad = (a, b, c, d, n0, n1 = n0, n2 = n0, n3 = n0) => {
    const o = pos.take(12),
      q = nor.take(12),
      A = pos.a,
      N = nor.a;
    A[o] = a[0];
    A[o + 1] = a[1];
    A[o + 2] = a[2];
    A[o + 3] = b[0];
    A[o + 4] = b[1];
    A[o + 5] = b[2];
    A[o + 6] = c[0];
    A[o + 7] = c[1];
    A[o + 8] = c[2];
    A[o + 9] = d[0];
    A[o + 10] = d[1];
    A[o + 11] = d[2];
    const ns = [n0, n1, n2, n3];
    for (let k = 0; k < 4; k++) {
      N[q + k * 3] = ns[k][0];
      N[q + k * 3 + 1] = ns[k][1];
      N[q + k * 3 + 2] = ns[k][2];
    }
  };
  const sample = (w, foot, n, edge, e, f, t, dt, b, db, m, u) => {
    const o = S.take(SW),
      A = S.a;
    A[o] = w[0];
    A[o + 1] = w[1];
    A[o + 2] = w[2];
    A[o + 3] = foot;
    A[o + 4] = n[0];
    A[o + 5] = n[1];
    A[o + 6] = n[2];
    A[o + 7] = edge;
    A[o + 8] = e[0];
    A[o + 9] = e[1];
    A[o + 10] = e[2];
    A[o + 11] = e[3];
    A[o + 12] = f[0];
    A[o + 13] = f[1];
    A[o + 14] = f[2];
    A[o + 15] = f[3];
    A[o + 16] = t[0];
    A[o + 17] = t[1];
    A[o + 18] = t[2];
    A[o + 19] = dt;
    A[o + 20] = b[0];
    A[o + 21] = b[1];
    A[o + 22] = b[2];
    A[o + 23] = db;
    S.u[o + 24] = m[0];
    S.u[o + 25] = m[1];
    S.u[o + 26] = m[2];
    S.u[o + 27] = m[3];
    A[o + 28] = u[0];
    A[o + 29] = u[1];
    A[o + 30] = u[2];
    A[o + 31] = u[3];
  };
  const sunH = [L.SUN_DIR[0], 0, L.SUN_DIR[2]];
  const expo = (p, n) => (p.expo >= 0 ? p.expo : n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.15 : clamp(0.6 + 0.3 * dot(n, sunH)));
  const T0 = buildTemplates(),
    T = {};
  const inst = [];
  const tpl = (sh, l) => (T[sh * 4 + l] ||= weld(T0[sh][l]));
  for (const p of W.parts) {
    if (p.cl === CL.FARONLY || !p.gi) continue;
    const d = near(p.c[0], p.c[1], p.c[2]) / cap,
      size = 2 * Math.min(p.hy, p.hz) + (p.shape === SHAPE.TIE && p.mat === MAT.IRON ? 0.1 : 0);
    const px = (size * 900) / Math.max(d, 1);
    if (p.track && d > 260) continue;
    if (p.shape === SHAPE.PEBBLE) {
      if (d < 30) inst.push(p);
      continue;
    }
    if (px < (p.cl === CL.MAIN ? 0.15 : 0.7)) continue;
    const foot = Math.max(0.004, d / 900);
    //
    const cell = clamp(foot * 5, 0.03, 2);
    const { o, ax, ay, az, L: len_, hy, hz } = p;
    const W3 = (x, y, z) => [
      o[0] + ax[0] * x + ay[0] * y + az[0] * z,
      o[1] + ax[1] * x + ay[1] * y + az[1] * z,
      o[2] + ax[2] * x + ay[2] * y + az[2] * z,
    ];
    const D3 = (x, y, z) =>
      nrm([ax[0] * x + ay[0] * y + az[0] * z, ax[1] * x + ay[1] * y + az[1] * z, ax[2] * x + ay[2] * y + az[2] * z]);
    const flags = p.shape | (p.cast ? 128 : 0) | (p.rubble ? 1024 : 0);
    const isBox = p.shape === SHAPE.BOX || p.shape === SHAPE.TIE || p.shape === SHAPE.BLOCK;
    if (isBox) {
      const r = rng(Math.floor(p.seed * 65535) + 1),
        hm = Math.min(hy, hz),
        stone = p.mat === MAT.STONE;
      const bev =
        p.small || (p.mat === MAT.IRON && hm < 0.03)
          ? Math.min(hm * 0.3, 0.003)
          : stone
            ? Math.min(hm * 0.4, 0.02 + 0.05 * p.wear)
            : Math.min(hm * 0.4, 0.005 + 0.018 * p.wear);
      const useBev = (bev > foot * 0.5 && !stone) || (stone && px > 6),
        b0 = useBev ? bev : 0;
      const wood = p.mat === MAT.WOOD,
        amp = wood && p.uv ? 0.012 * (p.warp || 0) * Math.min(1, len_ / 3) : 0,
        bx = r.s(amp),
        bz = r.s(amp);
      const cut = p.cut;
      const X = (t, y, z) => {
        const bw = amp ? Math.sin(t * Math.PI) : 0;
        return W3(t * len_ + lerp(cut[0] * y + cut[1] * z, cut[2] * y + cut[3] * z, t), y + bx * bw, z + bz * bw);
      };
      const track = p.track || p.role === 'decktie';
      const nA =
        wood || p.mat === MAT.CLAD
          ? clamp(Math.ceil(len_ / (cell * (track ? 1.3 : wood ? 1.8 : 1))), 1, 48)
          : stone
            ? clamp(Math.round(len_ / cell), 2, 8)
            : 1;
      const F = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ];
      const proud = stone && p.wear > 0.4 ? 0.05 * p.wear : 0;
      const bump = stone ? rng(Math.floor(p.seed * 99991) + 3) : null;
      for (let f = 0; f < 4; f++) {
        const [fy, fz] = F[f],
          py = -fz,
          pz = fy,
          hf = fy ? hy : hz,
          hw = fy ? hz : hy;
        const N = D3(0, fy, fz),
          across = fy ? az : ay;
        if (p.track && wood && N[1] < -0.5) continue;
        const nB = stone
          ? clamp(Math.round((2 * hw) / cell), 2, 5)
          : (wood && !track) || p.mat === MAT.CLAD
            ? clamp(Math.round((2 * hw) / cell), 1, p.mat === MAT.CLAD ? 24 : 7)
            : wood
              ? clamp(Math.round((2 * hw) / (cell * 1.2)), 1, 3)
              : 1;
        const ext = [expo(p, N), 0, 0, 0];
        if (p.face) ext[0] = p.face[f];
        const m = [p.gi, p.mat, f, flags],
          sel = fy ? [0, 0, 1, 0] : [0, 1, 0, 0];
        const cw = hw - b0,
          grid = [];
        const relief = proud && nA > 1 && nB > 1;
        for (let k = 0; k <= nA; k++)
          for (let j = 0; j <= nB; j++) {
            const t = k / nA,
              w = ((j / nB) * 2 - 1) * cw;
            const lift = relief && k > 0 && k < nA && j > 0 && j < nB ? proud * bump.r(0.3, 1.2) : 0;
            const q = hf + lift,
              y = fy * q + py * w,
              z = fz * q + pz * w;
            grid.push(
              W3(
                t * len_ + lerp(cut[0] * y + cut[1] * z, cut[2] * y + cut[3] * z, t),
                y + (amp ? bx * Math.sin(t * Math.PI) : 0),
                z + (amp ? bz * Math.sin(t * Math.PI) : 0),
              ),
            );
          }
        const flip = dot(cross([ay[0] * py + az[0] * pz, ay[1] * py + az[1] * pz, ay[2] * py + az[2] * pz], ax), N) < 0;
        for (let k = 0; k < nA; k++)
          for (let j = 0; j < nB; j++) {
            const i0 = k * (nB + 1) + j,
              a = grid[i0],
              b = grid[i0 + 1],
              c = grid[i0 + nB + 2],
              e = grid[i0 + nB + 1];
            let n = N;
            if (relief) {
              n = nrm(cross(sub(c, a), sub(e, b)));
              if (dot(n, N) < 0) n = mul(n, -1);
              n = nrm(add(n, N));
            }
            if (flip) quad(a, e, c, b, n);
            else quad(a, b, c, e, n);
            const t = (k + 0.5) / nA,
              w = (((j + 0.5) / nB) * 2 - 1) * cw,
              y = fy * hf + py * w,
              z = fz * hf + pz * w;
            sample(
              W3(t * len_, y, z),
              foot,
              N,
              0,
              [t * len_, y, z, t],
              ext,
              mul(ax, len_ / nA),
              len_ / nA,
              mul(across, (2 * cw) / nB),
              (2 * cw) / nB,
              m,
              [0, sel[1], sel[2], 0],
            );
          }
        if (useBev) {
          const [gy, gz] = F[(f + 1) % 4],
            N2 = D3(0, gy, gz),
            NB = nrm(add(N, N2));
          const p1 = [fy * hy + py * cw, fz * hz + pz * cw],
            p2 = [fy * (hy - b0) + py * hw, fz * (hz - b0) + pz * hw];
          const ns = wood ? Math.ceil(nA / 2) : 1;
          for (let k = 0; k < ns; k++) {
            const t0 = k / ns,
              t1 = (k + 1) / ns,
              a = X(t0, ...p1),
              b = X(t0, ...p2),
              c = X(t1, ...p2),
              e = X(t1, ...p1);
            if (flip) quad(a, e, c, b, N, NB, NB, N);
            else quad(a, b, c, e, N, NB, NB, N);
            const y = (p1[0] + p2[0]) / 2,
              z = (p1[1] + p2[1]) / 2,
              t = (t0 + t1) / 2;
            sample(
              W3(t * len_, y, z),
              foot,
              NB,
              1,
              [t * len_, y, z, t],
              ext,
              mul(ax, len_ / ns),
              len_ / ns,
              mul(across, b0),
              b0,
              m,
              [0, sel[1], sel[2], 0],
            );
          }
        }
      }
      //
      const cy = hy,
        cz = hz;
      const ring = useBev
        ? [
            [cy, -cz + b0],
            [cy, cz - b0],
            [cy - b0, cz],
            [-cy + b0, cz],
            [-cy, cz - b0],
            [-cy, -cz + b0],
            [-cy + b0, -cz],
            [cy - b0, -cz],
          ]
        : [
            [cy, -cz],
            [cy, cz],
            [-cy, cz],
            [-cy, -cz],
          ];
      for (const e of [0, 1]) {
        if (wood && p.touch?.[e] && p.role !== 'brace' && p.role !== 'sway' && p.role !== 'girt') continue;
        const cs = e ? [cut[2], cut[3]] : [cut[0], cut[1]],
          sg = e ? 1 : -1,
          N = D3(sg, -cs[0] * sg, -cs[1] * sg),
          V = ring.map((q) => X(e, q[0], q[1]));
        const m = [p.gi, p.mat, 4 + e, flags];
        for (let k = 1; k < V.length - 1; k += 2) {
          const a = V[0],
            b = V[k],
            c = V[k + 1],
            g = V[Math.min(k + 2, V.length - 1)];
          if (dot(cross(sub(b, a), sub(c, a)), N) < 0) quad(a, g, c, b, N);
          else quad(a, b, c, g, N);
          sample(
            W3(e * len_, 0, 0),
            foot,
            N,
            0,
            [e * len_, 0, 0, e],
            [p.face ? p.face[0] : 0.6, 0, 0, 0],
            mul(ay, hy),
            0,
            mul(az, hz),
            hz,
            m,
            [0, 0, 1, 0],
          );
        }
      }
    } else {
      const t = tpl(p.shape, px > 40 ? 0 : px > 8 || p.shape === SHAPE.ROD ? 1 : 2),
        V = [];
      const taper = p.taper || 0;
      for (let k = 0; k < t.n; k++) {
        const q = k * 16,
          r = p.shape === SHAPE.ROD ? 1 - taper * t.v[q] : 1;
        V.push([
          W3(t.v[q] * len_, t.v[q + 1] * hy * r, t.v[q + 2] * hz * r),
          D3(t.v[q + 4] / len_, t.v[q + 5] / hy, t.v[q + 6] / hz),
        ]);
      }
      for (let k = 0; k < t.i.length; k += 3) {
        let i0 = t.i[k],
          i1 = t.i[k + 1],
          i2 = t.i[k + 2],
          i3 = i2;
        if (k + 5 < t.i.length && t.v[t.i[k + 3] * 16 + 9] === t.v[i0 * 16 + 9]) {
          const s = [t.i[k + 3], t.i[k + 4], t.i[k + 5]];
          for (let r = 0; r < 3; r++)
            if (s[r] === i0 && s[(r + 1) % 3] === i2) {
              i3 = s[(r + 2) % 3];
              k += 3;
              break;
            }
        }
        if (p.shape === SHAPE.ROD && t.v[i0 * 16 + 9] < 0.5 && len_ / (cell * 3) > 1.5 && px > 5) {
          //
          let A = [i0, i1, i2, i3].map((i) => ({ i, x: t.v[i * 16] }));
          const xs = A.map((q) => q.x),
            lo = Math.min(...xs),
            hi = Math.max(...xs);
          if (i3 !== i2 && hi > lo && xs.every((x) => x === lo || x === hi)) {
            let r0 = 0;
            while (!(A[r0].x === lo && A[(r0 + 3) % 4].x === hi)) {
              if (++r0 > 3) break;
            }
            if (r0 < 4) {
              A = [0, 1, 2, 3].map((j) => A[(r0 + j) % 4]);
              if (A[1].x === lo && A[2].x === hi) {
                const n = clamp(Math.ceil(((hi - lo) * len_) / (cell * 3)), 1, 24),
                  mixv = (u, v, w) => [lerp(u[0], v[0], w), lerp(u[1], v[1], w), lerp(u[2], v[2], w)];
                const [a, b, c, e] = A.map((q) => V[q.i]),
                  face = 0;
                for (let j = 0; j < n; j++) {
                  const u0 = j / n,
                    u1 = (j + 1) / n,
                    qa = mixv(a[0], e[0], u0),
                    qb = mixv(b[0], c[0], u0),
                    qc = mixv(b[0], c[0], u1),
                    qe = mixv(a[0], e[0], u1);
                  quad(qa, qb, qc, qe, a[1], b[1], b[1], a[1]);
                  const N = nrm(add(a[1], b[1])),
                    x = lerp(lo, hi, (u0 + u1) / 2) * len_;
                  sample(
                    mixv(qa, qc, 0.5),
                    foot,
                    N,
                    0,
                    [
                      x,
                      t.v[A[0].i * 16 + 1] * hy,
                      t.v[A[0].i * 16 + 2] * hz,
                      (t.v[A[0].i * 16 + 11] + t.v[A[1].i * 16 + 11]) / 2,
                    ],
                    [expo(p, N), 0, 0, 0],
                    mul(ax, ((hi - lo) * len_) / n),
                    ((hi - lo) * len_) / n,
                    sub(b[0], a[0]),
                    hy * 0.5,
                    [p.gi, p.mat, face, flags],
                    [0, 1, 0, 0],
                  );
                }
                continue;
              }
            }
          }
        }
        const a = V[i0],
          b = V[i1],
          c = V[i2],
          e = V[i3];
        quad(a[0], b[0], c[0], e[0], a[1], b[1], c[1], e[1]);
        const q = i0 * 16,
          q2 = i2 * 16,
          N = nrm(add(add(a[1], c[1]), b[1])),
          dx = Math.abs(t.v[q2] - t.v[q]) * len_;
        const w = [0, 1, 2].map((j) => (a[0][j] + b[0][j] + e[0][j]) / 3);
        let tb = sub(c[0], a[0]);
        if (len(tb) < 1e-5) tb = [0.01, 0.01, 0];
        sample(
          w,
          foot,
          N,
          t.v[q + 10],
          [
            ((t.v[q] + t.v[q2]) / 2) * len_,
            ((t.v[q + 1] + t.v[q2 + 1]) / 2) * hy,
            ((t.v[q + 2] + t.v[q2 + 2]) / 2) * hz,
            (t.v[q + 11] + t.v[q2 + 11]) / 2,
          ],
          [expo(p, N), 0, 0, 0],
          mul(ax, Math.max(dx, 0.01)),
          Math.max(dx, 0.01),
          mad(tb, sub(b[0], a[0]), 0.37),
          hy * 0.5,
          [p.gi, p.mat, t.v[q + 9] | 0, flags],
          [0, 1, 0.6, 0],
        );
      }
    }
  }
  //
  const bins = new Map(),
    bin0 = S.n / SW;
  for (const p of inst) {
    const k = Math.min(5, Math.floor(Math.abs(p.lat) / 0.5)) * 6 + Math.floor(p.seed * 5.99);
    let b = bins.get(k);
    if (!b) {
      bins.set(k, (b = { i: bin0 + bins.size, xf: [] }));
      sample(
        p.c,
        0.05,
        [0, 1, 0],
        0,
        [0, 0, 0, 0],
        [0.6, 0, 0, 0],
        [0.02, 0, 0],
        0.02,
        [0, 0, 0.02],
        0.02,
        [p.gi, p.mat, 0, p.shape],
        [0, 1, 0, 0],
      );
    }
    b.xf.push(
      p.ax[0] * p.L,
      p.ax[1] * p.L,
      p.ax[2] * p.L,
      p.ay[0] * p.hy,
      p.ay[1] * p.hy,
      p.ay[2] * p.hy,
      p.az[0] * p.hz,
      p.az[1] * p.hz,
      p.az[2] * p.hz,
      ...p.o,
    );
  }
  const pre = bin0;
  //
  const keys = new Map();
  for (const m of W.meshes.values()) if (m.i.length) (keys.get(m.key) || keys.set(m.key, []).get(m.key))[m.lod] = m;
  for (const lods of keys.values()) {
    const any = lods.find(Boolean),
      v0 = any.v,
      d0 = near(v0[0], v0[1], v0[2]) / cap;
    const want = any.key[0] === 't' ? (d0 < 60 ? 0 : d0 < 220 ? 1 : 2) : 0;
    const M = lods[want] || lods[1] || any,
      V = M.v,
      I = M.i;
    const get = (i) => Array.from(V.slice ? V.slice(i * 16, i * 16 + 16) : []);
    const nrmOf = (v) => [v[4], v[5], v[6]];
    const mixv = (a, b, w) => {
      const r = new Array(16);
      for (let j = 0; j < 16; j++) r[j] = a[j] + (b[j] - a[j]) * w;
      return r;
    };
    const emit = (a, b, c, e) => {
      const mat = a[8];
      quad(a, b, c, e, nrmOf(a), nrmOf(b), nrmOf(c), nrmOf(e));
      const m = mixv(mixv(a, c, 0.5), mixv(b, e, 0.5), 0.5),
        N = nrm(nrmOf(m));
      const foot = Math.max(0.013, near(m[0], m[1], m[2]) / 900);
      //
      const e1 = sub(b, a),
        e2 = sub(e, a),
        du1 = b[3] - a[3],
        dv1 = b[7] - a[7],
        du2 = e[3] - a[3],
        dv2 = e[7] - a[7],
        det = du1 * dv2 - du2 * dv1;
      let tu,
        tv,
        su = Math.max(Math.abs(du1), Math.abs(du2)),
        sv = Math.max(Math.abs(dv1), Math.abs(dv2));
      if (Math.abs(det) > 1e-9) {
        tu = mul(sub(mul(e1, dv2), mul(e2, dv1)), Math.max(su, 1e-3) / det);
        tv = mul(sub(mul(e2, du1), mul(e1, du2)), Math.max(sv, 1e-3) / det);
      } else {
        tu = e1;
        tv = e2;
      }
      su = Math.max(su, 1e-3);
      sv = Math.max(sv, 1e-3);
      if (len(tu) < 1e-4) tu = [0.1, 0, 0];
      if (len(tv) < 1e-4) tv = [0, 0.1, 0.05];
      sample(
        m,
        foot,
        N,
        0,
        [mat, m[9], m[10], a[11]],
        [m[12], m[13], m[14], -1e4],
        tu,
        0,
        tv,
        0,
        [0, mat, 0, 0],
        [m[3], m[7], su, sv],
      );
    };
    for (let k = 0; k < I.length; k += 3) {
      const a = get(I[k]),
        b = get(I[k + 1]),
        c = get(I[k + 2]);
      if (a[8] === MAT.MASONRY && a[9] < -2.5 && b[9] < -2.5) continue;
      //
      const Q = [a, b, c, c];
      if (k + 5 < I.length && I[k + 3] === I[k] && I[k + 4] === I[k + 2]) {
        Q[3] = get(I[k + 5]);
        k += 3;
      }
      const mat = a[8];
      if (mat === MAT.RAIL || mat === MAT.BORE || Q[3] === Q[2]) {
        emit(...Q);
        continue;
      }
      const d = near(a[0], a[1], a[2]) / cap,
        size = clamp((d / 900) * (d < 20 ? 8 : 10), 0.06, 3);
      const n1 = clamp(Math.ceil(len(sub(Q[1], Q[0])) / size), 1, 24),
        n2 = clamp(Math.ceil(len(sub(Q[3], Q[0])) / size), 1, 24);
      if (n1 * n2 === 1) {
        emit(...Q);
        continue;
      }
      const at = (i, j) => mixv(mixv(Q[0], Q[1], i / n1), mixv(Q[3], Q[2], i / n1), j / n2);
      let row = [];
      for (let i = 0; i <= n1; i++) row.push(at(i, 0));
      for (let j = 0; j < n2; j++) {
        const nx = [];
        for (let i = 0; i <= n1; i++) nx.push(at(i, j + 1));
        for (let i = 0; i < n1; i++) emit(row[i], row[i + 1], nx[i + 1], nx[i]);
        row = nx;
      }
    }
  }
  //
  const nC = S.n / SW,
    skip = bins.size;
  const mod = dev.createShaderModule({ label: 'works.probe', code: probeWGSL(P.A, L.SUN_DIR) });
  const info = await mod.getCompilationInfo();
  const err = info.messages.filter((m) => m.type === 'error');
  if (err.length)
    throw new Error(
      'works probe: ' +
        err
          .slice(0, 4)
          .map((m) => m.lineNum + ' ' + m.message)
          .join('; '),
    );
  const pipe = await dev.createComputePipelineAsync({
    label: 'works.probe',
    layout: 'auto',
    compute: { module: mod, entryPoint: 'main' },
  });
  const BATCH = 1 << 16;
  const inb = dev.createBuffer({ size: BATCH * SW * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const outb = dev.createBuffer({ size: BATCH * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = dev.createBuffer({ size: BATCH * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const U3 = R.ubuf[3],
    U23 = R.ubuf[23];
  R.ubuf[23] = 1e5;
  R.ubuf[3] = 0;
  dev.queue.writeBuffer(R.ubo, 0, R.ubuf, 0, 28);
  const res = new Uint8Array(nC * 8);
  const bg = dev.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      ...R.res,
      { binding: 5, resource: dev.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      { binding: 6, resource: { buffer: inb } },
      { binding: 7, resource: { buffer: outb } },
    ],
  });
  for (let s0 = 0; s0 < nC; s0 += BATCH) {
    const n = Math.min(BATCH, nC - s0);
    dev.queue.writeBuffer(inb, 0, S.a, s0 * SW, n * SW);
    const enc = dev.createCommandEncoder();
    const cp = enc.beginComputePass();
    cp.setPipeline(pipe);
    cp.setBindGroup(0, bg);
    cp.dispatchWorkgroups(Math.ceil(n / 64));
    cp.end();
    enc.copyBufferToBuffer(outb, 0, rb, 0, n * 8);
    dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ, 0, n * 8);
    res.set(new Uint8Array(rb.getMappedRange(0, n * 8)), s0 * 8);
    rb.unmap();
  }
  R.ubuf[3] = U3;
  R.ubuf[23] = U23;
  dev.queue.writeBuffer(R.ubo, 0, R.ubuf, 0, 28);
  inb.destroy();
  outb.destroy();
  rb.destroy();
  const nG = nC - skip,
    alb = new Float32Array(nG * 12),
    rough = new Float32Array(nG * 4),
    metal = new Float32Array(nG * 4),
    idx = new Uint32Array(nG * 6);
  const lut = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
  const mean = {};
  for (let gI = 0; gI < nG; gI++) {
    const i = gI < pre ? gI : gI + skip;
    if (res[i * 8 + 5] < 40) continue;
    const r = lut[res[i * 8]],
      g = lut[res[i * 8 + 1]],
      b = lut[res[i * 8 + 2]],
      ro = res[i * 8 + 3] / 255,
      me = res[i * 8 + 4] / 255;
    const key = S.u[i * SW + 25],
      mm = (mean[key] ||= [0, 0, 0, 0]);
    mm[0] += r;
    mm[1] += g;
    mm[2] += b;
    mm[3]++;
    for (let k = 0; k < 4; k++) {
      const v = gI * 4 + k;
      alb[v * 3] = r;
      alb[v * 3 + 1] = g;
      alb[v * 3 + 2] = b;
      rough[v] = ro;
      metal[v] = me;
    }
    const v = gI * 4;
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], gI * 6);
  }
  if (ctx.param('worksspread', 0)) {
    //
    const by = new Map(W.parts.filter((p) => p.uv).map((p) => [p.gi, p])),
      acc = new Map();
    for (let i = 0; i < nC; i++) {
      const o = i * SW,
        p = S.u[o + 25] === MAT.WOOD && by.get(S.u[o + 24]);
      if (!p || Math.abs(S.a[o + 5]) > 0.7) continue;
      let m = acc.get(p);
      if (!m) acc.set(p, (m = [0, 0, 0, 0]));
      for (let k = 0; k < 3; k++) m[k] += lut[res[i * 8 + k]];
      m[3]++;
    }
    W.spread = [...acc].map(([p, m]) => [m[0] / m[3], m[1] / m[3], m[2] / m[3], p.role, p.year]);
  }
  for (const k in mean) mean[k] = [...mean[k].slice(0, 3).map((x) => +(x / mean[k][3]).toFixed(3)), mean[k][3]];
  W.traceStats = mean;
  const meshes = [{ positions: pos.out(), normals: nor.out(), indices: idx, albedo: alb, rough, metal, f0: 0.03 }];
  const lt = tpl(SHAPE.PEBBLE, 1);
  let bi = 0;
  for (const b of bins.values()) {
    const pp = new Float32Array(lt.n * 3),
      nn = new Float32Array(lt.n * 3),
      turn = bi++ % 3;
    for (let k = 0; k < lt.n; k++) {
      const q = k * 16,
        sx = 1 + (turn - 1) * 0.15 * lt.v[q + 2];
      pp.set([0.5 + (lt.v[q] - 0.5) * sx, lt.v[q + 1], lt.v[q + 2]], k * 3);
      nn.set([lt.v[q + 4], lt.v[q + 5], lt.v[q + 6]], k * 3);
    }
    meshes.push({
      positions: pp,
      normals: nn,
      indices: lt.i,
      transforms: new Float32Array(b.xf),
      albedo: [0, 1, 2].map((c) => lut[res[b.i * 8 + c]]),
      rough: 0.9,
      f0: 0.03,
    });
  }
  //
  const wp = [],
    wi = [];
  for (const w of W.wires) {
    const ax = nrm(sub(w.b, w.a)),
      d = near(w.a[0], w.a[1], w.a[2]),
      r = Math.max(w.r, Math.min(0.02, d / 4000));
    const u = nrm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      v = cross(ax, u),
      n = len(sub(w.b, w.a)) > 10 ? 12 : 1,
      base = wp.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        c = [lerp(w.a[0], w.b[0], t), lerp(w.a[1], w.b[1], t) - 4 * t * (1 - t) * w.sag, lerp(w.a[2], w.b[2], t)];
      for (let k = 0; k < 3; k++) {
        const g = k * 2.094;
        wp.push(...mad(mad(c, u, Math.cos(g) * r), v, Math.sin(g) * r));
      }
      if (i)
        for (let k = 0; k < 3; k++) {
          const a = base + (i - 1) * 3 + k,
            b = base + (i - 1) * 3 + ((k + 1) % 3);
          wi.push(a, b, b + 3, a, b + 3, a + 3);
        }
    }
  }
  if (wi.length)
    meshes.push({
      positions: new Float32Array(wp),
      indices: new Uint32Array(wi),
      albedo: [0.05, 0.048, 0.046],
      rough: 0.5,
      coverage: 0.8,
    });
  return { meshes };
}
