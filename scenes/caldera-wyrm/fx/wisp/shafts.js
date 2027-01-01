export const SHAFTS = {
  wpRay: 1.0,
  wpRayGain: 0.15,
  wpRayTau: 1.0,
  wpRayAdapt: 0.8,
  wpRayBody: 4.0,
  wpRayGapR: 1.4,
  wpRayGapLo: 0.4,
  wpRayGapHi: 0.8,
  wpRayNeck: 0.5,
  wpRayFrom: 80,
  wpRayTo: 1000,
  wpRaySep: 1.2,
  wpRayMin: 0.025,
  wpRayFull: 0.16,
  wpRayUneven: 0.7,
  wpRayWidth: 1.0,
  wpRayOwn: 0.25,
  wpRayExit: 1.2,
  wpRaySpread: 0.7,
  wpRayLen: 6,
  wpRayLenMax: 1500,
  wpRayFall: 1.7,
  wpRayBack: 0.4,
  wpRayG: 0.55,
  wpRayFlat: 0.3,
  wpRayKnee: 1.3,
  wpRayToe: 0.1,
  wpRayGrey: 0.0,
  wpRayWarm: 0.15,
  wpRayFine: 1.0,
  wpRayHot: 0.4,
  wpRayFar: 0.75,
  wpRayHaze: 0.2,
  wpRayClear: 160,
  wpRayNear: 150,
  wpRayCull: 0.5,
  wpRaySteps: 28,
};

const KEYS = Object.keys(SHAFTS);
const NK = Math.ceil(KEYS.length / 4);
const MW = 96,
  MH = 192,
  XW = 2.2,
  VW = 384,
  VH = 216,
  NSL = 12;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((x) => x / l);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lit = (x) => (+x).toExponential(6);
const v3 = (a) => `vec3f(${lit(a[0])}, ${lit(a[1])}, ${lit(a[2])})`;

const HEAD = /* wgsl */ `
struct wpr_U { fr: vec4f, d0: vec4f, d1: vec4f, k: array<vec4f, ${NK}>, sl: array<vec4f, ${NSL * 2}> };
@in uniform wpr_u: wpr_U;
${KEYS.map((k, i) => `fn wpr_${k.slice(5) || 'On'}() -> f32 { return wpr_u.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
`;

function passes(M) {
  const G =
    HEAD +
    /* wgsl */ `
const wpr_O = ${v3(M.o)}; const wpr_X = ${v3(M.X)}; const wpr_Y = ${v3(M.Y)}; const wpr_S = ${v3(M.S)};
const wpr_M = vec2f(${MW}.0, ${MH}.0);
const wpr_Y0 = ${lit(M.y0)}; const wpr_YA = ${lit(M.ya)}; const wpr_YL = ${lit(M.yl)};

fn wpr_v(y: f32) -> f32 { return log(max(y - wpr_Y0 + wpr_YA, 1.0) / wpr_YA) / wpr_YL; }
fn wpr_y(v: f32) -> f32 { return wpr_Y0 + wpr_YA * (exp(v * wpr_YL) - 1.0); }

fn wpr_rows() -> f32 { return ${MH}.0 / wpr_YL * ${lit(M.slope)}; }
fn wpr_from(q: vec3f) -> vec3f { return wpr_O + wpr_X * q.x + wpr_Y * q.y + wpr_S * q.z; }
fn wpr_to(p: vec3f) -> vec3f { let d = p - wpr_O; return vec3f(dot(d, wpr_X), dot(d, wpr_Y), dot(d, wpr_S)); }
fn wpr_len(r: f32) -> f32 { return min(wpr_Len() * r, wpr_LenMax()); }
`;
  const ROW = `@in tex wpr_ax;
fn wpr_row(v: f32) -> vec4f { return textureSampleLevel(wpr_ax, sLin, vec2f(0.25, v), 0.0); }
fn wpr_ext(y: i32) -> vec4f { return textureLoad(wpr_ax, vec2i(1, y), 0); }
`;
  const K2 =
    '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {\n  if any(vec2f(id.xy) >= wpr_M) { return; }\n  let uv = (vec2f(id.xy) + 0.5) / wpr_M; let A = textureLoad(wpr_ax, vec2i(0, i32(id.y)), 0);';
  const TRACE =
    ROW +
    M.sig +
    /* wgsl */ `
@out tex wpr_o: rgba16float;
${K2}
  let X = wpr_ext(i32(id.y));
  let xy = vec2f(A.x + (uv.x * 2.0 - 1.0) * X.x, wpr_y(uv.y));
  let ext = X.y; let n = 48; let st = 2.0 * ext / f32(n);
  var od = 0.0; var zw = 0.0; var zq = 0.0; var ws = 0.0;
  for (var i = 0; i < n; i++) {
    let z = ext - (f32(i) + 0.5) * st;
    let e = max(wpr_sig(wpr_from(vec3f(xy, A.y + z))), 0.0) * st;
    od += e; zw += e * z; zq += e * z * z; ws += e;
  }
  let zm = zw / max(ws, 1e-6);
  textureStore(wpr_o, id.xy, vec4f(min(od, 200.0), select(0.0, zm, ws > 1e-3), min(sqrt(max(zq / max(ws, 1e-6) - zm * zm, 0.0)), A.z * 2.0), 0));
}`;
  const BODY = /* wgsl */ `
