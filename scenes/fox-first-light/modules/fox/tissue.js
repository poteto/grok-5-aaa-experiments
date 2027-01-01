const K = 4;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function readAnatomy(skel) {
  const list = Array.isArray(skel) ? skel : skel.bones || skel.BONES;
  let bones = list;
  if (typeof list[0] === 'string') throw new Error('tissue: skel.bones needs {name,parent,head,tail}');
  bones = list.map((b, i) => ({
    i,
    name: b.name,
    parent: b.parent ?? -1,
    head: Array.from(b.head || b.a || b.pos),
    tail: Array.from(b.tail || b.b || b.end),
  }));
  const by = {};
  bones.forEach((b) => (by[b.name] = b.i));
  bones.forEach((b) => {
    if (typeof b.parent === 'string') b.parent = by[b.parent] ?? -1;
  });
  const side = (n, s) => {
    const m = n.match(/^(.*?)[_.\- ]?(L|R|l|r|left|right|Left|Right)$/);
    const p = n.match(/^(L|R|left|right)[_.\- ](.*)$/);
    return m ? [m[1], m[2][0].toUpperCase()] : p ? [p[2], p[1][0].toUpperCase()] : [n, ''];
  };
  const find = (names, s = '') => {
    for (const nm of names)
      for (const b of bones) {
        const [base, sd] = s ? side(b.name) : [b.name, ''];
        if (sd === s && base.toLowerCase() === nm) return b.i;
      }
    return -1;
  };
  const need = (names, s) => {
    const i = find(names, s);
    if (i < 0) throw new Error('tissue: missing bone ' + names[0] + (s || ''));
    return i;
  };
  const A = { bones, by };
  for (const s of ['R', 'L']) {
    const fem = need(['femur', 'thigh', 'upleg'], s),
      tib = need(['tibia', 'shin', 'calf', 'leg'], s);
    const hum = need(['humerus', 'upperarm', 'arm'], s),
      rad = need(['radius', 'forearm', 'ulna'], s);
    const sc = find(['scapula', 'shoulder', 'clavicle', 'scap'], s);
    A[s] = {
      fem,
      tib,
      hum,
      rad,
      sc,
      pel: bones[fem].parent,
      chest: sc >= 0 ? bones[sc].parent : bones[hum].parent,
      flank: Math.sign(bones[fem].head[2]) || (s === 'R' ? 1 : -1),
    };
  }
  A.pel = A.R.pel;
  A.chest = A.R.chest;
  A.spine = [];
  for (let b = A.chest; b >= 0; b = bones[b].parent) {
    A.spine.unshift(b);
    if (b === A.pel) break;
  }
  A.head = need(['head', 'skull']);
  A.neck = [];
  for (let b = bones[A.head].parent; b >= 0 && b !== A.chest; b = bones[b].parent) A.neck.unshift(b);
  A.tail = bones.filter((b) => /^tail/i.test(b.name)).map((b) => b.i);
  A.tail.sort((a, b) => bones[b].head[0] - bones[a].head[0]);
  const hip = bones[A.R.fem].head,
    sh = bones[A.R.hum].head;
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  A.U = d(hip, bones[A.R.fem].tail);
  A.hip = hip.slice();
  A.sh = sh.slice();
  A.knee = bones[A.R.fem].tail.slice();
  A.elbow = bones[A.R.hum].tail.slice();
  A.hock = bones[A.R.tib].tail.slice();
  A.wrist = bones[A.R.rad].tail.slice();
  A.scap = A.R.sc >= 0 ? bones[A.R.sc].head.slice() : [sh[0] - 0.45 * A.U, sh[1] + 0.63 * A.U, sh[2] * 0.76];
  A.atlas = bones[A.head].head.slice();
  A.neck0 = bones[A.neck[0] ?? A.head].head.slice();
  A.tail0 = A.tail.length ? bones[A.tail[0]].head.slice() : [hip[0] - 0.4 * A.U, hip[1], 0];
  return A;
}

