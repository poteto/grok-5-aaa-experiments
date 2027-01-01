import { add, sub, mul, mad, dot, cross, len, dist, norm, mix, mix3, clamp, sstep, perp } from './v3.js';
import { adjacency, smooth, normals, normalize3 } from './meshutil.js';
import { growCoat, strandSet } from './groom.js';
import { decode } from './io.js';
import { BONES, BI, MARKS } from './canon.js';
import { zstdDecompress } from '../../../engine/zstd.js';
export * from './meshutil.js';
export { strandSet, growCoat };

export async function gunzip(u8) {
  u8 = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
  if (u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd) return zstdDecompress(u8);
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8;
  return new Uint8Array(
    await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}
export const loadBin = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  return decode(await gunzip(new Uint8Array(await r.arrayBuffer())));
};

export const FIELDS = ['len', 'lift', 'grav', 'clump', 'dens', 'griz', 'band', 'dark', 'pale'];
const part = (b) => {
  const n = BONES[b]?.name || '';
  return n[0] === 'F'
    ? n[1] === 'R'
      ? 1
      : 2
    : n[0] === 'H'
      ? n[1] === 'R'
        ? 3
        : 4
      : n.startsWith('ear')
        ? n[3] === 'R'
          ? 5
          : 6
        : n.startsWith('tail')
          ? 7
          : 0;
};
const PART = BONES.map((_, i) => part(i));
export const domBone = (m, i) => {
  let b = 0,
    w = -1;
  for (let j = 0; j < 4; j++)
    if (m.boneW[4 * i + j] > w) {
      w = m.boneW[4 * i + j];
      b = m.boneIdx[4 * i + j];
    }
  return b;
};

function hashGrid(P, n, c) {
  const H = new Map(),
    key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(P[3 * i] / c), Math.floor(P[3 * i + 1] / c), Math.floor(P[3 * i + 2] / c));
    let a = H.get(k);
    if (!a) H.set(k, (a = []));
    a.push(i);
  }
  return (p, r, f) => {
    const x0 = Math.floor((p[0] - r) / c),
      x1 = Math.floor((p[0] + r) / c),
      y0 = Math.floor((p[1] - r) / c),
      y1 = Math.floor((p[1] + r) / c),
      z0 = Math.floor((p[2] - r) / c),
      z1 = Math.floor((p[2] + r) / c);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const a = H.get(key(x, y, z));
          if (a) for (const i of a) f(i);
        }
  };
}

export function matchDonor(D, m, N, withPart) {
  const near = hashGrid(D.pos, D.n, 0.015),
    n = m.count,
    out = new Int32Array(n * 3),
    wt = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]],
      q = [N[3 * i], N[3 * i + 1], N[3 * i + 2]],
      pt = withPart ? PART[domBone(m, i)] : -1;
    let best = [
      [1e9, -1],
      [1e9, -1],
      [1e9, -1],
    ];
    for (const r of [0.015, 0.035, 0.08, 0.3]) {
      near(p, r, (j) => {
        let d = (D.pos[3 * j] - p[0]) ** 2 + (D.pos[3 * j + 1] - p[1]) ** 2 + (D.pos[3 * j + 2] - p[2]) ** 2;
        d += (1 - (D.nrm[3 * j] * q[0] + D.nrm[3 * j + 1] * q[1] + D.nrm[3 * j + 2] * q[2])) * 0.00012;
        if (pt >= 0) {
          const o = PART[D.bone[j]];
          if (o !== pt)
            d += (o && pt && o !== 7 && pt !== 7) || o === 5 || o === 6 || pt === 5 || pt === 6 ? 0.01 : 0.0001;
        }
        if ((D.pos[3 * j + 2] < -0.01 && p[2] > 0.01) || (D.pos[3 * j + 2] > 0.01 && p[2] < -0.01)) d += 0.01;
        if (d < best[2][0]) {
          best[2] = [d, j];
          best.sort((a, b) => a[0] - b[0]);
        }
      });
      if (best[2][1] >= 0) break;
    }
    if (best[0][1] < 0)
      best = [
        [1, 0],
        [1, 0],
        [1, 0],
      ];
    let s = 0;
    best.forEach((b, k) => {
      if (b[1] < 0) b = best[0];
      out[3 * i + k] = b[1];
      s += wt[3 * i + k] = 1 / (b[0] + 4e-6);
    });
    for (let k = 0; k < 3; k++) wt[3 * i + k] /= s;
  }
  return { out, wt };
}