@in tex wpr_m; @in tex wpr_ax; @out tex wpr_o: rgba16float;
var<workgroup> mass: array<f32, ${MH}>;
var<workgroup> peak: array<f32, ${MH}>;
@compute @workgroup_size(${MH}) fn main(@builtin(local_invocation_index) li: u32) {
  var mx = 0.0; var sm = 0.0;
  for (var i = 0; i < ${MW}; i++) {
    let v = textureLoad(wpr_m, vec2i(i, i32(li)), 0).x; mx = max(mx, v); sm += min(v, 60.0);
  }
  mass[li] = sm * (2.0 * textureLoad(wpr_ax, vec2i(1, i32(li)), 0).x / textureLoad(wpr_ax, vec2i(0, i32(li)), 0).z / ${MW}.0);
  peak[li] = mx;
  workgroupBarrier();
  let i = i32(li); let rr = wpr_rows();
  let R = i32(clamp(rr * 1.5, 4.0, 60.0));
  var top = 0.0; var sum = 0.0; var n = 0.0;
  for (var j = -60; j <= 60; j++) {
    let k = i + j; if abs(j) > R || k < 0 || k >= ${MH} { continue; } top = max(top, peak[k]); sum += peak[k]; n += 1.0;
  }
  let body = mix(sum / n, top, 0.4);
  let k = pow(clamp(wpr_Body() / max(body, 1e-3), 0.05, 6.0), wpr_Adapt());
  var here = 0.0; for (var j = -2; j <= 2; j++) { here += mass[clamp(i + j, 0, ${MH - 1})] / 5.0; }
  let G = i32(clamp(rr * wpr_GapR() * 1.3, 4.0, 60.0));
  var up = 0.0; var dn = 0.0;
  for (var j = 2; j <= 60; j++) {
    if j > G { break; }
    let f = 1.0 - 0.6 * smoothstep(0.3, 1.0, f32(j) / f32(G));
    if i + j < ${MH} { up = max(up, mass[i + j] * f); }
    if i - j >= 0 { dn = max(dn, mass[i - j] * f); }
  }
  let wall = min(up, dn);
  let neck = sat(1.0 - here / max(wall, 1e-3));

  textureStore(wpr_o, vec2i(0, i), vec4f(k * wpr_Tau(), neck, smoothstep(0.15, 0.6, body) * smoothstep(0.2, 0.8, wall * k), wall));
}`;
  const GAP =
    ROW +
    /* wgsl */ `
@in tex wpr_m; @in tex wpr_k; @out tex wpr_o: rgba16float;

fn wpr_wall(uv: vec2f, d: vec2f) -> vec2f {
  var o = vec2f(0);
  for (var j = 0; j < 7; j++) {
    let f = 0.2 + 0.17 * f32(j);
    let s = textureSampleLevel(wpr_m, sLin, uv + d * f, 0.0);
    let a = s.x * (1.0 - 0.08 * f32(j));
    if a > o.x { o = vec2f(a, s.y); }
  }
  return o;
}
${K2}
  let Kb = textureLoad(wpr_k, vec2i(0, i32(id.y)), 0);
  let px = vec2f(0.5 * A.z / wpr_ext(i32(id.y)).x, wpr_rows() / ${MH}.0);

  let e1 = px * 0.08;
  let m = 0.25 * (textureSampleLevel(wpr_m, sLin, uv + e1, 0.0) + textureSampleLevel(wpr_m, sLin, uv - e1, 0.0) + textureSampleLevel(wpr_m, sLin, uv + vec2f(e1.x, -e1.y), 0.0) + textureSampleLevel(wpr_m, sLin, uv + vec2f(-e1.x, e1.y), 0.0));
  let T = exp(-m.x * Kb.x);
  let R = px * wpr_GapR();

  let u0 = wpr_wall(uv, vec2f(0, R.y)); let u1 = wpr_wall(uv, vec2f(0.45 * R.x, 0.9 * R.y));
  let u2 = wpr_wall(uv, vec2f(-0.45 * R.x, 0.9 * R.y));
  let d0 = wpr_wall(uv, vec2f(0, -R.y)); let d1 = wpr_wall(uv, vec2f(0.45 * R.x, -0.9 * R.y));
  let d2 = wpr_wall(uv, vec2f(-0.45 * R.x, -0.9 * R.y));
  let up = 0.5 * u0.x + 0.25 * (u1.x + u2.x); let dn = 0.5 * d0.x + 0.25 * (d1.x + d2.x);
  let wall = min(up, dn);
  let enc = 1.0 - exp(-wall * Kb.x * 1.5);
  let gap = smoothstep(wpr_GapLo(), wpr_GapHi(), enc);

  let thin = sat(1.0 - m.x / max(wall, 1e-3));
  let clear = T * smoothstep(0.4, 0.85, thin);

  let neck = smoothstep(0.25, 0.75, thin) * mix(0.5, 1.0, smoothstep(0.05, 0.35, Kb.y)) * wpr_Neck();
  let l = max(clear, neck);

  let hk = smoothstep(wpr_From() * 0.2, wpr_From() * 0.6, A.w) * (1.0 - smoothstep(wpr_To() * 1.05, wpr_To() * 1.25, A.w));
  let edge = 1.0 - smoothstep(0.8, 1.0, abs(uv.x * 2.0 - 1.0));
  let z = (u0.y * u0.x + d0.y * d0.x + 0.5 * (u1.y * u1.x + u2.y * u2.x + d1.y * d1.x + d2.y * d2.x)) / max(u0.x + d0.x + 0.5 * (u1.x + u2.x + d1.x + d2.x), 1e-4);
  textureStore(wpr_o, id.xy, vec4f(sat(l) * gap * hk * edge * Kb.z, z, T, enc));
}`;
  const ROWS =
    ROW +
    /* wgsl */ `
