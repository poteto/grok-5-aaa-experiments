import { textures } from '../../lib/texkit.js';
const ST = (globalThis.__x13hard ||= { on: false, tagged: 0 });
if (!ST.on && typeof fetch !== 'undefined' && !globalThis.__texkitReg?.sealed) {
  try {
    textures('x13hard', {
      wear: {
        width: 1024,
        height: 1024,
        format: 'rgba8',
        compress: false,
        wrap: 'repeat',
        fallback: [0, 0, 0, 0],
        src: new URL('../x13/hard/assets/wear.bin', import.meta.url),
      },
    });
    ST.on = true;
  } catch {}
}
const on = ST.on;
export const X13HARD_TOOL = /* wgsl */ `
fn x13hard_ttex(p: vec2f, f: f32) -> vec4f {
  let q = vec2f(p.x, 0.5 + abs(fract(p.y / 0.5) * 2.0 - 1.0) * 0.25) / 0.768;
  return ${on ? 'tx_sample(TX_x13hard_wear, q, vec2f(f / 0.768, 0.0), vec2f(0.0, f / 0.768))' : 'vec4f(0.0)'};
}
//                                                              
fn x13hard_edge(p: vec3f, c: vec3f, h: vec3f) -> f32 {
  let d = h - abs(p - c);
  if (min(d.x, min(d.y, d.z)) < -0.002) { return 1.0; }
  return max(min(d.x, d.y), min(max(d.x, d.y), d.z));
}
fn x13hard_rr(q: vec2f, h: vec2f, r: f32) -> f32 { let d = abs(q) - h + r; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0) - r; }
//                                                          
fn x13hard_rrg(q: vec2f, h: vec2f, r: f32) -> vec2f {
  let e = 0.0003;
  let g = vec2f(x13hard_rr(q + vec2f(e, 0.0), h, r) - x13hard_rr(q - vec2f(e, 0.0), h, r), x13hard_rr(q + vec2f(0.0, e), h, r) - x13hard_rr(q - vec2f(0.0, e), h, r));
  return g / max(length(g), 1e-6);
}
//                                
fn x13hard_dig(q: vec2f, n: u32, f: f32) -> f32 {
  var M = array<u32, 10>(63u, 6u, 91u, 79u, 102u, 109u, 125u, 7u, 127u, 111u);
  let m = M[n % 10u];
  var d = 9.0;
  let a = vec2f(0.6, 0.2); let b = vec2f(0.2, 0.45);
  if ((m & 1u) != 0u) { d = min(d, mk_rect(q - vec2f(0.0, 0.85), a)); }
  if ((m & 2u) != 0u) { d = min(d, mk_rect(q - vec2f(0.55, 0.43), b)); }
  if ((m & 4u) != 0u) { d = min(d, mk_rect(q - vec2f(0.55, -0.43), b)); }
  if ((m & 8u) != 0u) { d = min(d, mk_rect(q - vec2f(0.0, -0.85), a)); }
  if ((m & 16u) != 0u) { d = min(d, mk_rect(q - vec2f(-0.55, -0.43), b)); }
  if ((m & 32u) != 0u) { d = min(d, mk_rect(q - vec2f(-0.55, 0.43), b)); }
  if ((m & 64u) != 0u) { d = min(d, mk_rect(q, a)); }
  return 1.0 - mk_ss(-f, f, d);
}
fn x13hard_apply(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, Fr: GwFrame, kind: u32, f: f32) -> MkOut {
  var o = o0;
  if (Fr.zone != 5u || !(kind == 1u || kind == 3u || kind == 9u || kind == 10u) || f > 0.006) { return o; }
  let p = Fr.p; let an = abs(Fr.n);
  let fade = 1.0 - mk_ss(0.003, 0.006, f);
  let rad = length(vec2f(p.x, p.y - 0.125));
  let ang = atan2(p.x, p.y - 0.125);
  var q = p.zy; var e = 1.0;
  let turned = p.z > 0.0455 && rad < 0.045;
  let side = abs(p.x) > 0.031 && abs(p.x) < 0.0365 && abs(p.y - 0.12) < 0.031 && abs(p.z + 0.03) < 0.076;
  let pa = vec2f(p.z + 0.056, p.y - 0.12); let ha = vec2f(0.026, 0.013);
  let pb = vec2f(p.z + 0.002, p.y - 0.12); let hb = vec2f(0.02, 0.013);
  if (turned) {
    q = vec2f(ang * 0.036, p.z);
    //                                                
    e = min(min(abs(p.z - 0.062), abs(p.z - 0.102)), min(min(abs(p.z - 0.111), abs(p.z - 0.138)), min(abs(p.z - 0.142), abs(p.z - 0.178))));
  } else {
    if (an.y > an.x && an.y > an.z) { q = p.zx; } else if (an.z > an.x) { q = p.xy; }
    e = min(min(x13hard_edge(p, vec3f(0.0, 0.12, -0.03), vec3f(0.035, 0.03, 0.075)), x13hard_edge(p, vec3f(0.0, 0.168, -0.04), vec3f(0.031, 0.02, 0.05))),
            min(x13hard_edge(p, vec3f(0.0, -0.114, 0.02), vec3f(0.029, 0.023, 0.051)), x13hard_edge(p, vec3f(0.0, -0.088, 0.02), vec3f(0.0285, 0.01, 0.0505))));
  }
  let k = 1.5;
  let t = x13hard_ttex(q * k + vec2f(0.11, 0.05), f * k);
  let t2 = x13hard_ttex(q * 2.4 + vec2f(0.43, 0.17), f * 2.4);
  let touch = gw_touch(Fr).x;
  let base = o.s.albedo; let lum = mk_lum(base);
  var c = base; var met = o.s.metal; var rough = o.s.rough; var tilt = vec3f(0.0); var occ = 1.0;
  let metal = kind == 3u || kind == 10u;
  let zone = saturate(0.55 + touch);
  let wear = saturate(t.r * 1.3) * zone * fade;
  //                                              
  let grp = mk_vn(q * 26.0 + 3.1, 131u) * 0.65 + mk_vn(q * 95.0, 137u) * 0.35;
  let run = mk_ss(0.5, 0.62, grp);
  let bite = (mk_vn(q * 160.0, 139u) - 0.5) * 0.003 + (t2.r + t2.g) * 0.004;
  let ew = select(0.0062 + 0.003 * mk_ss(0.5, 0.75, grp), 0.0026, turned);
  var edge = (1.0 - mk_ss(ew * 0.75, ew * 0.75 + 0.0012 + f, e - bite)) * run * fade;
  let chip = saturate(max(t2.g, t.g) * 1.5) * (1.0 - mk_ss(ew, ew + 0.01, e)) * fade;
  if (side) {
    //                           
    //                                                                       
    let dl = min(x13hard_rr(pa, ha, 0.006), x13hard_rr(pb, hb, 0.006));
    let spot = max(max(1.0 - mk_ss(0.004, 0.012, length(pa - vec2f(-0.022, 0.011))), 1.0 - mk_ss(0.003, 0.009, length(pa - vec2f(0.012, -0.013)))),
                   max(1.0 - mk_ss(0.004, 0.011, length(pb - vec2f(0.018, 0.01))), 1.0 - mk_ss(0.002, 0.007, length(pb - vec2f(-0.017, -0.011)))));
    let lw = (0.0006 + 0.0018 * spot) * (0.5 + mk_vn(q * 260.0, 141u));
    edge = max(edge, (1.0 - mk_ss(lw * 0.6, lw + f, abs(dl) - bite * 0.25)) * mk_ss(0.15, 0.5, spot) * 0.85 * fade);
  }
  if (metal) {
    let dark = select(1.0 - mk_ss(0.15, 0.35, lum), 0.0, turned && p.z > 0.059 && p.z < 0.141);
    let bare = vec3f(0.4, 0.405, 0.415);
    let w = saturate(max(edge, chip) * 0.9 + wear * 0.45);
    c = mix(c, mix(min(base * 1.4 + 0.04, vec3f(0.8)), bare, dark), w);
    met = mix(met, 0.3, w * dark);
    c *= 1.0 - 0.4 * saturate(t.b * 1.3) * (1.0 - dark) * fade;
    //                                              
    if (side && abs(p.x) < 0.0338 && Fr.n.x * sign(p.x) > 0.8) {
      let h = vec2f(0.0195, 0.0078); let d = x13hard_rr(pa, h, 0.0022);
      let inside = (1.0 - mk_ss(-f * 0.5, f * 0.5, d)) * fade;
      let g = x13hard_rrg(pa, h, 0.0022);
      let bev = (1.0 - mk_ss(0.0004, 0.0016 + f, -d)) * inside;
      tilt += vec3f(0.0, g.y, g.x) * bev * 0.9;
      let sh = (1.0 - mk_ss(0.0, 0.0035, x13hard_rr(pa - vec2f(0.0008, -0.001), h, 0.0022))) * (1.0 - inside) * fade;
      c *= 1.0 - 0.6 * sh; occ *= 1.0 - 0.6 * sh;
      let r = vec2f(-pa.x * sign(p.x), pa.y);
      var ink = 0.0;
      let s = 0.0042;
      ink = max(ink, x13hard_dig((r - vec2f(-0.0125, 0.0)) / s, 2u, f * 0.5 / s));
      ink = max(ink, x13hard_dig((r - vec2f(-0.0045, 0.0)) / s, 4u, f * 0.5 / s));
      ink = max(ink, 1.0 - mk_ss(-f * 0.5, f * 0.5, mk_rect(r - vec2f(0.0085, 0.0026), vec2f(0.007, 0.0014))));
      ink = max(ink, 1.0 - mk_ss(-f * 0.5, f * 0.5, mk_rect(r - vec2f(0.0065, -0.0026), vec2f(0.005, 0.0014))));
      var pl = mix(vec3f(0.36, 0.36, 0.355), vec3f(0.03), ink);
      pl *= 1.0 + 0.25 * bev * g.y - 0.2 * saturate(t.b);
      c = mix(c, pl, inside); met = mix(met, 0.0, inside); rough = mix(rough, 0.5, inside);
    }
    //                                                              
    if (side && abs(p.x) > 0.034) {
      let gz = p.z - 0.0245; let gr = (1.0 - mk_ss(0.0005, 0.0013 + f, abs(gz))) * fade;
      c *= 1.0 - 0.65 * gr; occ *= 1.0 - 0.6 * gr;
      tilt.z -= clamp(gz / 0.001, -1.0, 1.0) * gr * 0.8;
      let lip = (1.0 - mk_ss(0.0, 0.001 + f, abs(abs(gz) - 0.0022))) * fade;
      c = mix(c, mix(c, bare * 0.7, dark), lip * 0.5 * run); met = mix(met, 0.3, lip * 0.5 * run * dark);
    }
  } else if (kind == 9u) {
    //                                                
    c += vec3f(0.03) * saturate(t.r + t.b) * fade;
  } else {
    let dark = 1.0 - mk_ss(0.1, 0.35, lum);
    c = mix(c, mix(base * 0.55, vec3f(0.22), dark), saturate(wear * 0.5 + chip * 0.7 + edge * select(0.5, 0.3, turned)));
    c *= 1.0 - 0.35 * saturate(t.b * 1.3) * (1.0 - dark) * fade;
  }
  o.s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  o.s.metal = met; o.s.rough = rough; o.occl *= occ;
  var tl = gw_out(Fr.cs, tilt); tl -= i.ng * dot(tl, i.ng);
  let nn = normalize(o.s.n + tl);
  if (dot(nn, V) > 0.05) { o.s.n = nn; }
  return o;
}
`;
