//
import { LAYERS } from './bake.js';

export const TIMBER_VERT = /* wgsl */ `
  if (v.c.x > 2.5) {
    // authored stick: normalized section plus metric relief
    let sw = v.c.x > 3.1; // span-wood-shape: per-member flip, bow, twist, gaps; checks and bites open further with distance
    let fl = sw && B.y > 0.5; var fk = 0.0;
    face = u32(v.c.z + 0.5);
    var t = v.a.x; var sec = v.a.yz * vec2f(hy, hz) + vec2f(v.c.w, v.d.x) * min(1.0, min(hy, hz) / 0.06);
    ln = v.b.xyz;
    if (sw) { fk = smoothstep(11.0, 26.0, distance(mid, frame.camPos.xyz)) * B.w * 2.0; sec += v.d.yz * fk; }
    if (fl) {
      t = 1.0 - t; sec.y = -sec.y; ln = vec3f(-ln.x, ln.y, -ln.z);
      if (face == 1u || face == 3u) { face = 4u - face; } else if (face >= 4u) { face = 9u - face; }
    }
    if (face >= 4u) { let cs = select(P.c.xy, P.c.zw, face == 5u); let sg = select(-1.0, 1.0, face == 5u); ln = normalize(vec3f(sg, -cs.x * sg, -cs.y * sg)); }
    lp = vec3f(t * L + mix(dot(P.c.xy, sec), dot(P.c.zw, sec), t), sec);
    edge = v.b.w;
    o.ext = vec4f(lp, v.c.y);
    if (sw) {
      let tc = clamp(t, 0.0, 1.0); let bow = C.xy * 0.08 * min(1.0, L / 3.0); let bw = sin(tc * 3.14159);
      let tw = C.z * 0.1 * (tc - 0.5); var q = sec + bow * bw;
      lp.x += (v.a.w + v.d.w * fk) * select(1.0, -1.0, fl);
      // gaps between members lying side by side: B.z holds the side and the amount
      let gb = round(B.z * 255.0);
      if (gb > 0.5) {
        let gsd = floor(gb / 85.0); let ga = (gb - gsd * 85.0) / 84.0; let xs = tc * L + seed * 50.0;
        let gw = 0.55 + 0.3 * sin(xs * 1.9) + 0.15 * sin(xs * 5.3 + 1.0) + 0.3 * (1.0 - smoothstep(0.0, 0.6, min(tc, 1.0 - tc) * L));
        let zn = clamp(sec.y / hz, -1.0, 1.0); let gs = select(zn, select(1.0, -1.0, gsd > 1.5) * (0.5 + 0.5 * zn * select(1.0, -1.0, gsd > 1.5)), gsd > 0.5);
        q.y -= gs * min(ga * gw * 0.05 * (1.0 + 0.6 * fk), hz * 0.4);
      }
      lp = vec3f(lp.x, q.x - q.y * tw, q.y + q.x * tw);
      ln = vec3f(ln.x - dot(ln.yz, bow) * cos(tc * 3.14159) * 6.0 / max(L, 0.5), ln.y - ln.z * tw * 2.0, ln.z + ln.y * tw * 2.0);
      // deep in a check the sun does not reach
      let ls = vec3f(dot(frame.sunDir.xyz, ax), dot(frame.sunDir.xyz, ay), dot(frame.sunDir.xyz, az));
      let dk = saturate((v.c.y - 0.6) * 3.0);
      ln = normalize(ln - ls * (max(dot(ln, ls), 0.0) + 0.3) * dk);
    }
  } else `;

export const TIMBER_FRAG = /* wgsl */ `
const WT0 = ${LAYERS};
`;

export const ASHLAR_VERT = /* wgsl */ `
  if (v.c.x > 3.5) {
    // authored ashlar: metric draft and pitch on a stretched block
    face = u32(v.c.z + 0.5);
    let pk = 0.6 + 0.9 * fract(seed * 13.7);
    let dz = select(v.d.x, v.d.x * pk * clamp(hy / 0.25, 0.6, 1.3), v.d.x > 0.0);
    lp = vec3f(v.a.x * L + v.a.w, v.a.y * hy + v.c.w, hz + dz);
    ln = v.b.xyz; edge = v.b.w;
    o.ext = vec4f(lp, dz);
  } else `;

