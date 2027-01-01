import * as C from './clayA-plan.js';
const f = (v) => (+v).toFixed(5),
  v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const dq = (e, [a, b]) => `(${f(a)} + ${f(b - a)} * ${e})`;
const { AT, FL, Q, U } = C;

export const field = (L) => /* wgsl */ `
const srfClayAU = ${f(U)};
struct SrfClayA { id: vec2f, l: vec2f, e: f32, dir: f32, h: f32, t: vec2f, kind: i32, crown: f32, por: f32, seed: f32,
  A: vec4f, B: vec4f, depth: f32, broad: f32, pool: f32, sat: f32, fp: f32, own: f32, was: f32, hide: f32, near: f32, soft: f32
};
var<private> srfClayAS: SrfClayA;
var<private> srfClayAOn: f32;
fn srfClayAStr() -> f32 { return saturate(srfClayAK()); }
fn srfClayAV() -> f32 { return saturate(srfClayAD(0)); }
fn srfClayAMap(p: vec2f, ox: f32) -> vec4f {
  let q = clamp((p - ${v2(FL.x0, FL.z0)}) / ${v2(AT.sx, AT.sz)}, vec2f(0.0), vec2f(1.0));
  let uv = (vec2f(ox, ${f(AT.my)}) + q * ${v2(AT.mw, AT.mh)}) / 1024.0;
  return vec4f(textureSampleLevel(srfTex, linSamp, uv, ${L + 1}, 0.0).rgb, textureSampleLevel(srfTex, linSamp, uv, ${L}, 0.0).z);
}
fn srfClayATile(p: vec2f, size: f32, fp: f32) -> vec4f {
  let lod = clamp(log2(max(fp / size * 256.0, 1.0)), 0.0, 3.0);
  let uv = (${v2(AT.dx, AT.dy)} + fract(p / size) * 256.0) / 1024.0;
  return vec4f(textureSampleLevel(srfTex, linSamp, uv, ${L + 1}, lod).rgb, textureSampleLevel(srfTex, linSamp, uv, ${L}, lod).z);
}
fn srfClayAUnit(p: vec2f) -> SrfClayA {
  var o: SrfClayA;
  let r = p - ${v2(C.OX, C.OZ)}; let g = vec2f(r.x + r.y, r.y - r.x) * (0.70710678 / srfClayAU);
  let c = floor(g); let d = c.x - c.y; let m = d - 4.0 * floor(d / 4.0);
  o.dir = step(1.5, m);
  o.id = c - vec2f(select(0.0, 1.0, m > 0.5 && m < 1.5), select(0.0, 1.0, m > 1.5 && m < 2.5));
  let q = (g - o.id) * srfClayAU; o.l = select(q, q.yx, o.dir > 0.5);
  let e = min(o.l, vec2f(2.0, 1.0) * srfClayAU - o.l); o.e = min(e.x, e.y);
  let tc = clamp(vec2i(o.id) + vec2i(${AT.tx + AT.ts / 2}, ${AT.ty + AT.ts / 2}), vec2i(0), vec2i(1023 - ${AT.ts}));
  let t0 = textureLoad(srfTex, tc, ${L + 1}, 0); let t1 = textureLoad(srfTex, tc + vec2i(${AT.ts}, 0), ${L + 1}, 0);
  o.h = ${dq(`textureLoad(srfTex, tc, ${L}, 0).z`, Q.h)};
  o.t = vec2f(${dq('t0.x', Q.t)}, ${dq('t0.y', Q.t)}); o.kind = i32(t0.z * 255.0 / 32.0 + 0.5);
  o.crown = ${dq(`textureLoad(srfTex, tc + vec2i(${AT.ts}, 0), ${L}, 0).z`, Q.c)};
  o.own = ${dq('t1.y', Q.o)};
  o.por = t1.x; o.seed = t1.z;
  return o;
}
fn srfClayAFace(o: SrfClayA) -> f32 {
  let c = o.l - vec2f(1.0, 0.5) * srfClayAU; let u = c / (vec2f(1.0, 0.5) * srfClayAU);
  return o.h + dot(o.t, c) * 1000.0 + o.crown * (1.0 - 0.5 * dot(u, u));
}

fn srfClayAW(v: vec2f, dir: f32) -> vec2f {
  let g = select(v, v.yx, dir > 0.5); return vec2f(g.x - g.y, g.x + g.y) * 0.70710678;
}

// damp0, pool0: the earlier water field, kept as the base of dampness so that tone holds.
fn srfClayAEval(wp: vec3f, damp0: f32, pool0: f32) -> SrfClayA {
  let p = wp.xz; var o = srfClayAUnit(p);
  let toE = F.camPos.xyz - wp; let dist = length(toE);
  let px = dist * F.viewport.w * 2.0 / F.proj[1][1];
  o.fp = px / sqrt(max(toE.y / max(dist, 1e-3), 0.08));
  o.A = srfClayAMap(p, ${f(AT.ax)}); o.B = srfClayAMap(p, ${f(AT.bx)});
  let V = srfClayAV();
  let broad = ${dq('o.A.w', Q.d)} + srfClayAD(2) * 2.0;
  o.broad = broad; o.was = pool0;
  o.near = saturate((1.0 - smoothstep(2.8, 4.1, dist)) * (1.0 + srfClayAD(6)));
  o.soft = (1.0 - o.near) * clamp(0.7 + srfClayAD(5), 0.0, 1.5);
  let fine = 1.0 - smoothstep(0.01, 0.06, o.fp);
  let n = tnoise4(p * 2.3 + 0.21) - 0.5;
  let n2 = tnoise(p * 9.0 + o.seed) - 0.5;
  let gate = smoothstep(-0.12, 0.12, tnoise(p * 1.1 + 0.63) - 0.5);
  let jw = 0.01 + o.fp * 0.4;
  let jn = (1.0 - smoothstep(0.004, jw + 0.012, o.e + n2 * 0.008)) * mix(0.6, 1.0, fine);
  var face = srfClayAFace(o) - o.h + n.x * 1.6 + n2 * 0.8 * fine;
  let run = jn * mix(1.0, 4.0, gate) * smoothstep(-8.0, -2.0, broad);
  var depth = broad - o.own - face + run;
  if (V > 0.0) {
    let an = o.seed * 40.0; let lean = dot(vec2f(cos(an), sin(an)), o.l - vec2f(1.0, 0.5) * srfClayAU) * 30.0;
    let own = (fract(o.seed * 7.77) - 0.5) * 3.5;
    let bB = select(broad * 0.85, min(broad, 7.0) * 0.55, broad > 0.0) + 1.2 * smoothstep(-10.0, -3.0, broad);
    depth = mix(depth, bB - o.own - lean - own - face + run * 1.4, V);
  }
  o.depth = depth;
  let w = 0.3 + o.fp * 25.0;
  o.pool = smoothstep(-w, w, depth);
  let soak = damp0 + (o.por - 0.5) * 0.25 * (1.0 - abs(damp0 * 2.0 - 1.0)) + (o.A.x - 0.6) * 0.3 + n2 * 0.1;
  o.sat = max(o.pool, mix(max(saturate(soak), smoothstep(-5.0, -0.5, broad) * 0.95), max(damp0, smoothstep(-5.0, -0.5, broad) * 0.9), o.near));
  o.hide = o.pool * mix(0.35, 1.0, smoothstep(0.5, 4.0, depth)) * mix(1.0, 0.5, smoothstep(0.3, 0.6, toE.y / max(dist, 1e-3))) * (1.0 - 0.5 * o.near);
  return o;
}
`;