export function defaultMask(skel, P) {
  const A = skel.U ? skel : readAnatomy(skel),
    U = A.U,
    n = P.length / 3,
    m = new Float32Array(n);
  const hd = [A.atlas[0] - A.neck0[0], A.atlas[1] - A.neck0[1]],
    hl = Math.hypot(...hd) || 1;
  for (let v = 0; v < n; v++) {
    const x = P[3 * v],
      y = P[3 * v + 1],
      z = Math.abs(P[3 * v + 2]);
    const fore = x > 0.5 * (A.knee[0] + A.elbow[0]);
    const J = fore ? A.elbow : A.knee,
      E = fore ? A.wrist : A.hock;
    const dx = E[0] - J[0],
      dy = E[1] - J[1],
      u = ((x - J[0]) * dx + (y - J[1]) * dy) / (dx * dx + dy * dy);
    let k = ss(fore ? 0.55 : 0.6, fore ? 0.2 : 0.25, u);
    if (u > 0.1 && y > J[1] + 0.1 * U) k = 1;
    k = Math.min(k, ss(J[1] - 0.95 * U, J[1] - 0.6 * U, y));
    const uh = ((x - A.atlas[0]) * hd[0] + (y - A.atlas[1]) * hd[1]) / hl;
    k = Math.min(k, ss(0.05 * U, -0.3 * U, Math.max(uh, x - A.atlas[0])));
    k = Math.min(k, ss(A.tail0[0] - 0.65 * U, A.tail0[0] - 0.25 * U, y > A.tail0[1] - 0.6 * U ? x : 9));
    m[v] = k;
  }
  return m;
}

function rel(M, a, b, out, o = 0) {
  a *= 16;
  b *= 16;
  const r = (i, j) =>
    M[a + 4 * i] * M[b + 4 * j] + M[a + 4 * i + 1] * M[b + 4 * j + 1] + M[a + 4 * i + 2] * M[b + 4 * j + 2];
  const r00 = r(0, 0),
    r10 = r(1, 0),
    r01 = r(0, 1),
    r11 = r(1, 1);
  out[o] = Math.atan2(r(2, 1) - r(1, 2), r11 + r(2, 2));
  out[o + 1] = Math.atan2(r(0, 2) - r(2, 0), r00 + r(2, 2));
  out[o + 2] = Math.atan2(r10 - r01, r00 + r11);
  return out;
}
const xf = (M, b, p, o, out) => {
  b *= 16;
  out[o] = M[b] * p[0] + M[b + 4] * p[1] + M[b + 8] * p[2] + M[b + 12];
  out[o + 1] = M[b + 1] * p[0] + M[b + 5] * p[1] + M[b + 9] * p[2] + M[b + 13];
  out[o + 2] = M[b + 2] * p[0] + M[b + 6] * p[1] + M[b + 10] * p[2] + M[b + 14];
  return out;
};

export const DRIVERS = [
  'spine',
  'bend',
  'twist',
  'neck',
  'neckYaw',
  'tail',
  'hipR',
  'kneeR',
  'shoulderR',
  'elbowR',
  'hipL',
  'kneeL',
  'shoulderL',
  'elbowL',
  'load',
];

export const RAW = 24;
export const CHIRAL = (d) => d === 1 || d === 2 || d === 4;
export const swapSide = (f) =>
  f >= 6 && f < 10 ? f + 4 : f >= 10 && f < 14 ? f - 4 : f >= 15 && f < 18 ? f + 3 : f >= 18 ? f - 3 : f;

const QS = [0, 0, 0],
  TS = [0, 0, 0, 0, 0, 0];
