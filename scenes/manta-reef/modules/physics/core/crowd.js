import { createStrands, STRAND_MATERIALS } from './strands.js';
import { shapeDist, makeShape } from './collide.js';
import { waveNumber } from './flow.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (x) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
const now = () => (globalThis.performance ? performance.now() : Date.now());
const MAGIC = 0x31575243;
const PQ = 8192;
const RQ = 2048;
const ENV = 0.6;
const GWQ = 4096;
const FQ = 4096;
const RS = 16;

function hash(i, s) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s + 0x27d4eb2d, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function rngOf(seed) {
  let i = 0;
  return () => hash(i++, seed);
}

function ambientModel(env, flow) {
  const B = env?.bounds || flow?.world?.bounds || { min: [-15, -12, -15], max: [15, -4, 15] };
  let waves,
    U,
    z0,
    h,
    turb = [],
    turbAmp = 0,
    g = null;
  if (flow && Array.isArray(flow.waves) && flow.waves.every((w) => w.om !== undefined)) {
    waves = flow.waves.map((w) => ({ ...w }));
    U = [flow.Uc * flow.cdx, flow.cy || 0, flow.Uc * flow.cdz];
    z0 = flow.z0;
    h = flow.h;
    turb = flow.turb || [];
    turbAmp = flow.turbAmp || 0;
    g = flow.g || null;
  } else {
    const c = {
      current: [0.06, 0, 0],
      waves: [{ period: 8, amplitude: 0.2, heading: 0, phase: 0 }],
      ...(flow?.cfg || flow || {}),
    };
    z0 = c.bedY ?? B.min[1];
    h = c.depth ?? Math.max(1, (env?.surfaceY ?? 0) - z0);
    waves = (c.waves || []).map((w) => {
      const om = TAU / w.period,
        k = waveNumber(w.period, h);
      return {
        om,
        k,
        amp: (w.amplitude * om) / Math.sinh(k * h),
        cx: Math.cos(w.heading || 0),
        cz: Math.sin(w.heading || 0),
        ph: w.phase || 0,
        T: w.period,
      };
    });
    U = c.current || [0, 0, 0];
  }
  let dom = null;
  for (const w of waves) if (!dom || w.amp > dom.amp) dom = w;
  const Uc = Math.hypot(U[0], U[2]);
  let hx = dom ? dom.cx : Uc ? U[0] / Uc : 1,
    hz = dom ? dom.cz : Uc ? U[2] / Uc : 0;
  const slow = dom ? dom.k / dom.om : 1 / Math.sqrt(9.81 * h);
  const wAmp = waves.reduce((a, w) => a + w.amp * w.amp, 0);
  const wc = Uc * Uc + 0.5 * wAmp > 1e-12 ? (Uc * Uc) / (Uc * Uc + 0.5 * wAmp) : 0;
  return { waves, U, Uc, z0, h, turb, turbAmp, g, dom, hx, hz, slow, wc, B };
}

function gridAt(M, x, y, z, o) {
  const g = M.g;
  o[0] = 1;
  o[1] = 0;
  o[2] = 0;
  o[3] = 0;
  o[4] = 0;
  o[5] = 1;
  o[6] = M.U[0];
  o[7] = 0;
  o[8] = M.U[2];
  if (!g) return o;
  let fx = (x - g.ox) * g.inv - 0.5,
    fy = (y - g.oy) * g.inv - 0.5,
    fz = (z - g.oz) * g.inv - 0.5;
  if (!(fx > 0 && fz > 0 && fy < g.ny - 1 && fx < g.nx - 1 && fz < g.nz - 1)) return o;
  if (fy < 0) fy = 0;
  const i = fx | 0,
    j = fy | 0,
    k = fz | 0;
  fx -= i;
  fy -= j;
  fz -= k;
  const F = g.F,
    sy = g.nx * 10,
    sz = sy * g.ny,
    q0 = (i + g.nx * j + g.nx * g.ny * k) * 10;
  o.fill(0);
  for (let m = 0; m < 8; m++) {
    const w = (m & 1 ? fx : 1 - fx) * (m & 2 ? fy : 1 - fy) * (m & 4 ? fz : 1 - fz);
    const q = q0 + (m & 1) * 10 + (m & 2 ? sy : 0) + (m & 4 ? sz : 0);
    for (let a = 0; a < 9; a++) o[a] += w * F[q + a];
  }
  return o;
}

function siteFlow(M, R, t, o, turb = 1) {
  let ux = 0,
    uy = 0,
    uz = 0;
  const zz = clamp(R[1] - M.z0, 0, M.h),
    W = M.waves;
  for (let i = 0; i < W.length; i++) {
    const w = W[i],
      ps = w.om * t + w.ph - w.k * (R[0] * w.cx + R[2] * w.cz),
      e = Math.exp(w.k * zz);
    const c = w.amp * 0.5 * (e + 1 / e) * Math.cos(ps);
    ux += c * w.cx;
    uz += c * w.cz;
    uy -= w.amp * 0.5 * (e - 1 / e) * Math.sin(ps);
  }
  const al = ux * M.hx + uz * M.hz;
  uy += al * (R[3] || 0);
  ux += M.U[0];
  uy += M.U[1] + (R[4] || 0);
  uz += M.U[2];
  const ta = M.turbAmp * turb;
  if (ta > 0)
    for (let i = 0; i < M.turb.length; i++) {
      const m = M.turb[i],
        s = ta * m.a * Math.sin(m.kx * R[0] + m.ky * R[1] + m.kz * R[2] - m.om * t + m.ph);
      ux += s * m.dx;
      uy += s * m.dy;
      uz += s * m.dz;
    }
  o[0] = ux * M.hx + uz * M.hz;
  o[1] = uy;
  o[2] = -ux * M.hz + uz * M.hx;
  return o;
}

function rotBetween(a, b) {
  const cx = a[1] * b[2] - a[2] * b[1],
    cy = a[2] * b[0] - a[0] * b[2],
    cz = a[0] * b[1] - a[1] * b[0];
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (c < -0.9999) {
    const ax = Math.abs(a[0]) < 0.9 ? [0, a[2], -a[1]] : [a[2], 0, -a[0]],
      l = Math.hypot(...ax);
    const [x, y, z] = ax.map((v) => v / l);
    return [
      2 * x * x - 1,
      2 * x * y,
      2 * x * z,
      2 * x * y,
      2 * y * y - 1,
      2 * y * z,
      2 * x * z,
      2 * y * z,
      2 * z * z - 1,
    ];
  }
  const k = 1 / (1 + c);
  return [
    c + k * cx * cx,
    k * cx * cy - cz,
    k * cx * cz + cy,
    k * cx * cy + cz,
    c + k * cy * cy,
    k * cy * cz - cx,
    k * cx * cz - cy,
    k * cy * cz + cx,
    c + k * cz * cz,
  ];
}

const yawM = (th) => {
  const c = Math.cos(th),
    s = Math.sin(th);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
};
const mulM = (A, B) => {
  const C = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return C;
};

function cloneShape(s, part) {
  const c = s.kind !== undefined ? { ...s } : makeShape(s.user || part || s);
  c.user = s.user || part || s;
  c.c = [0, 0, 0];
  c.f = [0, 0, 1];
  c.u = [0, 1, 0];
  c.r = [1, 0, 0];
  c.v = [0, 0, 0];
  c.speed = 0;
  c.half = [c.hr, c.hu, c.hf];
  return c;
}
function setPose(s, A, Q, ih) {
  s.cx = s.c[0] = A[0];
  s.cy = s.c[1] = A[1];
  s.cz = s.c[2] = A[2];
  const fl = Math.hypot(A[3], A[4], A[5]) || 1;
  s.fx = s.f[0] = A[3] / fl;
  s.fy = s.f[1] = A[4] / fl;
  s.fz = s.f[2] = A[5] / fl;
  let rx = s.fy * A[8] - s.fz * A[7],
    ry = s.fz * A[6] - s.fx * A[8],
    rz = s.fx * A[7] - s.fy * A[6];
  const rl = Math.hypot(rx, ry, rz) || 1;
  s.rx = s.r[0] = rx / rl;
  s.ry = s.r[1] = ry / rl;
  s.rz = s.r[2] = rz / rl;
  s.ux = s.u[0] = s.ry * s.fz - s.rz * s.fy;
  s.uy = s.u[1] = s.rz * s.fx - s.rx * s.fz;
  s.uz = s.u[2] = s.rx * s.fy - s.ry * s.fx;
  s.v[0] = (A[0] - Q[0]) * ih;
  s.v[1] = (A[1] - Q[1]) * ih;
  s.v[2] = (A[2] - Q[2]) * ih;
  s.speed = Math.hypot(s.v[0], s.v[1], s.v[2]);
}

function octEnc(x, y, z, o, q) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / l,
    b = z / l;
  if (y < 0) {
    const aa = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1);
    b = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1);
    a = aa;
  }
  o[q] = Math.round(a * 32767);
  o[q + 1] = Math.round(b * 32767);
}
function octDec(A, B) {
  let x = A / 32767,
    z = B / 32767;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const xx = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1);
    z = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = xx;
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
const quantiles = (arr, n) => {
  const s = Float64Array.from(arr).sort();
  const r = [];
  for (let i = 0; i < n; i++) r.push(s[Math.min(s.length - 1, Math.floor(((i + 0.5) / n) * s.length))]);
  return r;
};
const pct = (s, p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];

