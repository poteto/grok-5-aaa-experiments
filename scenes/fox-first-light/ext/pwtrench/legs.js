export const HZ = 30,
  STRIDE = 20;
const LEGS = ['FR', 'FL', 'HR', 'HL'];

export function readLegs(fox, top, t1 = 19.5, mats = null) {
  const H = fox?.hero,
    B = H?.body?.rest?.skinIndex && H.body.boneMatrices ? H.body : fox;
  const R = B?.rest;
  if (!R?.data || !R.skinIndex || !B.boneMatrices) return null;
  const names = (B.bones || []).map((b) => (typeof b === 'string' ? b : b?.name || ''));
  const st = R.stride || 20,
    D = R.data,
    SI = R.skinIndex,
    SW = R.skinWeight;
  const grp = names.map((n) => {
    const s = /L$/.test(n) ? 1 : 0;
    if (/^(radius|metacarpus|ftoe)/.test(n)) return s;
    if (/^(tibia|metatarsus|htoe)/.test(n)) return 2 + s;
    return -1;
  });
  if (new Set(grp.filter((g) => g >= 0)).size < 4) return null;
  const per = [[], [], [], []];
  for (let v = 0; v < R.vertexCount; v++) {
    let b = SI[v * 4],
      w = SW ? SW[v * 4] : 1;
    if (SW)
      for (let k = 1; k < 4; k++)
        if (SW[v * 4 + k] > w) {
          w = SW[v * 4 + k];
          b = SI[v * 4 + k];
        }
    const g = grp[b];
    if (g >= 0) per[g].push([v, b, /toe/.test(names[b]) ? 1 : 0]);
  }
  const S = per.map((L) => {
    const k = Math.max(1, Math.floor(L.length / 90));
    return L.filter((_, i) => i % k === 0);
  });
  if (S.some((L) => L.length < 10 || !L.some((q) => q[2]))) return null;
  const n = Math.floor(t1 * HZ) + 1,
    T = new Float32Array(n * STRIDE),
    P = new Float32Array(400 * 3);
  for (let f = 0; f < n; f++) {
    const M = mats ? mats(f / HZ) : B.boneMatrices(f / HZ);
    for (let g = 0; g < 4; g++) {
      const L = S[g];
      let tx = 0,
        tz = 0,
        tc = 0,
        lo = 1e9;
      for (let i = 0; i < L.length; i++) {
        const o = L[i][0] * st,
          m = L[i][1] * 16,
          x = D[o],
          y = D[o + 1],
          z = D[o + 2];
        const X = M[m] * x + M[m + 4] * y + M[m + 8] * z + M[m + 12],
          Y = M[m + 1] * x + M[m + 5] * y + M[m + 9] * z + M[m + 13],
          Z = M[m + 2] * x + M[m + 6] * y + M[m + 10] * z + M[m + 14];
        P[i * 3] = X;
        P[i * 3 + 1] = Y;
        P[i * 3 + 2] = Z;
        if (L[i][2]) {
          tx += X;
          tz += Z;
          tc++;
          if (Y < lo) lo = Y;
        }
      }
      tx /= tc;
      tz /= tc;
      const g0 = top(tx, tz),
        dep = g0 - lo;
      const lvl = g0 - Math.min(0.03, Math.max(0, dep - 0.02));
      let cx = 0,
        cz = 0,
        w = 0;
      for (let i = 0; i < L.length; i++) {
        const d = Math.abs(P[i * 3 + 1] - lvl);
        if (d < 0.03) {
          const k = 1 - d / 0.03;
          cx += P[i * 3] * k;
          cz += P[i * 3 + 2] * k;
          w += k;
        }
      }
      if (w > 0.5) {
        cx /= w;
        cz /= w;
        const e = Math.hypot(cx - tx, cz - tz);
        if (e > 0.14) {
          cx = tx + ((cx - tx) * 0.14) / e;
          cz = tz + ((cz - tz) * 0.14) / e;
        }
      } else {
        cx = tx;
        cz = tz;
      }
      const o = f * STRIDE + g * 5;
      T[o] = cx;
      T[o + 1] = cz;
      T[o + 2] = tx;
      T[o + 3] = tz;
      T[o + 4] = dep;
    }
  }
  const C = T.slice();
  for (let f = 1; f < n - 1; f++)
    for (let g = 0; g < 4; g++)
      for (let c = 0; c < 2; c++) {
        const o = f * STRIDE + g * 5 + c;
        T[o] = 0.25 * C[o - STRIDE] + 0.5 * C[o] + 0.25 * C[o + STRIDE];
      }
  return T;
}

export function readSteps(fox, fallback) {
  const ev = (fox?.contactEvents || []).filter(
    (e) => e && e.kind === 'paw' && e.t0 < 20.2 && LEGS.includes(e.leg) && isFinite(e.x) && isFinite(e.z),
  );
  if (ev.length < 20) return fallback;
  return ev
    .map((e) => [
      LEGS.indexOf(e.leg),
      e.t0,
      e.t1 ?? e.t0 + 0.2,
      e.x,
      e.z,
      e.dir ? Math.atan2(e.dir[e.dir.length - 1], e.dir[0]) : 0,
    ])
    .sort((a, b) => a[1] - b[1]);
}

export const packLegs = (T) => Int16Array.from(T, (v) => Math.round(Math.max(-30, Math.min(30, v)) * 1000));
export const unpackLegs = (I) =>
  I && I.length >= 2000 && I.length % STRIDE === 0 ? Float32Array.from(I, (v) => v / 1000) : null;

export function legSampler(T) {
  const n = T.length / STRIDE;
  const at = (g, t, o = [0, 0, 0, 0, 0]) => {
    const fr = Math.min(n - 1.001, Math.max(0, t * HZ)),
      i = Math.floor(fr),
      u = fr - i,
      a = i * STRIDE + g * 5;
    for (let c = 0; c < 5; c++) o[c] = T[a + c] + (T[a + STRIDE + c] - T[a + c]) * u;
    return o;
  };
  at.end = (n - 1) / HZ;
  return at;
}
