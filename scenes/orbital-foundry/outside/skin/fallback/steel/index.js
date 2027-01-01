//
//
export const legacy = true;
export function wgsl(env) {
  const { f, look: L } = env;
  return /* wgsl */ `
//                                                                                                     
fn skn_dot(q: vec2f, rad0: f32, len: f32, fp: f32) -> vec4f {
  let rad = rad0 * 0.7;
  let e = vec2f(q.x, q.y - clamp(q.y, -len, len));
  let d = length(e);
  let rr = max(rad, min(fp * 0.5, rad * 2.5));
  let cov = (1.0 - mk_ss(rr * 0.4, rr * 1.3 + fp * 0.7, d)) * mix(1.0, 0.65, saturate((rr / rad - 1.0) / 1.5));
  let halo = (1.0 - mk_ss(rad * 0.5, rad * 3.0 + fp, d)) * saturate(rad * 8.0 / max(fp, 1e-5));
  let dimple = e / max(rad * 1.6, 1e-4) * exp(-d * d / (rad * rad * 3.0)) * (1.0 - mk_ss(rad, rad * 3.0, fp));
  return vec4f(cov, halo, dimple * 0.12);
}
fn skn_steel(p: vec2f, gx: vec2f, gy: vec2f, fp: f32, hull: bool, rad: f32, heatIn: f32, sootIn: f32) -> SknS {
  var o: SknS; o.m = 1.0; o.cav = 1.0; o.sh = 0.0; o.f0 = 0.04; o.an = ${f(L.steelAniso)};
  let fpx = max(abs(gx.x) + abs(gy.x), 1e-5); let fpy = max(abs(gx.y) + abs(gy.y), 1e-5);
  let near = 1.0 - mk_ss(0.004, 0.02, fp);
  //                                              
  let onNose = hull && p.x > skn_NX;
  var ring = skn_RING; var x0 = skn_W0;
  if (onNose) { ring = skn_NSEAM - skn_NX; x0 = skn_NX; }
  if (!hull) { ring = skn_pitch.x; x0 = skn_pitch.y; }
  let ri = floor((p.x - x0) / ring); let rx = (p.x - x0) - ri * ring;
  let rh = mk_h2v(vec2i(i32(ri), 3), 401u); let rh2 = mk_h2v(vec2i(i32(ri), 9), 402u);
  let circ = 6.2831853 * skn_R;
  var seg = circ / 3.0; var off = rh.x * circ;
  if (onNose) { seg = skn_GORE; off = skn_GOFF + select(0.0, seg * 0.5, ri < 0.5); }
  if (!hull) { seg = skn_seg2; off = select(1.1, 20.0, seg > 20.0); }
  let sy = (p.y - off) / seg; let si = floor(sy); let fy = (sy - si) * seg;
  let ph = skn_r4(skn_h(vec2i(i32(ri), i32(si)), 77u));
  let pv = skn_vis(min(ring, seg), fp);

  var c = skn_STEEL; var r = skn_SR; var sl = vec2f(0.0);
  //                                      
  c *= 1.0 + ((ph.x - 0.5) * 0.06 + (rh.x - 0.5) * 0.06) * pv;
  r += (ph.z - 0.5) * 0.05 * pv;

  //                                                                                    
  //                                                                                       
  let wq = p + ph.xy * 13.0;
  let k1 = skn_vis(1.5, fp);
  let far = mk_ss(0.004, 0.03, fp);                       //                                   
  let amp = skn_WAVE * (0.7 + 0.6 * rh2.x) * mix(0.85, 1.0, far) * select(0.6, select(1.0, 0.6, onNose), hull);
  let u = rx / ring;
  let bow = sin(u * 3.14159265);
  //                                                                         
  let ph1 = rh.y * 6.2831853; let ph2 = rh2.y * 6.2831853;
  let ang = p.y / skn_R;
  let lean = select((ph.w - 0.5) * 2.0, 0.65 * sin(ang * 3.0 + ph1) + 0.5 * sin(ang * 5.0 + ph2), hull);
  let rv = skn_r4(skn_h(vec2i(i32(ri), 21), 403u));
  //                                                                                  
  let leanK = 0.25 + 1.5 * rv.x * rv.x;
  sl.y += lean * 0.016 * leanK * amp * pv;
  sl.x += (ph.z - 0.5) * 0.01 * amp * pv;
  //                                                                                                             
  let sgn = select(-1.0, 1.0, rv.y > 0.45) * (0.1 + 1.5 * rv.z * rv.z);
  let ub = pow(u, 0.7 + 0.7 * rv.w);
  let bow2 = sin(ub * 3.14159265);
  let vary = select(1.0, 0.45 + 0.7 * (0.5 + 0.5 * sin(ang * 4.0 + ph2 * 1.3)), hull);
  sl.y += (bow2 - 0.6) * 0.017 * sgn * vary * amp * pv;
  sl.x += cos(ub * 3.14159265) * 0.006 * (0.4 + 1.2 * rv.w) * amp * pv;
  //                   
  let n1 = skn_nd(wq / vec2f(1.6, 3.2), 11u);
  sl += n1.yz * vec2f(0.8, 1.0) * 0.012 * amp * k1;
  skn_swell = sl;
  let lostw = 0.012 * amp * (1.0 - k1);
  r = sqrt(sqrt(r * r * r * r + 2.0 * lostw * lostw));

  // rolling grain runs around the hull; it varies gloss only, so reflections stay clean
  let bq = p.yx + ph.xy * 5.0; let bgx = gx.yx; let bgy = gy.yx;
  let Bm = textureSampleGrad(mk_tB, mk_s, bq / 2.5, 9, bgx / 2.5, bgy / 2.5);
  let Mm = skn_tex(bq, 1, vec2f(9.0, 5.0), bgx, bgy) - 0.5;
  let Mb = skn_tex(p + 31.0, 4, vec2f(23.0), gx, gy) - 0.5;
  r += (Bm.z - mk_fin[9].e.y) * 0.08 + Mm.x * 0.02 + Mb.x * 0.02;
  c *= 1.0 + Mm.y * 0.04 + Mb.y * 0.04;

  //      
  let dx = select(rx, rx - ring, rx > ring * 0.5); let dy = select(fy, fy - seg, fy > seg * 0.5);
  let wi = u32(i32(ri + select(0.0, 1.0, rx > ring * 0.5)) + 100);
  var major = select(1.0, 1.6, (wi % 4u) == 0u);   //                                          
  if (hull && skn_domes_N > 0) { major = 1.0; let wx = p.x - dx; for (var k = 0; k < skn_domes_N; k++) { let dm = skn_domes[k]; if (min(abs(wx - dm.x), abs(wx - dm.y)) < 0.3) { major = 1.6; } } }
  var W = vec4f(0.0); var W2 = vec4f(0.0);
  let wk = select(skn_seams, select(1.0, 0.6, onNose), hull);
  if (wk > 0.0 && abs(dx) < 0.4 + fpx * 2.0) { W = skn_weld(dx, p.y, fpx, wi, major) * wk; }
  let kseg = seg * select(1.0, rad / skn_R, hull);
  let dym = dy * kseg / seg;
  if (wk > 0.0 && abs(dym) < 0.4 + fpy * 2.0) { W2 = skn_weld(dym, p.x, fpy, wi * 7u + 3u, 0.8) * wk * select(1.0, 0.75, onNose); }
  sl += vec2f(W.z, W2.z * 0.6) * (0.5 + skn_WAVE);
  //                                                                               
  if (hull) { let pw = max(0.16, fpx * 2.5); let pk = exp(-dx * dx / (pw * pw)); sl.y += pk * 0.025 * amp * sin(p.y * 2.1 + f32(wi) * 1.7) * sqrt(0.16 / pw); }
  let bead = max(W.x, W2.x); let ht = max(W.y, W2.y); let band = max(W.w, W2.w);
  r = mix(r, r + 0.02, band * 0.6);
  c *= mix(vec3f(1.0), skn_temper(ht) * (1.0 - 0.25 * ht), saturate(0.75 * skn_TINT));
  r += 0.05 * ht;
  //                                                                
  let onX = W.x >= W2.x; let bd = select(dym, dx, onX); let ba = select(p.x, p.y, onX);
  let rk = skn_vis(0.008, fp);
  let rip = sin(ba * 780.0 + abs(bd) * 500.0) * rk;
  let toe = skn_line(abs(bd) - 0.0085, 0.0018, fp, 1.5) * wk * near;
  c = mix(c, c * vec3f(0.56, 0.54, 0.52) * (1.0 + 0.25 * rip), bead * 0.85);
  c *= 1.0 - 0.45 * toe;
  o.cav = 1.0 - 0.4 * toe;
  sl += select(vec2f(rip, 0.0), vec2f(0.0, rip), onX) * 0.2 * bead;
  r = mix(r, max(0.32, skn_SR + 0.1), bead);

  if (hull) {
    let x = p.x; let y = p.y;
    let tank = step(skn_LOX.x, x) * step(x, skn_CH4.y);
    let dry = (1.0 - tank);
    //                                                                                                                 
    var dome = max(max(1.0 - mk_ss(0.6, 2.2, abs(x - skn_LOX.x)), 1.0 - mk_ss(0.6, 2.0, abs(x - skn_LOX.y))), 1.0 - mk_ss(0.6, 2.4, abs(x - skn_CH4.y)));
    if (skn_domes_N > 0) { dome = 0.0; for (var k = 0; k < skn_domes_N; k++) { let dm = skn_domes[k]; dome = max(dome, step(dm.x - 0.1, x) * step(x, dm.y + 0.1)); } }
    let skirt = 1.0 - step(skn_LOX.x, x);
    let sp = circ / 96.0;
    let sv = skn_vis(sp, fpy);
    let inside = mk_ss(0.14, 0.22, min(rx, ring - rx));
    var dots = 0.0; var halo = 0.0;
    if (!onNose) {
      let stiff = max(dome * 0.8, skirt);
      //                                                                                 
      let row = floor(y / sp); let qy = (y / sp - row - 0.5) * sp;
      let grp = step(mix(0.75, 0.5, dry), mk_h2(vec2i(i32(ri), i32(floor(row / 5.0))), 340u));
      let on = max(stiff, grp * 0.8) * inside;
      if (on > 0.0) {
        let pitchD = select(0.2, 0.11, skirt > 0.5);
        let qx = (fract(rx / pitchD + row * 0.37) - 0.5) * pitchD;
        let D = skn_dot(vec2f(qy, qx), 0.006, select(0.0, 0.02, skirt > 0.5), fp);
        let mean = 0.012 * on;
        dots = max(dots, mix(mean, D.x * on, sv)); halo = max(halo, D.y * on * sv);
        sl += D.wz * 0.25 * on;
      }
      //                                            
      let fr = max(skirt, dome * 0.7);
      if (fr > 0.0) {
        let fx = (fract(rx / (ring / 3.0) + 0.5) - 0.5) * ring / 3.0;
        let D = skn_dot(vec2f(fx, (fract(y / 0.1) - 0.5) * 0.1), 0.007, 0.0, fp);
        let k = fr * inside;
        dots = max(dots, D.x * k); halo = max(halo, D.y * k); sl += D.zw * 0.25 * k;
      }
      //                                                
      if (major > 1.5) { let d2 = skn_line(dx - 0.06, 0.005, fpx, 4.0); c *= 1.0 - 0.3 * d2; r += 0.06 * d2; }
    } else {
      //                                                                                                
      let ks = rad / skn_R; let ym = y * ks;
      let wc = (skn_WIN.xy + skn_WIN.zw) * 0.5; let wh = (skn_WIN.zw - skn_WIN.xy) * 0.5;
      let cw = 0.62;
      for (var b = 0; b < 2; b++) {
        let cx = select(skn_NSEAM - 0.55, skn_CAPX - 0.7, b == 1);
        let ci = floor(ym / cw + f32(b) * 0.5); let cf = vec2f(x - cx, (fract(ym / cw + f32(b) * 0.5) - 0.5) * cw);
        if (abs(cf.x) > 0.3) { continue; }
        let cy = (ci + 0.5 - f32(b) * 0.5) * cw / ks;
        var on = step(select(0.3, 0.55, b == 1), mk_h2(vec2i(i32(floor(ci / 4.0)), b), 330u)) * step(0.15, mk_h2(vec2i(i32(ci), b), 331u));
        if (skn_rr(vec2f(cx, cy) - wc, wh, 0.1) < 0.35) { on = 0.0; }
        for (var k = 0; k < skn_pads_N; k++) { let v = skn_pads[k]; if (skn_rr(vec2f(cx, cy) - (v.xy + v.zw) * 0.5, (v.zw - v.xy) * 0.5, 0.1) < 0.4) { on = 0.0; } }
        for (var k = 0; k < skn_thr_N; k++) { let v = skn_thr[k]; if (length(vec2f(cx, cy) - v.xy) < v.w + 0.4) { on = 0.0; } }
        if (on > 0.0) {
          let hs = vec2f(0.2, 0.14); let e = abs(cf) - hs;
          let q = select(vec2f(e.x, (fract(cf.y / 0.07) - 0.5) * 0.07), vec2f(e.y, (fract(cf.x / 0.08) - 0.5) * 0.08), e.y > e.x);
          let D = skn_dot(q, 0.009, 0.004, fp) * step(max(e.x, e.y), 0.03);
          dots = max(dots, D.x); halo = max(halo, D.y);
        }
      }
    }
    //                                                           
    if (!onNose) {
      let rowd = abs(dx) - 0.1;
      let k = (0.6 + 0.4 * max(dry, dome)) * select(1.0, 0.0, major > 1.5 && dx > 0.0);
      let D = skn_dot(vec2f(rowd, (fract(y / 0.1) - 0.5) * 0.1), 0.006, 0.0, fp);
      dots = max(dots, D.x * k); halo = max(halo, D.y * k); sl += D.zw * vec2f(sign(dx), 1.0) * 0.2 * k;
    }
    sk_dots = dots;
    c = mix(c, c * skn_temper(0.4) * 0.96, saturate(halo * 0.6 * skn_TINT));
    c = mix(c, c * vec3f(0.74, 0.72, 0.7), saturate(dots * 0.85 * skn_TINT)); r += 0.04 * dots + 0.01 * halo;
  }
  skn_tone = (1.0 + ((rh2.y - 0.5) * 0.25 + (ph.z - 0.5) * 0.2) * pv) * (1.0 - 0.5 * bead) * (1.0 + Mm.x * 0.4);
  sk_tid = vec2i(i32(ri), i32(si)); sk_trnd = ph; sk_taux = vec4f(dx, dym, bead, max(ht, saturate(sk_dots)));
  o.c = c; o.r = r; o.sl = sl;
  return o;
}
`;
}
