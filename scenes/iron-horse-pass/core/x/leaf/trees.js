import { knobs } from './params.js';
import { BODY } from './body.js';
export const GROWN =
  BODY +
  knobs(`
fn x_leaf_tq(T: Tree, P: vec3f, hu: f32) -> vec2f {
  let hgt = max(P.y - T.p.y, 0.0);
  let rv = P.xz - T.p.xz - vec2f(T.x0.y, T.x2.y) * hgt / max(T.x1.y, 1e-3);
  return rv / max(T.info.y * (0.8 - 0.5 * hu * hu), 0.35);
}
fn x_leaf_tkeep(T: Tree, c: vec3f, h: f32) -> f32 {
  let P = T.p.xyz + trX(T, c); let hu = trHu(T, P);
  if (x_leaf_body()) {
    // trees the host already thinned, and young ones, keep more of what they have
    let amt = (smoothstep(0.75, 1.15, T.col.w) * 0.7 + 0.35) * x_leaf_huge(T.p.xyz, T.info.x);
    let big = x_leaf_big(T.p.xyz, T.info.x);
    let k = x_leaf_bkeep(x_leaf_tq(T, P, hu), hu, T.info.z, h, big, amt * smoothstep(4.0, 10.0, T.info.x) * $tThin * ($thin / 1.15), $bTFill) * (1.0 + 0.6 * max(1.0 - T.col.w, 0.0) * (1.0 - big) * $close);
    return select(k, 1.0 + (k - 1.0) * 0.5, k > 1.0);
  }
  return x_leaf_keep(x_leaf_tq(T, P, hu), hu, T.info.z, h, $tThin * (1.0 - 0.35 * x_leaf_far(P)) * (1.0 - 0.15 * x_leaf_near(T.p.xyz)));
}
fn trFoliageLight(T: Tree, F: TF, P: vec3f, V: vec3f, vis: f32, kind: u32, N: vec3f, ao: f32, tau: f32, tn: f32, relief: f32, rnd: f32, calm: f32, look: vec4f) -> TrLight {
  let B = trFoliageLight0(T, F, P, V, vis, kind, N, ao, tau, tn, relief, rnd, calm, look);
  if (!x_leaf_on() || kind != 0u) { return B; }
  let hu = trHu(T, P);
  if (x_leaf_body()) {
    let big = x_leaf_big(T.p.xyz, T.info.x); let ex2 = clamp((relief - select(0.62, 0.54, calm > 1.5)) * 3.5, -1.0, 1.0);
    let o = x_leaf_bcrown(B.d, B.a, T.col.rgb, P, x_leaf_tq(T, P, hu), V, hu, ex2, 0.5 * ex2, T.info.z, vis, big, 1.04 * $tGain, $bTSat);
    return TrLight(o.d, o.a, saturate(B.k * mix(0.4, 1.0, big) + 0.15 * big * $bGrain * min(vis * 3.0, 1.0)));
  }
  let ex = clamp((relief - select(0.62, 0.54, calm > 1.5)) * 3.5, -1.0, 1.0);
  let o = x_leaf_crown(B.d, B.a, T.col.rgb, P, x_leaf_tq(T, P, hu), V, hu, ex, clamp(tn * 1.5 + (rnd - 0.5) * 1.4, -1.0, 1.0), T.info.z, vis * exp(-tau), 1.04, 0.95);
  return TrLight(o.d, o.a, saturate(B.k + 0.4 * $detail * min(vis * 3.0, 1.0)));
}
`);
export const SPRAYS =
  BODY +
  knobs(`
fn x_leaf_v4(w: u32, k: u32) -> f32 { return f32((w >> ((k & 3u) * 4u)) & 15u) / 15.0; }
fn x_leaf_seed(T: S2T) -> f32 { return fract(T.p.x * 0.618 + T.p.z * 0.371); }
// Per-tree stand terms packed by standPack(): openness, fullness, sky light.
fn x_leaf_stand(T: S2T) -> vec3f {
  let w = u32(T.nb.w * 65536.0 + 0.5);
  if (w == 0u) { return vec3f(0.5); }
  return mix(vec3f(0.5), vec3f(f32(w & 31u), f32((w >> 5u) & 31u), f32((w >> 10u) & 31u)) / 31.0, saturate($bCan));
}
fn x_leaf_s2keep(E: S2E, e: u32, T: S2T) -> f32 {
  let fq = vec2f(f32((E.l.w >> 16u) & 255u), f32(E.l.w >> 24u)) * (3.0 / 255.0) - 1.5;
  let u = saturate((E.c.y - T.ln.w) / max(T.ln.z - T.ln.w, 0.2));
  if (x_leaf_body()) {
    let st = x_leaf_stand(T);
    let k = x_leaf_bkeep(fq / 0.9, u, x_leaf_seed(T), fract(f32(e) * 0.618034), x_leaf_big(T.p.xyz, T.p.w), 2.0 * st.x * x_leaf_huge(T.p.xyz, T.p.w) * $sThin * ($thin / 1.15), $bSFill * 2.0 * st.y);
    // the host scales width by k and length by 0.4 + 0.6 k
    let k2 = k * (1.0 + 0.15 * (st.y - 0.5) * $close);
    return select(k2, 1.0 + (k2 - 1.0) * 0.7, k2 > 1.0);
  }
  return x_leaf_keep(fq / 0.9, u, x_leaf_seed(T), fract(f32(e) * 0.618034), $sThin * (1.0 - 0.35 * x_leaf_far(T.p.xyz)) * (1.0 - 0.15 * x_leaf_near(T.p.xyz)));
}
fn x_leaf_s2(d: vec3f, a: vec3f, T: S2T, C: vec3f, V: vec3f, q: vec2f, u: f32, tone: f32, sh: f32, xw: u32, cn: u32) -> vec3f {
  if (x_leaf_body()) {
    var bx = 0.0;
    if (xw != 0u) { bx = clamp((f32((xw >> 16u) & 255u) / 255.0 - 0.5) * 2.4, -1.0, 1.0); }
    let big = x_leaf_big(T.p.xyz, T.p.w); let st = x_leaf_stand(T);
    // undo part of the host's per-spray and per-corner contrast on small crowns
    let fn2 = clamp((tone - 0.5) * 2.0, -1.0, 1.0) + select(-0.3, 0.5, cn == 2u) * (1.0 - big);
    let o = x_leaf_bcrown(d, a * (0.85 + 0.3 * st.z), T.col.rgb, C, q / 0.9, V, u, bx, fn2, x_leaf_seed(T), sh, big, $sGain * $bSGain, 1.06);
    return o.d + o.a;
  }
  var ex = 0.0; let fine = (tone - 0.47) * 3.0 + select(-0.25, 0.5, cn == 2u);
  if (xw != 0u) {
    let az = T.col.w * 0.5; let k = u32(floor(az));
    let bv = mix(x_leaf_v4(xw, k), x_leaf_v4(xw, k + 1u), fract(az));
    ex = clamp((f32((xw >> 16u) & 255u) / 255.0 - 0.5) * 2.4 + (bv - 0.35) * 1.2, -1.0, 1.0);
  }
  let o = x_leaf_crown(d, a, T.col.rgb, C, q / 0.9, V, u, ex, clamp(fine, -1.0, 1.0), x_leaf_seed(T), sh, 1.0 * $sGain, 1.1);
  return o.d + o.a;
}
`);
const LAYER = { emergent: 1.25, canopy: 1, subcanopy: 0.6, regen: 0.2 };
export function standPack(t, S) {
  const c01 = (v) => Math.max(0, Math.min(1, v));
  const crowd = t.crowding ?? t.crowd ?? 0.5,
    edge = t.edgeAmt ?? t.edge ?? 0.3;
  const lay = LAYER[t.layer] ?? c01((t.height - 4) / 8);
  const sparse = c01(((S.dens ?? 1) - 0.6) / 0.45) * (S.dead ? 0.4 : 1) * (S.id === 'L5' ? 0.6 : 1);
  const open = lay * sparse * (1.15 - 0.6 * crowd + 0.3 * edge);
  const full = 0.3 + 0.5 * crowd + (t.layer === 'subcanopy' || t.layer === 'regen' ? 0.2 : 0) + 0.3 * (1 - sparse);
  const sky = t.canopyLight != null ? c01(0.5 + (t.canopyLight - 0.72) * 1.2) : 0.5;
  const b = (v) => Math.round(c01(v) * 31);
  return Math.max(1, b(open / 2) | (b(full) << 5) | (b(sky) << 10)) / 65536;
}
