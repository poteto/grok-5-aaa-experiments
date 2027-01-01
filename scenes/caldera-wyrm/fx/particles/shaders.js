const f = (x) => (+x).toFixed(4);

export const HOT = {
  E: 6.2,
  g: 0.42,
  b: 0.08,
  slope: 1.6,
  through: 0.6,
  tex: 1.15,
  c0: 0.45,
  stretch: 0.68,
  tear: 0.38,
  fine: 0.6,
  cover: 0.95,
  body: 0.9,
  addk: 0.35,
  halo: 0.03,
  taper: 3.0,
  fing: 0.66,
  spread: 0.18,
  inner: 0.6,
  gk: 0.7,
  koff: 0.36,
  core: 0.36,
  rimw: 0.6,
  clot: 0.7,
  soft: 0.1,
  emb: 0.7,
  fall: 0.4,
  skirt: 0.4,
  fwd: 0.3,
  ground: 10,
  blur: 1.8,
  csz: 0.9,
  fringe: 1.5,
  pepper: 1.0,
  drop: 0.35,
  wob: 0.28,
  warp: 0.7,
  unit: 5,
  g0: 0.09,
  b0: 0.01,
  foot: 8,
  cap: 1.1,
  hole: 0.35,
  spill: 12,
  under: 0.4,
  band: 0.12,
  nfg: 9,
  heart: 0.3,
  slow: 1.7,
  kmax: 1.05,
  tk: 0.85,
  pb: 0.05,
  dens: 0.25,
  falloff: 0.4,
  round: 0.3,
  occw: 1.0,
  lay: 0.1,
};

const ramp = (K) => /* wgsl */ `
fn fx_p_molten(k0: f32) -> vec3f {
  let k = select(${f(K.kmax)} - 0.3 * exp((${f(K.kmax)} - 0.3 - k0) / 0.3), max(k0, 0.0), k0 < ${f(K.kmax)} - 0.3);
  let kk = k * k;
  return vec3f(1.0, ${f(K.g0)} + ${f(K.g)} * kk, ${f(K.b0)} + ${f(K.b)} * kk * k) * (${f(K.E)} * exp(${f(K.slope)} * (k - 0.6)));
}`;

const jetLib = (J) => /* wgsl */ `
@in ro fx_p_jet: array<vec4f>;
const FX_NJ = ${J.n}u; const FX_JN = ${J.JN}u;
//
fn fx_p_pulse(j: u32, t: f32) -> vec4f {
  let x = clamp((t + 16.0) * ${f(J.HZ)}, 0.0, f32(FX_JN) - 1.01); let i = FX_NJ * 2u + j * FX_JN + u32(x);
  return mix(fx_p_jet[i], fx_p_jet[i + 1u], fract(x));
}
`;
export const JET_ROWS = 40;

export const jetSlots = (J, look) => J.n * 2 + J.n * JET_ROWS * (({ ...HOT, ...look }.nfg | 0) + 2);
const jetShared = (K) => /* wgsl */ `
const FX_NR = ${JET_ROWS}u; const FX_NF = ${K.nfg | 0}u;

fn fx_p_tau(y: f32, v: f32) -> f32 { return mix(y / v, (v - sqrt(max(v * v - 19.62 * y, 400.0))) / 9.81, 0.5) * ${f(K.slow)}; }

struct fx_p_Fr { fw: vec3f, rt: vec3f, up: vec3f };
fn fx_p_frame(c: vec3f) -> fx_p_Fr {
  let e = normalize(F.eye.xyz - c); let h = normalize(vec3f(e.x, 0.0, e.z) + vec3f(0.0, 0.0, 1e-4));
  let rt = vec3f(h.z, 0.0, -h.x);
  let fw = normalize(mix(h, e, smoothstep(0.35, 0.8, abs(e.y)) * 0.9));
  return fx_p_Fr(fw, rt, cross(fw, rt));
}
`;

export const uniforms = /* wgsl */ `
struct fx_p_U { hot: vec4u, dust: vec4u, prm: vec4f, off: vec4u };
@in uniform fx_p_u: fx_p_U;
`;

