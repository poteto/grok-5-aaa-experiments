//
//
//
//
//
import { coverFromMeshes } from './kit.js';
import { grow, sink } from './grow.js';
import { carveLate } from './crag-sculpt/late.js';
import { SEAMLINE as RIM, FOOT, SEAML, SEAM_OUT, trainCap } from './p4close/site.js';

export const JOIN = {
  s0: 1.5,
  s1: SEAML.len - 1.5,
  ease: 14,
  side: 5,
  tuck: 1.8,
  back: 3.5,
  sink: 0.8,
  deep: 4,
  lift: 0.3,
  jag: 0.5,
  cap: 0.8,
  share: 0.4,
  rag: 1.2,
  pull: 6,
  push: 16,
};

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hs = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const nz1 = (x) => {
  const i = Math.floor(x),
    f = x - i;
  return (hs(i) + (hs(i + 1) - hs(i)) * f) * 2 - 1;
};
const lerpTab = (T, s) => {
  if (s <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (s <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (s - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
};

//
let FR = null;
function frame() {
  return (FR ||= makeFrame());
}
function makeFrame() {
  const acc = [0];
  for (let i = 1; i < RIM.length; i++)
    acc.push(acc[i - 1] + Math.hypot(RIM[i][0] - RIM[i - 1][0], RIM[i][1] - RIM[i - 1][1]));
  const L = acc[acc.length - 1];
  const raw = (s) => {
    let q = 0;
    while (q < RIM.length - 2 && acc[q + 1] < s) q++;
    const l = acc[q + 1] - acc[q],
      t = (s - acc[q]) / l;
    return [RIM[q][0] + (RIM[q + 1][0] - RIM[q][0]) * t, RIM[q][1] + (RIM[q + 1][1] - RIM[q][1]) * t];
  };
  const pts = [];
  for (let s = -40; s <= 110; s += 1) {
    let x = 0,
      z = 0;
    for (let k = -5; k <= 5; k++) {
      const p = raw(s + k);
      x += p[0];
      z += p[1];
    }
    pts.push([x / 11, z / 11, s]);
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 3)],
      b = pts[Math.min(pts.length - 1, i + 3)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pts[i].push(-(b[1] - a[1]) / l, (b[0] - a[0]) / l);
  }
  const X0 = -130,
    Z0 = -10,
    C = 1,
    NX = 130,
    NZ = 120,
    G = new Float32Array(NX * NZ * 4);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * C,
        z = Z0 + j * C;
      let best = 1e9,
        bi = 0;
      for (let q = 0; q < pts.length; q += 4) {
        const d = (pts[q][0] - x) ** 2 + (pts[q][1] - z) ** 2;
        if (d < best) {
          best = d;
          bi = q;
        }
      }
      for (let q = Math.max(0, bi - 4), e = Math.min(pts.length - 1, bi + 4); q <= e; q++) {
        const d = (pts[q][0] - x) ** 2 + (pts[q][1] - z) ** 2;
        if (d < best) {
          best = d;
          bi = q;
        }
      }
      const p = pts[bi],
        dx = x - p[0],
        dz = z - p[1],
        k = (j * NX + i) * 4;
      G[k] = p[2] + dx * p[4] - dz * p[3];
      G[k + 1] = dx * p[3] + dz * p[4];
      G[k + 2] = p[3];
      G[k + 3] = p[4];
    }
  return {
    L,
    has: (x, z) => x > X0 && z > Z0 && x < X0 + NX - 2 && z < Z0 + NZ - 2,
    at(x, z, o) {
      const fx = Math.min(NX - 1.001, Math.max(0, x - X0)),
        fz = Math.min(NZ - 1.001, Math.max(0, z - Z0)),
        i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        k = (j * NX + i) * 4;
      for (let c = 0; c < 4; c++) {
        const a = G[k + c] + (G[k + 4 + c] - G[k + c]) * u,
          b = G[k + NX * 4 + c] + (G[k + NX * 4 + 4 + c] - G[k + NX * 4 + c]) * u;
        o[c] = a + (b - a) * v;
      }
      return o;
    },
  };
}

const S0 = -16,
  Y0 = -50,
  CS = 0.5,
  NS = 176,
  NY = 112,
  N = NS * NY;
const cell = (s, y) => {
  const i = Math.floor((s - S0) / CS),
    j = Math.floor((y - Y0) / CS);
  return i < 0 || j < 0 || i >= NS || j >= NY ? -1 : j * NS + i;
};
function look(A, s, y) {
  const fx = Math.min(NS - 1.001, Math.max(0, (s - S0) / CS - 0.5)),
    fy = Math.min(NY - 1.001, Math.max(0, (y - Y0) / CS - 0.5)),
    i = fx | 0,
    j = fy | 0,
    u = fx - i,
    v = fy - j,
    k = j * NS + i;
  const a = A[k] + (A[k + 1] - A[k]) * u,
    b = A[k + NS] + (A[k + NS + 1] - A[k + NS]) * u;
  return a + (b - a) * v;
}
function blur(A, r) {
  const T = new Float32Array(N),
    O = new Float32Array(N);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      let a = 0;
      for (let q = -r; q <= r; q++) a += A[j * NS + Math.min(NS - 1, Math.max(0, i + q))];
      T[j * NS + i] = a / (2 * r + 1);
    }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      let a = 0;
      for (let q = -r; q <= r; q++) a += T[Math.min(NY - 1, Math.max(0, j + q)) * NS + i];
      O[j * NS + i] = a / (2 * r + 1);
    }
  return O;
}
function fillHoles(A, M) {
  let m = M.slice();
  for (let it = 0; it < 80; it++) {
    const n = m.slice();
    let left = 0;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NS; i++) {
        const k = j * NS + i;
        if (m[k]) continue;
        let a = 0,
          c = 0;
        if (i > 0 && m[k - 1]) {
          a += A[k - 1];
          c++;
        }
        if (i < NS - 1 && m[k + 1]) {
          a += A[k + 1];
          c++;
        }
        if (j > 0 && m[k - NS]) {
          a += A[k - NS];
          c++;
        }
        if (j < NY - 1 && m[k + NS]) {
          a += A[k + NS];
          c++;
        }
        if (c) {
          A[k] = a / c;
          n[k] = 1;
        } else left++;
      }
    m = n;
    if (!left) break;
  }
  return A;
}
function extreme(A, r, sg) {
  const T = new Float32Array(N),
    O = new Float32Array(N);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      let a = -1e9;
      for (let q = -r; q <= r; q++) a = Math.max(a, sg * A[j * NS + Math.min(NS - 1, Math.max(0, i + q))]);
      T[j * NS + i] = a;
    }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      let a = -1e9;
      for (let q = -r; q <= r; q++) a = Math.max(a, T[Math.min(NY - 1, Math.max(0, j + q)) * NS + i]);
      O[j * NS + i] = sg * a;
    }
  return O;
}

