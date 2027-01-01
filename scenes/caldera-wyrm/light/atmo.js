import { solveGas } from './gasfield.js';
import { ERUPT_WGSL } from '../fx/eruption.js';
import { takeStateJob } from '../fast/world/start.js';

const f = (x) => (+x).toFixed(4);
export const ADEF = {
  gas: [0.7, 0, 4],
  gsun: [0.6, 0, 4],
  gsky: [1.45, 0, 4],
  glava: [0.5, 0, 6],
  gvent: [0.0, 0, 6],
  gthr: [0.5, 0, 1.5],
  gsoft: [0.18, 0.02, 1.5],
  gveil: [0.06, 0, 1],
  gscale: [0.7, 0.3, 3],
  gnear: [2.2, 0, 6],
  gshadow: [1, 0, 3],
  cshadow: [0.0, 0, 1],
  gthick: [0, -0.5, 0.5],
  glift: [0, -100, 300],
  wake: [1, 0, 4],
  gpulse: [0.5, 0, 1.5],
  gspeed: [12, 0, 40],
  gash: [0.3, 0, 1],
  gsteps: [72, 16, 128],
  gvar: [0, 0, 2],
  shaft: [0.25, 0, 6],
  gms: [0.8, 0, 3],
  gdet: [1.1, 0, 3],
  colsh: [0.65, 0, 1],
  wisp: [0.0, 0, 4],
  grel: [1, 0, 3],
  gblue: [0.5, 0, 1],
  gwarm: [0.45, 0, 1],
  burst: [1, 0, 6],
  cburst: [1, 0, 6],
  csat: [1, 0, 1.5],
  spare0: [0, 0, 1],
  airn: [0, 0, 1],
  airw: [0, 0, 4],
  cgain: [1, 0.3, 2],
  spare1: [0, 0, 1],
  gstr: [0.6, 0.2, 1.5],
  gold: [0.4, 0, 1],
  gamp: [0.6, 0, 2],
  gstep: [1, 0.3, 3],
  gwisp: [0, 0, 3],
};
const AK = Object.keys(ADEF);
const NW = 10;

export function atmoConfig(W, over = {}) {
  return {
    n: 160,
    size: 2240,
    c: [Math.round(W.vent[0] + 200), Math.round(W.vent[2] + 200)],
    y0: Math.floor(W.pond[1] - 30),
    H: 576,
    wind: [0.99, 0.12],
    ...over,
  };
}

export function atmoShared(G, hasTable = true) {
  const U = [];
  for (let i = 0; i < AK.length; i += 4) U.push(`a${i / 4}: vec4f`);
  return (
    (hasTable ? ERUPT_WGSL : '') +
    /* wgsl */ `
struct a_U { ${U.join(', ')}, cut: vec4f, wb: vec4f, wk: array<vec4f, ${NW}>, wd: array<vec4f, ${NW}> };
@in uniform a_u: a_U;
${AK.map((k, i) => `fn A_${k}() -> f32 { return a_u.a${i >> 2}.${'xyzw'[i & 3]}; }`).join('\n')}
const a_C = vec2f(${f(G.c[0])}, ${f(G.c[1])}); const a_S = ${f(G.size)}; const a_Y0 = ${f(G.y0)}; const a_H = ${f(G.H)};
const a_W = vec2f(${f(G.wind[0])}, ${f(G.wind[1])});
@in tex3 a_field; @in tex3 a_cache; @in tex3 a_cache2;
fn a_uvw(p: vec3f) -> vec3f { return vec3f((p.x - a_C.x) / a_S + 0.5, (p.z - a_C.y) / a_S + 0.5, (p.y - a_Y0) / a_H); }
fn a_pos(q: vec3f) -> vec3f { return vec3f(a_C.x + (q.x - 0.5) * a_S, a_Y0 + q.z * a_H, a_C.y + (q.y - 0.5) * a_S); }

fn a_cloud(p: vec3f) -> f32 {
  let q = p.xz - SUN.xz / SUN.y * (p.y - 300.0);
  let d = normalize(SUN.xz); let r = vec2f(dot(q, vec2f(-d.y, d.x)), dot(q, d) * 0.4);
  let m = r + vec2f(F.eye.w * 14.0, F.eye.w * 5.0);
  let n = textureSampleLevel(tDet, sRep, m / 5200.0 + vec2f(0.31, 0.17), 4.0).z;
  let n2 = textureSampleLevel(tDet, sRep, m / 1900.0 + 0.6, 3.0).z;
  return smoothstep(0.47, 0.6, n * 0.75 + n2 * 0.25);
}

fn a_sunT(p: vec3f) -> f32 {
  let q = a_uvw(p); return textureSampleLevel(a_cache, sLin, vec3f(q.xy, clamp(q.z, 0.02, 0.98)), 0.0).x;
}
`
  );
}

