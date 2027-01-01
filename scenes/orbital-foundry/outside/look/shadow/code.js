export const NFIG = 6,
  NCAP = 48;

export const FIXED = [
  'k0',
  'k1',
  'k2',
  'k3',
  'k4',
  'k5',
  'k6',
  'k7',
  'k8',
  'k9',
  'k10',
  'k11',
  'k12',
  'k13',
  'k14',
  'k15',
  'k16',
  'k17',
  'k18',
  'k19',
];
export const NMAP = 5;

export const MAP0 = FIXED.length;

export const ROOM0 = MAP0 + 2 * NMAP,
  NROOM = 2,
  ROOMW = 7,
  FIXN = ROOM0 + NROOM * ROOMW;

export const FIG0 = 3,
  CAP0 = FIG0 + 2 * NFIG,
  GOOD0 = CAP0 + 2 * NCAP,
  NGOOD = 2,
  CREW0 = GOOD0 + 4 * NGOOD,
  NCREW = 12,
  OFF0 = CREW0 + NCREW / 4,
  NOFF = 6,
  OWN0 = OFF0 + 2 * NOFF,
  NOWN = 8,
  MISC = OWN0 + NOWN / 4,
  NX = FIXN + MISC;
const f = (x) => (+x).toFixed(5);
const pts = (n, rot = 0, lo = 0, pw = 0.5) =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt(lo) + (1 - Math.sqrt(lo)) * Math.pow((i + 0.5) / n, pw),
      a = i * 2.39996323 + rot;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
const v2 = (p) => `vec2f(${f(p[0])}, ${f(p[1])})`;
const HEAD = 'struct LtSh { m: array<mat4x4f, 4>, texel: vec4f, layer: vec4f }';
const HEAD2 = `struct LtSh { m: array<mat4x4f, 4>, texel: vec4f, layer: vec4f, ${FIXED.map((k) => k + ': vec4f').join(', ')}, mp: array<vec4f, ${2 * NMAP}>, rm: array<vec4f, ${NROOM * ROOMW}>, misc: array<vec4f, ${MISC}> }`;
const COMMON = /* wgsl */ `
fn osView(p: vec3f) -> vec3f { return vec3f(dot(p, ltF.right.xyz), dot(p, ltF.up.xyz), dot(p, ltF.fwd.xyz)); }
fn osMid() -> vec2f { return vec2f((ltF.jit.x * 0.5 + 0.5) * ltF.res.x, (0.5 - ltF.jit.y * 0.5) * ltF.res.y); }
fn osScale() -> vec2f { return vec2f(0.5 * ltF.res.x / ltF.right.w, -0.5 * ltF.res.y / ltF.up.w); }
//                                                                  
fn osHull(wp: vec3f) -> vec4f {
  let A = ltSh.k9.xyz; let q = wp - ltSh.k8.xyz; let x = dot(q, A); let r = q - A * x; let l = max(length(r), 1e-3);
  return vec4f(r / l, select(1e3, l - ltSh.k8.w, x > ltSh.k11.x && x < ltSh.k11.y));
}
//                                                    
fn osGood(wp: vec3f, px: vec2i) -> f32 {
  if (ltSh.k12.x <= 0.0) { return 0.0; }
  let n = min(i32(ltSh.misc[0].z), ${NGOOD}); var w = 0.0;
  for (var k = 0; k < n; k++) {
    let o = ${GOOD0} + 4 * k; let C = ltSh.misc[o]; let q = wp - C.xyz;
    if (dot(q, q) > C.w * C.w) { continue; }
    let b = abs(vec3f(dot(q, ltSh.misc[o + 1].xyz), dot(q, ltSh.misc[o + 2].xyz), dot(q, ltSh.misc[o + 3].xyz)));
    w = max(w, 1.0 - smoothstep(0.92, 1.0, max(b.x, max(b.y, b.z))));
  }
  if (w > 0.0 && ltSh.misc[${CREW0}].x > 0.0) {
    let id = vec4f(f32(hostInst(px)));
    if (any(ltSh.misc[${CREW0}] == id) || any(ltSh.misc[${CREW0 + 1}] == id) || any(ltSh.misc[${CREW0 + 2}] == id)) { return 0.0; }
  }
  return w;
}
`;