function baseMaterial(m) {
  const base =
    typeof m === 'string'
      ? STRAND_MATERIALS[m]
      : m?.preset
        ? STRAND_MATERIALS[m.preset]
        : m
          ? { diameter: 0.01, cauchy: 20, taper: 1 }
          : STRAND_MATERIALS.tentacle;
  if (!base) throw new Error('unknown strand material ' + m);
  return { ...base, ...(typeof m === 'object' && m ? m : {}) };
}

export function createCrowd(env = {}, flow = null, opts = {}) {
  env = env || {};
  opts = opts || {};
  const seed = (opts.seed ?? env.seed ?? 1) | 0;
  const specs = [],
    handles = [];
  let nInst = 0,
    nNodes = 0;
  let D = null;
  let R,
    PM,
    P,
    protoBase,
    W,
    GW,
    RQ16,
    out,
    cpuMask,
    buildMs = {},
    counts = {};
  let lastT = NaN;
  function addCrowd(spec) {
    if (D) throw new Error('addCrowd after finalize');
    const roots = spec.roots || [];
    const mat = baseMaterial(spec.material);
    const seg = Math.max(1, Math.round(spec.segments ?? 4));
    const h = {
      first: nNodes,
      count: roots.length,
      nodes: seg + 1,
      instances: roots.length,
      protos: 0,
      index: nInst,
      protoFirst: 0,
      group: specs.length,
    };
    h.cpu = spec.cpu ?? opts.cpu ?? true;
    Object.defineProperty(h, 'gpu', { value: () => gpu(h), enumerable: false });
    specs.push({ spec, mat, seg, roots, h });
    handles.push(h);
    nInst += roots.length;
    nNodes += roots.length * (seg + 1);
    return h;
  }
  function finalize(fo = {}) {
    if (opts.baked || fo.baked) return load(fo.baked || opts.baked);
    const T0 = now();
    const movers = fo.movers ?? opts.movers ?? [];
    const duration = fo.duration ?? env.duration ?? 16;
    const hz = Math.max(1, Math.round(fo.recordHz ?? opts.recordHz ?? fo.rate ?? opts.rate ?? 10));
    const simHz = Math.max(20, Math.round(opts.simHz ?? 30));
    const sub = Math.max(1, Math.round(simHz / hz));
    const M = ambientModel(env, flow);
    const heading = Math.atan2(M.hz, M.hx),
      gainPh = opts.phaseGain ?? 1;
    const maxDelay = opts.maxDelay ?? 8;
    const turbK = opts.turbulence ?? 0.6;
    const g9 = new Float64Array(9);
    const N = nInst,
      pos = new Float64Array(N * 3),
      dir = new Float64Array(N * 3),
      len = new Float64Array(N);
    const expo = new Float64Array(N),
      yaw = new Float64Array(N),
      delay = new Float64Array(N),
      cdir = new Float64Array(N * 3);
    for (const G of specs)
      for (let j = 0; j < G.roots.length; j++) {
        const r = G.roots[j],
          i = G.h.index + j,
          o = i * 3;
        let p = r.p || r.position,
          d = r.dir || [0, 1, 0],
          L = r.length;
        if (!p && r.points) {
          p = r.points[0];
          const e = r.points[r.points.length - 1];
          d = [e[0] - p[0], e[1] - p[1], e[2] - p[2]];
          L = L ?? Math.hypot(...d);
        }
        L = L > 0 ? L : 0.2;
        const dl = Math.hypot(d[0], d[1], d[2]) || 1;
        pos[o] = p[0];
        pos[o + 1] = p[1];
        pos[o + 2] = p[2];
        len[i] = L;
        dir[o] = d[0] / dl;
        dir[o + 1] = d[1] / dl;
        dir[o + 2] = d[2] / dl;
      }
    let dMin = Infinity,
      dMax = -Infinity,
      lMax = 1e-6;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const G of specs) {
      const n = G.roots.length,
        b = G.h.index;
      if (!n) {
        G.ref = [0, M.z0, 0, 0, 0];
        continue;
      }
      let cx = 0,
        cy = 0,
        cz = 0,
        lean = 0,
        cu = 0;
      const prof = (y) => (M.dom ? Math.cosh(M.dom.k * clamp(y - M.z0, 0, M.h)) : 1);
      for (let i = b; i < b + n; i++) {
        cx += pos[i * 3] + 0.7 * len[i] * dir[i * 3];
        cy += pos[i * 3 + 1] + 0.7 * len[i] * dir[i * 3 + 1];
        cz += pos[i * 3 + 2] + 0.7 * len[i] * dir[i * 3 + 2];
      }
      cx /= n;
      cy /= n;
      cz /= n;
      const pr = prof(cy);
      for (let i = b; i < b + n; i++) {
        const o = i * 3,
          L = len[i];
        lMax = Math.max(lMax, L);
        for (let a = 0; a < 3; a++) {
          const v = pos[o + a];
          if (v < lo[a]) lo[a] = v;
          if (v > hi[a]) hi[a] = v;
        }
        const x = pos[o] + 0.7 * L * dir[o],
          y = pos[o + 1] + 0.7 * L * dir[o + 1],
          z = pos[o + 2] + 0.7 * L * dir[o + 2];
        let ew = 1,
          ec = 1,
          th = 0;
        if (M.g) {
          gridAt(M, x, y, z, g9);
          const vx = M.hx * g9[0] + M.hz * g9[3],
            vy = M.hx * g9[1] + M.hz * g9[4],
            vz = M.hx * g9[2] + M.hz * g9[5];
          ew = Math.hypot(vx, vz);
          ec = M.Uc > 0 ? Math.hypot(g9[6], g9[8]) / M.Uc : 1;
          if (M.dom && ew > 0.05) th = Math.atan2(M.hx * vz - M.hz * vx, M.hx * vx + M.hz * vz);
          else if (!M.dom && ec > 0.05) th = Math.atan2(M.hx * g9[8] - M.hz * g9[6], M.hx * g9[6] + M.hz * g9[8]);
          th = clamp(th, -1.3, 1.3);
          lean += clamp(vy / Math.max(ew, 0.2), -1.5, 1.5);
          cu += g9[7];
        }
        const kk = prof(y) / pr;
        ew *= kk;
        expo[i] = (M.wc * ec + (1 - M.wc) * ew) * (G.roots[i - b].exposure ?? 1);
        yaw[i] = heading + th;
        const c = Math.cos(yaw[i]),
          s = Math.sin(yaw[i]);
        cdir[o] = c * dir[o] + s * dir[o + 2];
        cdir[o + 1] = dir[o + 1];
        cdir[o + 2] = -s * dir[o] + c * dir[o + 2];
        delay[i] =
          ((x - cx) * M.hx + (z - cz) * M.hz) * M.slow * gainPh +
          (G.spec.jitter ?? opts.jitter ?? 0.04) * (2 * hash(i, seed + 11) - 1);
        if (delay[i] < dMin) dMin = delay[i];
        if (delay[i] > dMax) dMax = delay[i];
      }
      G.ref = [cx, cy, cz, lean / n, cu / n];
    }
    if (!N) {
      dMin = dMax = 0;
      lo.fill(0);
      hi.fill(0);
    }
    for (let i = 0; i < N; i++) delay[i] = clamp(delay[i], -maxDelay, maxDelay);
    dMin = clamp(dMin, -maxDelay, maxDelay);
    dMax = clamp(dMax, -maxDelay, maxDelay);
    const rscale = [0, 1, 2].map((a) => Math.max(1e-9, (hi[a] - lo[a]) / 65535));
    const dscale = Math.max(1e-6, Math.max(Math.abs(dMin), Math.abs(dMax)) / 32000),
      lscale = lMax / 65535;
    const C = {
      root: new Uint16Array(N * 3),
      dir: new Int16Array(N * 2),
      len: new Uint16Array(N),
      delay: new Int16Array(N),
      yaw: new Uint8Array(N),
      blend: new Uint8Array(N),
      proto: new Uint16Array(N),
    };
    for (let i = 0; i < N; i++) {
      const o = i * 3;
      for (let a = 0; a < 3; a++) C.root[a * N + i] = Math.round((pos[o + a] - lo[a]) / rscale[a]);
      octEnc(dir[o], dir[o + 1], dir[o + 2], C.dir, i * 2);
      C.len[i] = Math.max(1, Math.round(len[i] / lscale));
      C.delay[i] = Math.round(delay[i] / dscale);
      C.yaw[i] = Math.round((yaw[i] / TAU) * 256) & 255;
      yaw[i] = (C.yaw[i] / 256) * TAU;
      const c = Math.cos(yaw[i]),
        s = Math.sin(yaw[i]);
      cdir[o] = c * dir[o] + s * dir[o + 2];
      cdir[o + 2] = -s * dir[o] + c * dir[o + 2];
    }
    const protos = [];
    const tA = -Math.ceil(dMax * hz),
      tB = Math.ceil((duration - dMin) * hz);
    const f0 = tA,
      frames = tB - tA + 2;
    for (const G of specs) {
      const n = G.roots.length,
        b = G.h.index;
      G.h.protoFirst = protos.length;
      if (!n) continue;
      let mx = 0,
        my = 0,
        mz = 0;
      for (let i = b; i < b + n; i++) {
        mx += cdir[i * 3];
        my += cdir[i * 3 + 1];
        mz += cdir[i * 3 + 2];
      }
      const ml = Math.hypot(mx, my, mz) || 1;
      const mean = [mx / ml, my / ml, mz / ml];
      let spread = 0;
      for (let i = b; i < b + n; i++)
        spread += 1 - (cdir[i * 3] * mean[0] + cdir[i * 3 + 1] * mean[1] + cdir[i * 3 + 2] * mean[2]);
      spread /= n;
      const cls = new Uint8Array(n);
      let centers = [mean];
      if (spread > 0.03 || ml < 0.97 * n) {
        const kO = Math.min(n, opts.dirClasses ?? 6);
        centers = [];
        const ia = new Array(kO);
        for (let k = 0; k < kO; k++) {
          let best = b,
            bd = -1;
          const st = Math.max(1, Math.floor(n / 400));
          for (let i = b; i < b + n; i += st) {
            let dd = 9;
            for (const c of centers)
              dd = Math.min(dd, 1 - (cdir[i * 3] * c[0] + cdir[i * 3 + 1] * c[1] + cdir[i * 3 + 2] * c[2]));
            if (dd > bd) {
              bd = dd;
              best = i;
            }
          }
          ia[k] = best;
          centers.push([cdir[best * 3], cdir[best * 3 + 1], cdir[best * 3 + 2]]);
        }
        for (let it = 0; it < 4; it++) {
          const acc = centers.map(() => [0, 0, 0]);
          for (let i = b; i < b + n; i++) {
            let bk = 0,
              bv = -9;
            for (let k = 0; k < centers.length; k++) {
              const c = centers[k],
                v = cdir[i * 3] * c[0] + cdir[i * 3 + 1] * c[1] + cdir[i * 3 + 2] * c[2];
              if (v > bv) {
                bv = v;
                bk = k;
              }
            }
            cls[i - b] = bk;
            acc[bk][0] += cdir[i * 3];
            acc[bk][1] += cdir[i * 3 + 1];
            acc[bk][2] += cdir[i * 3 + 2];
          }
          if (it < 3)
            centers = acc.map((c, k) => {
              const l = Math.hypot(...c);
              return l > 1e-9 ? c.map((v) => v / l) : centers[k];
            });
        }
      }
      const Ls = Float64Array.from(len.subarray(b, b + n)).sort(),
        Es = Float64Array.from(expo.subarray(b, b + n)).sort();
      const lr = Math.log(pct(Ls, 0.95) / pct(Ls, 0.05) + 1e-12);
      const nL = clamp(
        1 + Math.round(lr / (G.mat.stiffness !== undefined ? 0.25 : 0.35)),
        1,
        centers.length > 1 ? 2 : (opts.lengthClasses ?? 3),
      );
      const lev = quantiles(Ls, nL);
      const e0 = pct(Es, 0.04),
        e1 = pct(Es, 0.97);
      let E;
      if (e1 - e0 < 0.12) E = [pct(Es, 0.5)];
      else {
        const nE = clamp(2 + Math.floor((e1 - e0) / 0.45), 2, centers.length > 1 ? 2 : (opts.exposureClasses ?? 3));
        E = [];
        for (let k = 0; k < nE; k++) E.push(Math.max(0.05, e0 + ((e1 - e0) * k) / (nE - 1)));
      }
      const radii = G.roots.filter((r) => r.radius).map((r) => r.radius);
      const radius = radii.length ? quantiles(radii, 1)[0] : undefined;
      const start = protos.length,
        nE = E.length;
      const nrm = G.spec.normal || G.roots.find((r) => r.normal)?.normal;
      let cn = nrm
        ? [M.hx * nrm[0] + M.hz * nrm[2], nrm[1], -M.hz * nrm[0] + M.hx * nrm[2]]
        : G.mat.planar
          ? [M.hx, 0, -M.hz]
          : undefined;
      for (const c of centers)
        for (const L of lev)
          for (let k = 0; k < nE; k++)
            protos.push({
              g: G.h.group,
              seg: G.seg,
              L,
              e: E[k],
              d: c.map((v) => +v.toFixed(6)),
              radius,
              normal: cn,
              pair: k < nE - 1,
            });
      G.h.protos = protos.length - start;
      const vary =
        G.spec.variation ?? opts.variation ?? (typeof G.spec.material === 'string' || !G.spec.material ? 0.08 : 0);
      for (let i = b; i < b + n; i++) {
        let li = 0;
        for (let k = 1; k < nL; k++)
          if (Math.abs(Math.log(len[i] / lev[k])) < Math.abs(Math.log(len[i] / lev[li]))) li = k;
        const e = expo[i] * (1 + vary * (2 * hash(i, seed + 5) - 1));
        let k = 0;
        while (k < nE - 2 && e > E[k + 1]) k++;
        C.proto[i] = start + (cls[i - b] * nL + li) * nE + k;
        C.blend[i] = nE > 1 ? Math.round(255 * clamp((e - E[k]) / (E[k + 1] - E[k]), 0, 1)) : 0;
      }
    }
    const T1 = now();
    buildMs.analyse = T1 - T0;
    let plen = 0;
    const pb = protos.map((p) => {
      const v = plen;
      plen += p.seg * 3 * frames;
      return v;
    });
    const PQ16 = new Int16Array(plen);
    if (protos.length) {
      const spacing = 8 * lMax + 4,
        F = new Float64Array(protos.length * 3);
      let t = f0 / hz - (opts.warmup ?? 6);
      const gF = specs.map(() => [0, 0, 0]);
      const upd = (tt) => {
        specs.forEach((G, gi) => siteFlow(M, G.ref, tt, gF[gi], turbK));
        for (let p = 0; p < protos.length; p++) {
          const f = gF[protos[p].g],
            e = protos[p].e;
          F[p * 3] = f[0] * e;
          F[p * 3 + 1] = f[1] * e;
          F[p * 3 + 2] = f[2] * e;
        }
      };
      const pe = {
        dt: 1 / (hz * sub),
        seed,
        rng: rngOf(seed),
        movers: [],
        strandFlowEvery: 2,
        stat: { near: () => ({ any: false }) },
        baseFlow: (x, y, z, o) => {
          const p = Math.round(x / spacing) * 3;
          o[0] = F[p];
          o[1] = F[p + 1];
          o[2] = F[p + 2];
          return o;
        },
        disturb: () => false,
        time: t,
      };
      upd(t);
      const S = createStrands(pe),
        so = {};
      const infos = protos.map((p, i) => {
        const G = specs[p.g];
        const x = i * spacing;
        const h = S.addStrands({
          material: G.spec.material,
          segments: p.seg,
          variation: 0,
          roots: [
            {
              points: [
                [x, 0, 0],
                [x + p.d[0] * p.L, p.d[1] * p.L, p.d[2] * p.L],
              ],
              radius: p.radius,
              normal: p.normal,
            },
          ],
        });
        return S.info(h, 0);
      });
      S.finalize(so);
      const dt = 1 / (hz * sub),
        s0 = f0 * sub - Math.round((opts.warmup ?? 6) / dt),
        s1 = (f0 + frames - 1) * sub;
      const rec = (f) => {
        for (let p = 0; p < protos.length; p++) {
          const I = infos[p],
            n3 = I.n * 3,
            q = pb[p] + f * n3,
            k = PQ / I.L;
          for (let a = 0; a < n3; a++) PQ16[q + a] = Math.round((I.x[3 + a] - I.x[a % 3]) * k);
        }
      };
      for (let s = s0 + 1; s <= s1; s++) {
        t = s * dt;
        pe.time = t;
        upd(t);
        S.step(t, dt);
        if (s >= f0 * sub && s % sub === 0) rec(s / sub - f0);
      }
      infos.forEach((I, p) => {
        protos[p].fn = +I.fn.toFixed(4);
      });
    }
    const T2 = now();
    buildMs.protos = T2 - T1;
    D = {
      head: {
        v: 2,
        duration,
        hz,
        f0,
        frames,
        N,
        lo,
        rscale,
        dscale,
        lscale,
        groups: specs.map((G) => ({
          first: G.h.first,
          count: G.h.count,
          nodes: G.h.nodes,
          index: G.h.index,
          protoFirst: G.h.protoFirst,
          protos: G.h.protos,
          cpu: G.h.cpu,
        })),
        protos: protos.map((p) => ({ d: p.d, pair: p.pair ? 1 : 0 })),
      },
      C,
      PQ16,
      W: new Int32Array(0),
      GW: new Int16Array(0),
      RQ16: new Int16Array(0),
    };
    expand();
    bakeReactive({
      maxOverride: fo.maxReactive,
      movers,
      duration,
      hz,
      sub,
      M,
      protos,
      expo,
      delay,
      yaw,
      pos,
      dir,
      len,
      turbK,
    });
    buildMs.reactive = now() - T2;
    buildMs.total = now() - T0;
    finish();
    return api;
  }
  function bakeReactive({ maxOverride, movers, duration, hz, sub, M, protos, expo, delay, yaw, pos, dir, len, turbK }) {
    const maxR = maxOverride ?? opts.maxReactive ?? 400;
    counts = { candidates: 0, reactive: 0, shared: 0, windows: 0 };
    const parts = [];
    for (const m of movers) {
      if (!m || !m.hist || !m.shapes) continue;
      m.shapes.forEach((s, p) => {
        const user = s.user || m.parts?.[p] || s,
          c = cloneShape(s, user);
        const solid = s.contact !== false && user.contact !== false,
          wet = (m.wake ?? 1) > 0 && user.flow !== 'none';
        if (!solid && !wet) return;
        const size = c.kind === 0 ? c.hr : c.shape === 'wing' ? Math.max(c.hr, c.hf) : Math.cbrt(c.hr * c.hu * c.hf);
        const reach = clamp(
          wet ? (c.shape === 'wing' ? 1.6 * size : 1.8 * size) * Math.sqrt(m.wake ?? 1) : 0.02,
          0.02,
          opts.maxReach ?? 0.9,
        );
        parts.push({ m, mi: movers.indexOf(m), p, s: c, solid, wet, reach, size });
      });
    }
    const solids = parts
      .filter((q) => q.solid)
      .map((q, i) => {
        q.s.id = i;
        return q.s;
      });
    const grp = new Int32Array(nInst);
    for (const G of specs) grp.fill(G.h.group, G.h.index, G.h.index + G.roots.length);
    const elig = [];
    for (const G of specs)
      if ((G.spec.reactive ?? opts.reactive ?? true) !== false)
        for (let j = 0; j < G.roots.length; j++) elig.push(G.h.index + j);
    if (!parts.length || !elig.length || maxR <= 0) return;
    const ctr = new Float64Array(nInst * 3);
    let lmax = 0;
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const i of elig) {
      const o = i * 3;
      for (let a = 0; a < 3; a++) ctr[o + a] = pos[o + a] + 0.6 * len[i] * dir[o + a];
      lmax = Math.max(lmax, len[i]);
      x0 = Math.min(x0, ctr[o]);
      x1 = Math.max(x1, ctr[o]);
      z0 = Math.min(z0, ctr[o + 2]);
      z1 = Math.max(z1, ctr[o + 2]);
      y0 = Math.min(y0, ctr[o + 1]);
      y1 = Math.max(y1, ctr[o + 1]);
    }
    const cell = Math.max(0.5, Math.max(x1 - x0, z1 - z0) / 256),
      nx = Math.floor((x1 - x0) / cell) + 1,
      nz = Math.floor((z1 - z0) / cell) + 1;
    const head = new Int32Array(nx * nz + 1),
      list = new Int32Array(elig.length),
      cid = new Int32Array(nInst);
    for (const i of elig) {
      const c = Math.floor((ctr[i * 3] - x0) / cell) + nx * Math.floor((ctr[i * 3 + 2] - z0) / cell);
      cid[i] = c;
      head[c + 1]++;
    }
    for (let c = 0; c < nx * nz; c++) head[c + 1] += head[c];
    const fill = head.slice(0, nx * nz);
    for (const i of elig) list[fill[cid[i]]++] = i;
    const scan = 1 / (opts.scanHz ?? 8),
      A = new Float64Array(9),
      Q = new Float64Array(9);
    const lead = opts.lead ?? 0.8,
      tail = opts.tail ?? 3.0;
    const cand = new Map();
    const useField =
      flow &&
      typeof flow.at === 'function' &&
      typeof flow.disturb === 'function' &&
      opts.disturb !== 'analytic' &&
      flow.bn;
    const tSave = flow?.t;
    for (let si = 0, ns = Math.ceil((duration + tail) / scan); si <= ns; si++) {
      const t = -tail + si * scan;
      for (const q of parts) {
        q.m.hist(q.p, t, A);
        q.m.hist(q.p, t - scan, Q);
        const s = q.s,
          rr = s.bound + q.reach + 0.6 * lmax;
        if (A[0] + rr < x0 || A[0] - rr > x1 || A[2] + rr < z0 || A[2] - rr > z1 || A[1] + rr < y0 || A[1] - rr > y1)
          continue;
        setPose(s, A, Q, 1 / scan);
        const sp = Math.min(s.speed, 3),
          sw = s.speed > 20 ? 0 : s.speed * scan * 0.5;
        if (q.wet && !q.solid && sp < 0.02) continue;
        const ia = Math.max(0, Math.floor((s.cx - rr - x0) / cell)),
          ib = Math.min(nx - 1, Math.floor((s.cx + rr - x0) / cell));
        const ka = Math.max(0, Math.floor((s.cz - rr - z0) / cell)),
          kb = Math.min(nz - 1, Math.floor((s.cz + rr - z0) / cell));
        const wake = s.shape === 'wing' ? 1.5 : 0.5;
        for (let k = ka; k <= kb; k++)
          for (let c = ia + nx * k; c <= ib + nx * k; c++)
            for (let m = head[c]; m < head[c + 1]; m++) {
              const i = list[m],
                o = i * 3,
                dx = ctr[o] - s.cx,
                dy = ctr[o + 1] - s.cy,
                dz = ctr[o + 2] - s.cz,
                lim = s.bound + q.reach + 0.4 * len[i] + sw;
              if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
              let dd = shapeDist(s, ctr[o], ctr[o + 1], ctr[o + 2], null) - 0.4 * len[i];
              if (dd > q.reach + Math.min(sw, 0.5 * q.reach + 0.05)) continue;
              if (sp < 0.03 && dd > 0) continue;
              const w = (1 - clamp(dd / q.reach, 0, 1)) * (0.3 + Math.min(sp, 2)) * (dd <= 0 && q.solid ? 4 : 1);
              if (w <= 0) continue;
              let C = cand.get(i);
              if (!C) cand.set(i, (C = { i, merit: 0, peak: 0, iv: [] }));
              C.merit += w * scan;
              if (w > C.peak) C.peak = w;
              let L = C.iv[C.iv.length - 1];
              if (L && t - L[1] < lead + tail + wake) {
                if (t + wake > L[1]) L[1] = t + wake;
              } else
                C.iv.push((L = { 0: t, 1: t + wake, sw: 0, st: 0, vx: 0, vy: 0, vz: 0, prox: 0, best: 0, mi: q.mi }));
              const near01 = 1 - clamp(dd / q.reach, 0, 1),
                w2 = near01 * (0.3 + Math.min(sp, 2));
              if (w2 > 0 && s.speed < 20) {
                L.sw += w2;
                L.st += w2 * t;
                L.vx += w2 * s.v[0];
                L.vy += w2 * s.v[1];
                L.vz += w2 * s.v[2];
                if (near01 > L.prox) L.prox = near01;
                if (w2 > L.best) {
                  L.best = w2;
                  L.mi = q.mi;
                }
              }
            }
      }
    }
    counts.candidates = cand.size;
    const all = [...cand.values()].sort((a, b) => a.i - b.i);
    const budget = opts.reactiveBudget ?? 1.1e6;
    const lastF = Math.ceil(duration * hz);
    let totalCost = 0,
      nCand = 0;
    for (const c of all) {
      c.G = specs[grp[c.i]];
      c.rank = c.peak + 0.5 * Math.min(c.merit, 4);
      c.w = [];
      c.cost = 0;
      const rec = clamp(tail * clamp(0.8 / (protos[D.C.proto[c.i]].fn + 0.4), 0.7, 1.4), 1.5, 4.5);
      for (const e of c.iv) {
        const A0 = Math.floor((e[0] - lead) * hz),
          B0 = Math.ceil((e[1] + rec) * hz);
        if (B0 <= 0 || A0 >= lastF) continue;
        const L = c.w[c.w.length - 1];
        if (L && A0 <= L.b) {
          L.b = Math.max(L.b, B0);
          L.e.sw += e.sw;
          L.e.st += e.st;
          L.e.vx += e.vx;
          L.e.vy += e.vy;
          L.e.vz += e.vz;
          L.e.prox = Math.max(L.e.prox, e.prox);
          if (e.best > L.e.best) {
            L.e.best = e.best;
            L.e.mi = e.mi;
          }
        } else c.w.push({ i: c.i, a: A0, b: B0, fa: Math.max(0, A0), fb: Math.min(lastF, B0), c, G: c.G, e });
      }
      for (const w of c.w) {
        const sw = w.e.sw || 1;
        w.tc = w.e.sw ? w.e.st / sw : (w.a + w.b) / 2 / hz;
        w.v = [w.e.vx / sw, w.e.vy / sw, w.e.vz / sw];
        w.prox = w.e.prox;
        w.mi = w.e.mi;
        w.e = null;
        c.cost += (w.b - w.a + 1) * c.G.seg * 8;
      }
      c.iv = null;
      if (c.w.length) {
        nCand++;
        const clipped = c.w.reduce((a, w) => a + (w.fb - w.fa + 1) * c.G.seg * 8, 0);
        c.clipped = clipped;
        totalCost += clipped;
      }
    }
    const live = all.filter((c) => c.w.length);
    const share = opts.shareReactive !== false && (nCand > maxR || totalCost > budget);
    let ranked,
      fullCost = 0,
      spacingUsed = 0;
    if (share) {
      for (const c of live) fullCost += c.cost;
      const target = Math.max(1, Math.min(maxR, Math.floor(budget / (fullCost / nCand))));
      let spacing = Math.sqrt(Math.max(1e-4, (x1 - x0) * (z1 - z0)) / elig.length) * Math.sqrt(nCand / target);
      const binOf = (c, sp) => {
        const o = c.i * 3;
        return (
          c.G.h.group * 1e12 +
          Math.round(ctr[o + 1] / (2 * sp)) * 1e8 +
          Math.floor(ctr[o + 2] / sp + 5000) * 1e4 +
          Math.floor(ctr[o] / sp + 5000)
        );
      };
      const nb = (sp) => new Set(live.map((c) => binOf(c, sp))).size;
      let lo = spacing * 0.05,
        hi = spacing * 8;
      for (let it = 0; it < 10; it++) {
        spacing = Math.sqrt(lo * hi);
        if (nb(spacing) > target) lo = spacing;
        else hi = spacing;
      }
      spacing = hi;
      const bins = new Map();
      for (const c of live) {
        const k = binOf(c, spacing);
        const b = bins.get(k);
        if (b) b.push(c);
        else bins.set(k, [c]);
      }
      ranked = [];
      const rest = [];
      for (const b of bins.values()) {
        let mx = 0,
          my = 0,
          mz = 0,
          mr = 0;
        for (const c of b) {
          mx += ctr[c.i * 3];
          my += ctr[c.i * 3 + 1];
          mz += ctr[c.i * 3 + 2];
          mr += c.rank;
        }
        const k = 1 / b.length;
        mx *= k;
        my *= k;
        mz *= k;
        mr *= k;
        let best = null,
          bv = Infinity;
        for (const c of b) {
          const o = c.i * 3,
            v = Math.hypot(ctr[o] - mx, ctr[o + 1] - my, ctr[o + 2] - mz) / spacing - (0.4 * c.rank) / (mr + 1e-9);
          if (v < bv) {
            bv = v;
            best = c;
          }
        }
        ranked.push(best);
        for (const c of b) if (c !== best) rest.push(c);
      }
      ranked.sort((a, b) => hash(a.i, seed + 3) - hash(b.i, seed + 3));
      rest.sort((a, b) => hash(a.i, seed + 3) - hash(b.i, seed + 3));
      ranked = ranked.concat(rest.slice(0, Math.max(0, maxR - ranked.length)));
      for (const c of live)
        for (const w of c.w) {
          w.fa = w.a;
          w.fb = w.b;
        }
      spacingUsed = spacing;
    } else {
      const thin = all.length > maxR;
      for (const c of live) if (thin) c.rank *= 0.6 + 0.8 * hash(c.i, seed + 3);
      ranked = live.slice().sort((a, b) => b.rank - a.rank || a.i - b.i);
    }
    const wins = [];
    let used = 0,
      nsel = 0;
    for (const c of ranked) {
      if (nsel >= maxR) break;
      const cost = share ? c.cost : c.clipped;
      if (used + cost > budget) {
        if (used > 0.8 * budget) break;
        continue;
      }
      used += cost;
      nsel++;
      c.rep = true;
      for (const w of c.w) wins.push(w);
    }
    if (!wins.length) return;
    wins.sort((u, v) => u.a - v.a || u.i - v.i);
    const dt = 1 / (hz * sub),
      pre = Math.round((opts.preroll ?? 1.0) * hz),
      fin = Math.max(1, Math.round(lead * 0.8 * hz));
    const realStat = env?.stat && typeof env.stat.near === 'function' && opts.collideStatic !== false;
    const distA = (x, y, z, o) => {
      for (const q of parts) {
        if (!q.wet) continue;
        const s = q.s;
        if (s.speed > 10) continue;
        const H = s.bound + 2 * q.reach,
          dx = x - s.cx,
          dy = y - s.cy,
          dz = z - s.cz,
          d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > H * H) continue;
        const dd = Math.max(0, shapeDist(s, x, y, z, null)),
          r = dd / (2 * q.reach + 1e-6);
        if (r >= 1) continue;
        const k = 0.35 * (q.m.wake ?? 1) * (1 - r) * (1 - r) * (s.shape === 'wing' ? 0.4 : 1);
        o[0] += k * s.v[0];
        o[1] += k * s.v[1];
        o[2] += k * s.v[2];
      }
      return true;
    };
    const place = (t, q) => {
      q.m.hist(q.p, t, A);
      q.m.hist(q.p, t - dt, Q);
      setPose(q.s, A, Q, 1 / dt);
    };
    const fieldMode = opts.reactiveAmbient === 'field' && flow?.base;
    const tmpB = new Float32Array(Math.max(...specs.map((G) => G.seg + 1)) * 4);
    const setTime = (t) => {
      if (useField) flow.at(t);
      else if (fieldMode && flow.setClock) flow.setClock(t);
      for (const q of parts) place(t, q);
    };
    function start(w, s) {
      const i = w.i,
        G = w.G,
        n = G.seg,
        e = expo[i],
        th = yaw[i],
        cs = Math.cos(th),
        sn = Math.sin(th),
        dl = delay[i];
      const u = [0, 0, 0],
        r = G.roots[i - G.h.index],
        t = s * dt;
      const E = {
        dt,
        seed,
        rng: rngOf(seed * 31 + i),
        movers: solids,
        strandFlowEvery: 2,
        time: t,
        stat: realStat ? env.stat : { near: () => ({ any: false }) },
        sdf: env.sdf,
        sdfNormal: env.sdfNormal,
        baseFlow: fieldMode
          ? (x, y, z, out) => flow.base(x, y, z, out)
          : (x, y, z, out) => {
              siteFlow(M, G.ref, E.time - dl, u, turbK);
              out[0] = e * (cs * u[0] - sn * u[2]);
              out[1] = e * u[1];
              out[2] = e * (sn * u[0] + cs * u[2]);
              return out;
            },
        disturb: useField ? (x, y, z, out) => flow.disturb(x, y, z, out) : distA,
      };
      const p = [R[i * RS], R[i * RS + 1], R[i * RS + 2]],
        dd = octDec(D.C.dir[i * 2], D.C.dir[i * 2 + 1]);
      const Lq = D.C.len[i] * D.head.lscale;
      const S = createStrands(E);
      const h = S.addStrands({
        material: G.spec.material,
        segments: n,
        variation: 0,
        roots: [
          {
            points: [p, [p[0] + dd[0] * Lq, p[1] + dd[1] * Lq, p[2] + dd[2] * Lq]],
            radius: r.radius,
            normal: r.normal || G.spec.normal,
          },
        ],
      });
      S.finalize({});
      const I = S.info(h, 0);
      base(i, t, tmpB, 0);
      for (let k = 0; k < n; k++) {
        let a = tmpB[k * 4 + 4] - tmpB[k * 4],
          b = tmpB[k * 4 + 5] - tmpB[k * 4 + 1],
          c = tmpB[k * 4 + 6] - tmpB[k * 4 + 2];
        const il = 1 / (Math.hypot(a, b, c) || 1);
        I.d[k * 3] = a * il;
        I.d[k * 3 + 1] = b * il;
        I.d[k * 3 + 2] = c * il;
        for (let q = 0; q < 3; q++) I.x[k * 3 + 3 + q] = I.x[k * 3 + q] + I.l * I.d[k * 3 + q];
      }
      Object.assign(w, {
        S,
        E,
        I,
        L: Lq,
        buf: new Int16Array((w.fb - w.fa + 1) * n * 4),
        amp: 0,
        fout: Math.max(2, Math.min(Math.round(2.0 * hz), (w.b - w.a) >> 1)),
      });
    }
    function rec(w, f) {
      const n = w.G.seg,
        t = f / hz,
        I = w.I,
        k = RQ / w.L;
      base(w.i, t, tmpB, 0);
      const wt = sstep((f - w.a) / fin) * sstep((w.b - f) / w.fout),
        q0 = (f - w.fa) * n * 4;
      const gq = opts.quantSteps ?? 8;
      for (let j = 1; j <= n; j++) {
        const q = q0 + (j - 1) * 4;
        for (let a = 0; a < 3; a++) {
          const v = (I.x[j * 3 + a] - tmpB[j * 4 + a]) * wt * k;
          w.buf[q + a] = clamp(Math.round(v / gq) * gq, -32760, 32760);
        }
        w.buf[q + 3] = Math.round(I.sq[j] * wt * 32) * (FQ / 32);
        if (j === n) w.amp = Math.max(w.amp, Math.hypot(w.buf[q], w.buf[q + 1], w.buf[q + 2]) / RQ);
      }
    }
    const active = [];
    let next = 0,
      s = (wins[0].a - pre) * sub;
    while (next < wins.length || active.length) {
      if (!active.length) s = (wins[next].a - pre) * sub;
      const t = s * dt;
      setTime(t);
      while (next < wins.length && (wins[next].a - pre) * sub <= s) {
        const w = wins[next++];
        start(w, s);
        active.push(w);
      }
      for (let j = active.length - 1; j >= 0; j--) {
        const w = active[j];
        if (s > (w.a - pre) * sub) {
          w.E.time = t;
          w.S.step(t, dt);
        }
        if (s % sub === 0) {
          const f = s / sub;
          if (f >= w.fa) rec(w, f);
          if (f >= w.fb) {
            w.S = w.E = w.I = null;
            active.splice(j, 1);
          }
        }
      }
      s++;
    }
    if (useField && tSave !== undefined) flow.at(tSave);
    else if (fieldMode && flow.setClock && tSave !== undefined) flow.setClock(tSave);
    const minAmp = opts.minResponse ?? 0.02;
    const keep = wins.filter((w) => w.amp >= minAmp).sort((u, v) => u.i - v.i || u.fa - v.fa);
    let tot = 0;
    for (const w of keep) {
      w.off = tot;
      tot += w.buf.length;
    }
    D.RQ16 = new Int16Array(tot);
    const table = [];
    for (const w of keep) {
      D.RQ16.set(w.buf, w.off);
      w.buf = null;
      table.push([w.i, w.fa, w.fb - w.fa + 1, w.off, GWQ]);
    }
    let nShared = 0;
    if (share && keep.length) {
      const TS = now();
      nShared = spread(live, wins, table, spacingUsed);
      buildMs.share = now() - TS;
      table.sort((u, v) => u[0] - v[0] || u[1] - v[1] || u[3] - v[3]);
    }
    D.W = new Int32Array(table.length * 4);
    D.GW = new Int16Array(table.length);
    table.forEach((e, j) => {
      D.W[j * 4] = e[0];
      D.W[j * 4 + 1] = e[1];
      D.W[j * 4 + 2] = e[2];
      D.W[j * 4 + 3] = e[3];
      D.GW[j] = e[4];
    });
    D.head.nRep = new Set(keep.map((w) => w.i)).size;
    D.head.nShared = nShared;
    function spread(live, wins, table, spacing) {
      const K = clamp(opts.shareBlend ?? 3, 1, 6),
        Rmax = opts.shareRadius ?? Math.max(3 * spacing, 1.5),
        cellR = Math.max(spacing, Rmax / 3);
      const key = (g, mi, a, b) => ((g * 4096 + (mi & 4095)) * 8192 + ((a + 4096) & 8191)) * 8192 + ((b + 4096) & 8191);
      const grid = new Map();
      for (const w of wins) {
        const k = key(w.G.h.group, w.mi, Math.floor(ctr[w.i * 3] / cellR), Math.floor(ctr[w.i * 3 + 2] / cellR));
        const L = grid.get(k);
        if (L) L.push(w);
        else grid.set(k, [w]);
      }
      const best = new Array(K + 1),
        bd = new Float64Array(K + 1),
        bs = new Float64Array(K + 1);
      const eps = 0.05 * spacing,
        rings = Math.ceil(Rmax / cellR);
      let n = 0;
      for (const c of live) {
        if (c.rep) continue;
        const o = c.i * 3,
          ga = Math.floor(ctr[o] / cellR),
          gb = Math.floor(ctr[o + 2] / cellR);
        let any = false;
        for (const f of c.w) {
          bd.fill(Infinity);
          let found = 0;
          for (let ring = 0; ring <= rings; ring++) {
            for (let b = gb - ring; b <= gb + ring; b++)
              for (let a = ga - ring; a <= ga + ring; a++) {
                if (Math.max(Math.abs(a - ga), Math.abs(b - gb)) !== ring) continue;
                const L = grid.get(key(c.G.h.group, f.mi, a, b));
                if (!L) continue;
                for (const w of L) {
                  if (w.tc < f.a / hz - 1 || w.tc > f.b / hz + 1) continue;
                  const q = w.i * 3,
                    dx = ctr[o] - ctr[q],
                    dy = ctr[o + 1] - ctr[q + 1],
                    dz = ctr[o + 2] - ctr[q + 2],
                    d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                  if (d > Rmax) continue;
                  const vv = w.v[0] ** 2 + w.v[1] ** 2 + w.v[2] ** 2;
                  let sh = (dx * w.v[0] + dy * w.v[1] + dz * w.v[2]) / (vv + 0.04);
                  sh = clamp(sh, -3, 3);
                  const mis = Math.abs(f.tc - (w.tc + sh));
                  if (mis > 3) continue;
                  const dc = Math.max(0, 1 - (dir[o] * dir[q] + dir[o + 1] * dir[q + 1] + dir[o + 2] * dir[q + 2]));
                  const m = d + spacing * (0.3 * mis + 0.6 * Math.abs(f.prox - w.prox) + 2 * dc) + eps;
                  if (m >= bd[K]) continue;
                  let j = K;
                  while (j > 0 && bd[j - 1] > m) {
                    bd[j] = bd[j - 1];
                    best[j] = best[j - 1];
                    bs[j] = bs[j - 1];
                    j--;
                  }
                  bd[j] = m;
                  best[j] = w;
                  bs[j] = sh;
                  found++;
                }
              }
            if (found > K && bd[K] < ring * cellR) break;
          }
          if (!found) continue;
          const cut = Math.min(bd[K], Rmax * 1.5),
            fall = 1 - sstep((bd[0] - eps - 0.6 * Rmax) / (0.4 * Rmax));
          let ws = 0;
          for (let j = 0; j < K; j++) if (bd[j] < cut) ws += (cut - bd[j]) ** 2 / (bd[j] * bd[j]);
          if (!(ws > 0)) continue;
          for (let j = 0; j < K; j++) {
            if (!(bd[j] < cut)) continue;
            const w = best[j];
            if (w.off === undefined) continue;
            const wt = (cut - bd[j]) ** 2 / (bd[j] * bd[j]) / ws;
            const gain = Math.round(GWQ * wt * fall * clamp((f.prox + 0.1) / (w.prox + 0.1), 0.25, 1.15));
            const fa = w.fa + Math.round(bs[j] * hz),
              nf = w.fb - w.fa + 1;
            if (gain < 40 || fa + nf - 1 < 0 || fa > lastF) continue;
            table.push([c.i, fa, nf, w.off, gain]);
            any = true;
          }
        }
        if (any) n++;
      }
      return n;
    }
  }
  let segOf, nodeOf;
  function expand() {
    const H = D.head,
      C = D.C,
      N = H.N;
    nInst = N;
    R = new Float32Array(N * RS);
    PM = new Float64Array(N);
    segOf = new Uint16Array(N);
    nodeOf = new Int32Array(N);
    protoBase = [];
    let pl = 0;
    const pseg = new Int32Array(H.protos.length);
    for (const g of H.groups) {
      segOf.fill(g.nodes - 1, g.index, g.index + g.count);
      for (let j = 0; j < g.count; j++) nodeOf[g.index + j] = g.first + j * g.nodes;
      pseg.fill(g.nodes - 1, g.protoFirst, g.protoFirst + g.protos);
    }
    for (let p = 0; p < H.protos.length; p++) {
      protoBase.push(pl);
      pl += pseg[p] * 3 * H.frames;
    }
    P = new Float32Array(pl);
    for (let k = 0; k < pl; k++) P[k] = D.PQ16[k] / PQ;
    nNodes = H.groups.reduce((a, g) => a + g.count * g.nodes, 0);
    for (let i = 0; i < N; i++) {
      const o = i * RS,
        L = C.len[i] * H.lscale,
        pr = H.protos[C.proto[i]];
      const d = octDec(C.dir[i * 2], C.dir[i * 2 + 1]),
        Y = yawM((C.yaw[i] / 256) * TAU);
      const wd = [Y[0] * pr.d[0] + Y[2] * pr.d[2], pr.d[1], Y[6] * pr.d[0] + Y[8] * pr.d[2]];
      const T = mulM(rotBetween(wd, d), Y);
      R[o] = H.lo[0] + C.root[i] * H.rscale[0];
      R[o + 1] = H.lo[1] + C.root[N + i] * H.rscale[1];
      R[o + 2] = H.lo[2] + C.root[2 * N + i] * H.rscale[2];
      R[o + 3] = -H.f0 - C.delay[i] * H.dscale * H.hz;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R[o + 4 + r * 4 + c] = T[r * 3 + c] * L;
      R[o + 7] = L;
      R[o + 11] = C.blend[i] / 255;
      R[o + 15] = -1;
      PM[i] = protoBase[C.proto[i]];
    }
    linkWindows();
  }
  function linkWindows() {
    W = D.W;
    RQ16 = D.RQ16;
    GW = new Float32Array(W.length / 4);
    for (let w = 0; w < GW.length; w++) GW[w] = D.GW[w] / GWQ;
    for (let i = 0; i < nInst; i++) R[i * RS + 15] = -1;
    for (let w = W.length / 4 - 1; w >= 0; w--) R[W[w * 4] * RS + 15] = w;
  }
  function finish() {
    linkWindows();
    cpuMask = D.head.groups.map((g, i) => (specs[i] ? specs[i].h.cpu : (opts.cpu ?? g.cpu)));
    counts.windows = W.length / 4;
    counts.reactive = D.head.nRep ?? new Set(Array.from(W.filter((_, k) => k % 4 === 0))).size;
    counts.shared = D.head.nShared ?? 0;
    out = new Float32Array(cpuMask.some((c) => c) ? nNodes * 4 : 0);
    lastT = NaN;
    gpuCache = null;
  }
  function base(i, t, O, q) {
    const o = i * RS,
      n = segOf[i],
      H = D.head,
      n3 = n * 3;
    let x = t * H.hz + R[o + 3];
    const xm = H.frames - 1.000001;
    x = x < 0 ? 0 : x > xm ? xm : x;
    const f = x | 0,
      u = x - f,
      A = PM[i] + f * n3,
      B = A + n3 * H.frames,
      bl = R[o + 11];
    const X = R[o],
      Y = R[o + 1],
      Z = R[o + 2];
    const a0 = R[o + 4],
      a1 = R[o + 5],
      a2 = R[o + 6],
      b0 = R[o + 8],
      b1 = R[o + 9],
      b2 = R[o + 10],
      c0 = R[o + 12],
      c1 = R[o + 13],
      c2 = R[o + 14];
    O[q] = X;
    O[q + 1] = Y;
    O[q + 2] = Z;
    O[q + 3] = 0;
    const second = bl > 0 ? B : A,
      v = 1 - u,
      w0 = v * (1 - bl),
      w1 = u * (1 - bl),
      w2 = v * bl,
      w3 = u * bl;
    for (let k = 0; k < n3; k += 3) {
      const a = A + k,
        b = second + k,
        c = a + n3,
        d = b + n3;
      const px = P[a] * w0 + P[c] * w1 + P[b] * w2 + P[d] * w3,
        py = P[a + 1] * w0 + P[c + 1] * w1 + P[b + 1] * w2 + P[d + 1] * w3,
        pz = P[a + 2] * w0 + P[c + 2] * w1 + P[b + 2] * w2 + P[d + 2] * w3;
      q += 4;
      O[q] = X + a0 * px + a1 * py + a2 * pz;
      O[q + 1] = Y + b0 * px + b1 * py + b2 * pz;
      O[q + 2] = Z + c0 * px + c1 * py + c2 * pz;
      O[q + 3] = 0;
    }
  }
  function addWin(w, t, O, q) {
    const w4 = w * 4,
      i = W[w4],
      nf = W[w4 + 2],
      n4 = segOf[i] * 4;
    let x = t * D.head.hz - W[w4 + 1];
    const xm = nf - 1;
    if (x > xm) x = xm;
    let f = x | 0;
    if (f >= xm) f = xm - 1;
    const u = x - f,
      s = (R[i * RS + 7] / RQ) * GW[w],
      sf = GW[w] / FQ;
    let a = W[w4 + 3] + f * n4;
    const Q = RQ16;
    for (let k = 0; k < n4; k += 4, a += 4) {
      const b = a + n4,
        o = q + 4 + k;
      O[o] += (Q[a] + (Q[b] - Q[a]) * u) * s;
      O[o + 1] += (Q[a + 1] + (Q[b + 1] - Q[a + 1]) * u) * s;
      O[o + 2] += (Q[a + 2] + (Q[b + 2] - Q[a + 2]) * u) * s;
      O[o + 3] = Math.min(1, O[o + 3] + (Q[a + 3] + (Q[b + 3] - Q[a + 3]) * u) * sf);
    }
  }
  function react(i, t, O, q) {
    const nw = W.length / 4;
    let env = 0,
      any = false;
    for (let w = R[i * RS + 15]; w < nw && W[w * 4] === i; w++) {
      const x = t * D.head.hz - W[w * 4 + 1],
        xm = W[w * 4 + 2] - 1;
      if (x > xm) continue;
      if (x < 0) break;
      addWin(w, t, O, q);
      any = true;
      const e = Math.min(x, xm - x) / (ENV * D.head.hz);
      if (e > env) env = e;
    }
    if (!any) return;
    env = sstep(env);
    const n = segOf[i],
      l = R[i * RS + 7] / n;
    let X = O[q],
      Y = O[q + 1],
      Z = O[q + 2],
      px = X,
      py = Y,
      pz = Z;
    for (let k = 1; k <= n; k++) {
      const o = q + k * 4,
        ax = O[o],
        ay = O[o + 1],
        az = O[o + 2];
      const dx = ax - px,
        dy = ay - py,
        dz = az - pz,
        f = l / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
      px = ax;
      py = ay;
      pz = az;
      X += dx * f;
      Y += dy * f;
      Z += dz * f;
      O[o] = ax + (X - ax) * env;
      O[o + 1] = ay + (Y - ay) * env;
      O[o + 2] = az + (Z - az) * env;
    }
  }
  const inWin = (w, t) => {
    const x = t * D.head.hz - W[w * 4 + 1];
    return x >= 0 && x <= W[w * 4 + 2] - 1;
  };
  const tclamp = (t) => (D.head.duration > 0 ? clamp(t, 0, D.head.duration) : t);
  let active = new Int32Array(0),
    nActive = 0,
    nCount = 0;
  function prepare(t) {
    t = tclamp(t);
    if (t === lastT) return nCount;
    const nw = W.length / 4;
    if (active.length < nw) active = new Int32Array(nw);
    nActive = 0;
    nCount = 0;
    for (let w = 0; w < nw; w++)
      if (inWin(w, t)) {
        nCount++;
        const i = W[w * 4];
        if (!nActive || active[nActive - 1] !== i) active[nActive++] = i;
      }
    lastT = t;
    return nCount;
  }
  let groupOf = null;
  function sample(t, dst) {
    t = tclamp(t);
    const O = ArrayBuffer.isView(dst) ? dst : dst ? dst.crowd || (dst.crowd = out) : out;
    if (!O.length) return dst || O;
    prepare(t);
    const G = D.head.groups;
    for (let g = 0; g < G.length; g++) {
      if (!cpuMask[g]) continue;
      const gg = G[g];
      for (let j = 0; j < gg.count; j++) base(gg.index + j, t, O, (gg.first + j * gg.nodes) * 4);
    }
    if (nActive) {
      if (!groupOf) {
        groupOf = new Int32Array(nInst);
        G.forEach((g, k) => groupOf.fill(k, g.index, g.index + g.count));
      }
      for (let k = 0; k < nActive; k++) {
        const i = active[k];
        if (cpuMask[groupOf[i]]) react(i, t, O, nodeOf[i] * 4);
      }
    }
    return dst || O;
  }
  function evaluate(h, i, t, O, offset = 0) {
    if (typeof h === 'number') {
      offset = O || 0;
      O = t;
      t = i;
      i = h;
      h = { index: 0, nodes: segOf[i] + 1 };
    }
    const gi = h.index + i;
    t = tclamp(t);
    O = O || new Float32Array(h.nodes * 4);
    base(gi, t, O, offset);
    if (R[gi * RS + 15] >= 0) react(gi, t, O, offset);
    return O;
  }
  function evaluateBase(h, i, t, O) {
    O = O || new Float32Array(h.nodes * 4);
    base(h.index + i, tclamp(t), O, 0);
    return O;
  }
  function writeRest(dst) {
    const O = ArrayBuffer.isView(dst) ? dst : dst ? dst.crowd || (dst.crowd = out) : out;
    if (!O.length) return dst || O;
    for (let i = 0; i < nInst; i++) {
      const d = octDec(D.C.dir[i * 2], D.C.dir[i * 2 + 1]),
        o = i * RS,
        n = segOf[i],
        l = R[o + 7] / n;
      for (let k = 0; k <= n; k++) {
        const q = (nodeOf[i] + k) * 4;
        O[q] = R[o] + d[0] * l * k;
        O[q + 1] = R[o + 1] + d[1] * l * k;
        O[q + 2] = R[o + 2] + d[2] * l * k;
        O[q + 3] = 0;
      }
    }
    return dst || O;
  }
  const KEYS = [
    ['root', Uint16Array],
    ['dir', Int16Array],
    ['len', Uint16Array],
    ['delay', Int16Array],
    ['proto', Uint16Array],
    ['yaw', Uint8Array],
    ['blend', Uint8Array],
  ];
  function packT(src, blocks) {
    const n = src.length,
      u16 = new Uint16Array(src.buffer, src.byteOffset, n),
      lo = new Uint8Array((2 * n + 3) & ~3);
    for (const [s, len, st] of blocks)
      for (let k = s; k < s + len; k++) {
        const v = (u16[k] - (k - st >= s ? u16[k - st] : 0)) & 0xffff;
        lo[k] = v & 255;
        lo[n + k] = v >> 8;
      }
    return lo;
  }
  function unpackT(b, n, blocks) {
    const u16 = new Uint16Array(n);
    for (const [s, len, st] of blocks)
      for (let k = s; k < s + len; k++) u16[k] = ((b[k] | (b[n + k] << 8)) + (k - st >= s ? u16[k - st] : 0)) & 0xffff;
    return new Int16Array(u16.buffer);
  }
  const pBlocks = (H) => {
    const r = [];
    let o = 0;
    for (const g of H.groups)
      for (let p = 0; p < g.protos; p++) {
        const st = (g.nodes - 1) * 3;
        r.push([o, st * H.frames, st]);
        o += st * H.frames;
      }
    return r;
  };
  const wBlocks = (H, Wa) => {
    const r = [],
      seen = new Set();
    for (let w = 0; w < Wa.length; w += 4) {
      if (seen.has(Wa[w + 3])) continue;
      seen.add(Wa[w + 3]);
      const g = H.groups.find((g) => Wa[w] >= g.index && Wa[w] < g.index + g.count),
        st = (g.nodes - 1) * 4;
      r.push([Wa[w + 3], Wa[w + 2] * st, st]);
    }
    return r;
  };
  function codeW(A, sign) {
    const n = A.length / 4,
      B = new Int32Array(A.length);
    for (let c = 0; c < 4; c++) {
      let p = 0;
      for (let j = 0; j < n; j++) {
        if (sign > 0) {
          const v = A[j * 4 + c];
          B[c * n + j] = c === 1 || c === 0 ? v - p : v;
          p = v;
        } else {
          const v = A[c * n + j] + (c <= 1 ? p : 0);
          B[j * 4 + c] = v;
          p = v;
        }
      }
    }
    return B;
  }
  function serialize() {
    if (!D) throw new Error('crowd not finalized');
    const H = { ...D.head, v: 2, nWin: D.W.length / 4, nR: D.RQ16.length };
    const hj = new TextEncoder().encode(JSON.stringify(H)),
      hp = (hj.length + 3) & ~3;
    const al = (a) => {
      const b = new Uint8Array((a.byteLength + 3) & ~3);
      b.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      return b;
    };
    const parts = [
      al(codeW(D.W, 1)),
      ...KEYS.map(([k]) => al(D.C[k])),
      packT(D.PQ16, pBlocks(H)),
      packT(D.RQ16, wBlocks(H, D.W)),
      al(D.GW),
    ];
    let size = 12 + hp;
    for (const p of parts) size += p.length;
    const buf = new Uint8Array(size),
      dv = new DataView(buf.buffer);
    dv.setUint32(0, MAGIC, true);
    dv.setUint32(4, hj.length, true);
    dv.setUint32(8, size, true);
    buf.set(hj, 12);
    let o = 12 + hp;
    for (const p of parts) {
      buf.set(p, o);
      o += p.length;
    }
    return buf.buffer;
  }
  function load(ab) {
    const buf =
      ab instanceof ArrayBuffer
        ? new Uint8Array(ab.slice(0))
        : Uint8Array.from(new Uint8Array(ab.buffer, ab.byteOffset, ab.byteLength));
    const dv = new DataView(buf.buffer);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a crowd buffer');
    const hl = dv.getUint32(4, true),
      H = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + hl)));
    let o = 12 + ((hl + 3) & ~3);
    const take = (T, n) => {
      const a = new T(buf.buffer, o, n);
      o += (a.byteLength + 3) & ~3;
      return a;
    };
    let Wa = take(Int32Array, H.nWin * 4);
    const v2 = H.v >= 2;
    if (v2) Wa = codeW(Wa, -1);
    const C = {};
    for (const [k, T] of KEYS) C[k] = take(T, H.N * (k === 'root' ? 3 : k === 'dir' ? 2 : 1));
    const pb = pBlocks(H),
      pl = pb.reduce((a, b) => a + b[1], 0);
    const P16 = unpackT(take(Uint8Array, 2 * pl), pl, pb),
      R16 = unpackT(take(Uint8Array, 2 * H.nR), H.nR, wBlocks(H, Wa));
    if (
      handles.length &&
      (handles.length !== H.groups.length ||
        handles.some((h, i) => h.count !== H.groups[i].count || h.nodes !== H.groups[i].nodes))
    )
      throw new Error('crowd buffer does not match the added groups');
    const Gw = v2 ? take(Int16Array, H.nWin) : new Int16Array(H.nWin).fill(GWQ);
    delete H.nWin;
    delete H.nR;
    D = { head: H, C, W: Wa, GW: Gw, PQ16: P16, RQ16: R16 };
    groupOf = null;
    expand();
    finish();
    H.groups.forEach((g, i) => {
      let h = handles[i];
      if (!h) {
        h = handles[i] = {
          first: g.first,
          count: g.count,
          nodes: g.nodes,
          instances: g.count,
          index: g.index,
          group: i,
          cpu: cpuMask[i],
        };
        Object.defineProperty(h, 'gpu', { value: () => gpu(h), enumerable: false });
      }
      h.protos = g.protos;
      h.protoFirst = g.protoFirst;
    });
    return api;
  }
  let gpuCache = null;
  function gpu(h) {
    if (!D) throw new Error('crowd not finalized');
    if (!gpuCache) {
      const H = D.head,
        nw = W.length / 4;
      const inst = new Float32Array(Math.max(20, nInst * 20));
      for (let i = 0; i < nInst; i++) {
        inst.set(R.subarray(i * RS, i * RS + RS), i * 20);
        inst[i * 20 + 16] = PM[i] / 3;
        inst[i * 20 + 17] = segOf[i];
        inst[i * 20 + 18] = H.protos[D.C.proto[i]].pair;
        let c = 0;
        const w = R[i * RS + 15];
        if (w >= 0) while (w + c < nw && W[(w + c) * 4] === i) c++;
        inst[i * 20 + 19] = c;
      }
      const pr = new Float32Array(Math.max(4, (P.length / 3) * 4));
      for (let k = 0, n = P.length / 3; k < n; k++) {
        pr[k * 4] = P[k * 3];
        pr[k * 4 + 1] = P[k * 3 + 1];
        pr[k * 4 + 2] = P[k * 3 + 2];
      }
      const win = new Int32Array(Math.max(4, W.length));
      win.set(W);
      for (let w = 0; w < W.length; w += 4) {
        win[w] = D.GW[w / 4];
        win[w + 3] /= 4;
      }
      const rs = new Uint32Array(Math.max(2, RQ16.length / 2));
      for (let k = 0; k < RQ16.length; k += 2) rs[k / 2] = ((RQ16[k] & 0xffff) | ((RQ16[k + 1] & 0xffff) << 16)) >>> 0;
      const params = new Float32Array([H.hz, H.frames, H.duration, 0]);
      gpuCache = {
        instances: inst,
        protos: pr,
        windows: win,
        samples: rs,
        params,
        wgsl: CROWD_WGSL,
        stride: { instances: 20, protos: 4, windows: 4, samples: 2 },
      };
    }
    return { ...gpuCache, first: h ? h.index : 0, count: h ? h.count : nInst, nodes: h ? h.nodes : 0 };
  }
  const dataBytes = () =>
    D
      ? D.W.byteLength +
        D.GW.byteLength +
        D.PQ16.byteLength +
        D.RQ16.byteLength +
        KEYS.reduce((a, [k]) => a + D.C[k].byteLength, 0)
      : 0;
  const api = {
    addCrowd,
    finalize,
    prepare,
    sample,
    evaluate,
    evaluateBase,
    writeRest,
    serialize,
    load,
    gpu,
    handles,
    get groups() {
      return handles;
    },
    get out() {
      return out;
    },
    get count() {
      return nInst;
    },
    get nodes() {
      return nNodes;
    },
    get bytes() {
      return (
        dataBytes() +
        (D
          ? R.byteLength +
            GW.byteLength +
            P.byteLength +
            PM.byteLength +
            segOf.byteLength +
            nodeOf.byteLength +
            out.byteLength
          : 0)
      );
    },
    get dataBytes() {
      return dataBytes();
    },
    windows() {
      const r = [];
      if (!D) return r;
      for (let w = 0; w < W.length; w += 4)
        r.push({ i: W[w], t0: W[w + 1] / D.head.hz, t1: (W[w + 1] + W[w + 2] - 1) / D.head.hz, gain: GW[w / 4] });
      return r;
    },
    instance(h, j) {
      const i = h.index + j,
        o = i * RS;
      return {
        root: [R[o], R[o + 1], R[o + 2]],
        length: R[o + 7],
        delay: D.C.delay[i] * D.head.dscale,
        yaw: (D.C.yaw[i] / 256) * TAU,
        proto: D.C.proto[i],
        blend: R[o + 11],
        reactive: R[o + 15] >= 0,
      };
    },
    stats() {
      return {
        bytes: api.bytes,
        dataBytes: dataBytes(),
        reactiveBytes: D ? D.RQ16.byteLength : 0,
        protoBytes: D ? D.PQ16.byteLength : 0,
        buildMs,
        instances: nInst,
        protos: D ? D.head.protos.length : 0,
        ...counts,
      };
    },
  };
  return api;
}

