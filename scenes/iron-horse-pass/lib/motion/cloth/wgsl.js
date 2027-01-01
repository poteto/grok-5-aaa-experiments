//

export const CANVAS_WGSL = /*wgsl*/ `
// Motion inputs for one vehicle at one instant, in the vehicle frame.
struct CloDrive {
  flow: vec3f,    // air velocity relative to the vehicle, m/s (headwind is -x)
  speed: f32,     // vehicle speed m/s
  swing: vec2f,   // loose-mass swing toward +x and +z, radians
  jolt: f32,      // 0..1.5 impulse envelope
  tremor: f32,    // 0..1.5 running vibration
  sway: f32,      // body lateral offset m
  roll: f32,      // body roll rad
  heave: f32,
  gain: f32,
};
fn cloDriveOf(a: vec4f, b: vec4f, c: vec4f) -> CloDrive { return CloDrive(a.xyz, a.w, b.xy, b.z, b.w, c.x, c.y, c.z, c.w); }
// Hand-made drive when nothing else is available.
fn cloDriveSimple(speed: f32, wind: vec3f, jolt: f32) -> CloDrive {
  let r = clamp(speed / 8.0, 0.0, 1.5);
  return CloDrive(wind - vec3f(speed, 0.0, 0.0), speed, vec2f(-0.004 * speed, 0.0), jolt, 0.18 * r, 0.0, 0.0, 0.0, 1.0);
}
struct CloOut { d: vec3f, n: vec3f };   // d: add to p in the same frame; n: perturbed normal

// Height of the canvas surface above its rest shape (m), before masking.
fn cloCanvasH(p: vec3f, n: vec3f, seed: f32, D: CloDrive, t: f32) -> f32 {
  let U = length(D.flow); let dir = D.flow / max(U, 1e-3);
  let k = U * U / (36.0 + U * U);                         // aerodynamic load, saturating
  let along = dot(p, dir); let ph = seed * 6.2832 + dot(p, vec3f(0.9, 1.3, 1.1));
  let press = dot(n, -dir);                               // > 0 on faces turned into the flow
  // fixed rates blended by load, so the phase never jumps when speed changes
  let slow = sin(t * 4.3 + ph - along * 1.7) * 0.6 + sin(t * 6.7 - along * 2.9 + ph * 1.7) * 0.4;
  let fast = sin(t * 13.1 - along * 5.3 + ph * 2.3) * 0.65 + sin(t * 19.7 - along * 7.9 + ph * 3.1) * 0.35;
  let suck = clamp(0.8 - 1.4 * press, -0.3, 1.2);         // windward faces pressed, lee and side faces lifted
  let billow = 0.030 * k * suck + 0.016 * k * slow + 0.007 * k * k * 2.5 * fast;
  let inertia = dot(n, vec3f(D.swing.x + 0.04, -D.heave * 6.0, D.swing.y - D.sway * 4.0 - D.roll * 3.0)) * 0.16;
  let pop = D.jolt * 0.022 * (0.35 + 0.65 * sin(t * 21.0 + ph * 3.0));
  let shiver = (D.tremor * 0.012 + D.jolt * 0.006) * (sin(t * 47.0 + dot(p, vec3f(9.0, 7.0, 8.0)) + seed * 3.0) * 0.7 + sin(t * 61.0 + dot(p, vec3f(-8.0, 11.0, 6.0))) * 0.3);
  let h = (billow + inertia + pop + shiver) * D.gain;
  return 0.06 * h / sqrt(0.0036 + h * h) + 0.008 * min(D.gain, 1.5);   // soft limit, mostly outward
}
// Settling canvas for tied-down tarps. p, n in the vehicle frame; loose 0 at ropes and ties .. 1 mid-span.
fn cloCanvas(p: vec3f, n: vec3f, loose: f32, seed: f32, D: CloDrive, t: f32) -> CloOut {
  if (loose <= 0.0 || D.gain == 0.0) { return CloOut(vec3f(0.0), n); }
  let e = 0.12; let ta = normalize(cross(n, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.9))); let tb = cross(n, ta);
  var h: array<f32, 3>; h[0] = cloCanvasH(p, n, seed, D, t);
  for (var i = 1; i < 3; i++) { h[i] = cloCanvasH(p + select(tb, ta, i == 1) * e, n, seed, D, t); }
  let g = (ta * (h[1] - h[0]) + tb * (h[2] - h[0])) * (loose / e);
  return CloOut(n * (h[0] * loose), normalize(n - g));
}
// Same without the slope taps, for distant tarps.
fn cloCanvasCheap(p: vec3f, n: vec3f, loose: f32, seed: f32, D: CloDrive, t: f32) -> vec3f { return n * (cloCanvasH(p, n, seed, D, t) * max(loose, 0.0)); }
`;

