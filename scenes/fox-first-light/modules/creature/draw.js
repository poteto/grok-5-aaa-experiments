import { UNIFORMS, LIGHTING } from './shade.js';
import { lookBody } from '../decorate/look/shade.js';

const OUT = /* wgsl */ `
struct MOut { @location(0) c: vec4f, @location(1) a: vec4f };
`;

export const furWGSL =
  UNIFORMS +
  OUT +
  /* wgsl */ `
override M: u32 = 5u;
@group(3) @binding(0) var<storage, read> oP: array<vec4u>;
struct VO { @builtin(position) pos: vec4f, @location(0) c: vec4f, @location(1) cov: f32, @location(2) @interpolate(flat) aux: vec4f, @location(3) @interpolate(flat) seed: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) base: u32) -> VO {
  let p = base + (vi >> 1u); let k = (p % M); let st = p - k;
  let A = oP[p * 2u]; let B = oP[p * 2u + 1u];
  let pa = bitcast<vec3f>(oP[max(p, st + 1u) * 2u - 2u].xyz);
  let pb = bitcast<vec3f>(oP[min(p + 1u, st + M - 1u) * 2u].xyz);
  let x = bitcast<vec3f>(A.xyz);
  var cp = frame.viewProj * vec4f(x, 1.0);
  let dc = frame.viewProj * vec4f(pb - pa, 0.0);
  var d = (dc.xy * cp.w - cp.xy * dc.w) * frame.resolution.xy;
  d = d / max(length(d), 1e-12);
  let wc = unpack2x16float(B.y);
  let side = f32(vi & 1u) * 2.0 - 1.0;
  cp = vec4f(cp.xy + vec2f(-d.y, d.x) * side * wc.x * 2.0 * frame.resolution.zw * cp.w, cp.zw);
  let n = unpack4x8snorm(B.w);
  var o: VO; o.pos = cp; o.c = vec4f(unpack2x16float(A.w), unpack2x16float(B.x)); o.cov = wc.y;
  o.aux = vec4f(unpack2x16float(B.z), octEncode(normalize(n.xyz)));
  o.seed = hashU(st * 9781u + u32(u.look2.w) * 6271u);
  return o;
}
struct MO { @location(0) c: vec4f, @location(1) a: vec4f, @builtin(sample_mask) m: u32 };
@fragment fn fs(i: VO) -> MO {
  var m = 15u;
  if (i.cov < 0.995) {
    // rotated, dithered coverage over 4 samples; along-strand variation keeps thin hairs from dropping out whole
    let cell = vec2u(i.pos.xy) / 3u;
    let h = hashU(i.seed ^ (cell.x * 73856093u) ^ (cell.y * 19349663u));
    let f = f32(h & 1023u) / 1024.0;
    let n = u32(clamp(i.cov * 4.0 + f, 0.0, 4.0));
    let bits = (1u << n) - 1u; let r = (h >> 12u) & 3u;
    m = ((bits << r) | (bits >> (4u - r))) & 15u;
    if (m == 0u) { discard; }
  }
  return MO(vec4f(i.c.rgb, 0.1 + 0.9 * i.c.a), i.aux, m);
}
`;

export const shadowWGSL =
  UNIFORMS +
  /* wgsl */ `
@group(3) @binding(0) var<storage, read> skin: array<vec4f>;
@group(3) @binding(1) var<storage, read> rest: array<vec4u>;
@vertex fn vsBody(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return u.lvp * vec4f(skin[i * 6u].xyz, 1.0); }
@vertex fn vsCast(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let h = bitcast<vec4f>(rest[i * 6u + 5u]).x;
  return shadowPass.viewProj * vec4f(skin[i * 6u].xyz + skin[i * 6u + 2u].xyz * min(h * 0.8, 0.04), 1.0);
}
`;