export function rawFeatures(A, M, out = new Float64Array(RAW)) {
  const q = QS,
    B = A.bones;
  rel(M, A.pel, A.chest, q);
  const p0 = B[A.spine[Math.min(1, A.spine.length - 1)]],
    p1 = B[A.chest];
  let comp = 0;
  if (p0 !== p1) {
    const t = TS;
    xf(M, p0.i, p0.head, 0, t);
    xf(M, p1.i, p1.head, 3, t);
    const l0 = Math.hypot(p1.head[0] - p0.head[0], p1.head[1] - p0.head[1], p1.head[2] - p0.head[2]);
    comp = clamp(1 - Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]) / l0, -0.1, 0.3);
  }
  out[0] = -q[2] + 3 * comp;
  out[1] = q[1];
  out[2] = q[0];
  const nk = A.neck.length > 1 ? A.neck[A.neck.length - 1] : A.head;
  rel(M, A.chest, nk, q);
  out[3] = -q[2];
  out[4] = q[1];
  out[5] = A.tail.length ? -rel(M, A.pel, A.tail[Math.min(1, A.tail.length - 1)], q)[2] : 0;
  ['R', 'L'].forEach((s, i) => {
    const S = A[s],
      o = 6 + 4 * i;
    const e = 15 + 3 * i;
    out[o] = rel(M, S.pel, S.fem, q)[2];
    out[e] = -S.flank * q[0];
    out[o + 1] = -rel(M, S.fem, S.tib, q)[2];
    out[o + 2] = rel(M, S.chest, S.hum, q)[2];
    out[e + 1] = -S.flank * q[0];
    out[e + 2] = S.sc >= 0 ? rel(M, S.chest, S.sc, q)[2] : 0;
    out[o + 3] = rel(M, S.hum, S.rad, q)[2];
  });
  out[14] = 0;
  out[21] = 0.5 * (out[6] + out[10]);
  out[22] = 0.5 * (out[7] + out[11]);
  out[23] = 0.5 * (out[8] + out[12]);
  return out;
}

export function shape(x, c) {
  let y = x / c.s;
  if (c.dir) y *= c.dir;
  if (c.dir && y < 0) return 0;
  const lim = Math.max(0.05, y >= 0 ? c.hi : -c.lo),
    a = Math.abs(y);
  const e = a <= lim ? a : lim + 0.25 * lim * Math.tanh((a - lim) / (0.25 * lim + 1e-6));
  return Math.sign(y) * Math.pow(e, c.g || 1);
}

export function basis(terms, raw, out = new Float64Array(terms.length)) {
  for (let i = 0; i < terms.length; i++) {
    const c = terms[i];
    out[i] = c.p ? out[c.p[0]] * out[c.p[1]] * c.k : shape(raw[c.f], c);
  }
  return out;
}
export function mixDrivers(mixes, phi, out) {
  for (let d = 0; d < mixes.length; d++) {
    const m = mixes[d];
    let s = 0;
    for (let i = 0; i < m.i.length; i++) s += m.c[i] * phi[m.i[i]];
    out[d] = clamp(s, -1.4, 1.4);
  }
  return out;
}