export const FIELD_HOOK = /* wgsl */ `
fn srfClayAFloor(wp: vec3f, ex: vec4f, clay: f32, far: f32, live: f32) -> vec4f {
  let w = fwFloor(wp, ex, clay, far); let k = srfClayAStr();
  if (clay > 0.5 && k > 0.0 && live > 0.0) {
    srfClayAS = srfClayAEval(wp, w.x, w.y); srfClayAOn = k; let o = srfClayAS;
    return mix(w, vec4f(o.sat, o.pool, mix(w.z, clamp(o.depth * 0.05, -1.0, 1.0), 0.5 * (1.0 - o.near)), w.w), k);
  }
  return w;
}`;

export const MAT_HELP = /* wgsl */ `
fn srfClayAWet(c: vec3f, por: f32, S: f32) -> vec3f {
  let P = mix(0.3, 0.55, por); let q = pow(1.3293 * (1.0 - P), 0.6667); let K = -log(1.0 - q) / q;
  let R = clamp(c, vec3f(0.01), vec3f(0.95)); let x = (1.0 - R) * (1.0 - R) / (2.0 * R);
  let sc = 1.0 - (0.4 + 0.2 * por) * S;
  let y = (x + vec3f(0.6) * S * 2.0 / K) / sc;
  return 1.0 + y - sqrt(y * y + 2.0 * y);
}

fn srfClayAMicro(V: f32, nl: f32) -> f32 { let c = sqrt(max(1.0 - V, 1e-3)); let s = saturate(nl / c); return s * s; }
`;