@in tex wpr_g; @out tex wpr_o: rgba16float;
var<workgroup> own4: array<vec4f, ${MH}>;
@compute @workgroup_size(${MH}) fn main(@builtin(local_invocation_index) li: u32) {
  let A = textureLoad(wpr_ax, vec2i(0, i32(li)), 0); let X = wpr_ext(i32(li));
  let cw = 2.0 * X.x / A.z / ${MW}.0;
  var s = 0.0; var sx = 0.0; var sz = 0.0;
  for (var i = 0; i < ${MW}; i++) {
    let a = textureLoad(wpr_g, vec2i(i, i32(li)), 0);
    let w = a.x * cw; s += w; sx += w * (A.x + ((f32(i) + 0.5) / ${MW}.0 * 2.0 - 1.0) * X.x); sz += w * (A.y + a.y);
  }
  own4[li] = vec4f(s, sx, sz, 0);
  workgroupBarrier();
  let R = i32(clamp(wpr_rows() * 0.4, 3.0, 14.0));
  var g = vec3f(0);
  for (var j = -14; j <= 14; j++) {
    if abs(j) > R { continue; }
    let q = f32(j) / f32(R); g += own4[clamp(i32(li) + j, 0, ${MH - 1})].xyz * exp(-q * q * 2.0);
  }

  let iw = 1.0 / max(g.x, 1e-6);
  textureStore(wpr_o, vec2i(0, i32(li)), vec4f(s, g.x / wpr_rows(), select(A.x, g.y * iw, g.x > 1e-4), select(A.y, g.z * iw, g.x > 1e-4)));
}`;
  const PICK =
    ROW +
    /* wgsl */ `
@in tex wpr_r; @out tex wpr_o: rgba16float; @out tex wpr_o2: rgba16float;
var<workgroup> s: array<f32, ${MH}>;
var<workgroup> zz: array<vec2f, ${MH}>;
var<workgroup> win: array<f32, ${MH}>;
var<workgroup> str: array<f32, ${MH}>;
@compute @workgroup_size(${MH}) fn main(@builtin(local_invocation_index) li: u32) {
  let i = i32(li);
  let row = textureLoad(wpr_r, vec2i(0, i), 0);
  s[li] = row.y; zz[li] = row.zw;
  workgroupBarrier();
  let me = s[li];
  let rr = wpr_rows();
  let near = rr * 0.4; let hh = textureLoad(wpr_ax, vec2i(0, i), 0).w;
  let far = max(rr * wpr_Sep() * mix(0.85, 1.25, smoothstep(150.0, 450.0, hh)), near * 1.6);
  var top = me; var loc = me;
  for (var j = -64; j <= 64; j++) {
    let d = abs(f32(j)); let k = i + j;
    if d > far * 2.2 || k < 0 || k >= ${MH} { continue; }
    let o = s[k];
    top = max(top, o * (1.0 - smoothstep(far * 0.7, far * 1.8, d)));
    if d <= near * 1.4 { loc = max(loc, o * (1.0 - 0.5 * smoothstep(near * 0.6, near * 1.4, d))); }
  }
  win[li] = pow(me / max(loc, 1e-5), 20.0) * step(1e-4, me);
  workgroupBarrier();

  var comp = 0.0;
  if win[li] > 0.01 {
    for (var j = -64; j <= 64; j++) {
      let d = abs(f32(j)); let k = i + j;
      if d < near || d > far * 1.5 || k < 0 || k >= ${MH} || win[k] < 0.02 { continue; }
      var nrm = 0.0;
      for (var m = -12; m <= 12; m++) {
        nrm += win[clamp(k + m, 0, ${MH - 1})] * (1.0 - smoothstep(6.0, 12.0, abs(f32(m))));
      }
      let w = smoothstep(near, near * 1.6, d) * (1.0 - smoothstep(far * 0.6, far * 1.5, d)) * win[k] / max(nrm, 1.0);
      let q = min(s[k] / max(me, 1e-5), 3.0); let q2 = q * q;
      comp += w * q2 * q2 * 2.0;
    }
  }

  let fl = clamp(top, wpr_Full() * 0.6, max(wpr_Full(), wpr_Min() + 1e-3));
  let full = smoothstep(wpr_Min(), max(fl * 1.5, wpr_Min() + 1e-3), me) * mix(0.75, 1.0, sat(top / max(wpr_Full(), 1e-3)));
  let hk = smoothstep(wpr_From() * 0.7, wpr_From() * 1.5, hh) * (1.0 - smoothstep(wpr_To() * 0.75, wpr_To() * 1.05, hh));
  str[li] = hk * full * mix(1.0, 0.25 + 0.75 * sat(me / max(top, 1e-5)), wpr_Uneven()) / (1.0 + comp * comp * 0.8);
  workgroupBarrier();
  var p0 = 0.0; var p1 = 0.0; var z = vec2f(0); var zw = 0.0; var mid = 0.0; var own = 0.0; var mw = 0.0;
  let R = i32(clamp(rr * 0.9, 4.0, 28.0));
  for (var j = -28; j <= 28; j++) {
    let k = i + j; if abs(j) > R || k < 0 || k >= ${MH} { continue; }
    let wk = win[k]; if wk < 0.01 || str[k] < 1e-3 { continue; }

    var nrm = 0.0;
    for (var m = -12; m <= 12; m++) { nrm += win[clamp(k + m, 0, ${MH - 1})] * (1.0 - smoothstep(6.0, 12.0, abs(f32(m)))); }
    let w = wk / max(nrm, 1.0);
    let hw = rr * mix(0.17, 0.3, sat(sqrt(s[k] / max(wpr_Full() * 2.5, 1e-3)))) * wpr_Width();
    let q = f32(j) / hw; let qf = q / (1.0 + wpr_Spread());
    let lim = 1.0 - smoothstep(0.7, 1.0, abs(f32(j)) / f32(R));

    let q4 = q * q * q * q; let f4 = qf * qf * qf * qf;
    let a = (exp(-q4 * q * q * 0.7) * 0.8 + exp(-q * q * 1.0) * 0.2) * lim;
    let b = (exp(-f4 * 0.8) * 0.7 + exp(-qf * qf * 1.0) * 0.3) * lim / (1.0 + 0.3 * wpr_Spread());
    let g = w * str[k];
    p0 += a * g; p1 += b * g;
    let e = (a + b + 0.02 * lim) * g;
    z += zz[k] * e; zw += e; own += s[k] * e;

    let em = (exp(-q * q * 2.0) + 1e-4 * lim) * g; let e2 = em * em * em;
    mid += f32(k) * e2; mw += e2;
  }
  let iw = 1.0 / max(zw, 1e-6);

  let mine = sat(me / max(own * iw, 1e-4));
  p0 *= mix(1.0, mine * 1.05, wpr_Own());

  let imw = 1.0 / max(mw, 1e-12);
  let off = select(0.0, (f32(i) - mid * imw) / rr, mw > 1e-12);

  let det = clamp(row.x / max(me * rr * 0.8, 1e-4), 0.0, 2.0);
  let A = textureLoad(wpr_ax, vec2i(0, i), 0);
  let gain = mix(1.0, wpr_Far(), smoothstep(120.0, 350.0, A.w));
  let c = select(A.xy, z * iw, zw > 1e-6);
  textureStore(wpr_o, vec2i(0, i), vec4f(p0 * gain, p1 * gain, c.y - wpr_Exit() * A.z, c.x));
  textureStore(wpr_o2, vec2i(0, i), vec4f(off, det, 0, 0));
}`;
  const MARCH =
    ROW +
    /* wgsl */ `
