import { cameraAt } from '../../camera.js';

export const AREAS = {
  1: { name: 'treefern', team: 'atelier', shot: 'clearing', t: 3, box: [0, 0.08, 0.38, 0.55] },
  2: { name: 'companions', team: 'atelier', shot: 'perch', t: 8, box: [0.22, 0.58, 1, 1] },
  3: { name: 'closing', team: 'atelier', shot: 'drop', t: 23, box: [0, 0, 0.48, 1] },
  4: { name: 'mass', team: 'botanist', shot: 'clearing', t: 3, box: [0.5, 0.3, 0.82, 0.86] },
  5: { name: 'backdrop', team: 'botanist', shot: 'perch', t: 8, box: [0, 0, 0.85, 0.56] },
  6: { name: 'walk', team: 'botanist', shot: 'doorway', t: 12.9, box: [0.36, 0.18, 0.86, 0.62] },
};
export const areaOf = (a) =>
  a && typeof a === 'object' ? a : AREAS[a] || Object.values(AREAS).find((q) => q.name === a) || null;

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function target(t, w, h) {
  const c = cameraAt(t),
    e = Array.from(c.position),
    f = norm([c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]]),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  const k = h / 2 / Math.tan(c.fovY / 2),
    Z = new Float32Array(w * h).fill(Infinity),
    I = new Int32Array(w * h).fill(-1),
    A = new Float64Array(9);
  const tx = w / 2 / k,
    ty = h / 2 / k;
  const put = (ax, ay, az, bx, by, bz, cx, cy, cz, id) => {
    for (let i = 0; i < 3; i++) {
      const x = (i === 0 ? ax : i === 1 ? bx : cx) - e[0],
        y = (i === 0 ? ay : i === 1 ? by : cy) - e[1],
        z = (i === 0 ? az : i === 1 ? bz : cz) - e[2];
      const d = x * f[0] + y * f[1] + z * f[2];
      if (d < 0.08) return;
      A[i * 3] = w / 2 + ((x * r[0] + y * r[1] + z * r[2]) / d) * k;
      A[i * 3 + 1] = h / 2 - ((x * u[0] + y * u[1] + z * u[2]) / d) * k;
      A[i * 3 + 2] = d;
    }
    const X0 = A[0],
      Y0 = A[1],
      X1 = A[3],
      Y1 = A[4],
      X2 = A[6],
      Y2 = A[7];
    const x0 = Math.max(0, Math.ceil(Math.min(X0, X1, X2) - 0.5)),
      x1 = Math.min(w - 1, Math.floor(Math.max(X0, X1, X2) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(Y0, Y1, Y2) - 0.5)),
      y1 = Math.min(h - 1, Math.floor(Math.max(Y0, Y1, Y2) - 0.5));
    if (x0 > x1 || y0 > y1) return;
    const D = (X1 - X0) * (Y2 - Y0) - (Y1 - Y0) * (X2 - X0);
    if (Math.abs(D) < 1e-12) return;
    const inv = 1 / D,
      z0 = 1 / A[2],
      z1 = 1 / A[5],
      z2 = 1 / A[8];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - X0,
          py = y + 0.5 - Y0,
          s = (px * (Y2 - Y0) - py * (X2 - X0)) * inv,
          q = ((X1 - X0) * py - (Y1 - Y0) * px) * inv;
        if (s < 0 || q < 0 || s + q > 1) continue;
        const d = 1 / (z0 + s * (z1 - z0) + q * (z2 - z0)),
          i = y * w + x;
        if (d < Z[i]) {
          Z[i] = d;
          I[i] = id;
        }
      }
  };
  const sees = (x, y, z, R) => {
    x -= e[0];
    y -= e[1];
    z -= e[2];
    const d = x * f[0] + y * f[1] + z * f[2];
    if (d < -R) return false;
    return (
      Math.abs(x * r[0] + y * r[1] + z * r[2]) < d * tx + R * 1.5 &&
      Math.abs(x * u[0] + y * u[1] + z * u[2]) < d * ty + R * 1.5
    );
  };
  return { w, h, Z, I, put, sees };
}