export const PER_PANEL = 16; //
export const clothWGSL = (binding, group) =>
  CANVAS_WGSL +
  /*wgsl*/ `
@group(${group}) @binding(${binding}) var<storage, read> cloBuf: array<vec4f>;
struct CloVert { pos: vec3f, prev: vec3f, n: vec3f, uv: vec2f, free: f32, local: vec3f, localN: vec3f };

fn cloCat(u: f32) -> vec4f { let u2 = u * u; let u3 = u2 * u; return vec4f(-0.5 * u3 + u2 - 0.5 * u, 1.5 * u3 - 2.5 * u2 + 1.0, -1.5 * u3 + 2.0 * u2 + 0.5 * u, 0.5 * u3 - 0.5 * u2); }
fn cloCatD(u: f32) -> vec4f { let u2 = u * u; return vec4f(-1.5 * u2 + 2.0 * u - 0.5, 4.5 * u2 - 5.0 * u, -4.5 * u2 + 4.0 * u + 0.5, 1.5 * u2 - u); }
fn cloXf(r: u32, p: vec3f, w: f32) -> vec3f { let q = vec4f(p, w); return vec3f(dot(cloBuf[r], q), dot(cloBuf[r + 1u], q), dot(cloBuf[r + 2u], q)); }
// Drive of vehicle i for now (which 0) or previous (which 1).
fn cloDrive(vehicle: u32, which: u32) -> CloDrive {
  let h = cloBuf[0]; let r = u32(cloBuf[1].y) + min(vehicle, u32(max(h.w, 1.0)) - 1u) * ${PER_PANEL}u + min(which, 1u) * 3u;
  return cloDriveOf(cloBuf[r], cloBuf[r + 1u], cloBuf[r + 2u]);
}
fn cloVehRec(vehicle: u32) -> u32 { return u32(cloBuf[1].y) + min(vehicle, u32(max(cloBuf[0].w, 1.0)) - 1u) * ${PER_PANEL}u; }
// Vehicle frame -> world with the carrier pose, for now (0) or previous (1).
fn cloToWorld(vehicle: u32, which: u32, p: vec3f) -> vec3f { return cloXf(cloVehRec(vehicle) + 6u + 3u * min(which, 1u), p, 1.0); }
fn cloDirToWorld(vehicle: u32, d: vec3f) -> vec3f { return cloXf(cloVehRec(vehicle) + 6u, d, 0.0); }
fn cloTime(which: u32) -> f32 { return select(cloBuf[0].x, cloBuf[0].y, which != 0u); }

struct CloS { p: vec3f, du: vec3f, dv: vec3f, free: f32 };
fn cloFetch(i: u32, k0: i32, w: vec4f, last: i32) -> vec3f {
  let L = cloBuf[1]; let st = u32(L.w); let b = u32(L.z) + i;
  let a0 = cloBuf[b + u32(clamp(k0 - 1, 0, last)) * st].xyz; let a1 = cloBuf[b + u32(clamp(k0, 0, last)) * st].xyz;
  let a2 = cloBuf[b + u32(clamp(k0 + 1, 0, last)) * st].xyz; let a3 = cloBuf[b + u32(clamp(k0 + 2, 0, last)) * st].xyz;
  return a0 * w.x + a1 * w.y + a2 * w.z + a3 * w.w;
}
// Surface at grid coordinates g (in simulated cells), carrier frame.
fn cloSurf(r: u32, g: vec2f, t: f32) -> CloS {
  let A = cloBuf[r]; let T = cloBuf[2];
  let nu = i32(A.x); let nv = i32(A.y); let first = u32(A.w);
  let ft = clamp(t * T.y - T.x, 0.0, T.z - 1.0); let k0 = min(i32(ft), max(i32(T.z) - 2, 0)); let tw = select(cloCat(ft - f32(k0)), vec4f(0.0, 1.0 - (ft - f32(k0)), ft - f32(k0), 0.0), T.w < 0.5); let last = i32(T.z) - 1;
  let c = min(vec2i(floor(g)), vec2i(nu - 2, nv - 2)); let u = g - vec2f(c);
  var o: CloS; o.p = vec3f(0.0); o.du = vec3f(0.0); o.dv = vec3f(0.0); o.free = 0.0;
  let wu = cloCat(u.x); let wv = cloCat(u.y); let du = cloCatD(u.x); let dv = cloCatD(u.y);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let q = c + vec2i(i - 1, j - 1); let qc = clamp(q, vec2i(0), vec2i(nu - 1, nv - 1)); let id = first + u32(qc.y * nu + qc.x);
      var p = cloFetch(id, k0, tw, last);
      let ex = qc - q; // outside: reflect through the edge so borders keep their tangent
      if (ex.x != 0 || ex.y != 0) { let m = clamp(qc + ex, vec2i(0), vec2i(nu - 1, nv - 1)); p = 2.0 * p - cloFetch(first + u32(m.y * nu + m.x), k0, tw, last); }
      o.p += p * (wu[i] * wv[j]); o.du += p * (du[i] * wv[j]); o.dv += p * (wu[i] * dv[j]);
      o.free += cloBuf[u32(cloBuf[1].z) + id].w * (wu[i] * wv[j]);
    }
  }
  return o;
}
fn cloRipple(m: vec2f, t: f32) -> f32 { return sin(m.x * 8.0 - t * 26.0 + 1.3 * sin(m.y * 4.0 + t * 3.1)) * 0.7 + sin(m.x * 12.5 + m.y * 4.5 - t * 37.0) * 0.3; }

// Evaluate panel at uv in 0..1 (u along the u edge, v along the v edge of the spec).
fn cloAt(panel: u32, uv: vec2f) -> CloVert {
  let r = u32(cloBuf[1].x) + panel * ${PER_PANEL}u; let A = cloBuf[r]; let pl = cloBuf[r + 1u]; let S = cloBuf[r + 2u]; let F = cloBuf[r + 15u];
  let g = clamp(uv, vec2f(0.0), vec2f(1.0)) * (A.xy - 1.0); var o: CloVert; o.uv = uv;
  var m = uv * S.xy; m = vec2f(dot(m, F.xy), dot(m, vec2f(-F.y, F.x)));
  for (var w = 0u; w < 2u; w++) {
    let t = cloTime(w); var s = cloSurf(r, g, t);
    let cr = cross(s.du, s.dv); var n = cr / max(length(cr), 1e-9);
    let dr = cloBuf[r + 9u + 3u * w]; let U = length(dr.xyz); let fr = clamp(s.free, 0.0, 1.0);
    let amp = S.z * fr * fr * clamp(U / 8.0, 0.0, 1.5) * (0.7 + 0.3 * sin(t * 2.3 + m.x));
    if (amp > 0.0) { s.p += n * (amp * cloRipple(m, t));
      if (w == 0u) { let e = 0.03; let h0 = cloRipple(m, t); let g0 = vec2f(cloRipple(m + vec2f(e, 0.0), t) - h0, cloRipple(m + vec2f(0.0, e), t) - h0) * (0.6 * amp / e);
        let gu = dot(g0, vec2f(F.x, -F.y)); let gv = dot(g0, vec2f(F.y, F.x));
        n = normalize(n - normalize(s.du) * gu - normalize(s.dv) * gv); } }
    let d = dot(pl.xyz, s.p) - pl.w; if (d < 0.0) { s.p -= pl.xyz * d; }
    let x = cloXf(r + 3u + 3u * w, s.p, 1.0);
    if (w == 0u) { o.pos = x; o.local = s.p; o.localN = n; o.n = cloXf(r + 3u, n, 0.0); o.free = fr; } else { o.prev = x; }
  }
  return o;
}
// Vertex i of the panel's (subdivided) grid; use with the panel's index buffer.
fn cloVert(panel: u32, i: u32) -> CloVert {
  let A = cloBuf[u32(cloBuf[1].x) + panel * ${PER_PANEL}u]; let W = u32((A.x - 1.0) * A.z) + 1u; let H = u32((A.y - 1.0) * A.z) + 1u;
  return cloAt(panel, vec2f(f32(i % W) / f32(W - 1u), f32(i / W) / f32(H - 1u)));
}
// Non-indexed alternative for draw(panel.vertexCount).
fn cloTriVert(panel: u32, vi: u32) -> CloVert {
  let A = cloBuf[u32(cloBuf[1].x) + panel * ${PER_PANEL}u]; let W = u32((A.x - 1.0) * A.z) + 1u; let q = vi / 6u;
  var cc = array<u32, 6>(0u, 1u, 3u, 0u, 3u, 2u); let c = cc[vi % 6u];
  return cloVert(panel, (q / (W - 1u) + c / 2u) * W + q % (W - 1u) + c % 2u);
}
`;
