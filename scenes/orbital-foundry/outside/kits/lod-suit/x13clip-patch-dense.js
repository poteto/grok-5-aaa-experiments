/*                                                                                                     */
export function seatRow(seg, pose, o) {
  if (!seg.seat || !(seg.S[0] < 0.14)) return o;
  const s = seg.seat(pose);
  if (!s) {
    o[31] = 0;
    return o;
  }
  o.set(
    [
      s.c[0],
      s.c[1],
      s.c[2],
      s.k,
      s.x[0],
      s.x[1],
      s.x[2],
      s.hy,
      s.y[0],
      s.y[1],
      s.y[2],
      s.hz,
      s.z[0],
      s.z[1],
      s.z[2],
      s.round ? -s.clear : s.clear,
    ],
    28,
  );
  return o;
}

export const SEAT_WGSL = /* wgsl */ `
fn x13clip_seat(q: vec3f, lift: vec3f) -> vec3f {
  let f = P.d.w + 28u; let c = s4(f);
  if (c.w <= 0.0) { return q; }
  let d = q - lift - c.xyz;
  if (dot(d, d) > 0.014) { return q; }
  let X = s4(f + 4u); let Y = s4(f + 8u); let Z = s4(f + 12u);
  let x = dot(d, X.xyz); let y = dot(d, Y.xyz); let z = dot(d, Z.xyz);
  var e = length(vec2f(y, z)) - X.w;
  if (Z.w > 0.0) { let a = abs(vec2f(y, z)) - vec2f(X.w, Y.w); e = length(max(a, vec2f(0))) + min(max(a.x, a.y), 0.0); }
  if (e > 0.04 || x < -0.06) { return q; }
  let az = min(abs(z), Y.w); let oz = max(abs(z) - Y.w, 0.0);
  let face = -c.w * (az * az + 2.0 * Y.w * oz + 1.6 * oz * oz) - abs(Z.w);
  //                                                                                      
  let o = max(e - 0.004, 0.0);
  let lim = face + o * o * 22.0 + 0.03 * smoothstep(0.025, 0.04, e);
  //                                
  let over = x - lim; let kn = 0.004 * smoothstep(0.004, 0.015, e) + 1e-6;
  let push = select(max(over, 0.0), (over + kn) * (over + kn) / (4.0 * kn), abs(over) < kn);
  return q - lift * (1.0 - smoothstep(0.004, 0.02, e)) - X.xyz * push;
}
`;
