export const LIGHT = /*wgsl*/ `
fn stNoise(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn stPx(p: vec3f) -> f32 { let M = frame.viewProj; let s = max(length(vec3f(M[0].y, M[1].y, M[2].y)), 0.1); return max(length(p - frame.camPos.xyz) * 2.0 * frame.res.w / s, 1e-4); }

fn stAmb(p: vec3f, bn: vec3f) -> vec3f {
  let q = p + bn * 1.5 + vec3f(0.0, 1.0, 0.0);
  let F = field(q + bn * 2.5 + vec3f(0.0, 2.0, 0.0));
  let g = groundAmbient(p + bn * 1.0, bn, bn);
  let c = mix(fieldE(F, bn), g, 0.6); return mix(vec3f(lum(c)), c, 0.6);
}
fn stSun(p: vec3f, bn: vec3f) -> f32 {
  let q = p + bn * 0.8 + vec3f(0.0, 0.5, 0.0);
  var v = terrainVisN(q + bn * 1.5, bn);
  if (v <= 0.001) { return 0.0; }
  v *= objShadow1(q) * dynShadow1(q);
  if (v <= 0.001) { return 0.0; }
  return v * sunAtt(q);
}
`;

export const COMMON =
  LIGHT +
  /*wgsl*/ `
struct SU {
  o: vec4f,
  d: vec4f,
  alb: vec4f,
  wo: vec4f,
  ws: vec4f,
  fo: vec4f,
  k0: vec4f,
  k1: vec4f,
  k2: vec4f,
  key: vec4f,
  k3: vec4f,   // soak (strength of the whole wet look), share on the scene's own rock, 0, 0
};
@group(1) @binding(0) var<uniform> su: SU;
@group(1) @binding(1) var stWetT: texture_3d<f32>;
@group(1) @binding(2) var stDet: texture_2d<f32>;
@group(1) @binding(3) var stFace: texture_2d<f32>;
@group(1) @binding(4) var stSmp: sampler;
@group(1) @binding(6) var stFlow: texture_2d<f32>;
fn stDirW(v: vec3f) -> vec3f { let f = su.d.xy; return vec3f(f.y * v.x + f.x * v.z, v.y, -f.x * v.x + f.y * v.z); }
fn stDirL(v: vec3f) -> vec3f { let f = su.d.xy; return vec3f(f.y * v.x - f.x * v.z, v.y, f.x * v.x + f.y * v.z); }
fn stW(p: vec3f) -> vec3f { return su.o.xyz + stDirW(p); }
fn stL(p: vec3f) -> vec3f { return stDirL(p - su.o.xyz); }
fn stWet(l: vec3f) -> vec2f {
  let u = (l - su.wo.xyz) / su.ws.xyz;
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return vec2f(0.0); }
  return textureSampleLevel(stWetT, sLin, u, 0.0).rg * 1.012;
}
fn stU(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }

fn stSoak(a: vec3f, keep: f32) -> vec3f {
  let k = keep * (1.0 - 0.5 * 0.15);
  let w = a * k / max(vec3f(1.0) - 0.5 * a, vec3f(0.5));
  let l = lum(w);
  return max(mix(vec3f(l), w, 1.35), vec3f(0.0));
}


fn stSky(N: vec3f, V: vec3f, amb: vec3f) -> vec3f {
  let Nc = stU(N + vec3f(0.0, 0.2, 0.0) + V * max(0.0, 0.1 - dot(N, V)));
  let R = reflect(-V, Nc);
  let mu = saturate(dot(Nc, V));
  let dome = smoothstep(-0.3, 0.8, R.y);
  let fr = 0.04 + 0.5 * pow(1.0 - mu, 4.0);
  let key = su.key.xyz;
  let lobe = pow(saturate(dot(R, key) * 0.5 + 0.5), 6.0);
  let Vh = stU(vec3f(V.x, 0.0, V.z));
  let hu = stU(V + stU(vec3f(Vh.x * 0.4 + key.x * 0.6, 1.0, Vh.z * 0.4 + key.z * 0.6)));
  let sh = pow(saturate(dot(N, hu)), 8.0);
  let ledge = smoothstep(0.1, 0.75, N.y);
  let c = mix(vec3f(lum(amb)), amb, 0.8) * vec3f(0.92, 1.0, 1.14);
  return c * ((0.03 + 2.2 * dome * dome + 3.2 * lobe) * (fr * 3.5 + 0.1) * (0.7 + 0.7 * ledge) + 0.3 * sh);
}

fn stSoft(c: vec3f, k: f32) -> vec3f { return c / (1.0 + lum(c) / max(k, 1e-4)); }

fn stRun(l: vec3f) -> f32 {
  let a = stNoise(vec3f(l.x / 9.0, l.y / 70.0, l.z / 9.0)).x;
  let b = stNoise(vec3f(l.x / 3.1 + 0.3, l.y / 26.0, l.z / 3.1)).y;
  return saturate(0.5 + 0.45 * a + 0.3 * b);
}

fn stTrickle(u: f32, v: f32, t: f32, px: f32) -> vec2f {
  let w = stNoise(vec3f(u / 5.0, v / 14.0, 0.37)).x * 0.35;
  let lane = stNoise(vec3f((u + w) / 2.6, v / 40.0, 0.71)).y;
  let sp = 2.2 + 1.2 * saturate(lane * 0.5 + 0.5);
  let a = stNoise(vec3f((u + w) / 1.7, (v + t * sp) / 7.0, 0.13)).z;
  let b = stNoise(vec3f((u + w) / 3.5 + 0.4, (v + t * sp * 0.7) / 16.0, 0.52)).w;
  let fine = 1.0 - smoothstep(0.08, 0.3, px);
  let g = smoothstep(0.1, 1.1, a * 0.8 + b * 0.6 + lane * 0.5);
  return vec2f(mix(0.3, g, 0.35 + 0.65 * fine), saturate(0.5 + 0.5 * b));
}
`;

