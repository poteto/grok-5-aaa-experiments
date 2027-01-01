export const CODEC = /* wgsl */ `
fn spdLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn spdEnc(c0: vec3f) -> u32 {
  let c = clamp(c0, vec3f(0.0), vec3f(65000.0));
  let m = max(max(c.r, c.g), c.b);
  var e = max(-16.0, floor(log2(max(m, 1e-9)))) + 16.0;
  var s = exp2(e - 24.0);
  if (floor(m / s + 0.5) >= 512.0) { e += 1.0; s *= 2.0; }
  let q = vec3u(floor(c / s + 0.5));
  return q.r | (q.g << 9u) | (q.b << 18u) | (u32(e) << 27u);
}
fn spdDec(u: u32) -> vec3f {
  return vec3f(f32(u & 511u), f32((u >> 9u) & 511u), f32((u >> 18u) & 511u)) * bitcast<f32>(((u >> 27u) + 103u) << 23u);
}

fn spdZEnc(z: f32) -> u32 { return clamp((pack2x16float(vec2f(clamp(z, 0.01, 60000.0), 0.0)) + 1u) >> 1u, 1u, 16383u); }
fn spdZ(u: u32) -> f32 { return unpack2x16float((u & 16383u) << 1u).x; }
fn spdREnc(r: vec3f) -> u32 {
  let q = vec3u(round(saturate(r) * 63.0)); return (q.r << 14u) | (q.g << 20u) | (q.b << 26u);
}
fn spdR(u: u32) -> vec3f { return vec3f(vec3u(u >> 14u, u >> 20u, u >> 26u) & vec3u(63u)) / 63.0; }
fn spdSideEnc(a: vec4f, n: vec3f) -> u32 {
  let q = vec3u(round(saturate(a.rgb) * vec3f(63.0, 63.0, 31.0)));
  var p = n.xy / max(abs(n.x) + abs(n.y) + abs(n.z), 1e-6);
  if (n.z < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)); }
  let o = vec2u(round(saturate(p * 0.5 + 0.5) * 127.0));
  return q.r | (q.g << 6u) | (q.b << 12u) | (o.x << 17u) | (o.y << 24u) | select(0u, 0x80000000u, a.a > 0.5);
}
fn spdAlb(u: u32) -> vec4f {
  return vec4f(vec3f(f32(u & 63u) / 63.0, f32((u >> 6u) & 63u) / 63.0, f32((u >> 12u) & 31u) / 31.0), f32(u >> 31u));
}
fn spdNrm(u: u32) -> vec3f {
  let p = vec2f(f32((u >> 17u) & 127u), f32((u >> 24u) & 127u)) / 127.0 * 2.0 - 1.0;
  var n = vec3f(p, 1.0 - abs(p.x) - abs(p.y));
  let t = max(-n.z, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}

fn spdSunEnc(v: f32, o: vec3f) -> u32 {
  let q = vec3u(round(sign(o) * sqrt(min(abs(o) / 0.4, vec3f(1.0))) * 127.0) + 128.0);
  return u32(round(saturate(v) * 255.0)) | (q.x << 8u) | (q.y << 16u) | (q.z << 24u);
}
fn spdRest(u: u32) -> vec3f {
  let q = (vec3f(vec3u(u >> 8u, u >> 16u, u >> 24u) & vec3u(255u)) - 128.0) / 127.0; return q * abs(q) * 0.4;
}

fn spdVis(v: f32, wp: vec3f, n: vec3f, rest: vec3f) -> f32 {
  ssvGeoN = n; ssvLeaf = 0.0; shadowRest = rest;
  let s = liveApply(v, wp);
  if (s <= 0.0) { return 0.0; }
  return dynShadow(wp + n * select(0.01, 0.002, F.ext[32].x > 0.5) * sign(dot(n, F.sunDir.xyz))) * s;
}
`;

