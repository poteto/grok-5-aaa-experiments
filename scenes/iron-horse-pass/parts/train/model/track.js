//
//

export class TrackPath {
  constructor(layout) {
    this.L = layout;
    this.cache = new Map();
  }
  pos(s) {
    return this.L.trackPos(s);
  }
  /*                                                       */
  behind(sf, len, guess) {
    let s = guess ?? sf - len;
    const pf = this.pos(sf);
    for (let i = 0; i < 6; i++) {
      const p = this.pos(s);
      const dx = pf[0] - p[0],
        dy = pf[1] - p[1],
        dz = pf[2] - p[2];
      const d = Math.hypot(dx, dy, dz);
      const e = d - len;
      if (Math.abs(e) < 1e-7) break;
      //
      const t = this.L.trackTangent(s);
      const dd = -(t[0] * dx + t[1] * dy + t[2] * dz) / (d || 1);
      s -= e / (dd || -1);
    }
    return s;
  }
  /*                                                                              */
  behindPoint(Q, sGuess, len) {
    let s = sGuess;
    for (let i = 0; i < 8; i++) {
      const p = this.pos(s);
      const dx = Q[0] - p[0],
        dy = Q[1] - p[1],
        dz = Q[2] - p[2];
      const d = Math.hypot(dx, dy, dz);
      const e = d - len;
      if (Math.abs(e) < 1e-7) break;
      const t = this.L.trackTangent(s);
      const dd = -(t[0] * dx + t[1] * dy + t[2] * dz) / (d || 1);
      s -= e / (dd || -1);
    }
    return s;
  }
}

/*                                                                                    */
export function frameFrom(f, up, o, out) {
  let fl = Math.hypot(f[0], f[1], f[2]) || 1;
  const fx = f[0] / fl,
    fy = f[1] / fl,
    fz = f[2] / fl;
  //
  let rx = fy * up[2] - fz * up[1],
    ry = fz * up[0] - fx * up[2],
    rz = fx * up[1] - fy * up[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const ux = ry * fz - rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy - ry * fx;
  out[0] = fx;
  out[1] = fy;
  out[2] = fz;
  out[3] = ux;
  out[4] = uy;
  out[5] = uz;
  out[6] = rx;
  out[7] = ry;
  out[8] = rz;
  out[9] = o[0];
  out[10] = o[1];
  out[11] = o[2];
  return out;
}

/*                                                             */
export function mul34(a, b, out) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 3],
      b1 = b[c * 3 + 1],
      b2 = b[c * 3 + 2];
    out[c * 3] = a[0] * b0 + a[3] * b1 + a[6] * b2 + (c === 3 ? a[9] : 0);
    out[c * 3 + 1] = a[1] * b0 + a[4] * b1 + a[7] * b2 + (c === 3 ? a[10] : 0);
    out[c * 3 + 2] = a[2] * b0 + a[5] * b1 + a[8] * b2 + (c === 3 ? a[11] : 0);
  }
  return out;
}
export function xf34(m, p) {
  return [
    m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
    m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
    m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
  ];
}