export function meshAO(P, N, I, n, h = 0.006) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], P[3 * i + k] - 0.02);
      hi[k] = Math.max(hi[k], P[3 * i + k] + 0.02);
    }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / h)),
    G = new Uint8Array(nx * ny * nz);
  const cell = (x, y, z) => {
    const a = Math.floor((x - lo[0]) / h),
      b = Math.floor((y - lo[1]) / h),
      c = Math.floor((z - lo[2]) / h);
    return a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz ? -1 : a + nx * (b + ny * c);
  };
  const put = (x, y, z) => {
    const c = cell(x, y, z);
    if (c >= 0) G[c] = 1;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t],
      b = 3 * I[t + 1],
      c = 3 * I[t + 2];
    put(P[a], P[a + 1], P[a + 2]);
    put((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
  }
  const dirs = [];
  for (let i = 0; i < 20; i++) {
    const y = 1 - (2 * (i + 0.5)) / 20,
      r = Math.sqrt(1 - y * y),
      a = i * 2.4;
    dirs.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  const AO = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = N[3 * i],
      b = N[3 * i + 1],
      c = N[3 * i + 2],
      x = P[3 * i] + a * h * 1.8,
      y = P[3 * i + 1] + b * h * 1.8,
      z = P[3 * i + 2] + c * h * 1.8;
    let occ = 0,
      tot = 0;
    for (const d0 of dirs) {
      let w = d0[0] * a + d0[1] * b + d0[2] * c,
        s = 1;
      if (w < 0) {
        w = -w;
        s = -1;
      }
      if (w < 0.25) continue;
      tot += w;
      for (let t = 0.004; t < 0.15; t += h) {
        const X = x + s * d0[0] * t,
          Y = y + s * d0[1] * t,
          Z = z + s * d0[2] * t;
        if (Y < -0.01) {
          occ += w * 0.4;
          break;
        }
        const k = cell(X, Y, Z);
        if (k < 0) break;
        if (G[k]) {
          occ += w * (1 - (0.5 * t) / 0.15);
          break;
        }
      }
    }
    AO[i] = clamp(1 - (1.0 * occ) / (tot || 1), 0.2, 1);
  }
  return AO;
}

function append(A, Aat, B, Bat) {
  const n = A.count + B.count,
    o = { count: n };
  for (const [k, c] of [
    ['pos', 3],
    ['nrm', 3],
    ['comb', 3],
    ['color', 3],
    ['mat', 4],
    ['boneIdx', 4],
    ['boneW', 4],
    ['blink', 3],
    ['breathe', 1],
  ]) {
    o[k] = new A[k].constructor(n * c);
    o[k].set(A[k]);
    if (B[k]) o[k].set(B[k], A.count * c);
  }
  o.index = new Uint32Array(A.index.length + B.index.length);
  o.index.set(A.index);
  for (let i = 0; i < B.index.length; i++) o.index[A.index.length + i] = B.index[i] + A.count;
  const at = {};
  for (const k of [...FIELDS, 'ao', 'col']) {
    const c = k === 'col' ? 3 : 1;
    at[k] = new Float32Array(n * c);
    at[k].set(Aat[k]);
    at[k].set(Bat[k], A.count * c);
  }
  return [o, at];
}

