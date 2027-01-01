//
import * as V from '../../../world/geo/vast.js';
import { SUN_DIR } from '../../../world/sun.js';
import { halfArray } from '../../util.js';
import { KNOBS, NK, NB, NU } from './params.js';
import { placeClouds } from './clouds.js';
import { buildMist } from './mist.js';
import { shelfMist } from './shelfmist.js';
import { findBodies, packBodies, D0, SEAT } from './depth.js';
import { makeSite, groundOf } from '../../../parts/cues/site.js';

//
export const MAP = { x0: -4800, z0: -7200, sx: 8400, sz: 9000, nx: 280, nz: 300 };

const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function vnoise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
}

function blur(a, nx, nz, r) {
  const t = new Float32Array(a.length),
    o = new Float32Array(a.length);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[j * nx + Math.min(nx - 1, Math.max(0, i + k))];
      t[j * nx + i] = s / (2 * r + 1);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[Math.min(nz - 1, Math.max(0, j + k)) * nx + i];
      o[j * nx + i] = s / (2 * r + 1);
    }
  return o;
}

export function buildMap(H) {
  const { x0, z0, sx, sz, nx, nz } = MAP,
    cx = sx / nx,
    cz = sz / nz,
    n = nx * nz;
  const G = new Float32Array(n),
    Sh = new Float32Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) G[j * nx + i] = H(x0 + (i + 0.5) * cx, z0 + (j + 0.5) * cz);
  //
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    ux = SUN_DIR[0] / hl,
    uz = SUN_DIR[2] / hl,
    rise = SUN_DIR[1] / hl;
  const major = Math.abs(ux) / cx > Math.abs(uz) / cz;
  const di = major ? Math.sign(ux) : ux / cx / (Math.abs(uz) / cz),
    dj = major ? uz / cz / (Math.abs(ux) / cx) : Math.sign(uz);
  const drop = Math.hypot(di * cx, dj * cz) * rise;
  const at = (fi, fj) => {
    const i = Math.floor(fi),
      j = Math.floor(fj),
      a = fi - i,
      b = fj - j;
    const g = (p, q) => (p < 0 || q < 0 || p >= nx || q >= nz ? -1e4 : Sh[q * nx + p]);
    const v00 = g(i, j),
      v10 = g(i + 1, j),
      v01 = g(i, j + 1),
      v11 = g(i + 1, j + 1);
    return (v00 * (1 - a) + v10 * a) * (1 - b) + (v01 * (1 - a) + v11 * a) * b;
  };
  const order = (n_, d) => (d > 0 ? (k) => n_ - 1 - k : (k) => k);
  if (major) {
    const I = order(nx, di);
    for (let a = 0; a < nx; a++) {
      const i = I(a);
      for (let j = 0; j < nz; j++) Sh[j * nx + i] = Math.max(G[j * nx + i], at(i + di, j + dj) - drop);
    }
  } else {
    const J = order(nz, dj);
    for (let a = 0; a < nz; a++) {
      const j = J(a);
      for (let i = 0; i < nx; i++) Sh[j * nx + i] = Math.max(G[j * nx + i], at(i + di, j + dj) - drop);
    }
  }
  //
  const lo = new Float32Array(n),
    R = 8;
  const tmp = new Float32Array(n);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = 1e9;
      for (let k = -R; k <= R; k += 2) m = Math.min(m, G[j * nx + Math.min(nx - 1, Math.max(0, i + k))]);
      tmp[j * nx + i] = m;
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let m = 1e9;
      for (let k = -R; k <= R; k += 2) m = Math.min(m, tmp[Math.min(nz - 1, Math.max(0, j + k)) * nx + i]);
      lo[j * nx + i] = m;
    }
  let F = blur(blur(lo, nx, nz, 10), nx, nz, 10);
  const out = new Float32Array(n * 4);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + (i + 0.5) * cx,
        z = z0 + (j + 0.5) * cz;
      const off = Math.max(0, Math.abs(x - V.valleyX(z)) - V.valleyHalf(z));
      const w = Math.exp(-off / 900);
      const f = Math.min(F[k], V.valleyY(z)) * w + Math.min(F[k], 500) * (1 - w);
      out[k * 4] = G[k];
      out[k * 4 + 1] = Sh[k];
      out[k * 4 + 2] = f;
      out[k * 4 + 3] = 0.65 * vnoise(x / 900 + 3, z / 900) + 0.35 * vnoise(x / 350, z / 350 + 9);
    }
  G.bodies = findBodies(H);
  return { out, G };
}

