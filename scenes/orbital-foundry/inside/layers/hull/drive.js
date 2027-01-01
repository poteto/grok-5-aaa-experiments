//
import { VARIANT, ENGINES } from './drive-spec.js';

const IDS = {
  dvBell: 1,
  dvLiner: 2,
  dvHoop: 3,
  dvPipe: 4,
  dvPump: 5,
  dvFrame: 6,
  dvStub: 7,
  dvWrap: 8,
  dvSteel: 10,
  dvDark: 11,
  dvPale: 12,
  dvOchre: 13,
  dvBare: 14,
  dvCopper: 15,
  dvCloth: 16,
  dvGrey: 17,
  dvVoid: 18,
  dvLag: 19,
};
export const idOf = (part) => IDS[part.name] || 0;
//
export function pick(model, part, index, base) {
  const id = IDS[part.name];
  return id && !(base && base.user?.[0] >>> 24 === 11) ? { id } : null;
}
const f = (v) => (+v).toFixed(3);
const R = VARIANT === 'regen';
const find = ENGINES.map(
  ([y, z, r, x, L, rt], k) =>
    `{ let d = distance(p.yz, vec2f(${f(y)}, ${f(z)})) / ${f(r)}; if (d < best) { best = d; e = vec4f(${f(y)}, ${f(z)}, ${f(r)}, ${f(x)}); ln = ${f(L)}; ek = ${f(k)}; } }`,
).join('\n    ');