export const BAKE =
  CODEC +
  /* wgsl */ `
struct SpdB { inv: mat4x4f, size: vec4u, k: vec4f, j: vec4f, ev: vec4f };
@group(1) @binding(0) var<uniform> B: SpdB;
@group(1) @binding(1) var gC: texture_2d<f32>;
@group(1) @binding(2) var gN: texture_2d<f32>;
@group(1) @binding(3) var gI: texture_2d<f32>;
@group(1) @binding(4) var gA: texture_2d<f32>;
@group(1) @binding(5) var gF: texture_2d<f32>;
@group(1) @binding(6) var gZ: texture_2d<f32>;
@group(1) @binding(7) var gR: texture_2d<f32>;
@group(1) @binding(8) var<storage, read_write> acc: array<vec4u>;
@group(1) @binding(9) var<storage, read_write> mark: array<u32>;
@group(1) @binding(10) var outA: texture_storage_2d<rg32uint, write>;
@group(1) @binding(11) var outS: texture_storage_2d<r32uint, write>;

fn ld(i: u32) -> vec4f { return bitcast<vec4f>(acc[i]); }
fn st(i: u32, v: vec4f) { acc[i] = bitcast<vec4u>(v); }
fn spdK(c: vec3f) -> f32 { return 1.0 / (1.0 + spdLum(c) * B.k.x); }
fn spdKo(c: vec3f) -> f32 { return 1.0 / max(1.0 - spdLum(c) * B.k.x, 0.02); }
fn spdTone(c: vec3f) -> f32 { let v = max(spdLum(c), 0.0) * B.k.w; return pow(v / (1.0 + v), 1.0 / 2.2); }

@compute @workgroup_size(8, 8) fn first(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= B.size.xy)) { return; }
  let q = vec2i(g.xy); let i = (g.y * B.size.x + g.x) * 4u;
  let I = textureLoad(gI, q, 0);
  if (I.a <= 0.0) {
    acc[i] = vec4u(0u); acc[i + 1u] = vec4u(0u); acc[i + 2u] = vec4u(0u); acc[i + 3u] = vec4u(0u); return;
  }
  let c = textureLoad(gC, q, 0).rgb;
  var D = vec3f(0.0); var v = 0.0; var rec = 0u;
  if (B.j.x > 0.5) {
    let z0 = textureLoad(gZ, q, 0).rgb; D = max(textureLoad(gF, q, 0).rgb - z0, vec3f(0.0));
    let l = spdLum(D);
    if (l > 1e-4) {
      v = saturate(spdLum(c - z0) / l); rec = spdSunEnc(v, textureLoad(gR, q, 0).xyz);
    } else { D = vec3f(0.0); }
  }
  let k = spdK(c);
  let a = textureLoad(gA, q, 0);
  st(i, vec4f(c * k, 1.0)); st(i + 1u, vec4f(I.rgb * k, I.a)); st(i + 2u, vec4f(D, v));
  let odd = (a.a > 0.02 && a.a < 0.98) || spdLum(I.rgb) > spdLum(c) * 1.05 + 1e-3;
  acc[i + 3u] = vec4u(spdSideEnc(a, textureLoad(gN, q, 0).xyz * 2.0 - 1.0), rec, select(0u, 1u, odd), 0u);
}

@compute @workgroup_size(8, 8) fn more(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= B.size.xy)) { return; }
  let q = vec2i(g.xy); let i = (g.y * B.size.x + g.x) * 4u;
  let I = textureLoad(gI, q, 0); let A = ld(i + 1u);
  if (I.a <= 0.0 || A.a <= 0.0 || abs(I.a - A.a) > A.a * B.k.y) { return; }
  let c = textureLoad(gC, q, 0).rgb; let k = spdK(c);
  st(i, ld(i) + vec4f(c * k, 1.0)); st(i + 1u, vec4f(A.rgb + I.rgb * k, A.a));
}

var<workgroup> hit: atomic<u32>;
@compute @workgroup_size(8, 8) fn probe(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  if (all(g.xy < B.size.xy)) {
    let i = (g.y * B.size.x + g.x) * 4u; let S = ld(i + 2u); let X = acc[i + 3u];
    if (X.z != 0u) { atomicAdd(&hit, 65536u); }
    if (S.g + S.r + S.b > 0.0) {
      let z = ld(i + 1u).a;
      let ndc = (vec2f(g.xy) + 0.5) / vec2f(B.size.xy) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
      let h = B.inv * vec4f(ndc, B.j.y / z, 1.0); let wp = h.xyz / h.w;
      var fast = false;
      if (B.ev.w > 0.0) {
        let d = wp - B.ev.xyz; let al = dot(d, F.sunDir.xyz);
        fast = al < B.ev.w && length(d - F.sunDir.xyz * al) < B.ev.w;
      }
      let v = select(spdVis(S.a, wp, spdNrm(X.x), spdRest(X.y)), select(1.0, 0.0, S.a > 0.5), fast);
      if (abs(v - S.a) > 0.004) {
        let A = ld(i); let c0 = A.rgb / A.a; let c = c0 * spdKo(c0);
        if (abs(spdTone(c + S.rgb * (v - S.a)) - spdTone(c)) > B.k.z) { atomicAdd(&hit, 1u); }
      }
    }
  }
  workgroupBarrier();
  if (li == 0u) {
    let t = w.y * B.size.z + w.x; let h = atomicLoad(&hit);
    mark[t] = min((mark[t] & 0xffffu) + (h & 0xffffu), 0xffffu) | (h & 0xffff0000u);
  }
}
@compute @workgroup_size(8, 8) fn pack(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let sslot = mark[w.y * B.size.z + w.x];
  var s = vec2u(0u);
  if (all(g.xy < B.size.xy)) {
    var o = vec2u(0u); var sd = 0u;
    let i = (g.y * B.size.x + g.x) * 4u; let A = ld(i);
    if (A.a > 0.0) {
      let I = ld(i + 1u); let c = A.rgb / A.a; let c2 = min(I.rgb / A.a, c);
      var col = c; var ind = c2;
      if (B.j.z > 0.0) {
        var sc = vec3f(0.0); var si = vec3f(0.0);
        for (var k = 0; k < 9; k++) {
          if (k == 4) { continue; }
          let d = vec2i(k % 3 - 1, k / 3 - 1); let ww = select(0.5, 1.0, d.x == 0 || d.y == 0) / 6.0;
          let q = vec2u(clamp(vec2i(g.xy) + d, vec2i(0), vec2i(B.size.xy) - 1)); let j = (q.y * B.size.x + q.x) * 4u;
          let a = ld(j); let b = ld(j + 1u);
          if (a.a > 0.0 && abs(b.a - I.a) < I.a * 0.02) {
            let x = a.rgb / a.a; sc += x * ww; si += min(b.rgb / a.a, x) * ww;
          } else { sc += c * ww; si += c2 * ww; }
        }
        col = max(c + (c - sc) * B.j.z, vec3f(0.0)); ind = clamp(c2 + (c2 - si) * B.j.z, vec3f(0.0), col);
      }
      let X = acc[i + 3u];
      o = vec2u(spdEnc(col), spdZEnc(I.a) | spdREnc(ind / max(col, vec3f(1e-9))));
      sd = X.x; s = vec2u(spdEnc(ld(i + 2u).rgb), X.y);
    }
    textureStore(outA, vec2i(g.xy), vec4u(o, 0u, 0u)); textureStore(outS, vec2i(g.xy), vec4u(sd, 0u, 0u, 0u));
  }
  if (sslot != 0u) { let r = B.size.w + ((sslot - 1u) * 64u + li) * 2u; mark[r] = s.x; mark[r + 1u] = s.y; }
}
`;

