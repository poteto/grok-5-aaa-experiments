import { signedDistance } from '../world/edt.js';
import { cragConfig } from './config.js';
import { loadCrag } from './data.js';

export function startCrag(opts) {
  const cfg = cragConfig(opts);
  if (cfg.hero || cfg.coast || cfg.debris) loadCrag().catch(() => {});
}

export async function attachCrag(ctx, world) {
  const cfg = cragConfig(ctx.options);
  if (!cfg.hero && !cfg.coast && !cfg.debris) return null;
  const D = await loadCrag();
  if (cfg.coast) ctx.services.cragHeight = D.height;
  if (!cfg.coast || !cfg.surf) return {};
  const far = new Uint8Array(512 * 512);
  for (let i = 0; i < far.length; i++) far[i] = D.top[i] > -1 ? 1 : 0;
  const fd = signedDistance(far, 512, 512, 1, 6);
  const surf = (n, e, c) => {
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -e + (i + 0.5) * c,
          z = -e + (j + 0.5) * c;
        const u = Math.min(510.99, Math.max(0, (x + 1536) / 6 - 0.5)),
          v = Math.min(510.99, Math.max(0, (z + 1536) / 6 - 0.5)),
          a = u | 0,
          b = v | 0,
          fu = u - a,
          fv = v - b,
          k = b * 512 + a;
        const d = (fd[k] * (1 - fu) + fd[k + 1] * fu) * (1 - fv) + (fd[k + 512] * (1 - fu) + fd[k + 513] * fu) * fv;
        out[j * n + i] = 300 - Math.min(Math.max(d, -60), 250);
      }
    return out;
  };
  return { surf };
}

export const CRAG_SURF_FN = /* wgsl */ `
// #include stacksample
fn cragDist(p: vec2f) -> f32 { let a = stackFieldAt(p).a; return select(1e4, 300.0 - a, a > 1.0); }
fn farFoam(p: vec2f, hN: f32, dist: f32, t: f32) -> vec2f {
  var A = array<vec4f, 3>(vec4f(-154.208, 43.959, 0.743, 0.669), vec4f(124.964, 21.243, 0.455, -0.890), vec4f(-11.073, -236.963, 0.990, 0.139));
  var B = array<vec4f, 3>(vec4f(22.566, 14.546, 16.100, 0.0), vec4f(13.391, 12.612, 14.000, 0.0), vec4f(22.260, 15.006, 16.700, 0.0));
  var o = vec2f(0.0);
  for (var i = 0; i < 3; i++) {
    let d = p - A[i].xy; let reach = B[i].z * 1.1;
    if (dot(d, d) > (B[i].x + reach * 1.5) * (B[i].x + reach * 1.5)) { continue; }
    let ax = A[i].zw; let q = vec2f(dot(d, ax), dot(d, vec2f(-ax.y, ax.x))) / B[i].xy;
    let e = (length(q) - 1.0) * mix(B[i].y, B[i].x, 0.5);
    if (e > reach) { continue; }
    let n1 = vnoise2(p * 0.13 + vec2f(t * 0.07, t * 0.03)); let n2 = vnoise2(p * 0.4 - vec2f(t * 0.12, -t * 0.05)); let n3 = vnoise2(p * 1.1 + vec2f(0.0, t * 0.2));
    let push = smoothstep(-0.8, 1.3, hN);
    let w = min(reach, reach * (0.7 + 0.3 * push) * (0.6 + 0.6 * n1));
    let ring = 1.0 - smoothstep(w * 0.45, w, max(e, 0.0));
    let lace = n1 * 0.4 + n2 * 0.4 + n3 * 0.2;
    let amt = smoothstep(0.62, 0.85, lace + ring * 0.55) * smoothstep(0.0, 0.3, ring);
    o = max(o, vec2f(amt * 0.95, amt * ring));
  }
  return o;
}
fn cragSurf(p: vec2f, hN: f32, spread: f32, dist: f32, t: f32) -> vec2f {
  let d0 = cragDist(p);
  if (d0 > 150.0) { return vec2f(0.0); }
  let lee = min(min(cragDist(p - WIND * 20.0), cragDist(p - WIND * 40.0) + 6.0), cragDist(p - WIND * 65.0) + 14.0);
  let d = max(min(d0, lee + 6.0), 0.0);
  let past = cB(p + WIND * 25.0).w / HSD;
  let push = smoothstep(-0.8, 1.3, max(hN, past));
  let wide = mix(1.0, 1.7, smoothstep(200.0, 800.0, dist));
  let reach = (48.0 + 20.0 * push) * wide * clamp(0.85 + spread * 1.6, 0.45, 1.6);
  let amt = (1.0 - smoothstep(0.15, 1.0, d / reach)) * (1.0 - smoothstep(110.0, 150.0, d0));
  let core = 1.0 - smoothstep(8.0, (20.0 + 10.0 * push) * wide, max(d0, 0.0) + spread * 14.0);
  return vec2f(max(amt * (0.95 + 0.3 * push), core), max(core, (amt - 0.45) * 1.3 * (0.6 + 0.5 * push)));
}`;
export const CRAG_SURF = /* wgsl */ `  let cragS = cragSurf(p, hN, spread, dist, t);
  coast = max(coast, cragS.x); lip = max(lip, cragS.y * 1.15); rest = max(rest, cragS.x * 0.9);
`;
