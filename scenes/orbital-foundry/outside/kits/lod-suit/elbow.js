//
//
//

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const ELBOW = {
  keep: 0, //
  keepRoot: 0.1, //
  wO: 0.038, //
  wI: 0.068, //
  out: 0.4, //
  inn: 0.15, //
  slim: 0.004, //
  side: 0.02, //
  girth: 0.0015, //
  on: 1,
};
export const EROW = 64;

/*                                                                                                     */
export function elbowRows(seg, pose, st, o, frameAt, F, E, end = 0.4) {
  const { rows, S } = seg,
    H = st.H,
    th = H.bend,
    ct = Math.cos(th),
    sn = Math.sin(th);
  const d1 = H.d1,
    d2 = H.d2,
    b = H.b;
  const n1 = norm([0, 1, 2].map((q) => d2[q] - d1[q] * ct)),
    n2 = norm([0, 1, 2].map((q) => -d1[q] + d2[q] * ct)),
    ax = norm(cross(d1, d2));
  const live = E.on * sm(0.2, 0.7, th),
    kb = Math.min(1.1, th / 1.4);
  const put = (q, v, s) => {
    o[q] = v[0];
    o[q + 1] = v[1];
    o[q + 2] = v[2];
    o[q + 3] = s;
  };
  const Ws = [E.wO, (E.wO + E.wI) / 2, E.wI];
  let sgx = 0;
  for (let j = 0; j < rows; j++) {
    const v = S[j],
      q = j * EROW;
    frameAt(j, F);
    const low = v >= 0.14,
      s = v - H.l1;
    const g = low ? sm(0.145, 0.18, v) * (1 - sm(end - 0.03, end, v)) : 0;
    const gf = low ? sm(0.145, 0.17, v) * (1 - sm(0.45, 0.48, v)) : 0;
    const near = Math.exp(-((s / 0.04) ** 2));
    const kept = low ? 1 - gf * (1 - E.keep) : 1 - (1 - E.keepRoot) * sm(-0.07, -0.02, v);
    put(q, F.c, F.amp);
    put(q + 4, F.x, F.scale);
    put(q + 8, F.z, F.stretch);
    o[q + 12] = F.dir[0];
    o[q + 13] = F.dir[1];
    o[q + 14] = F.bulge;
    o[q + 15] = kept;
    const wgt = live * g;
    o[q + 16] = g;
    o[q + 17] = E.girth * (1 - kept) - (s < 0 ? E.slim * sm(-0.13, -0.1, s) : 0) * g * (1 - near);
    o[q + 18] = wgt;
    o[q + 19] = E.side * near * g * kb;
    if (wgt <= 0) continue;
    if (!sgx) sgx = dot(F.x, ax) < 0 ? -1 : 1;
    const tw = s > 0.05 ? Math.atan2(dot(F.z, ax), dot(F.z, n2)) * sm(0.05, 0.07, s) : 0;
    put(q + 20, ax, sgx);
    o[q + 24] = Math.cos(tw);
    o[q + 25] = Math.sin(tw);
    for (let t = 0; t < 3; t++) {
      const W = Ws[t];
      let ca, cb, a;
      if (s <= -W) {
        ca = s;
        cb = 0;
        a = 0;
      } else if (s >= W) {
        ca = s * ct;
        cb = s * sn;
        a = th;
      } else {
        const u = (s + W) / (2 * W),
          r = 1 - u;
        ca = -W * r * r + W * ct * u * u;
        cb = W * sn * u * u;
        a = (u * u * (3 - 2 * u) * 0.5 + u * 0.5) * th;
      }
      const na = -Math.sin(a),
        nb = Math.cos(a),
        ext = 1 / Math.cos(clamp(Math.min(a, th - a), 0, 1.2)) - 1,
        r = q + 28 + t * 12;
      for (let c = 0; c < 3; c++) {
        o[r + c] = b[c] + d1[c] * ca + n1[c] * cb;
        o[r + 4 + c] = d1[c] * na + n1[c] * nb;
      }
      o[r + 3] = ext * E.out;
      o[r + 7] = ext * E.inn;
    }
  }
  return o;
}
