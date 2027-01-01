//
//
import { RAIL_H } from './dims.js';
export const need = {
  1: ['metal', ['fn matTrackIn', 'MAT_rail']],
  2: ['wood', ['fn matWoodTimber', 'MAT_creosote']],
  4: ['stone', ['fn matStoneS', 'MAT_mortar']],
  8: ['metal', ['MAT_castIron']],
  16: ['wood', ['fn matWoodPaint', 'MAT_roof']],
};

export function adaptMask(lib, ctx, want) {
  let mask = 0;
  const fams = new Set();
  for (const k in need) {
    if (!(want & k)) continue;
    const [fam, names] = need[k];
    try {
      const c = lib.matWGSL(ctx, [fam]);
      if (/fn matInLocal/.test(c) && /sky: f32/.test(c) && names.every((n) => c.includes(n))) {
        mask |= +k;
        fams.add(fam);
      }
    } catch {
      /*                  */
    }
  }
  return { mask, fams: [...fams] };
}

export const adaptWGSL = (mask) => /* wgsl */ `
struct WkPick { id: u32, m: MatIn };
fn wkseed(P: wkPart) -> f32 { return f32(P.n.y >> 16u) / 65535.0; }
fn wkPick(v: wkV2F, G: vec3f, own: wkSurface) -> WkPick {
  var o: WkPick; o.id = 0xffffu; o.m = matIn(v.wpos, G);
  let mat = v.mat.y;
${
  mask & 1
    ? `  if (v.mat.x == 0u && mat == 2u) {
    var d = wkuvm()[0]; d.y = 0.0;
    if (dot(d, d) < 0.25) { d = vec3f(TDIR.x, 0.0, TDIR.y); }
    let coarse = v.ext2.z > 0.5;
    o.m = matTrackIn(v.wpos, G, d, v.uv.x, (1.0 - v.ext.y) * ${RAIL_H.toFixed(4)} * select(1.0, 0.3, coarse && v.ext.y > 0.6), select(v.uv.y, 0.0, coarse), v.ext.z, v.ext.w);
    o.m.ao = v.ext2.x; o.id = MAT_rail; return o;
  }`
    : ''
}
${
  mask & 4
    ? `  if (v.mat.x == 0u && mat == 5u && v.ext.w > 0.0 && v.ext2.z < 0.5) {
    o.m.seed = v.ext2.x; o.m.ao = v.ext2.y; o.m.ext = vec4f(max(v.ext.y, 0.001), max(v.uv.y, 0.001), abs(v.ext.w), 0.0); o.m.vary = -0.8; o.id = MAT_masonry; return o;
  }`
    : ''
}
  if (v.mat.x == 0u) { return o; }
  let P = wParts[v.mat.x]; let shape = v.mat.w & 15u;
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay); let L = P.o.w;
  let qn = vec3f(dot(G, ax), dot(G, ay), dot(G, az));
  let A = unpack4x8unorm(P.m.y); let B = unpack4x8unorm(P.m.z);
  var m = matInLocal(v.wpos, G, v.ext.xyz - vec3f(L * 0.5, 0.0, 0.0), qn, ax, ay);
  m.seed = wkseed(P); m.px = g_foot; m.edge = v.col.w; m.age = A.x; m.ao = mix(0.5, 1.0, own.ao);
${
  mask & 2
    ? `  if (mat == 0u && shape != 5u && unpack4x8unorm(P.n.w).z == 0.0) {
    let tie = (P.m.x & 1024u) != 0u; let renew = unpack4x8unorm(P.n.w).w > 0.5;
    m.ext = vec4f(P.x.w, P.y.w, L * 0.5, select(100.0, 0.0, tie));
    m.vary = clamp((g_w4.x - 0.35) * 2.0, -1.0, 1.0);
    m.soot = A.w * 0.8; m.rust = clamp(g_w4.z * 1.6, 0.0, 1.0); m.wet = max(P.g.w, 0.0) * 0.5; m.wear = B.w; m.ao = own.ao;
    if (tie) { m.q.x += P.g.z; }
    o.id = select(select(MAT_timber, MAT_timberNew, renew), MAT_creosote, A.y > 0.55);
    if (shape == 1u) { o.id = MAT_log; m.ext = vec4f(P.x.w, 0.0, 0.0, 0.0); m.tint = vec3f(select(1.0, 0.65, (P.m.x & 4096u) != 0u)); }
    o.m = m; return o;
  }`
    : ''
}
${
  mask & 4
    ? `  if (mat == 4u) {
    let across = normalize(vec3f(-G.z, 0.0, G.x) + vec3f(1e-4, 0.0, 0.0));
    var q = matInAxis(v.wpos, G, P.o.xyz + ax * L * 0.5, across); q.seed = m.seed; q.px = g_foot;
    let lp = v.ext.xyz; let e = min(min(lp.x, L - lp.x), P.x.w - abs(lp.y));
    q.vary = -B.x; q.ao = own.ao; q.edge = v.col.w;
    q.ext = vec4f(max(v.wpos.y - P.g.x, 0.001), select(max(P.g.w - v.wpos.y, 0.001), 0.0, P.g.w < -900.0), 0.0, max(e, 0.001));
    o.m = q; o.id = MAT_stone; return o;
  }`
    : ''
}
${mask & 8 ? `  if (mat == 1u && shape != 6u) { let cast_ = (P.m.x & 2048u) != 0u; m.rust = select(0.1 + 0.25 * A.x, 0.0, cast_); m.soot = select(0.3, 0.55, cast_); m.age = A.x; m.edge *= 0.4; o.m = m; o.id = select(MAT_iron, MAT_castIron, cast_); return o; }` : ''}
${
  mask & 16
    ? `  if ((mat == 13u || mat == 12u) && (abs(G.y) < 0.7 || P.g.z > 0.5)) {
    let roof = P.g.z > 0.5;
    let up = select(vec3f(0.0, 1.0, 0.0), az, roof);
    var q = matInAxis(v.wpos, G, P.o.xyz, up); q.seed = m.seed; q.px = g_foot; q.vary = 0.3;
    if (mat == 12u) { q = matInAxis(v.wpos, G, P.o.xyz, ax); q.seed = m.seed; q.col = wkPaintC(P.g.y) ; q.ext.x = -1.0; o.id = MAT_woodPaint; }
    else if (roof) { q.ext.x = 0.0; o.id = MAT_roof; }
    else { let hag = v.wpos.y - P.g.x - 0.4; q.ext = vec4f(0.2, max(hag, 0.001), max(P.x.w * 2.0 - hag, 0.001), 0.0); o.id = MAT_woodPaintRed; }
    q.px = g_foot; o.m = q; return o;
  }`
    : ''
}
  return o;
}`;
export const ADAPT = 1; //
