//
//
export const ADAPT6_FAMS = ['metal', 'wood', 'cloth'];
export const ADAPT6 = /*wgsl*/ `
struct Adapt6 { s: Surf, em: vec3f };
// re-expresses m with local y as grain axis
fn adapt6Turn(m0: MatIn, side: bool) -> MatIn { var m = m0; let az = matAz(m);
  if (side) { m.q = vec3f(m0.q.y, m0.q.z, m0.q.x); m.qn = vec3f(m0.qn.y, m0.qn.z, m0.qn.x); m.ax = m0.ay; m.ay = az; }
  return m; }
fn adapt6(m0: MatIn, k: vec4u, tint: vec3f, vp: vec3f, loco: bool) -> Adapt6 {
  var m = m0; let sub = k.y; let lt = tint * tint * (tint * 0.3 + 0.7); var id = MAT_castIron; var em = vec3f(0.0); var flatc = vec4f(0.0);
  m.wear = 0.0;
  let low = 1.0 - smoothstep(0.8, 2.2, vp.y);
  if (loco) { m = matLocoIn(m, vp); } else { m = matCarIn(m, vp, 0.3); }
  let carDust = select(low * 0.5, 0.0, loco);
  switch k.x {
    case 0u: { id = select(MAT_jacket, MAT_paintBlack, sub == 2u || !loco); if (sub == 1u) { id = MAT_paintGreen; } m.ext.z += carDust * 0.5; }
    case 1u: { id = MAT_smokebox; if (sub == 2u) { m.soot = max(m.soot, 0.5); m.ext.x = max(m.ext.x, 0.5); } }
    case 2u, 8u: { id = MAT_paint; m.col = max(lt, vec3f(0.024, 0.024, 0.025)); m.ext.z += carDust; if (sub == 1u || sub == 3u) { m.oil = max(m.oil, 0.35); } if (sub == 4u) { m.soot = max(m.soot, 0.3); m.wear = 0.3; } if (!loco) { m.rust = 0.12; } }
    case 3u: { id = select(MAT_steel, MAT_gear, sub == 1u); m.tint = clamp(tint, vec3f(0.7), vec3f(1.0)); m.oil *= 0.5; m.ext.z *= 0.4; if (sub == 2u) { m.wear = 0.6; } }
    case 4u: { id = MAT_tyre; m.oil = 0.0; if (sub == 1u) { id = MAT_gear; } m.ext.z = select(0.0, 0.3, sub == 2u); }
    case 5u: { id = MAT_brass; m.age = select(0.35, 0.75, sub == 1u); }
    case 6u: { id = MAT_coal; }
    case 7u: { id = MAT_woodPaint; m.col = max(lt, vec3f(0.03)); m = adapt6Turn(m, sub == 0u); m.ext = vec4f(-1.0, max(vp.y - 1.2, 0.001), 0.0, 0.0); m.vary = -0.4; }
    case 13u: { id = select(MAT_deck, MAT_timber, sub == 1u); m.tint = clamp(tint, vec3f(0.6), vec3f(1.3)); m.ext = vec4f(0.0); }
    case 9u: { id = MAT_glass; }
    case 10u: { if (sub == 1u) { id = MAT_castIron; } else { id = select(MAT_roof, MAT_deck, sub == 2u); m.ext = vec4f(0.0); m.ext.x = -1.0; m.soot = max(m.soot, 0.4); } }
    case 11u: { flatc = vec4f(vec3f(0.03) * tint, 0.6); }
    case 12u: { flatc = vec4f(0.04, 0.04, 0.04, 0.1); em = vec3f(14, 10.5, 6.5); if (sub == 1u) { em = vec3f(6, 0.4, 0.15); } if (sub == 2u) { em = vec3f(6, 3.2, 0.6); } if (sub == 3u) { em = vec3f(0.6, 0.45, 0.3); } }
    case 14u: { id = MAT_bark; m.ext = vec4f(0.0); }
    case 19u: { id = MAT_timberNew; m.ext = vec4f(0.0); }
    case 15u: { flatc = vec4f(select(vec3f(0.035), vec3f(0.09, 0.05, 0.025), sub == 2u) * tint, 0.7); if (sub == 1u) { em = vec3f(14, 5, 1); } }
    case 16u: { id = MAT_copper; }
    case 17u: { id = MAT_castIron; m.tint = max(tint, vec3f(0.7)); m.ext.z += carDust * 0.6; if (sub == 1u) { id = MAT_iron; } if (sub == 2u) { m.oil = 0.8; } }
    case 18u: { flatc = vec4f(0.022, 0.021, 0.021, 0.95); }
    case 20u: { if (sub == 1u) { flatc = vec4f(vec3f(0.06, 0.03, 0.018) * tint, 0.5); } id = MAT_canvas; m.tint = tint * 0.8; m.ext = vec4f(0.0); }
    case 21u: { id = MAT_gear; }
    case 22u: { flatc = vec4f(0.02, 0.02, 0.02, 0.9); em = vec3f(10, 3.4, 0.6); }
    default: { flatc = vec4f(vec3f(0.1) * tint, 0.8); }
  }
  var o: Adapt6; o.em = em;
  if (flatc.w > 0.0) { o.s = surf(flatc.rgb, flatc.w, 0.0, m.n); o.s.ao = m.ao; } else { o.s = matSurface(id, m); }
  return o;
}`;
