export const KNOBS = [
  'width',
  'flow',
  'white',
  'bright',
  'glass',
  'clump',
  'crisp',
  'gap',
  'gloss',
  'split',
  'spray',
  'boil',
  'lace',
  'wet',
  'bulge',
  'debug',
  'lobes',
  'form',
  'stretch',
  'alpha',
  'body',
  'strands',
  'bend',
  'rank',
  'x1',
  'x2',
  'x3',
  'x4',
];
const RELIEF = 1.3;

const HEAD = /* wgsl */ `
struct RU { t: vec4f, g: vec4f, g2: vec4f, k: array<vec4f, ${KNOBS.length / 4}> };
//
${KNOBS.map((k, i) => `fn R_${k}() -> f32 { return ru.k[${i >> 2}].${'xyzw'[i & 3]}; }`).join('\n')}
const RELIEF = ${RELIEF.toFixed(2)};
@group(2) @binding(0) var<uniform> ru: RU;
@group(2) @binding(1) var<storage, read> SD: array<vec4f>;
@group(2) @binding(2) var<storage, read> MAP: array<vec4f>;
@group(2) @binding(3) var<storage, read> SP: array<vec4f>;
//
//
fn un(v: vec3f) -> vec3f { return v / max(length(v), 1e-6); }
fn flowAt(si: u32, t: f32) -> f32 {
  let a = SD[si * 4u]; let b = SD[si * 4u + 1u];
  let x = clamp(t * 10.0, 0.0, a.w - 1.001); let i = u32(x); let f = x - f32(i);
  let o = u32(a.z) + i;
  let q0 = SD[o >> 2u][o & 3u]; let q1 = SD[(o + 1u) >> 2u][(o + 1u) & 3u];
  return mix(q0, q1, f) / b.y;
}
fn strength(q: f32) -> f32 { return saturate(q * R_flow()); }
//
fn flowDown(si: u32, d: f32) -> f32 { return strength(flowAt(si, ru.t.x - clamp(d, -0.2, 3.0) * 0.55)); }
//
fn fillK(B: vec4f) -> f32 { let d = B.y / max(B.x * 5.0, 1.0); return clamp(0.62 + 0.13 * d, 0.7, 1.0); }
fn samp(si: u32, x: f32, k: u32) -> vec4f {
  let a = SD[si * 4u]; let f = clamp(x, 0.0, 1.0) * (a.y - 1.001); let i = u32(f); let o = (u32(a.x) + i) * 3u + k;
  return mix(SP[o], SP[o + 3u], f - f32(i));
}
fn h1(x: f32) -> f32 { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
fn mapAt(xz: vec2f) -> vec4f {
  let n = vec2i(ru.g2.xy);
  let q = clamp((xz - ru.g.xy) / ru.g.z - 0.5, vec2f(0.0), vec2f(n) - 1.001);
  let c = vec2i(q); let f = q - vec2f(c); let o = c.x + c.y * n.x;
  return mix(mix(MAP[o], MAP[o + 1], f.x), mix(MAP[o + n.x], MAP[o + n.x + 1], f.x), f.y);
}
fn formDir() -> vec3f {
  let L = select(vec3f(-0.2, 0.2, -0.9), frame.keyDir.xyz, frame.keyDir.w > 0.5);
  let lh = normalize(L.xz + vec2f(1e-4, 0.0));
  let toV = -normalize(frame.camFwd.xz + vec2f(1e-4, 0.0));
  let side = vec2f(-toV.y, toV.x) * select(-1.0, 1.0, dot(vec2f(-toV.y, toV.x), lh) >= 0.0);
  let d = normalize(lh * 0.4 + side * 1.0 + toV * 0.35);
  return normalize(vec3f(d.x, 0.8, d.y));
}
fn ambL() -> vec3f { let a = ambientDiffuse(vec3f(0.0, 1.0, 0.0)); return mix(vec3f(luminance(a)), a, 0.4); }
fn sunL(p: vec3f) -> vec3f {
  if (frame.keyDir.w < 0.5) { return vec3f(0.0); }
  return frame.keyColor.rgb * mix(0.3, 1.0, keyShadow(p, vec3f(0, 1, 0)));
}
fn frothL(p: vec3f, n: vec3f, v: vec3f, sun: vec3f, amb: vec3f) -> vec3f {
  let fd = formDir();
  let lit = saturate(dot(n, fd) * 0.6 + 0.45);
  var c = amb * 1.25 * mix(1.0, mix(0.7, 1.2, lit), R_form());
  let L = frame.keyDir.xyz;
  c += sun * (saturate((dot(n, L) + 0.2) / 1.2) * INV_PI * 0.5 + min(phaseHG(dot(-v, L), 0.6), 1.0) * 0.12);
  c *= vec3f(0.82, 0.84, 0.86) * R_bright();
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); c += frame.flashColor.rgb * (0.2 * min(f.w, 4.0)) * INV_PI; }
  c = mix(vec3f(luminance(c)), c, 0.5);
  let k = 4.0 * frame.ev3.z;
  return c / (1.0 + luminance(c) / k);
}
const VREF = 12.0;
//
//
fn clumpN(q: vec3f) -> vec4f {
  let o = vec2f(fract(q.z * 0.137), fract(q.z * 0.713));
  let sz = R_clump();
  let m = vec2f(q.x, q.y / R_stretch()) / (sz * 12.0) + o;
  let w = texNoise(m * 0.4 + 0.21);
  let r = m + (vec2f(w.r, w.g) - 0.5) * vec2f(0.14, 0.08);
  let a = texNoise(r);
  let m2 = vec2f(q.x, q.y / mix(1.0, R_stretch(), 0.4)) / (sz * 6.0) + o.yx;
  let b = texNoise(m2 + (a.r - 0.5) * 0.08);
  let c = texNoise(vec2f(q.x, q.y / R_stretch()) / (sz * 24.0) + o + vec2f(0.43, 0.77));
  let broad = (w.r - 0.5) * 5.0;
  let lobe = 1.0 - saturate(a.g * 1.25);
  let big = 1.0 - saturate(c.g * 1.25);
  let sm = 1.0 - saturate(b.g * 1.25);
  let fine = (sm - 0.4) * 2.5 + (b.r - 0.5) * 3.0;
  let f = (a.r - 0.5) * 6.0 + (lobe - 0.42) * 2.2 + (big - 0.42) * 2.0 + (c.r - 0.5) * 4.5 + fine * 0.6 + broad * 0.3;
  let hgt = big * big * 0.9 + lobe * lobe * 0.8 + sm * sm * 0.4 + (a.r - 0.5) * 1.2;
  return vec4f(clamp(f, -2.5, 2.5), fine, broad, hgt);
}
fn skyR(r: vec3f, rough: f32) -> vec3f {
  var c = envRadiance(normalize(vec3f(r.x, max(r.y, 0.03), r.z)), rough) * frame.keyColor.w;
  c = mix(vec3f(luminance(c)), c, 0.6); return c / (1.0 + luminance(c) / (3.0 * frame.ev3.z));
}

//
fn dropOf(si: u32) -> f32 {
  let B = SD[si * 4u + 1u]; let C = SD[si * 4u + 2u];
  var lo = 0.0; var hi = 1.0;
  for (var k = 0; k < 7; k++) { let mid = 0.5 * (lo + hi); if (samp(si, mid, 0u).w < B.w) { lo = mid; } else { hi = mid; } }
  return clamp(samp(si, lo, 0u).y - max(C.y, ru.t.z), 3.0, 14.0);
}
//
fn glassLen(si: u32) -> f32 { return max(dropOf(si) * R_glass(), 0.3); }
fn rankOf(si: u32) -> f32 { return saturate(samp(si, 0.5, 1u).y * R_rank()); }
//
//
fn strands(u: f32, e: f32, seed: f32, tear: f32, fl: f32, prog: f32, s: f32, gnd: f32, rk: f32, wid: f32) -> vec4f {
  var best = vec4f(-3.0, 0.0, 0.0, 0.0);
  let bk = R_body(); let bend = R_bend();
  let cnt = clamp(round((1.0 + wid / 3.6 + (h1(seed * 1.9) - 0.5) * 2.6 - rk * 1.5) * R_strands() * mix(1.0, 0.7, bk)), 1.0, 6.0);
  let c0 = (h1(seed * 3.3) - 0.5) * 0.8;
  let lean = (h1(seed * 4.1) - 0.5) * 0.5 * bend;
  let pr = saturate(prog);
  let curve = pr * pr * (3.0 - 2.0 * pr);
  let lead = c0 * mix(1.0, 0.6, curve) + lean * curve + (texNoise(vec2f(seed * 0.17, s * 0.01)).r - 0.5) * 0.8 * bend;
  let w0 = mix(0.62, 0.36, saturate((cnt - 1.0) / 4.0)) * (0.85 + 0.3 * h1(seed * 5.7)) * mix(1.0, 1.4, bk) * mix(1.0 + (R_x4() - 1.0) * 0.8, 1.0, saturate(rk * 2.5)) * mix(1.0, 0.8, rk);
  for (var k = 0; k < 6; k++) {
    let fk = f32(k);
    if (fk >= cnt) { break; }
    let a = h1(seed + fk * 3.7); let b = h1(seed * 1.3 + fk * 9.1); let c = h1(seed * 0.7 + fk * 5.3); let d = h1(seed * 2.3 + fk * 1.9);
    var wt = 1.0; var ctr = lead; var w = w0;
    if (k > 0) {
      wt = 0.12 + 0.6 * b * b;
      //
      let sgn = select(-1.0, 1.0, (a > 0.5) != (c0 > 0.2 && d > 0.3));
      var off = sgn * (w0 * 0.7 + 0.12 + 1.0 * d * d + 0.1 * fk);
      var p0 = lead + off;
      if (abs(p0) > 1.05) { p0 = lead - off * 0.8; }
      p0 = clamp(p0, -1.05, 1.05);
      let merge = step(c, 0.55);
      let at = 0.25 + 0.6 * h1(seed + fk * 7.7);
      let m = smoothstep(at - 0.3, at + 0.2, pr) * merge * saturate(bend);
      let drift = (h1(seed * 0.9 + fk) - 0.5) * 0.6 * bend * curve;
      let wig = (texNoise(vec2f(seed * 0.21 + fk * 0.37, s * 0.014)).r - 0.5) * mix(0.7, 1.6, gnd) * bend;
      ctr = mix(p0 + drift + wig, lead, m);
      w = w0 * (0.22 + 0.75 * wt) * mix(1.0, 0.8, m);
    }
    let pulse = (texNoise(vec2f(seed * 0.31 + fk * 0.41 + 0.5, e * 0.02)).r - 0.5) * 6.0;
    let sway = (texNoise(vec2f(seed * 0.13 + fk * 0.29, e * 0.012)).r - 0.5) * 0.3 * pr * R_bulge();
    let die = (1.0 - wt) * 0.7;
    let alive = saturate((fl - die * 0.6) / (1.0 - die * 0.6));
    //
    let open = mix(1.25, 1.0, tear);
    let ww = w * open * mix(0.5, 1.0, sqrt(alive)) * (1.0 + 0.25 * clamp(pulse, -1.5, 1.5) * tear * mix(1.0, 0.5, bk * wt));
    let x = (u - ctr - sway) / ww;
    let brk = pulse * (1.0 - wt) * 1.2 * tear * pr;
    let th = clamp((1.0 - abs(x)) * 3.0, -3.0, 3.0) + min(brk, 0.5) - (1.0 - smoothstep(0.0, 0.2, alive)) * 3.0;
    if (th > best.x) { best = vec4f(th, clamp(x, -1.2, 1.2), a, wt); }
  }
  return best;
}
//
fn ripple(q: vec2f, o: vec2f) -> f32 {
  let a = texNoise(q * vec2f(0.06, 0.025) + o);
  let b = texNoise(q * vec2f(0.07, 0.11) + o.yx + 0.3);
  return (a.r - 0.5) * 3.0 + (b.r - 0.5) * 2.0 + (0.5 - b.g) * 0.4;
}
`;

