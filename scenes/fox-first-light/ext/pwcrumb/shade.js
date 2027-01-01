import { TOUCH_ROWS, touchHook } from './touch.js';
import { SHAPES, MESH_ROWS, GRID, GSHAPES, gverts, GRID_ROWS } from './mesh.js';

export const MARK = 23;
import { SN, SEAT, SPAN } from './seat.js';
export const MAXC = 1500,
  PER = 3 + SEAT;
export const ATW = 64;
export const GRID0 = MESH_ROWS + MAXC * PER;
export const TOUCH0 = GRID0 + GRID_ROWS;
export const STORE = TOUCH0 + TOUCH_ROWS;

export const O = {
  tall: 1.2,
  sink: 0.05,
  gain: 1.05,
  lit: 0.5,
  wrap: 1.5,
  lee: 0.3,
  glow: 0.45,
  soft: 0.42,
  blend: 0.3,
  form: 1.2,
  amb: 1.02,
  foot: 0.0,
  bump: 0.35,
  grow: 0.2,
  cast: 0.7,
  tilt: 0.7,
  dbg: 0,
  catch: 0.15,
  gather: 0.5,
  cool: 0.15,
  touch: 0.1,
  knee: 1.0,
  rag: 0.6,
  stops: 0.15,
};
export const KEYS = Object.keys(O);

export const R0 = 8,
  ROWS = R0 + Math.ceil(KEYS.length / 4);

const acc = (k) => {
  const i = KEYS.indexOf(k);
  return `ex_pwcrumb_data(${R0 + (i >> 2)}).${'xyzw'[i & 3]}`;
};
const decl = KEYS.map((k) => `fn pcr_${k}() -> f32 { return ${acc(k)}; }`).join('\n');
export const touchField = () => touchHook(TOUCH0, { cast: acc('cast'), touch: acc('touch') });

