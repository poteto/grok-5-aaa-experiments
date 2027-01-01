//
//
export const SLOTS = [
  'right',
  'up',
  'fwd',
  'res',
  'obs', //
  'sun', //
  'look', //
  'air', //
  'bc',
  'bx',
  'by', //
  'deck', //
  'tint', //
  'rax', //
  'rpar', //
  'rl', //
  'rf', //
  'rf2', //
  'sax', //
  'spar', //
  'sl', //
  'L', //
  'T', //
  'S', //
  'K', //
  'M', //
  'm0',
  'm1', //
  'x', //
  'y', //
  'z', //
  'clr', //
  'w', //
  'v', //
  'g', //
  'u3', //
  'u4', //
  'u2', //
];

export const MAIN = /* wgsl */ `diagnostic(off, derivative_uniformity);
struct U { ${SLOTS.map((s) => s + ': vec4f').join(', ')} };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var aniso: sampler;
@group(0) @binding(3) var deckT: texture_2d<f32>;
@group(0) @binding(4) var ringT: texture_2d_array<f32>;
@group(0) @binding(5) var shT: texture_2d<f32>;
@group(0) @binding(6) var depthT: texture_depth_2d;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn h22(p: vec2i) -> vec2f { let i = bitcast<vec2u>(p); let a = pcg(i.x ^ pcg(i.y)); let b = pcg(a); return vec2f(f32(a), f32(b)) * (1.0 / 4294967295.0); }
fn sq(x: f32) -> f32 { return x * x; }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

fn duv(n: vec3f) -> vec2f {
  let lon = atan2(dot(n, u.bx.xyz), dot(n, u.bc.xyz)); let lat = asin(clamp(dot(n, u.by.xyz), -1.0, 1.0));
  return vec2f(lon * 0.5 * u.z.x, lat) * u.bc.w + vec2f(u.bx.w, u.by.w);
}

//                                                                                
fn albedo(t: vec4f, det: f32, con: f32, broad: f32) -> vec3f {
  let l = (t.r - 0.56) * con + det;
  let c0 = 0.6 - l * 1.3 + (t.g - 0.5) * 0.2 * con; let c = 0.25 + 0.35 * exp((c0 - 0.6) / 0.35 * select(1.0, 0.8, c0 > 0.6));
  let hv = (t.g - 0.5) * u.w.y;
  var a = vec3f(1.0, 0.97, 0.92) * exp(-max(vec3f(0.30, 0.62, 1.30) + vec3f(-0.12, 0.16, 0.7) * hv, vec3f(0.05)) * c);
  a = mix(a, vec3f(lum(a)) * vec3f(0.92, 0.99, 1.10), saturate(-hv * 1.1));
  a *= exp(clamp(mix(l, (broad - 0.56) * con, 0.6), -0.5, 0.4) * u.u2.w); //                                           
  return max(mix(vec3f(lum(a)), a, u.deck.z), vec3f(0.0));
}

fn shadowT(n: vec3f, gx: vec3f, gy: vec3f) -> f32 {
  if (u.spar.y <= 0.0) { return 1.0; }
  var x: f32; var foot: f32;
  if (u.sl.w > 0.5) {
    //                              
    let a = u.rax.xyz; let l = u.sl.xyz; let la = dot(l, a); let t = -dot(n, a) / la;
    if (t <= 0.0) { return 1.0; }
    let q = n + l * t; let r = length(q); let span = u.rpar.x - u.rax.w; x = (r - u.rax.w) / span;
    let q1 = n + gx; let r1 = length(q1 + l * (-dot(q1, a) / la)); let q2 = n + gy; let r2 = length(q2 + l * (-dot(q2, a) / la));
    foot = (length(vec2f(r1 - r, r2 - r)) + t * 0.002) / span;
  } else {
    let a = u.sax.xyz; let l = u.sl.xyz; let la = dot(l, a); let na = dot(n, a);
    let lp = l - a * la; let np = n - a * na;
    let A = dot(lp, lp); let Bq = dot(np, lp); let C = dot(np, np) - 2.25;
    let t = (-Bq + sqrt(max(Bq * Bq - A * C, 0.0))) / max(A, 1e-4);
    x = (na + t * la * u.spar.z - u.sax.w) / u.spar.x * 0.5 + 0.5;
    foot = length(vec2f(dot(gx, a), dot(gy, a))) / (2.0 * u.spar.x);
  }
  if (x <= 0.0 || x >= 1.0) { return 1.0; }
  return mix(1.0, textureSampleLevel(shT, lin, vec2f(x, 0.5), log2(max(foot * 2048.0, 1.0))).r, u.spar.y);
}

fn globe(n: vec3f, d: vec3f, dx: vec3f, dy: vec3f, t: f32) -> vec3f {
  let L = u.sun.xyz; let mu = max(dot(n, -d), 0.0); let mu0 = dot(n, L) + u.y.y;
  if (mu0 < -max(u.x.y * 3.0, 0.25)) { //                                             
    let la = abs(dot(n, u.rax.xyz)) / 0.3; let rs = pow(la, 1.1) * exp(-0.63 * (pow(la, 1.75) - 1.0));
    let g = u.y.x * rs + u.look.w * (0.5 + 0.5 * mu) + u.M.z * exp(mu0 / 0.05);
    if (g < 1e-5) { return vec3f(0); }
    let c = textureSampleLevel(deckT, aniso, duv(n), 4.0);
    return albedo(c, 0.0, u.deck.x, c.r) * u.tint.rgb * vec3f(0.9, 0.86, 0.84) * g * u.M.y;
  }
  let dn = min(dot(d, n), -0.04);
  let gx = (dx - d * (dot(dx, n) / dn)) * t; let gy = (dy - d * (dot(dy, n) / dn)) * t;
  let uv = duv(n);
  let wrapU = 3.14159265 * u.z.x * u.bc.w;
  var ux = duv(normalize(n + gx)) - uv; var uy = duv(normalize(n + gy)) - uv;
  ux.x -= wrapU * round(ux.x / wrapU); uy.x -= wrapU * round(uy.x / wrapU);
  ux *= u.deck.w; uy *= u.deck.w;
  var c = textureSampleGrad(deckT, aniso, uv, ux, uy);
  var broad = c.r;
  if (u.z.w != 0.0 || u.u2.w > 0.0) { let cb = textureSampleGrad(deckT, aniso, uv, ux * 6.0, uy * 6.0); c.r = c.r + (c.r - cb.r) * u.z.w; broad = cb.r; }
  //                                                                           
  let k = vec2f(u.x.z * 0.5, u.x.z); let w = (c.rg - 0.5) * vec2f(0.02, 0.04);
  let c2 = textureSampleGrad(deckT, aniso, uv * k + w + vec2f(0.37, 0.61), ux * k, uy * k);
  var det = (c2.b - 0.5) * 0.4 * u.deck.y;
  //                                                                          
  let tpp = min(length(ux), length(uy)) * 2048.0; let fz = u.w.z * (1.0 - smoothstep(0.8, 2.0, tpp));
  if (fz > 0.0) { let k3 = k * vec2f(2.3, 3.1); let c3 = textureSampleGrad(deckT, aniso, uv * k3 + w * 2.0 + (c2.b - 0.5) * 0.03 + vec2f(0.71, 0.13), ux * k3, uy * k3); det += (c3.b - 0.5) * 0.5 * fz; }
  //                                                                    
  let con = u.deck.x * exp(-u.air.z * 0.5 * (1.0 / max(mu, 0.08) - 1.0));
  let alb = albedo(c, det * con, con, broad) * u.tint.rgb;
  let sh = shadowT(n, gx, gy);
  //                                        
  let lt = L - n * dot(n, L); let ll = max(length(lt), 1e-3);
  let stp = max(0.0015, min(length(gx), length(gy)) * 1.5);
  var so = duv(normalize(n + lt / ll * stp)) - uv; so.x -= wrapU * round(so.x / wrapU);
  let h1 = textureSampleGrad(deckT, aniso, uv + so, ux, uy).a;
  let h2 = textureSampleGrad(deckT, aniso, uv + so * 3.0, ux * 2.0, uy * 2.0).a;
  let rel = clamp(1.0 + ((c.a - h1) * 3.0 + (c.a - h2) * 1.5) * u.look.z * (1.3 - 0.8 * saturate(mu0 * 2.0)), 0.6, 1.4);
  //                                                             
  let soft = u.x.y;
  let m = max(mu0, 0.0) + soft * 0.5 * exp(min(mu0, 0.0) / max(soft, 1e-3)) * (1.0 - smoothstep(0.0, soft * 2.0, mu0));
  let mm = mix(m, (1.0 - exp(-m * 3.0)) / (1.0 - exp(-3.0)), u.look.x);
  let kk = mix(vec3f(1.0), vec3f(0.97, 0.93, 0.87), u.look.y);
  let muc = max(mu, 0.06);
  var dif = pow(vec3f(max(mm, 1e-5)), kk) * pow(vec3f(muc), kk - 1.0);
  dif *= smoothstep(0.0, 0.12, mu) * 0.35 + 0.65;
  dif *= smoothstep(-soft * 3.0, 0.0, mu0);
  //                                                                                    
  dif *= mix(1.0, smoothstep(0.0, 0.9, mu0) * 1.15, u.v.x) * mix(1.0, sqrt(max(mu, 0.03)), u.v.y);
  let warm = mix(mix(vec3f(1.0), vec3f(1.0, 0.78, 0.6), u.tint.w), vec3f(1.0), smoothstep(0.0, 0.2, mu0));
  let shc = mix(vec3f(0.95, 0.95, 1.05) * u.spar.w, vec3f(1.0), sh);
  var col = alb * dif * warm * rel * shc;
  if (u.u4.y > 0.0) { col = mix(col, vec3f(lum(col)) * vec3f(0.9, 0.98, 1.12), u.u4.y * (1.0 - smoothstep(0.0, 0.5, mu0))); } //                           
  //                      
  let veil = 1.0 - exp(-u.air.z * 0.3 * (1.0 / max(mu, 0.05) - 1.0));
  col = mix(col, vec3f(0.85, 0.80, 0.74) * lum(dif) * 0.7 * mix(0.5, 1.0, sh), veil * 0.5);
  //              
  col += alb * vec3f(1.0, 0.85, 0.72) * u.M.z * exp(min(mu0, 0.0) / 0.05) * (1.0 - smoothstep(0.0, 0.1, mu0));
  //                            
  let la = abs(dot(n, u.rax.xyz)) / 0.3;
  let rs = pow(la, 1.1) * exp(-0.63 * (pow(la, 1.75) - 1.0));
  col += alb * vec3f(0.95, 0.88, 0.78) * u.y.x * rs * (1.0 - smoothstep(-0.05, 0.1, mu0));
  col += alb * vec3f(0.8, 0.8, 0.85) * u.look.w * (1.0 - smoothstep(-0.1, 0.1, mu0)) * (0.5 + 0.5 * mu);
  return col * u.M.y;
}

fn stars(d: vec3f, pa: f32) -> vec3f {
  if (u.air.w <= 0.0) { return vec3f(0); }
  let a = abs(d); var q: vec2f; var f = 0;
  if (a.x > a.y && a.x > a.z) { q = d.yz / a.x; f = select(0, 1, d.x < 0.0); } else if (a.y > a.z) { q = d.xz / a.y; f = select(2, 3, d.y < 0.0); } else { q = d.xy / a.z; f = select(4, 5, d.z < 0.0); }
  let sg = u.u2.y; let g = q * sg; let id = vec2i(floor(g)) + vec2i(f * 1000, 0);
  let h = h22(id); if (h.x > 0.1) { return vec3f(0); }
  let c = floor(g) + 0.25 + 0.5 * h22(id + 77);
  let p0 = 0.0006 * 110.0 / sg; let r = length(g - c) / sg / max(pa, p0);
  let thin = min(1.0, sq(p0 * 1.5 / pa)); //                                        
  let mag = pow(h.y, 7.0) * 1.2 + 0.05;
  return mix(vec3f(0.8, 0.9, 1.1), vec3f(1.1, 0.93, 0.78), h22(id + 5).x) * mag * exp(-r * r * 1.2) * u.air.w * thin;
}

fn moon(d: vec3f, m: vec4f, pa: f32, bg: vec3f) -> vec3f {
  if (m.w <= 0.0) { return bg; }
  let oc = m.xyz - u.obs.xyz; let t = dot(oc, d); if (t <= 0.0) { return bg; }
  let pv = d * t - oc; let b = length(pv); let w = t * pa;
  let cov = saturate((m.w - b) / w + 0.5); if (cov <= 0.0) { return bg; }
  let bb = min(b, m.w * 0.999); let n = normalize(pv / max(b, 1e-6) * bb - d * sqrt(m.w * m.w - bb * bb));
  let tx = textureSampleLevel(deckT, lin, n.xy * 0.2 + n.z * 0.1, 3.0);
  let l = max(dot(n, u.sun.xyz), 0.0);
  return mix(bg, vec3f(0.85, 0.82, 0.78) * (0.6 + 0.7 * tx.r) * (pow(l, 0.8) * 1.2 + 0.004), cov);
}

fn ringlets(p: f32, foot: f32) -> f32 {
  let i = i32(floor(p)); let f = fract(p);
  let a = h22(vec2i(i, 17)).x - 0.5; let b = h22(vec2i(i + 1, 17)).x - 0.5;
  return mix(a, b, smoothstep(0.2, 0.8, f)) * 2.0 * (1.0 - smoothstep(0.3, 1.2, foot));
}
struct Ring { c: vec3f, T: f32, t: f32 };
fn rings(d: vec3f, dx: vec3f, dy: vec3f) -> Ring {
  var R: Ring; R.c = vec3f(0); R.T = 1.0; R.t = -1.0;
  if (u.rpar.y <= 0.0) { return R; }
  let o = u.obs.xyz; let ax = u.rax.xyz; let dn = dot(d, ax);
  if (abs(dn) < 1e-5) { return R; }
  let hgt = dot(o, ax); let t = -hgt / dn; if (t <= 0.0) { return R; }
  let q = o + d * t; let r = length(q); let rd = q / r; let span = u.rpar.x - u.rax.w;
  let x = (r - u.rax.w) / span;
  if (x < -0.1 || x > 1.1) { return R; }
  let d1 = d + dx; let d2 = d + dy; let e1 = dot(d1, ax); let e2 = dot(d2, ax);
  let q1 = o + d1 * (-hgt / select(e1, dn, abs(e1) < 1e-4)) - q; let q2 = o + d2 * (-hgt / select(e2, dn, abs(e2) < 1e-4)) - q;
  let tang = max(length(q1), length(q2));
  let foot = min(length(vec2f(dot(q1, rd), dot(q2, rd))) + tang * tang / (8.0 * r), 0.5) / span;
  let mu = abs(dn);
  //                                                                          
  let row = clamp(log2(max(mu, 0.08) / 0.08) / 1.2, 0.0, 2.999); let r0 = i32(row);
  let lod = log2(max(foot * 8192.0 * u.u3.z, 1.0));
  var s = mix(textureSampleLevel(ringT, lin, vec2f(x, 0.5), r0, lod), textureSampleLevel(ringT, lin, vec2f(x, 0.5), r0 + 1, lod), fract(row));
  //                                                                                              
  let rt = foot * 8192.0;
  if (rt < 2.0) { let f1 = ringlets(x * 8192.0 * 1.7, rt * 1.7) * 0.6 + ringlets(x * 8192.0 * 5.3 + 91.0, rt * 5.3) * 0.4;
    s = vec4f(s.rgb * (1.0 + 0.3 * f1 * u.u2.x), saturate(s.a + (1.0 - s.a) * s.a * 0.6 * -f1 * u.u2.x)); }
  if (x < 0.0 || x > 1.0) { let e = saturate(1.0 - max(-x, x - 1.0) / max(foot, 1e-5)); s = vec4f(s.rgb * e, mix(1.0, s.a, e)); }
  //                                                                  
  let RL = u.rl.xyz; let tl = -dot(q, RL); var ps = 1.0;
  if (tl > 0.0) { let bl = length(q + RL * tl); let w = max(tl * 0.004, 0.002) * u.u3.x; let z = clamp((bl - 1.0) / w, -1.0, 1.0); ps = 1.0 - (acos(z) - z * sqrt(1.0 - z * z)) / 3.14159265; }
  ps = mix(1.0, ps, u.rl.w);
  let az = mix(1.0, 0.4 + 0.8 * smoothstep(-0.9, 0.9, dot(rd, normalize(RL - ax * dot(RL, ax)))), u.rpar.z);
  var fall = 1.0;
  if (u.rf.w > 0.0) { let fa = acos(clamp(dot(d, u.rf.xyz), -1.0, 1.0)); fall = mix(1.0, u.rf2.w + (1.0 - u.rf2.w) * exp(-fa / u.rf2.x), u.rf.w); }
  let thin = (1.0 - s.a) * s.a * 4.0;
  let fw = 1.0 + u.rf2.z * (0.3 + thin) * min(hg(dot(d, u.L.xyz), 0.6) * 0.12, 1.2);
  let edge = mix(vec3f(1.0, 0.7, 0.5), vec3f(1.0), ps);
  //                                         
  let e1r = normalize(cross(ax, vec3f(0.31, 0.83, 0.46))); let e2r = cross(ax, e1r);
  let th = atan2(dot(rd, e2r), dot(rd, e1r)) / 6.2831853;
  var drift = 1.0;
  if (u.u2.z > 0.0) { drift = 1.0 + (textureSampleLevel(deckT, aniso, vec2f(th * 3.0, x * 0.7), 5.0).g - 0.5) * u.u2.z; }
  var keep = 1.0;
  if (u.w.x > 0.0) { keep = mix(1.0, smoothstep(u.clr.w * 0.5, u.clr.w * 1.6, acos(clamp(dot(d, u.clr.xyz), -1.0, 1.0))), u.w.x); }
  R.c = s.rgb * u.rpar.y * az * fall * fw * drift * keep * (ps * edge + u.u3.y);
  R.T = mix(1.0, s.a, u.rpar.w); R.t = t;
  return R;
}

//                                                                           
fn limbP(h: f32, W: f32) -> vec3f {
  let tc = vec3f(0.9, 1.0, 1.15) * exp(-h / W);
  return tc * exp(-tc) * 2.718;
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  if (textureLoad(depthT, vec2i(fc.xy), 0) > 0.0) { discard; }
  let ndc = vec2f(fc.x / u.res.x * 2.0 - 1.0, 1.0 - fc.y / u.res.y * 2.0) + u.res.zw;
  let d = normalize(u.fwd.xyz + u.right.xyz * ndc.x * u.right.w + u.up.xyz * ndc.y * u.up.w);
  let kk = 2.0 * u.up.w / u.res.y * dot(d, u.fwd.xyz);
  let dx = (u.right.xyz - d * dot(d, u.right.xyz)) * kk; let dy = (u.up.xyz - d * dot(d, u.up.xyz)) * kk;
  let pa = length(dx);
  let o = u.obs.xyz; let D = u.obs.w; let upv = o / D;
  let tm = -dot(o, d); let pv = o + d * tm; let b = length(pv);
  let h = acos(clamp(-dot(d, upv), -1.0, 1.0)) - asin(1.0 / D);   //                       
  let cov = 1.0 - smoothstep(-pa * 0.7, pa * 0.7, h);
  let L = u.L.xyz; let cs = dot(d, L); let sa = acos(clamp(cs, -1.0, 1.0));
  let rise = u.M.x > 0.5; let brk = u.K.x; let prg = u.K.y;
  let W = max(u.air.y, pa * 0.6); let wk = u.air.y / W;

  var glow = vec3f(0); var inner = vec3f(0); var veil = 0.0; var occ = 1.0;
  var az = 0.0; let Z = u.v.z;
  let hot = mix(vec3f(1.0, 0.36, 0.12), vec3f(1.0, 0.66, 0.36), brk);
  let gold = mix(vec3f(1.0, 0.60, 0.32), vec3f(1.0, 0.88, 0.72), brk);
  let blue = vec3f(0.40, 0.60, 1.0); let teal = vec3f(0.50, 0.74, 0.95);
  if (rise) {
    let side = normalize(d - upv * dot(d, upv) + 1e-6);
    az = acos(clamp(dot(side, u.T.xyz), -1.0, 1.0)) * u.v.w;
    let reach = u.S.w; let along = exp(-az / reach) * 1.35; let alongN = exp(-az / (reach * 0.3));
    let hp = max(h, 0.0); let dd = max(-h, 0.0);
    let wN = max(W * (0.8 + 0.6 * alongN * (0.4 + brk)), pa * 0.6);
    let l0 = exp(-hp / wN);
    let l1 = exp(-sq((hp - W * 1.6) / (W * 0.9)));
    let l2 = exp(-hp / (W * 3.2)) * smoothstep(0.0, W * 2.5, hp);
    let l3 = exp(-sq((hp - W * 5.0) / (W * 0.7)));
    let far = u.y.w * (1.0 + prg) * (0.3 + 0.7 * exp(-az / (0.6 * Z)));
    let core = far * 1.2 + 3.2 * along + 10.0 * alongN;
    glow = (hot * l0 * core + gold * l1 * (far * 0.5 + 2.2 * along + 4.5 * alongN)
      + mix(blue, teal, alongN * 0.5) * l2 * (far * 1.6 + 1.3 * along + 1.5 * alongN) + teal * l3 * (far * 0.25 + 0.3 * along)) * u.T.w;
    occ = mix(1.0, 0.4, l0);
    veil = exp(-dd / (W * 4.0));
    inner = (hot * exp(-dd / (W * 1.3)) * core + mix(vec3f(0.9, 0.5, 0.3), blue, smoothstep(0.0, W * 8.0, dd) * 0.6 * (1.0 - u.g.z)) * veil * (far + 0.9 * along + 1.5 * alongN)) * u.T.w;
    veil *= 0.6;
    if (u.g.x > 0.0) {
      //                                                                 
      let A = exp(-az / u.g.w); let An = exp(-az / (u.g.w * 0.35));
      let T = u.g.y * Z * (0.6 + 0.6 * A + 0.9 * An);
      let warmG = mix(vec3f(1.0, 0.52, 0.26), vec3f(1.0, 0.64, 0.38), brk);
      let paleG = mix(vec3f(1.0, 0.76, 0.56), vec3f(1.0, 0.84, 0.68), brk);
      let amt = u.g.x * (0.08 + 1.3 * A + 2.2 * An);
      let up1 = exp(-hp / T); let up2 = exp(-sq(hp / (T * 2.6)));
      glow = mix(glow, glow * vec3f(1.2, 1.0, 0.78), u.g.z);
      glow += (paleG * up1 * 1.2 + mix(warmG, vec3f(0.95, 0.85, 0.8), 0.5) * up2 * 0.3) * amt;
      let dn1 = exp(-dd / (T * 1.2)); let dn2 = exp(-sq(dd / (T * 3.0)));
      inner += (paleG * dn1 + warmG * dn2 * 0.5) * amt;
      veil = max(veil, dn1 * 0.4 * saturate(A * 2.0));
    }
  } else if (abs(h) < W * 40.0) {
    let m = dot(pv / max(b, 1e-6), u.sun.xyz);
    let lit = smoothstep(-0.25, 0.3, m);
    let ph = 0.35 + 0.65 * min(0.8 * hg(cs, 0.7) * 0.15 + 0.2 * hg(cs, 0.3) * 0.5, 2.0);
    let p = limbP(h - W * 0.5, W) + 0.05 * vec3f(0.8, 0.85, 1.0) * exp(-max(h, 0.0) / (W * 5.0)) * smoothstep(-W, W, h);
    var tint = mix(mix(vec3f(1.0), vec3f(1.0, 0.72, 0.5), u.tint.w), vec3f(0.92, 0.95, 1.0), smoothstep(-0.05, 0.25, m) * (1.0 - u.x.w));
    tint = mix(tint, vec3f(1.0, 0.93, 0.84), u.u3.w);
    glow = tint * p * u.air.x * wk * (u.x.x + lit * ph) * (1.0 - smoothstep(W * 20.0, W * 40.0, abs(h)));
    inner = glow;
  }

  var back = vec3f(0); var front = vec3f(0); var tHit = 1e9;
  let R = rings(d, dx, dy);
  if (cov < 1.0) {
    back = stars(d, pa) * (1.0 - 0.6 * brk);
    back = moon(d, u.m0, pa, back); back = moon(d, u.m1, pa, back);
    if (R.t > 0.0) {
      let ext = select(1.0, 1.0 - 0.8 * exp(-max(h, 0.0) / (W * 1.5)), R.t > tm && tm > 0.0);
      back = back * R.T + R.c * ext;
    }
    if (u.K.z > 0.0) {
      //                                                
      let sr = 0.0042 * Z;
      let q = d - L * cs; let qx = dot(q, u.S.xyz); let qy = dot(q, cross(u.S.xyz, L));
      let fl = mix(0.6, 1.0, smoothstep(0.0, 0.012 * Z, u.L.w));
      let rr = length(vec2f(qx, qy / fl));
      let disk = (1.0 - smoothstep(sr - pa, sr + pa, rr)) * step(0.0, cs);
      let ext = smoothstep(0.0, W * 3.0, h);
      back += mix(vec3f(1.0, 0.4, 0.14), vec3f(1.0, 0.93, 0.84), ext) * disk * 60.0 * u.K.z * (0.3 + 0.7 * ext) * mix(0.5, 1.0, R.T);
    }
    back = back * occ + glow;
  }
  if (cov > 0.0) {
    let bb = min(b, 0.99999); tHit = tm - sqrt(max(1.0 - bb * bb, 0.0));
    let n = normalize(o + d * tHit);
    front = globe(n, d, dx, dy, tHit);
    if (u.z.y > 0.0) { front *= mix(u.z.z, 1.0, exp(min(h, 0.0) / u.z.y)); }
    if (rise) { front *= 1.0 + min(hg(cs, 0.8) * 0.05, 0.8); }
    front = front * (1.0 - veil) + inner;
    if (R.t > 0.0 && R.t < tHit) { front = front * mix(1.0, R.T, u.rf2.y) + R.c * u.rf2.y; }
  }
  var col = mix(back, front, cov);

  if (rise) {
    let fl = u.K.z * brk;
    if (fl > 0.0) {
      let q = d - L * cs; let qx = dot(q, u.S.xyz) / Z; let qy = dot(q, cross(u.S.xyz, L)) / Z; let r = sa / Z; let pz = pa / Z;
      //                                                                                    
      let cr = max(0.004, pz * 2.5);
      let core = 24.0 * (1.0 - smoothstep(cr * 0.75, cr * 1.2 + pz, r)) + 5.0 * exp(-r / 0.0045);
      let halo = 0.55 / (1.0 + sq(r / 0.006)) * exp(-r / 0.025);
      let ah = abs(h);
      let wedge = W * 1.2 + 0.005 * Z * exp(-az / (0.07 * Z));
      let streak = exp(-ah / max(W * 1.1, pa)) * exp(-az / (0.22 * Z)) * 5.0 + exp(-sq(ah / wedge)) * exp(-az / (0.1 * Z)) * 3.0;
      let lens = exp(-abs(qy) / max(0.0012, pz)) * exp(-abs(qx) / 0.025) * 1.2;
      let a = atan2(qy, qx) + 0.3;
      let star = pow(abs(cos(a * 3.0)), 160.0) * exp(-r / 0.006) * 0.5;
      let gc = mix(vec3f(1.0, 0.58, 0.3), vec3f(1.0, 0.9, 0.78), saturate(brk));
      let below = mix(1.0, 0.06 + 0.94 * exp(-max(-h, 0.0) / (0.002 * Z)), cov);
      col += gc * lens * fl * u.K.w * mix(1.0, 0.5, cov);
      col += (gc * (core + halo + star) * below + gc * streak) * fl * u.K.w;
      if (u.u4.x > 0.0) { col += gc * vec3f(1.0, 0.9, 0.8) * (0.5 / (1.0 + sq(r / 0.018)) + 0.08 / (1.0 + sq(r / 0.07))) * exp(-r / 0.3) * fl * u.u4.x * mix(1.0, 0.35, cov); }
    }
    let pre = exp(-sq(az / (0.05 * Z))) * exp(-abs(h) / (0.006 * Z));
    col += gold * pre * 2.5 * smoothstep(-0.014 * Z, 0.0, u.L.w) * (1.0 - brk * 0.8) * u.T.w;
  }
  //              
  let pk = max(col.r, max(col.g, col.b)); let kn = u.M.w;
  if (pk > kn) { col *= (kn + (pk - kn) / (1.0 + (pk - kn) / (kn * u.y.z))) / pk; }
  return vec4f(max(col * u.sun.w, vec3f(0)), 0.0);
}`;

export const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, i, 0) + textureLoad(src, i + vec2i(1, 0), 0) + textureLoad(src, i + vec2i(0, 1), 0) + textureLoad(src, i + vec2i(1, 1), 0)));
}`;
