import { splice, swap } from './kit.js';

export const isCushion = (p) =>
  p.mat === 'bark' &&
  /cushion/.test(p.name || '') &&
  !p.instances &&
  !p.far &&
  !p.rig &&
  p.geometry?.wind &&
  p.geometry.position;

const help = (l) => /* wgsl */ `
fn srfRockMossAt(q: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  return textureSampleGrad(matTex1, anisoSamp, bkAt(5, q), bkG(dx), bkG(dy));
}
fn srfRockMossClump(p: vec2f, lod: f32) -> f32 { return srfLod(p, ${l + 1}, lod).g; }
`;

const BODY = /* wgsl */ `
if (gVary.x < -3.0 && srfK(7) > 0.0 && f.fp > 0.0) {
  let kk = min(srfK(7), 1.0);
  var w = pow(abs(si.n) + 1e-4, vec3f(6.0)); w /= (w.x + w.y + w.z); w = max(w - 0.05, vec3f(0.0));
  w /= (w.x + w.y + w.z);
  let sc = 0.7 / 0.35; let q = si.wp * sc; let e = vec2f(f.fp * sc, 0.0);
  let cs = 3.0; let c = si.wp * cs; let lod = log2(max(f.fp * cs * 1024.0, 1.0));
  var hc = vec2f(0.0); var gw = vec3f(0.0); var cl = 0.0;
  if (w.x > 0.0) {
    let t = srfRockMossAt(q.zy, e, e.yx); hc += t.zw * w.x; gw += vec3f(0.0, t.y - 0.5, t.x - 0.5) * w.x;
    cl += srfRockMossClump(c.zy, lod) * w.x;
  }
  if (w.y > 0.0) {
    let t = srfRockMossAt(q.xz, e, e.yx); hc += t.zw * w.y; gw += vec3f(t.x - 0.5, 0.0, t.y - 0.5) * w.y;
    cl += srfRockMossClump(c.xz + 0.3, lod) * w.y;
  }
  if (w.z > 0.0) {
    let t = srfRockMossAt(q.xy + 0.5, e, e.yx); hc += t.zw * w.z; gw += vec3f(t.xy - 0.5, 0.0) * w.z;
    cl += srfRockMossClump(c.xy + 0.6, lod) * w.z;
  }
  let cu = mix(hc.x, 0.5, calm * 0.5);
  var mc = mossCol(cu, saturate(A.g + (cl - 0.5) * 0.7)) * (0.55 + 1.4 * cu * cu) * (0.78 + 0.44 * cl);
  mc = mix(mc, wetAlbedo(mc, 0.8), wet * 0.8);
  s.albedo = mix(s.albedo, mc, kk * max(mk, 0.85));
  gw = (gw - si.n * dot(gw, si.n)) * 1.6 * (1.0 - 0.5 * calm);
  s.n = norm_safe(mix(s.n, norm_safe(si.n - gw), kk));
  s.ao = mix(s.ao, (0.5 + 0.5 * si.col.a) * saturate(0.86 + (hc.y - 0.6) * 1.2) * (0.8 + 0.3 * cl), kk);
  s.roughness = mix(s.roughness, 0.95, kk);
  hh = mix(hh, hc.x, kk); cc = mix(cc, hc.y, kk);
}`;

export function mossMaterial(m, layer) {
  if (!m?.wgsl || !m.wgsl.includes('fn bkAt(') || !m.wgsl.includes('let calm')) return m;
  const A = 's.model = vec4f(hh, cc, mk, 0.0);';
  return splice(
    swap(
      m,
      A,
      A +
        '\n  if (gVary.x < -3.0 && srfK(7) > 0.0 && f.fp > 0.0) { s.model = vec4f(0.0, 0.0, -0.85 * min(srfK(7), 1.0), 6.0); }',
    ),
    A,
    BODY,
    help(layer),
  );
}

export function tagCushion(g, moved = []) {
  const D = g.wind.slice(),
    P0 = g.position,
    P = P0.slice(),
    C = 0.06,
    grid = new Map(),
    key = (x, z) => x * 4096 + z;
  for (const [A, B] of moved)
    for (let i = 0; i < A.length; i += 3) {
      if (A[i] === B[i] && A[i + 1] === B[i + 1]) continue;
      const k = key(Math.floor(A[i] / C), Math.floor(A[i + 2] / C));
      let L = grid.get(k);
      if (!L) grid.set(k, (L = []));
      L.push(A, B, i);
    }
  for (let i = 0, v = 0; i < D.length; i += 4, v += 3) {
    D[i] = -8;
    D[i + 2] = -2;
    if (!grid.size) continue;
    const x = P0[v],
      y = P0[v + 1],
      z = P0[v + 2],
      cx = Math.floor(x / C),
      cz = Math.floor(z / C);
    let sw = 0,
      mx = 0,
      my = 0,
      mz = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const L = grid.get(key(cx + a, cz + b));
        if (!L) continue;
        for (let j = 0; j < L.length; j += 3) {
          const A = L[j],
            B = L[j + 1],
            q = L[j + 2],
            dy = y - A[q + 1];
          if (dy < -0.05 || dy > 0.1) continue;
          const d2 = (x - A[q]) ** 2 + (z - A[q + 2]) ** 2 + (dy - 0.02) ** 2;
          if (d2 > 0.0064) continue;
          const w = 1 - d2 / 0.0064;
          sw += w;
          mx += w * (B[q] - A[q]);
          my += w * (B[q + 1] - A[q + 1]);
          mz += w * (B[q + 2] - A[q + 2]);
        }
      }
    if (sw > 0) {
      const k = 1 / Math.max(sw, 1);
      P[v] += mx * k;
      P[v + 1] += my * k;
      P[v + 2] += mz * k;
    }
  }
  return { wind: D, position: P };
}
