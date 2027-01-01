//
export const layoutWGSL = (C) => /*wgsl*/ `
const KEYS = ${C.KEYS}u; const KA = ${C.KA.toFixed(5)}; const KC = ${C.c.toFixed(7)}; const LIFE = ${C.life.toFixed(4)};
const NV = ${C.NV}u; const SL = ${C.SL}u; const NL = ${C.NL}u; const NSLUG = ${C.N}u; const NGRP = ${C.G}u;
// a: t, span, group, e1.x | b: exhaust mass, soot mass, r0, e1.z | c: e2.x, e2.z, water share, pulse | d: flow, floor, mean rate, mean soot rate
struct Slug { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
fn restOff(s0: Slug, L0: vec4f, r0: f32, tb: f32) -> vec3f {
  let wob = 1.0 + 0.15 * sin(tb * 11.0 + L0.z * 2.0 + L0.y * 2.0) + 0.08 * sin(tb * 27.0 - L0.z * 3.0 + 1.3);
  let ang = L0.z + 0.5 * sin(tb * 1.7);
  return (vec3f(s0.a.w, 0.0, s0.b.w) * cos(ang) + vec3f(s0.c.x, 0.0, s0.c.y) * sin(ang) + vec3f(0.0, L0.y, 0.0)) * (L0.x * r0 * wob);
}

fn kickOf(v: f32) -> f32 { return saturate(2.0 * fract(v)); }
fn workOf(v: f32) -> f32 { return floor(v) / 100.0; }
fn keyF(age: f32) -> f32 { return clamp(log(1.0 + max(age, 0.0) / KA) / KC, 0.0, f32(KEYS) - 1.001); }
fn keyAge(k: f32) -> f32 { return KA * (exp(KC * k) - 1.0); }
`;