function code(src, host) {
  const has = (s) => src.includes(s);
  const pool = has('fn flPool(') ? 'flPool(c)' : '0.0';
  const rise = has('fn ft_rise(') ? ' + ft_rise(p + o)' : '';
  const dscale = has('fn ex_pwtrench_data(') ? 'pcr_ds(p)' : '1.0';
  const fill =
    has('fn flP(') && has('fn flLum(')
      ? `
  { let flc = flP(22).w;
    if (flc > 0.0) {
      let flin = (1.0 - smoothstep(0.7, 1.3, length(i.wp.xz - flP(19).xz))) * max(dIn, moved * 0.8);
      if (flin > 0.0) {
        let fll = max(dot(sunL + amb, PCR_LW), 1e-5); let flx = fll / (lo * flc);
        if (flx < 1.0) { amb += max(mix(open / lo, (sunL + amb) / fll, 0.35) * pow(max(flx, 0.05), 0.4) * lo * flc - (sunL + amb), vec3f(0.0)) * flin; }
      }
    } }`
      : '';
  const cheap = has('fn sunShadowCheapRaw(')
    ? (has('fn flKeyFast(') ? 'flKeyFast(i.wp) * ' : '') + 'sunShadowCheapRaw'
    : 'sunShadowCheap';
  return /* wgsl */ `
${decl}
const PCR_LW = vec3f(0.2126, 0.7152, 0.0722);
${has('fn ex_pwtrench_data(') ? 'fn pcr_ds(p: vec2f) -> f32 { let z = ex_pwtrench_data(0); return mix(z.w, 1.0, 1.0 - smoothstep(z.z * 0.6, z.z, distance(p, z.xy))); }' : ''}
${host?.bake ? 'fn pcr_id(id: u32) -> i32 { return i32(id); }' : `fn pcr_id(id: u32) -> i32 { let E = CL[id * 5u + 4u]; if (abs(E.w - ${MARK}.0) > 0.1) { return -1; } return i32(CL[id * 5u + 3u].x + 0.5); }`}

// The settled ground under chunk b, recorded at load. o: offset from its centre in units of the patch.
fn pcr_sv(b: i32, i: i32, j: i32) -> f32 { let k = j * ${SN} + i; return ex_pwcrumb_store(b + 3 + (k >> 2u))[k & 3]; }
fn pcr_seat(b: i32, o: vec2f) -> f32 {
  let q = clamp(o * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)) * ${SN - 1}.0;
  let c = min(vec2i(q), vec2i(${SN - 2})); let f = q - vec2f(c);
  return mix(mix(pcr_sv(b, c.x, c.y), pcr_sv(b, c.x + 1, c.y), f.x), mix(pcr_sv(b, c.x, c.y + 1), pcr_sv(b, c.x + 1, c.y + 1), f.x), f.y);
}
fn pcr_h(b: i32, p: vec2f, o: vec2f, e: f32) -> f32 { return pcr_seat(b, o / e) * ${dscale}${rise}; }

struct PcrV { wp: vec3f, n: vec3f, ng: vec3f, c: vec3f, r: f32, h: f32, lp: vec3f, d: f32, seed: f32, ao: f32, sf: f32 };
fn pcr_vert(ci: i32, vi: u32, ii: u32) -> PcrV {
  var o: PcrV;
  let b = ${MESH_ROWS} + ci * ${PER};
  let A = ex_pwcrumb_store(b);        // x, z, r, t
  let B = ex_pwcrumb_store(b + 1);    // rank, yaw, shape, tall
  let C = ex_pwcrumb_store(b + 2);    // gx, gz, seed, softness
  let K = ex_pwcrumb_data(0);
  let t = frame.camPos.w;
  let p = A.xy;
  let k = smoothstep(0.0, max(pcr_grow(), 0.01), t - A.w) * saturate((K.y - B.x) * 8.0) * K.x;
  let E = A.z * ${SPAN.toFixed(2)};
  let d0 = pcr_h(b, p, vec2f(0.0), E);
  let c = vec3f(p.x, baseH(p) + d0, p.y);
  let r = A.z * K.z * 1.3;
  o.c = c; o.r = r; o.d = d0; o.seed = C.z; o.wp = c; o.n = vec3f(0, 1, 0); o.ng = o.n;
  if (k <= 0.001) { o.r = 0.0; return o; }
  let cp = frame.viewProj * vec4f(c, 1.0);
  if (any(abs(cp.xy) > vec2f(cp.w * 1.05 + 0.1 * abs(frame.proj[1][1])))) { o.r = 0.0; return o; }
  let e = max(A.z * 1.5, 0.02);
  let ex = vec2f(e, 0.0); let ez = vec2f(0.0, e);
  let hx = pcr_h(b, p, ex, E) - pcr_h(b, p, -ex, E) + baseH(p + ex) - baseH(p - ex);
  let hz = pcr_h(b, p, ez, E) - pcr_h(b, p, -ez, E) + baseH(p + ez) - baseH(p - ez);
  var gr = vec2f(hx, hz) / (2.0 * e);
  gr *= min(1.0, 0.6 / max(length(gr), 1e-4));
${
  host?.bake
    ? `  let hiL = ii < LIST[PCR_SPLIT]; let nv = select(${gverts(GRID[0])}, ${gverts(GRID[1])}, hiL);
  let lodOff = ${GRID0} + select(0, ${gverts(GRID[0]) * GSHAPES * 2}, hiL);
  let m = lodOff + ((i32(B.z) % ${GSHAPES}) * nv + i32(vi)) * 2;`
    : `  let nv = i32(arrayLength(&MESH)) / 20;
  let lodOff = select(0, ${42 * SHAPES * 2}, nv > 100);
  let m = lodOff + ((i32(B.z) % ${SHAPES}) * nv + i32(vi)) * 2;`
}
  let P = ex_pwcrumb_store(m); let N4 = ex_pwcrumb_store(m + 1); let N = N4.xyz;
  let cs = cos(B.y); let sn = sin(B.y);
  let tall = B.w * pcr_tall();
  let rr = r * mix(0.5, 1.0, k);
  var q = vec3f(P.x * cs - P.z * sn, P.y * tall, P.x * sn + P.z * cs);
  var n = vec3f(N.x * cs - N.z * sn, N.y / max(tall, 0.2), N.x * sn + N.z * cs);
  let tl = gr * pcr_tilt();
  q.y += dot(q.xz, tl);
  n = normalize(n - vec3f(tl.x, 0.0, tl.y) * max(n.y, 0.0));
  let sk = pcr_sink() * (0.3 + 1.6 * fract(C.z * 7.13));
  o.wp = c + q * rr - vec3f(0.0, (sk + (1.0 - k) * 0.7) * rr, 0.0);
  // the foot follows the settled ground under it, so no edge hangs in the air
  let drape = 1.0 - smoothstep(0.0, 0.6, P.w);
  if (drape > 0.0) { let gy = baseH(o.wp.xz) + pcr_h(b, p, o.wp.xz - p, E) - (c.y + dot(q.xz, tl) * rr); o.wp.y += clamp(gy, -rr, 0.3 * rr) * drape; }
  o.n = n; o.ng = normalize(vec3f(-gr.x, 1.0, -gr.y)); o.h = saturate(P.w - sk * 0.8); o.lp = P.xyz + C.z * 37.0; o.r = rr; o.ao = N4.w; o.sf = C.w;
  return o;
}

@vertex fn cv(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CO {
  let id = LIST[ii]; let ci = pcr_id(id);
  var o: CO;
  ${host ? '' : 'if (ci >= 0 && ex_pwcrumb_data(7).x > 0.5) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }'}
  if (ci < 0) {
    o = pcr_cv0(vi, ii);
    if (ex_pwcrumb_data(0).w > 0.5) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); }
    return o;
  }
  let w = pcr_vert(ci, vi, ii);
  if (w.r <= 0.0) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  o.pos = frame.viewProj * vec4f(w.wp, 1.0); o.wp = w.wp; o.n = w.n; o.lp = w.lp; o.cav = w.h;
  o.vel = staticVelocity(w.wp);
  let uv = defUV(w.c.xz);
  var f = vec4f(1.0, 1.0, 0.0, 0.0); var depW = 0.0;
  ${
    host
      ? 'let pl = 0.0; let dv = 0.0;'
      : `
  if (defInside(uv)) {
    let b1 = textureSampleLevel(fB, linearSmp, uv, 1.5); let b2 = textureSampleLevel(fB, linearSmp, uv, 3.0);
    let a1 = textureSampleLevel(fA, linearSmp, uv, 1.0); let a3 = textureSampleLevel(fA, linearSmp, uv, 3.4);
    // the crown stands above the surface the field was lit for
    let lh = normalize(frame.sunDir.xz + vec2f(1e-5, 0.0));
    let up = textureSampleLevel(fB, linearSmp, defUV(w.c.xz + lh * w.r), 1.5).z;
    f = vec4f(max(mix(b1.z, b2.z, 0.5), up * 0.7), mix(b2.w, 1.0, 0.2), max(a1.a, textureSampleLevel(fA, linearSmp, uv, 2.2).a), 0.0);
    depW = max(-a3.r, 0.0);
  }
  let c = w.c;
  let hz = textureSampleLevel(horizonTex, linearSmp, nearUV(c.xz), 0.0);
  let pl = ${pool};
  let dv = mix(mix(hz.r, hz.g, 0.5), 1.0, 0.8 * pl);`
  }
${
  host?.bake
    ? `  o.info = vec4f(w.sf, 0.0, 0.0, w.seed);
  o.ctr = vec4f(w.c, w.r);
  o.pcrA = vec4f(w.ng, w.d);
  let t0 = ii * 12u;
  let go = (w.wp.xz - w.c.xz) * (1.0 - pcr_gather() * smoothstep(0.0, max(pcr_blend(), 0.01), w.h));
  let bw = saturate(go / (max(w.r, 0.002) * 1.2) + 0.5);
  o.pcrS4 = mix(mix(pcrL[t0], pcrL[t0 + 3u], bw.x), mix(pcrL[t0 + 6u], pcrL[t0 + 9u], bw.x), bw.y);
  o.pcrM4 = mix(mix(pcrL[t0 + 1u], pcrL[t0 + 4u], bw.x), mix(pcrL[t0 + 7u], pcrL[t0 + 10u], bw.x), bw.y);
  o.pcrB = pcrL[t0 + 2u];
  o.lp = vec3f(w.ao, 0.0, 0.0);`
    : `  o.info = vec4f(f.xyz, w.seed);
  o.ctr = vec4f(w.c, w.r);
  o.pcrA = vec4f(w.ng, w.d);
  o.pcrB = vec4f(depW, dv, pl, 1.0);`
}
  return o;
}
@vertex fn cvS(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let id = LIST[ii]; let ci = pcr_id(id);
  if (ci < 0) { if (ex_pwcrumb_data(0).w > 0.5) { return vec4f(2.0, 2.0, 2.0, 1.0); } return pcr_cvS0(vi, ii); }
  if (true) { return vec4f(2.0, 2.0, 2.0, 1.0); }
  let w = pcr_vert(ci, vi, ii);
  return shadowPass.viewProj * vec4f(mix(w.c, w.wp, pcr_cast()), 1.0);
}

${
  host
    ? hostFs(host)
    : `fn pcr_fs(i: CO) -> GOut {
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let toC = frame.camPos.xyz - i.wp; let dist = length(toC); let v = toC / dist;
  let alb = TP.tune2.y;
  let ng = normalize(i.pcrA.xyz); let r = i.ctr.w;
  let dep = max(-i.pcrA.w, 0.0); let depW = i.pcrB.x;
  let h = saturate(i.cav);
  // small unevenness
  let bq = i.lp * 2.6;
  let bn = vec3f(vnoise3(bq), vnoise3(bq + 11.3), vnoise3(bq + 23.7)) - 0.5;
  var n = normalize(normalize(i.n) + bn * pcr_bump());
  // the foot melts into the ground around it
  let melt = 1.0 - smoothstep(0.0, max(pcr_blend(), 0.01), h);
  n = normalize(mix(n, ng, saturate(pcr_soft() * 0.6 + melt * 0.8)));

  // which light the ground here has
  let Z = ex_pwcrumb_data(5);
  let inZ = Z.w * (1.0 - smoothstep(Z.z * 0.7, max(Z.z, 0.01), distance(i.ctr.xz, Z.xy)));
  let T1 = ex_pwcrumb_data(1); let T2 = ex_pwcrumb_data(2);   // trail: floor, blue, bounce, glow | dim, form, weight, 0
  let H1 = ex_pwcrumb_data(3); let H2 = ex_pwcrumb_data(4);
  let L1 = mix(T1, H1, inZ); let L2 = mix(T2, H2, inZ);
  let OP = ex_pwcrumb_data(6);   // open: gain near, gain far, warm, weight
  let moved = saturate(max(smoothstep(0.1, 0.7, i.info.z), smoothstep(0.002, 0.012, abs(i.pcrA.w)))) * L2.z;
  let dIn = smoothstep(0.008, 0.08, dep) * moved;
  let dSh = smoothstep(0.015, mix(0.07, 0.15, inZ), max(dep, depW * 0.8)) * moved;

  // cast shadow of the host, read at the ground under the chunk
  let sv = sunVis(vec3f(i.wp.x, max(i.wp.y, i.ctr.y), i.wp.z), ng, i.pos.xy);
  let outer = min(sv.sharp, i.pcrB.y);

  let ly = max(l.y, 0.06);
  let f0 = 0.6 * ly + 0.4 * (ly + 0.3) / 1.3;
  let e = 0.3;
  let gb = vec2f(baseH(i.ctr.xz + vec2f(e, 0.0)) - baseH(i.ctr.xz - vec2f(e, 0.0)), baseH(i.ctr.xz + vec2f(0.0, e)) - baseH(i.ctr.xz - vec2f(0.0, e))) / (2.0 * e);
  let nG = normalize(vec3f(-gb.x, 1.0, -gb.y));
  let g0 = dot(nG, l); let gate = smoothstep(-0.03, 0.08, g0);
  let i0 = mix(mix(max(g0, 0.0), max((g0 + 0.3) / 1.3, 0.0) * gate, 0.4), f0, i.pcrB.z);
  let nRef = select(nG, normalize(nG + l * (0.12 - g0)), g0 < 0.12);
  let far = smoothstep(2.5, 9.0, dist);
  let openK = (1.0 - moved) * OP.w;
  let br = mix(min(vec3f(0.6), optBrdf(nRef, l, v, 0.0, 0.8)), min(vec3f(0.6), optBrdf(nRef, l, v, 0.0, 1.0)), 0.6 * openK);
  let tintO = mix(vec3f(1.0), vec3f(1.0 + 0.06 * OP.z, 1.0, 1.0 - 0.1 * OP.z) * mix(OP.x, OP.y, far), openK);
  let refS = br * mix(i0, mix(f0, i0, 0.7), openK) * tintO * E * alb * frame.params2.x * pcr_gain();
  let refL = max(dot(refS, PCR_LW), 1e-5);

  // soft wrapped light: the crown takes what level snow takes, sunward faces a little more, the lee falls off slowly
  let x = (dot(n, l) - g0 + ly) / ly;
  let up = 1.0 + pcr_lit() * (1.0 - exp(-max(x - 1.0, 0.0) * 0.3));
  let dn = mix(pcr_lee(), 1.0, smoothstep(-pcr_wrap(), 1.0, x));
  let form = select(dn, up, x > 1.0);
  // inside a hollow the crown catches a little more than the floor
  let face = smoothstep(0.1, 0.6, dot(n, l));
  let spill = 0.5 * face * h * (1.0 - smoothstep(0.0, 0.1, dep));
  let vis = max(smoothstep(0.0, 1.0, i.info.x), spill);
  var sunL = refS * form * vis * outer * mix(1.0, 0.85, dIn * (1.0 - spill));

  let open = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * alb * frame.params2.y; let lo = max(dot(open, PCR_LW), 1e-5);
  let kd = normalize(vec3f(l.x * 0.8, 1.0, l.z * 0.8));
  let fm = clamp((dot(n, kd) - dot(ng, kd)) * 1.1, -0.6, 0.6);
  var os = saturate(outer);
  if (dIn > 0.0 && outer < 0.99) { os = max(os, saturate(${cheap}(i.wp + vec3f(0.0, 0.15, 0.0)) * i.pcrB.y)); }
  let aoK = mix(1.0, 0.55 + 0.45 * i.info.y, 0.5);
  let lvl = mix(1.0, L1.x, dSh) * (1.0 - 0.15 * smoothstep(0.06, 0.14, dep) * moved) * mix(1.0, aoK, 0.6);
  let modu = clamp(1.0 + L2.y * pcr_form() * 0.6 * fm, 0.6, 1.5) * (1.0 - pcr_foot() * (1.0 - smoothstep(0.0, 0.5, h)) * (1.0 - melt * 0.5));
  let tint = mix(vec3f(1.0), vec3f(0.86, 0.97, 1.14), saturate(L1.y * dIn));
  var amb = open * tint * lvl * modu * mix(mix(1.0, L2.x, dSh), 1.0, os) * pcr_amb();
  let hid = 1.0 - vis * saturate(form);
  let bc = mix(refS, refL * (open / lo), 0.8);
  amb += bc * L1.z * os * hid * dIn * clamp(1.0 + 1.3 * fm, 0.3, 2.2);
  // light that crosses the chunk leaves on its lee side, cooler
  let thin = exp(-r / 0.04);
  amb += mix(refS, refL * vec3f(0.85, 1.0, 1.2), 0.6) * pcr_glow() * thin * (1.0 - saturate(form)) * vis * outer * (0.4 + 0.6 * h);

  if (frame.fm[0].w > 0.0) {
    let kh = normalize(frame.fm[0].xz); let F = frame.fm[10];
    let fc = -dot(gb, kh) * F.x + F.w;
    amb *= fmFill(fc / (1.0 + abs(fc)), 1.0, 0.2, frame.fm[11].w);
    sunL *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, F.z);
  }
  ${fill}
  let gpx = 0.006 / max(dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]), 1e-5); let gk = (vnoise3(i.wp / 0.006) - 0.5) * 1.2 * ex_pwcrumb_data(7).y * smoothstep(2.2, 4.4, gpx); sunL *= exp2(gk); amb *= exp2(gk * 0.333);
  var col = sunL + amb;
  if (pcr_dbg() > 0.5) { col = vec3f(1.0, 0.1, 0.1) * (0.3 + h); }
  setAmbientFraction(amb * mix(0.8, 0.5, dIn), col);
  return gOut(col, i.vel, normalize(n + v * max(0.05 - dot(n, v), 0.0)), 0.8, 1.0);
}
@fragment fn clodFs(i: CO) -> GOut {
  if (i.pcrB.w > 0.5) { return pcr_fs(i); }
  return pcr_fs0(i);
}
`
}
`;
}

