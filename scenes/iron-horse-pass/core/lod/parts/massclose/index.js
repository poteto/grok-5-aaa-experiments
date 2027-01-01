//
//
//
//
import { MASSES, RIM, KNOBS, EDGE, HOLD } from './layout.js';

const X0 = -94,
  Y0 = -30,
  CS = 0.1,
  W = 512,
  H = 288,
  N = W * H;
const AMP = 3,
  Z0 = 12;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (i, j) => {
  let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
//
const jag = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    p = hash(i, j),
    q = hash(i + 1, j),
    r = hash(i, j + 1),
    s = hash(i + 1, j + 1);
  return (u + v < 1 ? p + (q - p) * u + (r - p) * v : s + (r - s) * (1 - u) + (q - s) * (1 - v)) - 0.5;
};
const line = (L, x) => {
  let i = 0;
  while (i < L.length - 2 && L[i + 1][0] < x) i++;
  const [xa, a] = L[i],
    [xb, b] = L[i + 1];
  return a + (b - a) * cl((x - xa) / (xb - xa), 0, 1);
};

function blur(A, r) {
  const T = new Float32Array(N),
    O = new Float32Array(N),
    k = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    let s = 0;
    const o = y * W;
    for (let x = -r; x <= r; x++) s += A[o + cl(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      T[o + x] = s * k;
      s += A[o + Math.min(W - 1, x + r + 1)] - A[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += T[cl(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      O[y * W + x] = s * k;
      s += T[Math.min(H - 1, y + r + 1) * W + x] - T[Math.max(0, y - r) * W + x];
    }
  }
  return O;
}
//
const nrm = [0, 0];
function inside(poly, x, y) {
  let d = 1e9,
    inn = false,
    nx = 0,
    ny = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0],
      ay = poly[j][1],
      bx = poly[i][0],
      by = poly[i][1],
      ex = bx - ax,
      ey = by - ay,
      px = x - ax,
      py = y - ay;
    const t = cl((px * ex + py * ey) / (ex * ex + ey * ey), 0, 1),
      qx = px - ex * t,
      qy = py - ey * t,
      e = qx * qx + qy * qy;
    if (e < d) {
      d = e;
      nx = qx;
      ny = qy;
    }
    if (ay > y !== by > y && x < ax + ((y - ay) * ex) / ey) inn = !inn;
  }
  d = Math.sqrt(d) || 1e-6;
  const sg = inn ? -1 / d : 1 / d;
  nrm[0] = nx * sg;
  nrm[1] = ny * sg;
  return inn ? d : -d;
}

//
function kink(p, a) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    let [ax, ay] = p[i],
      [bx, by] = p[(i + 1) % p.length];
    out.push([ax, ay]);
    const L = Math.hypot(bx - ax, by - ay),
      n = Math.floor(L / 1.6);
    if (n < 1 || !a) continue;
    const flip = ax + ay * 0.37 > bx + by * 0.37;
    if (flip) [ax, ay, bx, by] = [bx, by, ax, ay];
    const nx = -(by - ay) / L,
      ny = (bx - ax) / L,
      sd = Math.round(ax * 10 + ay * 7),
      mid = [];
    for (let k = 1; k <= n; k++) {
      const t = (k + 0.6 * (hash(sd, k) - 0.5)) / (n + 1),
        o = (hash(sd + 5, k * 3) - 0.5) * 2 * a;
      mid.push([ax + (bx - ax) * t + nx * o, ay + (by - ay) * t + ny * o]);
    }
    if (flip) mid.reverse();
    out.push(...mid);
  }
  return out;
}

