//
import { RAIL_C, RAIL_H, RAIL_LEN } from '../dims.js';
import { SLIP } from '../site.js';
import { T2K } from '../../../core/tex2/track/wear-wgsl.js';
const f = (v) => (+v).toFixed(5);

export const shadeWGSL = (lib, k2 = false) =>
  lib +
  /* wgsl */ `
struct WtI { o: vec4f, x: vec4f, y: vec4f, z: vec4f, q: vec4f };
struct WtU { a: vec4f, b: vec4f, k: vec4f }; // a: s0, s1, first tie index, tie count   b, k: gains
@group(1) @binding(0) var<uniform> wtU: WtU;
@group(1) @binding(1) var<storage, read> wtI: array<WtI>;
@group(1) @binding(2) var<storage, read> wtTab: array<vec4f>;
@group(1) @binding(3) var wtTex: texture_2d_array<f32>;
@group(1) @binding(4) var wtS: sampler;
const RC = ${f(RAIL_C)}; const RH = ${f(RAIL_H)}; const RL = ${f(RAIL_LEN)}; const HMEAN = 0.46; const SLIP0 = ${f(SLIP.s0 + 6)};

struct WtV { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @builtin(instance_index) ii: u32 };
struct WtO {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f, @location(1) n: vec3f,
  @location(2) c: vec4f,          // local coords
  @location(3) t: vec4f,          // s, l, y, ao
  @location(4) @interpolate(flat) id: vec2u,
};
fn wtPos(v: WtV) -> vec3f {
  let I = wtI[v.ii];
  var p = v.a.xyz;
  if (v.a.w > 3.5 && v.a.w < 4.5) {
    let d = distance(I.o.xyz, frame.camPos.xyz) * wtU.b.w;
    let e = select(min(I.q.x * 1300.0, 26.0 + 19.0 * step(1.5, I.q.z)), 12.0, I.q.z == 1.0); p *= 1.0 - smoothstep(e * 0.75, e, d);
  }
  return I.o.xyz + I.x.xyz * p.x + I.y.xyz * p.y + I.z.xyz * p.z;
}
fn wtHead(s: f32) -> vec3f { let i = clamp(i32((s - wtU.a.x) * 0.5), 0, i32(wtU.b.z) - 1); let h = wtTab[i].xy; return vec3f(h.x, 0.0, h.y); }
@vertex fn vs(v: WtV) -> WtO {
  let I = wtI[v.ii]; var o: WtO; let m = u32(v.a.w + 0.5);
  o.w = wtPos(v); o.pos = frame.viewProj * vec4f(o.w, 1.0);
  o.n = I.x.xyz * v.b.x + I.y.xyz * v.b.y + I.z.xyz * v.b.z;
  o.c = v.c; o.id = vec2u(m, v.ii);
  if (m == 0u) { o.t = vec4f(v.c.xyz, v.b.w);
    if (v.b.w > 2.0) { o.t.w -= 4.0; let d = frame.camPos.xyz - o.w; o.pos = frame.viewProj * vec4f(o.w + d * (0.006 + 0.03 / length(d)), 1.0); } }
  else if (m == 1u) { o.t = vec4f(v.c.x, sign(v.c.w) * RC + v.c.y * sign(v.c.w), v.c.z - RH, v.b.w); }
  else {
    let H = wtHead(I.x.w); let r = o.w - I.o.xyz;
    o.t = vec4f(I.x.w + dot(r, H), I.y.w + dot(r, vec3f(-H.z, 0.0, H.x)), I.z.w + r.y, v.b.w);
    if (m == 2u) { o.c = vec4f(v.c.x * I.q.z + I.y.w, v.c.y * length(I.y.xyz), v.c.z * I.q.w, v.c.w); }
    if (m == 3u) { o.c = vec4f(v.a.xyz, v.c.x); }
  }
  return o;
}

fn wtT(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(wtTex, wtS, uv, l, dx, dy); }
fn wtL(l: i32, uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(wtTex, wtS, uv, l, lod); }
fn wtH(x: f32) -> f32 { var p = fract(x * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }

// tie i: (s, l, yaw, half length), (half width, top, 0, 0)
fn wtTie(i: i32, k: i32) -> vec4f { return wtTab[i32(wtU.b.z) + clamp(i - i32(wtU.a.z), 0, i32(wtU.a.w) - 1) * 2 + k]; }
fn wtTieD(i: i32, s: f32, l: f32) -> vec2f { let A = wtTie(i, 0); let B = wtTie(i, 1); let dl = l - A.y; return vec2f(abs(s - A.x - dl * A.z) - B.x, abs(dl) - A.w); }

// sunlight let through by rails and ties at track point t
fn wtCast(t: vec3f, Ls: vec3f, self_: bool) -> f32 {
  var v = 1.0;
  let lz = select(Ls.z, 0.05, abs(Ls.z) < 0.05);
  for (var k = 0; k < 2; k++) {
    let lr = select(-RC, RC, k == 1); let d = (lr - t.y) / lz;
    if (d > 0.0 && d < 3.0) {
      let yc = t.z + d * Ls.y; let w = 0.004 + d * 0.012 + abs(Ls.y / lz) * 0.03;
      v = min(v, 1.0 - ss(-RH - w, -RH + w, yc) * (1.0 - ss(-w, w, yc)));
    }
  }
  if (!self_) {
    let i0 = i32(floor(t.x / 0.56 + 0.5));
    for (var k = -2; k <= 1; k++) {
      let A = wtTie(i0 + k, 0); let B = wtTie(i0 + k, 1);
      let up = B.y - t.z; if (up <= 0.0) { continue; }
      let d = up / Ls.y; let q = t.xy + Ls.xz * d;
      let a0 = t.x - A.x - (t.y - A.y) * A.z; let a1 = q.x - A.x - (q.y - A.y) * A.z;
      let lo = min(a0, a1) - B.x; let hi = max(a0, a1) + B.x;
      let gap = max(lo, -hi); let w = 0.006 + d * 0.02;
      let inside = 1.0 - ss(A.w - 0.01, A.w + 0.01, abs(mix(t.y, q.y, 0.5) - A.y));
      v = min(v, 1.0 - inside * (1.0 - ss(-w, w, gap)));
    }
  }
  return v;
}

fn wtDec(c: vec3f) -> vec3f { return c * c * 0.5; }
fn wtCtl(t: vec2f, dx: vec2f, dy: vec2f) -> vec3f { let k = vec2f(1.0 / 16.0, 1.0 / 8.0); return wtT(5, t * k + vec2f(0.0, 0.5), dx * k, dy * k).rgb; }
fn wtStrip(row: f32, u: f32, v: f32) -> vec2f { return vec2f(u, (row + clamp(v, 0.03, 0.97)) / 8.0); }

// Colour of one ballast stone. id: its own tone; m: control; cond: above 0 fouled, below 0 freshly ballasted; low: how deep it lies
fn wtStone(id: f32, l: f32, m: vec3f, cond: f32, low: f32) -> vec3f {
  let al = abs(l);
  let hue = fract(id * 7.31);
  var c = mix(vec3f(0.115, 0.108, 0.1), vec3f(0.37, 0.348, 0.322), id) * mix(vec3f(0.92, 1.0, 1.1), vec3f(1.1, 0.99, 0.88), hue);
  let fr = saturate(-cond); let fo = saturate(cond); let ash = saturate((cond - 0.7) * 1.5);
  let j = (fract(id * 3.7) - 0.5) * 0.5 + (m.y - 0.5) * 0.5;
  // traffic fouls the bed with brake dust, oil and cinders, which wash down over the top of the shoulder
  let mid = 1.0 - ss(0.55, 0.95, al + j * 0.6);
  let crib = 1.0 - ss(1.9, 2.25, al + j - fo * 0.35 + fr * 0.3);
  let seat = 1.0 - ss(0.15, 0.6, abs(al - RC) + j * 0.4);
  var d = mix(vec3f(1.0), vec3f(0.46, 0.39, 0.34), crib) * mix(vec3f(1.0), vec3f(0.78, 0.78, 0.8), mid) * mix(vec3f(1.0), vec3f(1.2, 0.9, 0.74), seat);
  d *= mix(vec3f(1.0), vec3f(0.75, 0.7, 0.66), fo);
  c *= mix(d, mix(vec3f(1.0, 1.05, 1.1), d, 0.72), ss(0.3, 0.7, fr + (id - 0.5) * 0.6));
  // cinders: whole stretches on the grade, drifts in the crib and a broken band along the toe
  let toe = 1.0 - ss(0.1, 0.25, abs(al - 2.55 - (m.y - 0.5) * 0.5 + (id - 0.5) * 0.2));
  let dump = ss(0.45, 0.7, ash * 0.9 + (m.z - 0.5) * 0.9 + (0.5 - id) * 0.7 + low);
  let cin = max(max(ss(0.6, 0.8, m.z + low * 0.2 + (0.5 - id) * 0.3) * (0.3 + 0.7 * crib), toe * ss(0.4, 0.55, m.z + (0.5 - id) * 0.3)), dump) * (1.0 - fr);
  c = mix(c, mix(vec3f(0.03, 0.029, 0.029), vec3f(0.075, 0.06, 0.055), hue * hue) * (0.7 + 0.6 * id), cin * 0.85);
  return c * (1.0 - 0.55 * m.x);
}

// Lean lighting after the shared model: rough diffuse, masked dielectric sheen, and the light field for reflections.
fn wtLight(s: Surf, v: vec3f, sun: f32, F: Field, occ: f32, metal: f32) -> vec3f {
  let l = frame.sunDir.xyz; let E = frame.sunE.rgb;
  var n = s.n; let nv0 = dot(n, v); if (nv0 < 0.03) { n = normalize(n + v * (0.03 - nv0)); }
  let nv = max(dot(n, v), 1e-3); let nl = max(dot(n, l), 0.0);
  let sv = sun * s.shade * smoothstep(-0.12, 0.12, dot(s.gn, l));
  let amb = fieldE(F, n) * occ; let A = amb * s.ao;
  if (frame.tm.w > 0.5) { return s.albedo * (E * nl * sun + A); }
  let r = clamp(s.rough, 0.06, 1.0); let rd = smoothstep(0.45, 0.95, r);
  var c = s.albedo * A;
  if (nl * sv > 0.0) { c += mix(s.albedo, matDiff(s.albedo, n, v, l, 0.4 * rd), step(0.001, rd)) * E * nl * sv; }
  let sup = mix(1.0, 0.45, rd * (1.0 - metal)) * mix(1.0, 0.7, smoothstep(0.25, 0.5, r) * (1.0 - metal));
  let fe = envBRDF(s.f0, r, nv) * sup;
  let R = reflect(-v, n);
  let occ2 = matSpecOcc(nv, s.ao, r); let hz = saturate(1.0 + 1.3 * dot(R, s.gn));
  let env = mix(amb * 1.1, fieldE(F, R) * occ, metal);
  let spec = ggxSpec(n, v, l, max(r, 0.3), s.f0) * E * sv * sup * mix(0.5 * mix(0.6, 1.0, s.ao), 1.0, metal);
  return c * (1.0 - fe) + (fe * env * hz * hz * occ2 + spec) * (1.0 + metal * s.f0 * (1.2 * r * r));
}

${k2 ? T2K : ''}@fragment fn fs(i: WtO, @builtin(front_facing) front: bool) -> GOut {
  let dwx = dpdx(i.w); let dwy = dpdy(i.w); let dcx = dpdx(i.c); let dcy = dpdy(i.c); let dtx = dpdx(i.t.xy); let dty = dpdy(i.t.xy);
  let foot = max(sqrt(length(dwx) * length(dwy)), 1e-4);
  let m = i.id.x; let I = wtI[i.id.y];
  var G = normalize(i.n); if (!front) { G = -G; }
  let H = wtHead(i.t.x); let Rt = vec3f(-H.z, 0.0, H.x); let U = vec3f(0.0, 1.0, 0.0);
  let L = frame.sunDir.xyz; let Ls = vec3f(dot(L, H), L.y, dot(L, Rt));
  let V = normalize(frame.camPos.xyz - i.w);
  let dist = distance(frame.camPos.xyz, i.w) * wtU.b.w;
  var s = surf(vec3f(0.1), 0.85, 0.0, G); s.f0 = vec3f(0.03);
  var castOn = 0; var extra = vec3f(0.0); var sp = i.w; var sn = G; var gain = 1.0; var metal = 0.0;

  if (m == 0u) {
    // ---- ballast bed
    // each 3 m cell reads its own offset of the tile; the seam wanders so that it hides among the stones
    let cell = floor(i.t.xy / vec2f(3.1, 1.7) + 0.12 * sin(i.t.yx * 9.0));
    let k = mix(0.55, 0.39, saturate(wtH(cell.x * 5.3 + cell.y * 2.9) * 0.7 + (abs(cell.y + 0.5) - 0.5) * 0.3));
    let uv = i.t.xy * k + vec2f(wtH(cell.x * 1.7 + cell.y * 13.1), wtH(cell.x * 3.1 + cell.y * 7.7)); let dx = dtx * k; let dy = dty * k;
    let br = wtCtl(i.t.xy, dtx, dty);
    let cess = i.c.w; let cond = i.t.w; let al = abs(i.t.y);
    let a = wtT(0, uv, dx, dy).rgb; let b = wtT(6, uv, dx, dy).rgb;
    let low = (1.0 - a.z) * 0.4;
    if (cess > 0.05) {
      let m3 = wtT(5, i.t.xy * vec2f(0.25, 0.35) + 0.3, dtx * 0.25, dty * 0.35).gb;
      let edge = (1.0 - cess) * 1.6 - 0.42 + (m3.x - 0.5) * 1.2 + (br.y - 0.5) * 0.6 + (a.z - HMEAN) * 1.5 + (b.z - 0.47) * 0.8 - ss(0.88, 1.0, cess) * 1.5;
      if (edge < 0.1) { discard; }
    }
    var c = wtStone(b.z, i.t.y, br, cond, low);
    let fill = ss(0.6, 0.78, low + (br.y - 0.5) * 0.4 + clamp(cond, -1.0, 1.0) * 0.35 + 0.15 * (1.0 - ss(0.1, 0.35, abs(al - RC))) - 0.1);
    let fines = mix(vec3f(0.07, 0.058, 0.05), vec3f(0.11, 0.092, 0.076), br.z) * (0.75 + 0.5 * b.z);
    c = mix(c, fines, max(fill * 0.8, ss(0.4, 1.0, cess) * 0.3 + ss(2.6, 4.2, al) * (0.25 + 0.35 * fract(b.z * 5.3))));
    let sl = (a.xy * 2.0 - 1.0) * (1.0 - 0.6 * fill);
    s.n = normalize(G + H * sl.x + Rt * sl.y + U * 0.15);
    let td = wtTieD(i32(floor(i.t.x / 0.56 + 0.5)), i.t.x, i.t.y);
    let near = ss(0.0, 0.08, max(td.x, td.y));
    s.ao = min(mix(b.y * b.y * b.y * 1.4, 0.8, fill * 0.6), 1.0) * mix(0.55, 1.0, near) * mix(0.6, 1.0, ss(0.03, 0.16, abs(al - RC)));
    // contrast is held up as stones shrink below a few pixels
    let far = ss(0.006, 0.02, foot);
    c *= mix(1.0, clamp(1.04 + (b.z - 0.47) * 0.9 + (a.z - HMEAN) * 0.9 + (b.x - 0.48) * 0.3, 0.5, 1.6), far);
    s.albedo = c * wtU.b.x; s.rough = mix(0.9, 0.5, br.x); s.f0 = vec3f(0.025);
    s.shade = mix(b.x * b.x * 0.5 + b.x * 0.42 + 0.08, 0.8, fill * 0.5);
    gain = wtU.k.x * mix(0.95, 1.08, far);
    castOn = select(1, 2, al > 2.6); sn = U;
  } else if (m == 1u) {
    // ---- rail
    let kind = abs(i.c.w); let side = sign(i.c.w); let x = i.c.y; let y = i.c.z; let dep = RH - y; let ax = abs(x);
    let q = (i.t.x - select(0.0, RL * 0.5, side > 0.0)) / RL; let ri = floor(q); let rs = wtH(ri * 3.7 + side * 11.0);
    let along = fract(q) * RL; let jd = min(along, RL - along);
    var arc = ax * 1.1;
    if (y < 0.123) { arc = 0.035 + (0.123 - y); }
    if (y < 0.095) { arc = 0.063 + (0.032 - ax) * 1.1; }
    if (y < 0.088) { arc = 0.09 + (0.088 - y) * 0.95; }
    if (y < 0.025) { arc = 0.15 + (ax - 0.012) * 0.95; }
    let dir = sign(x * side + 1e-4);
    var row = floor(wtH(ri * 5.3 + floor(along / (RL * 0.5)) * 1.9 + side * 3.0 + sign(x) * 17.0) * 5.99);
    var u = along / (RL * 0.5) * dir;
    if (jd < 1.2 + 0.15 * sin(arc * 90.0 + ri) && kind < 1.5) { let jn = floor(q + 0.5); row = 6.0 + floor(wtH(jn * 2.3 + side) * 1.99); u = (q - jn) * 2.0; }
    let uv = wtStrip(row, u, arc / 0.2);
    let k = vec2f(2.0 / RL, 5.0 / 8.0);
    let dx = vec2f(dcx.x, length(dcx.yz)) * k; let dy = vec2f(dcy.x, length(dcy.yz)) * k;
    let b = wtT(4, uv, dx, dy).rgb;
    let sl = (b.xy * 2.0 - 1.0) * vec2f(0.8 * dir, 0.8);
    s.n = normalize(G + H * sl.x - normalize(cross(H, G) + vec3f(1e-5)) * sl.y * dir);
    s.albedo = wtDec(wtT(3, uv, dx, dy).rgb) * wtU.b.y; s.rough = b.z; s.ao = i.t.w; s.f0 = vec3f(0.035);
    if (kind < 1.5 && dep < 0.04) {
      // running band, shifted to the gauge side and wandering a little
      let far = ss(0.004, 0.02, foot);
      let br = wtT(5, vec2f(i.t.x / 16.0, 0.1 + side * 0.05), vec2f(foot / 16.0, 0.0), vec2f(0.0)).rgb;
      let fw = clamp(foot, 0.001, 0.01);
      let edge = 0.0135 + far * 0.005 + (br.y - 0.5) * 0.005 + (b.z - 0.75) * 0.012;
      var band = 1.0 - ss(edge - fw, edge + fw, dep + max(x - 0.016, 0.0) * 0.2);
      band = max(band, (1.0 - ss(-0.03, -0.022, x)) * (1.0 - ss(0.012, 0.02, dep)) * 0.8);
      let ln = wtT(5, vec2f(i.t.x * 0.01, (x + dep * 2.0) * 6.0 + rs), vec2f(foot * 0.01, 0.0), vec2f(0.0, foot * 6.0)).b;
      // battered ends at joints, and three engine burns at the axle pitch where drivers slip
      let bq = (i.t.x - SLIP0) / 1.65;
      let bd = length(vec2f((fract(bq) - 0.5) * 1.65 / 0.035, (x + 0.004) / 0.014));
      let burn = (1.0 - ss(0.7, 1.0, bd)) * step(0.0, bq) * step(bq, 3.0) * (1.0 - far);
      let dull = max((1.0 - ss(0.02, 0.2, jd)) * 0.8, burn);
      let steel = (0.85 + 0.25 * ln) * (1.0 - 0.45 * dull) * (0.7 + 0.6 * br.z);
      s.albedo = mix(s.albedo, vec3f(0.07), band);
      s.f0 = mix(s.f0, vec3f(0.6) * steel, band);
      s.rough = mix(b.z, mix(0.3 + 0.1 * ln, 0.42, far) + 0.25 * dull, band);
      s.n = normalize(mix(s.n, G, band));
      s.ao = mix(s.ao, 1.0, band); metal = band;
      extra = vec3f(0.7, 0.62, 0.54) * steel * (0.65 + 0.35 * pow(1.0 - saturate(dot(G, V)), 3.0)) * band * (0.4 + 0.3 * ln) * mix(1.0, 1.15, far);
    }
    sp = i.w + G * 0.02;
  } else if (m == 2u) {
    // ---- tie
    let ax = normalize(I.x.xyz); let ay = normalize(I.y.xyz); let az = normalize(I.z.xyz);
    let ln = vec3f(dot(G, ax), dot(G, ay), dot(G, az));
    let row = I.q.x; let fz = I.q.y; let age = 0.45 * ss(0.5, 2.5, row) + 0.55 * ss(5.0, 6.0, row);
    // at a distance the ages part further, so that single ties still read
    let wide = ss(8.0, 11.0, dist);
    var q = vec2f(i.c.x + 1.4, i.c.z * fz + 0.2); var r2 = row; var ta = ax; var tb = az * fz; var bump = 0.8;
    var dx = vec2f(dcx.x, dcx.z); var dy = vec2f(dcy.x, dcy.z); var tone = vec3f(1.0);
    let top = ln.y > 0.45;
    if (abs(ln.x) > 0.6) {
      q = vec2f(3.0 + i.c.z * fz, 0.27 + i.c.y); ta = az * fz; tb = ay; dx = dcx.zy; dy = dcy.zy;
      tone = vec3f(mix(0.75, 1.15, wtH(I.o.w * 37.0)) * mix(mix(1.15, 0.65, age), mix(1.0, 2.1, age), wide) * wtU.k.y * mix(0.6, 1.0, ss(-0.1, -0.02, i.c.y))); bump = 1.1;
    } else if (!top) {
      q = vec2f(select(0.05, 2.33, i.c.x > 0.0) + abs(fract(i.c.x / 0.84) * 2.0 - 1.0) * 0.4, 0.2 + (i.c.y + 0.06) * fz);
      r2 = row + select(1.0, -1.0, row > 6.5); tb = ay * fz; dx = vec2f(dcx.x, dcx.y); dy = vec2f(dcy.x, dcy.y);
      tone = vec3f(0.8, 0.76, 0.72);
    }
    q.x = clamp(q.x, 0.01, 3.19);
    let uv = wtStrip(r2, q.x / 3.2, q.y / 0.4); let k = vec2f(1.0 / 3.2, 2.5 / 8.0);
    let tv = wtH(I.o.w * 91.0);
    var c = wtDec(wtT(1, uv, dx * k, dy * k).rgb) * tone * mix(vec3f(0.82, 0.78, 0.76), vec3f(1.14, 1.16, 1.2), tv) * mix(mix(1.0, 0.9, age), mix(0.9, 1.45, age), wide);
    let b = wtT(2, uv, dx * k, dy * k).rgb;
    let ck = ss(0.5, 1.0, i.c.w);
    c *= 1.0 - 0.85 * ck;
    var gloss = b.z;
    if (top) {
      let oil = wtCtl(i.t.xy, dtx, dty).x;
      c *= 1.0 - 0.55 * oil; gloss = max(gloss, oil);
      c *= mix(0.5, 1.0, ss(0.0, 0.015, max(abs(abs(i.t.y) - RC) - 0.15, abs(i.c.z) - 0.095)));
    }
    let sl = b.xy * 2.0 - 1.0;
    s.n = normalize(G + (ta * sl.x + tb * sl.y) * bump);
    s.albedo = c * wtU.k.z; s.rough = mix(0.92, 0.5, gloss); s.ao = i.t.w * (1.0 - 0.7 * ck) * mix(0.6, 1.0, ss(0.01, 0.03, c.y));
    castOn = 2;
  } else if (m == 3u) {
    // ---- fastenings, from the web of the rail strips
    let kind = i.c.w;
    let p = i.c.xz + vec2f(i.c.y * 0.7, i.c.y);
    let uv = wtStrip(select(7.0, 4.0, kind < 1.5), p.x / 1.6 + I.o.w, 0.48 + 0.24 * abs(fract(p.y * 6.0 + I.o.w * 7.0) * 2.0 - 1.0));
    let d = vec2f(foot * 0.6, 0.0);
    var c = wtDec(wtT(3, uv, d, d.yx).rgb); let b = wtT(4, uv, d, d.yx).rgb;
    let sl = b.xy * 2.0 - 1.0; s.n = normalize(G + (H * sl.x + Rt * sl.y) * 0.8);
    let small = kind > 2.5 || (kind > 0.5 && kind < 1.5);
    c = mix(c, vec3f(0.075, 0.047, 0.032), 0.35);
    if (small) { c = mix(c, vec3f(0.05, 0.046, 0.044), 0.65); }
    if (kind < 0.5) { c = mix(c * 0.8, vec3f(0.09, 0.08, 0.07), 0.35 * ss(0.7, 1.0, G.y) * ss(0.7, 0.9, b.z)); }
    let worn = select(0.0, 0.5, small) * ss(0.8, 0.95, G.y);
    s.albedo = c * wtU.b.y; s.rough = mix(b.z, 0.45, worn); s.f0 = mix(vec3f(0.035), vec3f(0.3), worn); metal = worn;
    s.ao = 0.85;
    if (kind < 1.5) { castOn = 2; }
  } else if (m == 5u) {
    // ---- watchman's hut: c = uv, sun let through, gloss
    let gl = i.c.w;
    s.albedo = wtDec(wtT(7, i.c.xy, dcx.xy, dcy.xy).rgb); s.ao = i.t.w; s.shade = i.c.z * (1.0 - 0.6 * gl);
    s.rough = mix(0.88, 0.25, gl); s.f0 = vec3f(mix(0.025, 0.04, gl)); metal = gl * 0.3;
    // open sky and sunlit ground fill the walls; glass mirrors the sky
    let fres = 1.0 - saturate(dot(G, V));
    extra = s.albedo * s.ao * vec3f(1.0, 0.85, 0.7) * (0.9 - 0.9 * G.y) + vec3f(0.8, 0.9, 1.0) * gl * (0.02 + 0.12 * fres * fres);
    sp = i.w + L * 3.5; // clear of the core that casts the hut's own shadow
  } else {
    // ---- loose stone
    let br = wtL(5, i.t.xy * vec2f(1.0 / 16.0, 1.0 / 8.0) + vec2f(0.0, 0.5), 1.0).rgb;
    let id = 0.15 + 0.7 * I.o.w;
    s.albedo = wtStone(id, i.t.y, br, I.q.w, 0.2) * wtU.b.x; s.rough = mix(0.88, 0.5, br.x); s.f0 = vec3f(0.02);
    if (i.c.w > 0.5) { s.albedo = vec3f(0.03, 0.03, 0.032); s.rough = 0.4 + 0.3 * id; s.f0 = vec3f(0.05); }
    s.ao = i.t.w * i.t.w * 1.1;
    s.shade = mix(0.45, 0.9, i.t.w); gain = wtU.k.x;
    castOn = select(1, 2, I.q.y > 0.5);
    sp = i.w + U * 0.03; sn = U;
  }
${k2 ? '  s = t2kApply(s, i.c, i.t, i.id, G, H, dwx, dwy, dcx.xyz, dcy.xyz); extra *= t2kX;\n' : ''}  var sun = 0.0;
  if (dot(sn, L) > -0.12) {
    var cv = 1.0; if (castOn > 0) { cv = wtCast(i.t.xyz, Ls, castOn == 2); }
    if (cv > 0.0) { sun = groundSun(sp, sn) * cv * gain; }
  }
  let F = field(i.w + sn * 0.2);
  return makeOut(wtLight(s, V, sun, F, trainOcc(i.w, s.n), metal) + fieldE(F, U) * extra, i.w, i.w);
}`;
