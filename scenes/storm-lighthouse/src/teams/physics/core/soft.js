import { Particles } from './particles.js';
import { AIR_DENSITY } from './rigid.js';

function xpbdEdges(S, iters, at, h, track) {
  const P = S.p,
    E = S.E,
    L = S.L,
    im = S.im,
    ns = S.nStruct,
    lam = S.lam || (S.lam = new Float64Array(ns)),
    one = S.tensionOnly;
  lam.fill(0);
  for (let it = 0; it < iters; it++)
    for (let j = 0; j < ns; j++) {
      const k = it & 1 ? ns - 1 - j : j,
        a = E[k * 2],
        b = E[k * 2 + 1],
        wa = im[a / 3],
        wb = im[b / 3];
      if (wa + wb <= 0) continue;
      const dx = P[b] - P[a],
        dy = P[b + 1] - P[a + 1],
        dz = P[b + 2] - P[a + 2],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12,
        C = l - L[k];
      if (one && C <= 0 && lam[k] === 0) continue;
      let dl = (-C - at * lam[k]) / (wa + wb + at + 1e-12);
      if (one && lam[k] + dl > 0) dl = -lam[k];
      lam[k] += dl;
      const f = dl / l;
      P[a] -= dx * f * wa;
      P[a + 1] -= dy * f * wa;
      P[a + 2] -= dz * f * wa;
      P[b] += dx * f * wb;
      P[b + 1] += dy * f * wb;
      P[b + 2] += dz * f * wb;
    }
  if (track) for (let k = 0; k < ns; k++) S.tacc[k] += (-lam[k] * S.pmass) / (h * h);
}

function geodesic(S, s) {
  const D = new Float64Array(S.n).fill(Infinity),
    adj = S.adj || (S.adj = adjacency(S));
  D[s] = 0;
  const heap = [[0, s]];
  while (heap.length) {
    const [d, u] = heap[0],
      last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    if (d > D[u]) continue;
    for (const [v, l] of adj[u])
      if (d + l < D[v]) {
        D[v] = d + l;
        let i = heap.length;
        heap.push([d + l, v]);
        while (i > 0 && heap[(i - 1) >> 1][0] > d + l) {
          heap[i] = heap[(i - 1) >> 1];
          i = (i - 1) >> 1;
        }
        heap[i] = [d + l, v];
      }
  }
  return D;
}
function adjacency(S) {
  const adj = Array.from({ length: S.n }, () => []);
  for (let k = S.s0; k < S.nStruct; k++) {
    const a = S.E[k * 2] / 3,
      b = S.E[k * 2 + 1] / 3;
    adj[a].push([b, S.L[k]]);
    adj[b].push([a, S.L[k]]);
  }
  return adj;
}

function setMasses(S, m) {
  let avg = 0;
  for (let i = 0; i < S.n; i++) avg += m[i];
  avg = Math.max(1e-6, avg / S.n);
  S.pmass = avg;
  for (let i = 0; i < S.n; i++) S.im[i] = avg / m[i];
}

function linkDrag(S, h, kn) {
  const P = S.p,
    V = S.v,
    E = S.env;
  for (let k = 0; k < S.nStruct; k++) {
    const a = S.E[k * 2],
      b = S.E[k * 2 + 1],
      i = a / 3,
      j = b / 3;
    let tx = P[b] - P[a],
      ty = P[b + 1] - P[a + 1],
      tz = P[b + 2] - P[a + 2];
    const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    for (let q = 0; q < 2; q++) {
      const n = q ? j : i,
        o = n * 3,
        e = n * 8;
      if (!S.im[n] || P[o + 1] < E[e + 3]) continue;
      let ux = E[e] - V[o],
        uy = E[e + 1] - V[o + 1],
        uz = E[e + 2] - V[o + 2];
      const ut = 0.95 * (ux * tx + uy * ty + uz * tz);
      ux -= ut * tx;
      uy -= ut * ty;
      uz -= ut * tz;
      const c = (S.im[n] / S.pmass) * kn * 0.5 * S.L[k] * Math.sqrt(ux * ux + uy * uy + uz * uz) * h;
      const f = c / (1 + c);
      V[o] += ux * f;
      V[o + 1] += uy * f;
      V[o + 2] += uz * f;
    }
  }
}
function sampleSparse(S, stride) {
  const w = S.world,
    E = S.env;
  S.wet = false;
  for (let i = 0; i < S.n; i++) {
    if (!w.wind && !w.water) {
      E[i * 8] = E[i * 8 + 1] = E[i * 8 + 2] = 0;
      E[i * 8 + 3] = -1e30;
      continue;
    }
    if (i % stride === 0) S.sampleEnv(i);
    else E.copyWithin(i * 8, (i - (i % stride)) * 8, (i - (i % stride)) * 8 + 7);
  }
}