export const ASHLAR_FRAG = /* wgsl */ `
fn waSurf(v: wkV2F, P: wkPart, N: vec3f) -> wkSurface {
  var s = wkdefaultSurface(N);
  let sd = f32(P.n.y >> 16u) / 65535.0;
  let lp = v.ext.xyz; let proud = v.ext.w; let cav = v.ext2.y; let draft = v.col.w;
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let r1 = wkhs(sd * 31.7); let r2 = wkhs(sd * 57.1 + 0.2); let r3 = wkhs(sd * 91.3 + 0.7);
  // each block was cut from its own bed: bedding runs roughly level, tilted a little per block
  let an = (r1 - 0.5) * 0.35; let ca = cos(an); let sa = sin(an);
  let q = vec2f(lp.x + lp.z * 0.7, lp.y);
  let bq = vec2f(q.x * ca - q.y * sa, q.x * sa + q.y * ca);
  let dq = vec2f(g_dlx.x + g_dlx.z * 0.7, g_dlx.y); let eq = vec2f(g_dly.x + g_dly.z * 0.7, g_dly.y);
  let kb = vec2f(0.5, 0.4 + 0.5 * r2);
  let buv = bq * kb + sd * 7.0;
  let sa_ = wkT(WT0 + 4, buv, dq * kb, eq * kb); let sb_ = wkT(WT0 + 5, buv, dq * kb, eq * kb);
  let fine = wkT(11, q * 1.3 + sd * 3.0, dq * 1.3, eq * 1.3);
  let rk = vec4f(0.0, sb_.xy, sb_.z * 0.6 + sa_.r * 0.4 - 0.2);
  let bedK = 0.2 + 0.8 * r3 * r3;
  var c = wkgranite(sd) * (0.75 + 0.5 * sa_.r) * (1.0 + (sa_.g - 0.5) * 0.6 * bedK) * (0.85 + 0.3 * sa_.b);
  let rk1 = select(0.0, 1.0, (P.m.x & 524288u) != 0u);
  c *= mix(mix(0.8, 0.7, rk1), mix(1.15, 1.3, rk1), rk.a) * P.g.z * mix(1.0, 0.95, rk1) * mix(0.88, 1.08, wkssq(0.0, 0.08, proud));
  // tooled draft is smoother and a shade paler; chisel strokes run across it
  let e = min(min(lp.x, P.o.w - lp.x), P.x.w - abs(lp.y));
  let tool = 0.5 + 0.5 * sin((lp.x + lp.y) * 260.0);
  c = mix(c, c * (1.08 + 0.08 * tool * (1.0 - wkssq(0.002, 0.006, g_foot))), draft * 0.8);
  let f = wkpframe(v.col.xyz, N, 0.45);
  let below = select(P.g.w - v.col.y, 30.0, P.g.w < -900.0);
  let hag = v.col.y - P.g.x;
  let w = wkstoneWeather(c, f, az, hag, v.col.y - P.g.y, below, cav * 0.6 + (1.0 - rk.a) * 0.3, fine, v.col.xyz, rk1);
  c = w.rgb;
  // efflorescence: salts crystallise where seepage dries, hanging from the bed joint and along the tide line of rising damp
  let m = wkTF(12, f, 0.3);
  let down = P.x.w - lp.y * sign(ay.y + 1e-3);
  let drip = wkT(WT0 + 3, vec2f(lp.x * 0.7 + sd * 9.0, down * 0.4 + sd), dq * 0.7, eq * 0.7).g;
  let gate = wkssq(0.62, 0.8, r2 * 0.4 + m.g * 0.8);
  let seepE = gate * wkssq(0.5, 0.68, drip + 0.25 - down * (1.2 + 2.0 * r3)) * (1.0 - wkssq(6.0, 14.0, below));
  let tide = 0.9 + 1.0 * m.g + 0.25 * r1;
  let tideE = (1.0 - wkssq(0.0, 0.18 + 0.2 * fine.a, abs(hag - tide + (drip - 0.5) * 0.4))) * wkssq(0.45, 0.65, m.b + fine.g * 0.3);
  let eff = saturate(max(seepE, tideE * 0.8)) * (0.5 + 0.5 * fine.a);
  c = mix(c, vec3f(0.3, 0.295, 0.285), eff * 0.4);
  // rising damp below the tide line
  let damp = 1.0 - wkssq(tide - 0.5, tide, hag + (drip - 0.5) * 0.3);
  c = wkwetC(c, damp * 0.45);
  let head = wkssq(0.0, 0.08 + 0.14 * r1 + 0.06 * rk.a, down);
  // joints
  let jw = max(0.025, g_foot * 1.2);
  let j = wkssq(-0.005, jw, e);
  let ret = select(0.0, 1.0, v.mat.z != 1u);
  c *= mix(0.6, 1.0, j) * mix(1.0, 0.6, ret) * mix(0.8, 1.0, head);
  // the course above shades the head of the block
  let sl = wkslope(rk) * 1.1 * (1.0 - 0.8 * draft) + (vec2f(r1, r3) - 0.5) * 0.5 * (1.0 - draft);
  s.normal = normalize(N + ax * sl.x + ay * sl.y);
  s.albedo = c; s.roughness = mix(mix(0.9, 0.78, draft), 0.55, max(w.a, damp * 0.4)); s.spec = 0.7;
  s.ao = mix(0.4, 1.0, j) * (1.0 - 0.6 * cav) * mix(0.75, 1.0, head) * mix(0.55, 1.0, wkssq(-0.1, 0.9, hag));
  g_sh = mix(0.5, 1.0, head) * mix(0.7, 1.0, j) * (1.0 - 0.4 * cav);
  return s;
}
`;