//
function front(F, pieces) {
  const A = new Float32Array(N).fill(-1e9),
    o = [0, 0, 0, 0];
  const put = (x, y, z) => {
    if (y < Y0 || y > Y0 + NY * CS || !F.has(x, z)) return;
    F.at(x, z, o);
    if (o[1] > 30) return;
    const k = cell(o[0], y);
    if (k >= 0 && o[1] > A[k]) A[k] = o[1];
  };
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      if (p[a + 1] < Y0 - 3 || !F.has(p[a], p[a + 2])) continue;
      const e = Math.max(
        Math.abs(p[a] - p[b]) + Math.abs(p[a + 1] - p[b + 1]) + Math.abs(p[a + 2] - p[b + 2]),
        Math.abs(p[a] - p[c]) + Math.abs(p[a + 1] - p[c + 1]) + Math.abs(p[a + 2] - p[c + 2]),
      );
      const n = Math.min(12, Math.floor(e / 0.4));
      put(p[a], p[a + 1], p[a + 2]);
      if (n)
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const u = i / n,
              v = j / n;
            put(
              p[a] + (p[b] - p[a]) * u + (p[c] - p[a]) * v,
              p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * v,
              p[a + 2] + (p[b + 2] - p[a + 2]) * u + (p[c + 2] - p[a + 2]) * v,
            );
          }
    }
  }
  const M = Uint8Array.from(A, (v) => (v > -1e8 ? 1 : 0));
  return { A, M };
}