function graftEyes(D, m, at, o = {}) {
  const E = D.eyeMesh,
    sc = o.scale ?? 1,
    off = o.offset || [0, 0, 0],
    B = {};
  for (const k in E) if (ArrayBuffer.isView(E[k])) B[k] = E[k].slice();
  B.count = E.count;
  const fr = D.eyes.map((e) => {
    const sg = Math.sign(e.center[2]),
      a = -(o.turn || 0) * sg,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const R = (v) => [v[0] * ca + v[2] * -sa, v[1], v[0] * sa + v[2] * ca];
    const c = [e.center[0] + off[0], e.center[1] + off[1], e.center[2] + sg * off[2]];
    return { c0: e.center, c, R, X: (p) => mad(c, R(sub(p, e.center)), sc) };
  });
  for (let i = 0; i < E.count; i++) {
    const g = (k) => [E[k][3 * i], E[k][3 * i + 1], E[k][3 * i + 2]],
      f = fr[E.pos[3 * i + 2] >= 0 ? 0 : 1];
    B.pos.set(f.X(g('pos')), 3 * i);
    B.nrm.set(f.R(g('nrm')), 3 * i);
    B.comb.set(f.R(g('comb')), 3 * i);
    B.blink.set(mul(f.R(g('blink')), sc), 3 * i);
  }
  const eyes = D.eyes.map((e, i) => {
    const f = fr[i];
    return {
      ...e,
      ...(o.eye || {}),
      center: f.c,
      radius: e.radius * sc,
      irisR: e.irisR * sc,
      depth: e.depth * sc,
      pupil: e.pupil.map((v) => v * sc),
      gaze: f.R(e.gaze),
      up: f.R(e.up),
      tangent: f.R(e.tangent),
      open: { ...e.open, axis: f.R(e.open.axis) },
    };
  });
  for (const e of eyes) {
    const U = norm(mad(cross(e.open.axis, e.tangent), [0, 0, 0], 0)),
      up = U[1] < 0 ? mul(U, -1) : U,
      hw = e.radius * Math.sin(e.open.halfW) * 1.25,
      hu = e.radius * Math.sin(e.open.up) + 0.003,
      hd = e.radius * Math.sin(e.open.down) + 0.003;
    for (let i = 0; i < m.count; i++) {
      const q = sub([m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]], e.center);
      if (len(q) > 0.05) continue;
      const A = dot(q, e.open.axis),
        X = dot(q, e.tangent),
        Y = dot(q, up),
        r = Math.hypot(X / hw, Y / (Y > 0 ? hu : hd));
      if (A < -0.004) continue;
      const lim = mix(e.radius * 0.3, e.radius * 0.85, sstep(0.8, 1.5, r)) + Math.max(0, r - 1.5) * 0.02;
      if (r < 2.2 && A > lim) {
        const p = mad(mad(mad(e.center, e.tangent, X), up, Y), e.open.axis, lim);
        m.pos.set(p, 3 * i);
      }
      if (r < 1.5) at.dens[i] = 0;
    }
  }
  return { eyes, B };
}