export function evalShader({ lib, occlusion, hasHaze, gain, gpu = {}, look = {}, J }) {
  const K = { ...HOT, ...look };
  return (
    lib +
    '\n' +
    occlusion +
    '\n' +
    uniforms +
    /* wgsl */ `
@in ro fx_p_src: array<vec4f>;
@in rw fx_p_out: array<vec4f>;
` +
    jetLib(J) +
    ramp(K) +
    /* wgsl */ `
@in rw fx_p_jo: array<vec4f>;

fn fx_p_haze(p: vec3f) -> vec4f {
  ${hasHaze ? 'return lightHaze(p);' : 'return vec4f(0.0, 0.0, 0.0, exp(-distance(p, F.eye.xyz) / 6000.0));'}
}
fn fx_p_carry(p: vec3f, t0: f32, a: f32) -> vec3f {
  ${
    gpu.drift
      ? 'let o = p + vec3f(0.0, 4.0, 0.0); let d = physicsDrift(o, t0, t0 + max(a, 0.01)); return d;'
      : gpu.wash
        ? 'return physicsWash(p, t0 + 0.3).xyz * (1.0 - exp(-a)) * 1.5 + vec3f(WIND.x, 0.0, WIND.y) * 4.0 * a;'
        : gpu.wind
          ? 'let o = p + vec3f(0.0, 4.0, 0.0); return (physicsWind(o, t0 + a * 0.25) + physicsWind(o, t0 + a * 0.75)) * 0.5 * a;'
          : 'return vec3f(0.0);'
  }
}
fn fx_p_pos(A: vec4f, B: vec4f, C: vec4f, D: vec4f, a: f32) -> vec3f {
  let tau = C.x; let w3 = vec3f(WIND.x, 0.0, WIND.y);
  var vt = w3 * min(D.w, 4.0) + vec3f(0.0, -9.81 * tau, 0.0);
  var extra = vec3f(0.0);
  let s = D.y * 100.0;
  if (D.w < 0.0) {
    let e = fract(-D.w);
    if (D.w < -9.0) {
      ${
        gpu.drift || gpu.wash || gpu.wind
          ? `vt = vec3f(0.0, 8.0 - 4.0 * e, 0.0);
      extra = fx_p_carry(A.xyz, A.w, a) * (0.6 + 0.4 * e) * smoothstep(0.0, 1.0, a) * vec3f(1.0, 0.6, 1.0) - vec3f(0.0, 0.35 * a * a * (0.5 + e), 0.0);`
          : `vt = w3 * (4.0 + 4.0 * e) + vec3f(0.0, 8.0 - 4.0 * e, 0.0);
      extra = w3 * (0.35 * a * a) - vec3f(0.0, 0.35 * a * a * (0.5 + e), 0.0);`
      }
    } else {
      vt = w3 * (6.0 + 9.0 * e) + vec3f(0.0, 16.0 - 12.0 * e, 0.0);
      extra = w3 * (1.2 * a * a) - vec3f(0.0, 0.8 * a * a, 0.0);
    }
    let q = A.xyz * 0.05; let amp = D.x * (1.0 - exp(-a * 0.6)) * (1.0 + 0.25 * a);

    let ph = (e * 37.0 + q.x + q.z);
    extra += amp * vec3f(sin(a * 1.3 + ph) + 0.3 * sin(a * 3.7 + s), 0.6 * sin(a * 1.7 + ph * 1.3), cos(a * 1.1 + ph * 0.7) + 0.3 * sin(a * 3.1 + s * 2.0));
  }
  let k = tau * (1.0 - exp(-a / tau));
  return A.xyz + vt * a + (B.xyz - vt) * k + extra;
}

fn fx_p_hot(i: u32) {
  let o = i * 3u; let s = (fx_p_u.hot.x + i) * 4u;
  fx_p_out[o] = vec4f(0.0);
  let A = fx_p_src[s]; let B = fx_p_src[s + 1u];
  let a = F.eye.w - A.w; if (a < 0.0 || a >= B.w) { return; }
  let C = fx_p_src[s + 2u]; let D = fx_p_src[s + 3u];
  let ember = D.w < 0.0;
  let p = fx_p_pos(A, B, C, D, a);
  let c1 = toClip(p);
  if (c1.w < 1.0 || abs(c1.x) > c1.w * 1.1 || abs(c1.y) > c1.w * 1.1) { return; }
  let dist = distance(p, F.eye.xyz); let mpp = dist * F.prm.y;
  let rpx = C.y / mpp;
  if (ember && rpx < 0.03) { return; }
  let occ = fxParticleT(p);
  let sh = fx_p_u.prm.x * select(${f(K.blur)}, 1.2, ember);
  let vary = fract(D.y * 37.31);
  let c0 = toClip(fx_p_pos(A, B, C, D, max(a - sh, 0.0)));
  let toPx = F.res.xy * 0.5;
  let n1 = c1.xy / c1.w; let n0 = c0.xy / max(c0.w, 0.5);
  let d = (n1 - n0) * toPx; var L = min(length(d), 80.0);
  let dir = select(vec2f(0.0, 1.0), d / max(length(d), 1e-4), L > 1e-3);
  let hz = fx_p_haze(p);
  let rmin = 1.25 * max(F.res.y / 1080.0, 0.75);
  var rw: f32;
  if (ember) {
    if (occ < 0.01) { return; }
    let T = 500.0 + (C.z - 500.0) * exp(-a / C.w);
    rw = clamp(rpx * 1.7, rmin, 1.2 * rmin);
    let energy = min(rpx * 1.7 / rw * 1.5, 0.32) * (0.5 + vary) * pow(rw * 1.5 / (rw * 1.5 + L), 0.5);
    let fade = smoothstep(0.0, 0.3, a) * (1.0 - smoothstep(B.w * 0.7, B.w, a)) * smoothstep(1040.0, 1240.0, T) * (0.8 + 0.2 * sin(a * (9.0 + 14.0 * D.y) + D.y * 50.0)) * smoothstep(6.0, 20.0, dist) * smoothstep(0.03, 0.1, rpx);
    let bb = blackbody(T);
    let col = (bb + vec3f(0.0, 0.0, bb.g * 0.12)) * (energy * fade * occ * D.z * hz.a * ${f(gain * K.emb)});
    if (col.r < 0.003) { return; }
    fx_p_out[o + 2u] = vec4f(col, L * 0.5 / rw);
  } else {

    let age = a / C.w;
    let fade = smoothstep(0.35, 0.8, age) * (1.0 - smoothstep(B.w * 0.8, B.w, a));
    let rt = rpx * (1.0 - 0.3 * sat(age - 1.0));
    rw = clamp(rt * ${f(K.csz)}, rmin, 3.2 * max(F.res.y / 1080.0, 0.75));
    let cover = min(1.0, (rt * ${f(K.csz)} / rw) * 2.0) * fade * pow(rw * 3.0 / (rw * 3.0 + L), 0.5);
    if (cover < 0.02) { return; }
    L = min(max(L, rw * 0.5 * vary), rw * 3.5);
    let vis = mix(occ, 1.0, ${f(K.through)});
    let big = smoothstep(1.5, 4.0, rw * 1080.0 / F.res.y); let k = C.z - 0.7 * max(age - 0.85, 0.0) - 0.2 * big;

    fx_p_out[o + 2u] = vec4f(k + 4.0 * floor(hz.a * 15.0), cover, D.y, -(1.0 + floor(vis * 63.0) * 64.0 + min(L * 0.5 / rw, 60.0)));
  }
  let hl = L * 0.5 + rw;
  let mid = n1 - dir * L * 0.5 / toPx;
  let zz = max(c1.z / c1.w, c0.z / max(c0.w, 0.5));
  fx_p_out[o] = vec4f(mid, min(zz * (1.0 + (C.y + 0.5) / c1.w), 1.0), hl / rw);
  fx_p_out[o + 1u] = vec4f(dir * hl / toPx, vec2f(-dir.y, dir.x) * rw / toPx);
}

fn fx_p_jetprep(j: u32) {
  let A = fx_p_jet[j * 2u]; let H = fx_p_jet[j * 2u + 1u].x;
  fx_p_jo[j * 2u + 1u] = fx_p_haze(A.xyz + vec3f(0.0, H * 0.5, 0.0));
}
` +
    jetShared(K) +
    /* wgsl */ `
fn fx_p_n1(x: f32, s: i32) -> f32 {
  let i = floor(x); let u = x - i; let a = h21(vec2i(i32(i), s)); let b = h21(vec2i(i32(i) + 1, s));
  return mix(a, b, u * u * (3.0 - 2.0 * u)) * 2.0 - 1.0;
}

fn fx_p_rows(i: u32) {
  let j = i / FX_NR; let r = i % FX_NR;
  let C0 = fx_p_jet[0].xyz; let A = fx_p_jet[j * 2u]; let Jb = fx_p_jet[j * 2u + 1u];
  let R0 = A.w; let H0 = Jb.x; let off = A.xyz - C0;
  let fr = fx_p_frame(C0); let vN = sqrt(19.62 * fx_p_jet[1].x * 2.2);
  let y = f32(r) / f32(FX_NR - 1u) * H0 * 1.9;
  let tau = fx_p_tau(y, vN); let s = F.eye.w - tau;
  let P = fx_p_pulse(j, s - 0.3);
  let lean = dot(P.yz, fr.rt.xz) * vN * 0.7 * tau;
  let o0 = FX_NJ * 2u + i * (FX_NF + 2u);
  var lo = 1e4; var hi = -1e4;
  for (var f = 0u; f < FX_NF; f++) {
    let id = i32(f + j * 32u);
    let h = h33(vec3i(id, 5, 9)); let h2 = h22(vec2i(id, 91));
    let an = f32(f) * 2.4 + Jb.w; let rr = sqrt((f32(f) + 0.15) / f32(FX_NF));
    let o2 = vec2f(cos(an), sin(an)) * rr;
    let wob = fx_p_n1(s * 1.5, id) * ${f(K.wob)} + fx_p_n1(s * 3.5, id + 200) * 0.05;
    let hf = P.x * max(0.25, (1.1 - ${f(K.drop)} * rr * rr) * (0.88 + 0.24 * h.x) + wob);
    let rel = y / hf;
    let o = dot(o2, fr.rt.xz);
    let cx = lean + o * R0 * 0.8 + (o + (h2.y - 0.5) * 0.9) * ${f(K.spread)} * (0.5 + 1.2 * h.z + 0.7 * fx_p_n1(s * 0.7, id + 400)) * vN * 0.6 * tau * (0.75 + 0.5 * min(rel, 1.2)) + (h2.x - 0.5) * R0 * 0.4 * rel;
    let wf = R0 * ${f(K.fing)} * (0.6 + 0.8 * h.y) * sqrt(max(1.0 - pow(rel, ${f(K.taper)}), 0.0)) - max(rel - 1.0, 0.0) * R0 * 2.5;
    let fz = (dot(o2, fr.fw.xz) * R0 + dot(off, fr.fw)) / 8.0;
    let tone = h2.y * 0.12 + 0.2 + 0.5 * (1.0 - rr) - 0.12 * f32(j > 0u) + 0.2 * fx_p_n1(s * 1.0, id + 800) + 0.1 * P.w + 0.18 * fx_p_n1(s * 2.2, id + 900) + ${f(K.lay)} * clamp(-fz, -1.0, 1.0);
    fx_p_jo[o0 + f] = vec4f(cx, wf, tone, exp(clamp(fz * ${f(K.occw)}, -5.0, 5.0)));
    lo = min(lo, cx - wf); hi = max(hi, cx + wf);
  }
  fx_p_jo[o0 + FX_NF] = vec4f(min(lo, lean - R0 * 3.0) - 11.0, max(hi, lean + R0 * 3.0) + 11.0, lean, fxParticleT(A.xyz + vec3f(0.0, max(y, H0 * 0.2), 0.0)));
  fx_p_jo[o0 + FX_NF + 1u] = vec4f(P.x, 0.0, 0.0, 0.0);
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i < FX_NJ) { fx_p_jetprep(i); }
  if (i < FX_NJ * FX_NR) { fx_p_rows(i); }
  if (i < fx_p_u.hot.y) { fx_p_hot(i); return; }
}`
  );
}

