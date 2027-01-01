export const THRESHOLDS = Object.freeze({ vertex: 0.25, map: 1, splitMap: 2 });

export function makeView(v) {
  const ppu = v.pixelsPerUnit ?? (v.height || 1080) / (2 * Math.tan((v.fovY || 0.9) / 2));
  if (v.shading !== undefined && !Object.hasOwn(THRESHOLDS, v.shading))
    throw new Error('unknown shading ' + v.shading + '; use ' + Object.keys(THRESHOLDS).join(', '));
  return {
    eye: v.eye,
    ppu,
    ortho: !!v.ortho,
    threshold: v.threshold ?? (v.shading ? THRESHOLDS[v.shading] : 1),
    planes: v.viewProj ? frustum(v.viewProj) : v.planes || null,
    pad: v.pad || 0,
  };
}

export function frustum(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    w = r(3),
    out = [];
  for (const i of [0, 1]) {
    const a = r(i);
    for (const s of [1, -1]) {
      const p = w.map((x, k) => x + s * a[k]),
        l = Math.hypot(p[0], p[1], p[2]);
      out.push(p.map((x) => x / l));
    }
  }
  return out;
}
function proj(F, p, e, v, near) {
  if (v.ortho) return e * v.ppu;
  const d = Math.max(Math.hypot(F[p] - v.eye[0], F[p + 1] - v.eye[1], F[p + 2] - v.eye[2]) - F[p + 3], near);
  return (e / d) * v.ppu;
}
function visible(F, p, v) {
  if (!v.planes) return true;
  const r = F[p + 3] + v.pad;
  for (const q of v.planes) if (q[0] * F[p] + q[1] * F[p + 1] + q[2] * F[p + 2] + q[3] < -r) return false;
  return true;
}

export function select(h, views, o = {}) {
  const V = (Array.isArray(views) ? views : [views]).map((v) => (v.ppu ? v : makeView(v)));
  const F = h.data,
    U = h.u32,
    out = new Uint32Array(h.count),
    thr = o.threshold ?? V[0].threshold,
    cull = o.cull ?? true;
  let n = 0,
    tris = 0;
  for (let i = 0; i < h.count; i++) {
    const p = i * 16,
      e = F[p + 12],
      pe = F[p + 13];
    if (pe < 1e38) {
      let need = false;
      for (const v of V)
        if (proj(F, p + 8, pe, v, h.near) > thr) {
          need = true;
          break;
        }
      if (!need) continue;
    }
    if (e > 0) {
      let coarse = false;
      for (const v of V)
        if (proj(F, p + 4, e, v, h.near) > thr) {
          coarse = true;
          break;
        }
      if (coarse) continue;
    }
    if (cull) {
      let vis = false;
      for (const v of V)
        if (visible(F, p, v)) {
          vis = true;
          break;
        }
      if (!vis) continue;
    }
    out[n++] = i;
    tris += U[p + 15] / 3;
  }
  return { clusters: out.subarray(0, n), triangles: tris, threshold: thr };
}

export function gather(h, sel, out) {
  out = out && out.length >= sel.triangles * 3 ? out : new Uint32Array(sel.triangles * 3);
  let n = 0;
  for (const c of sel.clusters) {
    const f = h.u32[c * 16 + 14],
      k = h.u32[c * 16 + 15];
    out.set(h.indices.subarray(f, f + k), n);
    n += k;
  }
  return out.subarray(0, n);
}
