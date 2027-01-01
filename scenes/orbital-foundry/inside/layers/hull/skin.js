//
//
const MODE = 0;
export function pick(model, part) {
  const n = String(part.name || ''),
    mn = String(model.name || '');
  if (mn === 'vessel') {
    if (n.startsWith('hsk-')) return { id: parseInt(n.slice(4), 10), age: 0.8, data: MODE };
    if (
      /^(fwd-bulkhead|dome-covers|dome-covers-b|dome-blankets|dome-blankets-b|aft-bulkhead|dome-courses|dorsal-deck)$/.test(
        n,
      )
    )
      return { id: /blanket/.test(n) ? 22 : n === 'fwd-bulkhead' ? 21 : 20, age: 0.8, data: MODE };
    return null;
  }
  if (mn === 'yard') {
    if (n === 'cHull') return { id: 30, post: true, data: MODE };
    if (n === 'cHullB') return { id: 31, post: true, data: MODE };
    if (n === 'cRad') return { id: 32, post: true, data: MODE };
  }
  return null;
}

export const wgsl = /* wgsl */ `
fn hx_skin_vis(size: f32, f: f32) -> f32 { return 1.0 - smoothstep(size * 0.18, size * 0.5, f); }
fn hx_skin_box(q: vec2f, c: vec2f, h: vec2f, f: f32) -> f32 { let d = abs(q - c) - h; return 1.0 - smoothstep(-f * 0.5, f * 0.5, max(d.x, d.y)); }
//                                                         
fn hx_skin_dish(x: f32, pitch: f32) -> f32 { return cos(fract(x / pitch) * 6.2831853); }

fn hx_skin(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra, id: u32, close: bool) -> MkSurf {
  var s = s0;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 1e-4, 50.0);
  let mode = (x.user.x >> 16u) & 255u;
  //                                                 
  let ng = i.ng;
  let rad = normalize(vec3f(0.0, i.pos.y / 900.0, i.pos.z / 2304.0) + vec3f(0.0, 1e-6, 0.0));
  var T = vec3f(1.0, 0.0, 0.0) - ng * ng.x; if (dot(T, T) < 1e-3) { T = vec3f(0.0, 1.0, 0.0); } T = normalize(T);
  let B = normalize(cross(T, rad));
  let ang = atan2(i.pos.z / 48.0, i.pos.y / 30.0);
  let g = vec2f(i.pos.x, ang * 39.5);
  let gx = vec2f(i.dpx.x, dot(i.dpx, B)); let gy = vec2f(i.dpy.x, dot(i.dpy, B));
  let M = textureSampleGrad(mk_tU, mk_s, g / 70.0, 1, gx / 70.0, gy / 70.0) - 0.5;
  let W = textureSampleGrad(mk_tU, mk_s, g / 9.0 + 0.37, 0, gx / 9.0, gy / 9.0);
  var sl = vec2f(0.0); var cav = 1.0;

  if (id >= 30u) {
    // aft extension: keep its tone, add the same construction
    if (!close) { s.albedo *= select(0.95, 0.8, id == 32u); s.rough = saturate(s.rough + 0.2); s.metal *= 0.5; s.coat = 0.0; }
    let cell = select(vec2f(14.0, 5.0), vec2f(9.0, 4.5), mode == 0u);
    let row = floor(g.y / cell.y); let off = select(0.0, fract(row * 0.37) * cell.x, mode == 1u);
    let cc = vec2f((g.x + off) / cell.x, g.y / cell.y); let ci = floor(cc); let q = fract(cc) * cell;
    let h = ofm_h2(vec2i(ci), 71u); let h2 = ofm_h2(vec2i(ci), 72u);
    let blk = ofm_h2(vec2i(floor(g / vec2f(42.0, 25.0))), 73u);
    let vis = hx_skin_vis(cell.y, f);
    let seam = mk_seam2(q, cell, 0.12, vec2f(f));
    let jd = abs(fract(g.x / 42.0 + 0.5) - 0.5) * 42.0; let jt = mk_line(jd, 0.45, f);
    s.albedo *= (1.0 + (h - 0.5) * 0.07 * vis + (blk - 0.5) * 0.08 + M.y * 0.08) * (1.0 - 0.35 * seam) * (1.0 - 0.45 * jt);
    s.rough = clamp(s.rough + (h2 - 0.5) * 0.16 * vis + M.x * 0.15, 0.3, 1.0);
    sl = (vec2f(h, h2) - 0.5) * 0.09 * vis + vec2f(hx_skin_dish(g.x, 3.5), 0.0) * 0.05 * hx_skin_vis(3.5, f);
    if (id == 32u) { s.albedo *= 1.0 - 0.3 * mk_pulses(g.x / 1.5, 0.3, f / 1.5); }
    s.n = normalize(s.n - T * sl.x - B * sl.y);
    return s;
  }

  var c = vec3f(0.5, 0.5, 0.49); var r = 0.5; var met = 0.0;
  var kind = id;
  //                   
  let cellI = floor(i.uv / 64.0);
  let framed = id < 20u && id != 0u && cellI.x > 0.5 && (i.flags & 1u) == 0u;
  let tag = u32(floor(cellI.y / 96.0));
  let sz = max(vec2f(cellI.x, cellI.y - f32(tag) * 96.0) * 0.5, vec2f(0.5));
  let q = clamp(i.uv - cellI * 64.0 - 4.0, vec2f(0.0), sz);
  let e2 = min(q, sz - q); let ed = min(e2.x, e2.y);
  let ctr = q - sz * 0.5;
  let pid = floor((i.edge - 1.0) / 2.0); let age = select(0.35, saturate((i.edge - 1.0 - pid * 2.0) / 1.8), i.edge >= 1.0);
  let h = fract(pid * 0.618034 + 0.13); let h2 = fract(pid * 0.7548777 + 0.41);
  let side = select(0.0, 1.0, !framed && id < 20u && id != 0u);
  let expo = saturate(0.55 + 0.45 * rad.y + 0.3 * rad.z);

  if (id == 20u || id == 21u) { kind = 1u; } if (id == 22u) { kind = 2u; }
  let white = vec3f(0.56, 0.558, 0.548);
  if (kind == 0u) {
    //                                                                      
    c = vec3f(0.55, 0.56, 0.58); met = 0.55; r = 0.45; s.aniso = 0.4;
    let cs = vec2f(6.3, 3.1); let row = floor(g.y / cs.y); let cc = vec2f(g.x / cs.x + row * 0.5, g.y / cs.y);
    let hh = ofm_h2(vec2i(floor(cc)), 5u);
    c *= 0.92 + 0.14 * hh; r += (hh - 0.5) * 0.12;
    let sm = mk_seam2(fract(cc) * cs, cs, 0.04, vec2f(f)); c *= 1.0 - 0.4 * sm;
    sl = vec2f(hx_skin_dish(g.x, 1.6), 0.0) * 0.07 * hx_skin_vis(1.6, f);
    if (mode == 1u) { c = white * 0.8; met = 0.0; r = 0.6; }
  } else if (kind == 1u) {
    c = white; r = select(0.42, 0.38, mode == 1u); s.coat = 0.25; s.coatRough = 0.3;
    if (id == 21u) { c *= 0.8; }
  } else if (kind == 2u) {
    c = vec3f(0.55, 0.54, 0.515); r = 0.85; s.sheen = 0.6; s.f0 = 0.03;
    let ts = 7.0; let o = vec2f(h, h2) * 3.0;
    let tb = textureSampleGrad(mk_tB, mk_s, g / ts + o, 4, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[4].d.w * 0.9;
    if (framed) {
      let hem = mk_line(ed - 0.22, 0.06, f); c *= 1.0 - 0.18 * hem;
      //                                                  
      let qn = max(round(sz.x / 1.1), 1.0); let qq = q.x / sz.x * qn; let v = hx_skin_vis(1.1, f);
      sl.x += cos(qq * 6.2831853) * 0.07 * v;
      c *= 1.0 - 0.07 * mk_pulses(qq, 0.05, f / 1.1);
      c *= 1.0 + (h - 0.5) * 0.06;
    }
  } else if (kind == 3u) {
    //                                                
    c = vec3f(0.7, 0.71, 0.73); r = 0.3; s.coat = 0.4; s.coatRough = 0.2;
    let pitch = 0.8; let v = hx_skin_vis(pitch, f);
    sl.y = hx_skin_dish(q.y, pitch) * 0.08 * v; r += 0.08 * (1.0 - v);
    c *= 1.0 - 0.12 * mk_pulses(q.y / pitch, 0.18, f / pitch);
    let man = select(0.0, 1.0 - smoothstep(0.3 - f, 0.3 + f, e2.x), framed);
    c = mix(c, vec3f(0.5), saturate(man)); met = saturate(man); r = mix(r, 0.35, met); s.coat *= 1.0 - met;
  } else if (kind == 4u) { c = vec3f(0.46, 0.47, 0.49); met = 1.0; r = 0.42; }
  else if (kind == 5u) { c = vec3f(0.58, 0.59, 0.61); met = 1.0; r = 0.36; s.aniso = 0.5; }
  else if (kind == 6u) { c = vec3f(0.72, 0.72, 0.73); met = 1.0; r = 0.28; }
  else if (kind == 7u) { c = vec3f(0.09, 0.092, 0.1); r = 0.7; cav = 0.6; }
  else if (kind == 8u) { c = vec3f(0.36, 0.37, 0.36); r = 0.72; }
  else if (kind == 9u) { c = vec3f(0.42, 0.16, 0.04); r = 0.5; }
  else if (kind == 10u) { c = vec3f(0.25, 0.26, 0.275); r = 0.5; }
  else if (kind == 11u) { c = vec3f(0.8, 0.58, 0.26); met = 1.0; r = 0.32; }
  else if (kind == 12u) { c = white * 0.8; r = 0.55; }
  else if (kind == 13u) { c = vec3f(0.36, 0.2, 0.09); r = 0.6; }

  let painted = kind == 1u || kind == 8u || kind == 10u || kind == 12u;
  if (framed && (painted || kind == 5u)) {
    let v = hx_skin_vis(min(sz.x, sz.y), f);
    c *= 1.0 + (h - 0.5) * 0.09 * v; r += (h2 - 0.5) * 0.18 * v;
    if (mode == 0u) {
      //                                                         
      sl += ((vec2f(h, h2) - 0.5) * 0.07 + ctr / sz * 0.05) * v;
      if (min(sz.x, sz.y) > 1.6 && tag != 3u) {
        // folded edge return and fastener row
        let rim = mk_line(ed - 0.28, 0.025, f); c *= 1.0 - 0.25 * rim;
        let along = select(q.x, q.y, e2.x < e2.y);
        let bolt = mk_line(ed - 0.15, 0.035, f) * mk_pulses(along / 0.7, 0.1, f / 0.7);
        c *= 1.0 - 0.6 * bolt;
        //                                            
        if (tag == 0u && sz.x > 4.0) { let n = round(sz.x / 3.2); let u = q.x / sz.x * n; let sub = ofm_h2(vec2i(i32(floor(u)), i32(pid)), 3u);
          c *= 1.0 - 0.3 * mk_line((fract(u + 0.5) - 0.5) * sz.x / n, 0.025, f) * step(0.5, e2.x);
          r += (sub - 0.5) * 0.08; sl.x += (sub - 0.5) * 0.03 * v; }
      }
      if (tag == 1u && min(sz.x, sz.y) > 2.0) {
        let hc = sz * vec2f(0.4, 0.5); let hh = vec2f(0.9, 0.6); let d = abs(q - hc) - hh; let dd = max(d.x, d.y);
        c *= 1.0 - 0.55 * mk_line(dd, 0.03, f); c *= 1.0 - 0.06 * hx_skin_box(q, hc, hh, f);
        c = mix(c, vec3f(0.12), hx_skin_box(q, hc + vec2f(0.6, 0.0), vec2f(0.08, 0.2), f) * 0.8);
      }
      if (tag == 2u) { let l = mk_pulses(q.x / 0.5, 0.4, f / 0.5) * smoothstep(0.3, 0.4, ed); c *= 1.0 - 0.6 * l; }
      if (tag == 4u) { let d = abs(ctr) - (sz * 0.5 - 0.35); c *= 1.0 - 0.4 * mk_line(max(d.x, d.y), 0.03, f); c = mix(c, vec3f(0.1), hx_skin_box(q, vec2f(sz.x * 0.75, sz.y * 0.7), vec2f(0.2, 0.1), f) * 0.7); }
      if (tag == 5u) { c *= 1.0 - 0.4 * mk_pulses(g.x / 6.3, 0.015, f / 6.3); }
      if (tag == 6u) { c *= 1.0 - 0.5 * mk_pulses(g.y / 0.8, 0.25, f / 0.8) * mk_line(ctr.x, 0.2, f); }
    } else {
      //                                                 
      let fp = 2.1; let bay = ofm_h2(vec2i(i32(floor(g.x / fp)), i32(floor(g.y / 3.0))), 9u);
      let amp = (0.02 + 0.07 * bay * bay + 0.05 * saturate(M.x + 0.2)) * hx_skin_vis(fp, f);
      sl.x += hx_skin_dish(g.x, fp) * amp; sl.y += hx_skin_dish(g.y, 3.2) * amp * 0.5;
      sl += (vec2f(h, h2) - 0.5) * 0.05 * v;
      r += 0.05 * (1.0 - hx_skin_vis(fp, f));
      let sm = mk_seam2(q, sz, 0.035, vec2f(f)); c *= 1.0 - 0.35 * sm; r += 0.1 * sm;
      if (tag == 1u) { //                               
        let band = 1.0 - smoothstep(0.5, 0.7 + W.y * 0.3, e2.x); c = mix(c, c * vec3f(0.9, 0.92, 0.95), band); r += 0.1 * band;
      }
      if (tag == 2u) { let l = mk_pulses(q.x / 0.8, 0.5, f / 0.8); c *= 1.0 - 0.75 * l; sl.x += (fract(q.x / 0.8) - 0.5) * 0.5 * hx_skin_vis(0.8, f); }
      if (tag == 7u && min(sz.x, sz.y) > 2.0) { let d = abs(ctr) - vec2f(0.8, 0.55); c *= 1.0 - 0.5 * mk_line(max(d.x, d.y), 0.03, f); }
    }
  }
  if (id >= 20u && kind == 1u) { sl += M.zw * 0.06; }
  // broad variation crossing seams
  c *= 1.0 + M.y * select(0.10, 0.16, mode == 1u) + (W.y - 0.5) * 0.06;
  r += M.x * 0.18 + (W.z - 0.5) * 0.08;
  if (met > 0.5) { sl += M.zw * 0.05; }
  //                                                                              
  if (painted || kind == 2u || kind == 3u) {
    let uvk = saturate(age * expo * (0.8 + M.x * 1.2 + (h - 0.5) * 0.3));
    c *= mix(vec3f(1.0), vec3f(0.9, 0.86, 0.79), uvk * 0.7); r += 0.12 * uvk; s.coat *= 1.0 - 0.5 * uvk;
  }
  let dA = min(distance(i.pos, vec3f(-20.0, 6.0, 47.0)), distance(i.pos, vec3f(-20.0, 23.0, -30.0)));
  let dB = min(distance(i.pos, vec3f(-182.0, -21.0, 34.0)), distance(i.pos, vec3f(-182.0, -27.0, -20.0)));
  let film = saturate((1.0 - smoothstep(3.0, 13.0, min(dA, dB))) * (0.4 + W.y) + (1.0 - i.ao) * 0.6);
  c *= mix(vec3f(1.0), vec3f(0.72, 0.68, 0.62), film * 0.7); r += 0.1 * film;
  if (kind == 5u || kind == 0u) { let ht = saturate(i.heat) * 0.5; c *= mix(vec3f(1.0), mk_temper(ht), met); }
  c *= 1.0 - 0.15 * side * select(0.0, 1.0, painted);

  if (met > 0.5 && close) { c *= 0.9; }
  if (!close && met < 0.5) { c *= 0.86; }
  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(max(r, mix(0.22, 0.42, mk_ss(0.15, 0.8, f))), 0.18, 1.0);
  s.metal = met; s.cavity = cav; s.anisoDir = T;
  s.n = normalize(ng - T * sl.x - B * sl.y);
  return s;
}
`;
