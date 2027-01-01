export class Rd {
  constructor(b) {
    this.b = b;
    this.o = 0;
  }
  v() {
    let c = this.b[this.o++];
    if (c < 128) return c;
    let r = c & 127,
      s = 128;
    do {
      c = this.b[this.o++];
      r += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return r;
  }
  z() {
    const r = this.v();
    return r % 2 === 1 ? -(r + 1) / 2 : r / 2;
  }
}

export function decodeRock(buf) {
  const u8 = new Uint8Array(buf),
    L = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + L))),
    S = {};
  let o = 4 + L;
  for (const [k, n] of H.streams) {
    S[k] = u8.subarray(o, o + n);
    o += n;
  }
  const { nv, nc, ni, step, origin, aq } = H;
  const al = (a) => a.slice().buffer;
  const cnt = new Uint32Array(nc),
    level = S.level,
    G = new Float32Array(al(S.groups)),
    own = new Uint32Array(nc),
    par = new Uint32Array(nc);
  {
    const r = new Rd(S.cl);
    for (let i = 0; i < nc; i++) {
      cnt[i] = r.v() * 3;
      own[i] = r.v();
      par[i] = r.v();
    }
  }
  {
    const has = new Uint8Array(G.length / 5 + 1);
    for (let i = 0; i < nc; i++) has[par[i]] = 1;
    for (let i = 0; i < nc; i++) if (!has[own[i]]) own[i] = 0;
  }
  const I = new Uint32Array(ni),
    Q = new Int32Array(nv * 3),
    P = new Float32Array(nv * 3),
    A = new Float32Array(nv * 4),
    AQ = new Int16Array(nv * 4);
  const p0b = S.p0,
    p1b = S.p1,
    p2b = S.p2,
    a0b = S.a0,
    a1b = S.a1,
    a2b = S.a2,
    a3b = S.a3;
  let p0o = 0,
    p1o = 0,
    p2o = 0,
    a0o = 0,
    a1o = 0,
    a2o = 0,
    a3o = 0;
  const xq = H.xq,
    X = xq ? new Float32Array(nv * 4) : null,
    XQ = xq ? new Int16Array(nv * 4) : null;
  const x0b = xq ? S.x0 : null,
    x1b = xq ? S.x1 : null,
    x2b = xq ? S.x2 : null,
    x3b = xq ? S.x3 : null;
  let x0o = 0,
    x1o = 0,
    x2o = 0,
    x3o = 0;
  const ox = origin[0],
    oy = origin[1],
    oz = origin[2];
  const aq0 = aq[0],
    aq1 = aq[1],
    aq2 = aq[2],
    aq3 = aq[3];
  const xq0 = xq ? xq[0] : 1,
    xq1 = xq ? xq[1] : 1,
    xq2 = xq ? xq[2] : 1,
    xq3 = xq ? xq[3] : 1;
  const ops = S.idx,
    refB = S.refs,
    locB = S.locs;
  let oi = 0,
    refO = 0,
    locO = 0,
    top = 0,
    k = 0;
  let mx = 0;
  for (let i = 0; i < nc; i++) if (cnt[i] > mx) mx = cnt[i];
  const LG = new Int32Array(mx),
    nxt = new Int32Array(mx),
    prv = new Int32Array(mx),
    qa = new Int32Array(mx),
    qb = new Int32Array(mx),
    qo = new Int32Array(mx);
  const readV = (b, o) => {
    let c = b[o++];
    if (c < 128) return [c, o];
    let r = c & 127,
      s = 128;
    do {
      c = b[o++];
      r += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return [r, o];
  };
  const addV = (a, b, o) => {
    const v = top++,
      v3 = v * 3,
      v4 = v * 4;
    let c, r, z, q;
    if (a < 0) {
      c = p0b[p0o++];
      if (c >= 128) {
        [r, p0o] = readV(p0b, p0o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      Q[v3] = q;
      P[v3] = ox + q * step;
      c = p1b[p1o++];
      if (c >= 128) {
        [r, p1o] = readV(p1b, p1o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      Q[v3 + 1] = q;
      P[v3 + 1] = oy + q * step;
      c = p2b[p2o++];
      if (c >= 128) {
        [r, p2o] = readV(p2b, p2o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      Q[v3 + 2] = q;
      P[v3 + 2] = oz + q * step;
      c = a0b[a0o++];
      if (c >= 128) {
        [r, a0o] = readV(a0b, a0o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      AQ[v4] = q;
      A[v4] = q / aq0;
      c = a1b[a1o++];
      if (c >= 128) {
        [r, a1o] = readV(a1b, a1o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      AQ[v4 + 1] = q;
      A[v4 + 1] = q / aq1;
      c = a2b[a2o++];
      if (c >= 128) {
        [r, a2o] = readV(a2b, a2o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      AQ[v4 + 2] = q;
      A[v4 + 2] = q / aq2;
      c = a3b[a3o++];
      if (c >= 128) {
        [r, a3o] = readV(a3b, a3o - 1);
      } else r = c;
      q = r & 1 ? -(r + 1) / 2 : r / 2;
      AQ[v4 + 3] = q;
      A[v4 + 3] = q / aq3;
      if (X) {
        c = x0b[x0o++];
        if (c >= 128) {
          [r, x0o] = readV(x0b, x0o - 1);
        } else r = c;
        q = r & 1 ? -(r + 1) / 2 : r / 2;
        XQ[v4] = q;
        X[v4] = q / xq0;
        c = x1b[x1o++];
        if (c >= 128) {
          [r, x1o] = readV(x1b, x1o - 1);
        } else r = c;
        q = r & 1 ? -(r + 1) / 2 : r / 2;
        XQ[v4 + 1] = q;
        X[v4 + 1] = q / xq1;
        c = x2b[x2o++];
        if (c >= 128) {
          [r, x2o] = readV(x2b, x2o - 1);
        } else r = c;
        q = r & 1 ? -(r + 1) / 2 : r / 2;
        XQ[v4 + 2] = q;
        X[v4 + 2] = q / xq2;
        c = x3b[x3o++];
        if (c >= 128) {
          [r, x3o] = readV(x3b, x3o - 1);
        } else r = c;
        q = r & 1 ? -(r + 1) / 2 : r / 2;
        XQ[v4 + 3] = q;
        X[v4 + 3] = q / xq3;
      }
      return v;
    }
    const a3 = a * 3,
      a4 = a * 4;
    if (b < 0) {
      c = p0b[p0o++];
      if (c >= 128) {
        [r, p0o] = readV(p0b, p0o - 1);
      } else r = c;
      q = Q[a3] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3] = q;
      P[v3] = ox + q * step;
      c = p1b[p1o++];
      if (c >= 128) {
        [r, p1o] = readV(p1b, p1o - 1);
      } else r = c;
      q = Q[a3 + 1] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 1] = q;
      P[v3 + 1] = oy + q * step;
      c = p2b[p2o++];
      if (c >= 128) {
        [r, p2o] = readV(p2b, p2o - 1);
      } else r = c;
      q = Q[a3 + 2] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 2] = q;
      P[v3 + 2] = oz + q * step;
      c = a0b[a0o++];
      if (c >= 128) {
        [r, a0o] = readV(a0b, a0o - 1);
      } else r = c;
      q = AQ[a4] + (r & 1 ? -(r + 1) / 2 : r / 2);
      AQ[v4] = q;
      A[v4] = q / aq0;
      c = a1b[a1o++];
      if (c >= 128) {
        [r, a1o] = readV(a1b, a1o - 1);
      } else r = c;
      q = AQ[a4 + 1] + (r & 1 ? -(r + 1) / 2 : r / 2);
      AQ[v4 + 1] = q;
      A[v4 + 1] = q / aq1;
      c = a2b[a2o++];
      if (c >= 128) {
        [r, a2o] = readV(a2b, a2o - 1);
      } else r = c;
      q = AQ[a4 + 2] + (r & 1 ? -(r + 1) / 2 : r / 2);
      AQ[v4 + 2] = q;
      A[v4 + 2] = q / aq2;
      c = a3b[a3o++];
      if (c >= 128) {
        [r, a3o] = readV(a3b, a3o - 1);
      } else r = c;
      q = AQ[a4 + 3] + (r & 1 ? -(r + 1) / 2 : r / 2);
      AQ[v4 + 3] = q;
      A[v4 + 3] = q / aq3;
      if (X) {
        c = x0b[x0o++];
        if (c >= 128) {
          [r, x0o] = readV(x0b, x0o - 1);
        } else r = c;
        q = XQ[a4] + (r & 1 ? -(r + 1) / 2 : r / 2);
        XQ[v4] = q;
        X[v4] = q / xq0;
        c = x1b[x1o++];
        if (c >= 128) {
          [r, x1o] = readV(x1b, x1o - 1);
        } else r = c;
        q = XQ[a4 + 1] + (r & 1 ? -(r + 1) / 2 : r / 2);
        XQ[v4 + 1] = q;
        X[v4 + 1] = q / xq1;
        c = x2b[x2o++];
        if (c >= 128) {
          [r, x2o] = readV(x2b, x2o - 1);
        } else r = c;
        q = XQ[a4 + 2] + (r & 1 ? -(r + 1) / 2 : r / 2);
        XQ[v4 + 2] = q;
        X[v4 + 2] = q / xq2;
        c = x3b[x3o++];
        if (c >= 128) {
          [r, x3o] = readV(x3b, x3o - 1);
        } else r = c;
        q = XQ[a4 + 3] + (r & 1 ? -(r + 1) / 2 : r / 2);
        XQ[v4 + 3] = q;
        X[v4 + 3] = q / xq3;
      }
      return v;
    }
    const b3 = b * 3,
      b4 = b * 4;
    if (o < 0) {
      c = p0b[p0o++];
      if (c >= 128) {
        [r, p0o] = readV(p0b, p0o - 1);
      } else r = c;
      q = ((Q[a3] + Q[b3]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3] = q;
      P[v3] = ox + q * step;
      c = p1b[p1o++];
      if (c >= 128) {
        [r, p1o] = readV(p1b, p1o - 1);
      } else r = c;
      q = ((Q[a3 + 1] + Q[b3 + 1]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 1] = q;
      P[v3 + 1] = oy + q * step;
      c = p2b[p2o++];
      if (c >= 128) {
        [r, p2o] = readV(p2b, p2o - 1);
      } else r = c;
      q = ((Q[a3 + 2] + Q[b3 + 2]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 2] = q;
      P[v3 + 2] = oz + q * step;
    } else {
      const o3 = o * 3;
      c = p0b[p0o++];
      if (c >= 128) {
        [r, p0o] = readV(p0b, p0o - 1);
      } else r = c;
      q = Q[a3] + Q[b3] - Q[o3] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3] = q;
      P[v3] = ox + q * step;
      c = p1b[p1o++];
      if (c >= 128) {
        [r, p1o] = readV(p1b, p1o - 1);
      } else r = c;
      q = Q[a3 + 1] + Q[b3 + 1] - Q[o3 + 1] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 1] = q;
      P[v3 + 1] = oy + q * step;
      c = p2b[p2o++];
      if (c >= 128) {
        [r, p2o] = readV(p2b, p2o - 1);
      } else r = c;
      q = Q[a3 + 2] + Q[b3 + 2] - Q[o3 + 2] + (r & 1 ? -(r + 1) / 2 : r / 2);
      Q[v3 + 2] = q;
      P[v3 + 2] = oz + q * step;
    }
    c = a0b[a0o++];
    if (c >= 128) {
      [r, a0o] = readV(a0b, a0o - 1);
    } else r = c;
    q = ((AQ[a4] + AQ[b4]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
    AQ[v4] = q;
    A[v4] = q / aq0;
    c = a1b[a1o++];
    if (c >= 128) {
      [r, a1o] = readV(a1b, a1o - 1);
    } else r = c;
    q = ((AQ[a4 + 1] + AQ[b4 + 1]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
    AQ[v4 + 1] = q;
    A[v4 + 1] = q / aq1;
    c = a2b[a2o++];
    if (c >= 128) {
      [r, a2o] = readV(a2b, a2o - 1);
    } else r = c;
    q = ((AQ[a4 + 2] + AQ[b4 + 2]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
    AQ[v4 + 2] = q;
    A[v4 + 2] = q / aq2;
    c = a3b[a3o++];
    if (c >= 128) {
      [r, a3o] = readV(a3b, a3o - 1);
    } else r = c;
    q = ((AQ[a4 + 3] + AQ[b4 + 3]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
    AQ[v4 + 3] = q;
    A[v4 + 3] = q / aq3;
    if (X) {
      c = x0b[x0o++];
      if (c >= 128) {
        [r, x0o] = readV(x0b, x0o - 1);
      } else r = c;
      q = ((XQ[a4] + XQ[b4]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      XQ[v4] = q;
      X[v4] = q / xq0;
      c = x1b[x1o++];
      if (c >= 128) {
        [r, x1o] = readV(x1b, x1o - 1);
      } else r = c;
      q = ((XQ[a4 + 1] + XQ[b4 + 1]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      XQ[v4 + 1] = q;
      X[v4 + 1] = q / xq1;
      c = x2b[x2o++];
      if (c >= 128) {
        [r, x2o] = readV(x2b, x2o - 1);
      } else r = c;
      q = ((XQ[a4 + 2] + XQ[b4 + 2]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      XQ[v4 + 2] = q;
      X[v4 + 2] = q / xq2;
      c = x3b[x3o++];
      if (c >= 128) {
        [r, x3o] = readV(x3b, x3o - 1);
      } else r = c;
      q = ((XQ[a4 + 3] + XQ[b4 + 3]) >> 1) + (r & 1 ? -(r + 1) / 2 : r / 2);
      XQ[v4 + 3] = q;
      X[v4 + 3] = q / xq3;
    }
    return v;
  };
  for (let ci = 0; ci < nc; ci++) {
    const end = k + cnt[ci];
    let qh = 0,
      qt = 0,
      m = 0,
      lastG = top,
      lastRef = -1;
    while (k < end) {
      let op = ops[oi++];
      if (op === 0) {
        qh++;
        continue;
      }
      if (op === 22) {
        let v0 = 0,
          v1 = 0,
          v2 = 0;
        for (let j = 0; j < 3; j++) {
          op = ops[oi++];
          let l;
          if (op === 20) {
            let cc = locB[locO++],
              rv;
            if (cc >= 128) [rv, locO] = readV(locB, locO - 1);
            else rv = cc;
            l = m - 1 - rv;
          } else {
            l = m++;
            if (op === 1) LG[l] = addV(j === 0 ? lastG - 1 : LG[v0], j === 2 ? LG[v1] : -1, -1);
            else {
              let cc = refB[refO++],
                rv;
              if (cc >= 128) [rv, refO] = readV(refB, refO - 1);
              else rv = cc;
              const r = rv & 1 ? -(rv + 1) / 2 : rv / 2;
              lastRef = lastRef < 0 ? top - r : lastRef + r;
              LG[l] = lastRef;
            }
          }
          if (j === 0) v0 = l;
          else if (j === 1) v1 = l;
          else v2 = l;
        }
        I[k++] = LG[v0];
        I[k++] = LG[v1];
        I[k++] = LG[v2];
        lastG = LG[v2] + 1;
        qa[qt] = v0;
        qb[qt] = v1;
        qo[qt++] = v2;
        qa[qt] = v1;
        qb[qt] = v2;
        qo[qt++] = v0;
        qa[qt] = v2;
        qb[qt] = v0;
        qo[qt++] = v1;
        nxt[v0] = v1;
        nxt[v1] = v2;
        nxt[v2] = v0;
        prv[v1] = v0;
        prv[v2] = v1;
        prv[v0] = v2;
        continue;
      }
      const a = qa[qh],
        b = qb[qh],
        o = qo[qh++];
      let c;
      if (op === 1) {
        c = m++;
        LG[c] = addV(LG[b], LG[a], LG[o]);
      } else if (op === 2) c = nxt[b];
      else if (op === 3) c = prv[a];
      else if (op < 20) c = m - 1 - (op - 4);
      else if (op === 20) {
        let cc = locB[locO++],
          rv;
        if (cc >= 128) [rv, locO] = readV(locB, locO - 1);
        else rv = cc;
        c = m - 17 - rv;
      } else {
        c = m++;
        let cc = refB[refO++],
          rv;
        if (cc >= 128) [rv, refO] = readV(refB, refO - 1);
        else rv = cc;
        const r = rv & 1 ? -(rv + 1) / 2 : rv / 2;
        lastRef = lastRef < 0 ? top - r : lastRef + r;
        LG[c] = lastRef;
      }
      I[k++] = LG[b];
      I[k++] = LG[a];
      I[k++] = LG[c];
      lastG = LG[c] + 1;
      qa[qt] = a;
      qb[qt] = c;
      qo[qt++] = b;
      qa[qt] = c;
      qb[qt] = b;
      qo[qt++] = a;
      nxt[a] = c;
      prv[c] = a;
      nxt[c] = b;
      prv[b] = c;
    }
  }
  const data = new Float32Array(nc * 16),
    u32 = new Uint32Array(data.buffer),
    idx = new Uint32Array(ni),
    lv = new Uint8Array(nc);
  const first = new Uint32Array(nc);
  for (let c = 1; c < nc; c++) first[c] = first[c - 1] + cnt[c - 1];
  let at = 0,
    rr = 0,
    rn = 0;
  for (let i = 0; i < nc; i++) {
    const c = nc - 1 - i,
      p = i * 16,
      f = first[c],
      n = cnt[c];
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let k = f; k < f + n; k++) {
      const v = I[k] * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      cz = (z0 + z1) / 2;
    let r = 0;
    for (let k = f; k < f + n; k++) {
      const v = I[k] * 3,
        d = (P[v] - cx) ** 2 + (P[v + 1] - cy) ** 2 + (P[v + 2] - cz) ** 2;
      if (d > r) r = d;
    }
    data[p] = cx;
    data[p + 1] = cy;
    data[p + 2] = cz;
    data[p + 3] = Math.sqrt(r) + 1e-3;
    if (own[c]) {
      const g = (own[c] - 1) * 5;
      for (let k = 0; k < 5; k++) data[p + (k < 4 ? 4 + k : 12)] = G[g + k];
    } else {
      for (let k = 0; k < 4; k++) data[p + 4 + k] = data[p + k];
      rr += data[p + 3];
      rn++;
    }
    if (par[c]) {
      const g = (par[c] - 1) * 5;
      for (let k = 0; k < 5; k++) data[p + (k < 4 ? 8 + k : 13)] = G[g + k];
    } else {
      for (let k = 0; k < 4; k++) data[p + 8 + k] = data[p + k];
      data[p + 13] = 3e38;
    }
    u32[p + 14] = at;
    u32[p + 15] = n;
    idx.set(I.subarray(f, f + n), at);
    at += n;
    lv[i] = level[c];
  }
  const h = {
    count: nc,
    data,
    u32,
    indices: idx,
    level: lv,
    sourceTriangles: H.source,
    near: Math.fround(Math.max(rn ? (rr / rn) * 0.25 : 0, 1e-9)),
  };
  return { H, P, A, X, h, S };
}
