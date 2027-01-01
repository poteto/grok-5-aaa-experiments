//
import { live } from './site.js';
import { buildMesh } from './mesh-g.js';
import { buildLandMesh } from '../chasm-land-rock.js';
import { makeLight } from './light.js';
import { clamp, norm, sub, cross, dot } from './kit.js';

export function camEnv(cams) {
  const C = cams.map((c) => {
    const d = norm(sub(c.q, c.p)),
      rx = norm([-d[2], 0, d[0]]);
    return { ...c, d, rx, ux: cross(rx, d), th: Math.tan((c.f * Math.PI) / 360) };
  });
  const px = (x, y, z, r = 4) => {
    let b = 0;
    for (const c of C) {
      const v = [x - c.p[0], y - c.p[1], z - c.p[2]],
        f = dot(v, c.d);
      if (f < -r) continue;
      const ff = Math.max(f, 1);
      if (Math.abs(dot(v, c.rx)) > ff * c.th * 1.78 + r || Math.abs(dot(v, c.ux)) > ff * c.th + r) continue;
      b = Math.max(b, 540 / (ff * c.th));
    }
    return b;
  };
  return { cams: C, px };
}

//
export function rasterTop(site, vb, ib, top) {
  const V = new Float32Array(vb),
    { nx, nz, x0, z0, cell } = site,
    inv = 1 / cell;
  for (let t = 0; t < ib.length; t += 3) {
    const a = ib[t] * 8,
      b = ib[t + 1] * 8,
      c = ib[t + 2] * 8;
    const ax = (V[a] - x0) * inv,
      az = (V[a + 2] - z0) * inv,
      bx = (V[b] - x0) * inv,
      bz = (V[b + 2] - z0) * inv,
      cx = (V[c] - x0) * inv,
      cz = (V[c + 2] - z0) * inv;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-3)),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) + 1e-3)),
      j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 1e-3)),
      j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz) + 1e-3));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const w0 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det,
          w1 = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -2e-3 || w1 < -2e-3 || w2 < -2e-3) continue;
        const y = w0 * V[a + 1] + w1 * V[b + 1] + w2 * V[c + 1],
          k = j * nx + i;
        if (y > top[k]) top[k] = y;
      }
  }
  return top;
}

export function buildAll(site, form, cams, opt = {}) {
  live(site);
  const t0 = performance.now();
  const env = { ...camEnv(cams), opt, light: form.chasm ? null : makeLight(site, form.H, site.sun) };
  const mesh = form.chasm ? buildLandMesh(site, form, env) : buildMesh(site, form, env);
  const t1 = performance.now();
  const raw = mesh.top || rasterTop(site, mesh.vb, mesh.ib, new Float32Array(site.N).fill(-1e9));
  const top = new Float32Array(site.N),
    has = new Uint8Array(site.N);
  for (let k = 0; k < site.N; k++) {
    if (raw[k] > form.H[k] - 0.3 || (raw[k] > -1e8 && form.cov[k] > 0.5)) {
      top[k] = raw[k];
      has[k] = 1;
    } else top[k] = form.H[k];
  }
  const seat = mesh.seat;
  if (seat) for (let k = 0; k < site.N; k++) if (!has[k] || seat[k] < -1e8) seat[k] = top[k];
  return {
    mesh: { vb: mesh.vb, ib: mesh.ib, ib2: mesh.ib2 || null, stats: mesh.stats || {}, tex: mesh.tex || null },
    top,
    has,
    seat,
    ms: { mesh: (t1 - t0) | 0, top: (performance.now() - t1) | 0 },
  };
}