export const ROCK =
  COMMON +
  /*wgsl*/ `
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f };
struct VO { @builtin(position) pos: vec4f, @location(0) l: vec3f, @location(1) n: vec3f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) amb: vec4f, @location(5) c: vec4f };

@vertex fn vs(v: VI) -> VO {
  let w = stW(v.p); let n = stDirW(v.n.xyz);
  let isB = step(0.3, v.b.w);
  let bn = normalize(mix(stDirW(vec3f(0.0, 0.25, 1.0)), vec3f(0.0, 1.0, 0.0), isB));
  let h = (v.n.w + 1.0) * 4.0 - 2.0;
  let lp = w + vec3f(0.0, isB * (1.5 + max(-h, 0.0)), 0.0);
  var amb = stAmb(lp, bn);
  if (isB > 0.5) { let g = groundCache(lp).rgb; amb = max(mix(vec3f(lum(g)), g, 0.15), amb * 0.75); }
  let sun = stSun(lp, bn);
  var cp = frame.viewProj * vec4f(w, 1.0);

  if (isB < 0.5) { cp.z *= 1.0 + 0.35 / max(cp.w, 2.0); }
  return VO(cp, v.p, v.n.xyz, v.a, v.b, vec4f(amb, sun), vec4f(h, select(v.b.w * 4.0, 0.0, isB > 0.5), 0.0, 0.0));
}
fn stTri(l: vec3f, n: vec3f, dx: vec3f, dy: vec3f, s: f32, off: f32) -> array<vec4f, 2> {
  var w = abs(n); w = w * w * w * w; w /= (w.x + w.y + w.z + 1e-5);
  let q = l / s + off; let ex = dx / s; let ey = dy / s;
  var b = vec3f(0.0); var ct = vec2f(0.0);
  if (w.z > 0.03) { let t = textureSampleGrad(stDet, stSmp, q.xy, ex.xy, ey.xy); b += vec3f(t.xy * 2.0 - 1.0, 0.0) * w.z; ct += t.zw * w.z; }
  if (w.x > 0.03) { let t = textureSampleGrad(stDet, stSmp, q.zy + 0.37, ex.zy, ey.zy); b += vec3f(0.0, t.y * 2.0 - 1.0, t.x * 2.0 - 1.0) * w.x; ct += t.zw * w.x; }
  if (w.y > 0.03) { let t = textureSampleGrad(stDet, stSmp, q.xz + 0.71, ex.xz, ey.xz); b += vec3f(t.x * 2.0 - 1.0, 0.0, t.y * 2.0 - 1.0) * w.y; ct += t.zw * w.y; }
  return array<vec4f, 2>(vec4f(b, 0.0), vec4f(ct / max(dot(w, step(vec3f(0.03), w)), 1e-3), 0.0, 0.0));
}
fn back0(c: f32, isB: bool) -> f32 { return select(c, 0.0, isB); }
@fragment fn fs(i: VO) -> GOut {
  let l = i.l; let p = stW(l);
  let dx = dpdx(l); let dy = dpdy(l);
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let px = stPx(p);
  let sn = normalize(i.n);
  var fn_ = normalize(cross(dx, dy) + sn * 1e-9); if (dot(fn_, sn) < 0.0) { fn_ = -fn_; }
  let isB = i.b.w > 0.3;
  let h = i.c.x;
  let isP = !isB && h > 2.0;
  let gn = normalize(mix(sn, fn_, select(su.k2.z, 0.0, isB || isP)));


  let sc = select(select(11.0, 7.0, isP), 5.0, isB);
  let off = select(select(0.0, i.a.y * 3.0, isP), i.b.w * 7.0, isB);
  let t1 = stTri(l, sn, dx, dy, sc, off);
  let t2 = stTri(l.zyx, sn.zyx, dx.zyx, dy.zyx, sc * 0.31, off + 0.5);
  let big = stNoise(l / 60.0 + 0.2);
  let mid = stNoise(l / 17.0 + 0.6);
  var id = i.a.y - 0.5;
  var open = 0.62;
  let fw = i.b.z;
  let fuv = (l.xy - su.fo.xy) * su.fo.zw;
  var fl = vec4f(0.0, 0.0, 0.5, 0.0);
  if (!isB) { fl = textureSampleGrad(stFlow, sLin, fuv, dx.xy * su.fo.zw, dy.xy * su.fo.zw); }

  let brk = select(mix(0.45 + 0.4 * saturate(0.5 + mid.x), fl.z, fw), select(0.6, 1.0, isB), isB || isP);
  var bump = (t1[0].xyz * 0.6 + t2[0].zyx * 0.35) * su.k0.w * mix(0.6, 1.25, brk) * select(select(1.0, 1.2, isP), 1.3, isB);
  let cav = mix(0.6, t1[1].x * 0.6 + t2[1].x * 0.4, select(mix(0.6, 1.0, brk), 1.0, isB));
  let tone = ((t1[1].y - 0.5) * 1.1 + (t2[1].y - 0.5) * 0.6) * mix(0.7, 1.1, brk);
  if (fw > 0.01) {
    let f = textureSampleGrad(stFace, sLin, fuv, dx.xy * su.fo.zw, dy.xy * su.fo.zw);
    let fz = fw * smoothstep(0.3, 0.75, sn.z);
    bump += vec3f((f.xy * 2.0 - 1.0) * 1.5, 0.0) * fz * su.k1.z;
    open = mix(0.62, f.z, fw * su.k1.z);
    id = mix(id, f.w - 0.5, fw);
  }
  let nl = normalize(gn + bump - gn * dot(bump, gn));
  let N = stDirW(nl); let G = stDirW(gn);


  let con = su.alb.w;
  var alb = su.alb.rgb * max(1.0 + con * (tone * 1.3 + id * 0.7 + big.x * 0.25 + mid.y * 0.15), 0.4);
  alb *= mix(vec3f(1.0, 1.0, 1.0), vec3f(1.1, 1.0, 0.88), saturate(0.5 + 0.4 * big.y + id));
  if (isB) { alb = mix(vec3f(lum(alb)), alb, 0.4) * vec3f(0.97, 1.0, 1.05) * max(1.0 + 0.4 * (i.a.y - 0.5) + 0.3 * tone, 0.5); } else if (isP) { alb *= vec3f(1.04, 1.0, 0.95); }
  let curv = i.a.z * 2.0 - 1.0;
  alb *= 1.0 + 0.15 * curv;


  let run = stRun(l);
  let steep = 1.0 - smoothstep(0.55, 0.9, abs(gn.y));
  var wet = i.b.x; var film = i.b.y; var flux = 0.0; var band = 0.0;
  if (isB) {
    let reach = i.b.y * 3.0 * (0.8 + 0.4 * run) + 0.12 * mid.x + 0.1 * tone;
    let ew = 0.08 + 0.15 * reach + px;
    band = 1.0 - smoothstep(reach - ew, reach + ew, h);
    wet = max(band, i.b.x * (0.7 + 0.5 * run));
    film = band * (0.4 + 0.5 * (1.0 - smoothstep(0.0, 0.5, h))) + 0.5 * i.b.x * (0.5 + 0.7 * run);
  } else {
    let edge = (run - 0.5) * 0.5 * steep + id * 0.5 + (0.6 - open) * 0.6;
    wet = saturate(smoothstep(0.1, 0.75, wet + edge * (1.0 - abs(wet * 2.0 - 1.0)) * su.k1.w));
    wet = max(wet, saturate(fl.y * 1.2) * fw);

    let own = smoothstep(0.62, 0.9, run) * saturate(i.b.y * 1.5) * 0.55;
    flux = mix(own, fl.x, fw) * mix(0.35, 1.0, steep);
    film = saturate(max(flux, i.b.y * 0.55 * (0.4 + run)));
  }

  let hollow = saturate((0.6 - open) * 2.5 + (0.5 - i.a.z) * 1.5) ;
  let shelter = saturate(smoothstep(0.0, -0.5, gn.y) + (1.0 - smoothstep(0.0, 0.4, i.a.w)) * 0.5 * (1.0 - fw));
  wet = saturate(wet * (1.0 + 0.25 * hollow) * (1.0 - 0.4 * shelter * (1.0 - back0(i.c.y, isB))));
  film = saturate(film * (1.0 + 0.6 * hollow) * (1.0 - 0.7 * shelter));
  let soak = su.k3.x;
  wet = saturate(wet * su.k2.y * min(soak, 1.0) + max(soak - 1.0, 0.0) * 0.3 * wet); film = saturate(film * su.k2.y); flux = saturate(flux * su.k2.y);

  let pool = smoothstep(0.85, 0.97, gn.y) * smoothstep(0.3, 0.7, hollow + 0.3 * mid.z) * smoothstep(0.5, 0.9, wet) * min(soak, 1.0);
  let rib = select(fl.w * fw, 0.0, isB || isP);

  alb *= 1.04 - 0.3 * (1.0 - 0.6 * rib) * su.k1.w * steep * max(smoothstep(0.55, 0.95, run) * 0.6, fl.y * fw) * select(1.0, 0.4, isB);
  alb = mix(alb, stSoak(alb, su.k0.y / (1.0 + 0.3 * max(soak - 1.0, 0.0))), wet);
  alb *= 1.0 - 0.35 * band;
  if (isB) { alb *= 1.0 - 0.15 * saturate(i.b.x * soak); }

  let back = select(0.0, i.c.y, !isB);
  alb *= mix(1.0, su.k1.y, back);


  let occ = exp2((open - 0.62) * 3.4) * clamp(1.0 + (cav - 0.6) * 1.2, 0.6, 1.25);
  let ao = mix(mix(select(0.35, 0.5, fw > 0.5), 1.12, i.a.x) * occ, 1.0, 0.3 * rib);
  let sky = i.a.w;
  let key = su.key.xyz;
  let bn = normalize(select(stDirW(vec3f(0.0, 0.15, 1.0)), vec3f(0.0, 1.0, 0.0), isB));
  let kd = dot(N, key) - dot(bn, key);
  let fk = select(mix(1.8, 1.4, fw), 1.6, isB);
  var form = mix(1.0, clamp(1.0 + fk * kd + 0.5 * (N.y - bn.y), 0.4, 2.1), su.k1.x);
  if (isB) {
    let side = normalize(vec3f(key.x, 0.35, key.z) + stDirW(vec3f(0.0, 0.0, 0.5)));
    form = mix(1.0, clamp(0.75 + 0.55 * N.y + 0.75 * dot(N, side), 0.4, 1.9), su.k1.x);
  }

  if (rib > 0.01) { let sd = normalize(vec3f(key.x, 0.45, key.z)); form = mix(form, clamp(1.05 + 1.6 * (dot(N, sd) - dot(bn, sd)) + 0.6 * (N.y - bn.y), 0.65, 1.7), rib * su.k1.x); }
  let gain = select(su.k0.x * select(mix(1.35, 1.0, back), 1.3, isP) * mix(1.0, mix(1.0, su.key.w, 0.4), rib), su.k2.x, isB);
  let amb = i.amb.rgb * form * ao * mix(0.75, 1.1, sky) * gain;
  let L = frame.sunDir.xyz;
  let ndl = max(dot(N, L), 0.0) * smoothstep(-0.1, 0.15, dot(G, L));
  let sun = i.amb.w;
  var col = alb * (amb * select(1.0, mix(1.0, 0.6, sun), isB) + mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), select(0.0, 0.6, isB)) * ndl * sun * mix(0.7, 1.0, i.a.x) * select(1.0, 0.4, isB));


  let gl = saturate(max(max(film, wet * select(0.6, 0.45, isB)), pool)) * (0.7 + 0.6 * saturate(id + 0.5));
  let wk = gl * su.ws.w * soak;
  if (wk > 0.01 && frame.tm.w < 0.5) {
    var Nb = normalize(mix(stDirW(sn), N, 0.3));
    if (!isB && flux > 0.05) {
      let r1 = stNoise(vec3f(l.x / 2.2, (l.y + su.d.z * 3.0) / 9.0, l.z / 2.2));
      Nb = normalize(Nb + stDirW(vec3f(r1.x, r1.y, r1.z)) * 0.08 * flux * su.k2.w);
    }
    Nb = normalize(mix(Nb, vec3f(0.0, 1.0, 0.0), pool));
    let hold = mix(0.55, 1.0, saturate(0.5 + 0.5 * mid.x + 0.6 * (run - 0.5))) * mix(0.75, 1.25, film);
    let k = wk * hold * clamp(ao, 0.4, 1.1) * mix(0.45, 1.0, sky) * mix(1.0, 0.3, max(back, rib * 0.6)) * smoothstep(-0.3, 0.05, h + select(1.0, 0.0, isB));
    col += stSoft(stSky(Nb, V, i.amb.rgb) * k * gain * su.k0.z * select(1.2, 0.6, isB) * (1.0 + 0.6 * pool), lum(i.amb.rgb) * gain * select(0.6, 0.25, isB) * (0.7 + 0.3 * soak));
    if (sun > 0.01) { col += ggxSpec(Nb, V, L, mix(0.45, 0.3, film), vec3f(0.03)) * frame.sunE.rgb * sun * min(wk, 1.5) * 0.5; }
  }

  if (rib > 0.01 && frame.tm.w < 0.5) {
    let sp = mix(vec3f(lum(i.amb.rgb)), i.amb.rgb, 0.6) * vec3f(0.97, 1.0, 1.05);
    col += sp * rib * su.k0.x * 0.008 * (0.6 + 0.6 * run) * (0.5 + 0.5 * form) * mix(1.3, 0.8, saturate(l.y / max(su.o.w, 1.0)));
  }

  if (flux > 0.03 && frame.tm.w < 0.5) {
    let u = select(l.x, l.z, abs(gn.x) > abs(gn.z) * 1.3);
    let tr = stTrickle(u, l.y, su.d.z, px);
    let k = smoothstep(0.1, 0.7, flux) * (0.25 + 0.75 * tr.x) * (0.5 + 0.8 * tr.y);
    let skyc = mix(vec3f(lum(i.amb.rgb)), i.amb.rgb, 0.7) * vec3f(0.95, 1.0, 1.1);
    col += skyc * k * 0.4 * gain * mix(0.5, 1.1, sky) * mix(1.0, 0.6, back) * (1.0 - 0.4 * rib) * su.k2.w * (1.0 + 0.8 * saturate(gn.y));
  }
  let dbg = i32(su.d.w);
  if (dbg == 1) { col = vec3f(wet, flux, fl.z) * 0.3; }
  if (dbg == 2) { col = vec3f(form * ao) * 0.12; }
  if (dbg == 3) { col = alb; }
  if (dbg == 4) { col = nl * 0.15 + 0.15; }
  if (dbg == 5) { col = vec3f(i.a.x, i.a.w, i.b.z) * 0.3; }
  return makeOut(col, p, p);
}
`;

