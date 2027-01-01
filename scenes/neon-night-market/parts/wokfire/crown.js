const WID = [0.56, 0.44, 0.6, 0.38, 0.52, 0.47, 0.62, 0.41],
  OFF = [0, 0.06, -0.04, 0.08, -0.05, 0.03, -0.07, 0.05];
const mid = (i) => (i / 8) * Math.PI * 2 + 0.2 + OFF[i % 8];
const GAPS = WID.map((w, i) => {
  const a = mid(i) + w / 2,
    b = mid(i + 1) - WID[(i + 1) % 8] / 2;
  return [(a + b) / 2, b - a];
});

export function crown(code, fire) {
  const at = code.indexOf('// point on the centre line of ribbon');
  if (at < 0 || !code.includes('@fragment fn fs(i: V)')) return null;
  const M = fire.meta,
    B = M.burner,
    R = fire.meta.bake || {},
    f = (v) => (+v).toFixed(5);
  const keep = (R.handles || [Math.PI])
    .map((g) => `k *= smoothstep(0.25, 0.6, abs(atan2(sin(la - (${f(g)})), cos(la - (${f(g)})))));`)
    .join(' ');
  return (
    code.slice(0, at) +
    /* wgsl */ `
const RING = ${f(B.r || 0.175)};
var<private> GAP = array<vec2f, 8>(${GAPS.map(([a, w]) => `vec2f(${f(a)}, ${f(w)})`).join(', ')});
const NSEG = 8u;

//
fn tongue(i: u32) -> vec4f {
  let t = u.eye.w; let fi = f32(i); let g = GAP[i % 8u]; let lane = f32(i / 8u);
  let a1 = h1(fi + 3.0); let a2 = h1(fi + 17.0); let a3 = h1(fi + 41.0);
  let ang = g.x + ((lane + 0.5) / 3.0 - 0.5 + (a1 - 0.5) * 0.25) * g.y * 0.8;
  let rd = vec3f(cos(ang), 0, -sin(ang));
  let l = toL(vec3f(u.m0.w, u.m1.w, u.m2.w) + rd); let la = atan2(l.x, l.z);
  var k = 1.0; ${keep}
  let surge = 0.0;
  let slow = nz1(fi * 0.271 + 0.1, t * 0.8); let fast = nz1(fi * 0.173, t * 3.1) - 0.5;
  let own = 0.55 + 0.6 * h1(f32(i % 8u) + 7.0);
  let on = (0.35 + 0.65 * smoothstep(0.38, 0.62, slow)) * own * (0.7 + 0.5 * a2);
  let reach = clamp(0.35 + 0.5 * a3 * on + fast * 1.6 + surge * 0.9, 0.1, 1.8);
  return vec4f(ang, reach, (on + surge * 0.8) * k, surge);
}
fn along(i: u32, T: vec4f, s: f32) -> vec3f {
  let t = u.eye.w; let fi = f32(i);
  let w1 = nz1(fi * 0.311 + 0.5, t * 2.6 - s * 0.3) - 0.5;
  let ang = T.x + w1 * 0.12 * s;
  let rd = vec3f(cos(ang), 0, -sin(ang));
  //
  let rEnd = WR + 0.012; let len = (rEnd - RING) * (0.9 + 0.5 * T.y) + 0.05 * max(T.y - 0.6, 0.0) * 0.72;
  let d = s * len; let run = rEnd - (RING - 0.006);
  let r = RING - 0.006 + min(d, run) + max(d - run, 0.0) * 0.12;
  let c = vec3f(u.m0.w, u.m1.w, u.m2.w);
  let y = c.y + bowl(r) - 0.011 + max(d - run, 0.0) + 0.004 * s;
  return vec3f(c.x, max(y, BTOP - 0.012), c.z) + rd * r;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  var o: V; let seg = vi / 6u; let c = vi % 6u;
  var cs = array<vec2f, 6>(vec2f(0, -1), vec2f(1, -1), vec2f(1, 1), vec2f(0, -1), vec2f(1, 1), vec2f(0, 1));
  let s = (f32(seg) + cs[c].x) / f32(NSEG); let sd = cs[c].y;
  var T = tongue(ii);
  //
  let rd = vec3f(cos(T.x), 0, -sin(T.x)); let toE = normalize(u.eye.xyz - vec3f(u.m0.w, u.m1.w + WD, u.m2.w));
  let eh = normalize(vec3f(toE.x + 1e-4, 0, toE.z));
  let steep = smoothstep(0.3, 0.6, toE.y);
  let seen = mix(1.0, smoothstep(0.15, 0.5, dot(rd, eh)) * 0.8, steep);
  T.y *= 1.0 - 0.5 * steep;
  let amp = $under * 1.3 * T.z * seen;
  if (amp < 0.01) { o.pos = vec4f(2, 2, 2, 1); return o; }
  let A = along(ii, T, s); let D = along(ii, T, min(s + 0.06, 1.0)) - along(ii, T, max(s - 0.06, 0.0));
  let vd = normalize(u.eye.xyz - A);
  let side = normalize(cross(D, vd) + vec3f(1e-7));
  let hw = 0.014 * (0.75 + 0.5 * h1(f32(ii) + 5.0)) * (1.0 + 0.4 * T.w) * (0.7 + 0.5 * sin(min(s, 0.98) * 3.0));
  let cl = u.vp * vec4f(A, 1);
  let px = cl.w * u.f.w * 2.0 / u.res.y; let w = max(hw, px * 1.5);
  let p = A + side * sd * w;
  o.pos = u.vp * vec4f(p, 1); o.z = o.pos.w; o.q = vec2f(s, sd);
  o.k = vec4f(f32(ii), amp * min(1.0, hw / w), T.w, T.y);
  return o; }
fn lev(g: f32) -> vec3f { return textureSampleLevel(ramp, sm, vec2f((clamp(g, 0.0, 255.0) + 0.5) / 256.0, 2.5 / 3.0), 0.0).rgb; }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let z = textureLoad(dep, vec2i(i.pos.xy), 0); let gap = select(1.0, 0.05 / max(z, 1e-7) - i.z, z > 0.0);
  let soft = smoothstep(-0.012, 0.004, gap); if (soft <= 0.0) { discard; }
  let s = i.q.x; let t = u.eye.w; let id = i.k.x;
  let n = textureSampleLevel(nzT, rs, vec3f(i.q.y * 0.1 + id * 0.37, s * 0.3 - t * 1.8, id * 0.11), 0.0) - 0.5;
  let n2 = textureSampleLevel(nzT, rs, vec3f(i.q.y * 0.25 + id * 0.71, s * 0.7 - t * 3.2, 0.6), 0.0) - 0.5;
  let x = i.q.y + (n.x * 0.9 + n2.x * 0.4) * s;
  let prof = exp(-x * x * 4.5) * (1.0 - smoothstep(0.6, 1.0, abs(i.q.y)));
  let ends = smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(0.35, 1.0, s + n.w * 0.9));
  let m = sat(prof * ends * (0.85 + n.w * 1.2 + n2.w * 0.8)) * soft;
  let blue = vec3f(0.06, 0.2, 0.55) * m;
  let warm = lev(95.0 + 95.0 * m + 30.0 * i.k.z) * m * 0.8;
  let tip = sat(smoothstep(0.15, 0.6, s + n.w * 0.6) * $jetTip * 0.7 + i.k.z);
  let col = mix(blue, warm, tip);
  return vec4f(col * i.k.y * u.u.w, m * 0.15 * min(i.k.y, 1.0)); }`
  );
}
export const CROWN_DRAW = [48, 24];
