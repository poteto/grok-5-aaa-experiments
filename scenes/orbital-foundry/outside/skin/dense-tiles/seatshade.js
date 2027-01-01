const f = (v) => (+v).toFixed(6);
export function seatCode(S, Q, o = {}) {
  const RS = Q.RS,
    SW = Q.shoulder * (RS ? RS.w : 1),
    SD = Q.drop * (RS ? RS.d : 1);
  return /* wgsl */ `
//                                                                                          
fn ds_near(c: SkCtx) -> f32 { return 1.0 - mk_ss(${f(o.hand ? 1.6 : 1.8)}, ${f(o.hand ? 2.7 : 3.0)}, c.level + c.ldata.x + c.blend); }

fn ds_face(c: SkCtx, s0: SkSurf, cut: bool) -> SkSurf {
  var s = s0;
  //                                           
  let on0 = ds_near(c);
  if (on0 <= 0.0 || ${f(Q.drop)} <= 0.0) { return s; }
  let H = skn_hex(c.q); let E = skn_edge(H.o);
  if (E.x > ${f(Q.shoulder * 1.3 + 0.03)}) { return s; }
  var on = on0;
  if (cut) { let v = max(c.vedge - ${f(o.code0 ?? 256)}, 0.0); let cd = max(v - floor((v + 0.5) / 512.0) * 512.0, 0.0) / 500.0; on *= mk_ss(${f(Q.taper * 0.8)}, ${f(Q.taper + 0.03)}, cd); }
  let R = dt_round(H.o, 0.024);
  let en = R.yz;
  //                                 
  let T = normalize(vec3f(1.0, 0.0, 0.0) - c.hn * c.hn.x + vec3f(0.0, 1e-6, 0.0));
  let B = cross(T, c.hn);
  //                                                
  let tr = skn_r4(skn_h(H.c, c.seed + 2511u));
  //                                                                                
  let ea = tr.z * 6.2832; let side = 0.5 + 0.5 * dot(en, vec2f(cos(ea), sin(ea)));
  ${
    RS
      ? `//                                     
  let wv = mk_vn(c.q / 0.045, 3309u) - 0.5;
  let w0 = ${f(SW)} * mix(${f(RS.wLo)}, ${f(RS.wHi)}, tr.x) * mix(${f(RS.sLo)}, 1.0, side) * (1.0 + 0.4 * wv);
  let d0 = ${f(SD)} * mix(${f(RS.dLo)}, ${f(RS.dHi)}, tr.y) * mix(${f(RS.tLo)}, 1.0, side) * (1.0 + 0.5 * wv);`
      : `let w0 = ${f(Q.shoulder)} * mix(0.75, 1.0, tr.x) * mix(0.8, 1.0, side);
  let d0 = ${f(Q.drop)} * mix(0.7, 1.0, tr.y) * mix(0.75, 1.0, side);`
  }
  let fe = max(abs(dot(c.gx, en)) + abs(dot(c.gy, en)), 1e-5);
  //                                                          
  let w = max(w0, fe * 1.5);
  let d = max(R.x - ${f(Q.rim + (Q.bare ?? 0))}, 0.0);
  let u = 1.0 - saturate(d / w);
  if (u <= 0.0) { return s; }
  // z = -d0 * (1.5 u^2 - 0.5 u^3): an ease out of the face onto an even slope that ends in a crisp break at the rim
  let sl = d0 * (3.0 * u - 1.5 * u * u) / w * (w0 / w) * on;
  let o3 = T * en.x + B * en.y;
  s.n = normalize(s.n + o3 * sl);
  //                                                                                          
  let up = dot(c.L, c.hn);
  let L2 = vec2f(dot(c.L, T), dot(c.L, B));
  let across = dot(L2, en);
  let foot = d0 * (1.5 * u * u - 0.5 * u * u * u);
  let run = d + ${f(Q.gap + Q.rim)} + w0 * 0.8;
  let lit = mk_ss(0.0, 0.1, up);
  var occ = 0.0;
  if (across > 0.01) { let hgt = foot - run / across * max(up, 0.0); let pen = 0.0004 + fe * 0.3; occ = smoothstep(-pen, pen, hgt) * lit; }
  s.selfShadow = max(s.selfShadow, occ * 0.4 * on);
  let cav = u * u * on * saturate(d0 / 0.003 + 0.3);
  s.cavity *= 1.0 - 0.25 * cav;
  s.occl *= 1.0 - 0.2 * cav;
  //                                                                                                            
  //                                                                                                        
  let rel = clamp((dot(s.n, c.L) - dot(s0.n, c.L)) / max(up, 0.25), -1.0, ${f(Q.relMax ?? 1.5)}) * lit * (1.0 - occ * 0.4);
  let g = ${f(Q.gain ?? 1)};
  s.albedo = max(s.albedo * (1.0 + 0.8 * g * rel) + vec3f(0.97, 0.985, 1.0) * ${f((Q.lift ?? 0.02) * (RS ? RS.lift : 1))} * max(rel, 0.0) * skn_lift, vec3f(0.0));
  s.keep = clamp(s.keep * (1.0 + ${f(Q.sheen ?? 1.5)} * rel), 0.0, 0.99);
  return s;
}
`;
}