const isSheet = (P) => !!(P.uv && P.atlas) || /^escarpment(-east)?$/.test(P.name || '') || !!P.p4sheet;

//
function region(J) {
  const foot = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const s = S0 + (i + 0.5) * CS;
    foot[i] = lerpTab(FOOT, s) + 0.4 - J.jag * (0.5 + 0.5 * (0.65 * nz1(s * 0.35) + 0.35 * nz1(s * 1.3 + 9)));
  }
  return (s, y) => {
    const i = Math.min(NS - 1, Math.max(0, Math.floor((s - S0) / CS)));
    const a = s - (J.s0 + J.jag * nz1(y * 0.4 + 3)),
      b = J.s1 + J.jag * nz1(y * 0.4 + 7) - s,
      d = y - foot[i];
    const m = Math.min(a, b);
    return m < 0 && d < 0 ? -Math.hypot(m, d) : Math.min(m, d);
  };
}
//
const reach = (v) => ss(-26, -16, v) * (1 - ss(16, 30, v));

//
export function makeJoin(close, wall, opt = {}) {
  const J = { ...JOIN, ...opt },
    F = frame();
  const c = front(F, close),
    w = front(F, wall.filter(isSheet).length ? wall.filter(isSheet) : wall);
  const dist = region(J),
    sAt = (i) => S0 + (i + 0.5) * CS,
    yAt = (j) => Y0 + (j + 0.5) * CS;
  const Fc = fillHoles(c.A.slice(), c.M),
    Fw = fillHoles(w.A.slice(), w.M);
  for (let k = 0; k < N; k++) {
    if (Fc[k] < -1e8) Fc[k] = 0;
    if (Fw[k] < -1e8) Fw[k] = Fc[k];
  }
  const FcS = blur(Fc, 2),
    FwS = blur(Fw, 2),
    FcB = blur(Fc, 8);
  const FcLo = extreme(Fc, 2, -1),
    FwHi = extreme(Fw, 2, 1),
    FcHi = extreme(Fc, 2, 1),
    FwLo = extreme(Fw, 2, -1);
  const M = new Float32Array(N),
    MM = new Uint8Array(N);
  //
  const D = new Float32Array(N),
    D0 = new Float32Array(N),
    G = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    let a = 0,
      n = 0;
    for (let j = 0; j < NY; j++) {
      const k = j * NS + i,
        d = (D0[k] = dist(sAt(i), yAt(j)));
      if (d > -2 && d < 3 && c.M[k]) {
        a += FcS[k] - FcB[k];
        n++;
      }
    }
    G[i] = Math.min(1, Math.max(0, 0.45 + (n ? (1.1 * a) / n : 0) + 0.4 * nz1(sAt(i) * 0.45 + 21)));
  }
  //
  const Gs = new Float32Array(NS);
  for (let i = 0, q = 0; i < NS; q++) {
    const n = 3 + Math.floor(hs(q + 40) * 7);
    let a = 0;
    for (let e = 0; e < n && i + e < NS; e++) a += G[i + e];
    a /= n;
    const v = Math.min(1, Math.max(0, (a - 0.45) * 2 + 0.5 * hs(q + 77) + 0.25));
    for (let e = 0; e < n && i < NS; e++) Gs[i++] = v;
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      const k = j * NS + i,
        s = sAt(i);
      D[k] = D0[k] + J.rag * Gs[i] * ss(0, 3, Math.min(s - J.s0, J.s1 - s));
    }
  //
  for (let k = 0; k < N; k++)
    if (D[k] > -0.5 && D[k] < 2 && c.M[k] && w.M[k]) {
      M[k] = Math.max(-J.push, Math.min(J.pull, FcS[k] - FwS[k] + J.lift));
      MM[k] = 1;
    }
  fillHoles(M, MM);
  const Mb = blur(blur(M, 3), 3),
    Mw = blur(blur(M, 8), 8);
  const W = new Float32Array(N),
    K = new Float32Array(N),
    R = new Float32Array(N);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NS; i++) {
      const k = j * NS + i,
        d = D[k],
        s = sAt(i),
        y = yAt(j);
      let meet = Mb[k] + (Mw[k] - Mb[k]) * ss(0, 8, -d);
      //
      if (meet > 0) {
        const r = meet * J.share * ss(0.3, 1.5, -D0[k]);
        R[k] = r;
        meet -= r;
      }
      //
      const beside = ss(0, 3, -Math.min(s - J.s0, J.s1 - s));
      const len = Math.max(J.ease, (Math.abs(meet) * 1.5) / SEAM_OUT),
        ease = len + (J.side - len) * beside;
      const out = meet * (1 - beside * ss(0, 4, y - lerpTab(FOOT, s)));
      if (d <= 0) W[k] = out * (1 - ss(0, Math.min(ease, 22), -d));
      else {
        const hid = Math.min(meet, FcLo[k] - R[k] - J.deep - FwHi[k]),
          near = Math.min(meet, FcLo[k] - R[k] - J.sink - FwHi[k]);
        const w0 = meet + (near - meet) * ss(0, 1.2, d) + (hid - near) * ss(1.2, 4.5, d);
        W[k] = w0;
      }
    }
  const Wb = blur(W, 1);
  for (let k = 0; k < N; k++) {
    const d = D[k];
    if (d > 0) {
      K[k] = -R[k];
      continue;
    }
    const need = Math.max(J.back + R[k], FcHi[k] - (FwLo[k] + Wb[k]) + 1);
    K[k] = -(R[k] + (Math.min(need, 10) - R[k]) * ss(-0.3, J.tuck, -d));
  }
  const Kb = blur(K, 1);
  for (let k = 0; k < N; k++) if (D0[k] > 0.4) Kb[k] = 0;
  const o = [0, 0, 0, 0];
  //
  const O0 = -40,
    NO = 120,
    cap = new Float32Array(NS * NO).fill(-1e9);
  for (const P of close) {
    const p = P.pos;
    for (let i = 0; i < p.length; i += 3) {
      if (!F.has(p[i], p[i + 2])) continue;
      F.at(p[i], p[i + 2], o);
      const a = Math.floor((o[0] - S0) / CS),
        b = Math.floor((o[1] - O0) / CS);
      if (a >= 0 && b >= 0 && a < NS && b < NO && p[i + 1] > cap[b * NS + a]) cap[b * NS + a] = p[i + 1];
    }
  }
  const capL = new Float32Array(NS * NO).fill(1e9);
  for (let a = 0; a < NS; a++) {
    let run = 1e9;
    for (let b = NO - 1; b >= 0; b--) {
      let m = -1e9;
      for (let v = -1; v <= 1; v++)
        for (let u = -2; u <= 2; u++) {
          const aa = a + u,
            bb = b + v;
          if (aa >= 0 && aa < NS && bb >= 0 && bb < NO) m = Math.max(m, cap[bb * NS + aa]);
        }
      if (m > -1e8) run = m - J.cap;
      capL[b * NS + a] = run;
    }
  }
  const crest = (s, v) => {
    const a = Math.floor((s - S0) / CS),
      b = Math.max(0, Math.floor((v - O0) / CS));
    return a < 0 || a >= NS || b >= NO ? 1e9 : capL[b * NS + a];
  };
  const move = (P, A, drop, keepBox) => {
    const p = P.pos,
      n = p.length / 3;
    let q = null;
    const gone = drop ? new Uint8Array(n) : null;
    let any = false;
    for (let i = 0; i < n; i++) {
      const x = p[i * 3],
        y = p[i * 3 + 1],
        z = p[i * 3 + 2];
      if (y < Y0 || !F.has(x, z)) continue;
      F.at(x, z, o);
      if (o[0] < S0 || o[0] > S0 + NS * CS) continue;
      const r = reach(o[1]);
      if (drop && r > 0 && look(D, o[0], y) > drop) {
        gone[i] = 1;
        any = true;
      }
      const m = r > 0 ? look(A, o[0], y) * r : 0;
      let dy = 0;
      if (A === Wb && y > -30) {
        const w = ss(-2, 1.5, Math.min(o[0] - J.s0, J.s1 - o[0]));
        if (w > 0) {
          const c = crest(o[0], o[1] + m);
          if (y > c) {
            if (drop) {
              if (w > 0.3) {
                gone[i] = 1;
                any = true;
              }
            } else dy = (c - y) * w;
          }
        }
      }
      if (Math.abs(m) < 1e-3 && !dy) continue;
      q ||= Float32Array.from(p);
      q[i * 3] = x + o[2] * m;
      q[i * 3 + 1] = y + dy;
      q[i * 3 + 2] = z + o[3] * m;
    }
    if (q) {
      P.was = p;
      P.pos = q;
      delete P.box;
    }
    if (q && keepBox) {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n * 3; i += 3)
        for (let e = 0; e < 3; e++) {
          if (p[i + e] < lo[e]) lo[e] = p[i + e];
          if (p[i + e] > hi[e]) hi[e] = p[i + e];
        }
      P.litBox = { lo, hi };
    }
    if (any) {
      const I = P.idx;
      P.wasI = I;
      const O = new Uint32Array(I.length);
      let m = 0;
      for (let t = 0; t < I.length; t += 3)
        if (!(gone[I[t]] || gone[I[t + 1]] || gone[I[t + 2]])) {
          O[m++] = I[t];
          O[m++] = I[t + 1];
          O[m++] = I[t + 2];
        }
      P.idx = O.slice(0, m);
    }
    return P;
  };
  return { close: (P, rock) => move(P, Kb, 0, rock), wall: (P) => move(P, Wb, isSheet(P) ? 0 : 0.5) };
}