export const body = (gain) => /* wgsl */ `
if (srfClayAOn > 0.0 && si.wp.y < 0.05) {
  let o = srfClayAS; let K = srfClayAOn; let V = srfClayAV(); let H = max(1.0 + srfClayAD(1), 0.0);
  let p = si.wp.xz; let dry = 1.0 - o.pool;
  let tagged = si.uv.x > 40.0; let crumb = tagged && si.uv.y > 1.5;
  let top = smoothstep(0.6, 0.9, si.n.y);
  let fw = max(o.fp, 0.001);
  let T = srfClayATile(p, 0.9, fw); let T2 = srfClayATile(p.yx + 0.3, 0.37, fw);
  let n = tnoise4(p * 1.6 + 0.7) - 0.5; let n3 = tnoise4(p * 5.0 + 0.1) - 0.5;
  let hr = hash33(vec3f(o.id, 41.0));
  var c = s.albedo; var r = s.roughness; var nn = s.n; var sh = 0.0; var ind = 0.0; var sp = 0.0;
  var skin = s.model.x;
  let wetK = mix(1.0, 0.55, o.sat);
  let edgeIn = o.e + n3.x * 0.02;
  let fresh = select(0.0, 1.0, o.kind == 1);
  if (crumb) {
    c = si.col.rgb * mix(1.0, 0.7, o.sat); r = 0.9; nn = si.n; skin = 0.0; sp = -0.5;
  } else {
    let wear = smoothstep(0.3, 0.85, o.A.y + (hr.x - 0.5) * 0.5 + n.x * 0.7 + n3.x * 0.3) * (1.0 - fresh) * mix(0.6, 1.0, smoothstep(0.0, 0.03, edgeIn + n.z * 0.04));
    let wc = mix(c, vec3f(luma(c)), 0.12) * 1.2;
    c = mix(c, wc, saturate(wear * (0.5 + 0.2 * V) * H) * (1.0 - 0.5 * o.pool) * (1.0 - 0.7 * o.near));
    c *= 1.0 + (hr.z - 0.5) * vec3f(0.3, 0.26, 0.24) * V * (1.0 - 0.5 * o.pool);
    r = mix(r, 0.55, wear * 0.3 * dry);
    let cut = select(0.0, si.uv.x - 50.0, tagged);
    c = mix(c, c * vec3f(1.3, 1.12, 1.0) * (0.8 + 0.6 * T2.y), cut * 0.7); r = mix(r, 0.9, cut * dry);
    ind -= 0.15 * cut;
    let cr = select(0.0, saturate(-si.uv.y), tagged);
    c *= 1.0 - 0.6 * cr; ind -= 0.3 * cr;
    let alg = smoothstep(0.5, 0.7, o.B.y * (0.85 + 0.2 * V) + (hr.y - 0.5) * 0.45 + n.y * 0.6 + (T.w - 0.5) * 0.3 + (0.4 - smoothstep(0.0, 0.04, edgeIn + n.w * 0.04)) * 0.25 - 0.1) * smoothstep(0.05, 0.3, o.B.y);
    let ac = vec3f(0.026, 0.027, 0.013) * (0.7 + 0.8 * T.w);
    c = mix(c, mix(c * vec3f(0.68, 0.76, 0.6), ac, 0.2), saturate(alg * 0.6 * H) * (1.0 - 0.5 * o.pool));
    r = mix(r, 0.45, alg * 0.3 * o.sat * dry);
    let salt = smoothstep(0.4, 0.75, o.B.z * (0.8 + 0.5 * V) * (0.7 + 0.6 * hr.z) + (T.x - 0.3) * 0.7 + (T2.x - 0.3) * 0.3 - 0.2 * o.sat) * dry * smoothstep(0.05, 0.25, o.B.z);
    c = mix(c, vec3f(0.26, 0.24, 0.215) * wetK, saturate(salt * 0.4 * H)); r = mix(r, 0.95, salt); sp -= 0.5 * salt;
    skin *= 1.0 - salt;
    let sv = o.A.z * (1.0 + 0.3 * V) + (hr.x - 0.5) * 0.15;
    let inJ = 1.0 - smoothstep(0.005, 0.02 + 0.04 * sv, edgeIn);
    let soil = smoothstep(0.4, 0.65, sv + (T.y - 0.25) * 0.5 + (T2.y - 0.25) * 0.3 + n3.y * 0.3 + inJ * 0.3 * smoothstep(0.05, 0.3, sv) - 0.08);
    let t0 = min(smoothstep(0.05, 0.5, sv) * 0.4, 0.98); let cv = max(si.v.y, 0.1);
    let dust = 1.0 - pow(1.0 - t0, 0.5 * (1.0 + sqrt(cv * cv + 0.25 * (1.0 - cv * cv)) / cv));
    let sc = mix(vec3f(0.08, 0.062, 0.048), vec3f(0.045, 0.036, 0.029), o.sat) * (0.7 + 0.9 * T.y);
    c = mix(c, c * vec3f(0.85, 0.82, 0.8), saturate(dust * H));
    let sk = saturate(soil * H) * 0.8 * (1.0 - 0.4 * o.pool);
    c = mix(c, mix(mix(sc, c * 0.6, 0.3), vec3f(0.22, 0.19, 0.15) * wetK, T2.z * 0.6), sk);
    r = mix(r, 0.95, sk * dry); sp -= 0.6 * sk; skin *= 1.0 - sk;
    let gv = o.B.x * (0.9 + 0.25 * V) * (0.5 + 1.0 * hr.y) * saturate(0.7 + n.w * 1.6);
    let reach = 0.004 + 0.06 * gv * gv + 0.012 * gv;
    let e2 = min(o.e, 0.06) ;
    let cr2 = length(max(vec2f(0.03) - min(o.l, vec2f(2.0, 1.0) * srfClayAU - o.l), vec2f(0.0)));
    let ge = e2 - cr2 * 0.6 + (T.w - 0.5) * 0.04 + n3.z * 0.03;
    let gw = max(0.004, fw * 0.5);
    let grow = (1.0 - smoothstep(reach - gw, reach + gw, ge)) * smoothstep(0.08, 0.3, gv) * (1.0 - fresh);
    let gc = mix(vec3f(0.018, 0.021, 0.009), vec3f(0.045, 0.05, 0.02), saturate(T.w * 0.9 + n.z * 0.8 + (T2.w - 0.5) * 0.5));
    let gk = saturate(grow * H) * 0.85 * (1.0 - 0.6 * o.pool) * (1.0 - 0.5 * o.near);
    c = mix(c, gc, gk); r = mix(r, 0.92, gk); sp -= 0.6 * gk; skin *= 1.0 - gk; ind += (T.w - 0.5) * 0.5 * gk;
    let tw = srfClayAW(o.t, o.dir) * (0.6 + 0.4 * V) * max(1.0 - 0.6 * o.soft, 0.0);
    let lean = top * dry * (1.0 - gk * 0.5);
    nn = norm_safe(nn - vec3f(tw.x, 0.0, tw.y) * lean);
    let L = F.sunDir.xyz;
    let cav = saturate(1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.015, o.e)) * max(1.0 - o.soft, 0.0));
    sh = max(sh, (1.0 - srfClayAMicro(cav, dot(nn, L))) * 0.25);
    let rho = luma(c); ind -= (1.0 - cav / (1.0 - rho + rho * cav)) * 0.3 * dry;
    let gl = saturate(1.5 * (1.0 - r)); let nv = saturate(dot(nn, si.v)); let nv4 = nv * nv * nv * nv;
    sp -= sqrt(1.0 - cav) * (1.0 - gl * gl) * (0.4 + 0.6 * nv4) * 0.6;
    let ease = 0.0 * (1.0 - o.near);
    sh = max(sh, 0.0) + 0.05 * ease * (1.0 - sh); ind += 0.15 * ease;
    ind += clamp(dot(-tw, normalize(vec2f(0.5, 0.6))) * 3.0, -0.08, 0.08) * lean;
    let calm = saturate(o.soft) * (1.0 - o.hide);
    nn = norm_safe(mix(nn, vec3f(0.0, 1.0, 0.0), calm * mix(0.7, 0.3, top)));
    s.ao = mix(s.ao, max(s.ao, 0.9), calm * 0.6 * K);
  }
  c *= mix(${gain}, vec3f(1.0), o.near) * (1.0 + srfClayAD(4) * 0.1);
  s.albedo = mix(s.albedo, max(c, vec3f(0.0)), K);
  s.roughness = mix(s.roughness, clamp(r, 0.25, 1.0), K);
  s.n = norm_safe(mix(s.n, nn, K));
  s.model.x = mix(s.model.x, skin, K);
  srfAdd(&s, sh * K, ind * K, sp * K * dry);
}`;

