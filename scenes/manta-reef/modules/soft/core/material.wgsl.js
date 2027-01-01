export const MATERIAL_WGSL = `
struct SoftMat { v: array<vec4f, 8> };
@group(2) @binding(4) var<storage, read> sMats: array<SoftMat>;

struct MatOut { albedo: vec3f, trans: f32, rough: f32, spec: f32, thick: f32, ld: vec3f, fluor: vec3f, exc: vec3f, wrap: f32, sheen: f32, bump: f32, ao: f32, cav: f32, bumpN: vec3f };

//
fn patKeep(x: f32) -> f32 { return 1.0 - smoothstep(0.2, 0.55, x); }

// fp: pixel footprint in (u, along, lp meters). Patterns fade to their mean once they drop below a few pixels.
fn softMaterial(mi: u32, along: f32, u: f32, var_: f32, lp: vec3f, radMM: f32, fp: vec3f) -> MatOut {
  let m = sMats[mi].v;
  var o: MatOut;
  let g = smoothstep(m[0].w, m[1].w, along);
  var col = mix(m[0].xyz, m[1].xyz, g);
  let tipg = smoothstep(m[2].w, min(m[2].w + 0.12, 1.0), along);
  col = mix(col, m[2].xyz, tipg);
  let vv = (var_ - 0.5) * m[7].y;
  col *= 1.0 + vv;
  o.trans = m[3].x; o.rough = m[3].y; o.spec = m[3].z;
  //
  o.thick = m[3].w * clamp(radMM / 3.0, 0.25, 6.0) * mix(1.0, m[6].w, along);
  o.ld = m[5].xyz; o.wrap = m[5].w;
  o.fluor = m[4].xyz * mix(1.0, tipg * 1.4 + 0.05, m[4].w);
  o.exc = select(vec3f(0.0, 0.3, 1.0), vec3f(0.0, 0.8, 0.6), m[7].w > 0.5);
  o.sheen = m[7].x; o.ao = m[7].z; o.bump = 0.0; o.cav = 1.0; o.bumpN = vec3f(0.0);
  let pat = i32(m[6].x + 0.5);
  let fq = m[6].y; let ps = m[6].z;
  let ang = u * 6.28318530718;
  let cu = vec2f(cos(ang), sin(ang));
  let fu = fp.x * 6.28318530718;
  if (pat == 1) {
    //
    let ks = patKeep(fp.x * fq); let km = patKeep(max(fu * 2.5, fp.y * 12.0));
    var stri = 0.5; var mott = 0.5;
    if (ks > 0.0) { stri = 0.5 + ks * sin(ang * fq + vnoise3(vec3f(cu * 2.0, along * 5.0 + var_ * 10.0)) * 3.0) * 0.5; }
    if (km > 0.0) { mott = mix(0.5, vnoise3(vec3f(cu * 2.5, along * 12.0 + var_ * 31.0)), km); }
    col *= 1.0 + ps * ((stri - 0.5) * 0.35 + (mott - 0.5) * 0.7);
    o.bump = stri;
  } else if (pat == 4) {
    //
    let b = mix(0.5, smoothstep(0.3, 0.7, sin(along * fq * 6.28318530718 + var_ * 6.28) * 0.5 + 0.5), patKeep(fp.y * fq));
    col = mix(col, m[2].xyz, b * ps * (1.0 - tipg));
  } else if (pat == 6) {
    //
    let k1 = patKeep(fp.z * fq); let k2 = patKeep(fp.z * fq * 2.7);
    var n = 0.5; var n2 = 0.5;
    if (k1 > 0.0) { n = mix(0.5, vnoise3(lp * fq + var_ * 17.0), k1); }
    if (k2 > 0.0) { n2 = mix(0.5, vnoise3(lp * fq * 2.7), k2); }
    col *= 1.0 + ps * ((n - 0.5) * 0.9 + (n2 - 0.5) * 0.5);
    o.cav = 1.0 - ps * 0.3 * (1.0 - n);
    o.bump = n;
  } else if (pat == 8) {
    //
    let ks = patKeep(fp.x * 9.0); let km = patKeep(max(fu * 2.5, fp.y * 12.0));
    var stri = 0.5; var mott = 0.5;
    if (ks > 0.0) { stri = 0.5 + ks * sin(ang * 9.0 + vnoise3(vec3f(cu * 2.0, along * 5.0 + var_ * 10.0)) * 3.0) * 0.5; }
    if (km > 0.0) { mott = mix(0.5, vnoise3(vec3f(cu * 2.5, along * 12.0 + var_ * 31.0)), km); }
    col *= 1.0 + 0.3 * ((stri - 0.5) * 0.35 + (mott - 0.5) * 0.7);
    let bwid = sqrt(0.022 * 0.022 + fp.y * fp.y * 0.5);
    let bw = (along - fq) / bwid;
    let band = exp(-bw * bw) * ps * (0.022 / bwid);
    col = mix(col, vec3f(0.48, 0.46, 0.40) * (0.9 + 0.2 * mott), band);
    //
    o.thick = m[3].w * clamp(sqrt(radMM / 3.0), 0.6, 1.6) * mix(1.0, m[6].w, smoothstep(0.0, 0.8, along)) * (1.0 + 0.3 * band);
    o.ld = mix(m[5].xyz * vec3f(0.45, 0.38, 0.34), m[5].xyz, smoothstep(0.05, 0.65, along));
    o.rough = 0.8;
    o.wrap = m[5].w + 4.0;
  } else if (pat == 11) {
    //
    let ks = patKeep(fp.x * fq); let km = patKeep(fp.z * 30.0);
    var rib = 0.5; var mott = 0.5;
    if (ks > 0.0) { rib = 0.5 + ks * sin(ang * fq + vnoise3(vec3f(cu * 3.0, along * 3.0)) * 4.0) * 0.5; }
    if (km > 0.0) { mott = mix(0.5, vnoise3(lp * 30.0), km); }
    col *= 1.0 + ps * ((rib - 0.5) * 0.5 + (mott - 0.5) * 0.8);
    o.wrap = m[5].w + 8.0;
  } else if (pat == 9) {
    //
    let rows = fq;
    let k = patKeep(max(fp.y * rows * 0.55, fp.x * rows * (0.25 + along * 1.6)));
    var tipm = 0.3;
    if (k > 0.0) {
      let rq = along * rows * 0.55;
      let ri = floor(rq);
      let ua = u * rows * (0.25 + along * 1.6) ;
      let cellq = vec2f(ua + hash11(ri) * 3.0, rq);
      let ci = floor(cellq); let cf = fract(cellq) - 0.5;
      let jit = hash22(ci + var_ * 7.0) - 0.5;
      let dd = length((cf - jit * 0.4) * vec2f(1.0, 1.2));
      tipm = mix(tipm, smoothstep(0.48, 0.12, dd), k);
    }
    let mott = mix(0.5, vnoise3(lp * 40.0), patKeep(fp.z * 40.0));
    col *= 1.0 + ps * ((tipm - 0.45) * 0.8 + (mott - 0.5) * 0.4);
    col = mix(col, m[2].xyz, tipm * 0.35 * ps);
    o.cav = 1.0 - ps * 0.45 * (1.0 - tipm);
    o.bump = tipm;
  } else if (pat == 7) {
    //
    let k = patKeep(fp.x * fq);
    var s = 0.5;
    if (k > 0.0) { s = 0.5 + k * sin(u * 6.28318530718 * fq + vnoise3(lp * 30.0) * 2.0) * 0.5; }
    col *= 1.0 + ps * (s - 0.5) * smoothstep(0.1, 0.5, along);
  }
  o.albedo = max(col, vec3f(0.0));
  return o;
}
`;