const LOW = /* wgsl */ `
//                                                                      
fn osBody(wp: vec3f, n: vec3f, moving: bool, good: f32) -> f32 {
  let K2 = ltSh.k2; let K3 = ltSh.k3;
  let nf = min(i32(ltSh.misc[0].x), ${NFIG}); if (nf == 0 || K2.w <= 0.0) { return 1.0; }
  //                                                          
  let seen = clamp(dot(n, K2.xyz) * 0.8 + 0.5, 0.0, 1.0);
  let ax = normalize(n + K2.xyz * (K3.w * seen) + n * 0.001);
  let reach = mix(K3.z, min(K3.z, 0.7), good);
  var vis = 1.0;
  for (var k = 0; k < nf; k++) {
    let B = ltSh.misc[${FIG0} + k]; let dc = B.xyz - wp; let lim = B.w + reach;
    let dc2 = dot(dc, dc);
    if (dc2 > lim * lim || dot(dc, ax) < -B.w) { continue; }
    let I = ltSh.misc[${FIG0 + NFIG} + k];
    let first = i32(I.x); let cnt = min(i32(I.y), 16);
    var keep = 1.0; var most = 0.0; var dmin = 1e9;
    for (var i = 0; i < cnt; i++) {
      let a = ltSh.misc[${CAP0} + 2 * (first + i)]; let bb = ltSh.misc[${CAP0 + 1} + 2 * (first + i)]; let r = a.w; let L = bb.w;
      let ab = bb.xyz - a.xyz; let pa = wp - a.xyz;
      let t = clamp(dot(pa, ab) / max(L * L, 1e-6), 0.0, 1.0);
      let c = ab * t - pa; let cl2 = dot(c, c);
      let d2 = max(cl2, r * r); let il = inverseSqrt(d2); let d = d2 * il;
      dmin = min(dmin, sqrt(cl2) - r);
      if (d > reach + r) { continue; }
      let dir = c * inverseSqrt(max(cl2, 1e-8));
      //                                                                             
      let s2 = r * r / d2; let s1 = r * il;
      let along = dot(dir, ab) / max(L, 1e-3);
      let ext = 1.0 + L / (2.0 * r) * (1.0 - along * along) / (1.0 + 0.45 * L * il);
      let ff = min(s2 * ext * 1.15, 0.92);
      let cosw = clamp((dot(ax, dir) + s1 * 0.7) / (1.0 + s1 * 0.7), 0.0, 1.0);
      let o = ff * cosw * (1.0 - smoothstep(reach * 0.4, reach, d - r));
      keep *= 1.0 - o; most = max(most, o);
    }
    // a body does not shade itself through its own capsules; soft goods take the full shade of the limbs on them
    var share = select(1.0, ltSh.k4.w * smoothstep(0.08, 0.3, dmin), moving);
    if (good > 0.0) { share = mix(share, select(0.0, ltSh.k12.w * smoothstep(-0.06, 0.0, dmin), I.w > 0.5), good); }
    //                                                                    
    let o = mix(most, 1.0 - keep, 0.7) * share;
    vis *= 1.0 - clamp(o, 0.0, 0.95);
  }
  return clamp(1.0 - (1.0 - vis) * mix(ltSh.k13.z, K2.w, good), 0.1, 1.0);
}

//                                                                                            
fn osBroad(fc: vec2f, p: vec3f, n: vec3f, fw: f32, jit: f32, jit2: f32, good: f32) -> f32 {
  let K3 = ltSh.k3; if (K3.y <= 0.0) { return 1.0; }
  let sc = ltF.res.y / 1080.0;
  let Rp = clamp(mix(K3.x, K3.x * 0.6, good) / fw, 24.0 * sc, 150.0 * sc); let R = Rp * fw;
  let bias = mix(0.1, 0.05, good);
  let C = osMid(); let S = osScale(); let iS = 1.0 / S;
  let pc = osView(p); let nv = osView(n);
  let a0 = jit * 6.2831853; var dir = vec2f(cos(a0), sin(a0));
  var occ = 0.0;
  for (var i = 0; i < 12; i++) {
    dir = vec2f(dir.x * -0.73736 - dir.y * 0.67549, dir.x * 0.67549 + dir.y * -0.73736);
    let u = (f32(i) + jit2) / 12.0;
    let q = fc + dir * max(Rp * (0.08 + 0.92 * u * u), 3.0);
    let qi = vec2i(clamp(q, vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
    let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc;
    let d2 = dot(v, v) + 1e-8; let il = inverseSqrt(d2);
    let fall = clamp(1.0 - d2 / (R * R * 1.3), 0.0, 1.0);
    occ += max(dot(v, nv) * il - bias, 0.0) * fall;
  }
  return clamp(1.0 - occ * (2.6 / 12.0) * K3.y * mix(1.0, min(ltSh.k12.x, 1.4), good), 0.1, 1.0);
}

//                                                                                 
fn osRoom(wp: vec3f, n: vec3f) -> vec4f {
  var o = vec4f(0);
  let nr = min(i32(ltSh.k15.z), ${NROOM});
  for (var i = 0; i < nr; i++) {
    let b = i * ${ROOMW};
    let O = ltSh.rm[b]; let X = ltSh.rm[b + 1]; let Y = ltSh.rm[b + 2]; let Z = ltSh.rm[b + 3];
    let d = wp - O.xyz; let q = vec3f(dot(d, X.xyz), dot(d, Y.xyz), dot(d, Z.xyz));
    if (q.y > 0.0) { continue; }
    let lo = ltSh.rm[b + 4].xyz; let hi = ltSh.rm[b + 5].xyz; let dr = vec2f(O.w, X.w);
    let e = min(q - lo, vec3f(hi.x, 1.0, hi.z) - q);
    let inBox = smoothstep(-0.25, -0.1, min(min(e.x, e.y), e.z));
    let tq = abs(q.xz) - dr; let inThroat = 1.0 - smoothstep(0.1, 0.25, max(tq.x, tq.y));
    let k = mix(inBox, inThroat, smoothstep(hi.y + 0.02, hi.y + 0.1, q.y) * step(hi.y, -0.05)) * smoothstep(0.0, 0.06, -q.y);
    if (k <= o.w) { continue; }
    let tg = vec3f(clamp(q.x, -dr.x * 0.5, dr.x * 0.5), 0.0, clamp(q.z, -dr.y * 0.5, dr.y * 0.5)) - q;
    let td = max(length(tg), 0.05); let tw = (X.xyz * tg.x + Y.xyz * tg.y + Z.xyz * tg.z) / td;
    let ar = dr.x * dr.y;
    let wd = Y.w * (ar / (ar + td * td * 0.8)) * saturate(dot(n, tw) * 0.8 + 0.2);
    let sv = ltSh.rm[b + 6].xyz - wp; let s2 = dot(sv, sv); let sw = sv * inverseSqrt(max(s2, 1e-4));
    let wsrc = Z.w / (s2 + 0.3) * saturate(dot(n, sw) * 0.9 + 0.1);
    o = vec4f(normalize(tw * (wd + 1e-4) + sw * wsrc), k);
  }
  return o;
}

//                                                                                               
//                                                                                    
fn osToward(pc: vec3f, nv: vec3f, lv: vec3f, fw: f32, jit: f32) -> f32 {
  let reach = ltSh.k15.y;
  let C = osMid(); let S = osScale();
  let o = pc + nv * max(0.003 + pc.z * 0.0015, fw);
  let os = vec3f(o.xy * S, o.z);
  let ta = normalize(cross(lv, select(vec3f(0, 0, 1), vec3f(1, 0, 0), abs(lv.z) > 0.9))); let tb = cross(lv, ta);
  var sum = 0.0;
  for (var k = 0; k < 3; k++) {
    let a = (f32(k) + jit) * 2.0943951;
    var l = normalize(lv + (ta * cos(a) + tb * sin(a)) * 0.45);
    l = normalize(l + nv * max(0.25 - dot(l, nv), 0.0));
    let ls = vec3f(l.xy * S, l.z) * reach;
    var occ = 0.0;
    for (var i = 0; i < 5; i++) {
      let u = (f32(i) + fract(jit + f32(k) * 0.37)) / 5.0; let t = 0.04 + 0.96 * u * u;
      let w = os + ls * t; let q = w.xy / max(w.z, 0.01) + C;
      if (w.z <= 0.02 || any(q < vec2f(0)) || any(q >= ltF.res.xy)) { break; }
      let dz = w.z - hostD(vec2i(q));
      occ = max(occ, smoothstep(0.001, 0.006 + t * reach * 0.08, dz) * (1.0 - smoothstep(reach * 0.8, reach * 2.0, dz)) * (1.0 - 0.4 * u));
    }
    sum += occ;
  }
  return 1.0 - min(sum * 0.5, 1.0);
}
`;