//
//
const CLOSE = [5];
const onlyClose = (P) => P.shots && P.shots.every((q) => q === 5);
const isWall = (s) => (s.role === 'wall' || s.owner === 'p4west') && s.pieces.length;
export const canJoin = (sets) =>
  sets.some((s) => s.role === 'close' && s.pieces.some((P) => !P.shots || P.shots.includes(5))) && sets.some(isWall);
//
const follows = (s) =>
  isWall(s) ||
  s.role === 'wall' ||
  /^(talus|crag-sculpt|p4talus)/.test(s.owner || '') ||
  (!s.owner && s.role !== 'close');

const cellOf = (C, x, z) => {
  const i = Math.floor((x - C.x0) / C.cell),
    j = Math.floor((z - C.z0) / C.cell);
  return i < 0 || j < 0 || i >= C.nx || j >= C.nz ? -1 : j * C.nx + i;
};
const has = (v) => v === v && v !== Infinity && v !== -Infinity;

//
//
function keptCover(C, walls) {
  if (!C?.top || !C.kind) return C;
  const top = C.top.slice();
  //
  const grass = C.grass && C.grass.map((v, k) => (C.kind[k] === 2 ? 0 : v));
  for (let j = 0; j < C.nz; j++)
    for (let i = 0; i < C.nx; i++) {
      const k = j * C.nx + i;
      if (C.kind[k] !== 3) continue;
      const x = C.x0 + (i + 0.5) * C.cell,
        z = C.z0 + (j + 0.5) * C.cell;
      for (const W of walls) {
        const q = cellOf(W, x, z);
        if (q >= 0 && has(W.top[q])) {
          top[k] = NaN;
          break;
        }
      }
    }
  return { ...C, top, grass };
}