export const CROWD_WGSL = `
//
//
fn crowdLerp(a: u32, n: u32, u: f32) -> vec3f { return mix(crowdProto[a].xyz, crowdProto[a + n].xyz, u); }
fn crowdSampAt(a: u32) -> vec4f {
  let s = crowdSamp[a];
  let a0 = bitcast<i32>(s.x); let a1 = bitcast<i32>(s.y);
  return vec4f(f32(extractBits(a0, 0u, 16u)), f32(extractBits(a0, 16u, 16u)), f32(extractBits(a1, 0u, 16u)), f32(extractBits(a1, 16u, 16u)));
}
fn crowdBase(b: u32, k: u32, t: f32) -> vec3f {
  let r0 = crowdInst[b]; let m0 = crowdInst[b + 1u]; let m1 = crowdInst[b + 2u]; let m2 = crowdInst[b + 3u]; let ix = crowdInst[b + 4u];
  let n = u32(ix.y);
  let x = clamp(t * crowdParams.x + r0.w, 0.0, crowdParams.y - 1.001);
  let f = floor(x); let u = x - f;
  let a = u32(ix.x) + u32(f) * n + k - 1u;
  var p = crowdLerp(a, n, u);
  if (m1.w > 0.0 && ix.z > 0.5) { p = mix(p, crowdLerp(a + n * u32(crowdParams.y), n, u), m1.w); }
  return r0.xyz + vec3f(dot(m0.xyz, p), dot(m1.xyz, p), dot(m2.xyz, p));
}
//
fn crowdReact(b: u32, k: u32, tf: f32) -> vec4f {
  let m2 = crowdInst[b + 3u]; let ix = crowdInst[b + 4u]; let n = u32(ix.y); let len = crowdInst[b + 1u].w;
  var acc = vec4f(0.0);
  for (var j = 0u; j < u32(ix.w); j++) {
    let w = crowdWin[u32(m2.w) + j];
    let y = tf - f32(w.y);
    if (y < 0.0) { break; }
    if (y <= f32(w.z - 1)) {
      let g = min(u32(floor(y)), u32(w.z - 2)); let s = u32(w.w) + g * n + k - 1u;
      let d = mix(crowdSampAt(s), crowdSampAt(s + n), y - f32(g)) * (f32(w.x) / 4096.0);
      acc = vec4f(acc.xyz + d.xyz * (len / 2048.0), min(1.0, acc.w + d.w / 4096.0));
    }
  }
  return acc;
}
//
fn crowdNode(i: u32, k: u32, time: f32) -> vec4f {
  let b = i * 5u;
  let root = crowdInst[b].xyz;
  if (k == 0u) { return vec4f(root, 0.0); }
  let t = clamp(time, 0.0, crowdParams.z);
  let tf = t * crowdParams.x;
  let nw = u32(crowdInst[b + 4u].w);
  var env = -1.0;
  for (var j = 0u; j < nw; j++) {
    let w = crowdWin[u32(crowdInst[b + 3u].w) + j];
    let y = tf - f32(w.y); let xm = f32(w.z - 1);
    if (y < 0.0) { break; }
    if (y <= xm) { env = max(env, min(y, xm - y) / (0.6 * crowdParams.x)); }
  }
  if (env < 0.0) { return vec4f(crowdBase(b, k, t), 0.0); }
  let l = crowdInst[b + 1u].w / crowdInst[b + 4u].y;
  var cur = root; var prev = root; var raw = root; var flat = 0.0;
  for (var c = 1u; c <= k; c++) {
    let d = crowdReact(b, c, tf);
    raw = crowdBase(b, c, t) + d.xyz; flat = d.w;
    let e = raw - prev;
    cur += e * (l / max(length(e), 1e-9)); prev = raw;
  }
  return vec4f(mix(raw, cur, smoothstep(0.0, 1.0, env)), flat);
}
`;
