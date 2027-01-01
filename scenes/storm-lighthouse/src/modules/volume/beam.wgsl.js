export const VOL_BEAM = /* wgsl */ `
@group(2) @binding(5) var<storage, read> beamProbe: array<vec4f, 2>;

fn volBeamBack() -> f32 { return vu.beamA.y / vu.beamA.z; }

fn volBeamProfile(eh: f32, ev: f32) -> vec2f {
  let e2 = eh * eh + ev * ev;
  let core = exp(-e2 * e2 * 1.6);
  let sk = vu.beamA.z / vu.beamA.w;
  let s2 = e2 * sk * sk;
  let skirt = exp(-s2 * 2.2) * (1.0 - smoothstep(2.5, 4.0, s2));
  return vec2f(core, skirt);
}

struct BeamSample { e: f32, core: f32, skirt: f32, r2: f32, dir: vec3f, s: f32, halo: f32 };

fn volBeamFrame(i: i32) -> mat3x3f {
  let a = beamDirI(i);
  let rt = normalize(cross(a, vec3f(0.0, 1.0, 0.0)));
  let up = cross(rt, a);
  return mat3x3f(rt, up, a);
}

fn volBeamAt(i: i32, v: vec3f) -> BeamSample {
  var o: BeamSample;
  let fr = volBeamFrame(i);
  let s = dot(v, fr[2]);
  let b = volBeamBack();
  let sb = max(s + b, 0.5);
  let x = dot(v, fr[0]);
  let y = dot(v, fr[1]);
  let eh = x / (sb * vu.beamA.z);
  let ev = y / (sb * vu.beamA.z * 1.25);
  let pr = volBeamProfile(eh, ev);
  o.core = pr.x; o.skirt = pr.y;
  o.r2 = sb * sb + x * x + y * y;
  o.s = s;
  o.dir = normalize(v + fr[2] * b);
  let front = smoothstep(0.0, 1.5, s);
  o.e = (pr.x + pr.y * vu.beamB.x) * front / o.r2;
  let hw = vu.beamA.w * (1.0 + 0.4 * saturate(s / 300.0));
  let hx = x / (sb * hw); let hy = y / (sb * hw * 1.25);
  let h2 = hx * hx + hy * hy;
  o.halo = exp(-h2 * 1.2) * (1.0 - smoothstep(4.0, 8.0, h2)) * front / o.r2 * (vu.beamA.z * vu.beamA.z) / (hw * hw) * 4.0;
  return o;
}

fn volBeamShadow(i: i32, p: vec3f) -> f32 {
  if (beamProbe[i].x > 0.5) { return 1.0; }
  return beamShadow(i, p);
}

fn volBeamTau(p: vec3f) -> f32 {
  let L = frame.beamOrigin.xyz;
  let v = p - L;
  let len = length(v);
  if (vu.far.z > 0.0) { return vu.far.w * exp(-max(0.5 * (L.y + p.y), 0.0) / 250.0) * len * vu.beamB.w; }
  let m1 = volBeamMedium(L + v * 0.3);
  let m2 = volBeamMedium(L + v * 0.75);
  return (m1 * 0.55 + m2 * 0.45) * len * vu.beamB.w;
}
`;