//
export function survey(pc) {
  const P = pc.pos,
    D = new Float32Array(N).fill(-1e9),
    S = new Float32Array(N),
    C = new Float32Array(N),
    A = pc.atlas,
    L = A?.lit,
    uv = pc.uv;
  for (let i = 0, n = P.length / 3; i < n; i++) {
    const gx = ((P[i * 3] - X0) / CS) | 0,
      gy = ((P[i * 3 + 1] - Y0) / CS) | 0;
    if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
    const o = gy * W + gx,
      z = P[i * 3 + 2];
    if (z > D[o]) {
      D[o] = z;
      C[o] = 1;
      S[o] =
        L && uv
          ? (L[(cl((uv[i * 2 + 1] * A.h) | 0, 0, A.h - 1) * A.w + cl((uv[i * 2] * A.w) | 0, 0, A.w - 1)) * 4 + 2] /
              255) *
            (pc.lit ? pc.lit[i * 4 + 2] / 255 : 1)
          : 1;
    }
  }
  for (let pass = 0; pass < 3; pass++)
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const o = y * W + x;
        if (C[o]) continue;
        let b = -1e9,
          s = 0,
          c = 0;
        for (let k = 0; k < 4; k++) {
          const q = o + (k === 0 ? -1 : k === 1 ? 1 : k === 2 ? -W : W);
          if (C[q]) {
            c++;
            if (D[q] > b) {
              b = D[q];
              s = S[q];
            }
          }
        }
        if (c >= 2) {
          D[o] = b;
          S[o] = s;
          C[o] = 1;
        }
      }
  const Cb = blur(C, 14),
    Db = blur(
      D.map((v, i) => (C[i] ? v : 0)),
      14,
    ),
    Sb = blur(S, 6),
    Cs = blur(C, 6);
  for (let i = 0; i < N; i++) {
    Db[i] = Cb[i] > 0.01 ? Db[i] / Cb[i] : 20;
    Sb[i] = Cs[i] > 0.01 ? Sb[i] / Cs[i] : 0;
  }
  return { D, C, Db, Sb };
}

//
const G3 = [0, 0, 0];
function slabAt(m, u, v) {
  let h = m.h + (m.sx || 0) * u + (m.sy || 0) * v,
    gx = m.sx || 0,
    gy = m.sy || 0;
  if (m.f)
    for (const f of m.f) {
      const q = u * f[0] + v * f[1] - f[2];
      if (q > 0) {
        h -= q * f[3];
        gx -= f[0] * f[3];
        gy -= f[1] * f[3];
      }
    }
  if (m.s)
    for (const f of m.s) {
      const q = u * f[0] + v * f[1] - f[2];
      h += f[3] * sm(-0.05, 0.05, q);
      if (f[4] && q > 0) {
        h += f[4] * q * f[0] + (f[5] || 0) * q * f[1];
        gx += f[4];
        gy += f[5] || 0;
      }
    }
  G3[0] = h;
  G3[1] = gx;
  G3[2] = gy;
}