export class Net extends Particles {
  constructor(w, d) {
    let pts = d.points,
      links = d.links ? Array.from(d.links) : [];
    const nu = d.nu ?? 10,
      nv = d.nv ?? 8;
    if (!pts) {
      const O = d.origin || [0, 0, 0],
        U = d.u || [3, 0, 0],
        V = d.v || [0, -2, 0];
      pts = new Float64Array(nu * nv * 3);
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const k = i + nu * j;
          for (let c = 0; c < 3; c++) pts[k * 3 + c] = O[c] + (U[c] * i) / (nu - 1) + (V[c] * j) / (nv - 1);
          if (d.diamond) {
            if (j < nv - 1) {
              if (i < nu - 1) links.push(k, k + nu + 1);
              if (i > 0) links.push(k, k + nu - 1);
            }
            if ((j === 0 || j === nv - 1) && i < nu - 1) links.push(k, k + 1);
            if ((i === 0 || i === nu - 1) && j < nv - 1) links.push(k, k + nu);
          } else {
            if (i < nu - 1) links.push(k, k + 1);
            if (j < nv - 1) links.push(k, k + nu);
          }
        }
    } else if (pts[0] && typeof pts[0] !== 'number') pts = Float64Array.from(pts.flatMap((p) => [p[0], p[1], p[2]]));
    super(w, pts.length / 3, {
      radius: 0.008,
      maxStrain: 0.03,
      strainIterations: 8,
      ...d,
      substeps: d.substeps ?? Math.max(1, Math.round(360 / w.hz)),
    });
    this.nu = d.points ? this.n : nu;
    this.nv = d.points ? 1 : nv;
    this.p.set(pts);
    this.links = Uint32Array.from(links);
    this.massPerM = d.massPerM ?? Math.max(0.02, Math.PI * this.radius * this.radius * 1100);
    const slack = 1 + (d.slack ?? 0),
      m = new Float64Array(this.n).fill(1e-4);
    for (let k = 0; k < links.length; k += 2) {
      const a = links[k],
        b = links[k + 1],
        l =
          Math.hypot(pts[a * 3] - pts[b * 3], pts[a * 3 + 1] - pts[b * 3 + 1], pts[a * 3 + 2] - pts[b * 3 + 2]) * slack;
      this.edge(a, b, 1, l);
      m[a] += 0.5 * l * this.massPerM;
      m[b] += 0.5 * l * this.massPerM;
    }
    this.nStruct = this.el.length;
    this.trackTension = true;
    this.tensionOnly = d.tensionOnly ?? true;
    const alpha = d.compliance ?? 0.25 / (d.EA ?? 5e4);
    const idx = (q) => (d.points ? (typeof q === 'number' ? q : q[0]) : typeof q === 'number' ? q : q[0] + nu * q[1]);
    for (const [i, kg] of (d.masses || []).map((e) => [idx(e[0]), e[1]])) m[i] += kg;
    for (const q of d.pins || []) this.pin(idx(q), typeof q === 'number' ? null : d.points ? q[1] : q[2]);
    setMasses(this, m);
    const h = w.dt / this.substeps,
      at = alpha / (h * h);
    this.fix = at * this.pmass;
    this.parea = this.nStruct ? this.el[0] * 2 * this.radius * 2 : 1e-3;
    this.build();
    for (let i = 0; i < this.n; i++) this.wim[i] = 1 / m[i];
    this.attachments((i0) => geodesic(this, i0), 1 + (this.strain ?? 0.03));
    for (let k = 0; k < this.attL.length; k++) if (!Number.isFinite(this.attL[k])) this.attL[k] = 1e9;
    this.kn = 0.5 * AIR_DENSITY * 1.2 * 2 * this.radius * this.drag;
    this.iters = d.iterations ?? 4;
  }
  prepareEnv() {
    sampleSparse(this, Math.max(1, this.n >> 4));
  }
  aero(h) {
    linkDrag(this, h, this.kn);
  }
  solveConstraints(h) {
    xpbdEdges(this, this.iters, this.fix, h, true);
  }
}

