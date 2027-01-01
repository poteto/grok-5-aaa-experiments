import { splitFields } from './p4/fields.js';
//
export const NEUTRAL = {
  on: 1,
  crisp: 0,
  clarity: 0,
  relief: 0,
  rake: 0,
  crease: 0,
  contact: 0,
  recess: 0,
  scale: 1,
  gain: 1,
  sun: 1,
  shade: 1,
  sat: 1,
  warm: 0,
  chroma: 0,
  reach: 0.5,
  model: 0,
  deep: 0,
  curve: 0,
  pivot: 0.1,
  fine: 0,
  fsize: 1.5,
  grain: 0,
  lift: 0,
  grey: 0,
  cap: 0,
  calm: 0,
  vary: 0,
  mass: 0,
  soft: 0,
  flank: 0,
  wide: 0,
  bias: 0,
  msun: 0.7,
  form: 0,
  cleft: 0,
  hold: 0,
  tame: 0,
  level: 0,
};
//
//
//
//
//
export const LOOKS = {
  chisel: { curve: 0.12, pivot: 0.1, grey: 0.4, model: 0.1, deep: 0.05, form: 0.3, shade: 1.1 },
  wall: {
    crisp: 0.3,
    clarity: 0.35,
    relief: 0.2,
    rake: 0.55,
    crease: 0.2,
    contact: 0.2,
    recess: 0.15,
    chroma: 0.3,
    reach: 2.0,
    model: 0.55,
    deep: 0.35,
    fine: 0.7,
    fsize: 2.0,
    grain: 0.25,
    grey: 0.25,
    cap: 0.22,
    calm: 0.7,
    sun: 1.0,
    shade: 1.08,
    lift: 0.25,
    curve: 0,
    pivot: 0.06,
    vary: 1,
    mass: 0.5,
    wide: 0.6,
    flank: 0.4,
    msun: 0.4,
    soft: 0.3,
  },
  talus: { recess: 0.3, model: 0.4, deep: 0.4 },
};
export const KEYS = Object.keys(NEUTRAL);
//
export const PIECES = {
  'escarpment-east': {
    name: 'east',
    look: {
      shade: 1.6,
      grey: 0.2,
      model: 0.5,
      deep: 0.4,
      rake: 0.5,
      clarity: 0.3,
      crisp: 0.15,
      fine: 0.75,
      grain: 0.22,
      recess: 0.15,
      reach: 2.0,
      fsize: 2.4,
      cap: 0.4,
      calm: 0.5,
      vary: 0.6,
      mass: 0.6,
      wide: 0.4,
      flank: 0.5,
      soft: 0.2,
      bias: 0.1,
    },
    afar: {
      shade: 1.3,
      cap: 0.25,
      soft: 0.15,
      bias: 0.05,
      fine: 0.7,
      grain: 0.15,
      fsize: 2.0,
      rake: 0.6,
      clarity: 0.4,
      crisp: 0.3,
      mass: 0.7,
      wide: 0.6,
      flank: 0.5,
    },
    span: [140, 210],
    sky: { near: 0.6 },
    zoned: {
      shade: 1.9,
      lift: 0.4,
      soft: 0.25,
      bias: 0,
      mass: 1.0,
      wide: 0.6,
      flank: 0.9,
      model: 0.6,
      deep: 0.45,
      curve: 0,
      pivot: 0.05,
      cap: 0.32,
      hold: 0,
      tame: 0.3,
    },
    zonedAfar: { soft: 0.2, shade: 1.35, lift: 0.15, cap: 0.22, hold: 0.5, tame: 0.8 },
  },
};
//
export const ADAPTED = {
  chisel: {
    curve: 0,
    grey: 0.08,
    model: 0,
    deep: 0,
    form: 0.3,
    shade: 1.05,
    cleft: 0.35,
    level: -0.08,
    crisp: 0.35,
    clarity: 0.3,
    relief: 0.2,
    rake: 0.2,
    contact: 0.25,
    grain: 0,
    msun: 0.4,
  },
  wall: {
    sun: 1.05,
    curve: 0.03,
    mass: 0.7,
    wide: 1.0,
    flank: 0.6,
    soft: 0.25,
    deep: 0.35,
    crease: 0.2,
    contact: 0.25,
    shade: 1.1,
    lift: 0.3,
    msun: 0.45,
    fine: 0.9,
    cap: 0.3,
    hold: 0.5,
    tame: 0.5,
  },
};
//
export function zoned(pieces) {
  for (const P of pieces || []) {
    const X = P.uv && P.atlas?.aux;
    if (!X) continue;
    let n = 0;
    for (let i = 2; i < X.length; i += 4 * 7) if (X[i] > 180 && ++n > 20) return true;
  }
  return false;
}
//
export function weathered(pieces) {
  const P = (pieces || []).find((P) => P.uv && P.atlas?.col);
  if (!P) return 0;
  const A = P.atlas,
    v = [],
    st = 2 * Math.max(1, (P.uv.length / 8000) | 0);
  for (let i = 0; i + 1 < P.uv.length; i += st) {
    const q = (Math.min(A.h - 1, (P.uv[i + 1] * A.h) | 0) * A.w + Math.min(A.w - 1, (P.uv[i] * A.w) | 0)) * 4,
      r = A.col[q],
      b = A.col[q + 2];
    if (r + b > 60) v.push((r * r) / (b * b + 1));
  }
  if (v.length < 100) return 0;
  v.sort((a, b) => a - b);
  const t = Math.min(1, Math.max(0, (v[(v.length * 0.9) | 0] / v[(v.length * 0.1) | 0] - 1.75) / 0.35));
  return t * t * (3 - 2 * t);
}
//
const own = (o, who) => (o && who === 'chisel' && !(o.v >= 12) ? { ...o, form: undefined } : o || {});
const over = (L, o, who) => {
  const q = own(o, who);
  for (const k in q) if (q[k] !== undefined) L[k] = q[k];
  return L;
};
export const lookFor = (L, P) => (P.look ? { ...L, ...P.look } : L);
export const lookAt = (L, afar, t) => {
  if (!afar || t <= 0) return L;
  const o = { ...L };
  for (const k in afar) o[k] = L[k] + (afar[k] - L[k]) * t;
  return o;
};
export function pieceLook(P, NP, ctx, Z) {
  const E = PIECES[P.name];
  if (!E) return null;
  const look = { ...NEUTRAL, ...E.look, ...(Z ? E.zoned : null), ...(P.look || {}) },
    sky = { ...NP, ...E.sky };
  for (const k of KEYS) look[k] = +ctx.param(`flint.${E.name}.${k}`, look[k]);
  const afar = E.afar ? { ...E.afar, ...(Z ? E.zonedAfar : null), ...(P.look || {}) } : null;
  return { name: E.name, look, sky, afar, span: E.span };
}
export function lookOf(s, ctx) {
  const who = LOOKS[s.owner] ? s.owner : s.role === 'close' ? 'chisel' : s.role === 'wall' ? 'wall' : null,
    base = LOOKS[who];
  if (s.look === false || (!base && !s.look)) return null;
  let L = { ...NEUTRAL, ...base },
    ad = null;
  if (who === 'chisel') {
    const t = weathered(s.pieces);
    L = lookAt(L, ADAPTED.chisel, t);
    if (t > 0.5) ad = who;
  } else if (who === 'wall' && zoned(s.pieces)) {
    L = { ...L, ...ADAPTED.wall };
    ad = who;
  }
  over(L, s.look, ad);
  for (const k of KEYS) L[k] = +ctx.param(`flint.${s.owner}.${k}`, L[k]);
  return L;
}
export const lookSpare = (L, baked, dk = 0) => (L ? [L.cleft, baked, L.tame, L.level, dk] : [0, baked, 0, 0, dk]);
export const lookParams = (L, master, key, texel = 0, far = 0) => {
  L = L || { ...NEUTRAL, on: 0 };
  const h = 1 - Math.min(1, Math.max(0, L.hold)),
    g = 0.5 + 0.5 * h,
    m = 0.6 + 0.4 * h;
  return [
    L.on * master,
    L.crisp * h,
    L.clarity * h,
    L.relief * h,
    L.rake * g,
    L.crease * h,
    L.contact * h,
    L.recess,
    L.scale,
    L.gain,
    L.sun,
    L.shade,
    L.sat,
    L.warm,
    L.chroma * h,
    L.reach,
    ...key,
    L.model,
    L.deep,
    L.curve * h,
    L.pivot,
    L.fine * h,
    L.fsize,
    L.grain * g,
    L.lift,
    texel,
    L.grey,
    L.cap,
    L.calm,
    far,
    L.vary,
    L.mass * m,
    L.soft,
    L.flank * m,
    L.wide * m,
    L.bias,
    L.msun * m,
    L.form,
  ];
};
export function texelOf(P) {
  const A = P.atlas,
    p = P.pos,
    u = P.uv,
    I = P.idx;
  if (!A || !u) return 0;
  const r = [];
  for (let t = 0; t + 2 < I.length; t += 3 * Math.max(1, (I.length / 3000) | 0)) {
    const a = I[t],
      b = I[t + 1],
      d = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]),
      e = Math.hypot((u[a * 2] - u[b * 2]) * A.w, (u[a * 2 + 1] - u[b * 2 + 1]) * A.h);
    if (e > 0.5) r.push(d / e);
  }
  r.sort((x, y) => x - y);
  return r[r.length >> 1] || 0;
}
//
//
//
//
function boxBlur(A, w, h, rx, ry) {
  const T = new Float32Array(A.length),
    O = new Float32Array(A.length),
    kx = 1 / (2 * rx + 1),
    ky = 1 / (2 * ry + 1);
  for (let j = 0; j < h; j++) {
    let s = 0;
    const o = j * w;
    for (let i = -rx; i <= rx; i++) s += A[o + Math.min(w - 1, Math.max(0, i))];
    for (let i = 0; i < w; i++) {
      T[o + i] = s * kx;
      s += A[o + Math.min(w - 1, i + rx + 1)] - A[o + Math.max(0, i - rx)];
    }
  }
  for (let i = 0; i < w; i++) {
    let s = 0;
    for (let j = -ry; j <= ry; j++) s += T[Math.min(h - 1, Math.max(0, j)) * w + i];
    for (let j = 0; j < h; j++) {
      O[j * w + i] = s * ky;
      s += T[Math.min(h - 1, j + ry + 1) * w + i] - T[Math.max(0, j - ry) * w + i];
    }
  }
  return O;
}
const blur2 = (A, w, h, rx, ry) => boxBlur(boxBlur(A, w, h, rx, ry), w, h, rx, ry);
//
function rank(A, mask) {
  const v = [];
  for (let k = 0; k < A.length; k += 2) if (mask[k]) v.push(A[k]);
  v.sort((a, b) => a - b);
  const Q = 64,
    q = Array.from({ length: Q + 1 }, (_, i) => v[Math.min(v.length - 1, ((i / Q) * v.length) | 0)] ?? 0),
    O = new Float32Array(A.length);
  for (let k = 0; k < A.length; k++) {
    let a = 0,
      b = Q;
    const x = A[k];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (q[m] <= x) a = m;
      else b = m;
    }
    O[k] = (a + Math.min(1, Math.max(0, (x - q[a]) / (q[a + 1] - q[a] || 1)))) / Q;
  }
  return O;
}
export const wallField = (pieces, sun = [-0.65, 0.24, 0.72]) => splitFields(pieces, sun, fieldOf);
function fieldOf(pieces, sun, az) {
  const nx = az === undefined ? 0.5 : Math.cos(az),
    nz = az === undefined ? 0.866 : Math.sin(az),
    ux = nz,
    uz = -nx,
    C = 0.7;
  let u0 = 1e9,
    u1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const src = pieces
    .filter((P) => !P.rimOf && P.uv && P.atlas?.nrm && P.atlas.lit && P.atlas.aux && P.atlas.col)
    .slice(0, 100);
  for (const P of src) {
    const p = P.pos;
    for (let i = 0; i < p.length; i += 9) {
      const u = p[i] * ux + p[i + 2] * uz;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (p[i + 1] < y0) y0 = p[i + 1];
      if (p[i + 1] > y1) y1 = p[i + 1];
    }
  }
  if (!(u1 > u0)) return new Map();
  u0 -= 2;
  y0 -= 2;
  const w = Math.min(1024, Math.ceil((u1 - u0 + 4) / C)),
    h = Math.min(512, Math.ceil((y1 - y0 + 4) / C)),
    N = w * h;
  const f32 = () => new Float32Array(N);
  const D = f32().fill(-1e9),
    TX = new Int32Array(N),
    OWN = new Int8Array(N).fill(-1),
    mask = new Uint8Array(N);
  const sheets = src.map((P, si) => {
    const p = P.pos,
      I = P.idx,
      uv = P.uv,
      A = P.atlas,
      n = p.length / 3,
      G = new Float32Array(n * 3),
      mk = new Uint8Array(N);
    for (let v = 0; v < n; v++) {
      const x = p[v * 3],
        z = p[v * 3 + 2];
      G[v * 3] = (x * ux + z * uz - u0) / C - 0.5;
      G[v * 3 + 1] = (p[v * 3 + 1] - y0) / C - 0.5;
      G[v * 3 + 2] = x * nx + z * nz;
    }
    const put = (k, d, tu, tv) => {
      mk[k] = 1;
      if (d > D[k]) {
        D[k] = d;
        mask[k] = 1;
        OWN[k] = si;
        TX[k] =
          (Math.min(A.h - 1, Math.max(0, (tv * A.h) | 0)) * A.w + Math.min(A.w - 1, Math.max(0, (tu * A.w) | 0))) * 4;
      }
    };
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        ax = G[a * 3],
        ay = G[a * 3 + 1],
        bx = G[b * 3] - ax,
        by = G[b * 3 + 1] - ay,
        cx = G[c * 3] - ax,
        cy = G[c * 3 + 1] - ay;
      const ci = Math.round(ax),
        cj = Math.round(ay);
      if (ci >= 0 && cj >= 0 && ci < w && cj < h) put(cj * w + ci, G[a * 3 + 2], uv[a * 2], uv[a * 2 + 1]);
      const i0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))),
        i1 = Math.min(w - 1, Math.floor(ax + Math.max(0, bx, cx)));
      const j0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))),
        j1 = Math.min(h - 1, Math.floor(ay + Math.max(0, by, cy)));
      if (i0 > i1 || j0 > j1) continue;
      const det = bx * cy - cx * by;
      if (Math.abs(det) < 1e-6) continue;
      const id = 1 / det;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const qx = i - ax,
            qy = j - ay,
            s = (qx * cy - qy * cx) * id,
            r = (bx * qy - by * qx) * id;
          if (s < -0.01 || r < -0.01 || s + r > 1.01) continue;
          put(
            j * w + i,
            G[a * 3 + 2] + s * (G[b * 3 + 2] - G[a * 3 + 2]) + r * (G[c * 3 + 2] - G[a * 3 + 2]),
            uv[a * 2] + s * (uv[b * 2] - uv[a * 2]) + r * (uv[c * 2] - uv[a * 2]),
            uv[a * 2 + 1] + s * (uv[b * 2 + 1] - uv[a * 2 + 1]) + r * (uv[c * 2 + 1] - uv[a * 2 + 1]),
          );
        }
    }
    return { P, A, mk, G, tex: texelOf(P) || 0.15 };
  });
  //
  const F = D.slice();
  for (let j = 0; j < h; j++) {
    let last = -1e9;
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (F[k] > -1e8) last = F[k];
      else F[k] = last;
    }
    last = -1e9;
    for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      if (D[k] > -1e8) last = D[k];
      else if (last > -1e8) F[k] = F[k] > -1e8 ? 0.5 * (F[k] + last) : last;
    }
  }
  for (let i = 0; i < w; i++) {
    let last = -1e9;
    for (let j = 0; j < h; j++) {
      const k = j * w + i;
      if (F[k] > -1e8) last = F[k];
      else F[k] = last;
    }
    last = -1e9;
    for (let j = h - 1; j >= 0; j--) {
      const k = j * w + i;
      if (F[k] > -1e8) last = F[k];
      else F[k] = last > -1e8 ? last : 0;
    }
  }
  const R = (m) => Math.max(1, Math.round(m / C));
  const S0 = boxBlur(F, w, h, 1, 1),
    S1 = blur2(F, w, h, R(1.2), R(1.5)),
    S2 = blur2(F, w, h, R(4), R(7)),
    S3 = blur2(F, w, h, R(12), R(24));
  const MS = f32(),
    MB = f32(),
    NU = f32(),
    NY = f32(),
    ND = f32(),
    E1 = f32(),
    E2 = f32(),
    FR = f32(),
    SV = f32(),
    M1 = f32();
  //
  const reg = sheets.map(() => [0, 0, 0, 0, 0, 0]);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      MS[k] = (S0[k] - S2[k]) * 0.9 + (S1[k] - S3[k]) * 0.5;
      MB[k] = (S1[k] - S3[k]) * 0.8 + (S2[k] - S3[k]) * 0.6;
      const gx =
        ((S0[j * w + Math.min(w - 1, i + 2)] - S0[j * w + Math.max(0, i - 2)]) / (4 * C)) * 0.6 +
        ((S1[j * w + Math.min(w - 1, i + 3)] - S1[j * w + Math.max(0, i - 3)]) / (6 * C)) * 0.4;
      const gy =
        ((S0[Math.min(h - 1, j + 2) * w + i] - S0[Math.max(0, j - 2) * w + i]) / (4 * C)) * 0.6 +
        ((S1[Math.min(h - 1, j + 3) * w + i] - S1[Math.max(0, j - 3) * w + i]) / (6 * C)) * 0.4;
      const il = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      NU[k] = -gx * il;
      NY[k] = -gy * il;
      ND[k] = il;
      if (!mask[k]) continue;
      const si = OWN[k],
        { A, tex } = sheets[si],
        o = TX[k],
        nm = A.nrm,
        L = A.lit,
        X = A.aux,
        col = A.col;
      M1[k] = 1;
      SV[k] = L[o + 2] / 255;
      FR[k] = X[o] / 255;
      const st = Math.max(1, Math.round(0.35 / tex)),
        half = Math.max(1, Math.round(C / tex / 2)),
        px = (o >> 2) % A.w,
        py = ((o >> 2) / A.w) | 0;
      let e = 0,
        e2 = 0,
        cnt = 0;
      for (let q = 0; q < 4; q++) {
        const x = Math.min(A.w - st - 1, Math.max(0, px + ((q & 1) * 2 - 1) * (half >> 1))),
          y = Math.min(A.h - st - 1, Math.max(0, py + ((q >> 1) * 2 - 1) * (half >> 1)));
        const a = (y * A.w + x) * 4,
          b = a + st * 4,
          c = a + st * A.w * 4;
        const d1 = Math.abs(nm[a] - nm[b]) + Math.abs(nm[a + 1] - nm[b + 1]) + Math.abs(nm[a + 2] - nm[b + 2]),
          d2 = Math.abs(nm[a] - nm[c]) + Math.abs(nm[a + 1] - nm[c + 1]) + Math.abs(nm[a + 2] - nm[c + 2]);
        e += Math.min(1, d1 / 120) + Math.min(1, d2 / 120);
        e2 += Math.min(1, Math.abs(L[a + 1] - L[b + 1]) / 60 + Math.abs(L[a + 1] - L[c + 1]) / 60);
        cnt++;
      }
      E1[k] = e / cnt;
      E2[k] = e2 / cnt;
      //
      if (L[o + 2] < 40 && X[o + 3] < 10) {
        const s2 = Math.max(2, Math.round(1.5 / tex));
        if (px + s2 < A.w && py + s2 < A.h)
          for (const b of [o + s2 * 4, o + s2 * A.w * 4]) {
            const dx = (nm[o] - nm[b]) / 127.5,
              dy = (nm[o + 1] - nm[b + 1]) / 127.5,
              dz = (nm[o + 2] - nm[b + 2]) / 127.5,
              du = dx * ux + dz * uz;
            const dl =
              Math.log((col[o] + col[o + 1] + col[o + 2] + 40) / (col[b] + col[b + 1] + col[b + 2] + 40)) +
              (L[o + 1] - L[b + 1]) / 255;
            const r = reg[si];
            r[0] += du * dl;
            r[1] += du * du;
            r[2] += dy * dl;
            r[3] += dy * dy;
            r[4]++;
          }
      }
    }
  const su = sun[0] * ux + sun[2] * uz,
    sd = sun[0] * nx + sun[2] * nz;
  const side = reg.map((r) => {
    const g = r[4] > 500 ? r[0] / Math.max(r[1], 1e-3) : 0;
    return Math.abs(g) > 0.04 ? Math.sign(g) : Math.sign(su) || -1;
  });
  const MC = {};
  const nb = (A, rx, ry) => {
    const a = blur2(A, w, h, rx, ry),
      m = (MC[rx + ':' + ry] ||= blur2(M1, w, h, rx, ry));
    for (let k = 0; k < N; k++) a[k] /= Math.max(m[k], 0.05);
    return a;
  };
  const SVb = nb(SV, R(5), R(6));
  const FL = f32();
  for (let k = 0; k < N; k++) {
    const s = side[Math.max(0, OWN[k])],
      lit = Math.min(1, Math.max(0, (SVb[k] - 0.1) / 0.4));
    const shade = NU[k] * s * 0.6 + NY[k] * 0.7 + ND[k] * 0.4,
      sunny = NU[k] * su + NY[k] * sun[1] + ND[k] * sd;
    FL[k] = shade * (1 - lit) + sunny * lit;
  }
  const B1 = nb(E1, R(2), R(3)),
    B2 = nb(E2, R(2), R(3)),
    B3 = nb(FR, R(2), R(3)),
    B1w = nb(E1, R(14), R(16)),
    B2w = nb(E2, R(14), R(16));
  const stat = (A, mk) => {
    let s = 0,
      s2 = 0,
      n = 0;
    for (let k = 0; k < N; k++)
      if (mk[k]) {
        s += A[k];
        s2 += A[k] * A[k];
        n++;
      }
    n = Math.max(n, 1);
    const m = s / n;
    return [m, Math.sqrt(Math.max(s2 / n - m * m, 1e-4)), n];
  };
  const at = (A, x, y) => {
    const fx = Math.min(w - 1.001, Math.max(0, x)),
      fy = Math.min(h - 1.001, Math.max(0, y)),
      i = fx | 0,
      j = fy | 0,
      a = fx - i,
      b = fy - j,
      k = j * w + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + w] * (1 - a) + A[k + w + 1] * a) * b;
  };
  const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0),
    sg = (v) => q8(0.5 + 0.5 * Math.tanh(v));
  const out = new Map(),
    made = new Map(),
    Z = zoned(src);
  sheets.forEach((S, si) => {
    let mk = new Uint8Array(N);
    for (let k = 0; k < N; k++) mk[k] = OWN[k] === si ? 1 : 0;
    if (stat(MS, mk)[2] < 400) mk = mask;
    const c1 = f32(),
      c2 = f32();
    for (let k = 0; k < N; k++) {
      c1[k] = B1[k] - 0.6 * B1w[k];
      c2[k] = B2[k] - 0.6 * B2w[k];
    }
    const r1 = rank(c1, mk),
      r2 = rank(c2, mk),
      r3 = rank(B3, mk),
      BR = f32();
    for (let k = 0; k < N; k++) BR[k] = 0.6 * r1[k] + 0.25 * r2[k] + 0.15 * (1 - r3[k]);
    const BK = rank(BR, mk);
    if (Z) for (let k = 0; k < N; k++) BK[k] = 0.4 + 0.6 * BK[k];
    made.set(S.P, { BK, m: stat(MS, mk), f: stat(FL, mk), o: stat(MB, mk) });
  });
  for (const P of pieces) {
    const G = made.get(P) || made.get(P.rimOf) || made.values().next().value;
    if (!G) continue;
    const p = P.pos,
      n = p.length / 3,
      o = new Uint8Array(n * 4),
      { BK, m, f, o: O } = G;
    for (let v = 0; v < n; v++) {
      const i = v * 3,
        x = (p[i] * ux + p[i + 2] * uz - u0) / C - 0.5,
        y = (p[i + 1] - y0) / C - 0.5;
      o[v * 4] = sg((at(MS, x, y) - m[0]) / (1.2 * m[1]));
      o[v * 4 + 1] = q8(at(BK, x, y));
      o[v * 4 + 2] = sg((at(FL, x, y) - f[0]) / (1.2 * f[1]));
      o[v * 4 + 3] = sg((at(MB, x, y) - O[0]) / (1.2 * O[1]));
    }
    out.set(P, o);
  }
  return out;
}
export const LOOK_WGSL = /*wgsl*/ `
struct FlLook { tone: f32, dn: vec3f, nb: vec3f, hue: vec3f, sunv: f32, keyv: f32, K: vec3f, rough: f32, cav: f32, pale: f32 };
fn lkL(c: vec3f) -> f32 { return log2(flLum(c) + 0.08); }
fn lkSoft(e: f32, lo: f32, hi: f32) -> f32 { let m = select(lo, hi, e > 0.0); let x = e / m; return m * x * inverseSqrt(1.0 + x * x); }
// Neighbourhoods come from the mip chain of one continuous chart. c0, l0v: the atlas at this pixel.
// dens scales the added contrast; soft takes back small crinkle and leaves strong edges.
fn flLook(uv: vec2f, ux: vec2f, uy: vec2f, gn: vec3f, n: vec3f, foot: f32, trust: f32, c0: vec3f, l0v: vec4f, dens: f32, soft: f32) -> FlLook {
  var R: FlLook; R.tone = 1.0; R.hue = vec3f(1.0); R.nb = gn; R.sunv = 1.0; R.keyv = 1.0; R.K = vec3f(0.0, 1.0, 0.0); R.rough = 0.5; R.cav = 0.0;
  let dim = vec2f(textureDimensions(fCol));
  let tex = (length(ux * dim) + length(uy * dim)) * 0.5;
  let lod = max(log2(max(tex, 1e-3)), 0.0);
  let tx = max(fu.n.w, 0.02);
  let l0 = lkL(c0);
  // fine neighbourhood
  let fl = max(lod + 1.8, min(log2(0.3 / tx), lod + 3.5));
  let fc = textureSampleLevel(fCol, fS, uv, fl).rgb; let fv = textureSampleLevel(fLit, fS, uv, fl).g;
  // mid neighbourhood, about reach metres
  let rad = max(fu.k.w * fu.j.x, foot * 5.0 * fu.j.x);
  let ml = max(log2(rad / tx) - 0.3, lod + 2.5);
  let o = vec2f(0.6 * rad / tx) / dim;
  let g1 = textureSampleLevel(fCol, fS, uv + vec2f(o.x, o.y * 0.6), ml).rgb; let g2 = textureSampleLevel(fCol, fS, uv - vec2f(o.x, o.y * 0.6), ml).rgb;
  let gc = 0.5 * (g1 + g2);
  let gv = textureSampleLevel(fLit, fS, uv, ml + 0.5);
  let gN = textureSampleLevel(fNrm, fS, uv, ml + 0.5).xyz * 2.0 - 1.0;
  let gl = length(gN);
  R.nb = flSafe(gN, gn);
  R.rough = smoothstep(0.03, 0.22, 1.0 - gl);
  let conf = trust * smoothstep(0.3, 0.6, gl);
  let on = fu.h.x;
  let g = vec2f(lkL(gc), gv.g);
  let dfl = l0 - lkL(fc);
  let df = dfl * 2.0 + (l0v.g - fv) * 1.5;
  let dm = (l0 - g.x) * 2.0 + (l0v.g - g.y) * 1.2;
  let sf = df / (1.0 + abs(df) * 1.5); let sm = dm / (1.0 + abs(dm) * 0.8);
  var e = fu.h.y * sf * 1.5 * (0.3 + 0.7 * conf) * dens + fu.h.z * sm * select(1.3, 1.0, sm > 0.0) * conf * mix(1.0, dens, 0.7);
  e -= fu.i.y * (max(-dm, 0.0) * 0.8 + max(g.y - l0v.g, 0.0) * 1.5) * conf;
  e = clamp(e, -1.6, 0.6);
  if (soft > 0.0) {
    // coring: weak deviations shrink, strong ones (real edges) pass
    let ql = max(lod + 2.6, log2(0.7 / tx));
    let qo = vec2f(0.35 * exp2(ql)) / dim;
    let qc = 0.5 * (textureSampleLevel(fCol, fS, uv + vec2f(qo.x, -qo.y), ql).rgb + textureSampleLevel(fCol, fS, uv - vec2f(qo.x, -qo.y), ql).rgb);
    let qv = textureSampleLevel(fLit, fS, uv, ql).g;
    let d = (l0 - lkL(qc)) * 1.7;
    let keep = 1.0 - 0.8 * soft * (1.0 - smoothstep(0.35, 1.1, abs(d)));
    e += clamp(d * (keep - 1.0), -0.8, 0.8);
    R.cav = clamp((qv - l0v.g) * 0.7 * soft, -0.3, 0.3);
  }
  if (fu.d.x > 0.0) {
    let tm = fu.d.x * (0.3 + 0.7 * conf);
    e -= tm * (clamp(max(dm - 0.15, 0.0) * 0.6, 0.0, 0.8) + clamp(max(df - 0.08, 0.0) * 0.6, 0.0, 0.5));
    R.pale = fu.d.x * on * smoothstep(-0.8, -0.4, lkL(fc)) * smoothstep(0.7, 0.88, fv) * (1.0 - smoothstep(0.1, 0.4, l0v.b));
  }
  R.tone = exp2(e * on);
  if (fu.k.z > 0.0) {
    let hr = (c0 / max(flLum(c0), 1e-3)) / max(gc / max(flLum(gc), 1e-3), vec3f(1e-3));
    R.hue = mix(vec3f(1.0), clamp(1.0 + (hr - 1.0) * (2.0 * fu.k.z), vec3f(0.7), vec3f(1.4)), on * conf);
  }
  R.dn = (n - R.nb) * conf * mix(1.0, dens, 0.6);
  let K0 = fu.l.xyz + vec3f(0.0, 0.35, 0.0);
  let kt = flSafe(K0 - R.nb * dot(K0, R.nb), vec3f(0.0, 1.0, 0.0));
  R.K = normalize(kt + R.nb * 0.55);
  // contact: what lies below its near surroundings loses light
  let occ = -(dm * 0.5 + df * 0.5);
  R.keyv = exp2(clamp(-occ * 0.9, -1.0, 0.3) * fu.i.z * on * conf);
  R.sunv = mix(1.0, 1.0 - 0.75 * smoothstep(0.1, 1.0, occ), saturate(fu.i.z * on)) * (1.0 - saturate(fu.d.x) * 0.25 * smoothstep(0.3, 1.2, dm) * conf * on);
  return R;
}
fn lkCleft(A: vec4f) -> f32 { return max((A.x - 1.0) * 3.0 + min(A.y - 0.99, 0.0) * 3.0 + min(A.z - 0.95, 0.0) * 4.0, -1.6); }
// Close rock in shade: faces turned to the sky key gain, faces turned away and hollows lose.
fn lkForm(A: vec4f, B: vec4f, gn: vec3f, n: vec3f, sky: f32, sun: f32, on: f32) -> f32 {
  if (fu.c.z > 0.0) {
    let sh = 1.0 - saturate(sun);
    let kv = clamp((B.w - 0.4) * 1.6 + (dot(gn, fu.l.xyz) - 0.1) + (gn.y - 0.15) * 0.6, -1.2, 1.0);
    let oc = lkCleft(A) + clamp((A.w * 2.0 - 0.66) * 3.5, -1.2, 0.3);
    let rk = clamp(dot(n - gn, normalize(fu.l.xyz + vec3f(0.0, 0.3, 0.0))) * fu.i.x, -0.6, 0.6);
    let e = oc * fu.c.z + (kv * fu.r.w + rk) * sh + fu.d.y * sh;
    return exp2(lkSoft(e, 1.8, 0.7) * on);
  }
  let bt = flSafe(B.xyz * 2.0 - 1.0, gn);
  let m = flSafe(mix(gn, n, 0.6), gn);
  let K = fu.l.xyz;
  let kl = dot(m, K) - 0.35;
  let up = m.y - 0.1;
  let hol = (A.y - 0.85) * 2.5 + (A.z - 0.8) * 2.0 + (sky - 0.85) * 1.2;
  let e = clamp(kl * 1.6 + up * 0.6 + (B.w - 0.6) * 0.8 + clamp(hol, -1.0, 0.4) + (dot(m, bt) - 0.8), -1.5, 1.2);
  return exp2(clamp(e * fu.r.w * on, -1.6, 1.0));
}
struct LkCrisp { n: vec3f, tone: f32, sun: f32, vis: f32 };
fn lkCrisp(uv: vec2f, ux: vec2f, uy: vec2f, gn: vec3f, n0: vec3f, n: vec3f, c0: vec3f, alb: vec3f, l0v: vec4f, L: vec3f, on: f32) -> LkCrisp {
  let dim = vec2f(textureDimensions(fCol));
  let lod = max(log2(max((length(ux * dim) + length(uy * dim)) * 0.5, 1e-3)), 0.0);
  let l0 = lkL(sqrt(c0)); let l1 = lkL(textureSampleLevel(fCol, fS, uv, lod + 1.6).rgb); let l2 = lkL(textureSampleLevel(fCol, fS, uv, lod + 3.0).rgb);
  let lt = textureSampleLevel(fLit, fS, uv, lod + 2.8);
  let tn = textureSampleLevel(fNrm, fS, uv, lod + 2.8).xyz * 2.0 - 1.0;
  let conf = smoothstep(0.5, 0.8, length(tn)) * on;
  var dn = n0 - flSafe(tn, gn); dn *= mix(0.5, 1.0, smoothstep(0.05, 0.2, length(dn)));
  let d1 = l0 - l1;
  var e = d1 * fu.h.y * mix(0.4, 1.0, smoothstep(0.02, 0.12, abs(d1))) + (l1 - l2) * fu.h.z + clamp((l0v.g - lt.g) * 3.0, -0.5, 0.2) * fu.i.z * 1.6;
  e = lkSoft(select(e, e * 0.7, e > 0.0) * conf, 0.6, 0.4);
  let gk = fu.n.y * on;
  let gr = flLum(alb) / max(flLum(c0), 1e-3) - 1.0;
  let hk = saturate(fu.i.z * on);
  return LkCrisp(flSafe(n + (n - n0) * gk + dn * (fu.h.w * conf), n), exp2(e) * clamp(1.0 + gr * gk, 0.7, 1.3),
    exp2(clamp(dot(dn, L) * fu.i.x * 1.6, -0.6, 0.5) * conf), mix(l0v.b, smoothstep(0.25, 0.85, l0v.b), hk));
}
fn lkGrade(A: vec3f, alb: vec3f, on: f32) -> vec3f {
  let l = flLum(A);
  var c = mix(A, vec3f(l), saturate(fu.o.x * on));
  if (fu.o.y > 0.0) { let q = l * flLum(alb) / fu.o.y; c *= mix(1.0, inverseSqrt(sqrt(1.0 + q * q * q * q)), on); }
  return c;
}
fn lkModel(A: vec4f, B: vec4f, n: vec3f, on: f32) -> f32 {
  let kl = saturate((dot(n, fu.l.xyz) + 0.25) / 1.25);
  let kv = B.w * (0.35 + 0.65 * kl);
  let md = clamp((kv - 0.5) * 2.4, -1.0, 0.6) * fu.l.w;
  let o = (A.x - 0.93) * 6.0 + (A.y - 0.9) * 4.0 + (A.z - 0.85) * 2.5 + (A.w * 2.0 - 1.0) * 1.0;
  let dp = clamp(o, -2.0, 0.3) * fu.m.x;
  return exp2(clamp((md + dp) * on, -2.0, 0.7));
}
`;
export const FINE_WGSL = /*wgsl*/ `
struct LkFine { g: vec3f, tone: f32, cav: f32, spread: f32, lit: f32 };
// One projection of the fracture chart. Calm rock keeps a trace of grain; broken rock takes the full fracture.
fn lkFine(p: vec3f, dx: vec3f, dy: vec3f, gn: vec3f, foot: f32, vary: f32, gv: f32) -> LkFine {
  var o = LkFine(vec3f(0.0), 0.0, 0.0, 0.0, 0.0);
  let px = foot / fu.n.x;
  let fade = 1.0 - smoothstep(0.1, 0.25, px);
  let k = fu.m.w * fade * vary; let kg = fu.n.y * (1.0 - smoothstep(0.05, 0.12, px)) * gv;
  o.spread = 0.05 * fu.m.w * (1.0 - fade);
  if (k + kg < 0.02) { return o; }
  let U = vec3f(0.866, 0.0, -0.5); let N = vec3f(0.5, 0.0, 0.866); let Y = vec3f(0.0, 1.0, 0.0);
  let q3 = vec3f(dot(p, U), p.y, dot(p, N)); let a3 = vec3f(dot(dx, U), dx.y, dot(dx, N)); let b3 = vec3f(dot(dy, U), dy.y, dot(dy, N));
  let w = abs(vec3f(dot(gn, U), gn.y, dot(gn, N)));
  var q = q3.xy; var a = a3.xy; var b = b3.xy; var T = U; var Bt = Y; var side = dot(fu.l.xyz, U);
  if (w.x > w.z && w.x >= w.y) { q = q3.zy + 7.3; a = a3.zy; b = b3.zy; T = N; side = dot(fu.l.xyz, N); }
  else if (w.y > w.z && w.y > w.x) { q = q3.xz + 3.1; a = a3.xz; b = b3.xz; Bt = N; }
  side = clamp(side * 1.6, -1.0, 1.0);
  let s1 = 0.05 / fu.n.x; let s4 = s1 * 2.7;
  let A = textureSampleGrad(fdTex, fdS, q * s1, 0, a * s1, b * s1);
  let B = textureSampleGrad(fdTex, fdS, q * s1, 1, a * s1, b * s1);
  let k2 = (k * (0.3 + 0.9 * smoothstep(0.2, 0.8, B.z))) * 0.8 + kg * 0.9;
  let C = textureSampleGrad(fdTex, fdS, q * s4 + 0.53, 0, a * s4, b * s4);
  let g = (A.xy - 0.5) * 3.6 * k + (C.xy - 0.5) * 2.4 * k2;
  o.g = T * g.x + Bt * g.y;
  o.tone = (A.z * 2.0 - 1.0) * 0.9 * k + (C.z * 2.0 - 1.0) * 0.5 * k2 - B.w * 0.25 * k;
  o.cav = (A.w / 0.75 - 1.0) * min(k, 1.2) + (C.w / 0.75 - 1.0) * 0.6 * min(k2, 1.0);
  let hz = select(B.y, B.x, side < 0.0);
  o.lit = -smoothstep(0.15, 0.7, hz) * abs(side) * min(k, 1.2);
  return o;
}
// Fracture over loose blocks that ask for it.
fn lkBlock(p: vec3f, dx: vec3f, dy: vec3f, gn: vec3f, k: f32) -> LkFine {
  var o = LkFine(vec3f(0.0), 0.0, 0.0, 0.0, 0.0);
  let w = abs(gn);
  var q = p.xy; var a = dx.xy; var b = dy.xy; var T = vec3f(1.0, 0.0, 0.0); var Bt = vec3f(0.0, 1.0, 0.0);
  if (w.x > w.z && w.x >= w.y) { q = p.zy; a = dx.zy; b = dy.zy; T = vec3f(0.0, 0.0, 1.0); }
  else if (w.y > w.z && w.y > w.x) { q = p.xz; a = dx.xz; b = dy.xz; Bt = vec3f(0.0, 0.0, 1.0); }
  let s1 = 0.12; let s2 = 0.37;
  let A = textureSampleGrad(fdTex, fdS, q * s1, 0, a * s1, b * s1);
  let C = textureSampleGrad(fdTex, fdS, q.yx * s2 + 0.31, 0, a.yx * s2, b.yx * s2);
  let g = ((A.xy - 0.5) * 4.0 + (C.yx - 0.5) * 2.4) * k;
  o.g = T * g.x + Bt * g.y;
  o.tone = ((A.z * 2.0 - 1.0) * 1.6 + (C.z * 2.0 - 1.0) * 0.9 + clamp(g.y * 0.5, -0.4, 0.4)) * k;
  o.cav = ((A.w / 0.75 - 1.0) + (C.w / 0.75 - 1.0) * 0.5) * k;
  return o;
}
`;
