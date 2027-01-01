import { NJ, HEAD, S_MAX } from './rig.js';

export const RIG_WGSL = `
const HF_NJ = ${NJ}u; const HF_HEAD = ${HEAD}u; const HF_STRIDE = ${HEAD + NJ}u; const HF_SMAX = ${S_MAX.toFixed(3)};
@group(2) @binding(0) var<storage, read> hfI: array<vec4f>;
//
@group(2) @binding(1) var<storage, read> hfS: array<vec4f>;

fn hfRot(v: vec3f, k: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
fn hfJoint(b: u32, s: f32) -> vec4f {
  let f = clamp(s / HF_SMAX, 0.0, 1.0) * f32(HF_NJ - 1u);
  let i = min(u32(f), HF_NJ - 2u);
  return mix(hfI[b + HF_HEAD + i], hfI[b + HF_HEAD + i + 1u], f - f32(i));
}

struct HfD { w: vec3f, n: vec3f, lat: vec3f, fwd: vec3f, up: vec3f };

fn hfDeform(vi: VIn, ii: u32) -> HfD {
  let b = ii * HF_STRIDE;
  let A = hfI[b]; let X = hfI[b + 1u]; let Y = hfI[b + 2u]; let Z = hfI[b + 3u];
  let an = hfI[b + 4u]; let fn_ = hfI[b + 5u]; let lg = hfI[b + 6u]; let bd = hfI[b + 7u];
  let sb = u32(X.w) * 6u;
  let part = vi.extra.x; let flex = vi.extra.y; let side = vi.extra.z;
  var p = vi.pos; var n = vi.normal;
  var s = 0.5 - p.z;
  var lagOff = 0.0;
  let clock = fn_.w;

  if (part < 0.5) {
    //
    p.x *= 1.0 + 0.07 * vi.color.y * lg.z;
  } else if (part > 4.5 && part < 5.5) {
    let pc = hfS[sb + 1u];
    let root = vec3f(pc.x * side, pc.y, pc.z);
    var q = p - root;
    let a = vi.uv.x;
    let E = an.w;
    let brake = select(fn_.y, fn_.x, side > 0.0);
    let ph = an.z + select(0.0, bd.w, side < 0.0);
    //
    let lp = ph - 1.5 * a - 1.1 * flex;
    let rest = hfS[sb + 5u].y;
    //
    let open = 0.55 + 0.5 * max(E * (0.6 + 0.4 * sin(ph + 0.6)), brake) + 0.15;
    let span = normalize(vec3f(side * sin(rest), 0.12, -cos(rest)));
    let along = dot(q, span);
    q = span * along + (q - span * along) * mix(1.0, clamp(open, 0.4, 1.15), flex);
    //
    q.x += side * (a - 0.5) * (a - 0.5) * 0.12 * flex * max(E * max(sin(ph), 0.0), brake);
    let feather = (E * 0.5 * cos(lp) + brake * 0.6) * (0.35 + 0.65 * flex) * side;
    q = hfRot(q, span, feather); n = hfRot(n, span, feather);
    //
    let flap = hfS[sb + 5u].z;
    let reach = 1.0 - 0.5 * a;
    let fold = (1.0 - min(max(E, brake), 1.0)) * rest * 0.6;
    let sweep = min(E * mix(0.55 + 0.65 * sin(lp) * reach, 0.7 + 0.3 * sin(lp), flap) + brake * 0.8 - fold, 1.4) * (0.8 + 0.3 * flex);
    let lift = (E * mix(0.4 * sin(lp + 1.2), 1.1 * sin(lp) * reach, flap) + brake * 0.15) * side;
    q = hfRot(q, vec3f(0.0, 0.0, 1.0), lift); n = hfRot(n, vec3f(0.0, 0.0, 1.0), lift);
    q = hfRot(q, vec3f(0.0, 1.0, 0.0), -sweep * side); n = hfRot(n, vec3f(0.0, 1.0, 0.0), -sweep * side);
    p = root + q;
    s = 0.5 - root.z - (q.z) * 0.6;
  } else if (part > 7.5) {
    //
    let root = vec3f(0.0, vi.color.z, 0.5 - vi.color.y);
    var q = p - root;
    q.y += (vi.uv.x - 0.5) * max(0.0, 1.3 / max(Z.w, 1.0) - 0.012);
    let f2 = flex * flex;
    q.y += (0.05 * sin(clock * 3.0 - flex * 5.0) - 0.08 * clamp(an.y, 0.0, 1.5)) * flex + lg.y * 0.15 * f2;
    lagOff = (0.05 * sin(clock * 4.0 - flex * 6.0) + 0.04 * an.y * sin(an.x - 6.0 - flex * 3.0)) * flex + lg.x * 0.2 * f2;
    p = root + q;
    n = vec3f(1.0, 0.0, 0.0);
  } else if (part > 6.5) {
    //
    let root = vec3f(vi.color.w * side, vi.color.z, 0.5 - vi.color.y);
    var q = p - root;
    let dep = clamp(bd.y, 0.0, 1.0);
    let a2 = mix(1.1, 0.1 + 0.25 * sin(clock * 9.0 + side), dep);
    q = hfRot(q, vec3f(1.0, 0.0, 0.0), a2);
    q.x += side * dep * 0.04 * flex * sin(clock * 7.0 + side * 2.0);
    p = root + q;
  } else if (part > 5.5) {
    let pc = hfS[sb + 2u];
    let root = vec3f(pc.x * side, pc.y, pc.z);
    var q = p - root;
    let dep = max(fn_.z, max(fn_.x, fn_.y));
    let a1 = (0.45 * dep - 0.1 + 0.12 * sin(clock * 5.0 - flex * 2.0)) * side;
    q = hfRot(q, vec3f(0.0, 0.0, 1.0), a1); n = hfRot(n, vec3f(0.0, 0.0, 1.0), a1);
    let a2 = -0.35 * (dep - 0.5);
    q = hfRot(q, vec3f(1.0, 0.0, 0.0), a2); n = hfRot(n, vec3f(1.0, 0.0, 0.0), a2);
    p = root + q;
    lagOff = lg.x * 0.04 * flex * flex;
  } else if (part > 2.5) {
    let root = vec3f(0.0, vi.color.z, 0.5 - vi.color.y);
    var q = p - root;
    let fold = (1.0 - fn_.z) * min(vi.extra.w * 1.3, 0.75);
    q = vec3f(q.x, q.y * (1.0 - fold), q.z - abs(q.y) * fold * 0.6);
    let a = vi.uv.x;
    let wv = vi.color.w;
    let soft = max(select(smoothstep(0.1, 0.8, a), 1.0, part > 3.5), clamp(wv - 1.0, 0.0, 1.0));
    let rp = clock * (7.0 + 3.0 * wv) - a * (9.0 + 2.0 * wv) - flex * 1.6 + select(0.0, 2.0, part > 3.5);
    let reach = 0.016 * wv * soft * flex * flex * (0.4 + 0.6 * fn_.z);
    //
    let k = hfS[sb + 5u].x;
    let env = an.y * (0.02 + 0.1 * s * s);
    let trail = env * 0.7 * flex * (sin(an.x - k * s - 1.0) - sin(an.x - k * s));
    lagOff = sin(rp) * reach + trail + lg.x * 0.06 * flex * flex;
    n = normalize(n + vec3f(0.0, 0.0, cos(rp) * reach * 18.0) * sign(n.x + 1e-3));
    p = root + q;
    s = 0.5 - p.z;
  } else if (part > 1.5) {
    let c = 1.0 - 2.0 * vi.uv.x;
    //
    let load = clamp(an.y, 0.0, 1.5);
    let spread = 0.86 + 0.14 * fn_.z + 0.1 * load;
    p.y = mix(p.y, p.y * spread, flex);
    let k = hfS[sb + 5u].x;
    let w = an.x - k * s;
    //
    let f2 = flex * flex;
    let web = (1.0 - 0.6 * c * c);
    let idle = (1.0 - clamp(load, 0.0, 1.0)) * 0.022 * sin(clock * 4.0 - flex * 2.5 + c * 2.2);
    lagOff = f2 * (0.035 * load * web * cos(w - 0.6) + idle + lg.x * 0.07);
    let dl = 2.0 * flex * (0.035 * load * web * cos(w - 0.6) + idle + lg.x * 0.07) / 0.17;
    n = normalize(n + vec3f(0.0, 0.0, dl) * sign(n.x + 1e-3));
  }
  p.y *= bd.x;
  p.x += lagOff;
  if (part > 1.5) { p.y += lg.y * 0.04 * flex * flex; }

  let J = hfJoint(b, s);
  //
  let ct = cos(J.w); let st = sin(J.w);
  let tx = p.x * ct + p.y * st; let ty = p.y * ct - p.x * st;
  let nx = n.x * ct + n.y * st; let ny = n.y * ct - n.x * st;
  let ca = cos(J.z); let sa = sin(J.z);
  //
  var over = 0.0;
  if ((part > 4.5 && part < 5.5) || s > HF_SMAX) { over = min(s, HF_SMAX) - (0.5 - p.z); }
  let L = vec3f(ca, 0.0, sa); let F = vec3f(-sa, 0.0, ca);
  let m = vec3f(J.x, ty, J.y) + L * tx + F * over;
  let mn = L * nx + vec3f(0.0, ny, 0.0) + F * n.z;
  var o: HfD;
  o.w = A.xyz + (X.xyz * m.x + Y.xyz * m.y + Z.xyz * m.z) * A.w;
  o.n = X.xyz * mn.x + Y.xyz * mn.y + Z.xyz * mn.z;
  o.lat = X.xyz * L.x + Z.xyz * L.z;
  o.fwd = X.xyz * F.x + Z.xyz * F.z;
  o.up = Y.xyz;
  return o;
}
`;
