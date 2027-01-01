import { Mesh, VF, rng, norm, cross, sub, add, mul, dot, len } from '../../core/mesh.js';

import { pieceGeo } from './surf-food.js';
export const KV = 20;
export const MAT = {
  noodle: 0,
  sprout: 1,
  scallion: 2,
  cabbage: 3,
  beef: 4,
  chili: 5,
  carrot: 6,
  onion: 7,
  drop: 8,
  wokIn: 10,
  wokOut: 11,
  iron: 12,
  steel: 13,
  range: 14,
  cast: 15,
  brass: 16,
  wood: 17,
  glaze: 18,
  glass: 19,
  liquid: 20,
  plastic: 21,
  cloth: 22,
  emit: 23,
  raw: 24,
  paper: 25,
  rubber: 26,
  ladle: 27,
  rim: 28,
};

export class Geo {
  constructor(cap = 1 << 16) {
    this.v = new Float32Array(cap * KV);
    this.idx = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
  }
  vert(x, y, z, fa, nx, ny, nz, fb, u, w, bl, mat, c, p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 1) {
    if ((this.nv + 1) * KV > this.v.length) {
      const n = new Float32Array(this.v.length * 2);
      n.set(this.v);
      this.v = n;
    }
    const v = this.v,
      o = this.nv * KV;
    v[o] = x;
    v[o + 1] = y;
    v[o + 2] = z;
    v[o + 3] = fa;
    v[o + 4] = nx;
    v[o + 5] = ny;
    v[o + 6] = nz;
    v[o + 7] = fb;
    v[o + 8] = u;
    v[o + 9] = w;
    v[o + 10] = bl;
    v[o + 11] = mat;
    v[o + 12] = c[0];
    v[o + 13] = c[1];
    v[o + 14] = c[2];
    v[o + 15] = p0;
    v[o + 16] = p1;
    v[o + 17] = p2;
    v[o + 18] = p3;
    v[o + 19] = p4;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const n = new Uint32Array(this.idx.length * 2);
      n.set(this.idx);
      this.idx = n;
    }
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  addMesh(M, frame, seed = 0) {
    const b = this.nv,
      v = M.v;
    for (let i = 0; i < M.nv; i++) {
      const o = i * VF;
      this.vert(
        v[o],
        v[o + 1],
        v[o + 2],
        frame,
        v[o + 3],
        v[o + 4],
        v[o + 5],
        frame,
        v[o + 6],
        v[o + 7],
        0,
        v[o + 11],
        [v[o + 8], v[o + 9], v[o + 10]],
        v[o + 12],
        v[o + 13],
        v[o + 14],
        seed,
        v[o + 15],
      );
    }
    for (let i = 0; i < M.ni; i += 3) this.tri(b + M.idx[i], b + M.idx[i + 1], b + M.idx[i + 2]);
  }
  data() {
    return { v: this.v.slice(0, this.nv * KV), idx: this.idx.slice(0, this.ni), nv: this.nv, ni: this.ni };
  }
}

export const FOODCOL = {
  noodle: [
    [0.6, 0.42, 0.2],
    [0.56, 0.38, 0.17],
    [0.64, 0.47, 0.24],
    [0.52, 0.34, 0.15],
    [0.6, 0.44, 0.22],
  ],
  sprout: [0.62, 0.56, 0.42],
  scallion: [0.09, 0.2, 0.04],
  cabbage: [0.2, 0.24, 0.08],
  beef: [0.2, 0.1, 0.055],
  chili: [0.36, 0.06, 0.02],
  carrot: [0.58, 0.22, 0.04],
  onion: [0.46, 0.38, 0.24],
};

