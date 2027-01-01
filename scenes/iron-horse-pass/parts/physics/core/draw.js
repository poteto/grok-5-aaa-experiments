//

/*                                                                                                                    */
export const LAYOUT = {
  bodies: [['position', 'spin'], ['quaternion']],
  deck: [['dy', 'lateral', 'twist', 'shake']],
  plants: [
    ['dx', 'dy', 'dz', 'agitation'],
    ['vx', 'vy', 'vz', 'forced'],
  ],
  particles: [
    ['x', 'y', 'z', 'radius'],
    ['vx', 'vy', 'vz', 'opacity'],
    ['ax', 'ay', 'az', 'kind*100000+id'],
  ],
  steam: [
    ['x', 'y', 'z', 'radius'],
    ['vx', 'vy', 'vz', 'density'],
    ['age01', 'squash', 'age', 'id'],
  ],
  cloth: [
    ['x', 'y', 'z', '1'],
    ['nx', 'ny', 'nz', '0'],
  ],
};
export const PARTICLE = { dust: 0, grit: 1, drop: 2, needle: 3, leaf: 4, straw: 5, chip: 6 };
export const particleKind = (table, i) => Math.floor(table[i * 12 + 11] / 100000);

/*                                                                                                   */
export const CLOTH_VERTEX = {
  arrayStride: 32,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 16, format: 'float32x3' },
  ],
};

/*                                                                                              */
export function packView(out, { eye, fwd, fovY, heightPx, vel = [0, 0, 0], shutter = 1 / 240, maxBlurPx = 6 }) {
  out.set([...eye, (2 * Math.tan(fovY / 2)) / heightPx, ...fwd, shutter, ...vel, maxBlurPx]);
  return out;
}

/* 
                                                                                                 
                                                                                     
 */
export function sortBackToFront(src, count, dst, eye, { stride = 12, forward = null, keep = null } = {}) {
  const idx = [],
    key = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    if (keep && !keep(src, o)) continue;
    const x = src[o] - eye[0],
      y = src[o + 1] - eye[1],
      z = src[o + 2] - eye[2];
    key[i] = forward ? x * forward[0] + y * forward[1] + z * forward[2] : x * x + y * y + z * z;
    idx.push(i);
  }
  idx.sort((a, b) => key[b] - key[a]);
  idx.forEach((i, k) => dst.set(src.subarray(i * stride, i * stride + stride), k * stride));
  return idx.length;
}

/* 
                                                                                                               
                                                                               
                                                                                                    
                                                                                                            
                                                                                        
                                                                                                   
 */
export function makePlantField(
  trackAt,
  {
    s0,
    s1,
    ds = 1.5,
    offsets = [2, 2.8, 3.8, 5.2],
    sides = [-1, 1],
    height = 0.7,
    kind = 'grass',
    freq = 1.7,
    groundAt = null,
    fade = 4,
  },
) {
  const ns = Math.max(2, Math.ceil((s1 - s0) / ds) + 1),
    step = (s1 - s0) / (ns - 1),
    no = offsets.length,
    plants = [];
  for (const side of sides)
    for (let i = 0; i < ns; i++) {
      const f = trackAt(s0 + i * step);
      for (const o of offsets) {
        const p = [0, 1, 2].map((k) => f.position[k] + f.right[k] * o * side);
        if (groundAt) p[1] = groundAt(...p);
        plants.push({ kind, position: p, height, freq });
      }
    }
  return { plants, s0, ds: step, ns, fade, offsets: [...offsets], sides: [...sides], height, first: 0 };
}
function locateCell(f, s, lat) {
  const side = f.sides.indexOf(lat < 0 ? -1 : 1);
  if (side < 0) return null;
  const u = Math.min(f.ns - 1.0001, Math.max(0, (s - f.s0) / f.ds)),
    i = Math.floor(u),
    l = Math.abs(lat),
    O = f.offsets,
    no = O.length;
  let k = 0;
  while (k < no - 2 && l > O[k + 1]) k++;
  //
  const fv = Math.max(0, (l - O[k]) / (O[k + 1] - O[k])),
    over = l - O[no - 1];
  return {
    base: f.first + (side * f.ns + i) * no + k,
    no,
    fu: u - i,
    fv: over > 0 ? 1 + Math.min(1, over / (f.fade ?? 4)) : Math.min(1, fv),
  };
}
/*                                                                                        */
export function fieldAt(f, plants, s, lat, out = new Float32Array(8)) {
  out.fill(0, 0, 8);
  const c = locateCell(f, s, lat);
  if (!c) return out;
  const v = Math.min(1, c.fv),
    o = Math.max(0, c.fv - 1);
  for (let j = 0; j < 8; j++) {
    const g = (q) => plants[q * 8 + j],
      a = c.base,
      b = c.base + c.no;
    const p = g(a) + (g(a + 1) - g(a)) * v,
      q = g(b) + (g(b + 1) - g(b)) * v;
    out[j] = p + (q - p) * c.fu;
  }
  if (o > 0) {
    const k = 1 - o * Math.min(1, out[7] / Math.max(Math.hypot(out[0], out[2]), 1e-6));
    for (let j = 0; j < 8; j++) out[j] *= j === 7 ? 1 - o : k;
  }
  return out;
}
/*                                                                                                                      */
export function fieldCell(f, s, lat) {
  const c = locateCell(f, s, lat);
  return c ? [c.base, c.fu, c.fv, c.no] : [0, 0, 0, 0];
}

/*                                                                    */
export const FIELD_WGSL = /* wgsl */ `
// part 0 = displacement and agitation, part 1 = velocity.
fn phdField(cell: vec4f, part: u32) -> vec4f {
  if (cell.w == 0.0) { return vec4f(0.0); }
  let a = u32(cell.x) * 2u; let b = a + u32(cell.w) * 2u; let v = min(cell.z, 1.0); let o = max(cell.z - 1.0, 0.0);
  var r = mix(mix(phdPlantTexel(a + part), phdPlantTexel(a + part + 2u), v), mix(phdPlantTexel(b + part), phdPlantTexel(b + part + 2u), v), cell.y);
  if (o > 0.0) {
    let d = mix(phdPlantTexel(a + 2u), phdPlantTexel(b + 2u), cell.y); let f = mix(phdPlantTexel(a + 3u).w, phdPlantTexel(b + 3u).w, cell.y);
    r *= 1.0 - o * min(1.0, f / max(length(d.xz), 1e-6)); if (part == 1u) { r.w = f * (1.0 - o); }
  }
  return r;
}
`;

/*                                                                                                 */
export function trackPoint(trackAt, s, lat, h = 0) {
  const f = trackAt(s);
  const p = [0, 1, 2].map((k) => f.position[k] + f.right[k] * lat);
  p[1] += h;
  return p;
}

/*                                                                                                */
export async function trackProbe(createPhysics, track, opts) {
  return (await createPhysics({ duration: 1, track }, opts)).trackAt;
}

/*                                                 */
export function steamJet(meta, table, i) {
  const id = table[i * 12 + 11];
  return (meta.steam.jets || []).findIndex((j) => id >= j.first && id < j.end);
}

/*                                                                                                             */
export const beatPulse = (beats, decay = 4) => Math.exp(-(beats - Math.floor(beats)) * decay);