export const castFurWGSL =
  UNIFORMS +
  /* wgsl */ `
struct CJ { step: u32, count: u32, K: u32, total: u32 };
@group(3) @binding(0) var<uniform> cj: CJ;
@group(3) @binding(1) var<storage, read> skin: array<vec4f>;
@group(3) @binding(2) var<storage, read> heads: array<vec4u>;
@group(3) @binding(3) var<storage, read> pts: array<vec4u>;
fn off(i: u32) -> vec3f { let a = pts[i]; return vec3f(unpack2x16float(a.x), unpack2x16float(a.y).x); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let q = ii * 1024u + vi / 6u; let v = vi % 6u;
  let seg = v / 3u; let c = v % 3u;  
  let s = (q * cj.step) % max(cj.total, 1u);
  let h0 = heads[s * 3u]; let b = heads[s * 3u + 1u].w; let a = h0.x * 6u;
  let wl = bitcast<vec2f>(heads[s * 3u + 2u].xy);
  let R = mat3x3f(skin[a + 3u].xyz, skin[a + 4u].xyz, skin[a + 5u].xyz);
  let an = skin[a].xyz;
  let i0 = b + (cj.K - 1u) * seg / 2u; let i1 = b + (cj.K - 1u) * (seg + 1u) / 2u;
  let p0 = an + R * off(i0); let p1 = an + R * off(i1);
  var sd = cross(p1 - p0, u.light.xyz); sd = sd / max(length(sd), 1e-7);
  let w = max(wl.x * sqrt(f32(cj.step)) * 1.3, shadowPass.cascade.y * 0.8) * u.flags.z;
  let p = select(select(p0 - sd * w, p0 + sd * w, c == 1u), p1, c == 2u);
  return shadowPass.viewProj * vec4f(p, 1.0);
}
`;