export function foodGeo(G, F, base, o = {}) {
  const R = rng(11),
    C = { ...FOODCOL, ...(o.col || {}) },
    thick = o.thick ?? 0.85,
    sub_ = o.sub ?? 2,
    sides = o.sides ?? 8;
  const lod = o.lod && !o.coarse ? 1 : 0,
    nsub = lod ? Math.min(sub_, o.geo?.sub ?? 1) : sub_,
    nsides = lod ? Math.min(sides, o.geo?.sides ?? 4) : sides;
  const names = ['noodle', 'sprout', 'scallion', 'cabbage', 'beef', 'chili', 'carrot', 'onion'];
  for (const b of F.bodies) {
    if (pieceGeo && pieceGeo(G, F, b, base, o, R)) continue;
    const f0 = base + b.i0,
      seed = b.seed,
      k = R.r(0.85, 1.12),
      kind = b.kind;
    const ch = (i) => F.char[b.i0 + i] / 255,
      sc = (i) => (F.sauce ? F.sauce[b.i0 + i] : 0.5);
    if (b.rails === 1) {
      const m = b.n,
        col = (kind === 0 ? C.noodle[R.i(C.noodle.length)] : C[names[kind]]).map((c) => c * k);
      const vk = o.veg ?? 1,
        rad =
          kind === 0
            ? b.rad * thick * R.r(0.8, 1.2)
            : kind === 1
              ? 0.0016
              : kind === 2
                ? 0.0036 * vk * R.r(0.8, 1.25)
                : 0.0024 * vk * R.r(0.85, 1.15);
      const flat = kind === 0 ? (o.flat ?? 0.85) * R.r(0.9, 1.05) : kind === 6 ? 0.6 : kind === 2 ? 0.4 : 1,
        sq = kind === 6 ? 0.5 : kind === 0 ? 0.9 : kind === 2 ? 0.7 : 1;
      const S = o.coarse ? 1 : kind === 0 ? nsub : lod ? 2 : 3,
        NS = o.coarse ? 4 : kind === 1 ? (lod ? 4 : 6) : kind === 2 ? (lod ? 6 : 10) : nsides,
        all = (m - 1) * S + 1,
        tw = R() * 6.28;
      const grow = lod && NS < 6 ? 1.1 : 1;
      const cut = kind === 2 || kind === 6,
        slant = kind === 2 ? 0.005 : 0,
        twins = kind === 0 && o.twins ? Math.floor(o.twins + (o.twins % 1 ? R() : 0)) : 0;
      for (let w = 0; w <= twins; w++) {
        const j0 = w ? Math.floor(R() * all * 0.25) : 0,
          j1 = w ? all - 1 - Math.floor(R() * all * 0.25) : all - 1,
          rings = j1 - j0 + 1,
          v0 = G.nv,
          ph = R() * 6.28,
          ph2 = (w / Math.max(1, twins)) * 6.28 + R();
        const cc = w ? (R() < 0.4 ? col : C.noodle[R.i(C.noodle.length)]).map((c) => c * R.r(0.9, 1.1)) : col,
          sd = w ? (seed + w * 0.37) % 1 : seed,
          amp = w ? rad * R.r(1.5, 1.9) : 0,
          wf = R.r(1, 3),
          fan = R.r(0.5, 2.5) * (o.fan ?? 1),
          wan = (o.wander ?? 1) * R.r(0.5, 1.5),
          wph = R() * 6.28,
          rk = R.r(0.88, 1.12);
        const L = cut
          ? [
              [j0, 0.01, 0, -9],
              [j0, 0.95, 0, -9],
              [j0, 1, 0, 0],
            ]
          : lod
            ? [[j0, 0.3, -rad * 0.8, -1.5]]
            : [
                [j0, 0.05, -rad * 0.9, -3],
                [j0, 0.7, -rad * 0.5, -0.8],
              ];
        for (let j = cut ? 1 : 0; j < rings - (cut ? 1 : 0); j++) L.push([j0 + j, 1, 0, 0]);
        if (cut) L.push([j1, 1, 0, 0], [j1, 0.95, 0, 9], [j1, 0.01, 0, 9]);
        else if (lod) L.push([j1, 0.3, rad * 0.8, 1.5]);
        else L.push([j1, 0.7, rad * 0.5, 0.8], [j1, 0.05, rad * 0.9, 3]);
        for (const [jj, rs, ext, tilt] of L) {
          const i = Math.min(m - 2, Math.floor(jj / S)),
            s = (jj - i * S) / S,
            u = jj / (all - 1);
          const e2 = Math.abs(((jj - j0) / (rings - 1)) * 2 - 1),
            oa = ph2 + u * wf + 1.2 * Math.sin(u * b.len * 40 + wph),
            orad =
              amp *
              (1 + fan * e2 ** 3 + wan * 2.2 * Math.max(0, Math.sin(ph + u * b.len * 28)) ** 2) *
              (o.tuck ? 1 - o.tuck * e2 ** 6 : 1);
          const cr = kind === 0 ? (o.crimp ?? 0) * rad : 0,
            cw = u * b.len * (o.crimpF ?? 260) + wph;
          const ox = Math.cos(oa) * orad + cr * Math.sin(cw) * (0.7 + 0.3 * Math.sin(cw * 0.23 + ph)),
            oy = Math.sin(oa) * orad + cr * 0.6 * Math.sin(cw * 0.8 + 1.5);
          let r =
            rad *
            rk *
            (1 +
              0.08 * Math.sin(ph + u * 11) +
              0.06 * Math.sin(ph * 2 + u * 29) +
              (kind === 0 ? 0.05 * Math.sin(ph * 3 + u * b.len * 300) : 0)) *
            (kind === 0 ? 1 - 0.25 * e2 ** 16 : 1);
          if (kind === 1) r *= u < 0.16 ? 1.0 + 1.2 * Math.sin((u / 0.16) * Math.PI) : 1 - 0.55 * (u - 0.16);
          r *= rs * grow;
          const c = ch(i) * (1 - s) + ch(i + 1) * s,
            hard = Math.abs(tilt) > 5,
            sv = kind === 0 ? sc(i) * (1 - s) + sc(i + 1) * s : 1;
          for (let q = 0; q <= NS; q++) {
            const a = tw + (kind === 0 ? u * 5 + Math.sin(u * 9 + ph) : 0) + (q / NS) * 6.2832,
              c0 = Math.cos(a),
              s0 = Math.sin(a),
              ca = Math.sign(c0) * Math.abs(c0) ** sq,
              sa = Math.sign(s0) * Math.abs(s0) ** sq;
            const endw = slant * c0 * (u * 2 - 1);
            G.vert(
              ox + ca * r,
              oy + sa * r * flat,
              ext + endw,
              f0 + i,
              hard ? 0 : c0,
              hard ? 0 : s0 / flat,
              hard ? Math.sign(tilt) : tilt,
              f0 + i + 1,
              u * b.len,
              (q / NS) * 6.2832 * rad,
              s,
              kind,
              cc,
              c,
              u,
              q / NS,
              sd,
              hard ? 2 : sv,
            );
          }
        }
        for (let j = 0; j < L.length - 1; j++)
          for (let q = 0; q < NS; q++) {
            const a = v0 + j * (NS + 1) + q;
            G.quad(a, a + 1, a + NS + 2, a + NS + 1);
          }
      }
    } else {
      const m = b.n / 2,
        col = C[names[kind]].map((c) => c * k);
      const th = { 3: 0.0014, 4: 0.0026, 5: 0.0026, 7: 0.0024 }[kind],
        over = { 3: 0.006, 4: 0.004, 5: 0.003, 7: 0.003 }[kind];
      const S = o.coarse ? 1 : lod ? 2 : 4,
        NS = o.coarse ? 8 : lod ? 10 : 16,
        rings = (m - 1) * S + 1,
        v0 = G.nv,
        ph = R() * 6.28,
        ph2 = R() * 6.28,
        ph3 = R() * 6.28,
        hw = b.wid / 2 + over,
        seg = b.len / (m - 1);
      const E = o.coarse ? 1 : lod ? 2 : 3,
        rows = rings + 2 * E,
        P = [],
        A = [];
      for (let j = 0; j < rows; j++) {
        const jr = j - E,
          jj = Math.min(rings - 1, Math.max(0, jr)),
          e = jr < 0 ? jr / E : jr >= rings ? (jr - rings + 1) / E : 0;
        const u = jj / (rings - 1),
          uu = j / (rows - 1),
          endk = Math.sqrt(Math.max(0.15, 1 - e * e * 0.85));
        const body = Math.sin(Math.PI * (0.08 + 0.84 * uu));
        let prof =
          kind === 3
            ? 0.55 + 0.45 * body + 0.18 * Math.sin(ph + uu * 8) + 0.1 * Math.sin(ph3 + uu * 19)
            : kind === 4
              ? 0.78 +
                0.22 * body +
                0.1 * Math.sin(ph + uu * 7) +
                0.08 * Math.sin(ph2 + uu * 17) +
                0.04 * Math.sin(ph3 + uu * 31)
              : kind === 5
                ? 0.85 + 0.15 * body
                : 0.5 + 0.5 * body;
        const ext = e * over * (kind === 4 ? 1.4 : 1.1);
        for (let q = 0; q <= NS; q++) {
          const a = (q / NS) * 6.2832,
            ca = Math.cos(a),
            sa = Math.sin(a),
            sq = kind === 4 ? 0.6 : kind === 5 ? 0.7 : 0.9,
            X = Math.sign(ca) * Math.abs(ca) ** sq,
            Y = Math.sign(sa) * Math.abs(sa) ** sq;
          let x = X * hw * prof * endk,
            y = Y * th * (0.3 + 0.7 * endk);
          if (kind === 3) {
            y *= 0.6 + 1.6 * Math.max(0, 1 - Math.abs(X) * 3) * (1 - 0.6 * uu);
            y +=
              0.006 * Math.sin(ph2 + uu * 7 + X * 2.5) * X * X +
              0.006 * X * X * Math.sin(ph) +
              0.002 * Math.sin(uu * 25 + X * 6 + ph3) * Math.abs(X);
          }
          if (kind === 5) y += 0.004 * (X * X - 0.4);
          if (kind === 7) y += 0.005 * (X * X - 0.4);
          if (kind === 4) {
            y *=
              (1 + 0.3 * Math.sin(ph + uu * 11 + X * 3) + 0.15 * Math.sin(ph2 + uu * 23 - X * 5)) * (1 - 0.4 * X * X);
            x += 0.0015 * Math.sin(ph3 + uu * 13);
            y += 0.003 * (X * X - 0.4) * Math.sin(ph3 + uu * 4) + 0.0025 * Math.sin(ph + uu * 6) * (X + 0.3);
          }
          P.push([x + b.wid / 2, y, (jj / S) * seg + ext]);
          A.push([jj, ext, X, sa, uu]);
        }
      }
      const at = (j, q) => P[Math.min(rows - 1, Math.max(0, j)) * (NS + 1) + ((q + NS) % NS)];
      for (let j = 0; j < rows; j++)
        for (let q = 0; q <= NS; q++) {
          const p = at(j, q),
            [jj, ext, X, sa, uu] = A[j * (NS + 1) + q],
            i = Math.min(m - 2, Math.floor(jj / S)),
            s = (jj - i * S) / S;
          const du = sub(at(j, q + 1), at(j, q - 1)),
            dv = sub(at(j + 1, q), at(j - 1, q));
          let n = norm(cross(du, dv));
          if (j === 0 || j === rows - 1) n = norm([n[0] * 0.3, n[1] * 0.3, j ? 1 : -1]);
          const c = ch(i * 2) * (1 - s) + ch(i * 2 + 2) * s;
          G.vert(
            p[0],
            p[1],
            ext,
            f0 + i * 2,
            n[0],
            n[1],
            n[2],
            f0 + i * 2 + 2,
            uu * b.len,
            X * hw,
            s,
            kind,
            col,
            c,
            uu,
            X,
            seed,
            sa,
          );
        }
      for (let j = 0; j < rows - 1; j++)
        for (let q = 0; q < NS; q++) {
          const a = v0 + j * (NS + 1) + q;
          G.quad(a, a + 1, a + NS + 2, a + NS + 1);
        }
    }
  }
}