export function airBindings(dev, eng) {
  const ub = dev.createBuffer({ size: NU * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const tex = dev.createTexture({
    size: [MAP.nx, MAP.nz],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const U = new Float32Array(NU * 4);
  KNOBS.forEach(([, v], i) => (U[i] = v));
  U[0] = 0;
  U.set([MAP.x0, MAP.z0, 1 / MAP.sx, 1 / MAP.sz], NK * 4);
  dev.queue.writeBuffer(ub, 0, U);
  const tex2 = dev.createTexture({
    size: [MAP.nx, MAP.nz],
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  eng.xAir = { ub, tex, tex2, U, ready: false };
  return [
    { binding: 38, layout: { buffer: {} }, resource: { buffer: ub } },
    { binding: 39, layout: { texture: {} }, resource: tex.createView() },
    { binding: 40, layout: { texture: {} }, resource: tex2.createView() },
  ];
}

export function airInit(eng) {
  const X = eng.xAir;
  if (!X || eng.baking || V.VAST?.on === false) return null;
  const dev = eng.device,
    K = {};
  const flush = () => {
    KNOBS.forEach(([k], i) => (X.U[i] = K[k]));
    if (!X.ready) X.U[0] = 0;
    dev.queue.writeBuffer(X.ub, 0, X.U);
  };
  for (const [k, v] of KNOBS)
    eng.params.watch('air.' + k, v, (x) => {
      if (k === 'on' && eng.airFixed && x <= 0.5)
        console.warn('air.on is fixed for this load; reload with ?air.on=0 or ?airlive=1');
      K[k] = x;
      if (X.ready) flush();
    });
  X.K = K;
  X.setClouds = (list) => {
    X.clouds = list.slice(0, NB);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    X.clouds.forEach((b, i) => {
      X.U.set(
        [...b.c, b.dens, ...b.r, b.yaw || 0, b.seed ?? i * 0.37, b.soft || 1, b.lean || 0, b.trail || 0],
        (NK + 3 + i * 3) * 4,
      );
      const e = Math.max(b.r[0], b.r[2]) * 1.4;
      [e, b.r[1] * (1.4 + Math.abs(b.lean || 0)), e].forEach((q, k) => {
        lo[k] = Math.min(lo[k], b.c[k] - q);
        hi[k] = Math.max(hi[k], b.c[k] + q);
      });
    });
    X.U.set([...lo, X.clouds.length, ...hi, 0], (NK + 1) * 4);
    flush();
  };
  return {
    ready() {
      const T = eng.ctx?.terrain;
      if (!T?.heightAt) {
        if (eng.airFixed) console.warn('air: no terrain to place the valley air on; reload with ?airlive=1');
        return;
      }
      const t0 = performance.now();
      const swMap = () => {
        const m = buildMap(groundOf(T));
        dev.queue.writeTexture({ texture: X.tex }, halfArray(m.out), { bytesPerRow: MAP.nx * 8 }, [MAP.nx, MAP.nz]);
        X.G = m.G;
      };
      if (!X.swLater) swMap();
      X.S = makeSite(eng.ctx);
      X.setMist = (fn = buildMist, o) => {
        if (X.G.bodies) {
          packBodies(X.G.bodies, X.U, D0 * 4);
          dev.queue.writeBuffer(X.ub, 0, X.U);
        }
        const keep = (eng.ctx.cues?.falls || []).map((F) => [F.P[32].p[0], F.P[32].p[2], 260]);
        X.mist = shelfMist(fn(X.G, MAP, SEAT, vnoise, { keep, ...o }), X.G, MAP);
        dev.queue.writeTexture({ texture: X.tex2 }, halfArray(X.mist), { bytesPerRow: MAP.nx * 8 }, [MAP.nx, MAP.nz]);
      };
      if (X.swLater)
        X.swFirst = () => {
          swMap();
          X.setMist();
        };
      else X.setMist();
      X.ready = true;
      X.setClouds(placeClouds(eng.ctx));
      X.ms = performance.now() - t0;
    },
    dispose() {
      X.ub.destroy();
      X.tex.destroy();
      X.tex2.destroy();
    },
  };
}