export const simWGSL = (C) =>
  layoutWGSL(C) +
  /*wgsl*/ `
@group(0) @binding(0) var<storage, read> slugs: array<Slug>;
@group(0) @binding(1) var<storage, read> keys: array<vec4f>;
@group(0) @binding(2) var<storage, read> vkeys: array<vec4f>;
@group(0) @binding(3) var<storage, read> modes: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> traj: array<vec2u>;
@group(0) @binding(5) var<uniform> U: array<vec4f, 4>;
@group(0) @binding(7) var<storage, read> rolls: array<vec4f>;
@group(0) @binding(6) var<storage, read> grp: array<vec4f>; // t0, centre slug, first, end
const NM = ${C.NM}u; const NH = ${C.NH}u;
// divergence-free swirl of one shed eddy
fn swirl(i: i32, x: vec3f, t: f32) -> vec3f {
  if (i < 0 || i >= ${C.NR}) { return vec3f(0.0); }
  let b = u32(i) * 3u; let Bv = rolls[b + 1u]; let D = rolls[b + 2u];
  let age = t - D.z - D.x; if (age <= 0.0 || age >= Bv.w) { return vec3f(0.0); }
  let A = rolls[b]; let kf = keyF(t - D.z); let k = u32(kf); let ci = (u32(D.y) * KEYS + k) * 2u; let c = mix(keys[ci], keys[ci + 2u], kf - f32(k));
  let r = x - (c.xyz + A.xyz * c.w); let R = A.w * c.w; let q = dot(r, r) / (R * R);
  if (q > 6.0) { return vec3f(0.0); }
  let env = sin(3.14159 * age / Bv.w);
  return cross(Bv.xyz, r) * (exp(-q) * env * env * 2.0);
}
fn hsh(x: u32) -> f32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h; return f32(h) / 4294967296.0; }
fn vn(x: f32, s: u32) -> f32 { let i = floor(x); let f = x - i; let k = u32(i32(i) + 100000) * 9781u + s * 6271u; return mix(hsh(k), hsh(k + 9781u), f * f * (3.0 - 2.0 * f)); }
fn turbD(p: vec3f, q: vec3f, t: f32, lo: u32, hi: u32) -> vec3f {
  var v = vec3f(0.0); let base = NL * 2u;
  for (var i = lo; i < min(hi, NM); i++) { let k = modes[base + i * 2u]; let a = modes[base + i * 2u + 1u]; let ph = k.w * t + a.w; v += a.xyz * (sin(dot(k.xyz, p) + ph) - sin(dot(k.xyz, q) + ph)); }
  return v;
}
struct Car { p: vec4f, v: vec4f };
fn car(n: u32, kf: f32) -> Car {
  let k = u32(kf); let f = kf - f32(k); let i = (n * KEYS + k) * 2u;
  return Car(mix(keys[i], keys[i + 2u], f), mix(keys[i + 1u], keys[i + 3u], f));
}
fn induct(g: u32, kf: f32, x: vec3f) -> vec3f {
  // regularised Biot-Savart; the core is stretched along its own axis as the ring breaks into filaments
  let k = u32(kf); let f = kf - f32(k); let i0 = (g * KEYS + k) * NV * 2u; var u = vec3f(0.0);
  for (var e = 0u; e < NV; e++) {
    let i = i0 + e * 2u; let c = mix(vkeys[i], vkeys[i + NV * 2u], f); let A = mix(vkeys[i + 1u], vkeys[i + 1u + NV * 2u], f); let a = A.xyz;
    var r = x - c.xyz; let ax = a / max(length(a), 1e-6);
    r -= ax * dot(r, ax) * A.w;
    let d2 = dot(r, r) + c.w * c.w + 1e-4; u += cross(a, r) * (0.0795775 / (d2 * sqrt(d2)));
  }
  return u;
}
fn lim(v: vec3f, m: f32) -> vec3f { let l = length(v); return v * (m / sqrt(m * m + l * l)); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let tid = id.x + u32(U[0].x); let slice = tid / NL; let lane = tid % NL; let n = slice / SL;
  if (n >= NSLUG - 1u) { return; }
  let s0 = slugs[n]; let s1 = slugs[n + 1u];
  let L0 = modes[lane * 2u]; let L1 = modes[lane * 2u + 1u];
  let fr = (f32(slice % SL) + L0.w) / f32(SL);
  let tb = mix(s0.a.x, s1.a.x, fr);
  let e1 = vec3f(s0.a.w, 0.0, s0.b.w); let e2 = vec3f(s0.c.x, 0.0, s0.c.y);
  let r0 = mix(s0.b.z, s1.b.z, fr);
  let pulse = mix(s0.c.w, s1.c.w, fr); let kick = mix(kickOf(s0.d.w), kickOf(s1.d.w), fr);
  let ang = L0.z + 0.5 * sin(tb * 1.7);
  let ca = cos(ang); let sa = sin(ang);
  var o = restOff(s0, L0, r0, tb) - vec3f(0.0, 0.1, 0.0);
  let g = u32(s0.a.z); let G0 = grp[g];
  let gm = max(g, 1u) - 1u; let gx = min(g + 1u, NGRP - 1u);
  let gcT = slugs[u32(G0.y)].a.x;
  let other = select(gm, gx, tb > gcT); let goT = slugs[u32(grp[other].y)].a.x;
  let wO = select(0.5 * saturate((tb - gcT) / select(goT - gcT, 1.0, abs(goT - gcT) < 1e-3)), 0.0, other == g);
  let wind = U[1].xyz;
  let off = vec3f(tb * 1.3, tb * 0.5, -tb * 0.8);
  // strands on the lee side peel off into the wake in irregular runs
  let lee = smoothstep(0.1, 0.9, -sa) * smoothstep(0.45, 1.0, L0.x);
  let runs = saturate(0.5 + 0.4 * sin(tb * 7.1 + ca * 3.0 + L0.x * 4.0) + 0.3 * sin(tb * 13.3 + ca * 5.0));
  let leak = lee * runs * (0.6 + 0.8 * L1.w);
  let head = 1.0 + U[3].y * (1.0 + kick) * (pulse - 0.6) ;
  // Uneven broadening at several scales, independent above, below and on each flank, so the section swells and pinches without the centreline moving.
  let hy = clamp(L0.y * L0.x * 1.6, -1.0, 1.0);
  let up = vn(tb * 0.55, 1u) * 0.6 + vn(tb * 1.7, 2u) * 0.4;
  let dn = vn(tb * 0.45, 4u) * 0.65 + vn(tb * 1.3, 5u) * 0.35;
  let fl = mix(vn(tb * 1.3, 7u) * 0.6 + vn(tb * 2.4, 9u) * 0.4, vn(tb * 1.2, 8u) * 0.6 + vn(tb * 2.3, 10u) * 0.4, smoothstep(-0.5, 0.5, ca));
  let swellY = 1.0 + 0.8 * (mix(dn, up, smoothstep(-0.6, 0.6, hy)) - 0.5);
  let swellX = 1.0 + 0.7 * (fl - 0.5);
  let share = clamp(0.55 + (hy + 0.3 * (vn(tb * 1.7, 11u) - 0.5)) * 0.7, 0.0, 1.0); // 1 = top of the section
  let ri = i32(floor((tb - ${C.RT0.toFixed(4)}) * ${C.RR.toFixed(2)}));
  let smear = hsh(tid * 3u + 1u) + hsh(tid * 7u + 5u) - 1.0;
  var rPrev = r0;
  // old idle draught has fully evaporated and its last keys are never seen
  let lastK = select(KEYS - 1u, min(u32(keyF(9.0)) + 2u, KEYS - 1u), workOf(s0.d.w) < 0.005 && workOf(s1.d.w) < 0.005);
  for (var k = 0u; k < KEYS; k++) {
    var og = o;
    { // outer tracers gather into rounded thermals at two scales, each sector of the section on its own beat
      let ag = keyAge(f32(k)); let kk = min(f32(k), f32(KEYS) - 1.001);
      let rr_ = car(n, kk).p.w; let spv = s0.d.x;
      let outer = smoothstep(0.3, 0.75, L0.x);
      let rot_ = tb * 0.8; let sec = floor(fract((L0.z + rot_) / 6.2832) * 3.0);
      let sc_ = (sec + 0.5) * 2.0944 - rot_; let lr_ = 0.5 * (sin(sc_) * e1 + vec3f(0.0, cos(sc_), 0.0));
      for (var lv = 0u; lv < 2u; lv++) {
        let per = select(0.3, 1.6, lv == 1u); let on = select(smoothstep(0.08, 0.5, ag) * (1.0 - smoothstep(1.5, 3.5, ag)), smoothstep(1.0, 3.5, ag), lv == 1u);
        let ph = (tb + 0.5 * per * sin(tb * 0.9 + sec * 2.0) + 0.6 * per * sin(tb * 0.37 + 1.0)) / per + sec * 0.37 + f32(lv) * 0.5; let id_ = u32(i32(floor(ph)) + 50000) * 31u + u32(sec) * 7u + lv;
        let f_ = ph - floor(ph); let dt_ = (0.35 + 0.3 * hsh(id_) - f_) * per;
        let sz = 0.6 + 0.7 * hsh(id_ + 900u); let ctr = (lr_ + vec3f(0.0, (hsh(id_ + 300u) - 0.4) * 0.5, 0.0)) * rr_ * sz;
        let w_ = ${C.lobe.toFixed(3)} * (0.3 + 1.1 * hsh(id_ + 77u)) * outer * on * smoothstep(0.0, 0.18, f_) * smoothstep(1.0, 0.82, f_);
        og += (ctr + (o * 0.9 - ctr) * 0.5 + e2 * (clamp(dt_ * spv, -rr_, rr_) * 0.6) - o) * w_;
      }
    }
    { // exhaust of one beat gathers into its puff, then disperses again
      let ag = keyAge(f32(k)); let t = tb + ag; let hs = slugs[u32(G0.y)]; let kk = min(f32(k), f32(KEYS) - 1.001);
      let me = mix(car(n, kk).p.xyz, car(n + 1u, kk).p.xyz, fr);
      let hc_ = car(u32(G0.y), keyF(t - hs.a.x)).p; let rel = (hc_.xyz - me) * step(0.5, 1.0 - abs(workOf(hs.d.w) - workOf(s0.d.w)));
      let edge = smoothstep(0.0, 0.1, min(tb - slugs[u32(G0.z)].a.x, slugs[min(u32(G0.w), NSLUG - 1u)].a.x - tb));
      let kb = kickOf(hs.d.w);
      let gs = min(U[3].w * mix(0.35, 0.8, kb * 0.7) + (1.0 - mix(0.35, 0.8, kb * 0.7)) * U[3].w * edge, 1.0) * mix(1.0, 1.5, kick) * smoothstep(0.02, 0.12, ag) * (1.0 - smoothstep(0.4 + 0.3 * kick, 1.1 + 0.6 * kick, ag)) * smoothstep(0.72, 1.0, hs.c.w) * mix(0.4 + 0.8 * fract(abs(G0.x) * 7.31), 1.05, kick);
      let ph_ = clamp((G0.y - f32(n) - fr + 0.6) / 2.6, -1.0, 1.0);
      let up_ = normalize(vec3f(0.0, 1.0, 0.0) - e2 * (1.6 * smoothstep(0.1, 1.0, ag)));
      let rs_ = sqrt(max(0.05, 1.0 - mix(0.85, 0.8, step(0.0, ph_)) * ph_ * ph_));
      let gq = saturate(gs); let ph2 = mix(ph_, clamp((G0.y + 1.5 - f32(n) - fr) / 3.0, -1.0, 1.0), kick);
      og += o * (mix(1.0, mix(1.35, 1.2, kick) * mix(rs_, 0.6 + 0.4 * rs_, kick), gq) - 1.0); og += lim(rel, 2.5) * gq + up_ * (ph2 * hc_.w * mix(0.8, 0.35, kick) * gq);
    }
    og += e2 * (smear * smoothstep(0.2, 2.0, keyAge(f32(k))) * 1.0);
    traj[tid * KEYS + k] = vec2u(pack2x16float(og.xy), pack2x16float(vec2f(og.z, 0.0)));
    if (k >= lastK) { break; }
    let a0 = keyAge(f32(k)); let a1 = keyAge(f32(k + 1u));
    let sub = select(select(${C.SUB}u, ${C.ref ? 3 : 1}u, a0 > 3.0), ${C.SUB}u + 1u, a0 < 1.0);
    let dt = (a1 - a0) / f32(sub);
    for (var j = 0u; j < ${C.SUB + 1}u; j++) {
      if (j >= sub) { break; }
      let age = a0 + dt * (f32(j) + 0.5); let t = tb + age; let kf = keyF(age);
      let c0 = car(n, kf); let c1 = car(n + 1u, kf);
      let cp = mix(c0.p, c1.p, fr); let cv = mix(c0.v.xyz, c1.v.xyz, fr) - wind; let r = max(cp.w, 1e-3);
      let sp = length(cv);
      // growth with the entraining section; the head of a surge blooms wider than its stem for a while
      let bloom = 1.0 + (head - 1.0) * smoothstep(0.02, 0.2, age) * (1.0 - smoothstep(0.5, 1.2, age));
      let rr = r * bloom;
      o *= pow(rr / rPrev, U[0].y); rPrev = rr;
      { let e0 = smoothstep(0.03, 0.9, age - 0.5 * dt); let e1_ = smoothstep(0.03, 0.9, age + 0.5 * dt);
        let gy = mix(1.0, swellY, e1_) / mix(1.0, swellY, e0); let gx = mix(1.0, swellX, e1_) / mix(1.0, swellX, e0);
        o = o * gx + vec3f(0.0, o.y * (gy - gx), 0.0); o += e1 * dot(o, e1) * (0.12 * dt * (1.0 - smoothstep(1.0, 2.5, age))); o.y *= 1.0 - 0.06 * dt * (1.0 - smoothstep(1.0, 2.5, age)); }
      // material on the lee side is drawn down into the wake, so the underside stays low while the top climbs
      let rise = max(cp.y - s0.d.y - 0.5, 0.0);
      let droop = (1.0 - share) * U[2].y * (0.2 + 0.8 * dn) * smoothstep(0.15, 0.8, age) * (1.0 - smoothstep(1.5, 3.5, age));
      o.y -= droop * max(cv.y, 0.0) * dt * step(o.y, rise * 0.2 + 0.3);
      let x = cp.xyz + o;
      var u = vec3f(0.0);
      if (age > 0.08 && age < ${C.VMAX.toFixed(2)}) {
        let fade = (1.0 - smoothstep(${(C.VMAX * 0.4).toFixed(2)}, ${C.VMAX.toFixed(2)}, age)) * smoothstep(0.08, 0.5, age);
        let shift = (c0.p.xyz - car(u32(G0.y), kf).p.xyz) * U[2].x;
        u += (1.0 - wO) * (induct(g, kf, o + shift) - U[3].x * induct(g, kf, shift));
        if (wO > 0.0) { u += wO * (induct(other, kf, o) - U[3].x * induct(other, kf, vec3f(0.0))); }
        u = lim(u * U[0].z * 0.9, 0.6 * sp + 1.5 + r) * fade;
      }
      if (age < 0.9 && age > 0.05) {
        // each surge curls over at its rim
        let hs = slugs[u32(G0.y)]; let hc = car(u32(G0.y), keyF(t - hs.a.x));
        let rel = x - hc.p.xyz; let hv = hc.v.xyz - wind; let dir = hv / max(length(hv), 1e-3);
        let along_ = dot(rel, dir); let radial = rel - dir * along_; let rl = length(radial); let rn = radial / max(rl, 1e-3);
        let hr = max(hc.p.w, 0.2); let d2 = vec2f(rl - hr * 0.65, along_ + hr * 0.3) / hr;
        let fall = exp(-dot(d2, d2) * 1.3) * smoothstep(0.05, 0.25, age) * (1.0 - smoothstep(0.4, 0.9, age)) * smoothstep(0.7, 1.0, hs.c.w) * fract(abs(G0.x) * 7.31);
        u += (rn * d2.y - dir * d2.x) * (fall * hr * U[3].z * 1.5 * smoothstep(0.0, 0.3, rl / hr));
      }
      var sw = vec3f(0.0);
      if (age < 7.0) { for (var q = -${C.RW}; q <= ${C.RW}; q++) { sw += swirl(ri + q, x, t); } }
      u += lim(sw, 4.0);
      let jetA = (min(sp, 12.0) * U[0].w + U[2].w * exp(-age / 4.0)) * smoothstep(0.03, 0.4, age);
      let qj = o / (0.35 + 0.45 * r) + off;
      if (jetA > 0.0) { u += turbD(qj, off, age * 2.5, NH, NM) * jetA * (0.5 + 0.6 * r); }
      u -= cv * (leak * U[2].z) * smoothstep(0.05, 0.3, age) * (1.0 - smoothstep(0.6, 2.0, age));
      u.y -= leak * U[2].z * 0.6 * smoothstep(0.3, 1.5, age) * (1.0 - smoothstep(2.0, 4.0, age));
      let xw = x - wind * t;
      let wa = U[1].w * smoothstep(0.3, 2.0, age);
      if (wa > 0.0) { u += turbD(xw, cp.xyz - wind * t, t, 0u, NH) * wa; }
      let l = length(o) / r; let lr = mix(1.1, 1.25, smoothstep(1.0, 8.0, age)) + leak * 0.3; if (l > lr) { u -= o * (l - lr) * 2.5; } u -= o * (0.06 * smoothstep(1.0, 5.0, age));
      
      o += u * dt;
      let floorY = s0.d.y - cp.y + 0.3 + 0.5 * smoothstep(1.0, 4.0, age);
      let fy = floorY + (dn - 0.5) * (1.5 + 1.2 * r) * smoothstep(0.3, 1.5, age) - 0.8 * L1.w * smoothstep(0.3, 1.5, age);
      let below = fy + 1.0 + 0.4 * r - o.y;
      if (below > 0.0 && u.y < 0.0) { o.y -= u.y * dt * smoothstep(0.0, 1.2 + 0.6 * r, below); }
      if (o.y < floorY - 3.0) { o.y = floorY - 3.0; }
    }
  }
}
`;
