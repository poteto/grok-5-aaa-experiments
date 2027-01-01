export const LAND_SHADE = /* wgsl */ `
struct StG {
  g: vec3f, tn: f32, wm: f32, k: f32, lava: f32, on: bool, sh: f32, ao: f32, ex: f32, n: vec3f, own: vec3f, cav: f32 };

fn st_ground(s: SurfacePoint, m: ptr<function, Material>, G: f32, share: f32, rk: f32) -> StG {
  var o: StG;
  let n = s.n;
  let rock = s.kind == SURFACE_ROCK || (s.id > 3.5 && s.id < 5.5);
  o.lava = sat((*m).ext.x);
  var k = G * st_k(12u) / 0.85 * share * select(1.0, st_k(16u) * rk, rock);

  let reach = st_reach();

  let far = 1.0 + 0.2 * max(reach - 1.0, 0.0);
  let lean = sat((1.0 - reach) / 0.6);

  let wide = st_x(4u);
  let fade = max(1.0 - smoothstep(600.0 * far, 1300.0 * far, s.dist), 1.1 * wide * (1.0 - smoothstep(2200.0, 5000.0, s.dist)));
  k *= mix(fade, min(fade, 1.0 - smoothstep(200.0, 800.0, s.dist)), lean) * (1.0 - smoothstep(6.0 * reach, 14.0 * reach, s.fp));
  k *= 1.0 - 0.6 * sat((*m).wrap / 0.7);

  k *= 1.0 - smoothstep(0.05, 0.4, luma((*m).emission)) * sat(o.lava * 2.0);
  o.on = k > 0.01 && s.id <= 100.0;
  if (!o.on) { return o; }

  let live = o.lava > 0.01;
  let L = st_landAt(s, rock, live);

  let ko = k * mix(0.5, 1.0, sat(L.k)) * select(1.0, 0.0, rock || live);
  o.own = ((*m).n - n) * ko;
  o.cav = (clamp(log2(max((*m).occ / max(s.occ, 0.05), 0.3)), -1.0, 0.6) - 0.12) * ko;
  k *= L.k * select(1.0, 0.8, live);
  o.g = (L.g - n * dot(L.g, n)) * k; o.tn = L.t * k; o.k = k; o.sh = L.sh * k; o.ao = L.ao * k; o.ex = L.ex; o.n = L.n;
  o.wm = clamp(L.h, -2.0, 2.0) * k * 0.015;
  return o;
}

fn st_groundPost(c: vec3f, s: SurfacePoint, o: StG, vis_: f32, emit: f32) -> vec3f {
  if (!o.on) { return c; }

  let hz = mix(1.0, (0.7 + 0.3 * st_x(4u)) * st_k(20u) / 1.8, smoothstep(400.0, 1400.0, s.dist));

  let wallK = mix(1.0, 0.65, smoothstep(450.0, 800.0, s.dist) * (1.0 - smoothstep(0.7, 0.9, o.n.y)));
  let lit = sat(vis_) * smoothstep(0.0, 0.2, dot(s.n, SUN));
  let up = normalize(vec3f(SUN.x * 0.6, 1.0, SUN.z * 0.6));
  let ld = normalize(mix(up, SUN, lit));
  var lt = ld - o.n * dot(ld, o.n); lt = lt / max(length(lt), 0.35);
  let rel = clamp(-dot(o.g, lt), -3.0, 3.0);

  let near = mix(0.8, 1.0, smoothstep(0.03, 0.1, s.fp));
  let amp = mix(2.4, 1.6, lit) * st_k(15u) * hz * near * mix(1.0, wallK, lit) * (1.0 - 0.08 * o.ex);
  let e = (0.6 * o.tn + mix(0.8, 0.9, lit) * rel * st_k(14u) - 0.7 * o.sh * lit + mix(0.7, 0.35, lit) * o.ao) * amp;
  let own = dot(o.own, ld) + 0.6 * o.cav;
  if (st_dbg() == 3u) { return vec3f(max(0.5 + (e + own) * 0.3, 0.0)) * 0.25; }
  var x = e + own;
  let cap = mix(2.0, 1.5, lit);
  x = select(-2.0 * tanh(clamp(-x, 0.0, 8.0) / 2.0), cap * tanh(clamp(x, 0.0, 8.0) / cap), x > 0.0);

  let v = 0.45 * amp * amp * o.k * o.k;
  let bias = 0.17 * v / (1.0 + 0.3 * v) + (mix(0.3, 0.08, lit) + 0.06 * (1.0 - smoothstep(0.03, 0.1, s.fp))) * o.k;
  let fl = exp2(x - bias) * vec3f(1.0 + o.wm, 1.0, 1.0 - o.wm) * (1.0 + (st_k(13u) / 0.985 - 1.0) * sat(o.k));
  if (o.lava > 0.0) { return c * mix(fl, vec3f(1), sat(o.lava * 1.5) * smoothstep(0.02, 0.3, emit)); }
  return c * fl;
}
`;