export const LOOK = (nv) =>
  CODEC +
  /* wgsl */ `
struct SpdV { m: mat4x4f, o: vec4u };

struct SpdU { v: array<SpdV, ${nv}>, k: vec4f, s: vec4f, x: vec4f };
@group(3) @binding(0) var<uniform> spdU: SpdU;
@group(3) @binding(1) var spdA: texture_2d_array<u32>;
@group(3) @binding(2) var spdS: texture_2d_array<u32>;
@group(3) @binding(3) var<storage, read> spdSun: array<vec2u>;
struct SpdO {
  @location(0) c: vec4f, @location(1) n: vec4f, @location(2) i: vec4f, @location(3) a: vec4f, @location(4) mv: vec4f
};
struct SpdHit { c: vec3f, i: vec3f, n: vec3f, a: vec4f, ok: bool };

fn spdSunAt(o: u32, q: vec2i) -> u32 {
  let t = u32(q.y >> 3) * u32(spdU.s.z) + u32(q.x >> 3); let e = spdSun[o + (t >> 1u)];
  return select(e.x, e.y, (t & 1u) != 0u);
}
fn spdOut(c: vec3f) -> f32 { return 1.0 / max(1.0 - spdLum(c) * spdU.s.w, 0.02); }

fn spdRead(vi: i32, cl: vec4f, wp: vec3f, tol: f32) -> SpdHit {
  var r: SpdHit;
  let c = spdU.v[vi].m * cl; let L = i32(spdU.v[vi].o.x);
  let z = max(c.w, 1e-4);
  let uv = c.xy / z * vec2f(0.5, -0.5) + 0.5;
  if (c.w <= 1e-4 || any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0))) { return r; }
  let mx = vec2i(spdU.s.xy) - 1;
  let sp = clamp(uv * spdU.s.xy - 0.5, vec2f(0.0), vec2f(mx)); let fl = floor(sp); let f = sp - fl;
  let q0 = vec2i(fl); let q3 = min(q0 + 1, mx); let q1 = vec2i(q3.x, q0.y); let q2 = vec2i(q0.x, q3.y);
  let t0 = textureLoad(spdA, q0, L, 0).xy; let t1 = textureLoad(spdA, q1, L, 0).xy;
  let t2 = textureLoad(spdA, q2, L, 0).xy; let t3 = textureLoad(spdA, q3, L, 0).xy;
  let g = vec4f(spdZ(t0.y), spdZ(t1.y), spdZ(t2.y), spdZ(t3.y));
  let ok = abs(g - z) < vec4f(z * tol);
  let bw = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.004;
  var w = select(vec4f(0.0), bw, ok);
  let ws = w.x + w.y + w.z + w.w;
  if (ws <= 0.0) { return r; }
  w /= ws;
  var bq = q0; var bt = w.x;
  if (w.y > bt) { bq = q1; bt = w.y; } if (w.z > bt) { bq = q2; bt = w.z; } if (w.w > bt) { bq = q3; }
  let c0 = spdDec(t0.x) * w.x; let c1 = spdDec(t1.x) * w.y; let c2 = spdDec(t2.x) * w.z; let c3 = spdDec(t3.x) * w.w;
  let col = c0 + c1 + c2 + c3;
  let ko = spdOut(col);
  r.c = col * ko; r.i = (c0 * spdR(t0.y) + c1 * spdR(t1.y) + c2 * spdR(t2.y) + c3 * spdR(t3.y)) * ko;
  let sd = textureLoad(spdS, bq, L, 0).x;
  r.n = spdNrm(sd); r.a = spdAlb(sd); r.ok = true;
  let o = spdU.v[vi].o.y;
  if (o != 0xffffffffu) {
    let s0 = spdSunAt(o, q0); var s1 = s0; var s2 = s0; var s3 = s0;
    if (any((q0 >> vec2u(3u)) != (q3 >> vec2u(3u)))) {
      s1 = spdSunAt(o, q1); s2 = spdSunAt(o, q2); s3 = spdSunAt(o, q3);
    }
    if ((s0 | s1 | s2 | s3) != 0u) {
      var D = vec3f(0.0); var Dv = vec3f(0.0); var ro = 0u; var rw = 0.0;
      ${[0, 1, 2, 3].map((k) => `if (s${k} != 0u && w[${k}] > 0.0) { let u = spdSun[s${k} + u32((q${k}.y & 7) * 8 + (q${k}.x & 7))]; let d = spdDec(u.x) * w[${k}]; D += d; Dv += d * (f32(u.y & 255u) / 255.0); if (w[${k}] > rw) { rw = w[${k}]; ro = u.y; } }`).join('\n      ')}
      let l = spdLum(D);
      if (l > 1e-4) { let v = spdVis(spdLum(Dv) / l, wp, r.n, spdRest(ro)); r.c = max(r.c + D * v - Dv, vec3f(0.0)); }
    }
  }
  return r;
}

@fragment fn spdFs(@builtin(position) p: vec4f) -> SpdO {
  let ndc = p.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let hp = F.invViewProj * vec4f(ndc, p.z, 1.0); let wp = hp.xyz / hp.w;
  let cl = vec4f(ndc, p.z, 1.0) / p.w;
  let tol = spdU.k.x + min(fwidth(p.z) / max(p.z, 1e-12), 0.05) * spdU.k.y;
  var o: SpdO;
  let q = F.prevVP * vec4f(wp, 1.0);
  o.mv = vec4f((q.xy / max(q.w, 1e-3) - (ndc + F.jitter.xy)) * vec2f(0.5, -0.5), 0.0, 0.0);
  let nv = i32(spdU.k.z);
  var r = spdRead(0, cl, wp, tol);
  if (!r.ok) {
    for (var vi = 1; vi < ${nv}; vi++) { if (vi >= nv) { break; } r = spdRead(vi, cl, wp, tol); if (r.ok) { break; } }
  }
  if (!r.ok) {
    let c = spdU.v[0].m * cl; let z = max(c.w, 1e-4); let L = i32(spdU.v[0].o.x); let mx = vec2i(spdU.s.xy) - 1;
    let qn = vec2i(floor(clamp(c.xy / z * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0)) * spdU.s.xy));
    var bd = 1e9; var bt = vec2u(0u); var bq = vec2i(0);
    for (var k = 0; k < 12; k++) {
      let an = f32(k) * 2.4; let rr = f32(k) * 2.0 * spdU.x.x;
      let qq = clamp(qn + vec2i(round(vec2f(cos(an), sin(an)) * rr)), vec2i(0), mx);
      let t = textureLoad(spdA, qq, L, 0).xy; let d = spdZ(t.y);
      let er = abs(d - z) / z + 0.003 * rr;
      if (d > 0.0 && er < bd) { bd = er; bt = t; bq = qq; }
    }
    if (bd > 1e8) { r.c = vec3f(spdU.x.z); r.i = r.c; r.n = vec3f(0.0, 1.0, 0.0); r.a = vec4f(0.4, 0.4, 0.4, 0.0); }
    else {
      let c0 = spdDec(bt.x); r.c = c0 * spdOut(c0); r.i = r.c * spdR(bt.y); let sd = textureLoad(spdS, bq, L, 0).x;
      r.n = spdNrm(sd); r.a = spdAlb(sd);
    }
    if (spdU.x.y > 0.5) { r.c = vec3f(50.0, 0.0, 50.0); }
  }
  o.c = vec4f(r.c, 1.0); o.n = vec4f(r.n * 0.5 + 0.5, 0.7); o.i = vec4f(r.i, 1.0 / p.w); o.a = r.a;
  return o;
}`;