export const bodyWGSL =
  UNIFORMS +
  LIGHTING +
  OUT +
  lookBody(/* wgsl */ `
@group(3) @binding(0) var<storage, read> skin: array<vec4f>;
@group(3) @binding(1) var<storage, read> rest: array<vec4u>;
@group(3) @binding(2) var<storage, read> bones: array<mat4x4f>;
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f, @location(1) n: vec3f, @location(2) r: vec3f, @location(3) c: vec4f,
  @location(4) cb: vec4f, @location(5) ex: vec4f, @location(7) vel: vec2f,
  @location(8) rx: vec3f, @location(9) ry: vec3f, @location(10) rz: vec3f,
  @location(11) @interpolate(flat) id: u32, @location(6) border: vec2f, @location(12) cup: f32, @location(13) fm: vec2f,
};
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  let o6 = i * 6u; var o: VO;
  let P = skin[o6];
  o.pos = frame.viewProj * vec4f(P.xyz, 1.0);
  o.w = P.xyz; o.n = skin[o6 + 2u].xyz; o.r = bitcast<vec3f>(rest[o6].xyz);
  o.c = unC(rest[o6 + 3u].y);
  let cb = unpack4x8unorm(rest[o6 + 3u].z); o.cb = vec4f(cb.xyz * 2.0 - 1.0, cb.w);
  let e = bitcast<vec4f>(rest[o6 + 5u]);
  o.ex = vec4f(e.xyz, bitcast<f32>(rest[o6 + 2u].w)); o.cup = f32(rest[o6 + 3u].w & 255u) / 255.0;
  o.vel = velocityOf(frame.viewProjNJ * vec4f(P.xyz, 1.0), frame.prevViewProjNJ * vec4f(skin[o6 + 1u].xyz, 1.0));
  o.rx = skin[o6 + 3u].xyz; o.ry = skin[o6 + 4u].xyz; o.rz = skin[o6 + 5u].xyz;
  o.fm = vec2f(skin[o6 + 2u].w, select(0.0, (round(skin[o6 + 1u].w / 4.0) - 25.0) / 15.0, skin[o6 + 1u].w > 50.0));
  o.id = u32(P.w + 0.5);
  let mt = o.id & 15u;
  o.border = vec2f(select(0.0, 1.0, mt == 2u), select(0.0, 1.0, mt == 0u || mt == 2u));
  return o;
}
fn R3(m: mat4x4f) -> mat3x3f { return mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz); }

fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn fres(c: f32, f0: f32) -> f32 { return F_Schlick1(f0, saturate(c)); }
fn ggx1(n: vec3f, v: vec3f, l: vec3f, a: f32, f0: f32) -> f32 {
  let nl = dot(n, l); let nv = max(dot(n, v), 1e-3);
  if (nl <= 0.0) { return 0.0; }
  let h = normalize(v + l);
  return D_GGX(saturate(dot(n, h)), a) * V_Smith(nv, nl, a) * fres(dot(v, h), f0) * nl;
}
fn cells(p: vec3f) -> vec4f { // offset from nearest feature centre, F2-F1
  let ip = floor(p); let fp = p - ip; var d1 = 9.0; var d2 = 9.0; var best = vec3f(0.0);
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec3f(f32(x), f32(y), f32(z)); let o = g + 0.1 + 0.8 * hash33(ip + g + 300.0) - fp; let d = dot(o, o);
    if (d < d1) { d2 = d1; d1 = d; best = o; } else if (d < d2) { d2 = d; }
  } } }
  return vec4f(-best, sqrt(d2) - sqrt(d1));
}
fn env(d: vec3f, rough: f32) -> vec3f {
  if (u.light.w > 0.5) {
    let sky = vec3f(0.31, 0.325, 0.35) * dbk(); let e = max(0.01, rough * 1.2);
    let az = atan2(d.z, d.x);
    let hz = (0.06 + 0.05 * sin(az * 3.0 + 1.0) + 0.025 * sin(az * 7.0 + 2.0)) * (1.0 - saturate(rough * 3.0));
    let lo = mix(vec3f(0.28 * 1.3 * dbk()), sky * 0.18, ss(-0.16 - e, -0.16 + e, d.y));
    return mix(lo, sky * (1.5 - 0.4 * saturate(d.y)), ss(hz - e, hz + e, d.y)) + u.lightCol.rgb * (0.12 * pow(saturate(dot(d, u.light.xyz)), 8.0));
  }
  // wet surfaces mirror the bright snow below the horizon and a dim band of trunks along it
  let sr = skyRadianceLod(d, clamp(rough * 14.0, 1.0, 6.0));
  let e2 = max(0.02, rough * 1.2); let up2 = max(sr, skyIrradiance(vec3f(0.0, 1.0, 0.0)) * u.tune.x * 1.3);
  let hor = mix(vec3f(1.0), vec3f(0.45, 0.42, 0.4), ss(0.02 - e2, 0.06 + e2, d.y) * ss(0.3 + e2, 0.12 - e2, d.y));
  return mix(sr, mix(ambAt(vec3f(0.0, -1.0, 0.0)) * 1.4, up2, ss(-0.05 - e2, 0.1 + e2, d.y)) * hor, u.tune3.w * 0.8);
}
// lid opening in head rest space. returns (normalised radius, vertical, horizontal)
fn lidR(e: Eye, d: vec3f, bl: f32) -> vec3f {
  let ax = e.axis.xyz; let tg = e.tang.xyz;
  var up = cross(ax, tg); if (dot(up, e.up.xyz) < 0.0) { up = -up; }
  let a = dot(d, ax); let x = dot(d, tg); let y = dot(d, up);
  let close = -e.lid.x * 0.4;
  let top = mix(e.tang.w, close + 0.02, bl); let bot = mix(e.lid.x, -close - 0.02, bl);
  let angx = atan2(x, a); let angy = atan2(y, sqrt(a * a + x * x));
  let hh = angx / max(e.axis.w, 0.05); let hv = angy / max(select(bot, top, angy > 0.0), 0.04);
  let r2 = hh * hh + hv * hv;
  return vec3f(sqrt(r2) * (1.0 + 0.4 * hh * hh * hv * hv / (r2 * r2 + 1e-4)), hv, hh);
}
// where a ray leaving the eyeball crosses the shell of surrounding lids
fn lidExit(m: vec3f, d: vec3f, r: f32, lift: f32) -> vec3f {
  let R = max(length(m), r) + lift * r; let b = dot(m, d);
  return normalize(m + d * min(-b + sqrt(max(0.0, b * b - (dot(m, m) - R * R))), 1.5 * r));
}
fn hitS(o: vec3f, d: vec3f, c: vec3f, r: f32) -> f32 {
  let m = o - c; let b = dot(m, d); let h = b * b - dot(m, m) + r * r;
  return select(-1.0, -b - sqrt(max(h, 0.0)), h >= 0.0);
}
fn shadeEye(e: Eye, pw: vec3f, V: vec3f, ao: f32, fp: f32) -> vec4f {
  let Mb = bones[u32(e.outer.w)]; let Mh = bones[u32(u.misc.y)];
  let Rb = R3(Mb); let Tb = transpose(Rb); let Rh = R3(Mh);
  let bl = select(u.skin.x, u.skin.y, e.center.z < 0.0);
  let F3 = mat3x3f(cross(e.up.xyz, e.gaze.xyz), e.up.xyz, e.gaze.xyz);
  let toW = Rb * F3; let toE = transpose(toW); let toH = transpose(Rh) * toW;
  let r = e.center.w; let ir = e.gaze.w; let dep = max(e.up.w, r * 0.05);
  let zA = r + e.iris.w; let zi = zA - dep;
  let rc = clamp((ir * ir + dep * dep) / (2.0 * dep), r * 0.6, r * 1.1);
  let cc = vec3f(0.0, 0.0, zA - rc);
  let o = transpose(F3) * (Tb * (frame.camPos.xyz - Mb[3].xyz) - e.center.xyz);
  let d = normalize(toE * -V); let Le = normalize(toE * u.light.xyz);
  let t1 = hitS(o, d, vec3f(0.0), r); var t2 = hitS(o, d, cc, rc);
  if (e.iris.w <= 0.0 || (o + d * t2).z < zi - r * 0.2) { t2 = -1.0; }
  var q = transpose(F3) * (Tb * (pw - Mb[3].xyz) - e.center.xyz);
  if (t1 > 0.0) { q = o + d * t1; }
  let Nb = normalize(q);
  let onC = t2 > 0.0 && (t1 < 0.0 || t2 < t1);
  if (onC) { q = o + d * t2; }
  let rad = length(q.xy);
  let cw = ss(min(ir * 1.3, r), ir * 0.9, rad) * ss(0.0, r * 0.3, q.z);
  let qn = normalize(q); let qh = normalize(toH * qn); let Lh = normalize(toH * Le);
  let lr = lidR(e, qh, bl);
  var ou = cross(e.axis.xyz, e.tang.xyz); if (dot(ou, e.up.xyz) < 0.0) { ou = -ou; }
  let lrU = lidR(e, normalize(qh + ou * 0.22), bl);
  let brow = select(0.0, ss(0.55, 1.6, lrU.x), lrU.y > 0.0);
  let lidOcc = mix(0.2, 1.0, ss(1.1, 0.5, lr.x)) * (1.0 - 0.6 * brow);
  let admit = ss(1.45, 0.7, lidR(e, lidExit(toH * q, Lh, r, 0.35), bl).x);
  let sp = (Mh * vec4f(e.center.xyz + e.axis.xyz * (r * 1.15), 1.0)).xyz;
  let key = bodyVis(sp, Rh * e.axis.xyz, 0.002).x * sunVisWorld(sp) * exp(-coatTau(e.center.xyz + e.axis.xyz * (r * 1.2), normalize(Lh)));
  let E = u.lightCol.rgb; let EoP = E / PI;
  let N = normalize(toW * normalize(mix(Nb, normalize(q - cc), cw)));
  let F = min(fres(dot(N, V), 0.025), 0.25) * mix(0.45, 1.0, cw); let wetk = mix(0.45, 1.0, cw);
  let scl = vec3f(0.035, 0.022, 0.017) * lidOcc;
  var lc = scl * EoP * (saturate(dot(Nb, Le)) * key * mix(0.3, 1.0, admit));
  var la = scl * ambAt(toW * Nb) * ao;
  if (q.z > 0.0) {
    let tc = hitS(o, d, cc, rc);
    var hc = q; var nc = Nb;
    if (tc > 0.0) { hc = o + d * tc; nc = normalize(hc - cc); }
    let T = normalize(refract(d, nc, 1.0 / 1.376));
    if (T.z < -0.05) {
      let ip = (hc + T * max(0.0, (zi - hc.z) / T.z)).xy;
      let rr = length(ip); let rn = rr / ir; let aa = max(fp, ir * 0.01);
      let im = ss(ir + aa, ir - aa, rr) * ss(ir * 1.6, ir * 1.2, rad) * ss(0.05, 0.3, -T.z);
      if (im > 0.0) {
        let pw2 = clamp(e.pupil.x * u.skin.w * u.m0.z, ir * 0.03, ir * 0.92); let ph = clamp(e.pupil.y, ir * 0.03, ir * 0.95);
        let ex = ip / vec2f(pw2, ph); let el = length(ex);
        var pd = select(-pw2, (el - 1.0) * el / (length(ex / vec2f(pw2, ph)) + 1e-6), el > 0.05);
        if (el > 2.0 || abs(ex.y) > 1.5) { pd = max(pd, rr - max(pw2, ph)); }
        let pm = ss(aa * 0.7, -aa * 0.7, pd);
        let cs = ip / max(rr, 1e-7);
        let pr = 1.0 / length(cs / vec2f(pw2, ph));
        let s = saturate((rr - pr) / max(ir - pr, ir * 0.1));
        let det = ss(ir * 0.12, ir * 0.03, fp);
        let pc = vec2f(cs) + 10.0;
        let warp = vnoise(pc * 4.0 + s * 2.0);
        let fib = mix(0.5, 0.6 * vnoise(pc * 22.0 + warp + s * 2.5) + 0.4 * vnoise(pc * 48.0 + vec2f(0.0, warp * 2.0) + s * 4.0), det);
        var col = mix(e.iris.rgb, e.outer.rgb, ss(0.25, 1.0, rn)) * (0.6 + 0.85 * fib);
        let cl = s - (0.4 + 0.08 * (warp - 0.5));
        col *= 1.0 - 0.25 * det * exp(-cl * cl / 0.002);
        col *= 1.0 - 0.35 * det * ss(0.62, 0.75, vnoise(pc * 9.0 + s * 5.0 + 20.0)) * ss(0.4, 0.5, s) * ss(0.9, 0.7, s);
        col = mix(col, e.outer.rgb * 0.45, ss(0.8, 1.0, rn)) * mix(0.6, 1.0, ss(0.0, 0.12, s));
        let lxy = length(Le.xy) + 1e-5; let opp = -dot(ip, Le.xy) / (ir * lxy);
        let caus = 0.95 + 0.35 * ss(0.0, 0.8, opp) * saturate(lxy * 1.5) * ss(1.0, 0.8, rn) - 0.25 * ss(0.0, 0.8, -opp);
        let lsh = mix(0.25, 1.0, ss(1.5, 0.6, lidR(e, lidExit(toH * mix(q, vec3f(ip, zi), 0.5), Lh, r, 0.45), bl).x));
        // in the scene the upper lid shades the iris a little, without changing its colour or average
        let calm = u.tune4.y; let up = dot(ip / ir, (toE * vec3f(0.0, 1.0, 0.0)).xy);
        col *= mix(1.0, mix(0.7, 1.2, ss(0.7, -0.3, up)), calm);
        col = max(mix(vec3f(dot(col, LW)), col, u.m0.y), vec3f(0.0)) * u.m0.x;
        let k = col * mix(0.55, 1.0, lidOcc) * (1.0 - pm);
        lc = mix(lc, k * EoP * (0.9 * saturate((Le.z + 0.3) / 1.3) * caus * lsh * key * (1.0 + 0.3 * u.fB.y)) + 0.002 * pm, im);
        let fl = u.tune3.w;
        // readability in shade: lift the amber of the iris while the pupil stays black
        let er = u.fB.y * (1.0 - 0.6 * saturate(key * saturate(Le.z + 0.2))) * mix(0.5, 1.0, smoothstep(0.08, 0.3, fp / r));
        let kr = mix(k, k * vec3f(1.12, 1.0, 0.8) * (1.0 + 0.5 * ss(0.0, 0.5, -up) ) , saturate(er) * u.m3.w) * (1.0 + er * u.m3.w * clamp(0.32 / max(dot(e.iris.rgb, LW), 0.05) - 0.6, 0.15, 0.8));
        la = mix(la, kr * ambAt(Rb * e.gaze.xyz) * (0.95 * mix(ao * lidOcc, 1.25 * mix(0.55, 1.0, ao * lidOcc), fl)), im);
      }
    }
  }
  let Rf = reflect(-V, N);
  let rv = mix(0.25, 1.0, ss(2.2, 0.9, lidR(e, lidExit(toH * q, transpose(Rh) * Rf, r, 0.5), bl).x)) * saturate(ao * 1.3) * mix(0.3, 1.0, ss(1.2, 0.8, lr.x)) * (1.0 - 0.4 * brow);
  let ro = clamp(fp / r * 1.1, 0.032, 0.3);
  // a small catchlight from the sky, kept readable when the eye is only a few pixels wide
  if (u.fB.y > 0.0 && cw > 0.0) {
    let gz = Rb * e.axis.xyz; let cl = normalize(normalize(gz + V + vec3f(1e-5, 0.0, 0.0)) + vec3f(0.0, 0.75, 0.0) - 0.25 * normalize(cross(gz, vec3f(0.0, 1.0, 0.0)) + vec3f(0.0, 1e-4, 0.0)));
    let wdt = clamp(1.0 * fp / r, 0.05, 0.3); let ang = length(N - normalize(cl + V));
    let glint = (1.0 - smoothstep(0.3 * wdt, wdt, ang)) * mix(0.25, 0.9, smoothstep(0.08, 0.25, fp / r)) * cw * (1.0 - bl);
    let skyC = mix(ambAt(vec3f(0.0, 1.0, 0.0)), vec3f(dot(ambAt(vec3f(0.0, 1.0, 0.0)), LW)), 0.5);
    la += skyC * (glint * 1.1 * u.fB.y * u.m0.w);
  }
  let l = lit(lc * (1.0 - F) + E * (min(ggx1(N, V, u.light.xyz, ro, 0.025), 14.0) * key * rv * wetk * mix(0.3, 1.0, admit)), la * (1.0 - F) + env(Rf, ro * 0.5) * F * rv);
  return vec4f(l.c, l.amb);
}

@fragment fn fs(i: VO) -> MOut {
  let l = body(i);
  return MOut(vec4f(l.rgb, 0.1 + 0.9 * saturate(l.a)), vec4f(i.vel, octEncode(normalize(i.n))));
}
fn body(i: VO) -> vec4f {
  var id = i.id & 15u;
  // mixed lid-border triangles resolve per pixel
  if (i.border.y > 0.999 && (id == 0u || id == 2u)) { id = select(0u, 2u, i.border.x > 0.5); }
  earMode = select(select(0u, 1u, i.cup > 0.0), 2u, id == 5u); cup = i.cup;
  let V = normalize(frame.camPos.xyz - i.w);
  let L = u.light.xyz;
  let fp = viewDepth(i.w) / u.misc.z;
  let N = normalize(i.n);
  if (id == 3u && u.flags.x > 0.5) { return shadeEye(u.eyes[i.id >> 4u], i.w, V, i.c.a, fp); }
  let R = mat3x3f(i.rx, i.ry, i.rz); let Rt = transpose(R);
  let Nr = normalize(Rt * N); let Lr = normalize(Rt * L);
  let wv = sunVisWorld(i.w); openSun = wv; faceK = (1.0 - smoothstep(0.002, 0.006, i.ex.x)) * u.tune3.w;
  let vis = bodyVis(i.w + N * 0.0015, N, 0.002) * wv;
  var C = i.c.rgb; let ao = i.c.a; let nl = dot(N, L);
  let tau = coatTau(i.r + Nr * 0.002, Lr); let direct = exp(-tau);
  let E = u.lightCol.rgb; let EoP = E / PI;
  gForm = hollowK(i.fm.x); gTail = i.fm.y; gView = V; gBody = select(1.0, 1.0 - smoothstep(0.16, 0.27, i.r.x), i.r.y > 0.25);
  if (u.misc.w > 0.5) { return vec4f(dbgCol(C, tau, vis.x, ao), 0.0); }
  if (id == 0u || id == 5u) {
    let T = normalize(R * i.cb.xyz + vec3f(1e-6));
    let tl = dot(T, L); let kk = sqrt(max(0.0, 1.0 - tl * tl));
    seatAt(i.r, N, C, 0.0); C = coatC(seatCol(C));
    setZone(i.r, normalize(Rt * N), C); gCoat = 1.0; let open = mix(exp(-i.ex.y * 1.5), 1.0, faceK * 0.8); let bury = u.tune.z * (1.0 - open);
    let ck = contactK(i.w);
    let deep = mix(vec3f(1.0), pow(clamp(C, vec3f(0.1), vec3f(1.0)), vec3f(0.35)) * 0.85, bury) * ck;
    var o = C * deep * mix(macroD(nl), kk * 0.8, select(0.2, u.tune2.w * (0.4 + 0.6 * direct), u.flags.z > 0.5)) * scatterT(C, nl, tau, direct, vis) * EoP;
    if (u.fA.y > 0.0 && id == 0u && wv > 0.003) { o = mix(o, fitted(C, N, V, tau, vis, select(0.15, 0.7, u.flags.z < 0.5), 0.2) * ck, u.fA.y * (1.0 - 0.4 * darkK(C))); }
    let th = i.ex.w;
    if (id == 5u && nl < 0.0 && th > 0.0) {
      let c = lightUV(i.w);
      let tc = clamp(vec2i(c.xy * 1024.0), vec2i(0), vec2i(1023));
      let seen = select(max(0.0, (textureLoad(bodyMap, tc, 0) - c.z) * u.lightCol.w), 0.0, u.flags.y < 0.5);
      let path = max(th, seen * 0.5);
      if (path < 0.03) {
        let tb = coatTau(i.r + Lr * (seen + 0.004), Lr);
        o += C * EoP * exp(-path / vec3f(0.005, 0.0025, 0.0015)) * (-nl * exp(-0.3 * tb) * 0.6 * u.look.z * wv);
      }
    }
    let l = lit(o, ambT(C, N, ao * mix(1.0, open, 0.6 * u.tune.z) * ck)); return vec4f(l.c, l.amb);
  }
  let kv = vis.x * direct;
  var wet = saturate(i.cb.w);
  if (id == 1u) {
    let cell = 0.0007; let loc = i.r - u.nose.xyz;
    let det = ss(cell * 1.3, cell * 0.35, fp);
    var Np = N; var groove = 1.0; var cid = 0.5;
    if (det > 0.01) {
      let ce = cells(loc / cell);
      let dome = ss(0.0, 0.35, ce.w);
      Np = normalize(N + R * ((ce.xyz - Nr * dot(ce.xyz, Nr)) * (1.1 * det * (1.0 - 0.5 * dome))));
      groove = mix(1.0, 0.55 + 0.45 * dome, det);
      cid = mix(0.5, hash13(floor(loc / cell - ce.xyz + 0.5) + 400.0), det);
    }
    let w = saturate(wet * (0.45 + 0.9 * vnoise3(loc / 0.004 + 117.0)));
    let g = ss(0.0, 0.2, nl);
    let base = C * groove * (0.85 + 0.3 * cid);
    let Nm = normalize(mix(N, Np, 0.8)); let Nw = normalize(mix(N, Np, 0.6));
    let rw = mix(0.28, 0.09, det) * (0.8 + 0.4 * cid);
    let fw = min(0.3, fres(dot(Nw, V), 0.03));
    var o = base * EoP * (saturate(dot(Np, L)) * ss(-0.05, 0.2, nl) * kv) + E * (ggx1(Nm, V, L, mix(0.5, 0.38, det), 0.03) * kv * g);
    var a = base * ambAt(N) * ao + ambAt(Nm) * (0.03 + 0.04 * pow(1.0 - saturate(dot(N, V)), 4.0)) * ao;
    o = o * (1.0 - fw * w) + E * (min(ggx1(Nw, V, L, rw, 0.04), 20.0) * kv * g * w);
    a = a * (1.0 - fw * w) + env(reflect(-V, Nw), rw) * (fw * ao * w);
    let nk = u.tune4.x; let Nn = normalize(mix(N, Np, 0.35)); let wr = clamp(0.16 + fp * 160.0, 0.16, 0.3);
    if (nk > 0.0) { // wet leather: the groom's albedo, with the broad grey sheen traded for a tighter highlight
      let sunK = vis.x * mix(direct, 1.0, 0.5);
      let fr = 0.05 + 0.5 * min(0.1, fres(dot(Nn, V), 0.04)); let Rn = reflect(-V, Nn);
      // open sky overhead reflects on the top of the leather; lower down the surround stays dim
      let kd = normalize(normalize(vec3f(u.light.x, 0.0, u.light.z) + V * vec3f(0.8, 0.0, 0.8)) * 0.6 + vec3f(0.001, 0.9, 0.0));
      let lobe = pow(saturate(dot(Rn, kd)), 16.0) + 0.25 * pow(saturate(dot(Rn, kd)), 5.0);
      let open = (0.16 + 0.25 * ss(-0.4, 0.8, Rn.y) + 1.6 * lobe) * mix(0.6, 1.0, groove) * ao;
      let skyN = mix(vec3f(dot(E, LW) / PI), ambAt(vec3f(0.0, -1.0, 0.0)) * 2.0, 0.6) + 0.5 * skyRadianceLod(normalize(Rn + vec3f(0.0, 0.3, 0.0)), 3.0);
      let oN = base * EoP * (saturate((nl + 0.15) / 1.15) * sunK * mix(0.3, 1.0, ao)) + E * ((1.5 * min(ggx1(Nn, V, L, wr, 0.04), 2.0) + 0.25 * ggx1(N, V, L, 0.3, 0.03)) * sunK * ss(-0.1, 0.2, nl) * groove * (0.6 + 0.8 * w) * ao);
      let aN = base * ambAt(N) * (ao * (1.0 + 0.4 * saturate(Nn.y + 0.3))) + skyN * (fr * open * (0.8 + 0.6 * w));
      o = mix(o, oN, nk); a = mix(a, aN, nk);
    }
    let l = lit(o * sqrt(u.n1.z), a * u.n1.z); return vec4f(l.c, l.amb);
  }
  var rough = 0.45; var f0 = 0.035; var wrap = 0.25;
  if (id == 4u) { rough = mix(0.35, 0.2, wet); f0 = 0.045; wrap = 0.0; wet = max(wet, 0.4); }
  if (id == 6u) { rough = 0.1; f0 = 0.025; wet = 1.0; wrap = 0.0; C *= 0.5; }
  if (id == 3u) { rough = 0.08; wet = 1.0; }
  rough = max(rough, min(0.4, fp * 150.0));
  var o = C * EoP * (saturate((nl + wrap) / (1.0 + wrap)) * kv * ss(-wrap - 0.01, 0.0, nl));
  var a = C * ambAt(N) * ao;
  let Rf = reflect(-V, N);
  if (id == 2u) { // dark lid margins and lips
    o += C * vec3f(0.12, 0.02, 0.01) * EoP * (kv * saturate(1.0 - abs(nl) * 3.0));
    let de = min(distance(i.r, u.eyes[0].center.xyz) / max(u.eyes[0].center.w, 1e-4), distance(i.r, u.eyes[1].center.xyz) / max(u.eyes[1].center.w, 1e-4));
    let sm = u.tune4.y * ss(2.4, 1.8, de);
    let k = (0.25 + 0.6 * wet * wet) * (1.0 - 0.5 * sm) * (1.0 - 0.4 * saturate(u.fA.x)); let rw = max(mix(0.5, 0.2, wet), min(0.4, fp * 150.0)); let fw = min(0.15, fres(dot(N, V), 0.028)) * k;
    // margins around the eye lean a little toward brown
    let lm = mix(vec3f(1.0), vec3f(2.6, 2.0, 1.6), sm * (1.0 - 0.3 * saturate(u.fB.y))) * mix(vec3f(1.0), vec3f(2.4, 1.9, 1.6), saturate(u.fA.x) * ss(2.5, 3.5, de)); let lm2 = mix(vec3f(1.0), lm, u.m1.x); o *= lm2; a *= lm2;
    o = o * (1.0 - fw) + E * (min(ggx1(N, V, L, rw, 0.028), 6.0) * kv * k);
    a = a * (1.0 - fw) + mix(ambAt(Rf), env(Rf, max(rw, 0.25)), wet) * (fw * ao);
  } else if (id == 6u) {
    o += E * (min(ggx1(N, V, L, rough, f0), 6.0) * kv); a += env(Rf, rough) * (0.5 * min(0.2, fres(dot(N, V), f0)) * ao);
  } else {
    o += E * (ggx1(N, V, L, rough, f0) * kv);
    a += env(Rf, rough) * (f0 * (0.5 + wet)) * ao;
  }
  let l = lit(o, a); return vec4f(l.c, l.amb);
}
`);
