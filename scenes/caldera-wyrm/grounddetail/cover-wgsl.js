export const PATTERN = (S) => /* wgsl */ `
@out tex o: rgba8unorm;
fn cv_w(p: vec2f, per: i32, s: i32) -> vec4f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0; var id2 = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = vec2i(x, y); let c = wrapi(i + q, per) + vec2i(s * 131, s * 71); let r = vec2f(q) + h22(c) * 0.9 + 0.05 - f;
    let d = length(r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(c + 911); id2 = h21(c + 377); } else if (d < d2) { d2 = d; } } }
  return vec4f(d1, d2, id, id2);
}

fn cv_ros(p: vec2f, per: i32, s: i32, reach: f32, grow: f32) -> vec3f {
  let i = vec2i(floor(p)); let f = fract(p); var best = 0.0; var second = 0.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = vec2i(x, y); let c = wrapi(i + q, per) + vec2i(s * 131, s * 71); let r = vec2f(q) + h22(c) * 0.8 + 0.1 - f;
    let a = h21(c + 911); let rad = reach * (0.5 + 0.6 * a * a);
    let ang = atan2(r.y, r.x + 1e-5); let ph = h21(c + 57) * 6.283;
    let lobe = 1.0 + 0.1 * sin(ang * (3.0 + floor(a * 5.0)) + ph) + 0.06 * sin(ang * 9.0 + ph * 2.0);
    let d = length(r) / (rad * lobe);
    let top = 0.35 + 0.65 * h21(c + 211);
    let v = top * (1.0 - grow * min(d, 1.0)) * (1.0 - smoothstep(0.8, 1.15, d));
    if (v > best) { second = best; best = v; id = h21(c + 377); } else if (v > second) { second = v; } } }
  return vec3f(best, best - second, id);
}

fn cv_straw(p: vec2f, per: i32, s: i32, len: f32, wid: f32, lean: f32) -> vec2f {
  let i = vec2i(floor(p)); let f = fract(p); var best = 0.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = vec2i(x, y); let c = wrapi(i + q, per) + vec2i(s * 131, s * 71);
    for (var k = 0; k < 2; k++) {
      let cc = c + vec2i(k * 977, k * 313); let r = f - (vec2f(q) + h22(cc));
      let a = (h21(cc + 17) - 0.5) * mix(3.1416, 1.3, lean); let d = vec2f(cos(a), sin(a));
      let l = len * (0.6 + 0.6 * h21(cc + 29)); let t = clamp(dot(r, d), -l, l);
      let e = length(r - d * t); let v = (1.0 - smoothstep(wid * 0.4, wid, e)) * (0.55 + 0.45 * h21(cc + 41));
      if (v > best) { best = v; id = h21(cc + 53); } } } }
  return vec2f(best, id);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${S}.0;
  let w = vec2f(fbmT(uv * 5.0, 5, 3), fbmT(uv * 5.0 + 3.0, 5, 3));
  let w2 = vec2f(gnoise(uv * 24.0, 24), gnoise(uv * 24.0 + 7.0, 24));
  let w3 = vec2f(gnoise(uv * 64.0, 64), gnoise(uv * 64.0 + 5.0, 64));

  let big = fbmT(uv * 3.0 + w * 0.5, 3, 3);
  let r1 = cv_ros(uv * 8.0 + w * 0.25 + w2 * 0.05, 8, 1, 0.6, 0.25);
  let r2 = cv_ros(uv * 14.0 + w * 0.4 + w2 * 0.08, 14, 2, 0.55, 0.25);
  let r3 = cv_ros(uv * 26.0 + w2 * 0.12, 26, 3, 0.5, 0.25);
  let v1 = r1.x; let v2 = r2.x * 0.85; let v3 = r3.x * 0.7;
  var lich = max(max(v1, v2), v3);
  lich = lich * (0.85 + big * 0.5) + w3.x * 0.03 * step(0.05, lich);
  let seam = select(smoothstep(0.0, 0.06, r2.y), smoothstep(0.0, 0.05, r1.y), v1 > v2);
  lich = sat(lich) * mix(0.8, 1.0, seam);

  let kid = select(select(r3.z, r2.z, v2 > v3), r1.z, v1 > max(v2, v3));
  let kn = fbmT(uv * 4.0 + 31.0, 4, 2);
  let kind = sat(0.5 + kn * 1.1 + (kid - 0.5) * 0.45);

  let d0 = fbmT(uv * vec2f(3.0, 3.0) + w * 0.7 + 9.0, 3, 4);
  let d1 = fbmT(uv * 10.0 + w * 1.4, 10, 3);
  let s1 = cv_straw(uv * 14.0, 14, 21, 0.75, 0.16, 0.55);
  let s2 = cv_straw(uv * 26.0 + 0.5, 26, 22, 0.8, 0.22, 0.3);
  let straw = max(s1.x, s2.x * 0.85);
  let litt = sat(0.5 + d0 * 0.85 + d1 * 0.4 + (straw - 0.4) * 0.42);

  let g1 = cv_w(uv * 22.0 + w2 * 0.25, 22, 11); let g2 = cv_w(uv * 52.0, 52, 12);
  let bed = fbmT(uv * 4.0 + w + 21.0, 4, 3);
  let grain = (1.0 - smoothstep(0.1, 0.7, g1.x)) * (0.35 + 0.65 * g1.z) * 0.6 + (1.0 - smoothstep(0.1, 0.8, g2.x)) * (0.3 + 0.7 * g2.z) * 0.4;
  let grit = sat(0.45 + bed * 0.65 + (grain - 0.28) * 0.85);
  textureStore(o, id.xy, vec4f(sat(lich), kind, litt, grit));
}`;