//
//
export function joinWorld(sets, heightAt, { early = false, bare = false } = {}) {
  const close = sets.filter((s) => s.role === 'close' && s.pieces.length),
    walls = sets.filter(isWall);
  const auto = (s) => s.cover === 'auto' || s.cover === true || s.cover === undefined;
  for (const s of close) {
    s.pieces = s.pieces.filter((P) => !P.shots || P.shots.includes(5));
    for (const P of s.pieces) {
      P.shots = CLOSE;
      P.cast5 = P.cast !== false;
      P.cast = false;
    }
    if (!bare && auto(s) && s.pieces.length) s.cover = coverFromMeshes(s.pieces, { heightAt });
  }
  if (!bare) for (const s of walls) if (auto(s)) s.cover = coverFromMeshes(s.pieces, { heightAt });
  const sheet = (P) =>
    walls.some((s) => s.owner === 'p4west' && s.pieces.includes(P)) &&
    !P.atlas &&
    P.idx.length > 30000 &&
    !/plant|grass|scrub|rubble|block|talus|tree|bush/i.test(P.name || '');
  for (const s of walls) for (const P of s.pieces) if (sheet(P)) P.p4sheet = true;
  const J = early
    ? null
    : makeJoin(
        close.flatMap((s) => s.pieces),
        walls.flatMap((s) => s.pieces),
      );
  const WC = walls.map((s) => s.cover).filter((C) => C?.top);
  const near = close.map((s) => (bare ? s : { ...s, cover: keptCover(s.cover, WC) })),
    far = [];
  //
  if (!bare) for (const s of near) if (s.cover?.top) far.push({ ...s, pieces: [] });
  for (const s of sets) {
    if (s.role === 'close') {
      if (J) for (const P of s.pieces) J.close(P, true);
      continue;
    }
    if (J) carveLate(s, sets);
    const f = follows(s);
    for (const P of s.pieces) {
      if (onlyClose(P)) {
        P.cast5 = P.cast !== false;
        P.cast = false;
        J?.close(P);
      } else if (J && f) J.wall(P);
    }
    s.pieces = s.pieces.filter((P) => P.idx.length);
    near.push(s);
    const rest = s.pieces.filter((P) => !onlyClose(P));
    if (rest.length || s.role === 'wall') far.push({ ...s, pieces: rest });
  }
  if (J) {
    const ds = sets.find((s) => s.owner === 'dress' || s.pieces.some((P) => P.name === 'dress-grass'));
    if (ds)
      try {
        sink(close.flatMap((s) => s.pieces));
        ds.pieces = [
          ...ds.pieces,
          ...grow(
            close.flatMap((s) => s.pieces),
            ds.pieces[0],
          ),
        ];
      } catch (err) {
        console.warn('flint: growth skipped', (err && err.message) || err);
      }
  }
  return { near, far };
}