export const FLOW = (seam) =>
  HEAD +
  seam +
  /* wgsl */ `
struct VI { @location(0) p: vec4f, @location(1) s: vec4f, @location(2) n: vec4f, @location(3) a: vec4f, @location(4) b: vec4f };
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) s: vec3f,
  @location(3) q: vec4f, @location(4) f: vec4f, @location(5) @interpolate(flat) id: vec4f, @location(6) vel: vec3f, @location(7) sun: vec3f, @location(8) T: vec4f, @location(9) @interpolate(flat) gl: vec4f };
const EXT = 1.4;
@vertex fn vs(i: VI) -> VO {
  var o: VO;
  let si = u32(i.a.w + 0.5); let B = SD[si * 4u + 1u]; let C = SD[si * 4u + 2u]; let D = SD[si * 4u + 3u];
  let kind = i.b.y; let t = ru.t.x;
  var p = i.p.xyz; var n = i.n.xyz; var fl: f32; var q: vec4f; var vel = vec3f(0.0); var sd = i.s.xyz;
  let T = un(cross(i.s.xyz, i.n.xyz));
  o.T = vec4f(T, 1.0);
  let fk = fillK(B) * R_width() * mix(1.0, 0.85, rankOf(si));
  if (kind < 0.5) {
    let inner = step(0.1, kind);
    fl = flowDown(si, i.n.w - B.w);
    let u = i.p.w; let air = i.a.y;
    let e = (i.n.w - t) * VREF;
    let hw = i.s.w * mix(0.7, 1.0, sqrt(fl)) * fk;
    let Vv = un(frame.camPos.xyz - p);
    var face = un(cross(T, Vv)); if (dot(face, sd) < 0.0) { face = -face; }
    let edgeOn = 1.0 - abs(dot(n, Vv));
    let turn = 0.5 * edgeOn * air;
    sd = un(mix(sd, face, turn));
    let nf0 = un(cross(T, sd));
    let nf = un(mix(n, nf0 * sign(dot(nf0, Vv) + 1e-3), turn));
    let bn = texNoise(vec2f(u * 0.12 + B.z * 0.1, e * 0.012 + B.z * 0.37)).r - 0.5;
    let th = i.b.z * 0.5 * mix(0.4, 1.0, fl) * air;
    let prof = sqrt(max(1.0 - u * u * 0.8, 0.0));
    p += Vv * 0.6 * air - n * 0.25 * (1.0 - air) + sd * u * hw * EXT * (1.0 + bn * 0.2 * R_bulge()) + nf * (prof * th * 0.6 + bn * 1.0 * th * R_bulge());
    n = un(nf + sd * u * 0.3 * air);
    q = vec4f(u * EXT, e, u * i.s.w * EXT, i.a.x);
    vel = T * i.b.x;
    var tail = 1.0;
    if (D.w < -50.0) { let tEnd = samp(si, 1.0, 0u).w; tail = saturate((tEnd - i.n.w) / 0.8); }
    let after = (1.0 - air) * step(B.w + 0.05, i.n.w);
    o.f = vec4f(fl, air, i.a.z, i.b.w * (1.0 - after));
    o.T.w = tail; o.gl = vec4f(glassLen(si), rankOf(si), B.x, dropOf(si));
    o.id = vec4f(kind, B.z, select(-1e3, C.y, D.w > -50.0), B.w);
    if (inner > 0.5) { o.f.x = 0.0; p = vec3f(0.0, -1e4, 0.0); }
  } else {
    let onSea = i.b.w;
    fl = flowDown(si, C.w - B.w);
    var c = C.xyz;
    if (onSea < 0.5) { c = i.p.xyz; fl = flowDown(si, i.n.w - B.w); }
    let R = i.s.w * fk * mix(0.7, 1.0, sqrt(fl));
    let fw = vec3f(-sd.z, 0.0, sd.x);
    let ang = i.a.x; let rr = i.a.y;
    let dirv = sd * cos(ang) + fw * sin(ang);
    if (kind < 1.5) {
      let hv = texNoise(vec2f(cos(ang) * 0.15 + B.z * 0.1 + t * 0.06, sin(ang) * 0.15 + rr * 0.2 - t * 0.05)).r - 0.5;
      let heave = 1.0 + 0.3 * sin(t * 2.4 + cos(ang) * rr * 3.0 + B.z);
      let rad = R * 1.15;
      let hgt = R * 0.14 * R_boil() * (0.5 + 0.5 * fl) * pow(max(1.0 - rr * rr, 0.0), 0.8) * max(1.0 + hv * 3.5, 0.2) * heave;
      let off = sd * cos(ang) * rad * rr + fw * sin(ang) * rad * 0.8 * rr;
      p = c + off + fw * R * 0.25 + vec3f(0.0, max(hgt, 0.0) + 0.25 - 0.6 * rr * rr, 0.0);
      n = un(vec3f(0, 1, 0) + dirv * rr * 1.0);
      vel = dirv * 3.0;
    } else {
      let rad = R * 2.6 * R_lace();
      let fwdk = mix(0.45, 1.6, smoothstep(-0.5, 0.5, sin(ang)));
      p = c + sd * cos(ang) * rad * rr + fw * sin(ang) * rad * rr * fwdk + vec3f(0.0, 0.4, 0.0);
      if (onSea > 0.5 && seamActive() > 0.0) { p.y = clamp(seamHeight(p.xz), c.y - 4.0, c.y + 4.0) + 0.4; }
      n = vec3f(0, 1, 0);
      vel = dirv * 1.6;
    }
    q = vec4f(cos(ang) * rr, sin(ang) * rr, rr, R);
    o.f = vec4f(fl, onSea, i.a.z, 0.0);
    o.id = vec4f(kind, B.z, B.x, i.s.w);
  }
  o.sun = sunL(p + vec3f(0, 1, 0));
  o.pos = frame.viewProj * vec4f(p, 1.0);
  o.w = p; o.n = n; o.s = sd; o.q = q; o.vel = vel;
  return o;
}
struct O { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: VO) -> O {
  let kind = i.id.x; let t = ru.t.x; let fl = i.f.x;
  if (fl < 0.004) { discard; }
  let ci = vec2i(i.pos.xy); let uv = i.pos.xy * frame.resolution.zw;
  let z = frame.params.z / max(i.pos.z, 1e-9);
  let sz = linearDepth(textureLoad(sceneDepthCopy, ci, 0));
  let V = un(frame.camPos.xyz - i.w);
  let amb = ambL(); let fd = formDir();
  var pc: vec3f; var alpha: f32;
  if (kind < 0.5) {
    let inner = step(0.1, kind);
    let seed = i.id.y;
    let u = i.q.x; let e = i.q.y; let xm = i.q.z; let s = i.q.w;
    let air = i.f.y; let fall = i.f.z; let pre = i.f.w; let gnd = 1.0 - air;
    let tt = e / VREF + t;
    let after = gnd * step(i.id.w + 0.05, tt);
    let speed = length(i.vel);
    let soft = saturate((sz - z + mix(2.0, 2.0, air)) / mix(1.6, 1.2, air));
    if (soft <= 0.0) { discard; }
    let Q = vec3f(xm, e, seed + inner * 17.0);
    let cl = clumpN(Q);
    let rk = i.gl.y; let bk = R_body();
    let leadK = mix(R_x4(), 1.0, smoothstep(0.0, 0.4, rk));
    let prog = fall / i.gl.w;
    let tear = saturate(R_split() * (mix(0.95, 0.7 + 0.4 * smoothstep(0.0, 0.35, prog), air) + (1.0 - fl) * 0.4));
    let st = strands(u, e, seed, tear, fl, prog, s, gnd, rk, i.gl.z);
    let rag = (texNoise(vec2f(xm * 0.06 + seed * 0.3, e * 0.014)).r - 0.5) * 5.0;
    let tail = i.T.w;
    let heavy = smoothstep(0.3, 1.0, st.w);
    let full = bk * smoothstep(0.4, 0.9, st.w) * (1.0 - 0.3 * rk);
    let slit = texNoise(vec2f(xm * 0.07 + seed * 0.11 + cl.z * 0.03, s * 0.012 + e * 0.004)).r;
    let cutIn = smoothstep(0.56, 0.66, slit) * 3.0 * air * smoothstep(0.05, 0.4, prog) * (1.0 - 0.5 * full) * saturate(R_split()) * (1.0 - 0.5 * saturate(leadK - 1.0));
    let thick = st.x - (1.0 - tail) * 3.0 - gnd * 0.5 - cutIn;
    let near = 1.0 - smoothstep(1.0, 2.6, thick);
    let ragged = (cl.x * 1.0 + rag * 0.8 + cl.y * 0.5) * near * mix(0.7, 1.2, saturate(prog * 1.5 + gnd)) * mix(1.0, 0.6, full);
    let cover = smoothstep(0.0, mix(1.0, 0.6, full), thick + ragged) * (1.0 - smoothstep(EXT - 0.15, EXT, abs(u)));
    if (cover < 0.01) { discard; }
    let body = smoothstep(0.2, 2.6, thick);
    let o = vec2f(fract(seed * 0.137), fract(seed * 0.713));
    let since = fall / i.gl.x;
    let tongue = (st.z - 0.5) * 0.6 + rag * 0.15;
    let patchN = texNoise(vec2f(xm * 0.025 + o.x + st.z, e * 0.014 + o.y)).r;
    let patchy = smoothstep(0.46, 0.6, patchN + 0.1 * smoothstep(0.3, 1.0, prog) + 0.06 * heavy);
        let pour = smoothstep(0.3, 1.3, since + tongue + cl.z * 0.15 + (leadK - 1.0) * 0.5) * mix(0.45, 1.1, heavy) * mix(1.0, 0.7, rk) * leadK;
    let landed = smoothstep(3.0, 8.0, fall) * after;
    let steep = smoothstep(0.3, 0.7, -i.T.y) * gnd;
    let hug = 1.0 - smoothstep(0.3, 2.5, i.w.y - mapAt(i.w.xz).z);
    let slide = hug * (1.0 - smoothstep(0.75, 0.95, -i.T.y));
    var churn = mix(max(landed * 0.7, steep * 0.6) * mix(0.4, 1.0, patchy), pour * mix(1.0, 0.75, slide) * mix(saturate(0.15 + (leadK - 1.0) * 0.4), 1.0, patchy), air);
    churn = max(churn * (1.0 - bk * gnd), full * smoothstep(0.6, 1.0, air) * smoothstep(0.2, 0.6, prog + tongue * 0.3) * mix(0.6, 1.2, patchy));
    let energy = mix(mix(0.5, 0.8, bk), 1.0, smoothstep(0.1, 0.8, fl)) * mix(0.75, 1.0, body) * mix(mix(0.6, 1.0, smoothstep(4.0, 8.0, speed)), 1.0, air);
    let white = saturate(R_white() * churn * energy);
    let th = (0.5 - white) * 2.8; let cr = R_crisp();
    let fr = smoothstep(th - cr, th + cr, cl.x) * smoothstep(0.05, 0.2, white);
    let deep = smoothstep(th, th + 1.4, cl.x);
    let tq = vec2f(xm, e) + vec2f(cl.z * 0.5, 0.0);
    let tn = texNoise(tq * vec2f(0.07, 0.016) + o);
    let gate = smoothstep(0.5, 0.65, texNoise(tq * vec2f(0.03, 0.014) + o + 0.6).r + 0.06 * churn);
    let foamT = (1.0 - smoothstep(0.0, 0.035, abs(tn.r - 0.5))) * gate * gnd * mix(0.5, 1.0, fl);

    var N0 = un(i.n);
    if (dot(N0, V) < -0.2) { N0 = -N0; }
    N0 = un(N0 + i.s * st.y * mix(0.5, 0.8, air));
    N0 = un(N0 + V * max(0.2 - dot(N0, V), 0.0));
    let rq = vec2f(xm, e);
    let r0 = ripple(rq, o); let rx = ripple(rq + vec2f(0.4, 0.0), o) - r0; let ry = ripple(rq + vec2f(0.0, 0.5), o) - r0;
    let d = 0.25 * R_clump();
    var lamc = 0.0;
    if (fr > 0.01) {
      let hx = clumpN(Q + vec3f(d, 0, 0)).w - cl.w; let hy = clumpN(Q + vec3f(0, d * 1.5, 0)).w - cl.w;
      let N = un(N0 - (i.s * hx + i.T.xyz * hy) * 3.0 * RELIEF);
      lamc = dot(N, fd) - dot(N0, fd);
    }
    let Nr = un(N0 - (i.s * rx + i.T.xyz * ry) * mix(1.6, 1.0, air) * R_form());
    let base = frothL(i.w, N0, V, i.sun, amb);
    let fc = base * clamp(1.0 + (lamc * 1.2 + (deep - 0.55) * 0.4 + (cl.w - 0.6) * 0.4 + cl.y * 0.08) * RELIEF * R_form(), 0.55, 1.35);

    let depth = (0.3 + 0.7 * body) * mix(0.5, 1.0, fl) * R_gap();
    let lens = Nr - un(i.n) * sign(dot(i.n, V) + 1e-3);
    let bendv = vec2f(dot(lens, frame.camRight.xyz), -dot(lens, frame.camUp.xyz)) * (0.012 + 0.02 * depth) * R_x1() * mix(0.6, 1.0, air);
    let behind = textureSampleLevel(sceneColorCopy, sampClamp, clamp(uv + bendv, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
    let trans = exp(-vec3f(0.55, 0.36, 0.4) * depth);
    let mu = max(dot(Nr, V), 0.05);
    let F = clamp((0.05 + 0.9 * pow(1.0 - mu, 4.0)) * R_gloss(), 0.0, 0.8);
    let rv = reflect(-V, Nr);
    let catchL = smoothstep(0.1, 0.9, (dot(Nr, fd) - dot(N0, fd)) * 1.5 + 0.35 + r0 * 0.45);
    let far = smoothstep(50.0, 160.0, z);
    let gq = vec2f(xm * 0.09 + st.z * 3.0 + cl.z * 0.03, e * 0.03 + o.y);
    let gn = texNoise(gq);
    let glint = smoothstep(mix(0.58, 0.55, far), mix(0.68, 0.67, far), gn.r) * (0.4 + 0.6 * smoothstep(0.2, 0.8, abs(st.y)));
    let glint2 = smoothstep(0.6, 1.0, catchL) * 0.5;
    let edgeL = (glint + glint2 * 0.6) * air * R_gloss() * mix(0.5, 0.7, far) * min(leadK, 1.6);
    let silver = mix(vec3f(luminance(base)), base, 0.5);
    let sky = max(skyR(rv, 0.1), silver * 0.6) * (0.5 + 0.9 * max(catchL, saturate(edgeL)));
    let key = normalize(frame.camRight.xyz * 0.75 * sign(dot(frame.keyDir.xyz, frame.camRight.xyz) + 0.01) + frame.camUp.xyz * 0.5 - frame.camFwd.xyz * 0.6);
    let hv = normalize(key + V);
    let spec = pow(saturate(dot(Nr, hv)), 60.0) * 0.4 * R_gloss() * catchL;
    let sheen = saturate(min(F, mix(0.8, 0.3, air)) * mix(0.2, 1.2, catchL) * mix(1.0, 0.6, air) + 0.05 * catchL * R_gloss() * gnd + edgeL * 0.7);
    let kb = 0.65;
    let tr = dot(trans, vec3f(0.33));
    let thru = tr * (1.0 - sheen);
    var wc = behind * trans * (1.0 - sheen) * kb + sky * sheen + silver * spec * 0.6;
    var wa = 1.0 - thru * (1.0 - kb);
    let fineV = texNoise(vec2f(xm * 0.1 + o.y + cl.z * 0.06, e * 0.025 + o.x)).r;
    let wisp = smoothstep(0.48, 0.68, fineV) * (0.4 + 0.6 * saturate(cl.x * 0.5 + 0.6));
    let veil = saturate((0.02 + 0.5 * wisp * wisp * 1.3 + 0.08 * saturate(prog) + 0.3 * full) * air * mix(0.6, 1.0, body) * mix(0.7, 1.0, heavy) * R_x2() * min(leadK, 1.5) * mix(0.6, 1.0, fl));
    wc = mix(wc, silver * 0.85, veil); wa = mix(wa, 1.0, veil);

    let fa = max((1.0 - exp(-3.0 * (0.6 + 0.4 * deep) * mix(0.7, 1.0, body))) * fr * mix(0.85, 0.95, full), foamT * 0.55);
    pc = mix(wc, fc + silver * spec * 0.3, saturate(fa));
    alpha = mix(wa, 1.0, saturate(fa));
    let fade = cover * smoothstep(0.0, 0.1, fl) * smoothstep(0.3, 3.0, s + cl.x * 1.2) * soft * smoothstep(-1.0, 0.6, i.w.y - i.id.z) * smoothstep(0.0, 0.4, tail) * mix(1.0, 0.55, saturate(R_x4() - 1.0) * smoothstep(0.3, 1.0, rk)) * mix(0.45 * R_x3(), 1.0, mix(air, smoothstep(0.7, 1.0, air) * smoothstep(0.0, 0.12, prog), bk));
    pc *= fade; alpha *= fade;
    if (R_debug() > 0.5) { pc = vec3f(air, churn, body) * cover; alpha = cover; }
  } else if (kind < 1.5) {
    let rr = i.q.z; let seed = i.id.y;
    let soft = saturate((sz - z + 1.2) / 1.6);
    let m = i.q.xy * i.q.w * 1.4;
    let ph = fract(t * 0.7); let ph2 = fract(t * 0.7 + 0.5); let wgt = abs(ph * 2.0 - 1.0);
    let d = i.q.xy / max(rr, 0.05);
    let sc = vec2f(1.0, R_stretch());
    let c1 = clumpN(vec3f((m - d * ph * 2.5) * sc, seed + floor(t * 0.7) * 3.1));
    let c2 = clumpN(vec3f((m - d * ph2 * 2.5) * sc, seed + 7.0 + floor(t * 0.7 + 0.5) * 3.1));
    let cl = mix(c1, c2, wgt) * inverseSqrt(wgt * wgt + (1.0 - wgt) * (1.0 - wgt));
    let thick = (1.0 - rr) * 2.4 - 0.7;
    let cover = smoothstep(0.0, 1.0, thick + cl.x * 1.1) * (1.0 - smoothstep(0.7, 1.0, rr));
    let N = un(i.n + vec3f(cl.y, 0.0, cl.z) * 0.4);
    let col = frothL(i.w, N, V, i.sun, amb) * clamp(0.9 + cl.x * 0.15 + (cl.w - 0.8) * 0.35, 0.55, 1.3);
    alpha = cover * 0.4 * mix(1.0 - R_body(), 1.0, i.f.y) * smoothstep(0.0, 0.2, fl) * soft * saturate(R_boil());
    pc = col * alpha;
  } else {
    let rr = i.q.z;
    let soft = saturate((sz - z + 1.8) / 1.8);
    let m = i.w.xz;
    let ph = fract(t * 0.4); let ph2 = fract(t * 0.4 + 0.5); let wgt = abs(ph * 2.0 - 1.0);
    let d = i.vel.xz;
    let n1 = texNoise((m - d * ph * 2.5) / 18.0); let n2 = texNoise((m - d * ph2 * 2.5) / 18.0 + 0.37);
    let nn = mix(n1, n2, wgt);
    let grp = texNoise(m / 70.0 + vec2f(t * 0.004, i.id.y)).r;
    let amt = (1.0 - smoothstep(0.25, 1.0, rr)) * smoothstep(0.42, 0.6, grp + 0.15 * (1.0 - smoothstep(0.2, 0.6, rr)));
    let web = 1.0 - smoothstep(0.05, 0.2 + 0.5 * amt, nn.b);
    let lace = saturate(web * amt * 1.3 + (nn.r - 0.55) * 2.0 * amt);
    let halo = (1.0 - smoothstep(0.15, 0.55, rr)) * 0.18;
    let fc = frothL(i.w, vec3f(0, 1, 0), V, i.sun, amb) * 0.85;
    let a1 = lace * 0.6;
    alpha = max(a1, halo) * smoothstep(0.0, 0.2, fl) * soft * saturate(R_lace());
    pc = mix(fc * vec3f(0.3, 0.45, 0.45), fc, saturate(a1 / max(a1 + halo, 0.01) * 1.3)) * alpha;
  }
  let g = saturate(ru.t.y * R_alpha());
  alpha = saturate(alpha) * g; pc *= g;
  if (alpha < 0.004) { discard; }
  var o: O; o.c = vec4f(pc, alpha);
  let dt = min(frame.camFwd.w, 0.05);
  o.v = velocityFromClip(frame.viewProjNJ * vec4f(i.w, 1.0), frame.prevViewProjNJ * vec4f(i.w - i.vel * dt, 1.0));
  return o;
}`;