const WAKE = /* wgsl */ `//
fn a_wake(p: vec3f) -> vec4f {
  let b = p - a_u.wb.xyz; if (dot(b, b) > a_u.wb.w * a_u.wb.w || A_wake() <= 0.0) { return vec4f(0, 0, 0, 1); }
  var best = 1e9; var c = vec3f(0); var age = 0.0; var dir = vec4f(0);
  for (var i = 0; i < ${NW - 1}; i++) {
    let A = a_u.wk[i]; let B = a_u.wk[i + 1]; let ab = B.xyz - A.xyz;
    let t = sat(dot(p - A.xyz, ab) / max(dot(ab, ab), 1e-3));
    let q = A.xyz + ab * t; let d = dot(p - q, p - q);
    if (d < best) { best = d; c = q; age = mix(A.w, B.w, t); dir = mix(a_u.wd[i], a_u.wd[i + 1], t); }
  }
  let R = 16.0 + age * 5.0; if (best > R * R * 6.0 || dir.w <= 0.0) { return vec4f(0, 0, 0, 1); }
  let fw = normalize(dir.xyz + vec3f(1e-4, 0, 0)); let rt = normalize(cross(fw, vec3f(0, 1, 0)));
  let up = cross(rt, fw);
  let o = p - c; let x = dot(o, rt); let y = dot(o, up);
  let s = dir.w * A_wake() * smoothstep(0.0, 0.25, age) * exp(-age / 3.5);
  let side = select(-1.0, 1.0, x > 0.0); let v = vec2f(x - side * 11.0, y);
  let ang = side * s * min(age, 2.0) * 1.1 * exp(-dot(v, v) / (R * R * 0.5));
  let cs = cos(ang); let sn = sin(ang); let vr = vec2f(v.x * cs - v.y * sn, v.x * sn + v.y * cs) - v;
  let fall = exp(-best / (R * R));
  let off = rt * vr.x + up * (vr.y + s * min(age, 2.5) * 5.0 * fall);
  return vec4f(off, 1.0 - 0.6 * sat(s) * exp(-best / (R * R * 0.3)));
}
`;
const DENS = /* wgsl */ `
@in tex3 fx_det; @in tex3 fx_lob; @in tex3 fx_cau;
${WAKE}
fn a_raw(p: vec3f) -> vec2f { return textureSampleLevel(a_field, sLin, a_uvw(p - vec3f(0, A_glift(), 0)), 0.0).xy; }
fn a_env(p: vec3f) -> vec3f {
  let F4 = textureSampleLevel(a_field, sLin, a_uvw(p - vec3f(0, A_glift(), 0)), 0.0);
  if (F4.x < 0.05) { return vec3f(0); }
  let d = F4.y * 600.0;

  let trav = d / max(A_gspeed(), 4.0);
  let pulse = A_gpulse() * 0.25 * ((eruptAt(F.eye.w - trav * 0.5) - 0.45) + 0.4 * sin((F.eye.w - trav) * 0.7 + p.z * 0.01));
  return vec3f(max(F4.x + (pulse + A_gthick()) * smoothstep(0.05, 0.3, F4.x), 0.001), F4.y, F4.z);
}
const a_ROT = mat3x3f(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
fn a_nq(p: vec3f) -> vec3f {
  let al = dot(p.xz, a_W) - F.eye.w * A_gspeed(); let ac = dot(p.xz, vec2f(-a_W.y, a_W.x));
  return a_ROT * (vec3f(al * A_gstr(), p.y * 1.0 - F.eye.w * 1.0, ac) / (420.0 * A_gscale()));
}
fn a_field_(e: vec3f, nq: vec3f, lod: f32, fine: bool) -> f32 {
  let n0 = textureSampleLevel(fx_det, sRep, nq * 0.45, lod);
  let w = (n0.zwz - 0.5) * 0.12;
  let lb = textureSampleLevel(fx_cau, sRep, nq + w, lod) - 0.5;
  let old = smoothstep(0.2, 0.8, e.y);
  var nz = mix(lb.x, lb.z, A_gold() * (0.4 + 0.6 * old)) * 1.2 + (n0.x - 0.59) * 0.5;
  if (fine) {
    let n1 = textureSampleLevel(fx_cau, sRep, nq.zxy * 2.7 + w + vec3f(0, F.eye.w * 0.01, 0), lod + 1.2) - 0.5;
    nz += mix(n1.x, n1.z, 0.5 * old) * 0.5 * A_gdet();
  }
  if (fine && A_gwisp() > 0.0) {
    let n2 = textureSampleLevel(fx_cau, sRep, nq.yxz * vec3f(6.1, 6.1, 6.1) + w * 2.0 + vec3f(F.eye.w * 0.02, 0, 0), lod + 2.4) - 0.5;
    nz += (n2.z * 0.7 + n2.w * 0.5) * 0.45 * A_gwisp();
  }
  return e.x - A_gthr() + nz * A_gamp();
}

fn a_sig(v: f32, e: vec3f) -> f32 {
  let soft = A_gsoft() * (0.8 + 1.2 * e.y);
  var core = sat(v / soft);

  let g1 = sat(v / 0.45); core = mix(core, 0.35 * core + 1.9 * g1 * g1, sat(A_gvar()));
  let dil = mix(1.0, 1.25 / (1.0 + 1.6 * e.y), sat(A_gvar()));
  let veil = A_gveil() * sat((v + 0.25) * 3.0);
  return (core * dil * (1.0 - 0.6 * smoothstep(0.5, 1.0, e.y)) + veil) * 0.03 * smoothstep(0.05, 0.2, e.x) * A_gas();
}
fn a_dens(p: vec3f, e: vec3f, nq: vec3f, lod: f32, fine: bool) -> f32 { return a_sig(a_field_(e, nq, lod, fine), e); }
`;