export const WET =
  COMMON +
  /*wgsl*/ `
@group(1) @binding(5) var stDep: texture_depth_2d;
@group(1) @binding(7) var stSrc: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
fn stAt(q: vec2i) -> vec3f {
  let c = clamp(q, vec2i(0), vec2i(frame.res.xy) - 1);
  let d = textureLoad(stDep, c, 0); let uv = (vec2f(c) + 0.5) * frame.res.zw;
  let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0); return h.xyz / h.w;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = vec2i(fc.xy);
  let d = textureLoad(stDep, q, 0);
  if (d <= 1e-7) { discard; }
  let p = stAt(q); let l = stL(p);
  let w0 = stWet(l);
  if (w0.x < 0.02) { discard; }
  let src = textureLoad(stSrc, q, 0); let bg = src.rgb;
  let toC = frame.camPos.xyz - p; let dist = length(toC); let V = toC / dist;
  let px = stPx(p);
  let r = i32(clamp(0.5 / px, 1.0, 4.0));
  let a1 = stAt(q + vec2i(r, 0)) - p; let a0 = p - stAt(q - vec2i(r, 0)); let b1 = stAt(q + vec2i(0, r)) - p; let b0 = p - stAt(q - vec2i(0, r));
  let ax = select(a0, a1, dot(a1, a1) < dot(a0, a0)); let ay = select(b0, b1, dot(b1, b1) < dot(b0, b0));
  var n = normalize(cross(ax, ay) + vec3f(0.0, 1e-12, 0.0)); if (dot(n, V) < 0.0) { n = -n; }

  let r2 = i32(clamp(2.0 / px, 2.0, 14.0));
  let c1 = stAt(q + vec2i(r2, 0)) - p; let c0 = p - stAt(q - vec2i(r2, 0)); let d1 = stAt(q + vec2i(0, r2)) - p; let d0 = p - stAt(q - vec2i(0, r2));
  let lim = 4.0 * f32(r2) * px;
  let okx = max(length(c0), length(c1)) < lim; let oky = max(length(d0), length(d1)) < lim;
  var nb = normalize(cross(select(ax, c0 + c1, okx), select(ay, d0 + d1, oky)) + vec3f(0.0, 1e-12, 0.0)); if (dot(nb, V) < 0.0) { nb = -nb; }
  let conc = (select(0.0, dot(stU(c1) - stU(c0), V), okx) + select(0.0, dot(stU(d1) - stU(d0), V), oky));
  let hollow = smoothstep(0.1, 0.6, conc);
  nb = normalize(mix(nb, n, 0.3));
  let nl = stDirL(n);
  let run = stRun(l);
  let steep = 1.0 - smoothstep(0.55, 0.9, abs(n.y));
  let mid = stNoise(l / 17.0 + 0.6);
  let edge = (run - 0.5) * 0.8 * steep + mid.z * 0.15;
  let soak = su.k3.x * su.k3.y;
  let shelter = smoothstep(0.0, -0.5, nb.y);
  var wet = saturate(smoothstep(0.1, 0.75, w0.x * (1.0 + 0.3 * hollow) * (1.0 - 0.4 * shelter) + edge * (1.0 - abs(w0.x * 2.0 - 1.0)) * su.k1.w) * su.k2.y * min(soak, 1.0));
  wet = saturate(wet + max(soak - 1.0, 0.0) * 0.4 * w0.x);
  wet *= smoothstep(-1.5, -0.3, l.y);
  let film = saturate((w0.y * (0.6 + 0.7 * smoothstep(0.35, 0.8, run)) + 0.3 * hollow * wet) * (1.0 - 0.7 * shelter) * su.k2.y);

  let lb = max(lum(bg), 1e-4);
  let turf = smoothstep(0.08, 0.3, (bg.g - max(bg.r, bg.b * 1.1)) / lb);
  let amb = ambientAvg(p + nb * 2.0 + vec3f(0.0, 1.0, 0.0));

  let est = clamp(bg / max(lb, 1e-4) * 0.15, vec3f(0.0), vec3f(0.6));
  let ratio = stSoak(est, su.k0.y * 0.9 / (1.0 + 0.4 * max(soak - 1.0, 0.0))) / max(est, vec3f(1e-3));
  var col = mix(bg * mix(vec3f(1.0), ratio, wet), bg * (1.0 - 0.12 * wet), turf);
  let gl = max(film * 0.8, wet * 0.4) * mix(0.45, 1.3, smoothstep(0.0, 0.7, nb.y));
  let wk = gl * su.ws.w * soak * (1.0 - turf);
  if (wk > 0.02 && frame.tm.w < 0.5) {
    let k = wk * mix(0.6, 1.0, saturate(0.5 + 0.5 * mid.x)) * mix(0.75, 1.25, film) * su.k0.x * su.k0.z;
    col += stSoft(stSky(nb, V, amb) * k, lum(amb) * su.k0.x * 0.45 * (0.7 + 0.3 * soak));
  }

  let tr0 = smoothstep(0.6, 0.85, run) * smoothstep(0.3, 0.8, w0.y) * steep * (1.0 - turf);
  if (tr0 > 0.03 && frame.tm.w < 0.5) {
    let tr = stTrickle(select(l.x, l.z, abs(nl.x) > abs(nl.z)), l.y, su.d.z, px);
    col += amb * tr0 * tr.x * (0.4 + tr.y) * 0.12 * su.k2.w * su.k2.y * min(soak, 1.0);
  }
  if (i32(su.d.w) == 1) { return vec4f(vec3f(wet, film, turf) * 0.3, src.a); }
  return vec4f(finite3(col), src.a);
}
`;
export const CUT =
  COMMON +
  /*wgsl*/ `
struct CU { o: vec4f, s: vec4f };
@group(2) @binding(0) var<uniform> cu: CU;
@group(2) @binding(1) var cMask: texture_3d<f32>;
@group(2) @binding(2) var cDep: texture_depth_2d;
@group(2) @binding(3) var cBack: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = vec2i(fc.xy);
  let d = textureLoad(cDep, q, 0); let b = textureLoad(cBack, q, 0);
  if (d <= 1e-7 || b <= 0.0 || b >= d) { return vec4f(0.0); }
  let uv = fc.xy * frame.res.zw;
  let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  let u = (stL(h.xyz / h.w) - cu.o.xyz) / cu.s.xyz;
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return vec4f(0.0); }
  if (textureSampleLevel(cMask, sLin, u, 0.0).r < 0.5) { return vec4f(0.0); }
  return vec4f(b * 0.999, 0.0, 0.0, 0.0);
}
`;
export const CUTW = /*wgsl*/ `
@group(0) @binding(0) var cNew: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @builtin(frag_depth) f32 {
  let v = textureLoad(cNew, vec2i(fc.xy), 0).r;
  if (v <= 0.0) { discard; }
  return v;
}
`;