export function bake(pc, sun, K0 = {}, masses = MASSES, rim = RIM, sv = survey(pc)) {
  const K = { ...KNOBS, ...K0 },
    { D, C, Db, Sb } = sv;
  const O = new Float32Array(N).fill(K.back),
    GX = new Float32Array(N),
    GY = new Float32Array(N),
    T = new Float32Array(N),
    F = new Float32Array(N),
    E = new Float32Array(N);
  //
  const WX = new Float32Array(N),
    WY = new Float32Array(N);
  for (let gy = 0; gy < H; gy++)
    for (let gx = 0; gx < W; gx++) {
      const x = X0 + (gx + 0.5) * CS,
        y = Y0 + (gy + 0.5) * CS,
        o = gy * W + gx;
      WX[o] = x + K.warp * (jag(x * 0.55, y * 0.55) + 0.4 * jag(x * 1.9 + 7, y * 1.9) + 0.15 * jag(x * 5, y * 5 + 3));
      WY[o] =
        y +
        K.warp * (jag(x * 0.55 + 31, y * 0.55 + 17) + 0.4 * jag(x * 1.9, y * 1.9 + 50) + 0.15 * jag(x * 5 + 11, y * 5));
    }
  for (const m0 of masses) {
    const m = { ...m0, p: kink(m0.p, K.kink) };
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (const [x, y] of m.p) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const [cx, cy] = m.c,
      bev = m.b ?? K.bevel,
      ch = m.ch ?? K.chip,
      cw = m.cw ?? K.cleft,
      ce = m.e ?? 1;
    for (let gy = Math.max(0, ((y0 - 1 - Y0) / CS) | 0); gy < Math.min(H, (y1 + 1 - Y0) / CS); gy++)
      for (let gx = Math.max(0, ((x0 - 1 - X0) / CS) | 0); gx < Math.min(W, (x1 + 1 - X0) / CS); gx++) {
        const o = gy * W + gx,
          x = WX[o],
          y = WY[o],
          d = inside(m.p, x, y);
        if (d < -cw - 0.2) continue;
        const u = x - cx,
          v = cl(y - cy, -7, 7);
        slabAt(m, u, v);
        let h = G3[0],
          sx = G3[1],
          sy = G3[2];
        //
        const wch = ch * (0.5 + 1.2 * (jag(x * 1.3 + cx, y * 1.3) + 0.5));
        if (d < wch && wch > 0) {
          const k = K.chipK * (nrm[1] > 0.3 ? 0.3 : 1);
          h -= (wch - Math.max(d, 0)) * k;
          sx -= nrm[0] * k;
          sy -= nrm[1] * k;
        }
        const w = sm(-bev * 0.5, bev * 0.5, d);
        O[o] += (h - O[o]) * w;
        GX[o] += (sx - GX[o]) * w;
        GY[o] += (sy - GY[o]) * w;
        T[o] += ((m.t || 0) - T[o]) * w;
        F[o] = Math.max(F[o], w * (m.k ?? 1));
        const cwid = cw * (0.45 + 1.3 * (jag(x * 0.8 + 90, y * 0.8) + 0.5));
        E[o] = Math.max(
          E[o] * (1 - w),
          ce *
            cl(1 - Math.abs(d) / cwid, 0, 1) *
            (K.egap + (1 - K.egap) * sm(-0.25, 0.15, jag(x * 0.45 + 200, y * 0.45))),
        );
      }
  }
  //
  const M = new Float32Array(N),
    Y = new Float32Array(N),
    Og = new Float32Array(N);
  for (let gx = 0; gx < W; gx++) {
    const x = X0 + (gx + 0.5) * CS,
      ry = line(EDGE, x),
      kx = sm(-91.5, -88.5, x) * (1 - sm(K.x1 - 3, K.x1, x));
    for (let gy = 0; gy < H; gy++) {
      const o = gy * W + gx,
        y = Y0 + (gy + 0.5) * CS,
        k = kx * sm(K.y0, K.y0 + 3, y),
        kf = k * (1 - sm(ry - 0.4, ry + K.over, y));
      M[o] = kf;
      Og[o] =
        cl((O[o] + (K.backG - K.back) * (1 - F[o])) * K.gain, -AMP, AMP) * k * (1 - sm(ry - 0.5, ry + K.overG, y));
      O[o] = cl((O[o] - K.cut * E[o]) * K.gain, -AMP, AMP) * kf;
      GX[o] *= kf;
      GY[o] *= kf;
      E[o] *= kf;
      T[o] *= kf;
      Y[o] = sm(ry - K.rimL, ry - 0.2, y);
    }
  }
  //
  {
    let mx = 0,
      my = 0,
      n = 0;
    for (let i = 0; i < N; i++)
      if (M[i] > 0.5 && C[i]) {
        mx += GX[i];
        my += GY[i];
        n++;
      }
    mx /= n || 1;
    my /= n || 1;
    for (let i = 0; i < N; i++) {
      GX[i] -= (mx * K.centre - K.bias) * M[i];
      GY[i] -= (my * K.centre - K.biasY) * M[i];
    }
  }
  //
  const Z = new Float32Array(N);
  for (let i = 0; i < N; i++) Z[i] = O[i] + (C[i] ? cl(D[i] - Db[i], -1.5, 1.5) : -3) * K.old;
  const sl = Math.hypot(sun[0], sun[1]) || 1,
    dx = sun[0] / sl,
    dy = sun[1] / sl,
    rise = (sun[2] / sl) * K.rake;
  const V = new Float32Array(N).fill(1);
  for (let gy = 0; gy < H; gy++)
    for (let gx = 0; gx < W; gx++) {
      const o = gy * W + gx;
      if (M[o] <= 0) continue;
      let occ = 0;
      const z0 = Z[o] + 0.03;
      for (let s = 1; s < K.reach; s += s < 12 ? 1 : 2) {
        const qx = Math.round(gx + dx * s),
          qy = Math.round(gy + dy * s);
        if (qx < 0 || qx >= W || qy >= H || qy < 0) break;
        const over = Z[qy * W + qx] - z0 - s * CS * rise;
        if (over > 0) {
          const a = Math.min(1, over / (0.04 + 0.004 * s)) * (1 - sm(K.reach * 0.5, K.reach, s));
          if (a > occ) {
            occ = a;
            if (occ >= 1) break;
          }
        }
      }
      V[o] = 1 - occ * M[o];
    }
  const O1 = blur(O, 4),
    O2 = blur(O, 14),
    Os = blur(blur(blur(Og, K.geo), K.geo), K.geo),
    Vs = blur(V, 1);
  //
  const R2 = new Float32Array(N);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = X0 + (i + 0.5) * CS,
        z = Z0 + (j + 0.5) * CS * 1.2;
      let k =
        sm(-91, -88, x) * (1 - sm(K.x1 - 4, K.x1 - 1, x)) * sm(K.rz0, K.rz0 + K.rzL, z + Math.max(0, x + 70) * 0.6);
      for (const [hx, hz, rx, rz] of HOLD) k *= sm(1, 1.9, Math.hypot((x - hx) / rx, (z - hz) / rz));
      R2[j * W + i] = line(rim, x) * K.rim * k;
    }
  const Rs = blur(blur(R2, K.rimS), K.rimS);
  const t0 = new Float32Array(N * 4),
    t1 = new Float32Array(N * 4),
    t2 = new Float32Array(N * 4);
  //
  const kl = Math.hypot(sun[0], 0.6, 0.5),
    kx = sun[0] / kl,
    ky = 0.6 / kl,
    kz = 0.5 / kl;
  for (let i = 0; i < N; i++) {
    const tx = cl(-GX[i], -1.5, 1.5),
      ty = cl(-GY[i], -1.5, 1.5),
      l = Math.hypot(tx, ty, 1),
      md = (tx * kx + ty * ky + kz) / l - kz;
    const shade = Math.max(1 - sm(0.15, 0.6, Sb[i]), sm(K.fl0, K.fl1, X0 + (i % W) * CS));
    let cav = 1 + K.cav * ((O[i] - O1[i]) * 1.5 + (O[i] - O2[i]) * 0.5) - K.dark * E[i];
    cav = cl(cav, 0.3, 1.3) * cl(1 + K.model * shade * md * 2.5, 0.5, 1.8);
    const tone =
      (1 + T[i]) *
      cl(
        1 + (K.model2 + (K.model3 - K.model2) * shade) * md * 2.5,
        K.tmin + (0.55 - K.tmin) * shade,
        K.tmax + 0.25 * shade,
      ) *
      (1 - K.dark2 * E[i]);
    t0[i * 4] = Os[i] * K.geoK;
    t0[i * 4 + 1] = Rs[i];
    t0[i * 4 + 2] = tx;
    t0[i * 4 + 3] = ty;
    t1[i * 4] = 0.5 * (V[i] + Vs[i]);
    t1[i * 4 + 1] = cav;
    t1[i * 4 + 2] = tone;
    t1[i * 4 + 3] =
      M[i] *
      Math.max(
        K.form0,
        Math.min(1, K.form0 + (1 - K.form0) * Math.max(E[i] * 2, (1 - V[i]) * 0.8, Math.hypot(tx, ty) * 1.5)),
      );
    t2[i * 4] = Y[i];
    t2[i * 4 + 1] = 0;
    t2[i * 4 + 2] = Db[i];
    t2[i * 4 + 3] = Sb[i];
  }
  return { t0, t1, t2 };
}