const corner = `fn fx_p_corner(v: u32) -> vec2f { return vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; }`;
const outStruct = (mask) =>
  mask
    ? `struct fx_p_FO { @location(0) c: vec4f, @location(1) m: vec4f };
fn fx_p_fo(c: vec4f, m: f32) -> fx_p_FO { return fx_p_FO(c, vec4f(sat(m), 0.0, 0.0, 0.0)); }`
    : `struct fx_p_FO { @location(0) c: vec4f };
fn fx_p_fo(c: vec4f, m: f32) -> fx_p_FO { return fx_p_FO(c); }`;

export const hotShader = (core, mask, look = {}) => {
  const K = { ...HOT, ...look };
  return (
    core +
    uniforms +
    corner +
    outStruct(mask) +
    ramp(K) +
    /* wgsl */ `
@in ro fx_p_in: array<vec4f>; @in tex fx_p_atlas;
struct fx_p_HV {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) c: vec4f,
  @location(2) @interpolate(flat) e: f32 };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> fx_p_HV {
  var o: fx_p_HV; let A = fx_p_in[i * 3u];
  if (A.w == 0.0) { o.pos = vec4f(2.0, 2.0, 0.5, 1.0); return o; }
  let B = fx_p_in[i * 3u + 1u]; let k = fx_p_corner(v);
  o.pos = vec4f(A.xy + B.xy * k.x + B.zw * k.y, A.z, 1.0);
  o.q = vec2f(k.x * A.w, k.y); o.c = fx_p_in[i * 3u + 2u]; o.e = A.w;
  return o;
}
@fragment fn fs(i: fx_p_HV) -> fx_p_FO {
  if (i.c.w < 0.0) {
    let code = -i.c.w - 1.0; let vis = floor(code / 64.0) / 63.0; let seg = i.e - 1.0;
    let hq = floor((i.c.x + 1.0) / 4.0); let k = i.c.x - 4.0 * hq; let air = (hq + 0.5) / 15.0;
    let d = vec2f(max(abs(i.q.x) - seg, 0.0), i.q.y);
    let nz = textureSampleLevel(fx_p_atlas, sRep, i.q * vec2f(0.09, 0.12) + i.c.z * vec2f(7.3, 3.1), 1.5) - 0.5;

    let r = length(d);
    let al = smoothstep(-0.2, 0.35, (0.62 - r) * 1.3 + nz.x * 0.8 + nz.y * 0.3) * (1.0 - smoothstep(0.7, 1.0, r)) * i.c.y;
    if (al < 0.004) { discard; }
    let e = fx_p_molten(k + nz.y * 0.25) * (${f(K.clot)} * air * vis);
    return fx_p_fo(vec4f(e * al, al * 0.55 * vis), al);
  }
  let d = vec2f(max(abs(i.q.x) - i.c.w, 0.0), i.q.y);
  let r2 = dot(d, d);
  let head = i.q.x / i.e;
  let w = (max(exp(-r2 * 7.0) - 0.001, 0.0) * 1.6 + max(1.0 - r2, 0.0) * max(1.0 - r2, 0.0) * 0.3) * mix(1.0, 0.65 + 0.4 * head, sat(i.c.w));
  return fx_p_fo(vec4f(i.c.rgb * w, 0.0), sat(w) * sat(luma(i.c.rgb) * 2.0));
}`
  );
};