function tetVol(P, a, b, c, d) {
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  return (
    ((uy * vz - uz * vy) * (P[d] - P[a]) +
      (uz * vx - ux * vz) * (P[d + 1] - P[a + 1]) +
      (ux * vy - uy * vx) * (P[d + 2] - P[a + 2])) /
    6
  );
}
const G12 = new Float64Array(12);

const TF = [1, 3, 2, 0, 2, 3, 0, 3, 1, 0, 1, 2];

export class SoftBody extends Particles {
  constructor(w, d) {
    const size = d.size || [1, 1, 1],
      res = (Array.isArray(d.res) ? d.res : [d.res ?? 4, d.res ?? 4, d.res ?? 4]).map((v) => Math.max(1, v | 0));
    const [nx, ny, nz] = res,
      c = d.pos || [0, 0, 0],
      n = (nx + 1) * (ny + 1) * (nz + 1);
    const cell = [size[0] / nx, size[1] / ny, size[2] / nz],
      cmin = Math.min(...cell);
    super(w, n, {
      radius: 0.4 * cmin,
      damping: 0.2,
      substeps: Math.max(1, Math.round(480 / w.hz)),
      friction: 0.7,
      buoyancy: 1.3,
      ...d,
    });
    this.dim = [nx, ny, nz];
    this.size = size;
    this.cell = cell;
    this.nu = n;
    this.nv = 1;
    const shape = d.shape || 'box',
      round = d.roundness ?? 0;
    for (let k = 0; k <= nz; k++)
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          let x = (2 * i) / nx - 1,
            y = (2 * j) / ny - 1,
            z = (2 * k) / nz - 1;
          const sx = x * Math.sqrt(1 - (y * y) / 2 - (z * z) / 2 + (y * y * z * z) / 3),
            sy = y * Math.sqrt(1 - (x * x) / 2 - (z * z) / 2 + (x * x * z * z) / 3),
            sz = z * Math.sqrt(1 - (x * x) / 2 - (y * y) / 2 + (x * x * y * y) / 3);
          if (shape === 'ellipsoid' || shape === 'sphere') {
            x = sx;
            y = sy;
            z = sz;
          } else if (shape === 'cylinder') {
            const a = x * Math.sqrt(1 - (z * z) / 2),
              b = z * Math.sqrt(1 - (x * x) / 2);
            x = a;
            z = b;
          } else if (round > 0) {
            x += (sx - x) * round;
            y += (sy - y) * round;
            z += (sz - z) * round;
          }
          const o = (i + (nx + 1) * (j + (ny + 1) * k)) * 3;
          this.p[o] = c[0] + x * (size[0] / 2);
          this.p[o + 1] = c[1] + y * (size[1] / 2);
          this.p[o + 2] = c[2] + z * (size[2] / 2);
        }
    const id = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
    const seen = new Set(),
      tets = [],
      faces = new Map(),
      m = new Float64Array(n);
    let vol = 0;
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const v = [
            id(i, j, k),
            id(i + 1, j, k),
            id(i, j + 1, k),
            id(i + 1, j + 1, k),
            id(i, j, k + 1),
            id(i + 1, j, k + 1),
            id(i, j + 1, k + 1),
            id(i + 1, j + 1, k + 1),
          ];
          if ((i + j + k) & 1) {
            [v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]] = [v[1], v[0], v[3], v[2], v[5], v[4], v[7], v[6]];
          }
          for (const T of [
            [0, 1, 2, 4],
            [3, 1, 2, 7],
            [5, 1, 4, 7],
            [6, 2, 4, 7],
            [1, 2, 4, 7],
          ]) {
            const t = T.map((q) => v[q]);
            let V = tetVol(this.p, t[0] * 3, t[1] * 3, t[2] * 3, t[3] * 3);
            if (V < 0) {
              [t[2], t[3]] = [t[3], t[2]];
              V = -V;
            }
            tets.push(...t);
            vol += V;
            for (const q of t) m[q] += V / 4;
            for (let a = 0; a < 4; a++)
              for (let b = a + 1; b < 4; b++) {
                const key = Math.min(t[a], t[b]) * n + Math.max(t[a], t[b]);
                if (!seen.has(key)) {
                  seen.add(key);
                  this.edge(t[a], t[b], 1);
                }
              }
            for (const [a, b, cc, o] of [
              [0, 1, 2, 3],
              [0, 1, 3, 2],
              [0, 2, 3, 1],
              [1, 2, 3, 0],
            ]) {
              const f = [t[a], t[b], t[cc]],
                key = f
                  .slice()
                  .sort((x, y) => x - y)
                  .join();
              if (faces.has(key)) faces.delete(key);
              else faces.set(key, tetVol(this.p, f[0] * 3, f[1] * 3, f[2] * 3, t[o] * 3) > 0 ? [f[0], f[2], f[1]] : f);
            }
          }
        }
    this.tets = Int32Array.from(tets, (q) => q * 3);
    this.tris = Uint32Array.from([...faces.values()].flat());
    this.restVol = Float64Array.from(
      { length: tets.length / 4 },
      (_, i) =>
        (d.inflation ?? 1) *
        tetVol(this.p, this.tets[i * 4], this.tets[i * 4 + 1], this.tets[i * 4 + 2], this.tets[i * 4 + 3]),
    );
    this.restVolume = vol * (d.inflation ?? 1);
    this.mass = d.mass ?? vol * (d.density ?? 500);
    for (let i = 0; i < n; i++) m[i] = (m[i] / vol) * this.mass;
    this.nStruct = this.el.length;
    setMasses(this, m);
    const area = 2 * (size[0] * size[1] + size[1] * size[2] + size[0] * size[2]),
      ns = new Set(this.tris).size;
    this.parea = area / ns;
    this.dragArea = (area / 6) * 0.8;
    const E = d.modulus ?? 4e4,
      h = w.dt / this.substeps,
      sc = this.pmass / (h * h);
    this.fix = (d.compliance ?? 2 / (E * cmin)) * sc;
    this.vfix = (d.volumeCompliance ?? ((0.05 / E) * cell[0] * cell[1] * cell[2]) / 5) * sc;
    if (d.contactCompliance == null && d.contactStiffness == null) {
      this.alphaC = 1 / (E * cmin * 1.5);
      this.squash = Math.min(0.95, d.maxCompression ?? 0.6);
    }
    for (const q of d.pins || []) {
      if (typeof q === 'function') {
        for (let i = 0; i < n; i++) if (q(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2], i)) this.pin(i);
      } else if (typeof q === 'number') this.pin(q);
      else this.pin(id(q[0], q[1], q[2]), q[3]);
    }
    this.build();
    for (let i = 0; i < n; i++) this.wim[i] = 1 / m[i];
    this.rest = Float64Array.from(this.p);
    this.inner = d.innerDamping ?? 2;
    if (d.vel) for (let i = 0; i < n; i++) this.v.set(d.vel, i * 3);
    this.iters = d.iterations ?? 1;
    this.mean = new Float64Array(3);
  }
  get center() {
    const c = [0, 0, 0];
    for (let i = 0; i < this.n * 3; i++) c[i % 3] += this.p[i] / this.n;
    return c;
  }
  volume() {
    let v = 0;
    const T = this.tets;
    for (let i = 0; i < T.length; i += 4) v += tetVol(this.p, T[i], T[i + 1], T[i + 2], T[i + 3]);
    return v;
  }
  prepareEnv() {
    const c = this.center,
      w = this.world,
      E = this.env;
    this.wet = false;
    const o = [0, 0, 0];
    if (w.wind) w.wind(c[0], c[1], c[2], w.time, o);
    let s = null;
    if (w.water) s = w.solver.sampleWater(c[0], c[2], w.time);
    for (let i = 0; i < this.n; i++) {
      const e = i * 8;
      E[e] = o[0];
      E[e + 1] = o[1];
      E[e + 2] = o[2];
      if (s && s[0] > -1e30) {
        E[e + 3] = s[0];
        E[e + 4] = s[1];
        E[e + 5] = s[2];
        E[e + 6] = s[3];
        if (s[0] > this.p[i * 3 + 1] - 1) this.wet = true;
      } else E[e + 3] = -1e30;
    }
  }
  aero(h) {
    const V = this.v,
      E = this.env,
      n = this.n,
      M = this.mean;
    M[0] = M[1] = M[2] = 0;
    for (let i = 0; i < n * 3; i++) M[i % 3] += V[i] / n;
    const ux = E[0] - M[0],
      uy = E[1] - M[1],
      uz = E[2] - M[2],
      k = (0.5 * AIR_DENSITY * this.dragArea * this.drag * Math.sqrt(ux * ux + uy * uy + uz * uz) * h) / this.mass;
    const f = E[3] > this.p[1] ? 0 : k / (1 + k),
      q = Math.min(1, this.inner * h);
    for (let i = 0; i < n; i++)
      if (this.im[i])
        for (let c = 0; c < 3; c++) {
          const o = i * 3 + c;
          V[o] += (M[c] - V[o]) * q + f * (c === 0 ? ux : c === 1 ? uy : uz);
        }
  }
  solveConstraints(h) {
    xpbdEdges(this, this.iters, this.fix, h, false);
    const P = this.p,
      T = this.tets,
      im = this.im,
      G = G12;
    for (let t = 0, e = 0; t < this.restVol.length; t++, e += 4) {
      const a = T[e],
        d = T[e + 3];
      for (let q = 0; q < 4; q++) {
        const A = T[e + TF[q * 3]],
          B = T[e + TF[q * 3 + 1]],
          C = T[e + TF[q * 3 + 2]];
        const ux = P[B] - P[A],
          uy = P[B + 1] - P[A + 1],
          uz = P[B + 2] - P[A + 2],
          vx = P[C] - P[A],
          vy = P[C + 1] - P[A + 1],
          vz = P[C + 2] - P[A + 2];
        G[q * 3] = (uy * vz - uz * vy) / 6;
        G[q * 3 + 1] = (uz * vx - ux * vz) / 6;
        G[q * 3 + 2] = (ux * vy - uy * vx) / 6;
      }
      const C = G[9] * (P[d] - P[a]) + G[10] * (P[d + 1] - P[a + 1]) + G[11] * (P[d + 2] - P[a + 2]) - this.restVol[t];
      let W = 0;
      for (let q = 0; q < 4; q++) W += im[T[e + q] / 3] * (G[q * 3] ** 2 + G[q * 3 + 1] ** 2 + G[q * 3 + 2] ** 2);
      if (W <= 0) continue;
      const lim = 0.25 * this.restVol[t],
        l = -Math.max(-lim, Math.min(lim, C)) / (W + this.vfix);
      for (let q = 0; q < 4; q++) {
        const o = T[e + q],
          s = l * im[o / 3];
        P[o] += G[q * 3] * s;
        P[o + 1] += G[q * 3 + 1] * s;
        P[o + 2] += G[q * 3 + 2] * s;
      }
    }
  }
  computeNormals(out = (this.normals ||= new Float32Array(this.n * 3))) {
    const P = this.pos,
      T = this.tris;
    out.fill(0);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3,
        b = T[t + 1] * 3,
        c = T[t + 2] * 3,
        ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (let q = 0; q < 3; q++) {
        const o = T[t + q] * 3;
        out[o] += x;
        out[o + 1] += y;
        out[o + 2] += z;
      }
    }
    for (let o = 0; o < out.length; o += 3) {
      const l = Math.hypot(out[o], out[o + 1], out[o + 2]) || 1;
      out[o] /= l;
      out[o + 1] /= l;
      out[o + 2] /= l;
    }
    return out;
  }
  bind(verts, stride = 3) {
    const nv = Math.floor(verts.length / stride),
      K = 4,
      I = new Int32Array(nv * K),
      W = new Float32Array(nv * K),
      R = this.rest,
      base = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) {
      for (let c = 0; c < 3; c++) base[v * 3 + c] = verts[v * stride + c];
      const best = [Infinity, Infinity, Infinity, Infinity];
      for (let i = 0; i < this.n; i++) {
        const d =
          (R[i * 3] - base[v * 3]) ** 2 + (R[i * 3 + 1] - base[v * 3 + 1]) ** 2 + (R[i * 3 + 2] - base[v * 3 + 2]) ** 2;
        if (d >= best[3]) continue;
        let q = 3;
        while (q > 0 && best[q - 1] > d) {
          best[q] = best[q - 1];
          I[v * K + q] = I[v * K + q - 1];
          q--;
        }
        best[q] = d;
        I[v * K + q] = i;
      }
      let s = 0;
      for (let q = 0; q < K; q++) {
        W[v * K + q] = 1 / (best[q] + 1e-6);
        s += W[v * K + q];
      }
      for (let q = 0; q < K; q++) W[v * K + q] /= s;
    }
    return (out = new Float32Array(nv * stride), src = this.pos, os = stride) => {
      for (let v = 0; v < nv; v++)
        for (let c = 0; c < 3; c++) {
          let x = base[v * 3 + c];
          for (let q = 0; q < K; q++) {
            const i = I[v * K + q] * 3 + c;
            x += W[v * K + q] * (src[i] - R[i]);
          }
          out[v * os + c] = x;
        }
      return out;
    };
  }
}