export const SPRAY =
  HEAD +
  /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) c: vec4f, @location(2) @interpolate(flat) k: vec4f, @location(3) @interpolate(flat) k2: vec4f };
fn rnd3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 77u)) >> vec3u(8u)) / 16777216.0; }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2, 2, 2, 1);
  let nS = u32(ru.g.w); let si = ii % nS;
  let B = SD[si * 4u + 1u]; let C = SD[si * 4u + 2u]; let D = SD[si * 4u + 3u];
  let onRock = select(0.0, 1.0, D.w < -50.0);
  let t = ru.t.x; let h = rnd3(ii, 1u); let h2 = rnd3(ii, 2u);
  let quad = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var p: vec3f; var vel: vec3f; var r: f32; var al: f32; var el = 1.0; var kind = 0.0; var nrm = vec3f(0, 1, 0); var shade = 1.0;
  if (h.x < 0.5) {
    let t0 = B.w; let t1 = select(min(C.w + 0.1, samp(si, 1.0, 0u).w), C.w + 0.2, onRock > 0.5);
    let span = max(t1 - t0, 0.5);
    let cyc = (t + h.y * span) / span; let ph = fract(cyc); let gen = u32(cyc + 100.0);
    let g = rnd3(ii, gen + 10u);
    let tt = t0 + ph * span;
    var lo = 0.0; var hi = 1.0;
    for (var k = 0; k < 8; k++) { let mid = 0.5 * (lo + hi); if (samp(si, mid, 0u).w < tt) { lo = mid; } else { hi = mid; } }
    let P = samp(si, lo, 0u); let S = samp(si, lo, 1u); let Nn = samp(si, lo, 2u);
    if (Nn.w < 0.5 || P.y < D.w - 0.3) { return o; }
    let fl = flowDown(si, tt - B.w);
    if (fl < 0.03) { return o; }
    let rk = saturate(S.y * R_rank());
    let hw = S.w * mix(0.7, 1.0, sqrt(fl)) * R_width() * fillK(B) * mix(1.0, 0.85, rk) * 0.8;
    let e = (tt - t) * VREF;
    let P2 = samp(si, lo + 0.03, 0u);
    let T = un(P2.xyz - P.xyz + vec3f(0, -1e-3, 0));
    let lobe = h.z < 0.25;
    let side = select(-1.0, 1.0, g.x > 0.5);
    let u = select(side * (0.8 + 0.4 * g.y), (g.x * 2.0 - 1.0) * 1.0, lobe);
    let cl = clumpN(vec3f(u * S.w, e, B.z));
    let on = smoothstep(select(0.0, 0.8, lobe), 1.5, cl.x) * step(abs(u) * 0.45, fl) * step(h2.x, (0.15 + 0.8 * R_white()) * mix(1.0, 0.5, rk));
    if (on <= 0.01) { return o; }
    let grow = smoothstep(0.5, 8.0, Nn.w); let gL = glassLen(si);
    vel = T * 10.0;
    if (lobe) {
      p = P.xyz + vec3f(S.x, 0.0, S.z) * u * hw + Nn.xyz * (0.8 + 1.0 * g.z + 0.6 * grow);
      r = (0.18 + 0.45 * h2.y * h2.y) * min(R_clump(), 2.0) * 0.6 * (0.6 + 0.6 * grow) * mix(0.6, 1.0, fl); el = 1.6 + 1.2 * h2.z;
      al = on * smoothstep(gL * 1.0, gL * 2.0, Nn.w) * smoothstep(0.03, 0.2, fl) * 0.9 * R_lobes();
      kind = 1.0; nrm = un(Nn.xyz + vec3f(S.x, 0.0, S.z) * u);
    } else {
      let outw = side * (0.1 + 1.8 * g.z * g.z) * grow;
      p = P.xyz + vec3f(S.x, 0.0, S.z) * (u * hw + outw) + Nn.xyz * (0.4 + 2.0 * h2.x * h2.x * grow);
      r = (0.05 + 0.11 * h2.y * h2.y) * ru.t.w; el = 3.0 + 5.0 * h2.z;
      al = on * smoothstep(gL * 0.6, gL * 1.5, Nn.w) * smoothstep(0.03, 0.2, fl) * 0.5;
    }
  } else {
    let fl = flowDown(si, C.w - B.w);
    if (fl < 0.03) { return o; }
    let fw = vec3f(D.x, 0.0, D.y); let sd = vec3f(-D.y, 0.0, D.x);
    let R = B.x * 0.5 * R_width() * fillK(B) * mix(1.0, 0.85, rankOf(si)) * mix(0.7, 1.0, sqrt(fl)) * mix(1.0, 0.7, onRock) * 0.85;
    if (h.x < 0.58) {
      let life = 0.9 + 0.9 * h.y;
      let cyc = t / life + h.z; let a = fract(cyc); let g = rnd3(ii, u32(cyc) + 90u);
      let across = (g.x * 2.0 - 1.0);
      let ang = across * 1.9 + (g.y - 0.5);
      let dv = fw * cos(ang) + sd * sin(ang);
      let root = C.xyz + sd * across * R * 0.75 + fw * (g.y - 0.3) * R * 0.5;
      let reach = R * (0.15 + 0.35 * g.z);
      let heave = 0.8 + 0.45 * sin(t * 2.4 + across * 3.0 + B.z);
      let top = min(R, 5.0) * (0.08 + 0.28 * h2.x) * heave * R_boil() * mix(1.0, 0.6, onRock) * (0.5 + 0.5 * fl);
      let arc = sin(min(a * 1.15, 1.0) * 3.14159);
      p = root + dv * reach * a + vec3f(0, top * arc + 0.1, 0);
      vel = dv * 2.0 + vec3f(0, 2.0 * (0.5 - a), 0);
      r = clamp(R * (0.08 + 0.16 * h2.y * h2.y + 0.03), 0.35, 1.2) * (0.55 + 0.6 * a); el = 1.3;
      al = 0.55 * smoothstep(0.0, 0.2, a) * (1.0 - smoothstep(0.55, 1.0, a)) * smoothstep(0.03, 0.25, fl) * saturate(R_boil());
      kind = 1.0; nrm = un(dv * 0.8 + vec3f(0, 1.0, 0)); shade = mix(0.72, 1.08, arc);
    } else if (h.x < 0.585) {
      let life = 2.0 + h.y; let cyc = t / life + h.z; let a = fract(cyc); let g = rnd3(ii, u32(cyc) + 190u);
      p = C.xyz + sd * (g.x - 0.5) * R * 2.2 + fw * R * (0.3 + 1.2 * a) + vec3f(0, 0.8 + R * 0.6 * a * g.y + 0.5, 0);
      vel = fw; r = R * (0.5 + 0.6 * a); el = 1.0; kind = 2.0;
      al = 0.04 * R_spray() * sin(a * 3.14159) * smoothstep(0.05, 0.4, fl) * (1.0 - onRock * 0.6);
    } else {
      let life = 0.6 + 0.8 * h.y;
      let cyc = t / life + h.z; let age = fract(cyc) * life; let g = rnd3(ii, u32(cyc) + 50u);
      let ang = (g.x - 0.5) * 4.0;
      let dv = fw * cos(ang) + sd * sin(ang);
      if (h2.x > 0.45) { return o; }
      let up = (3.0 + 6.0 * g.y * g.y) * (0.5 + 0.5 * fl) * mix(1.0, 0.6, onRock);
      let v0 = dv * (1.5 + 5.0 * g.z) + vec3f(0, up, 0);
      p = C.xyz + sd * (h2.x - 0.5) * R * 2.0 + dv * R * 0.5 + v0 * age - vec3f(0, 4.9 * age * age, 0);
      vel = v0 - vec3f(0, 9.8 * age, 0);
      if (p.y < C.y - 0.3) { return o; }
      r = (0.05 + 0.13 * h2.y * h2.y * h2.y) * ru.t.w; el = 1.5 + 2.5 * h2.z;
      al = 0.5 * smoothstep(0.03, 0.25, fl) * (1.0 - smoothstep(0.6, 1.0, age / life));
    }
  }
  let V = un(frame.camPos.xyz - p);
  let z = dot(p - frame.camPos.xyz, frame.camFwd.xyz);
  let pm = 2.0 * z * frame.camRight.w * frame.resolution.w;
  let rr = max(r, pm * 0.8);
  if (kind < 0.5) { al = min(al * (r / rr) * 1.6, 0.8) * R_spray(); }
  if (al < 0.01) { return o; }
  var ax = vel - V * dot(vel, V); ax = select(frame.camUp.xyz, un(ax), length(ax) > 0.1);
  let sx = cross(V, ax);
  let w = p + sx * quad.x * rr + ax * quad.y * rr * el;
  o.pos = frame.viewProj * vec4f(w, 1.0);
  o.q = vec4f(quad, z, rr);
  o.c = vec4f(frothL(p, un(nrm + V * 0.5 + vec3f(0, 0.5, 0)), V, sunL(p), ambL()) * shade, al);
  let fd = formDir();
  o.k = vec4f(kind, h2.z * 7.0 + h.y, dot(fd, sx), dot(fd, ax));
  let vv = velocityFromClip(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(p - vel * min(frame.camFwd.w, 0.05), 1.0));
  o.k2 = vec4f(vv, h2.x, 0.0);
  return o;
}
struct O { @location(0) c: vec4f, @location(1) v: vec2f };
@fragment fn fs(i: VO) -> O {
  let r2 = dot(i.q.xy, i.q.xy); if (r2 > 1.0) { discard; }
  let sz = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  var a: f32; var c = i.c.rgb;
  if (i.k.x > 1.5) {
    let n = texNoise(i.q.xy * 0.1 + vec2f(i.k.y, i.k.y * 1.7)).r;
    a = i.c.a * (1.0 - r2) * (1.0 - r2) * saturate(n * 3.0 - 0.6) * saturate((sz - i.q.z) / 3.0);
  } else if (i.k.x > 0.5) {
    let uvn = i.q.xy * 0.13 + vec2f(i.k.y, i.k.y * 1.7);
    let n = texNoise(uvn); let n2 = texNoise(uvn * 2.3 + 0.3);
    let f = (1.0 - r2) * 1.3 + (n.r - 0.5) * 3.2 + (0.45 - n.g) * 1.3 + (0.45 - n2.g) * 0.7;
    a = i.c.a * smoothstep(0.25, 0.75, f) * saturate((sz - i.q.z + i.q.w * 0.4) / max(i.q.w, 0.5));
    let nl = texNoise(uvn + i.k.zw * 0.03);
    c *= clamp(1.0 + dot(i.q.xy, i.k.zw) * 0.6 + (nl.g - n.g) * 1.8 + (0.45 - n2.g) * 0.5, 0.5, 1.35);
  } else {
    a = i.c.a * (1.0 - r2) * saturate((sz - i.q.z) / 0.5);
  }
  a = saturate(a * ru.t.y * R_alpha());
  if (a < 0.003) { discard; }
  var o: O; o.c = vec4f(c * a, a); o.v = i.k2.xy;
  return o;
}`;

export const WET =
  HEAD +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * frame.resolution.zw;
  let d = textureLoad(sceneDepthCopy, vec2i(fc.xy), 0);
  if (d <= 0.0) { discard; }
  let p = worldFromDepth(uv, d);
  let q = (p.xz - ru.g.xy) / ru.g.z;
  if (any(q < vec2f(1.0)) || any(q > ru.g2.xy - 1.0)) { discard; }
  let m = mapAt(p.xz);
  let near = 1.0 - smoothstep(1.5, 4.0, abs(p.y - m.z));
  let t = ru.t.x;
  var w = m.y * near * smoothstep(m.w, m.w + 0.6, t) * smoothstep(ru.t.z - 1.0, ru.t.z + 1.0, p.y);
  w *= smoothstep(m.x - 0.5, m.x + ru.g2.z, t);
  if (w < 0.01) { discard; }
  let n = volNoise(p / vec3f(9.0, 20.0, 9.0)).a;
  let k = saturate(w * R_wet() * (0.7 + 0.6 * n)) * ru.t.y;
  return vec4f(0.0, 0.0, 0.0, k * 0.55);
}`;