export function eventShapes(E) {
  const out = [];
  for (const a of E?.acts || []) {
    if (!a) continue;
    try {
      const C = a.data?.crt;
      if (C?.plant?.geometry?.position) {
        const { o, c, s } = C.S,
          g = C.plant.geometry,
          P = Float32Array.from(g.position);
        for (let i = 0; i < P.length; i += 3) {
          const x = P[i],
            z = P[i + 2];
          P[i] = c * x + s * z + o[0];
          P[i + 1] += o[1];
          P[i + 2] = -s * x + c * z + o[2];
        }
        out.push({ id: a.id || 'perch', P, I: g.index });
      }
      const D = a.data;
      for (const p of a.parts || []) {
        const g = p.geometry;
        if (!g?.position || !g.index || g.index.length < 6) continue;
        if (!p.bind || !D?.pose) {
          out.push({ id: a.id, P: g.position, I: g.index, dress: !!C });
          continue;
        }
        const G = g.position,
          B = p.bind,
          M = D.pose,
          f0 = Math.min(D.n - 1, Math.round((D.n - 1) * 0.5)) * D.bones * 12,
          P = new Float32Array(G.length);
        for (let v = 0; v < G.length / 3; v++) {
          const o = f0 + B[v * 3] * 12,
            x = G[v * 3],
            y = G[v * 3 + 1],
            z = G[v * 3 + 2];
          P[v * 3] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
          P[v * 3 + 1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7];
          P[v * 3 + 2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11];
        }
        out.push({ id: a.id, P, I: g.index });
      }
    } catch {}
  }
  return out;
}

const SKIP = /glass|water|mist|fog|haze|beam|shaft/i;

