export const CAN = { x0: -30, z0: -52, cell: 0.25, nx: 240, nz: 336 };
const KEY = Symbol.for('life.xtr-canopy');
const store = globalThis[KEY] || (globalThis[KEY] = { top: null, hooked: false });

function note(buf) {
  const F = new Float32Array(buf),
    { x0, z0, cell, nx, nz } = CAN;
  const top = new Float32Array(nx * nz).fill(-99);
  for (let i = 0; i + 2 < F.length; i += 8) {
    const a = Math.floor((F[i] - x0) / cell),
      b = Math.floor((F[i + 2] - z0) / cell);
    if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
    const k = b * nx + a;
    if (F[i + 1] > top[k]) top[k] = F[i + 1];
  }
  store.top = top;
}
function watch(owner) {
  const make = owner.createBuffer;
  owner.createBuffer = function (desc) {
    const buf = make.call(this, desc);
    if (desc && desc.label === 'corals.v' && desc.mappedAtCreation)
      try {
        const range = buf.getMappedRange,
          unmap = buf.unmap;
        let r = null;
        buf.getMappedRange = function (...a) {
          r = range.apply(this, a);
          return r;
        };
        buf.unmap = function () {
          if (r) {
            try {
              note(r);
            } catch {
              store.top = null;
            }
            r = null;
          }
          return unmap.call(this);
        };
      } catch {}
    return buf;
  };
}
export function watchCanopy(device) {
  try {
    const D = globalThis.GPUDevice?.prototype;
    if (!store.hooked && D && typeof D.createBuffer === 'function') {
      watch(D);
      store.hooked = true;
    }
    if (device && Object.prototype.hasOwnProperty.call(device, 'createBuffer') && !device[KEY]) {
      watch(device);
      device[KEY] = true;
    }
  } catch {}
}
watchCanopy();

export function canopy(ctx) {
  const { x0, z0, cell, nx, nz } = CAN,
    R = ctx.shared.reef,
    L = ctx.layout;
  const H = new Float32Array(nx * nz),
    C = store.top;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell,
        k = j * nx + i;
      let y = L.macroHeight ? L.macroHeight(x, z) : -15;
      if (R && R.surfaceAt) {
        const s = R.surfaceAt(x, z);
        if (s && Number.isFinite(s.y)) y = s.y;
      }
      if (C) y = Math.max(y, C[k]);
      else if (R && R.coralSdf) {
        let q = y + 3;
        for (let n = 0; n < 20 && q > y; n++) {
          const d = R.coralSdf([x, q, z]);
          if (d < 0.1) break;
          q -= Math.max(d, 0.1);
        }
        y = Math.max(y, q + 0.3);
      }
      H[k] = y;
    }
  for (const g of (ctx.shared.lifeGrowth && ctx.shared.lifeGrowth.sites) || []) {
    const r = g.radius || 0.5;
    for (let x = g.pos[0] - r; x <= g.pos[0] + r; x += cell)
      for (let z = g.pos[2] - r; z <= g.pos[2] + r; z += cell) {
        const a = Math.floor((x - x0) / cell),
          b = Math.floor((z - z0) / cell);
        if (a >= 0 && b >= 0 && a < nx && b < nz) H[b * nx + a] = Math.max(H[b * nx + a], g.pos[1] + (g.height || 0.5));
      }
  }
  const pass = (A, R_, isMax) => {
    const T = new Float32Array(A.length),
      O = new Float32Array(A.length);
    const run = (src, dst, n, m, si, sj) => {
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          let v = isMax ? -99 : 0;
          for (let d = -R_; d <= R_; d++) {
            const q = src[j * sj + Math.min(n - 1, Math.max(0, i + d)) * si];
            v = isMax ? Math.max(v, q) : v + q;
          }
          dst[j * sj + i * si] = isMax ? v : v / (2 * R_ + 1);
        }
    };
    run(A, T, nx, nz, 1, nx);
    run(T, O, nz, nx, nx, 1);
    return O;
  };
  const near = pass(H, 1, true);
  let soft = pass(pass(H, 3, true), 3, false);
  for (let k = 0; k < H.length; k++) soft[k] = Math.max(soft[k], near[k]);
  const wide = pass(pass(H, 6, true), 6, false);
  for (let k = 0; k < H.length; k++) wide[k] = Math.max(wide[k], soft[k]);
  const look = (A) => (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cell - 0.5)),
      fz = Math.min(nz - 1.001, Math.max(0, (z - z0) / cell - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  return { ...CAN, H, captured: !!C, top: look(near), soft: look(soft), wide: look(wide) };
}
