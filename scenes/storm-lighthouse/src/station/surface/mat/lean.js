import { LEGACY } from '../mat-legacy.js';

const rep = (s, a, b) => {
  if (!s.includes(a)) throw new Error('lean: missing ' + a);
  return s.replace(a, () => b);
};
const cut = (s, a, b, r = '') => {
  const i = s.indexOf(a),
    j = s.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error('lean: missing span ' + a);
  return s.slice(0, i) + r + s.slice(j);
};

const HELP = /* wgsl */ `
fn leanTri(l: i32, tile: f32, off: vec3f, R: mat3x3f, fp: f32) -> TS {
  let Rt = transpose(R); let p = (Rt * gP) / tile + off;
  let lod = max(log2(fp * 1024.0 / tile), 0.0);
  var w = pow(abs(Rt * gN), vec3f(8.0)); w /= (w.x + w.y + w.z); w = max(w - 0.15, vec3f(0.0)); w /= (w.x + w.y + w.z);
  var a = vec4f(0.0);
  if (w.x > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.zy, l, lod) * w.x; }
  if (w.y > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.xz, l, lod) * w.y; }
  if (w.z > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.xy + 0.31, l, lod) * w.z; }
  var o: TS; o.c = a.rgb; o.r = a.a; o.h = 0.5; o.m = 0.5; o.dn = vec3f(0.0); return o;
}

fn leanPhase(P: vec3f) -> f32 { return textureSampleLevel(texA, sampRepeat, P.xz / 60.0 + 0.7, 15, 3.0).g; }
fn leanForm(P: vec3f, r: f32) -> vec3f {
  let e = vec2f(r, 0.0);
  let gx = histFetch(P.xz + e, 3).z - histFetch(P.xz - e, 3).z; let gz = histFetch(P.xz + e.yx, 3).z - histFetch(P.xz - e.yx, 3).z;
  return normalize(vec3f(-gx, 2.0 * r, -gz));
}
fn leanFall(sc: vec2f, o: vec2f, l: i32, bias: f32) -> vec4f {
  let fp = max(max(length(gDx), length(gDy)), 0.01) * bias; let lod = max(log2(fp * 1024.0 / sc.x), 0.0);
  let A = vec2f(0.83, 0.56); let B = vec2f(-0.56, 0.83);
  let wa = abs(dot(gN.xz, B)); let wb = abs(dot(gN.xz, A));
  let w = smoothstep(0.3, 0.7, wa / (wa + wb + 1e-4));
  let a = textureSampleLevel(texA, sampRepeat, vec2f(dot(gP.xz, A), gP.y) / sc + o, l, lod);
  let b = textureSampleLevel(texA, sampRepeat, vec2f(dot(gP.xz, B), gP.y) / sc + o + 0.43, l, lod);
  return mix(b, a, w);
}
fn rivulets(u: f32, v: f32, cell: f32, w: f32, px: f32, keep: f32, seed: f32) -> f32 {
  let c = floor(u / cell);
  let h1 = fract(sin(c * 127.1 + seed) * 43758.5453); let h2 = fract(sin(c * 311.7 + seed * 1.7) * 43758.5453);
  if (h1 > keep) { return 0.0; }
  let ph = h2 * 40.0;
  let mid = (c + 0.3 + 0.4 * h2) * cell + (sin(v * 0.45 + ph) * 0.12 + sin(v * 1.4 + ph * 1.7) * 0.03) * cell;
  let seg = sin(v * (0.35 + 0.3 * h2) + ph * 2.1) + 0.5 * sin(v * 1.3 + ph);
  let on = smoothstep(-1.0, -0.2, seg);
  let ww = w * (0.6 + 0.8 * fract(h2 * 7.3)) * (0.4 + 0.6 * on);
  let e = max(ww, px * 0.8);
  return (1.0 - smoothstep(e * 0.5, e * 1.3, abs(u - mid))) * min(1.0, ww / e * 1.3) * on;
}
fn leanTap(l: i32, tile: f32, off: f32) -> TS {
  var o: TS; let lod = max(log2(max(length(gDx), length(gDy)) * 800.0 / tile), 0.0);
  for (var i = 0; i < 4; i++) {
    let w = rW[i];
    if (w > 0.0) {
      let U = rU[i]; let V = rV[i]; let uv = vec2f(dot(gP, U), dot(gP, V)) / tile + rO[i] + off;
      let a = textureSampleLevel(texA, sampRepeat, uv, l, lod); let b = textureSampleLevel(texB, sampRepeat, uv, l, lod);
      let dn = -(b.rg * 2.0 - 1.0);
      o.c += a.rgb * w; o.r += a.a * w; o.h += b.b * w; o.m += b.a * w; o.dn += (U * dn.x + V * dn.y) * w;
    }
  }
  return o;
}
`;