export const jetShader = (core, mask, look, J) => {
  const K = { ...HOT, ...look };
  return (
    core +
    corner +
    outStruct(mask) +
    ramp(K) +
    jetLib(J) +
    jetShared(K) +
    /* wgsl */ `
@in ro fx_p_jv: array<vec4f>; @in tex fx_p_atlas; @in texD fx_p_depth; @in ro fx_p_box: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  let b = fx_p_box[0]; return vec4f(mix(b.xy, b.zw, fx_p_corner(v) * 0.5 + 0.5), 0.5, 1.0);
}
fn fx_p_tex(uv: vec2f, l: f32) -> vec4f { return textureSampleLevel(fx_p_atlas, sRep, uv, max(l, 0.0)) - 0.5; }
@fragment fn fs(@builtin(position) pos: vec4f) -> fx_p_FO {
  let rd = viewRay(pos.xy / F.res.xy);
  let C0 = fx_p_jet[0].xyz; let Hm = fx_p_jet[1].x;
  let fr = fx_p_frame(C0); let g0 = F.eye.xyz - C0; let dist = length(g0);
  let rf = dot(rd, fr.fw); if (rf > -0.05) { discard; }
  let ge = dot(g0, fr.fw); let tc = -ge / rf;
  let pc = g0 + rd * tc; let X = dot(pc, fr.rt); let Y = dot(pc, fr.up);
  if (abs(X) > 75.0 || Y > Hm * 1.9 + 10.0 || Y < -25.0) { discard; }
  let zs = linZ(textureLoad(fx_p_depth, vec2i(pos.xy), 0)) / max(dot(rd, F.fwd.xyz), 0.05);
  let vN = sqrt(19.62 * Hm * 2.2); let t = F.eye.w; let mpp = dist * F.prm.y;
  let tau = fx_p_tau(Y, vN); let s = t - tau;
  let sc = ${f(1 / (K.tex * 10))}; let lod = log2(max(mpp * sc * 512.0, 1e-3));
  let st = vec2f(X * sc, s * sc * vN * ${f(K.stretch)});
  let n0 = fx_p_tex(st * ${f(K.c0)}, lod - 1.0);
  let foot = fx_p_tex(vec2f(X * 0.02, 0.37 + s * 0.03), 1.5).xw;
  let dz = (zs - tc) * (-rf); let irr = (foot.x + foot.y) * ${f(K.foot)};

  let gmask = max((dz + ${f(K.spill)} + irr) / ${f(K.ground)}, min((dz + 30.0) / 25.0, (Y - 1.0 - X * X / 250.0 + irr * 0.35) / 6.0));
  if (gmask < -1.0) { discard; }

  var env = -9.0; var sum = 0.0; var tone = 0.0; var tw = 0.0001; var tt = 0.0; var vis = 0.0; var vw = 0.0;
  for (var j = 0u; j < FX_NJ; j++) {
    let A = fx_p_jet[j * 2u]; let H0 = fx_p_jet[j * 2u + 1u].x; let R0 = A.w;
    let off = A.xyz - C0;
    let pj = g0 + rd * ((dot(off, fr.fw) + R0 * ${f(K.fwd)} - ge) / rf) - off;
    let y = dot(pj, fr.up); let yy = max(y, 0.0);
    let x = dot(pj, fr.rt) + n0.w * R0 * ${f(K.warp)};
    if (y > H0 * 1.9 || y < -24.0) { continue; }
    let row = yy / (H0 * 1.9) * f32(FX_NR - 1u) * 0.9999; let ri = u32(row); let ru = fract(row);
    let S = FX_NF + 2u; let o0 = FX_NJ * 2u + (j * FX_NR + ri) * S;
    let B = mix(fx_p_jv[o0 + FX_NF], fx_p_jv[o0 + S + FX_NF], ru);
    if (x < B.x || x > B.y) { continue; }
    var body = -9.0; var sj = 0.0; var tj = 0.0; var wj = 0.0;
    for (var f = 0u; f < FX_NF; f++) {
      let q = mix(fx_p_jv[o0 + f], fx_p_jv[o0 + S + f], ru);
      let dx = q.y - abs(x - q.x);
      body = max(body, dx);
      let m = sat(dx / (R0 * 0.5) + 0.3);
      if (m > 0.0) {
        sj += m * ${f(9 / K.nfg)};
        let w = m * m * q.w;
        tj += w * (q.z + ${f(K.round)} * (sqrt(sat(dx / max(q.y, 0.5))) - 0.6)); wj += w;
      }
    }
    tone += tj; tw += wj; tt += wj * yy / fx_p_jv[o0 + FX_NF + 1u].x;
    let side = smoothstep(31.0, 22.0, abs(x + dot(off, fr.rt)) + n0.x * 8.0 + max(8.0 - yy, 0.0) * 0.8 + max(yy - 14.0, 0.0) * 0.2);
    body -= (1.0 - side) * 8.0; sj *= side;
    let skirt = (${f(K.skirt)} - yy / (H0 * 0.5) - max(abs(x - B.z) / R0 - 0.5, 0.0) * 0.6) * R0;
    let dn_ = max(-y, 0.0);
    body = max(body, skirt) - dn_ * ${f(K.under)}; sj = max(sj - dn_ * 0.2, 0.0) + sat(skirt / R0 * 2.0);
    env = max(env, body / ${f(K.unit)}); sum += sj;
    let w = sj + exp(clamp(body / R0, -6.0, 0.0) * 3.0) * 0.05 + 1e-6;
    vis += w * B.w; vw += w;
  }
  if (env < -1.8) { discard; }
  let hz = fx_p_jv[1];
  vis = mix(vis / max(vw, 1e-9), 1.0, ${f(K.through)});
  tone = select(0.4, tone / tw, tw > 0.01); let rel = select(1.0, sat(tt / tw), tw > 0.01);

  let wp = st + n0.wx * vec2f(0.03, 0.02);
  let n1 = fx_p_tex(wp, lod);
  let n2 = fx_p_tex(wp * 2.6 + 0.31, lod + 1.4);

  let dn = vec2f(X * sc * 1.4, (t + tau) * sc * vN * ${f(K.stretch)}) + 0.5;
  let n3 = fx_p_tex(dn + n0.xw * 0.03, lod + 0.5);
  let n4 = fx_p_tex(dn * 2.3, lod + 1.7);
  let up = mix(n1, n3, ${f(K.fall)} * smoothstep(0.3, 0.9, rel));
  env = min(min(env, ${f(K.cap)}) - ${f(K.hole)} * rel * rel * max(0.15 - n1.x - n2.x * 0.5, 0.0) * 2.0, gmask);
  env += ${f(K.tear)} * (0.7 + 0.8 * rel) * (n0.x * 0.8 + n0.w * 0.8 + up.x * 0.5);
  let n5 = fx_p_tex(vec2f(X * sc * 2.2, s * sc * vN * 1.5) + 0.71, lod + 1.1);
  let grain = up.y * 0.6 + up.z * 0.5 + n2.y * 0.6 + n2.x * 0.4 + (n5.y + n5.z * 0.6) * 0.6;
  let e = max(${f(K.soft)}, mpp / ${f(K.unit)} * 1.2) + ${f(K.band)} * (0.3 + rel);
  let solid = smoothstep(-e, e, env + ${f(K.fine)} * grain * (0.6 + rel));

  let shell = sat(1.0 + env / (${f(K.fringe)} * (0.35 + rel)));
  let g2 = max((n5.y + n5.z * 0.6 + n2.y * 0.5), max(n2.y + n2.z * 0.5 + n1.y * 0.4, (n4.y + n4.z * 0.5 + n3.x * 0.5) * (0.7 + 0.6 * rel)));
  let al = max(solid, smoothstep(-0.05, 0.3, g2 + ${f(K.pb)} - (1.0 - shell) * 0.7) * ${f(K.pepper)} * shell);
  let halo = exp(min(env, 0.0) * 4.0) * ${f(K.halo)} * smoothstep(-1.8, -1.2, env);
  let thick = (1.0 - exp(-sum * ${f(K.dens)} * 1.5)) * smoothstep(-0.1, ${f(K.rimw)}, env);
  let k = ${f(K.koff)} + ${f(K.core)} * thick + ${f(K.inner)} * ((tone - 0.45) * ${f(K.tk)} + n0.w * 0.35 + n1.w * 0.25 + grain * ${f(K.gk)}) - 0.16 * smoothstep(0.1, 0.4, -(n5.y + n5.z * 0.6) - 0.1 * (1.0 - rel)) + ${f(K.falloff)} * (0.4 - rel) + ${f(K.heart)} * exp(-(X * X) / 200.0 - pow((Y - 14.0) / 20.0, 2.0));
  let cov = al * mix(${f(K.body)}, ${f(K.cover)}, thick);
  let col = fx_p_molten(k) * hz.a * (cov + ${f(K.addk)} * al) + hz.rgb * cov + fx_p_molten(0.4) * halo * hz.a * (1.0 - cov);
  return fx_p_fo(vec4f(col * vis, cov * vis), al * vis);
}`
  );
};
