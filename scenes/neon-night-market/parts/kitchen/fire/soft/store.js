const zz = (r) => (r >> 1) ^ -(r & 1);

const med = (a, c, d) => {
  const g = a + c - d;
  return a < c ? (g < a ? a : g > c ? c : g) : g < c ? c : g > a ? a : g;
};
function decodePlane(src, o, cnt, S, q) {
  const A = S * S,
    V = A * S;
  for (let b = 0; b < cnt * V; b += V) {
    q[b] = zz(src[o++]);
    for (let i = b + 1; i < b + S; i++) q[i] = q[i - 1] + zz(src[o++]);
    for (let i = b + S; i < b + A; i += S) {
      q[i] = q[i - S] + zz(src[o++]);
      for (let k = i + 1; k < i + S; k++) q[k] = med(q[k - 1], q[k - S], q[k - 1 - S]) + zz(src[o++]);
    }
    for (let z = b + A; z < b + V; z += A) {
      q[z] = q[z - A] + zz(src[o++]);
      for (let i = z + 1; i < z + S; i++) q[i] = med(q[i - 1], q[i - A], q[i - 1 - A]) + zz(src[o++]);
      for (let i = z + S; i < z + A; i += S) {
        q[i] = med(q[i - S], q[i - A], q[i - S - A]) + zz(src[o++]);
        let a = q[i],
          ac = q[i - S],
          ae = q[i - A],
          ace = q[i - S - A];
        for (let k = i + 1; k < i + S; k++) {
          const c = q[k - S],
            e = q[k - A],
            ce = q[k - S - A],
            g = a + c + e - ac - ae - ce + ace;
          const lo = a < c ? (a < e ? a : e) : c < e ? c : e,
            hi = a > c ? (a > e ? a : e) : c > e ? c : e;
          a = ((g < lo ? lo : g > hi ? hi : g) + zz(src[o++])) & 255;
          q[k] = a;
          ac = c;
          ae = e;
          ace = ce;
        }
      }
    }
  }
  return o;
}

function scaleTable(q) {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i * q;
    t[i] = v > 255 ? 255 : v;
  }
  return t;
}

const NEAR = [0, 0, 1, 1, 2, 2, 3, 3],
  FAR = [0, 1, 0, 2, 1, 3, 2, 3];

function makeGrid(G) {
  const bn = G.n.map((v) => v / 8),
    NB = bn[0] * bn[1] * bn[2],
    base = new Int32Array(G.frames + 1);
  for (let f = 0; f < G.frames; f++) base[f + 1] = base[f] + G.idx[f][1];
  return { bn, NB, base, bytes: Math.max(16, base[G.frames] * 1024), ch: 2, n: G.n, step: G.step, frames: G.frames, G };
}

function decodeFrames(D, buf, f0, f1) {
  const G = D.G,
    b0 = D.base[f0],
    tot = D.base[f1] - b0,
    table = new Int32Array((f1 - f0) * D.NB).fill(-1),
    data = new Uint8Array(tot * 1024),
    n1 = G.half1 ? 64 : 512;
  const T0 = scaleTable(G.q[0]),
    T1 = scaleTable(G.q[1]),
    q1 = G.q[1];
  let most = 0;
  for (let f = f0; f < f1; f++) most = Math.max(most, G.idx[f][1]);
  const a = new Uint8Array(most * 512),
    b = new Uint8Array(most * n1),
    hx = new Int32Array(128),
    hy = new Int32Array(256);
  for (let f = f0; f < f1; f++) {
    const [o, cnt] = G.idx[f];
    if (!cnt) continue;
    const ids = new Uint16Array(buf, o, cnt),
      src = new Uint8Array(buf, o + Math.ceil((cnt * 2) / 4) * 4, cnt * (512 + n1));
    decodePlane(src, decodePlane(src, 0, cnt, 8, a), cnt, G.half1 ? 4 : 8, b);
    const k0 = (D.base[f] - b0) * 1024;
    let id = 0;
    for (let k = 0; k < cnt; k++) {
      id += ids[k];
      table[(f - f0) * D.NB + id] = D.base[f] + k;
    }
    const nv = cnt * 512;
    for (let i = 0; i < nv; i++) data[k0 + i * 2] = T0[a[i]];
    if (!G.half1) {
      for (let i = 0; i < nv; i++) data[k0 + i * 2 + 1] = T1[b[i]];
      continue;
    }
    for (let k = 0; k < cnt; k++) {
      const s = k * 64,
        d = k0 + k * 1024 + 1;
      for (let r = 0; r < 16; r++)
        for (let x = 0; x < 8; x++) hx[r * 8 + x] = b[s + r * 4 + NEAR[x]] * 3 + b[s + r * 4 + FAR[x]];
      for (let z = 0; z < 4; z++)
        for (let y = 0; y < 8; y++) {
          const p = z * 32 + NEAR[y] * 8,
            m = z * 32 + FAR[y] * 8,
            w = z * 64 + y * 8;
          for (let x = 0; x < 8; x++) hy[w + x] = hx[p + x] * 3 + hx[m + x];
        }
      for (let z = 0, i = d; z < 8; z++) {
        const p = NEAR[z] * 64,
          m = FAR[z] * 64;
        for (let x = 0; x < 64; x++, i += 2) {
          const v = ((hy[p + x] * 3 + hy[m + x]) * q1) / 64;
          data[i] = v > 255 ? 255 : v;
        }
      }
    }
  }
  return { f0, f1, b0, table, data };
}

function decodeVel(V, buf, v0, v1) {
  const VN = V.n[0] * V.n[1] * V.n[2],
    out = new Int8Array((v1 - v0) * VN * 4);
  for (let k = v0; k < v1; k++) {
    const src = new Uint8Array(buf, V.idx[k], VN * 3),
      o = (k - v0) * VN * 4;
    const nx = V.n[0],
      q = V.q;
    for (let c = 0; c < 3; c++) {
      let acc = 0,
        x = 0;
      for (let i = 0, j = c * VN; i < VN; i++, j++) {
        const d = zz(src[j]);
        acc = x ? acc + d : d;
        if (++x === nx) x = 0;
        const v = acc * q;
        out[o + i * 4 + c] = v < -127 ? -127 : v > 127 ? 127 : v;
      }
    }
  }
  return { v0, v1, data: out };
}

export function decodePack(buf, flame, smoke, vel) {
  const F = makeGrid(flame),
    S = makeGrid(smoke);
  return {
    F,
    S,
    got: [
      {
        i: 0,
        F: decodeFrames(F, buf, 0, flame.frames),
        S: decodeFrames(S, buf, 0, smoke.frames),
        V: decodeVel(vel, buf, 0, vel.frames),
      },
    ],
  };
}
