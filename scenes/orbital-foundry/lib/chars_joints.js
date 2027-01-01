//
//
//
//
//
//
//
//
//

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
};
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

const qm = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qi = (q) => [-q[0], -q[1], -q[2], q[3]];
const qn = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1,
    s = (q[3] < 0 ? -1 : 1) / l;
  return [q[0] * s, q[1] * s, q[2] * s, q[3] * s];
};
const qax = (ax, ang) => {
  const s = Math.sin(ang / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
const qr = (q, v) => {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q[3])), cross(q, t));
};
function qtwist(q, ax) {
  const p = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2];
  let a = 2 * Math.atan2(p, q[3]);
  if (a > Math.PI) a -= 2 * Math.PI;
  else if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
function matQ(m, o) {
  const s0 = Math.hypot(m[o], m[o + 1], m[o + 2]) || 1,
    s1 = Math.hypot(m[o + 4], m[o + 5], m[o + 6]) || 1,
    s2 = Math.hypot(m[o + 8], m[o + 9], m[o + 10]) || 1;
  const a = m[o] / s0,
    b = m[o + 1] / s0,
    c = m[o + 2] / s0,
    d = m[o + 4] / s1,
    e = m[o + 5] / s1,
    f = m[o + 6] / s1,
    g = m[o + 8] / s2,
    h = m[o + 9] / s2,
    i = m[o + 10] / s2;
  const tr = a + e + i;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(f - h) * s, (g - c) * s, (b - d) * s, 0.25 / s];
  } else if (a > e && a > i) {
    const s = 2 * Math.sqrt(1 + a - e - i);
    q = [0.25 * s, (d + b) / s, (g + c) / s, (f - h) / s];
  } else if (e > i) {
    const s = 2 * Math.sqrt(1 + e - a - i);
    q = [(d + b) / s, 0.25 * s, (h + f) / s, (g - c) / s];
  } else {
    const s = 2 * Math.sqrt(1 + i - a - e);
    q = [(g + c) / s, (h + f) / s, 0.25 * s, (b - d) / s];
  }
  return { q: qn(q), s: (s0 + s1 + s2) / 3 };
}
const xf = (m, o, p) => [
  m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
  m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
  m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14],
];
function rot3(q) {
  //
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
  ];
}
//
function put(m, o, R, pivot, at) {
  for (let c = 0; c < 3; c++) {
    m[o + 4 * c] = R[3 * c];
    m[o + 4 * c + 1] = R[3 * c + 1];
    m[o + 4 * c + 2] = R[3 * c + 2];
    m[o + 4 * c + 3] = 0;
  }
  for (let r = 0; r < 3; r++) m[o + 12 + r] = at[r] - (R[r] * pivot[0] + R[3 + r] * pivot[1] + R[6 + r] * pivot[2]);
  m[o + 15] = 1;
}
const m3 = (A, B) => {
  const o = new Array(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) o[3 * c + r] = A[r] * B[3 * c] + A[3 + r] * B[3 * c + 1] + A[6 + r] * B[3 * c + 2];
  return o;
};
//
const axisScale = (d, k) => {
  const o = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[3 * c + r] += (k - 1) * d[r] * d[c];
  return o;
};

//
export const TWIST_TABLE = [0.06, 0.11, 0.19, 0.27, 0.35, 0.47, 0.59, 0.73];
function tab8(t, u) {
  const q = clamp(u) * 7,
    i = Math.min(6, q | 0),
    f = q - i,
    p0 = t[Math.max(0, i - 1)],
    p1 = t[i],
    p2 = t[i + 1],
    p3 = t[Math.min(7, i + 2)];
  return (
    0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f)
  );
}
/*                                                                                       */
export function twistShare(u, even = 0.5) {
  u = clamp(u);
  const f = tab8(TWIST_TABLE, u) * ss(0, 0.15, u),
    g = f + (1 - f) * ss(0.6, 1, u);
  return clamp(mix(g, 0.6 * u + 0.4 * u * u, even));
}