export function dropGeo(G, n, base) {
  const M = new Mesh(64);
  M.s(MAT.drop, [0.5, 0.3, 0.1]);
  M.sphere(0, 0, 0, 1, 1, 1, 8);
  for (let i = 0; i < n; i++) G.addMesh(M, base + i, (i * 0.618) % 1);
}

export function stuckGeo(G, F, frame, n = 160) {
  const R = rng(31),
    K = 0.115 / (0.21 * 0.21),
    wear = F.wear,
    at = (x, z) => {
      const i = Math.floor(((x / 0.21) * 0.5 + 0.5) * 128),
        j = Math.floor(((z / 0.21) * 0.5 + 0.5) * 128);
      return i < 0 || j < 0 || i > 127 || j > 127 ? 0 : wear[j * 128 + i] / 255;
    };
  const near = (x, z) => {
    let s = 0;
    for (let k = 0; k < 8; k++) s += at(x + Math.cos(k * 0.785) * 0.02, z + Math.sin(k * 0.785) * 0.02);
    return Math.max(at(x, z), s / 8);
  };
  const cols = [
    [0.24, 0.13, 0.05],
    [0.17, 0.09, 0.035],
    [0.32, 0.2, 0.09],
    [0.1, 0.05, 0.025],
    [0.06, 0.1, 0.025],
    [0.3, 0.25, 0.17],
  ];
  let made = 0,
    cx = 0,
    cz = 0;
  for (let tries = 0; made < n && tries < n * 60; tries++) {
    if (tries % 14 === 0) {
      const a = R() * 6.283,
        r = 0.06 + 0.12 * Math.sqrt(R());
      cx = Math.cos(a) * r;
      cz = Math.sin(a) * r;
    }
    const x0 = cx + R.r(-0.02, 0.02),
      z0 = cz + R.r(-0.02, 0.02),
      r0 = Math.hypot(x0, z0);
    if (r0 > 0.195) continue;
    const w = near(x0, z0);
    if (R() > w * 2 + 0.01) continue;
    made++;
    const strand = R() < 0.25,
      L = strand ? R.r(0.01, 0.028) : R.r(0.0015, 0.005),
      rad = strand ? R.r(0.0013, 0.0018) : R.r(0.0008, 0.002);
    const ci = strand ? R.i(4) : R() < 0.75 ? R.i(4) : 4 + R.i(2),
      col = cols[ci].map((c) => c * R.r(0.8, 1.1)),
      seed = R(),
      mat = ci === 4 ? 2 : 0;
    let a = R() * 6.283,
      x = x0,
      z = z0;
    const m = strand ? 8 : 4,
      NS = 5,
      v0 = G.nv,
      bend = R.r(-0.35, 0.35);
    for (let i = 0; i <= m; i++) {
      const u = i / m,
        e = Math.sin(Math.PI * (0.06 + 0.88 * u)),
        rr = rad * (strand ? 0.5 + 0.5 * Math.sqrt(e) : Math.sqrt(e));
      const nx = -2 * K * x,
        nz = -2 * K * z,
        nl = Math.hypot(nx, 1, nz),
        N = [nx / nl, 1 / nl, nz / nl];
      let T = [Math.cos(a), 0, Math.sin(a)];
      const d = T[0] * N[0] + T[2] * N[2];
      T = norm([T[0] - d * N[0], -d * N[1], T[2] - d * N[2]]);
      const Sd = cross(N, T);
      const y = K * (x * x + z * z) + 0.0012;
      for (let q = 0; q <= NS; q++) {
        const an = (q / NS) * Math.PI,
          c = Math.cos(an),
          s = Math.sin(an),
          dir = [Sd[0] * c + N[0] * s, Sd[1] * c + N[1] * s, Sd[2] * c + N[2] * s];
        G.vert(
          x + Sd[0] * c * rr * (strand ? 1 : 1.4) + N[0] * s * rr * 0.7,
          y + Sd[1] * c * rr + N[1] * s * rr * 0.7,
          z + Sd[2] * c * rr * (strand ? 1 : 1.4) + N[2] * s * rr * 0.7,
          frame,
          dir[0],
          dir[1],
          dir[2],
          frame,
          u * L,
          (q / NS) * 0.004,
          0,
          mat,
          col,
          0.5,
          u,
          (q / NS) * 0.5,
          seed,
          mat === 0 ? 0.7 : 1,
        );
      }
      x += (Math.cos(a) * L) / m;
      z += (Math.sin(a) * L) / m;
      a += bend;
    }
    for (let i = 0; i < m; i++)
      for (let q = 0; q < NS; q++) {
        const v = v0 + i * (NS + 1) + q;
        G.quad(v, v + 1, v + NS + 2, v + NS + 1);
      }
  }
}