export function buildTimeline(A, boneMatrices, duration, masses, hz = 60) {
  const N = Math.max(2, Math.ceil(duration * hz) + 1),
    dt = duration / (N - 1);
  const G = masses.length,
    mid = [0.5 * (A.hip[0] + A.sh[0]), 0.5 * (A.hip[1] + A.sh[1]) - 0.2 * A.U, 0];
  const mb = A.spine[A.spine.length >> 1];
  const pts = [[mb, mid], ...masses.map((m) => [m.bone, m.c])];
  const P = pts.map(() => new Float64Array(3 * N)),
    Rm = pts.map(() => new Float32Array(9 * N));
  const tmp = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const M = boneMatrices(i * dt);
    pts.forEach(([b, c], g) => {
      xf(M, b, c, i * 3, P[g]);
      const o = 16 * b;
      for (let k = 0; k < 9; k++) Rm[g][9 * i + k] = M[o + 4 * ((k / 3) | 0) + (k % 3)];
    });
  }
  const acc = (g) => {
    const p = P[g],
      a = new Float64Array(3 * N),
      h = Math.max(1, Math.round(0.025 / dt));
    for (let i = h; i < N - h; i++) {
      const w = [0, 1, 2].map((k) => (p[3 * (i + h) + k] - 2 * p[3 * i + k] + p[3 * (i - h) + k]) / (h * dt) ** 2);
      const l = Math.hypot(...w),
        s = l > 80 ? 80 / l : 1;
      for (let k = 0; k < 3; k++)
        a[3 * i + k] =
          s * (Rm[g][9 * i + 3 * k] * w[0] + Rm[g][9 * i + 3 * k + 1] * w[1] + Rm[g][9 * i + 3 * k + 2] * w[2]);
    }
    return a;
  };
  const a0 = acc(0),
    L = new Float32Array(N),
    raw = new Float32Array(N);
  for (let i = 0; i < N; i++)
    raw[i] = 1 - Math.exp(-Math.max(0, Math.hypot(a0[3 * i], a0[3 * i + 1], a0[3 * i + 2]) - 1.5) / 10);
  const lead = Math.round(0.05 / dt);
  let s = 0;
  for (let i = 0; i < N; i++) {
    const u = raw[Math.min(N - 1, i + lead)],
      sg = 1 / (1 + Math.exp(-((u - s) / 0.1 + 0.5))),
      tau = 0.3 + (0.05 - 0.3) * sg;
    s += (1 - Math.exp(-dt / tau)) * (u - s);
    L[i] = Math.min(1, 1.25 * s);
  }
  const J = new Float32Array(3 * G * N);
  masses.forEach((m, g) => {
    const a = acc(g + 1),
      w = 2 * Math.PI * m.f,
      z = m.zeta,
      sub = 4,
      h = dt / sub,
      x = [0, 0, 0],
      v = [0, 0, 0];
    const lp = [0, 0, 0],
      kf = 1 - Math.exp(-dt / 0.35);
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 3; k++) {
        lp[k] += kf * (a[3 * i + k] - lp[k]);
        const drive = m.gain * (a[3 * i + k] - 0.8 * lp[k]),
          knee = m.max * w * w * 2.2,
          f = knee * Math.tanh(drive / knee);
        for (let q = 0; q < sub; q++) {
          v[k] += h * (-f - 2 * z * w * v[k] - w * w * x[k]);
          x[k] += h * v[k];
        }
      }
      const l = Math.sqrt(x[0] ** 2 + x[1] ** 2 + x[2] ** 2),
        f = 1 / Math.sqrt(1 + (l / m.max) ** 2);
      for (let k = 0; k < 3; k++) J[3 * G * i + 3 * g + k] = x[k] * f;
    }
  });
  const at = (t) => {
    const f = clamp(t / dt, 0, N - 1 - 1e-6),
      i = Math.floor(f);
    return [i, f - i];
  };
  return {
    load: (t) => {
      const [i, u] = at(t);
      return L[i] * (1 - u) + L[i + 1] * u;
    },
    offsets: (t, out) => {
      const [i, u] = at(t);
      for (let k = 0; k < 3 * G; k++) out[k] = J[3 * G * i + k] * (1 - u) + J[3 * G * (i + 1) + k] * u;
      return out;
    },
  };
}

let LOADED = null;
async function gunzip(buf) {
  const u = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  return new Uint8Array(
    await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}
async function readBin(name, read) {
  let buf;
  if (read) buf = await read(name);
  else {
    const url = new URL('./' + name, import.meta.url);
    if (url.protocol === 'file:') buf = await (await import(/* @vite-ignore */ 'node:' + 'fs/promises')).readFile(url);
    else {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`tissue: ${name} ${r.status}`);
      buf = await r.arrayBuffer();
    }
  }
  return unpack(await gunzip(buf));
}

export function unpack(u) {
  const len = new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true);
  return { ...JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + len))), bytes: u.subarray(4 + len) };
}

export async function loadTissue({ read, cache = true } = {}) {
  if (LOADED && !read) return;
  const [general, cached] = await Promise.all([
    readBin('tissue-data.bin', read),
    cache ? readBin('tissue-cache.bin', read).catch(() => null) : null,
  ]);
  LOADED = { ...general, cached };
}
export function setTissueData(general, cached = null) {
  LOADED = { ...general, cached };
}

export function decode(H) {
  const bytes = H.bytes,
    n = H.count,
    [nx, ny, nz] = H.dims,
    KS = H.ks;
  let o = 0;
  const take = (len) => {
    const r = bytes.subarray(o, o + len);
    o += len;
    return r;
  };
  const I8 = (a) => new Int8Array(a.buffer, a.byteOffset, a.length);
  const occ = take(Math.ceil((nx * ny * nz) / 8)),
    nrm = I8(take(3 * n)),
    i0 = take(KS * n),
    i1 = take(KS * n),
    d0 = take(3 * KS * n),
    d1 = take(3 * KS * n),
    gm = take(n),
    gi = take(n);
  const cell = new Int32Array(n);
  let m = 0;
  for (let c = 0; c < nx * ny * nz; c++) if (occ[c >> 3] & (1 << (c & 7))) cell[m++] = c;
  const delta = new Float32Array(3 * KS * n),
    index = new Uint16Array(KS * n);
  for (let j = 0; j < n; j++)
    for (let k = 0; k < KS; k++) {
      const q = k * n + j,
        d = i0[q] | (i1[q] << 8),
        sc = H.scale[d] / 32767;
      index[j * KS + k] = d;
      for (let a = 0; a < 3; a++) {
        const e = (3 * k + a) * n + j;
        delta[3 * (j * KS + k) + a] = (((d1[e] << 24) | (d0[e] << 16)) >> 16) * sc;
      }
    }
  return { ...H, D: H.scale.length, G: H.masses.length, cell, nrm, index, delta, gm, gi, rest: bytes.subarray(o) };
}