export const CHECK = /* wgsl */ `
@group(0) @binding(0) var A: texture_2d<f32>;
@group(0) @binding(1) var B: texture_2d<f32>;
@group(0) @binding(2) var<uniform> K: vec4f;
@group(0) @binding(3) var<storage, read_write> res: array<vec4f>;
fn tone(c: vec3f) -> vec3f { let v = max(c, vec3f(0.0)) * K.x; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= K.y || f32(g.y) >= K.z) { return; }
  let mx = vec2i(textureDimensions(A)) - 1;
  var a = vec3f(0.0); var b = vec3f(0.0); var n = 0.0; var miss = 0.0;
  for (var k = 0; k < 16; k++) {
    let q = min(vec2i(g.xy) * 4 + vec2i(k & 3, k >> 2), mx);
    let x = textureLoad(A, q, 0); let y = textureLoad(B, q, 0);
    if (x.a < 0.5 || y.a < 0.5) { continue; }
    if (y.r > 49.0 && y.g == 0.0 && y.b > 49.0) { miss += 1.0; a += tone(x.rgb); b += tone(x.rgb); n += 1.0; continue; }
    a += tone(x.rgb); b += tone(y.rgb); n += 1.0;
  }
  let d = abs(a - b) / max(n, 1.0);
  res[g.y * u32(K.y) + g.x] = vec4f((d.x + d.y + d.z) / 3.0, n / 16.0, miss / 16.0, dot(a, vec3f(0.333)) / max(n, 1.0));
}`;