export const wgslOf = (K = KNOBS) => /*wgsl*/ `
// lodP[0] = move, tilt, shadow, cavity   lodP[1] = tone, form, shadow in tone, rim
// lodP[2] = brightness lit, shaded, ambient, ambient in shadow   lodP[3] = tilt toward the sun, shadow in shade, most lift, pale rock
var<private> mcDress: bool;
fn mcUv(p: vec3f) -> vec2f { return clamp((p.xy - vec2f(${X0}.0, ${Y0}.0)) / vec2f(${(W * CS).toFixed(2)}, ${(H * CS).toFixed(2)}), vec2f(0.002), vec2f(0.998)); }
fn mcUz(p: vec3f) -> vec2f { return clamp((p.xz - vec2f(${X0}.0, ${Z0}.0)) / vec2f(${(W * CS).toFixed(2)}, ${(H * CS * 1.2).toFixed(2)}), vec2f(0.002), vec2f(0.998)); }
fn lodRelief(I: LodIn) -> LodOut { mcDress = !gHas(2u); return mcShade(I); }
fn mcShade(I: LodIn) -> LodOut {
  var o = lodOut(); o.form = 0.0;
  let uv = mcUv(I.p); let K = lodP[0]; let K2 = lodP[1]; let K3 = lodP[2];
  let a = textureSampleLevel(lodT0, lodS, uv, 0, 0.0); let c = textureSampleLevel(lodT2, lodS, uv, 0, 0.0);
  // nothing moves behind the face, toward the track and the abutment
  let back = smoothstep(${K.z0.toFixed(2)}, ${(K.z0 + 5).toFixed(2)}, I.p.z);
  let near = smoothstep(c.z - ${K.deep.toFixed(2)}, c.z - ${(K.deep * 0.4).toFixed(2)}, I.p.z) * back;
  let dir = vec3f(smoothstep(-66.0, -56.0, I.p.x) * ${K.turn.toFixed(2)}, 0.0, 1.0);
  // one offset for rock and everything standing on it
  o.side = dir * a.x * K.x * near + vec3f(0.0, textureSampleLevel(lodT0, lodS, mcUz(I.p), 0, 0.0).y * c.x * K2.w, 0.0);
  // only the cliff itself carries an atlas
  if (mcDress) { return o; }
  let b = textureSampleLevel(lodT1, lodS, uv, 0, 0.0);
  let occ = (1.0 - b.x) * near * K.z;
  let lit = smoothstep(0.1, 0.6, c.w) * (1.0 - smoothstep(${K.fl0.toFixed(1)}, ${K.fl1.toFixed(1)}, I.p.x));
  o.tilt = vec3f(select(a.z, a.z * lodP[3].x, a.z < 0.0), a.w, 0.0) * K.y * near * (1.0 - 0.4 * smoothstep(0.45, 0.85, I.n.y)) * mix(${K.flT.toFixed(2)}, 1.0, lit);
  o.sun = 1.0 - occ;
  let fm = b.w * near;
  o.cav = mix(1.0, b.y * mix(1.0, mix(K3.z, K3.w, occ), saturate(fm * 4.0)), K.w * near);
  var tn = min(mix(1.0, b.z * mix(K3.y, K3.x, lit), K2.x * saturate(fm * 4.0)), mix(1.9, lodP[3].z, lit));
  // pale rock takes less lift, so grain and streaks survive on the lit faces
  if (tn > 1.0) { tn = 1.0 + (tn - 1.0) * mix(1.0, 0.35, smoothstep(lodP[3].w * 0.6, lodP[3].w, dot(I.col, vec3f(0.3, 0.6, 0.1))) * lit); }
  o.tone = tn * (1.0 - K2.z * occ * mix(lodP[3].y, 1.0, lit));
  o.form = fm * K2.y;
  return o;
}`;
export const paramsOf = (K = KNOBS, P = (k, v) => v) =>
  new Float32Array([
    P('move', K.move),
    P('tilt', K.tilt),
    P('shadow', K.shadow),
    P('cavk', K.cavk),
    P('tone', 1),
    P('form', K.form),
    P('stone', K.stone),
    P('rim', 1),
    P('lift', K.lift),
    P('lift2', K.lift2),
    P('amb', K.amb),
    P('amb2', K.amb2),
    P('toward', K.toward),
    P('stone2', K.stone2),
    P('cap', K.cap),
    P('pale', K.pale),
  ]);

