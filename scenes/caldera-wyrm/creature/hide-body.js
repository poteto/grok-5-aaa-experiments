export const K_HIDE = 0,
  K_HORN = 10,
  K_CLAW = 11,
  K_TOOTH = 12,
  K_EYE = 13,
  K_SCUTE = 14,
  K_SPUR = 15;

export async function decodeBody(ab) {
  const [n, nt, nb, Q] = new Uint32Array(ab, 0, 4);
  const S = new Uint8Array(ab);
  let o = 16;
  const vint = () => {
    let v = 0,
      s = 0,
      b;
    do {
      b = S[o++];
      v |= (b & 127) << s;
      s += 7;
    } while (b & 128);
    return v;
  };
  const index = new Uint32Array(nt * 3);
  for (let i = 0, next = 0; i < nt * 3; i++) {
    const d = vint();
    index[i] = next - d;
    if (d === 0) next++;
  }
  const lo = o,
    hi = o + n * 3;
  o += n * 6;
  const pos = new Float32Array(n * 3),
    qp = new Int32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const d = vint(),
      pr = d ? i - d : i - 1;
    for (let k = 0; k < 3; k++) {
      const z = S[lo + k * n + i] | (S[hi + k * n + i] << 8);
      const v = ((z >>> 1) ^ -(z & 1)) + (pr >= 0 ? qp[pr * 3 + k] : 0);
      qp[i * 3 + k] = v;
      pos[i * 3 + k] = v / Q;
    }
  }
  const rd = () => {
    const a = new Uint8Array(n);
    let c = 0;
    for (let i = 0; i < n; i++) {
      c = (c + S[o + i]) & 255;
      a[i] = c;
    }
    o += n;
    return a;
  };
  const kind = rd(),
    Bn = [rd(), rd(), rd(), rd()],
    Wt = [rd(), rd(), rd()];
  const A = [];
  for (let k = 0; k < 13; k++) A.push(rd());
  const nrm = new Float32Array(n * 3),
    bones = new Uint8Array(n * 4),
    weights = new Float32Array(n * 4),
    soft = new Float32Array(n * 2);
  for (let t = 0; t < nt * 3; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    nrm[a] += nx;
    nrm[a + 1] += ny;
    nrm[a + 2] += nz;
    nrm[b] += nx;
    nrm[b + 1] += ny;
    nrm[b + 2] += nz;
    nrm[c] += nx;
    nrm[c + 1] += ny;
    nrm[c + 2] += nz;
  }
  const ch = new Float32Array(n * 13);
  for (let i = 0; i < n; i++) {
    const i3 = i * 3,
      l = Math.hypot(nrm[i3], nrm[i3 + 1], nrm[i3 + 2]) || 1;
    nrm[i3] /= l;
    nrm[i3 + 1] /= l;
    nrm[i3 + 2] /= l;
    let rest = 64;
    for (let k = 1; k < 4; k++) {
      const w = Wt[k - 1][i];
      rest -= w;
      bones[i * 4 + k] = Bn[k][i];
      weights[i * 4 + k] = w / 64;
    }
    bones[i * 4] = Bn[0][i];
    weights[i * 4] = rest / 64;
    for (let k = 0; k < 13; k++) {
      const v = A[k][i];
      ch[i * 13 + k] = kind[i]
        ? k === 1
          ? v / 60
          : k === 2
            ? v / 150
            : (k >= 6 && k <= 8) || k === 4
              ? (v - 128) / 127
              : v / 255
        : k === 1 || k === 4
          ? (v - 128) / 120
          : k === 0 || k === 6
            ? v / 252
            : v / 248;
    }
    if (!kind[i]) {
      soft[i * 2] = ch[i * 13 + 12];
      soft[i * 2 + 1] = ch[i * 13 + 11];
    }
  }
  const m = { count: n, nhide: nb, pos, nrm, bones, weights, soft, index, kind, ch };
  m.claws = (i) => kind[i] === K_CLAW;
  return m;
}