export const wgsl = /* wgsl */ `
var<private> hx_drive_glow: vec3f;
var<private> hx_drive_shadow: f32;
fn hx_drive_n(p: vec3f) -> f32 { return mk_vn(vec2f(p.x + p.z * 0.61, p.y - p.z * 0.83), 71u); }

fn hx_drive(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra, id: u32, close: bool) -> MkSurf {
  var s = s0; let p = i.pos; var n = i.ng;
  let la = length(i.dpx); let lb = length(i.dpy); let fp = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 1e-3, 20.0);
  var c = vec3f(0.3); var r = 0.5; var m = 0.0; var cav = 1.0;
  hx_drive_glow = vec3f(0.0); hx_drive_shadow = 0.0;
  let nz = hx_drive_n(p * 0.35);
  if (id < 10u) {
    var best = 1e9; var e = vec4f(0.0); var ln = 1.0; var ek = 0.0;
    ${find}
    let q = p.yz - e.xy; let rad = max(length(q), 1e-3); let rd = vec3f(0.0, q / rad);
    let h = e.w - p.x; let t = saturate(h / ln);
    let ang = atan2(q.y, q.x);
    let tg = vec3f(0.0, -rd.z, rd.y);
    let ax = normalize(vec3f(-1.0, 0.0, 0.0) + n * n.x + 1e-4);
    let wear = fract(ek * 0.618 + 0.3);
    //                                                                   
    let cnt = floor(e.z * 9.0); let pitch = 6.2832 * rad / cnt;
    let gf = 1.0 - smoothstep(0.25, 0.6, fp / pitch);
    let ph = ang * cnt;
    let streak = mk_vn(vec2f(cos(ang) * 5.0 + ek * 7.0, sin(ang) * 5.0 + t * 1.5), 13u);
    switch id {
      case 1u: {
        ${
          R
            ? `c = vec3f(0.26, 0.24, 0.225) * (0.8 + 0.4 * streak); m = 0.75; r = 0.42 + 0.1 * wear;
        c *= mix(vec3f(1.0), mk_temper(0.75 - t * 0.7), 0.8);`
            : `let heat = saturate(1.15 - t * 1.5 + (streak - 0.5) * 0.25 + wear * 0.15);
        c = mix(vec3f(0.40, 0.39, 0.39), vec3f(0.46, 0.40, 0.36) * mk_temper(heat), 0.85) * (0.85 + 0.3 * streak); m = 0.9; r = 0.36 + 0.12 * t;
        let seam = mk_line((fract(t * 4.0 + 0.5) - 0.5) * ln / 4.0, 0.12, fp); c *= 1.0 - 0.5 * seam * step(0.2, t) * step(t, 0.9);`
        }
        n = normalize(n + tg * sin(ph) * 0.25 * gf);
        s.aniso = 0.6; s.anisoDir = ax;
        let Rv = reflect(-V, n); let src = normalize(vec3f(-0.62, -0.62, 0.48));
        hx_drive_glow = c * vec3f(1.0, 0.9, 0.78) * (0.05 * saturate(dot(n, src)) + 0.25 * pow(saturate(dot(Rv, src)), 5.0));
      }
      case 2u: {
        //                                         
        let dep = max(ln - h, 0.0) / e.z;
        let open = exp(-dep * 1.5);
        ${
          R
            ? `c = mix(vec3f(0.66, 0.42, 0.28), vec3f(0.50, 0.40, 0.35), wear) * (0.6 + 0.8 * streak) * (1.0 + 0.25 * sin(ph) * gf); m = 0.75; r = 0.4;
        let joint = mk_line((t - 0.42) * ln, 0.25, fp); c *= 1.0 - 0.6 * joint;`
            : `c = mix(vec3f(0.56, 0.54, 0.53), vec3f(0.60, 0.50, 0.44) * mk_temper(0.95 - t * 0.8), 0.8) * (0.7 + 0.6 * streak); m = 0.75; r = 0.38;
        c = mix(c, vec3f(0.5, 0.3, 0.2), 1.0 - smoothstep(0.3, 0.34, t));
        let seam = mk_line((fract(t * 3.0 + 0.5) - 0.5) * ln / 3.0, 0.14, fp); c *= 1.0 - 0.5 * seam * step(0.2, t) * step(t, 0.9);`
        }
        n = normalize(n + tg * sin(ph) * 0.3 * gf);
        s.aniso = 0.6; s.anisoDir = ax;
        //                                                                                          
        //                                                                  
        let src = normalize(vec3f(-0.62, -0.62, 0.48));
        let hit = q + src.yz * (max(ln - h, 0.0) / -src.x);
        let vis = 1.0 - smoothstep(e.z * 0.6, e.z * 1.15, length(hit));
        let Rv = reflect(-V, n);
        let hit2 = q + Rv.yz * (max(ln - h, 0.0) / max(-Rv.x, 0.05));
        let esc = (1.0 - smoothstep(e.z * 0.7, e.z * 1.4, length(hit2))) * step(Rv.x, 0.0);
        let ndl = saturate(dot(n, src));
        let spec = pow(saturate(dot(Rv, src)), 6.0);
        let throat = smoothstep(0.0, 0.35, t);
        hx_drive_glow = c * vec3f(1.0, 0.88, 0.72) * (vis * (0.22 * ndl + 0.7 * spec) + open * throat * (0.035 + 0.06 * esc)) * (0.8 + 0.4 * wear);
        c *= mix(0.03, 0.8, open * throat); cav = mix(0.05, 0.7, open);
        hx_drive_shadow = smoothstep(0.2, 0.8, dep);
      }
      case 3u: { c = ${R ? 'vec3f(0.66, 0.64, 0.62)' : 'vec3f(0.62, 0.60, 0.58)'} * (0.85 + 0.25 * nz); m = 0.8; r = 0.34;
        let Rv = reflect(-V, n); let src = normalize(vec3f(-0.62, -0.62, 0.48));
        hx_drive_glow = c * vec3f(1.0, 0.9, 0.78) * (0.06 * saturate(dot(n, src) + 0.2) + 0.45 * pow(saturate(dot(Rv, src)), 8.0)); }
      case 4u: { c = vec3f(0.66, 0.65, 0.64); m = 0.9; r = 0.3; }
      case 5u: { c = vec3f(0.42, 0.41, 0.40); m = 0.8; r = 0.4; }
      case 6u: { c = vec3f(0.10, 0.10, 0.105); m = 0.3; r = 0.55; }
      case 7u: { c = vec3f(0.45, 0.36, 0.30) * mk_temper(0.45 + 0.2 * nz); m = 0.9; r = 0.38; }
      default: { c = vec3f(0.42, 0.40, 0.36); r = 0.8; s.sheen = 0.3; }
    }
    if (id > 3u) { cav = mix(0.45, 1.0, smoothstep(-480.0, -488.0, p.x)); }
  } else {
    let an = abs(n); var a0 = 0u; if (an.y > an.x && an.y >= an.z) { a0 = 1u; } else if (an.z > an.x) { a0 = 2u; }
    let pj = mk_project(i, a0);
    let W = textureSampleLevel(mk_tU, mk_s, pj.uv / 14.0, 0, clamp(log2(fp / 14.0 * 512.0), 0.0, 8.0));
    let big = hx_drive_n(p * 0.09 + 5.0);
    switch id {
      case 10u: { c = vec3f(0.30, 0.31, 0.33); m = 0.8; r = 0.45; }
      case 11u: { c = vec3f(0.075, 0.078, 0.085); m = 0.2; r = 0.55; }
      case 12u: { c = vec3f(0.40, 0.395, 0.375); r = 0.58; }
      case 13u: { c = vec3f(0.40, 0.26, 0.08); r = 0.55; }
      case 14u: { c = vec3f(0.62, 0.62, 0.63); m = 1.0; r = 0.34; s.aniso = 0.3; s.anisoDir = pj.tangent; }
      case 15u: { c = vec3f(0.62, 0.38, 0.26); m = 1.0; r = 0.4; }
      case 16u: {
        c = vec3f(0.34, 0.325, 0.30); r = 0.85; s.sheen = 0.4;
        let tb = textureSampleLevel(mk_tB, mk_s, pj.uv / 8.0, 4, clamp(log2(fp / 8.0 * 512.0), 0.0, 8.0));
        n = normalize(n - (pj.tangent * tb.x + pj.btan * tb.y) * mk_fin[4].d.w * 0.6);
      }
      case 17u: { c = vec3f(0.20, 0.205, 0.21); r = 0.6; }
      case 18u: { c = vec3f(0.025); r = 0.8; cav = 0.5; }
      default: { c = vec3f(0.30, 0.29, 0.27); m = 0.6; r = 0.48; }
    }
    c *= (0.72 + 0.5 * big) * (0.88 + 0.24 * W.y);
    r += (W.y - 0.5) * 0.2 + (nz - 0.5) * 0.12;
    if (i.edge < 0.3 && id != 16u && id != 18u) { c = mix(c, vec3f(0.5), 0.35 * W.x); m = max(m, 0.4 * W.x); }
    c *= mix(1.0, 0.65, smoothstep(-60.0, -80.0, p.y));
    let oc = p - vec3f(-730.0, -12.0, 0.0);
    if (length(oc) < 30.0) {
      c *= 0.28 + 0.18 * big; s.sheen *= 0.3; r = max(r, 0.5);
      if (id == 16u || id == 17u) {
        //                                          
        let d = normalize(oc); let lat = asin(clamp(d.x, -1.0, 1.0)) * 24.0; let lon = atan2(d.z, d.y) * 24.0 * sqrt(max(1.0 - d.x * d.x, 0.1));
        let row = floor(lat / 1.8); let u = (lon + row * 1.3) / 3.1;
        let e2 = min(abs(fract(lat / 1.8 + 0.5) - 0.5) * 1.8, abs(fract(u + 0.5) - 0.5) * 3.1);
        let hh = ofm_h2(vec2i(i32(floor(u)), i32(row)), 17u);
        c *= (0.88 + 0.24 * hh) * (1.0 - 0.55 * mk_line(e2, 0.04, fp)); r += (hh - 0.5) * 0.1;
      }
    }
  }
  s.albedo = clamp(c, vec3f(0.0), vec3f(1.0)); s.rough = clamp(r, 0.25, 1.0); s.metal = m; s.cavity = cav; s.n = n;
  return s;
}
`;
