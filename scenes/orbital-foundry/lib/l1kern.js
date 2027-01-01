//
//
//
//

export function gather(P, S, rp, np) {
  for (let c = 0, q = 0; c < np; c++, q += 3) {
    const i = rp[c];
    P[q] = S[i];
    P[q + 1] = S[i + 1];
    P[q + 2] = S[i + 2];
  }
  return P;
}

/*                                      */
export function packAt(P, rp, RR, O, o, np, Q) {
  const mx = Q[0],
    my = Q[1],
    mz = Q[2],
    ix = Q[3],
    iy = Q[4],
    iz = Q[5],
    fl = Math.floor;
  for (let c = 0, q = 0, w = o; c < np; c++, q += 3, w += 4) {
    const i = rp[c];
    let v = (P[i] - RR[q] - mx) * ix,
      r = fl(v);
    O[w] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (P[i + 1] - RR[q + 1] - my) * iy;
    r = fl(v);
    O[w + 1] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (P[i + 2] - RR[q + 2] - mz) * iz;
    r = fl(v);
    O[w + 2] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
  }
}

export function pack(P, RR, O, o, np, Q) {
  const mx = Q[0],
    my = Q[1],
    mz = Q[2],
    ix = Q[3],
    iy = Q[4],
    iz = Q[5],
    fl = Math.floor,
    N = np * 3;
  for (let q = 0, w = o; q < N; q += 3, w += 4) {
    let v = (P[q] - RR[q] - mx) * ix,
      r = fl(v);
    O[w] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (P[q + 1] - RR[q + 1] - my) * iy;
    r = fl(v);
    O[w + 1] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (P[q + 2] - RR[q + 2] - mz) * iz;
    r = fl(v);
    O[w + 2] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
  }
}

export function blend(pa, pb, pc, pd, ka, kb, kc, kd, RR, O, o, np, Q) {
  const mx = Q[0],
    my = Q[1],
    mz = Q[2],
    ix = Q[3],
    iy = Q[4],
    iz = Q[5],
    fl = Math.floor,
    fr = Math.fround,
    N = np * 3;
  for (let q = 0, w = o; q < N; q += 3, w += 4) {
    const q1 = q + 1,
      q2 = q + 2;
    let v = (fr(ka * pa[q] + kb * pb[q] + kc * pc[q] + kd * pd[q]) - RR[q] - mx) * ix,
      r = fl(v);
    O[w] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (fr(ka * pa[q1] + kb * pb[q1] + kc * pc[q1] + kd * pd[q1]) - RR[q1] - my) * iy;
    r = fl(v);
    O[w + 1] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
    v = (fr(ka * pa[q2] + kb * pb[q2] + kc * pc[q2] + kd * pd[q2]) - RR[q2] - mz) * iz;
    r = fl(v);
    O[w + 2] = (r + (((((v - r) * 2) | 0) + 1) >> 1)) | 0;
  }
}