export async function relief(env) {
  const t0 = performance.now();
  const sets = env.sets || globalThis.__lod?.host?.order || [];
  let pc = null;
  for (const s of sets) if (s.owner === 'chisel') for (const p of s.pieces || []) if (p.name === 'chisel-close') pc = p;
  if (!pc?.pos) return null;
  const P = (k, v) => +(env.param ? env.param('lod.massclose.' + k, v) : v);
  const B = bake(pc, env.sun ? Array.from(env.sun) : [-0.65, 0.24, 0.72]);
  const tex = (d) => ({ w: W, h: H, layers: 1, format: 'rgba16float', data: d, mips: false });
  const dress = P('dress', 1) > 0;
  const R = {
    edge: 0.5,
    amp: AMP,
    err: 0.5,
    reach: 1,
    fade: 0,
    ownRoom: true,
    wgsl: wgslOf(),
    textures: [tex(B.t0), tex(B.t1), tex(B.t2)],
    params: paramsOf(KNOBS, P),
    tilt: 0,
    occ: 0,
    shadow: 0,
    gain: 1,
    smooth: 0,
    look: KNOBS.look,
    weight: (info) =>
      info.owner === 'chisel' && info.name === 'chisel-close'
        ? 1
        : dress && info.owner === 'dress' && /^dress-/.test(info.name)
          ? 1
          : 0,
    fine: (p) => {
      if (!started && P('mend', 1) > 0 && env.ctx?.track && env.device) {
        started = true;
        env.ctx.track(
          mend(env, R).catch((e) => {
            R.guide.mend = String(e);
          }),
        );
      }
      return new Uint8Array(p.pos.length / 3);
    },
  };
  let started = false;
  R.guide = { ms: Math.round(performance.now() - t0), tris: pc.idx.length / 3, masses: MASSES.length };
  return R;
}