export function draw(A, parts, E, times, w = 384, h = 216) {
  const V = times.map((t) => target(t, w, h)),
    { G, all } = A,
    labels = [];
  const label = (n) => {
    let i = labels.indexOf(n);
    if (i < 0) i = labels.push(n) - 1;
    return all.length + i;
  };
  const byG = new Int32Array(G.F.groups.length).fill(-1),
    mesh = new Map(),
    inst = new Map(),
    spr = new Map(),
    spans = new Map();
  all.forEach((q, i) => {
    if (q.p) for (const g of q.p.s.groups || []) byG[g.id] = i;
    else if (q.part) (spans.get(q.part) || spans.set(q.part, []).get(q.part)).push([q.i0, q.i1, i]);
    else if (q.sprays)
      for (let j = 0; j < q.sprays.length; j += 2) {
        const R = q.sprays[j];
        let o = spr.get(R);
        if (!o) spr.set(R, (o = new Int32Array(R.sprays.length / 16).fill(-1)));
        o[q.sprays[j + 1]] = i;
      }
  });
  for (const S of G.F.meshes) mesh.set(S.p, S);
  for (const S of G.F.insts) inst.set(S.p, S);
  for (const S of G.F.sprays) {
    const o = new Int32Array(S.rec.sprays.length / 16).fill(-1);
    for (let k = 0; k < S.own.length; k++) if (S.own[k] >= 0) o[k] = byG[S.own[k]];
    spr.set(S.rec, o);
  }
  const tris = (P, I, t0, t1, id, Vs = V) => {
    for (const T of Vs)
      for (let t = t0; t < t1; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        T.put(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2], id);
      }
  };
  for (const p of parts) {
    const g = p?.geometry;
    if (!g?.position || !g.index || g.index.length < 3 || p.far || p.meta?.soilA || p.visible === false) continue;
    const mat = String(p.mat || p.material?.name || ''),
      name = p.name || '';
    if (
      SKIP.test(mat) ||
      /foam|mist/.test(name) ||
      name === 'nave_floor-old' ||
      p.layer === 'glass' ||
      p.layer === 'water' ||
      p.material?.transparent ||
      /transparent|additive|blend/.test(String(p.layer || p.material?.layer || ''))
    )
      continue;
    const P = g.position,
      I = g.index,
      other = /^hrDress-leaf/.test(name)
        ? label('dress')
        : /^hrExtra|^veil-/.test(name) || p.gen === 'veil'
          ? label('canopy-wood')
          : -1;
    if (p.instances) {
      const M = p.instances,
        S = inst.get(p);
      let R = 0;
      for (let i = 0; i < P.length; i += 3) R = Math.max(R, Math.hypot(P[i], P[i + 1], P[i + 2]));
      const Q = new Float32Array(P.length);
      for (let o = 0; o < M.length; o += 16) {
        const s = Math.hypot(M[o], M[o + 4], M[o + 8]) * R,
          Vs = V.filter((T) => T.sees(M[o + 3], M[o + 7], M[o + 11], s));
        if (!Vs.length) continue;
        for (let i = 0; i < P.length; i += 3)
          for (let k = 0; k < 3; k++)
            Q[i + k] =
              M[o + k * 4] * P[i] + M[o + k * 4 + 1] * P[i + 1] + M[o + k * 4 + 2] * P[i + 2] + M[o + k * 4 + 3];
        const own = S ? S.own[o / 16] : -1;
        tris(Q, I, 0, I.length, own >= 0 ? byG[own] : other, Vs);
      }
      continue;
    }
    const S = mesh.get(p),
      L = spans.get(p);
    if (S) {
      const R = S.R;
      for (let r = 0; r < R.n; r++) {
        const own = S.own[R.V0[r]];
        tris(P, I, R.T0[r], R.T0[r + 1], own >= 0 ? byG[own] : -1);
      }
    } else if (L) for (const [a, b, i] of L) tris(P, I, a, b, i);
    else tris(P, I, 0, I.length, other);
  }
  for (const s of eventShapes(E)) tris(s.P, s.I, 0, s.I.length, label('event-' + s.id + (s.dress ? '-dress' : '')));
  const recs = (E.canopyRecs || []).flatMap((r) => (r?.tail ? [r, r.tail] : [r]));
  for (const r of recs) {
    const L = r?.leaves,
      S = r?.sprays;
    if (!L || !S) continue;
    const own = spr.get(r),
      other = r.hrPlantSkip && !r.veil ? label('dress') : -1;
    for (let k = 0; k < S.length / 16; k++) {
      const s = k * 16;
      if (!S[s + 9] || r.hidden?.[k]) continue;
      const R = Math.hypot(S[s + 4] - S[s], S[s + 5] - S[s + 1], S[s + 6] - S[s + 2]) + 0.4,
        Vs = V.filter((T) => T.sees(S[s], S[s + 1], S[s + 2], R));
      if (!Vs.length) continue;
      const id = own && own[k] >= 0 ? own[k] : other;
      for (let j = S[s + 8], e = j + S[s + 9]; j < e; j++) {
        const i = j * 16,
          l = L[i + 3];
        if (!(l > 0)) continue;
        const x = L[i],
          y = L[i + 1],
          z = L[i + 2],
          dx = L[i + 4] * l,
          dy = L[i + 5] * l,
          dz = L[i + 6] * l,
          hw = (L[i + 7] * 0.5) / l,
          ux = L[i + 8],
          uy = L[i + 9],
          uz = L[i + 10];
        const sx = (dy * uz - dz * uy) * hw,
          sy = (dz * ux - dx * uz) * hw,
          sz = (dx * uy - dy * ux) * hw,
          mx = x + dx / 2,
          my = y + dy / 2,
          mz = z + dz / 2;
        for (const T of Vs) {
          T.put(x, y, z, mx + sx, my + sy, mz + sz, x + dx, y + dy, z + dz, id);
          T.put(x, y, z, x + dx, y + dy, z + dz, mx - sx, my - sy, mz - sz, id);
        }
      }
    }
  }
  return { V, labels };
}

export function tally(T, box = [0, 0, 1, 1]) {
  const out = new Map(),
    x0 = Math.round(box[0] * T.w),
    y0 = Math.round(box[1] * T.h),
    x1 = Math.round(box[2] * T.w),
    y1 = Math.round(box[3] * T.h);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = y * T.w + x,
        id = T.I[i];
      if (id < 0) continue;
      let a = out.get(id);
      if (!a) out.set(id, (a = { n: 0, b: [x, y, x, y], d: 0 }));
      a.n++;
      a.d += T.Z[i];
      if (x < a.b[0]) a.b[0] = x;
      if (x > a.b[2]) a.b[2] = x;
      if (y > a.b[3]) a.b[3] = y;
    }
  const r = (v) => Math.round(v * 1000) / 1000,
    N = Math.max(1, (x1 - x0) * (y1 - y0));
  return [...out]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([id, a]) => ({
      id,
      share: r(a.n / N),
      frame: r(a.n / (T.w * T.h)),
      box: [r(a.b[0] / T.w), r(a.b[1] / T.h), r((a.b[2] + 1) / T.w), r((a.b[3] + 1) / T.h)],
      depth: Math.round((a.d / a.n) * 100) / 100,
    }));
}