const SUN = (N, o) => {
  const NS = o.search,
    NF = o.filter;
  const S = pts(NS, 0.4, 0.1),
    F = pts(NF, 1.1);
  return /* wgsl */ `
const OS_N = ${N}.0;
const OS_PX = ${1 / N};
fn osCmp(uv: vec2f, layer: i32, z: f32) -> f32 { return textureSampleCompareLevel(ltShT, ltShS, uv, layer, z); }
fn osZ(uv: vec2f, layer: i32) -> f32 { return textureLoad(ltShT, clamp(vec2i(uv * OS_N), vec2i(0), vec2i(${N - 1})), layer, 0); }
fn osShift(k: i32) -> vec2f { return select(vec2f(0), ltSh.misc[2].yz, k == 3); }
fn osQ(k: i32, l: vec3f) -> vec3f { let A = ltSh.mp[2 * k]; return vec3f(l.xy * A.x + A.yz + osShift(k), l.z * ltSh.mp[2 * k + 1].x + A.w); }
fn osIn(q: vec3f) -> f32 { let e = min(q.xy, 1.0 - q.xy); return select(0.0, min(e.x, e.y), q.z > 0.0 && q.z < 1.0); }

//                                                                                                                        
//                                                                                   
fn osMap(k: i32, l: vec3f, ln: vec3f, g: vec2f, fw: f32, rot: vec2f, lift: f32) -> f32 {
  let A = ltSh.mp[2 * k]; let B = ltSh.mp[2 * k + 1];
  let su = A.x; let sz = B.x; let texel = B.y; let layer = i32(B.w);
  let nlc = clamp(-ln.z, 0.0, 1.0);
  let K4 = ltSh.k4;
  let K16 = select(ltSh.k16, ltSh.k19, k < 3);
  let off = ln * (texel * (K16.x + K16.y * (1.0 - nlc)) * K4.x);
  let ll = l + off;
  let uv = ll.xy * su + A.yz + osShift(k);
  let z = (ll.z - texel * K16.z * K4.x - lift) * sz + A.w;
  let gs = g * (sz / su);
  let disc = ltSh.k0.y;
  let rmin = clamp(max(K4.y, 0.5 * fw / texel), 0.5, 2.5);
  let rmax = clamp(B.z * disc / texel, rmin, max(ltSh.k7.w, rmin));
  let R = mat2x2f(rot.x, rot.y, -rot.y, rot.x);

  //                                                         
  let e = max(rmin * 1.3, K16.w) * OS_PX;
  let i1 = vec2f(0.92, 0.38) * e; let i2 = vec2f(-i1.y, i1.x);
  let z1 = dot(gs, i1); let z2 = dot(gs, i2);
  let s4 = osCmp(uv + i1, layer, z + z1) + osCmp(uv - i1, layer, z - z1) + osCmp(uv + i2, layer, z + z2) + osCmp(uv - i2, layer, z - z2);
  let even = s4 <= 0.0 || s4 >= 4.0;
  //                                                          
  let wide = rmax > rmin * 1.6 && rmax * texel > fw * 1.2;
  if (!wide) {
    if (even) { return s4 * 0.25; }
    let a = R * vec2f(rmin * 0.8 * OS_PX, 0.0); let b = vec2f(-a.y, a.x);
    return (s4 + osCmp(uv + a, layer, z + dot(gs, a)) + osCmp(uv - a, layer, z - dot(gs, a)) + osCmp(uv + b, layer, z + dot(gs, b)) + osCmp(uv - b, layer, z - dot(gs, b)) + osCmp(uv, layer, z)) / 9.0;
  }
  let rm = rmax * OS_PX;
  let cap = rm * 2.0 * sz / su;
  if (even) {
    let o1 = R * vec2f(rm * 0.7, 0.0); let o2 = vec2f(-o1.y, o1.x);
    //                                                                             
    let up = select(-rm * 0.5 * sz / su, (rmax * 0.45 * texel / disc) * sz, s4 > 2.0);
    let w1 = clamp(dot(gs, o1), -cap, cap); let w2 = clamp(dot(gs, o2), -cap, cap);
    let zz = z - up;
    let s = osCmp(uv + o1, layer, zz + min(w1, cap * 0.3)) + osCmp(uv - o1, layer, zz + min(-w1, cap * 0.3)) + osCmp(uv + o2, layer, zz + min(w2, cap * 0.3)) + osCmp(uv - o2, layer, zz + min(-w2, cap * 0.3));
    if (s == s4) { return s4 * 0.25; }
  }
  var acc = 0.0; var nb = 0.0;
  { let dd = z - osZ(uv, layer); if (dd > 0.0) { acc = dd; nb = 1.0; } }
  let cone = disc * su / sz * 1.25;
${S.map(
  (p) => `  { let o = R * ${v2(p)} * rm; let dd = z + clamp(dot(gs, o), -cap, cap * 0.3) - osZ(uv + o, layer);
    if (dd > 0.0 && ${f(Math.hypot(...p))} * rm <= dd * cone + 2.0 * OS_PX) { acc += dd; nb += 1.0; } }`,
).join('\n')}
  let radT = clamp(acc / max(nb, 1.0) / sz * disc / texel, rmin, rmax);
  let rad = radT * OS_PX;
  if (radT < 1.5) {
    let a = R * vec2f(rad * 0.8, 0.0); let b = vec2f(-a.y, a.x);
    return (s4 + osCmp(uv + a, layer, z + dot(gs, a)) + osCmp(uv - a, layer, z - dot(gs, a)) + osCmp(uv + b, layer, z + dot(gs, b)) + osCmp(uv - b, layer, z - dot(gs, b)) + osCmp(uv, layer, z)) / 9.0;
  }
  let c2 = rad * 2.5 * sz / su; let zf = z - rad * 0.1 * sz / su;
  var v = 0.0;
${F.map((p) => `  { let o = R * ${v2(p)} * rad; v += osCmp(uv + o, layer, zf + clamp(dot(gs, o), -c2, c2 * 0.4)); }`).join('\n')}
  return v / ${NF}.0;
}

fn osSun(wp: vec3f, ng: vec3f, fw: f32, rot: vec2f, relief: vec2f) -> f32 {
  let X = ltSh.k5.xyz; let Y = ltSh.k6.xyz; let Z = ltSh.k7.xyz;
  let l = vec3f(dot(wp, X), dot(wp, Y), dot(wp, Z));
  let ln = vec3f(dot(ng, X), dot(ng, Y), dot(ng, Z));
  let nl = max(-ln.z, 0.15);
  var g = ln.xy / nl; g *= min(1.0, 5.0 / max(length(g), 1e-4));
  let lift = relief.x / max(nl, 0.2); let liftM = relief.y / max(nl, 0.25);

  var k = 0; var edge = osIn(osQ(2, l));
  if (edge > 0.01) { k = 2; } else { edge = osIn(osQ(1, l)); if (edge > 0.01) { k = 1; } else { edge = osIn(osQ(0, l)); if (edge <= 0.004) { k = -1; } } }
  let mb = ltSh.misc[1];
  //                                                                    
  let mvOn = ltSh.mp[7].y > 0.0 && all(l.xy >= mb.xy) && all(l.xy <= mb.zw) && l.z >= ltSh.misc[2].x;
  var e = 0.0; if (mvOn) { e = osIn(osQ(3, l)); }
  //                                                                                                 
  var st = 1.0; var mv = 1.0; var stage = select(0, 2, k < 0);
  for (var it = 0; it < 4; it++) {
    var m = k; var lf = lift;${o.second ? ' var osGo = true;' : ''}
    if (stage == 1) { m = k - 1; }
    if (stage >= 2) {
      if (!mvOn || st <= 0.0) { break; }
      lf = liftM; m = 3;
      if (stage == 2 && e <= 0.006) { stage = 3; }
      if (stage == 3) { ${o.second ? 'osGo = ltSh.mp[9].y > 0.0 && e < 0.04 && (ltSh.k6.w < 0.5 || e <= 0.006) && osIn(osQ(4, l)) > 0.004; m = select(3, 4, osGo);' : 'break;'} }
    }
    ${o.second ? 'var v = mv; if (osGo) { v = osMap(m, l, ln, g, fw, rot, lf); }' : 'let v = osMap(m, l, ln, g, fw, rot, lf);'}
    if (stage == 0) { st = v; stage = select(2, 1, k > 0 && edge < 0.04); }
    else if (stage == 1) { st = mix(v, st, smoothstep(0.01, 0.04, edge)); stage = 2; }
    else if (stage == 2) { mv = v; ${o.second ? 'stage = 3;' : 'break;'} }
    else { ${o.second ? 'if (osGo) { mv = select(mix(v, mv, smoothstep(0.006, 0.04, e)), v, ltSh.k6.w > 0.5); } ' : ''}break; }
  }
  return min(st, mv);
}
`;
};
const NEAR = (o) => {
  const NC = o.contact,
    NA = o.ao;
  return /* wgsl */ `
//                                        
fn osGeo(px: vec2i, p: vec3f, d: f32, n: vec3f, fw: f32) -> vec3f {
  let mx = vec2i(ltF.res.xy) - 1;
  let sx = select(1, -1, px.x >= mx.x); let sy = select(1, -1, px.y >= mx.y);
  let pa = px + vec2i(sx, 0); let pb = max(px - vec2i(sx, 0), vec2i(0)); let pc = px + vec2i(0, sy); let pd = max(px - vec2i(0, sy), vec2i(0));
  let da = hostD(pa); let db = hostD(pb); let dc = hostD(pc); let dd = hostD(pd);
  let ua = abs(da - d) <= abs(db - d) || pb.x == px.x; let uc = abs(dc - d) <= abs(dd - d) || pd.y == px.y;
  let qx = select(pb, pa, ua); let qy = select(pd, pc, uc);
  let dx = select(db, da, ua); let dy = select(dd, dc, uc);
  if (max(abs(dx - d), abs(dy - d)) > fw * 12.0) { return n; }
  let ex = ltView(vec2f(qx) + 0.5) * dx - p; let ey = ltView(vec2f(qy) + 0.5) * dy - p;
  var g = cross(ey, ex); let l = length(g);
  if (l < 1e-24) { return n; }
  g /= l; if (dot(g, p) > 0.0) { g = -g; }
  return select(n, g, dot(g, n) > 0.3);
}

//                                                                                                                 
//                                                                                                             
fn osContact(pc: vec3f, nv: vec3f, lv: vec3f, fw: f32, jit: f32, gap0: f32, fine: f32) -> f32 {
  let K1 = ltSh.k1; let K17 = ltSh.k17;
  let len = clamp(K1.x, fw * 8.0, fw * 64.0);
  let gap = max(fw * mix(0.8, K17.z, fine), gap0);
  let C = osMid(); let S = osScale(); let iS = 1.0 / S;
  let o = pc + nv * mix(max(fw, gap * 0.7), gap * 0.5, fine);
  let os = vec3f(o.xy * S, o.z); let ls = vec3f(lv.xy * S, lv.z) * len;
  let thick = max(len * 0.35, fw * 4.0);
  //                                                  
  let e = os + ls; let run = max(length(e.xy / max(e.z, 0.01) - os.xy / os.z), 1.0);
  let t0 = clamp(1.2 / run, 0.004, 0.2);
  let grow = pow(1.0 / t0, ${f(1 / 0.5 / 2)} / ${NC}.0); var te = t0 * pow(grow, jit);
  var hit = 2.0;
  for (var i = 0; i < ${NC}; i++) {
    let u = (f32(i) + jit) / ${NC}.0;
    let t = mix(u * (0.4 + 0.6 * u) + 0.02, te, fine); te *= grow;
    let w = os + ls * t; let q = w.xy / max(w.z, 0.01) + C;
    if (w.z <= 0.02 || any(q < vec2f(0)) || any(q >= ltF.res.xy)) { break; }
    let qi = vec2i(q); let dq = hostD(qi); let dz = w.z - dq;
    let th = mix(thick, max(thick * t * 2.5, fw * 6.0), fine);
    if (dz > gap && dz < min(th, thick)) {
      //                                                          
      let h = dot(vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc, nv);
      if (h > gap) { hit = t; break; }
    }
  }
  return 1.0 - (1.0 - smoothstep(0.55, 1.0, hit)) * K1.y;
}

//                                  
fn osNear(fc: vec2f, pc: vec3f, nv: vec3f, fw: f32, rot: vec2f, jit: f32, gap: f32) -> f32 {
  let K1 = ltSh.k1; let sc = ltF.res.y / 1080.0;
  let Rp = clamp(K1.z / fw, 6.0 * sc, 40.0 * sc); let R = Rp * fw; let iR2 = 1.0 / (R * R * 1.5);
  let C = osMid(); let iS = 1.0 / osScale();
  var occ = 0.0;
${Array.from({ length: NA }, (_, i) => {
  const a = i * 2.39996323;
  return `  { let u = (${i}.0 + jit) / ${NA}.0; let dir = vec2f(rot.x * ${f(Math.cos(a))} - rot.y * ${f(Math.sin(a))}, rot.x * ${f(Math.sin(a))} + rot.y * ${f(Math.cos(a))});
    let qi = vec2i(clamp(fc + dir * max(Rp * (0.15 + 0.85 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
    let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
    occ += max(h * inverseSqrt(d2) - 0.12, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h); }`;
}).join('\n')}
  return clamp(1.0 - occ * ${f(3.4 / NA)} * K1.w, 0.1, 1.0);
}

//                                                                                    
//                                                                                               
fn osFold(fc: vec2f, pc: vec3f, nv: vec3f, fw: f32, rot: vec2f, jit: f32) -> f32 {
  let K = ltSh.k12; let sc = ltF.res.y / 1080.0;
  let Rp = clamp(K.y / fw, 10.0 * sc, 72.0 * sc); let R = Rp * fw; let iR2 = 1.0 / (R * R * 1.6);
  let C = osMid(); let iS = 1.0 / osScale();
  var occ = 0.0;
${[0, 1, 2, 3]
  .map((i) => {
    const a = (i * Math.PI) / 2 + 0.3;
    return `  { let dir = vec2f(rot.x * ${f(Math.cos(a))} - rot.y * ${f(Math.sin(a))}, rot.x * ${f(Math.sin(a))} + rot.y * ${f(Math.cos(a))}); var hz = 0.0;
${[0, 1, 2]
  .map(
    (
      j,
    ) => `    { let u = (${j}.0 + fract(jit + ${f(i * 0.37)})) / 3.0; let qi = vec2i(clamp(fc + dir * max(Rp * (0.06 + 0.94 * u * u), 2.0), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10;
      hz = max(hz, max(dot(v, nv) * inverseSqrt(d2) - 0.04, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0)); }`,
  )
  .join('\n')}
    occ += hz; }`;
  })
  .join('\n')}
  return clamp(1.0 - occ * 0.5 * K.x, 0.1, 1.0);
}

//                                                                                                      
//                                                                     
fn osCrease(fc: vec2i, pc: vec3f, nv: vec3f, fw: f32, rot: vec2f, jit: f32, lean: vec2f, gain: f32, reach: f32) -> f32 {
  let sc = ltF.res.y / 1080.0;
  let Rp = clamp(reach / fw, 8.0 * sc, 56.0 * sc); let R = Rp * fw; let iR2 = 1.0 / (R * R * 1.5);
  let C = osMid(); let iS = 1.0 / osScale(); let f0 = vec2f(fc) + 0.5;
  let gap = fw * 0.25;
  var occ = 0.0;
  { let dir = rot; let j = fract(jit + 0.00); var hz = 0.0;
    { let u = (0.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    { let u = (1.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    occ += hz * (1.0 + dot(dir, lean)); }
  { let dir = vec2f(-rot.y, rot.x); let j = fract(jit + 0.37); var hz = 0.0;
    { let u = (0.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    { let u = (1.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    occ += hz * (1.0 + dot(dir, lean)); }
  { let dir = -rot; let j = fract(jit + 0.74); var hz = 0.0;
    { let u = (0.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    { let u = (1.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    occ += hz * (1.0 + dot(dir, lean)); }
  { let dir = vec2f(rot.y, -rot.x); let j = fract(jit + 1.11); var hz = 0.0;
    { let u = (0.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    { let u = (1.0 + j) * 0.5;
      let qi = vec2i(clamp(f0 + dir * max(Rp * (0.05 + 0.95 * u * u), 1.5), vec2f(0), ltF.res.xy - 1.0)); let dq = min(hostD(qi), 1e5);
      let v = vec3f((vec2f(qi) + 0.5 - C) * iS, 1.0) * dq - pc; let d2 = dot(v, v) + 1e-10; let h = dot(v, nv);
      hz = max(hz, max(h * inverseSqrt(d2) - 0.06, 0.0) * clamp(1.0 - d2 * iR2, 0.0, 1.0) * step(gap, h)); }
    occ += hz * (1.0 + dot(dir, lean)); }
  return clamp(1.0 - occ * 0.6 * gain, 0.1, 1.0);
}

fn osOwned(px: vec2i) -> bool {
  if (ltSh.k18.w < 0.5) { return false; }
  let id = vec4f(f32(hostInst(px)));
  return id.x > 0.0 && (any(ltSh.misc[${OWN0}] == id) || any(ltSh.misc[${OWN0 + 1}] == id));
}

//                                                                                                  
fn osOff(wp: vec3f, moving: bool) -> vec2f {
  var o = vec2f(0);
  let n = min(i32(ltSh.misc[2].w), ${NOFF});
  for (var i = 0; i < n; i++) {
    let B = ltSh.misc[${OFF0} + 2 * i]; let q = wp - B.xyz;
    if (dot(q, q) > B.w * B.w) { continue; }
    let M = ltSh.misc[${OFF0 + 1} + 2 * i];
    if (M.y > 0.5) { if (moving) { o.y = max(o.y, M.x); } } else if (!moving) { o.x = max(o.x, M.x); }
  }
  return o;
}
`;
};
function once(src, a, b) {
  const i = src.indexOf(a);
  if (i < 0 || src.indexOf(a, i + 1) >= 0) throw new Error('anchor: ' + a.slice(0, 60));
  return src.slice(0, i) + b + src.slice(i + a.length);
}
const sizeOf = (src) => {
  const m = /let sp = 2\.2 \/ (\d+)\.0;/.exec(src);
  if (!m) throw new Error('anchor: map size');
  return +m[1];
};
export const QUALITY = { search: 5, filter: 8, contact: 6, ao: 4 };
const maybe = (src, a, b) => (src.includes(a) ? src.replace(a, () => b) : src);
export function patchTrace(src) {
  if (src.includes('fn osBody(')) return src;
  let s = once(src, HEAD, HEAD2);
  s = once(
    s,
    'textureStore(o2, gid.xy, vec4f(V, ltOctN(n)));',
    `{
    var on = n;
    if (!g.moving) { let H = osHull(wp); if (abs(H.w) < 0.15 && dot(ng, H.xyz) > 0.8) { on = H.xyz; } else { on = ng; } }
    var good = 0.0; if (g.moving) { good = osGood(wp, px); }
    V.y = osBody(wp, on, g.moving, good);
    V.z = osBroad(vec2f(px) + 0.5, p, select(ng, n, g.moving), fw, ltIgn(vec2f(gid.xy)), ltIgn(vec2f(gid.yx) + 23.0), good);
    if (ltSh.k15.x > 0.0 && d < 8.0) {
      let rm4 = osRoom(wp, n);
      if (rm4.w > 0.0) {
        let tw = osToward(osView(p), osView(ng), osView(normalize(rm4.xyz + ng * 0.5)), fw, ltIgn(vec2f(gid.xy) + 11.0));
        V.z *= mix(1.0, tw, min(ltSh.k15.x, 1.0) * rm4.w * (1.0 - smoothstep(5.0, 8.0, d)));
      }
    }
  }
  textureStore(o2, gid.xy, vec4f(V, ltOctN(n)));`,
  );
  return s + COMMON + LOW;
}
export function patchShade(src, o = QUALITY) {
  if (src.includes('fn osSun(')) return src;
  const N = sizeOf(src);
  let s = once(src, HEAD, HEAD2);
  const a0 = s.indexOf('for (var i = 0; i < aoN; i++) {'),
    A1 = 'let ao = clamp(1.0 - occ / f32(aoN) * ltF.k1.x, 0.0, 1.0) * g.ao;',
    a1 = s.indexOf(A1);
  if (a0 < 0 || a1 < a0) throw new Error('anchor: occlusion');
  s =
    s.slice(0, a0) +
    `var ao = g.ao;
  let osMv = hkG.kind >= 33u || hkG.mover != 0u;
  let osNg = osGeo(px, p, d, n, fw);
  let osJ = fract(ltIgn(fc.yx + vec2f(31.0, 17.0)) + ltF.fwd.w * 0.7548777);
  let osAn = osJ * 6.2831853; let osRot = vec2f(cos(osAn), sin(osAn));
  let osBodyV = clamp(V.y, 0.0, 1.0); let osBroadV = clamp(V.z, 0.0, 1.0); V.y = 1.0; V.z = 1.0;
  let osPc = osView(p); let osNv = osView(osNg);
  var osNearV = 1.0; var osRelief = 0.0; var osSteel = 0.0; var osHn = n; var osG = 0.0; var osTile = false;
  if (!osMv) {
    let H = osHull(wp);
    if (abs(H.w) < 0.12 && dot(osNg, H.xyz) > 0.85) {
      osHn = H.xyz;
      if (g.metal > 0.5) { osSteel = 1.0; } else if (ltMax(g.alb) < 0.15) { osRelief = ltSh.k4.z; osTile = true; }
    }
    //                                                                     
    if (!osTile && abs(H.w) < 0.08 && g.metal < 0.5 && dot(H.xyz, ltSh.k10.xyz) < ltSh.k10.w + 0.03 && ltSh.k17.w > 0.5) { osTile = true; osHn = H.xyz; osRelief = ltSh.k4.z; }
  } else { osG = osGood(wp, px); }
  let osBusy = ltSh.k9.w < 0.5 || osBroadV < 0.995 || osBodyV < 0.97 || osMv;
  var osCr = 0.0;
  if (osG > 0.0) { osNearV = mix(1.0, osFold(fc, osPc, osNv, fw, osRot, jit), osG); }
  else if (osMv && ltSh.k14.x > 0.0) {
    //                                                                           
    let ld = osView(ltSh.k18.xyz);
    let lean = vec2f(ld.x, -ld.y) * ltSh.k14.w;
    osCr = 1.0 - smoothstep(0.004, 0.008, fw);
    osNearV = osCrease(px, osPc, osNv, fw, osRot, jit, lean, ltSh.k14.x, ltSh.k14.y);/*xf*/ if (ltSh.misc[0].w > 0.5) { let xcN = i32(ltSh.misc[0].w); var xcA = osNearV;
    for (var xcI = 1; xcI <= xcN; xcI++) {
      let xcT = f32(xcI) * 1.5707963 / f32(xcN + 1); let xcC = cos(xcT); let xcS = sin(xcT);
      xcA += osCrease(px, osPc, osNv, fw, vec2f(osRot.x * xcC - osRot.y * xcS, osRot.x * xcS + osRot.y * xcC), fract(jit + f32(xcI) * 0.618034), lean, ltSh.k14.x, ltSh.k14.y); }
    osNearV = xcA / f32(xcN + 1); }/*/xf*/
  }
  else if (ltSh.k1.w > 0.0 && osBusy) { osNearV = osNear(fc, osPc, osNv, fw, osRot, jit, max(osRelief, fw * 0.3)); }
  var osCav = min(osNearV, osBroadV) * mix(1.0, max(osNearV, osBroadV), 0.5 * osG);
  //                                                                                           
  let osOwn = saturate(g.ao);
  let osBoth = mix(osOwn * osCav, min(osOwn, osCav) * mix(1.0, max(osOwn, osCav), 0.35), select(ltSh.k11.w, 0.0, osTile));
  //                                                                       
  var osClaimed = false; if (!osMv && (g.ao < 0.999 || g.sunK < 0.999)) { osClaimed = osOwned(px); }
  ao = select(select(osBoth, g.ao * osCav, g.ao > 1.0), min(1.0, osBoth / max(osOwn, 0.2)), osClaimed) * mix(1.0, osBodyV, mix(ltSh.k13.w, 1.0, 0.5 * osG));` +
    s.slice(a1 + A1.length);
  const S0 =
    'if (dbg == 10 || (nl0 > 0.0 && ltMax(sc) > 1e-3)) {\n    sh = hostSun(wp, n) * g.sunK;\n    if (sh > 0.0) { sh *= contact(p, n, L, fw, fw * 24.0, jit, select(4, i32(ltK6(3).w), clean)); }';
  s = once(
    s,
    S0,
    `if (dbg == 10 || (ltMax(sc) > 1e-3 && max(max(nl0, dot(osNg, L)), dot(osHn, L)) > -ltSh.k0.z)) {
    {
      //                                                                       
      let ngl = dot(osNg, L); var nb = osNg; if (ngl < 0.12) { nb = normalize(osNg + L * (0.12 - ngl) * 1.3); }
      var osLf = vec2f(osRelief, 0.0);
      if (ltSh.k15.w > 0.5) { osLf = max(osLf, osOff(wp, osMv)); }
      let osMapV = osSun(wp, nb, fw, osRot, osLf);
      var osCv = 1.0;
      if (osMapV > 0.0 && (g.sunK > 0.0) && ngl > 0.04 && ltSh.k1.y > 0.0 && fw * 8.0 < ltSh.k1.x * 3.0 && osBusy) {
        let fine = select(ltSh.k17.x * (1.0 - smoothstep(0.0025, 0.004, fw)), 0.0, osTile || osSteel > 0.0);
        osCv = osContact(osPc, osNv, osView(L), fw, jit, max(osRelief * 1.5, mix(0.0008, 0.0003, fine)), fine);
      }
      //                                                                                                               
      if (osClaimed) { sh = min(1.0, min(min(osMapV, osCv), g.sunK) / max(g.sunK, 0.2)); }
      else if (ltSh.k13.y > 0.5 && !osTile && (osMv || g.metal > 0.5 || ltMax(g.alb) > 0.15)) { sh = min(min(osMapV, osCv), g.sunK); }
      else { sh = min(osMapV * g.sunK, osCv); }
      //                                                                
      if (osG > 0.0) { sh *= mix(1.0, osCav * mix(1.0, osBodyV, 0.6), ltSh.k12.z * osG); }
      else if (osCr > 0.0) { sh *= mix(1.0, osNearV, ltSh.k14.z * osCr); }
    }`,
  );
  s = maybe(s, '* vis * mix(0.55, 1.0, ao));', '* vis * mix(0.55 - 0.4 * ltSh.k13.x, 1.0, ao));');
  const O = 'hkOut(px, col, sh, ao);';
  s = once(
    s,
    O,
    `{
    //                                                                                                            
    if (osSteel > 0.0 && ltSh.misc[0].y > 0.0) { sh *= mix(1.0, osBodyV * mix(1.0, osNearV, 0.5), ltSh.misc[0].y); }
    if (ltSh.k0.w > 0.5) { let dm = i32(ltSh.k0.w); var dv = sh; if (dm == 2) { dv = ao; } else if (dm == 3) { dv = osNearV; } else if (dm == 4) { dv = osBodyV; } else if (dm == 6) { dv = osBroadV; } else if (dm == 7) { dv = V.x; } else if (dm == 8) { dv = osG; } col = vec3f(dv * dv * 1.6); if (dm == 5) { col = (osNg * 0.5 + 0.5) * 1.2; } }
  }
  ${O}`,
  );
  return s + COMMON + SUN(N, o) + NEAR(o);
}
