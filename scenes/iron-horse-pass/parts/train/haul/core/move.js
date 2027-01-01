//
//
//
export const MOVE_WGSL = /* wgsl */ `
struct HuD { a: vec3f, b: vec3f, c: vec3f, d: vec3f };
fn huDrive(b0: u32, prev: bool) -> HuD {
  var D: HuD;
  if (prev) { D = HuD(bn[b0 + 2u].spin.xyz, bn[b0 + 2u].hub.xyz, bn[b0 + 7u].spin.xyz, bn[b0 + 7u].hub.xyz); }
  else { D = HuD(bn[b0].spin.xyz, bn[b0].hub.xyz, bn[b0 + 1u].spin.xyz, bn[b0 + 1u].hub.xyz); }
  // without the baked ride: the same amplitudes and rates it gives near 6.5 m/s
  if (D.d.z < 0.5) { let t = rlTime() - select(0.0, 0.0167, prev); let o = f32(b0) * 0.37;
    D = HuD(vec3f(-0.02 + 0.014 * sin(t * 3.3 + o), 0.028 * sin(t * 3.2 + o * 1.7), 0.0), vec3f(0.0, 0.0, 0.9 + 0.2 * sin(t * 1.3 + o)), vec3f(-0.025 + 0.012 * sin(t * 4.7 + o), 0.032 * sin(t * 4.5 + o * 1.3), 0.1), vec3f(6.5, t, 1.0)); }
  return D;
}
fn huHs(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn huN(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(huHs(i), huHs(i + 1.0), f * f * (3.0 - 2.0 * f)); }
// Hanging gear of each car: x = 1 for the short pendulum, y = metres below the pivot at weight 1.
// The builders scale weights differently; this brings each car's gear near its true length.
fn huHang(veh: u32) -> vec2f {
  switch veh {
    case 3u, 6u: { return vec2f(1.0, 0.4); }
    case 5u: { return vec2f(1.0, 0.6); }
    case 8u: { return vec2f(1.0, 0.65); }
    default: { return vec2f(0.0, 1.1); }
  }
}
// The loose tail on the lumber car (cars/car7.js flapTail) is modelled 0.3 m above the boards.
// Heavy canvas settles toward them behind the chain at x = -8, keeping its folds.
fn huSettle(p: vec3f) -> f32 {
  let e = -p.x;
  let on = smoothstep(8.0, 8.5, e) * (1.0 - smoothstep(9.4, 9.8, e)) * step(3.4, p.y);
  let bed = 3.67 - 0.06 * smoothstep(8.6, 9.0, e) + 0.24 * smoothstep(8.8, 9.25, e) * (1.0 - smoothstep(0.1, 0.5, abs(p.z - 0.5)));
  return -max(p.y - bed, 0.0) * 0.75 * on;
}
fn huMoveK(p: vec3f, n0: vec3f, mode: u32, kind: u32, veh: u32, w: f32, ph0: f32, D: HuD) -> vec3f {
  let ph = fract(ph0); let t = D.d.y; let s = ph * 6.2832; let air = D.b.z;
  // one axis for both faces of a sheet: up, or outward from the car
  let top = abs(n0.y) > max(abs(n0.x), abs(n0.z));
  let n = select(select(vec3f(0.0, 0.0, sign(p.z + 1e-4)), vec3f(sign(p.x + 6.5), 0.0, 0.0), abs(n0.x) > abs(n0.z)), vec3f(0.0, 1.0, 0.0), top);
  let vary = 0.8 + 0.4 * fract(ph * 7.31);
  switch mode {
    case 1u: { // free edge of a sheet
      let ww = w * (0.35 + 0.65 * w);
      if (kind == 3u || kind == 4u || kind == 2u) { // steel band: only follows the body
        return vec3f(D.c.x, 0.0, D.c.y * 0.5) * 0.6 * w;
      }
      let al = -p.x + p.y * 0.35 + p.z * 0.3;
      if (kind == 21u) { // thin cloth
        let a = sin(t * 11.0 - al * 4.5 + s) * 0.65 + sin(t * 6.1 - al * 2.6 + s * 2.0) * 0.35;
        let e = 0.6 + 0.8 * huN(t * 1.1 + s * 3.0);
        return (n * (0.015 + 0.035 * a * e) * air + vec3f(-0.03 * air + D.c.x * 0.6, 0.01 * a * air, 0.0)) * ww;
      }
      // heavy canvas: one slow broad bend carried aft, a little suction, and the lag of its own weight
      let a = sin(t * 4.4 - al * 2.0 + s) * 0.7 + sin(t * 7.3 - al * 3.4 + s * 2.0 + p.z) * 0.3;
      let e = 0.55 + 0.9 * huN(t * 0.6 + s * 3.0);
      if (top) {
        let lift = (0.012 + 0.04 * (0.5 + 0.5 * a) * e) * air;
        return vec3f(0.0, lift * ww + select(0.0, huSettle(p), veh == 7u && abs(ph - 0.4) < 0.01), D.a.y * 0.5 * ww);
      }
      return (n * (0.015 + 0.035 * a * e) * air + vec3f(-0.02 * air + D.a.x * 0.8, 0.01 * a * air, 0.0)) * ww;
    }
    case 2u: { // pendulum
      let H = huHang(veh);
      let sw = select(D.a.xy, D.c.xy, H.x > 0.5) * vary;
      return vec3f(sw.x, 0.5 * dot(sw, sw), sw.y) * (w * H.y);
    }
    case 3u: { return vec3f(0.0); } // lashed loads stay fixed to the deck
    case 4u: { // tied span breathing, about 2 cm
      let al = -p.x + p.z * 0.6;
      let a = sin(t * 3.6 - al * 1.8 + s) * 0.65 + sin(t * 6.7 - al * 3.6 + p.y * 2.0) * 0.35;
      return vec3f(0.0, 0.0, sign(p.z)) * ((0.008 + 0.016 * a) * air + D.c.z * 0.006 * sin(t * 15.0 + al * 3.0)) * w;
    }
    case 5u: { // flag: waves run downwind at about 3 m/s; it sags a little as the air slackens
      let a = sin(t * 15.0 - w * 6.5 + s) * 0.75 + sin(t * 8.9 - w * 3.9 + s * 2.0 + p.y * 1.5) * 0.25;
      let b = sin(t * 5.1 - w * 3.0 + s * 1.3);
      let e = 0.8 + 0.4 * huN(t * 0.9 + s);
      let fly = saturate(air * 1.1);
      let sag = 0.03 + 0.15 * (1.0 - fly);
      return (n * a * (0.07 + 0.07 * fly) * e + vec3f(0.5 * sag * sag + 0.03 * a * a, -sag * w + b * 0.025, 0.0)) * w * (0.7 + 0.3 * w);
    }
    default: { return vec3f(0.0); }
  }
}
fn huMoveVs(v: VI, o0: VO) -> VO {
  var o = o0; let B = bn[o.bi.x]; let D = huDrive(o.bi.z, false); let Dp = huDrive(o.bi.z, true);
  let d = huMoveK(v.p, v.n.xyz, v.mat.z, v.mat.y, o.bi.y, v.a2.x, v.a2.y, D);
  let dp = huMoveK(v.p, v.n.xyz, v.mat.z, v.mat.y, o.bi.y, v.a2.x, v.a2.y, Dp);
  o.wp = rlXf(B, v.p + d); o.pp = rlXq(B, v.p + dp); o.cp = rlClip(o.wp);
  if (v.mat.z == 1u || v.mat.z >= 4u) {
    let n = normalize(v.n.xyz);
    let ta = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(0, 0, 1), abs(n.y) > 0.9))); let tb = cross(n, ta);
    let e = 0.08;
    let dw = select(0.0, -0.06, v.mat.z == 5u);
    let da = huMoveK(v.p + ta * e, v.n.xyz, v.mat.z, v.mat.y, o.bi.y, max(v.a2.x + dw * ta.x, 0.0), v.a2.y, D) - d;
    let db = huMoveK(v.p + tb * e, v.n.xyz, v.mat.z, v.mat.y, o.bi.y, max(v.a2.x + dw * tb.x, 0.0), v.a2.y, D) - d;
    let nn = normalize(cross(ta * e + da, tb * e + db));
    o.n = rlXd(B, nn); o.ln = nn;
  }
  return o;
}
`;
export const MOVE_CALL = `if (v.mat.x == 41u && veh >= 2u) { return huMoveVs(v, o); }`;
export const MOVE_SHADOW = `if (m.x == 41u && ((ii >> 8u) & 15u) >= 2u) { q += huMoveK(p, n.xyz, m.z, m.y, (ii >> 8u) & 15u, a2.x, a2.y, huDrive(b0, false)); }`;