//
export function stampCasters(pieces, sun) {
  const pos = [],
    idx = [];
  let n = 0;
  for (const P of pieces) {
    for (let t = 0; t < P.idx.length; t++) idx.push(P.idx[t] + n);
    pos.push(P.pos);
    n += P.pos.length / 3;
  }
  const all = new Float32Array(n * 3);
  let o = 0;
  for (const p of pos) {
    all.set(p, o);
    o += p.length;
  }
  return { pos: all, idx: Uint32Array.from(idx) };
}

//
export async function nearCams() {
  const S = await import('../../../vista/stage.js').catch(() => null);
  const out = [];
  const mk = (p, at, fov) => {
    let f = [at[0] - p[0], at[1] - p[1], at[2] - p[2]];
    const l = Math.hypot(...f);
    f = f.map((v) => v / l);
    let r = [-f[2], 0, f[0]];
    const rl = Math.hypot(...r) || 1;
    r = r.map((v) => v / rl);
    out.push({
      p,
      f,
      r,
      u: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
      ty: Math.tan((fov * Math.PI) / 360),
    });
  };
  const sh = S?.FILM_SHOTS?.[4];
  if (S?.filmCamera)
    try {
      const a = sh?.t0 ?? 16,
        b = sh?.t1 ?? 21;
      for (const q of [0.02, 0.5, 0.98]) {
        const c = S.filmCamera(a + (b - a) * q, {});
        mk(Array.from(c.position), Array.from(c.target), c.fovY);
      }
    } catch (e) {
      out.length = 0;
    }
  if (!out.length) {
    mk([-61, 0, 98], [-56, -1.3, 3], 28.4);
    mk([-57, -4, 101], [-52, -5.3, 6], 28.4);
  }
  return out;
}