export const FILM = (L) => /* wgsl */ `
fn srfClayAFilm(si: SurfaceIn) -> vec4f {
  let toE = F.camPos.xyz - si.wp; let vz = -dot(toE, F.camFwd.xyz); let sd = sDepth(si.fragCoord * F.viewport.zw);
  let gap = (sd - vz) * (toE.y / max(vz, 0.01));
  if (gap > 0.08 || gap < -0.03) { return vec4f(0.0); }
  let wp = F.camPos.xyz - toE * (sd / max(vz, 0.01));
  let p = wp.xz;
  if (textureSampleLevel(srfTex, linSamp, (vec2f(${f(AT.ax)}, ${f(AT.my)}) + clamp((p - ${v2(FL.x0, FL.z0)}) / ${v2(AT.sx, AT.sz)}, vec2f(0.0), vec2f(1.0)) * ${v2(AT.mw, AT.mh)}) / 1024.0, ${L}, 0.0).z < ${f((-15 - Q.d[0]) / (Q.d[1] - Q.d[0]))} && srfClayAD(2) <= 0.0 && length(F.camPos.xyz - wp) > 4.1) { return vec4f(0.0); }
  let o = srfClayAEval(wp, 0.8, 0.0); let V = srfClayAV();
  let deep = smoothstep(0.2, 2.5, o.depth);
  let g = tnoise4(p * 3.1 + 0.4) - 0.5;
  let low = saturate(0.5 - (srfClayAFace(o) - o.h + o.own) * 0.2 + (o.seed - 0.5) * 0.6);
  let nearW = max(smoothstep(-6.0, -1.0, o.depth), o.near * smoothstep(0.5, 0.9, o.A.x) * 0.8);
  let cover = 1.0 - saturate(o.A.z * 1.5 + o.B.x * 1.2);
  let film = smoothstep(0.5, 0.8, nearW * 0.6 + low * 0.4 + g.x * 0.8) * o.sat * cover * mix(mix(0.12, 0.16, V), 0.2, o.near);
  let pool = o.pool * mix(0.75, 1.0, deep) * (1.0 - 0.3 * o.near);
  let wet = max(pool, film);
  if (wet < 0.01) { return vec4f(0.0); }
  let rough = 1.0 - o.pool;
  let tw = srfClayAW(o.t, o.dir);
  let sl = (tw * 0.8 + g.zw * 0.06) * rough + g.xy * 0.006 * (1.0 - deep) * o.pool;
  let n = normalize(vec3f(0.0 - sl.x, 1.0, 0.0 - sl.y));
  let NoV = max(dot(n, si.v), 0.03);
  let jt = hash12(si.fragCoord + F.camFwd.w * 7.3) - 0.5;
  var R = reflect(-si.v, normalize(n + vec3f(si.v.x, 0.0, si.v.z) * jt * (mix(0.008, 0.012, V) + 0.015 * (1.0 - deep) + 0.05 * rough)));
  R.y = max(R.y, 0.03); R = normalize(R);
  var refl: vec3f; var seen = 1.0;
  if (F.cacheInv.w > 0.5 && glassHouseMask(si.wp) > 0.5) {
    let rr = srfRefl(wp + vec3f(0.0, 0.03, 0.0), R, mix(1.0, 1.4, V) + 0.8 * (1.0 - deep) + 1.2 * rough); refl = rr.rgb;
    seen = rr.a;
  }
  else { refl = skyRadiance(R) * 0.6; }
  refl = min(refl, vec3f(16.0)); refl /= 1.0 + luma(refl) * 0.05;
  let F4 = min(0.025 + 0.975 * pow(1.0 - NoV, 4.0), 0.8); let F5 = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  refl /= 1.0 + luma(refl) * 0.06;
  let a = saturate(mix(F4, F5, 0.3) * wet * 1.25 * (1.05 + srfClayAD(3) * 0.3) * mix(0.6, 1.0, seen));
  return vec4f(refl * a * 1.1, a);
}`;