function cacheCurves(H, bytes) {
  const D = H.scale.length,
    N = H.times.length,
    W = new Float32Array(D * N);
  for (let d = 0; d < D; d++) {
    let v = 0;
    for (let i = 0; i < N; i++) {
      const e = d * N + i;
      v += ((bytes[D * N + e] << 24) | (bytes[e] << 16)) >> 16;
      W[i * D + d] = v / 16000;
    }
  }
  const times = Float64Array.from(H.times);
  const play = (t, out) => {
    let lo = 0,
      hi = N - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (times[m] <= t) lo = m;
      else hi = m - 1;
    }
    const u = clamp((t - times[lo]) / (times[lo + 1] - times[lo]), 0, 1);
    for (let d = 0; d < D; d++) out[d] = W[lo * D + d] * (1 - u) + W[(lo + 1) * D + d] * u;
    return out;
  };
  const stride = Math.max(1, Math.floor(N / 120)),
    G = new Float32Array(D * D);
  for (let i = 0; i < N; i += stride)
    for (let a = 0; a < D; a++) {
      const x = W[i * D + a];
      for (let b = 0; b < D; b++) G[a * D + b] += x * W[i * D + b];
    }
  play.gram = G;
  return play;
}

export const fingerprint = (A, M) => Array.from(rawFeatures(A, M).subarray(0, 14), (x) => +x.toFixed(3));
function matches(A, C, boneMatrices, duration) {
  if (!C || !boneMatrices || !(duration > 0) || Math.abs(duration - C.duration) > 0.01) return false;
  let sum = 0,
    cnt = 0;
  for (const [t, f] of C.print) {
    const g = fingerprint(A, boneMatrices(t));
    for (let i = 0; i < f.length; i++) {
      const d = Math.abs(f[i] - g[i]);
      if (d > 0.5) return false;
      sum += d;
      cnt++;
    }
  }
  return sum / cnt < 0.05;
}