function hostFs(H) {
  return /* wgsl */ `
fn pcr_nd(p: vec3f) -> vec4f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = hash13(i); let b = hash13(i + vec3f(1, 0, 0)); let c = hash13(i + vec3f(0, 1, 0)); let d = hash13(i + vec3f(1, 1, 0));
  let e = hash13(i + vec3f(0, 0, 1)); let g = hash13(i + vec3f(1, 0, 1)); let h = hash13(i + vec3f(0, 1, 1)); let k = hash13(i + vec3f(1, 1, 1));
  let k1 = b - a; let k2 = c - a; let k3 = e - a; let k4 = a - b - c + d; let k5 = a - c - e + h; let k6 = a - b - e + g; let k7 = -a + b + c - d + e - g - h + k;
  return vec4f(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3f(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.x * u.z, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}
fn pcr_lim(x: f32, m: f32) -> f32 { return x / (1.0 + abs(x) / m); }

struct PcrG { @location(0) s: vec4f, @location(1) a: vec4f, @location(2) n: vec4f };
fn pcr_ground(pos: vec4f, wp: vec3f) -> PcrG {
  ${H.touch ? 'pcrNoTouch = 1.0;' : ''}
  var gi: VOut; gi.pos = pos; gi.gp = wp.xz; gi.wp = wp;
  let G = shade(gi);
  let tot = G.color.rgb;
  var S = pcrS; var A = pcrM;
  let sum = S + A;
  // whatever the surface added or scaled after its sum is shared out
  let fix = clamp(tot / max(sum, vec3f(1e-5)), vec3f(0.0), vec3f(4.0));
  if (dot(sum, PCR_LW) > 1e-5) { S *= fix; A *= fix; } else { S = vec3f(0.0); A = tot; }
  let fr0 = select(0.5, saturate((G.color.a - 0.02) / 0.96), G.color.a < 0.99);
  var o: PcrG;
  o.s = vec4f(S, saturate(pcrO)); o.a = vec4f(A, saturate(fr0 * dot(tot, PCR_LW) / max(dot(A, PCR_LW), 1e-5))); o.n = G.normal;
  return o;
}

const PCR_R = mat3x3f(0.0, -0.8, -0.6, 0.8, 0.36, -0.48, 0.6, -0.48, 0.64);
// One octave of loose flakes fixed in the world, spread about 1. Each flake is lighter on the flank that faces l.
fn pcr_flake(w: vec3f, s: f32, o: f32, lq: vec3f, bend: vec3f) -> f32 {
  let N = pcr_nd(PCR_R * (w / s) + o + bend);
  return (N.x - 0.5) * 4.05 - dot(N.yzw, lq) * 1.98;
}
// Grain at the point w. fp: metres one pixel covers there. Every octave is gone before its cells fall to two pixels.
fn pcr_grain(w: vec3f, fp: f32, l: vec3f, seed: f32) -> f32 {
  // patches a few centimetres across trade fine flakes for coarser ones and vary the strength
  let M = pcr_nd(PCR_R * (w / 0.04) + 11.0);
  let mk = smoothstep(4.0, 10.0, 0.04 / fp);
  let m = clamp((M.x - 0.5) * 5.4, -2.0, 2.0) * mk;
  let bend = M.yzw * 0.35 * mk;
  let trade = clamp(0.5 + 0.4 * m + (fract(seed * 3.71) - 0.5) * 0.6, 0.0, 1.0);
  let lq = PCR_R * l;
  let lv = max(log2(fp * 2.2 / 0.0015), 0.0);
  let l0 = floor(lv);
  var g = 0.0; var w2 = 0.0;
  for (var k = 0; k < 3; k++) {
    let o = l0 + f32(k); let s = 0.0015 * exp2(o); let px = s / fp;
    let coarse = smoothstep(3.0, 9.0, px);
    let wt = smoothstep(2.2, 4.4, px) * (1.0 - smoothstep(8.0, 17.0, px) * step(0.5, lv)) * mix(1.3 - 0.6 * trade, 0.7 + 0.6 * trade, coarse);
    if (wt > 0.001) { g += wt * pcr_flake(w, s, o * 7.1, lq, bend); w2 += wt * wt; }
  }
  g *= inverseSqrt(max(w2, 1e-3));
  return g * (1.0 + 0.22 * m) * (0.8 + 0.4 * fract(seed * 5.37));
}

fn pcr_fs(i: CO) -> GOut {
  let l = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let toC = frame.camPos.xyz - i.wp; let dist = length(toC); let v = toC / dist;
  let pxw = dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  let ng = normalize(i.pcrA.xyz); let r = max(i.ctr.w, 0.002);
  let grain = ex_pwcrumb_data(7).y;
  let n0 = normalize(i.n);
  // what one pixel covers on this surface, widened a little where it is seen edge on
  let fp = pxw * inverseSqrt(clamp(abs(dot(n0, v)), 0.35, 1.0));
  var g = 0.0;
  if (grain > 0.0) { g = pcr_grain(i.wp, fp, normalize(l + vec3f(0.0, 0.25, 0.0)), i.info.w); g = g / (1.0 + 0.12 * abs(g)) * 1.15; }
  let A1 = pcr_nd((i.wp - i.ctr.xyz) / (r * 0.6) + i.info.w * 17.0);

  let h = saturate(i.cav + ((A1.x - 0.5) * 0.6 + g * 0.06) * pcr_rag() * (1.0 - smoothstep(0.3, 0.8, i.cav)));
  let melt = 1.0 - smoothstep(0.0, max(pcr_blend(), 0.01), h);
  let edge = smoothstep(0.0, 0.5, dot(n0, v));
  let body = (1.0 - melt) * mix(0.72, 1.0, edge);
  let n = normalize(mix(normalize(n0 - A1.yzw * 0.3 * pcr_bump()), ng, saturate(pcr_soft() * 0.5)));

  // the ground's own light
${
  H.bake
    ? `  // read at every pixel, so the crumb carries the ground's own fine texture and glints.
  // The crumb's height is unfolded outward, so its flanks do not smear.
  let o2 = i.wp.xz - i.ctr.xz; let ol = length(o2);
  let up2 = max(i.wp.y - i.ctr.y - dot(o2, -ng.xz / max(ng.y, 0.3)), 0.0);
  let go = o2 * (1.0 + 0.5 * up2 / max(ol, r * 0.5));
  let gp = i.ctr.xz + go;
  pcrFoot = mix(0.1, 0.4, body);
  let G = pcr_ground(i.pos, vec3f(gp.x, i.ctr.y + dot(o2, -ng.xz / max(ng.y, 0.3)), gp.y));
  // the crown shares some of one light, so a shadow edge under it does not cut it in two
  let gk2 = pcr_gather() * body;
  let mS = max(dot(i.pcrS4.rgb, PCR_LW), 1e-5); let pS = max(dot(G.s.rgb, PCR_LW), 1e-5);
  var S = G.s.rgb * mix(1.0, clamp(mS / pS, 0.6, 1.6), gk2); var A = mix(G.a.rgb, i.pcrM4.rgb, gk2 * 0.5);
  let outer = saturate(mix(G.s.a, i.pcrS4.a, gk2)); let share = G.a.a; let tot = S + A;
  let nG = octDecode(G.n.xy); let rough = G.n.z; let cls = G.n.w;`
    : `  let go = (i.wp.xz - i.ctr.xz) * (1.0 - pcr_gather() * body);
  let gp = i.ctr.xz + go;
  let G = pcr_ground(i.pos, vec3f(gp.x, i.ctr.y + dot(go, -ng.xz / max(ng.y, 0.3)), gp.y));
  var S = G.s.rgb; var A = G.a.rgb; let outer = G.s.a; let share = G.a.a; let tot = S + A;
  let nG = octDecode(G.n.xy); let rough = G.n.z; let cls = G.n.w;`
}

  // light crosses a crumb of this size, so its turn from light to shade is gentle
  let small = 1.0 - smoothstep(0.006, 0.02, r);
  let ly = max(l.y, 0.06);
  let x = (dot(n, l) - dot(ng, l)) / max(ly, 0.12);
  let f0 = 0.6 * ly + 0.4 * (ly + 0.3) / 1.3;
  let flatS = E * (f0 / PI) * TP.tune2.y * frame.params2.x;
  let flatL = max(dot(flatS, PCR_LW), 1e-5);
  // sun on open, level snow as the ground is lit
  let openL = max(dot(${H.open || 'E * (f0 / PI)'} * TP.tune2.y * frame.params2.x, PCR_LW), 1e-5);
  let SL = dot(S, PCR_LW);
  let up = 1.0 + pcr_lit() * (1.0 - exp(-max(x, 0.0) * 0.5));
  let down = mix(mix(pcr_lee(), 1.0, 0.1 * small), 1.0, smoothstep(-max(pcr_wrap(), 0.05), 0.0, x));
  let k = mix(1.0, select(down, up, x > 0.0) * pcr_gain(), body);
  var sunL = S * k;
  let lost = saturate(1.0 - k);
  sunL += mix(S, SL * vec3f(0.95, 1.0, 1.1), pcr_cool()) * lost * pcr_glow() * (0.6 + 0.4 * h);
  let hidG = 1.0 - smoothstep(0.1, 0.6, SL / flatL);
  sunL += flatS * pcr_catch() * outer * hidG * smoothstep(0.0, 0.5, dot(n, l)) * smoothstep(0.2, 0.9, h) * (1.0 - 0.6 * smoothstep(0.04, 0.16, -i.pcrA.w));

  // keep the smooth light of a lit face below where the tone curve flattens it
  let over = max(log2(max(dot(sunL, PCR_LW) / openL, 1e-3) / max(pcr_knee(), 0.1)), 0.0);
  let hot = smoothstep(0.0, 0.8, over);
  sunL *= exp2(-0.5 * over * over / (over + 0.5) * mix(0.5, 1.0, body));

  let kd = normalize(vec3f(l.x * 1.3, 1.0, l.z * 1.3));
  let inShade = 1.0 - smoothstep(0.1, 0.7, SL / flatL);
  let fk = pcr_form() * mix(0.7, 1.1, inShade);
  let fm = pcr_lim((dot(n, kd) - dot(ng, kd)) * 1.1 * fk, 0.4) * body;
  let footK = 1.0 - pcr_foot() * (1.0 - smoothstep(0.1, 0.6, h)) * smoothstep(0.0, 0.12, h);
  let crown = 1.0 + 0.08 * smoothstep(0.3, 1.0, h) * fk;
  var amb = A * (1.0 + fm) * footK * crown * mix(1.0, pcr_amb(), body);

  // grain in stops: whole near the turn to shade, nearly whole on fully lit faces, about a third in shade once graded
  let bS = dot(sunL, PCR_LW); let bA = dot(amb, PCR_LW);
  let litK = smoothstep(0.08, 0.4, bS / openL) * smoothstep(0.15, 0.5, bS / max(bS + bA, 1e-5));
  let turnK = mix(1.0, 0.88, smoothstep(0.4, 2.0, x));
  var st = g * grain * pcr_stops() * mix(0.25, turnK, litK) * (1.0 + 0.4 * hot) * mix(0.8, 1.0, body);
  st *= mix(1.1, 0.9 - 0.3 * hot, smoothstep(-0.1, 0.1, st));
  sunL *= exp2(st);
  // small hollows between flakes take a little sky light
  let hue = amb / max(bA, 1e-5);
  amb = amb * exp2(st) + max(bS - dot(sunL, PCR_LW), 0.0) * 0.25 * mix(vec3f(1.0), hue, 0.6);
  var col = sunL + amb;
  if (pcr_dbg() > 0.5 && pcr_dbg() < 1.5) { col = vec3f(4.0, 0.0, 4.0) * openL + 0.1; }
  if (pcr_dbg() > 1.5) { col = tot; }
  setAmbientFraction(amb * share, col);
  let nn = normalize(mix(nG, n, body * 0.2));
  var o = gOut(col, i.vel, normalize(nn + v * max(0.05 - dot(nn, v), 0.0)), rough, 1.0);
  o.normal.w = cls;
  return o;
}
${
  H.bake
    ? `
@vertex fn pcrBakeV(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
// Four samples of the ground's light under each chunk in view.
@fragment fn pcrBakeF(@builtin(position) pos: vec4f) -> PcrG {
  let tx = vec2i(pos.xy); let q = tx / 2; let slot = q.y * ${ATW} + q.x;
  var o: PcrG;
  if (slot >= i32(LIST[PCR_COUNT])) { return o; }
  let at = u32(slot) * 12u + u32((tx.x & 1) + (tx.y & 1) * 2) * 3u;
  let b = ${MESH_ROWS} + i32(LIST[slot]) * ${PER};
  let A = ex_pwcrumb_store(b);
  let r = A.z * ex_pwcrumb_data(0).z;
  let go = (vec2f(tx & vec2i(1)) * 2.0 - 1.0) * r * 0.6; let gp = A.xy + go;
  let wp = vec3f(gp.x, baseH(gp) + pcr_h(b, A.xy, go, A.z * ${SPAN.toFixed(2)}), gp.y);
  let cp = frame.viewProj * vec4f(wp, 1.0);
  let sp = (cp.xy / max(cp.w, 1e-3) * vec2f(0.5, -0.5) + 0.5) * frame.resolution.xy;
  o = pcr_ground(vec4f(floor(sp) + vec2f(tx & vec2i(1)) + 0.5, cp.z / max(cp.w, 1e-3), 1.0), wp);
  pcrW[at] = o.s; pcrW[at + 1u] = o.a; pcrW[at + 2u] = o.n;
  return o;
}`
    : ''
}
@fragment fn clodFs(i: CO) -> GOut {
  ${H.bake ? 'return pcr_fs(i);' : 'if (i.pcrB.w > 0.5) { return pcr_fs(i); }\n  return pcr_fs0(i);'}
}
`;
}

const V =
  /@vertex\s+fn\s+cv\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*CO/;
const S =
  /@vertex\s+fn\s+cvS\(\s*@builtin\(vertex_index\)\s*(\w+):\s*u32,\s*@builtin\(instance_index\)\s*(\w+):\s*u32\s*\)\s*->\s*@builtin\(position\)\s*vec4f/;
const F = /@fragment\s+fn\s+clodFs\(\s*(\w+):\s*CO\s*\)\s*->\s*GOut/;
const C = /struct CO\s*\{/;
const rename = (src) =>
  src
    .replace(V, 'fn pcr_cv0($1: u32, $2: u32) -> CO')
    .replace(S, 'fn pcr_cvS0($1: u32, $2: u32) -> vec4f')
    .replace(F, 'fn pcr_fs0($1: CO) -> GOut')
    .replace(C, 'struct CO { @location(7) pcrA: vec4f, @location(8) @interpolate(flat) pcrB: vec4f, ');
const NEED = [
  'var<storage, read> CL:',
  'var<storage, read> LIST:',
  'var<storage, read> MESH:',
  'const NSH = 10u;',
  'fn defH(',
];
const known = (src) =>
  NEED.every((s) => src.includes(s)) &&
  [V, S, F, C].every((r) => r.test(src)) &&
  !/@location\((7|8)\)/.test(src.slice(src.search(C), src.indexOf('}', src.search(C))));

export function wrapClods(src, log) {
  if (src.includes('fn pcr_vert(')) return src;
  const miss = [...NEED, 'fn sunVis(', 'fn optBrdf(', 'fn fmFill('].filter((s) => !src.includes(s));
  if (miss.length || !known(src)) {
    log.push('clods ' + miss.join(','));
    return src;
  }
  return 'diagnostic(off, derivative_uniformity);\n' + rename(src) + code(src, null);
}

const blank = (s) => s.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
const close = (s, o) => {
  let i = o + 1,
    d = 1;
  while (d && i < s.length) {
    const c = s.charCodeAt(i++);
    if (c === 123) d++;
    else if (c === 125) d--;
  }
  return d ? -1 : i;
};
function globals(src) {
  const s = blank(src);
  let top = '',
    d = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') {
      if (!d) top += '{';
      d++;
    } else if (c === '}') {
      d--;
      if (!d) top += '}\n';
    } else if (!d) top += c;
  }
  return new Set(
    [
      ...top.matchAll(
        /(?:^|[;}\n])\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:fn|struct|const|alias|override|var(?:<[^>]*>)?)\s+([A-Za-z_]\w*)/g,
      ),
    ].map((m) => m[1]),
  );
}

