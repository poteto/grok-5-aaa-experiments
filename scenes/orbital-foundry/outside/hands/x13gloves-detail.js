export const x13glovesWgsl = () => /* wgsl */ `
//                                                       
fn x13gloves_ln(d: f32, w: f32, fp: f32) -> f32 { let f = max(fp, 0.0003); return saturate((min(d + 0.5 * f, w) - max(d - 0.5 * f, -w)) / f); }
fn x13gloves_in(sd: f32, fp: f32) -> f32 { return saturate(sd / max(fp, 0.0003) + 0.5); }
//                                                                            
fn x13gloves_k(fp: f32) -> f32 { return 1.0 - smoothstep(0.0022, 0.005, fp); }

//                                                        
fn x13gloves_stitch(d: f32, a: f32, fp: f32, k: f32, o: ptr<function, GlvH>) {
  if (abs(d) > 0.004 + fp) { return; }
  let dash = mk_pulses(a / 0.0032, 0.78, fp / 0.0032);
  let th = x13gloves_ln(d, 0.0005, fp) * dash * k;
  let ch = glv_g(d, max(0.0011, fp * 0.6));
  (*o).stitch = max((*o).stitch, th);
  (*o).h -= ch * 0.00018 * k;
  (*o).cav *= 1.0 - 0.08 * ch * k;
}
//                                                                    
fn x13gloves_seam(d: f32, a: f32, fp: f32, k: f32, o: ptr<function, GlvH>) {
  if (abs(d) > 0.012 || k <= 0.0) { return; }
  let ad = abs(d);
  let split = x13gloves_ln(d, 0.0006, fp);
  let bed = glv_g(d, max(0.003, fp));
  (*o).h += (glv_g(ad - 0.0055, 0.0026) * 0.0003 - bed * 0.0008) * k;
  (*o).cav *= 1.0 - (0.14 * split + 0.12 * bed) * k;
  (*o).soil += 0.12 * bed * k;
  x13gloves_stitch(ad - 0.0034, a, fp, k, o);
}
//                                                                                      
fn x13gloves_weave(p: vec2f, fp: f32, o: ptr<function, GlvH>) {
  let v = glv_vis(0.004, fp) * mix(0.4, 1.0, glv_true);
  if (v <= 0.0) { return; }
  let warp = glv_n(vec2f(p.x / 0.0014, p.y / 0.012), 301u) - 0.5;
  let weft = glv_n(vec2f(p.x / 0.012, p.y / 0.0015), 302u) - 0.5;
  let t = (warp + weft) * v;
  (*o).tone += t * 0.03;
  (*o).h += t * 0.00002;
  (*o).rgh += t * 0.06;
}
//                                                                                                      
fn x13gloves_drag(p: vec2f, c: vec2f, dir: vec2f, r: vec2f, fp: f32, s: u32) -> f32 {
  let d = p - c; let q = vec2f(dot(d, dir), dot(d, vec2f(-dir.y, dir.x)));
  let e = length(q / r);
  if (e > 1.0) { return 0.0; }
  let pitch = 0.0022; let lane = (q.y + 0.0012 * sin(q.x * 160.0 + f32(s % 7u))) / pitch;
  let id = vec2i(i32(floor(lane)), 9);
  let a = glv_h(id, s); let b = glv_h(id, s + 1u);
  let off = (a - 0.5) * r.x * 0.8; let l = r.x * (0.35 + 0.6 * b);
  let along = 1.0 - smoothstep(0.3, 1.0, abs(q.x - off) / l);
  let st = glv_g((fract(lane) - 0.5) * pitch, max(pitch * (0.15 + 0.2 * a), fp * 0.5)) * along * step(0.3, b);
  let env = 1.0 - smoothstep(0.1, 1.0, e);
  return env * (0.4 + 0.6 * st * (0.4 + 0.6 * a));
}

//                                              
fn x13gloves_crown(t: f32) -> f32 { let u = abs(t); return sqrt(max(0.0, 1.0 - u * u * u)); }

//                                                                                                  
//                      
fn x13gloves_pillow(sd: f32, bev: f32, ht: f32, fp: f32, k: f32, o: ptr<function, GlvH>) {
  if (k <= 0.0) { return; }
  let b = max(bev, fp * 2.5);
  let t = saturate(sd / b);
  let sh = 1.0 - (1.0 - t) * (1.0 - t);
  let dome = saturate(sd / (b * 2.6));
  (*o).h += 0.67 * ht * (0.7 * sh + 0.3 * dome * (2.0 - dome)) * k;
  let gap = 1.0 - smoothstep(-0.001, b * 0.6, sd);
  (*o).cav *= 1.0 - 0.27 * gap * k;
  (*o).pad = max((*o).pad, 0.5 * k);
}
//                                                                                                 
fn x13gloves_cell(p: vec2f) -> f32 {
  let x = p.x; let z = p.y;
  let fan = mix(0.72, 1.0, clamp((z - 0.02) / 0.08, 0.0, 1.0)); let cx = x / fan;
  let kz = 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
  let g = (cx + 0.0012 * sin(z * 95.0 + cx * 40.0) + 0.0606) / 0.0303;
  let col = floor(g); let fx = g - col;
  let off = 0.0022 * sin(col * 2.4 + 0.7);
  let c1 = kz - 0.022 + off;
  let dx = min(fx, 1.0 - fx) * 0.0303 * fan;
  let dz = min(abs(z - c1), min(z - 0.04, kz + 0.03 - z));
  return glv_smin(dx, dz, 0.01) - 0.0012;
}

//                                                                                                   
fn x13gloves_smudge(p: vec2f, c: vec2f, dir: vec2f, r: vec2f, fp: f32, s: u32) -> f32 {
  let d = p - c; let q = vec2f(dot(d, dir), dot(d, vec2f(-dir.y, dir.x))) / r;
  let e = length(q);
  if (e > 1.3) { return 0.0; }
  let ph = f32(s % 13u);
  let wob = 0.12 * sin(q.y * 5.0 + ph) + 0.08 * sin(q.x * 4.0 + ph * 1.7);
  let body = 1.0 - smoothstep(0.3, 1.08, e + wob);
  let streak = 0.5 + 0.5 * sin(q.y * 11.0 + ph + 1.5 * sin(q.x * 2.0 + ph));
  return body * (0.85 + 0.15 * mix(0.5, streak, glv_vis(r.y * 0.6, fp)));
}

//                                                                                                      
//                                                             
fn x13gloves_strap(u0: f32, v: f32, fp: f32, o: ptr<function, GlvH>) {
  //                                                                           
  let u = (u0 - 0.6 * v) * 1.15;
  let hw = 0.011;
  if (abs(v) > hw + 0.02) { return; }
  let k = 0.6 + 0.4 * x13gloves_k(fp);
  let sd = hw - abs(v);
  let m = x13gloves_in(sd, fp);
  //                                                              
  let out = max(-sd, 0.0);
  let shade = (1.0 - smoothstep(0.0, select(0.006, 0.011, v < 0.0), out)) * (1.0 - m);
  (*o).cav = mix((*o).cav * (1.0 - 0.5 * shade * k), 1.0, m);
  (*o).stitch *= 1.0 - m; (*o).dep *= 1.0 - m; (*o).scr *= 1.0 - m; (*o).soil *= 1.0 - m;
  let t = saturate(sd / max(0.004, fp * 2.0));
  let edge = 1.0 - (1.0 - t) * (1.0 - t);
  let rib = (glv_n(vec2f(u / 0.002, v / 0.03), 305u) - 0.5) * glv_vis(0.005, fp);
  (*o).h = mix((*o).h, 0.0028 * edge + rib * 0.00006, smoothstep(-0.0005, 0.0005, sd));
  (*o).web = m;
  (*o).pad = max((*o).pad, max(m, shade) * k);
  (*o).tone = mix((*o).tone, rib * 0.04, m);
  x13gloves_stitch(abs(v) - (hw - 0.0045), u, fp, 0.5 * m, o);
  if (abs(u) > 0.09) { return; }
  //                                                    
  let tp = vec2f(u - 0.034, v);
  let tail = glv_box(tp, vec2f(0.03, hw - 0.002), 0.006);
  if (tail > -0.01) {
    let tm = x13gloves_in(tail, fp);
    let tt = saturate(tail / max(0.0035, fp * 2.0));
    (*o).cav *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.007, -tail)) * (1.0 - tm) * k;
    (*o).h += 0.002 * (1.0 - (1.0 - tt) * (1.0 - tt));
    (*o).stitch *= 1.0 - tm;
    (*o).web = mix((*o).web, 1.4, tm);
  }
  //                                                                                       
  let lp = vec2f(u, v);
  let fr = glv_box(lp, vec2f(0.017, 0.0135), 0.005);
  if (fr > -0.014) {
    let fm = x13gloves_in(fr, fp);
    let fs = (1.0 - smoothstep(0.0, 0.01, -glv_box(lp - vec2f(0.002, -0.003), vec2f(0.017, 0.0135), 0.005))) * (1.0 - fm);
    (*o).cav = mix((*o).cav * (1.0 - 0.6 * fs * k), 1.0, fm);
    let ft = saturate(fr / max(0.004, fp * 2.0));
    let slot = glv_box(vec2f(abs(u) - 0.0115, v), vec2f(0.0022, 0.0085), 0.002);
    let sm = x13gloves_in(slot, fp) * fm;
    let lt = saturate(glv_box(lp, vec2f(0.0065, 0.009), 0.003) / max(0.003, fp * 1.5));
    (*o).h = mix((*o).h, 0.0028 + 0.0024 * (1.0 - (1.0 - ft) * (1.0 - ft)) + 0.0018 * lt * (2.0 - lt) - 0.0015 * smoothstep(-0.001, 0.002, slot), smoothstep(-0.0005, 0.001, fr));
    (*o).cav *= 1.0 - 0.6 * sm;
    (*o).met = fm;
    (*o).stitch *= 1.0 - fm;
    (*o).pad = max((*o).pad, max(fm, fs) * k);
  }
}

//                                                    
fn x13gloves_fill(n: vec3f, n0: vec3f, l: vec3f, facing: f32) -> f32 {
  let s = facing * (dot(n, l) - dot(n0, l));
  return 0.45 * s / sqrt(0.2025 + s * s);
}
`;