//
//
//
async function mend(env, R) {
  const d = env.device;
  let api = null;
  for (let i = 0; i < 100 && !api; i++) {
    await new Promise((r) => setTimeout(r, i ? 50 : 0));
    const a = globalThis.__lod?.rock;
    if (a?.B && a.sources?.some((s) => s.R === R)) api = a;
  }
  if (!api) return;
  await api.ready;
  const s = api.sources.find((s) => s.R === R);
  if (!s?.tx || !s.ub) return;
  const body = R.wgsl.replace(/fn lodRelief\(I: LodIn\) -> LodOut \{[^}]*\}/, '');
  const code = `struct LodIn { p: vec3f, n: vec3f, col: vec3f }; struct LodOut { h: f32, side: vec3f, cav: f32, tone: f32, sun: f32, tilt: vec3f, form: f32 };
fn lodOut() -> LodOut { return LodOut(0.0, vec3f(0.0), 1.0, 1.0, 1.0, vec3f(0.0), -1.0); }
@group(0) @binding(0) var<uniform> lodP: array<vec4f, 4>;
@group(0) @binding(1) var lodS: sampler;
@group(0) @binding(2) var lodT0: texture_2d_array<f32>;
@group(0) @binding(3) var lodT1: texture_2d_array<f32>;
@group(0) @binding(4) var lodT2: texture_2d_array<f32>;
@group(0) @binding(5) var<storage, read> vb: array<u32>;
@group(0) @binding(7) var<storage, read_write> dst: array<vec4u>;
@group(0) @binding(8) var<uniform> cfg: vec4u;
${body}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let v = (wg.x + wg.y * nw.x) * 64u + li; if (v >= cfg.x) { return; }
  let o = v * 7u; var I: LodIn; I.p = vec3f(bitcast<f32>(vb[o]), bitcast<f32>(vb[o + 1u]), bitcast<f32>(vb[o + 2u]));
  let e = unpack2x16snorm(vb[o + 3u]); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); I.n = normalize(n); let cc = unpack4x8unorm(vb[o + 4u]).rgb; I.col = cc * cc;
  mcDress = cfg.y == 1u; let O = mcShade(I);
  let q = clamp(O.side, vec3f(-${AMP}.0), vec3f(${AMP}.0));
  var tl = O.tilt; let l = length(tl); if (l > 1.95) { tl *= 1.95 / l; }
  dst[v] = vec4u(pack2x16float(q.xy), pack2x16float(vec2f(q.z, clamp(O.cav, 0.0, 1.9))), pack4x8snorm(vec4f(tl * 0.5, 0.0)), pack4x8unorm(vec4f(saturate(O.sun), clamp(O.tone, 0.3, 1.9) * 0.5, saturate(O.form), 0.0)));
}`;
  const mod = d.createShaderModule({ code });
  const pipe = await d.createComputePipelineAsync({
    label: 'massclose-mend',
    layout: 'auto',
    compute: { module: mod, entryPoint: 'main' },
  });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const enc = d.createCommandEncoder(),
    cp = enc.beginComputePass();
  cp.setPipeline(pipe);
  const done = [];
  for (const b of api.B) {
    if (b.src !== s || !b.rext || !b.g?.vb) continue;
    const n = b.g.nv,
      out = d.createBuffer({ size: n * 16, usage: 128 | 32 }),
      cfg = d.createBuffer({ size: 16, usage: 64 | 8 });
    d.queue.writeBuffer(cfg, 0, new Uint32Array([n, b.g.T?.col ? 0 : 1, 0, 0]));
    const r = [{ buffer: s.ub }, smp, ...s.tv, { buffer: b.g.vb }, null, { buffer: out }, { buffer: cfg }];
    cp.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: r.map((resource, binding) => ({ binding, resource })).filter((e) => e.resource),
      }),
    );
    const g = Math.ceil(n / 64);
    cp.dispatchWorkgroups(Math.min(g, 32768), Math.ceil(g / 32768));
    done.push([b, out]);
  }
  cp.end();
  d.queue.submit([enc.finish()]);
  for (const [b, out] of done) b.rext = out;
  R.guide.mended = done.length;
}