const RE = {
  lower:
    /(fore|lower|low|lo|lwr)[ _.:-]?arm|elbow|shin|calf|knee|(lower|low|lo|lwr)[ _.:-]?leg|^(mixamorig\d*:?)?(left|right)leg$|^leg[ _.:-]?[lr]$|^[lr][ _.:-]?leg$/i,
  end: /hand|wrist|foot|ankle|palm/i,
  skip: /twist|roll|helper|half|corr|_ik|ik_|pole|target|ctrl|finger|thumb|index|toe|pad|guard|armor|armour|end$|nub|tip/i,
  helped: /twist|roll|untwist|half|helper/i,
};
const isLeg = (n) => /leg|shin|calf|knee|thigh|femur|hip/i.test(n);

function parentOf(bones, b) {
  const p = b.parent;
  if (p === undefined || p === null || p === '') return -1;
  return typeof p === 'string' ? bones.findIndex((q) => q.name === p) : p;
}

/*                                                                               */
export function findLimbs(bones) {
  const par = bones.map((b) => parentOf(bones, b)),
    kids = bones.map(() => []);
  par.forEach((p, i) => p >= 0 && kids[p].push(i));
  const name = (i) => String(bones[i].name || '');
  const limbs = [];
  bones.forEach((b, i) => {
    if (!RE.lower.test(name(i)) || RE.skip.test(name(i))) return;
    const up = par[i];
    if (up < 0 || par[up] < 0 || RE.lower.test(name(up))) return;
    let end = -1,
      best = -1;
    for (const c of kids[i]) {
      if (/twist|roll|helper|half/i.test(name(c))) continue;
      const d = len(sub(bones[c].at, b.at)) + (RE.end.test(name(c)) ? 100 : 0);
      if (d > best) {
        best = d;
        end = c;
      }
    }
    if (end < 0) return;
    limbs.push({ upper: up, lower: i, end, kind: isLeg(name(i)) || isLeg(name(up)) ? 'leg' : 'arm' });
  });
  return limbs;
}

