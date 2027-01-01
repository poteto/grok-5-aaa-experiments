export const tubeCommon = (G) => `
struct Strand {
  a: vec4u,  //
  b: vec4f,  //
  c: vec4f,  //
};
@group(${G}) @binding(0) var<storage, read> sNodes: array<vec4f>;   //
@group(${G}) @binding(1) var<storage, read> sSolved: array<vec4f>;  //
@group(${G}) @binding(2) var<storage, read> sStrands: array<Strand>;
@group(${G}) @binding(3) var<storage, read> sVisible: array<u32>;

fn tq(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn tqmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }

struct TubeV { pos: vec3f, nrm: vec3f, uv: vec2f, ao: f32, along: f32, mat: u32, var_: f32, seed: u32, rad: f32, cov: f32, sub: f32 };

fn strandNode(st: Strand, i: i32) -> u32 {
  //
  if (i <= 0) { return st.a.z; }
  return st.a.x + u32(min(i, i32(st.a.y)) - 1);
}

fn nodeFrameRot(n: u32) -> vec4f { return tqmul(sSolved[n * 2u + 1u], sNodes[n * 8u + 1u]); }

fn catmull(p0: vec3f, p1: vec3f, p2: vec3f, p3: vec3f, t: f32) -> vec3f {
  let t2 = t * t; let t3 = t2 * t;
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3);
}
`;

export const TUBE_INDEX_BASE = 0x40000000;
export const tubeIndex = (rings, sides, ring, side) =>
  TUBE_INDEX_BASE + side + (ring << 4) + (sides << 9) + (rings << 13);
export const tubeWGSL = (G = 2) =>
  tubeCommon(G) +
  `
//
//
fn tubeVertex(vi: u32, ii: u32, minRad: f32, camPos: vec3f, pxScale: f32, absMin: f32) -> TubeV {
  let si = sVisible[ii];
  let st = sStrands[si];
  let side = vi & 15u;
  let ring = (vi >> 4u) & 31u;
  let SIDES = (vi >> 9u) & 15u;
  let RINGS = (vi >> 13u) & 31u;
  let nSeg = st.a.y; //
  //
  //
  let dome = st.b.z > 1.5;
  let capN = select(0u, select(1u, 2u, RINGS >= 5u), dome);
  let body = RINGS - capN;
  let fr = f32(min(ring, body)) / f32(body);
  //
  let x = fr * f32(nSeg);
  var i1 = min(u32(floor(x)), nSeg - 1u);
  var f = x - f32(i1);
  if (ring >= body) { i1 = nSeg - 1u; f = 1.0; }
  let n0 = strandNode(st, i32(i1) - 1); let n1 = strandNode(st, i32(i1)); let n2 = strandNode(st, i32(i1) + 1); let n3 = strandNode(st, i32(i1) + 2);
  let p1 = sSolved[n1 * 2u].xyz; let p2 = sSolved[n2 * 2u].xyz;
  var p0 = sSolved[n0 * 2u].xyz; var p3 = sSolved[n3 * 2u].xyz;
  if (i1 == 0u) { p0 = p1 - (p2 - p1); }
  if (i1 + 2u > nSeg) { p3 = p2 + (p2 - p1); }
  let c = catmull(p0, p1, p2, p3, f);
  //
  let cA = catmull(p0, p1, p2, p3, max(f - 0.02, 0.0)); let cB = catmull(p0, p1, p2, p3, min(f + 0.02, 1.0));
  var T = cB - cA; if (dot(T, T) < 1e-14) { T = p2 - p1; } T = normalize(T);
  //
  let q1 = nodeFrameRot(n1); let q2 = nodeFrameRot(n2);
  var X = mix(tq(q1, vec3f(1.0, 0.0, 0.0)), tq(q2, vec3f(1.0, 0.0, 0.0)), f);
  X = X - T * dot(X, T);
  if (dot(X, X) < 1e-8) { X = cross(T, vec3f(0.0, 0.0, 1.0)); if (dot(X, X) < 1e-8) { X = vec3f(1.0, 0.0, 0.0); } }
  X = normalize(X);
  let Z = cross(X, T);
  let r1 = sNodes[n1 * 8u + 5u].z; let r2 = sNodes[n2 * 8u + 5u].z;
  let fl1 = sNodes[n1 * 8u + 5u].w; let fl2 = sNodes[n2 * 8u + 5u].w;
  var rad = mix(r1, r2, f) * st.b.y;
  let flat_ = mix(fl1, fl2, f);
  //
  let dist = distance(c, camPos);
  let minR = select(minRad * dist * pxScale, absMin, absMin > 0.0);
  var o: TubeV;
  let ang = f32(side) / f32(SIDES) * 6.28318530718 + st.b.x;
  let ca = cos(ang); let sa = sin(ang);
  let rr = max(rad, minR * step(1e-6, rad));
  o.cov = select(1.0, clamp(rad / max(rr, 1e-9), 0.0, 1.0), rr > rad) * st.c.w;
  o.sub = 1.0 - smoothstep(minR, minR * 3.0 + 1e-7, rad);
  //
  let off = X * (ca * rr * flat_) + Z * (sa * rr);
  var nrm = normalize(X * (ca / max(flat_, 0.05)) + Z * sa);
  //
  let segL = max(distance(p1, p2), 1e-5);
  let drds = (r2 - r1) * st.b.y / segL;
  nrm = normalize(nrm - T * drds);
  o.pos = c + off;
  if (dome) {
    if (ring > body) {
      let th = f32(ring - body) / f32(capN) * 1.5707963;
      o.pos = c + off * cos(th) + T * rr * sin(th);
      nrm = normalize(nrm * cos(th) + T * sin(th));
    }
  } else if (ring == RINGS && st.b.z > 0.5) { o.pos = c + T * rr * 0.3; nrm = normalize(nrm + T * 0.8); }
  o.nrm = nrm;
  let v1 = sNodes[n1 * 8u + 6u].x; let v2 = sNodes[n2 * 8u + 6u].x;
  o.along = mix(v1, v2, f);
  o.uv = vec2f(f32(side) / f32(SIDES), o.along);
  o.ao = mix(sNodes[n1 * 8u + 7u].y, sNodes[n2 * 8u + 7u].y, f) * st.c.y;
  o.mat = st.a.w;
  o.var_ = st.c.x;
  o.seed = si * 2654435761u;
  o.rad = rad;
  return o;
}
`;
