export const CDLOD_WGSL = /* wgsl */ `
struct Node { a: vec4f, b: vec4f, c: vec4f, d: vec4f };   // see cdlod.js
@group(3) @binding(0) var<storage, read> nodes: array<Node>;
@group(2) @binding(13) var lodField: texture_2d<f32>;

const LOD_UNIT: f32 = 1.0 / 256.0;   // lattice step of level -2

// continuous level of detail at p; must match CDLOD.node
fn lodU(nd: Node, p: vec2f, h: f32) -> f32 {
  let d = max(distance(frame.camPos.xyz, vec3f(p.x, h, p.y)), 0.05);
  var u = max(0.0, log2(d) + nd.b.x);
  if (nd.c.z > 0.5 && u > nd.b.w) {
    let dim = vec2i(textureDimensions(lodField));
    let g = (p - nd.d.xy) * nd.d.z;
    let gc = clamp(g, vec2f(0.0), vec2f(dim - 1));
    let i0 = min(vec2i(gc), dim - 2); let f = gc - vec2f(i0);
    let x = mix(mix(textureLoad(lodField, i0, 0).xy, textureLoad(lodField, i0 + vec2i(1, 0), 0).xy, f.x),
                mix(textureLoad(lodField, i0 + vec2i(0, 1), 0).xy, textureLoad(lodField, i0 + vec2i(1, 1), 0).xy, f.x), f.y)
            + length(g - gc) * nd.d.w;
    let t = d * nd.b.yz + nd.c.y * x;
    u = min(u, max(nd.b.w, log2(max(min(t.x, t.y), 1e-5)) + nd.c.x));
  }
  return u;
}

var<private> gCaster: bool = false;
fn displaced(p: vec2f, h: f32, spacing: f32) -> f32 {
  // geometric displacement from the deformation field, prefiltered to the vertex spacing
  let lod = max(0.0, log2(spacing / (TP.deform2.x * 1.2)));
  var d = defH(p, lod);
  // Shallow relief shadows itself in the deformation field. In the shadow map its coarse quads
  // would throw long straight-sided slabs at grazing sun, so casters keep only deep features.
  if (gCaster) { d = sign(d) * max(abs(d) - 0.05, 0.0); }
  return h + d;
}

struct VRes { wp: vec3f, gp: vec2f };

fn terrainVertex(vi: u32, ii: u32) -> VRes {
  let nd = nodes[ii];
  let gi = vec2i(vec2u(vi % (GRIDN + 1u), vi / (GRIDN + 1u)));
  var k = i32(nd.a.w) + 2;
  var g = vec2i(round(nd.a.xy / LOD_UNIT)) + gi * (1 << u32(k));
  var q = vec2f(g) * LOD_UNIT;
  var h = baseH(q);
  var u = lodU(nd, q, h);
  // slide odd vertices onto each coarser lattice in turn
  for (var it = 0; it < 14; it++) {
    let w = clamp((u - f32(k - 2) - MORPH_A) / (MORPH_E - MORPH_A), 0.0, 1.0);
    if (w <= 0.0) { break; }
    let o = g & vec2i(1 << u32(k));
    if (any(o != vec2i(0))) {
      q = select(q - vec2f(o) * (LOD_UNIT * w), vec2f(g - o) * LOD_UNIT, w >= 1.0);
      g -= o;
      h = baseH(q);
      u = lodU(nd, q, h);
    }
    if (w < 1.0) { break; }
    k++;
  }
  // prefilter width follows the field too, so it cannot jump when nodes change
  let spacing = exp2(max(u - 0.7, nd.b.w)) / 64.0;
  var res: VRes;
  res.wp = vec3f(q.x, displaced(q, h, spacing), q.y);
  res.gp = q;
  return res;
}
`;

export function gridWGSL(src, A) {
  const f = (v) => (+v).toFixed(5);
  const F = A.fine || { x0: 1e5, z0: 1e5, cell: 1, n: 2, m: 2 };
  const code = /* wgsl */ `
fn sgv(t: vec2i, k: i32, w: f32) -> f32 {
  let q = textureLoad(lodField, t, 0).xy;
  let hi = floor(q / 4096.0); let lo = q - hi * 4096.0;
  let a = select(select(hi.x, lo.x, k == 1), hi.y, k == 2);
  let b = select(select(lo.x, hi.y, k == 1), lo.y, k == 2);
  return mix(a, b, w) / ${f(A.QS)} + (${f(A.Q0)});
}
fn sgf(g: vec2f, dim: vec2i, row: i32, k: i32, w: f32) -> f32 {
  let gc = clamp(g, vec2f(0.0), vec2f(dim - 1));
  let i0 = min(vec2i(gc), dim - 2); let t = gc - vec2f(i0);
  let c = vec2i(i0.x * 2 + select(0, 1, k >= 3), i0.y + row); let j = select(k, k - 3, k >= 3);
  return mix(mix(sgv(c, j, w), sgv(c + vec2i(2, 0), j, w), t.x), mix(sgv(c + vec2i(0, 1), j, w), sgv(c + vec2i(2, 1), j, w), t.x), t.y);
}
fn sgU(nd: Node, p: vec2f, h: f32) -> f32 {
  let d = max(distance(frame.camPos.xyz, vec3f(p.x, h, p.y)), 0.05);
  let ld = log2(d);
  var a = ld + nd.b.x + max(ld - (nd.c.z - 2.0), 0.0) * ${f(A.farK)};
  if (nd.d.y > 0.0) { a += log2(1.0 + min(nd.d.z, nd.d.y * abs(d - nd.d.x) / max(d, 0.1))); }
  let s = (max(a, nd.c.w) - (${f(A.A0)})) / ${f(A.DA)};
  let sc = clamp(s, 0.0, ${f(A.NA - 1)});
  let k = min(i32(sc), ${A.NA - 2}); let w = sc - f32(k);
  let gf = (p - vec2f(${f(F.x0)}, ${f(F.z0)})) * ${f(1 / F.cell)};
  var u: f32;
  if (nd.b.z >= 0.0 && all(gf > vec2f(0.0)) && all(gf < vec2f(${f(F.n - 1)}, ${f(F.m - 1)}))) { u = sgf(gf, vec2i(${F.n}, ${F.m}), i32(nd.b.z), k, w); }
  else { u = sgf((p - vec2f(${f(A.open.x0)}, ${f(A.open.z0)})) * ${f(1 / A.open.cell)}, vec2i(${A.open.n}, ${A.open.m}), i32(nd.c.x), k, w); }
  u += (s - sc) * ${f(A.DA)};
  return max(nd.b.w, max(ld + nd.b.y, min(u, ld + nd.d.w)));
}
`;
  const H = 'fn lodU(nd: Node, p: vec2f, h: f32) -> f32 {';
  return src
    .replace(H, () => code + H + '\n  if (nd.c.z > 1.5) { return sgU(nd, p, h); }')
    .replace('let dim = vec2i(textureDimensions(lodField));', `let dim = vec2i(${A.old[0]}, ${A.old[1]});`)
    .replace(
      'let spacing = exp2(max(u - 0.7, nd.b.w)) / 64.0;',
      'let spacing = exp2(max(u - select(0.7, nd.c.y, nd.c.z > 1.5), nd.b.w)) / 64.0;',
    );
}