//
function pieces(P, I) {
  const nv = P.length / 3,
    up = new Int32Array(nv);
  for (let i = 0; i < nv; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const seen = new Map();
  for (let i = 0; i < nv; i++) {
    const k =
      (Math.round(P[3 * i] * 2e4) * 73856093) ^
      (Math.round(P[3 * i + 1] * 2e4) * 19349663) ^
      (Math.round(P[3 * i + 2] * 2e4) * 83492791);
    const j = seen.get(k);
    if (j === undefined) seen.set(k, i);
    else if (
      Math.abs(P[3 * i] - P[3 * j]) + Math.abs(P[3 * i + 1] - P[3 * j + 1]) + Math.abs(P[3 * i + 2] - P[3 * j + 2]) <
      2e-4
    )
      up[i] = j;
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    up[find(I[t + 1])] = a;
    up[find(I[t + 2])] = a;
  }
  for (let i = 0; i < nv; i++) up[i] = find(i);
  return up;
}

/* 
                                                                                                                  
                                                                                
                                                                                                                 
                                                           
                                                                                                             
                                                                        
                                                                                                   
                                                        
                                                                                                                     
 */
export function jointHelpers(c, o = {}) {
  const T = {
    steps: 4,
    twists: 4,
    corner: 0,
    widen: 0.02,
    chord: 0.35,
    hips: true,
    wrists: true,
    even: 0.5,
    rigid: 'follow',
    ...o,
  };
  const bones = c.bones.map((b) => (Array.isArray(b) ? { name: b[0], parent: b[1], at: b[2] } : b));
  const nb = bones.length,
    P = c.positions,
    nv = P.length / 3,
    KI = Math.round(c.joints.length / nv),
    KO = Math.max(4, KI);
  const J0 = c.joints,
    W0 = c.weights;
  const par = bones.map((b) => parentOf(bones, b));
  const idx = (b) => (typeof b === 'string' ? bones.findIndex((q) => q.name === b) : b);
  const under = (i, r) => {
    for (; i >= 0; i = par[i]) if (i === r) return true;
    return false;
  };
  const limbs = (T.limbs || findLimbs(bones))
    .map((l) => ({ ...l, upper: idx(l.upper), lower: idx(l.lower), end: idx(l.end) }))
    .filter((l) => l.upper >= 0 && l.lower >= 0 && l.end >= 0 && par[l.upper] >= 0);
  const skipped = [];
  const outBones = bones.slice();
  const J = new Uint16Array(nv * KO),
    W = new Float32Array(nv * KO);
  for (let v = 0; v < nv; v++)
    for (let k = 0; k < KI; k++) {
      J[v * KO + k] = J0[v * KI + k];
      W[v * KO + k] = W0[v * KI + k];
    }
  const helper = (name, parent, at, of) => {
    outBones.push({ name, parent, at: Array.from(at), helper: true, of });
    return outBones.length - 1;
  };
  const K = Math.max(2, T.steps | 0),
    M = Math.max(1, T.twists | 0);
  const comp = limbs.length && c.indices ? pieces(P, c.indices) : null;
  const load = new Float64Array(nb);
  for (let i = 0; i < W0.length; i++) if (W0[i] > 0) load[J0[i]] += W0[i];
  const built = [];
  for (const L of limbs) {
    const nm = (i) => String(bones[i].name);
    //
    let root = par[L.upper];
    while (root >= 0 && !(load[root] > 0) && par[root] >= 0) root = par[root];
    if (!(load[root] > 0) || !(load[L.upper] > 0) || !(load[L.lower] > 0)) {
      skipped.push(nm(L.upper));
      continue;
    }
    //
    if (
      (!T.limbs || L.found) &&
      !T.force &&
      bones.some(
        (b, i) =>
          (RE.helped.test(nm(i)) || b.type || (L.found && nm(i).includes('@'))) &&
          (under(i, L.upper) || (b.of && [nm(L.upper), nm(L.lower)].includes(b.of))),
      )
    ) {
      skipped.push(nm(L.upper));
      continue;
    }
    const at = [null, Array.from(bones[L.upper].at), Array.from(bones[L.lower].at), Array.from(bones[L.end].at)];
    const ax = [null, norm(sub(at[2], at[1])), norm(sub(at[3], at[2]))],
      ln = [0, len(sub(at[2], at[1])), len(sub(at[3], at[2]))];
    if (ln[1] < 1e-6 || ln[2] < 1e-6) continue;
    const link = new Int8Array(nb).fill(-1);
    for (let i = 0; i < nb; i++)
      link[i] = under(i, L.end) ? 3 : under(i, L.lower) ? 2 : under(i, L.upper) ? 1 : under(root, i) ? 0 : -1;
    const vs = [],
      rad = [0, 0, 0],
      rn = [0, 0, 0];
    for (let v = 0; v < nv; v++) {
      const w = [0, 0, 0, 0];
      let other = 0,
        all = 0;
      for (let k = 0; k < KI; k++) {
        const x = W0[v * KI + k];
        if (!(x > 0)) continue;
        const b = J0[v * KI + k],
          l = link[b];
        all += x;
        if (l >= 0) w[l] += x;
        if (l === 3 && b !== L.end) other += x;
      }
      const limbW = w[1] + w[2] + w[3];
      if (limbW < 1e-4) continue;
      const tot = limbW + w[0],
        x = (w[1] + 2 * w[2] + 3 * w[3]) / tot;
      const p = [P[3 * v], P[3 * v + 1], P[3 * v + 2]],
        r1 = sub(p, at[1]),
        r2 = sub(p, at[2]),
        s1 = dot(r1, ax[1]),
        s2 = dot(r2, ax[2]);
      const d1 = len(sub(r1, mul(ax[1], s1))),
        d2 = len(sub(r2, mul(ax[2], s2)));
      if (Math.abs(s2) < 0.15 * ln[2] && w[1] + w[2] > 0.5 * all) {
        rad[2] += d2;
        rn[2]++;
      }
      if (s1 > -0.1 * ln[1] && s1 < 0.3 * ln[1] && limbW > 0.3 * all) {
        rad[1] += d1;
        rn[1]++;
      }
      vs.push({ v, x, tot, s1, s2, r0: len(r1), w, other, p });
    }
    if (!vs.length) continue;
    const R1 = rn[1] ? rad[1] / rn[1] : 0.25 * ln[1],
      R2 = rn[2] ? rad[2] / rn[2] : 0.2 * ln[2];
    //
    if (comp) {
      const G = new Map();
      for (const q of vs) {
        const g = comp[q.v];
        let e = G.get(g);
        if (!e) G.set(g, (e = { lo: 9, hi: -9, n: 0, c: [0, 0, 0] }));
        e.lo = Math.min(e.lo, q.x);
        e.hi = Math.max(e.hi, q.x);
        e.n++;
        for (let j = 0; j < 3; j++) e.c[j] += q.p[j];
      }
      for (const q of vs) {
        const e = G.get(comp[q.v]);
        if (e.hi - e.lo > 0.02) continue;
        const m = mul(e.c, 1 / e.n);
        q.s1 = dot(sub(m, at[1]), ax[1]);
        q.s2 = dot(sub(m, at[2]), ax[2]);
        q.r0 = len(sub(m, at[1]));
        q.even = true;
      }
    }
    const e = 0.03,
      uOf = (q, seg) => (seg === 1 ? q.s1 / ln[1] : q.s2 / ln[2]);
    const split = (q) => {
      const k = Math.min(2, Math.floor(q.x)),
        f = clamp((q.x - k - e) / (1 - 2 * e));
      q.k = f >= 1 ? k + 1 : k;
      q.f = f >= 1 ? 0 : f;
    };
    vs.forEach(split);
    //
    const LIM = 0.35;
    for (const q of vs) {
      if (!(q.f > 0)) continue;
      let f = q.f;
      if (q.k < 2) f += (1 - f) * ss(0.4 * LIM, LIM, uOf(q, q.k + 1));
      if (q.k >= 1) f *= 1 - ss(0.4 * LIM, LIM, 1 - uOf(q, q.k));
      q.x = q.k + f;
      if (f >= 1) {
        q.k++;
        q.f = 0;
      } else q.f = f;
    }
    //
    const free = (seg) => {
      let a = 0.05,
        b = 0.95;
      for (const q of vs) {
        if (q.even || !(q.f > 0)) continue;
        const u = uOf(q, seg);
        if (q.k === seg - 1) a = Math.max(a, u);
        if (q.k === seg) b = Math.min(b, u);
      }
      return [a, b];
    };
    const fr = [null, free(1), free(2)];
    const share = (q, seg) => {
      const t = clamp((uOf(q, seg) - fr[seg][0]) / (fr[seg][1] - fr[seg][0]));
      return seg === 1 ? ss(0, 1, t) : twistShare(t, L.kind === 'leg' ? 1 : T.even);
    };
    const ids = [root, L.upper, L.lower, L.end],
      st = [root],
      bends = [],
      tw = [null],
      zEnd = [0],
      zStart = [0];
    for (let j = 1; j <= 3; j++) {
      bends[j - 1] = [];
      for (let i = 1; i < K; i++) {
        const h = helper(`${nm(ids[j])}_bend${i}`, ids[j - 1], at[j], i * 2 < K ? ids[j - 1] : ids[j]);
        bends[j - 1].push(h);
        st.push(h);
      }
      zStart[j] = st.length;
      if (j < 3) {
        tw[j] = [];
        for (let i = 0; i <= M; i++) {
          const h = j === 1 && i === M ? ids[1] : helper(`${nm(ids[j])}_twist${i}`, ids[j], at[j], ids[j]);
          tw[j].push(h);
          st.push(h);
        }
      } else st.push(L.end);
      zEnd[j] = st.length - 1;
    }
    const useRoot = L.kind !== 'leg' || T.hips;
    for (const q of vs) {
      const { v, k, f } = q;
      if (f === 0 && (k === 0 || k === 3)) continue;
      if (k === 0 && !useRoot) continue;
      if (k === 2 && f > 0 && q.other > 0.05 * q.tot) continue;
      if (q.even && T.rigid === 'keep' && f === 0) continue;
      const acc = new Map(),
        addW = (b, x) => {
          if (x > 1e-5) acc.set(b, (acc.get(b) || 0) + x);
        };
      const each = (fn) => {
        for (let i = 0; i < KI; i++) {
          const x = W0[v * KI + i];
          if (x > 0) fn(J0[v * KI + i], x, link[J0[v * KI + i]]);
        }
      };
      const station = (z, amt) => {
        const i0 = Math.min(st.length - 2, Math.max(0, Math.floor(z))),
          g = z - i0;
        //
        if (i0 === 0 && q.w[0] > 0) each((b, x, l) => l === 0 && addW(b, (x / q.w[0]) * amt * (1 - g)));
        else addW(st[i0], amt * (1 - g));
        addW(st[i0 + 1], amt * g);
      };
      each((b, x, l) => l < 0 && addW(b, x));
      if (f === 0) station(zStart[k] + share(q, k) * M, q.tot);
      else if (k === 2 && !T.wrists) {
        each((b, x, l) => l === 3 && addW(b, x));
        station(zStart[2] + share(q, 2) * M, q.tot - q.w[3]);
      } else {
        const keep = k === 0 ? T.chord * ss(0.9 * R1, 1.8 * R1, q.r0) * (1 - ss(0.6, 1, f)) : 0;
        if (keep > 0) each((b, x, l) => l >= 0 && addW(b, x * keep));
        const amt = q.tot * (1 - keep);
        station(zEnd[k] + f * K, amt);
      }
      const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, KO),
        sum = top.reduce((s, p) => s + p[1], 0) || 1;
      for (let i = 0; i < KO; i++) {
        J[v * KO + i] = top[i] ? top[i][0] : 0;
        W[v * KO + i] = top[i] ? top[i][1] / sum : 0;
      }
    }
    built.push({
      ...L,
      name: nm(L.upper),
      root,
      hasEnd: load[L.end] > 0,
      ids,
      at,
      ax,
      ln,
      R1,
      R2,
      bends,
      tw,
      fr,
      count: vs.length,
    });
  }
  //
  const used = new Uint8Array(outBones.length);
  for (let i = 0; i < J.length; i++) if (W[i] > 0) used[J[i]] = 1;
  const remap = new Int32Array(outBones.length),
    final = outBones.slice(0, nb);
  for (let i = 0; i < outBones.length; i++) {
    if (i < nb) remap[i] = i;
    else if (used[i]) {
      remap[i] = final.length;
      final.push(outBones[i]);
    } else remap[i] = -1;
  }
  for (let i = 0; i < J.length; i++) J[i] = W[i] > 0 ? remap[J[i]] : 0;
  for (const b of built) {
    b.bends = b.bends.map((l) => l.map((h) => remap[h]));
    b.tw = b.tw.map((l) => l && l.map((h) => remap[h]));
  }
  const total = final.length;
  const data = {
    ...c,
    bones: final,
    joints: c.joints instanceof Uint8Array && total < 256 ? Uint8Array.from(J) : J,
    weights: W,
  };
  function drive(get, emit) {
    for (const L of built) {
      const A = L.ids.map((i, j) => get(j === 3 && !L.hasEnd ? L.lower : i)),
        sw = [null],
        ta = [0],
        ang = [0],
        kax = [null];
      for (let j = 1; j <= 3; j++) {
        const r = qn(qm(qi(A[j - 1].q), A[j].q)),
          axis = L.ax[Math.min(j, 2)],
          t = qtwist(r, axis),
          s = qn(qm(r, qax(axis, -t))),
          sn = Math.hypot(s[0], s[1], s[2]);
        sw[j] = s;
        ta[j] = t;
        ang[j] = 2 * Math.atan2(sn, s[3]);
        kax[j] = sn > 1e-7 ? [s[0] / sn, s[1] / sn, s[2] / sn] : [1, 0, 0];
      }
      let lowerTw = ta[2] + ta[3];
      if (lowerTw > Math.PI * 1.25) lowerTw -= 2 * Math.PI;
      else if (lowerTw < -Math.PI * 1.25) lowerTw += 2 * Math.PI;
      for (let j = 1; j <= 3; j++) {
        const axis = L.ax[Math.min(j, 2)],
          piv = L.at[j],
          pos = xf(A[j].m, A[j].o, piv),
          sc = A[j].s;
        const base = j === 3 ? qm(A[2].q, qax(axis, ta[3])) : A[j - 1].q;
        for (let i = 0; i < K - 1; i++) {
          const h = L.bends[j - 1][i];
          if (h < 0) continue;
          const f = (i + 1) / K;
          let X = null;
          if (j === 2 && (T.corner > 0 || T.widen > 0) && ang[j] > 1e-3) {
            //
            const phi = Math.min(ang[j], 2.4),
              bell = 4 * f * (1 - f);
            X = m3(
              axisScale(cross(kax[j], axis), 1 + T.corner * ss(0.4, 1.6, phi) * bell * (1 / Math.cos(phi / 2) - 1)),
              axisScale(kax[j], 1 + T.widen * bell * ss(0.35, 1.9, phi)),
            );
          }
          emit(h, qm(base, qax(kax[j], ang[j] * f)), piv, pos, sc, X);
        }
        if (j < 3) {
          const b0 = qm(A[j - 1].q, sw[j]),
            tt = j === 1 ? ta[1] : lowerTw;
          for (let i = 0; i <= M; i++) {
            const h = L.tw[j][i];
            if (h >= nb) emit(h, qm(b0, qax(axis, (tt * i) / M)), piv, pos, sc, null);
          }
        }
      }
    }
  }
  const reader = (src) => {
    const cache = new Map();
    return (i) => {
      let r = cache.get(i);
      if (!r) cache.set(i, (r = { ...matQ(src, 16 * i), m: src, o: 16 * i }));
      return r;
    };
  };
  /*                                                                                                                           */
  function skin(src, out = new Float32Array(16 * total)) {
    if (out !== src) for (let i = 0; i < 16 * nb; i++) out[i] = src[i];
    drive(reader(src), (h, q, piv, pos, sc, X) => {
      let R = rot3(q);
      if (X) R = m3(R, X);
      if (Math.abs(sc - 1) > 1e-5) R = R.map((v) => v * sc);
      put(out, 16 * h, R, piv, pos);
    });
    return out;
  }
  /*                                                                      */
  function forward(pose) {
    const out = new Float32Array(16 * nb),
      Q = [],
      Pp = [],
      arr = (a) => a && typeof a.length === 'number';
    const get = (a, i, n, d) =>
      !a
        ? d
        : arr(a)
          ? typeof a[0] === 'number'
            ? Array.from(a.slice(n * i, n * i + n))
            : a[i] || d
          : a[bones[i].name] || d;
    for (let i = 0; i < nb; i++) {
      const p = par[i],
        q = qn(get(pose.rot, i, 4, [0, 0, 0, 1])),
        t = get(pose.offset, i, 3, [0, 0, 0]);
      if (p < 0) {
        Q[i] = q;
        Pp[i] = add(bones[i].at, t);
      } else {
        Q[i] = qm(Q[p], q);
        Pp[i] = add(Pp[p], qr(Q[p], add(sub(bones[i].at, bones[p].at), t)));
      }
      put(out, 16 * i, rot3(Q[i]), bones[i].at, Pp[i]);
    }
    return out;
  }
  /*                                                              */
  const pose = (p) => (p ? { ...p, skin: skin(p.skin || forward(p)) } : p);
  /*                                                                                                                    */
  function poseRot(p) {
    const src = p.skin || forward(p),
      rot = new Float32Array(4 * total),
      offset = new Float32Array(3 * total),
      get = reader(src);
    const local = (i, pi, q, piv, pos) => {
      if (pi < 0) {
        rot.set(q, 4 * i);
        offset.set(sub(pos, piv), 3 * i);
        return;
      }
      const pq = qi(get(pi).q);
      rot.set(qn(qm(pq, q)), 4 * i);
      offset.set(sub(qr(pq, sub(pos, xf(src, 16 * pi, bones[pi].at))), sub(piv, bones[pi].at)), 3 * i);
    };
    for (let i = 0; i < nb; i++) local(i, par[i], get(i).q, bones[i].at, xf(src, 16 * i, bones[i].at));
    drive(get, (h, q, piv, pos) => local(h, final[h].parent, q, piv, pos));
    const { skin: _, ...rest } = p;
    return { ...rest, rot, offset };
  }
  return { data, skin, pose, poseRot, forward, limbs: built, skipped, helpers: total - nb, count: total, tune: T };
}