export const LAYER = (O) => {
  const f = (v) => (+v).toFixed(5);
  const v3 = (a) => `vec3f(${a.map(f).join(',')})`;
  return /* wgsl */ `
@in texD cv_z; @in tex cv_v; @in tex cv_map; @in tex cv_h; @in tex cv_pat;
struct cv_O { @builtin(position) pos: vec4f };
const CV_O = vec2f(${f(O.x0)}, ${f(O.z0)}); const CV_S = vec2f(${f(O.sx)}, ${f(O.sz)});
const CV_W = vec2f(${f(O.wind[0])}, ${f(O.wind[1])});
const CV_U = ${v3(O.U)}; const CV_V = ${v3(O.V)};
const CV_FAR = vec2f(${f(O.far0)}, ${f(O.far1)});
@vertex fn vs(@builtin(vertex_index) vi: u32) -> cv_O {
  var o: cv_O; o.pos = vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.5, 1); return o; }
fn cv_at(px: vec2i) -> vec3f {
  let p = clamp(px, vec2i(0), vec2i(F.res.xy) - 1); let uv = (vec2f(p) + 0.5) * F.res.zw;
  let n = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - F.lens.xy;
  return (F.fwd.xyz + F.right.xyz * n.x + F.up.xyz * n.y) * (F.lens.z / max(textureLoad(cv_z, p, 0), 1e-7));
}

fn cv_m(uv: vec2f, k: f32) -> vec4f {
  let v = clamp(uv.y, ${f(0.5 / O.nz)}, ${f(1 - 0.5 / O.nz)}); return textureSampleLevel(cv_map, sLin, vec2f(uv.x, (v + k) * 0.5), 0.0);
}
fn cv_cov(v: f32, d: f32, w: f32) -> f32 { return sat((v - (1.0 - d)) / w + 0.5) * sat(d * 10.0); }
fn cv_lod(fp: f32, T: f32) -> f32 { return log2(max(fp * ${f(O.S)} / T, 1.0)); }

fn cv_spot(p: vec2f, dens: f32, reach: f32, aa: f32, s: i32) -> vec3f {
  let base = vec2i(floor(p - 0.5)); var best = vec3f(0);
  for (var k = 0; k < 4; k++) {
    let cell = base + vec2i(k & 1, k >> 1); let h = h33(vec3i(cell, s + 17)); let g = h33(vec3i(cell, s + 911));
    if (g.x > dens) { continue; }
    let rad = reach * (0.45 + 0.55 * g.y);
    let o = p - (vec2f(cell) + 0.2 + h.xy * 0.6);
    if (dot(o, o) > rad * rad * 2.6) { continue; }
    let an = atan2(o.y, o.x + 1e-5) + h.z * 40.0;
    let lobe = 0.18 * sin(an * 3.0) + 0.12 * sin(an * 7.0 + g.z * 20.0) + 0.07 * sin(an * 11.0 + h.x * 30.0);
    let d = length(o) / rad * (1.0 + lobe);
    let c = sat((1.0 - d) / (2.0 * aa / rad) + 0.5);
    if (c > best.x) { best = vec3f(c, g.z, sat(1.0 - d)); }
  }
  return best;
}

fn cv_patch(p: vec2f, dens: f32) -> vec2f {
  let base = vec2i(floor(p - 0.5)); var best = vec2f(0);
  for (var k = 0; k < 4; k++) {
    let cell = base + vec2i(k & 1, k >> 1); let h = h33(vec3i(cell, 71)); let g = h33(vec3i(cell, 733));
    if (g.x > dens) { continue; }
    let rad = 0.24 + 0.18 * g.y;
    let o = p - (vec2f(cell) + 0.3 + h.xy * 0.4);
    let an = atan2(o.y, o.x + 1e-5) + h.z * 40.0;
    let d = length(o) / (rad * (1.0 + 0.25 * sin(an * 2.0) + 0.15 * sin(an * 5.0 + g.z * 9.0)));
    let v = sat(1.6 - d * 1.5);
    if (v > best.x) { best = vec2f(v, g.z); }
  }
  return best;
}
@fragment fn fs(i: cv_O) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let r = cv_at(px); let p = F.eye.xyz + r;
  let uv = (p.xz - CV_O) / CV_S;
  if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { discard; }
  let M = cv_m(uv, 0.0); let A = cv_m(uv, 1.0);
  if (max(max(M.x, M.y), max(M.z, max(A.z, A.w))) < 0.02) { discard; }

  let mv = textureLoad(cv_v, px, 0); if (mv.z > 0.5 || mv.w > 0.5) { discard; }
  let dist = length(r); let fp = dist * F.prm.y;
  if (fp > CV_FAR.y) { discard; }
  let gs = (A.xy - 0.5) * 4.0; let sl = length(gs);
  let dy = p.y - textureSampleLevel(cv_h, sLin, uv, 0.0).x;
  let tol = ${f(O.tol)} + sl * 0.6 + fp * 4.0;
  let onG = 1.0 - smoothstep(tol, tol * 1.8, dy);
  if (onG <= 0.0) { discard; }
  ${O.debug ? 'return vec4f(1.0 + M.x * 4.0, 1.0 + M.y * 4.0 - M.z, 1.0 + M.z * 4.0 + M.w * 3.0, 1);' : ''}

  let e = i32(clamp(0.14 / fp, 2.0, 7.0));
  ${
    O.cheap
      ? 'let dx = cv_at(px + vec2i(e, 0)) - r; let dyy = cv_at(px + vec2i(0, e)) - r;'
      : `  let xa = cv_at(px + vec2i(e, 0)) - r; let xb = r - cv_at(px - vec2i(e, 0)); let ya = cv_at(px + vec2i(0, e)) - r; let yb = r - cv_at(px - vec2i(0, e));
  let dx = select(xb, xa, dot(xa, xa) < dot(xb, xb)); let dyy = select(yb, ya, dot(ya, ya) < dot(yb, yb));`
  }
  var n = normalize(cross(dyy, dx) + vec3f(0, 1e-12, 0)); if (dot(n, r) > 0.0) { n = -n; }
  let nb = normalize(vec3f(-gs.x, 1.0, -gs.y));
  let vd = r / dist;
  let graze = clamp(abs(dot(n, vd)), 0.35, 1.0);
  let fpg = fp / sqrt(graze);
  let q = p - vec3f(CV_O.x, 0, CV_O.y);
  let w = clamp(0.03 + fpg * 1.3, 0.03, 0.3);
  let lit = smoothstep(-0.1, 0.45, dot(normalize(n + nb * 0.5), SUN));
  var m = vec3f(1);

  let luv = vec2f(dot(q, CV_U), dot(q, CV_V));

  if (M.x > 0.02) {
    let T = ${f(O.tile)};
    let pt = cv_patch(luv / (T * 0.4), sat(M.x * 1.4) * 0.8);
    if (pt.x > 0.0) {
      let aa = clamp(fp * 0.6, 0.004, 0.03);
      let calm = 1.0 - smoothstep(0.04, 0.08, fp);
      let c1 = T / 13.0;
      let r1 = cv_spot(luv / c1, sat(pt.x * 1.5), 0.3 + 0.16 * pt.x, aa / c1, 0);
      var c = r1.x; var core = r1.z;
      ${O.cheap ? '' : 'let c2 = T / 20.0; let r2 = cv_spot(luv / c2 + 7.3, sat(pt.x * 0.9), 0.38, aa / c2, 101); if (r2.x > c) { c = r2.x; core = r2.z; }'}

      var col = ${v3(O.grey)};
      col = select(col, ${v3(O.map)}, pt.y > 0.4);
      col = select(col, ${v3(O.orange)}, pt.y > 0.78);
      let tone = (0.9 + 0.2 * r1.y) * (1.08 - 0.16 * core);

      var g = (col * tone - 1.0) * mix(1.2, 0.95, lit);
      g *= mix(vec3f(1.12, 1.0, 0.82), vec3f(0.97, 1.0, 1.04), lit);
      m = mix(m, 1.0 + g, mix(pt.x * 0.35, c * 0.9, calm));
    }
  }
  let up = mix(nb.y, n.y, 0.5);

  let flat = smoothstep(0.42, 0.62, up + M.w * 0.25);
  if (flat > 0.0 && max(M.y, max(M.z, A.z)) > 0.02) {
    let T2 = ${f(O.tile2)};
    var wq = vec2f(dot(q.xz, CV_W), dot(q.xz, vec2f(-CV_W.y, CV_W.x)));

    let sn = abs(n + nb * 0.6);
    if (sn.y < max(sn.x, sn.z)) { wq = select(vec2f(q.z, q.y), vec2f(q.x, q.y), sn.z > sn.x); }
    let a = textureSampleLevel(cv_pat, sRep, wq / T2, cv_lod(fpg, T2));
    ${O.cheap ? 'let b = vec4f(0.5, 0.5, 0.5, a.w);' : 'let b = textureSampleLevel(cv_pat, sRep, vec2f(wq.x * 0.94 - wq.y * 0.34, wq.x * 0.34 + wq.y * 0.94) / vec2f(T2 * 3.4, T2 * 2.2) + 0.61, cv_lod(fpg, T2 * 2.6));'}

    let fine = smoothstep(0.45, 0.95, M.z);
    let gv = a.w + (b.w - 0.45) * 0.6;
    let gc = cv_cov(gv, M.z * 0.95, w * 1.4) * smoothstep(0.5, 0.75, up);
    let gr = sat((a.w - 0.2) * 1.8);
    let coarse = mix(vec3f(0.62, 0.6, 0.6), vec3f(1.75, 1.3, 1.12), gr);
    let fines = vec3f(1.22, 1.15, 1.1) * (0.9 + 0.2 * gr);
    m = mix(m, mix(coarse, fines, fine), gc * 0.65);

    if (A.z > 0.02) {
      let mc = cv_spot(luv / 0.16 + 3.1, A.z, 0.4, clamp(fp * 0.6, 0.004, 0.03) / 0.16, 211).x * flat;
      m = mix(m, vec3f(0.95, 1.15, 0.65) * (0.8 + 0.4 * gr), mc * 0.7);
    }

    let lv = a.z + (b.z - 0.5) * 0.7;
    let lc = cv_cov(lv, M.y * 0.9, w) * flat;
    let thick = sat((lv - (1.0 - M.y * 0.9)) * 3.5);
    let fib = 0.7 + 0.65 * sat((a.z - 0.35) * 2.5) * (0.7 + 0.3 * gr) + 0.08 * gr;
    var lcol = mix(${v3(O.lit0)}, ${v3(O.lit1)}, thick) * fib;
    if (M.w > 0.05) {

      let sc = smoothstep(0.1, 0.4, M.w); let ch = smoothstep(0.35, 0.6, M.w + (a.z - 0.5) * 0.4);
      let ash = smoothstep(0.8, 0.95, M.w + (b.z - 0.5) * 0.6 + (a.w - 0.45) * 0.5);
      lcol = mix(lcol, vec3f(2.0, 1.2, 0.75) * fib, sc);
      lcol = mix(lcol, vec3f(0.42, 0.4, 0.39) * (0.7 + 0.7 * gr), ch);
      lcol = mix(lcol, vec3f(1.8, 1.8, 1.85) * (0.8 + 0.4 * gr), ash * 0.6);
    }
    m = mix(m, lcol, lc * 0.9);
  }
  m *= 1.0 - A.w * 0.5;
  let fade = onG * (1.0 - smoothstep(CV_FAR.x, CV_FAR.y, fp));
  return vec4f(mix(vec3f(1), m, fade * ${f(O.k)}), 1);
}`;
};