function derive() {
  let s = LEGACY.slice(LEGACY.indexOf('fn material('));
  s = rep(s, 'fn material(', 'fn leanMain(');
  s = cut(s, '  // ---- emitters, glass, foliage ----', '  let mac = tri(');
  s = s.replace(/tri\((11|14|15|12)(, [^;]*?), true\)/g, 'leanTri($1$2, max(fp, 0.03))');
  s = rep(s, 'T = rockTap(0, 8.0, 0.0, false);', 'T.dn = vec3f(0.0); T.r = 0.62;');
  s = cut(s, '    if (fp < 0.03) {\n      let T2', '    T.c = mix(T.c, mean, 0.85)');
  s = rep(s, 'T.c = mix(T.c, mean, 0.85)', 'T.c = mean');
  s = s.replace(/rockTap\((\d+), ([\d.]+), ([\d.]+), true\)/g, 'leanTap($1, $2, $3)');
  s = rep(
    s,
    '(G2.c.g - 0.5) * 0.15;',
    '(G2.c.g - 0.5) * 0.15 + ((G2.c.g - 0.5) * 0.5 + (G2.h - 0.45) * 0.8) * su.leanGrit * (0.4 + 0.8 * (1.0 - calm));',
  );
  s = rep(s, '+ G2.dn * 0.15 * amt;', '+ G2.dn * (0.15 + 0.3 * su.leanGrit) * amt;');
  s = rep(s, 'G1.m * 0.7 * G1b), G2.m * 0.4);', 'G1.m * 0.7 * G1b), G2.m * (0.4 + 0.3 * su.leanGrit));');
  s = rep(s, '(G0.dn * 0.8 + G1.dn * 0.5 * amt * G1b)', '(G0.dn * 0.8 + G1.dn * 0.5 * amt * G1b) * su.leanSlab');
  s = rep(
    s,
    'let q = q0 + vec3f((wq.g - 0.5) * 0.6, (wq.r - 0.5) * 0.6, (wq.a - 0.5) * 0.6);',
    'let q = q0 + vec3f((wq.g - 0.5) * 0.6, (wq.r - 0.5) * 0.6, (wq.a - 0.5) * 0.6) + vec3f(1.0, 2.5, 1.0) * (wq.bga - 0.5) * su.leanBreak;',
  );
  s = rep(
    s,
    'let gate = saturate((wr.r - 0.5) * 1.5 + 0.6 + (0.5 - calm) * 0.6);',
    'let gate = saturate((wr.r - 0.5) * 1.5 + 0.6 + (0.5 - calm) * 0.6 - 0.12 * su.leanBreak);',
  );
  s = rep(
    s,
    'vec3f(saturate(wq.g * 1.4 - 0.1), wr.g,',
    'vec3f(saturate(wq.g * 1.4 - 0.1 - 0.1 * su.leanBreak * (1.0 - wr.a)), wr.g,',
  );
  s = rep(s, 'if (!FAST()) { B2 =', 'if (false) { B2 =');
  s = cut(s, '  case 1: {', '  default: {');
  s = cut(
    s,
    '  var run = textureSampleLevel',
    '  var S = vec4f(0.5);',
    '  let run = vec4f(0.0); let rustS = 0.0; let soilS = 0.0; let verdS = 0.0;\n',
  );
  s = cut(s, '  if (wall > 0.01 && steep > 0.01)', '  let open = ');
  s = rep(
    s,
    'let reach = 7.0 + 3.5 * windExp',
    'let reach = 7.0 + (gH.swell - 0.6) * 1.5 * su.leanDrain + smoothstep(0.4, 0.85, gH.flow) * gH.valid * 1.5 * su.leanDrain + 3.5 * windExp',
  );
  s = cut(s, '    if (m == 1 || m == 2 || m == 3) {', '    // edge wear');
  s = cut(
    s,
    '    if (mat16) {',
    '  }\n  // rust bleeding',
    '    if (mat16) { let cover = 0.65 + 0.35 * smoothstep(0.3, 0.6, W.c.g + h * 0.3); c = mix(c, mix(vec3f(0.035, 0.036, 0.018), vec3f(0.085, 0.07, 0.03), saturate(h * 1.2 - 0.2 + (W.c.b - 0.5))), cover); dn *= 0.5; }\n',
  );
  s = cut(s, '  // rust bleeding', '  // ---- water ----');
  s = rep(
    s,
    '  // ---- water ----',
    '  let drainL = smoothstep(0.4, 0.85, gH.flow + (mac2.c.r - 0.5) * 0.3) * gH.valid * su.leanDrain;\n  c *= 1.0 - 0.2 * drainL;\n  // ---- water ----',
  );
  s = cut(s, '  // running films down the faces', '  // standing water in hollows');
  s = rep(
    s,
    'filmR = mix(filmR + far * 0.08 + (T.h - 0.5) * 0.05,',
    'filmR = mix(max(0.36, filmR + far * 0.08 + (T.h - 0.5) * 0.05),',
  );
  s = cut(s, '    let gz = leanTri(15', '    if (rock) {');
  s = rep(s, '(h - 0.5) * 1.5 - T.m * 0.6;', '(h - 0.5) * 1.5 - T.m * 0.6 + drainL * 0.2;');
  s = rep(
    s,
    'mix(1.0, 0.42, soak);',
    'mix(1.0 + 0.2 * su.leanZone * smoothstep(0.4, 0.95, up), 0.42, soak) * mix(vec3f(1.0), vec3f(0.93, 1.0, 1.06), su.leanCool);',
  );
  s = rep(
    s,
    'M.glaze = saturate(rc * mix(0.55, 1.0, max(soak, splash * 0.8))',
    'M.glaze = saturate(rc * (1.0 + su.leanShine * soak) * mix(0.55 - 0.2 * su.leanZone, 1.0, max(soak, splash * (0.8 - 0.3 * su.leanZone)))',
  );
  s = rep(
    s,
    'let bk = su.bedding * select(1.0, 0.4, gInst);',
    `let bk = su.bedding * select(1.0, 0.4, gInst);
    //
    let puv = vec2f(P.x + P.y * 0.6, P.z - P.y * 0.5);
    let pv = textureSampleLevel(texA, sampRepeat, puv / 70.0 + 0.21, 15, 2.0);
    let worn = smoothstep(0.42, 0.58, pv.g);
    let sk = mix(1.0, 0.3 + worn * 0.6, su.leanVary);`,
  );
  s = rep(
    s,
    'let tv0 = ',
    'let tv0 = sk * ((G0.c.r - 0.5) * 0.6 + (G1.c.r - 0.5) * 0.35 * G1b * (1.0 - su.leanVary)) - ((G0.c.r - 0.5) * 0.6 + (G1.c.r - 0.5) * 0.35 * G1b) + ',
  );
  s = rep(s, ') * su.leanSlab * fk', ') * su.leanSlab * sk * fk');
  s = rep(
    s,
    'T.m = max(max(G0.m, G1.m * 0.7 * G1b), G2.m * (0.4 + 0.3 * su.leanGrit));',
    'T.m = max(max(G0.m, G1.m * 0.7 * G1b * (1.0 - su.leanVary)) * sk, G2.m * (0.4 + 0.3 * su.leanGrit));\n    let Wr = leanTap(lean_worn, 17.0, 0.29); T.c *= 1.0 + (Wr.c.r - 0.5) * 0.7 * su.leanWear; T.dn += Wr.dn * 0.6 * su.leanWear; T.h += (Wr.h - 0.5) * 0.5 * su.leanWear;',
  );
  s = rep(
    s,
    'let B1 = beds(q, ln, 1.8, 1.6, fw, 2.0, vec3f(gate + (G0.c.b - 0.5) * 0.3, G0.c.b * 0.5 + wr.g * 0.6, G1.c.g + 0.1));',
    'let B1 = beds(q, ln, 1.8, 1.6 + 1.6 * su.leanVary, fw, 2.0, vec3f(gate + (G0.c.b - 0.5) * 0.3 - (1.0 - worn) * 0.6 * su.leanVary, G0.c.b * 0.5 + wr.g * 0.6 - 0.35 * su.leanVary, G1.c.g + 0.1));',
  );
  s = rep(
    s,
    'vec3f(saturate(wq.g * 1.4 - 0.1 - 0.1 * su.leanBreak * (1.0 - wr.a)), wr.g,',
    'vec3f(saturate(wq.g * 1.4 - 0.1 - 0.1 * su.leanBreak * (1.0 - wr.a) - 0.25 * su.leanVary * (1.0 - worn)), wr.g - 0.3 * su.leanVary,',
  );
  s = rep(s, '+ B1.tone * 0.1 +', '+ B1.tone * 0.1 * sk +');
  s = rep(s, 'B1.dn * 0.7 +', 'B1.dn * 0.7 * sk +');
  s = rep(
    s,
    '  M.ao *= mix(vao, 1.0, select(0.0, 0.3, m == 0)) * (1.0 - cav * select(0.4, 0.3, m == 0)) * mix(0.85, 1.05, saturate(h));\n  return M;',
    `  M.ao *= mix(vao, 1.0, select(0.0, 0.3, m == 0)) * (1.0 - cav * select(0.4, 0.3, m == 0)) * mix(0.85, 1.05, saturate(h));
  if (gH.valid > 0.01) {
    let oxz = N.xz / max(length(N.xz), 1e-3);
    let T3 = histFetch(P.xz, 3);
    let cover = gH.valid * (1.0 - smoothstep(4.0, 9.0, T3.z - P.y));
    if (su.leanRound > 0.0) {
      let nf0 = leanForm(P, 1.5);
      let nf = normalize(nf0 + V * max(0.0, 0.15 - dot(nf0, V)));
      let kR = su.leanRound * cover * smoothstep(0.0, 0.7, dot(nf, N)) * (1.0 - M.mirror);
      M.n = normalize(M.n + (nf - N) * kR); M.nc = normalize(M.nc + (nf - N) * kR * 0.7);
    }
    let rel = clamp((T3.z - T3.w) / 4.0, -1.0, 1.0);
    M.alb *= 1.0 + 0.3 * rel * su.leanMass * cover + su.leanLift * soak;
    { let kq = normalize(frame.keyDir.xz + vec2f(1e-4, 0.0)); let cq = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0));
      let nfq = leanForm(P, 2.5);
      let sh = max(smoothstep(-0.2, 0.9, dot(kq, cq)) * 0.9, 1.0 - smoothstep(0.0, 0.7, dot(nfq, normalize(vec3f(kq.x, 0.42, kq.y)))));
      M.alb *= 1.0 + su.leanOpen * sh * cover * (1.0 - 0.5 * soak * (1.0 - smoothstep(2.0, 6.0, P.y))); }
    if (su.leanRill > 0.0 && !mat16) {
      let sd = 1.0 - smoothstep(0.5, 0.9, N.y);
      let wig = leanFall(vec2f(16.0, 24.0), vec2f(0.1, 0.0), 13, 1.0);
      let X = P.xz + oxz * 0.3 * sd;
      var core = max(T3.x, histFetch(X + oxz * 0.6 * sd, 3).x);
      core = max(core, histFetch(X - oxz * 0.6 * sd, 3).x * 0.8);
      let yy = P.y - HIST_SEA + (wig.b - 0.5) * 5.0;
      let washZ = 1.0 - smoothstep(su.leanTop * 0.45, su.leanTop, yy);
      let wa = finish_wash(P.xz - oxz * 2.5); let wb = finish_wash(P.xz + oxz * 2.0);
      let ph = (leanPhase(P) - 0.5) * 40.0;
      let lv = saturate(max(wa.x, wb.x) * 0.8 + max(wa.w, wb.w) * 6.0 + length(wa.yz) * 0.4);
      let pls = 0.5 + 0.5 * sin(t * 0.95 + ph + 0.8 * sin(t * 0.37 + ph * 0.6));
      let live = saturate(su.leanFloor + (1.0 - su.leanFloor) * mix(smoothstep(0.1, 0.9, pls), 1.0, lv * 0.6) );
      let k = cover * washZ * smoothstep(-0.3, 0.1, N.y) * saturate(su.wet) * su.leanRill;
      let wetZ = saturate(T3.y * 2.2 + (wig.b - 0.5) * 0.6);
      let R1 = leanFall(vec2f(34.0, 26.0), vec2f(0.17, 0.2), lean_rill, 0.7);
      let spill = R1.g * R1.g * sd * (1.0 - smoothstep(1.5, 4.5 + 3.0 * R1.a, gH.drop));
      let th = textureSampleGrad(texA, sampRepeat, vec2f(dot(P.xz, vec2f(0.8, 0.6)) / 7.0, P.y / 6.0 + fract(t * 0.5)), 13, vec2f(fp / 6.0, 0.0), vec2f(0.0, fp / 6.0)).a;
      let fib = leanFall(vec2f(14.0, 16.0), vec2f(0.5, 0.3), 16, 0.8);
      let stream = smoothstep(0.2, 0.8, core * (0.55 + 0.45 * live)) * mix(0.5, smoothstep(0.15, 0.7, (fib.a - 0.5) * 2.2 + 0.6), sd) * (0.4 + 1.2 * th * th * 1.6) * (1.0 - smoothstep(3.0, 8.0 + 4.0 * lv, gH.drop * sd));
      let dampR = saturate(max(wetZ * 0.7, R1.g * sd * washZ * 0.5) * cover * washZ * saturate(su.wet));
      M.alb *= 1.0 - 0.3 * dampR;
      M.glaze = max(M.glaze, dampR * 0.9);
      let fa = vec2f(0.83, 0.56); let fb2 = vec2f(-0.56, 0.83);
      let fu = select(dot(P.xz, fb2), dot(P.xz, fa), abs(dot(N.xz, fb2)) > abs(dot(N.xz, fa)));
      let zoneR = saturate(max(smoothstep(0.1, 0.6, core), R1.a * 0.8) + 0.2 * lv);
      let riv = rivulets(fu + (wig.b - 0.5) * 3.0, P.y, 7.0, 0.3, fp, 0.35 * zoneR * smoothstep(0.3, 0.8, core), 1.3);
      let k1 = saturate(riv * sd * (0.55 + 0.6 * th) * (0.45 + 0.55 * live) * k * 0.5 * (1.0 - smoothstep(2.0, 5.0, gH.drop)));
      let kh = normalize(frame.keyDir.xz + vec2f(1e-4, 0.0)); let cf = normalize(frame.camFwd.xz + vec2f(1e-4, 0.0));
      let back = smoothstep(-0.2, 0.9, dot(kh, cf));
      let shadeS = max(back * 0.8, 1.0 - saturate(dot(N, normalize(vec3f(kh.x, 0.42, kh.y))) * 1.5 + 0.2));
      let boost = mix(1.0, su.leanShade, shadeS);
      M.alb = mix(M.alb, max(M.alb, (min(M.alb * 1.8, vec3f(0.07)) + vec3f(0.075, 0.08, 0.086)) * boost), saturate(k1 * su.leanFoam));
      M.ao = mix(M.ao, 1.0, saturate(k1));
      M.n = normalize(mix(M.n, normalize(N + vec3f(0, 0.7, 0)), saturate(k1) * 0.4)); M.nc = normalize(mix(M.nc, M.n, saturate(k1)));
    }
  }
  return M;`,
  );
  for (const [a, b] of [
    [
      'let lichA = saturate(lich * su.lichen) * select(1.0, 0.45, rock);',
      'let lichA = saturate(lich * su.lichen) * select(1.0, 0.45, rock) * stsKeep(su.stSGrow);',
    ],
    [
      'let high = smoothstep(9.0, 16.0, P.y + (mac.c.g - 0.5) * 6.0) * saturate(su.patina);',
      'let high = smoothstep(9.0, 16.0, P.y + (mac.c.g - 0.5) * 6.0) * saturate(su.patina) * stsKeep(su.stSGrow);',
    ],
    ['* (1.0 - scour) * saturate(su.moss)', '* (1.0 - scour) * saturate(su.moss) * stsKeep(su.stSGrow)'],
    [
      'let saltA = saturate(salt * su.salt) * select(1.0, 0.2 * wall, rock);',
      'let saltA = saturate(salt * su.salt) * select(1.0, 0.2 * wall, rock) * stsKeep(su.stSGrow);',
    ],
    [
      'let bk = su.bedding * select(1.0, 0.4, gInst);',
      'let bk = su.bedding * select(1.0, 0.4, gInst) * mix(0.5, 1.0, stsKeep(su.stSRelief));',
    ],
    ['* su.leanSlab * sk * fk', '* su.leanSlab * sk * fk * mix(0.85, 1.0, stsKeep(su.stSRelief))'],
    [
      '* su.leanGrit * (0.4 + 0.8 * (1.0 - calm));',
      '* su.leanGrit * mix(0.5, 1.0, stsKeep(su.stSRelief)) * (0.4 + 0.8 * (1.0 - calm));',
    ],
    [
      '+ G2.dn * (0.15 + 0.3 * su.leanGrit) * amt;',
      '+ G2.dn * (0.15 + 0.3 * su.leanGrit * mix(0.5, 1.0, stsKeep(su.stSRelief))) * amt;',
    ],
    ['G2.m * (0.4 + 0.3 * su.leanGrit));', 'G2.m * (0.4 + 0.3 * su.leanGrit) * mix(0.5, 1.0, stsKeep(su.stSRelief)));'],
    [
      'T.c *= 1.0 + (Wr.c.r - 0.5) * 0.7 * su.leanWear; T.dn += Wr.dn * 0.6 * su.leanWear;',
      'let stsWr = mix(0.6, 1.0, stsKeep(su.stSRelief)); T.c *= 1.0 + (Wr.c.r - 0.5) * 0.7 * su.leanWear * stsWr; T.dn += Wr.dn * 0.6 * su.leanWear * stsWr;',
    ],
    [
      'soak = (1.0 - smoothstep(reach - 1.2, reach + 1.2, P.y)) * saturate(su.soak);',
      'let stsW = mix(2.6, 1.2, stsKeep(su.stSTone)); soak = (1.0 - smoothstep(reach - stsW * 0.6, reach + stsW * 1.4, P.y + (stsW - 1.2) * ((mac2.c.g - 0.5) * 1.6 + (mac.c.b - 0.5) * 1.2))) * saturate(su.soak);',
    ],
    [
      'M.ao *= mix(vao, 1.0, select(0.0, 0.3, m == 0))',
      'stsHost = vec4f(soak, T.m, h, 0.0);\n  M.ao *= mix(vao, 1.0, select(0.0, 0.3, m == 0))',
    ],
    [
      'M.ao = mix(M.ao, 1.0, saturate(k1));',
      'stsHost.w = saturate(k1 * su.leanFoam); M.ao = mix(M.ao, 1.0, saturate(k1));',
    ],
  ])
    s = s.replace(a, () => b);
  return s;
}
export default {
  name: 'lean',
  replace: [0, 16],
  knobs: {
    leanGrit: 1.8,
    leanBreak: 1.3,
    leanSlab: 0.9,
    leanDrain: 1.0,
    leanZone: 1.0,
    leanCool: 0.5,
    leanShine: 0.0,
    leanVary: 0.7,
    leanWear: 1.0,
    leanRound: 0.6,
    leanRill: 1.5,
    leanFoam: 1.0,
    leanMass: 0.0,
    leanLift: 0.2,
    leanShade: 1.0,
    leanTop: 14.0,
    leanFloor: 0.2,
    leanOpen: 0.0,
  },
  layers: [
    {
      key: 'worn',
      k: 24,
      code: /* wgsl */ `
    //
    let q = uv + w1 * 0.08;
    let big = fb(q, 4, 6, 901); let zone = fb(uv + 0.3, 2, 3, 902);
    let v1 = vor(q + 0.1, vec2i(5, 7), 903, 1.0); let v2 = vor(q + 0.6, vec2i(13, 16), 904, 1.0);
    let lobe = smoothstep(0.75, 0.0, v1.x) * (0.5 + v1.z * 0.6); let sm = (1.0 - smoothstep(0.0, 0.5, v2.x)) * step(0.6, v2.z);
    let rough = smoothstep(-0.15, 0.2, zone);
    h = saturate(0.45 + big * 0.9 + lobe * 0.3 - sm * 0.12 * rough + fb(q, 32, 3, 905) * 0.25 * (0.4 + rough));
    c = vec3f(saturate(0.5 + (h - 0.5) * 1.4), saturate(0.5 + zone * 2.0), saturate(0.5 + fb(q, 16, 4, 906) * 1.5));
    r = 0.5; m = 0.0;`,
    },
    {
      key: 'rill',
      k: 1,
      code: /* wgsl */ `
    //
    let q = vec2f(uv.x + fbm(uv, vec2i(6, 10), 4, 911) * 0.012, uv.y);
    let clus = saturate(0.5 + fbm(uv, vec2i(5, 3), 3, 912) * 2.2);
    var core = 0.0;
    for (var k = 0; k < 3; k++) {
      let nx = 22 + k * 13; let p = q + vec2f(f32(k) * 0.37, f32(k) * 0.29);
      let gate = smoothstep(0.45, 0.65, clus - f32(k) * 0.1 + 0.1);
      core = max(core, drips(p, vec2i(nx, 3 + (k & 1)), 920 + k * 7) * gate);
    }
    let brk = saturate(0.75 + fbm(q, vec2i(60, 30), 3, 913) * 1.5);
    c = vec3f(smoothstep(0.45, 0.9, core) * brk, saturate(core * 1.4) * brk, 0.5);
    r = clus; h = 0.5; m = 0.0;`,
    },
  ],
  keep: [18, 19],
  code: () =>
    HELP +
    derive() +
    `
fn lean_mat(M0: Mat, I: MatIn) -> Mat {
  if (I.m != 0 && I.m != 16) { return M0; }
  if (gRock.on > 0.5) { return leanMain(I.m, I.P, I.N, I.V, I.P.xz, 0.5, saturate(0.55 - max(I.P.y, 0.0) * 0.035 - I.cav * 0.2), I.cav, vec3f(1.0), I.vao, I.fp); }
  return leanMain(I.m, I.P, I.N, I.V, I.uv, I.seed, I.wear, I.cav, I.tint, I.vao, I.fp);
}`,
};
