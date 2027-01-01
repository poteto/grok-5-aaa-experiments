import { NL, BOX, stamp, clusterStamp } from './clusters.js';

export function repair(K, g) {
  const P = g.position,
    J = g.index,
    nv = P.length / 3;
  if (!K || K.whole || K.nv !== nv || !K.cstamp || !(P instanceof Float32Array) || J.length > K.count0 || !J.length)
    return null;
  const I = K.index,
    R = K.ranges,
    C = K.n,
    U = new Uint32Array(P.buffer, P.byteOffset, P.length);
  let keep = null,
    lost = null;
  if (J.length !== K.count0 || stamp(J) !== K.istamp) {
    const nt = J.length / 3,
      head = new Int32Array(nv + 1);
    for (let t = 0; t < nt; t++) {
      if (J[t * 3] >= nv) return null;
      head[J[t * 3] + 1]++;
    }
    for (let v = 0; v < nv; v++) head[v + 1] += head[v];
    const fill = head.slice(0, nv),
      order = new Int32Array(nt);
    for (let t = 0; t < nt; t++) order[fill[J[t * 3]]++] = t;
    keep = new Uint8Array(K.count0 / 3);
    lost = new Uint8Array(C);
    let found = 0;
    for (let c = 0; c < C; c++) {
      const s = R[c * NL * 2],
        e = s + R[c * NL * 2 + 1];
      for (let i = s; i < e; i += 3) {
        const a = I[i];
        let hit = false;
        for (let q = head[a]; q < head[a + 1]; q++) {
          const t = order[q];
          if (t >= 0 && J[t * 3 + 1] === I[i + 1] && J[t * 3 + 2] === I[i + 2]) {
            order[q] = -1;
            hit = true;
            break;
          }
        }
        if (hit) {
          keep[i / 3] = 1;
          found++;
        } else lost[c] = 1;
      }
    }
    if (found !== nt) return null;
  }
  const flat = new Uint8Array(C),
    moved = new Uint8Array(C),
    bad = new Set();
  let nm = 0;
  for (let c = 0; c < C; c++) {
    const s = R[c * NL * 2],
      n = R[c * NL * 2 + 1];
    if (lost && lost[c]) {
      flat[c] = 1;
      bad.add(K.link[c]);
    } else if (clusterStamp(U, I, s, n) !== K.cstamp[c]) {
      moved[c] = 1;
      nm++;
    }
  }
  if (nm > C * 0.6 && C > 8) return null;
  const shaken = new Set();
  for (let c = 0; c < C; c++) if (moved[c]) shaken.add(K.link[c]);
  if (shaken.size) for (let c = 0; c < C; c++) if (shaken.has(K.link[c])) moved[c] = 1;
  if (bad.size) for (let c = 0; c < C; c++) if (bad.has(K.link[c])) flat[c] = 1;
  const out = new Uint32Array(I.length),
    ranges = new Uint32Array(R.length),
    boxes = K.boxes.slice(),
    cs = K.cstamp.slice();
  let w = 0;
  for (let c = 0; c < C; c++) {
    const s = R[c * NL * 2],
      e = s + R[c * NL * 2 + 1],
      o = w;
    if (keep && lost[c]) {
      for (let i = s; i < e; i += 3)
        if (keep[i / 3]) {
          out[w++] = I[i];
          out[w++] = I[i + 1];
          out[w++] = I[i + 2];
        }
    } else {
      out.set(I.subarray(s, e), w);
      w += e - s;
    }
    ranges[c * NL * 2] = o;
    ranges[c * NL * 2 + 1] = w - o;
    if (moved[c] || (lost && lost[c])) {
      cs[c] = clusterStamp(U, out, o, w - o);
      if (w > o) fit(P, out, o, w, K, c, !flat[c], boxes);
    }
  }
  const count0 = w;
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < C; c++) {
      const k = (c * NL + L) * 2;
      if (flat[c] || (R[k] === R[k - 2] && R[k + 1] === R[k - 1])) {
        ranges[k] = ranges[k - 2];
        ranges[k + 1] = ranges[k - 1];
        continue;
      }
      out.set(I.subarray(R[k], R[k] + R[k + 1]), w);
      ranges[k] = w;
      ranges[k + 1] = R[k + 1];
      w += R[k + 1];
    }
  return { ...K, index: out.slice(0, w), ranges, boxes, cstamp: cs, count0 };
}

function fit(P, I, s, e, K, c, levels, B) {
  const X = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const add = (A, a, b) => {
    for (let i = a; i < b; i++) {
      const v = A[i] * 3;
      for (let k = 0; k < 3; k++) {
        const p = P[v + k];
        if (p < X[k]) X[k] = p;
        if (p > X[k + 3]) X[k + 3] = p;
      }
    }
  };
  add(I, s, e);
  if (levels) {
    for (let L = 1; L < NL; L++) {
      const k = (c * NL + L) * 2,
        R = K.ranges;
      if (R[k] !== R[k - 2]) add(K.index, R[k], R[k] + R[k + 1]);
    }
  }
  for (let k = 0; k < 3; k++) {
    B[c * BOX + k] = (X[k] + X[k + 3]) / 2;
    B[c * BOX + 3 + k] = (X[k + 3] - X[k]) / 2;
  }
}