export function createTissueSync({
  skel,
  restPos,
  restNrm,
  mask,
  boneMatrices,
  duration,
  strength = 1,
  cache = true,
  data = LOADED,
}) {
  if (!data) throw new Error('tissue: call await loadTissue() before createTissueSync, or use await createTissue()');
  const A = readAnatomy(skel),
    useCache = cache && matches(A, data.cached, boneMatrices, duration),
    F = decode(useCache ? data.cached : data),
    n = restPos.length / 3,
    D = F.D,
    KS = F.ks,
    [nx, ny, nz] = F.dims;
  mask = mask || defaultMask(A, restPos);
  const [bx, by, bL] = F.frame,
    L = A.sh[0] - A.hip[0],
    sc = L / bL,
    s0 = 1 / sc;
  const oy = 0.5 * (A.hip[1] + A.sh[1]);
  const grid = new Int32Array(nx * ny * nz).fill(-1);
  for (let j = 0; j < F.count; j++) grid[F.cell[j]] = j;
  const index = new Uint16Array(K * n),
    delta = new Float32Array(3 * K * n);
  const gIdx = new Uint8Array(n),
    gGain = new Float32Array(n),
    G = F.G;
  const acc = new Float64Array(3 * D),
    touched = new Int32Array(D),
    seen = new Uint8Array(D),
    en = new Float64Array(D),
    gacc = new Float64Array(G);
  const rms = F.rms,
    g = F.h,
    [ox, oy0, oz] = F.origin,
    R = F.radius;
  const play = useCache ? cacheCurves(F, F.rest) : null,
    gram = play && !F.seamless && play.gram,
    taper = F.seamless ? 0.8 : 0.35,
    A4 = new Float64Array(K * K),
    B4 = new Float64Array(3 * K);
  for (let v = 0; v < n; v++) {
    const mk = clamp(mask[v], 0, 1);
    if (mk <= 0.002) continue;
    const x = bx + (restPos[3 * v] - A.hip[0]) * s0,
      y = by + (restPos[3 * v + 1] - oy) * s0,
      z = restPos[3 * v + 2] * s0;
    const vx = restNrm ? restNrm[3 * v] : 0,
      vy = restNrm ? restNrm[3 * v + 1] : 0,
      vz = restNrm ? restNrm[3 * v + 2] : 0;
    const sideLock = ss(F.legTop + 0.01, F.legTop - 0.02, y);
    let wsum = 0,
      fade = 0,
      nt = 0;
    gacc.fill(0);
    for (let pass = 0; pass < 2 && wsum < 1e-4; pass++) {
      const r = pass ? R * 1.8 : R,
        rc = Math.ceil(r / g);
      const cx = Math.round((x - ox) / g),
        cy = Math.round((y - oy0) / g),
        cz = Math.round((z - oz) / g);
      for (let i = Math.max(0, cx - rc); i <= Math.min(nx - 1, cx + rc); i++)
        for (let jy = Math.max(0, cy - rc); jy <= Math.min(ny - 1, cy + rc); jy++) {
          const dx = ox + i * g - x,
            dy = oy0 + jy * g - y,
            dxy = dx * dx + dy * dy;
          if (dxy >= r * r) continue;
          for (let kz = Math.max(0, cz - rc); kz <= Math.min(nz - 1, cz + rc); kz++) {
            const j = grid[(i * ny + jy) * nz + kz];
            if (j < 0) continue;
            const pz = oz + kz * g,
              dz = pz - z,
              d2 = dxy + dz * dz;
            if (d2 >= r * r) continue;
            let w = 1 - d2 / (r * r);
            w *= w;
            const al = (F.nrm[3 * j] * vx + F.nrm[3 * j + 1] * vy + F.nrm[3 * j + 2] * vz) / 127;
            w *= 0.04 + ss(-0.6, 0.6, al) * 0.96;
            if (sideLock > 0 && pz * z < 0) w *= 1 - 0.98 * sideLock;
            wsum += w;
            for (let k = 0; k < KS; k++) {
              const q = j * KS + k,
                ex = F.delta[3 * q],
                ey = F.delta[3 * q + 1],
                ez = F.delta[3 * q + 2];
              if (ex === 0 && ey === 0 && ez === 0) continue;
              const d = F.index[q];
              if (!seen[d]) {
                seen[d] = 1;
                touched[nt++] = d;
              }
              acc[3 * d] += w * ex;
              acc[3 * d + 1] += w * ey;
              acc[3 * d + 2] += w * ez;
            }
            gacc[F.gi[j]] += (w * F.gm[j]) / 255;
          }
        }
      fade = ss(0.002, pass ? 0.3 : 0.08, wsum);
    }
    if (wsum < 1e-4) continue;
    const inv = (mk * strength * sc * fade) / wsum;
    for (let t = 0; t < nt; t++) {
      const d = touched[t];
      en[d] = Math.sqrt(acc[3 * d] ** 2 + acc[3 * d + 1] ** 2 + acc[3 * d + 2] ** 2) * rms[d] + 1e-12;
    }
    const ord = Array.from(touched.subarray(0, nt)).sort((a, b) => en[b] - en[a] || a - b);
    if (gram && nt > K) {
      for (let i = 0; i < K; i++) {
        const row = ord[i] * D;
        for (let j = 0; j < K; j++) A4[i * K + j] = gram[row + ord[j]] * (i === j ? 1.03 : 1) + (i === j ? 1e-4 : 0);
        B4[3 * i] = B4[3 * i + 1] = B4[3 * i + 2] = 0;
        for (let t = 0; t < nt; t++) {
          const d = touched[t],
            q = gram[row + d];
          B4[3 * i] += q * acc[3 * d];
          B4[3 * i + 1] += q * acc[3 * d + 1];
          B4[3 * i + 2] += q * acc[3 * d + 2];
        }
      }
      for (let i = 0; i < K; i++) {
        const p = 1 / A4[i * K + i];
        for (let j = 0; j < K; j++) A4[i * K + j] *= p;
        for (let a = 0; a < 3; a++) B4[3 * i + a] *= p;
        for (let k = 0; k < K; k++)
          if (k !== i) {
            const f = A4[k * K + i];
            for (let j = 0; j < K; j++) A4[k * K + j] -= f * A4[i * K + j];
            for (let a = 0; a < 3; a++) B4[3 * k + a] -= f * B4[3 * i + a];
          }
      }
      for (let k = 0; k < K; k++) {
        index[v * K + k] = ord[k];
        for (let a = 0; a < 3; a++) delta[3 * (v * K + k) + a] = B4[3 * k + a] * inv;
      }
    } else {
      const cut = nt > K ? en[ord[K]] : 0;
      for (let k = 0; k < K && k < nt; k++) {
        const d = ord[k],
          keep = ss(0, taper * cut + 1e-12, en[d] - cut) * inv;
        index[v * K + k] = d;
        for (let a = 0; a < 3; a++) delta[3 * (v * K + k) + a] = acc[3 * d + a] * keep;
      }
    }
    for (let t = 0; t < nt; t++) {
      const d = touched[t];
      seen[d] = 0;
      acc[3 * d] = acc[3 * d + 1] = acc[3 * d + 2] = 0;
    }
    let bg = 0;
    for (let q = 1; q < G; q++) if (gacc[q] > gacc[bg]) bg = q;
    let second = 0;
    for (let q = 0; q < G; q++) if (q !== bg) second = Math.max(second, gacc[q]);
    gIdx[v] = bg;
    gGain[v] = ((gacc[bg] - second) / wsum) * mk * strength * fade;
  }
  const raw = new Float64Array(RAW),
    phi = new Float64Array(useCache ? 0 : F.terms.length);
  const masses = F.masses.map((m) => ({
    ...m,
    bone: A.by[m.bone] ?? A.pel,
    c: [A.hip[0] + (m.c[0] - bx) * sc, oy + (m.c[1] - by) * sc, m.c[2] * sc],
    max: m.max * sc * strength,
  }));
  const TL = boneMatrices && duration > 0 ? buildTimeline(A, boneMatrices, duration, masses) : null;
  function weights(t, M, out = new Float32Array(D)) {
    if (play) return play(t, out);
    if (!M && boneMatrices) M = boneMatrices(t);
    rawFeatures(A, M, raw);
    if (TL) raw[14] = TL.load(t);
    return mixDrivers(F.mixes, basis(F.terms, raw, phi), out);
  }
  const dynamic = {
    count: G,
    names: masses.map((m) => m.name),
    index: gIdx,
    gain: gGain,
    offsets: (t, out = new Float32Array(3 * G)) => (TL ? TL.offsets(t, out) : out.fill(0)),
  };
  const wtmp = new Float32Array(D),
    jtmp = new Float32Array(3 * G);
  function evaluate(t, M, out = new Float32Array(3 * n), withDynamic = true) {
    weights(t, M, wtmp);
    if (withDynamic) dynamic.offsets(t, jtmp);
    else jtmp.fill(0);
    for (let v = 0; v < n; v++) {
      let x = gGain[v] * jtmp[3 * gIdx[v]],
        y = gGain[v] * jtmp[3 * gIdx[v] + 1],
        z = gGain[v] * jtmp[3 * gIdx[v] + 2];
      for (let k = 0; k < K; k++) {
        const q = v * K + k,
          w = wtmp[index[q]];
        x += w * delta[3 * q];
        y += w * delta[3 * q + 1];
        z += w * delta[3 * q + 2];
      }
      out[3 * v] = x;
      out[3 * v + 1] = y;
      out[3 * v + 2] = z;
    }
    return out;
  }
  return {
    drivers: D,
    influences: K,
    index,
    delta,
    weights,
    dynamic,
    evaluate,
    mode: useCache ? 'cache' : 'pose',
    names: useCache ? F.names : F.mixes.map((c) => c.name),
  };
}
export async function createTissue(o) {
  if (!o.data) await loadTissue();
  return createTissueSync(o);
}

try {
  await loadTissue();
} catch (e) {}