function openSun(all) {
  if (!all.includes('fn optBrdf(')) return null;
  const b = 'min(vec3f(0.6), optBrdf(vec3f(0.0, 1.0, 0.0), l, v, 0.0, 0.86)) * f0 * E';
  return ['fn pws_gain(', 'fn pws_farGain(', 'fn pws_farv(dist: f32) -> f32', 'fn ex_pwsoft_data('].every((q) =>
    all.includes(q),
  )
    ? `${b} * max(mix(pws_gain(), pws_farGain(), pws_farv(dist)) * ex_pwsoft_data(0).w, 0.5)`
    : b;
}

export function hostClods(surf, clod, log, bake = false) {
  const no = (w) => {
    log.push('host ' + w);
    return null;
  };
  if (!surf) return no('missing');
  const head = 'fn shade(i: VOut) -> GOut {',
    B = blank(surf),
    s0 = B.indexOf(head);
  if (s0 < 0 || B.indexOf(head, s0 + 1) >= 0) return no('shade');
  const e0 = close(B, s0 + head.length - 1);
  if (e0 < 0) return no('shade end');
  for (const n of [
    'fn displaced(p: vec2f, h: f32, spacing: f32) -> f32',
    'fn octDecode(',
    'fn hash33(',
    'fn hash13(',
    'fn staticVelocity(',
    'fn setAmbientFraction(',
    'fn gOut(',
    'fn baseH(',
    'fn defUV(',
    'fn ex_pwcrumb_store(',
    'fn ex_pwcrumb_data(',
  ])
    if (!B.includes(n)) return no(n);
  if (!/struct VOut\s*\{[^}]*\bpos: vec4f[^}]*\bwp: vec3f[^}]*\bgp: vec2f/.test(B)) return no('VOut');
  let body = surf.slice(s0, e0);
  if (bake)
    body = body.replace(
      'var dpx = dpdx(p); var dpy = dpdy(p); var dwx = dpdx(wp); var dwy = dpdy(wp);',
      `let pcrR = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x); let pcrD = -vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y); let pcrN = -max(v.y, pcrFoot);
  var dwx = (pcrR + v * (pcrR.y / pcrN)) * pxw; var dwy = (pcrD + v * (pcrD.y / pcrN)) * pxw; var dpx = dwx.xz; var dpy = dwy.xz;`,
    );
  const cm = /\b(?:let|var) col = sunL \+ amb([^;]*);/.exec(body),
    om = /\b(?:let|var) outer = [^;]*;/.exec(body);
  if (!cm || !om) return no('sum');
  body = body
    .replace(cm[0], () => `pcrS = sunL; pcrM = amb${cm[1]}; ${cm[0]}`)
    .replace(om[0], () => `${om[0]} pcrO = outer;`);
  let all = surf.slice(0, s0) + body + surf.slice(e0);
  all = all.replace(
    /@group\(3\)\s*@binding\(0\)\s*var<storage,\s*read>\s*(\w+)\s*:\s*array<(\w+)>\s*;/,
    'var<private> $1: array<$2, 1>;',
  );
  if (/@group\(3\)/.test(all)) return no('group 3');
  for (let m; (m = /@(vertex|fragment|compute)\b[^{]*\{/.exec(blank(all)));) {
    const e = close(blank(all), m.index + m[0].length - 1);
    if (e < 0) return no('entry');
    all = all.slice(0, m.index) + all.slice(e);
  }
  const G = globals(all);
  for (const n of ['CL', 'LIST', 'MESH', 'CO', 'cv', 'cvS', 'clodFs', 'pcrS']) if (G.has(n)) return no('clash ' + n);
  const own =
    (bake
      ? `@group(3) @binding(0) var<storage, read> LIST: array<u32>;
@group(3) @binding(1) var<storage, read_write> pcrW: array<vec4f>;
@group(3) @binding(2) var<storage, read> pcrL: array<vec4f>;
const PCR_COUNT = ${MAXC}u; const PCR_SPLIT = ${MAXC + 1}u;
`
      : `@group(3) @binding(0) var<storage, read> CL: array<vec4f>;
@group(3) @binding(1) var<storage, read> LIST: array<u32>;
@group(3) @binding(2) var<storage, read> MESH: array<vec4f>;
`) +
    `
struct CO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) lp: vec3f, @location(3) vel: vec2f, @location(4) @interpolate(flat) info: vec4f, @location(5) cav: f32, @location(6) @interpolate(flat) ctr: vec4f, @location(7) pcrA: vec4f, @location(8) @interpolate(flat) pcrB: vec4f${bake ? ', @location(9) pcrS4: vec4f, @location(10) pcrM4: vec4f' : ''} };
fn pcr_cv0(vi: u32, ii: u32) -> CO { var o: CO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
fn pcr_cvS0(vi: u32, ii: u32) -> vec4f { return vec4f(2.0, 2.0, 2.0, 1.0); }
fn pcr_fs0(i: CO) -> GOut { var o: GOut; return o; }
`;
  const pre = /diagnostic\(off,\s*derivative_uniformity\)/.test(all) ? '' : 'diagnostic(off, derivative_uniformity);\n';
  return (
    pre +
    all +
    '\nvar<private> pcrS: vec3f; var<private> pcrM: vec3f; var<private> pcrO: f32 = 1.0; var<private> pcrFoot: f32 = 0.06;\n' +
    own +
    code(all, { bake, touch: all.includes('var<private> pcrNoTouch'), open: openSun(all) })
  );
}