@in tex wpr_b; @in tex wpr_b2; @in texD wpr_d;

fn wpr_h1(n: f32) -> f32 { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
fn wpr_n1(x: f32) -> f32 {
  let i = floor(x); let f = x - i; return mix(wpr_h1(i), wpr_h1(i + 1.0), f * f * (3.0 - 2.0 * f));
}
fn wpr_streak(x: f32, seed: f32, fine: f32) -> f32 {
  let u = x * 9.0 + seed;
  let a = wpr_n1(u) - 0.5; let b = wpr_n1(u * 2.3 + 17.0) - 0.5;
  return clamp((a * 1.5 + b * 0.9 * fine) * 1.6, -1.0, 1.0);
}
@out tex wpr_o: rgba16float; @out tex wpr_oz: rgba16float;
fn wpr_box(qo: vec3f, inv: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let ta = (lo - qo) * inv; let tb = (hi - qo) * inv;
  let a = min(ta, tb); let b = max(ta, tb);
  return vec2f(max(max(a.x, a.y), a.z), min(min(b.x, b.y), b.z));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(wpr_o); if any(id.xy >= D) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(D);
  let ro = F.eye.xyz; let rd = viewRay(uv);
  let DD = vec2f(textureDimensions(wpr_d)); let fp = DD / vec2f(D); let mx = vec2i(DD) - 1; let b0 = vec2f(id.xy) * fp;
  var zn = 0.0; var zf = 1e9;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i & 1), f32(i >> 1)) * 0.5 + 0.25; let z = textureLoad(wpr_d, min(vec2i(b0 + o * fp), mx), 0);
    zn = max(zn, z); zf = min(zf, z);
  }
  let zd = select(zf, zn, ((id.x + id.y) & 1u) == 0u);
  let zl = select(min(linZ(zd), 30000.0), 30000.0, zd <= 0.0);
  let far = zl / dot(rd, F.fwd.xyz);
  var seg = vec4f(0); var info = vec4f(0, 0.001, 0, zl / 1000.0);
  let qo = wpr_to(ro); let qd = vec3f(dot(rd, wpr_X), dot(rd, wpr_Y), dot(rd, wpr_S));
  let inv = 1.0 / select(qd, vec3f(1e-6), abs(qd) < vec3f(1e-6));
  let nr = wpr_Near(); let clr = max(wpr_Clear(), 1.0);

  var t0 = 1e9; var t1 = -1.0;
  for (var i = 0; i < ${NSL}; i++) {
    let sp = wpr_box(qo, inv, wpr_u.sl[i * 2].xyz, wpr_u.sl[i * 2 + 1].xyz);
    if sp.y > max(sp.x, 0.0) { t0 = min(t0, sp.x); t1 = max(t1, sp.y); }
  }
  t0 = max(t0, nr * 0.5); t1 = min(t1, far);
  if t1 > t0 {

    var a0 = 1e9; var a1 = -1.0;
    let cs = (t1 - t0) / 16.0;
    for (var i = 0; i < 16; i++) {
      let t = t0 + (f32(i) + 0.5) * cs; let q = qo + qd * t;
      let v = clamp(wpr_v(q.y), 0.0, 1.0);
      let b = textureSampleLevel(wpr_b, sLin, vec2f(0.5, v), 0.0); let R = wpr_row(v).z;
      let reach = abs(qd.x) * cs + R * 1.2;
      let al = b.z - q.z;
      if abs(q.x - b.w) < reach && al > -R * 1.5 - cs && al < wpr_len(R) + cs { a0 = min(a0, t - cs); a1 = max(a1, t + cs); }
    }
    t0 = max(t0, a0); t1 = min(t1, a1);
  }
  if t1 > t0 {
    let n = clamp(i32(wpr_Steps()), 4, 48);
    let st = (t1 - t0) / f32(n);
    let jit = fract(ign(vec2f(id.xy)) + wpr_u.fr.y);
    var ls: array<f32, 48>;
    var i0 = 99; var i1 = -1;
    for (var i = 0; i < 48; i++) {
      if i >= n { break; }
      ls[i] = 0.0;
      let t = t0 + (f32(i) + jit) * st;
      let q = qo + qd * t;
      let v = wpr_v(q.y);
      if v <= 0.0 || v >= 1.0 { continue; }
      let b = textureSampleLevel(wpr_b, sLin, vec2f(0.5, v), 0.0);
      if b.x + b.y < 1e-3 { continue; }
      let R = wpr_row(v).z;
      let al = b.z - q.z; let len = wpr_len(R); let back = wpr_Back() * R + 1.0;
      if al < -back || al > len { continue; }
      let s = max(al, 0.0) / len;
      let hw = R * 0.4 * (1.0 + wpr_Spread() * s);
      let e = (q.x - b.w) / hw;
      if abs(e) > 2.2 { continue; }
      let env = smoothstep(-back, back, al) * exp(-s * wpr_Fall()) * (1.0 - smoothstep(0.6, 1.0, s));

      var l = mix(b.x, b.y, smoothstep(0.0, 0.8, s)) * env * exp(-e * e) * 0.5642 / hw * st;
      if wpr_Fine() > 0.0 {

        let tm = clamp((b.w - q.x) / select(qd.x, 1e-3, abs(qd.x) < 1e-3), -3.0 * hw, 3.0 * hw);
        let vm = clamp(wpr_v(q.y + qd.y * tm * smoothstep(0.1, 0.4, abs(qd.x))), 0.0, 1.0);
        let b2 = textureSampleLevel(wpr_b2, sLin, vec2f(0.5, vm), 0.0);
        let soft = smoothstep(0.2, 1.0, s);

        let seed = (vm * ${MH}.0 / wpr_rows() - b2.x) * 1.5;
        let x = b2.x / (1.0 + wpr_Spread() * s);

        let px = t * 2.0 * length(F.up.xyz) / f32(D.y) / R;
        let fine = (1.0 - soft) * (1.0 - smoothstep(0.012, 0.03, px));
        let sk = wpr_streak(x, seed, fine);
        let amt = wpr_Fine() * (1.0 - 0.4 * soft) * (1.0 - smoothstep(0.03, 0.07, px));

        let die = exp(-s * 1.5 * amt * max(-sk + 0.3, 0.0));
        l *= max(1.0 + amt * sk, 0.0) * die * mix(1.0, 0.6 + 0.4 * b2.y, amt * 0.6);
      }
      let p = ro + rd * t;
      l *= smoothstep(nr * 0.5, nr * 1.5, t) * smoothstep(clr * 0.5, clr * 1.5, min(distance(p, wpr_u.d0.xyz), distance(p, wpr_u.d1.xyz)));
      if wpr_Haze() > 0.0 && l > 1e-4 {
        let nz = textureSampleLevel(tNoise3, sRep, p / 1400.0 + vec3f(wpr_u.fr.z * 0.004, 0.0, wpr_u.fr.z * 0.003), 0.0).w;
        l *= max(1.0 + (nz - 0.5) * 2.0 * wpr_Haze(), 0.0);
      }
      ls[i] = l;
      if l > 1e-5 { i0 = min(i0, i); i1 = i; }
    }
    if i1 >= i0 {
      let cnt = f32(i1 - i0 + 1);
      for (var i = 0; i < 48; i++) {
        if i < i0 || i > i1 { continue; }
        let x = clamp((f32(i - i0) + 0.5) / cnt * 4.0 - 0.5, 0.0, 3.0); let j = min(i32(x), 2); let f = x - f32(j);
        seg[j] += ls[i] * (1.0 - f); seg[j + 1] += ls[i] * f;
      }
      info.x = (t0 + f32(i0) * st) / 1000.0; info.y = cnt * st / 1000.0;
    }
  }
  textureStore(wpr_o, id.xy, seg);
  textureStore(wpr_oz, id.xy, info);
}`;
  return [TRACE, BODY, GAP, ROWS, PICK, MARCH].map((s) => G + s);
}

const baked = {};

export function shaftsWGSL(K) {
  if (typeof K === 'function')
    for (const k of KEYS) {
      try {
        const v = parseFloat(String(K(k)).replace(/^\s*(f32)?\(/, ''));
        if (Number.isFinite(v) && /^\s*(f32)?\(?\s*-?[0-9.eE+-]+\s*\)?\s*$/.test(String(K(k)))) baked[k] = v;
      } catch {}
    }
  return (
    HEAD +
    /* wgsl */ `