export function finish(spec, D, opts = {}) {
  spec = { version: 1, bones: BONES, ...spec, marks: { ...MARKS, ...spec.marks } };
  let m = { ...spec.mesh };
  const n = (m.count = m.pos.length / 3);
  m.pos = Float32Array.from(m.pos);
  m.index = Uint32Array.from(m.index);
  m.nrm = m.nrm ? Float32Array.from(m.nrm) : normals(m.pos, m.index);
  if (spec.coat && spec.coat.count && !opts.regrow) return spec;
  const adj = adjacency(n, m.index),
    hadW = !!m.boneW;
  const full = hadW && m.comb && spec.groom && [...FIELDS, 'col', 'ao'].every((k) => spec.groom[k]);
  const mt = full ? null : matchDonor(D, m, m.nrm, hadW);
  const blend = (get, c) => {
    const o = new Float32Array(n * c);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const j = mt.out[3 * i + k],
          w = mt.wt[3 * i + k];
        for (let q = 0; q < c; q++) o[i * c + q] += w * get(j, q);
      }
    return o;
  };
  if (!hadW) {
    const NB = 42,
      W = new Float32Array(n * NB);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const j = mt.out[3 * i + k];
        for (let q = 0; q < 4; q++) W[i * NB + D.bi[4 * j + q]] += mt.wt[3 * i + k] * D.bw[4 * j + q];
      }
    Object.assign(m, packW(smooth(W, NB, adj, opts.wsmooth ?? 6, 0.6), n, NB));
  } else {
    m.boneIdx = Uint8Array.from(m.boneIdx);
    m.boneW = Float32Array.from(m.boneW);
  }
  const G = spec.groom || {};
  let at = {};
  FIELDS.forEach(
    (k, f) => (at[k] = G[k] ? Float32Array.from(G[k]) : blend((j) => (D.F[9 * j + f] / 255) * D.MAX[f], 1)),
  );
  at.col = G.col ? Float32Array.from(G.col) : blend((j, q) => D.col[3 * j + q], 3);
  m.comb = m.comb
    ? Float32Array.from(m.comb)
    : normalize3(
        smooth(
          blend((j, q) => D.comb[3 * j + q], 3),
          3,
          adj,
          4,
          0.6,
        ),
      );
  at.ao = G.ao ? Float32Array.from(G.ao) : smooth(meshAO(m.pos, m.nrm, m.index, n), 1, adj, 3, 0.6);
  const hadMat = !!m.mat;
  m.mat = hadMat ? Float32Array.from(m.mat) : new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const id = m.mat[4 * i];
    if (id !== 0 && id !== 5) at.dens[i] = 0;
  }
  spec.groomEdit?.(at, m, { adj, D, BI, BONES });
  m.blink = m.blink ? Float32Array.from(m.blink) : new Float32Array(3 * n);
  if (!m.breathe) {
    m.breathe = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) {
        const b = m.boneIdx[4 * i + j];
        if (b >= 2 && b <= 4) w += m.boneW[4 * i + j];
      }
      m.breathe[i] = w * sstep(0.3, -0.4, m.nrm[3 * i + 1]);
    }
  }
  const base = m.color;
  m.color = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const id = m.mat[4 * i],
      cov = clamp(at.dens[i]);
    let c = [at.col[3 * i], at.col[3 * i + 1], at.col[3 * i + 2]];
    if ((id === 0 || id === 5) && cov > 0.05)
      c = mul(mix3(mul(c, 0.72), [0.16, 0.13, 0.11], 0.2 * (1 - at.pale[i])), 0.85);
    if (base && (id !== 0 || spec.keepColor)) c = [base[3 * i], base[3 * i + 1], base[3 * i + 2]];
    m.color.set(c, 3 * i);
    if (!hadMat || id === 0) {
      m.mat[4 * i + 1] = at.ao[i] * mix(1, 0.6, cov);
      m.mat[4 * i + 2] = at.len[i] * Math.sin(at.lift[i]) + 0.001;
    }
  }
  let eyes = spec.eyes;
  if (spec.graftEyes) {
    const g = graftEyes(D, m, at, spec.graftEyes === true ? {} : spec.graftEyes);
    eyes = g.eyes;
    [m, at] = append(m, at, g.B, D.eyeMesh.at);
    spec.bones = spec.bones.map((b, i) => {
      const e = eyes.find((e) => e.bone === i);
      return e ? { ...b, head: e.center, tail: mad(e.center, e.gaze, 0.012) } : b;
    });
  }
  at.nBody = n;
  at.comb = m.comb;
  at.eyes = (eyes || []).map((e) => {
    const up = norm(cross(e.open.axis, e.tangent));
    return {
      c: e.center,
      t: e.tangent,
      u: up,
      r: e.radius,
      hw: e.radius * Math.sin(Math.min(1.4, e.open.halfW)) + 0.0017,
      hh: Math.sin(e.open.up) * 1.1 + 0.05,
    };
  });
  const GP = { groom: { ...D.G.groom, ...spec.groomParams, ...opts.groomParams }, mark: D.G.mark, look: D.G.look };
  const count = opts.strands ?? 150000;
  const coat = growCoat(GP, D.C, m, at, { sample: () => 1 }, count, opts.seed || 1);
  spec.coatEdit?.(coat, m, at);
  let whiskers = spec.whiskers;
  if (!whiskers) {
    let tri = -1,
      bd = 1e9;
    for (let t = 0; t < m.index.length / 3; t++) {
      const v = m.index[3 * t];
      if (domBone(m, v) !== BI.head) continue;
      const d =
        dist([m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]], spec.marks.nose) - (m.mat[4 * v] === 1 ? 1 : 0);
      if (d < bd) {
        bd = d;
        tri = t;
      }
    }
    const w = D.whiskers,
      sh = sub(spec.marks.nose, MARKS.nose);
    whiskers = {
      ...w,
      pos: w.pos.map((v, i) => v + sh[i % 3]),
      tri: new Uint32Array(w.count).fill(Math.max(0, tri)),
      bary: w.bary.slice(),
    };
  }
  const out = {
    version: 1,
    bones: spec.bones,
    marks: spec.marks,
    mesh: m,
    eyes: eyes || [],
    nose: spec.nose || { ...D.nose, center: spec.marks.nose },
    coat,
    whiskers,
    look: { ...D.look, ...spec.look },
  };
  if (opts.keep) out.at = at;
  return out;
}

export function packW(W, n, NB) {
  const boneIdx = new Uint8Array(4 * n),
    boneW = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const b = [0, 0, 0, 0],
      w = [0, 0, 0, 0];
    for (let j = 0; j < NB; j++) {
      let v = W[i * NB + j],
        id = j;
      if (v <= w[3]) continue;
      for (let k = 0; k < 4; k++)
        if (v > w[k]) {
          [w[k], v] = [v, w[k]];
          [b[k], id] = [id, b[k]];
        }
    }
    const s = w[0] + w[1] + w[2] + w[3] || 1;
    for (let k = 0; k < 4; k++) {
      boneIdx[4 * i + k] = b[k];
      boneW[4 * i + k] = s && w[0] ? w[k] / s : k ? 0 : 1;
    }
  }
  return { boneIdx, boneW };
}
