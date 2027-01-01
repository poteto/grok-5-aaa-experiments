import { Geo, packMesh } from './model/geo.js';
import { MAT } from './model/mats.js';
import { FLAP } from './model/flap.js';
import { readSections } from './hero/kit.js';
import { META } from './hero/freightMeta.js';
import { decode, haveCovers } from './model/cars/covers.js';
export const SHADE_ROWS = 10;
const SEC = haveCovers ? await readSections('train-freight-corner.bin').catch(() => null) : null;
export function makeCloth(ctx, sub = 2, shared = null) {
  const carrier = FLAP.carrier,
    shade = new Float32Array(SHADE_ROWS * 8 + 4),
    g = new Geo(0);
  if (!SEC) {
    g.m(MAT.CLOTH, 3, 0);
    for (let i = 0; i < 3; i++) g.v([-9, 1.5 + i * 0.001, i * 0.001], [0, 1, 0]);
    const mesh = packMesh(g);
    mesh.idx = { a: Uint32Array.from([0, 1, 2]), n: 3 };
    return {
      spec: { ...FLAP },
      nu: 2,
      nv: 2,
      sub: 1,
      indices: mesh.idx.a,
      mesh,
      data: new Float32Array(36),
      carrier,
      update: () => false,
      live: false,
      smooth: false,
      centre: (rig, t) => rig.apply(carrier, t, [-11, 2, 1]),
      points: new Float32Array(9),
      shade,
    };
  }
  const [id, w, h, L, NF, Q] = SEC(0, Float32Array),
    T = SEC(1, Float32Array),
    live = SEC(2, Uint16Array),
    D = SEC(3, Int16Array);
  const m = META.sheets[id],
    C = decode(m),
    n = w * h,
    j0 = m.nv - h,
    [rx, ry, rw, rh] = m.rect;
  const O = new Int16Array(NF * L * 3);
  for (let c = 0; c < 3; c++)
    for (let f = 0; f < NF; f++)
      for (let l = 0; l < L; l++) {
        const o = (f * L + l) * 3 + c;
        O[o] = D[(c * NF + f) * L + l] + (f ? O[o - L * 3] : 0);
      }
  const rest = new Float32Array(n * 3);
  g.m(MAT.CLOTH, 3, id);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = (j0 + j) * m.nu + i,
        k = (j * w + i) * 3;
      for (let c = 0; c < 3; c++) rest[k + c] = C.P[o * 3 + c];
      g.col[0] = C.A[C.n + o];
      g.col[1] = C.A[2 * C.n + o];
      g.col[2] = C.A[3 * C.n + o];
      g.col[3] = 0;
      g.a2 = [C.U[i] * m.Lu, C.V[j0 + j] * m.Lv];
      g.v(
        [rest[k], rest[k + 1], rest[k + 2]],
        [C.N[o * 3], C.N[o * 3 + 1], C.N[o * 3 + 2]],
        rx + C.U[i] * rw,
        ry + C.V[j0 + j] * rh,
        0,
      );
    }
  for (let j = 0; j < h - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i;
      g.quad(k, k + w, k + w + 1, k + 1);
    }
  const one = Array.from(g.idx.a.subarray(0, g.idx.n)),
    idx = one.slice();
  for (let t = 0; t < one.length; t += 3) idx.push(one[t], one[t + 2], one[t + 1]);
  const mesh = packMesh(g);
  mesh.idx = { a: Uint32Array.from(idx), n: idx.length };
  const cur = new Float32Array(n * 3),
    prv = new Float32Array(n * 3),
    data = new Float32Array(n * 12),
    n0 = new Float32Array(n * 3),
    nr = new Float32Array(n * 3),
    nm = new Float32Array(n * 3);
  nr.set(g.N.subarray(0, n * 3));
  function normals(P, out) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const a = (j * w + Math.max(0, i - 1)) * 3,
          b = (j * w + Math.min(w - 1, i + 1)) * 3,
          c = (Math.max(0, j - 1) * w + i) * 3,
          d = (Math.min(h - 1, j + 1) * w + i) * 3,
          k = (j * w + i) * 3;
        const ex = P[b] - P[a],
          ey = P[b + 1] - P[a + 1],
          ez = P[b + 2] - P[a + 2],
          fx = P[d] - P[c],
          fy = P[d + 1] - P[c + 1],
          fz = P[d + 2] - P[c + 2];
        const x = fy * ez - fz * ey,
          y = fz * ex - fx * ez,
          z = fx * ey - fy * ex,
          l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
        out[k] = x * l;
        out[k + 1] = y * l;
        out[k + 2] = z * l;
      }
  }
  normals(rest, n0);
  function sample(t, out) {
    t = Math.min(T[NF - 1], Math.max(0, t));
    let lo = 0,
      hi = NF - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (T[mid] <= t) lo = mid;
      else hi = mid;
    }
    const u = (t - T[lo]) / (T[hi] - T[lo]),
      f0 = Math.max(0, lo - 1) * L * 3,
      f1 = lo * L * 3,
      f2 = hi * L * 3,
      f3 = Math.min(NF - 1, hi + 1) * L * 3;
    const u2 = u * u,
      u3 = u2 * u,
      w0 = (-u3 + 2 * u2 - u) / 2,
      w1 = (3 * u3 - 5 * u2 + 2) / 2,
      w2 = (-3 * u3 + 4 * u2 + u) / 2,
      w3 = (u3 - u2) / 2;
    out.set(rest);
    for (let l = 0; l < L; l++) {
      const k = live[l] * 3,
        o = l * 3;
      for (let c = 0; c < 3; c++)
        out[k + c] += (O[f0 + o + c] * w0 + O[f1 + o + c] * w1 + O[f2 + o + c] * w2 + O[f3 + o + c] * w3) * Q;
    }
  }
  let lastT = NaN,
    lastP = NaN;
  function update(t, pt) {
    if (t === lastT && pt === lastP) return false;
    lastT = t;
    lastP = pt;
    sample(t, cur);
    if (t === pt) prv.set(cur);
    else sample(pt, prv);
    normals(cur, nm);
    for (let k = 0, o = 0; k < n * 3; k += 3, o += 12) {
      const x = nr[k] + nm[k] - n0[k],
        y = nr[k + 1] + nm[k + 1] - n0[k + 1],
        z = nr[k + 2] + nm[k + 2] - n0[k + 2],
        l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      data[o] = cur[k];
      data[o + 1] = cur[k + 1];
      data[o + 2] = cur[k + 2];
      data[o + 4] = prv[k];
      data[o + 5] = prv[k + 1];
      data[o + 6] = prv[k + 2];
      data[o + 8] = x * l;
      data[o + 9] = y * l;
      data[o + 10] = z * l;
    }
    shade[3] = 0;
    shade[SHADE_ROWS * 8] = t;
    return true;
  }
  const centre = (rig, t) => {
    const k = (Math.floor(h * 0.7) * w + Math.floor(w * 0.3)) * 3;
    return rig.apply(carrier, t, [cur[k], cur[k + 1], cur[k + 2]]);
  };
  update(0, 0);
  return {
    spec: { ...FLAP },
    nu: w,
    nv: h,
    sub: 1,
    indices: Uint32Array.from(one),
    mesh,
    data,
    carrier,
    update,
    live: true,
    smooth: true,
    centre,
    points: cur,
    shade,
  };
}