export async function makeAtmo(E, G, head, over = {}) {
  const { g, device, W } = E;
  const t0 = performance.now();
  const fld = (await takeStateJob('solveGas')) || solveGas(W, E.film, G);
  const solveMs = performance.now() - t0;
  const NX = 96,
    NZ = 32;
  const field = g.upload(fld.n, fld.n, fld.data, 'rgba8unorm', {
    d3: fld.nz,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const dens = g.tex(NX, NX, 'rgba16float', { d3: NZ }),
    cache = g.tex(NX, NX, 'rgba16float', { d3: NZ }),
    cache2 = g.tex(NX, NX, 'rgba16float', { d3: NZ });
  const NU = AK.length + 8 + NW * 8,
    U = g.ubo(NU * 4),
    u = new Float32Array(NU);
  Object.assign(g.named, { a_field: field, a_cache: cache, a_cache2: cache2, a_u: U });
  const grid = `const a_D = vec3f(${NX}.0, ${NX}.0, ${NZ}.0);`;
  const hasCol = /fn\s+fxSunVisibility/.test(head);
  const densW =
    head +
    DENS +
    grid +
    `@out tex3 o: rgba16float;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = a_pos((vec3f(id) + 0.5) / a_D); let e = a_env(p); var d = 0.0;
  if (e.x > 0.0) { d = a_dens(p, e, a_nq(p), 2.0, false); }
  textureStore(o, id, vec4f(d * 100.0, e.x, 0, 0)); }`;
  const lightW =
    head +
    grid +
    `@in tex3 a_dn; @out tex3 o: rgba16float; @out tex3 o2: rgba16float;
fn dn(p: vec3f) -> f32 {
  let q = a_uvw(p); if (any(q < vec3f(0)) || any(q > vec3f(1))) { return 0.0; }
  return textureSampleLevel(a_dn, sLin, q, 0.0).x * 0.01;
}
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = a_pos((vec3f(id) + 0.5) / a_D); let sh = l_shadowAt(p.xz);
  let ter = l_sunRaw(sh, max(p.y, sh.z + 2.0), 12.0);
  var ext = 1.0 - A_cshadow() * a_cloud(p);
  ${hasCol ? 'ext *= mix(1.0, fxSunVisibility(p), A_colsh());' : ''}
  var od = 0.0; var s = 24.0; var t = 0.0;
  for (var i = 0; i < 8; i++) { od += dn(p + SUN * (t + 0.5 * s)) * s; t += s; s *= 1.45; }
  var up = 0.0;
  for (var i = 0; i < 4; i++) {
    let s2 = 30.0 + 30.0 * f32(i);
    up += dn(p + vec3f(SUN.x * 0.4, 1.0, SUN.z * 0.4) * (20.0 + f32(i * (i + 1)) * 15.0 + 10.0)) * s2;
  }
  let V = l_vol(vec3f(p.x, max(p.y, sh.z + 6.0), p.z));
  let agl = max(p.y - sh.z, 0.0);
  let sky = mix(V.vis, 1.0, sat(agl / 400.0)) * exp(-up * 0.5);

  var dnO = 0.0; for (var i = 0; i < 3; i++) { dnO += dn(p - vec3f(0, 15.0 + 30.0 * f32(i), 0)) * 30.0; }
  let lv = luma(V.c) * (0.6 * exp(-dnO * 0.6) + 0.4 * exp(-dnO * 0.15));
  textureStore(o, id, vec4f(ter * ext * exp(-od * 0.7 * A_gshadow()), min(od, 20.0), sky, min(lv * 100.0, 500.0)));
  textureStore(o2, id, vec4f(ter * ext * exp(-od * 0.18), ext * exp(-od * 0.5 * A_gshadow()), ter, 0)); }`;
  const marchW =
    head +
    DENS +
    `
@in texD tDepth; @out tex oN: rgba16float; @out tex oF: rgba16float; @out tex oZ: rgba16float;
fn a_hg(mu: f32, k: f32) -> f32 { let d = 1.0 + k * k - 2.0 * k * mu; return (1.0 - k * k) / (d * sqrt(d)); }
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(oN); if (any(id.xy >= D)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(D); let ro = F.eye.xyz; let rd = viewRay(uv);
  let fp = F.res.xy / vec2f(D); let mx = vec2i(F.res.xy) - 1; let b0 = vec2i(vec2f(id.xy) * fp); let o1 = vec2i(fp) - 1;
  let zA = textureLoad(tDepth, min(b0, mx), 0); let zB = textureLoad(tDepth, min(b0 + o1, mx), 0);
  let zC = textureLoad(tDepth, min(b0 + vec2i(o1.x, 0), mx), 0);
  let zD = textureLoad(tDepth, min(b0 + vec2i(0, o1.y), mx), 0);
  let zd = select(min(min(zA, zB), min(zC, zD)), max(max(zA, zB), max(zC, zD)), ((id.x + id.y) & 1u) == 1u);
  let zl = select(min(linZ(zd), 60000.0), 60000.0, zd <= 0.0); let far = zl / dot(rd, F.fwd.xyz);
  let lo = vec3f(${fld.min.map(f).join(', ')}); let hi = vec3f(${fld.max.map(f).join(', ')});
  let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5)); let ta = (lo - ro) * inv; let tb = (hi - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 4.0);
  let t1 = min(min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z)), min(far, 7000.0));
  var LN = vec3f(0); var TN = 1.0; var LF = vec3f(0); var TF = 1.0; var wN = 0.0; var wF = 0.0;
  if (t1 > t0 && A_gas() > 0.0) {
    let jit = fract(ign(vec2f(id.xy)) + a_u.cut.y);
    let mu = dot(rd, SUN);
    let ph1 = min(mix(a_hg(mu, 0.65), a_hg(mu, -0.25), 0.3), 4.0); let ph2 = a_hg(mu, 0.25) * 0.5 + 0.5;
    let sunC = mix(SUNC, vec3f(luma(SUNC)), A_gwarm()) * 0.25 * A_gsun();
    let skyC = SKYC * A_gsky();
    let cut = a_u.cut.x; let n = i32(A_gsteps()); let vl = a_u.cut.z;
    let near0 = a_u.cut.w; let pix = F.prm.y * min(fp.x, 4.0);
    let upq = normalize(vec3f(SUN.x * 0.5, 1.0, SUN.z * 0.5));
    let oS = a_nq(SUN) - a_nq(vec3f(0)); let oU = a_nq(upq) - a_nq(vec3f(0));
    var lastC = vec3f(0); var lastT = -1e9;

    let reach = f32(n) * 1.18; let soft0 = reach * 0.6;
    var spent = 0.0; var t = t0 + jit * 8.0; var was = 0.0;
    for (var i = 0; i < 128; i++) {
      if (spent > reach || t > t1 || TN * TF < 0.06) { break; }
      let p = ro + rd * t;
      let e = a_env(p);
      let big = max(14.0, t * 0.022);
      let raw = a_raw(p);
      let dt0 = clamp(max(t * pix * 3.0, 6.0 + 8.0 * raw.y + t * 0.006) * A_gstep(), 3.0, 40.0);
      let occ = smoothstep(0.02, 0.12, raw.x);
      let rate = mix(1.0 / big, 1.0 / dt0, occ);
      spent += max(occ - was, 0.0) * (1.0 + big * 0.7 / dt0); was = occ;
      let least = max(reach - spent, 0.0) / rate / f32(max(124 - i, 8));
      if (e.x <= 0.0 || t < near0 * 0.4) {
        let st = max(select(big * 0.7, dt0, e.x > 0.0), least); spent += st * rate; t += st; continue; }
      let dt = max(dt0, least);
      let tc = t;
      let fade = smoothstep(near0 * 0.4, near0 * 1.3, tc) * (1.0 - smoothstep(soft0, reach, spent + 0.5 * dt * rate));
      spent += dt * rate; t += dt;
      let wk = vec4f(0, 0, 0, 1); let nq = a_nq(p + wk.xyz);
      let lod = clamp(log2(tc * pix / (420.0 * A_gscale() / 128.0)), 0.0, 3.0);
      var d = 0.0; var v = 0.0;
      if (e.x > 0.0 && fade > 0.0) { v = a_field_(e, nq, lod, true); d = a_sig(v, e) * fade * wk.w; }
      if (d < 2e-5) { continue; }
      let al = 1.0 - exp(-d * dt);
      var c = lastC;
      if (tc - lastT > dt * 2.5 || (d * dt > 0.15 && tc - lastT > dt * 0.9)) {
      let q = a_uvw(p); let C = textureSampleLevel(a_cache, sLin, q, 0.0);
      let C2 = textureSampleLevel(a_cache2, sLin, q, 0.0);
      let thick = sat(d * 40.0);

      var o1 = 0.0; var o2 = 0.0;
      if (e.x > 0.0) {
        let l1 = 9.0 + 12.0 * e.y;
        let e2 = a_env(p + upq * l1 * 1.5);
        if (C2.z > 0.0) { let e1 = a_env(p + SUN * l1 * 2.0);
        o1 = sat(a_field_(e1, nq + oS * l1 * 2.0, lod + 0.5, false) / 0.35 + 0.2) + 0.8 * sat((a_field_(e, nq + oS * l1 * 0.7, lod + 0.5, true) - v) * 8.0 + 0.4);
        }
        o2 = sat(a_field_(e2, nq + oU * l1 * 1.5, lod + 0.5, false) / 0.35 + 0.2) + 0.8 * sat((a_field_(e, nq + oU * l1 * 0.6, lod + 0.5, true) - v) * 8.0 + 0.4);
      }
      let ext = min(C2.y / max(exp(-C.y * 0.5 * A_gshadow()), 0.05), 1.0);
      let vis = C2.z * ext;
      let od = C.y * 0.5 + o1 * 1.2 * A_grel();
      let direct = sunC * vis * (ph1 * exp(-od) + A_gms() * ph2 * 0.6 * exp(-od * 0.25));
      let amb = skyC * (0.45 + 0.55 * C.z) * mix(1.0, 0.45 + 0.95 * exp(-o2 * 1.2), sat(A_grel()) * (0.4 + 0.6 * thick));
      let dv = p - (VENT + vec3f(0, 60, 0)); let r2 = dot(dv, dv);
      let vent = vl * A_gvent() * 0.5 * (8000.0 / (8000.0 + r2)) * exp(-sqrt(r2) / 250.0);
      let lava = l_soft(vec3f(C.w * 0.01 * 30.0 * A_glava()), 2.0).x * (0.3 + 0.7 * sat(e.z * 1.5));
      let gi = (lava + vent) * (0.5 + 0.6 * thick);
      let glow = mix(vec3f(1.0, 0.36, 0.22), vec3f(1.0, 0.45, 0.16), sat(gi * 2.0)) * gi;
      let ash = A_gash() * exp(-r2 / (400.0 * 400.0));
      let alb = mix(mix(vec3f(0.95), vec3f(0.78, 0.88, 1.05), A_gblue() * (1.0 - 0.5 * thick)), vec3f(0.7, 0.66, 0.62), ash);
      c = (direct + amb + glow) * alb; lastC = c; lastT = tc;
      }
      if (tc < cut) { LN += TN * al * c; wN += TN * al * tc; TN *= 1.0 - al; } else { LF += TF * al * c; wF += TF * al * tc; TF *= 1.0 - al; }
    }
  }
  textureStore(oN, id.xy, vec4f(LN, TN)); textureStore(oF, id.xy, vec4f(LF, TF));
  textureStore(oZ, id.xy, vec4f(select(far, wN / max(1.0 - TN, 1e-4), TN < 0.999) / 1000.0, select(min(far, 60000.0), wF / max(1.0 - TF, 1e-4), TF < 0.999) / 1000.0, zl / 1000.0, 0));
}`;
  const [pD, pL, pM] = await Promise.all([
    E.compute('gasDens', densW),
    E.compute('gasLight', lightW),
    E.compute('gasMarch', marchW),
  ]);
  const bD = pD.bind({ o: dens }),
    bL = pL.bind({ a_dn: dens, o: cache, o2: cache2 });
  let R = null,
    seq = 0;
  const subj = (t) => {
    const q = E.film.path(t);
    return q.center || q.position;
  };
  return {
    solveMs,
    G,
    fld,
    cache(enc) {
      if (seq > 2 && seq & 3) return;
      const p = enc.beginComputePass();
      p.setPipeline(pD.pipe);
      p.setBindGroup(0, bD);
      p.dispatchWorkgroups(NX / 4, NX / 4, NZ / 4);
      p.setPipeline(pL.pipe);
      p.setBindGroup(0, bL);
      p.dispatchWorkgroups(NX / 4, NX / 4, NZ / 4);
      p.end();
    },
    march(enc) {
      const p = enc.beginComputePass();
      g.disp(p, pM, R.b, R.w, R.h);
      p.end();
    },
    resize(T) {
      if (R && R.T === T) return;
      const div = over.div || Math.max(4, (6 * T.w) / (T.outW || T.w)),
        w = Math.ceil(T.w / div),
        h = Math.ceil(T.h / div);
      const N = T.tex(w, h, 'rgba16float'),
        Fa = T.tex(w, h, 'rgba16float'),
        Z = T.tex(w, h, 'rgba16float');
      Object.assign(g.named, { a_gN: N, a_gF: Fa, a_gZ: Z });
      R = { T, w, h, b: pM.bind({ tDepth: T.depth, oN: N, oF: Fa, oZ: Z }) };
    },
    update(fr, cut, vl) {
      AK.forEach((k, i) => (u[i] = fr.params?.['atmo.' + k] ?? over[k] ?? ADEF[k][0]));
      seq = fr.historyValid ? seq + 1 : 0;
      const o = AK.length,
        s = subj(fr.t),
        dist = Math.hypot(s[0] - fr.cam.eye[0], s[1] - fr.cam.eye[1], s[2] - fr.cam.eye[2]);
      const near = (dist < 400 ? Math.min(dist, 160) * 0.8 : 150) * u[AK.indexOf('gnear')];
      u.set([cut, ((seq % 64) * 0.618034) % 1, vl, Math.max(near, 5)], o);
      let cx = 0,
        cy = 0,
        cz = 0;
      const pts = [];
      for (let i = 0; i < NW; i++) {
        const age = i * 0.5,
          t = fr.t - age,
          P = E.film.path(t),
          q = subj(t),
          v = P.velocity || [0, 0, 0],
          sp = Math.hypot(...v);
        const drift = age * u[AK.indexOf('gspeed')] * 0.5,
          sink = age * 3;
        const c = [q[0] + G.wind[0] * drift, q[1] - sink, q[2] + G.wind[1] * drift];
        pts.push(c);
        cx += c[0] / NW;
        cy += c[1] / NW;
        cz += c[2] / NW;
        u.set([...c, age], o + 8 + i * 4);
        const fw = P.forward || [1, 0, 0];
        u.set(
          [fw[0], fw[1], fw[2], Math.min(1, sp / 8) * (1 - (P.grounded || 0)) * (0.6 + 0.6 * (P.effort || 0))],
          o + 8 + NW * 4 + i * 4,
        );
      }
      u.set([cx, cy, cz, Math.max(...pts.map((c) => Math.hypot(c[0] - cx, c[1] - cy, c[2] - cz))) + 90], o + 4);
      device.queue.writeBuffer(U, 0, u);
    },
  };
}

export const atmoMerge =
  WAKE +
  /* wgsl */ `
@in tex a_gN; @in tex a_gF; @in tex a_gZ;
fn a_merge(uv: vec2f, zl: f32, farL: bool, acc: ptr<function, fx_Acc>, keep: f32) {
  let D = vec2f(textureDimensions(a_gZ)); let st = uv * D - 0.5; let b = vec2i(floor(st)); let fr = fract(st);
  let hi = vec2i(D) - 1;
  var s: vec4f; var ws = 0.0; var zz = 0.0;
  if (farL) { s = textureSampleLevel(a_gF, sLin, uv, 0.0); } else { s = textureSampleLevel(a_gN, sLin, uv, 0.0); }
  if (s.a > 0.998) { return; }
  s = vec4f(0);
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let q = clamp(b + o, vec2i(0), hi); let m = mix(1.0 - fr, fr, vec2f(o));
    let z = textureLoad(a_gZ, q, 0);
    let w = (m.x * m.y + 0.01) * (0.002 + exp(-abs(z.z - zl / 1000.0) / (0.06 * zl / 1000.0 + 0.002)));
    var c: vec4f;
    if (farL) { c = textureLoad(a_gF, q, 0); zz += z.y * w; } else { c = textureLoad(a_gN, q, 0); zz += z.x * w; }
    s += c * w; ws += w; }
  s /= ws; s = vec4f(s.rgb * keep, 1.0 - (1.0 - s.a) * keep); let cov = (*acc).T * (1.0 - s.a);
  (*acc).L += (*acc).T * s.rgb; (*acc).w += cov * zz / ws * 1000.0; (*acc).T *= s.a;
}
`;