@in tex wpr_i; @in tex wpr_iz;
fn wpr_hg(mu: f32, g: f32) -> f32 {
  let d = max(1.0 + g * g - 2.0 * g * mu, 1e-3); return (1.0 - g * g) / (d * sqrt(d));
}

fn wp_shafts(ro: vec3f, rd: vec3f, t0: f32, t1: f32, jit: f32) -> vec4f {
  if wpr_u.fr.x < 0.5 || t1 <= t0 { return vec4f(0, 0, 0, t0); }
  let zf = dot(rd, F.fwd.xyz); if zf <= 1e-3 { return vec4f(0, 0, 0, t0); }
  let ndc = vec2f(dot(rd, F.right.xyz) / dot(F.right.xyz, F.right.xyz), dot(rd, F.up.xyz) / dot(F.up.xyz, F.up.xyz)) / zf;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let D = vec2i(textureDimensions(wpr_i));
  let st = uv * vec2f(D) - 0.5; let b = vec2i(floor(st + 0.5));
  let a0 = t0 / 1000.0; let a1 = min(t1, 60000.0) / 1000.0;
  var acc = 0.0; var all = 0.0; var ws = 0.0; var tm = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let qq = b + vec2i(i, j); let q = clamp(qq, vec2i(0), D - 1);
    let d = vec2f(qq) - st; let g = max(1.0 - dot(d, d) / 1.8, 0.0);
    if g <= 0.0 { continue; }
    let inf = textureLoad(wpr_iz, q, 0);
    let s = textureLoad(wpr_i, q, 0);

    let e = inf.w / zf; let dz = max(a1 - e, 0.0) / (0.1 * e + 0.01);
    let w = g * (1.0 / (1.0 + dz * dz) + 0.01);
    let inv = 4.0 / max(inf.y, 1e-5);
    let o4 = vec4f(0, 1, 2, 3);
    let f0 = clamp(vec4f((a0 - inf.x) * inv) - o4, vec4f(0), vec4f(1));
    let f1 = clamp(vec4f((a1 - inf.x) * inv) - o4, vec4f(0), vec4f(1));
    let part = s * (f1 - f0);
    let v = part.x + part.y + part.z + part.w;
    acc += v * w; all += (s.x + s.y + s.z + s.w) * w; ws += w;
    tm += dot(part, inf.x + (o4 + 0.5) / inv) * w;
  } }
  if acc <= 1e-6 { return vec4f(0, 0, 0, clamp(0.5 * (t0 + min(t1, t0 + 4000.0)), t0, t1)); }
  let share = acc / max(all, 1e-8);

  let along = abs(dot(rd, SUN));
  let I = all / ws * mix(1.0, sqrt(max(1.0 - along * along, 0.1)) / 0.7, smoothstep(0.7, 0.95, along));
  let dist = clamp(tm / acc * 1000.0, t0, t1);
  let mu = dot(rd, SUN);
  let g = wpr_G();
  let ph = mix(min(wpr_hg(min(mu, 0.7), g) / wpr_hg(0.5, g), 2.0), 1.0, wpr_Flat());

  let x0 = I * ph; let x = x0 * x0 / (x0 + wpr_Toe() + 1e-6);
  let kn = max(wpr_Knee(), 1e-3);
  let y = kn * x / (kn + x) ;
  let sl = max(luma(SUNC), 1e-4);
  var sun = mix(SUNC, vec3f(sl), wpr_Grey()) * vec3f(1.0, 1.0 + 0.1 * wpr_Warm(), max(1.0 - wpr_Warm(), 0.0));
  sun *= sl / max(luma(sun), 1e-4);
  let c = mix(sun, vec3f(1.0, 0.9, 0.72) / 0.908 * sl, wpr_Hot() * sat(x / (kn + x)));
  return vec4f(c * (y * share * wpr_Gain() * wpr_On() * wpr_u.fr.w), dist);
}
`
  );
}

const hostCode = (W) => {
  for (const k of ['common', 'wgsl', 'code', 'src', 'commonWGSL', 'sigWGSL', 'shader', 'media', 'medium', 'lib']) {
    let v = W[k] ?? W.G?.[k];
    if (typeof v === 'function') {
      try {
        v = v(W.K);
      } catch {
        v = null;
      }
    }
    if (typeof v === 'string' && /fn\s+wp_sig\s*\(/.test(v)) return v;
  }
  for (const o of [W, W.G || {}])
    for (const k of Object.keys(o)) if (typeof o[k] === 'string' && /fn\s+wp_sig\s*\(/.test(o[k])) return o[k];
  return null;
};

export async function shaftsAttach(E, W) {
  const g = E.g,
    dev = E.device,
    G = W.G || {};
  const own = { ...SHAFTS };
  const set = new Set();
  const live = () => (W.K && typeof W.K === 'object' ? W.K : null);
  const val = (k) => {
    const v = live()?.[k];
    return typeof v === 'number' ? v : set.has(k) ? own[k] : (baked[k] ?? own[k]);
  };
  const SL = 12 + NK * 4,
    NU = SL + NSL * 8,
    ua = new Float32Array(NU),
    U = g.ubo(NU * 4);
  const vi = g.tex(VW, VH, 'rgba16float'),
    vz = g.tex(VW, VH, 'rgba16float');
  const bind = { wpr_u: U, wpr_i: vi, wpr_iz: vz };
  Object.assign(g.named, bind);
  dev.queue.writeBuffer(U, 0, ua);
  const api = {
    run() {},
    bind,
    on: true,
    set(o) {
      for (const k in o)
        if (k in SHAFTS) {
          own[k] = +o[k];
          set.add(k);
          if (live()) live()[k] = +o[k];
        }
    },
    ua,
  };
  W.shafts = api;
  const code = hostCode(W);
  if (!code) {
    console.warn('shafts: no WGSL with wp_sig on W (expected W.common); shafts are off');
    return api;
  }
  const S = norm(G.sun || E.lightConfig.sun),
    o = [...(G.vent || E.W.vent)].slice(0, 3);
  const X = norm(cross(Math.abs(S[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0], S)),
    Y = cross(S, X);
  const raw = (h) => {
    if (typeof G.axis !== 'function') return [o[0], o[1] + h, o[2], 30 + 0.27 * h];
    const a = G.axis(h);
    return a.length >= 4
      ? [a[0], a[1], a[2], a[3]]
      : [...(a.c || a.center || a.centre || a.p || a.pos), a.r ?? a.radius ?? a.w];
  };
  const a0 = raw(0),
    rel = Math.hypot(a0[0] - o[0], a0[1] - o[1], a0[2] - o[2]) > 100 && Math.hypot(a0[0], a0[1], a0[2]) < 100;
  const axis = (h) => {
    const a = raw(h);
    return rel ? [a[0] + o[0], a[1] + o[1], a[2] + o[2], a[3]] : a;
  };
  const path = [];
  const add = (p, R) => {
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    path.push({ x: dot(d, X), y: dot(d, Y), z: dot(d, S), R: Math.max(R, 15), h: d[1], p });
  };
  const top = val('wpRayTo');
  let q0 = null;
  try {
    if (typeof G.at === 'function' && typeof G.toW === 'function' && G.P?.life) q0 = G.at(G.P.life * 0.1);
  } catch {}
  if (q0 && [q0.x, q0.y, q0.s, q0.R].every(Number.isFinite)) {
    for (let i = 0; i <= 240; i++) {
      const q = G.at((G.P.life * i) / 240);
      if (i > 8 && (q.y > top * 1.3 || q.s > top * 2.6)) break;
      add(G.toW([q.x, q.y, 0]), q.R);
    }
  } else {
    const hTop = Math.min(top * 1.25, G.max && G.max[1] - o[1] > 300 ? G.max[1] - o[1] : 1e9);
    for (let i = 0; i <= 200; i++) {
      const a = axis((hTop * i) / 200);
      add(a, a[3]);
    }
  }
  const y0 = path[0].y,
    y1 = Math.max(...path.map((q) => q.y + q.R * 0.5), y0 + 200);
  const r0 = path[0].R,
    r1 = path[path.length - 1].R;
  const slope = Math.min(0.5, Math.max(0.12, (r1 - r0) / Math.max(y1 - y0, 1)));
  const ya = Math.max(r0, 30) / slope,
    yl = Math.log((y1 - y0 + ya) / ya);
  const yOf = (v) => y0 + ya * (Math.exp(v * yl) - 1);
  const rows = new Float32Array(MH * 4),
    tab = new Float32Array(MH * 8);
  for (let j = 0; j < MH; j++) {
    const y = yOf((j + 0.5) / MH);
    let ws = 0,
      R = 0,
      h = 0,
      xl = 1e9,
      xh = -1e9,
      zl = 1e9,
      zh = -1e9;
    for (const q of path) {
      const d = (y - q.y) / q.R;
      if (Math.abs(d) > 2) continue;
      const w = Math.exp(-d * d * 2) + 1e-4,
        e = Math.sqrt(Math.max(4 - d * d, 0)) * q.R * (XW / 2);
      ws += w;
      R += w * q.R;
      h += w * q.h;
      xl = Math.min(xl, q.x - e);
      xh = Math.max(xh, q.x + e);
      zl = Math.min(zl, q.z - e * 1.2);
      zh = Math.max(zh, q.z + e * 1.2);
    }
    if (ws <= 0) {
      const q = path[path.length - 1];
      ws = 1;
      R = q.R;
      h = q.h;
      xl = q.x - q.R;
      xh = q.x + q.R;
      zl = q.z - q.R;
      zh = q.z + q.R;
    }
    rows.set([(xl + xh) / 2, (zl + zh) / 2, R / ws, h / ws], j * 4);
    tab.set([...rows.slice(j * 4, j * 4 + 4), (xh - xl) / 2, (zh - zl) / 2, 0, 0], j * 8);
  }
  const f16 = (v) => {
    const fb = new Float32Array([v]),
      i = new Uint32Array(fb.buffer)[0];
    const s = (i >> 16) & 0x8000,
      e = ((i >> 23) & 255) - 112,
      m = i & 0x7fffff;
    if (e <= 0) return s;
    if (e >= 31) return s | 0x7bff;
    return s | (e << 10) | (m >> 13);
  };
  const ax = g.upload(2, MH, Uint16Array.from(tab, f16), 'rgba16float');
  const slabs = () => {
    for (let i = 0; i < NSL; i++) {
      const a = Math.floor((i * MH) / NSL),
        b = Math.floor(((i + 1) * MH) / NSL),
        L = [1e9, yOf(a / MH), 1e9],
        H = [-1e9, yOf(b / MH), -1e9];
      for (let j = a; j < b; j++) {
        const [x, z, R, , ex, ez] = tab.subarray(j * 8, j * 8 + 6),
          len = Math.min(val('wpRayLen') * R, val('wpRayLenMax'));
        L[0] = Math.min(L[0], x - ex);
        H[0] = Math.max(H[0], x + ex);
        L[2] = Math.min(L[2], z - ez - len);
        H[2] = Math.max(H[2], z + ez + R * val('wpRayBack'));
      }
      ua.set([...L, 0, ...H, 0], SL + i * 8);
    }
  };
  const grid =
    /fn\s+wp_uvw\s*\(/.test(code) &&
    /fn\s+wp_loc\s*\(/.test(code) &&
    /@in\s+tex3\s+wp_d\b/.test(code) &&
    /fn wp_sigL\(l: vec3f\)[^\n]*textureSampleLevel\(wp_d, sLin, q, 0\.0\)\.x/.test(code);
  const sigF = grid
    ? 'fn wpr_sig(p: vec3f) -> f32 { let q = wp_uvw(wp_loc(p)); if any(q <= vec3f(0)) || any(q >= vec3f(1)) { return 0.0; } return textureSampleLevel(wp_d, sLin, q, 1.0).x; }\n'
    : 'fn wpr_sig(p: vec3f) -> f32 { return wp_sig(p); }\n';
  const M = { o, X, Y, S, y0, ya, yl, slope, sig: sigF };
  const core = E.wgsl('core');
  const src = passes(M);
  const host = code.includes('struct Frame') ? code : core + code;
  const names = ['trace', 'body', 'gap', 'rows', 'pick', 'march'];
  const P = await Promise.all(
    src.map((s, i) => g.compute('fx/wisp-rays-' + names[i], (i === 0 ? host : core) + '\n' + s)),
  );
  const mk = () => g.tex(MW, MH, 'rgba16float'),
    mr = () => g.tex(1, MH, 'rgba16float');
  const m0 = mk(),
    m1 = mk(),
    r0t = mr(),
    r1t = mr(),
    rk = mr(),
    r2t = mr();
  const hb = W.bind || W.binds || W.bindings;
  const u = { ...(hb && typeof hb === 'object' ? hb : {}), wpr_u: U, wpr_ax: ax };
  const B = [
    P[0].bind({ ...u, wpr_o: m0 }),
    P[1].bind({ ...u, wpr_m: m0, wpr_o: rk }),
    P[2].bind({ ...u, wpr_m: m0, wpr_k: rk, wpr_o: m1 }),
    P[3].bind({ ...u, wpr_g: m1, wpr_o: r0t }),
    P[4].bind({ ...u, wpr_r: r0t, wpr_o: r1t, wpr_o2: r2t }),
  ];
  const one = (c, i, n) => {
    c.setPipeline(P[i].pipe);
    c.setBindGroup(0, B[i]);
    c.dispatchWorkgroups(n);
  };
  Object.assign(api, { maps: { m0, m1, rk, r0: r0t, r1: r1t, mb: r1t, vi, vz }, M, rows });
  let dirty = true,
    seen = null,
    sig = '',
    V = null;
  if (typeof W.onRebuild === 'function')
    W.onRebuild(() => {
      dirty = true;
    });
  else if (Array.isArray(W.onRebuild))
    W.onRebuild.push(() => {
      dirty = true;
    });
  let due = false;
  const late = E.pass({
    stage: 'volume',
    name: 'fx/wisp-rays',
    order: 9,
    run(enc, f) {
      if (!due) return;
      due = false;
      const T = f.T || E.T;
      if (!V || V.d !== T.depth)
        V = { d: T.depth, b: P[5].bind({ ...u, wpr_b: r1t, wpr_b2: r2t, wpr_d: T.depth, wpr_o: vi, wpr_oz: vz }) };
      const c = enc.beginComputePass();
      g.disp(c, P[5], V.b, VW, VH);
      c.end();
    },
  });
  const probes = path.filter((q, i) => i % 8 === 0 && q.h > val('wpRayFrom') * 0.5 && q.h < 700).map((q) => q.p);
  const visible = (cam) => {
    if (!cam?.eye || !cam.r) return 1;
    const tx = Math.hypot(...cam.r),
      ty = Math.hypot(...cam.u);
    let e = 1e9;
    for (const a of probes) {
      const d = [a[0] - cam.eye[0], a[1] - cam.eye[1], a[2] - cam.eye[2]],
        z = dot(d, cam.f);
      if (z <= 1) continue;
      e = Math.min(e, Math.max(Math.abs(dot(d, cam.r)) / (tx * tx * z), Math.abs(dot(d, cam.u)) / (ty * ty * z)) - 1);
    }
    const c1 = Math.max(val('wpRayCull'), 0.05),
      u = Math.min(1, Math.max(0, (e - c1 * 0.3) / (c1 * 0.7)));
    return 1 - u * u * (3 - 2 * u);
  };
  let seq = 0;
  api.run = (c, f) => {
    if (c?.beginComputePass) {
      const p = c.beginComputePass();
      api.run(p, f);
      p.end();
      return;
    }
    f = f || {};
    const T = f.T || E.T;
    const vis = api.on && val('wpRay') > 0 && T?.depth ? visible(f.cam) : 0,
      on = vis > 0.001;
    if (!on) {
      if (ua[0]) {
        ua[0] = 0;
        dev.queue.writeBuffer(U, 0, ua);
      }
      return;
    }
    const t = f.t ?? 0;
    seq = f.historyValid ? seq + 1 : 0;
    ua.set([1, ((seq % 32) * 0.618034) % 1, t, vis], 0);
    let hd = [0, -1e5, 0],
      bd = hd;
    try {
      const sub = E.creature?.subject || E.film?.__creature;
      const p = sub?.(t)?.position || E.creature?.bounds?.center;
      if (p && Number.isFinite(p[0])) {
        bd = p;
        hd = p;
        const q = sub?.(t + 0.1)?.position;
        if (q) {
          const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
            l = Math.hypot(...v);
          if (l > 0.05 && l < 20) hd = [p[0] + (v[0] / l) * 10, p[1] + (v[1] / l) * 10, p[2] + (v[2] / l) * 10];
        }
      }
    } catch {}
    ua.set([hd[0], hd[1], hd[2], 0, bd[0], bd[1], bd[2], 0], 4);
    KEYS.forEach((k, i) => (ua[12 + i] = val(k)));
    const s2 = KEYS.map(val).join();
    if (s2 !== sig) slabs();
    dev.queue.writeBuffer(U, 0, ua);
    const cnt = typeof W.rebuilt === 'function' ? W.rebuilt() : W.rebuilt;
    if (dirty || cnt !== seen || s2 !== sig || (cnt === undefined && !W.onRebuild)) {
      dirty = false;
      seen = cnt;
      sig = s2;
      g.disp(c, P[0], B[0], MW, MH);
      one(c, 1, 1);
      g.disp(c, P[2], B[2], MW, MH);
      one(c, 3, 1);
      one(c, 4, 1);
    }
    due = true;
  };
  api.dispose = () => {
    api.on = false;
    late.enabled = false;
    for (const x of [U, vi, vz, ax, m0, m1, r0t, r1t, r2t, rk]) x.destroy();
  };
  return api;
}
