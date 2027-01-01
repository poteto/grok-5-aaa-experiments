const G = globalThis,
  ST = (G.__x13cargo ||= { on: false });
try {
  if (typeof window !== 'undefined') {
    if (!G.__texkit) await import(new URL('../../lib/texkit.js', import.meta.url).href);
    if (G.__texkit?.textures && !G.__cfg?.tex?.off && !G.__texkitReg?.sealed) {
      G.__texkit.textures('x13cargo', {
        maps: {
          width: 1024,
          height: 1024,
          layers: 4,
          format: 'rgba8',
          wrap: 'clamp',
          compress: false,
          fallback: [0.5, 0.5, 0.5, 0.5],
          src: new URL('../x13/cargo/assets/maps.bin', import.meta.url),
        },
      });
      ST.on = true;
    }
  }
} catch (e) {
  ST.err = String(e);
}
const FNS = `
// x13cargo: sewn construction, wear and labels from one baked map
struct x13cargo_S { c: vec3f, sl: vec2f, r: f32, cav: f32, metal: f32, sheen: f32, sh: f32 }
fn x13cargo_lim(s: f32, l: f32) -> f32 { return l * s / sqrt(l * l + s * s); }
fn x13cargo_box(q: vec2f, h: vec2f, w: f32, f: f32) -> f32 {
  let b = mk_rect(q, h); let d = normalize(vec2f(h.y, h.x));
  let x = min(abs(dot(q, vec2f(d.x, -d.y))), abs(dot(q, d))) + step(0.0, b);
  return max(mk_line(b, w, f), mk_line(x, w, f));
}
fn x13cargo_apply(i: MkIn, V: vec3f, x: MkExtra, kind: u32, vr: u32, pa: u32, pk: vec3f, f: f32, gx: vec2f, gy: vec2f, T: vec3f, B: vec3f, s0: x13cargo_S) -> x13cargo_S {
  var s = s0; let uv = i.uv; let x13texcargo_q = x13texcargo_on(i, 1.0); let e = x.extra;
  if (i.edge > 73.5 && i.edge < 80.5 && (kind == 12u || kind == 4u)) {
    //                                             
    let id = floor((i.edge - 73.9) / 2.0); let cv = saturate((i.edge - 74.0 - id * 2.0) / 1.4);
    var col = vec3f(0.46, 0.46, 0.48); s.metal = 0.85; s.r = 0.42;
    if (id > 0.5) { col = vec3f(0.035, 0.035, 0.04); s.metal = 0.0; s.r = 0.5; }
    if (id > 1.5) { col = vec3f(0.6, 0.42, 0.16); s.metal = 0.85; s.r = 0.42; }
    s.c = col * (1.0 - 0.6 * cv); s.sl = vec2f(0.0); s.cav = 1.0 - 0.5 * cv; s.sheen = 0.0; s.sh = 0.4 * cv;
    return s;
  }
  let k = 1.0 - smoothstep(0.005, 0.011, f * (OF.res.y / 1080.0));
  if (k <= 0.0) { return s; }
  var xo = vec4f(0.0); var xc = vec4f(0.0); var xl = 0u; var xg = vec2f(1.0); var mode = 0;
  if (kind == 11u && e.w <= 0.0) {
    mode = 1;
    if (vr == 0u && abs(e.x - 0.384) < 0.004) { xo = vec4f(0.495312, 0.279492, 1.269531, 1.269531); xc = vec4f(-0.384, -0.214, 0.384462, 0.214462); xl = 0u; xg = vec2f(1.0, 1.0); }
    else if (vr == 1u && pa == 97u && abs(e.x - 0.384) < 0.004) { xo = vec4f(0.495312, 0.774609, 1.269531, 1.269531); xc = vec4f(-0.384, -0.164, 0.384462, 0.164462); xl = 0u; xg = vec2f(1.0, 1.0); }
    else if (vr == 2u && abs(e.x - 0.214) < 0.004) { xo = vec4f(0.216797, 0.167969, 0.976563, 0.976563); xc = vec4f(-0.214, -0.164, 0.214, 0.164); xl = 3u; xg = vec2f(1.0, 1.0); }
    else { mode = 0; }
  } else if (kind == 10u && abs(e.w - 0.12) < 0.004) {
    mode = 2; let v = vr & 7u;
    if (v == 0u) { xo = vec4f(0.376953, 0.271484, 1.054688, 1.054688); xc = vec4f(-0.35, -0.25, 0.35, 0.25); xl = 1u; xg = vec2f(1.0, 1.0); } else if (v == 2u) { xo = vec4f(0.376953, 0.717578, 1.054688, 1.054688); xc = vec4f(-0.35, -0.16, 0.35, 0.21037); xl = 1u; xg = vec2f(1.0, -1.0); } else if (v == 1u) { xo = vec4f(0.325195, 0.210938, 1.269531, 1.269531); xc = vec4f(-0.25, -0.16, 0.25, 0.21); xl = 2u; xg = vec2f(0.0, -1.0); } else if (v == 5u) { xo = vec4f(0.325195, 0.696289, 1.269531, 1.269531); xc = vec4f(-0.25, -0.16, 0.25, 0.21); xl = 2u; xg = vec2f(0.0, 1.0); } else { mode = 0; }
  } else if (kind == 2u) {
    mode = 3;
    if (pa == 8227u && vr == 0u) { xo = vec4f(0.439453, 0.007813, 0.546875, 0.328125); xc = vec4f(0.0, 0.0, 1.0, 1.0); xl = 3u; xg = vec2f(1.0, 1.0); } else if (pa == 7298u && vr == 0u) { xo = vec4f(0.509766, 0.351563, 0.478516, 0.28125); xc = vec4f(0.0, 0.0, 1.0, 1.0); xl = 3u; xg = vec2f(1.0, 1.0); } else if (pa == 5183u && vr == 1u) { xo = vec4f(0.509766, 0.648438, 0.234375, 0.140625); xc = vec4f(0.0, 0.0, 1.0, 1.0); xl = 3u; xg = vec2f(1.0, 1.0); } else if (pa == 10795u && vr == 1u) { xo = vec4f(0.753906, 0.648438, 0.234375, 0.117188); xc = vec4f(0.0, 0.0, 1.0, 1.0); xl = 3u; xg = vec2f(1.0, 1.0); } else { mode = 0; }
  } else if ((kind == 3u || kind == 9u) && abs(e.z + 731.5) < 0.25) { mode = 4; xo = vec4f(0.007813, 0.34375, 1.953125, 1.953125); xc = vec4f(0.0, 0.0, 0.25, 0.25); xl = 3u; xg = vec2f(1.0, 1.0); }
  if (mode > 0) {
    let sw = xg.x == 0.0;
    var q = select(uv * xg, vec2f(uv.y, uv.x * xg.y), sw);
    let dx = select(gx * xg, vec2f(gx.y, gx.x * xg.y), sw); let dy = select(gy * xg, vec2f(gy.y, gy.x * xg.y), sw);
    if (mode == 4) { q = abs(fract((uv + i.seed) / 0.5) * 2.0 - 1.0) * 0.25; }
    let m = tx_layer(TX_x13cargo_maps, clamp(q, xc.xy, xc.zw) * xo.zw + xo.xy, xl, dx * xo.zw, dy * xo.zw);
    let d = (m - 128.0 / 255.0) * (255.0 / 127.0);
    if (mode <= 2) {
      let g0 = d.xy * 1.44 * k;
      let cq = abs(uv - vec2f(0.07, 0.125));
      let ease = select(select(1.0, 0.67, vr == 0u && ((uv.x > -0.09 && uv.x < 0.17 && uv.y > 0.015 && uv.y < 0.1) || (cq.x < 0.1 && cq.y < 0.08))), 0.5, mode == 2);
      let g = select(g0 * xg, vec2f(g0.y * xg.y, g0.x), sw) * ease;
      let tone = d.z * 1.5 * k * ease; let soil = saturate(d.w) * k * 1.0; let mat = saturate(-d.w) * k;
      //                                                                                          
      let L = normalize(OF.sun.xyz * x.toWorld + vec3f(0.0, 1e-5, 0.0));
      let n1 = normalize(i.ng - T * g.x - B * g.y);
      let lit = smoothstep(-0.1, 0.35, dot(i.ng, L));
      let F = normalize(mix(normalize(vec3f(0.3, 0.8, 0.5) * x.toWorld + V * 0.6), L, lit * 0.7) + i.ng * 0.05);
      let fill = x13cargo_lim(2.4 * (dot(n1, F) - dot(i.ng, F)), 0.9) * mix(1.0, 0.7, lit);
      s.sl += g;
      s.sh = saturate(-tone * select(0.5, 0.6, mode == 1)) * lit;
      var c = s.c * exp2(x13cargo_lim((tone + fill) * select(1.25, 1.4, mode == 1), 2.6) + select(0.0, select(0.32, 0.18, (vr & 8u) != 0u) * k, mode == 2));
      if (mode == 1) {
        c *= 1.0 - 0.45 * soil * (1.0 - 0.85 * x13texcargo_q); s.sh = max(s.sh, 0.2 * soil * lit * (1.0 - x13texcargo_q));
        if (vr == 0u && uv.x < 0.15 && uv.x > -0.075 && uv.y > 0.04 && uv.y < 0.08) {
          c = mix(c, vec3f(0.22, 0.22, 0.23) * exp2(clamp(tone * 0.4 + fill, -0.8, 1.0)), mat); s.sh *= 1.0 - mat;
          s.metal = mix(s.metal, 0.6, mat); s.r = mix(s.r, 0.45, mat); s.sheen *= 1.0 - mat;
        } else {
          c = mix(c, vec3f(0.05, 0.049, 0.047) * exp2(clamp(tone + fill, -1.0, 1.2)), mat);
          s.r = mix(s.r, 0.95, mat); s.sheen = mix(s.sheen, 0.15, mat); s.sh = max(s.sh, 0.55 * mat * lit);
        }
      } else {
        let cover = (vr & 8u) != 0u;
        c = select(mix(c, c * 1.4 + 0.02, soil * 0.6), c * mix(vec3f(1.0), vec3f(0.6), soil * 0.8), cover);
        c = mix(c, vec3f(0.62, 0.62, 0.64) * exp2(clamp(tone + fill, -1.5, 0.5)), mat);
        s.metal = mix(s.metal, 0.5, mat); s.r = mix(s.r, 0.45, mat); s.sheen *= 1.0 - mat;
      }
      s.c = c; s.cav *= 1.0 - 0.35 * saturate(-tone) * select(1.0, 0.5, mode == 2);
    } else if (mode == 3) {
      if (any(m != vec4f(0.5))) {
        var c = select(mix(mix(vec3f(0.88, 0.88, 0.85), pk * 0.85, m.y), vec3f(0.9), mix(m.z, smoothstep(0.3, 0.7, m.z), x13texcargo_q)), pk, vr == 1u);
        c = mix(c, c * vec3f(0.8, 0.77, 0.72), m.w * 0.4);
        c = mix(c, vec3f(0.012, 0.012, 0.015), mix(saturate(m.x * 1.15), smoothstep(0.3, 0.7, m.x), x13texcargo_q));
        s.c = mix(s.c, c, k); s.sl *= 0.4; s.r = mix(s.r, 0.6, m.x);
      }
    } else {
      //                                                                                               
      let mx = max(pk.r, max(pk.g, pk.b)); let mn = min(pk.r, min(pk.g, pk.b));
      let anod = saturate(max((mx - mn) * 4.0, (0.4 - mx) * 6.0));
      let wear = saturate(d.x * 0.8 + d.y) * k;
      var c = s.c * (1.0 + d.z * 0.16 * k - 0.15 * saturate(d.w) * k);
      c = mix(c, mix(c * 1.25 + 0.05, vec3f(0.62, 0.62, 0.63), anod), wear * mix(0.5, 0.55, anod));
      s.c = c; s.r += (0.06 * d.z + 0.08 * saturate(d.w)) * k;
    }
  }
  let hw = max(e.x, 0.005); let a = uv.y; let y = uv.x;
  if (kind == 12u) {
    //                                                     
    let kr = (1.0 - mk_ss(0.15, 0.4, f / 0.005)) * k * (1.0 - x13texcargo_q); let kq = k * (1.0 - x13texcargo_q);
    let rib = sin(a / 0.005 * 6.2832 + 1.5 * sin(y / 0.006 * 6.2832));
    s.sl.y += rib * 0.18 * kr; s.c *= 1.0 + 0.07 * rib * kr;
    let ed = hw - abs(y);
    let thr = select(pk * vec3f(0.5, 0.42, 0.4), vec3f(0.3, 0.29, 0.27), pk.r < 0.3);
    s.c *= 1.0 + kq * (0.12 * mk_ss(0.006, 0.016, ed) - 0.3 * (1.0 - mk_ss(0.0, 0.004, abs(ed - 0.006))) - 0.25 * (1.0 - mk_ss(0.0, 0.003, ed)));
    var t = mk_line(ed - 0.0055, 0.0011, f) * mk_pulses(a / 0.006, 0.7, f / 0.006);
    if (pa == 5u) { t = max(t, x13cargo_box(vec2f((fract(a / 0.3 + 0.5) - 0.5) * 0.3, y), vec2f(0.0247, 0.0135), 0.0013, f));}
    if (pa == 9u) { t = max(t, x13cargo_box(vec2f(min(a, 0.26 - a) - 0.022, y), vec2f(0.013, 0.011), 0.0012, f)); }
    s.c = mix(s.c, thr, t * 0.7 * kq);
    s.sl.x += sign(y) * ((1.0 - saturate(abs(ed - 0.006) / 0.004)) * sign(ed - 0.006) * 0.6 - 0.5 * (1.0 - mk_ss(0.0, 0.012, ed))) * kq;
    let w = select(saturate(i.edge), 0.0, i.edge > 50.0);
    let gm = mk_ss(0.45, 0.75, mk_vn(vec2f(a * 14.0, y * 90.0), 131u)) * saturate(w * 1.5);
    s.c *= 1.0 - 0.12 * gm * k;
  } else if (kind == 4u) {
    //                                                                         
    let ed = abs(uv.y); let fz = f / 0.013; let p = uv.x / 0.0065 + select(0.0, 0.5, uv.y > 0.0);
    let tooth = mk_step(0.36 - ed, fz) * mk_pulses(p, 0.62, f / 0.0065); let gap = mk_step(0.42 - ed, fz);
    var c = pk * (0.82 + 0.1 * mk_pulses(uv.y * 5.0, 0.5, fz * 5.0));
    c = mix(mix(c, vec3f(0.05), gap), vec3f(0.5, 0.49, 0.46), tooth);
    c *= 1.0 - 0.55 * mk_line(ed - 0.72, 0.08, fz) * mk_pulses(uv.x / 0.006, 0.7, f / 0.006);
    s.c = mix(s.c, c, k); s.metal = mix(s.metal, tooth * 0.7, k); s.r = mix(s.r, mix(0.8, 0.45, tooth), k);
    s.sl = mix(s.sl, vec2f((fract(p) - 0.3) * 1.2 * tooth * (1.0 - mk_ss(0.15, 0.4, f / 0.0065)), -sign(uv.y) * 0.4 * mk_ss(0.2, 0.4, ed) * gap), k);
  } else if (kind == 1u && (abs(e.y - 0.3) < 0.001 || (e.y == 0.0 && hw < 0.0145))) {
    //                         
    let ed = hw - abs(y); let lum = mk_lum(pk);
    let kr = (1.0 - mk_ss(0.15, 0.4, f / 0.005)) * k * (1.0 - x13texcargo_q); let kq = k * (1.0 - x13texcargo_q);
    let rib = sin(a / 0.005 * 6.2832 + 1.2 * sin(y / 0.006 * 6.2832));
    s.c *= 1.0 + 0.12 * rib * kr; s.sl.y += rib * 0.2 * kr;
    var t = mk_line(ed - hw * 0.28, 0.0012, f) * mk_pulses(a / 0.007, 0.7, f / 0.007);
    if (e.y > 0.0) { t = max(t, x13cargo_box(vec2f((fract(a / 0.3 + 0.5) - 0.5) * 0.3, y), vec2f(0.0225, 0.015), 0.0014, f)); }
    s.c = mix(s.c, select(pk * 0.45, vec3f(0.24, 0.23, 0.21), lum < 0.2), t * 0.65 * kq);
    if (lum > 0.4 && e.y == 0.0) {
      let gm = mk_ss(0.55, 0.8, mk_vn(vec2f(a * 9.0, y * 120.0), 141u)) * mk_ss(0.4, 0.7, mk_vn(vec2f(a * 3.0, 1.0), 142u));
      s.c *= 1.0 - 0.18 * gm * k;
    }
  } else if (kind == 0u || kind == 8u) {
    //                                 
    let de = e.xy - abs(uv); let dd = min(de.x, de.y);
    s.c *= 1.0 - k * (0.3 * exp(-max(dd - 0.016, 0.0) / 0.003) * step(0.016, dd) + 0.08 * step(dd, 0.016));
  }
  return s;
}
`;
export const x13cargo_fns = ST.on
  ? FNS
  : FNS.replace(
      'tx_layer(TX_x13cargo_maps, clamp(q, xc.xy, xc.zw) * xo.zw + xo.xy, xl, dx * xo.zw, dy * xo.zw)',
      'vec4f(0.5)',
    );
export const x13cargo_var = 'var x13cargo_sh = 0.0;';
export const x13cargo_call =
  '{ let x13cargo_o = x13cargo_apply(i, V, x, kind, vr, pa, pk.rgb, f, gx, gy, T, B, x13cargo_S(c, sl, r, cav, metal, s.sheen, 0.0)); c = x13cargo_o.c; sl = x13cargo_o.sl; r = x13cargo_o.r; cav = x13cargo_o.cav; metal = x13cargo_o.metal; s.sheen = x13cargo_o.sheen; x13cargo_sh = x13cargo_o.sh; }';
